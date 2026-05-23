/* Auth: login, refresh, logout, me.
 *
 * Tokens:
 *   • access  — short-lived JWT, returned in body for the SPA to keep in memory
 *   • refresh — long-lived; opaque token in httpOnly cookie + DB row
 *
 * RLS posture:
 *   • `users` and `tenants` tables are NOT under RLS — auth needs cross-tenant
 *     email lookup, and we use plain `query()` for those.
 *   • `refresh_tokens` IS under RLS (policy joins back to users). We always
 *     run refresh_token reads/writes inside `withTenant(tenantId, …)` once we
 *     know the user's tenant. We deliberately avoid `withRlsOff` here so
 *     auth works on managed Postgres (Cloud SQL) where the connector user
 *     has no superuser/BYPASSRLS privileges.
 */
import { Router } from 'express';
import { z } from 'zod';
import { randomBytes, createHash } from 'node:crypto';
import { hashPassword, signAccess, signRefresh, verifyPassword, verifyRefresh } from '../auth.js';
import { query, withTenant } from '../db.js';
import { writeAudit } from '../audit.js';
import { newId } from '../lib/id.js';
import { requireAuth } from '../middleware/auth.js';
import { HttpError } from '../middleware/error.js';
import { env } from '../env.js';

export const authRouter = Router();

const LoginInput = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

interface UserRow {
  id: string;
  tenant_id: string;
  email: string;
  password_hash: string;
  name: string;
  role: 'Owner' | 'Admin' | 'Provider' | 'Reviewer';
}

const REFRESH_COOKIE = 'fanoni_refresh';

function refreshCookieOpts(req: import('express').Request) {
  // Secure is REQUIRED when the connection is HTTPS — the browser otherwise
  // refuses to store the cookie. We trust the X-Forwarded-Proto from our own
  // reverse proxy (app.set('trust proxy', 1)) so req.secure is accurate.
  return {
    httpOnly: true as const,
    secure: req.secure,
    sameSite: 'lax' as const,
    path: '/api/auth',
    maxAge: 1000 * 60 * 60 * 24 * 14, // 14 days; matches default refresh TTL
  };
}

function sha256(s: string): string {
  return createHash('sha256').update(s).digest('hex');
}

authRouter.post('/login', async (req, res, next) => {
  try {
    const { email, password } = LoginInput.parse(req.body);

    // users is NOT under RLS — safe to look up by email across tenants.
    const { rows } = await query<UserRow & { status: string }>(
      `SELECT id, tenant_id, email, password_hash, name, role,
              COALESCE(status, 'active') AS status
         FROM users WHERE email = $1 LIMIT 1`,
      [email],
    );
    const user = rows[0];

    if (!user || !(await verifyPassword(password, user.password_hash))) {
      if (user) {
        await writeAudit({
          tenantId: user.tenant_id, actorId: user.id, actorName: user.name,
          action: 'login.failure', targetKind: 'user', targetId: user.id, targetLabel: user.email,
          outcome: 'failure', req,
        });
      }
      throw new HttpError(401, 'unauthenticated', 'Invalid email or password');
    }

    // Deactivated accounts can't log in (Tier 4 gap screen #06). We still
    // accepted the correct password to avoid revealing whether the
    // account exists vs. is deactivated; same 401 either way at the
    // top-level — but we log this distinct outcome to the audit trail
    // so an admin can spot deactivation-bypass attempts.
    if (user.status === 'deactivated') {
      await writeAudit({
        tenantId: user.tenant_id, actorId: user.id, actorName: user.name,
        action: 'login.failure', targetKind: 'user', targetId: user.id, targetLabel: user.email,
        outcome: 'failure', req, meta: { reason: 'deactivated' },
      });
      throw new HttpError(401, 'unauthenticated', 'Invalid email or password');
    }

    // Generate refresh token: random secret + a row id.
    const refreshSecret = randomBytes(32).toString('base64url');
    const jti = newId('rt');

    // Now that we know user.tenant_id, run the refresh_tokens insert inside
    // tenant context. RLS WITH CHECK passes because user belongs to tenant.
    await withTenant(user.tenant_id, async (client) => {
      await client.query(
        `INSERT INTO refresh_tokens (id, user_id, token_hash, user_agent, ip, expires_at)
         VALUES ($1, $2, $3, $4, $5, NOW() + INTERVAL '14 days')`,
        [jti, user.id, sha256(refreshSecret), req.headers['user-agent'] ?? null, req.ip ?? null],
      );
    });

    // Touch last_login_at on the users table (users not under RLS).
    await query('UPDATE users SET last_login_at = NOW() WHERE id = $1', [user.id]);

    const access = signAccess({ sub: user.id, tid: user.tenant_id, role: user.role, name: user.name });
    const refresh = signRefresh({ sub: user.id, tid: user.tenant_id, jti });

    // The cookie carries both pieces: jti (in the JWT) and the secret so the server
    // can re-derive sha256(secret) and check against token_hash on refresh.
    const cookieValue = `${refresh}.${refreshSecret}`;
    res.cookie(REFRESH_COOKIE, cookieValue, refreshCookieOpts(req));

    await writeAudit({
      tenantId: user.tenant_id, actorId: user.id, actorName: user.name,
      action: 'login.success', targetKind: 'user', targetId: user.id, targetLabel: user.email,
      outcome: 'success', req,
    });

    res.json({
      accessToken: access,
      user: { id: user.id, email: user.email, name: user.name, role: user.role, tenantId: user.tenant_id },
    });
  } catch (err) { next(err); }
});

// SSO: exchange a valid Medplum JWT for a scribe access token.
// The Medplum token is validated by calling the OIDC /auth/userinfo endpoint on
// the Medplum server — no shared secret needed. The returned email is used to look
// up a matching user in the scribe users table. If found, tokens are issued
// identically to the /login route so the client gets the same { accessToken, user }
// shape and an httpOnly refresh cookie.
authRouter.post('/sso/ehr', async (req, res, next) => {
  try {
    if (!env.EHR_FHIR_BASE_URL) {
      throw new HttpError(503, 'not-configured', 'EHR SSO is not configured on this server');
    }
    const { ehrToken } = z.object({ ehrToken: z.string().min(1) }).parse(req.body);

    // Validate the EHR session token via the OIDC userinfo endpoint.
    // /oauth2/userinfo returns { sub } (Practitioner resource ID) — no email claim.
    // We follow up with a FHIR read to get the practitioner's email from their telecom.
    const uiRes = await fetch(`${env.EHR_FHIR_BASE_URL}/oauth2/userinfo`, {
      headers: { Authorization: `Bearer ${ehrToken}` },
    });
    if (!uiRes.ok) {
      throw new HttpError(401, 'unauthenticated', 'EHR token invalid or expired');
    }
    const userInfo = await uiRes.json() as { sub?: string };
    if (!userInfo.sub) {
      throw new HttpError(401, 'unauthenticated', 'EHR session returned no subject');
    }

    // Fetch the Practitioner resource to get their email from telecom.
    const practRes = await fetch(`${env.EHR_FHIR_BASE_URL}/fhir/R4/Practitioner/${userInfo.sub}`, {
      headers: { Authorization: `Bearer ${ehrToken}` },
    });
    if (!practRes.ok) {
      throw new HttpError(401, 'unauthenticated', 'Could not read Practitioner resource');
    }
    interface Telecom { system: string; value: string }
    const practitioner = await practRes.json() as { telecom?: Telecom[] };
    const email = practitioner.telecom?.find((t) => t.system === 'email')?.value;
    if (!email) {
      throw new HttpError(401, 'unauthenticated', 'Practitioner has no email on record');
    }

    // Map to a scribe user by email. users is NOT under RLS.
    const { rows } = await query<Pick<UserRow, 'id' | 'tenant_id' | 'email' | 'name' | 'role'>>(
      'SELECT id, tenant_id, email, name, role FROM users WHERE email = $1 LIMIT 1',
      [email],
    );
    const user = rows[0];
    if (!user) {
      throw new HttpError(401, 'unauthenticated', 'No scribe account for this practitioner');
    }

    // Issue tokens — identical flow to /login.
    const refreshSecret = randomBytes(32).toString('base64url');
    const jti = newId('rt');
    await withTenant(user.tenant_id, async (client) => {
      await client.query(
        `INSERT INTO refresh_tokens (id, user_id, token_hash, user_agent, ip, expires_at)
         VALUES ($1, $2, $3, $4, $5, NOW() + INTERVAL '14 days')`,
        [jti, user.id, sha256(refreshSecret), req.headers['user-agent'] ?? null, req.ip ?? null],
      );
    });

    const access  = signAccess({ sub: user.id, tid: user.tenant_id, role: user.role as UserRow['role'], name: user.name });
    const refresh = signRefresh({ sub: user.id, tid: user.tenant_id, jti });
    res.cookie(REFRESH_COOKIE, `${refresh}.${refreshSecret}`, refreshCookieOpts(req));

    await writeAudit({
      tenantId: user.tenant_id, actorId: user.id, actorName: user.name,
      action: 'login.success', targetKind: 'user', targetId: user.id, targetLabel: user.email,
      outcome: 'success', req,
    });

    res.json({
      accessToken: access,
      user: { id: user.id, email: user.email, name: user.name, role: user.role, tenantId: user.tenant_id },
    });
  } catch (err) { next(err); }
});

authRouter.post('/refresh', async (req, res, next) => {
  try {
    const cookieValue = (req.cookies?.[REFRESH_COOKIE] as string | undefined) ?? '';
    // Format: "<jwt>.<secret>". JWTs already contain two dots, so we split on
    // the last dot to recover both halves.
    const lastDot = cookieValue.lastIndexOf('.');
    if (lastDot < 0) throw new HttpError(401, 'unauthenticated', 'No refresh token');
    const jwtPart = cookieValue.slice(0, lastDot);
    const secretPart = cookieValue.slice(lastDot + 1);
    if (!jwtPart || !secretPart) throw new HttpError(401, 'unauthenticated', 'No refresh token');

    const claims = verifyRefresh(jwtPart);

    // verifyRefresh already gives us claims.tid → run the whole rotation in
    // that tenant's context. RLS handles isolation; the user lookup uses
    // users (not RLS-scoped) so a query() inside is fine.
    const newTokens = await withTenant(claims.tid, async (client) => {
      const existing = await client.query<{ token_hash: string; revoked_at: string | null; expires_at: string }>(
        `SELECT token_hash, revoked_at, expires_at FROM refresh_tokens WHERE id = $1 AND user_id = $2 FOR UPDATE`,
        [claims.jti, claims.sub],
      );
      const row = existing.rows[0];
      if (!row || row.revoked_at || new Date(row.expires_at) < new Date()) {
        throw new HttpError(401, 'unauthenticated', 'Refresh token invalid or revoked');
      }
      if (row.token_hash !== sha256(secretPart)) {
        // Token reuse / forgery — revoke the row and all sibling tokens for this user.
        await client.query('UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1', [claims.sub]);
        throw new HttpError(401, 'unauthenticated', 'Refresh token mismatch');
      }

      const user = await client.query<UserRow>(
        'SELECT id, tenant_id, email, password_hash, name, role FROM users WHERE id = $1',
        [claims.sub],
      );
      const u = user.rows[0];
      if (!u) throw new HttpError(401, 'unauthenticated', 'User not found');
      // Belt-and-braces: claims.tid must match the user's current tenant_id.
      if (u.tenant_id !== claims.tid) throw new HttpError(401, 'unauthenticated', 'Tenant mismatch');

      // Rotate: revoke old, issue new.
      await client.query('UPDATE refresh_tokens SET revoked_at = NOW() WHERE id = $1', [claims.jti]);

      const newSecret = randomBytes(32).toString('base64url');
      const newJti = newId('rt');
      await client.query(
        `INSERT INTO refresh_tokens (id, user_id, token_hash, user_agent, ip, expires_at)
         VALUES ($1, $2, $3, $4, $5, NOW() + INTERVAL '14 days')`,
        [newJti, u.id, sha256(newSecret), req.headers['user-agent'] ?? null, req.ip ?? null],
      );

      return {
        access:  signAccess({ sub: u.id, tid: u.tenant_id, role: u.role, name: u.name }),
        refresh: signRefresh({ sub: u.id, tid: u.tenant_id, jti: newJti }),
        secret:  newSecret,
        user: u,
      };
    });

    res.cookie(REFRESH_COOKIE, `${newTokens.refresh}.${newTokens.secret}`, refreshCookieOpts(req));
    await writeAudit({
      tenantId: newTokens.user.tenant_id, actorId: newTokens.user.id, actorName: newTokens.user.name,
      action: 'token.refreshed', outcome: 'success', req,
    });

    res.json({
      accessToken: newTokens.access,
      user: {
        id: newTokens.user.id, email: newTokens.user.email, name: newTokens.user.name,
        role: newTokens.user.role, tenantId: newTokens.user.tenant_id,
      },
    });
  } catch (err) { next(err); }
});

authRouter.post('/logout', async (req, res, next) => {
  try {
    const cookieValue = (req.cookies?.[REFRESH_COOKIE] as string | undefined) ?? '';
    const lastDot = cookieValue.lastIndexOf('.');
    const jwtPart = lastDot >= 0 ? cookieValue.slice(0, lastDot) : '';
    if (jwtPart) {
      try {
        const claims = verifyRefresh(jwtPart);
        // claims.tid lets us scope the revoke under tenant context.
        await withTenant(claims.tid, async (client) => {
          await client.query(
            'UPDATE refresh_tokens SET revoked_at = NOW() WHERE id = $1',
            [claims.jti],
          );
        });
        await writeAudit({
          tenantId: claims.tid, actorId: claims.sub,
          action: 'logout.success', outcome: 'success', req,
        });
      } catch { /* ignore: best-effort logout */ }
    }
    res.clearCookie(REFRESH_COOKIE, { path: '/api/auth' });
    res.json({ ok: true });
  } catch (err) { next(err); }
});

authRouter.get('/me', requireAuth, async (req, res, next) => {
  try {
    // users is NOT under RLS — plain query() is fine here.
    const { rows } = await query<UserRow & { last_login_at: string | null }>(
      `SELECT id, tenant_id, email, name, role, last_login_at, password_hash
       FROM users WHERE id = $1`,
      [req.user!.sub],
    );
    const u = rows[0];
    if (!u) throw new HttpError(404, 'not-found', 'User not found');
    res.json({
      id: u.id, email: u.email, name: u.name, role: u.role,
      tenantId: u.tenant_id, lastLoginAt: u.last_login_at,
    });
  } catch (err) { next(err); }
});

// Convenience for dev seeding only. Disabled when ALLOW_DEV_SIGNUP is unset.
authRouter.post('/_dev/signup', async (req, res, next) => {
  if (process.env.ALLOW_DEV_SIGNUP !== '1') {
    res.status(404).end();
    return;
  }
  try {
    const Input = z.object({
      email: z.string().email(),
      password: z.string().min(8),
      name: z.string().min(1),
      tenantId: z.string(),
      role: z.enum(['Owner','Admin','Provider','Reviewer']).default('Provider'),
    });
    const body = Input.parse(req.body);
    const id = newId('usr');
    const hash = await hashPassword(body.password);
    // users is NOT under RLS.
    await query(
      `INSERT INTO users (id, tenant_id, email, password_hash, name, role)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [id, body.tenantId, body.email, hash, body.name, body.role],
    );
    res.json({ id });
  } catch (err) { next(err); }
});

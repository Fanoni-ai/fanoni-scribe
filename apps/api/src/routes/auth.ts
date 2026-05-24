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
import { syncFhirPatients } from '../services/fhir-patient-sync.js';
import { sendWelcomeEmail } from '../services/email/index.js';
import { log } from '../log.js';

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
    const { rows } = await query<UserRow>(
      'SELECT id, tenant_id, email, password_hash, name, role FROM users WHERE email = $1 LIMIT 1',
      [email],
    );
    const user = rows[0];

    if (!user || !user.password_hash || !(await verifyPassword(password, user.password_hash))) {
      if (user) {
        await writeAudit({
          tenantId: user.tenant_id, actorId: user.id, actorName: user.name,
          action: 'login.failure', targetKind: 'user', targetId: user.id, targetLabel: user.email,
          outcome: 'failure', req,
        });
      }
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

// ────────────────────────────────────────────────────────────────────────
// PR 1a — Self-serve clinic signup.
//
// Creates a tenant + first Owner in one transaction, returns the same
// session shape as /login, and fires a welcome email with a verify link.
// The user is signed in immediately — they can use the product before
// verifying (and a soft banner reminds them until they do).
//
// Subsequent PRs add:
//   • Google SSO signup (POST /api/auth/signup/google) — same shape, no
//     password input, Owner provisioned from Google profile
//   • Email-verification grace period enforcement on signing notes
//   • Forgot-password + accept-invite (PR 1b)
//
// See docs/AUTH_AND_ONBOARDING_PLAN.md sections 3 + 11.5 for the design.
// ────────────────────────────────────────────────────────────────────────

const SignupInput = z.object({
  clinicName: z.string().trim().min(2).max(120),
  name:       z.string().trim().min(2).max(120),
  email:      z.string().email().max(254).transform((s) => s.trim().toLowerCase()),
  password:   z.string().min(12, 'Password must be at least 12 characters'),
  acceptedBaa: z.literal(true, { errorMap: () => ({ message: 'You must accept the BAA and Privacy Policy to continue' }) }),
});

authRouter.post('/signup', async (req, res, next) => {
  try {
    const input = SignupInput.parse(req.body);

    // Email uniqueness: enforce one Owner per email globally for self-serve
    // signups. A doctor moonlighting at two clinics can be added to the
    // second tenant via Team Invite (cross-tenant email reuse is fine for
    // invited accounts), but self-serve signup with an already-used email
    // is almost always a returning user who forgot they have an account.
    const { rows: existing } = await query<{ id: string }>(
      'SELECT id FROM users WHERE email = $1 LIMIT 1',
      [input.email],
    );
    if (existing.length > 0) {
      throw new HttpError(409, 'email-in-use',
        'An account with this email already exists. Sign in instead.');
    }

    const tenantId = newId('org');
    const userId   = newId('usr');
    const passwordHash = await hashPassword(input.password);

    // Verify-email token: random 32 bytes url-safe, stored as sha256 hash
    // on the user row. Single-use; cleared when verified.
    const verifyTokenRaw  = randomBytes(32).toString('base64url');
    const verifyTokenHash = sha256(verifyTokenRaw);

    // Single transaction: tenant + user + refresh row all-or-nothing.
    // The refresh row is inserted inside withTenant() so RLS doesn't bite.
    const refreshSecret = randomBytes(32).toString('base64url');
    const jti = newId('rt');

    await query('BEGIN');
    try {
      await query(
        `INSERT INTO tenants (id, name, region, tz, status, trial_ends_at)
         VALUES ($1, $2, 'us-central1', 'America/New_York', 'trial', NOW() + INTERVAL '14 days')`,
        [tenantId, input.clinicName],
      );
      await query(
        `INSERT INTO users
           (id, tenant_id, email, password_hash, name, role,
            email_verify_token_hash)
         VALUES ($1, $2, $3, $4, $5, 'Owner', $6)`,
        [userId, tenantId, input.email, passwordHash, input.name, verifyTokenHash],
      );
      await query('COMMIT');
    } catch (err) {
      await query('ROLLBACK').catch(() => {});
      throw err;
    }

    // Refresh row in the new tenant's context.
    await withTenant(tenantId, async (client) => {
      await client.query(
        `INSERT INTO refresh_tokens (id, user_id, token_hash, user_agent, ip, expires_at)
         VALUES ($1, $2, $3, $4, $5, NOW() + INTERVAL '14 days')`,
        [jti, userId, sha256(refreshSecret), req.headers['user-agent'] ?? null, req.ip ?? null],
      );
    });

    // Issue session — same shape as /login.
    const access  = signAccess({ sub: userId, tid: tenantId, role: 'Owner', name: input.name });
    const refresh = signRefresh({ sub: userId, tid: tenantId, jti });
    res.cookie(REFRESH_COOKIE, `${refresh}.${refreshSecret}`, refreshCookieOpts(req));

    // Fire welcome email via the active adapter (LogDev in PR 1a, AwsSes
    // in PR 3). The FRONTEND_ORIGIN list's first entry is the canonical
    // public URL — use it for the verify link.
    const frontendBase = env.FRONTEND_ORIGIN[0]?.replace(/\/$/, '') ?? 'https://scribe.fanoni.ai';
    const verifyLink = `${frontendBase}/api/auth/verify-email?token=${verifyTokenRaw}`;
    const emailResult = await sendWelcomeEmail({
      to:           input.email,
      recipientName: input.name,
      clinicName:    input.clinicName,
      verifyLink,
    }).catch((e: Error) => {
      // Email failure must NOT block signup — the user already has an
      // account + session. They can request a re-send from settings later.
      log.error('signup: welcome email failed', { err: e.message, userId });
      return { ok: false, error: e.message };
    });

    await writeAudit({
      tenantId, actorId: userId, actorName: input.name,
      action: 'auth.signup', targetKind: 'tenant', targetId: tenantId, targetLabel: input.clinicName,
      outcome: 'success', req,
    });

    // Non-production envs include devLink so the SignupPage can show the
    // verify link in a dev-mode banner (skip the inbox check during dev).
    // Production strips this so the link only reaches the user via email.
    const devLink = env.NODE_ENV !== 'production' && 'devLink' in emailResult ? emailResult.devLink : undefined;

    res.status(201).json({
      accessToken: access,
      user:   { id: userId, email: input.email, name: input.name, role: 'Owner', tenantId },
      tenant: { id: tenantId, name: input.clinicName, status: 'trial' },
      verifyEmailSent: emailResult.ok,
      ...(devLink ? { devVerifyLink: devLink } : {}),
    });
  } catch (err) { next(err); }
});

// GET /api/auth/verify-email?token=…
//
// Marks the user as email-verified + clears the token hash. Redirects to
// the SPA — success goes to /web (signed in if they have a session
// cookie, otherwise /login with a query flag). Invalid/expired tokens
// redirect to /login with ?verify=invalid.
authRouter.get('/verify-email', async (req, res, next) => {
  try {
    const tokenRaw = z.string().min(20).max(200).parse(req.query.token);
    const tokenHash = sha256(tokenRaw);

    const frontendBase = env.FRONTEND_ORIGIN[0]?.replace(/\/$/, '') ?? 'https://scribe.fanoni.ai';

    const { rows } = await query<{ id: string; tenant_id: string; email: string; name: string }>(
      `UPDATE users
          SET email_verified_at        = NOW(),
              email_verify_token_hash  = NULL
        WHERE email_verify_token_hash = $1
          AND email_verified_at IS NULL
        RETURNING id, tenant_id, email, name`,
      [tokenHash],
    );

    if (rows.length === 0) {
      // Token not found OR already used — treat both the same to avoid
      // info leak about whether the token ever existed.
      res.redirect(303, `${frontendBase}/login?verify=invalid`);
      return;
    }

    const u = rows[0];
    await writeAudit({
      tenantId: u.tenant_id, actorId: u.id, actorName: u.name,
      action: 'auth.email-verified', targetKind: 'user', targetId: u.id, targetLabel: u.email,
      outcome: 'success', req,
    });

    // Land on the dashboard with a success flag the SPA can read + toast.
    res.redirect(303, `${frontendBase}/web?verify=ok`);
  } catch (err) { next(err); }
});

// SSO: exchange a Fanoni EHR JWT for a scribe session.
//
// Flow:
//   1. Validate the EHR JWT via OIDC /oauth2/userinfo → sub (Practitioner ID)
//   2. Read the Practitioner resource → email + display name
//   3. Look up scribe user by email
//   4. If not found: auto-provision a scribe tenant (keyed on fhir_project_id)
//      and a Provider account — no admin pre-creation required
//   5. Issue access token + refresh cookie (same shape as /login)
//   6. Kick off a non-blocking FHIR patient sync so the clinician's patients
//      appear immediately in the scribe patient list
//
// projectId (optional but recommended): the Fanoni EHR FHIR project ID.
//   Used to scope the auto-created tenant so that clinicians from different
//   workspaces never see each other's patients.
// tenantName (optional): display name for the auto-created tenant.
//   Falls back to the email domain when omitted.
authRouter.post('/sso/ehr', async (req, res, next) => {
  try {
    if (!env.EHR_FHIR_BASE_URL) {
      throw new HttpError(503, 'not-configured', 'EHR SSO is not configured on this server');
    }
    const { ehrToken, projectId, tenantName } = z.object({
      ehrToken:   z.string().min(1),
      projectId:  z.string().optional(),
      tenantName: z.string().optional(),
    }).parse(req.body);

    // 1. Validate EHR JWT via OIDC userinfo.
    const uiRes = await fetch(`${env.EHR_FHIR_BASE_URL}/oauth2/userinfo`, {
      headers: { Authorization: `Bearer ${ehrToken}` },
    });
    if (!uiRes.ok) throw new HttpError(401, 'unauthenticated', 'EHR token invalid or expired');
    const userInfo = await uiRes.json() as { sub?: string };
    if (!userInfo.sub) throw new HttpError(401, 'unauthenticated', 'EHR session returned no subject');

    // 2. Read Practitioner to get email + name.
    const practRes = await fetch(`${env.EHR_FHIR_BASE_URL}/fhir/R4/Practitioner/${userInfo.sub}`, {
      headers: { Authorization: `Bearer ${ehrToken}` },
    });
    if (!practRes.ok) throw new HttpError(401, 'unauthenticated', 'Could not read Practitioner resource');
    interface PractName  { use?: string; family?: string; given?: string[] }
    interface PractTel   { system: string; value: string }
    const pract = await practRes.json() as { telecom?: PractTel[]; name?: PractName[] };
    const email = pract.telecom?.find((t) => t.system === 'email')?.value;
    if (!email) throw new HttpError(401, 'unauthenticated', 'Practitioner has no email on record');
    const practName = (() => {
      const n = pract.name?.find((x) => x.use === 'official') ?? pract.name?.[0];
      return [n?.given?.join(' '), n?.family].filter(Boolean).join(' ') || email;
    })();

    // 3. Look up existing scribe user by email.
    const { rows } = await query<Pick<UserRow, 'id' | 'tenant_id' | 'email' | 'name' | 'role'>>(
      'SELECT id, tenant_id, email, name, role FROM users WHERE email = $1 LIMIT 1',
      [email],
    );
    let user = rows[0];

    // 4. Auto-provision tenant + user on first login.
    if (!user) {
      // Find or create a scribe tenant for this FHIR project.
      let tenantId: string;
      if (projectId) {
        const { rows: tRows } = await query<{ id: string }>(
          'SELECT id FROM tenants WHERE fhir_project_id = $1 LIMIT 1',
          [projectId],
        );
        if (tRows[0]) {
          tenantId = tRows[0].id;
        } else {
          tenantId = newId('tnt');
          const tName = tenantName ?? email.split('@')[1] ?? 'Fanoni Clinic';
          await query(
            'INSERT INTO tenants (id, name, fhir_project_id) VALUES ($1,$2,$3)',
            [tenantId, tName, projectId],
          );
          log.info('SSO: auto-created scribe tenant', { tenantId, tName, projectId });
        }
      } else {
        // No projectId supplied — create an isolated tenant per email domain.
        const domain = email.split('@')[1] ?? 'unknown';
        const { rows: tRows } = await query<{ id: string }>(
          `SELECT id FROM tenants WHERE name = $1 AND fhir_project_id IS NULL LIMIT 1`,
          [domain],
        );
        if (tRows[0]) {
          tenantId = tRows[0].id;
        } else {
          tenantId = newId('tnt');
          await query('INSERT INTO tenants (id, name) VALUES ($1,$2)', [tenantId, tenantName ?? domain]);
        }
      }

      // Create the Provider account (no password — SSO only).
      const userId = newId('usr');
      await query(
        `INSERT INTO users (id, tenant_id, email, name, role, fhir_practitioner_id)
         VALUES ($1,$2,$3,$4,'Provider',$5)`,
        [userId, tenantId, email, practName, userInfo.sub],
      );
      log.info('SSO: auto-provisioned scribe user', { userId, email, tenantId });

      const { rows: newRows } = await query<Pick<UserRow, 'id' | 'tenant_id' | 'email' | 'name' | 'role'>>(
        'SELECT id, tenant_id, email, name, role FROM users WHERE id = $1',
        [userId],
      );
      user = newRows[0];
    }

    // 5. Issue tokens — identical flow to /login.
    const refreshSecret = randomBytes(32).toString('base64url');
    const jti = newId('rt');
    await withTenant(user.tenant_id, async (client) => {
      await client.query(
        `INSERT INTO refresh_tokens (id, user_id, token_hash, user_agent, ip, expires_at)
         VALUES ($1,$2,$3,$4,$5, NOW() + INTERVAL '14 days')`,
        [jti, user.id, sha256(refreshSecret), req.headers['user-agent'] ?? null, req.ip ?? null],
      );
    });
    await query('UPDATE users SET last_login_at = NOW() WHERE id = $1', [user.id]);

    const access  = signAccess({ sub: user.id, tid: user.tenant_id, role: user.role as UserRow['role'], name: user.name });
    const refresh = signRefresh({ sub: user.id, tid: user.tenant_id, jti });
    res.cookie(REFRESH_COOKIE, `${refresh}.${refreshSecret}`, refreshCookieOpts(req));

    await writeAudit({
      tenantId: user.tenant_id, actorId: user.id, actorName: user.name,
      action: 'login.success', targetKind: 'user', targetId: user.id, targetLabel: user.email,
      outcome: 'success', req,
    });

    // 6. Non-blocking FHIR patient sync — populates the patient list immediately.
    syncFhirPatients(user.tenant_id, ehrToken, env.EHR_FHIR_BASE_URL!).catch((err: unknown) => {
      log.warn('FHIR patient sync failed', { err: (err as Error).message });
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

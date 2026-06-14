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
import {
  sendWelcomeEmail,
  sendForgotPasswordEmail,
  sendInviteEmail,
  sendPasswordChangedEmail,
} from '../services/email/index.js';
import { verifyGoogleIdToken, isGoogleOauthConfigured } from '../services/google-oauth.js';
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
  status?: 'active' | 'deactivated';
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
      'SELECT id, tenant_id, email, password_hash, name, role, status FROM users WHERE email = $1 LIMIT 1',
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

    // #67 — deactivated accounts cannot authenticate. Same opaque message as a
    // bad password so we don't leak which addresses are deactivated.
    if (user.status === 'deactivated') {
      await writeAudit({
        tenantId: user.tenant_id, actorId: user.id, actorName: user.name,
        action: 'login.failure', targetKind: 'user', targetId: user.id, targetLabel: user.email,
        outcome: 'failure', req,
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

// ────────────────────────────────────────────────────────────────────────
// PR 1c — Google SSO (sign in + sign up via "Continue with Google").
//
// Two endpoints, same Google ID token, opposite intent:
//   • POST /api/auth/sso/google      — sign in EXISTING user. Match by
//                                       google_sub first (already bound),
//                                       fall back to email. Returns 404 if
//                                       no Scribe account exists for this
//                                       Google email — frontend redirects
//                                       to /signup with the email pre-filled.
//   • POST /api/auth/signup/google   — create NEW tenant + Owner from a
//                                       Google profile. clinicName is the
//                                       only field the user has to type;
//                                       email + name + google_sub come
//                                       from the token.
//
// Both verify the token via services/google-oauth.ts. Both issue the same
// session shape as /login (access token + refresh cookie). Audit events
// distinguish 'auth.signin.google' vs 'auth.signup.google'.
//
// When GOOGLE_OAUTH_CLIENT_ID isn't configured, both return 503. The
// SignupPage + LoginPage detect the 503 and show a helpful "needs setup"
// message instead of a generic error.
// ────────────────────────────────────────────────────────────────────────

const SsoGoogleInput = z.object({
  googleIdToken: z.string().min(20),
});

authRouter.post('/sso/google', async (req, res, next) => {
  try {
    const { googleIdToken } = SsoGoogleInput.parse(req.body);
    const identity = await verifyGoogleIdToken(googleIdToken);

    // Look up by google_sub first (bound previously), then fall back to
    // email. Both are unique. If matched by email + sub is NULL, we bind
    // the sub now for the next sign-in.
    const { rows } = await query<UserRow & { google_sub: string | null; status: string }>(
      `SELECT id, tenant_id, email, password_hash, name, role,
              google_sub,
              COALESCE(status, 'active') AS status
         FROM users
        WHERE google_sub = $1 OR email = $2
        LIMIT 1`,
      [identity.googleSub, identity.email],
    );
    const user = rows[0];

    if (!user) {
      // No account — frontend will offer Sign-up.
      throw new HttpError(404, 'no-account',
        `No Fanoni Scribe account for ${identity.email}. Create a clinic instead?`);
    }
    if (user.status === 'deactivated') {
      throw new HttpError(401, 'unauthenticated', 'Invalid email or password');
    }

    // First-time Google sign-in for this email → bind the sub.
    if (!user.google_sub) {
      await query('UPDATE users SET google_sub = $1 WHERE id = $2',
        [identity.googleSub, user.id]);
    }

    // Issue session — identical shape to /login.
    const refreshSecret = randomBytes(32).toString('base64url');
    const jti = newId('rt');
    await withTenant(user.tenant_id, async (client) => {
      await client.query(
        `INSERT INTO refresh_tokens (id, user_id, token_hash, user_agent, ip, expires_at)
         VALUES ($1, $2, $3, $4, $5, NOW() + INTERVAL '14 days')`,
        [jti, user.id, sha256(refreshSecret), req.headers['user-agent'] ?? null, req.ip ?? null],
      );
    });
    await query('UPDATE users SET last_login_at = NOW() WHERE id = $1', [user.id]);

    const access  = signAccess({ sub: user.id, tid: user.tenant_id, role: user.role, name: user.name });
    const refresh = signRefresh({ sub: user.id, tid: user.tenant_id, jti });
    res.cookie(REFRESH_COOKIE, `${refresh}.${refreshSecret}`, refreshCookieOpts(req));

    await writeAudit({
      tenantId: user.tenant_id, actorId: user.id, actorName: user.name,
      action: 'login.success', targetKind: 'user', targetId: user.id, targetLabel: user.email,
      outcome: 'success', req, meta: { via: 'google' },
    });

    res.json({
      accessToken: access,
      user: { id: user.id, email: user.email, name: user.name, role: user.role, tenantId: user.tenant_id },
    });
  } catch (err) { next(err); }
});

const SignupGoogleInput = z.object({
  googleIdToken: z.string().min(20),
  clinicName:    z.string().trim().min(2).max(120),
  acceptedBaa:   z.literal(true, { errorMap: () => ({ message: 'You must accept the BAA and Privacy Policy to continue' }) }),
});

authRouter.post('/signup/google', async (req, res, next) => {
  try {
    const input = SignupGoogleInput.parse(req.body);
    const identity = await verifyGoogleIdToken(input.googleIdToken);

    // Existing-account collision: same email already has a Scribe user
    // anywhere → 409 with a "sign in instead" pointer.
    const { rows: existing } = await query<{ id: string }>(
      'SELECT id FROM users WHERE email = $1 OR google_sub = $2 LIMIT 1',
      [identity.email, identity.googleSub],
    );
    if (existing.length > 0) {
      throw new HttpError(409, 'email-in-use',
        'A Fanoni Scribe account already exists for this Google email. Sign in instead.');
    }

    const tenantId = newId('org');
    const userId   = newId('usr');
    // Google already verified the email, so we mark verified immediately —
    // no welcome-email link required. Still log the signup event.
    const userName = identity.name?.trim() || identity.email.split('@')[0];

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
            google_sub, email_verified_at)
         VALUES ($1, $2, $3, NULL, $4, 'Owner', $5, NOW())`,
        [userId, tenantId, identity.email, userName, identity.googleSub],
      );
      await query('COMMIT');
    } catch (err) {
      await query('ROLLBACK').catch(() => {});
      throw err;
    }

    const refreshSecret = randomBytes(32).toString('base64url');
    const jti = newId('rt');
    await withTenant(tenantId, async (client) => {
      await client.query(
        `INSERT INTO refresh_tokens (id, user_id, token_hash, user_agent, ip, expires_at)
         VALUES ($1, $2, $3, $4, $5, NOW() + INTERVAL '14 days')`,
        [jti, userId, sha256(refreshSecret), req.headers['user-agent'] ?? null, req.ip ?? null],
      );
    });

    const access  = signAccess({ sub: userId, tid: tenantId, role: 'Owner', name: userName });
    const refresh = signRefresh({ sub: userId, tid: tenantId, jti });
    res.cookie(REFRESH_COOKIE, `${refresh}.${refreshSecret}`, refreshCookieOpts(req));

    await writeAudit({
      tenantId, actorId: userId, actorName: userName,
      action: 'auth.signup', targetKind: 'tenant', targetId: tenantId, targetLabel: input.clinicName,
      outcome: 'success', req, meta: { via: 'google' },
    });

    res.status(201).json({
      accessToken: access,
      user:   { id: userId, email: identity.email, name: userName, role: 'Owner', tenantId },
      tenant: { id: tenantId, name: input.clinicName, status: 'trial' },
      // Google already verified — no inbox check needed.
      verifyEmailSent: false,
    });
  } catch (err) { next(err); }
});

// Frontend asks /api/auth/sso/google/status to know whether to render
// the "Continue with Google" button (vs a "needs setup" stub).
authRouter.get('/sso/google/status', async (_req, res) => {
  res.json({ configured: isGoogleOauthConfigured() });
});

// ────────────────────────────────────────────────────────────────────────
// PR 1b — Forgot password + reset password.
//
// Forgot password (POST /forgot-password):
//   • Always returns 200 — no enumeration leak about whether email exists
//   • Creates a `password_resets` row when the email matches a user,
//     fires sendForgotPasswordEmail with a 30-min link
//   • Rate-limited at the Express layer (10/hr per IP — sensible default)
//
// Reset password (POST /reset-password):
//   • Validates the raw token by hashing + looking it up in password_resets
//   • Single-use: marks `used_at = NOW()` atomically
//   • Invalidates ALL existing refresh tokens for the user (forces re-auth
//     everywhere)
//   • Fires sendPasswordChangedEmail for the audit trail
//   • Returns a fresh session — user is signed in immediately
//
// See docs/AUTH_AND_ONBOARDING_PLAN.md §6.
// ────────────────────────────────────────────────────────────────────────

const ForgotPasswordInput = z.object({
  email: z.string().email().max(254).transform((s) => s.trim().toLowerCase()),
});

authRouter.post('/forgot-password', async (req, res, next) => {
  try {
    const { email } = ForgotPasswordInput.parse(req.body);

    // Look up the user — but never reveal whether we found one.
    const { rows } = await query<{
      id: string; tenant_id: string; name: string; tenant_name: string;
    }>(
      `SELECT u.id, u.tenant_id, u.name, t.name AS tenant_name
         FROM users u
         JOIN tenants t ON t.id = u.tenant_id
        WHERE u.email = $1
          AND COALESCE(u.status, 'active') = 'active'
        LIMIT 1`,
      [email],
    );
    const user = rows[0];

    if (user) {
      // 32-byte raw token → sha256 hash on the row. 30-min expiry.
      const tokenRaw = randomBytes(32).toString('base64url');
      const tokenHash = sha256(tokenRaw);
      const resetId = newId('pwr');
      await query(
        `INSERT INTO password_resets (id, user_id, token_hash, ip, user_agent, expires_at)
         VALUES ($1, $2, $3, $4, $5, NOW() + INTERVAL '30 minutes')`,
        [resetId, user.id, tokenHash, req.ip ?? null, req.headers['user-agent'] ?? null],
      );

      const frontendBase = env.FRONTEND_ORIGIN[0]?.replace(/\/$/, '') ?? 'https://scribe.fanoni.ai';
      const resetLink = `${frontendBase}/reset-password?token=${tokenRaw}`;

      await sendForgotPasswordEmail({
        to:           email,
        recipientName: user.name,
        clinicName:    user.tenant_name,
        resetLink,
        requestedAt:   new Date(),
        requestIp:     req.ip ?? undefined,
      }).catch((e: Error) => {
        // Email failure is logged but doesn't fail the request — we still
        // need to return 200 to keep the enumeration-safe contract.
        log.error('forgot-password: email send failed', { err: e.message, userId: user.id });
      });

      await writeAudit({
        tenantId: user.tenant_id, actorId: user.id, actorName: user.name,
        action: 'auth.password-reset-requested', targetKind: 'user', targetId: user.id, targetLabel: email,
        outcome: 'success', req,
      });
    } else {
      // No user — still log so admins can spot spray attacks. Use NULL
      // tenant since we don't know who they meant.
      log.info('forgot-password: unknown email', { email });
    }

    // ALWAYS return 200 with the same message regardless of whether the
    // email exists. Frontend says "if X is on Scribe, check your inbox."
    res.json({ ok: true });
  } catch (err) { next(err); }
});

const ResetPasswordInput = z.object({
  token:    z.string().min(20).max(200),
  password: z.string().min(12, 'Password must be at least 12 characters'),
});

authRouter.post('/reset-password', async (req, res, next) => {
  try {
    const { token, password } = ResetPasswordInput.parse(req.body);
    const tokenHash = sha256(token);
    const newPasswordHash = await hashPassword(password);

    // Atomic redemption: mark used_at + look up the user in one tx.
    // RETURNING user_id + tenant_id so we can issue a session.
    const { rows: redeemed } = await query<{ user_id: string }>(
      `UPDATE password_resets
          SET used_at = NOW()
        WHERE token_hash = $1
          AND used_at IS NULL
          AND expires_at > NOW()
        RETURNING user_id`,
      [tokenHash],
    );
    if (redeemed.length === 0) {
      throw new HttpError(400, 'invalid-token',
        'This reset link is invalid or expired. Request a new one.');
    }
    const userId = redeemed[0].user_id;

    // Update password + invalidate all existing refresh tokens for this
    // user — anyone who had a stolen session loses it on the next request.
    const { rows: users } = await query<{
      tenant_id: string; email: string; name: string; tenant_name: string;
    }>(
      `UPDATE users
          SET password_hash = $2
        WHERE id = $1
        RETURNING (SELECT name FROM tenants WHERE id = tenant_id) AS tenant_name,
                  tenant_id, email, name`,
      [userId, newPasswordHash],
    );
    const u = users[0];

    await withTenant(u.tenant_id, async (client) => {
      await client.query(
        `UPDATE refresh_tokens SET revoked_at = NOW()
          WHERE user_id = $1 AND revoked_at IS NULL`,
        [userId],
      );
    });

    // Fresh session for the just-reset user.
    const refreshSecret = randomBytes(32).toString('base64url');
    const jti = newId('rt');
    await withTenant(u.tenant_id, async (client) => {
      await client.query(
        `INSERT INTO refresh_tokens (id, user_id, token_hash, user_agent, ip, expires_at)
         VALUES ($1, $2, $3, $4, $5, NOW() + INTERVAL '14 days')`,
        [jti, userId, sha256(refreshSecret), req.headers['user-agent'] ?? null, req.ip ?? null],
      );
    });

    // Read user role for the JWT claim.
    const { rows: rolerow } = await query<{ role: 'Owner' | 'Admin' | 'Provider' | 'Reviewer' }>(
      'SELECT role FROM users WHERE id = $1',
      [userId],
    );
    const role = rolerow[0]?.role ?? 'Provider';

    const access  = signAccess({ sub: userId, tid: u.tenant_id, role, name: u.name });
    const refresh = signRefresh({ sub: userId, tid: u.tenant_id, jti });
    res.cookie(REFRESH_COOKIE, `${refresh}.${refreshSecret}`, refreshCookieOpts(req));

    // Audit email — "your password was changed". Always sent, can't be
    // disabled (per docs/AUTH_AND_ONBOARDING_PLAN §17 template 4).
    await sendPasswordChangedEmail({
      to:           u.email,
      recipientName: u.name,
      clinicName:    u.tenant_name,
      changedAt:    new Date(),
      changedFromIp: req.ip ?? undefined,
      via:          'reset-link',
    }).catch((e: Error) => {
      log.error('reset-password: changed-email send failed', { err: e.message, userId });
    });

    await writeAudit({
      tenantId: u.tenant_id, actorId: userId, actorName: u.name,
      action: 'auth.password-reset-completed', targetKind: 'user', targetId: userId, targetLabel: u.email,
      outcome: 'success', req,
    });

    res.json({
      accessToken: access,
      user: { id: userId, email: u.email, name: u.name, role, tenantId: u.tenant_id },
    });
  } catch (err) { next(err); }
});

// ────────────────────────────────────────────────────────────────────────
// PR 1b — Team invitations (recipient-side).
//
// GET /invite/:token  — preview info for /accept-invite page (inviter
//                       name + clinic + role). NO auth required —
//                       holder of the token can see this.
// POST /accept-invite — invitee sets password OR signs in with Google to
//                       redeem the invite. Token marked accepted_at,
//                       linked to the freshly-created user_id. Returns
//                       a session (same shape as /login).
//
// Inviter-side endpoints (POST /api/team/invite + GET /api/team/invites
// + DELETE /api/team/invites/:id + POST /:id/resend) live in routes/team.ts
// alongside the existing team list endpoint.
//
// See docs/AUTH_AND_ONBOARDING_PLAN.md §7.
// ────────────────────────────────────────────────────────────────────────

authRouter.get('/invite/:token', async (req, res, next) => {
  try {
    const token = z.string().min(20).max(200).parse(req.params.token);
    const tokenHash = sha256(token);

    const { rows } = await query<{
      tenant_id: string; clinic_name: string; email: string; name: string; role: string;
      inviter_name: string; inviter_email: string;
      accepted_at: string | null; cancelled_at: string | null; expires_at: string;
    }>(
      `SELECT ti.tenant_id, t.name AS clinic_name,
              ti.email, ti.name, ti.role,
              u.name AS inviter_name, u.email AS inviter_email,
              ti.accepted_at, ti.cancelled_at, ti.expires_at
         FROM team_invites ti
         JOIN tenants t ON t.id = ti.tenant_id
         JOIN users   u ON u.id = ti.invited_by
        WHERE ti.token_hash = $1`,
      [tokenHash],
    );
    const inv = rows[0];

    if (!inv) {
      throw new HttpError(404, 'invite-not-found',
        'This invitation link is invalid. Ask whoever invited you to resend it.');
    }
    if (inv.cancelled_at) {
      throw new HttpError(410, 'invite-cancelled',
        'This invitation was cancelled. Ask whoever invited you to send a new one.');
    }
    if (inv.accepted_at) {
      throw new HttpError(410, 'invite-accepted',
        'This invitation was already accepted. Sign in instead.');
    }
    if (new Date(inv.expires_at) <= new Date()) {
      throw new HttpError(410, 'invite-expired',
        'This invitation expired. Ask whoever invited you to send a new one.');
    }

    res.json({
      clinic:  { id: inv.tenant_id, name: inv.clinic_name },
      invitee: { email: inv.email, name: inv.name, role: inv.role },
      inviter: { name: inv.inviter_name, email: inv.inviter_email },
      expiresAt: inv.expires_at,
    });
  } catch (err) { next(err); }
});

const AcceptInviteInput = z.object({
  token: z.string().min(20).max(200),
  password: z.string().min(12).optional(),
  googleIdToken: z.string().min(20).optional(),
}).refine(
  (v) => !!v.password !== !!v.googleIdToken,
  { message: 'Provide either password OR googleIdToken, not both' },
);

authRouter.post('/accept-invite', async (req, res, next) => {
  try {
    const input = AcceptInviteInput.parse(req.body);
    const tokenHash = sha256(input.token);

    // Re-fetch + revalidate the invite (defensive — the preview endpoint
    // doesn't atomically reserve it).
    const { rows: invs } = await query<{
      id: string; tenant_id: string; email: string; name: string; role: 'Owner' | 'Admin' | 'Provider' | 'Reviewer';
      accepted_at: string | null; cancelled_at: string | null; expires_at: string;
    }>(
      `SELECT id, tenant_id, email, name, role, accepted_at, cancelled_at, expires_at
         FROM team_invites WHERE token_hash = $1`,
      [tokenHash],
    );
    const inv = invs[0];
    if (!inv) throw new HttpError(404, 'invite-not-found', 'Invalid invitation.');
    if (inv.cancelled_at)   throw new HttpError(410, 'invite-cancelled', 'This invitation was cancelled.');
    if (inv.accepted_at)    throw new HttpError(410, 'invite-accepted', 'This invitation was already accepted.');
    if (new Date(inv.expires_at) <= new Date()) {
      throw new HttpError(410, 'invite-expired', 'This invitation expired.');
    }

    // Validate the auth method:
    // - password path: hash + create user
    // - google path: verify ID token, MUST match invite email, set google_sub
    let passwordHash: string | null = null;
    let googleSub: string | null = null;
    let emailVerifiedAt: string | null = null;

    if (input.password) {
      passwordHash = await hashPassword(input.password);
      // Email is not Google-verified — leave email_verified_at NULL.
      // Subsequent welcome email could fire (we skip for now — invite
      // implies the inviter trusts the email).
      emailVerifiedAt = null;
    } else if (input.googleIdToken) {
      const identity = await verifyGoogleIdToken(input.googleIdToken);
      if (identity.email !== inv.email.toLowerCase()) {
        throw new HttpError(400, 'email-mismatch',
          `Sign in with ${inv.email} on Google — you signed in with ${identity.email}.`);
      }
      googleSub = identity.googleSub;
      emailVerifiedAt = 'NOW()'; // sentinel — substituted below
    }

    // Create the user + mark invite accepted in one transaction.
    const userId = newId('usr');
    await query('BEGIN');
    try {
      // Conflict on (tenant_id, email) — if the user was added some
      // other way since the invite was created, treat as already-on-team
      // and accept the invite without minting a duplicate user.
      const { rows: existing } = await query<{ id: string }>(
        `SELECT id FROM users WHERE tenant_id = $1 AND email = $2`,
        [inv.tenant_id, inv.email],
      );
      const actualUserId = existing[0]?.id ?? userId;
      if (!existing[0]) {
        await query(
          `INSERT INTO users
             (id, tenant_id, email, password_hash, name, role, google_sub, email_verified_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7,
                   ${emailVerifiedAt === 'NOW()' ? 'NOW()' : 'NULL'})`,
          [userId, inv.tenant_id, inv.email, passwordHash, inv.name, inv.role, googleSub],
        );
      }
      await query(
        `UPDATE team_invites
            SET accepted_at = NOW(),
                user_id     = $1
          WHERE id = $2`,
        [actualUserId, inv.id],
      );
      await query('COMMIT');
    } catch (err) {
      await query('ROLLBACK').catch(() => {});
      throw err;
    }

    // Re-read the user row to get the real userId (might differ from
    // `userId` if we matched an existing one).
    const { rows: usrows } = await query<{ id: string; name: string; role: 'Owner' | 'Admin' | 'Provider' | 'Reviewer' }>(
      `SELECT id, name, role FROM users WHERE tenant_id = $1 AND email = $2`,
      [inv.tenant_id, inv.email],
    );
    const u = usrows[0];

    // Issue session — same shape as /login.
    const refreshSecret = randomBytes(32).toString('base64url');
    const jti = newId('rt');
    await withTenant(inv.tenant_id, async (client) => {
      await client.query(
        `INSERT INTO refresh_tokens (id, user_id, token_hash, user_agent, ip, expires_at)
         VALUES ($1, $2, $3, $4, $5, NOW() + INTERVAL '14 days')`,
        [jti, u.id, sha256(refreshSecret), req.headers['user-agent'] ?? null, req.ip ?? null],
      );
    });

    const access  = signAccess({ sub: u.id, tid: inv.tenant_id, role: u.role, name: u.name });
    const refresh = signRefresh({ sub: u.id, tid: inv.tenant_id, jti });
    res.cookie(REFRESH_COOKIE, `${refresh}.${refreshSecret}`, refreshCookieOpts(req));

    await writeAudit({
      tenantId: inv.tenant_id, actorId: u.id, actorName: u.name,
      action: 'team.invite-accepted', targetKind: 'user', targetId: u.id, targetLabel: inv.email,
      outcome: 'success', req, meta: { inviteId: inv.id, via: input.password ? 'password' : 'google' },
    });

    res.status(201).json({
      accessToken: access,
      user: { id: u.id, email: inv.email, name: u.name, role: u.role, tenantId: inv.tenant_id },
      tenant: { id: inv.tenant_id },
    });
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
    const { rows } = await query<Pick<UserRow, 'id' | 'tenant_id' | 'email' | 'name' | 'role' | 'status'>>(
      'SELECT id, tenant_id, email, name, role, status FROM users WHERE email = $1 LIMIT 1',
      [email],
    );
    let user = rows[0];

    // #67 — a deactivated account cannot sign in via SSO either.
    if (user?.status === 'deactivated') {
      throw new HttpError(401, 'unauthenticated', 'This account has been deactivated.');
    }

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
        // #74 — SECURITY: never auto-provision a tenant keyed by email domain.
        // Two unrelated clinics that both use, e.g., gmail.com would otherwise
        // merge into one tenant and cross-expose PHI. A new clinic can only be
        // auto-provisioned when the EHR supplies a projectId to bind the tenant
        // to (fhir_project_id). Without it we refuse rather than guess.
        throw new HttpError(
          400, 'projectId-required',
          'A projectId is required to provision a new clinic via EHR SSO. ' +
          'Pre-provision the Practitioner, or supply the FHIR projectId.',
        );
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
        'SELECT id, tenant_id, email, password_hash, name, role, status FROM users WHERE id = $1',
        [claims.sub],
      );
      const u = user.rows[0];
      if (!u) throw new HttpError(401, 'unauthenticated', 'User not found');
      // #67 — a deactivated user's outstanding refresh token must not mint new
      // access tokens. Revoke all their tokens so the session dies everywhere.
      if (u.status === 'deactivated') {
        await client.query('UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL', [claims.sub]);
        throw new HttpError(401, 'unauthenticated', 'User not found');
      }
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
    const { rows } = await query<UserRow & { last_login_at: string | null; phone: string | null; specialty: string | null }>(
      `SELECT id, tenant_id, email, name, role, last_login_at, phone, specialty, password_hash
       FROM users WHERE id = $1`,
      [req.user!.sub],
    );
    const u = rows[0];
    if (!u) throw new HttpError(404, 'not-found', 'User not found');
    res.json({
      id: u.id, email: u.email, name: u.name, role: u.role,
      tenantId: u.tenant_id, lastLoginAt: u.last_login_at,
      phone: u.phone ?? null, specialty: u.specialty ?? null,
    });
  } catch (err) { next(err); }
});

// PATCH /api/auth/me — update the signed-in user's own profile. Editable:
// name, phone, specialty. email/role/tenant are NOT editable here (email is
// the login identity; role is changed via the team admin flow). The new name
// is reflected on the next token refresh (access claims carry `name`).
const MeUpdate = z.object({
  name:      z.string().min(1).max(120).optional(),
  phone:     z.string().max(40).nullable().optional(),
  specialty: z.string().max(120).nullable().optional(),
}).refine((o) => Object.keys(o).length > 0, { message: 'No fields to update' });

authRouter.patch('/me', requireAuth, async (req, res, next) => {
  try {
    const input = MeUpdate.parse(req.body);
    const sets: string[] = [];
    const params: unknown[] = [];
    if (input.name      !== undefined) { params.push(input.name);      sets.push(`name = $${params.length}`); }
    if (input.phone     !== undefined) { params.push(input.phone);     sets.push(`phone = $${params.length}`); }
    if (input.specialty !== undefined) { params.push(input.specialty); sets.push(`specialty = $${params.length}`); }
    params.push(req.user!.sub);
    const { rows } = await query<UserRow & { phone: string | null; specialty: string | null; last_login_at: string | null }>(
      `UPDATE users SET ${sets.join(', ')} WHERE id = $${params.length}
       RETURNING id, tenant_id, email, name, role, last_login_at, phone, specialty`,
      params,
    );
    const u = rows[0];
    if (!u) throw new HttpError(404, 'not-found', 'User not found');
    await writeAudit({
      tenantId: req.user!.tid, actorId: req.user!.sub, actorName: u.name,
      action: 'user.profile.updated', targetId: u.id, targetLabel: u.email,
      outcome: 'success',
    }).catch(() => {});
    res.json({
      id: u.id, email: u.email, name: u.name, role: u.role,
      tenantId: u.tenant_id, lastLoginAt: u.last_login_at,
      phone: u.phone ?? null, specialty: u.specialty ?? null,
    });
  } catch (err) { next(err); }
});

// #56 — POST /api/auth/change-password. Authenticated self-service password
// change: verify currentPassword, set the new one, revoke EVERY other refresh
// token so other sessions are signed out, and email + audit the change.
const ChangePasswordInput = z.object({
  currentPassword: z.string().min(1),
  newPassword:     z.string().min(8, 'New password must be at least 8 characters').max(200),
});

authRouter.post('/change-password', requireAuth, async (req, res, next) => {
  try {
    const input = ChangePasswordInput.parse(req.body);
    const { rows } = await query<{ password_hash: string | null; email: string; name: string; tenant_id: string; tenant_name: string }>(
      `SELECT u.password_hash, u.email, u.name, u.tenant_id,
              (SELECT name FROM tenants WHERE id = u.tenant_id) AS tenant_name
         FROM users u WHERE u.id = $1`,
      [req.user!.sub],
    );
    const u = rows[0];
    if (!u) throw new HttpError(404, 'not-found', 'User not found');
    // SSO-only accounts have no password to change.
    if (!u.password_hash) {
      throw new HttpError(409, 'no-password', 'This account signs in with SSO and has no password to change.');
    }
    if (!(await verifyPassword(input.currentPassword, u.password_hash))) {
      throw new HttpError(401, 'bad-password', 'Current password is incorrect.');
    }

    const newHash = await hashPassword(input.newPassword);
    await query('UPDATE users SET password_hash = $2 WHERE id = $1', [req.user!.sub, newHash]);

    // Sign out everywhere else: revoke all the user's refresh tokens. (The
    // current access token stays valid until its short TTL expires.)
    await withTenant(u.tenant_id, async (client) => {
      await client.query(
        'UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL',
        [req.user!.sub],
      );
    });

    await sendPasswordChangedEmail({
      to: u.email, recipientName: u.name, clinicName: u.tenant_name ?? 'your clinic',
      changedAt: new Date(), changedFromIp: req.ip ?? undefined, via: 'settings',
    }).catch(() => {});
    await writeAudit({
      tenantId: u.tenant_id, actorId: req.user!.sub, actorName: u.name,
      action: 'auth.password-changed', targetKind: 'user', targetId: req.user!.sub,
      targetLabel: u.email, outcome: 'success', req,
    });
    res.json({ ok: true });
  } catch (err) { next(err); }
});

// Convenience for dev seeding only — mints an arbitrary-tenant/arbitrary-role
// (incl. Owner) account, so it is HARD-disabled in production regardless of
// ALLOW_DEV_SIGNUP (security audit 2026-06-09: the env flag alone could leak
// to prod and allow Owner-account creation). Matches the /api/_test/* posture.
authRouter.post('/_dev/signup', async (req, res, next) => {
  if (env.NODE_ENV === 'production' || process.env.ALLOW_DEV_SIGNUP !== '1') {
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

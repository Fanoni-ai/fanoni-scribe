-- PR 1b — Forgot password + team invite tokens.
--
-- Two tables, one purpose pattern: a short-lived single-use token that
-- gives the holder permission to do ONE specific thing. Token is hashed
-- at rest (sha256) — the raw value lives only in the email body. Once
-- used (used_at / accepted_at NOT NULL) the row is a tombstone, never
-- re-issued or modified.
--
-- Forgot-password design (matches docs/AUTH_AND_ONBOARDING_PLAN.md §6):
--   • 30-minute expiry — short enough to limit attack window, long
--     enough that someone checking email casually has time
--   • Single-use — `used_at` set on first redemption, second redemption
--     returns "expired or already used" (we don't distinguish to avoid
--     enumeration)
--   • Always create the row when forgot-password is called for an
--     EXISTING user; don't create one for nonexistent users (don't
--     leak which emails exist)
--   • Successful reset INVALIDATES all existing refresh tokens for
--     that user — handled in the route, not at the DB layer
--
-- Team-invite design (matches §7):
--   • 7-day expiry — invitees often see the email a day or two later
--   • Single-use — once accepted, `accepted_at` set + `user_id` linked
--   • Cancellable by the inviter (Owner/Admin) — `cancelled_at` set;
--     accept-invite returns 410 Gone
--   • Resendable — POST /team/invites/:id/resend creates a new token
--     hash, expiry resets to 7 days. Old token hash overwritten.

ALTER TABLE users
  -- Make sure status column exists from migration 013_users_status. If
  -- this migration runs before 013 on a fresh stack (it won't, but
  -- defensively), this is a no-op.
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'deactivated'));

-- ── password_resets ────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS password_resets (
  id          text PRIMARY KEY,
  user_id     text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  -- sha256(raw_token). Never store the raw value.
  token_hash  text NOT NULL UNIQUE,
  -- Where the request came from — for the password-changed audit email.
  ip          text,
  user_agent  text,
  created_at  timestamptz NOT NULL DEFAULT NOW(),
  expires_at  timestamptz NOT NULL,
  used_at     timestamptz
);

-- Hot path: token lookup on /reset-password — keep it indexed only on
-- non-redeemed rows so the index stays small.
CREATE INDEX IF NOT EXISTS password_resets_active_idx
  ON password_resets (token_hash)
  WHERE used_at IS NULL;

-- Garbage-collection helper for the (future) cron — expired rows can be
-- safely deleted after 7 days.
CREATE INDEX IF NOT EXISTS password_resets_gc_idx
  ON password_resets (expires_at)
  WHERE used_at IS NULL;

COMMENT ON TABLE password_resets IS
  'PR 1b — single-use, 30-minute-expiry password reset tokens. Raw '
  'token lives only in the email; we store sha256(token). used_at NOT '
  'NULL means redeemed. Successful redemption also invalidates all of '
  'the user''s active refresh tokens.';

-- ── team_invites ──────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS team_invites (
  id           text PRIMARY KEY,
  tenant_id    text NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  email        text NOT NULL,
  name         text NOT NULL,
  role         text NOT NULL CHECK (role IN ('Owner','Admin','Provider','Reviewer')),
  -- sha256(raw_token).
  token_hash   text NOT NULL UNIQUE,
  invited_by   text NOT NULL REFERENCES users(id),
  invited_at   timestamptz NOT NULL DEFAULT NOW(),
  expires_at   timestamptz NOT NULL DEFAULT (NOW() + INTERVAL '7 days'),
  -- Set on /accept-invite. user_id points to the newly-minted user.
  accepted_at  timestamptz,
  user_id      text REFERENCES users(id) ON DELETE SET NULL,
  -- Set when an admin cancels a pending invite.
  cancelled_at timestamptz
);

-- Per-tenant pending-invites list (TeamPage subsection).
CREATE INDEX IF NOT EXISTS team_invites_tenant_pending_idx
  ON team_invites (tenant_id)
  WHERE accepted_at IS NULL AND cancelled_at IS NULL;

-- /api/auth/invite/:token lookup.
CREATE INDEX IF NOT EXISTS team_invites_token_active_idx
  ON team_invites (token_hash)
  WHERE accepted_at IS NULL AND cancelled_at IS NULL;

-- Prevent inviting the same email to the same tenant twice while a
-- pending invite is outstanding. Lets you re-invite after cancellation
-- or expiry. Partial unique index instead of full unique constraint so
-- old accepted/cancelled rows don't block re-invitation later.
CREATE UNIQUE INDEX IF NOT EXISTS team_invites_one_pending_per_email_per_tenant
  ON team_invites (tenant_id, lower(email))
  WHERE accepted_at IS NULL AND cancelled_at IS NULL;

ALTER TABLE team_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE team_invites FORCE ROW LEVEL SECURITY;

-- Tenant isolation policy (matches the standard pattern from migration 003).
-- The /accept-invite route runs WITHOUT a tenant context (the invitee is
-- not authenticated yet) — but it doesn't need RLS because it looks up
-- BY token_hash + uses the adminPool. RLS protects the GET /team/invites
-- listing route + DELETE (cancel) + POST resend.
CREATE POLICY tenant_isolation_team_invites
  ON team_invites
  FOR ALL
  TO app
  USING       (tenant_id = current_setting('app.tenant_id', true))
  WITH CHECK  (tenant_id = current_setting('app.tenant_id', true));

GRANT SELECT, INSERT, UPDATE, DELETE ON team_invites TO app;

COMMENT ON TABLE team_invites IS
  'PR 1b — 7-day-expiry single-use team invite tokens. Raw token in '
  'email only; sha256 hash stored. accepted_at NOT NULL = redeemed. '
  'cancelled_at NOT NULL = admin cancelled. Partial unique index '
  'prevents two pending invites for the same email in the same tenant.';

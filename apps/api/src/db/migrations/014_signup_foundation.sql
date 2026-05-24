-- PR 1a — Self-serve clinic signup foundation.
--
-- Adds the minimum schema needed for POST /api/auth/signup to work:
--   • users.email_verified_at      — NULL = unverified; click in welcome
--                                     email sets this to NOW()
--   • tenants.status               — 'trial' | 'active' | 'cancelled' |
--                                     'suspended'. New signups land in 'trial'
--   • tenants.trial_ends_at        — default 14 days from creation; nullable
--                                     for tenants that don't trial (e.g. the
--                                     seed tenant moves straight to 'active')
--   • tenants.onboarding_completed_at — set when the user finishes the
--                                       /onboard wizard. NULL = show "Resume
--                                       setup" banner on the dashboard
--
-- Subsequent PRs (1b: forgot-password + accept-invite, 1c: Google SSO, 2:
-- the onboarding wizard pages) add the tables they need on top of this.
-- Splitting the migration keeps the rollback surface small.
--
-- See docs/AUTH_AND_ONBOARDING_PLAN.md for the full schema design.

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS email_verified_at        timestamptz,
  ADD COLUMN IF NOT EXISTS email_verify_token_hash  text;

CREATE INDEX IF NOT EXISTS users_email_unverified_idx
  ON users (email)
  WHERE email_verified_at IS NULL;

-- Looking up a verify token to mark a user verified should be O(1):
CREATE INDEX IF NOT EXISTS users_email_verify_token_idx
  ON users (email_verify_token_hash)
  WHERE email_verify_token_hash IS NOT NULL;

ALTER TABLE tenants
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('trial', 'active', 'cancelled', 'suspended')),
  ADD COLUMN IF NOT EXISTS trial_ends_at           timestamptz,
  ADD COLUMN IF NOT EXISTS onboarding_completed_at timestamptz;

COMMENT ON COLUMN users.email_verified_at IS
  'NULL = unverified. Set by GET /api/auth/verify-email?token=. Unverified '
  'accounts can log in for the first 7 days; after that, signing visit notes '
  'is blocked until verification completes.';

COMMENT ON COLUMN tenants.status IS
  'Lifecycle. New self-serve signups land in "trial" with trial_ends_at = '
  'NOW() + 14 days. Existing seed/EHR-provisioned tenants are "active". '
  '"cancelled" = user-initiated, read-only. "suspended" = admin-initiated.';

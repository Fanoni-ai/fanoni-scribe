-- PR 1c — Google SSO foundation.
--
-- Adds google_sub to users so we can:
--   • bind a Scribe account to a Google identity (sub claim from Google's
--     OIDC ID token — opaque, stable, never reused)
--   • look up "is this Google account already a Scribe user?" in O(1)
--
-- Unique nullable: most users still sign in with email/password; only
-- those who use "Continue with Google" get a google_sub set.
--
-- On first Google sign-in we match by EMAIL (not sub — they won't have a
-- sub yet) and then BIND the sub for subsequent fast lookups. This means
-- a user can switch between email/password + Google sign-in across
-- sessions on the same account, transparently.
--
-- Future SSO providers (Microsoft, Apple) follow the same shape — add a
-- microsoft_sub / apple_sub column. Don't try to over-generalize into a
-- separate oauth_identities table yet; 4 columns are simpler than a join.

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS google_sub text UNIQUE;

COMMENT ON COLUMN users.google_sub IS
  'Google OIDC "sub" claim — opaque user identifier from Google. NULL '
  'for users who only sign in with email/password. Set on first '
  '"Continue with Google" sign-in or signup. UNIQUE so the same Google '
  'account can only be bound to one Scribe user globally.';

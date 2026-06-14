-- Profile editing (V2 Profile screen). The screen shows Full name, Specialty,
-- Phone, and Email. name + email already exist on users; add the two missing
-- editable fields so PATCH /api/auth/me can round-trip the whole form.
--
-- email stays read-only via the API (it's the login identity + RLS-scoped
-- unique key) — changing it is a separate, deliberate flow, not a profile edit.

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS phone     text,
  ADD COLUMN IF NOT EXISTS specialty text;

COMMENT ON COLUMN users.specialty IS 'Clinician specialty shown on the V2 profile + note headers.';

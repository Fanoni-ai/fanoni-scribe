-- Tenant settings: address, state of practice, consent template.
--
-- These were rendered as mock inputs on the Admin → Settings → Tenant + Consent
-- tabs. This migration adds the columns so the UI actually persists.
--
-- `state_of_practice` is the regulatory jurisdiction (Maryland / California /
-- Nigeria NDPR / etc.) — distinct from `region` which is the deploy region.
--
-- `consent_template` is the markdown/plain-text shown on the mobile consent
-- screen. Supports `{provider}` and `{retention_days}` variable interpolation.

SET LOCAL row_security = off;

ALTER TABLE tenants
  ADD COLUMN IF NOT EXISTS address           text,
  ADD COLUMN IF NOT EXISTS state_of_practice text,
  ADD COLUMN IF NOT EXISTS consent_template  text;

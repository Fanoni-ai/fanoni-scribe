-- Link scribe tenants to Fanoni EHR FHIR workspaces.
-- fhir_project_id is set on first SSO login and used for multitenant
-- patient isolation — a clinician authed against project X can only
-- see patients synced for that project.
ALTER TABLE tenants
  ADD COLUMN IF NOT EXISTS fhir_project_id TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_tenants_fhir_project
  ON tenants(fhir_project_id)
  WHERE fhir_project_id IS NOT NULL;

-- Link scribe users to FHIR Practitioners.
-- sub from /oauth2/userinfo stored here so we can re-link without
-- re-fetching the Practitioner resource.
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS fhir_practitioner_id TEXT;

CREATE INDEX IF NOT EXISTS idx_users_fhir_pract
  ON users(fhir_practitioner_id)
  WHERE fhir_practitioner_id IS NOT NULL;

-- SSO-provisioned users have no local password. NULL = SSO-only account.
-- The /login route rejects NULL password_hash with a clear error.
ALTER TABLE users
  ALTER COLUMN password_hash DROP NOT NULL;

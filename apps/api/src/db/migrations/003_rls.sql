-- Row-Level Security: every tenant-scoped table now enforces tenant_id
-- isolation at the database layer.
--
-- The policy: a row is visible only if its tenant_id matches the session's
-- app.tenant_id setting. With FORCE ROW LEVEL SECURITY, this applies even
-- to the table owner — so a missed WHERE in application code returns zero
-- rows instead of leaking another tenant's data.
--
-- Application contract: every tenant-scoped query must run inside a tx that
-- has `SET LOCAL app.tenant_id = '...'` set first. The `withTenant()` helper
-- in db.ts handles this.
--
-- The migrate runner sets `row_security = off` for its session so future
-- DDL migrations (and this one's policy bootstrap) can touch any row.

SET LOCAL row_security = off;

-- Each table-with-tenant-id pair gets the same policy structure.
DO $$
DECLARE
  t text;
  tbls text[] := ARRAY[
    'patients',
    'visits',
    'conditions',
    'allergies',
    'medications',
    'family_history',
    'observations',
    'document_references',
    'questionnaire_responses',
    'audit_events',
    'refresh_tokens'  -- has user_id but joins back to a tenant via users
  ];
BEGIN
  FOREACH t IN ARRAY tbls LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE  ROW LEVEL SECURITY', t);
  END LOOP;
END $$;

-- — Tenant-id-bearing tables (direct comparison) —
CREATE POLICY tenant_isolation ON patients
  USING       (tenant_id = current_setting('app.tenant_id', true))
  WITH CHECK  (tenant_id = current_setting('app.tenant_id', true));

CREATE POLICY tenant_isolation ON visits
  USING       (tenant_id = current_setting('app.tenant_id', true))
  WITH CHECK  (tenant_id = current_setting('app.tenant_id', true));

CREATE POLICY tenant_isolation ON conditions
  USING       (tenant_id = current_setting('app.tenant_id', true))
  WITH CHECK  (tenant_id = current_setting('app.tenant_id', true));

CREATE POLICY tenant_isolation ON allergies
  USING       (tenant_id = current_setting('app.tenant_id', true))
  WITH CHECK  (tenant_id = current_setting('app.tenant_id', true));

CREATE POLICY tenant_isolation ON medications
  USING       (tenant_id = current_setting('app.tenant_id', true))
  WITH CHECK  (tenant_id = current_setting('app.tenant_id', true));

CREATE POLICY tenant_isolation ON family_history
  USING       (tenant_id = current_setting('app.tenant_id', true))
  WITH CHECK  (tenant_id = current_setting('app.tenant_id', true));

CREATE POLICY tenant_isolation ON observations
  USING       (tenant_id = current_setting('app.tenant_id', true))
  WITH CHECK  (tenant_id = current_setting('app.tenant_id', true));

CREATE POLICY tenant_isolation ON document_references
  USING       (tenant_id = current_setting('app.tenant_id', true))
  WITH CHECK  (tenant_id = current_setting('app.tenant_id', true));

CREATE POLICY tenant_isolation ON questionnaire_responses
  USING       (tenant_id = current_setting('app.tenant_id', true))
  WITH CHECK  (tenant_id = current_setting('app.tenant_id', true));

CREATE POLICY tenant_isolation ON audit_events
  USING       (tenant_id = current_setting('app.tenant_id', true))
  WITH CHECK  (tenant_id = current_setting('app.tenant_id', true));

-- — refresh_tokens: tied to user → tenant via the users table —
CREATE POLICY tenant_isolation ON refresh_tokens
  USING (
    EXISTS (
      SELECT 1 FROM users u
       WHERE u.id = refresh_tokens.user_id
         AND u.tenant_id = current_setting('app.tenant_id', true)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM users u
       WHERE u.id = refresh_tokens.user_id
         AND u.tenant_id = current_setting('app.tenant_id', true)
    )
  );

-- — Operational notes —
-- 1. Migrations run with `SET LOCAL row_security = off` (set by the runner).
-- 2. /api/auth/login + /refresh need to look up users + write refresh_tokens
--    WITHOUT a known tenant_id yet. They run with row_security = off for the
--    duration of the auth handshake, then switch on once we know the tenant.
-- 3. The 'tenants' and 'users' tables are NOT under RLS — auth needs to
--    query across tenants by email, and tenant rows are global metadata.

-- 025_form_share_links.sql — tokenized public access to a clinic form (#155).
--
-- Background: My Forms ships as Owner/Admin-only today. The product
-- promise is "patient fills it on their phone WITHOUT an account" —
-- which means an unauthenticated path that we control. This table is
-- the token store.
--
-- Security model:
--   * Plaintext token (256 bits, base64url) is shown ONCE at creation
--     and handed to the clinician. It is NEVER stored.
--   * What we persist is the SHA-256 hash of the plaintext. The public
--     route hashes the inbound token and looks it up by hash, so a DB
--     dump never leaks live tokens.
--   * expires_at + revoked_at + single_use give us three independent
--     ways to invalidate a link without deleting the audit trail.
--   * Tenant isolation via RLS (`app.tenant_id`) keeps cross-tenant
--     token guesses inert even on accidental BYPASSRLS paths.
--
-- The public route uses an `adminPool` lookup keyed off token_hash to
-- discover the tenant, THEN sets `app.tenant_id` for everything else.

CREATE TABLE IF NOT EXISTS form_share_links (
  id            text PRIMARY KEY DEFAULT 'fsl_' || encode(gen_random_bytes(6), 'hex'),
  tenant_id     text NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  form_id       text NOT NULL REFERENCES clinic_forms(id) ON DELETE CASCADE,
  patient_id    text REFERENCES patients(id) ON DELETE SET NULL,

  -- SHA-256 hash of the plaintext token bytes. Unique → reused tokens fail at insert.
  token_hash    bytea NOT NULL UNIQUE,

  created_by    text REFERENCES users(id) ON DELETE SET NULL,
  expires_at    timestamptz NOT NULL,

  -- Single-use links lock after the first response submission. Multi-use
  -- links allow a patient to come back to the form (useful for long
  -- intake forms across multiple sittings); they still expire on time.
  single_use    boolean NOT NULL DEFAULT true,
  used_count    integer NOT NULL DEFAULT 0,
  last_used_at  timestamptz,

  revoked_at    timestamptz,
  revoked_by    text REFERENCES users(id) ON DELETE SET NULL,

  created_at    timestamptz NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS form_share_links_token_hash_idx ON form_share_links (token_hash);
CREATE INDEX IF NOT EXISTS form_share_links_form_idx       ON form_share_links (form_id);
CREATE INDEX IF NOT EXISTS form_share_links_tenant_idx     ON form_share_links (tenant_id)
  WHERE revoked_at IS NULL;

-- RLS — same shape as clinic_forms. The public route uses a SECURITY
-- DEFINER lookup function or an admin connection to discover the tenant
-- from a token hash WITHOUT first setting app.tenant_id.
ALTER TABLE form_share_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE form_share_links FORCE ROW LEVEL SECURITY;

CREATE POLICY form_share_links_tenant_isolation ON form_share_links
  FOR ALL
  USING (tenant_id = current_setting('app.tenant_id', true));

COMMENT ON TABLE form_share_links IS
  'Tokenized public access to a clinic_form. Plaintext token shown ONCE '
  'at creation; only the SHA-256 hash is stored. Revocation via expires_at, '
  'single_use lock, or revoked_at — all preserve the audit trail.';

COMMENT ON COLUMN form_share_links.token_hash IS
  'SHA-256 of the plaintext token bytes (32 bytes). Public route '
  'computes SHA-256 on the inbound token and looks up by this column.';

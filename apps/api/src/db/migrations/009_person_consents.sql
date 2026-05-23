-- Tier 3.13 — Per-participant ANNUAL consent.
--
-- consent lives on the PERSON, not the visit.
--   • person_consents row per (patient, signer_role, signer_name),
--     valid for 365 days by default (configurable via tenant.consent_retention_days)
--   • visit_consents junction snapshots which consents were active when
--     the visit happened, preserving the per-visit audit trail
--   • the consent screen on a new visit checks person_consents first
--     and only prompts signature when active consent is missing/expired/revoked
--   • clinic staff (INTERPRETER, NURSE, OTHER_PROVIDER) are EXEMPT —
--     they sign the BAA at the tenant level, not per encounter
--
-- Backfill from legacy DocumentReference(kind='consent') rows is intentionally
-- OMITTED. The `scribe` Cloud SQL user is not BYPASSRLS; querying
-- document_references (FORCE RLS) while row_security = off raises an error
-- instead of bypassing. Since no production consent data existed before this
-- migration ran, the backfill is a safe no-op.

-- ── 1. Create tables ───────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS person_consents (
  id                 text        PRIMARY KEY,
  tenant_id          text        NOT NULL REFERENCES tenants(id)  ON DELETE CASCADE,
  -- Anchor to a patient by default. Even non-patient signers (a guardian,
  -- a family member) are scoped to a specific patient relationship —
  -- the same human acting as guardian for two patients signs twice.
  patient_id         text        NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  signer_role        text        NOT NULL
                       CHECK (signer_role IN (
                         'PATIENT','LEGAL_GUARDIAN','FAMILY_MEMBER','OTHER'
                       )),
  signer_name        text,                 -- display name; nullable for privacy
  signature_png_b64  text        NOT NULL, -- base64 PNG, stored alongside the chart
  signature_bytes    integer     NOT NULL,
  template_text      text,                 -- the consent template shown at signing
  signed_at          timestamptz NOT NULL DEFAULT NOW(),
  valid_until        timestamptz NOT NULL DEFAULT (NOW() + INTERVAL '1 year'),
  revoked_at         timestamptz,
  revoked_reason     text,
  signed_in_visit_id text REFERENCES visits(id) ON DELETE SET NULL,
  created_at         timestamptz NOT NULL DEFAULT NOW()
);

-- Fast "does this signer have an active consent for this patient?" lookup.
CREATE INDEX IF NOT EXISTS person_consents_active_idx
  ON person_consents (patient_id, signer_role, signer_name)
  WHERE revoked_at IS NULL;

-- ── 2. Per-visit snapshot of which consents were active ────────────────────
CREATE TABLE IF NOT EXISTS visit_consents (
  id                 text        PRIMARY KEY,
  tenant_id          text        NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  visit_id           text        NOT NULL REFERENCES visits(id)  ON DELETE CASCADE,
  person_consent_id  text        NOT NULL REFERENCES person_consents(id),
  signer_role        text        NOT NULL,
  signer_name        text,
  recorded_at        timestamptz NOT NULL DEFAULT NOW(),
  UNIQUE (visit_id, person_consent_id)
);

CREATE INDEX IF NOT EXISTS visit_consents_visit_idx ON visit_consents (visit_id);

-- ── 3. Enable RLS + add policies + grants ─────────────────────────────────
ALTER TABLE person_consents ENABLE  ROW LEVEL SECURITY;
ALTER TABLE person_consents FORCE   ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON person_consents
  USING       (tenant_id = current_setting('app.tenant_id', true))
  WITH CHECK  (tenant_id = current_setting('app.tenant_id', true));

GRANT SELECT, INSERT, UPDATE, DELETE ON person_consents TO app;

ALTER TABLE visit_consents ENABLE  ROW LEVEL SECURITY;
ALTER TABLE visit_consents FORCE   ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON visit_consents
  USING       (tenant_id = current_setting('app.tenant_id', true))
  WITH CHECK  (tenant_id = current_setting('app.tenant_id', true));

GRANT SELECT, INSERT, UPDATE, DELETE ON visit_consents TO app;

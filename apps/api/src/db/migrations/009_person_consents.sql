-- Tier 3.13 — Per-participant ANNUAL consent.
--
-- Before this migration: every visit required a fresh signature from the
-- patient, written as a DocumentReference(kind='consent'). Recurring
-- patients re-signed every appointment. That's bad UX and clinically
-- unnecessary — recording consent in healthcare is conventionally signed
-- once and valid for ~1 year, revocable any time.
--
-- After this migration: consent lives on the PERSON, not the visit.
--   • person_consents row per (patient, signer_role, signer_name),
--     valid for 365 days by default
--   • visit_consents junction snapshots which consents were active when
--     the visit happened, preserving the per-visit audit trail
--   • the consent screen on a new visit checks person_consents first
--     and only prompts signature when active consent is missing/expired/
--     revoked
--   • clinic staff (INTERPRETER, NURSE, OTHER_PROVIDER) are EXEMPT —
--     they sign the BAA at the tenant level, not per encounter
--
-- Backfill: every existing DocumentReference(kind='consent') becomes a
-- person_consents row anchored to the visit's patient, with valid_until
-- = signed_at + 1 year. Existing visits get their visit_consents link
-- so the audit trail is preserved unchanged.
--
-- Execution order matters here. The backfill MUST run BEFORE we enable
-- FORCE ROW LEVEL SECURITY on these tables — FORCE RLS applies even to
-- the table owner, and on Cloud SQL the migration runs as a role that
-- isn't BYPASSRLS. With FORCE RLS in place, the cross-tenant backfill
-- INSERT fails with "query would be affected by row-level security
-- policy" because no app.tenant_id is set during a multi-tenant
-- migration. Doing the backfill first sidesteps that entirely.

SET LOCAL row_security = off;

-- ── 1. Create tables (no RLS yet) ──────────────────────────────────────────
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
-- The audit trail says: "at the time visit V was recorded, these are the
-- consents that authorized it." Revoking a consent AFTER recording doesn't
-- alter this row — the snapshot stays for legal record.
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

-- ── 3. Backfill from document_references(kind='consent') ───────────────────
-- Done BEFORE enabling RLS so the cross-tenant INSERT isn't blocked by
-- FORCE RLS. document_references has RLS but the migration role is
-- BYPASSRLS for SELECT (Cloud SQL's cloudsqlsuperuser bypasses USING
-- clauses but is still blocked by FORCE RLS on INSERT).
--
-- We dedupe on (patient_id, signer_role, signed_at) so re-running the
-- migration is a no-op.
INSERT INTO person_consents (
  id, tenant_id, patient_id, signer_role, signer_name,
  signature_png_b64, signature_bytes,
  signed_at, valid_until, signed_in_visit_id
)
SELECT
  'pc_' || substr(md5(random()::text || dr.id), 1, 16),
  dr.tenant_id,
  dr.patient_id,
  'PATIENT',
  p.name,
  dr.content,
  COALESCE(dr.bytes, 0),
  dr.created_at,
  dr.created_at + INTERVAL '1 year',
  dr.visit_id
FROM document_references dr
JOIN patients p ON p.id = dr.patient_id
WHERE dr.kind = 'consent'
  AND dr.content IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM person_consents pc
    WHERE pc.patient_id = dr.patient_id
      AND pc.signer_role = 'PATIENT'
      AND pc.signed_at = dr.created_at
  );

-- Link each backfilled person_consent to its originating visit.
INSERT INTO visit_consents (id, tenant_id, visit_id, person_consent_id, signer_role, signer_name, recorded_at)
SELECT
  'vc_' || substr(md5(random()::text || pc.id), 1, 16),
  pc.tenant_id,
  pc.signed_in_visit_id,
  pc.id,
  pc.signer_role,
  pc.signer_name,
  pc.signed_at
FROM person_consents pc
WHERE pc.signed_in_visit_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM visit_consents vc
    WHERE vc.visit_id          = pc.signed_in_visit_id
      AND vc.person_consent_id = pc.id
  );

-- ── 4. NOW enable RLS + add policies + grants ──────────────────────────────
-- Order matters: do this LAST, after the cross-tenant backfill is done.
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

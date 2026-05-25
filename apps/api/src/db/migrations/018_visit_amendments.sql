-- Amendments to a SIGNED visit's SOAP note.
--
-- HIPAA addendum model: the original sign + signature are immutable. When
-- a clinician needs to correct a signed note (typo, missed item, wrong
-- code), they ADD an amendment row that captures:
--   - who amended + when
--   - the prior soap (before this edit) — preserves the trail
--   - the new soap (after this edit) — what's currently displayed
--   - the reason (required, free-text) — auditable record of WHY
--
-- The visits.soap column always reflects the CURRENT (latest) value.
-- History is reconstructed by walking visit_amendments newest→oldest:
-- the prior_soap of amendment N equals the new_soap of amendment N-1 (or
-- the original at sign-time, for N=1).
--
-- We also denormalize amendment_count + last_amended_at onto visits so
-- the list view can render "Amended" badges without joining.

CREATE TABLE visit_amendments (
  id              text PRIMARY KEY DEFAULT 'amd_' || encode(gen_random_bytes(6), 'hex'),
  tenant_id       text NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  visit_id        text NOT NULL REFERENCES visits(id) ON DELETE CASCADE,
  amended_by      text NOT NULL REFERENCES users(id),
  amended_at      timestamptz NOT NULL DEFAULT NOW(),
  /* Snapshot of the SOAP JSON BEFORE this amendment. The first amendment's
   * prior_soap equals the SOAP as it was at sign-time. Allows full diff
   * reconstruction without referring back to other tables. */
  prior_soap      jsonb NOT NULL,
  /* Snapshot of the SOAP JSON AFTER this amendment. Same as visits.soap
   * at the moment the amendment was applied. We store this so a delete-
   * cascade from `visits` doesn't orphan the audit trail (if a visit is
   * ever cancelled, the amendments table holds the full history). */
  new_soap        jsonb NOT NULL,
  /* Required free-text reason. Per HIPAA addendum practice: 'Why was the
   * record changed?'. Forces clinicians to think before editing. */
  reason          text NOT NULL CHECK (length(reason) >= 5),
  /* Optional convenience: human-readable summary of which sections changed
   * (e.g. "HPI, Plan"). Computed at write time from a deep-diff; lets the
   * list/history UI render badges without re-diffing in the client. */
  changed_sections text[]
);

CREATE INDEX visit_amendments_visit_idx ON visit_amendments (visit_id, amended_at DESC);
CREATE INDEX visit_amendments_tenant_idx ON visit_amendments (tenant_id, amended_at DESC);

-- RLS: amendments inherit visit tenant scoping
ALTER TABLE visit_amendments ENABLE ROW LEVEL SECURITY;
ALTER TABLE visit_amendments FORCE ROW LEVEL SECURITY;

CREATE POLICY visit_amendments_tenant_isolation ON visit_amendments
  USING (tenant_id = current_setting('app.tenant_id', true));

-- Denormalize on visits for fast list rendering.
ALTER TABLE visits
  ADD COLUMN amendment_count integer NOT NULL DEFAULT 0,
  ADD COLUMN last_amended_at timestamptz,
  ADD COLUMN last_amended_by text REFERENCES users(id);

COMMENT ON TABLE visit_amendments IS
  'Append-only history of edits to signed visits. The visits.soap column always reflects the LATEST state; this table preserves prior versions for HIPAA-compliant addendum trail.';
COMMENT ON COLUMN visit_amendments.prior_soap IS
  'SOAP JSON as it was BEFORE this amendment (the rollback target).';
COMMENT ON COLUMN visit_amendments.new_soap IS
  'SOAP JSON as it was AFTER this amendment (what the visit looked like post-edit).';
COMMENT ON COLUMN visits.amendment_count IS
  'Denormalized count of rows in visit_amendments for this visit.';

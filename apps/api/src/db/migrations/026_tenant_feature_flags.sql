-- Per-tenant feature toggles for Settings → Note defaults / Recording.
--
-- Before this migration the Settings page rendered four PreviewToggles that
-- had visual `on` state but no `onChange` handler and no backing column.
-- Clicking did nothing; the toast lied that they'd been saved (#151).
--
-- Two of those toggles correspond to features that are real product affordances
-- we want clinics to be able to opt in/out of, so they get backing columns:
--
--   • tenants.include_citations  — emit transcript citation links on each
--                                  SOAP line. Defaults to TRUE (pipeline
--                                  already emits them; this just controls
--                                  rendering / inclusion in PDF export).
--   • tenants.ambient_mode       — hands-free auto-start of the recorder
--                                  when a clinician opens the visit-recording
--                                  page (skips the explicit "Start" click).
--                                  Defaults to TRUE — keeps current behaviour
--                                  for existing tenants.
--
-- The other three toggles from the Settings page (Auto-sign, Consent prompt,
-- Calendar, Fax) were deleted from the UI — see #151 for the per-toggle
-- rationale.

SET LOCAL row_security = off;

ALTER TABLE tenants
  ADD COLUMN IF NOT EXISTS include_citations boolean NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS ambient_mode      boolean NOT NULL DEFAULT TRUE;

COMMENT ON COLUMN tenants.include_citations IS
  'Whether SOAP lines display transcript citation links. Pipeline always emits '
  'them in soap.*Sources / soap.citations; this toggle controls whether the UI '
  '(and PDF export) renders them. Default true.';

COMMENT ON COLUMN tenants.ambient_mode IS
  'Whether the visit-recording page auto-starts capture on open instead of '
  'requiring an explicit Start click. Default true.';

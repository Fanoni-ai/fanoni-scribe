-- Tenant documentation language.
--
-- Controls the language Gemini writes the SOAP note in. The TRANSCRIPT is
-- always preserved in the original spoken language — this only affects the
-- structured extract (chiefComplaint, hpi, assessment[], plan[], etc.).
--
-- Values:
--   'en'      — English (default)
--   'fr'      — French
--   'yo'      — Yoruba
--   'ha'      — Hausa
--   'ig'      — Igbo
--   'patient' — Match the dominant language of the transcript
--
-- ICD-10 codes are international standards — always the same code regardless
-- of language. Only the human-readable descriptor differs by language.

SET LOCAL row_security = off;

ALTER TABLE tenants
  ADD COLUMN IF NOT EXISTS documentation_language text NOT NULL DEFAULT 'en';

ALTER TABLE tenants
  ADD CONSTRAINT tenants_documentation_language_check
  CHECK (documentation_language IN ('en','fr','yo','ha','ig','patient'));

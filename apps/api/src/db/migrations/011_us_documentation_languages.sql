-- USA-first documentation languages.
--
-- The previous set (migration 006) was Nigeria-shaped — English, French,
-- Yoruba, Hausa, Igbo, patient — because that's what the original target
-- market looked like. Pivoting to a USA-first product, the right set is
-- the top US non-English languages per the 2020 Census:
--
--   English (en)      — default
--   Spanish (es)      — ~42M US speakers, the only non-English language
--                        spoken by >1% of the population by a wide margin
--   Chinese (zh)      — ~3.5M (Mandarin + Cantonese combined)
--   Tagalog (tl)      — ~1.8M (Filipino community)
--   Vietnamese (vi)   — ~1.6M
--   Arabic (ar)       — ~1.4M and growing fastest among non-English
--   French (fr)       — ~1.2M (incl. Haitian Creole + Cajun communities)
--   patient           — match the dominant language of the transcript
--
-- Yoruba / Hausa / Igbo are removed. Any tenant currently configured to
-- those values is migrated to 'en' (no production tenants were on those
-- yet — this is a pre-launch correction).

SET LOCAL row_security = off;

-- Drop the old CHECK constraint by name (set in migration 006).
ALTER TABLE tenants DROP CONSTRAINT IF EXISTS tenants_documentation_language_check;

-- Any tenant on a now-deprecated value gets reset to English. We do this
-- BEFORE adding the new constraint so the UPDATE doesn't itself violate it.
UPDATE tenants
   SET documentation_language = 'en'
 WHERE documentation_language IN ('yo', 'ha', 'ig');

-- New USA-first language set.
ALTER TABLE tenants
  ADD CONSTRAINT tenants_documentation_language_check
  CHECK (documentation_language IN ('en','es','zh','vi','tl','ar','fr','patient'));

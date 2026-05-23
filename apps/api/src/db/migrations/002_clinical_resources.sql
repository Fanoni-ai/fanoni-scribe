-- Fanoni Scribe — clinical resources written by the ambient-scribe pipeline.
-- FHIR-shaped where it matters; relational where it makes query patterns simple.

-- Every row is sourced by a visit (or null for resources not extracted from a
-- specific encounter) and tagged with the LLM step that produced it so we can
-- audit + filter.

DO $$ BEGIN
  CREATE TYPE resource_source AS ENUM ('manual', 'gemini-extract', 'claude-icd10', 'imported');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- — conditions (FHIR Condition) —
-- Includes both PMH (extracted) and Assessment ICD-10 codes (Claude).
CREATE TABLE IF NOT EXISTS conditions (
  id           TEXT PRIMARY KEY,
  tenant_id    TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  patient_id   TEXT NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  visit_id     TEXT REFERENCES visits(id) ON DELETE SET NULL,
  display      TEXT NOT NULL,
  code         TEXT,                 -- ICD-10 if present
  code_system  TEXT,                 -- 'http://hl7.org/fhir/sid/icd-10' etc.
  snomed_ct    TEXT,
  status       TEXT NOT NULL DEFAULT 'active'
               CHECK (status IN ('active','resolved','inactive')),
  onset        TEXT,
  confidence   TEXT CHECK (confidence IN ('high','medium','low')),
  rationale    TEXT,
  source       resource_source NOT NULL DEFAULT 'manual',
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_conditions_patient ON conditions(tenant_id, patient_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_conditions_visit   ON conditions(visit_id);

-- — allergies (FHIR AllergyIntolerance) —
CREATE TABLE IF NOT EXISTS allergies (
  id           TEXT PRIMARY KEY,
  tenant_id    TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  patient_id   TEXT NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  visit_id     TEXT REFERENCES visits(id) ON DELETE SET NULL,
  substance    TEXT NOT NULL,
  reaction     TEXT,
  severity     TEXT CHECK (severity IN ('mild','moderate','severe')),
  status       TEXT NOT NULL DEFAULT 'active'
               CHECK (status IN ('active','resolved','inactive')),
  source       resource_source NOT NULL DEFAULT 'manual',
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_allergies_patient ON allergies(tenant_id, patient_id, created_at DESC);

-- — medications (FHIR MedicationStatement) —
CREATE TABLE IF NOT EXISTS medications (
  id           TEXT PRIMARY KEY,
  tenant_id    TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  patient_id   TEXT NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  visit_id     TEXT REFERENCES visits(id) ON DELETE SET NULL,
  name         TEXT NOT NULL,
  dose         TEXT,
  route        TEXT,
  frequency    TEXT,
  started_at   TEXT,                 -- free-text from extraction; can be a date or "since 2023"
  status       TEXT NOT NULL DEFAULT 'active'
               CHECK (status IN ('active','stopped','completed')),
  source       resource_source NOT NULL DEFAULT 'manual',
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_medications_patient ON medications(tenant_id, patient_id, created_at DESC);

-- — family history (FHIR FamilyMemberHistory) —
CREATE TABLE IF NOT EXISTS family_history (
  id           TEXT PRIMARY KEY,
  tenant_id    TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  patient_id   TEXT NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  visit_id     TEXT REFERENCES visits(id) ON DELETE SET NULL,
  relation     TEXT NOT NULL,
  condition    TEXT NOT NULL,
  age_at_onset TEXT,
  status       TEXT CHECK (status IN ('alive','deceased','unknown')),
  source       resource_source NOT NULL DEFAULT 'gemini-extract',
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_family_patient ON family_history(tenant_id, patient_id, created_at DESC);

-- — observations (FHIR Observation) —
-- Vitals, ROS findings, social history items — all flattened into rows.
CREATE TABLE IF NOT EXISTS observations (
  id           TEXT PRIMARY KEY,
  tenant_id    TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  patient_id   TEXT NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  visit_id     TEXT REFERENCES visits(id) ON DELETE SET NULL,
  kind         TEXT NOT NULL CHECK (kind IN ('vital-sign','ros','social-history','exam')),
  code         TEXT,
  display      TEXT NOT NULL,
  value        TEXT NOT NULL,        -- stored as text; clients parse for vitals
  unit         TEXT,
  source       resource_source NOT NULL DEFAULT 'gemini-extract',
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_observations_visit ON observations(visit_id);
CREATE INDEX IF NOT EXISTS idx_observations_patient_kind ON observations(tenant_id, patient_id, kind, created_at DESC);

-- — document_references (FHIR DocumentReference) —
-- Stored content for transcript + a pointer to the audio file. Audio bytes
-- live on the storage volume; we keep the metadata here.
CREATE TABLE IF NOT EXISTS document_references (
  id           TEXT PRIMARY KEY,
  tenant_id    TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  patient_id   TEXT NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  visit_id     TEXT REFERENCES visits(id) ON DELETE SET NULL,
  kind         TEXT NOT NULL CHECK (kind IN ('audio','transcript','soap-note','consent')),
  title        TEXT NOT NULL,
  content      TEXT,                 -- inline text content (for transcript)
  storage_path TEXT,                 -- path inside storage volume (for audio)
  mime         TEXT,
  bytes        BIGINT,
  sha256       TEXT,
  source       resource_source NOT NULL DEFAULT 'gemini-extract',
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_doc_patient ON document_references(tenant_id, patient_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_doc_visit ON document_references(visit_id);

-- — questionnaire_responses (FHIR QuestionnaireResponse) —
-- Per-visit tracking that the structured-extraction step completed.
CREATE TABLE IF NOT EXISTS questionnaire_responses (
  id           TEXT PRIMARY KEY,
  tenant_id    TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  visit_id     TEXT NOT NULL REFERENCES visits(id) ON DELETE CASCADE,
  questionnaire TEXT NOT NULL,       -- 'ambient-scribe' | 'consent' | …
  status       TEXT NOT NULL CHECK (status IN ('in-progress','completed','failed')),
  completed_at TIMESTAMPTZ,
  meta         JSONB,                -- step counts, model names, latency
  UNIQUE (visit_id, questionnaire)
);

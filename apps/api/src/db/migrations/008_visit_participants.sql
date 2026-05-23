-- Multi-party visits: track all participants present in the conversation.
--
-- The doctor + patient have always been implicit. This table lets the
-- pre-visit setup screen record any additional voices that will appear in
-- the transcript:
--
--   DOCTOR             — provider running the visit (always one; may be the
--                        same as visits.provider_id, but we still log them
--                        here so the transcript has a consistent label set)
--   PATIENT            — the subject of the visit
--   LEGAL_GUARDIAN     — parent, spouse with power of attorney, foster
--                        parent, etc. Speaks ON BEHALF of the patient.
--   INTERPRETER        — language interpreter. Their utterances are
--                        translations; the SOAP narrative cites them but
--                        attributes the *content* to whoever they translated.
--   NURSE              — clinic staff present and speaking
--   FAMILY_MEMBER      — family in the room who isn't the legal guardian
--   OTHER_PROVIDER     — second physician, resident, specialist
--   OTHER              — escape hatch
--
-- `name` is for display only — diarization happens by role + voice. `lang`
-- helps the interpreter case (e.g. lang='yo' means this voice speaks Yoruba
-- + the doctor responds in English).
--
-- Voice samples for 3.12 (voice enrollment) land later in `voice_sample_path`.

SET LOCAL row_security = off;

CREATE TABLE IF NOT EXISTS visit_participants (
  id               text        PRIMARY KEY,
  tenant_id        text        NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  visit_id         text        NOT NULL REFERENCES visits(id)  ON DELETE CASCADE,
  role             text        NOT NULL
                     CHECK (role IN (
                       'DOCTOR','PATIENT','LEGAL_GUARDIAN','INTERPRETER',
                       'NURSE','FAMILY_MEMBER','OTHER_PROVIDER','OTHER'
                     )),
  name             text,                 -- display name; nullable for privacy
  relationship     text,                 -- e.g. "father", "spouse" for guardian/family
  lang             text,                 -- BCP-47 tag (en, fr, yo, ha, ig) — useful for interpreter
  voice_sample_path text,                -- GCS path for future 3.12 voice enrollment
  created_at       timestamptz NOT NULL DEFAULT NOW(),
  CONSTRAINT visit_participants_one_doctor_per_visit
    EXCLUDE (visit_id WITH =, role WITH =) WHERE (role = 'DOCTOR'),
  CONSTRAINT visit_participants_one_patient_per_visit
    EXCLUDE (visit_id WITH =, role WITH =) WHERE (role = 'PATIENT')
);

CREATE INDEX IF NOT EXISTS visit_participants_visit_id_idx
  ON visit_participants (visit_id);

-- RLS: every read/write must be inside the tenant context.
ALTER TABLE visit_participants ENABLE  ROW LEVEL SECURITY;
ALTER TABLE visit_participants FORCE   ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON visit_participants
  USING       (tenant_id = current_setting('app.tenant_id', true))
  WITH CHECK  (tenant_id = current_setting('app.tenant_id', true));

GRANT SELECT, INSERT, UPDATE, DELETE ON visit_participants TO app;

-- Recording source / mode for a visit.
--
--   'record'    — live microphone capture (existing default, multi-speaker
--                 diarization). The doctor presses record, both they and
--                 the patient speak.
--   'upload'    — audio file uploaded after the fact. Same transcription
--                 path as 'record' (diarized conversation).
--   'dictate'   — doctor speaking the note directly to the AI in a
--                 monologue, NOT a conversation. The Gemini prompt switches
--                 to a 'restructure this dictation into the chosen template'
--                 mode — no diarization, no inferred patient utterances.
--   'telehealth' — audio captured from a video call (Daily.co track
--                  recording). Same transcription path as 'record'.
--
-- 'record' is the default for backwards compatibility with rows seeded
-- before this migration.
ALTER TABLE visits
  ADD COLUMN mode text NOT NULL DEFAULT 'record'
    CHECK (mode IN ('record', 'upload', 'dictate', 'telehealth'));

CREATE INDEX visits_mode_idx ON visits (mode) WHERE mode != 'record';

COMMENT ON COLUMN visits.mode IS
  'Recording source. Drives the Gemini transcription prompt: dictate gets a monologue-restructure prompt, others get the diarized-conversation prompt.';

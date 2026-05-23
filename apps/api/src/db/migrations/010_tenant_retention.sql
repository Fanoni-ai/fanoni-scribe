-- Tier 4.x — Real tenant-level retention controls.
--
-- The mobile ConsentPage quotes the retention period verbatim to the
-- patient ("the recording is used to draft your note, then deleted
-- within {retention_days} days"). Before this migration that number
-- was a hardcoded `30` in the frontend, which is a lie when the
-- GCS bucket lifecycle is set to anything other than 30 — and
-- exactly the kind of thing that turns a consent template into a
-- legal liability.
--
-- After this migration:
--   • tenants.audio_retention_days      — quoted in consent + (future)
--                                          enforced by the cleanup cron
--                                          (Tier 2.5). Bounded by the
--                                          GCS bucket lifecycle floor,
--                                          currently 30 days — see
--                                          deploy/scripts/04b-gcs-bucket.sh.
--   • tenants.transcript_retention_days — how long DRAFT (unsigned)
--                                          transcripts hang around before
--                                          auto-purge. Signed notes are
--                                          retained per HIPAA forever
--                                          regardless of this value.
--
-- Both default to safe, conservative values that match what the
-- current consent template promised when those numbers were hardcoded.

SET LOCAL row_security = off;

ALTER TABLE tenants
  ADD COLUMN IF NOT EXISTS audio_retention_days      integer NOT NULL DEFAULT 30
    CHECK (audio_retention_days BETWEEN 1 AND 365),
  ADD COLUMN IF NOT EXISTS transcript_retention_days integer NOT NULL DEFAULT 90
    CHECK (transcript_retention_days BETWEEN 1 AND 3650);

COMMENT ON COLUMN tenants.audio_retention_days IS
  'Days the original audio file is retained before automatic deletion. '
  'Interpolated into consent template as {retention_days}. Bounded by '
  'the GCS bucket lifecycle (currently 30) — increase that script first '
  'if you raise this value past it.';

COMMENT ON COLUMN tenants.transcript_retention_days IS
  'Days draft (unsigned) transcripts are kept before auto-purge. Signed '
  'notes are retained per HIPAA (typically 7+ years) regardless of this '
  'value — only drafts are affected.';

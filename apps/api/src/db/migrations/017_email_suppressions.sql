-- PR 3 — Email suppression list (bounce / complaint / manual).
--
-- The local source of truth for "do not email this address." Three
-- belt-and-suspenders layers protect us from accidentally re-emailing
-- someone who bounced or complained:
--
--   1. AWS SES account-level suppression list (auto, enabled at account
--      level — SES rejects sends to suppressed addresses outright)
--   2. THIS table — checked before every send by suppression.ts
--   3. Receiving an SNS bounce/complaint notification → insert here
--
-- Why a local copy in addition to SES's?
--   • Faster than calling SES on every send (sub-ms vs ~50ms)
--   • Cross-provider portable (if we ever move off SES, the suppression
--     intent survives)
--   • Auditable from our own admin UI without AWS console access
--
-- Schema is intentionally NON-tenant-scoped — the same email may appear
-- across multiple clinics, but a bounce/complaint signal is about the
-- ADDRESS, not the clinic. RLS-isolating this would let one clinic's
-- bounce silently re-email the address through another clinic.

CREATE TABLE email_suppressions (
  id              uuid           PRIMARY KEY DEFAULT gen_random_uuid(),
  email_lower     text           NOT NULL,
  reason          text           NOT NULL CHECK (reason IN ('bounce', 'complaint', 'manual')),
  bounce_type     text,          -- 'Permanent' | 'Transient' | 'Undetermined' when reason='bounce'
  bounce_subtype  text,          -- 'General' | 'NoEmail' | 'Suppressed' | 'MailboxFull' | ...
  feedback_id     text,          -- SES feedbackId for idempotency
  source_message_id text,        -- the messageId of the email that bounced/was-complained-about
  raw_payload     jsonb,         -- full SNS payload for forensics (PII: contains the email + headers)
  noted_at        timestamptz    NOT NULL DEFAULT now(),
  noted_by_user_id text          REFERENCES users(id) ON DELETE SET NULL,  -- non-null when reason='manual'
  removed_at      timestamptz,   -- set when an admin un-suppresses (rare; usually permanent)
  removed_by_user_id text        REFERENCES users(id) ON DELETE SET NULL,
  removed_reason  text
);

-- Unique on the lower-cased email — one ACTIVE suppression row per address.
-- Removed rows (removed_at IS NOT NULL) don't block a new row; resuppressing
-- creates a new row with a fresh noted_at + reason.
CREATE UNIQUE INDEX email_suppressions_unique_active
  ON email_suppressions (email_lower)
  WHERE removed_at IS NULL;

-- Fast existence check during send: `SELECT 1 FROM ... WHERE email_lower=$1
-- AND removed_at IS NULL LIMIT 1`.
CREATE INDEX email_suppressions_email_lower_idx
  ON email_suppressions (email_lower)
  WHERE removed_at IS NULL;

-- Idempotency: a single SNS event is identified by feedback_id. If SNS
-- retries the same event, we want UPSERT semantics; this index supports
-- ON CONFLICT (feedback_id) DO NOTHING.
CREATE UNIQUE INDEX email_suppressions_feedback_id_idx
  ON email_suppressions (feedback_id)
  WHERE feedback_id IS NOT NULL;

COMMENT ON TABLE email_suppressions IS
  'Addresses we will not send to. Populated by SNS bounce/complaint webhooks + manual admin entries. Checked before every send by services/email/suppression.ts.';

-- NO row-level security on this table by design — see header comment.
-- The application enforces "non-admins can't read this" at the route layer
-- (no GET endpoint is exposed yet; admin tooling lands in a future PR).

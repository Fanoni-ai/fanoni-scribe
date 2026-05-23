-- Tier 4 gap screen #06 — Team deactivate.
--
-- Soft-delete column for users so deactivating a clinician keeps every
-- prior audit row + visit row intact (HIPAA + clinic licensure require
-- retaining records authored by someone, even after they leave the
-- practice — hard-deleting would orphan or nullify those references).
--
-- Existing rows default to 'active'. Login flow refuses 'deactivated'
-- accounts; the team list shows them sorted below active members with
-- a "Deactivated" badge so admins can reactivate.

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'deactivated'));

CREATE INDEX IF NOT EXISTS users_status_idx ON users (tenant_id, status);

COMMENT ON COLUMN users.status IS
  'Soft-delete flag. Deactivated users cannot log in but their audit + '
  'visit history is preserved per HIPAA. Reactivate via '
  'POST /api/team/:id/reactivate.';

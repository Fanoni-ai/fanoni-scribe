-- Migration 021 — cleanup of end-to-end-review test tenants
--
-- During the deep auth-flow review on 2026-05-25 we ran 4 signup probes
-- against prod to verify the auth chain (signup -> cookie -> login ->
-- refresh) end-to-end. Each created a tenant + Owner user. The accounts
-- are clearly tagged: every Owner email ends in @fanoni.test (an unowned
-- TLD used for test data per RFC 6761) and clinic names contain the
-- "E2E" / "Sandbox Test" / "Refresh Test" / "Post-SES Verify" markers.
--
-- Tenant FKs all use ON DELETE CASCADE (verified across migrations
-- 001/002/008/009/016 + every subsequent table) so a single DELETE on
-- the tenants row purges users, refresh_tokens, audit_log entries,
-- visits, patients, etc. transparently.
--
-- Idempotent: if no @fanoni.test users exist, the DELETE is a no-op.
-- Bounded: matches Owner role and the @fanoni.test suffix only so it
-- cannot accidentally delete a real tenant whose user happens to have
-- a personal test inbox somewhere.

DELETE FROM tenants
 WHERE id IN (
   SELECT u.tenant_id
     FROM users u
    WHERE u.role = 'Owner'
      AND u.email LIKE '%@fanoni.test'
 );

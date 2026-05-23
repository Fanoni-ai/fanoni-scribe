-- Grant membership in `app` to the role that the application connects as.
--
-- Why: in PostgreSQL, only a member of a role can `SET ROLE` to it. Migration
-- 004 created the `app` role but didn't grant membership — that worked locally
-- because the docker-compose Postgres connects as a SUPERUSER (which can SET
-- ROLE to anything), but Cloud SQL's user roles are not superusers.
--
-- This migration grants `app` to the current connecting user (the same role
-- the migration runner is using), so the runtime pool's `SET ROLE app` on
-- connect succeeds.
--
-- Idempotent — GRANT to a role that already has membership is a no-op.

SET LOCAL row_security = off;

DO $$
DECLARE
  connector text := current_user;
BEGIN
  -- current_user when this migration runs is the role that connected to
  -- run migrations. Locally that's `fanoni` (or `postgres`). On Cloud SQL
  -- it's `scribe`. Either way, that's the role that needs SET ROLE rights.
  EXECUTE format('GRANT app TO %I', connector);
END $$;

-- Non-superuser role for runtime queries.
--
-- Why: in PostgreSQL, SUPERUSER and BYPASSRLS roles bypass row-level security
-- unconditionally — even FORCE ROW LEVEL SECURITY can't stop them. The
-- bootstrap user created by the Postgres image (POSTGRES_USER) is a
-- superuser, so connecting as that user from the API would let every query
-- read every tenant's rows regardless of our policies.
--
-- Fix: create a separate `app` role with NOBYPASSRLS, grant it the same
-- table-level rights, and have the API issue `SET ROLE app` on every
-- connection (db.ts pool.on('connect')). Migrations and seed still run as
-- the superuser via a dedicated admin pool.
--
-- The role is NOLOGIN — no client connects as `app` directly; we only
-- switch into it from an authenticated superuser session.

SET LOCAL row_security = off;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app') THEN
    CREATE ROLE app NOLOGIN NOBYPASSRLS;
  ELSE
    ALTER ROLE app NOLOGIN NOBYPASSRLS;
  END IF;
END $$;

-- Schema-level access
GRANT USAGE ON SCHEMA public TO app;

-- Existing tables & sequences
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES    IN SCHEMA public TO app;
GRANT USAGE, SELECT, UPDATE             ON ALL SEQUENCES IN SCHEMA public TO app;

-- Future tables created later will get the same grants automatically.
-- Notes:
--  • DEFAULT PRIVILEGES need to be set by the role that will *own* the new
--    object. Our migration runner creates everything as the bootstrap
--    superuser, so we set the default for that role.
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES    TO app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT, UPDATE          ON SEQUENCES TO app;

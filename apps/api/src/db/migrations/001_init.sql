-- Fanoni Scribe — initial schema.
-- FHIR-shaped where it matters; relational where it doesn't.

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS citext;

-- --- tenants ---
CREATE TABLE IF NOT EXISTS tenants (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL,
  region        TEXT NOT NULL DEFAULT 'us-east-1',
  tz            TEXT NOT NULL DEFAULT 'UTC',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- --- users (providers, admins, reviewers, owners) ---
CREATE TABLE IF NOT EXISTS users (
  id            TEXT PRIMARY KEY,
  tenant_id     TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  email         CITEXT NOT NULL,
  password_hash TEXT NOT NULL,
  name          TEXT NOT NULL,
  role          TEXT NOT NULL CHECK (role IN ('Owner','Admin','Provider','Reviewer')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_login_at TIMESTAMPTZ,
  UNIQUE (tenant_id, email)
);

CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);

-- --- refresh tokens (one row per device; rotated on every refresh) ---
CREATE TABLE IF NOT EXISTS refresh_tokens (
  id           TEXT PRIMARY KEY,
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash   TEXT NOT NULL,
  user_agent   TEXT,
  ip           TEXT,
  expires_at   TIMESTAMPTZ NOT NULL,
  revoked_at   TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_refresh_user ON refresh_tokens(user_id);

-- --- patients ---
CREATE TABLE IF NOT EXISTS patients (
  id           TEXT PRIMARY KEY,
  tenant_id    TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  mrn          TEXT NOT NULL,
  name         TEXT NOT NULL,
  dob          DATE,
  sex          TEXT CHECK (sex IN ('F','M','X','U')),
  phone        TEXT,
  email        CITEXT,
  problems     JSONB NOT NULL DEFAULT '[]'::jsonb,
  meds         JSONB NOT NULL DEFAULT '[]'::jsonb,
  allergies    JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, mrn)
);

CREATE INDEX IF NOT EXISTS idx_patients_tenant ON patients(tenant_id);
CREATE INDEX IF NOT EXISTS idx_patients_name   ON patients(tenant_id, lower(name));

-- --- visits (FHIR Encounter + Composition rolled into one row for ergonomics) ---
CREATE TABLE IF NOT EXISTS visits (
  id                 TEXT PRIMARY KEY,
  tenant_id          TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  patient_id         TEXT NOT NULL REFERENCES patients(id) ON DELETE RESTRICT,
  provider_id        TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  chief_complaint    TEXT,
  status             TEXT NOT NULL DEFAULT 'in-progress'
                     CHECK (status IN ('in-progress','processing','draft','signed','error','cancelled')),
  started_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ended_at           TIMESTAMPTZ,
  duration_sec       INTEGER,
  audio_path         TEXT,
  audio_mime         TEXT,
  audio_bytes        BIGINT,
  audio_sha256       TEXT,
  transcript         JSONB,
  soap               JSONB,
  signed_by          TEXT REFERENCES users(id),
  signed_at          TIMESTAMPTZ,
  error_message      TEXT,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_visits_tenant     ON visits(tenant_id);
CREATE INDEX IF NOT EXISTS idx_visits_patient    ON visits(tenant_id, patient_id, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_visits_provider   ON visits(tenant_id, provider_id, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_visits_status     ON visits(tenant_id, status, started_at DESC);

-- --- audit events (HIPAA-required; immutable) ---
CREATE TABLE IF NOT EXISTS audit_events (
  id           BIGSERIAL PRIMARY KEY,
  tenant_id    TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  actor_id     TEXT REFERENCES users(id) ON DELETE SET NULL,
  actor_name   TEXT,
  action       TEXT NOT NULL,
  target_kind  TEXT,
  target_id    TEXT,
  target_label TEXT,
  ip           TEXT,
  user_agent   TEXT,
  outcome      TEXT NOT NULL CHECK (outcome IN ('success','failure')),
  meta         JSONB
);

CREATE INDEX IF NOT EXISTS idx_audit_tenant_at ON audit_events(tenant_id, at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_target    ON audit_events(target_kind, target_id);

-- --- migrations ledger ---
CREATE TABLE IF NOT EXISTS schema_migrations (
  version    INTEGER PRIMARY KEY,
  name       TEXT NOT NULL,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

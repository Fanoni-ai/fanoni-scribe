-- Phase 4 product surfaces: notifications feed, clinic forms, and billing.
--
-- Until now the V2 UI gated these screens ("coming soon / included during
-- pilot") because no backend existed. This migration gives each a real,
-- RLS-isolated home so the screens can stop faking and start round-tripping.
--
--   notifications  — per-tenant (optionally per-user) activity feed. Rows are
--                    written by the app when visits change state, members are
--                    invited, etc. The bell reads + marks them read.
--   clinic_forms   — tenant-authored intake / clinical questionnaires. A form
--                    is a name + an ordered array of field definitions.
--   form_responses — a filled-out form, optionally tied to a patient/visit.
--   tenant_billing — Stripe subscription mirror (customer + subscription ids,
--                    plan, status, seats, period end). One row per tenant.
--
-- RLS ordering rule (CLAUDE.md #2): create → (no cross-tenant backfill needed
-- here, all rows are born tenant-scoped) → ENABLE + FORCE RLS + policy.

-- ─────────────────────────────────────────────────────────────────────────
-- notifications
-- ─────────────────────────────────────────────────────────────────────────
CREATE TABLE notifications (
  id          text PRIMARY KEY DEFAULT 'ntf_' || encode(gen_random_bytes(6), 'hex'),
  tenant_id   text NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  /* NULL = clinic-wide (every member sees it); otherwise targeted at one user. */
  user_id     text REFERENCES users(id) ON DELETE CASCADE,
  /* Drives the icon + color in the bell panel. */
  kind        text NOT NULL DEFAULT 'info' CHECK (kind IN (
    'info', 'visit', 'draft', 'signed', 'error', 'invite', 'billing', 'system'
  )),
  title       text NOT NULL,
  body        text,
  /* Optional in-app route to open when the notification is clicked
   * (e.g. '/visits/vis_abc'). */
  link        text,
  read_at     timestamptz,
  created_at  timestamptz NOT NULL DEFAULT NOW()
);

CREATE INDEX notifications_feed_idx
  ON notifications (tenant_id, created_at DESC);
CREATE INDEX notifications_unread_idx
  ON notifications (tenant_id, user_id) WHERE read_at IS NULL;

ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications FORCE ROW LEVEL SECURITY;
CREATE POLICY notifications_tenant ON notifications
  USING (tenant_id = current_setting('app.tenant_id', true));

COMMENT ON TABLE notifications IS
  'Per-tenant activity feed surfaced in the V2 bell. user_id NULL = clinic-wide.';

-- ─────────────────────────────────────────────────────────────────────────
-- clinic_forms
-- ─────────────────────────────────────────────────────────────────────────
CREATE TABLE clinic_forms (
  id           text PRIMARY KEY DEFAULT 'frm_' || encode(gen_random_bytes(6), 'hex'),
  tenant_id    text NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name         text NOT NULL,
  description  text,
  /* Ordered field definitions. Shape:
   *   [{ key, label, type: 'text'|'textarea'|'select'|'checkbox'|'date'|'number',
   *      required: bool, options?: string[] }, ...] */
  fields       jsonb NOT NULL DEFAULT '[]'::jsonb,
  status       text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
  archived_at  timestamptz,
  created_at   timestamptz NOT NULL DEFAULT NOW(),
  updated_at   timestamptz NOT NULL DEFAULT NOW(),
  created_by   text REFERENCES users(id) ON DELETE SET NULL
);

CREATE INDEX clinic_forms_tenant_idx
  ON clinic_forms (tenant_id) WHERE archived_at IS NULL;

ALTER TABLE clinic_forms ENABLE ROW LEVEL SECURITY;
ALTER TABLE clinic_forms FORCE ROW LEVEL SECURITY;
CREATE POLICY clinic_forms_tenant ON clinic_forms
  USING (tenant_id = current_setting('app.tenant_id', true));

COMMENT ON TABLE clinic_forms IS
  'Tenant-authored intake/clinical questionnaires. fields is an ordered jsonb array of field defs.';

-- ─────────────────────────────────────────────────────────────────────────
-- form_responses
-- ─────────────────────────────────────────────────────────────────────────
CREATE TABLE form_responses (
  id          text PRIMARY KEY DEFAULT 'fres_' || encode(gen_random_bytes(6), 'hex'),
  tenant_id   text NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  form_id     text NOT NULL REFERENCES clinic_forms(id) ON DELETE CASCADE,
  patient_id  text REFERENCES patients(id) ON DELETE SET NULL,
  visit_id    text REFERENCES visits(id) ON DELETE SET NULL,
  /* { [fieldKey]: value } */
  answers     jsonb NOT NULL DEFAULT '{}'::jsonb,
  submitted_at timestamptz NOT NULL DEFAULT NOW(),
  created_by  text REFERENCES users(id) ON DELETE SET NULL
);

CREATE INDEX form_responses_form_idx    ON form_responses (form_id, submitted_at DESC);
CREATE INDEX form_responses_patient_idx ON form_responses (patient_id) WHERE patient_id IS NOT NULL;

ALTER TABLE form_responses ENABLE ROW LEVEL SECURITY;
ALTER TABLE form_responses FORCE ROW LEVEL SECURITY;
CREATE POLICY form_responses_tenant ON form_responses
  USING (tenant_id = current_setting('app.tenant_id', true));

COMMENT ON TABLE form_responses IS
  'Filled-out clinic_forms. Optionally linked to a patient and/or visit.';

-- ─────────────────────────────────────────────────────────────────────────
-- tenant_billing  (Stripe subscription mirror — one row per tenant)
-- ─────────────────────────────────────────────────────────────────────────
CREATE TABLE tenant_billing (
  tenant_id              text PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
  stripe_customer_id     text UNIQUE,
  stripe_subscription_id text UNIQUE,
  /* Mirror of the Stripe subscription. 'none' = never subscribed (pilot). */
  status                 text NOT NULL DEFAULT 'none' CHECK (status IN (
    'none', 'trialing', 'active', 'past_due', 'canceled', 'incomplete', 'unpaid'
  )),
  plan                   text,                 -- price/plan nickname, e.g. 'clinic_pro'
  seats                  integer NOT NULL DEFAULT 0,
  current_period_end     timestamptz,
  cancel_at_period_end   boolean NOT NULL DEFAULT false,
  created_at             timestamptz NOT NULL DEFAULT NOW(),
  updated_at             timestamptz NOT NULL DEFAULT NOW()
);

-- Looked up by Stripe webhooks (by customer id) with RLS off — see billing
-- route. The PK + unique indexes cover the access paths.
ALTER TABLE tenant_billing ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_billing FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_billing_tenant ON tenant_billing
  USING (tenant_id = current_setting('app.tenant_id', true));

COMMENT ON TABLE tenant_billing IS
  'Stripe subscription mirror, one row per tenant. Written by the billing webhook (RLS-off), read tenant-scoped.';

-- #52 — per-user template favourites. A clinician can star the templates they
-- reach for most; the V2 My Templates screen surfaces them first.
--
-- Keyed by (user_id, template_id). tenant_id is carried for RLS so a user can
-- only ever favourite within their own tenant's visibility (community +
-- own-tenant templates).

CREATE TABLE note_template_favourites (
  tenant_id    text NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id      text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  template_id  text NOT NULL REFERENCES note_templates(id) ON DELETE CASCADE,
  created_at   timestamptz NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, template_id)
);

CREATE INDEX note_template_favourites_tenant_idx ON note_template_favourites (tenant_id);

ALTER TABLE note_template_favourites ENABLE ROW LEVEL SECURITY;
ALTER TABLE note_template_favourites FORCE ROW LEVEL SECURITY;
CREATE POLICY note_template_favourites_tenant ON note_template_favourites
  USING (tenant_id = current_setting('app.tenant_id', true));

COMMENT ON TABLE note_template_favourites IS
  'Per-user starred note templates. RLS-scoped to the user''s tenant.';

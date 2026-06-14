/* /api/templates — CRUD for note templates.
 *
 * Visibility rules (enforced both at the SQL layer via RLS and as a
 * defense-in-depth check in the route):
 *   - GET / and GET /:id return community templates (tenant_id IS NULL)
 *     UNION the caller's tenant templates.
 *   - POST creates a tenant template (Owner/Admin only). Community
 *     templates ship via the migration seed — they can't be created
 *     via the API.
 *   - PATCH/DELETE only the caller's tenant templates. Community
 *     templates are immutable from the API (would need a migration to
 *     change them).
 *
 * The Gemini pipeline picks one of these per visit; visits.template_id
 * was added in migration 019.
 */
import { Router } from 'express';
import { z } from 'zod';
import { query, withTenant } from '../db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { HttpError } from '../middleware/error.js';
import { suggestTemplates } from '../services/template-suggest.js';

export const templatesRouter = Router();
templatesRouter.use(requireAuth);

interface TemplateRow {
  id: string;
  tenant_id: string | null;
  name: string;
  description: string | null;
  category: string;
  sections: unknown;
  is_default: boolean;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
  created_by: string | null;
}

function row2json(r: TemplateRow & { is_favourite?: boolean }) {
  return {
    id: r.id,
    /** When null, the row is a community template (visible to all tenants). */
    tenantId: r.tenant_id,
    name: r.name,
    description: r.description,
    category: r.category,
    sections: r.sections,
    isDefault: r.is_default,
    isCommunity: r.tenant_id === null,
    isFavourite: r.is_favourite ?? false,
    archivedAt: r.archived_at,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

const COLS = 'id, tenant_id, name, description, category, sections, is_default, archived_at, created_at, updated_at, created_by';

const SectionSchema = z.object({
  key: z.string().min(1).max(40).regex(/^[a-z][a-zA-Z0-9]*$/, 'key must be camelCase, start with lowercase'),
  label: z.string().min(1).max(120),
  type: z.enum(['text', 'list', 'object']),
  prompt_hint: z.string().min(1).max(500),
});

const CategorySchema = z.enum([
  'soap', 'dap', 'discharge', 'h-and-p', 'group-therapy',
  'initial-interview', 'follow-up', 'custom',
]);

const CreateInput = z.object({
  name: z.string().min(1).max(120),
  description: z.string().max(500).optional(),
  category: CategorySchema,
  sections: z.array(SectionSchema).min(1).max(30),
  isDefault: z.boolean().optional(),
});

const UpdateInput = CreateInput.partial();

/* GET /api/templates — community + tenant. Archived excluded by default. */
templatesRouter.get('/', async (req, res, next) => {
  try {
    const includeArchived = req.query.includeArchived === 'true';
    const rows = await withTenant(req.user!.tid, async (client) => {
      // #52 — LEFT JOIN the caller's favourites so each row carries isFavourite.
      const r = await client.query<TemplateRow & { is_favourite: boolean }>(
        `SELECT nt.id, nt.tenant_id, nt.name, nt.description, nt.category, nt.sections,
                nt.is_default, nt.archived_at, nt.created_at, nt.updated_at, nt.created_by,
                (f.template_id IS NOT NULL) AS is_favourite
           FROM note_templates nt
           LEFT JOIN note_template_favourites f
                  ON f.template_id = nt.id AND f.user_id = $1
          ${includeArchived ? '' : 'WHERE nt.archived_at IS NULL'}
          ORDER BY
            is_favourite DESC,
            nt.tenant_id IS NULL DESC,   -- community first
            nt.is_default DESC,
            nt.name ASC`,
        [req.user!.sub],
      );
      return r.rows;
    });
    res.json({ templates: rows.map(row2json) });
  } catch (err) { next(err); }
});

/* GET /api/templates/:id */
templatesRouter.get('/:id', async (req, res, next) => {
  try {
    const row = await withTenant(req.user!.tid, async (client) => {
      const r = await client.query<TemplateRow>(`SELECT ${COLS} FROM note_templates WHERE id = $1`, [req.params.id]);
      return r.rows[0];
    });
    if (!row) throw new HttpError(404, 'not-found', 'Template not found');
    res.json(row2json(row));
  } catch (err) { next(err); }
});

/* POST /api/templates/suggest — Gemini Flash ranks visible templates by
 * fit for a given chief complaint. Read-only, no template state changes.
 * Returns top suggestions with confidence + one-line rationale. */
const SuggestInput = z.object({
  chiefComplaint: z.string().min(1).max(500),
  patientContext: z.string().max(2000).optional(),
  limit: z.number().int().min(1).max(6).optional(),
});

templatesRouter.post('/suggest', async (req, res, next) => {
  try {
    const input = SuggestInput.parse(req.body);
    // Templates visible to this tenant (community + own). Reuse the same
    // visibility query as GET / so suggestions never leak templates that
    // belong to other tenants.
    const rows = await withTenant(req.user!.tid, async (client) => {
      const r = await client.query<TemplateRow>(
        `SELECT ${COLS} FROM note_templates WHERE archived_at IS NULL`,
      );
      return r.rows;
    });
    if (rows.length === 0) {
      res.json({ suggestions: [] });
      return;
    }
    const suggestions = await suggestTemplates({
      chiefComplaint: input.chiefComplaint,
      patientContext: input.patientContext,
      templates: rows.map((r) => ({
        id: r.id,
        name: r.name,
        description: r.description,
        category: r.category,
      })),
      limit: input.limit ?? 3,
    });
    res.json({ suggestions });
  } catch (err) { next(err); }
});

/* POST /api/templates — Owner/Admin creates a tenant template. */
templatesRouter.post('/', requireRole('Owner', 'Admin'), async (req, res, next) => {
  try {
    const input = CreateInput.parse(req.body);

    const row = await withTenant(req.user!.tid, async (client) => {
      // If isDefault, clear any prior default for this tenant first.
      if (input.isDefault) {
        await client.query(
          `UPDATE note_templates SET is_default = false
             WHERE tenant_id = $1 AND is_default = true AND archived_at IS NULL`,
          [req.user!.tid],
        );
      }
      const r = await client.query<TemplateRow>(
        `INSERT INTO note_templates
           (tenant_id, name, description, category, sections, is_default, created_by)
         VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7)
         RETURNING ${COLS}`,
        [
          req.user!.tid, input.name, input.description ?? null,
          input.category, JSON.stringify(input.sections),
          input.isDefault ?? false, req.user!.sub,
        ],
      );
      return r.rows[0];
    });
    res.status(201).json(row2json(row));
  } catch (err) { next(err); }
});

/* PATCH /api/templates/:id — only own-tenant. Community templates are immutable. */
templatesRouter.patch('/:id', requireRole('Owner', 'Admin'), async (req, res, next) => {
  try {
    const input = UpdateInput.parse(req.body);

    const row = await withTenant(req.user!.tid, async (client) => {
      // RLS will block other-tenant rows; also block community templates explicitly.
      const cur = await client.query<{ tenant_id: string | null }>(
        'SELECT tenant_id FROM note_templates WHERE id = $1 FOR UPDATE',
        [req.params.id],
      );
      if (!cur.rows[0]) throw new HttpError(404, 'not-found', 'Template not found');
      if (cur.rows[0].tenant_id === null) {
        throw new HttpError(403, 'forbidden', 'Community templates are read-only. Duplicate it to customize.');
      }

      if (input.isDefault === true) {
        await client.query(
          `UPDATE note_templates SET is_default = false
             WHERE tenant_id = $1 AND id != $2 AND is_default = true AND archived_at IS NULL`,
          [req.user!.tid, req.params.id],
        );
      }

      const sets: string[] = ['updated_at = NOW()'];
      const params: unknown[] = [];
      if (input.name        !== undefined) { params.push(input.name);                          sets.push(`name = $${params.length}`); }
      if (input.description !== undefined) { params.push(input.description);                   sets.push(`description = $${params.length}`); }
      if (input.category    !== undefined) { params.push(input.category);                      sets.push(`category = $${params.length}`); }
      if (input.sections    !== undefined) { params.push(JSON.stringify(input.sections));      sets.push(`sections = $${params.length}::jsonb`); }
      if (input.isDefault   !== undefined) { params.push(input.isDefault);                     sets.push(`is_default = $${params.length}`); }

      params.push(req.params.id);
      const r = await client.query<TemplateRow>(
        `UPDATE note_templates SET ${sets.join(', ')} WHERE id = $${params.length} RETURNING ${COLS}`,
        params,
      );
      return r.rows[0];
    });
    res.json(row2json(row));
  } catch (err) { next(err); }
});

/* DELETE /api/templates/:id — soft-delete (archived_at = NOW()) so prior
 * visits keep their template_id resolvable. Community templates are immutable. */
templatesRouter.delete('/:id', requireRole('Owner', 'Admin'), async (req, res, next) => {
  try {
    const row = await withTenant(req.user!.tid, async (client) => {
      const cur = await client.query<{ tenant_id: string | null }>(
        'SELECT tenant_id FROM note_templates WHERE id = $1',
        [req.params.id],
      );
      if (!cur.rows[0]) throw new HttpError(404, 'not-found', 'Template not found');
      if (cur.rows[0].tenant_id === null) {
        throw new HttpError(403, 'forbidden', 'Community templates cannot be archived.');
      }
      const r = await client.query<TemplateRow>(
        `UPDATE note_templates SET archived_at = NOW(), is_default = false
           WHERE id = $1 AND archived_at IS NULL RETURNING ${COLS}`,
        [req.params.id],
      );
      return r.rows[0];
    });
    if (!row) throw new HttpError(404, 'not-found', 'Already archived');
    res.json(row2json(row));
  } catch (err) { next(err); }
});

/* POST /api/templates/:id/duplicate — copy a community OR own-tenant template
 *  into the caller's tenant for customization. */
templatesRouter.post('/:id/duplicate', requireRole('Owner', 'Admin'), async (req, res, next) => {
  try {
    const row = await withTenant(req.user!.tid, async (client) => {
      const src = await client.query<TemplateRow>(`SELECT ${COLS} FROM note_templates WHERE id = $1`, [req.params.id]);
      if (!src.rows[0]) throw new HttpError(404, 'not-found', 'Template not found');
      const s = src.rows[0];
      const r = await client.query<TemplateRow>(
        `INSERT INTO note_templates
           (tenant_id, name, description, category, sections, is_default, created_by)
         VALUES ($1, $2, $3, $4, $5::jsonb, false, $6)
         RETURNING ${COLS}`,
        [
          req.user!.tid,
          `${s.name} (copy)`,
          s.description,
          s.category,
          JSON.stringify(s.sections),
          req.user!.sub,
        ],
      );
      return r.rows[0];
    });
    res.status(201).json(row2json(row));
  } catch (err) { next(err); }
});

/* #52 — POST /api/templates/:id/favourite — star a template for the caller.
 *  Idempotent. Any authenticated member can favourite a template visible to
 *  them (community or own-tenant). */
templatesRouter.post('/:id/favourite', async (req, res, next) => {
  try {
    await withTenant(req.user!.tid, async (client) => {
      // RLS on note_templates ensures the id is visible to this tenant.
      const exists = await client.query('SELECT 1 FROM note_templates WHERE id = $1', [req.params.id]);
      if (!exists.rows[0]) throw new HttpError(404, 'not-found', 'Template not found');
      await client.query(
        `INSERT INTO note_template_favourites (tenant_id, user_id, template_id)
         VALUES ($1, $2, $3)
         ON CONFLICT (user_id, template_id) DO NOTHING`,
        [req.user!.tid, req.user!.sub, req.params.id],
      );
    });
    res.json({ ok: true, isFavourite: true });
  } catch (err) { next(err); }
});

/* DELETE /api/templates/:id/favourite — un-star. */
templatesRouter.delete('/:id/favourite', async (req, res, next) => {
  try {
    await withTenant(req.user!.tid, async (client) => {
      await client.query(
        `DELETE FROM note_template_favourites WHERE user_id = $1 AND template_id = $2`,
        [req.user!.sub, req.params.id],
      );
    });
    res.json({ ok: true, isFavourite: false });
  } catch (err) { next(err); }
});

/* Helper kept here (not in db.ts) since templates is the only consumer for now.
 *  Used by the visits route when a visit needs the active template. */
export async function getDefaultTemplate(tenantId: string): Promise<TemplateRow | null> {
  // Prefer tenant default, fall back to community default (the seeded SOAP).
  const r = await query<TemplateRow>(
    `SELECT ${COLS} FROM note_templates
      WHERE archived_at IS NULL
        AND ((tenant_id = $1 AND is_default = true) OR (tenant_id IS NULL AND is_default = true))
      ORDER BY tenant_id IS NULL ASC
      LIMIT 1`,
    [tenantId],
  );
  return r.rows[0] ?? null;
}

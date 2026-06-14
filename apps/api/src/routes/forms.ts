/* /api/forms — tenant-authored intake / clinical questionnaires + responses.
 *
 * A form is a name + an ordered array of field definitions. Owner/Admin
 * author them; any authenticated member can submit a response (e.g. a nurse
 * filling intake). All rows are tenant-scoped via RLS (migration 022).
 *
 * Routes:
 *   GET    /api/forms                 list (own tenant; archived excluded)
 *   GET    /api/forms/:id             one form
 *   POST   /api/forms                 create (Owner/Admin)
 *   PATCH  /api/forms/:id             update (Owner/Admin)
 *   DELETE /api/forms/:id             soft-archive (Owner/Admin)
 *   GET    /api/forms/:id/responses   list responses for a form
 *   POST   /api/forms/:id/responses   submit a response (any member)
 */
import { Router } from 'express';
import { z } from 'zod';
import { withTenant } from '../db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { HttpError } from '../middleware/error.js';
import { writeAudit } from '../audit.js';

export const formsRouter = Router();
formsRouter.use(requireAuth);

interface FormRow {
  id: string;
  tenant_id: string;
  name: string;
  description: string | null;
  fields: unknown;
  status: string;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
  created_by: string | null;
  response_count?: string;
}

interface ResponseRow {
  id: string;
  form_id: string;
  patient_id: string | null;
  visit_id: string | null;
  answers: unknown;
  submitted_at: string;
  created_by: string | null;
}

function form2json(r: FormRow) {
  return {
    id: r.id,
    name: r.name,
    description: r.description,
    fields: r.fields,
    status: r.status,
    archivedAt: r.archived_at,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    responseCount: r.response_count !== undefined ? parseInt(r.response_count, 10) : undefined,
  };
}

function resp2json(r: ResponseRow) {
  return {
    id: r.id,
    formId: r.form_id,
    patientId: r.patient_id,
    visitId: r.visit_id,
    answers: r.answers,
    submittedAt: r.submitted_at,
  };
}

const COLS = 'id, tenant_id, name, description, fields, status, archived_at, created_at, updated_at, created_by';

const FieldSchema = z.object({
  key: z.string().min(1).max(40).regex(/^[a-z][a-zA-Z0-9_]*$/, 'key must start lowercase, alnum/underscore'),
  label: z.string().min(1).max(160),
  type: z.enum(['text', 'textarea', 'select', 'checkbox', 'date', 'number']),
  required: z.boolean().optional(),
  options: z.array(z.string().max(120)).max(50).optional(),
});

const CreateInput = z.object({
  name: z.string().min(1).max(160),
  description: z.string().max(1000).optional(),
  fields: z.array(FieldSchema).max(100).default([]),
  status: z.enum(['draft', 'published']).optional(),
});

const UpdateInput = z.object({
  name: z.string().min(1).max(160).optional(),
  description: z.string().max(1000).nullable().optional(),
  fields: z.array(FieldSchema).max(100).optional(),
  status: z.enum(['draft', 'published', 'archived']).optional(),
}).refine((o) => Object.keys(o).length > 0, { message: 'No fields to update' });

/* GET /api/forms — own tenant, archived excluded by default, with response counts. */
formsRouter.get('/', async (req, res, next) => {
  try {
    const includeArchived = req.query.includeArchived === 'true';
    const rows = await withTenant(req.user!.tid, async (client) => {
      const r = await client.query<FormRow>(
        `SELECT ${COLS},
                (SELECT COUNT(*)::text FROM form_responses fr WHERE fr.form_id = f.id) AS response_count
           FROM clinic_forms f
          ${includeArchived ? '' : 'WHERE archived_at IS NULL'}
          ORDER BY updated_at DESC`,
      );
      return r.rows;
    });
    res.json({ forms: rows.map(form2json) });
  } catch (err) { next(err); }
});

/* GET /api/forms/:id */
formsRouter.get('/:id', async (req, res, next) => {
  try {
    const row = await withTenant(req.user!.tid, async (client) => {
      const r = await client.query<FormRow>(
        `SELECT ${COLS},
                (SELECT COUNT(*)::text FROM form_responses fr WHERE fr.form_id = f.id) AS response_count
           FROM clinic_forms f WHERE id = $1`,
        [req.params.id],
      );
      return r.rows[0];
    });
    if (!row) throw new HttpError(404, 'not-found', 'Form not found');
    res.json(form2json(row));
  } catch (err) { next(err); }
});

/* POST /api/forms — Owner/Admin create. */
formsRouter.post('/', requireRole('Owner', 'Admin'), async (req, res, next) => {
  try {
    const input = CreateInput.parse(req.body);
    const row = await withTenant(req.user!.tid, async (client) => {
      const r = await client.query<FormRow>(
        `INSERT INTO clinic_forms (tenant_id, name, description, fields, status, created_by)
         VALUES ($1, $2, $3, $4::jsonb, $5, $6)
         RETURNING ${COLS}`,
        [
          req.user!.tid, input.name, input.description ?? null,
          JSON.stringify(input.fields), input.status ?? 'draft', req.user!.sub,
        ],
      );
      return r.rows[0];
    });
    await writeAudit({
      tenantId: req.user!.tid, actorId: req.user!.sub, actorName: req.user!.name,
      action: 'form.created', targetId: row.id, targetLabel: row.name, outcome: 'success',
    }).catch(() => {});
    res.status(201).json(form2json(row));
  } catch (err) { next(err); }
});

/* PATCH /api/forms/:id — Owner/Admin update. */
formsRouter.patch('/:id', requireRole('Owner', 'Admin'), async (req, res, next) => {
  try {
    const input = UpdateInput.parse(req.body);
    const row = await withTenant(req.user!.tid, async (client) => {
      const cur = await client.query<{ id: string }>('SELECT id FROM clinic_forms WHERE id = $1 FOR UPDATE', [req.params.id]);
      if (!cur.rows[0]) throw new HttpError(404, 'not-found', 'Form not found');

      const sets: string[] = ['updated_at = NOW()'];
      const params: unknown[] = [];
      if (input.name        !== undefined) { params.push(input.name);                   sets.push(`name = $${params.length}`); }
      if (input.description !== undefined) { params.push(input.description);            sets.push(`description = $${params.length}`); }
      if (input.fields      !== undefined) { params.push(JSON.stringify(input.fields)); sets.push(`fields = $${params.length}::jsonb`); }
      if (input.status      !== undefined) {
        params.push(input.status);
        sets.push(`status = $${params.length}`);
        // archiving via status keeps archived_at in sync
        if (input.status === 'archived') sets.push('archived_at = NOW()');
      }
      params.push(req.params.id);
      const r = await client.query<FormRow>(
        `UPDATE clinic_forms SET ${sets.join(', ')} WHERE id = $${params.length} RETURNING ${COLS}`,
        params,
      );
      return r.rows[0];
    });
    await writeAudit({
      tenantId: req.user!.tid, actorId: req.user!.sub, actorName: req.user!.name,
      action: 'form.updated', targetId: row.id, targetLabel: row.name, outcome: 'success',
    }).catch(() => {});
    res.json(form2json(row));
  } catch (err) { next(err); }
});

/* DELETE /api/forms/:id — soft-archive so prior responses stay resolvable. */
formsRouter.delete('/:id', requireRole('Owner', 'Admin'), async (req, res, next) => {
  try {
    const row = await withTenant(req.user!.tid, async (client) => {
      const r = await client.query<FormRow>(
        `UPDATE clinic_forms SET archived_at = NOW(), status = 'archived', updated_at = NOW()
           WHERE id = $1 AND archived_at IS NULL RETURNING ${COLS}`,
        [req.params.id],
      );
      return r.rows[0];
    });
    if (!row) throw new HttpError(404, 'not-found', 'Form not found or already archived');
    await writeAudit({
      tenantId: req.user!.tid, actorId: req.user!.sub, actorName: req.user!.name,
      action: 'form.deleted', targetId: row.id, targetLabel: row.name, outcome: 'success',
    }).catch(() => {});
    res.json(form2json(row));
  } catch (err) { next(err); }
});

/* GET /api/forms/:id/responses — list responses for a form. */
formsRouter.get('/:id/responses', async (req, res, next) => {
  try {
    const rows = await withTenant(req.user!.tid, async (client) => {
      const exists = await client.query('SELECT 1 FROM clinic_forms WHERE id = $1', [req.params.id]);
      if (!exists.rows[0]) throw new HttpError(404, 'not-found', 'Form not found');
      const r = await client.query<ResponseRow>(
        `SELECT id, form_id, patient_id, visit_id, answers, submitted_at, created_by
           FROM form_responses WHERE form_id = $1 ORDER BY submitted_at DESC LIMIT 200`,
        [req.params.id],
      );
      return r.rows;
    });
    res.json({ responses: rows.map(resp2json) });
  } catch (err) { next(err); }
});

/* POST /api/forms/:id/responses — submit a response. Any authenticated member. */
const ResponseInput = z.object({
  patientId: z.string().nullable().optional(),
  visitId: z.string().nullable().optional(),
  answers: z.record(z.string(), z.unknown()).default({}),
});

formsRouter.post('/:id/responses', async (req, res, next) => {
  try {
    const input = ResponseInput.parse(req.body);
    const row = await withTenant(req.user!.tid, async (client) => {
      const form = await client.query<{ status: string }>('SELECT status FROM clinic_forms WHERE id = $1', [req.params.id]);
      if (!form.rows[0]) throw new HttpError(404, 'not-found', 'Form not found');
      if (form.rows[0].status === 'archived') throw new HttpError(409, 'archived', 'Form is archived');
      const r = await client.query<ResponseRow>(
        `INSERT INTO form_responses (tenant_id, form_id, patient_id, visit_id, answers, created_by)
         VALUES ($1, $2, $3, $4, $5::jsonb, $6)
         RETURNING id, form_id, patient_id, visit_id, answers, submitted_at, created_by`,
        [
          req.user!.tid, req.params.id, input.patientId ?? null, input.visitId ?? null,
          JSON.stringify(input.answers), req.user!.sub,
        ],
      );
      return r.rows[0];
    });
    await writeAudit({
      tenantId: req.user!.tid, actorId: req.user!.sub, actorName: req.user!.name,
      action: 'form.response.created', targetId: row.id, targetLabel: req.params.id, outcome: 'success',
    }).catch(() => {});
    res.status(201).json(resp2json(row));
  } catch (err) { next(err); }
});

/* Patients — CRUD. Every query runs inside withTenant() so RLS enforces
 * isolation even if a WHERE clause is missed. */
import { Router } from 'express';
import { z } from 'zod';
import { withTenant } from '../db.js';
import { writeAudit } from '../audit.js';
import { newId } from '../lib/id.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { HttpError } from '../middleware/error.js';
import { syncFhirPatients } from '../services/fhir-patient-sync.js';
import { env } from '../env.js';

export const patientsRouter = Router();
patientsRouter.use(requireAuth);

const PatientInput = z.object({
  mrn:  z.string().min(1),
  name: z.string().min(1),
  dob:  z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  sex:  z.enum(['F','M','X','U']).optional(),
  phone: z.string().optional(),
  email: z.string().email().optional(),
  problems:  z.array(z.string()).default([]),
  meds:      z.array(z.string()).default([]),
  allergies: z.array(z.string()).default([]),
});

interface PatientRow {
  id: string;
  tenant_id: string;
  mrn: string;
  name: string;
  dob: string | null;
  sex: 'F' | 'M' | 'X' | 'U' | null;
  phone: string | null;
  email: string | null;
  problems: string[];
  meds: string[];
  allergies: string[];
  created_at: string;
  updated_at: string;
  last_visit_at: string | null;
}

function row2json(r: PatientRow) {
  const age = r.dob ? Math.floor((Date.now() - new Date(r.dob).getTime()) / (365.25 * 86_400_000)) : null;
  return {
    id: r.id, mrn: r.mrn, name: r.name, dob: r.dob, sex: r.sex, age,
    phone: r.phone, email: r.email,
    problems: r.problems, meds: r.meds, allergies: r.allergies,
    createdAt: r.created_at, updatedAt: r.updated_at,
    lastVisitAt: r.last_visit_at,
  };
}

patientsRouter.get('/', async (req, res, next) => {
  try {
    const q = z.object({
      q: z.string().optional(),
      limit: z.coerce.number().int().min(1).max(200).default(50),
      offset: z.coerce.number().int().min(0).default(0),
    }).parse(req.query);

    const result = await withTenant(req.user!.tid, async (client) => {
      const params: unknown[] = [q.limit, q.offset];
      let where = '';
      if (q.q) {
        params.push(`%${q.q.toLowerCase()}%`);
        where = ` WHERE LOWER(p.name) LIKE $${params.length} OR LOWER(p.mrn) LIKE $${params.length}`;
      }
      const { rows } = await client.query<PatientRow>(
        `SELECT p.*,
                (SELECT MAX(started_at) FROM visits v WHERE v.patient_id = p.id) AS last_visit_at
           FROM patients p ${where}
          ORDER BY p.name ASC
          LIMIT $1 OFFSET $2`,
        params,
      );
      return rows.map(row2json);
    });

    res.json({ patients: result, total: result.length });
  } catch (err) { next(err); }
});

patientsRouter.get('/:id', async (req, res, next) => {
  try {
    const patient = await withTenant(req.user!.tid, async (client) => {
      const { rows } = await client.query<PatientRow>(
        `SELECT p.*,
                (SELECT MAX(started_at) FROM visits v WHERE v.patient_id = p.id) AS last_visit_at
           FROM patients p
          WHERE p.id = $1`,
        [req.params.id],
      );
      return rows[0] ?? null;
    });
    if (!patient) throw new HttpError(404, 'not-found', 'Patient not found');

    await writeAudit({
      tenantId: req.user!.tid, actorId: req.user!.sub, actorName: req.user!.name,
      action: 'patient.viewed', targetKind: 'patient', targetId: req.params.id, targetLabel: patient.name,
      outcome: 'success', req,
    });
    res.json(row2json(patient));
  } catch (err) { next(err); }
});

patientsRouter.post('/', requireRole('Owner', 'Admin', 'Provider'), async (req, res, next) => {
  try {
    const input = PatientInput.parse(req.body);
    const id = newId('pat');

    const created = await withTenant(req.user!.tid, async (client) => {
      const { rows } = await client.query<PatientRow>(
        `INSERT INTO patients (id, tenant_id, mrn, name, dob, sex, phone, email, problems, meds, allergies)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10::jsonb,$11::jsonb)
         RETURNING *, NULL::timestamptz AS last_visit_at`,
        [
          id, req.user!.tid, input.mrn, input.name,
          input.dob ?? null, input.sex ?? null, input.phone ?? null, input.email ?? null,
          JSON.stringify(input.problems), JSON.stringify(input.meds), JSON.stringify(input.allergies),
        ],
      );
      return rows[0];
    });

    await writeAudit({
      tenantId: req.user!.tid, actorId: req.user!.sub, actorName: req.user!.name,
      action: 'patient.created', targetKind: 'patient', targetId: id, targetLabel: input.name,
      outcome: 'success', req,
    });
    res.status(201).json(row2json(created));
  } catch (err) {
    if ((err as { code?: string }).code === '23505') {
      return next(new HttpError(409, 'conflict', 'MRN already exists for this tenant'));
    }
    next(err);
  }
});

// Re-sync patients from the EHR FHIR server on demand.
// The clinician calls this by passing their current EHR JWT.
// Returns the number of patients synced/updated.
patientsRouter.post('/sync', requireRole('Owner', 'Admin', 'Provider'), async (req, res, next) => {
  try {
    const { fhirToken, fhirBaseUrl } = z.object({
      fhirToken:   z.string().min(1),
      fhirBaseUrl: z.string().url().optional(),
    }).parse(req.body);
    const base = fhirBaseUrl ?? env.EHR_FHIR_BASE_URL;
    if (!base) throw new HttpError(503, 'not-configured', 'EHR FHIR base URL not configured on this server');
    const synced = await syncFhirPatients(req.user!.tid, fhirToken, base);
    res.json({ synced });
  } catch (err) { next(err); }
});

patientsRouter.patch('/:id', requireRole('Owner', 'Admin', 'Provider'), async (req, res, next) => {
  try {
    const input = PatientInput.partial().parse(req.body);
    const fields = Object.entries(input);
    if (fields.length === 0) throw new HttpError(400, 'validation', 'No fields to update');

    const updated = await withTenant(req.user!.tid, async (client) => {
      const sets: string[] = [];
      const params: unknown[] = [];
      for (const [k, v] of fields) {
        params.push(['problems','meds','allergies'].includes(k) ? JSON.stringify(v) : v);
        sets.push(`${k} = $${params.length}${['problems','meds','allergies'].includes(k) ? '::jsonb' : ''}`);
      }
      params.push(req.params.id);
      const { rows } = await client.query<PatientRow>(
        `UPDATE patients SET ${sets.join(', ')}, updated_at = NOW()
          WHERE id = $${params.length}
          RETURNING *, (SELECT MAX(started_at) FROM visits v WHERE v.patient_id = patients.id) AS last_visit_at`,
        params,
      );
      return rows[0] ?? null;
    });

    if (!updated) throw new HttpError(404, 'not-found', 'Patient not found');

    await writeAudit({
      tenantId: req.user!.tid, actorId: req.user!.sub, actorName: req.user!.name,
      action: 'patient.updated', targetKind: 'patient', targetId: req.params.id, targetLabel: updated.name,
      outcome: 'success', req,
    });
    res.json(row2json(updated));
  } catch (err) { next(err); }
});

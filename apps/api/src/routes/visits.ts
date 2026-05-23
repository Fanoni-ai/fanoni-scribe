/* Visits: list, detail, create, edit SOAP, sign, cancel, consent.
 * Every query runs inside withTenant() so RLS enforces tenant isolation. */
import { Router } from 'express';
import { z } from 'zod';
import { withTenant } from '../db.js';
import { writeAudit } from '../audit.js';
import { newId } from '../lib/id.js';
import { requireAuth } from '../middleware/auth.js';
import { HttpError } from '../middleware/error.js';
import { recordConsent, requiredSignersForVisit } from '../services/consent-store.js';

export const visitsRouter = Router();
visitsRouter.use(requireAuth);

interface VisitRow {
  id: string;
  tenant_id: string;
  patient_id: string;
  provider_id: string;
  patient_name: string;
  patient_dob: string | null;
  patient_sex: string | null;
  patient_mrn: string | null;
  patient_problems: string[] | null;
  patient_allergies: string[] | null;
  chief_complaint: string | null;
  status: 'in-progress' | 'processing' | 'draft' | 'signed' | 'error' | 'cancelled';
  started_at: string;
  ended_at: string | null;
  duration_sec: number | null;
  audio_path: string | null;
  audio_mime: string | null;
  audio_bytes: number | null;
  transcript: unknown;
  soap: unknown;
  signed_by: string | null;
  signed_by_name: string | null;
  signed_at: string | null;
  provider_name: string;
}

function row2json(r: VisitRow) {
  return {
    id: r.id,
    patientId: r.patient_id,
    patientName: r.patient_name,
    patientDob: r.patient_dob,
    patientSex: r.patient_sex,
    patientMrn: r.patient_mrn,
    patientProblems: r.patient_problems ?? [],
    patientAllergies: r.patient_allergies ?? [],
    chiefComplaint: r.chief_complaint,
    status: r.status,
    startedAt: r.started_at,
    endedAt: r.ended_at,
    durationSec: r.duration_sec,
    hasAudio: !!r.audio_path,
    audioMime: r.audio_mime,
    audioBytes: r.audio_bytes,
    transcript: r.transcript,
    soap: r.soap,
    providerName: r.provider_name,
    signedByName: r.signed_by_name,
    signedAt: r.signed_at,
  };
}

const LIST_COLUMNS = `
  v.*,
  p.name      AS patient_name,
  p.dob       AS patient_dob,
  p.sex       AS patient_sex,
  p.mrn       AS patient_mrn,
  p.problems  AS patient_problems,
  p.allergies AS patient_allergies,
  pr.name AS provider_name,
  s.name  AS signed_by_name
`;
// Note: the JOIN to users (pr, s) crosses tenant boundary intentionally —
// users isn't under RLS. The visit row IS under RLS, which gates everything.
const LIST_JOINS = `
  FROM visits v
  JOIN patients p ON p.id = v.patient_id
  JOIN users    pr ON pr.id = v.provider_id
  LEFT JOIN users s  ON s.id  = v.signed_by
`;

visitsRouter.get('/', async (req, res, next) => {
  try {
    const q = z.object({
      status: z.enum(['in-progress','processing','draft','signed','error','cancelled']).optional(),
      patientId: z.string().optional(),
      limit:  z.coerce.number().int().min(1).max(200).default(50),
      offset: z.coerce.number().int().min(0).default(0),
    }).parse(req.query);

    const list = await withTenant(req.user!.tid, async (client) => {
      const params: unknown[] = [q.limit, q.offset];
      const filters: string[] = [];
      if (q.status)    { params.push(q.status);    filters.push(`v.status = $${params.length}`); }
      if (q.patientId) { params.push(q.patientId); filters.push(`v.patient_id = $${params.length}`); }
      const where = filters.length ? `WHERE ${filters.join(' AND ')}` : '';
      const { rows } = await client.query<VisitRow>(
        `SELECT ${LIST_COLUMNS} ${LIST_JOINS} ${where}
          ORDER BY v.started_at DESC
          LIMIT $1 OFFSET $2`,
        params,
      );
      return rows;
    });
    res.json({ visits: list.map(row2json) });
  } catch (err) { next(err); }
});

visitsRouter.get('/:id', async (req, res, next) => {
  try {
    const visit = await withTenant(req.user!.tid, async (client) => {
      const { rows } = await client.query<VisitRow>(
        `SELECT ${LIST_COLUMNS} ${LIST_JOINS} WHERE v.id = $1`,
        [req.params.id],
      );
      return rows[0] ?? null;
    });
    if (!visit) throw new HttpError(404, 'not-found', 'Visit not found');

    await writeAudit({
      tenantId: req.user!.tid, actorId: req.user!.sub, actorName: req.user!.name,
      action: 'visit.viewed', targetKind: 'visit', targetId: visit.id, targetLabel: visit.patient_name,
      outcome: 'success', req,
    });
    res.json(row2json(visit));
  } catch (err) { next(err); }
});

const CreateVisitInput = z.object({
  patientId: z.string(),
  chiefComplaint: z.string().optional(),
});

visitsRouter.post('/', async (req, res, next) => {
  try {
    const input = CreateVisitInput.parse(req.body);
    const id = newId('vst');

    const result = await withTenant(req.user!.tid, async (client) => {
      // verify the patient belongs to this tenant (RLS will return zero rows otherwise)
      const { rows: prows } = await client.query<{ id: string; name: string }>(
        'SELECT id, name FROM patients WHERE id = $1',
        [input.patientId],
      );
      if (prows.length === 0) throw new HttpError(404, 'not-found', 'Patient not found in tenant');

      await client.query(
        `INSERT INTO visits (id, tenant_id, patient_id, provider_id, chief_complaint, status)
         VALUES ($1,$2,$3,$4,$5,'in-progress')`,
        [id, req.user!.tid, input.patientId, req.user!.sub, input.chiefComplaint ?? null],
      );

      const { rows } = await client.query<VisitRow>(
        `SELECT ${LIST_COLUMNS} ${LIST_JOINS} WHERE v.id = $1`,
        [id],
      );
      return { row: rows[0], patientName: prows[0].name };
    });

    await writeAudit({
      tenantId: req.user!.tid, actorId: req.user!.sub, actorName: req.user!.name,
      action: 'visit.created', targetKind: 'visit', targetId: id, targetLabel: result.patientName,
      outcome: 'success', req,
    });

    res.status(201).json(row2json(result.row));
  } catch (err) { next(err); }
});

// Called from the EHR encounter chart when the doctor clicks "Record".
// Upserts the patient (linking their EHR FHIR Patient ID and refreshing the
// chart snapshot) then creates a new in-progress visit in one transaction.
// Returns { visitId, patientId } so the EHR can open the Scribe briefing page.
visitsRouter.post('/from-ehr', async (req, res, next) => {
  try {
    const input = z.object({
      ehrPatientId:   z.string().min(1),
      mrn:            z.string().min(1),
      patientName:    z.string().min(1),
      dob:            z.string().nullable().optional(),
      sex:            z.enum(['F', 'M', 'X', 'U']).nullable().optional(),
      chiefComplaint: z.string().optional(),
      problems:       z.array(z.string()).default([]),
      meds:           z.array(z.string()).default([]),
      allergies:      z.array(z.string()).default([]),
    }).parse(req.body);

    const { patientId, visitId } = await withTenant(req.user!.tid, async (client) => {
      const pid = newId('pat');
      const { rows: [pat] } = await client.query<{ id: string }>(
        `INSERT INTO patients
           (id, tenant_id, mrn, name, dob, sex, problems, meds, allergies, fhir_patient_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9::jsonb,$10)
         ON CONFLICT (tenant_id, mrn) DO UPDATE
           SET name            = EXCLUDED.name,
               dob             = COALESCE(EXCLUDED.dob, patients.dob),
               sex             = COALESCE(EXCLUDED.sex, patients.sex),
               problems        = EXCLUDED.problems,
               meds            = EXCLUDED.meds,
               allergies       = EXCLUDED.allergies,
               fhir_patient_id = EXCLUDED.fhir_patient_id,
               updated_at      = NOW()
         RETURNING id`,
        [pid, req.user!.tid, input.mrn, input.patientName,
         input.dob ?? null, input.sex ?? null,
         JSON.stringify(input.problems), JSON.stringify(input.meds),
         JSON.stringify(input.allergies), input.ehrPatientId],
      );

      const vid = newId('vst');
      await client.query(
        `INSERT INTO visits (id, tenant_id, patient_id, provider_id, chief_complaint, status)
         VALUES ($1,$2,$3,$4,$5,'in-progress')`,
        [vid, req.user!.tid, pat.id, req.user!.sub, input.chiefComplaint ?? null],
      );

      return { patientId: pat.id, visitId: vid };
    });

    await writeAudit({
      tenantId: req.user!.tid, actorId: req.user!.sub, actorName: req.user!.name,
      action: 'visit.created', targetKind: 'visit', targetId: visitId,
      targetLabel: `${input.patientName} (from EHR)`,
      outcome: 'success', req,
    });

    res.status(201).json({ visitId, patientId });
  } catch (err) { next(err); }
});

const SoapUpdateInput = z.object({
  chiefComplaint: z.string().optional(),
  soap: z.unknown().optional(),
});

visitsRouter.patch('/:id', async (req, res, next) => {
  try {
    const input = SoapUpdateInput.parse(req.body);

    const visit = await withTenant(req.user!.tid, async (client) => {
      const sets: string[] = [];
      const params: unknown[] = [];
      if (input.chiefComplaint !== undefined) { params.push(input.chiefComplaint); sets.push(`chief_complaint = $${params.length}`); }
      if (input.soap !== undefined) { params.push(JSON.stringify(input.soap)); sets.push(`soap = $${params.length}::jsonb`); }
      if (sets.length === 0) throw new HttpError(400, 'validation', 'No fields to update');

      params.push(req.params.id);
      const { rowCount } = await client.query(
        `UPDATE visits SET ${sets.join(', ')}, updated_at = NOW()
          WHERE id = $${params.length}
            AND status IN ('draft','processing','error')`,
        params,
      );
      if (rowCount === 0) throw new HttpError(404, 'not-found', 'Visit not found or already signed');

      const { rows } = await client.query<VisitRow>(`SELECT ${LIST_COLUMNS} ${LIST_JOINS} WHERE v.id = $1`, [req.params.id]);
      return rows[0];
    });

    await writeAudit({
      tenantId: req.user!.tid, actorId: req.user!.sub, actorName: req.user!.name,
      action: 'visit.edited', targetKind: 'visit', targetId: req.params.id,
      outcome: 'success', req,
    });

    res.json(row2json(visit));
  } catch (err) { next(err); }
});

visitsRouter.post('/:id/sign', async (req, res, next) => {
  try {
    const visit = await withTenant(req.user!.tid, async (client) => {
      const cur = await client.query<{ status: string }>(
        'SELECT status FROM visits WHERE id = $1 FOR UPDATE',
        [req.params.id],
      );
      const v = cur.rows[0];
      if (!v) throw new HttpError(404, 'not-found', 'Visit not found');
      if (v.status === 'signed') throw new HttpError(409, 'conflict', 'Visit already signed');
      if (v.status !== 'draft') throw new HttpError(409, 'conflict', `Cannot sign a visit in status "${v.status}"`);

      await client.query(
        `UPDATE visits
            SET status = 'signed', signed_by = $1, signed_at = NOW(), updated_at = NOW()
          WHERE id = $2`,
        [req.user!.sub, req.params.id],
      );

      const { rows } = await client.query<VisitRow>(`SELECT ${LIST_COLUMNS} ${LIST_JOINS} WHERE v.id = $1`, [req.params.id]);
      return rows[0];
    });

    await writeAudit({
      tenantId: req.user!.tid, actorId: req.user!.sub, actorName: req.user!.name,
      action: 'visit.signed', targetKind: 'visit', targetId: req.params.id,
      outcome: 'success', req,
    });
    res.json(row2json(visit));
  } catch (err) { next(err); }
});

/* Patient consent — base64 PNG of the signature.
 *
 * BACKWARDS-COMPAT shim for Tier 3.13. The legacy endpoint accepted just
 * a signaturePng and recorded a per-visit DocumentReference. We now route
 * through the annual consent store (services/consent-store.ts): if the
 * patient already has an active annual consent on file, this returns
 * { signed: true, fromExisting: true } without burning a fresh signature.
 * Otherwise it writes a person_consents row (valid 365 days) + mirrors
 * to document_references so the FHIR audit trail keeps working. */
visitsRouter.post('/:id/consent', async (req, res, next) => {
  try {
    const input = z.object({
      signaturePng: z.string().regex(/^data:image\/png;base64,/),
    }).parse(req.body);

    const base64 = input.signaturePng.replace(/^data:image\/png;base64,/, '');
    const bytes = Buffer.from(base64, 'base64');
    if (bytes.byteLength < 200) throw new HttpError(400, 'validation', 'Signature appears empty');

    const result = await withTenant(req.user!.tid, async (client) => {
      const { rows } = await client.query<{ status: string; patient_id: string; patient_name: string }>(
        `SELECT v.status, v.patient_id, p.name AS patient_name
           FROM visits v JOIN patients p ON p.id = v.patient_id
          WHERE v.id = $1`,
        [req.params.id],
      );
      const v = rows[0];
      if (!v) throw new HttpError(404, 'not-found', 'Visit not found');
      if (v.status !== 'in-progress') {
        throw new HttpError(409, 'conflict', `Cannot record consent on a visit in status "${v.status}"`);
      }

      const rec = await recordConsent(client, req.user!.tid, {
        visitId:         req.params.id,
        patientId:       v.patient_id,
        signerRole:      'PATIENT',
        signerName:      v.patient_name,
        signaturePngB64: base64,
        signatureBytes:  bytes.byteLength,
        templateText:    null,
      });

      if (!rec.fromExisting) {
        // Mirror only on fresh signature so document_references doesn't
        // grow duplicate rows for the same annual consent.
        await client.query(
          `INSERT INTO document_references
             (id, tenant_id, patient_id, visit_id, kind, title, content, mime, bytes, source)
           VALUES ($1, $2, $3, $4, 'consent', 'Patient consent signature', $5, 'image/png', $6, 'manual')`,
          [newId('doc'), req.user!.tid, v.patient_id, req.params.id, base64, bytes.byteLength],
        );
      }
      return { rec, bytes: bytes.byteLength };
    });

    await writeAudit({
      tenantId: req.user!.tid, actorId: req.user!.sub, actorName: req.user!.name,
      action: result.rec.fromExisting ? 'consent.reused-active' : 'visit.consent-signed',
      targetKind: 'visit', targetId: req.params.id,
      outcome: 'success', req,
      meta: { signatureBytes: result.bytes, consentId: result.rec.consentId, validUntil: result.rec.validUntil },
    });

    res.json({
      ok: true,
      bytes: result.bytes,
      fromExisting: result.rec.fromExisting,
      validUntil:   result.rec.validUntil,
    });
  } catch (err) { next(err); }
});

visitsRouter.get('/:id/consent', async (req, res, next) => {
  try {
    // Use the new annual-consent view of the world: a visit is "consented"
    // when every required signer (patient + non-staff participants) has
    // an active consent on file. Backwards-compat shape preserved for
    // existing callers — `signed` is true when allSigned is true.
    const signers = await withTenant(req.user!.tid, async (client) => {
      return requiredSignersForVisit(client, req.params.id);
    });
    const allSigned = signers.every((s) => s.status === 'active');
    const patient = signers.find((s) => s.signerKey === 'patient');
    res.json({
      signed: allSigned,
      at:         patient?.activeConsent?.signedAt   ?? null,
      validUntil: patient?.activeConsent?.validUntil ?? null,
      bytes:      patient?.activeConsent?.bytes      ?? null,
      signers,
    });
  } catch (err) { next(err); }
});

visitsRouter.post('/:id/cancel', async (req, res, next) => {
  try {
    const cancelled = await withTenant(req.user!.tid, async (client) => {
      const { rowCount } = await client.query(
        `UPDATE visits SET status = 'cancelled', updated_at = NOW()
          WHERE id = $1 AND status NOT IN ('signed','cancelled')`,
        [req.params.id],
      );
      return rowCount;
    });
    if (cancelled === 0) throw new HttpError(404, 'not-found', 'Visit not found or terminal');

    await writeAudit({
      tenantId: req.user!.tid, actorId: req.user!.sub, actorName: req.user!.name,
      action: 'visit.cancelled', targetKind: 'visit', targetId: req.params.id,
      outcome: 'success', req,
    });
    res.json({ ok: true });
  } catch (err) { next(err); }
});

/* Bulk cancel — Tier 4 gap #07 (visits multi-select).
 *
 * Accepts an array of visit IDs and tries to cancel each one inside a
 * single tenant tx. Returns per-id outcome so the UI can show "3 cancelled,
 * 1 already signed" instead of failing the whole request on the first
 * conflict. Signed + already-cancelled visits are reported as "skipped",
 * not "failed" — terminal states are a normal outcome, not an error. */
const BulkCancelInput = z.object({
  visitIds: z.array(z.string().min(1)).min(1).max(100),
});

visitsRouter.post('/bulk/cancel', async (req, res, next) => {
  try {
    const { visitIds } = BulkCancelInput.parse(req.body);

    const result = await withTenant(req.user!.tid, async (client) => {
      // ANY() lets us cancel in a single round-trip + return the affected
      // rows so we can report per-id outcomes. The WHERE status NOT IN
      // (...) skips terminal rows; the LEFT JOIN below distinguishes
      // "not found in tenant" from "exists but terminal".
      const { rows: updated } = await client.query<{ id: string }>(
        `UPDATE visits SET status = 'cancelled', updated_at = NOW()
          WHERE id = ANY($1::text[])
            AND status NOT IN ('signed','cancelled')
          RETURNING id`,
        [visitIds],
      );
      const cancelledSet = new Set(updated.map((r) => r.id));

      // Find skipped (existed but in terminal state) vs. missing (not in tenant).
      const { rows: status } = await client.query<{ id: string; status: string }>(
        `SELECT id, status FROM visits WHERE id = ANY($1::text[])`,
        [visitIds],
      );
      const knownIds = new Set(status.map((r) => r.id));
      const terminalById: Record<string, string> = {};
      for (const r of status) terminalById[r.id] = r.status;

      return {
        cancelled: [...cancelledSet],
        skipped: visitIds.filter((id) => knownIds.has(id) && !cancelledSet.has(id))
          .map((id) => ({ id, reason: terminalById[id] })),
        notFound: visitIds.filter((id) => !knownIds.has(id)),
      };
    });

    // One audit event per actually-cancelled visit so each shows up
    // attributable in the audit log. Aggregating into one row would
    // make per-visit accountability harder to scan.
    for (const id of result.cancelled) {
      await writeAudit({
        tenantId: req.user!.tid, actorId: req.user!.sub, actorName: req.user!.name,
        action: 'visit.cancelled', targetKind: 'visit', targetId: id,
        outcome: 'success', req, meta: { via: 'bulk' },
      });
    }

    res.json(result);
  } catch (err) { next(err); }
});

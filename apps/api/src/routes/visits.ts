/* Visits: list, detail, create, edit SOAP, sign, cancel, consent.
 * Every query runs inside withTenant() so RLS enforces tenant isolation. */
import { Router } from 'express';
import { z } from 'zod';
import { withTenant } from '../db.js';
import { writeAudit } from '../audit.js';
import { newId } from '../lib/id.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { HttpError } from '../middleware/error.js';
import { recordConsent, requiredSignersForVisit } from '../services/consent-store.js';
import { evaluateSafety } from '../services/safety-checks.js';
import {
  upsertPatient, upsertEncounter, upsertComposition, writeSignProvenance,
  FhirStoreNotConfiguredError,
} from '../services/fhir-store.js';
import { env } from '../env.js';
import { log } from '../log.js';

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
  /** Recording source: 'record' (mic), 'upload' (file), 'dictate' (monologue),
   *  'telehealth' (video call audio). Drives the Gemini transcription prompt. */
  mode: 'record' | 'upload' | 'dictate' | 'telehealth';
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
  // PR: inline edit + amend. Denormalized on visits so list views don't
  // need to join visit_amendments.
  amendment_count: number;
  last_amended_at: string | null;
  last_amended_by_name: string | null;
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
    mode: r.mode ?? 'record',
    startedAt: r.started_at,
    endedAt: r.ended_at,
    durationSec: r.duration_sec,
    hasAudio: !!r.audio_path,
    audioMime: r.audio_mime,
    audioBytes: r.audio_bytes,
    transcript: r.transcript,
    soap: r.soap,
    safetyAlerts: evaluateSafety(r.soap, r.patient_allergies ?? []),
    providerName: r.provider_name,
    signedByName: r.signed_by_name,
    signedAt: r.signed_at,
    amendmentCount: r.amendment_count ?? 0,
    lastAmendedAt: r.last_amended_at,
    lastAmendedByName: r.last_amended_by_name,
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
  s.name  AS signed_by_name,
  a.name  AS last_amended_by_name
`;
// Note: the JOIN to users (pr, s) crosses tenant boundary intentionally —
// users isn't under RLS. The visit row IS under RLS, which gates everything.
const LIST_JOINS = `
  FROM visits v
  JOIN patients p ON p.id = v.patient_id
  JOIN users    pr ON pr.id = v.provider_id
  LEFT JOIN users s  ON s.id  = v.signed_by
  LEFT JOIN users a  ON a.id  = v.last_amended_by
`;

visitsRouter.get('/', async (req, res, next) => {
  try {
    // #44 — add date-range (from/to) + provider filters and a total count so
    // the UI can paginate honestly instead of silently truncating at 50.
    const q = z.object({
      status: z.enum(['in-progress','processing','draft','signed','error','cancelled']).optional(),
      patientId: z.string().optional(),
      providerId: z.string().optional(),
      from: z.string().datetime().optional(),
      to:   z.string().datetime().optional(),
      limit:  z.coerce.number().int().min(1).max(200).default(50),
      offset: z.coerce.number().int().min(0).default(0),
    }).parse(req.query);

    const result = await withTenant(req.user!.tid, async (client) => {
      // Build the shared WHERE once; the count query reuses the same filter
      // params (offset/limit are page-only, appended after).
      const filterParams: unknown[] = [];
      const filters: string[] = [];
      if (q.status)     { filterParams.push(q.status);     filters.push(`v.status = $${filterParams.length}`); }
      if (q.patientId)  { filterParams.push(q.patientId);  filters.push(`v.patient_id = $${filterParams.length}`); }
      if (q.providerId) { filterParams.push(q.providerId); filters.push(`v.provider_id = $${filterParams.length}`); }
      if (q.from)       { filterParams.push(q.from);       filters.push(`v.started_at >= $${filterParams.length}`); }
      if (q.to)         { filterParams.push(q.to);         filters.push(`v.started_at <= $${filterParams.length}`); }
      const where = filters.length ? `WHERE ${filters.join(' AND ')}` : '';

      const countRes = await client.query<{ n: string }>(
        `SELECT COUNT(*)::text AS n FROM visits v ${where}`,
        filterParams,
      );
      const total = parseInt(countRes.rows[0]?.n ?? '0', 10);

      const pageParams = [...filterParams, q.limit, q.offset];
      const { rows } = await client.query<VisitRow>(
        `SELECT ${LIST_COLUMNS} ${LIST_JOINS} ${where}
          ORDER BY v.started_at DESC
          LIMIT $${filterParams.length + 1} OFFSET $${filterParams.length + 2}`,
        pageParams,
      );
      return { rows, total };
    });
    res.json({
      visits: result.rows.map(row2json),
      total: result.total,
      limit: q.limit,
      offset: q.offset,
    });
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
  /** Note template to use for SOAP generation. Omit = falls back to the
   *  tenant's default template, or the community SOAP if none set. */
  templateId: z.string().optional(),
  /** Recording source. Defaults to 'record' (live mic + diarization).
   *  'dictate' switches the Gemini prompt to monologue restructuring. */
  mode: z.enum(['record', 'upload', 'dictate', 'telehealth']).optional(),
});

visitsRouter.post('/', requireRole('Owner', 'Admin', 'Provider'), async (req, res, next) => {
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
        `INSERT INTO visits (id, tenant_id, patient_id, provider_id, chief_complaint, template_id, mode, status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,'in-progress')`,
        [id, req.user!.tid, input.patientId, req.user!.sub, input.chiefComplaint ?? null, input.templateId ?? null, input.mode ?? 'record'],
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
visitsRouter.post('/from-ehr', requireRole('Owner', 'Admin', 'Provider'), async (req, res, next) => {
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
  /** Switch the recording mode mid-flow (e.g. user clicks Dictate tab on
   *  the recording page). Only allowed before audio is uploaded — once a
   *  recording exists, switching mode would invalidate the prompt that
   *  produced the transcript. */
  mode: z.enum(['record', 'upload', 'dictate', 'telehealth']).optional(),
});

visitsRouter.patch('/:id', requireRole('Owner', 'Admin', 'Provider'), async (req, res, next) => {
  try {
    const input = SoapUpdateInput.parse(req.body);

    const visit = await withTenant(req.user!.tid, async (client) => {
      const sets: string[] = [];
      const params: unknown[] = [];
      if (input.chiefComplaint !== undefined) { params.push(input.chiefComplaint); sets.push(`chief_complaint = $${params.length}`); }
      if (input.soap !== undefined) { params.push(JSON.stringify(input.soap)); sets.push(`soap = $${params.length}::jsonb`); }
      if (input.mode !== undefined) { params.push(input.mode); sets.push(`mode = $${params.length}`); }
      if (sets.length === 0) throw new HttpError(400, 'validation', 'No fields to update');

      // Status guard differs by field:
      //   - SOAP / chief-complaint edits are post-recording → draft/processing/error
      //   - Mode flips happen on the idle Source picker → also allow 'in-progress'
      // If the PATCH ONLY touches mode, widen the allowed status set.
      const modeOnly = input.mode !== undefined
        && input.chiefComplaint === undefined
        && input.soap === undefined;
      const allowedStatuses = modeOnly
        ? `('in-progress','draft','processing','error')`
        : `('draft','processing','error')`;

      params.push(req.params.id);
      const { rowCount } = await client.query(
        `UPDATE visits SET ${sets.join(', ')}, updated_at = NOW()
          WHERE id = $${params.length}
            AND status IN ${allowedStatuses}`,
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

/* Signing is a clinical act: Owners and Providers only (issue #45 — the
 * permission matrix previously lived client-side only). Admin manages the
 * clinic but does not sign notes; Reviewer is read-only. */
visitsRouter.post('/:id/sign', requireRole('Owner', 'Provider'), async (req, res, next) => {
  try {
    const visit = await withTenant(req.user!.tid, async (client) => {
      const cur = await client.query<{ status: string; soap: unknown; patient_allergies: string[] | null }>(
        `SELECT v.status, v.soap, p.allergies AS patient_allergies
           FROM visits v
           JOIN patients p ON p.id = v.patient_id
          WHERE v.id = $1
          FOR UPDATE`,
        [req.params.id],
      );
      const v = cur.rows[0];
      if (!v) throw new HttpError(404, 'not-found', 'Visit not found');
      if (v.status === 'signed') throw new HttpError(409, 'conflict', 'Visit already signed');
      if (v.status !== 'draft') throw new HttpError(409, 'conflict', `Cannot sign a visit in status "${v.status}"`);
      const blocking = evaluateSafety(v.soap, v.patient_allergies ?? [])
        .filter((a) => a.kind === 'allergy-conflict' && a.severity === 'critical');
      if (blocking.length > 0) {
        throw new HttpError(409, 'safety-blocked', 'Resolve medication/allergy conflicts before signing', { alerts: blocking });
      }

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

    // Fire-and-forget FHIR Provenance writes — only when a FHIR backend is
    // configured. A failure logs but does NOT block the sign response; the
    // audit row above is always written regardless.
    if (env.FHIR_BACKEND !== 'postgres') {
      void writeFhirSignProvenance(visit, req.user!.sub, req.user!.name).catch((err: Error) => {
        const name = err instanceof FhirStoreNotConfiguredError ? 'FhirStoreNotConfiguredError' : err.constructor.name;
        log.error('fhir-store: sign provenance failed (non-blocking)', {
          visitId: req.params.id, err: err.message, type: name,
        });
      });
    }

    res.json(row2json(visit));
  } catch (err) { next(err); }
});

/* Build FHIR Composition + three Provenance resources recording AI generation,
 * provider review, and legal signature for a freshly-signed visit.
 *
 * Runs async after the HTTP 200 is sent — failures are logged but never surface
 * to the provider. Called only when FHIR_BACKEND != 'postgres'. */
async function writeFhirSignProvenance(visit: VisitRow, _practitionerId: string, practitionerName: string): Promise<void> {
  const signedAt = visit.signed_at ?? new Date().toISOString();

  // Build a minimal plain-text note from the denormalized SOAP blob so the
  // Composition section text is human-readable in a FHIR viewer.
  const soap = visit.soap as {
    chiefComplaint?: string;
    hpi?: string;
    assessment?: string[];
    plan?: string[];
  } | null;
  const noteLines: string[] = [];
  if (soap?.chiefComplaint) noteLines.push(`Chief Complaint: ${soap.chiefComplaint}`);
  if (soap?.hpi)            noteLines.push(`HPI: ${soap.hpi}`);
  if (soap?.assessment?.length) noteLines.push(`Assessment:\n${soap.assessment.map((s) => `- ${s}`).join('\n')}`);
  if (soap?.plan?.length)   noteLines.push(`Plan:\n${soap.plan.map((s) => `- ${s}`).join('\n')}`);
  const noteText = noteLines.join('\n\n') || 'See encounter record.';

  // 1. Ensure Patient + Encounter exist in the FHIR Store.
  const { id: patientFhirId } = await upsertPatient({
    id: visit.patient_id,
    name: visit.patient_name,
    dob: visit.patient_dob,
    sex: visit.patient_sex as 'F' | 'M' | 'X' | 'U' | null,
    mrn: visit.patient_mrn ?? visit.patient_id,
    phone: null,
    email: null,
  });

  const fhirStatus: 'in-progress' | 'finished' | 'cancelled' = 'finished';
  const { id: encounterFhirId } = await upsertEncounter({
    id: visit.id,
    patientId: visit.patient_id,
    providerName: visit.provider_name,
    startedAt: visit.started_at,
    endedAt: visit.ended_at,
    status: fhirStatus,
    chiefComplaint: visit.chief_complaint,
  }, patientFhirId);

  // 2. Write the Composition (the signed SOAP note itself).
  const { id: compositionFhirId } = await upsertComposition({
    id: visit.id,
    patientFhirId,
    encounterFhirId,
    date: signedAt,
    authorDisplay: practitionerName,
    noteText,
  });

  // 3. Write the three Provenance resources.
  const modelLabel = `Fanoni Scribe / ${env.GEMINI_PRO_MODEL}`;
  await writeSignProvenance({
    visitId: visit.id,
    compositionFhirId,
    generatedAt: visit.started_at,
    signedAt,
    practitionerName,
    modelLabel,
  });
}

/* POST /api/visits/:id/amend — HIPAA addendum on a SIGNED visit.
 *
 * The PATCH /:id route refuses to touch signed visits. This route lets
 * the original signer (or any user with edit rights) amend the SOAP
 * AFTER it's been signed, with:
 *   - REQUIRED reason text (>= 5 chars) — auditable record of WHY
 *   - prior soap snapshotted into visit_amendments before the update
 *   - new soap saved as both visits.soap (current) and visit_amendments.new_soap
 *   - amendment_count + last_amended_at + last_amended_by denormalized
 *   - audit event 'visit.amended' with the changed-sections list
 *
 * The original signature + signed_at + signed_by are PRESERVED — the
 * note still shows "Signed at T by X" and now also shows "Amended Y times,
 * last by Z at T'". Original visit history is reconstructible by walking
 * visit_amendments in reverse chronological order.
 */
const AmendInput = z.object({
  /* Required. The complete new SOAP shape. Backend doesn't merge — caller
   * must send the full new value so partial-update conflicts are impossible. */
  soap: z.unknown(),
  /* Optional. If included, the chief complaint is also amended. */
  chiefComplaint: z.string().optional(),
  /* Required. Why was the record changed? Forces deliberate edits.
   * Stored in visit_amendments.reason + the audit event meta. */
  reason: z.string().min(5).max(500),
  /* Optional. Human-readable list of which sections changed (e.g.
   * ['hpi','plan']). Stored as visit_amendments.changed_sections and
   * surfaced in list views as "HPI · Plan" badges. */
  changedSections: z.array(z.string()).optional(),
});

/* Amending a signed note is likewise Owner/Provider-only (issue #45). */
visitsRouter.post('/:id/amend', requireRole('Owner', 'Provider'), async (req, res, next) => {
  try {
    const input = AmendInput.parse(req.body);

    const { visit, amendment } = await withTenant(req.user!.tid, async (client) => {
      // Lock the row + read the current SOAP so we can snapshot it.
      const cur = await client.query<{ status: string; soap: unknown; chief_complaint: string | null }>(
        'SELECT status, soap, chief_complaint FROM visits WHERE id = $1 FOR UPDATE',
        [req.params.id],
      );
      const v = cur.rows[0];
      if (!v) throw new HttpError(404, 'not-found', 'Visit not found');
      if (v.status !== 'signed') {
        throw new HttpError(
          409,
          'conflict',
          `Cannot amend a visit in status "${v.status}". Use PATCH /:id for drafts.`,
        );
      }

      // Write the amendment row first — preserves history even if the
      // visits UPDATE somehow fails.
      const ins = await client.query<{ id: string; amended_at: string }>(
        `INSERT INTO visit_amendments
           (tenant_id, visit_id, amended_by, prior_soap, new_soap, reason, changed_sections)
         VALUES ($1, $2, $3, $4::jsonb, $5::jsonb, $6, $7)
         RETURNING id, amended_at`,
        [
          req.user!.tid,
          req.params.id,
          req.user!.sub,
          JSON.stringify(v.soap),
          JSON.stringify(input.soap),
          input.reason,
          input.changedSections ?? null,
        ],
      );

      // Apply the new SOAP + bump denormalized counters.
      const sets = ['soap = $1::jsonb', 'updated_at = NOW()',
                    'amendment_count = amendment_count + 1',
                    'last_amended_at = NOW()',
                    'last_amended_by = $2'];
      const params: unknown[] = [JSON.stringify(input.soap), req.user!.sub];
      if (input.chiefComplaint !== undefined) {
        params.push(input.chiefComplaint);
        sets.push(`chief_complaint = $${params.length}`);
      }
      params.push(req.params.id);
      await client.query(
        `UPDATE visits SET ${sets.join(', ')} WHERE id = $${params.length}`,
        params,
      );

      const { rows } = await client.query<VisitRow>(
        `SELECT ${LIST_COLUMNS} ${LIST_JOINS} WHERE v.id = $1`,
        [req.params.id],
      );
      return { visit: rows[0], amendment: ins.rows[0] };
    });

    await writeAudit({
      tenantId: req.user!.tid,
      actorId: req.user!.sub,
      actorName: req.user!.name,
      action: 'visit.amended',
      targetKind: 'visit',
      targetId: req.params.id,
      outcome: 'success',
      req,
      meta: {
        amendmentId: amendment.id,
        reason: input.reason,
        changedSections: input.changedSections ?? [],
      },
    });

    res.json(row2json(visit));
  } catch (err) { next(err); }
});

/* GET /api/visits/:id/amendments — chronological history of edits on a
 * signed visit. Returns newest first so the UI can render a top-down
 * "X minutes ago: Dr. Jones edited HPI" feed.
 *
 * Each entry includes the prior_soap snapshot so the client can compute
 * a diff without re-fetching anything else. The current SOAP is on the
 * visit row from GET /:id. */
visitsRouter.get('/:id/amendments', async (req, res, next) => {
  try {
    const rows = await withTenant(req.user!.tid, async (client) => {
      const r = await client.query<{
        id: string;
        amended_at: string;
        amended_by: string;
        amended_by_name: string;
        prior_soap: unknown;
        new_soap: unknown;
        reason: string;
        changed_sections: string[] | null;
      }>(
        `SELECT a.id, a.amended_at, a.amended_by, a.prior_soap, a.new_soap, a.reason, a.changed_sections,
                u.name AS amended_by_name
           FROM visit_amendments a
           JOIN users u ON u.id = a.amended_by
          WHERE a.visit_id = $1
          ORDER BY a.amended_at DESC`,
        [req.params.id],
      );
      return r.rows;
    });
    res.json({
      amendments: rows.map((r) => ({
        id: r.id,
        amendedAt: r.amended_at,
        amendedBy: { id: r.amended_by, name: r.amended_by_name },
        priorSoap: r.prior_soap,
        newSoap: r.new_soap,
        reason: r.reason,
        changedSections: r.changed_sections ?? [],
      })),
    });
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
visitsRouter.post('/:id/consent', requireRole('Owner', 'Admin', 'Provider'), async (req, res, next) => {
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

visitsRouter.post('/:id/cancel', requireRole('Owner', 'Admin', 'Provider'), async (req, res, next) => {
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

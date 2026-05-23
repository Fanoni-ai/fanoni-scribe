/* Clinical resource read endpoints. Every query runs inside withTenant(). */
import { Router } from 'express';
import { withTenant } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { HttpError } from '../middleware/error.js';

export const clinicalRouter = Router();
clinicalRouter.use(requireAuth);

interface ConditionRow {
  id: string; visit_id: string | null;
  display: string; code: string | null; code_system: string | null; snomed_ct: string | null;
  status: string; onset: string | null;
  confidence: string | null; rationale: string | null;
  source: string; created_at: string;
}
interface AllergyRow {
  id: string; visit_id: string | null;
  substance: string; reaction: string | null; severity: string | null;
  status: string; source: string; created_at: string;
}
interface MedicationRow {
  id: string; visit_id: string | null;
  name: string; dose: string | null; route: string | null;
  frequency: string | null; started_at: string | null;
  status: string; source: string; created_at: string;
}
interface FamilyHistoryRow {
  id: string; visit_id: string | null;
  relation: string; condition: string; age_at_onset: string | null;
  status: string | null; source: string; created_at: string;
}
interface ObservationRow {
  id: string; visit_id: string | null;
  kind: string; code: string | null; display: string; value: string; unit: string | null;
  source: string; created_at: string;
}
interface DocumentRefRow {
  id: string; visit_id: string | null;
  kind: string; title: string;
  content: string | null;
  storage_path: string | null; mime: string | null; bytes: number | null; sha256: string | null;
  source: string; created_at: string;
}

clinicalRouter.get('/patients/:patientId/conditions', async (req, res, next) => {
  try {
    const rows = await withTenant(req.user!.tid, async (client) => {
      const r = await client.query<ConditionRow>(
        `SELECT id, visit_id, display, code, code_system, snomed_ct, status, onset,
                confidence, rationale, source, created_at
           FROM conditions
          WHERE patient_id = $1
          ORDER BY created_at DESC`,
        [req.params.patientId],
      );
      return r.rows;
    });
    res.json({ conditions: rows.map(condJson) });
  } catch (err) { next(err); }
});

clinicalRouter.get('/patients/:patientId/allergies', async (req, res, next) => {
  try {
    const rows = await withTenant(req.user!.tid, async (client) => {
      const r = await client.query<AllergyRow>(
        `SELECT id, visit_id, substance, reaction, severity, status, source, created_at
           FROM allergies WHERE patient_id = $1 ORDER BY created_at DESC`,
        [req.params.patientId],
      );
      return r.rows;
    });
    res.json({ allergies: rows.map(allergyJson) });
  } catch (err) { next(err); }
});

clinicalRouter.get('/patients/:patientId/medications', async (req, res, next) => {
  try {
    const rows = await withTenant(req.user!.tid, async (client) => {
      const r = await client.query<MedicationRow>(
        `SELECT id, visit_id, name, dose, route, frequency, started_at, status, source, created_at
           FROM medications WHERE patient_id = $1 ORDER BY created_at DESC`,
        [req.params.patientId],
      );
      return r.rows;
    });
    res.json({ medications: rows.map(medJson) });
  } catch (err) { next(err); }
});

clinicalRouter.get('/patients/:patientId/family-history', async (req, res, next) => {
  try {
    const rows = await withTenant(req.user!.tid, async (client) => {
      const r = await client.query<FamilyHistoryRow>(
        `SELECT id, visit_id, relation, condition, age_at_onset, status, source, created_at
           FROM family_history WHERE patient_id = $1 ORDER BY created_at DESC`,
        [req.params.patientId],
      );
      return r.rows;
    });
    res.json({ familyHistory: rows.map(fhJson) });
  } catch (err) { next(err); }
});

clinicalRouter.get('/patients/:patientId/observations', async (req, res, next) => {
  try {
    const kind = req.query.kind as string | undefined;
    const rows = await withTenant(req.user!.tid, async (client) => {
      const params: unknown[] = [req.params.patientId];
      let where = 'WHERE patient_id = $1';
      if (kind) { params.push(kind); where += ` AND kind = $${params.length}`; }
      const r = await client.query<ObservationRow>(
        `SELECT id, visit_id, kind, code, display, value, unit, source, created_at
           FROM observations ${where} ORDER BY created_at DESC`,
        params,
      );
      return r.rows;
    });
    res.json({ observations: rows.map(obsJson) });
  } catch (err) { next(err); }
});

clinicalRouter.get('/patients/:patientId/documents', async (req, res, next) => {
  try {
    const rows = await withTenant(req.user!.tid, async (client) => {
      const r = await client.query<DocumentRefRow>(
        `SELECT id, visit_id, kind, title, content, storage_path, mime, bytes, sha256, source, created_at
           FROM document_references WHERE patient_id = $1 ORDER BY created_at DESC`,
        [req.params.patientId],
      );
      return r.rows;
    });
    res.json({ documents: rows.map(docJson) });
  } catch (err) { next(err); }
});

clinicalRouter.get('/visits/:visitId/clinical', async (req, res, next) => {
  try {
    const bundle = await withTenant(req.user!.tid, async (client) => {
      const ok = await client.query(`SELECT 1 FROM visits WHERE id = $1`, [req.params.visitId]);
      if (ok.rows.length === 0) throw new HttpError(404, 'not-found', 'Visit not found');

      const [c, a, m, f, o, d, qr] = await Promise.all([
        client.query<ConditionRow>(`SELECT * FROM conditions WHERE visit_id = $1 ORDER BY confidence DESC NULLS LAST, created_at`, [req.params.visitId]),
        client.query<AllergyRow>(`SELECT * FROM allergies WHERE visit_id = $1`, [req.params.visitId]),
        client.query<MedicationRow>(`SELECT * FROM medications WHERE visit_id = $1`, [req.params.visitId]),
        client.query<FamilyHistoryRow>(`SELECT * FROM family_history WHERE visit_id = $1`, [req.params.visitId]),
        client.query<ObservationRow>(`SELECT * FROM observations WHERE visit_id = $1 ORDER BY kind, created_at`, [req.params.visitId]),
        client.query<DocumentRefRow>(`SELECT * FROM document_references WHERE visit_id = $1`, [req.params.visitId]),
        client.query<{ status: string; completed_at: string | null; meta: unknown }>(
          `SELECT status, completed_at, meta FROM questionnaire_responses WHERE visit_id = $1 AND questionnaire = 'ambient-scribe'`,
          [req.params.visitId],
        ),
      ]);

      return {
        conditions:      c.rows.map(condJson),
        allergies:       a.rows.map(allergyJson),
        medications:     m.rows.map(medJson),
        familyHistory:   f.rows.map(fhJson),
        observations:    o.rows.map(obsJson),
        documents:       d.rows.map(docJson),
        questionnaireResponse: qr.rows[0] ? {
          status: qr.rows[0].status,
          completedAt: qr.rows[0].completed_at,
          meta: qr.rows[0].meta,
        } : null,
      };
    });
    res.json(bundle);
  } catch (err) { next(err); }
});

function condJson(r: ConditionRow) {
  return { id: r.id, visitId: r.visit_id, display: r.display, code: r.code, codeSystem: r.code_system, snomedCt: r.snomed_ct, status: r.status, onset: r.onset, confidence: r.confidence, rationale: r.rationale, source: r.source, createdAt: r.created_at };
}
function allergyJson(r: AllergyRow) {
  return { id: r.id, visitId: r.visit_id, substance: r.substance, reaction: r.reaction, severity: r.severity, status: r.status, source: r.source, createdAt: r.created_at };
}
function medJson(r: MedicationRow) {
  return { id: r.id, visitId: r.visit_id, name: r.name, dose: r.dose, route: r.route, frequency: r.frequency, startedAt: r.started_at, status: r.status, source: r.source, createdAt: r.created_at };
}
function fhJson(r: FamilyHistoryRow) {
  return { id: r.id, visitId: r.visit_id, relation: r.relation, condition: r.condition, ageAtOnset: r.age_at_onset, status: r.status, source: r.source, createdAt: r.created_at };
}
function obsJson(r: ObservationRow) {
  return { id: r.id, visitId: r.visit_id, kind: r.kind, code: r.code, display: r.display, value: r.value, unit: r.unit, source: r.source, createdAt: r.created_at };
}
function docJson(r: DocumentRefRow) {
  return { id: r.id, visitId: r.visit_id, kind: r.kind, title: r.title, content: r.content, storagePath: r.storage_path, mime: r.mime, bytes: r.bytes, sha256: r.sha256, source: r.source, createdAt: r.created_at };
}

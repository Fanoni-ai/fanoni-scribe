/* Persist the structured-extraction + ICD-10 output as FHIR-shaped rows.
 *
 *   Local store (always):  rows in our clinical_resources Postgres tables
 *   FHIR Store (optional): native FHIR R4 resources in GCP Healthcare API
 *
 * Mode is set by env FHIR_BACKEND:
 *   • 'postgres'   → Postgres only (default, dev)
 *   • 'fhir-store' → FHIR Store only (don't use this until we've migrated reads)
 *   • 'both'       → dual-write (production target)
 *
 * Idempotency: each call clears prior pipeline-sourced Postgres rows first
 * so re-running the pipeline replaces rather than duplicates. FHIR Store
 * upserts handle their own dedup via identifier lookups.
 */
import { withTenant } from '../db.js';
import { newId } from '../lib/id.js';
import { env } from '../env.js';
import { log } from '../log.js';
import type { ClinicalExtract, TranscriptUtterance, Icd10ReasoningOutput } from './gemini.js';
import {
  upsertPatient, upsertEncounter, upsertCondition,
  upsertAllergy, upsertMedicationStatement, upsertFamilyMemberHistory,
  upsertObservation, upsertDocumentReference,
  FhirStoreNotConfiguredError,
} from './fhir-store.js';

export interface WriteContext {
  tenantId: string;
  patientId: string;
  visitId: string;
  audio?: { storagePath: string; mime: string; bytes: number; sha256: string };
}

export interface WriteResult {
  conditions:      number;
  allergies:       number;
  medications:     number;
  familyHistory:   number;
  observations:    number;
  documentRefs:    number;
}

export async function writeClinicalResources(
  ctx: WriteContext,
  transcript: TranscriptUtterance[],
  extract: ClinicalExtract,
  icd10: Icd10ReasoningOutput | null,
): Promise<WriteResult> {
  // Every INSERT below is RLS-scoped. withTenant() sets app.tenant_id for the
  // tx so the WITH CHECK constraint passes and a wrong tenant_id can't slip in.
  return withTenant(ctx.tenantId, async (client) => {
    // Clear any prior rows from a previous run of this visit.
    await client.query(`DELETE FROM conditions       WHERE visit_id = $1 AND source <> 'manual'`, [ctx.visitId]);
    await client.query(`DELETE FROM allergies        WHERE visit_id = $1 AND source <> 'manual'`, [ctx.visitId]);
    await client.query(`DELETE FROM medications      WHERE visit_id = $1 AND source <> 'manual'`, [ctx.visitId]);
    await client.query(`DELETE FROM family_history   WHERE visit_id = $1 AND source <> 'manual'`, [ctx.visitId]);
    await client.query(`DELETE FROM observations     WHERE visit_id = $1 AND source <> 'manual'`, [ctx.visitId]);
    await client.query(`DELETE FROM document_references WHERE visit_id = $1 AND source <> 'manual'`, [ctx.visitId]);

    const result: WriteResult = {
      conditions: 0, allergies: 0, medications: 0,
      familyHistory: 0, observations: 0, documentRefs: 0,
    };

    // — Conditions: PMH first (from extract), then ICD-10 (from Claude) —
    for (const c of extract.pmh) {
      await client.query(
        `INSERT INTO conditions (id, tenant_id, patient_id, visit_id, display, snomed_ct, status, onset, source)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'gemini-extract')`,
        [newId('cnd'), ctx.tenantId, ctx.patientId, ctx.visitId, c.display, c.snomedCt ?? null, c.status ?? 'active', c.onset ?? null],
      );
      result.conditions++;
    }
    for (const c of icd10?.icd10 ?? []) {
      await client.query(
        `INSERT INTO conditions (id, tenant_id, patient_id, visit_id, display, code, code_system, status, confidence, rationale, source)
         VALUES ($1,$2,$3,$4,$5,$6,'http://hl7.org/fhir/sid/icd-10','active',$7,$8,'claude-icd10')`,
        [newId('cnd'), ctx.tenantId, ctx.patientId, ctx.visitId, c.display, c.code, c.confidence, c.rationale],
      );
      result.conditions++;
    }

    // — Allergies —
    for (const a of extract.allergies) {
      await client.query(
        `INSERT INTO allergies (id, tenant_id, patient_id, visit_id, substance, reaction, severity, source)
         VALUES ($1,$2,$3,$4,$5,$6,$7,'gemini-extract')`,
        [newId('aly'), ctx.tenantId, ctx.patientId, ctx.visitId, a.substance, a.reaction ?? null, a.severity ?? null],
      );
      result.allergies++;
    }

    // — Medications —
    for (const m of extract.medications) {
      await client.query(
        `INSERT INTO medications (id, tenant_id, patient_id, visit_id, name, dose, route, frequency, started_at, source)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'gemini-extract')`,
        [newId('med'), ctx.tenantId, ctx.patientId, ctx.visitId, m.name, m.dose ?? null, m.route ?? null, m.frequency ?? null, m.startedAt ?? null],
      );
      result.medications++;
    }

    // — Family history —
    for (const f of extract.familyHistory) {
      await client.query(
        `INSERT INTO family_history (id, tenant_id, patient_id, visit_id, relation, condition, age_at_onset, status, source)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'gemini-extract')`,
        [newId('fh'), ctx.tenantId, ctx.patientId, ctx.visitId, f.relation, f.condition, f.ageAtOnset ?? null, f.status ?? null],
      );
      result.familyHistory++;
    }

    // — Observations: vitals + ROS + social hx + physical exam —
    for (const v of extract.vitals) {
      await client.query(
        `INSERT INTO observations (id, tenant_id, patient_id, visit_id, kind, code, display, value, unit, source)
         VALUES ($1,$2,$3,$4,'vital-sign',$5,$6,$7,$8,'gemini-extract')`,
        [newId('obs'), ctx.tenantId, ctx.patientId, ctx.visitId, v.code, v.display, String(v.value), v.unit ?? null],
      );
      result.observations++;
    }
    for (const [system, finding] of Object.entries(extract.ros ?? {})) {
      if (!finding) continue;
      await client.query(
        `INSERT INTO observations (id, tenant_id, patient_id, visit_id, kind, display, value, source)
         VALUES ($1,$2,$3,$4,'ros',$5,$6,'gemini-extract')`,
        [newId('obs'), ctx.tenantId, ctx.patientId, ctx.visitId, system, finding],
      );
      result.observations++;
    }
    for (const [system, finding] of Object.entries(extract.physicalExam ?? {})) {
      if (!finding) continue;
      await client.query(
        `INSERT INTO observations (id, tenant_id, patient_id, visit_id, kind, display, value, source)
         VALUES ($1,$2,$3,$4,'exam',$5,$6,'gemini-extract')`,
        [newId('obs'), ctx.tenantId, ctx.patientId, ctx.visitId, system, finding],
      );
      result.observations++;
    }
    const social = extract.socialHistory ?? {};
    for (const [k, v] of Object.entries(social)) {
      if (!v) continue;
      await client.query(
        `INSERT INTO observations (id, tenant_id, patient_id, visit_id, kind, display, value, source)
         VALUES ($1,$2,$3,$4,'social-history',$5,$6,'gemini-extract')`,
        [newId('obs'), ctx.tenantId, ctx.patientId, ctx.visitId, k, v],
      );
      result.observations++;
    }

    // — DocumentReferences: transcript (inline content) + audio (pointer) —
    const transcriptText = transcript.map((u) => `[${fmtMs(u.startMs ?? 0)}] ${u.speaker}: ${u.text}`).join('\n');
    await client.query(
      `INSERT INTO document_references (id, tenant_id, patient_id, visit_id, kind, title, content, mime, bytes, source)
       VALUES ($1,$2,$3,$4,'transcript',$5,$6,'text/plain',$7,'gemini-extract')`,
      [newId('doc'), ctx.tenantId, ctx.patientId, ctx.visitId, 'Encounter transcript', transcriptText, Buffer.byteLength(transcriptText, 'utf8')],
    );
    result.documentRefs++;

    if (ctx.audio) {
      await client.query(
        `INSERT INTO document_references (id, tenant_id, patient_id, visit_id, kind, title, storage_path, mime, bytes, sha256, source)
         VALUES ($1,$2,$3,$4,'audio',$5,$6,$7,$8,$9,'manual')`,
        [newId('doc'), ctx.tenantId, ctx.patientId, ctx.visitId, 'Encounter audio', ctx.audio.storagePath, ctx.audio.mime, ctx.audio.bytes, ctx.audio.sha256],
      );
      result.documentRefs++;
    }

    // — QuestionnaireResponse: ambient-scribe completed —
    await client.query(
      `INSERT INTO questionnaire_responses (id, tenant_id, visit_id, questionnaire, status, completed_at, meta)
       VALUES ($1,$2,$3,'ambient-scribe','completed',NOW(),$4::jsonb)
       ON CONFLICT (visit_id, questionnaire) DO UPDATE
         SET status = EXCLUDED.status,
             completed_at = EXCLUDED.completed_at,
             meta = EXCLUDED.meta`,
      [newId('qr'), ctx.tenantId, ctx.visitId, JSON.stringify({ ...result, utterances: transcript.length, icd10Count: icd10?.icd10.length ?? 0 })],
    );

    return result;
  }).then(async (writeResult) => {
    // Optional second stage: mirror everything into the GCP FHIR Store.
    if (env.FHIR_BACKEND === 'fhir-store' || env.FHIR_BACKEND === 'both') {
      try {
        await mirrorToFhirStore(ctx, transcript, extract, icd10);
        log.info('fhir-store: mirror ok', { visitId: ctx.visitId });
      } catch (err) {
        if (err instanceof FhirStoreNotConfiguredError) {
          log.warn('fhir-store: skipped — not configured');
        } else {
          // FHIR Store failures are best-effort — Postgres is the source of truth.
          log.error('fhir-store: mirror failed (continuing)', { visitId: ctx.visitId, err: (err as Error).message });
        }
      }
    }
    return writeResult;
  });
}

/* Mirror the per-visit clinical bundle into the FHIR Store as native R4 resources.
 *
 * Each resource is upserted via identifier-based lookup so re-running the
 * pipeline against the same visit replaces (not duplicates) prior resources.
 */
async function mirrorToFhirStore(
  ctx: WriteContext,
  transcript: TranscriptUtterance[],
  extract: ClinicalExtract,
  icd10: Icd10ReasoningOutput | null,
): Promise<void> {
  // Load patient/visit/conditions under tenant context. RLS will return zero
  // rows (and we'll error) if these ids don't belong to ctx.tenantId.
  const { patient, visit, conditionRows } = await withTenant(ctx.tenantId, async (client) => {
    const pRes = await client.query<{
      name: string; dob: string | null; sex: 'F' | 'M' | 'X' | 'U' | null; mrn: string;
      phone: string | null; email: string | null;
    }>(`SELECT name, dob::text, sex, mrn, phone, email FROM patients WHERE id = $1`, [ctx.patientId]);
    if (pRes.rows.length === 0) throw new Error(`Patient ${ctx.patientId} not found for FHIR mirror`);

    const vRes = await client.query<{
      started_at: string; ended_at: string | null; status: string; chief_complaint: string | null;
      provider_name: string;
    }>(
      // users is NOT under RLS so the JOIN does not require tenant context.
      `SELECT v.started_at, v.ended_at, v.status, v.chief_complaint, pr.name AS provider_name
         FROM visits v JOIN users pr ON pr.id = v.provider_id WHERE v.id = $1`,
      [ctx.visitId],
    );
    if (vRes.rows.length === 0) throw new Error(`Visit ${ctx.visitId} not found for FHIR mirror`);

    const cRes = await client.query<{ id: string; display: string; code: string | null; code_system: string | null; status: string; onset: string | null }>(
      `SELECT id, display, code, code_system, status, onset FROM conditions WHERE visit_id = $1`,
      [ctx.visitId],
    );
    return { patient: pRes.rows[0], visit: vRes.rows[0], conditionRows: cRes.rows };
  });

  // 1. Patient
  const { id: patientFhirId } = await upsertPatient({
    id: ctx.patientId,
    name: patient.name, dob: patient.dob, sex: patient.sex, mrn: patient.mrn,
    phone: patient.phone, email: patient.email,
  });

  // 2. Encounter
  const fhirStatus: 'in-progress' | 'finished' | 'cancelled' =
    visit.status === 'signed' ? 'finished' : visit.status === 'cancelled' ? 'cancelled' : 'in-progress';
  const { id: encounterFhirId } = await upsertEncounter({
    id: ctx.visitId,
    patientId: ctx.patientId,
    providerName: visit.provider_name,
    startedAt: visit.started_at,
    endedAt: visit.ended_at,
    status: fhirStatus,
    chiefComplaint: visit.chief_complaint,
  }, patientFhirId);

  // 3. Conditions (PMH + ICD-10 from step 3)
  for (const c of conditionRows) {
    await upsertCondition({
      id: c.id, patientFhirId, encounterFhirId,
      display: c.display, code: c.code ?? undefined, codeSystem: c.code_system ?? undefined,
      status: c.status as 'active' | 'resolved' | 'inactive',
      onset: c.onset ?? undefined,
    });
  }

  // 4. Allergies
  for (const a of extract.allergies) {
    await upsertAllergy({
      id: `${ctx.visitId}-aly-${a.substance.toLowerCase().replace(/\s+/g, '-')}`,
      patientFhirId, encounterFhirId,
      substance: a.substance, reaction: a.reaction, severity: a.severity,
    });
  }

  // 5. Medications
  for (const m of extract.medications) {
    await upsertMedicationStatement({
      id: `${ctx.visitId}-med-${m.name.toLowerCase().replace(/\s+/g, '-')}`,
      patientFhirId, encounterFhirId,
      name: m.name, dose: m.dose, route: m.route, frequency: m.frequency,
    });
  }

  // 6. Family history
  for (const f of extract.familyHistory) {
    await upsertFamilyMemberHistory({
      id: `${ctx.visitId}-fh-${f.relation.toLowerCase()}-${f.condition.toLowerCase().replace(/\s+/g, '-')}`,
      patientFhirId, encounterFhirId,
      relation: f.relation, condition: f.condition, ageAtOnset: f.ageAtOnset,
    });
  }

  // 7. Observations: vitals, ROS, exam, social hx
  for (const o of extract.vitals) {
    await upsertObservation({
      id: `${ctx.visitId}-obs-vital-${o.code || o.display.toLowerCase().replace(/\s+/g, '-')}`,
      patientFhirId, encounterFhirId,
      category: 'vital-signs',
      code: o.code, display: o.display, value: String(o.value), unit: o.unit,
    });
  }
  for (const [system, finding] of Object.entries(extract.ros ?? {})) {
    if (!finding) continue;
    await upsertObservation({
      id: `${ctx.visitId}-obs-ros-${system.toLowerCase()}`,
      patientFhirId, encounterFhirId,
      category: 'survey', display: system, value: finding,
    });
  }
  for (const [system, finding] of Object.entries(extract.physicalExam ?? {})) {
    if (!finding) continue;
    await upsertObservation({
      id: `${ctx.visitId}-obs-exam-${system.toLowerCase()}`,
      patientFhirId, encounterFhirId,
      category: 'exam', display: system, value: finding,
    });
  }
  for (const [k, val] of Object.entries(extract.socialHistory ?? {})) {
    if (!val) continue;
    await upsertObservation({
      id: `${ctx.visitId}-obs-social-${k}`,
      patientFhirId, encounterFhirId,
      category: 'social-history', display: k, value: val,
    });
  }

  // 8. DocumentReferences: transcript inline, audio as a pointer
  const transcriptText = transcript.map((u) => `[${fmtMs(u.startMs ?? 0)}] ${u.speaker}: ${u.text}`).join('\n');
  await upsertDocumentReference({
    id: `${ctx.visitId}-doc-transcript`,
    patientFhirId, encounterFhirId,
    kind: 'transcript', title: 'Encounter transcript',
    content: transcriptText, contentMime: 'text/plain',
  });
  if (ctx.audio) {
    await upsertDocumentReference({
      id: `${ctx.visitId}-doc-audio`,
      patientFhirId, encounterFhirId,
      kind: 'audio', title: 'Encounter audio',
      contentMime: ctx.audio.mime,
      url: `internal://${ctx.audio.storagePath}`,  // GCS gs:// URL once we move audio to GCS
    });
  }

  // Suppress unused-warning for icd10 in this function (codes already mirrored
  // via the conditions table above).
  void icd10;
}

function fmtMs(ms: number): string {
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return [h, m, s].map((n) => String(n).padStart(2, '0')).join(':');
}

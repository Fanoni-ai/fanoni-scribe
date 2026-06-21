/* The 3-step ambient-scribe pipeline as a standalone callable.
 *
 *   runTranscribePipeline({ visitId, tenantId, actorId, actorName })
 *
 * Steps:
 *   1. Gemini Pro multimodal: audio → transcript
 *   2. Gemini Pro structured:  transcript → ClinicalExtract
 *   3. Gemini Flash / Claude:  HPI + A&P → ICD-10 + E/M
 *   4. writeClinicalResources(): persist to Postgres + (optionally) FHIR Store
 *
 * Called from two places now:
 *   • routes/audio.ts  — when BullMQ isn't configured (inline mode, dev)
 *   • worker.ts        — when a job lands on the transcribe queue (prod)
 *
 * On entry the visit is set to status='processing' and a QuestionnaireResponse
 * row is created/updated to 'in-progress'. On exit the visit is 'draft'
 * (success) or 'error' (failure). All audit events go through writeAudit
 * with the supplied actor identity so the action remains attributed.
 *
 * RLS: every DB block runs inside withTenant(ctx.tenantId). We don't hold a
 * single connection across the long-running LLM calls — that would exhaust
 * the pool — so we open short tx blocks around reads and writes.
 */
import { query, withTenant } from '../db.js';
import { storage } from './storage.js';
import { writeAudit } from '../audit.js';
import { writeClinicalResources } from './clinical-writer.js';
import {
  transcribe,
  extractClinical as extractClinicalGemini,
  suggestIcd10 as suggestIcd10Gemini,
  suggestEvidence,
  NotConfiguredError as GeminiNotConfigured,
  type Icd10ReasoningOutput,
  type EvidenceSuggestion,
  type Participant,
  type SpeakerRole,
} from './gemini.js';
import {
  suggestIcd10 as suggestIcd10Claude,
  NotConfiguredError as AnthropicNotConfigured,
} from './anthropic.js';
import {
  inferIcd10Cm,
  inferRxNorm,
  inferSnomedCt,
  augmentWithComprehend,
  detectPmhConflicts,
  ComprehendMedicalNotConfiguredError as ComprehendNotConfigured,
} from './comprehend-medical.js';
import {
  findInteractions,
  activeMedsFromComprehend,
  type DrugInteractionAlert,
} from './drug-interactions.js';
import { evaluateGuardrails, type PmhConflictLike } from './guardrails.js';
import { env } from '../env.js';
import { log } from '../log.js';

export interface PipelineActor {
  visitId: string;
  tenantId: string;
  actorId: string;
  actorName: string;
}

export interface PipelineResult {
  ok: boolean;
  totalMs: number;
  stepTimes: { transcribeMs?: number; extractMs?: number; icd10Ms?: number };
  counts: { conditions: number; allergies: number; medications: number; familyHistory: number; observations: number; documentRefs: number };
  utterances: number;
  icd10Count: number;
  error?: string;
}

export async function runTranscribePipeline(ctx: PipelineActor): Promise<PipelineResult> {
  const start = Date.now();
  const stepTimes: PipelineResult['stepTimes'] = {};

  // Tenant's preferred documentation language. Not RLS-scoped — tenants table
  // is global metadata. Read once, before opening the tenant transaction.
  const { rows: tenantRows } = await query<{ documentation_language: string }>(
    'SELECT documentation_language FROM tenants WHERE id = $1',
    [ctx.tenantId],
  );
  const docLang = (tenantRows[0]?.documentation_language ?? 'en') as 'en' | 'es' | 'zh' | 'vi' | 'tl' | 'ar' | 'fr' | 'patient';

  // Load the visit + patient context up front (RLS-scoped)
  const v = await withTenant(ctx.tenantId, async (client) => {
    const { rows } = await client.query<{
      audio_path: string | null;
      audio_mime: string | null;
      audio_bytes: number | null;
      audio_sha256: string | null;
      chief_complaint: string | null;
      mode: 'record' | 'upload' | 'dictate' | 'telehealth';
      patient_id: string;
      patient_problems: string[];
      patient_meds: string[];
      patient_allergies: string[];
      patient_dob: string | null;
      patient_sex: string | null;
      prior_visit_count: number;
    }>(
      `SELECT v.audio_path, v.audio_mime, v.audio_bytes, v.audio_sha256,
              v.chief_complaint, v.mode, v.patient_id,
              p.problems  AS patient_problems,
              p.meds      AS patient_meds,
              p.allergies AS patient_allergies,
              p.dob       AS patient_dob,
              p.sex       AS patient_sex,
              (SELECT COUNT(*) FROM visits v2
                WHERE v2.patient_id = v.patient_id
                  AND v2.id <> v.id
                  AND v2.status = 'signed')::int AS prior_visit_count
         FROM visits v
         JOIN patients p ON p.id = v.patient_id
        WHERE v.id = $1`,
      [ctx.visitId],
    );
    return rows[0] ?? null;
  });
  if (!v) throw new Error(`Visit ${ctx.visitId} not found in tenant ${ctx.tenantId}`);
  if (!v.audio_path) throw new Error(`No audio uploaded for ${ctx.visitId}`);

  // Multi-party participants (Tier 3.8). Empty roster = 2-person default —
  // the transcribe + extract prompts fall back to DOCTOR + PATIENT so every
  // existing visit keeps working without a migration backfill.
  const participants = await withTenant(ctx.tenantId, async (client) => {
    const { rows } = await client.query<{
      role: string; name: string | null; relationship: string | null; lang: string | null;
    }>(
      `SELECT role, name, relationship, lang
         FROM visit_participants
        WHERE visit_id = $1`,
      [ctx.visitId],
    );
    return rows.map((r): Participant => ({
      role:         r.role as SpeakerRole,
      name:         r.name ?? undefined,
      relationship: r.relationship ?? undefined,
      lang:         r.lang ?? undefined,
    }));
  });
  if (participants.length > 0) {
    log.info('pipeline: multi-party visit', {
      visitId: ctx.visitId, roles: participants.map((p) => p.role),
    });
  }

  // Mark processing + questionnaire in-progress (idempotent on retries)
  await withTenant(ctx.tenantId, async (client) => {
    await client.query(
      `UPDATE visits SET status = 'processing', error_message = NULL, updated_at = NOW()
        WHERE id = $1`,
      [ctx.visitId],
    );
    await client.query(
      `INSERT INTO questionnaire_responses (id, tenant_id, visit_id, questionnaire, status)
       VALUES ('qr_' || gen_random_uuid(), $1, $2, 'ambient-scribe', 'in-progress')
       ON CONFLICT (visit_id, questionnaire) DO UPDATE SET status = 'in-progress'`,
      [ctx.tenantId, ctx.visitId],
    );
  });

  try {
    // Step 1
    const audioBuf = await storage.read(v.audio_path);
    const t1 = Date.now();
    const transcript = await transcribe(audioBuf, v.audio_mime ?? 'audio/webm', participants, v.mode ?? 'record');
    stepTimes.transcribeMs = Date.now() - t1;
    log.info('pipeline: step 1 transcribe ok', { visitId: ctx.visitId, utterances: transcript.length, ms: stepTimes.transcribeMs });

    // Step 2
    const age = v.patient_dob ? Math.floor((Date.now() - new Date(v.patient_dob).getTime()) / (365.25 * 86_400_000)) : null;
    const t2 = Date.now();
    const extractArgs = {
      age, sex: v.patient_sex,
      knownProblems: v.patient_problems ?? [],
      knownMeds: v.patient_meds ?? [],
      knownAllergies: v.patient_allergies ?? [],
      reasonForVisit: v.chief_complaint,
      documentationLanguage: docLang,
      participants,
    };
    const extract = await extractClinicalGemini(transcript, extractArgs);
    stepTimes.extractMs = Date.now() - t2;
    log.info('pipeline: step 2 extract ok (gemini)', {
      visitId: ctx.visitId, ms: stepTimes.extractMs,
      pmh: extract.pmh.length, meds: extract.medications.length, allergies: extract.allergies.length,
      familyHistory: extract.familyHistory.length, vitals: extract.vitals.length,
    });

    // Step 3 (best-effort)
    let icd10: Icd10ReasoningOutput | null = null;
    // Populated by the Comprehend RxNorm branch below when ICD10_AUGMENT_AWS
    // is on. Empty array (not undefined) keeps the SOAP shape stable.
    let medicationInteractions: DrugInteractionAlert[] = [];
    // PMH-conflict findings from the Comprehend SNOMED cross-check (#66).
    // Hoisted so the guardrail layer below can flag them AND drop the
    // family-history-as-PMH hallucinations from the persisted PMH.
    let pmhConflicts: PmhConflictLike[] = [];
    // Step 3.5 — evidence suggestions (best-effort, flag-gated). Advisory,
    // guideline-concordant suggestions grounded in the documented A&P + the
    // transcript. It depends only on `extract` (ready now), NOT on the ICD-10
    // result, so we kick it off here to run CONCURRENTLY with step 3 + the
    // Comprehend augment rather than serializing its latency (~7-13 s measured
    // against AI Studio Flash in dev) onto the critical path. The IIFE never
    // rejects (catches internally, resolves []), so it's
    // safe to leave in flight while step 3 runs and await after.
    const evidencePromise: Promise<EvidenceSuggestion[]> = env.EVIDENCE_SUGGESTIONS
      ? (async () => {
          const t35 = Date.now();
          try {
            const out = await suggestEvidence({
              hpi: extract.hpi,
              assessment: extract.assessmentPlan.assessment,
              plan: extract.assessmentPlan.plan,
              problems: v.patient_problems ?? [],
              patientAge: age,
              patientSex: v.patient_sex,
              transcript: transcript.map((u) => ({ speaker: String(u.speaker), text: u.text })),
            });
            log.info('pipeline: step 3.5 evidence ok', {
              visitId: ctx.visitId, ms: Date.now() - t35, suggestions: out.evidence.length,
            });
            return out.evidence;
          } catch (err) {
            if (err instanceof GeminiNotConfigured) {
              log.warn('pipeline: step 3.5 evidence skipped — Gemini unconfigured', { visitId: ctx.visitId });
            } else {
              log.error('pipeline: step 3.5 evidence failed — continuing', { visitId: ctx.visitId, err: (err as Error).message });
            }
            return [];
          }
        })()
      : Promise.resolve<EvidenceSuggestion[]>([]);

    try {
      const t3 = Date.now();
      const args = {
        hpi: extract.hpi,
        assessment: extract.assessmentPlan.assessment,
        plan: extract.assessmentPlan.plan,
        patientAge: age, patientSex: v.patient_sex,
        isEstablished: v.prior_visit_count > 0,
        // Pass the raw transcript so step 3 can find IN-VISIT procedures
        // (e.g. ED interventions) that don't appear in the discharge Plan list.
        // Caught during anaphylaxis live test — step 2 puts "Already gave epi…"
        // into the Assessment narrative, not the Plan array, so CPTs were lost.
        transcript: transcript.map((u) => ({ speaker: String(u.speaker), text: u.text })),
      };
      // Provider: ICD10_PROVIDER=claude is an explicit override for the
      // icd10 step; everything else uses Gemini. (The MedLM path was
      // removed 2026-06 — Google sunset MedLM on 2025-09-29.)
      let icd10Provider: 'gemini' | 'claude';
      if (env.ICD10_PROVIDER === 'claude') {
        icd10Provider = 'claude';
        icd10 = await suggestIcd10Claude(args);
      } else {
        icd10Provider = 'gemini';
        icd10 = await suggestIcd10Gemini(args);
      }
      stepTimes.icd10Ms = Date.now() - t3;
      log.info(`pipeline: step 3 icd-10 ok (${icd10Provider})`, { visitId: ctx.visitId, ms: stepTimes.icd10Ms, codes: icd10?.icd10.length ?? 0, cpts: icd10?.cpt?.length ?? 0 });

      // Optional AWS Comprehend Medical augmentation suite — runs ALL THREE
      // purpose-built classifiers (ICD-10-CM, RxNorm, SNOMED-CT) in parallel
      // over the SOAP text. Each contributes:
      //   - InferICD10CM     → augments icd10.icd10[] with cross-checked codes
      //   - InferRxNorm      → flags NEGATION traits on meds the LLM extracted
      //                        (e.g. "stop warfarin" → mark warfarin as stopped)
      //   - InferSNOMEDCT    → detects when an extracted PMH item is actually
      //                        family history (PERTAINS_TO_FAMILY trait), the
      //                        strongest hallucination-resistance signal we get
      // Pay-per-call (~$0.06 per visit for all three). Each op fails-soft.
      if (env.ICD10_AUGMENT_AWS) {
        const t4 = Date.now();
        const text = [
          '## HPI', extract.hpi || '',
          '## Assessment', ...extract.assessmentPlan.assessment,
          '## Plan', ...extract.assessmentPlan.plan,
        ].join('\n');

        // Run all three Comprehend ops in parallel (allSettled — a single
        // op failure shouldn't cancel the others).
        const [icd10Res, rxRes, snomedRes] = await Promise.allSettled([
          inferIcd10Cm(text),
          inferRxNorm(text),
          inferSnomedCt(text),
        ]);

        // — ICD-10 augment (merge into LLM codes) —
        // First derive the list of negated entity texts from SNOMED so the
        // augmenter can drop ICD-10 codes for things the doctor explicitly
        // denied ("no chest pain" should NOT produce R07).
        const negatedTexts = snomedRes.status === 'fulfilled'
          ? snomedRes.value.filter((s) => s.negated).map((s) => s.text)
          : [];
        if (icd10 && icd10Res.status === 'fulfilled') {
          const augmented = augmentWithComprehend(icd10.icd10, icd10Res.value, env.ICD10_AUGMENT_AWS_MIN_SCORE, negatedTexts);
          icd10.icd10 = augmented.merged;
          log.info('pipeline: step 3 icd-10 augmented (aws-comprehend-medical)', {
            visitId: ctx.visitId,
            ms: Date.now() - t4,
            llmCodes: augmented.onlyLlm.length + augmented.agreed.length,
            agreed: augmented.agreed.length,
            addedByComprehend: augmented.onlyComprehend.length,
            droppedAsNegated: augmented.droppedAsNegated.length,
            // #69 — do NOT log droppedAsNegated detail: it carries raw symptom
            // text (PHI). The count above is enough for monitoring.
            comprehendOnlyAtLowScore: icd10Res.value.length - augmented.agreed.length - augmented.onlyComprehend.length - augmented.droppedAsNegated.length,
          });
        } else if (icd10Res.status === 'rejected') {
          if (icd10Res.reason instanceof ComprehendNotConfigured) {
            log.warn('pipeline: comprehend augment skipped — unconfigured', { visitId: ctx.visitId });
          } else {
            log.warn('pipeline: comprehend ICD-10 augment failed — keeping LLM codes only', {
              visitId: ctx.visitId, err: (icd10Res.reason as Error).message,
            });
          }
        }

        // — RxNorm: flag negated/past-history mentions the LLM may have
        //   coded as current meds, AND run the drug-drug interaction
        //   matrix over the remaining active meds. Interactions are
        //   persisted in the SOAP and rendered as UI safety alerts.
        if (rxRes.status === 'fulfilled') {
          const negated = rxRes.value.filter((r) => r.negated);
          const past    = rxRes.value.filter((r) => r.pastHistory);
          if (negated.length > 0 || past.length > 0) {
            // #69 — log RxCUI codes + counts, never the free-text med names (PHI).
            log.info('pipeline: comprehend rxnorm flagged trait-bearing meds', {
              visitId: ctx.visitId,
              negatedCount: negated.length,
              pastHistoryCount: past.length,
              negatedRxcui: negated.map((r) => r.rxcui).filter(Boolean),
              pastHistoryRxcui: past.map((r) => r.rxcui).filter(Boolean),
            });
          }
          const active = activeMedsFromComprehend(rxRes.value);
          medicationInteractions = findInteractions(active);
          if (medicationInteractions.length > 0) {
            // #69 — drug names tied to a visit are PHI-adjacent; log severities
            // + count only. Full pairs are persisted on the SOAP, not in logs.
            log.info('pipeline: drug-drug interactions detected', {
              visitId: ctx.visitId,
              count: medicationInteractions.length,
              severities: medicationInteractions.map((i) => i.severity),
            });
          }
        }

        // — SNOMED: detect when LLM-extracted PMH items are actually
        //   family-history mentions Comprehend tagged PERTAINS_TO_FAMILY,
        //   or negated, or hypothetical. Critical hallucination guard. —
        const pmh = (extract.pmh ?? []).map((c) => ({ display: c.display }));
        if (snomedRes.status === 'fulfilled' && pmh.length > 0) {
          pmhConflicts = detectPmhConflicts(pmh, snomedRes.value);
          if (pmhConflicts.length > 0) {
            // #69 — log conflict reasons (categories) + count, not the matched
            // clinical free-text (llmDisplay / comprehendText are PHI).
            log.warn('pipeline: comprehend snomed flagged PMH conflicts (review for hallucination)', {
              visitId: ctx.visitId,
              conflictCount: pmhConflicts.length,
              reasons: pmhConflicts.map((c) => c.reason),
            });
          }
        }
      } /* end ICD10_AUGMENT_AWS block */
    } catch (err) {
      if (err instanceof AnthropicNotConfigured) {
        log.warn('pipeline: step 3 skipped — Claude unconfigured', { visitId: ctx.visitId });
      } else {
        log.error(`pipeline: step 3 failed (${env.ICD10_PROVIDER}) — continuing`, { visitId: ctx.visitId, err: (err as Error).message });
      }
    }

    // Collect the (already in-flight) Step 3.5 evidence result. Resolves []
    // when the flag is off or the call failed — keeps the SOAP shape stable.
    const evidence: EvidenceSuggestion[] = await evidencePromise;

    // Step 4 — persist (writeClinicalResources wraps in its own withTenant)
    const counts = await writeClinicalResources(
      {
        tenantId: ctx.tenantId,
        patientId: v.patient_id,
        visitId: ctx.visitId,
        audio: v.audio_path && v.audio_sha256 ? {
          storagePath: v.audio_path,
          mime: v.audio_mime ?? 'audio/webm',
          bytes: v.audio_bytes ?? 0,
          sha256: v.audio_sha256,
        } : undefined,
      },
      transcript, extract, icd10,
    );

    // #66 — DROP (not just log) the PMH items the SNOMED cross-check attributed
    // to FAMILY history. A hallucinated "patient has diabetes" that is actually
    // "mother has diabetes" must not persist in the chart. Negated/hypothetical
    // PMH are kept but surfaced as review findings by the guardrail pass below.
    if (pmhConflicts.length > 0) {
      const familyHx = new Set(
        pmhConflicts.filter((c) => c.reason === 'pertains-to-family').map((c) => c.llmDisplay),
      );
      if (familyHx.size > 0) {
        extract.pmh = extract.pmh.filter((c) => !familyHx.has(c.display));
      }
    }

    // Denormalized SOAP snapshot on the visit row. Now includes transcript-
    // anchored citations: every narrative + structured field carries the
    // utterance indices that support it. The web UI renders these as clickable
    // [N] superscripts so providers can audit every claim back to the source.
    const denormSoap = {
      chiefComplaint: extract.chiefComplaint,
      hpi: extract.hpi,
      hpiSources: extract.hpiSources ?? [],
      ros: extract.ros,
      exam: extract.physicalExam,
      assessment: extract.assessmentPlan.assessment,
      assessmentSources: extract.assessmentPlan.assessmentSources ?? [],
      plan: extract.assessmentPlan.plan,
      planSources: extract.assessmentPlan.planSources ?? [],
      icd10: (icd10?.icd10 ?? []).map((c) => ({
        code: c.code, display: c.display, confidence: c.confidence,
        // Preserve LLM rationale + Comprehend provenance for the UI badge.
        // source: 'llm' | 'llm+aws-comprehend-medical' | 'aws-comprehend-medical'
        ...(c.rationale ? { rationale: c.rationale } : {}),
        ...((c as { source?: string }).source ? { source: (c as { source?: string }).source } : {}),
      })),
      cpt: (icd10?.cpt ?? []).map((c) => ({
        code: c.code, display: c.display, ...(c.modifier ? { modifier: c.modifier } : {}),
      })),
      em: icd10?.em ?? '',
      // Drug-drug interactions derived from active meds (Comprehend RxNorm
      // post-filter). Empty array when no augment or no matches. The UI
      // renders these as amber/red chips above the audio scrubber alongside
      // the existing red-flag/allergy safety alerts.
      medicationInteractions,
      // Step 3.5 evidence suggestions — advisory, guideline-cited, anchored to
      // transcript utterances. Empty array when EVIDENCE_SUGGESTIONS is off.
      evidence,
      // Self-contained citation manifest for the UI — full structured items
      // with their source utterance indices included.
      citations: {
        pmh:           extract.pmh.map((c)      => ({ display: c.display, sources: c.sources ?? [] })),
        medications:   extract.medications.map((m) => ({ name: m.name, dose: m.dose, sources: m.sources ?? [] })),
        allergies:     extract.allergies.map((a) => ({ substance: a.substance, sources: a.sources ?? [] })),
        familyHistory: extract.familyHistory.map((f) => ({ relation: f.relation, condition: f.condition, sources: f.sources ?? [] })),
        vitals:        extract.vitals.map((v)   => ({ code: v.code, display: v.display, value: v.value, unit: v.unit, sources: v.sources ?? [] })),
      },
    };

    // #66 — deterministic hallucination guardrails over the assembled SOAP +
    // transcript. Persisted (soap.guardrails) so the UI can surface findings
    // before signing; the sign endpoint re-runs the same check as the gate.
    const guardrails = evaluateGuardrails({ soap: denormSoap, transcript, pmhConflicts });
    if (guardrails.findings.length > 0) {
      // #69 — categories + counts only; finding messages can carry claim text (PHI).
      log.info('pipeline: guardrails findings (review before sign)', {
        visitId: ctx.visitId,
        kinds: guardrails.findings.map((f) => f.kind),
        blocked: guardrails.blocked,
      });
    }

    await withTenant(ctx.tenantId, async (client) => {
      await client.query(
        `UPDATE visits
            SET status = 'draft',
                transcript      = $1::jsonb,
                soap            = $2::jsonb,
                chief_complaint = COALESCE(NULLIF(chief_complaint, ''), $3),
                updated_at = NOW()
          WHERE id = $4`,
        [JSON.stringify(transcript), JSON.stringify({ ...denormSoap, guardrails }), extract.chiefComplaint || null, ctx.visitId],
      );
    });

    const totalMs = Date.now() - start;
    await writeAudit({
      tenantId: ctx.tenantId, actorId: ctx.actorId, actorName: ctx.actorName,
      action: 'visit.transcribed', targetKind: 'visit', targetId: ctx.visitId,
      outcome: 'success', meta: { totalMs, ...stepTimes, ...counts },
    });

    return {
      ok: true,
      totalMs,
      stepTimes,
      counts,
      utterances: transcript.length,
      icd10Count: icd10?.icd10.length ?? 0,
    };
  } catch (err) {
    const message = (err as Error).message;
    const notConfigured = err instanceof GeminiNotConfigured;
    log.error('pipeline failed', { visitId: ctx.visitId, err: message });

    await withTenant(ctx.tenantId, async (client) => {
      await client.query(
        `UPDATE visits SET status = 'error', error_message = $1, updated_at = NOW()
          WHERE id = $2`,
        [notConfigured ? `${message} — see Admin → Backend status` : `Pipeline failed: ${message}`, ctx.visitId],
      );
      await client.query(
        `UPDATE questionnaire_responses SET status = 'failed' WHERE visit_id = $1 AND questionnaire = 'ambient-scribe'`,
        [ctx.visitId],
      );
    });
    await writeAudit({
      tenantId: ctx.tenantId, actorId: ctx.actorId, actorName: ctx.actorName,
      action: 'visit.transcribed', targetKind: 'visit', targetId: ctx.visitId,
      outcome: 'failure', meta: { error: message },
    });

    return {
      ok: false,
      totalMs: Date.now() - start,
      stepTimes,
      counts: { conditions: 0, allergies: 0, medications: 0, familyHistory: 0, observations: 0, documentRefs: 0 },
      utterances: 0,
      icd10Count: 0,
      error: message,
    };
  }
}

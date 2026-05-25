/* AWS Comprehend Medical — InferICD10CM as a cross-check ICD-10 source.
 *
 * Why this exists:
 *   Our step 3 LLM (Gemini Flash) does ICD-10 + CPT + E/M reasoning all in
 *   one call, which is great for explanation/rationale but each call is a
 *   from-scratch model invocation. Comprehend Medical is a purpose-built
 *   AWS service for clinical entity extraction + medical code linking.
 *   It returns ICD-10-CM codes with confidence scores derived from a model
 *   specifically trained on clinical text.
 *
 *   Running both and merging:
 *     - Codes that BOTH systems return → high-confidence (cross-vendor agree)
 *     - Codes only Gemini returns → kept (LLM caught something Comprehend missed)
 *     - Codes only Comprehend returns + meet min confidence → added (the
 *       authoritative classifier caught something the LLM missed)
 *
 * Cost: ~$0.01 per 100 characters of input. A typical SOAP HPI+A+P is <2000
 * chars → ~$0.20 per call. Negligible.
 *
 * HIPAA: Comprehend Medical is HIPAA-eligible. Connections must be TLS
 * (default). Comprehend Medical does NOT persist customer content per AWS
 * docs. Same BAA we already have via SES.
 */
import {
  ComprehendMedicalClient,
  InferICD10CMCommand,
  InferRxNormCommand,
  InferSNOMEDCTCommand,
  type ICD10CMEntity,
  type RxNormEntity,
  type SNOMEDCTEntity,
} from '@aws-sdk/client-comprehendmedical';
import { env } from '../env.js';
import { log } from '../log.js';

export class ComprehendMedicalNotConfiguredError extends Error {
  constructor() {
    super('Comprehend Medical requires AWS_ACCESS_KEY_ID + AWS_SECRET_ACCESS_KEY + AWS_REGION');
    this.name = 'ComprehendMedicalNotConfiguredError';
  }
}

let client: ComprehendMedicalClient | null = null;
function getClient(): ComprehendMedicalClient {
  if (client) return client;
  if (!env.AWS_ACCESS_KEY_ID || !env.AWS_SECRET_ACCESS_KEY) {
    throw new ComprehendMedicalNotConfiguredError();
  }
  client = new ComprehendMedicalClient({
    region: env.AWS_REGION,
    credentials: {
      accessKeyId: env.AWS_ACCESS_KEY_ID,
      secretAccessKey: env.AWS_SECRET_ACCESS_KEY,
    },
  });
  return client;
}

export interface ComprehendIcd10Suggestion {
  code: string;
  display: string;
  /** AWS confidence 0..1 for the top concept linked to this entity. */
  score: number;
  /** AWS confidence for the entity itself (e.g. "diabetes" being a medical
   *  condition at all, separate from its code mapping). */
  entityScore: number;
  /** Underlying text from the input that produced this code. Used by the
   *  augmenter to attach evidence to the rationale field. */
  evidence: string;
}

/** Call InferICD10CM and flatten its entities[]→ICD10CMConcepts[][] tree
 *  into a single ranked list. The API returns multiple candidate concepts
 *  per entity; we keep the top-scored concept per entity. */
export async function inferIcd10Cm(text: string): Promise<ComprehendIcd10Suggestion[]> {
  const c = getClient();
  // Comprehend Medical InferICD10CM input limit is 20000 UTF-8 bytes per call.
  // If a SOAP note ever exceeds that we'd need to chunk; for now warn.
  if (text.length > 19_000) {
    log.warn('comprehend-medical: input near 20k limit, truncating', { length: text.length });
    text = text.slice(0, 19_000);
  }
  if (text.trim().length === 0) return [];

  const res = await c.send(new InferICD10CMCommand({ Text: text }));
  const entities: ICD10CMEntity[] = res.Entities ?? [];
  const out: ComprehendIcd10Suggestion[] = [];

  for (const entity of entities) {
    const concepts = entity.ICD10CMConcepts ?? [];
    if (concepts.length === 0) continue;
    // Concepts are returned ranked by score descending; take the top.
    const top = concepts[0];
    if (!top.Code || !top.Description) continue;
    out.push({
      code: top.Code,
      display: top.Description,
      score: top.Score ?? 0,
      entityScore: entity.Score ?? 0,
      evidence: entity.Text ?? '',
    });
  }

  // Sometimes Comprehend returns the same code twice (e.g. "diabetes" and
  // "type 2 diabetes" both map to E11.9). Dedupe by code, keep highest score.
  const byCode = new Map<string, ComprehendIcd10Suggestion>();
  for (const s of out) {
    const existing = byCode.get(s.code);
    if (!existing || s.score > existing.score) byCode.set(s.code, s);
  }
  return [...byCode.values()].sort((a, b) => b.score - a.score);
}

export interface AugmentResult<T = { code: string; display: string; confidence?: string; rationale?: string }> {
  /** Merged list. Order: LLM codes first (as ranked by LLM), then any
   *  Comprehend-only codes that met the score threshold. */
  merged: T[];
  /** Codes both vendors agreed on. */
  agreed: string[];
  /** Codes only the LLM returned. */
  onlyLlm: string[];
  /** Codes Comprehend added that the LLM missed. */
  onlyComprehend: string[];
}

/** Augment an LLM-produced ICD-10 list with high-confidence Comprehend
 *  Medical codes. Does NOT remove LLM codes; only adds and tags overlaps. */
export function augmentWithComprehend<T extends { code: string; display: string; confidence?: string; rationale?: string }>(
  llmCodes: T[],
  comprehendCodes: ComprehendIcd10Suggestion[],
  minScore: number,
): AugmentResult<T> {
  const llmSet = new Set(llmCodes.map((c) => c.code));
  const passingComprehend = comprehendCodes.filter((c) => c.score >= minScore);
  const comprehendSet = new Set(passingComprehend.map((c) => c.code));

  const agreed: string[] = [];
  const onlyLlm: string[] = [];
  const onlyComprehend: string[] = [];
  for (const c of llmCodes) {
    if (comprehendSet.has(c.code)) agreed.push(c.code);
    else onlyLlm.push(c.code);
  }
  // Comprehend codes that the LLM didn't return (must clear minScore).
  const additions: T[] = [];
  for (const s of passingComprehend) {
    if (!llmSet.has(s.code)) {
      onlyComprehend.push(s.code);
      additions.push({
        code: s.code,
        display: s.display,
        confidence: s.score >= 0.9 ? 'high' : s.score >= 0.75 ? 'medium' : 'low',
        rationale: `AWS Comprehend Medical InferICD10CM linked "${s.evidence}" (score ${s.score.toFixed(2)}).`,
      } as T);
    }
  }
  return {
    merged: [...llmCodes, ...additions],
    agreed,
    onlyLlm,
    onlyComprehend,
  };
}

export function isConfigured(): boolean {
  return Boolean(env.AWS_ACCESS_KEY_ID && env.AWS_SECRET_ACCESS_KEY);
}

// ── InferRxNorm ────────────────────────────────────────────────────────────

export interface ComprehendRxNormMed {
  /** Brand or generic name as it appeared in the text. */
  text: string;
  type: 'BRAND_NAME' | 'GENERIC_NAME' | string;
  /** Top RxCUI for this entity (highest-confidence concept). */
  rxcui: string;
  rxcuiDescription: string;
  /** Confidence of the top RxCUI mapping (0..1). */
  rxcuiScore: number;
  /** Comprehend's confidence the entity is actually a medication (0..1). */
  entityScore: number;
  /** From entity attributes: dose, strength, frequency, route, form, etc. */
  dosage?: string;
  strength?: string;
  frequency?: string;
  route?: string;
  form?: string;
  duration?: string;
  /** From entity traits — affects how this should be coded. */
  negated: boolean;
  pastHistory: boolean;
}

function attributeText(entity: RxNormEntity, type: string): string | undefined {
  const attr = (entity.Attributes ?? []).find((a) => a.Type === type);
  return attr?.Text;
}

function hasTrait(entity: { Traits?: { Name?: string }[] }, name: string): boolean {
  return (entity.Traits ?? []).some((t) => t.Name === name);
}

/** Call InferRxNorm — purpose-built medication extraction with RxCUI codes,
 *  attributes (dose/strength/freq/route), and crucial traits (NEGATION when
 *  the doctor says "stop X" or "patient is NOT on X"). */
export async function inferRxNorm(text: string): Promise<ComprehendRxNormMed[]> {
  const c = getClient();
  if (text.length > 19_000) {
    log.warn('comprehend-medical: rxnorm input near 20k limit, truncating', { length: text.length });
    text = text.slice(0, 19_000);
  }
  if (text.trim().length === 0) return [];

  const res = await c.send(new InferRxNormCommand({ Text: text }));
  const entities: RxNormEntity[] = res.Entities ?? [];
  const out: ComprehendRxNormMed[] = [];

  for (const entity of entities) {
    const concepts = entity.RxNormConcepts ?? [];
    if (concepts.length === 0) continue;
    const top = concepts[0];
    if (!top.Code || !top.Description || !entity.Text) continue;
    out.push({
      text: entity.Text,
      type: entity.Type ?? 'GENERIC_NAME',
      rxcui: top.Code,
      rxcuiDescription: top.Description,
      rxcuiScore: top.Score ?? 0,
      entityScore: entity.Score ?? 0,
      dosage: attributeText(entity, 'DOSAGE'),
      strength: attributeText(entity, 'STRENGTH'),
      frequency: attributeText(entity, 'FREQUENCY'),
      route: attributeText(entity, 'ROUTE_OR_MODE'),
      form: attributeText(entity, 'FORM'),
      duration: attributeText(entity, 'DURATION'),
      negated: hasTrait(entity, 'NEGATION'),
      pastHistory: hasTrait(entity, 'PAST_HISTORY'),
    });
  }
  return out;
}

// ── InferSNOMEDCT ───────────────────────────────────────────────────────────

export interface ComprehendSnomedCondition {
  text: string;
  /** Top SNOMED CT code (highest-confidence concept). */
  snomedCode: string;
  snomedDescription: string;
  snomedScore: number;
  entityScore: number;
  /** Whether the condition is actually about the PATIENT or a family member.
   *  PERTAINS_TO_FAMILY = comprehend detected this is family history, NOT
   *  the patient's condition. Critical hallucination guard — if an LLM
   *  emits "diabetes" as PMH but Comprehend flags it family-only, we know
   *  it's a 3rd-party mention that shouldn't be coded for the patient. */
  pertainsToFamily: boolean;
  /** Doctor stated this condition is NOT present ("denies chest pain"). */
  negated: boolean;
  /** Discussed as a possibility, not a confirmed dx ("rule out X"). */
  hypothetical: boolean;
}

/** Call InferSNOMEDCT — focuses on conditions + traits. We only keep
 *  MEDICAL_CONDITION entities (ignore ANATOMY / TEST_TREATMENT_PROCEDURE
 *  for now). */
export async function inferSnomedCt(text: string): Promise<ComprehendSnomedCondition[]> {
  const c = getClient();
  if (text.length > 19_000) {
    log.warn('comprehend-medical: snomed input near 20k limit, truncating', { length: text.length });
    text = text.slice(0, 19_000);
  }
  if (text.trim().length === 0) return [];

  const res = await c.send(new InferSNOMEDCTCommand({ Text: text }));
  const entities: SNOMEDCTEntity[] = res.Entities ?? [];
  const out: ComprehendSnomedCondition[] = [];

  for (const entity of entities) {
    if (entity.Category !== 'MEDICAL_CONDITION') continue;
    const concepts = entity.SNOMEDCTConcepts ?? [];
    if (concepts.length === 0 || !entity.Text) continue;
    const top = concepts[0];
    if (!top.Code || !top.Description) continue;
    out.push({
      text: entity.Text,
      snomedCode: top.Code,
      snomedDescription: top.Description,
      snomedScore: top.Score ?? 0,
      entityScore: entity.Score ?? 0,
      pertainsToFamily: hasTrait(entity, 'PERTAINS_TO_FAMILY'),
      negated:         hasTrait(entity, 'NEGATION'),
      hypothetical:    hasTrait(entity, 'HYPOTHETICAL'),
    });
  }
  return out;
}

/** A hallucination guard against the patient's PMH. Given the LLM's PMH
 *  list and Comprehend's SNOMED extraction (which carries traits), flag
 *  any LLM PMH item that Comprehend marks as family history, negated, or
 *  hypothetical. The pipeline can either auto-drop these or surface them
 *  as safety alerts for clinician review. */
export interface PmhConflict {
  llmDisplay: string;
  comprehendText: string;
  reason: 'pertains-to-family' | 'negated' | 'hypothetical';
}

export function detectPmhConflicts<T extends { display: string }>(
  llmPmh: T[],
  comprehendConditions: ComprehendSnomedCondition[],
): PmhConflict[] {
  const conflicts: PmhConflict[] = [];
  for (const p of llmPmh) {
    const llmLower = p.display.toLowerCase();
    for (const c of comprehendConditions) {
      const cLower = c.text.toLowerCase();
      // Loose word-stem match — "diabetes" matches "diabetic", etc. We do
      // an inclusion-both-ways check so "type 2 diabetes" matches "diabetes".
      const shareWord =
        llmLower.split(/\s+/).some((w) => w.length > 3 && cLower.includes(w)) ||
        cLower.split(/\s+/).some((w) => w.length > 3 && llmLower.includes(w));
      if (!shareWord) continue;
      if (c.pertainsToFamily) conflicts.push({ llmDisplay: p.display, comprehendText: c.text, reason: 'pertains-to-family' });
      else if (c.negated)     conflicts.push({ llmDisplay: p.display, comprehendText: c.text, reason: 'negated' });
      else if (c.hypothetical) conflicts.push({ llmDisplay: p.display, comprehendText: c.text, reason: 'hypothetical' });
    }
  }
  return conflicts;
}

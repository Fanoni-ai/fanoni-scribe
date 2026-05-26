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

/** When an entity has DIRECTION or QUALITY attributes (left/right/acute/
 *  chronic/etc.), the LATERALIZED or ACUITY-SPECIFIC code in the candidate
 *  list is clinically correct even if it scores lower than the unspecified
 *  top-1. Example from live AWS:
 *    entity: "left flank pain" with DIRECTION="left"
 *    top-1:   R10.9   "Unspecified abdominal pain"      score 0.35  ← top by score
 *    rank-5:  R10.A2  "Flank pain, left side"           score 0.08  ← clinically right
 *  Without this boost, the augmenter would use R10.9 (laterality lost).
 *  With this boost, R10.A2 wins because its display matches DIRECTION="left"
 *  AND "flank" from the entity text. */
export function preferAttributeMatchedCode(
  entity: ICD10CMEntity,
  concepts: NonNullable<ICD10CMEntity['ICD10CMConcepts']>,
): NonNullable<ICD10CMEntity['ICD10CMConcepts']>[number] {
  const top = concepts[0];
  const attrs = entity.Attributes ?? [];
  const direction = attrs.find((a) => a.Type === 'DIRECTION')?.Text?.toLowerCase();
  const quality = attrs.find((a) => a.Type === 'QUALITY')?.Text?.toLowerCase();
  // Bail when no relevant attributes — top-1 is fine.
  if (!direction && !quality) return top;

  // Search the FULL candidate list for a code whose display matches BOTH
  // the entity text stem AND the attribute. Direction is the strongest
  // signal — laterality matters most for billing accuracy.
  const entityTextLower = (entity.Text ?? '').toLowerCase();
  const entityWords = entityTextLower.split(/\s+/).filter((w) => w.length > 3);

  // Rank by word-overlap quality, not "first match wins" — for
  // "left flank pain" we want R10.A2 (Flank pain, left side — overlap=2)
  // to beat R10.32 (Left lower quadrant pain — overlap=1 just "pain").
  function bestByOverlap(must: string): NonNullable<ICD10CMEntity['ICD10CMConcepts']>[number] | undefined {
    let best: typeof concepts[number] | undefined;
    let bestOverlap = 0;
    for (const c of concepts) {
      const display = (c.Description ?? '').toLowerCase();
      if (!display.includes(must)) continue;
      const overlap = entityWords.filter((w) => display.includes(w)).length;
      if (overlap > bestOverlap) { best = c; bestOverlap = overlap; }
    }
    return bestOverlap > 0 ? best : undefined;
  }

  if (direction) {
    const m = bestByOverlap(direction);
    if (m) return m;
  }
  // Acuity-specific code (acute/chronic) — same idea, weaker signal so only
  // apply when QUALITY is one of these clinically-binding acuity terms.
  if (quality && /\b(acute|chronic|subacute|recurrent)\b/.test(quality)) {
    const m = bestByOverlap(quality);
    if (m) return m;
  }
  return top;
}

/** Call InferICD10CM and flatten its entities[]→ICD10CMConcepts[][] tree
 *  into a single ranked list. The API returns multiple candidate concepts
 *  per entity; we pick the BEST clinical match via preferAttributeMatchedCode
 *  (top-1 unless an attribute-boost beats it). */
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
    // Pick the best match via attribute-aware boost. Falls back to top-1.
    const top = preferAttributeMatchedCode(entity, concepts);
    if (!top.Code || !top.Description) continue;
    // When the boost picked a non-top-1, use the entity's own confidence
    // score (Comprehend's confidence in the entity itself) as a proxy
    // rather than the low concept-level score — the attribute match IS
    // the signal that this is the right code, not the concept score.
    const isBoosted = top !== concepts[0];
    out.push({
      code: top.Code,
      display: top.Description,
      score: isBoosted ? Math.max(top.Score ?? 0, entity.Score ?? 0) : (top.Score ?? 0),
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
 *  Medical codes. Does NOT remove LLM codes; tags LLM codes that BOTH
 *  vendors agreed on with `source: 'llm+aws-comprehend-medical'` (highest
 *  confidence signal). Adds Comprehend-only codes with
 *  `source: 'aws-comprehend-medical'`.
 *
 *  CRITICAL: when `negatedTexts` is supplied (derived from SNOMED's NEGATION
 *  trait), Comprehend ICD-10 additions whose evidence matches a negated text
 *  are DROPPED. This prevents the InferICD10CM API's known limitation of
 *  emitting codes for symptom mentions regardless of context ("denies chest
 *  pain" still yields R07 unless we filter). Caught live in the Anna Park
 *  trap case where Comprehend added R00.2 / R06.02 for denied symptoms. */
export function augmentWithComprehend<T extends { code: string; display: string; confidence?: string; rationale?: string; source?: string }>(
  llmCodes: T[],
  comprehendCodes: ComprehendIcd10Suggestion[],
  minScore: number,
  negatedTexts: string[] = [],
): AugmentResult<T> & { droppedAsNegated: string[] } {
  const llmSet = new Set(llmCodes.map((c) => c.code));
  const passingComprehend = comprehendCodes.filter((c) => c.score >= minScore);
  const comprehendSet = new Set(passingComprehend.map((c) => c.code));
  const comprehendByCode = new Map(passingComprehend.map((c) => [c.code, c]));
  // Pre-lowercase for cheap loose-match — InferICD10CM evidence text vs
  // InferSNOMEDCT entity text. Both come from the same source string so a
  // simple substring containment is sufficient.
  const negatedLower = negatedTexts.map((t) => t.toLowerCase());
  const isNegated = (evidence: string): boolean => {
    const e = evidence.toLowerCase();
    return negatedLower.some((n) => e.includes(n) || n.includes(e));
  };

  const agreed: string[] = [];
  const onlyLlm: string[] = [];
  const onlyComprehend: string[] = [];
  const droppedAsNegated: string[] = [];
  // Tag LLM codes with source = 'llm' or 'llm+aws-comprehend-medical'
  // when both vendors agreed. Keep original LLM rationale.
  const taggedLlm: T[] = llmCodes.map((c) => {
    if (comprehendSet.has(c.code)) {
      agreed.push(c.code);
      const cm = comprehendByCode.get(c.code)!;
      return { ...c, source: 'llm+aws-comprehend-medical', awsScore: cm.score } as T;
    }
    onlyLlm.push(c.code);
    return { ...c, source: 'llm' } as T;
  });
  // Comprehend codes the LLM didn't return (must clear minScore + not be negated).
  const additions: T[] = [];
  for (const s of passingComprehend) {
    if (llmSet.has(s.code)) continue;
    if (isNegated(s.evidence)) {
      droppedAsNegated.push(`${s.code} (evidence "${s.evidence}" matches SNOMED NEGATION)`);
      continue;
    }
    onlyComprehend.push(s.code);
    additions.push({
      code: s.code,
      display: s.display,
      confidence: s.score >= 0.9 ? 'high' : s.score >= 0.75 ? 'medium' : 'low',
      rationale: `AWS Comprehend Medical InferICD10CM linked "${s.evidence}" (score ${s.score.toFixed(2)}).`,
      source: 'aws-comprehend-medical',
    } as T);
  }
  return {
    merged: [...taggedLlm, ...additions],
    agreed,
    onlyLlm,
    onlyComprehend,
    droppedAsNegated,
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

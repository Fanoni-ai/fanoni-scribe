/* MedLM — Google's managed, clinically-tuned medical LLM on Vertex AI.
 *
 * Why this exists:
 *   The default pipeline uses general-purpose Gemini 2.5 (Pro for transcribe
 *   + extract, Flash for ICD-10). Gemini is great, but it's NOT trained
 *   specifically on clinical data. MedLM is a PaLM-based model with the same
 *   BAA + Vertex AI surface, fine-tuned for medical Q&A, summarization, and
 *   code mapping. Published benchmarks show stronger clinical-correctness
 *   for coding + structured extraction at similar latency.
 *
 * Why a custom REST client (not the @google/genai SDK):
 *   MedLM is on the *legacy PaLM API* (`:predict`), not the Gemini
 *   `generateContent` API. The @google/genai SDK doesn't speak it. Rather
 *   than pull in @google-cloud/aiplatform (5MB+, separate auth wiring), we
 *   reuse the GoogleAuth class from google-auth-library (already a
 *   transitive dep of @google/genai) to get an access token, then call the
 *   REST endpoint directly. Stable, BAA-covered, ~200 lines.
 *
 * Gated access:
 *   MedLM access must be enabled on the GCP project in the Vertex AI Model
 *   Garden (one-time grant). Until granted, calls return 403. The pipeline
 *   catches MedlmAccessDeniedError and falls back to Gemini so deploys
 *   don't break before the grant lands.
 */
import { GoogleAuth } from 'google-auth-library';
import { env } from '../env.js';
import { log } from '../log.js';
import type { ClinicalExtract, TranscriptUtterance, PatientContext, Icd10ReasoningOutput } from './gemini.js';
import { augmentCptFromDocumentedText, normalizeIcd10FromDocumentedText } from './gemini.js';

export class MedlmNotConfiguredError extends Error {
  constructor() {
    super('MedLM requires GOOGLE_GENAI_VERTEX=true + GOOGLE_CLOUD_PROJECT');
    this.name = 'MedlmNotConfiguredError';
  }
}

/** 403 from Vertex — usually means MedLM access has not been granted on the
 *  project. The pipeline catches this and falls back to Gemini. */
export class MedlmAccessDeniedError extends Error {
  constructor(public projectId: string, public underlying: string) {
    super(`MedLM access denied for project '${projectId}' — request access in Vertex AI Model Garden. Underlying: ${underlying}`);
    this.name = 'MedlmAccessDeniedError';
  }
}

let auth: GoogleAuth | null = null;
function getAuth(): GoogleAuth {
  if (auth) return auth;
  auth = new GoogleAuth({ scopes: ['https://www.googleapis.com/auth/cloud-platform'] });
  return auth;
}

/** Single Vertex AI predict call. Returns the model's raw text output. */
async function predict(prompt: string, opts: {
  temperature?: number;
  maxOutputTokens?: number;
}): Promise<string> {
  if (!env.GOOGLE_GENAI_VERTEX) throw new MedlmNotConfiguredError();
  if (!env.GOOGLE_CLOUD_PROJECT) throw new MedlmNotConfiguredError();

  const url =
    `https://${env.GOOGLE_CLOUD_LOCATION}-aiplatform.googleapis.com/v1/projects/${env.GOOGLE_CLOUD_PROJECT}` +
    `/locations/${env.GOOGLE_CLOUD_LOCATION}/publishers/google/models/${env.MEDLM_MODEL}:predict`;

  const client = await getAuth().getClient();
  const tokenRes = await client.getAccessToken();
  if (!tokenRes.token) throw new Error('Failed to obtain GCP access token');

  // MedLM uses the legacy PaLM "predict" surface. instances[].content is the
  // prompt; parameters control sampling. Returns predictions[].content.
  const body = {
    instances: [{ content: prompt }],
    parameters: {
      temperature: opts.temperature ?? 0.1,
      maxOutputTokens: opts.maxOutputTokens ?? 2048,
      topP: 0.95,
      topK: 40,
    },
  };

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${tokenRes.token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const text = await res.text();
    if (res.status === 403 || res.status === 404) {
      throw new MedlmAccessDeniedError(env.GOOGLE_CLOUD_PROJECT, `HTTP ${res.status}: ${text.slice(0, 240)}`);
    }
    throw new Error(`MedLM predict failed (${res.status}): ${text.slice(0, 240)}`);
  }
  const payload = await res.json() as { predictions?: { content?: string }[] };
  const out = payload.predictions?.[0]?.content;
  if (!out) throw new Error('MedLM returned empty predictions[0].content');
  return out;
}

/** Strip ```json fences and trim. PaLM-style models often wrap JSON in
 *  markdown despite instructions; this is tolerant of both. */
function parseLooseJson<T>(text: string): T {
  // Try direct parse first
  try { return JSON.parse(text) as T; } catch { /* fall through */ }
  // Strip ```json … ``` or ``` … ```
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)\s*```/);
  if (fenced) {
    try { return JSON.parse(fenced[1]) as T; } catch { /* fall through */ }
  }
  // Last resort: find the outermost { … } block
  const first = text.indexOf('{');
  const last = text.lastIndexOf('}');
  if (first >= 0 && last > first) {
    try { return JSON.parse(text.slice(first, last + 1)) as T; } catch { /* fall through */ }
  }
  throw new Error(`MedLM returned unparseable JSON. Sample: ${text.slice(0, 240)}`);
}

// ── Step 2 — extract structured clinical data ──────────────────────────────

const EXTRACT_SYSTEM = `You are MedLM, a clinical information extractor. Read the doctor-patient
transcript below and emit a JSON object with EXACTLY these keys:

  chiefComplaint, hpi, hpiSources,
  pmh[], medications[], allergies[], familyHistory[],
  socialHistory, ros, physicalExam,
  assessmentPlan{assessment, assessmentSources, plan, planSources},
  vitals[]

Hard rules:
 - Include ONLY information explicitly stated in the transcript.
 - Never invent vitals, exam findings, meds, allergies, or codes.
 - If a section was not discussed, return "" or [] or {}.
 - Every structured item should carry a "sources" field — an array of 0-based
   transcript utterance indices that ground the claim. For hpi use
   hpiSources. For assessment[]/plan[] use parallel arrays
   assessmentSources/planSources.
 - Hallucinations are worse than omissions. If you cannot support a claim
   with a transcript utterance, OMIT IT.

Return JSON only, no markdown, no commentary.`;

export async function extractClinical(
  transcript: TranscriptUtterance[],
  ctx: PatientContext = {},
): Promise<ClinicalExtract> {
  const ctxLine = [
    ctx.age ? `${ctx.age}${ctx.sex ?? ''}` : null,
    ctx.knownProblems?.length ? `known problems: ${ctx.knownProblems.join(', ')}` : null,
    ctx.knownMeds?.length ? `chronic meds: ${ctx.knownMeds.join(', ')}` : null,
    ctx.knownAllergies?.length ? `allergies: ${ctx.knownAllergies.join(', ')}` : null,
    ctx.reasonForVisit ? `reason: ${ctx.reasonForVisit}` : null,
  ].filter(Boolean).join(' · ');

  const transcriptText = transcript
    .map((u, i) => `[${i}] ${u.speaker}: ${u.text}`)
    .join('\n');

  const prompt = [
    EXTRACT_SYSTEM,
    '',
    `Patient context: ${ctxLine || '(not provided)'}`,
    '',
    '--- TRANSCRIPT (each line prefixed with [index]) ---',
    transcriptText,
    '',
    'Now emit the JSON object. JSON only.',
  ].join('\n');

  const raw = await predict(prompt, { temperature: 0.1, maxOutputTokens: 8192 });
  return parseLooseJson<ClinicalExtract>(raw);
}

// ── Step 3 — ICD-10 + E/M ───────────────────────────────────────────────────

const ICD10_SYSTEM = `You are MedLM, an expert medical coder. Read the HPI + Assessment + Plan
below and emit a JSON object with EXACTLY these keys:

  icd10:        up to 5 codes ranked by clinical relevance. Each:
                  {code, display, confidence: "high"|"medium"|"low", rationale}
                Codes must match ^[A-Z][0-9]{2}(\\.[0-9A-Z]{1,4})?$ and be
                USA ICD-10-CM (not WHO ICD-10). The display text must
                describe the exact emitted code.
  cpt:          up to 8 procedure / order CPTs documented in the visit.
                Each: {code, display, modifier?, rationale}
                Code ONLY procedures actually mentioned in the HPI,
                Assessment, Plan, or Full Transcript as ordered or done
                in-visit. Use official CPT 2025. Format:
                  ^[0-9]{4}[0-9FT]$
                For IV push drugs, use 96374 for the first IV push and
                96375 for each additional sequential IV push; do not
                duplicate 96374 for distinct IV push medications.
                DO NOT include the E/M visit code here. Omit empty array
                if nothing was ordered.
  em:           one of 99202..99205 (new patient), 99212..99215
                (established), or 99281..99285 (emergency department).
  emRationale:  one-sentence justification for the E/M level.

Hard rules:
 - Only suggest a code if the note documents the underlying finding.
 - Never include a code unsupported by the note text.
 - The display text must describe the emitted code, not a nearby clinical
   concept. Example: R06.1 is stridor; R06.2 is wheezing. If the note says
   stridor, emit R06.1 with display "Stridor", NOT R06.2.
 - SPECIFICITY DISCIPLINE: for the code you ARE emitting, do not invent
   4th/5th/6th character detail the note doesn't document. E.g.
   "MDD severe" → F33.2 (NOT F33.41/F33.42 which require remission to be
   explicitly stated). But still include all clinically-supported
   secondary diagnoses — this rule is about NOT inventing sub-categories
   of one code, NOT about pruning the list.
 - Be conservative on E/M; under-bill rather than over-bill.
 - Suicidal ideation (R45.851), homicidal ideation (R45.850), and
   self-harm behaviors should be coded SEPARATELY as secondary dx
   IN ADDITION to the underlying psych dx (F32.x/F33.x). Required for
   risk stratification + billing.

 - IN-VISIT INTERVENTIONS MUST BE CODED. Phrases like "Already gave",
   "Administered", "Performed", "Treated with", "treated in the ED with"
   describe procedures done DURING the visit — they MUST appear in cpt[].
   The Plan often only covers discharge/follow-up; performed procedures
   often live in the HPI or Assessment narrative. Look in all inputs.
   Example: "treated in the ED with intramuscular epinephrine, IV
   diphenhydramine, IV methylprednisolone, nebulized albuterol, and an
   IV normal saline bolus" MUST produce CPTs 96372, 96374, 96375, 94640,
   and 96360.

 - MUST CODE 96127 whenever the note mentions a numeric score from ANY
   validated behavioral-health screener (PHQ-9, GAD-7, C-SSRS, AUDIT-C,
   PHQ-2, EPDS, MDQ, etc). The score itself proves administration.
   Trigger phrases: "PHQ-9 scored 22", "GAD-7 was 15", "C-SSRS positive".

Return JSON only, no markdown.`;

export async function suggestIcd10(input: {
  hpi: string;
  assessment: string[];
  plan: string[];
  patientAge?: number | null;
  patientSex?: string | null;
  isEstablished: boolean;
  transcript?: { speaker: string; text: string }[];
}): Promise<Icd10ReasoningOutput> {
  const transcriptBlock = input.transcript?.length
    ? '\n## Full Transcript (use to find IN-VISIT procedures the Plan may omit)\n' +
      input.transcript.map((u, i) => `[${i}] ${u.speaker}: ${u.text}`).join('\n') + '\n'
    : '';

  const prompt = [
    ICD10_SYSTEM,
    '',
    `Patient: ${input.patientAge ?? '?'}${input.patientSex ?? '?'} (${input.isEstablished ? 'established' : 'new'} patient)`,
    '',
    '## HPI',
    input.hpi || '(none)',
    '',
    '## Assessment',
    input.assessment.map((a, i) => `${i + 1}. ${a}`).join('\n') || '(none)',
    '',
    '## Plan',
    input.plan.map((p, i) => `${i + 1}. ${p}`).join('\n') || '(none)',
    transcriptBlock,
    'Return the JSON object now.',
  ].join('\n');

  // 4096 matches gemini.suggestIcd10 — covers up to 5 ICD-10 + 8 CPT codes
  // with full rationales before the JSON truncates mid-string.
  // temperature=0 for coding determinism (variance hurts coding consistency).
  const raw = await predict(prompt, { temperature: 0, maxOutputTokens: 4096 });
  const parsed = parseLooseJson<Icd10ReasoningOutput>(raw);
  // Defensive normalize — MedLM occasionally returns confidence in different case.
  parsed.icd10 = (parsed.icd10 ?? []).map((c) => ({
    ...c,
    confidence: (c.confidence?.toString().toLowerCase() as 'high'|'medium'|'low') ?? 'medium',
  }));
  parsed.icd10 = normalizeIcd10FromDocumentedText(input, parsed.icd10);
  // Filter malformed CPTs.
  const CPT_RE = /^[0-9]{4}[0-9FT]$/;
  parsed.cpt = (parsed.cpt ?? []).filter((c) => c?.code && CPT_RE.test(c.code));
  parsed.cpt = augmentCptFromDocumentedText(input, parsed.cpt);
  return parsed;
}

/** Health endpoint helper — returns whether MedLM is *configured* (env vars
 *  present), NOT whether the project has access. The first real call reveals
 *  that. */
export function isConfigured(): boolean {
  return Boolean(env.GOOGLE_GENAI_VERTEX && env.GOOGLE_CLOUD_PROJECT);
}

/** Best-effort sanity probe — emits a 1-token completion to verify access.
 *  Used by /api/health when MED_PROVIDER=medlm so misconfiguration shows up
 *  before any visit is processed. */
export async function probe(): Promise<{ ok: true } | { ok: false; reason: string }> {
  try {
    await predict('Reply with just "ok".', { temperature: 0, maxOutputTokens: 4 });
    return { ok: true };
  } catch (err) {
    if (err instanceof MedlmAccessDeniedError) {
      return { ok: false, reason: `access-denied: ${err.message}` };
    }
    if (err instanceof MedlmNotConfiguredError) {
      return { ok: false, reason: 'not-configured' };
    }
    return { ok: false, reason: (err as Error).message };
  }
}

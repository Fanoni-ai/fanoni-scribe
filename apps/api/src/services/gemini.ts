/* Google Gemini — steps 1, 2, and 3 of the ambient-scribe pipeline.
 *
 *   Step 1 — transcribe(audio, mime) → speaker-labeled transcript only.
 *   Step 2 — extractClinical(transcript) → structured clinical JSON
 *            (chief complaint, HPI, PMH, meds, allergies, family hx, social
 *             hx, ROS, exam, A&P).
 *   Step 3 — suggestIcd10(hpi, assessment, plan) → ICD-10 + E/M.
 *            Uses Gemini Flash (10× cheaper than Pro, fast structured JSON).
 *
 * Step 3 can also be served by Claude via services/anthropic.ts — set
 * ICD10_PROVIDER=claude to switch. Default is Gemini so production needs
 * only one LLM provider + one BAA (Vertex AI).
 *
 * Connection mode is driven by env:
 *   - GOOGLE_GENAI_VERTEX=true → Vertex AI on Google Cloud (BAA-eligible).
 *     Uses Application Default Credentials, GOOGLE_CLOUD_PROJECT,
 *     GOOGLE_CLOUD_LOCATION.
 *   - Otherwise → public generativelanguage.googleapis.com via API key
 *     (NOT BAA-eligible — dev only).
 */
import { GoogleGenAI, Type } from '@google/genai';
import { env } from '../env.js';
import { log } from '../log.js';

export interface TranscriptUtterance {
  speaker: 'DOCTOR' | 'PATIENT' | string;
  text: string;
  startMs?: number;
  endMs?: number;
}

export interface FamilyMember {
  relation: string;
  condition: string;
  ageAtOnset?: string;
  status?: 'alive' | 'deceased' | 'unknown';
}

export interface Medication {
  name: string;
  dose?: string;
  route?: string;
  frequency?: string;
  startedAt?: string;
}

export interface Allergy {
  substance: string;
  reaction?: string;
  severity?: 'mild' | 'moderate' | 'severe';
}

export interface ClinicalCondition {
  display: string;
  snomedCt?: string;
  status?: 'active' | 'resolved' | 'inactive';
  onset?: string;
}

export interface SocialHistory {
  tobacco?: string;
  alcohol?: string;
  drugs?: string;
  occupation?: string;
  livingSituation?: string;
  exercise?: string;
}

/* Every structured item Gemini emits carries a `sources` array: the 0-based
 * indices of the transcript utterances that support the claim. The UI renders
 * these as clickable superscripts on each line of the SOAP so providers can
 * jump from any sentence back to the spoken statement that produced it.
 * Empty sources = unverified claim (rendered with a red flag). */
type SourceIdx = number;

export interface FamilyMemberWithSources    extends FamilyMember     { sources?: SourceIdx[] }
export interface MedicationWithSources       extends Medication       { sources?: SourceIdx[] }
export interface AllergyWithSources          extends Allergy          { sources?: SourceIdx[] }
export interface ClinicalConditionWithSources extends ClinicalCondition { sources?: SourceIdx[] }

export interface ClinicalExtract {
  chiefComplaint: string;
  hpi: string;
  /** indices of transcript utterances that support the HPI narrative. */
  hpiSources?: SourceIdx[];
  pmh: ClinicalConditionWithSources[];
  medications: MedicationWithSources[];
  allergies: AllergyWithSources[];
  familyHistory: FamilyMemberWithSources[];
  socialHistory: SocialHistory;
  ros: Record<string, string>;
  physicalExam: Record<string, string>;
  assessmentPlan: {
    assessment: string[];
    /** Per-assessment-item: parallel arrays indexed against assessment[]. */
    assessmentSources?: SourceIdx[][];
    plan: string[];
    /** Per-plan-item: parallel arrays indexed against plan[]. */
    planSources?: SourceIdx[][];
  };
  vitals: ({
    code: string;
    display: string;
    value: number | string;
    unit?: string;
    sources?: SourceIdx[];
  })[];
}

export class NotConfiguredError extends Error {
  constructor() {
    super('Gemini not configured — set GOOGLE_AI_API_KEY (dev) or GOOGLE_GENAI_VERTEX=true + GOOGLE_CLOUD_PROJECT (prod)');
    this.name = 'NotConfiguredError';
  }
}

let client: GoogleGenAI | null = null;

function getClient(): GoogleGenAI {
  if (client) return client;

  if (env.GOOGLE_GENAI_VERTEX) {
    if (!env.GOOGLE_CLOUD_PROJECT) {
      throw new Error('GOOGLE_GENAI_VERTEX=true requires GOOGLE_CLOUD_PROJECT');
    }
    // ADC-based auth — picked up from GOOGLE_APPLICATION_CREDENTIALS or
    // the workload identity of the host.
    client = new GoogleGenAI({
      vertexai: true,
      project:  env.GOOGLE_CLOUD_PROJECT,
      location: env.GOOGLE_CLOUD_LOCATION,
    });
    log.info('gemini: vertex ai mode', { project: env.GOOGLE_CLOUD_PROJECT, location: env.GOOGLE_CLOUD_LOCATION });
    return client;
  }

  if (!env.GOOGLE_AI_API_KEY) throw new NotConfiguredError();
  client = new GoogleGenAI({ apiKey: env.GOOGLE_AI_API_KEY });
  return client;
}

// ────────────────────────────────────────────────────────────────────────────
// Step 1 — Transcribe audio
// ────────────────────────────────────────────────────────────────────────────

const TRANSCRIBE_SYSTEM = `You are a medical transcriptionist. You receive an audio recording of a
doctor–patient encounter.

Produce a JSON object with a single field: transcript[].
Each utterance has:
  speaker:  "DOCTOR" or "PATIENT"
  text:     verbatim speech, lightly punctuated for readability
  startMs:  start time in ms (integer)
  endMs:    end time in ms (integer)

Rules:
 - Transcribe ONLY what was said. Do not summarize.
 - Diarize accurately. The first voice greeting the patient is the DOCTOR.
 - If a non-medical person speaks (e.g. family), still label them PATIENT.
 - Use "[inaudible]" inside text when you cannot make out a word.
 - Do not editorialize. Do not paraphrase. Do not omit hesitations like "um".

Output JSON only.`;

const transcribeSchema = {
  type: Type.OBJECT,
  required: ['transcript'],
  properties: {
    transcript: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        required: ['speaker', 'text', 'startMs', 'endMs'],
        properties: {
          speaker: { type: Type.STRING, enum: ['DOCTOR', 'PATIENT'] },
          text:    { type: Type.STRING },
          startMs: { type: Type.INTEGER },
          endMs:   { type: Type.INTEGER },
        },
      },
    },
  },
};

export async function transcribe(audio: Buffer, mime: string): Promise<TranscriptUtterance[]> {
  const c = getClient();
  const res = await c.models.generateContent({
    model: env.GEMINI_PRO_MODEL,
    contents: [{
      role: 'user',
      parts: [
        { inlineData: { mimeType: mime, data: audio.toString('base64') } },
        { text: 'Transcribe the recording. Output JSON only.' },
      ],
    }],
    config: {
      systemInstruction: TRANSCRIBE_SYSTEM,
      responseMimeType: 'application/json',
      responseSchema: transcribeSchema,
      temperature: 0.1,
      maxOutputTokens: 8192,
    },
  });

  const text = res.text;
  if (!text) throw new Error('Gemini returned no text for transcript');

  try {
    const parsed = JSON.parse(text) as { transcript: TranscriptUtterance[] };
    return parsed.transcript ?? [];
  } catch (err) {
    log.error('gemini transcribe JSON parse failed', { err: (err as Error).message, sample: text.slice(0, 240) });
    throw new Error('Gemini returned invalid JSON for transcript');
  }
}

// ────────────────────────────────────────────────────────────────────────────
// Step 2 — Extract structured clinical data from the transcript
// ────────────────────────────────────────────────────────────────────────────

const EXTRACT_SYSTEM = `You are a clinical information-extraction assistant. You receive a
speaker-labeled transcript of a doctor–patient encounter PLUS short context
about the patient.

Produce a JSON object conforming to the response schema:

  chiefComplaint        string
  hpi                   string — History of Present Illness, narrative form
  pmh[]                 Past Medical History: existing chronic conditions
  medications[]         CURRENT medications mentioned in the conversation
                        (name, dose, route, frequency where stated)
  allergies[]           known allergies + reactions
  familyHistory[]       relation + condition (+ ageAtOnset where stated)
  socialHistory         tobacco, alcohol, drugs, occupation, livingSituation, exercise
  ros                   Review of Systems: { system: finding string }
  physicalExam          { system: finding string }
  assessmentPlan        { assessment: [], plan: [] }
  vitals[]              code + display + value + unit (BP, HR, RR, SpO2, Temp)

Hard rules:
 • Include ONLY information explicitly stated or demonstrated in the audio.
 • Never invent vitals, exam findings, medications, allergies, or codes.
 • If a section was not discussed, return "" or [] or {}.
 • Be conservative on PMH — only conditions confirmed during the visit or
   stated as established history.
 • The chief complaint is what the patient says they came in for, in plain
   patient language. The HPI is the structured clinical narrative.

CITATIONS — REQUIRED:
Every structured item you emit MUST carry a "sources" field: a list of
0-based utterance indices in the transcript that support the claim. The
transcript is numbered starting from 0 (the first utterance is index 0).

For NARRATIVE fields (hpi), use hpiSources: indices of utterances that
support the narrative.

For LIST fields (assessment[], plan[]), use parallel arrays indexed against
the list:
  assessment:        ["Tension headache", "Dehydration"]
  assessmentSources: [[11, 14],          [3, 5]]
The first sources entry corresponds to the first assessment item, etc.

For OBJECT-IN-ARRAY fields (pmh, medications, allergies, familyHistory,
vitals), put a "sources" field directly inside each object:
  medications: [{ name: "Metformin", dose: "1000 mg", sources: [4] }]

If you cannot find supporting utterances for a claim, OMIT THE ITEM rather
than emit it with empty sources. Hallucinations are worse than omissions.

Output JSON only.`;

// Reused schema fragment: "sources" is an array of integer transcript
// utterance indices that ground a claim. Always optional — empty array
// (or missing) means "no transcript anchor".
const sourcesSchema = { type: Type.ARRAY, items: { type: Type.INTEGER } };

const extractSchema = {
  type: Type.OBJECT,
  required: ['chiefComplaint', 'hpi', 'pmh', 'medications', 'allergies', 'familyHistory', 'socialHistory', 'ros', 'physicalExam', 'assessmentPlan', 'vitals'],
  properties: {
    chiefComplaint: { type: Type.STRING },
    hpi:            { type: Type.STRING },
    hpiSources:     sourcesSchema,
    pmh: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        required: ['display'],
        properties: {
          display: { type: Type.STRING },
          snomedCt: { type: Type.STRING },
          status:   { type: Type.STRING, enum: ['active', 'resolved', 'inactive'] },
          onset:    { type: Type.STRING },
          sources:  sourcesSchema,
        },
      },
    },
    medications: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        required: ['name'],
        properties: {
          name:      { type: Type.STRING },
          dose:      { type: Type.STRING },
          route:     { type: Type.STRING },
          frequency: { type: Type.STRING },
          startedAt: { type: Type.STRING },
          sources:   sourcesSchema,
        },
      },
    },
    allergies: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        required: ['substance'],
        properties: {
          substance: { type: Type.STRING },
          reaction:  { type: Type.STRING },
          severity:  { type: Type.STRING, enum: ['mild', 'moderate', 'severe'] },
          sources:   sourcesSchema,
        },
      },
    },
    familyHistory: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        required: ['relation', 'condition'],
        properties: {
          relation:   { type: Type.STRING },
          condition:  { type: Type.STRING },
          ageAtOnset: { type: Type.STRING },
          status:     { type: Type.STRING, enum: ['alive', 'deceased', 'unknown'] },
          sources:    sourcesSchema,
        },
      },
    },
    socialHistory: {
      type: Type.OBJECT,
      properties: {
        tobacco:          { type: Type.STRING },
        alcohol:          { type: Type.STRING },
        drugs:            { type: Type.STRING },
        occupation:       { type: Type.STRING },
        livingSituation:  { type: Type.STRING },
        exercise:         { type: Type.STRING },
      },
    },
    ros: {
      type: Type.OBJECT,
      properties: {},
      additionalProperties: { type: Type.STRING },
    },
    physicalExam: {
      type: Type.OBJECT,
      properties: {},
      additionalProperties: { type: Type.STRING },
    },
    assessmentPlan: {
      type: Type.OBJECT,
      required: ['assessment', 'plan'],
      properties: {
        assessment:        { type: Type.ARRAY, items: { type: Type.STRING } },
        assessmentSources: { type: Type.ARRAY, items: sourcesSchema },
        plan:              { type: Type.ARRAY, items: { type: Type.STRING } },
        planSources:       { type: Type.ARRAY, items: sourcesSchema },
      },
    },
    vitals: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        required: ['code', 'display', 'value'],
        properties: {
          code:    { type: Type.STRING },
          display: { type: Type.STRING },
          value:   { type: Type.STRING },
          unit:    { type: Type.STRING },
          sources: sourcesSchema,
        },
      },
    },
  },
};

export interface PatientContext {
  age?: number | null;
  sex?: string | null;
  knownProblems?: string[];
  knownMeds?: string[];
  knownAllergies?: string[];
  reasonForVisit?: string | null;
  /** Tenant's preferred documentation language. SOAP narrative fields render
   *  in this language; transcript always stays in the spoken language. */
  documentationLanguage?: 'en' | 'fr' | 'yo' | 'ha' | 'ig' | 'patient';
}

const LANGUAGE_NAMES: Record<string, string> = {
  en: 'English',
  fr: 'French',
  yo: 'Yoruba',
  ha: 'Hausa',
  ig: 'Igbo',
};

// ────────────────────────────────────────────────────────────────────────────
// Step 3 — ICD-10 + E/M reasoning (Gemini Flash)
// ────────────────────────────────────────────────────────────────────────────

export interface Icd10Suggestion {
  code: string;
  display: string;
  confidence: 'high' | 'medium' | 'low';
  rationale: string;
}

export interface Icd10ReasoningOutput {
  icd10: Icd10Suggestion[];
  em: '99202' | '99203' | '99204' | '99205' | '99212' | '99213' | '99214' | '99215' | string;
  emRationale: string;
}

const ICD10_SYSTEM = `You are an expert medical coder reasoning over a clinical note.

You receive:
  • HPI — patient's story
  • Assessment & Plan — clinician's reasoning
  • Patient demographics (age + sex)
  • Whether the patient is "new" or "established"

Produce JSON conforming to the response schema:

  icd10 — up to 5 codes, ranked by clinical relevance.
          Each: code (string), display (string), confidence (high|medium|low),
                rationale (which sentence in the note supports it).

  em    — one of 99202..99205 (new patient) or 99212..99215 (established),
          based on documented complexity + time.

  emRationale — one sentence justifying the E/M level.

Hard rules:
 • Suggest a code ONLY if the note documents the underlying finding.
 • Never include a code unsupported by note text.
 • ICD-10 codes must match ^[A-Z][0-9]{2}(\\.[0-9A-Z]{1,4})?$
 • Be conservative on E/M.

Return ONLY the JSON object. No commentary, no markdown.`;

const icd10Schema = {
  type: Type.OBJECT,
  required: ['icd10', 'em', 'emRationale'],
  properties: {
    icd10: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        required: ['code', 'display', 'confidence', 'rationale'],
        properties: {
          code: { type: Type.STRING },
          display: { type: Type.STRING },
          confidence: { type: Type.STRING, enum: ['high', 'medium', 'low'] },
          rationale: { type: Type.STRING },
        },
      },
    },
    em: {
      type: Type.STRING,
      enum: ['99202','99203','99204','99205','99212','99213','99214','99215'],
    },
    emRationale: { type: Type.STRING },
  },
};

export async function suggestIcd10(input: {
  hpi: string;
  assessment: string[];
  plan: string[];
  patientAge?: number | null;
  patientSex?: string | null;
  isEstablished: boolean;
}): Promise<Icd10ReasoningOutput> {
  const c = getClient();

  const userText = [
    `Patient: ${input.patientAge ?? '?'}${input.patientSex ?? '?'} (${input.isEstablished ? 'established' : 'new'} patient)`,
    '',
    '## HPI',
    input.hpi || '(none documented)',
    '',
    '## Assessment',
    input.assessment.map((a, i) => `${i + 1}. ${a}`).join('\n') || '(none documented)',
    '',
    '## Plan',
    input.plan.map((p, i) => `${i + 1}. ${p}`).join('\n') || '(none documented)',
    '',
    'Return the JSON now.',
  ].join('\n');

  const res = await c.models.generateContent({
    model: env.GEMINI_FLASH_MODEL,
    contents: [{ role: 'user', parts: [{ text: userText }] }],
    config: {
      systemInstruction: ICD10_SYSTEM,
      responseMimeType: 'application/json',
      responseSchema: icd10Schema,
      temperature: 0.1,
      maxOutputTokens: 2048,
    },
  });

  const text = res.text;
  if (!text) throw new Error('Gemini Flash returned no text for ICD-10');
  try {
    return JSON.parse(text) as Icd10ReasoningOutput;
  } catch (err) {
    log.error('gemini icd10 JSON parse failed', { err: (err as Error).message, sample: text.slice(0, 240) });
    throw new Error('Gemini Flash returned invalid JSON for ICD-10');
  }
}

// ────────────────────────────────────────────────────────────────────────────

export async function extractClinical(transcript: TranscriptUtterance[], ctx: PatientContext = {}): Promise<ClinicalExtract> {
  const c = getClient();

  const ctxLine = [
    ctx.age ? `${ctx.age}${ctx.sex ?? ''}` : null,
    ctx.knownProblems?.length ? `known problems: ${ctx.knownProblems.join(', ')}` : null,
    ctx.knownMeds?.length ? `chronic meds: ${ctx.knownMeds.join(', ')}` : null,
    ctx.knownAllergies?.length ? `documented allergies: ${ctx.knownAllergies.join(', ')}` : null,
    ctx.reasonForVisit ? `reason for visit: ${ctx.reasonForVisit}` : null,
  ].filter(Boolean).join(' · ');

  // Number each utterance so the model can cite back by index. The model's
  // `sources` arrays use the same 0-based indices we emit here.
  const transcriptText = transcript
    .map((u, i) => `[${i}] ${u.speaker}: ${u.text}`)
    .join('\n');

  // Render the language instruction. 'patient' means "match the spoken
  // language" — we let the model decide; default is English.
  const lang = ctx.documentationLanguage ?? 'en';
  const languageInstruction =
    lang === 'patient'
      ? 'Write the SOAP narrative fields (chiefComplaint, hpi, assessment, plan, pmh.display, medications.name, allergies.substance, etc.) in the dominant language of the transcript. Keep clinical terms in standard medical form for that language.'
      : `Write all SOAP narrative fields (chiefComplaint, hpi, assessment, plan, pmh.display, medications.name, allergies.substance, etc.) in ${LANGUAGE_NAMES[lang] ?? 'English'} regardless of the spoken language of the transcript. The patient may have spoken in a different language — translate the medical content into ${LANGUAGE_NAMES[lang] ?? 'English'} for the documentation.`;

  const res = await c.models.generateContent({
    model: env.GEMINI_PRO_MODEL,
    contents: [{
      role: 'user',
      parts: [
        { text: `Patient context: ${ctxLine || '(not provided)'}\n\nDOCUMENTATION LANGUAGE: ${languageInstruction}\n\n--- TRANSCRIPT (each line prefixed with [index]) ---\n${transcriptText}\n\nExtract the structured clinical data now. Every claim must cite its source utterance indices in a "sources" field. Output JSON only.` },
      ],
    }],
    config: {
      systemInstruction: EXTRACT_SYSTEM,
      responseMimeType: 'application/json',
      responseSchema: extractSchema,
      temperature: 0.1,
      maxOutputTokens: 8192,
    },
  });

  const text = res.text;
  if (!text) throw new Error('Gemini returned no text for structured extract');

  try {
    return JSON.parse(text) as ClinicalExtract;
  } catch (err) {
    log.error('gemini extract JSON parse failed', { err: (err as Error).message, sample: text.slice(0, 240) });
    throw new Error('Gemini returned invalid JSON for structured extract');
  }
}

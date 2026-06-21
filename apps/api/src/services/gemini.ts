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

/* Speaker roles a visit can have. DOCTOR/PATIENT are the historical defaults
 * (set whenever no participants list is provided). The rest unlock when the
 * pre-visit setup screen records additional participants. */
export type SpeakerRole =
  | 'DOCTOR'
  | 'PATIENT'
  | 'LEGAL_GUARDIAN'
  | 'INTERPRETER'
  | 'NURSE'
  | 'FAMILY_MEMBER'
  | 'OTHER_PROVIDER'
  | 'OTHER';

export const ALL_SPEAKER_ROLES: SpeakerRole[] = [
  'DOCTOR','PATIENT','LEGAL_GUARDIAN','INTERPRETER',
  'NURSE','FAMILY_MEMBER','OTHER_PROVIDER','OTHER',
];

export interface Participant {
  role: SpeakerRole;
  name?: string;          // for display + Gemini prompt context
  relationship?: string;  // for guardian/family ("father", "spouse")
  lang?: string;          // BCP-47 code (helpful for INTERPRETER)
}

export interface TranscriptUtterance {
  /** Speaker role/name. Free-form string so the model can return any of the
   *  roles in ALL_SPEAKER_ROLES or a fallback. */
  speaker: SpeakerRole | string;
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
    // GEMINI_LOCATION overrides for the model endpoint only: Gemini 3.x
    // is served exclusively from `global`, while the rest of the stack
    // (FHIR store, GCS, Cloud Run) stays in GOOGLE_CLOUD_LOCATION.
    const location = env.GEMINI_LOCATION || env.GOOGLE_CLOUD_LOCATION;
    client = new GoogleGenAI({
      vertexai: true,
      project:  env.GOOGLE_CLOUD_PROJECT,
      location,
    });
    log.info('gemini: vertex ai mode', { project: env.GOOGLE_CLOUD_PROJECT, location });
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
clinical encounter that may have ANY of these speaker roles present:

  DOCTOR           — the provider running the visit
  PATIENT          — the subject of the visit
  LEGAL_GUARDIAN   — parent/spouse with power of attorney; speaks on the
                     patient's behalf
  INTERPRETER      — language interpreter; their utterances are translations
  NURSE            — clinic staff present
  FAMILY_MEMBER    — family in the room who isn't the legal guardian
  OTHER_PROVIDER   — second physician, resident, specialist
  OTHER            — anyone else

The user message tells you which roles are present in THIS visit. If only
DOCTOR + PATIENT are listed, use only those two labels. If a guardian /
interpreter / nurse is declared, attribute their utterances to that role.

Produce a JSON object with a single field: transcript[].
Each utterance has:
  speaker:  one of the roles declared in the user message (uppercase, exact)
  text:     verbatim speech, lightly punctuated for readability
  startMs:  start time in ms (integer)
  endMs:    end time in ms (integer)

Rules:
 - Transcribe ONLY what was said. Do not summarize.
 - Diarize accurately. The first voice greeting the patient is the DOCTOR
   unless the participant list says otherwise.
 - A clinical visit has AT LEAST TWO speakers. NEVER attribute every utterance
   to a single speaker. The clinician (DOCTOR) asks questions, gives
   instructions, and summarizes; the PATIENT (or guardian) describes symptoms
   and answers. Alternate the speaker label as the conversation turns.
 - If unsure who is speaking on a line, infer from content — questions /
   orders / counseling are the DOCTOR; symptom descriptions / answers are the
   PATIENT — rather than defaulting the whole transcript to one label.
 - When an INTERPRETER is present: keep their literal translation as the
   utterance text, BUT label them INTERPRETER. The semantic content is
   attributed by the downstream extract step.
 - Preserve language: if a patient speaks Spanish and the interpreter speaks
   English, both lines stay in their original spoken languages.
 - Use "[inaudible]" inside text when you cannot make out a word.
 - Do not editorialize. Do not paraphrase. Do not omit hesitations like "um".

Output JSON only.`;

/* Alternative system prompt for `mode='dictate'` — the audio is a DOCTOR
 * monologue, not a conversation. The doctor is dictating their note
 * directly to the AI. There's no patient to diarize. */
const DICTATE_SYSTEM = `You are a medical scribe receiving a clinician's spoken DICTATION of a
visit note. There is only one speaker — the DOCTOR — and they are NOT
talking to a patient; they are dictating directly to you.

Produce a JSON object with a single field: transcript[]. Each utterance:
  speaker: always "DOCTOR" (uppercase, exact)
  text:    verbatim speech, lightly punctuated for readability
  startMs: start time in ms (integer)
  endMs:   end time in ms (integer)

Rules:
 - Treat the audio as a single-speaker DOCTOR monologue. Do not invent
   PATIENT utterances or attempt diarization.
 - Transcribe verbatim. The downstream extract step turns dictation into
   the SOAP shape; your job here is FAITHFUL TRANSCRIPTION, not summary.
 - Honor common dictation shorthand: "period", "comma", "new paragraph",
   "open paren / close paren" should produce the actual punctuation /
   line breaks, not those literal words.
 - Use "[inaudible]" inside text when you cannot make out a word.
 - Do NOT paraphrase. Do NOT add disclaimers. Do NOT insert pleasantries.

Output JSON only.`;

/* Build a transcribe response schema scoped to the participants in THIS
 * visit. If no participants are declared, fall back to the DOCTOR + PATIENT
 * default (preserves backward compatibility with every existing visit). */
function buildTranscribeSchema(participants: Participant[]) {
  const roles = participants.length > 0
    ? Array.from(new Set(participants.map((p) => p.role)))
    : (['DOCTOR', 'PATIENT'] as SpeakerRole[]);
  return {
    type: Type.OBJECT,
    required: ['transcript'],
    properties: {
      transcript: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          required: ['speaker', 'text', 'startMs', 'endMs'],
          properties: {
            speaker: { type: Type.STRING, enum: roles },
            text:    { type: Type.STRING },
            startMs: { type: Type.INTEGER },
            endMs:   { type: Type.INTEGER },
          },
        },
      },
    },
  };
}

/** Render the participant list as a single-line context Gemini reads. */
function participantsLine(participants: Participant[]): string {
  if (participants.length === 0) {
    return 'Participants for this visit: DOCTOR, PATIENT (default — no roster supplied).';
  }
  const items = participants.map((p) => {
    const bits: string[] = [p.role];
    if (p.name)         bits.push(p.name);
    if (p.relationship) bits.push(`(${p.relationship})`);
    if (p.lang)         bits.push(`[${p.lang}]`);
    return bits.join(' ');
  });
  return `Participants in this visit (use ONLY these speaker roles): ${items.join(' · ')}`;
}

export async function transcribe(
  audio: Buffer,
  mime: string,
  participants: Participant[] = [],
  /** Recording mode. 'dictate' switches the system prompt + schema to a
   *  single-speaker monologue. Everything else uses the diarized
   *  conversation prompt. */
  mode: 'record' | 'upload' | 'dictate' | 'telehealth' = 'record',
): Promise<TranscriptUtterance[]> {
  const c = getClient();
  const isDictate = mode === 'dictate';
  // Dictation forces the participant list to DOCTOR-only so the schema
  // doesn't accept other speakers (which would be a model hallucination).
  const effectiveParticipants: Participant[] = isDictate
    ? [{ role: 'DOCTOR' }]
    : participants;
  const baseUserPrompt = isDictate
    ? `This audio is a doctor dictating a visit note in monologue. There is no patient or other speaker. Transcribe verbatim. Output JSON only.`
    : `${participantsLine(participants)}\n\nTranscribe the recording. Attribute every utterance to the correct speaker. Output JSON only.`;

  const run = async (extra?: string): Promise<TranscriptUtterance[]> => {
    const res = await c.models.generateContent({
      model: env.GEMINI_PRO_MODEL,
      contents: [{
        role: 'user',
        parts: [
          { inlineData: { mimeType: mime, data: audio.toString('base64') } },
          { text: extra ? `${baseUserPrompt}\n\n${extra}` : baseUserPrompt },
        ],
      }],
      config: {
        systemInstruction: isDictate ? DICTATE_SYSTEM : TRANSCRIBE_SYSTEM,
        responseMimeType: 'application/json',
        responseSchema: buildTranscribeSchema(effectiveParticipants),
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
  };

  const expectedRoles = effectiveParticipants.length > 0
    ? new Set(effectiveParticipants.map((p) => p.role)).size
    : 2; // default roster = DOCTOR + PATIENT

  let transcript = await run();

  /* #103 — a conversational visit whose transcript collapses to a SINGLE
   * speaker label is the diarization failure QA reported ("sometimes only the
   * patient is labeled"). Re-prompt ONCE with an explicit correction and keep
   * whichever pass attributes more distinct speakers. The guard is
   * deterministic and only fires on the degenerate single-speaker result, so
   * it costs nothing on the happy path. */
  if (needsRediarization(transcript, expectedRoles, isDictate)) {
    const only = transcript[0]?.speaker;
    log.warn('transcribe: single-speaker result for a conversation — re-diarizing', {
      utterances: transcript.length, onlySpeaker: only, expectedRoles,
    });
    const retry = await run(
      `IMPORTANT: your previous attempt labeled EVERY utterance as "${only}". ` +
      `That is incorrect for a multi-speaker clinical visit. Re-transcribe and ` +
      `correctly attribute each utterance — the clinician (DOCTOR) asks questions ` +
      `and gives guidance; the PATIENT and any guardian/interpreter describe ` +
      `symptoms and answer. Use the declared roles. Output JSON only.`,
    );
    if (distinctSpeakers(retry) > distinctSpeakers(transcript)) transcript = retry;
  }

  return transcript;
}

/* #103 diarization guard — pure, unit-tested helpers (no model call). */
export function distinctSpeakers(transcript: TranscriptUtterance[]): number {
  return new Set(transcript.map((u) => u.speaker)).size;
}
/** True when a conversational (non-dictation) transcript with >= 2 expected
 *  roles collapsed to a single speaker label — the signal to re-diarize. */
export function needsRediarization(
  transcript: TranscriptUtterance[],
  expectedRoles: number,
  isDictate: boolean,
): boolean {
  return !isDictate && expectedRoles >= 2 && transcript.length >= 2 && distinctSpeakers(transcript) === 1;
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
  vitals[]              code + display + value + unit. Capture EVERY vital
                        explicitly stated, each as its own object with the
                        numeric value: BP (e.g. 148/92 mmHg), HR (bpm), RR,
                        SpO2 (%), Temp (°F/°C), Weight (lb/kg), Height, BMI,
                        Pain (0-10). Do NOT drop a vital that was said, and
                        NEVER emit a vital without its value.

Hard rules:
 • Include ONLY information explicitly stated or demonstrated in the audio.
 • Never invent vitals, exam findings, medications, allergies, or codes.
 • If a section was not discussed, return "" or [] or {}.
 • Be conservative on PMH — only conditions confirmed during the visit or
   stated as established history.
 • The chief complaint is what the patient says they came in for, in plain
   patient language. The HPI is the structured clinical narrative.

MULTI-PARTY ATTRIBUTION:
The transcript may include speakers beyond DOCTOR + PATIENT. When the
participant roster declares a LEGAL_GUARDIAN, INTERPRETER, NURSE,
FAMILY_MEMBER, or OTHER_PROVIDER, attribute statements correctly in the
SOAP narrative:

  • Information the GUARDIAN gives on behalf of the patient is still
    clinically valid — phrase it as "Per guardian, the patient has had…".
  • INTERPRETER lines are translations. Treat their content as the
    patient's own statement (or the guardian's, depending on who they
    were translating for) — DO NOT cite the interpreter as a clinical
    source. The interpreter is a conduit, not a witness.
  • NURSE statements about vitals, exam findings, or current meds CAN
    enter the clinical record — attribute as "Per nurse, BP 138/82".
  • FAMILY_MEMBER statements are background — include only if clinically
    relevant; attribute as "Per family member".
  • OTHER_PROVIDER statements are clinical observations — treat as
    co-clinician input.

When you include something an attendee said on the patient's behalf,
add the attribution phrase inline in the narrative ("Per guardian, …")
AND still anchor sources[] to the speaker's utterance index.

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
  documentationLanguage?: 'en' | 'es' | 'zh' | 'vi' | 'tl' | 'ar' | 'fr' | 'patient';
  /** Multi-party visit participants. When the visit has roles beyond
   *  DOCTOR/PATIENT (a guardian, interpreter, nurse, family member), the
   *  extract step uses this to attribute statements correctly. Pass an
   *  empty array (or omit) for the 2-person default. */
  participants?: Participant[];
}

const LANGUAGE_NAMES: Record<string, string> = {
  en: 'English',
  es: 'Spanish',
  zh: 'Chinese',
  vi: 'Vietnamese',
  tl: 'Tagalog',
  ar: 'Arabic',
  fr: 'French',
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

export interface CptCode {
  code: string;
  display: string;
  /** Optional 2-character CPT modifier (e.g. '25' significant E/M same day,
   *  '59' distinct service, 'LT'/'RT' laterality). Omit when not warranted. */
  modifier?: string;
  rationale: string;
}

export interface Icd10ReasoningOutput {
  icd10: Icd10Suggestion[];
  /** Procedure / order CPTs found in the plan or performed in-visit.
   *  Excludes the E/M (those are returned separately). Empty/absent when the
   *  visit was conversation-only (common in primary care) OR when the
   *  provider is Claude (legacy, doesn't generate CPTs). */
  cpt?: CptCode[];
  em: '99202' | '99203' | '99204' | '99205' | '99212' | '99213' | '99214' | '99215' | string;
  emRationale: string;
}

type Icd10Input = {
  hpi: string;
  assessment: string[];
  plan: string[];
  patientAge?: number | null;
  patientSex?: string | null;
  isEstablished: boolean;
  /** Raw transcript utterances (verbatim). Optional — when supplied,
   *  the model sees the full visit and can code procedures that were
   *  PERFORMED DURING THE VISIT (e.g. ED interventions like IM epi)
   *  that don't show up in the discharge Plan. */
  transcript?: { speaker: string; text: string }[];
};

const CPT_DISPLAY: Record<string, string> = {
  '74177': 'CT abdomen and pelvis with contrast',
  '96360': 'Intravenous infusion, hydration; initial, 31 minutes to 1 hour',
  '96372': 'Therapeutic, prophylactic, or diagnostic injection; subcutaneous or intramuscular',
  '96374': 'Therapeutic, prophylactic, or diagnostic intravenous push, single or initial substance/drug',
  '96375': 'Therapeutic, prophylactic, or diagnostic intravenous push, each additional sequential intravenous push of a new substance/drug',
  '94640': 'Pressurized or nonpressurized inhalation treatment for acute airway obstruction',
  '81025': 'Urine pregnancy test, by visual color comparison methods',
  '96127': 'Brief emotional/behavioral assessment, with scoring and documentation, per standardized instrument',
  '93000': 'Electrocardiogram, routine ECG with at least 12 leads; with interpretation and report',
  '94010': 'Spirometry, including graphic record, total and timed vital capacity, expiratory flow rate measurement(s), with or without maximal voluntary ventilation',
  '71045': 'Radiologic examination, chest; single view',
};

function normalizeCpt(cpt: CptCode[] | undefined): CptCode[] {
  const seen = new Set<string>();
  const out: CptCode[] = [];
  for (const c of cpt ?? []) {
    const key = `${c.code}${c.modifier ? `-${c.modifier}` : ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(c);
  }
  return out;
}

export function augmentCptFromDocumentedText(input: Icd10Input, cpt: CptCode[] | undefined): CptCode[] {
  const out = normalizeCpt(cpt);
  const has = (code: string) => out.some((c) => c.code === code);
  const add = (code: keyof typeof CPT_DISPLAY, rationale: string) => {
    if (!has(code)) out.push({ code, display: CPT_DISPLAY[code], rationale });
  };
  const text = [
    input.hpi,
    ...input.assessment,
    ...input.plan,
    ...(input.transcript ?? []).map((u) => u.text),
  ].join('\n').toLowerCase();

  if (/ct\s+(abdomen|abd|a\/p|abdominal).*pelvis.*contrast|ct\s+abdomen\s+and\s+pelvis\s+with\s+contrast/.test(text)) {
    add('74177', 'Documented CT abdomen and pelvis with contrast.');
  }
  if (/\b(iv|intravenous)\s+(fluids?|normal saline|ns\b|hydration)|normal saline.*\b(iv|intravenous|bolus)|\b(iv|intravenous).*\bbolus\b/.test(text)) {
    add('96360', 'Documented IV hydration/normal saline bolus or infusion.');
  }
  if (/\b(im|intramuscular|subcutaneous|sc)\s+(epinephrine|epi\b)|\b(epinephrine|epi\b).*\b(im|intramuscular|subcutaneous|sc)\b/.test(text)) {
    add('96372', 'Documented therapeutic IM/SC medication administration.');
  }
  const ivDrugNames = new Set<string>();
  for (const match of text.matchAll(/\b(iv|intravenous)\s+(morphine|diphenhydramine|benadryl|methylprednisolone|solu-medrol|ondansetron|zofran|ketorolac|toradol)\b/g)) {
    ivDrugNames.add(match[2]);
  }
  for (const match of text.matchAll(/\b(morphine|diphenhydramine|benadryl|methylprednisolone|solu-medrol|ondansetron|zofran|ketorolac|toradol)\b[^\n.]*\b(iv|intravenous)\b/g)) {
    ivDrugNames.add(match[1]);
  }
  if (ivDrugNames.size > 0) add('96374', 'Documented IV push medication administration.');
  if (ivDrugNames.size > 1) add('96375', 'Documented additional sequential IV push medication administration.');
  if (/\b(nebulized|nebulizer|neb\b|inhalation treatment|albuterol neb|duoneb)\b/.test(text)) {
    add('94640', 'Documented nebulized/inhalation treatment.');
  }
  if (/\b(urine\s+)?pregnancy test\b|\bua pregnancy\b|\bupreg\b|\bhcg\b/.test(text)) {
    add('81025', 'Documented pregnancy test.');
  }
  if (/\b(phq-?9|gad-?7|c-ssrs|cssrs|audit-c|phq-?2|epds|mdq)\b.*\b(score|scored|positive|of\s+\d+|\d+)\b/.test(text)) {
    add('96127', 'Documented standardized behavioral-health screener with score/result.');
  }
  // ECG performed in-office. "Twelve-lead ECG today", "12-lead EKG",
  // "electrocardiogram done in office" all qualify. Excludes ECG ordered
  // for the future ("order an ECG next week").
  if (/\b(performed|did|got|done|today|in[\s-]?office)\b[^\n.]*\b(12[\s-]?lead\s+)?(ecg|ekg|electrocardiogram)\b|\b(12[\s-]?lead\s+)?(ecg|ekg|electrocardiogram)\b[^\n.]*\b(today|in[\s-]?office|performed|done|results?)\b/.test(text)) {
    add('93000', 'Documented in-office 12-lead ECG with interpretation.');
  }
  // Spirometry done in-office. Trigger phrases: "performed spirometry",
  // "spirometry in office", or numeric FEV1/FVC results announced live.
  if (/\b(performed|did|got|done|today|in[\s-]?office)\b[^\n.]*\bspirometry\b|\bspirometry\b[^\n.]*\b(today|in[\s-]?office|performed|done|fev1|fvc|results?)\b/.test(text)) {
    add('94010', 'Documented in-office spirometry with FEV1/FVC measurement.');
  }
  // Chest X-ray done in-office today (not ordered for later).
  if (/\b(performed|did|got|done|today)\b[^\n.]*\b(chest\s+(x[\s-]?ray|radiograph|film)|cxr)\b|\b(chest\s+(x[\s-]?ray|radiograph)|cxr)\b[^\n.]*\b(today|performed|done)\b/.test(text)) {
    add('71045', 'Documented in-office chest X-ray, single view.');
  }
  let filtered = ivDrugNames.size > 1 ? out : out.filter((c) => c.code !== '96375');
  if (
    filtered.some((c) => c.code === '81025') &&
    filtered.some((c) => c.code === '84703') &&
    !/\b(serum|blood|quantitative)\b[^\n.]*\b(hcg|pregnancy test)\b|\b(hcg|pregnancy test)\b[^\n.]*\b(serum|blood|quantitative)\b/.test(text)
  ) {
    filtered = filtered.filter((c) => c.code !== '84703');
  }
  return filtered;
}

export function normalizeIcd10FromDocumentedText(input: Icd10Input, icd10: Icd10Suggestion[] | undefined): Icd10Suggestion[] {
  const text = [
    input.hpi,
    ...input.assessment,
    ...input.plan,
    ...(input.transcript ?? []).map((u) => u.text),
  ].join('\n').toLowerCase();
  const saysSimpleFebrile = /\bsimple febrile (seizure|convulsion)/.test(text);
  const saysComplexFebrile =
    /\bcomplex febrile (seizure|convulsion)\b/.test(text) ||
    /\b(focal|prolonged)\b[^\n.]*\bfebrile (seizure|convulsion)\b/.test(text) ||
    /\bfebrile (seizure|convulsion)\b[^\n.]*\b(focal|prolonged|recurrent|recurr(ed|ence)|multiple)\b/.test(text) ||
    /\b(1[5-9]|[2-9][0-9])\s*(minutes|min)\b[^\n.]*\b(seizure|convulsion)\b/.test(text);
  return (icd10 ?? []).map((c) => {
    if (saysSimpleFebrile && !saysComplexFebrile && c.code === 'R56.01') {
      return {
        ...c,
        code: 'R56.00',
        display: 'Simple febrile convulsions',
      };
    }
    if (saysSimpleFebrile && c.code === 'R56.0' && /febrile/i.test(c.display)) {
      return {
        ...c,
        code: 'R56.00',
        display: 'Simple febrile convulsions',
      };
    }
    if (c.code === 'R06.81' && /\b(rhinorrhea|runny nose|nasal congestion)\b/i.test(c.display)) {
      return {
        ...c,
        code: 'R09.81',
        display: 'Nasal congestion',
      };
    }
    return c;
  });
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

  cpt   — up to 8 procedure/order CPTs documented in the visit. Code
          ONLY procedures actually mentioned in the HPI, Assessment, Plan,
          or Full Transcript as ordered or done in-visit. Examples:
            • imaging:   71045 CXR, 71250/71260 CT chest, 74176 CT abd/pelvis
                         w/o contrast, 70551 brain MRI, 76700 abdomen US
            • cardio:    93000 ECG, 93306 echo
            • labs:      80053 CMP, 85025 CBC w diff, 80061 lipid panel,
                         84443 TSH, 81002 UA
            • injections / infusions: 96372 therapeutic SC/IM,
                         96374 initial IV push, 96375 each additional
                         sequential IV push, 90471/90472 vaccine admin,
                         specific vaccine codes (90686 flu, 90471 admin)
            • screenings:96127 brief behavioral assessment (PHQ-9, GAD-7,
                         C-SSRS, AUDIT-C, PHQ-2 — any standardized
                         psychometric scale administered in-visit).
                         CODE THIS whenever the note mentions a numeric
                         score from any validated screening tool, even
                         if the doctor doesn't say "billable".
            • procedures:10060 I&D, 11042 debridement, 12001 simple repair
          Use the official CPT 2025 codeset. Format: ^[0-9]{4}[0-9FT]$
          Include a modifier when clearly warranted (25, 59, LT, RT).
          OMIT the array entirely if no procedures/orders were documented
          — DO NOT include the E/M visit code here.

  em    — one of 99202..99205 (new patient) or 99212..99215 (established),
          based on documented complexity + time. For emergency department
          visits, use 99281..99285 instead.

  emRationale — one sentence justifying the E/M level.

Hard rules:
 • Suggest a code ONLY if the note documents the underlying finding.
 • Never include a code unsupported by note text.
 • ICD-10 codes must match ^[A-Z][0-9]{2}(\\.[0-9A-Z]{1,4})?$
 • The display text MUST describe the emitted code, not a nearby clinical
   concept. Example: R06.1 is stridor; R06.2 is wheezing. If the note says
   stridor, emit R06.1 with display "Stridor", NOT R06.2.
 • SPECIFICITY DISCIPLINE (4th/5th/6th character only):
   For the code you ARE emitting, never invent character-level detail
   that the note does not document. Examples of forbidden invention:
     - "MDD, severe" → F33.2, NOT F33.41/F33.42 (those require
       documented "in partial remission" / "in full remission").
     - "Pneumonia" alone → J18.9, NOT J15.x (those require organism).
     - "Cough" alone → R05, NOT R05.1/R05.2 unless explicitly acute/
       chronic/productive in the note.
     - "Simple febrile seizure/convulsion" → R56.00. Use R56.01 only
       when the note documents complex features such as focal seizure,
       recurrence in the same illness, or prolonged duration (15+ min).
   But DO still include all clinically-supported secondary diagnoses
   (e.g. RLQ pain R10.31 alongside K35.80 appendicitis, urticaria L50.9
   alongside T78.04XA anaphylaxis) — this rule is about NOT inventing
   sub-categories of one code, NOT about pruning the list.
 • CPT codes must match ^[0-9]{4}[0-9FT]$ (Cat I, II, or III).
 • Do not duplicate CPT codes to represent distinct IV push medications.
   Use 96374 for the first IV push substance/drug and 96375 for each
   additional sequential IV push substance/drug documented during the same
   encounter (e.g. IV diphenhydramine followed by IV methylprednisolone).
 • Be conservative on E/M.
 • IN-VISIT INTERVENTIONS MUST BE CODED. Look in ALL sections (HPI,
   Assessment, Plan, Full Transcript) for procedures PERFORMED or
   SERVICES RENDERED during the visit — even when they appear in the
   Plan list. Plan items often mix FUTURE orders ("Refer to X", "Follow
   up in 2 weeks") with COMPLETED in-visit services ("Performed ECG
   today", "Chest X-ray today", "Vaccines given today"). Code the
   completed services as CPTs.
   Trigger language patterns:
     - "Performed ___ [in office | today]"        → CPT
     - "Given today" / "Administered" / "Already gave"  → CPT
     - "[Vaccine name] given today" / "vaccines today" → 90471 admin + product code
     - "Smoking cessation counseling"             → 99406 (3-10 min) or 99407 (>10 min)
     - "X-ray today" / "ECG today" / "EKG today" / "spirometry"  → 71045 / 93000 / 94010
   Concrete plan-item examples that MUST yield CPTs:
     "Performed 12-lead ECG today"                → 93000
     "Chest x-ray today"                          → 71045 (1 view) or 71046 (2 view)
     "Spirometry in office"                       → 94010
     "Influenza vaccine today"                    → 90471 admin + 90686 product
     "Pneumococcal vaccine today"                 → 90471 admin + 90732 product
     "Both vaccines today"                        → 90471 + 90472 admins + 2 product codes
     "Smoking cessation counseling"               → 99406 or 99407
     "IM epi 0.3 mg given today"                  → 96372
     "IV diphenhydramine 50 mg today"             → 96374
     "Nebulized albuterol given"                  → 94640
     "1 L NS bolus given"                         → 96360

 • Suicidal ideation (R45.851), homicidal ideation (R45.850), and
   self-harm behaviors should be coded SEPARATELY as secondary diagnoses
   IN ADDITION to the underlying psych dx (e.g. F32.x/F33.x). The
   underlying disorder code does NOT include SI/HI as a modifier in
   ICD-10-CM. Coding them separately is required for proper risk
   stratification and billing for safety-planning services.

 • MUST CODE 96127 whenever the note mentions a numeric score from ANY
   validated behavioral-health screener — PHQ-9, GAD-7, C-SSRS,
   AUDIT-C, PHQ-2, EPDS, MDQ, etc. The score itself proves the screener
   was administered. Trigger language patterns include:
     "PHQ-9 today scored …", "PHQ-9 of 22", "GAD-7 was 15",
     "C-SSRS positive", "AUDIT-C of 8", "screen positive for …".
   Code ONE 96127 per encounter regardless of how many screeners were
   given (per CMS — units are per administration of any single tool, but
   downstream billing handles the unit count).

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
    cpt: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        required: ['code', 'display', 'rationale'],
        properties: {
          code: { type: Type.STRING },
          display: { type: Type.STRING },
          modifier: { type: Type.STRING },
          rationale: { type: Type.STRING },
        },
      },
    },
    em: {
      type: Type.STRING,
      // Adds ED levels 99281-99285 to the outpatient set we already supported.
      enum: [
        '99202','99203','99204','99205',
        '99212','99213','99214','99215',
        '99281','99282','99283','99284','99285',
      ],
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
  /** Raw transcript utterances (verbatim). Optional — when supplied,
   *  the model sees the full visit and can code procedures that were
   *  PERFORMED DURING THE VISIT (e.g. ED interventions like IM epi)
   *  that don't show up in the discharge Plan. */
  transcript?: { speaker: string; text: string }[];
}): Promise<Icd10ReasoningOutput> {
  const c = getClient();

  const transcriptBlock = input.transcript?.length
    ? '\n\n## Full Transcript (use this to find IN-VISIT procedures the Plan list may omit)\n' +
      input.transcript.map((u, i) => `[${i}] ${u.speaker}: ${u.text}`).join('\n')
    : '';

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
    transcriptBlock,
    '',
    'Return the JSON now.',
  ].join('\n');

  let parsed: Icd10ReasoningOutput | null = null;
  let lastText = '';
  let lastErr: Error | null = null;
  for (let attempt = 1; attempt <= 2; attempt++) {
    const res = await c.models.generateContent({
      model: env.GEMINI_FLASH_MODEL,
      contents: [{ role: 'user', parts: [{ text: userText }] }],
      config: {
        systemInstruction: attempt === 1
          ? ICD10_SYSTEM
          : `${ICD10_SYSTEM}\n\nRetry instruction: the previous coding response was invalid JSON. Return compact valid JSON only, with short rationales.`,
        responseMimeType: 'application/json',
        responseSchema: icd10Schema,
        // 0 (vs 0.1) is required for coding determinism. With 0.1, parallel
        // pipeline runs occasionally returned 0 CPTs for clearly-coded ED
        // interventions ("Already gave epi/Benadryl/methylpred/nebulizer/NS")
        // — variance roughly 25% under load. Coding is rule-following, not
        // creative writing; randomness adds no value here.
        temperature: 0,
        // 8192 leaves headroom for long ICD/CPT displays and rationales under
        // parallel load. 4096 still truncated an anaphylaxis CPT response in
        // live regression, producing invalid JSON and an uncoded draft.
        maxOutputTokens: 8192,
      },
    });

    const text = res.text;
    if (!text) throw new Error('Gemini Flash returned no text for ICD-10');
    lastText = text;
    try {
      parsed = JSON.parse(text) as Icd10ReasoningOutput;
      lastErr = null;
      break;
    } catch (err) {
      lastErr = err as Error;
      log.warn('gemini icd10 JSON parse failed', {
        attempt,
        err: lastErr.message,
        sample: text.slice(0, 240),
      });
    }
  }
  if (lastErr) {
    log.error('gemini icd10 JSON parse failed after retry', { err: lastErr.message, sample: lastText.slice(0, 240) });
    throw new Error('Gemini Flash returned invalid JSON for ICD-10');
  }
  if (!parsed) throw new Error('Gemini Flash returned invalid JSON for ICD-10');
  parsed.icd10 = normalizeIcd10FromDocumentedText(input, parsed.icd10);
  // Filter out malformed CPTs the model may have emitted (e.g. with dashes,
  // dots, or letters in the wrong slot). cpt is optional in the schema so a
  // missing array is fine — coerce to [].
  const CPT_RE = /^[0-9]{4}[0-9FT]$/;
  parsed.cpt = (parsed.cpt ?? []).filter((c) => {
    if (!c?.code || !CPT_RE.test(c.code)) {
      if (c?.code) log.warn('gemini icd10: dropping invalid CPT code', { code: c.code });
      return false;
    }
    return true;
  });
  parsed.cpt = augmentCptFromDocumentedText(input, parsed.cpt);
  return parsed;
}

// ─── Evidence layer (Step 3.5) ──────────────────────────────────────────────
//
// OpenEvidence-style point-of-care decision support, but grounded in THIS
// visit: the model reads the documented Assessment + Plan + problem list and
// returns guideline-concordant suggestions, each tied to a named guideline /
// literature source AND to the transcript utterances that make it relevant.
// Strictly ADVISORY — the pipeline persists these into soap.evidence[] for the
// UI to render as accept-into-plan suggestions; nothing is ever auto-applied.

export type EvidenceStrength = 'strong' | 'moderate' | 'weak' | 'informational';

export interface EvidenceSuggestion {
  /** The actionable, guideline-concordant recommendation, one sentence. */
  recommendation: string;
  /** Why it applies to THIS patient — the clinical reasoning. */
  rationale: string;
  /** Named source of the recommendation (e.g. "USPSTF 2021", "ADA Standards
   *  of Care 2025", "GOLD 2024", "ACC/AHA 2019 Cholesterol Guideline"). */
  guidelineSource: string;
  /** Evidence strength as the source grades it. */
  strength: EvidenceStrength;
  /** Short bucket for grouping in the UI: 'screening' | 'treatment' |
   *  'monitoring' | 'workup' | 'referral' | 'counseling' | 'safety'. */
  category: string;
  /** Transcript utterance indices that make this suggestion relevant — reuses
   *  the same citation system as the rest of the SOAP. Empty = ungrounded. */
  sources: SourceIdx[];
}

export interface EvidenceOutput {
  evidence: EvidenceSuggestion[];
}

type EvidenceInput = {
  hpi: string;
  assessment: string[];
  plan: string[];
  problems?: string[];
  patientAge?: number | null;
  patientSex?: string | null;
  transcript?: { speaker: string; text: string }[];
};

const EVIDENCE_CATEGORIES = new Set([
  'screening', 'treatment', 'monitoring', 'workup', 'referral', 'counseling', 'safety',
]);
const EVIDENCE_STRENGTHS = new Set<EvidenceStrength>([
  'strong', 'moderate', 'weak', 'informational',
]);

/** Pure, offline-testable sanitizer: drop malformed entries, clamp the list,
 *  coerce categories/strengths to the allowed sets, and de-dupe. Keeps the
 *  persisted shape stable regardless of model drift. */
export function sanitizeEvidence(
  raw: EvidenceSuggestion[] | undefined,
  maxUtteranceIndex: number,
): EvidenceSuggestion[] {
  const seen = new Set<string>();
  const out: EvidenceSuggestion[] = [];
  for (const e of raw ?? []) {
    const recommendation = String(e?.recommendation ?? '').trim();
    if (recommendation.length < 4) continue;
    const key = recommendation.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    const strength: EvidenceStrength = EVIDENCE_STRENGTHS.has(e?.strength)
      ? e.strength : 'informational';
    const category = EVIDENCE_CATEGORIES.has(String(e?.category))
      ? String(e.category) : 'treatment';
    // Keep only in-range, non-negative integer utterance indices.
    const sources = Array.isArray(e?.sources)
      ? [...new Set(e.sources)].filter(
          (n) => Number.isInteger(n) && n >= 0 && n <= maxUtteranceIndex,
        )
      : [];

    out.push({
      recommendation,
      rationale: String(e?.rationale ?? '').trim(),
      guidelineSource: String(e?.guidelineSource ?? '').trim() || 'General clinical guidance',
      strength,
      category,
      sources,
    });
    if (out.length >= 8) break;
  }
  return out;
}

const EVIDENCE_SYSTEM = `You are a clinical-evidence assistant for a physician reviewing a
draft visit note. You provide point-of-care, GUIDELINE-CONCORDANT suggestions
to support the doctor's decision-making.

CRITICAL POSTURE — you are ADVISORY, NOT diagnostic. You do NOT make decisions.
Every item you emit is a suggestion the physician will review and choose to
accept or ignore. Never phrase anything as a command or a diagnosis.

Given the patient's documented Assessment, Plan, problem list, and the visit
transcript, return up to 6 high-value, evidence-based suggestions that are
clearly relevant to what was actually documented. Good suggestions include:
  • Screening due per guideline (USPSTF, ACS, ADA) given age/sex/conditions.
  • Guideline-concordant first-line treatment or dose for a documented
    diagnosis (e.g. GOLD for COPD, GINA for asthma, JNC/ACC-AHA for HTN,
    ADA for diabetes, IDSA for infections).
  • Appropriate monitoring / labs the guideline recommends (e.g. HbA1c q3mo
    if uncontrolled, LFTs on a statin start, INR after an interacting med).
  • Indicated workup for the chief complaint, or a validated risk score.
  • Counseling / safety items (smoking cessation, fall risk, SI safety plan).

Each suggestion object MUST contain:
  recommendation   — one actionable sentence.
  rationale        — why it applies to THIS patient (cite the documented
                     finding that triggers it).
  guidelineSource  — the NAMED source + year (e.g. "USPSTF 2021",
                     "ADA Standards of Care 2025", "GOLD 2024"). Use the real
                     organization. If you are not confident a specific named
                     guideline supports it, set this to "General clinical
                     guidance" and strength "informational".
  strength         — "strong" | "moderate" | "weak" | "informational".
  category         — one of: screening, treatment, monitoring, workup,
                     referral, counseling, safety.
  sources          — array of 0-based transcript utterance indices that make
                     this relevant. ALWAYS try to anchor to the transcript.

HARD RULES:
 • Only suggest things RELEVANT to the documented note. Do NOT generate a
   generic health-maintenance checklist unrelated to the visit.
 • NEVER invent a guideline name or recommendation strength you are unsure of.
   When unsure, use "General clinical guidance" + "informational".
 • Do NOT contradict or override the doctor's plan — supplement it.
 • Do NOT restate what the doctor already did. If the plan already orders the
   thing, don't re-suggest it.
 • Return at most 6 suggestions. Fewer is fine. Empty array is valid if the
   note is too thin to add evidence-based value.

Return ONLY the JSON object: { "evidence": [ ... ] }. No commentary, no markdown.`;

const evidenceSchema = {
  type: Type.OBJECT,
  required: ['evidence'],
  properties: {
    evidence: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        required: ['recommendation', 'rationale', 'guidelineSource', 'strength', 'category', 'sources'],
        properties: {
          recommendation:  { type: Type.STRING },
          rationale:       { type: Type.STRING },
          guidelineSource: { type: Type.STRING },
          strength:        { type: Type.STRING, enum: ['strong', 'moderate', 'weak', 'informational'] },
          category:        { type: Type.STRING, enum: ['screening', 'treatment', 'monitoring', 'workup', 'referral', 'counseling', 'safety'] },
          sources:         sourcesSchema,
        },
      },
    },
  },
};

export async function suggestEvidence(input: EvidenceInput): Promise<EvidenceOutput> {
  const c = getClient();

  const transcriptBlock = input.transcript?.length
    ? '\n\n## Transcript (anchor your sources[] to these 0-based indices)\n' +
      input.transcript.map((u, i) => `[${i}] ${u.speaker}: ${u.text}`).join('\n')
    : '';

  const userText = [
    `Patient: ${input.patientAge ?? '?'}${input.patientSex ?? '?'}`,
    input.problems?.length ? `Known problems: ${input.problems.join(', ')}` : 'Known problems: (none on file)',
    '',
    '## HPI',
    input.hpi || '(none documented)',
    '',
    '## Assessment',
    input.assessment.map((a, i) => `${i + 1}. ${a}`).join('\n') || '(none documented)',
    '',
    '## Plan',
    input.plan.map((p, i) => `${i + 1}. ${p}`).join('\n') || '(none documented)',
    transcriptBlock,
    '',
    'Return the JSON now.',
  ].join('\n');

  // -1 when there is no transcript, so sanitizeEvidence's `n <= maxIdx` range
  // check drops ALL source indices (a model can't legitimately cite a
  // non-existent utterance). Don't clamp to 0 — that would let a spurious
  // [0] citation through and the UI would jump to a non-existent utterance.
  const maxIdx = (input.transcript?.length ?? 0) - 1;

  let parsed: EvidenceOutput | null = null;
  let lastText = '';
  let lastErr: Error | null = null;
  for (let attempt = 1; attempt <= 2; attempt++) {
    const res = await c.models.generateContent({
      model: env.GEMINI_FLASH_MODEL,
      contents: [{ role: 'user', parts: [{ text: userText }] }],
      config: {
        systemInstruction: attempt === 1
          ? EVIDENCE_SYSTEM
          : `${EVIDENCE_SYSTEM}\n\nRetry instruction: the previous response was invalid JSON. Return compact valid JSON only.`,
        responseMimeType: 'application/json',
        responseSchema: evidenceSchema,
        // Slightly above coding's 0 — guideline synthesis benefits from a hair
        // of breadth, but we still want stable, non-creative output.
        temperature: 0.2,
        maxOutputTokens: 4096,
      },
    });
    const text = res.text;
    if (!text) throw new Error('Gemini Flash returned no text for evidence');
    lastText = text;
    try {
      parsed = JSON.parse(text) as EvidenceOutput;
      lastErr = null;
      break;
    } catch (err) {
      lastErr = err as Error;
      log.warn('gemini evidence JSON parse failed', { attempt, err: lastErr.message, sample: text.slice(0, 240) });
    }
  }
  if (lastErr || !parsed) {
    log.error('gemini evidence JSON parse failed after retry', { sample: lastText.slice(0, 240) });
    throw new Error('Gemini Flash returned invalid JSON for evidence');
  }
  return { evidence: sanitizeEvidence(parsed.evidence, maxIdx) };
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

  const partLine = participantsLine(ctx.participants ?? []);

  const res = await c.models.generateContent({
    model: env.GEMINI_PRO_MODEL,
    contents: [{
      role: 'user',
      parts: [
        { text: `Patient context: ${ctxLine || '(not provided)'}\n\n${partLine}\n\nDOCUMENTATION LANGUAGE: ${languageInstruction}\n\n--- TRANSCRIPT (each line prefixed with [index]) ---\n${transcriptText}\n\nExtract the structured clinical data now. Every claim must cite its source utterance indices in a "sources" field. Output JSON only.` },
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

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
  const userPrompt = isDictate
    ? `This audio is a doctor dictating a visit note in monologue. There is no patient or other speaker. Transcribe verbatim. Output JSON only.`
    : `${participantsLine(participants)}\n\nTranscribe the recording. Output JSON only.`;
  const res = await c.models.generateContent({
    model: env.GEMINI_PRO_MODEL,
    contents: [{
      role: 'user',
      parts: [
        { inlineData: { mimeType: mime, data: audio.toString('base64') } },
        { text: userPrompt },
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
          ONLY procedures actually mentioned in the Plan as ordered or
          done in-visit. Examples:
            • imaging:   71045 CXR, 71250/71260 CT chest, 74176 CT abd/pelvis
                         w/o contrast, 70551 brain MRI, 76700 abdomen US
            • cardio:    93000 ECG, 93306 echo
            • labs:      80053 CMP, 85025 CBC w diff, 80061 lipid panel,
                         84443 TSH, 81002 UA
            • injections / infusions: 96372 therapeutic SC/IM,
                         96374 IV push, 90471/90472 vaccine admin,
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
 • SPECIFICITY DISCIPLINE (4th/5th/6th character only):
   For the code you ARE emitting, never invent character-level detail
   that the note does not document. Examples of forbidden invention:
     - "MDD, severe" → F33.2, NOT F33.41/F33.42 (those require
       documented "in partial remission" / "in full remission").
     - "Pneumonia" alone → J18.9, NOT J15.x (those require organism).
     - "Cough" alone → R05, NOT R05.1/R05.2 unless explicitly acute/
       chronic/productive in the note.
   But DO still include all clinically-supported secondary diagnoses
   (e.g. RLQ pain R10.31 alongside K35.80 appendicitis, urticaria L50.9
   alongside T78.04XA anaphylaxis) — this rule is about NOT inventing
   sub-categories of one code, NOT about pruning the list.
 • CPT codes must match ^[0-9]{4}[0-9FT]$ (Cat I, II, or III).
 • Be conservative on E/M.
 • IN-VISIT INTERVENTIONS MUST BE CODED. When the Assessment narrative
   or Full Transcript contains language like "Already gave …",
   "Administered …", "Performed …", "Treated with …", or describes
   medications/procedures given DURING the visit (e.g. IM epinephrine,
   IV push, nebulizer, IV fluids, electrocardiogram, splinting, joint
   injection), those are CPT-billable events and MUST appear in cpt[].
   The Plan list usually only contains discharge/follow-up actions —
   procedures performed IN-VISIT often live in the Assessment narrative.
   Look there too.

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

  const res = await c.models.generateContent({
    model: env.GEMINI_FLASH_MODEL,
    contents: [{ role: 'user', parts: [{ text: userText }] }],
    config: {
      systemInstruction: ICD10_SYSTEM,
      responseMimeType: 'application/json',
      responseSchema: icd10Schema,
      // 0 (vs 0.1) is required for coding determinism. With 0.1, parallel
      // pipeline runs occasionally returned 0 CPTs for clearly-coded ED
      // interventions ("Already gave epi/Benadryl/methylpred/nebulizer/NS")
      // — variance roughly 25% under load. Coding is rule-following, not
      // creative writing; randomness adds no value here.
      temperature: 0,
      // 4096 gives comfortable headroom for 5 codes × full rationales.
      // Previously 2048 — Flash truncated mid-rationale on rare/long names
      // (e.g. G90.A "Postural orthostatic tachycardia syndrome") and the
      // JSON parse failed, returning zero codes. Caught during a live POTS
      // simulation test.
      maxOutputTokens: 4096,
    },
  });

  const text = res.text;
  if (!text) throw new Error('Gemini Flash returned no text for ICD-10');
  let parsed: Icd10ReasoningOutput;
  try {
    parsed = JSON.parse(text) as Icd10ReasoningOutput;
  } catch (err) {
    log.error('gemini icd10 JSON parse failed', { err: (err as Error).message, sample: text.slice(0, 240) });
    throw new Error('Gemini Flash returned invalid JSON for ICD-10');
  }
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
  return parsed;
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

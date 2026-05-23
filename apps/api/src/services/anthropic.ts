/* Anthropic Claude — step 3 of the 3-step ambient-scribe pipeline.
 *
 *   HPI + Assessment&Plan → up to 5 ICD-10 codes + E/M level + rationale.
 *
 * Why Claude here and not Gemini for everything? Claude is consistently
 * stronger at structured clinical reasoning where the model has to weigh
 * differentials. We pay the extra call ($0.01-ish) for better codes.
 *
 * Returns [] if ANTHROPIC_API_KEY is missing — the visit still lands in
 * draft, just without code suggestions. We never fake codes.
 */
import Anthropic from '@anthropic-ai/sdk';
import { env } from '../env.js';
import { log } from '../log.js';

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

export class NotConfiguredError extends Error {
  constructor() { super('Anthropic not configured — set ANTHROPIC_API_KEY'); this.name = 'NotConfiguredError'; }
}

let client: Anthropic | null = null;
function getClient(): Anthropic {
  if (!env.ANTHROPIC_API_KEY) throw new NotConfiguredError();
  if (!client) client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  return client;
}

const SYSTEM = `You are an expert medical coder reasoning over a clinical note.

You receive:
  • The HPI (history of present illness) — the patient's story
  • The assessment & plan — the clinician's clinical reasoning
  • Patient demographics for age/sex-specific code selection

Produce JSON with:
  icd10:      up to 5 codes, ranked by clinical relevance
              each has: code, display, confidence, rationale (which sentence
              in the note supports it)
  em:         99202..99205 (new patient) OR 99212..99215 (established)
              based on documented complexity + time
  emRationale: one sentence justifying the E/M level

Hard rules:
 - Suggest a code ONLY if the note documents the underlying finding.
 - Never include a code unsupported by note text.
 - ICD-10 codes must match ^[A-Z][0-9]{2}(\\.[0-9A-Z]{1,4})?$
 - Be conservative on E/M.

Return ONLY the JSON object. No commentary, no markdown.`;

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

  const msg = await c.messages.create({
    model: env.ANTHROPIC_MODEL,
    max_tokens: 1024,
    system: SYSTEM,
    messages: [{ role: 'user', content: userText }],
  });

  const block = msg.content[0];
  if (!block || block.type !== 'text') throw new Error('Claude returned no text');

  const match = block.text.match(/\{[\s\S]*\}/);
  if (!match) {
    log.error('claude returned non-JSON', { sample: block.text.slice(0, 240) });
    throw new Error('Claude did not return JSON');
  }

  try {
    return JSON.parse(match[0]) as Icd10ReasoningOutput;
  } catch (err) {
    log.error('claude JSON parse failed', { err: (err as Error).message, sample: match[0].slice(0, 240) });
    throw new Error('Claude returned invalid JSON');
  }
}

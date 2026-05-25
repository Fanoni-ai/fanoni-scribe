/* AI-suggested templates.
 *
 * Given a chief complaint + the list of templates the caller can see
 * (community + own-tenant), ask Gemini Flash to rank the best fits and
 * return the top N with a one-line rationale + confidence.
 *
 * Why Flash, not Pro: this runs interactively as the doctor types a
 * chief complaint — latency matters more than nuance. Flash returns
 * structured JSON in ~1 sec.
 *
 * Why we pass `id` and ask the model to echo it back: we need an exact
 * pointer back to the template row. Asking the model to rephrase the
 * name would let it hallucinate; echoing an opaque id is constrained.
 *
 * Graceful degradation: if Gemini is unconfigured (NotConfiguredError),
 * we return [] instead of 500ing. The UI handles empty cleanly.
 */
import { Type } from '@google/genai';
// Re-uses the same client getter as gemini.ts — avoids two paths to auth.
import { env } from '../env.js';
import { log } from '../log.js';
import { GoogleGenAI } from '@google/genai';

export interface SuggestableTemplate {
  id: string;
  name: string;
  description: string | null;
  category: string;
}

export interface TemplateSuggestion {
  templateId: string;
  templateName: string;
  confidence: 'high' | 'medium' | 'low';
  rationale: string;
}

let _client: GoogleGenAI | null = null;
function getClient(): GoogleGenAI | null {
  if (_client) return _client;
  if (env.GOOGLE_GENAI_VERTEX) {
    if (!env.GOOGLE_CLOUD_PROJECT) return null;
    _client = new GoogleGenAI({
      vertexai: true,
      project:  env.GOOGLE_CLOUD_PROJECT,
      location: env.GOOGLE_CLOUD_LOCATION,
    });
    return _client;
  }
  if (!env.GOOGLE_AI_API_KEY) return null;
  _client = new GoogleGenAI({ apiKey: env.GOOGLE_AI_API_KEY });
  return _client;
}

const SYSTEM = `You are a clinical documentation assistant helping a clinician pick
the right note template for an upcoming visit.

You receive:
  - The patient's chief complaint (one short line)
  - Optional patient context (age/sex/known problems)
  - A catalog of available templates, each with an id, name, description,
    and category

Pick the top templates that best match the encounter. Return at most the
requested number (default 3). For each pick include:
  templateId   — the exact id from the catalog (NEVER invent ids)
  templateName — the exact name from the catalog (for human display)
  confidence   — high / medium / low based on how well the template fits
  rationale    — ONE short sentence explaining why this template fits

Rules:
 - templateId MUST appear in the supplied catalog. NEVER invent ids.
 - You MUST return at least one suggestion. SOAP Note is the universal
   fallback — any general outpatient / primary-care / urgent-care
   complaint that does not clearly match a specialized template should
   pick SOAP with confidence: high. Returning an empty list is wrong
   because doctors need a starting template.
 - Beyond the SOAP fallback, rank by clinical fit:
   - Behavioral / mental-health complaints → DAP or Initial Clinical Interview
   - End-of-stay / discharge wording → Discharge Summary
   - Comprehensive new patient or admission → History & Physical
   - Group session / therapy group → Group Therapy Progress Note
   - Standard primary-care visit (cough, headache, back pain, follow-up,
     annual physical, med refill, vaccination, etc.) → SOAP Note
 - Be concise — rationale is one sentence max.

Output JSON only.`;

const responseSchema = {
  type: Type.OBJECT,
  required: ['suggestions'],
  properties: {
    suggestions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        required: ['templateId', 'templateName', 'confidence', 'rationale'],
        properties: {
          templateId:   { type: Type.STRING },
          templateName: { type: Type.STRING },
          confidence:   { type: Type.STRING, enum: ['high', 'medium', 'low'] },
          rationale:    { type: Type.STRING },
        },
      },
    },
  },
};

export async function suggestTemplates(input: {
  chiefComplaint: string;
  patientContext?: string;
  templates: SuggestableTemplate[];
  limit: number;
}): Promise<TemplateSuggestion[]> {
  const c = getClient();
  if (!c) {
    log.info('template-suggest: gemini not configured, returning []');
    return [];
  }

  const catalogText = input.templates
    .map((t) => `- ${t.id} · "${t.name}" · category=${t.category}${t.description ? ` · ${t.description}` : ''}`)
    .join('\n');

  const userText = [
    `Chief complaint: ${input.chiefComplaint}`,
    input.patientContext ? `Patient context: ${input.patientContext}` : null,
    '',
    'Available templates (id · name · category · description):',
    catalogText,
    '',
    `Return at most ${input.limit} suggestion(s), ranked by clinical fit. Output JSON only.`,
  ].filter(Boolean).join('\n');

  try {
    const res = await c.models.generateContent({
      model: env.GEMINI_FLASH_MODEL,
      contents: [{ role: 'user', parts: [{ text: userText }] }],
      config: {
        systemInstruction: SYSTEM,
        responseMimeType: 'application/json',
        responseSchema,
        temperature: 0.2,
        // 2048 is comfortable for 3 picks × (id+name+confidence+rationale).
        // Was 1024 — Flash sometimes truncated mid-rationale and the JSON
        // parse failed, dropping the whole response to [] from the route.
        maxOutputTokens: 2048,
      },
    });

    const text = res.text;
    if (!text) {
      log.warn('template-suggest: empty response from gemini');
      return [];
    }
    const parsed = JSON.parse(text) as { suggestions: TemplateSuggestion[] };
    const validIds = new Set(input.templates.map((t) => t.id));
    // Defense in depth: drop any id the model invented despite the prompt.
    const filtered = (parsed.suggestions ?? []).filter((s) => validIds.has(s.templateId));
    return filtered.slice(0, input.limit);
  } catch (err) {
    log.error('template-suggest: gemini failed', { err: (err as Error).message });
    return [];
  }
}

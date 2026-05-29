/* Live API test for the Step 3.5 evidence layer (suggestEvidence).
 *
 * Unlike the other harnesses this one does NOT need audio or the HTTP stack —
 * it calls the Gemini-backed suggestEvidence() directly against the LIVE model
 * with two realistic, fully-documented A&Ps and asserts:
 *   1. Valid shape on every suggestion (recommendation / rationale /
 *      guidelineSource / strength / category / sources[]).
 *   2. strength ∈ {strong,moderate,weak,informational}; category ∈ allowed set.
 *   3. Every sources[] index is in range of the supplied transcript.
 *   4. At least one suggestion comes back for a guideline-rich scenario.
 *   5. The model anchored at least some suggestions to the transcript.
 *
 * Requires a live Gemini credential, same as the pipeline:
 *   • dev:  GOOGLE_AI_API_KEY=...            node e2e/evidence-live.mjs
 *   • prod: GOOGLE_GENAI_VERTEX=true GOOGLE_CLOUD_PROJECT=... (ADC)
 *
 * Build the api first so the compiled service exists:
 *   (cd apps/api && npm run build)
 */
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const distGemini = resolve(here, '../apps/api/dist/services/gemini.js');

if (!existsSync(distGemini)) {
  console.error('✗ apps/api/dist not found. Build the api first:\n    (cd apps/api && npm run build)');
  process.exit(2);
}
if (!process.env.GOOGLE_AI_API_KEY && !(process.env.GOOGLE_GENAI_VERTEX === 'true' && process.env.GOOGLE_CLOUD_PROJECT)) {
  console.error('✗ No Gemini credential. Set GOOGLE_AI_API_KEY=... (dev) or GOOGLE_GENAI_VERTEX=true + GOOGLE_CLOUD_PROJECT=... (prod).');
  process.exit(2);
}

const { suggestEvidence } = await import(pathToFileURL(distGemini).href);

const ALLOWED_STRENGTH = new Set(['strong', 'moderate', 'weak', 'informational']);
const ALLOWED_CATEGORY = new Set(['screening', 'treatment', 'monitoring', 'workup', 'referral', 'counseling', 'safety']);

const scenarios = [
  {
    name: 'Uncontrolled T2DM + HTN, current smoker (guideline-rich)',
    input: {
      patientAge: 58, patientSex: 'M',
      problems: ['Type 2 diabetes mellitus', 'Essential hypertension'],
      hpi: '58M with type 2 diabetes and hypertension here for follow-up. Reports polyuria and fatigue. Admits poor adherence to metformin. Smokes one pack per day for 30 years. No chest pain. Home BP readings around 150/95.',
      assessment: [
        'Type 2 diabetes mellitus, uncontrolled',
        'Essential hypertension, uncontrolled',
        'Tobacco use disorder',
      ],
      plan: [
        'Continue metformin 1000 mg BID, reinforce adherence',
        'Recheck blood pressure today',
      ],
      transcript: [
        { speaker: 'DOCTOR', text: 'How have your sugars been?' },
        { speaker: 'PATIENT', text: 'Honestly I have not been taking the metformin every day.' },
        { speaker: 'PATIENT', text: 'I am peeing a lot and really tired.' },
        { speaker: 'DOCTOR', text: 'And you are still smoking about a pack a day?' },
        { speaker: 'PATIENT', text: 'Yeah, about a pack, for thirty years now.' },
        { speaker: 'DOCTOR', text: 'Your home pressures are running around 150 over 95.' },
      ],
    },
  },
  {
    name: 'Thin note — model should add little or nothing',
    input: {
      patientAge: 24, patientSex: 'F',
      problems: [],
      hpi: '24F with a paper cut on the left index finger. No other complaints.',
      assessment: ['Superficial laceration, left index finger'],
      plan: ['Bandage, keep clean and dry'],
      transcript: [
        { speaker: 'PATIENT', text: 'I got a paper cut, it is nothing really.' },
        { speaker: 'DOCTOR', text: 'Let us clean it and put a bandage on.' },
      ],
    },
  },
];

let failed = 0;

for (const sc of scenarios) {
  console.log(`\n=== ${sc.name} ===`);
  const t0 = Date.now();
  let out;
  try {
    out = await suggestEvidence(sc.input);
  } catch (err) {
    console.error(`✗ suggestEvidence threw: ${err.message}`);
    failed++;
    continue;
  }
  const ms = Date.now() - t0;
  const maxIdx = sc.input.transcript.length - 1;
  console.log(`  ${out.evidence.length} suggestion(s) in ${ms} ms`);

  let anchored = 0;
  for (const e of out.evidence) {
    const problems = [];
    if (!e.recommendation || e.recommendation.length < 4) problems.push('empty recommendation');
    if (!ALLOWED_STRENGTH.has(e.strength)) problems.push(`bad strength "${e.strength}"`);
    if (!ALLOWED_CATEGORY.has(e.category)) problems.push(`bad category "${e.category}"`);
    if (!Array.isArray(e.sources)) problems.push('sources not array');
    else {
      for (const s of e.sources) {
        if (!Number.isInteger(s) || s < 0 || s > maxIdx) problems.push(`source idx ${s} out of range 0..${maxIdx}`);
      }
      if (e.sources.length > 0) anchored++;
    }
    const tag = problems.length ? '✗' : '•';
    console.log(`  ${tag} [${e.strength}/${e.category}] ${e.recommendation}`);
    console.log(`      ${e.guidelineSource}  · sources ${JSON.stringify(e.sources)}`);
    if (e.rationale) console.log(`      ${e.rationale}`);
    if (problems.length) { console.error(`      PROBLEMS: ${problems.join('; ')}`); failed++; }
  }

  // Scenario 1 is guideline-rich: expect at least one suggestion, with anchoring.
  if (sc.name.startsWith('Uncontrolled')) {
    if (out.evidence.length === 0) { console.error('  ✗ expected ≥1 suggestion for a guideline-rich note'); failed++; }
    if (anchored === 0) { console.error('  ✗ expected at least one suggestion anchored to the transcript'); failed++; }
  }
}

if (failed > 0) {
  console.error(`\n✗ evidence-live: ${failed} check(s) failed`);
  process.exit(1);
}
console.log('\n✓ evidence-live: all checks passed');

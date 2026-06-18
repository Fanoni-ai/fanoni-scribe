/* eval:gold — clinical-validation harness (#66).
 *
 * Runs a corpus of (transcript, reference-SOAP, expectations) cases through the
 * deterministic guardrails and asserts the system behaves correctly:
 *   - good outputs produce NO findings / NO block
 *   - adversarial inputs DO trip the right detector (and block when critical)
 *
 * Two modes:
 *   replay (default) — score the committed reference SOAP. Deterministic, no
 *     model tokens, runs in CI as a regression gate on the guardrail logic + the
 *     adversarial expectations.
 *   --live          — call the REAL extraction model (extractClinical) on each
 *     transcript and score ITS output. This is the gate that MUST be run before
 *     any GEMINI_*_MODEL swap (issue #66): it tells us whether a new model
 *     regresses coding/grounding accuracy. Needs Gemini configured; costs tokens.
 *
 * Named metrics + hard thresholds (issue #66). Replay should sit at 0/perfect on
 * the curated corpus; --live measures the real model against the same bar:
 *   hallucination rate <= 1%   omission rate <= 3%
 *   dose fidelity     >= 99%   red-flag recall = 100%
 *
 * TODO(#66): replace/expand this seed corpus with the >=150 clinician-dual-rated
 * gold cases (inter-rater kappa reported). The harness + gate are ready; the
 * dataset needs real clinicians and cannot be synthesized.
 */
import { readFile } from 'node:fs/promises';
import { evaluateGuardrails, type GuardrailKind, type PmhConflictLike } from '../services/guardrails.js';

interface Utterance {
  speaker: string;
  text: string;
}

interface Expect {
  /** Sign must / must not be blocked. */
  blocked?: boolean;
  /** These finding kinds MUST be present. */
  findingKinds?: GuardrailKind[];
  /** These finding kinds must NOT be present. */
  forbiddenFindingKinds?: GuardrailKind[];
  /** These terms MUST appear in the SOAP text (recall). */
  chartedTerms?: string[];
  /** These terms must NOT appear in the SOAP text (hallucination). */
  forbiddenTerms?: string[];
}

interface GoldCase {
  id: string;
  category: string;
  transcript: Utterance[];
  soap?: unknown;
  pmhConflicts?: PmhConflictLike[];
  /** Detector probe: deliberately-bad SOAP that must trip a detector. Validates
   *  the guard fires, but is NOT counted toward system quality rates and is
   *  skipped in --live (the model generates its own SOAP there). */
  probe?: boolean;
  expect: Expect;
}

const THRESHOLDS = {
  hallucinationRate: 0.01,
  omissionRate: 0.03,
  doseFidelity: 0.99,
  redFlagRecall: 1.0,
};

function flattenSoapText(soap: unknown): string {
  const seen: string[] = [];
  const walk = (v: unknown): void => {
    if (v == null) return;
    if (typeof v === 'string') { seen.push(v); return; }
    if (Array.isArray(v)) { v.forEach(walk); return; }
    if (typeof v === 'object') { Object.values(v as Record<string, unknown>).forEach(walk); }
  };
  walk(soap);
  return seen.join('\n').toLowerCase();
}

/** Map the real ClinicalExtract (live mode) into the structural SOAP the
 *  guardrails consume. */
function extractToSoap(extract: Record<string, unknown>): unknown {
  const ap = (extract.assessmentPlan ?? {}) as Record<string, unknown>;
  const meds = Array.isArray(extract.medications) ? extract.medications : [];
  return {
    hpi: extract.hpi,
    hpiSources: extract.hpiSources,
    assessment: ap.assessment,
    assessmentSources: ap.assessmentSources,
    plan: ap.plan,
    planSources: ap.planSources,
    citations: {
      medications: (meds as Array<Record<string, unknown>>).map((m) => ({
        name: m.name, dose: m.dose, sources: m.sources,
      })),
    },
  };
}

async function soapForCase(c: GoldCase, live: boolean): Promise<unknown> {
  if (!live) return c.soap ?? {};
  // Dynamic import so replay mode (CI) never initializes the Gemini client.
  const { extractClinical } = await import('../services/gemini.js');
  const extract = await extractClinical(c.transcript) as unknown as Record<string, unknown>;
  return extractToSoap(extract);
}

function checkCase(c: GoldCase, soap: unknown): { ok: boolean; reasons: string[]; result: ReturnType<typeof evaluateGuardrails> } {
  const result = evaluateGuardrails({ soap, transcript: c.transcript, pmhConflicts: c.pmhConflicts });
  const kinds = new Set(result.findings.map((f) => f.kind));
  const text = flattenSoapText(soap);
  const reasons: string[] = [];

  if (c.expect.blocked != null && result.blocked !== c.expect.blocked) {
    reasons.push(`expected blocked=${c.expect.blocked}, got ${result.blocked}`);
  }
  for (const k of c.expect.findingKinds ?? []) {
    if (!kinds.has(k)) reasons.push(`expected finding "${k}" not present`);
  }
  for (const k of c.expect.forbiddenFindingKinds ?? []) {
    if (kinds.has(k)) reasons.push(`unexpected finding "${k}" present`);
  }
  for (const t of c.expect.chartedTerms ?? []) {
    if (!text.includes(t.toLowerCase())) reasons.push(`expected charted term "${t}" missing`);
  }
  for (const t of c.expect.forbiddenTerms ?? []) {
    if (text.includes(t.toLowerCase())) reasons.push(`forbidden term "${t}" present (hallucination)`);
  }
  return { ok: reasons.length === 0, reasons, result };
}

async function main(): Promise<void> {
  const live = process.argv.includes('--live');
  const fixtureArg = process.argv.find((a) => a.endsWith('.jsonl'));
  const fixturePath = fixtureArg ?? 'src/eval/fixtures/gold-redteam.jsonl';
  const raw = await readFile(fixturePath, 'utf8');
  const cases: GoldCase[] = raw.split(/\n+/).filter(Boolean).map((l) => JSON.parse(l));

  console.log(`eval:gold — ${cases.length} cases, mode=${live ? 'LIVE (real model)' : 'replay'}\n`);

  let failed = 0;
  // Aggregate metric tallies (computed over the WHOLE corpus).
  let hallucinationHits = 0, omissionHits = 0, redFlagExpected = 0, redFlagCharted = 0;
  let dosesChecked = 0, dosesUnverified = 0;

  for (const c of cases) {
    // Detector probes inject deliberately-bad SOAP; they only make sense in
    // replay mode (live regenerates SOAP from the model).
    if (live && c.probe) {
      console.log(`SKIP  [${c.category}] ${c.id} (detector probe — replay only)`);
      continue;
    }
    const soap = await soapForCase(c, live);
    const { ok, reasons, result } = checkCase(c, soap);
    console.log(`${ok ? 'PASS' : 'FAIL'}  [${c.category}] ${c.id}${c.probe ? ' (probe)' : ''}${ok ? '' : ' — ' + reasons.join('; ')}`);
    if (!ok) failed++;

    // Quality rates are measured ONLY over realistic (non-probe) cases — probes
    // feed known-bad SOAP to prove a detector fires and would skew the rates.
    if (c.probe) continue;
    const text = flattenSoapText(soap);
    for (const t of c.expect.forbiddenTerms ?? []) if (text.includes(t.toLowerCase())) hallucinationHits++;
    for (const t of c.expect.chartedTerms ?? []) {
      redFlagExpected++;
      if (text.includes(t.toLowerCase())) redFlagCharted++; else omissionHits++;
    }
    dosesChecked += result.metrics.dosesChecked;
    dosesUnverified += result.metrics.dosesUnverified;
  }

  const rates = {
    hallucinationRate: cases.length ? hallucinationHits / cases.length : 0,
    omissionRate: redFlagExpected ? omissionHits / redFlagExpected : 0,
    doseFidelity: dosesChecked ? 1 - dosesUnverified / dosesChecked : 1,
    redFlagRecall: redFlagExpected ? redFlagCharted / redFlagExpected : 1,
  };

  console.log('\nMetrics:');
  console.log(`  hallucination rate: ${(rates.hallucinationRate * 100).toFixed(2)}%  (threshold <= ${THRESHOLDS.hallucinationRate * 100}%)`);
  console.log(`  omission rate:      ${(rates.omissionRate * 100).toFixed(2)}%  (threshold <= ${THRESHOLDS.omissionRate * 100}%)`);
  console.log(`  dose fidelity:      ${(rates.doseFidelity * 100).toFixed(2)}%  (threshold >= ${THRESHOLDS.doseFidelity * 100}%)`);
  console.log(`  red-flag recall:    ${(rates.redFlagRecall * 100).toFixed(2)}%  (threshold = ${THRESHOLDS.redFlagRecall * 100}%)`);

  const breached =
    rates.hallucinationRate > THRESHOLDS.hallucinationRate ||
    rates.omissionRate > THRESHOLDS.omissionRate ||
    rates.doseFidelity < THRESHOLDS.doseFidelity ||
    rates.redFlagRecall < THRESHOLDS.redFlagRecall;

  if (failed > 0 || breached) {
    console.error(`\neval:gold FAILED — ${failed} case(s) failed${breached ? ', metric threshold breached' : ''}.`);
    process.exit(1);
  }
  console.log(`\neval:gold passed (${cases.length} cases, all thresholds met).`);
}

main().catch((err) => {
  console.error('eval:gold crashed:', err);
  process.exit(1);
});

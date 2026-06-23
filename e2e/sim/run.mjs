/* Simulation runner (issue #57 §4a) — drives ONE scenario through the
 * REAL pipeline against a running stack and asserts its criteria.
 *
 *   E2E_BASE_URL=http://localhost:8088 \
 *   OWNER_EMAIL=admin@fanoni.local OWNER_PASSWORD=... \
 *   node e2e/sim/run.mjs e2e/sim/scenarios/htn-t2dm-chest-pain.scenario.mjs
 *
 * Steps (the canonical pattern extracted from the legacy probe scripts):
 *   login → create patient → create visit (+mode) → seed consent
 *   (/api/_test/sign-consent) → synthesize + upload audio → transcribe →
 *   poll to draft|signed|error → fetch visit → evaluate criteria →
 *   write JSON report (e2e/sim/.reports/<id>.json) → exit 0/1.
 *
 * Costs real Gemini tokens (+ Comprehend if ICD10_AUGMENT_AWS=true):
 * run on demand, not in default CI.
 */
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { synthesize } from './synth.mjs';
import { evaluate, provenanceTally } from './assert.mjs';

const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:8088';
const EMAIL = process.env.OWNER_EMAIL ?? 'admin@fanoni.local';
const PASS = process.env.OWNER_PASSWORD;
const POLL_MS = 3000, POLL_MAX_MS = 300_000;

if (!PASS) { console.error('Set OWNER_PASSWORD'); process.exit(2); }
const scenarioPath = process.argv[2];
if (!scenarioPath) { console.error('usage: node e2e/sim/run.mjs <scenario.mjs>'); process.exit(2); }

const { default: scenario } = await import(resolve(scenarioPath));
const reportDir = join(dirname(fileURLToPath(import.meta.url)), '.reports');
mkdirSync(reportDir, { recursive: true });

const j = (r) => r.json();
const api = async (path, opts = {}) => {
  const res = await fetch(`${BASE}/api${path}`, {
    ...opts,
    headers: { ...(opts.body && !(opts.body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}), ...(opts.headers ?? {}) },
    body: opts.body && !(opts.body instanceof FormData) ? JSON.stringify(opts.body) : opts.body,
  });
  if (!res.ok && !opts.allowFail) throw new Error(`${opts.method ?? 'GET'} ${path} → ${res.status}: ${await res.text()}`);
  return res;
};

const step = (m) => console.log(`\n>>> ${m}`);

// ── 1. login ────────────────────────────────────────────────────────────
step(`login ${EMAIL} @ ${BASE}`);
const { accessToken } = await api('/auth/login', { method: 'POST', body: { email: EMAIL, password: PASS } }).then(j);
const H = { Authorization: `Bearer ${accessToken}` };

// ── 2. patient + visit + consent ───────────────────────────────────────
step('seed patient + visit + consent');
const mrn = `SIM-${scenario.id.slice(0, 12)}-${Date.now().toString(36)}`;
const patient = await api('/patients', { method: 'POST', headers: H, body: { mrn, ...scenario.patient } }).then(j);
const visit = await api('/visits', { method: 'POST', headers: H, body: { patientId: patient.id, chiefComplaint: scenario.chiefComplaint } }).then(j);
if (scenario.mode && scenario.mode !== 'record') {
  await api(`/visits/${visit.id}`, { method: 'PATCH', headers: H, body: { mode: scenario.mode } });
}
await api('/_test/sign-consent', { method: 'POST', headers: H, body: { patientId: patient.id } });
console.log(`  patient=${patient.id} visit=${visit.id} mode=${scenario.mode ?? 'record'}`);

// ── 3. synthesize + upload + transcribe ────────────────────────────────
step('synthesize audio (macOS say)');
const wavPath = await synthesize(resolve(scenarioPath));
const wav = readFileSync(wavPath);
console.log(`  ${wavPath} (${(wav.length / 1024).toFixed(0)} KiB)`);

step('upload + enqueue pipeline');
const fd = new FormData();
fd.append('audio', new Blob([wav], { type: 'audio/wav' }), `${scenario.id}.wav`);
await api(`/visits/${visit.id}/audio`, { method: 'POST', headers: H, body: fd });
await api(`/visits/${visit.id}/transcribe`, { method: 'POST', headers: H });

// ── 4. poll ────────────────────────────────────────────────────────────
step(`poll (every ${POLL_MS / 1000}s, max ${POLL_MAX_MS / 1000}s)`);
let v, t0 = Date.now();
for (;;) {
  await new Promise((r) => setTimeout(r, POLL_MS));
  v = await api(`/visits/${visit.id}`, { headers: H }).then(j);
  process.stdout.write(` ${v.status}`);
  if (['draft', 'signed', 'error'].includes(v.status)) break;
  if (Date.now() - t0 > POLL_MAX_MS) { console.error('\npipeline timeout'); process.exit(1); }
}
console.log(`\n  pipeline finished in ${Math.round((Date.now() - t0) / 1000)}s → ${v.status}`);
if (v.status === 'error') { console.error('pipeline errored'); process.exit(1); }

// ── 5. evaluate criteria ───────────────────────────────────────────────
step('evaluate criteria');
const { results, passed } = evaluate(scenario, v);
for (const r of results) {
  console.log(`  ${r.pass ? 'PASS' : 'FAIL'}  ${r.name}${r.detail ? ` — ${r.detail}` : ''}`);
}
console.log(`  provenance: ${JSON.stringify(provenanceTally(v))}`);

// ── 6. report + cleanup ────────────────────────────────────────────────
const soap = v.soap ?? {};
const report = {
  scenario: scenario.id, base: BASE, visitId: visit.id, status: v.status,
  pipelineSeconds: Math.round((Date.now() - t0) / 1000),
  utterances: (v.transcript ?? []).length,
  icd10: (soap.icd10 ?? []).map(({ code, display, confidence, source }) => ({ code, display, confidence, source })),
  results, passed, at: new Date().toISOString(),
};
const reportPath = join(reportDir, `${scenario.id}.json`);
writeFileSync(reportPath, JSON.stringify(report, null, 2));

console.log(`\n${'═'.repeat(60)}\n  ${passed ? 'SCENARIO PASSED' : 'SCENARIO FAILED'} — ${results.filter((r) => r.pass).length}/${results.length} checks`);
console.log(`  report: ${reportPath}\n  visit:  ${BASE}/web/visits/${visit.id}\n${'═'.repeat(60)}`);
process.exit(passed ? 0 : 1);

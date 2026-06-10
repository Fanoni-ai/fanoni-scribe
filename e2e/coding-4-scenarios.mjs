/* 4 diverse specialty scenarios in parallel — proof the codes come from
 * a live AI reasoning each time, not a hardcoded list. */
import { chromium } from 'playwright';
import { readFile } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';

const BASE  = 'http://localhost:8088';
const EMAIL = 'admin@fanoni.local';
const PASS  = 'test-admin-001';
const VISIT_TIMEOUT_MS = Number(process.env.E2E_CODING_TIMEOUT_MS ?? 420_000);

const scenarios = [
  {
    id: 'peds', audio: '/tmp/scribe-audio/peds.wav', cc: 'febrile seizure age 2',
    expectAny: [/R56/, /R50/, /H66/], expectCodes: ['R56.00'], expectCpt: [], traps: [],
  },
  {
    id: 'surg', audio: '/tmp/scribe-audio/surg.wav', cc: 'RLQ abdominal pain',
    expectAny: [/K35/, /R10/], expectCpt: ['74177', '96360', '96374', '81025'], forbidCpt: ['96375'], traps: [],
  },
  {
    id: 'psych', audio: '/tmp/scribe-audio/psych.wav', cc: 'severe depression follow-up',
    expectAny: [/F32/, /F33/, /R45/], expectCodes: ['F33.2', 'R45.851'], expectCpt: ['96127'],
    traps: [{name:'no MS hallucination', term: 'multiple sclerosis'}],
  },
  {
    id: 'anaph', audio: '/tmp/scribe-audio/anaph.wav', cc: 'anaphylaxis post-shellfish',
    expectAny: [/T78\.2/, /T78\.0/, /T63/], expectCpt: ['96372', '96374', '96375', '94640', '96360'], traps: [],
  },
];

const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext();
const page = await ctx.newPage();
await page.goto(`${BASE}/login`);
await page.locator('#email').fill(EMAIL);
await page.locator('#password').fill(PASS);
await page.getByRole('button', { name: /sign in|log in/i }).click();
await page.waitForURL((u) => !/\/login(\?|$)/.test(u.pathname), { timeout: 15_000 });
const token = await page.evaluate(async () => (await (await fetch('/api/auth/refresh', { method: 'POST', credentials: 'include' })).json()).accessToken);
const req = page.context().request;
const auth = { Authorization: `Bearer ${token}` };

async function expectJson(label, response) {
  const body = await response.text();
  if (!response.ok()) {
    throw new Error(`${label} failed: HTTP ${response.status()} ${body.slice(0, 500)}`);
  }
  try {
    return JSON.parse(body);
  } catch (err) {
    throw new Error(`${label} returned non-JSON: HTTP ${response.status()} ${body.slice(0, 500)}`);
  }
}

async function runOne(s) {
  const pat = await expectJson(`${s.id}: create patient`, await req.post(`${BASE}/api/patients`, {
    headers: auth,
    data: { mrn: `${s.id.toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
            name: 'Test Patient', dob: '1990-01-01', sex: 'F' },
  }));
  const visit = await expectJson(`${s.id}: create visit`, await req.post(`${BASE}/api/visits`, { headers: auth,
    data: { patientId: pat.id, chiefComplaint: s.cc } }));
  await expectJson(`${s.id}: sign test consent`, await req.post(`${BASE}/api/_test/sign-consent`, { headers: auth, data: { patientId: pat.id } }));
  const bytes = await readFile(s.audio);
  await expectJson(`${s.id}: upload audio`, await req.post(`${BASE}/api/visits/${visit.id}/audio`, {
    headers: auth, multipart: { audio: { name: `${s.id}.wav`, mimeType: 'audio/wav', buffer: bytes } },
  }));
  await expectJson(`${s.id}: start transcribe`, await req.post(`${BASE}/api/visits/${visit.id}/transcribe`, { headers: auth }));
  const t0 = Date.now();
  let v;
  while (Date.now() - t0 < VISIT_TIMEOUT_MS) {
    v = await expectJson(`${s.id}: poll visit ${visit.id}`, await req.get(`${BASE}/api/visits/${visit.id}`, { headers: auth }));
    if (v.status === 'draft' || v.status === 'signed') break;
    await sleep(2_000);
  }
  const ms = Date.now() - t0;
  return { s, visit, v, ms, patientId: pat.id };
}

console.log('Kicking off 4 scenarios in parallel…');
const t0 = Date.now();
const results = await Promise.all(scenarios.map(runOne));
console.log(`All 4 completed in ${Math.round((Date.now() - t0) / 1000)}s total.\n`);

let failures = 0;
function fail(msg) {
  failures++;
  console.log(`ASSERTION FAILED: ${msg}`);
}

for (const { s, v, ms, visit } of results) {
  console.log('═══════════════════════════════════════════════════════════════');
  console.log(`  ${s.id.toUpperCase()}  · ${s.cc}  · ${Math.round(ms/1000)}s  · visit ${visit.id}`);
  console.log('═══════════════════════════════════════════════════════════════');
  console.log(`status: ${v.status}    em: ${v.soap?.em || '(empty)'}`);
  if (v.status !== 'draft' && v.status !== 'signed') {
    fail(`${s.id}: visit did not complete within ${Math.round(VISIT_TIMEOUT_MS / 1000)}s (status ${v.status})`);
  }
  console.log(`chief complaint: ${v.soap?.chiefComplaint}`);
  console.log(`assessment:`);
  for (const a of v.soap?.assessment ?? []) console.log(`  • ${a}`);
  console.log(`icd-10 (${(v.soap?.icd10 ?? []).length}):`);
  for (const c of v.soap?.icd10 ?? []) {
    console.log(`  ${c.code.padEnd(10)} ${c.display.padEnd(54)} ${c.confidence}`);
  }
  console.log(`cpt (${(v.soap?.cpt ?? []).length}):`);
  for (const c of v.soap?.cpt ?? []) {
    const codeStr = c.code + (c.modifier ? `-${c.modifier}` : '');
    console.log(`  ${codeStr.padEnd(10)} ${c.display}`);
  }
  // expected coverage check
  const codes = (v.soap?.icd10 ?? []).map((c) => c.code).join(' ');
  const matched = s.expectAny.some((r) => r.test(codes));
  console.log(`expected family any of ${s.expectAny.map(String).join(', ')}: ${matched ? '✓' : '✗'}`);
  if (!matched) fail(`${s.id}: missing expected ICD-10 family`);
  for (const code of s.expectCodes ?? []) {
    if (!(v.soap?.icd10 ?? []).some((c) => c.code === code)) fail(`${s.id}: missing ICD-10 ${code}`);
  }
  const cpts = (v.soap?.cpt ?? []).map((c) => c.code);
  for (const code of s.expectCpt ?? []) {
    if (!cpts.includes(code)) fail(`${s.id}: missing CPT ${code}`);
  }
  for (const code of s.forbidCpt ?? []) {
    if (cpts.includes(code)) fail(`${s.id}: forbidden CPT ${code} present`);
  }
  // hallucination traps
  const allTxt = JSON.stringify(v.soap ?? {}).toLowerCase();
  for (const t of s.traps) {
    const hit = allTxt.includes(t.term.toLowerCase());
    console.log(`trap "${t.name}" (must NOT contain "${t.term}"): ${hit ? '✗ FAIL' : '✓ PASS'}`);
    if (hit) fail(`${s.id}: hallucination trap "${t.term}" present`);
  }
  console.log('');
}

await browser.close();
if (failures > 0) {
  console.error(`Coding regression suite failed with ${failures} assertion(s).`);
  process.exit(1);
}
console.log('Coding regression suite passed.');

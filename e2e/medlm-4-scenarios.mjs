/* 4 diverse specialty scenarios in parallel — proof the codes come from
 * a live AI reasoning each time, not a hardcoded list. */
import { chromium } from 'playwright';
import { readFile } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';

const BASE  = 'http://localhost:8088';
const EMAIL = 'admin@fanoni.local';
const PASS  = 'test-admin-001';

const scenarios = [
  { id: 'peds',  audio: '/tmp/scribe-audio/peds.wav',  cc: 'febrile seizure age 2',          expectAny: [/R56/, /R50/, /H66/], traps: [] },
  { id: 'surg',  audio: '/tmp/scribe-audio/surg.wav',  cc: 'RLQ abdominal pain',             expectAny: [/K35/, /R10/],         traps: [] },
  { id: 'psych', audio: '/tmp/scribe-audio/psych.wav', cc: 'severe depression follow-up',    expectAny: [/F32/, /F33/, /R45/], traps: [{name:'no MS hallucination', term: 'multiple sclerosis'}] },
  { id: 'anaph', audio: '/tmp/scribe-audio/anaph.wav', cc: 'anaphylaxis post-shellfish',     expectAny: [/T78\.2/, /T78\.0/, /T63/], traps: [] },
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

async function runOne(s) {
  const pat = await req.post(`${BASE}/api/patients`, {
    headers: auth,
    data: { mrn: `${s.id.toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
            name: 'Test Patient', dob: '1990-01-01', sex: 'F' },
  }).then((r) => r.json());
  const visit = await req.post(`${BASE}/api/visits`, { headers: auth,
    data: { patientId: pat.id, chiefComplaint: s.cc } }).then((r) => r.json());
  await req.post(`${BASE}/api/_test/sign-consent`, { headers: auth, data: { patientId: pat.id } });
  const bytes = await readFile(s.audio);
  await req.post(`${BASE}/api/visits/${visit.id}/audio`, {
    headers: auth, multipart: { audio: { name: `${s.id}.wav`, mimeType: 'audio/wav', buffer: bytes } },
  });
  await req.post(`${BASE}/api/visits/${visit.id}/transcribe`, { headers: auth });
  const t0 = Date.now();
  let v;
  while (Date.now() - t0 < 240_000) {
    v = await req.get(`${BASE}/api/visits/${visit.id}`, { headers: auth }).then((r) => r.json());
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

for (const { s, v, ms, visit } of results) {
  console.log('═══════════════════════════════════════════════════════════════');
  console.log(`  ${s.id.toUpperCase()}  · ${s.cc}  · ${Math.round(ms/1000)}s  · visit ${visit.id}`);
  console.log('═══════════════════════════════════════════════════════════════');
  console.log(`status: ${v.status}    em: ${v.soap?.em || '(empty)'}`);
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
  // hallucination traps
  const allTxt = JSON.stringify(v.soap ?? {}).toLowerCase();
  for (const t of s.traps) {
    const hit = allTxt.includes(t.term.toLowerCase());
    console.log(`trap "${t.name}" (must NOT contain "${t.term}"): ${hit ? '✗ FAIL' : '✓ PASS'}`);
  }
  console.log('');
}

await browser.close();

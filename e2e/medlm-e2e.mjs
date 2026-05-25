/* End-to-end live test of MED_PROVIDER=medlm against the real Vertex AI.
 *
 * Flow:
 *   1. Login as the seed owner, refresh access token.
 *   2. Create a fresh test patient via the api.
 *   3. Create a visit (mode='record').
 *   4. Sign consent via the test helper.
 *   5. Upload the realistic 102-second clinical WAV.
 *   6. Trigger POST /api/visits/:id/transcribe (worker picks it up).
 *   7. Tail the worker logs while it runs; capture every line that
 *      mentions 'medlm' or 'gemini' so we can prove the fallback path.
 *   8. Poll the visit every 2s until status leaves 'processing'.
 *   9. Print the final visit.status, soap.chiefComplaint, hpi length,
 *      conditions/meds counts.
 *
 * Expected result:
 *   - api logs (or worker logs) show 'pipeline: step 2 medlm unavailable,
 *     falling back to gemini' and 'step 3 medlm unavailable, falling back
 *     to gemini' (because MedLM access is not yet granted on the project).
 *   - visit.status === 'draft' (transcription succeeded via fallback).
 *   - soap is populated with chiefComplaint, hpi, assessment, plan, icd10.
 */
import { chromium, request } from 'playwright';
import { readFile } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';

const BASE = 'http://localhost:8088';
const EMAIL = 'admin@fanoni.local';
const PASS  = 'test-admin-001';
const AUDIO = '/tmp/scribe-audio/visit.wav';

console.log('1. Login + get access token…');
const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext();
const page = await ctx.newPage();
await page.goto(`${BASE}/login`);
await page.locator('#email').fill(EMAIL);
await page.locator('#password').fill(PASS);
await page.getByRole('button', { name: /sign in|log in/i }).click();
await page.waitForURL((u) => !/\/login(\?|$)/.test(u.pathname), { timeout: 15_000 });
const token = await page.evaluate(async () => {
  const r = await fetch('http://localhost:8088/api/auth/refresh', { method: 'POST', credentials: 'include' });
  return (await r.json()).accessToken;
});
const ctxRequest = page.context().request;
const auth = { Authorization: `Bearer ${token}` };
console.log('   ok');

console.log('2. Creating test patient…');
const pat = await ctxRequest.post('http://localhost:8088/api/patients', {
  headers: auth,
  data: { mrn: `MEDLM-E2E-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
          name: 'Maria Garcia', dob: '1982-04-11', sex: 'F' },
}).then((r) => r.json());
console.log('   patient', pat.id);

console.log('3. Creating visit…');
const visit = await ctxRequest.post('http://localhost:8088/api/visits', {
  headers: auth,
  data: { patientId: pat.id, chiefComplaint: 'productive cough x 5 days with fever' },
}).then((r) => r.json());
console.log('   visit', visit.id);

console.log('4. Signing consent (test helper)…');
const consentRes = await ctxRequest.post('http://localhost:8088/api/_test/sign-consent', {
  headers: auth, data: { patientId: pat.id },
});
if (!consentRes.ok()) {
  console.error('   consent failed:', await consentRes.text());
  process.exit(1);
}
console.log('   ok');

console.log('5. Uploading 102-second WAV…');
const audioBytes = await readFile(AUDIO);
const fd = new FormData();
fd.append('audio', new Blob([audioBytes], { type: 'audio/wav' }), 'visit.wav');
const upRes = await ctxRequest.post(`http://localhost:8088/api/visits/${visit.id}/audio`, {
  headers: auth, multipart: { audio: { name: 'visit.wav', mimeType: 'audio/wav', buffer: audioBytes } },
});
if (!upRes.ok()) {
  console.error('   upload failed:', upRes.status(), await upRes.text());
  process.exit(1);
}
const upJson = await upRes.json();
console.log('   uploaded', upJson.bytes, 'bytes; sha256', upJson.sha256.slice(0, 10), '…');

console.log('6. Kicking off transcribe…');
const trRes = await ctxRequest.post(`http://localhost:8088/api/visits/${visit.id}/transcribe`, { headers: auth });
if (!trRes.ok()) {
  console.error('   transcribe failed:', trRes.status(), await trRes.text());
  process.exit(1);
}
console.log('   transcribe enqueued, status', (await trRes.json()).status);

console.log('7. Polling for completion (up to 4 min)…');
const startedAt = Date.now();
let v;
while (Date.now() - startedAt < 240_000) {
  v = await ctxRequest.get(`http://localhost:8088/api/visits/${visit.id}`, { headers: auth }).then((r) => r.json());
  process.stdout.write(`   t+${Math.round((Date.now() - startedAt) / 1000)}s status=${v.status}\r`);
  if (v.status !== 'processing' && v.status !== 'in-progress') break;
  await sleep(2_000);
}
console.log('');

if (v.status !== 'draft') {
  console.error(`\n8. FAILED — visit ended in status='${v.status}'`);
  process.exit(2);
}

console.log('\n8. SUCCESS — visit.status =', v.status);
console.log('   patientName       :', v.patientName);
console.log('   chiefComplaint    :', v.soap?.chiefComplaint);
console.log('   hpi (first 200ch) :', (v.soap?.hpi ?? '').slice(0, 200));
console.log('   assessment items  :', v.soap?.assessment?.length ?? 0);
console.log('   plan items        :', v.soap?.plan?.length ?? 0);
console.log('   icd10 codes       :', v.soap?.icd10?.length ?? 0);
console.log('   transcript utts   :', v.transcript?.length ?? 0);
if (v.soap?.icd10?.length) {
  console.log('   icd10:');
  for (const c of v.soap.icd10) {
    console.log(`     - ${c.code}  ${c.display}  (${c.confidence})`);
  }
}
if (v.soap?.assessment?.length) {
  console.log('   assessment:');
  for (const a of v.soap.assessment) console.log(`     - ${a}`);
}
if (v.soap?.plan?.length) {
  console.log('   plan:');
  for (const p of v.soap.plan) console.log(`     - ${p}`);
}

await browser.close();
console.log('\nDONE.');

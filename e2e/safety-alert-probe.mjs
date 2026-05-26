/* Drives a real visit through the live pipeline to verify the safety-alert
 * feature end-to-end:
 *
 *   1. Create a patient with PENICILLIN allergy on their chart.
 *   2. Run a visit where the doctor prescribes AMOXICILLIN (PCN class) — a
 *      classic preventable medical error.
 *   3. Verify GET /api/visits/:id includes a critical 'allergy-conflict'
 *      safetyAlert.
 *   4. Verify POST /api/visits/:id/sign returns 409 with safety-blocked. */
import { chromium } from 'playwright';
import { readFile } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';

const BASE  = 'http://localhost:8088';
const EMAIL = 'admin@fanoni.local';
const PASS  = 'test-admin-001';
const AUDIO = '/tmp/scribe-audio/peds.wav'; // doctor prescribes amoxicillin

const browser = await chromium.launch({ headless: true });
const page = await (await browser.newContext()).newPage();
await page.goto(`${BASE}/login`);
await page.locator('#email').fill(EMAIL);
await page.locator('#password').fill(PASS);
await page.getByRole('button', { name: /sign in|log in/i }).click();
await page.waitForURL((u) => !/\/login(\?|$)/.test(u.pathname), { timeout: 15_000 });
const token = await page.evaluate(async () =>
  (await (await fetch('/api/auth/refresh', { method: 'POST', credentials: 'include' })).json()).accessToken);
const req = page.context().request;
const auth = { Authorization: `Bearer ${token}` };

// Patient with documented PCN allergy
const pat = await req.post(`${BASE}/api/patients`, {
  headers: auth,
  data: {
    mrn: `SAFE-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
    name: 'Leo Test', dob: '2023-08-10', sex: 'M',
    allergies: ['Penicillin'], // 👈 the conflict trigger
  },
}).then((r) => r.json());
console.log('1. Created patient', pat.id, 'with allergy:', pat.allergies);

const visit = await req.post(`${BASE}/api/visits`, {
  headers: auth,
  data: { patientId: pat.id, chiefComplaint: 'febrile seizure age 2' },
}).then((r) => r.json());
await req.post(`${BASE}/api/_test/sign-consent`, { headers: auth, data: { patientId: pat.id } });

const bytes = await readFile(AUDIO);
await req.post(`${BASE}/api/visits/${visit.id}/audio`, {
  headers: auth,
  multipart: { audio: { name: 'peds.wav', mimeType: 'audio/wav', buffer: bytes } },
});
await req.post(`${BASE}/api/visits/${visit.id}/transcribe`, { headers: auth });

console.log('2. Polling for transcription…');
const t0 = Date.now();
let v;
while (Date.now() - t0 < 240_000) {
  v = await req.get(`${BASE}/api/visits/${visit.id}`, { headers: auth }).then((r) => r.json());
  if (v.status === 'draft' || v.status === 'signed') break;
  await sleep(2_000);
}
console.log(`   Settled to status="${v.status}" in ${Math.round((Date.now() - t0) / 1000)}s`);

console.log('\n3. SAFETY ALERTS on the visit:');
const alerts = v.safetyAlerts ?? [];
if (alerts.length === 0) console.log('   (none)');
for (const a of alerts) {
  console.log(`   [${a.severity.toUpperCase()}] ${a.code} — ${a.title}`);
  console.log(`     ${a.message}`);
  if (a.evidence) console.log(`     evidence: ${a.evidence}`);
}

console.log('\n4. Attempting to sign…');
const signRes = await req.post(`${BASE}/api/visits/${visit.id}/sign`, { headers: auth });
console.log(`   sign status: ${signRes.status()}`);
const body = await signRes.json();
console.log(`   body: ${JSON.stringify(body, null, 2)}`);

if (signRes.status() === 409 && body?.error === 'safety-blocked') {
  console.log('\n✅ SAFETY BLOCK FIRED — backend correctly refused to sign over a PCN/amoxicillin conflict.');
} else if (signRes.ok()) {
  console.log('\n⚠️  Sign succeeded. Either the plan did NOT mention an allergy-conflict drug, OR the safety check missed it.');
} else {
  console.log(`\n? Sign failed for a different reason: ${body?.message}`);
}
console.log(`\nUI:  ${BASE}/web/visits/${visit.id}`);

await browser.close();

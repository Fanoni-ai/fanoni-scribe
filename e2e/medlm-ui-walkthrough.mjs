/* Live end-to-end UI walkthrough for MED_PROVIDER=medlm.
 *
 *   1. Opens a real Chromium window
 *   2. Logs in as the seed owner
 *   3. Creates a fresh patient + visit via the API
 *   4. Uploads the realistic 102-second WAV
 *   5. Triggers transcribe
 *   6. Polls until done, then navigates the browser to the visit detail
 *      page so the SOAP + ICD-10 + transcript citations are visible.
 *   7. Dumps every coding-related field via the API so the user can see
 *      exactly what's populated (ICD-10, CPT, SNOMED-CT, E/M).
 *   8. Keeps the browser open until you close it. */
import { chromium } from 'playwright';
import { readFile } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';

const BASE  = 'http://localhost:8088';
const EMAIL = 'admin@fanoni.local';
const PASS  = 'test-admin-001';
const AUDIO = '/tmp/scribe-audio/visit.wav';

console.log('Launching Chromium…');
const browser = await chromium.launch({ headless: false, args: ['--window-size=1440,900'] });
const ctx = await browser.newContext({ viewport: null });
const page = await ctx.newPage();

await page.goto(`${BASE}/login`);
await page.locator('#email').fill(EMAIL);
await page.locator('#password').fill(PASS);
await page.getByRole('button', { name: /sign in|log in/i }).click();
await page.waitForURL((u) => !/\/login(\?|$)/.test(u.pathname), { timeout: 15_000 });
const token = await page.evaluate(async () => {
  const r = await fetch('/api/auth/refresh', { method: 'POST', credentials: 'include' });
  return (await r.json()).accessToken;
});
console.log('   logged in');

const req = page.context().request;
const auth = { Authorization: `Bearer ${token}` };

const pat = await req.post(`${BASE}/api/patients`, {
  headers: auth,
  data: { mrn: `LIVE-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
          name: 'Maria Garcia', dob: '1982-04-11', sex: 'F' },
}).then((r) => r.json());

const visit = await req.post(`${BASE}/api/visits`, {
  headers: auth,
  data: { patientId: pat.id, chiefComplaint: 'productive cough x 5 days with fever' },
}).then((r) => r.json());
console.log('   patient', pat.id, '· visit', visit.id);

const consent = await req.post(`${BASE}/api/_test/sign-consent`, { headers: auth, data: { patientId: pat.id } });
if (!consent.ok()) throw new Error('consent failed: ' + await consent.text());

console.log('Uploading the 102-second WAV…');
const audioBytes = await readFile(AUDIO);
const up = await req.post(`${BASE}/api/visits/${visit.id}/audio`, {
  headers: auth,
  multipart: { audio: { name: 'visit.wav', mimeType: 'audio/wav', buffer: audioBytes } },
});
if (!up.ok()) throw new Error('upload failed: ' + await up.text());
console.log('   uploaded', (await up.json()).bytes, 'bytes');

console.log('Triggering transcribe…');
await req.post(`${BASE}/api/visits/${visit.id}/transcribe`, { headers: auth });

// Open the visit page now — it polls and updates as the pipeline runs.
await page.goto(`${BASE}/web/visits/${visit.id}`);
console.log('Visit page is open — watching pipeline run live');

// Wait until SOAP is populated.
const startedAt = Date.now();
let v;
while (Date.now() - startedAt < 240_000) {
  v = await req.get(`${BASE}/api/visits/${visit.id}`, { headers: auth }).then((r) => r.json());
  process.stdout.write(`   t+${Math.round((Date.now() - startedAt) / 1000)}s status=${v.status}\r`);
  if (v.status === 'draft' || v.status === 'signed') break;
  await sleep(2_000);
}
console.log('\n');

// Also pull the clinical bundle so we can see written FHIR-shaped rows
// (conditions, allergies, meds), which is where SNOMED-CT codes land.
const bundle = await req.get(`${BASE}/api/visits/${visit.id}/clinical`, { headers: auth }).then((r) => r.json());

console.log('═══════════════════════════════════════════════════════════');
console.log('  MEDICAL CODING — what we actually got back from this run');
console.log('═══════════════════════════════════════════════════════════');
console.log('');
console.log(`Visit status: ${v.status}`);
console.log(`Pipeline time: ${Math.round((Date.now() - startedAt) / 1000)}s`);
console.log('');
console.log('── ICD-10 codes (soap.icd10) ──');
if (v.soap?.icd10?.length) {
  for (const c of v.soap.icd10) console.log(`  ${c.code.padEnd(8)} ${c.display}  (${c.confidence})`);
} else {
  console.log('  (none)');
}
console.log('');
console.log('── E/M level (soap.em) ──');
console.log(`  ${v.soap?.em || '(empty)'}`);
console.log('');
console.log('── CPT codes (soap.cpt) ──');
if (v.soap?.cpt?.length) {
  for (const c of v.soap.cpt) console.log(`  ${c.code.padEnd(8)} ${c.display}`);
} else {
  console.log('  (empty — CPT extraction not yet wired; only E/M is generated)');
}
console.log('');
console.log('── SNOMED-CT codes (conditions[].snomedCt) ──');
const withSnomed = (bundle.conditions ?? []).filter((c) => c.snomedCt);
if (withSnomed.length) {
  for (const c of withSnomed) console.log(`  ${(c.snomedCt || '?').padEnd(10)} ${c.display}`);
} else {
  console.log('  (none — Gemini did not return SNOMED-CT this time; opportunistic field, not always populated)');
}
console.log('');
console.log('── Conditions written as FHIR rows ──');
for (const c of bundle.conditions ?? []) {
  const code = c.code ? `${c.code}` : (c.snomedCt || '—');
  console.log(`  ${(code || '—').padEnd(10)} ${c.display}  [source: ${c.source}]`);
}
console.log('');
console.log('── Medications (FHIR rows) ──');
for (const m of bundle.medications ?? []) {
  console.log(`  ${m.name}${m.dose ? ' · ' + m.dose : ''}${m.frequency ? ' · ' + m.frequency : ''}`);
}
console.log('');
console.log('── Allergies (FHIR rows) ──');
for (const a of bundle.allergies ?? []) {
  console.log(`  ${a.substance}${a.reaction ? ' → ' + a.reaction : ''}${a.severity ? ' [' + a.severity + ']' : ''}`);
}
console.log('');
console.log(`Transcript: ${v.transcript?.length ?? 0} utterances`);
console.log('');
console.log('═══════════════════════════════════════════════════════════');
console.log(`  Live UI now at: ${BASE}/web/visits/${visit.id}`);
console.log('  The Chromium window is yours — explore the SOAP, click');
console.log('  the citation badges to jump to transcript utterances, etc.');
console.log('  Close the window when done.');
console.log('═══════════════════════════════════════════════════════════');

// Force the page to reload so the SOAP appears (some pages only fetch once).
await page.reload();

await new Promise((resolve) => {
  ctx.on('close', resolve);
  browser.on('disconnected', resolve);
});
console.log('Browser closed.');

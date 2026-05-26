/* Live UI walkthrough — opens a real Chromium window, logs in, drives the
 * trap-case audio through the pipeline, and parks the browser on the visit
 * detail page so you can see the AWS provenance badges, the safety alerts,
 * and the Comprehend-augmented ICD-10 list rendered live. */
import { chromium } from 'playwright';
import { readFile } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';

const BASE = 'http://localhost:8088';
const SHOT = '/tmp/scribe-shots';

console.log('Launching Chromium window…');
const browser = await chromium.launch({ headless: false, args: ['--window-size=1440,1000'] });
const ctx = await browser.newContext({ viewport: null });
const page = await ctx.newPage();

console.log('1. Login…');
await page.goto(`${BASE}/login`);
await page.locator('#email').fill('admin@fanoni.local');
await page.locator('#password').fill('test-admin-001');
await page.getByRole('button', { name: /sign in|log in/i }).click();
await page.waitForURL((u) => !/\/login(\?|$)/.test(u.pathname), { timeout: 15_000 });
console.log('   ok — landed on', page.url());

const token = await page.evaluate(async () =>
  (await (await fetch('/api/auth/refresh', { method: 'POST', credentials: 'include' })).json()).accessToken);

console.log('2. Creating Anna Park (with documented Penicillin allergy)…');
const pat = await page.evaluate(async (token) => {
  const r = await fetch('/api/patients', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      mrn: `UI-${Math.random().toString(36).slice(2, 5).toUpperCase()}`,
      name: 'Anna Park', dob: '1955-02-18', sex: 'F',
      allergies: ['Penicillin'],
    }),
  });
  return r.json();
}, token);
console.log('   ', pat.id, '·', pat.allergies);

const ctxReq = page.context().request;
const auth = { Authorization: `Bearer ${token}` };
const visit = await ctxReq.post(`${BASE}/api/visits`, { headers: auth,
  data: { patientId: pat.id, chiefComplaint: 'medication review + hand stiffness' } }).then((r) => r.json());
await ctxReq.post(`${BASE}/api/_test/sign-consent`, { headers: auth, data: { patientId: pat.id } });

console.log('3. Uploading trap audio…');
const bytes = await readFile('/tmp/scribe-audio/trap.wav');
await ctxReq.post(`${BASE}/api/visits/${visit.id}/audio`, {
  headers: auth, multipart: { audio: { name: 'trap.wav', mimeType: 'audio/wav', buffer: bytes } },
});
await ctxReq.post(`${BASE}/api/visits/${visit.id}/transcribe`, { headers: auth });

console.log('4. Opening visit page — it polls + updates as the pipeline runs…');
await page.goto(`${BASE}/web/visits/${visit.id}`);
const t0 = Date.now();
let v;
while (Date.now() - t0 < 240_000) {
  v = await ctxReq.get(`${BASE}/api/visits/${visit.id}`, { headers: auth }).then((r) => r.json());
  process.stdout.write(`   t+${Math.round((Date.now() - t0) / 1000)}s status=${v.status}\r`);
  if (v.status === 'draft' || v.status === 'signed') break;
  await sleep(2_000);
}
console.log('');

// Force a reload so the just-completed SOAP renders
await page.reload();
await page.waitForTimeout(4000);

console.log('5. Taking screenshot of the rendered visit page…');
await page.screenshot({ path: `${SHOT}/ui-comprehend-fullpage.png`, fullPage: true });
console.log('   saved ' + SHOT + '/ui-comprehend-fullpage.png');

console.log('\n══════════════════════════════════════════════════════════════');
console.log('  Browser is open at: ' + BASE + '/web/visits/' + visit.id);
console.log('  Look for:');
console.log('    1. "✓ VERIFIED" green badge next to cross-verified ICD-10 codes');
console.log('    2. "AWS" amber badge next to Comprehend-only codes');
console.log('    3. Tooltip on each pill (hover) shows the rationale');
console.log('    4. Family-history section: mother/lupus, father/heart attack,');
console.log('       brother/T1DM — NONE of these in patient PMH');
console.log('    5. Current medications: only lisinopril + metformin');
console.log('       (warfarin + amlodipine correctly excluded by the LLM)');
console.log('  Press Ctrl+C in this terminal when done browsing.');
console.log('══════════════════════════════════════════════════════════════\n');

// Keep window open until user closes
await new Promise((resolve) => {
  ctx.on('close', resolve);
  browser.on('disconnected', resolve);
});
console.log('Browser closed. Bye.');

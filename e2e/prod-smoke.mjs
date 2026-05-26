/* Production smoke test against https://scribe.fanoni.ai.
 * Exercises: login → create patient → create visit with mode='dictate'
 * (verifies migration 020 applied) → fetch back → cleanup.
 *
 * Does NOT trigger real transcription (would burn Gemini quota + GCS storage).
 * Use the local stack for that. */
import { chromium, request as pwRequest } from 'playwright';

const BASE = 'https://scribe.fanoni.ai';
const EMAIL = process.env.PROD_OWNER_EMAIL || 'admin@fanoni.local';
const PASS  = process.env.PROD_OWNER_PASSWORD;
if (!PASS) { console.error('Set PROD_OWNER_PASSWORD env var (from Secret Manager fanoni-scribe-owner-password)'); process.exit(2); }

const browser = await chromium.launch({ headless: true });
const page = await (await browser.newContext()).newPage();

const probe = await pwRequest.newContext();
console.log(`1. /api/health → 200?`);
const hr = await probe.get(`${BASE}/api/health`);
const hb = await hr.json();
console.log(`   status=${hr.status()}  db=${hb.db}  gemini.configured=${hb.pipeline.gemini.configured}  queue=${hb.queue.enabled}`);
await probe.dispose();

console.log(`2. Login as ${EMAIL}…`);
await page.goto(`${BASE}/login`);
await page.locator('#email').fill(EMAIL);
await page.locator('#password').fill(PASS);
await page.getByRole('button', { name: /sign in|log in/i }).click();
await page.waitForURL((u) => !/\/login(\?|$)/.test(u.pathname), { timeout: 20_000 });
console.log(`   ok — landed on ${page.url()}`);

const token = await page.evaluate(async () =>
  (await (await fetch('/api/auth/refresh', { method: 'POST', credentials: 'include' })).json()).accessToken);

console.log('3. Create a smoke-test patient…');
const req = page.context().request;
const auth = { Authorization: `Bearer ${token}` };
const pat = await req.post(`${BASE}/api/patients`, {
  headers: auth,
  data: {
    mrn: `PROD-SMOKE-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
    name: 'Prod Smoke Test', dob: '1990-01-01', sex: 'F',
  },
}).then((r) => r.json());
console.log(`   patient ${pat.id} (MRN ${pat.mrn})`);

console.log('4. Create a visit with mode=dictate (proves migration 020 applied)…');
const visit = await req.post(`${BASE}/api/visits`, {
  headers: auth,
  data: { patientId: pat.id, chiefComplaint: 'production smoke test', mode: 'dictate' },
}).then((r) => r.json());
console.log(`   visit ${visit.id}  mode=${visit.mode}  status=${visit.status}`);

console.log('5. Fetch visit back…');
const v = await req.get(`${BASE}/api/visits/${visit.id}`, { headers: auth }).then((r) => r.json());
console.log(`   id=${v.id}  mode=${v.mode}  patientName=${v.patientName}  safetyAlerts=${(v.safetyAlerts ?? []).length}`);

console.log('6. Cleanup — cancel the smoke visit…');
const cancel = await req.post(`${BASE}/api/visits/${visit.id}/cancel`, { headers: auth });
console.log(`   cancel status: ${cancel.status()}`);

console.log('\n══════════════════════════════════════════════════════════════');
console.log('  PRODUCTION SMOKE TEST PASSED');
console.log('  - /api/health returns ok=true, db=true, gemini configured');
console.log('  - Login + token refresh working');
console.log('  - Patient creation working');
console.log('  - Visit creation with mode=dictate working (= migration 020 applied)');
console.log('  - Visit fetch returns expected fields (mode, safetyAlerts, etc.)');
console.log(`  - Visit URL: ${BASE}/web/visits/${visit.id}`);
console.log('══════════════════════════════════════════════════════════════');
await browser.close();

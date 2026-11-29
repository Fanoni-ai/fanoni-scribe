/* Opens a real Chromium window, logs you in, sets up a patient, and lands
 * you on the new Briefing page with the AI template-suggest panel ready
 * to play with. Browser stays open until you close it. */
import { chromium } from 'playwright';

const BASE  = 'http://localhost:8088';
const EMAIL = 'admin@fanoni.local';
const PASS  = 'test-admin-001';

console.log('Launching Chromium window…');
// IMPORTANT: headless:false so the user actually sees it.
const browser = await chromium.launch({ headless: false, args: ['--window-size=1280,900'] });
const ctx = await browser.newContext({ viewport: null });
const page = await ctx.newPage();

console.log('1. Going to login…');
await page.goto(`${BASE}/login`);
await page.locator('#email').fill(EMAIL);
await page.locator('#password').fill(PASS);
await page.getByRole('button', { name: /sign in|log in/i }).click();
await page.waitForURL((u) => !/\/login(\?|$)/.test(u.pathname), { timeout: 15_000 });
console.log('   logged in →', page.url());

const token = await page.evaluate(async () => {
  const r = await fetch('/api/auth/refresh', { method: 'POST', credentials: 'include' });
  return (await r.json()).accessToken;
});

console.log('2. Creating a fresh test patient via the API…');
const patient = await page.evaluate(async (token) => {
  const r = await fetch('/api/patients', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      mrn:  `DEMO-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
      name: 'Maria Garcia',
      dob:  '1982-04-11',
      sex:  'F',
    }),
  });
  return r.json();
}, token);
console.log('   created', patient.id, '(' + patient.name + ')');

console.log('3. Going to the patient briefing — the new SUGGESTED TEMPLATES panel');
console.log('   appears as soon as you type 3+ chars in "Reason for visit".');
await page.goto(`${BASE}/patient/${patient.id}`);

console.log('\n──────────────────────────────────────────────────────────────');
console.log(' Browser is now YOURS. Try these in order:');
console.log('');
console.log(' 1. Type "productive cough x 5 days" in the Reason field');
console.log('    → "SUGGESTED TEMPLATES: SOAP Note · high" appears');
console.log(' 2. Click the card → blue border + filled checkbox = picked');
console.log(' 3. Change reason to "follow-up therapy session, anxiety"');
console.log('    → Gemini refreshes to "DAP Note · high"');
console.log(' 4. Click "Start recording →" at the bottom');
console.log(' 5. Skip Setup, Skip Consent (use the buttons)');
console.log(' 6. On the recording page, you will see THREE source tabs:');
console.log('       Record · Upload · Dictate');
console.log('    → click Upload to see the drag-drop zone');
console.log('    → click Dictate to see the navy mic + monologue copy');
console.log('');
console.log(' Press Ctrl+C in this terminal when you are done.');
console.log('──────────────────────────────────────────────────────────────\n');

// Keep the browser open until the user closes the window or kills the script.
await new Promise((resolve) => {
  ctx.on('close', resolve);
  browser.on('disconnected', resolve);
});

console.log('Browser closed. Bye!');

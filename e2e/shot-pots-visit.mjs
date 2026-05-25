/* Open the rendered POTS visit so the user can see the SOAP + codes
 * in the actual UI. */
import { chromium } from 'playwright';
const BASE = 'http://localhost:8088';
const VISIT = process.argv[2];
if (!VISIT) { console.error('usage: node shot-pots-visit.mjs <visit_id>'); process.exit(1); }

const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 1600 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
// Log in
await page.goto(`${BASE}/login`);
await page.locator('#email').fill('admin@fanoni.local');
await page.locator('#password').fill('test-admin-001');
await page.getByRole('button', { name: /sign in|log in/i }).click();
await page.waitForURL((u) => !/\/login(\?|$)/.test(u.pathname), { timeout: 15_000 });

await page.goto(`${BASE}/web/visits/${VISIT}`);
await page.waitForLoadState('domcontentloaded');
await page.waitForTimeout(3000);
await page.screenshot({ path: '/tmp/scribe-shots/pots-visit.png', fullPage: true });
console.log('saved /tmp/scribe-shots/pots-visit.png');
await browser.close();

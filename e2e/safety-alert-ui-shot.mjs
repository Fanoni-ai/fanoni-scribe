/* Visual proof: open the visit with the safety conflict + screenshot
 * the rendered alert panel and the disabled Sign button. */
import { chromium } from 'playwright';

const BASE = 'http://localhost:8088';
const VISIT = process.argv[2];
if (!VISIT) { console.error('usage: node safety-alert-ui-shot.mjs <visit_id>'); process.exit(1); }

const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1200 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
await page.goto(`${BASE}/login`);
await page.locator('#email').fill('admin@fanoni.local');
await page.locator('#password').fill('test-admin-001');
await page.getByRole('button', { name: /sign in|log in/i }).click();
await page.waitForURL((u) => !/\/login(\?|$)/.test(u.pathname), { timeout: 15_000 });

await page.goto(`${BASE}/web/visits/${VISIT}`);
await page.waitForLoadState('domcontentloaded');
await page.waitForTimeout(3000);
await page.screenshot({ path: '/tmp/scribe-shots/safety-alert.png', fullPage: true });
console.log('saved /tmp/scribe-shots/safety-alert.png');

// Also try clicking Sign to capture the 409 alert rendering
const signBtn = page.getByRole('button', { name: /sign & send|sign and send/i });
if (await signBtn.count() > 0) {
  const disabled = await signBtn.first().isDisabled();
  console.log('Sign button disabled state:', disabled);
}
await browser.close();

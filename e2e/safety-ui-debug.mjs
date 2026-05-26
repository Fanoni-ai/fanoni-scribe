import { chromium } from 'playwright';
const BASE = 'http://localhost:8088';
const VISIT = process.argv[2];
const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1100 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
page.on('console', (m) => console.log(`[console.${m.type()}]`, m.text()));
page.on('pageerror', (e) => console.log(`[pageerror]`, e.message));

await page.goto(`${BASE}/login`);
await page.locator('#email').fill('admin@fanoni.local');
await page.locator('#password').fill('test-admin-001');
await page.getByRole('button', { name: /sign in|log in/i }).click();
await page.waitForURL((u) => !/\/login(\?|$)/.test(u.pathname), { timeout: 15_000 });

await page.goto(`${BASE}/web/visits/${VISIT}`);
await page.waitForTimeout(5000);
const title = await page.title();
const body = await page.evaluate(() => document.body.innerText.slice(0, 500));
console.log('--- title:', title);
console.log('--- body (first 500ch):', body);
await page.screenshot({ path: '/tmp/scribe-shots/safety-debug.png', fullPage: true });
await browser.close();

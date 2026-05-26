/* Screenshot both Admin → Settings tabs to verify the refactor:
 *  - "AI / Pipeline" (the LLM-provider stuff that used to be on EHR tab)
 *  - "EHR integration" (now a real vendor connection table) */
import { chromium } from 'playwright';
const BASE = 'http://localhost:8088';

const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1200 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();

await page.goto(`${BASE}/login`);
await page.locator('#email').fill('admin@fanoni.local');
await page.locator('#password').fill('test-admin-001');
await page.getByRole('button', { name: /sign in|log in/i }).click();
await page.waitForURL((u) => !/\/login(\?|$)/.test(u.pathname), { timeout: 15_000, waitUntil: 'commit' });

await page.goto(`${BASE}/web/admin`);
await page.waitForLoadState('domcontentloaded');
await page.waitForTimeout(1500);

// Click "AI / Pipeline" tab
await page.getByRole('button', { name: /AI \/ Pipeline/i }).click();
await page.waitForTimeout(800);
await page.screenshot({ path: '/tmp/scribe-shots/admin-pipeline.png', fullPage: true });
console.log('saved admin-pipeline.png');

// Click "EHR integration" tab
await page.getByRole('button', { name: /EHR integration/i }).click();
await page.waitForTimeout(800);
await page.screenshot({ path: '/tmp/scribe-shots/admin-ehr.png', fullPage: true });
console.log('saved admin-ehr.png');

await browser.close();

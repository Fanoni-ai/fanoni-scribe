import { chromium } from 'playwright';
const b = await chromium.launch({ headless: true });
const ctx = await b.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
const p = await ctx.newPage();
await p.goto('http://localhost:8088/signin'); await p.waitForLoadState('domcontentloaded');
await p.fill('input[type="email"]', 'admin@fanoni.local');
await p.fill('input[type="password"]', 'test-admin-001');
await p.getByRole('button', { name: /sign in/i }).first().click();
await p.waitForURL('**/dashboard', { timeout: 20000 }).catch(() => {});

await p.goto('http://localhost:8088/templates'); await p.waitForLoadState('domcontentloaded'); await p.waitForTimeout(900);
// click cards until the URL becomes /templates/<id>
const cards = p.locator('main .card, main [role="button"]');
const n = await cards.count();
let opened = false;
for (let i = 0; i < n && !opened; i++) {
  await cards.nth(i).click().catch(() => {});
  await p.waitForTimeout(500);
  if (/\/templates\/.+/.test(p.url())) opened = true;
  else if (!/\/templates$/.test(p.url())) { await p.goto('http://localhost:8088/templates'); await p.waitForTimeout(500); }
}
await p.waitForTimeout(900);
console.log('url=', p.url());
if (/\/templates\/.+/.test(p.url())) { await p.screenshot({ path: '/tmp/scribe-shots/17-template-detail.png', fullPage: true }); console.log('captured template-detail'); }
await b.close();

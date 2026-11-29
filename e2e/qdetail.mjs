import { chromium } from 'playwright';
const b = await chromium.launch({ headless: true });
const ctx = await b.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
const p = await ctx.newPage();
await p.goto('http://localhost:8088/signin'); await p.waitForLoadState('domcontentloaded');
await p.fill('input[type="email"]', 'admin@fanoni.local');
await p.fill('input[type="password"]', 'test-admin-001');
await p.getByRole('button', { name: /sign in/i }).first().click();
await p.waitForURL('**/dashboard', { timeout: 20000 }).catch(() => {});

// Patient detail: click first patient row
await p.goto('http://localhost:8088/patients'); await p.waitForLoadState('domcontentloaded'); await p.waitForTimeout(800);
let clicked = false;
for (const sel of ['[role="button"]', '.card [style*="grid-template-columns"]', 'div[onclick]']) {
  const loc = p.locator(sel);
  const n = await loc.count();
  for (let i = 0; i < n && !clicked; i++) {
    const t = await loc.nth(i).innerText().catch(() => '');
    if (/MRN|·/.test(t)) { await loc.nth(i).click().catch(() => {}); clicked = true; }
  }
  if (clicked) break;
}
await p.waitForTimeout(1000);
if (/\/patients\/.+/.test(p.url())) { await p.screenshot({ path: '/tmp/scribe-shots/15-patient-detail.png', fullPage: true }); console.log('patient-detail', p.url()); }
else console.log('patient-detail NOT opened, url=', p.url());

// Template detail: open first template
await p.goto('http://localhost:8088/templates'); await p.waitForLoadState('domcontentloaded'); await p.waitForTimeout(800);
const card = p.locator('.card, [role="button"]').first();
await card.click().catch(() => {});
await p.waitForTimeout(1000);
if (/\/templates\/.+/.test(p.url())) { await p.screenshot({ path: '/tmp/scribe-shots/17-template-detail.png', fullPage: true }); console.log('template-detail', p.url()); }
else console.log('template-detail NOT opened, url=', p.url());

await b.close();

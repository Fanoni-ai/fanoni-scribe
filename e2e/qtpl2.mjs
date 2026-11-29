import { chromium } from 'playwright';
const b = await chromium.launch({ headless: true });
const ctx = await b.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
const p = await ctx.newPage();
await p.goto('http://localhost:8088/signin'); await p.waitForLoadState('domcontentloaded');
await p.fill('input[type="email"]', 'admin@fanoni.local');
await p.fill('input[type="password"]', 'test-admin-001');
await p.getByRole('button', { name: /sign in/i }).first().click();
await p.waitForURL('**/dashboard', { timeout: 20000 }).catch(() => {});
await p.waitForTimeout(800);
// Grab a template id via the app's own bridge or the API.
const id = await p.evaluate(async () => {
  try {
    if (window.fanoniTemplates && window.fanoniTemplates.list) {
      const l = await window.fanoniTemplates.list();
      if (Array.isArray(l) && l.length) return l[0].id;
    }
  } catch (e) {}
  for (const path of ['/api/templates', '/api/templates?scope=mine']) {
    try {
      const r = await fetch(path, { credentials: 'include' });
      if (r.ok) { const j = await r.json(); const arr = Array.isArray(j) ? j : (j.templates || j.items || []); if (arr.length) return arr[0].id; }
    } catch (e) {}
  }
  return null;
});
console.log('template id=', id);
if (id) {
  await p.goto('http://localhost:8088/templates/' + id);
  await p.waitForLoadState('domcontentloaded'); await p.waitForTimeout(1000);
  console.log('url=', p.url());
  await p.screenshot({ path: '/tmp/scribe-shots/17-template-detail.png', fullPage: true });
  console.log('captured');
}
await b.close();

import { chromium } from 'playwright';
const b = await chromium.launch({ headless: true });
// desktop signin (auth labels + blue)
let ctx = await b.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
let p = await ctx.newPage();
await p.goto('http://localhost:8088/signin'); await p.waitForLoadState('domcontentloaded'); await p.waitForTimeout(700);
await p.screenshot({ path: '/tmp/scribe-shots/v-signin.png', fullPage: true });
await p.fill('input[type="email"]', 'admin@fanoni.local');
await p.fill('input[type="password"]', 'test-admin-001');
await p.getByRole('button', { name: /sign in/i }).first().click();
await p.waitForURL('**/dashboard', { timeout: 20000 }).catch(() => {});
await p.waitForTimeout(900);
await p.screenshot({ path: '/tmp/scribe-shots/v-dashboard.png', fullPage: true });
await ctx.close();
// mobile dashboard (tab bar)
ctx = await b.newContext({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, isMobile: true });
p = await ctx.newPage();
await p.goto('http://localhost:8088/signin'); await p.waitForLoadState('domcontentloaded');
await p.fill('input[type="email"]', 'admin@fanoni.local');
await p.fill('input[type="password"]', 'test-admin-001');
await p.getByRole('button', { name: /sign in/i }).first().click();
await p.waitForURL('**/dashboard', { timeout: 20000 }).catch(() => {});
await p.waitForTimeout(900);
await p.screenshot({ path: '/tmp/scribe-shots/v-m-dashboard.png', fullPage: true });
await b.close();
console.log('done');

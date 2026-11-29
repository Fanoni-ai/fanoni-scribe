import { chromium } from 'playwright';
const browser = await chromium.launch({ headless: true });
// Show both viewports — mobile (414) and desktop (1280) so you can see
// how the responsive shell handles login.
for (const [name, w, h] of [['mobile', 414, 896], ['desktop', 1280, 800]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  await page.goto('http://localhost:8088/login');
  await page.waitForLoadState('domcontentloaded');
  await page.waitForTimeout(800); // let React finish
  await page.screenshot({ path: `/tmp/scribe-shots/local-login-${name}.png`, fullPage: true });
  console.log(`saved local-login-${name}.png`);
  await ctx.close();
}
await browser.close();

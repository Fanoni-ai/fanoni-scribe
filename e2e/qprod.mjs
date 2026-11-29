import { chromium } from 'playwright';
const b = await chromium.launch({ headless: true });
const p = await (await b.newContext({ viewport:{width:1200,height:820}, deviceScaleFactor:1 })).newPage();
await p.goto('https://scribe.fanoni.ai/signin', { waitUntil:'domcontentloaded' });
await p.waitForTimeout(2500);
await p.screenshot({ path:'/tmp/scribe-shots/PROD-signin.png', fullPage:true });
console.log('captured prod signin');
await b.close();

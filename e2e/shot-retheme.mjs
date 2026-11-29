// Visual-verify the Figma blue re-theme. Logs in as owner and screenshots
// every screen at desktop width into /tmp/scribe-shots/.
import { chromium } from 'playwright';
import { mkdirSync } from 'fs';

const BASE = process.env.E2E_BASE_URL || 'http://localhost:8088';
const EMAIL = process.env.OWNER_EMAIL || 'admin@fanoni.local';
const PW = process.env.OWNER_PASSWORD || 'test-admin-001';
const OUT = '/tmp/scribe-shots';
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
const shot = async (name) => { await page.waitForTimeout(800); await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: true }); console.log('saved', name); };
const goShot = async (path, name) => { try { await page.goto(`${BASE}${path}`); await page.waitForLoadState('domcontentloaded'); await shot(name); } catch (e) { console.log('FAIL', name, e.message); } };

// Public pages (no auth)
await goShot('/', '01-landing');
await goShot('/signin', '02-signin');
await goShot('/signup', '20-signup');
await goShot('/forgot-password', '21-forgot');
await goShot('/reset-password', '22-reset');
await goShot('/accept-invite', '23-invite');
await goShot('/privacy', '28-privacy');

// Log in
await page.goto(`${BASE}/signin`); await page.waitForLoadState('domcontentloaded');
await page.fill('input[type="email"]', EMAIL);
await page.fill('input[type="password"]', PW);
await page.getByRole('button', { name: /sign in/i }).first().click();
await page.waitForURL('**/dashboard', { timeout: 20000 }).catch(() => {});
await page.waitForLoadState('domcontentloaded');
await shot('03-dashboard');

await goShot('/visits', '04-visits');
await goShot('/patients', '05-patients');
await goShot('/team', '06-team');
await goShot('/analytics', '07-analytics');
await goShot('/templates', '08-templates');
await goShot('/community', '11-community');
await goShot('/forms', '13-forms');
await goShot('/settings', '09-settings');
await goShot('/billing', '10-billing');
await goShot('/profile', '16-profile');
await goShot('/audit', '14-audit');

// First visit / patient detail if data exists
await page.goto(`${BASE}/visits`).catch(() => {}); await page.waitForLoadState('domcontentloaded').catch(() => {});
let row = page.locator('[href^="/visits/"]').first();
if (await row.count()) { await row.click().catch(() => {}); await page.waitForLoadState('domcontentloaded').catch(() => {}); await shot('12-visit-detail'); }
await page.goto(`${BASE}/patients`).catch(() => {}); await page.waitForLoadState('domcontentloaded').catch(() => {});
row = page.locator('[href^="/patients/"]').first();
if (await row.count()) { await row.click().catch(() => {}); await page.waitForLoadState('domcontentloaded').catch(() => {}); await shot('15-patient-detail'); }

await browser.close();
console.log('done →', OUT);

/* Live UI walkthrough — drives the local docker stack, takes a screenshot
 * at every meaningful step, exercises Source picker tabs + Template suggest
 * panel against real Gemini. */
import { chromium } from 'playwright';

const BASE = 'http://localhost:8088';
const SHOT = '/tmp/scribe-shots';
const EMAIL = 'admin@fanoni.local';
const PASS  = 'test-admin-001';

const steps = [];
const log = (m) => { console.log(`\n>>> ${m}`); steps.push(m); };

const browser = await chromium.launch({ headless: true });
// Mobile viewport so Source picker + Briefing render in their actual layout.
const context = await browser.newContext({ viewport: { width: 414, height: 896 }, deviceScaleFactor: 2 });
const page = await context.newPage();

try {
  // ── 1. Login ──────────────────────────────────────────────────────────
  log('1. Login page');
  await page.goto(`${BASE}/login`);
  await page.waitForLoadState('domcontentloaded');
  await page.screenshot({ path: `${SHOT}/01-login.png` });

  await page.locator('#email').fill(EMAIL);
  await page.locator('#password').fill(PASS);
  await page.getByRole('button', { name: /sign in|log in/i }).click();
  await page.waitForURL((u) => !/\/login(\?|$)/.test(u.pathname), { timeout: 15_000 });
  log('   logged in, landed on ' + page.url());

  // Grab an access token so we can provision a patient via API.
  const token = await page.evaluate(async () => {
    const r = await fetch('/api/auth/refresh', { method: 'POST', credentials: 'include' });
    return (await r.json()).accessToken;
  });

  const patient = await page.evaluate(async (token) => {
    const r = await fetch('/api/patients', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        mrn:  `WALK-${Math.random().toString(36).slice(2, 8)}`,
        name: 'Maria Garcia',
        dob:  '1982-04-11',
        sex:  'F',
      }),
    });
    return r.json();
  }, token);
  log(`   created test patient ${patient.id} (${patient.name})`);

  // ── 2. Dashboard ──────────────────────────────────────────────────────
  log('2. Dashboard / Today');
  await page.waitForLoadState('domcontentloaded');
  await page.screenshot({ path: `${SHOT}/02-dashboard.png`, fullPage: true });

  // ── 3. Briefing page (empty reason → no template panel) ───────────────
  log('3. Briefing — empty state, no template suggest panel yet');
  await page.goto(`${BASE}/patient/${patient.id}`);
  await page.waitForLoadState('domcontentloaded');
  await page.screenshot({ path: `${SHOT}/03-briefing-empty.png`, fullPage: true });

  // ── 4. Briefing page — type reason → template suggest panel ──────────
  log('4. Briefing — type cough+fever, panel debounces in');
  await page.locator('#reason').fill('productive cough and fever x 5 days');
  // Wait for loading state OR settled list
  await page.waitForSelector('[data-testid="template-suggest-panel"]', { timeout: 5_000 });
  // Wait until loading completes (loading badge disappears).
  await page.waitForSelector('[data-testid="template-suggest-loading"]', { state: 'detached', timeout: 30_000 }).catch(() => {});
  await page.waitForTimeout(500); // let layout settle
  await page.screenshot({ path: `${SHOT}/04-briefing-suggest-cough.png`, fullPage: true });

  // Pick the first suggestion
  const firstPick = page.locator('[data-testid^="template-suggest-pick-"]').first();
  const pickCount = await page.locator('[data-testid^="template-suggest-pick-"]').count();
  log(`   Gemini returned ${pickCount} suggestion(s)`);
  if (pickCount > 0) {
    await firstPick.click();
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${SHOT}/05-briefing-suggest-picked.png`, fullPage: true });
    log('   picked first suggestion (aria-pressed=true)');
  }

  // ── 5. Try a different chief complaint — therapy session ─────────────
  log('5. Briefing — change CC to therapy session, suggestions refresh');
  const beforeText = await page.locator('[data-testid="template-suggest-list"]').textContent();
  await page.locator('#reason').fill('follow-up therapy session, anxiety + intrusive thoughts');
  // 1) debounce, 2) loading appears, 3) loading detaches, 4) panel text changes
  await page.waitForTimeout(600);
  await page.waitForSelector('[data-testid="template-suggest-loading"]', { state: 'visible', timeout: 5_000 }).catch(() => {});
  await page.waitForSelector('[data-testid="template-suggest-loading"]', { state: 'detached', timeout: 30_000 }).catch(() => {});
  await page.waitForFunction(
    (before) => {
      const list = document.querySelector('[data-testid="template-suggest-list"]');
      return list && list.textContent !== before;
    },
    beforeText,
    { timeout: 10_000 },
  ).catch(() => log('   (warning) panel text did not change'));
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOT}/06-briefing-suggest-therapy.png`, fullPage: true });

  // ── 6. Clear chief complaint → panel hides ──────────────────────────
  log('6. Clear reason → panel hides');
  await page.locator('#reason').fill('');
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${SHOT}/07-briefing-cleared.png`, fullPage: true });

  // ── 7. Create a visit and land on recording page ─────────────────────
  log('7. Click Start Recording → setup → consent → recording');
  await page.locator('#reason').fill('annual physical');
  await page.waitForSelector('[data-testid="template-suggest-panel"]', { timeout: 5_000 });
  // Pick the first suggestion if any
  await page.waitForSelector('[data-testid="template-suggest-loading"]', { state: 'detached', timeout: 30_000 }).catch(() => {});
  await page.waitForTimeout(500);

  await page.getByRole('button', { name: /start recording/i }).click();
  await page.waitForURL(/\/web\/visits\/.+\/setup/, { timeout: 10_000 });
  log('   on setup screen ' + page.url());
  await page.screenshot({ path: `${SHOT}/08-setup.png`, fullPage: true });

  // ── 8. Try to skip setup → consent → recording page ──────────────────
  // Setup page typically has a "Continue / Skip" CTA.
  const skipBtn = page.getByRole('button', { name: /continue|skip|next|start consent/i });
  if (await skipBtn.count() > 0) {
    await skipBtn.first().click();
    await page.waitForLoadState('domcontentloaded');
    await page.screenshot({ path: `${SHOT}/09-after-setup.png`, fullPage: true });
    log('   advanced past setup; on ' + page.url());
  }

  // Seed consent via test helper so we land on IdleView with Source picker.
  const visitId = page.url().match(/visits\/([^/]+)/)?.[1];
  if (visitId) {
    await page.evaluate(async ({ token, patientId }) => {
      await fetch('/api/_test/sign-consent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ patientId }),
      });
    }, { token, patientId: patient.id });
    await page.goto(`${BASE}/web/visits/${visitId}/record`);
    await page.waitForLoadState('domcontentloaded');
    await page.waitForSelector('[data-testid="source-picker"]', { timeout: 10_000 }).catch(() => {});
    await page.screenshot({ path: `${SHOT}/10-record-idle.png`, fullPage: true });
    log('   on recording IdleView with Source picker');

    // ── 9. Click Upload tab ──────────────────────────────────────────
    log('8. Switch to Upload tab — drag-drop zone appears');
    await page.getByTestId('source-tab-upload').click();
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${SHOT}/11-source-upload.png`, fullPage: true });

    // ── 10. Click Dictate tab ────────────────────────────────────────
    log('9. Switch to Dictate tab — monologue copy + dictate button');
    await page.getByTestId('source-tab-dictate').click();
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${SHOT}/12-source-dictate.png`, fullPage: true });

    // ── 11. Back to Record ───────────────────────────────────────────
    log('10. Switch back to Record tab');
    await page.getByTestId('source-tab-record').click();
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${SHOT}/13-source-record.png`, fullPage: true });
  }

  log('DONE — all screenshots in ' + SHOT);
} catch (err) {
  console.error('walkthrough error', err);
  await page.screenshot({ path: `${SHOT}/ERROR.png`, fullPage: true });
  process.exitCode = 1;
} finally {
  await browser.close();
}

/**
 * Playwright global setup — sign in to the EHR once and save the session.
 *
 * All EHR browser tests reuse this stored state via `storageState` in
 * playwright.config.ts. Signing in once avoids Medplum's rate-limit on the
 * /auth/login endpoint when multiple tests would otherwise each trigger a
 * fresh sign-in.
 *
 * The saved file lands at e2e/.auth/ehr-session.json (gitignored).
 * If the EHR is not running, this setup is a no-op so the API-only tests
 * can still run.
 */
import { chromium } from '@playwright/test';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname  = path.dirname(__filename);

const EHR_URL      = process.env.EHR_URL           ?? 'http://localhost:5174';
const EHR_EMAIL    = process.env.EHR_ADMIN_EMAIL    ?? 'admin@example.com';
const EHR_PASSWORD = process.env.EHR_ADMIN_PASSWORD ?? 'medplum_admin';
const AUTH_FILE    = path.join(__dirname, '.auth', 'ehr-session.json');

export default async function globalSetup(): Promise<void> {
  // Ensure the auth directory exists.
  fs.mkdirSync(path.dirname(AUTH_FILE), { recursive: true });

  // EHR browser tests are opt-in (they need a matched EHR+scribe env). When not
  // opted in, write an empty session and skip the sign-in entirely.
  if (!process.env.RUN_EHR_E2E) {
    fs.writeFileSync(AUTH_FILE, JSON.stringify({ cookies: [], origins: [] }));
    return;
  }

  // Quick connectivity check — skip EHR sign-in if the server isn't running.
  let ehrReachable = false;
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5_000);
    const res = await fetch(`${EHR_URL}/`, { signal: controller.signal });
    clearTimeout(timeout);
    ehrReachable = res.status < 500;
  } catch {
    ehrReachable = false;
  }

  if (!ehrReachable) {
    console.log(`[global-setup] EHR not reachable at ${EHR_URL} — skipping auth state capture. EHR browser tests will be skipped.`);
    // Write an empty state so tests don't crash when they try to load it.
    fs.writeFileSync(AUTH_FILE, JSON.stringify({ cookies: [], origins: [] }));
    return;
  }

  const browser = await chromium.launch();
  const context = await browser.newContext();
  const page = await context.newPage();

  try {
    console.log(`[global-setup] Signing in to EHR at ${EHR_URL} as ${EHR_EMAIL}…`);

    await page.goto(`${EHR_URL}/signin`, { waitUntil: 'domcontentloaded' });

    // Fanoni EHR sign-in is a single-step form: email + password + "Sign in".
    const emailInput = page.locator('input[type="email"]');
    await emailInput.waitFor({ state: 'visible', timeout: 15_000 });
    await emailInput.fill(EHR_EMAIL);
    await page.locator('input[type="password"]').fill(EHR_PASSWORD);
    await page.getByRole('button', { name: /^sign in$/i }).click();

    // Authenticated when we leave the sign-in page.
    await page.waitForURL((u) => !u.pathname.includes('/signin'), { timeout: 30_000 });

    await context.storageState({ path: AUTH_FILE });
    console.log(`[global-setup] EHR session saved to ${AUTH_FILE}`);
  } catch (err) {
    console.error('[global-setup] EHR sign-in failed:', err);
    // Save empty state so tests can still load it (they will fail gracefully).
    fs.writeFileSync(AUTH_FILE, JSON.stringify({ cookies: [], origins: [] }));
  } finally {
    await browser.close();
  }
}

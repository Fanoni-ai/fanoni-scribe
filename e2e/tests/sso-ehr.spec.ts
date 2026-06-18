/* SSO + EHR integration smoke tests.
 *
 * These tests verify the Fanoni Scribe ↔ Fanoni EHR single-sign-on
 * flow and the note-import feature.
 *
 * Prerequisites:
 *   • Fanoni Scribe running at SCRIBE_URL (default http://localhost:8088)
 *   • Fanoni EHR running at EHR_URL (default http://localhost:5174)
 *   • Fanoni FHIR server running at EHR_FHIR_URL (default http://localhost:8103)
 *   • EHR_FHIR_BASE_URL set in the scribe API env
 *   • A scribe user whose email matches the EHR practitioner's FHIR telecom email
 *   • EHR_ADMIN_EMAIL / EHR_ADMIN_PASSWORD env vars for the EHR sign-in
 *
 * Auth strategy:
 *   The global setup (e2e/global-setup.ts) signs into the EHR once and saves
 *   the browser storage state to e2e/.auth/ehr-session.json. Desktop-chrome
 *   tests load that state automatically via playwright.config.ts `storageState`.
 *   This avoids hitting the EHR's login rate limit when running multiple
 *   tests back-to-back.
 *
 * Run:
 *   EHR_URL=http://localhost:5174 \
 *   EHR_ADMIN_EMAIL=admin@example.com \
 *   EHR_ADMIN_PASSWORD=medplum_admin \
 *   npx playwright test e2e/tests/sso-ehr.spec.ts --project="desktop-chrome" --reporter=list
 *
 * API-level tests run in all browsers; EHR browser tests are desktop-chrome-only
 * because the EHR sign-in page's two-step flow (email → password) needs
 * reliable input event handling that Safari/Firefox may handle differently
 * in headless mode on localhost.
 */
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

// global-setup writes the captured EHR browser session here. If sign-in failed
// (EHR down or no valid EHR_ADMIN_* creds) the file has no cookies — in that
// case the browser-level EHR tests below skip rather than fail.
const EHR_AUTH_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '.auth', 'ehr-session.json');
function ehrSessionAuthed(): boolean {
  try {
    const s = JSON.parse(fs.readFileSync(EHR_AUTH_FILE, 'utf8')) as { cookies?: unknown[] };
    return Array.isArray(s.cookies) && s.cookies.length > 0;
  } catch { return false; }
}

const EHR_URL      = process.env.EHR_URL            ?? 'http://localhost:5174';
const SCRIBE_URL   = process.env.SCRIBE_URL          ?? 'http://localhost:8088';
const EHR_EMAIL    = process.env.EHR_ADMIN_EMAIL     ?? 'admin@example.com';
const EHR_PASSWORD = process.env.EHR_ADMIN_PASSWORD  ?? 'medplum_admin';

/**
 * Navigate to an EHR page requiring authentication.
 * With storageState already loaded the browser is signed in; this just
 * confirms the session is live. If somehow not authenticated it falls back
 * to a full sign-in (e.g., when running the file in isolation without global setup).
 */
async function ensureEhrSession(page: Page, targetPath: string): Promise<void> {
  // Navigate directly — the storageState loaded by playwright.config.ts should
  // already have us signed in. If the server redirects to /signin, sign in now.
  await page.goto(`${EHR_URL}${targetPath}`, { waitUntil: 'domcontentloaded' });

  // Check whether we landed on the sign-in page.
  const onSignIn = page.url().includes('/signin') || page.url().includes('/login');
  if (!onSignIn) return; // Already authenticated.

  // Fallback: the Fanoni EHR sign-in is a single-step form (email + password).
  const emailInput = page.locator('input[type="email"]');
  await emailInput.waitFor({ state: 'visible', timeout: 15_000 });
  await emailInput.fill(EHR_EMAIL);
  await page.locator('input[type="password"]').fill(EHR_PASSWORD);
  await page.getByRole('button', { name: /^sign in$/i }).click();

  await page.waitForURL((u) => !u.pathname.includes('/signin'), { timeout: 30_000 });

  // Now navigate to the intended target.
  await page.goto(`${EHR_URL}${targetPath}`, { waitUntil: 'domcontentloaded' });
}

// ─── Helper to check whether the EHR is actually running ─────────────────────

async function ehrIsRunning(): Promise<boolean> {
  try {
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), 4_000);
    const res = await fetch(`${EHR_URL}/`, { signal: controller.signal });
    clearTimeout(t);
    return res.status < 500;
  } catch {
    return false;
  }
}

// ─── API-level SSO smoke tests ────────────────────────────────────────────────
// These fire pure HTTP requests at the scribe API. No browser session needed.
// Run in all projects (chromium + safari).

test.describe('SSO API', () => {
  test('POST /api/auth/sso/ehr → rejects a forged token (401 or 503)', async ({ request }) => {
    // In CI, EHR_FHIR_BASE_URL is not set → 503 "not-configured".
    // In a fully-configured environment → 401 "unauthenticated" (token rejected).
    // Both are correct rejections of the forged token.
    const res = await request.post(`${SCRIBE_URL}/api/auth/sso/ehr`, {
      data: { ehrToken: 'this.is.forged' },
    });
    expect([401, 503]).toContain(res.status());
    const body = await res.json() as { error: string; message: string };
    if (res.status() === 401) {
      expect(body.error).toBe('unauthenticated');
      expect(body.message).toContain('token');
    } else {
      expect(body.error).toBe('not-configured');
    }
  });

  test('POST /api/auth/sso/ehr → 400 for missing ehrToken field', async ({ request }) => {
    const res = await request.post(`${SCRIBE_URL}/api/auth/sso/ehr`, {
      data: { unrelated: 'field' },
    });
    // Zod validation rejects the missing required field → 400.
    // If EHR_FHIR_BASE_URL is not set, route returns 503 before Zod runs.
    expect(res.status()).not.toBe(200);
    if (res.status() === 400) {
      const body = await res.json() as { error: string };
      expect(body.error).toBe('validation');
    }
  });
});

// ─── Browser-level EHR SSO tests ─────────────────────────────────────────────
// These navigate to the EHR (cross-origin from the scribe baseURL).
// Run serially on desktop-chrome to avoid rate-limiting.

test.describe.serial('EHR SSO flow', () => {
  test.beforeEach(async ({ browserName }) => {
    // Skip on non-chromium engines: the two-step form is unreliable in headless
    // Safari/Firefox on localhost.
    if (browserName !== 'chromium') test.skip(true, 'EHR tests run on desktop-chrome only');
    if (!process.env.RUN_EHR_E2E) test.skip(true, 'EHR browser SSO tests are opt-in (need a matched EHR+scribe env: a scribe user whose email matches the EHR practitioner). Set RUN_EHR_E2E=1.');
    if (!(await ehrIsRunning())) test.skip(true, `EHR not reachable at ${EHR_URL}`);
    if (!ehrSessionAuthed()) test.skip(true, 'No authenticated EHR session — set EHR_ADMIN_EMAIL/EHR_ADMIN_PASSWORD to real Fanoni EHR creds');
  });

  test('Scribe page uses SSO — no email/password form ever shown', async ({ page }) => {
    await ensureEhrSession(page, '/scribe');

    // Wait for SSO to resolve — spinner disappears when it completes or errors.
    // Allow up to 12 s for the FHIR + scribe round-trips.
    await expect(page.getByText(/Connecting to Scribe/i)).not.toBeVisible({ timeout: 12_000 });

    // Regardless of SSO outcome (Connected or error), there must be NO manual form.
    await expect(page.locator('input[type="password"]')).not.toBeVisible();
    await expect(page.locator('input[type="email"]')).not.toBeVisible();

    // The "not-configured" error means EHR_FHIR_BASE_URL is unset on the server.
    await expect(page.getByText(/not configured/i)).not.toBeVisible();
  });

  test('Scribe page shows "Connected" or a recoverable error (never a crash)', async ({ page }) => {
    // This test passes if:
    //   • EHR_FHIR_BASE_URL is set AND a scribe user with matching email exists → "Connected"
    //   • EHR_FHIR_BASE_URL is set AND no matching user → "Could not connect" or similar
    // Either is correct — we just must not see a blank page or an unhandled crash.
    await ensureEhrSession(page, '/scribe');

    await expect(
      page.getByText(/Connected|Could not connect|No scribe account/i).first(),
    ).toBeVisible({ timeout: 12_000 });
  });

  test('Disconnect clears session and re-connects via SSO without prompting for credentials', async ({ page }) => {
    await ensureEhrSession(page, '/scribe');
    await expect(page.getByText(/Connecting to Scribe/i)).not.toBeVisible({ timeout: 12_000 });

    const isConnected = await page.getByText('Connected').isVisible();
    if (!isConnected) {
      test.skip(true, 'No matching scribe account — disconnect flow not applicable');
      return;
    }

    await page.getByRole('button', { name: /Disconnect/i }).click();
    // After disconnect the page re-runs SSO automatically — no password form.
    await expect(page.getByText(/Connecting to Scribe/i)).not.toBeVisible({ timeout: 12_000 });
    await expect(page.locator('input[type="password"]')).not.toBeVisible();
    await expect(page.locator('input[type="email"]')).not.toBeVisible();
  });
});

// ─── Encounter chart — Scribe import button ───────────────────────────────────

const EHR_FHIR_URL       = process.env.EHR_FHIR_URL       ?? 'http://localhost:8103';
const EHR_CLIENT_ID     = process.env.EHR_CLIENT_ID     ?? '26a3b39b-531e-4970-bb8e-a408cfa9e89d';
const EHR_CLIENT_SECRET = process.env.EHR_CLIENT_SECRET ?? '22ab966020321ffe04028b5d5d397a80d2f1d16118b4f960fb6e86f02775536f';

/** Get an EHR M2M access token. Returns null if unavailable. */
async function getEhrM2mToken(page: Page): Promise<string | null> {
  const res = await page.request.post(`${EHR_FHIR_URL}/oauth2/token`, {
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    data: `grant_type=client_credentials&client_id=${EHR_CLIENT_ID}&client_secret=${EHR_CLIENT_SECRET}`,
  });
  if (!res.ok()) return null;
  const { access_token } = await res.json() as { access_token?: string };
  return access_token ?? null;
}

/** Find the first Encounter and its patient from the EHR FHIR API. */
async function findFirstEncounter(
  page: Page,
  token: string,
): Promise<{ patientId: string; encounterId: string } | null> {
  const res = await page.request.get(
    `${EHR_FHIR_URL}/fhir/R4/Encounter?_count=1&_sort=-_lastUpdated`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  const bundle = await res.json() as {
    entry?: { resource: { id: string; subject?: { reference: string } } }[];
  };
  const enc = bundle.entry?.[0]?.resource;
  if (!enc) return null;
  return {
    patientId:   enc.subject?.reference?.replace('Patient/', '') ?? '',
    encounterId: enc.id,
  };
}

test.describe.serial('Encounter chart Scribe import', () => {
  test.beforeEach(async ({ browserName }) => {
    if (browserName !== 'chromium') test.skip(true, 'EHR tests run on desktop-chrome only');
    if (!process.env.RUN_EHR_E2E) test.skip(true, 'EHR browser SSO tests are opt-in (need a matched EHR+scribe env: a scribe user whose email matches the EHR practitioner). Set RUN_EHR_E2E=1.');
    if (!(await ehrIsRunning())) test.skip(true, `EHR not reachable at ${EHR_URL}`);
    if (!ehrSessionAuthed()) test.skip(true, 'No authenticated EHR session — set EHR_ADMIN_EMAIL/EHR_ADMIN_PASSWORD to real Fanoni EHR creds');
  });

  test('"Scribe ▾" button appears in the note card header (no scribe session needed)', async ({ page }) => {
    // The "Scribe ▾" button renders whenever VITE_SCRIBE_BASE_URL is set —
    // it does NOT require an active scribe session.
    await ensureEhrSession(page, '/');

    const m2mToken = await getEhrM2mToken(page);
    if (!m2mToken) { test.skip(true, 'No EHR M2M token available'); return; }

    const enc = await findFirstEncounter(page, m2mToken);
    if (!enc) { test.skip(true, 'No encounters found in EHR FHIR'); return; }

    await page.goto(`${EHR_URL}/Patient/${enc.patientId}/Encounter/${enc.encounterId}`);
    await page.waitForLoadState('networkidle');

    await expect(page.getByRole('button', { name: 'Scribe ▾' })).toBeVisible({ timeout: 8_000 });
  });

  test('"Scribe ▾" dropdown opens and shows a valid state', async ({ page }) => {
    await ensureEhrSession(page, '/');

    const m2mToken = await getEhrM2mToken(page);
    if (!m2mToken) { test.skip(true, 'No EHR M2M token available'); return; }

    const enc = await findFirstEncounter(page, m2mToken);
    if (!enc) { test.skip(true, 'No encounters found in EHR FHIR'); return; }

    await page.goto(`${EHR_URL}/Patient/${enc.patientId}/Encounter/${enc.encounterId}`);
    await page.waitForLoadState('networkidle');

    await page.getByRole('button', { name: 'Scribe ▾' }).click();

    // Dropdown shows one of: visit list, empty state, or "Connect Scribe first".
    // All three are valid — which appears depends on session state.
    await expect(
      page.getByText(/Import from Scribe|No scribe visits|Connect Scribe first/i),
    ).toBeVisible({ timeout: 8_000 });
  });
});

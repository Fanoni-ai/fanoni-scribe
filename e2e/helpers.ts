/* Shared helpers for the Playwright suite.
 *
 * Login uses the seed owner credentials. In CI we set OWNER_EMAIL +
 * OWNER_PASSWORD on the runner; locally they default to the seed values
 * the seed script prints on first run.
 *
 * Tests do NOT exercise Gemini/Vertex AI — those calls would either fail
 * (no creds in CI) or cost money. Instead we drive every flow up to "needs
 * audio" and assert the right screen + state. The full pipeline runs in
 * the staging Cloud Run deploy as a smoke check.
 *
 * Tests own their own data. The seed creates only the tenant + owner —
 * patients/visits don't exist until a test creates them via the API.
 * Helpers below give specs a one-call way to provision what they need.
 */
import type { APIRequestContext, Page } from '@playwright/test';

export const SEED_EMAIL    = process.env.OWNER_EMAIL    ?? 'admin@fanoni.local';
export const SEED_PASSWORD = process.env.OWNER_PASSWORD ?? 'change-me-in-prod';

export async function loginAsOwner(page: Page): Promise<void> {
  await page.goto('/login');
  await page.locator('#email').fill(SEED_EMAIL);
  await page.locator('#password').fill(SEED_PASSWORD);
  await page.getByRole('button', { name: /sign in|log in/i }).click();
  // After successful sign-in LoginPage navigates to /web (and the
  // responsive shell may then push /web → /web/today on mobile widths).
  // Wait for either landing — and surface a real error if we stay on
  // /login because credentials were rejected.
  //
  // waitUntil:'commit' fires when the new URL is committed (history
  // entry created), NOT when 'load' event completes. WebKit on GitHub
  // Actions had load events on the /web route exceeding 30s due to
  // lazy chunk loading + service worker registration. The URL change
  // happens long before that. We only care that the route actually
  // moved off /login — commit is the right signal.
  await page.waitForURL((url) => !/\/login(\?|$)/.test(url.pathname), {
    timeout: 30_000,
    waitUntil: 'commit',
  });
}

/** Get an access token piggybacking on the page's existing session.
 *
 *  Playwright's APIRequestContext shares cookies with the BrowserContext
 *  it was created from, so /api/auth/refresh works with the refresh
 *  cookie the page received during loginAsOwner. Importantly, do NOT
 *  call /api/auth/login here a second time — that issues a fresh
 *  refresh-token cookie which rotates the page's session out of date,
 *  triggering an unauthorized loop the next time the page makes an API
 *  call. */
export async function getAccessToken(_page: Page, request: APIRequestContext): Promise<string> {
  const res = await request.post('/api/auth/refresh');
  if (!res.ok()) {
    throw new Error(`refresh failed (${res.status()}): ${await res.text()} — did you call loginAsOwner(page) first?`);
  }
  const body = (await res.json()) as { accessToken: string };
  return body.accessToken;
}

interface ApiPatient {
  id: string;
  mrn: string;
  name: string;
}

/** Create a fresh test patient via the API, return the id + name.
 *  Each call uses a unique MRN so tests can run in parallel without
 *  unique-constraint collisions. */
export async function createTestPatient(
  request: APIRequestContext,
  token: string,
  overrides: Partial<ApiPatient> = {},
): Promise<ApiPatient> {
  const suffix = Math.random().toString(36).slice(2, 8);
  const body = {
    mrn:  overrides.mrn  ?? `TEST-${suffix}`,
    name: overrides.name ?? `Test Patient ${suffix}`,
    dob:  '1985-06-15',
    sex:  'F',
  };
  const res = await request.post('/api/patients', {
    headers: { Authorization: `Bearer ${token}` },
    data: body,
  });
  if (!res.ok()) {
    throw new Error(`createTestPatient failed (${res.status()}): ${await res.text()}`);
  }
  return (await res.json()) as ApiPatient;
}

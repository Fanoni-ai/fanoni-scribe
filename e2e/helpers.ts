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
 */
import type { Page } from '@playwright/test';

export const SEED_EMAIL    = process.env.OWNER_EMAIL    ?? 'admin@fanoni.local';
export const SEED_PASSWORD = process.env.OWNER_PASSWORD ?? 'change-me-in-prod';

export async function loginAsOwner(page: Page): Promise<void> {
  await page.goto('/login');
  await page.getByLabel(/email/i).fill(SEED_EMAIL);
  await page.getByLabel(/password/i).fill(SEED_PASSWORD);
  await page.getByRole('button', { name: /sign in|log in/i }).click();
  // Land on the desktop dashboard (or mobile worklist on small screens).
  await page.waitForURL(/\/web(\/|$)|\/worklist/);
}

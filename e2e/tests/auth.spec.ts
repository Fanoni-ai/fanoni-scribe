import { expect, test } from '@playwright/test';
import { loginAsOwner } from '../helpers';

test.describe('Authentication', () => {
  test('unauthenticated user is bounced to /signin from /web', async ({ page }) => {
    await page.goto('/web');
    await expect(page).toHaveURL(/\/signin/);
  });

  test('owner can log in and reach the dashboard', async ({ page }) => {
    await loginAsOwner(page);
    // V2 cutover: the workspace home is /dashboard for every viewport.
    await expect(page).toHaveURL(/\/dashboard$/);
  });

  test('health endpoint returns ok=true', async ({ request }) => {
    const res = await request.get('/api/health');
    expect(res.ok()).toBeTruthy();
    const body = await res.json() as { ok: boolean; db: boolean };
    expect(body.ok).toBe(true);
    expect(body.db).toBe(true);
  });
});

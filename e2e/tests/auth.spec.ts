import { expect, test } from '@playwright/test';
import { loginAsOwner } from '../helpers';

test.describe('Authentication', () => {
  test('unauthenticated user is bounced to /login from /web', async ({ page }) => {
    await page.goto('/web');
    await expect(page).toHaveURL(/\/login/);
  });

  test('owner can log in and reach the dashboard', async ({ page }) => {
    await loginAsOwner(page);
    // Either /web (desktop dashboard) or /web/today (mobile worklist on phone projects).
    await expect(page).toHaveURL(/\/web(\/today)?$/);
  });

  test('health endpoint returns ok=true', async ({ request }) => {
    const res = await request.get('/api/health');
    expect(res.ok()).toBeTruthy();
    const body = await res.json() as { ok: boolean; db: boolean };
    expect(body.ok).toBe(true);
    expect(body.db).toBe(true);
  });
});

import { expect, test } from '@playwright/test';
import { loginAsOwner } from '../helpers';

test.describe('Dashboard + Visits (V2)', () => {
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-chrome',
      'Workspace layout is validated once on desktop-chrome.');
  });

  test('dashboard renders hero + today schedule', async ({ page }) => {
    await loginAsOwner(page);
    await page.goto('/dashboard');
    const v2 = page.locator('.fanoni-v2');
    await expect(v2.getByText(/Good (morning|afternoon|evening)/).first()).toBeVisible({ timeout: 15_000 });
    await expect(v2.getByRole('heading', { name: "Today's schedule" })).toBeVisible();
  });

  test('visits deep link renders the V2 visits screen', async ({ page }) => {
    await loginAsOwner(page);
    await page.goto('/visits');
    await expect(page).toHaveURL(/\/visits$/);
    const v2 = page.locator('.fanoni-v2');
    await expect(v2.getByRole('heading', { name: 'Visits' }).first()).toBeVisible({ timeout: 15_000 });
  });
});

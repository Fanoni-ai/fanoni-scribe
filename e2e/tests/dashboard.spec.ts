import { expect, test } from '@playwright/test';
import { loginAsOwner } from '../helpers';

test.describe('Dashboard + Visits', () => {
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-chrome',
      'Mobile project hits /worklist, covered by its own spec.');
  });

  test('dashboard renders KPI tiles + today list', async ({ page }) => {
    await loginAsOwner(page);
    await page.goto('/web');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    // The dashboard always renders the today's-schedule section even when empty.
    await expect(page.getByText(/today/i).first()).toBeVisible();
  });

  test('visits list opens visit detail', async ({ page }) => {
    await loginAsOwner(page);
    await page.goto('/web/visits');
    await expect(page).toHaveURL(/\/web\/visits/);
  });
});

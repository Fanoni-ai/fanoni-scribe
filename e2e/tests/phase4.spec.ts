import { expect, test } from '@playwright/test';
import { loginAsOwner } from '../helpers';

/* Phase 4 surfaces wired to real backends (migration 022/023):
 * forms CRUD, profile edit (PATCH /me), billing pilot state, notifications.
 * These run on desktop-chrome only — same convention as the other V2 specs. */
test.describe('Phase 4 — forms / profile / billing / notifications (V2)', () => {
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-chrome',
      'Phase 4 screens validated once on desktop-chrome.');
  });

  test('My Forms — create a form, it persists', async ({ page }) => {
    await loginAsOwner(page);
    await page.goto('/forms');
    const v2 = page.locator('.fanoni-v2');
    await expect(v2.getByRole('heading', { name: 'My Forms' })).toBeVisible({ timeout: 15_000 });

    // The create flow uses window.prompt for the name — accept it with a
    // unique title so the assertion is deterministic on a shared dev DB.
    const title = `E2E Intake ${Date.now()}`;
    page.once('dialog', (d) => d.accept(title));
    await v2.getByRole('button', { name: /Create form/ }).click();

    // The new card appears after the live reload.
    await expect(v2.getByRole('heading', { name: title })).toBeVisible({ timeout: 15_000 });
  });

  test('Profile — edit name and save (PATCH /me round-trips)', async ({ page }) => {
    await loginAsOwner(page);
    await page.goto('/profile');
    const v2 = page.locator('.fanoni-v2');
    await expect(v2.getByText('Personal information')).toBeVisible({ timeout: 15_000 });

    const nameField = v2.getByLabel('Full name');
    const original = await nameField.inputValue();
    const edited = `${original} ✎`;
    await nameField.fill(edited);
    await v2.getByRole('button', { name: 'Save changes' }).click();
    await expect(v2.getByText('Profile saved')).toBeVisible({ timeout: 10_000 });

    // Reload and confirm it persisted, then restore the original name so the
    // change doesn't leak into other specs (tests own their data — gotcha #10).
    await page.reload();
    await expect(v2.getByLabel('Full name')).toHaveValue(edited, { timeout: 15_000 });
    await v2.getByLabel('Full name').fill(original);
    await v2.getByRole('button', { name: 'Save changes' }).click();
    await expect(v2.getByText('Profile saved')).toBeVisible({ timeout: 10_000 });
  });

  test('Billing — renders pilot state when Stripe is unconfigured', async ({ page }) => {
    await loginAsOwner(page);
    await page.goto('/billing');
    const v2 = page.locator('.fanoni-v2');
    await expect(v2.getByRole('heading', { name: /Billing & Subscription/ })).toBeVisible({ timeout: 15_000 });
    // No Stripe key in the local stack → honest pilot badge, never a dead
    // "Upgrade" button that 404s.
    await expect(v2.getByText(/Included during pilot/)).toBeVisible();
  });

  test('Notifications — bell opens the panel', async ({ page }) => {
    await loginAsOwner(page);
    await page.goto('/dashboard');
    const v2 = page.locator('.fanoni-v2');
    await expect(v2.getByText(/Good (morning|afternoon|evening)/).first()).toBeVisible({ timeout: 15_000 });
    await v2.getByRole('button', { name: 'Notifications' }).click();
    // Empty feed on a fresh tenant → the caught-up empty state.
    await expect(v2.getByText(/all caught up/i)).toBeVisible({ timeout: 5_000 });
  });
});

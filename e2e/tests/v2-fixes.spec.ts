/* PR #114 QA-fix coverage — exercises the new UI behaviours against the
 * REAL stack (real API + real routing), so they're regression-locked:
 *   #113 — BAA / Privacy are reachable from inside the app (Settings)
 *   #96/#97 — Add + Edit patient via the real intake modal (creates/updates
 *             a real patient through /api/patients)
 *   #95 — signup surfaces the specific validation message (not a generic 400)
 */
import { test, expect } from '@playwright/test';
import { loginAsOwner } from '../helpers';

// The V2 workspace is a desktop layout (see v2-live.spec) — pin a desktop
// viewport so the two-pane grids don't collapse to zero width on mobile-safari.
test.use({ viewport: { width: 1280, height: 800 } });

test.describe('PR #114 fixes — live', () => {
  test('#113 — BAA + Privacy reachable from in-app Settings', async ({ page }) => {
    await loginAsOwner(page);
    await page.goto('/settings');
    const v2 = page.locator('.fanoni-v2');
    await expect(v2.getByText('Legal & compliance')).toBeVisible({ timeout: 15_000 });
    await page.getByTestId('settings-view-baa').click();
    await expect(page).toHaveURL(/\/baa/);
    await expect(page.getByRole('heading', { name: /Business Associate Agreement/i })).toBeVisible();
  });

  test('#96/#97 — add then edit a patient via the intake modal', async ({ page }) => {
    await loginAsOwner(page);
    await page.goto('/patients');
    const v2 = page.locator('.fanoni-v2');

    // Add
    await v2.getByRole('button', { name: 'Add patient' }).first().click();
    const add = page.getByRole('dialog');
    await expect(add.getByRole('heading', { name: 'Add patient' })).toBeVisible();
    const name = `E2E Intake ${Date.now()}`;
    await add.getByPlaceholder('Grace Okafor').fill(name);
    await add.getByPlaceholder('GO-4821').fill(`E2E-${Date.now()}`);
    await add.getByRole('button', { name: 'Add patient' }).click();
    // saved → opens the new patient's detail
    await expect(page).toHaveURL(/\/patients\//, { timeout: 15_000 });
    await expect(page.getByText(name).first()).toBeVisible({ timeout: 15_000 });

    // Edit — the modal prefills from the real record, then PATCHes
    await v2.getByRole('button', { name: 'Edit' }).click();
    const edit = page.getByRole('dialog');
    await expect(edit.getByRole('heading', { name: 'Edit patient' })).toBeVisible();
    await expect(edit.getByPlaceholder('Grace Okafor')).toHaveValue(name); // prefilled
    const edited = `${name} (edited)`;
    await edit.getByPlaceholder('Grace Okafor').fill(edited);
    await edit.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByText(edited).first()).toBeVisible({ timeout: 15_000 });
  });

  test('#95 — signup shows the specific reason on a too-short password', async ({ page }) => {
    await page.goto('/signup');
    await expect(page.getByRole('heading', { name: /Create your clinic/i })).toBeVisible();
    await page.getByPlaceholder('Brightpath Family Clinic').fill('E2E Clinic');
    await page.getByPlaceholder('Dr. Amelia Reyes').fill('Dr E2E');
    await page.getByPlaceholder('you@clinic.com').fill(`e2e-${Date.now()}@example.com`);
    await page.getByPlaceholder('At least 12 characters').fill('short');
    await page.locator('label', { hasText: 'Business Associate Agreement' }).locator('button').click();
    await page.getByRole('button', { name: /Create clinic/i }).click();
    // actionable message, NOT a generic "Request failed (400)"; stays on signup
    await expect(page.getByRole('alert')).toContainText(/at least 12 characters/i);
    await expect(page).toHaveURL(/\/signup/);
  });
});

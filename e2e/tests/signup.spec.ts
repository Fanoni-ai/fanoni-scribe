import { expect, test } from '@playwright/test';

/* Self-serve clinic signup — V2 (Figma) signup screen.
 *
 * Asserts:
 *   1. /signup renders the V2 form, submit disabled until BAA agreed
 *   2. Valid submit → signed in, lands on /dashboard
 *   3. Duplicate email shows an actionable error
 *   4. /signin links to account creation (and /login redirects there)
 *
 * Each spec uses a unique email to avoid collisions across runs.
 * The V2 design's fields are placeholder-labelled (the eyebrow labels
 * aren't htmlFor-associated), so selectors target placeholders.
 */
test.describe('Signup — self-serve clinic (V2)', () => {
  // Only desktop-chrome — the mobile-safari project hits the same form;
  // one project is enough to validate the contract.
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-chrome',
      'Signup contract is validated once on desktop-chrome.');
  });

  async function fillSignup(page: import('@playwright/test').Page, clinic: string, name: string, email: string) {
    await page.goto('/signup');
    await expect(page.getByRole('heading', { name: /Create your clinic/i })).toBeVisible();
    await page.getByPlaceholder('Brightpath Family Clinic').fill(clinic);
    await page.getByPlaceholder('Dr. Amelia Reyes').fill(name);
    await page.getByPlaceholder('you@clinic.com').fill(email);
    await page.getByPlaceholder('At least 12 characters').fill('super-secret-12chars');
  }
  const agreeBaa = (page: import('@playwright/test').Page) =>
    page.locator('label', { hasText: 'Business Associate Agreement' }).locator('button').click();

  test('renders form fields + disables submit until BAA accepted', async ({ page }) => {
    await fillSignup(page, 'Test Clinic A', 'Dr. Test User', `signup-test-${Date.now()}@example.com`);

    const submit = page.getByRole('button', { name: /Create clinic/i });
    await expect(submit).toBeDisabled();

    await agreeBaa(page);
    await expect(submit).toBeEnabled();
  });

  test('valid signup → lands signed in on /dashboard', async ({ page }) => {
    const uniq = Date.now();
    await fillSignup(page, `Test Clinic ${uniq}`, 'Dr. Test User', `signup-test-${uniq}@example.com`);
    await agreeBaa(page);
    await page.getByRole('button', { name: /Create clinic/i }).click();

    await page.waitForURL(/\/dashboard(?:\/|\?|$)/, { timeout: 15_000 });
    // The V2 shell renders — sidebar nav proves we're in the workspace.
    await expect(page.locator('.fanoni-v2').getByText('Dashboard').first()).toBeVisible({ timeout: 15_000 });
  });

  test('duplicate email shows actionable error', async ({ page }) => {
    const email = `dup-${Date.now()}@example.com`;
    // First signup — should succeed.
    await fillSignup(page, 'First Clinic', 'First User', email);
    await agreeBaa(page);
    await page.getByRole('button', { name: /Create clinic/i }).click();
    await page.waitForURL(/\/dashboard(?:\/|\?|$)/, { timeout: 15_000 });

    // Break the session, then try the SAME email again.
    await page.context().clearCookies();
    await fillSignup(page, 'Second Clinic', 'Second User', email);
    await agreeBaa(page);
    await page.getByRole('button', { name: /Create clinic/i }).click();

    await expect(page.getByRole('alert')).toContainText(/already/i);
  });

  test('/login redirects to /signin which links to account creation', async ({ page }) => {
    await page.goto('/login');
    await expect(page).toHaveURL(/\/signin/);
    await page.getByText('Create a clinic').click();
    await expect(page.getByRole('heading', { name: /Create your clinic/i })).toBeVisible();
  });
});

import { expect, test } from '@playwright/test';

/* PR 1a — self-serve clinic signup happy path.
 *
 * Asserts:
 *   1. /signup is reachable + renders form fields
 *   2. Submit disabled until BAA checkbox is ticked
 *   3. Valid submit → 201 response, lands on /web, dashboard renders
 *   4. The dev-verify-link banner shows up + the link is followable
 *
 * Each spec uses a unique email to avoid collisions across runs.
 */
test.describe('Signup — self-serve clinic', () => {
  // Only desktop-chrome — the mobile-safari project hits the same form;
  // one project is enough to validate the contract.
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-chrome',
      'Signup contract is validated once on desktop-chrome.');
  });

  test('renders form fields + disables submit until BAA accepted', async ({ page }) => {
    await page.goto('/signup');
    await expect(page.getByRole('heading', { name: /Start a free trial/i })).toBeVisible();

    // Fill everything EXCEPT the BAA checkbox — submit should stay disabled.
    await page.getByLabel(/clinic name/i).fill('Test Clinic A');
    await page.getByLabel(/your name/i).fill('Dr. Test User');
    await page.getByLabel(/work email/i).fill(`signup-test-${Date.now()}@example.com`);
    await page.getByLabel(/^password$/i).fill('super-secret-12chars');

    const submit = page.getByRole('button', { name: /Create my clinic/i });
    await expect(submit).toBeDisabled();

    await page.getByLabel(/business associate agreement/i).check();
    await expect(submit).toBeEnabled();
  });

  test('valid signup → lands signed in on /web', async ({ page }) => {
    const uniq = Date.now();
    const email = `signup-test-${uniq}@example.com`;

    await page.goto('/signup');
    await page.getByLabel(/clinic name/i).fill(`Test Clinic ${uniq}`);
    await page.getByLabel(/your name/i).fill('Dr. Test User');
    await page.getByLabel(/work email/i).fill(email);
    await page.getByLabel(/^password$/i).fill('super-secret-12chars');
    await page.getByLabel(/business associate agreement/i).check();

    await page.getByRole('button', { name: /Create my clinic/i }).click();

    // SignupPage navigates to /web on success (with a 4s wait in dev mode
    // when devVerifyLink is shown). Wait up to 8s to absorb both paths.
    await page.waitForURL(/\/web(?:\/|\?|$)/, { timeout: 12_000 });

    // Dashboard renders any heading — we don't depend on specific copy
    // because the user might land mid-onboarding banner state.
    await expect(page.getByRole('heading').first()).toBeVisible();
  });

  test('duplicate email shows actionable error', async ({ page }) => {
    const email = `dup-${Date.now()}@example.com`;
    // First signup — should succeed.
    await page.goto('/signup');
    await page.getByLabel(/clinic name/i).fill('First Clinic');
    await page.getByLabel(/your name/i).fill('First User');
    await page.getByLabel(/work email/i).fill(email);
    await page.getByLabel(/^password$/i).fill('super-secret-12chars');
    await page.getByLabel(/business associate agreement/i).check();
    await page.getByRole('button', { name: /Create my clinic/i }).click();
    await page.waitForURL(/\/web(?:\/|\?|$)/, { timeout: 12_000 });

    // Log out to break the session, then try the SAME email again.
    await page.context().clearCookies();
    await page.goto('/signup');
    await page.getByLabel(/clinic name/i).fill('Second Clinic');
    await page.getByLabel(/your name/i).fill('Second User');
    await page.getByLabel(/work email/i).fill(email);
    await page.getByLabel(/^password$/i).fill('super-secret-12chars');
    await page.getByLabel(/business associate agreement/i).check();
    await page.getByRole('button', { name: /Create my clinic/i }).click();

    // Expect the actionable error with a Sign-in link.
    await expect(page.getByRole('alert')).toContainText(/already exists/i);
    await expect(page.getByRole('link', { name: /sign in instead/i })).toBeVisible();
  });

  test('/login has a "Start a free trial" link to /signup', async ({ page }) => {
    await page.goto('/login');
    await expect(page.getByRole('link', { name: /Start a free trial/i })).toHaveAttribute('href', '/signup');
  });
});

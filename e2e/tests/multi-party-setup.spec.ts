import { expect, test } from '@playwright/test';
import { loginAsOwner } from '../helpers';

/* Tier 3.8 Phase 3a smoke test.
 *
 * Drives the multi-party diarization happy path WITHOUT actually recording
 * audio (Gemini calls are out of scope for CI). Asserts:
 *
 *  1. We can reach the Patients page after login
 *  2. Starting a visit lands on the new Setup screen with the implicit
 *     DOCTOR + PATIENT rows present
 *  3. Adding a Legal Guardian, an Interpreter (with language), and a Nurse
 *     persists across reload
 *  4. The "Remove" button takes a participant off the list
 *  5. "Continue to consent" advances to the consent screen
 *
 * If any of this breaks, the multi-party flow is broken end-to-end and the
 * PR cannot merge.
 */
test.describe('Visit setup — multi-party diarization', () => {
  // Only desktop-chrome — mobile drives the same routes but the form
  // ergonomics differ; one project is enough to validate the wire contract.
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-chrome',
      'Setup-page UI is validated once on desktop-chrome.');
  });

  test('start visit → setup screen renders implicit doctor + patient', async ({ page }) => {
    await loginAsOwner(page);
    await page.goto('/web/patients');
    // First patient row → patient detail → "Start visit" button
    await page.getByRole('link', { name: /view/i }).first().click();
    await page.getByRole('button', { name: /start visit|new visit/i }).click();
    // Briefing screen: "Start recording" creates the visit and routes to /setup
    await page.getByRole('button', { name: /start recording/i }).click();
    await expect(page).toHaveURL(/\/web\/visits\/[^/]+\/setup/);

    // Implicit roles section shows both DOCTOR + PATIENT chips
    await expect(page.getByText(/who's in the room/i)).toBeVisible();
    await expect(page.getByText(/implicit roles/i)).toBeVisible();
    await expect(page.locator('.participant-row').filter({ hasText: /doctor/i })).toBeVisible();
    await expect(page.locator('.participant-row').filter({ hasText: /patient/i })).toBeVisible();
  });

  test('add guardian + interpreter + nurse, remove one, continue', async ({ page }) => {
    await loginAsOwner(page);
    await page.goto('/web/patients');
    await page.getByRole('link', { name: /view/i }).first().click();
    await page.getByRole('button', { name: /start visit|new visit/i }).click();
    await page.getByRole('button', { name: /start recording/i }).click();
    await expect(page).toHaveURL(/\/web\/visits\/[^/]+\/setup/);

    // Add LEGAL_GUARDIAN (default option) with a name + relationship
    await page.getByLabel(/^role$/i).selectOption('LEGAL_GUARDIAN');
    await page.getByLabel(/name \(optional\)/i).fill('Mrs. Smith');
    await page.getByLabel(/relationship/i).fill('mother');
    await page.getByRole('button', { name: /\+ add participant/i }).click();
    await expect(page.locator('.participant-row').filter({ hasText: /legal guardian/i })).toBeVisible();

    // Add INTERPRETER with a BCP-47 language tag
    await page.getByLabel(/^role$/i).selectOption('INTERPRETER');
    await page.getByLabel(/name \(optional\)/i).fill('M. Diallo');
    await page.getByLabel(/interprets to \/ from/i).selectOption('yo');
    await page.getByRole('button', { name: /\+ add participant/i }).click();
    await expect(page.locator('.participant-row').filter({ hasText: /interpreter/i })).toBeVisible();

    // Add NURSE — no role-specific extra fields
    await page.getByLabel(/^role$/i).selectOption('NURSE');
    await page.getByLabel(/name \(optional\)/i).fill('RN Jane');
    await page.getByRole('button', { name: /\+ add participant/i }).click();
    await expect(page.locator('.participant-row').filter({ hasText: /nurse/i })).toBeVisible();

    // Reload to confirm persistence
    await page.reload();
    await expect(page.locator('.participant-row').filter({ hasText: /legal guardian/i })).toBeVisible();
    await expect(page.locator('.participant-row').filter({ hasText: /interpreter/i })).toBeVisible();
    await expect(page.locator('.participant-row').filter({ hasText: /nurse/i })).toBeVisible();

    // Remove the nurse
    await page.locator('.participant-row').filter({ hasText: /nurse/i })
      .getByRole('button', { name: /remove/i }).click();
    await expect(page.locator('.participant-row').filter({ hasText: /nurse/i })).toHaveCount(0);

    // Continue → consent
    await page.getByRole('button', { name: /continue to consent/i }).click();
    await expect(page).toHaveURL(/\/web\/visits\/[^/]+\/consent/);
  });
});

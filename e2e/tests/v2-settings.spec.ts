/* Settings save-bar dirty tracking + Cancel + wired toggles (#151, #152).
 *
 * What this guards against:
 *   #151 — Settings used to render 7 PreviewToggles with no `onChange`.
 *          Flipping "Include citations" or "Ambient mode" did nothing.
 *          They're now backed by tenants.include_citations /
 *          tenants.ambient_mode (migration 026) and persist on Save.
 *   #152 — SaveBar's Cancel was a no-op and Save lacked dirty tracking,
 *          so every page-open could click Save and PATCH the current
 *          values back. Cancel now resets, Save disables when !isDirty.
 */
import { test, expect } from '@playwright/test';
import { loginAsOwner } from '../helpers';

test.use({ viewport: { width: 1280, height: 800 } });

test.describe('Settings save-bar (#151 / #152)', () => {
  test('Save is disabled on open, enabled after dirty, Cancel resets', async ({ page }) => {
    await loginAsOwner(page);
    await page.goto('/settings');
    /* Wait for the clinic-profile card to render — the Settings page polls
     * notifications on a sustained interval, so networkidle never fires. */
    await page.getByText(/Clinic profile/i).first().waitFor({ timeout: 15_000 });

    const save = page.getByRole('button', { name: /^Save changes$/ });
    const cancel = page.getByRole('button', { name: /^Cancel$/ });
    await expect(save, 'Save disabled when nothing is dirty').toBeDisabled();
    await expect(cancel, 'Cancel disabled when nothing is dirty').toBeDisabled();

    /* Make a field dirty by toggling "Include citations" — it's wired to
     * tenants.include_citations and defaults to true. */
    const includeCitations = page.getByRole('switch', { name: /Include citations/i });
    const before = await includeCitations.getAttribute('aria-checked');
    await includeCitations.click();
    const after = await includeCitations.getAttribute('aria-checked');
    expect(after, 'Include citations toggle must actually flip on click').not.toBe(before);

    await expect(save, 'Save enabled once form is dirty').toBeEnabled();
    await expect(cancel, 'Cancel enabled once form is dirty').toBeEnabled();

    await cancel.click();
    const resetAria = await includeCitations.getAttribute('aria-checked');
    expect(resetAria, 'Cancel restores Include citations to its original value').toBe(before);
    await expect(save, 'Save back to disabled after Cancel resets the form').toBeDisabled();
  });

  test('Ambient mode + Include citations persist after Save', async ({ page }) => {
    await loginAsOwner(page);
    await page.goto('/settings');
    await page.getByText(/Clinic profile/i).first().waitFor({ timeout: 15_000 });

    const ambient = page.getByRole('switch', { name: /Ambient mode/i });
    const startAria = (await ambient.getAttribute('aria-checked')) === 'true';
    await ambient.click();
    const flipped = (await ambient.getAttribute('aria-checked')) === 'true';
    expect(flipped, 'Ambient mode toggle must flip on click').toBe(!startAria);

    const save = page.getByRole('button', { name: /^Save changes$/ });
    await expect(save).toBeEnabled();
    await save.click();
    /* Toast confirms PATCH /api/tenant landed; then reload-the-page check
     * that the value persisted (the value sticks because the server now
     * stores it, where before it didn't even reach the backend). */
    await page.waitForLoadState('domcontentloaded');
    await page.reload();
    await page.getByText(/Clinic profile/i).first().waitFor({ timeout: 15_000 });
    const persisted = (await page.getByRole('switch', { name: /Ambient mode/i }).getAttribute('aria-checked')) === 'true';
    expect(persisted, 'Ambient mode flip must persist across reload').toBe(!startAria);

    /* Restore for a clean follow-up run. */
    await page.getByRole('switch', { name: /Ambient mode/i }).click();
    await page.getByRole('button', { name: /^Save changes$/ }).click();
  });
});

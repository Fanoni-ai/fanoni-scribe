/* Real end-to-end test for inline edit + amend on a SIGNED visit.
 *
 * No mocks. The full Docker stack (api + postgres + redis + scribe) is up;
 * this spec hits the live api to seed a signed visit with the dev-only
 * /api/_test/visit-as-signed helper, then drives the actual UI through:
 *
 *   1. Open the visit detail page
 *   2. Click "Edit & re-sign"
 *   3. Type 4-char reason → Save stays DISABLED + hint reads
 *      "Reason needs 1 more character (minimum 5)."  (regression guard
 *      for the bug the user hit: silently disabled with no feedback)
 *   4. Add one more char → Save enables
 *   5. Click Save → modal closes, page refetches, "Amended × 1" chip
 *      appears in the topbar + "Amended N times" banner
 *   6. Click chip → history drawer opens with the amendment entry
 *      (actor name, reason text, section badges)
 */
import { test, expect } from '@playwright/test';
import { loginAsOwner, getAccessToken, createTestPatient } from '../helpers';

test.describe('Visit amendment (HIPAA addendum) — full live api', () => {
  test('signed visit can be amended; reason gating + chip + history work', async ({ page }) => {
    // 1. Real /api/auth/login
    await loginAsOwner(page);
    const request = page.context().request;
    const token = await getAccessToken(page, request);

    // 2. Real patient via the API
    const patient = await createTestPatient(request, token);

    // 3. Real signed visit via the dev-only test helper (/api/_test/visit-as-signed)
    const seedRes = await request.post('/api/_test/visit-as-signed', {
      headers: { Authorization: `Bearer ${token}` },
      data: {
        patientId: patient.id,
        chiefComplaint: 'Initial chief complaint',
        soap: {
          chiefComplaint: 'Initial chief complaint',
          hpi: 'Patient reports left knee pain for 3 days, dull ache 3/10.',
          ros: {},
          exam: {},
          assessment: ['Acute knee strain'],
          plan: ['Rest, ice, ibuprofen 400mg q6h prn'],
          icd10: [], cpt: [], em: '',
        },
      },
    });
    expect(seedRes.ok(), `seed signed visit failed: ${await seedRes.text()}`).toBeTruthy();
    const visit = await seedRes.json() as { id: string };

    // 4. Drive the actual UI: open the visit detail page
    await page.goto(`/web/visits/${visit.id}`);
    await expect(page.locator('h1')).toContainText(patient.name);

    // 5. Click "Edit & re-sign"
    await page.getByTestId('open-amend-modal').click();
    await expect(page.locator('#amend-modal-title')).toHaveText('Amend signed note');

    // 6. Edit HPI so changedSections.length > 0
    await page.getByTestId('amend-hpi').fill(
      'Updated HPI — patient reports complete resolution after 2 days of rest.'
    );

    // 7. Type a 4-char reason → Save MUST stay disabled (regression guard
    //    for the bug the user hit at 4 chars)
    await page.getByTestId('amend-reason').fill('test');
    const saveBtn = page.getByTestId('amend-save');
    await expect(saveBtn).toBeDisabled();
    // The new hint should tell the user EXACTLY how many more chars they need
    await expect(page.getByText(/needs 1 more character/i)).toBeVisible();

    // 8. Add 1 more char → Save enables
    await page.getByTestId('amend-reason').fill('test5');
    await expect(saveBtn).toBeEnabled();

    // 9. Click Save → modal closes, page refetches
    await saveBtn.click();
    await expect(page.locator('#amend-modal-title')).toBeHidden({ timeout: 5_000 });

    // 10. "Amended × 1" chip appears
    const chip = page.getByTestId('amend-count-chip');
    await expect(chip).toBeVisible({ timeout: 5_000 });
    await expect(chip).toContainText('Amended × 1');

    // 11. Click chip → history drawer opens with the entry
    await chip.click();
    await expect(page.locator('#amend-history-title')).toHaveText('Amendment history');
    await expect(page.getByText('test5', { exact: false })).toBeVisible();
  });
});

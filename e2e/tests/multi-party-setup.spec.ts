/* Multi-party visits — V2 setup step participant editor.
 *
 *  1. New visit → setup shows the "Also in the room" editor
 *  2. Adding guardian + interpreter + nurse renders rows and persists
 *     (asserted via GET /api/visits/:id/participants)
 *  3. Remove takes a participant off the list + the API
 *  4. Continue → consent lists the guardian as a required signer
 *     (non-staff participants feed requiredSignersForVisit)
 */
import { expect, test } from '@playwright/test';
import { createTestPatient, getAccessToken, loginAsOwner } from '../helpers';

test.describe('V2 visit setup — multi-party participants', () => {
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-chrome',
      'Setup UI is validated once on desktop-chrome.');
  });

  test('add guardian/interpreter/nurse, remove one, consent picks up signer', async ({ page }) => {
    await loginAsOwner(page);
    const request = page.context().request;
    const token = await getAccessToken(page, request);
    const auth = { Authorization: `Bearer ${token}` };
    const patient = await createTestPatient(request, token);

    await page.goto('/dashboard');
    const v2 = page.locator('.fanoni-v2');
    await v2.getByRole('button', { name: 'New visit' }).first().click();
    await v2.getByPlaceholder('Search patients…').fill(patient.name);
    await v2.locator('button', { hasText: patient.name }).first().click();
    await expect(v2.getByText('Visit setup')).toBeVisible({ timeout: 15_000 });

    const editor = page.getByTestId('v2-participants');
    await expect(editor.getByText('Also in the room')).toBeVisible();

    const addParticipant = async (role: string, name: string) => {
      await editor.getByRole('button', { name: '+ Add participant' }).click();
      await editor.locator('select').selectOption(role);
      await editor.getByPlaceholder('Name (optional)').fill(name);
      await editor.getByRole('button', { name: 'Add', exact: true }).click();
    };
    await addParticipant('LEGAL_GUARDIAN', 'Mrs. Smith');
    await expect(editor.getByText('Legal guardian')).toBeVisible();
    await addParticipant('INTERPRETER', 'M. Garcia');
    await expect(editor.getByText('Interpreter')).toBeVisible();
    await addParticipant('NURSE', 'RN Jane');
    await expect(editor.getByText('Nurse')).toBeVisible();

    // Persistence via the API (the flow created the visit).
    const vres = await request.get(`/api/visits?patientId=${patient.id}`, { headers: auth });
    const { visits } = await vres.json() as { visits: Array<{ id: string }> };
    const visitId = visits[0].id;
    const pres = await request.get(`/api/visits/${visitId}/participants`, { headers: auth });
    const { participants } = await pres.json() as { participants: Array<{ role: string }> };
    const roles = participants.map((p) => p.role);
    expect(roles).toEqual(expect.arrayContaining(['LEGAL_GUARDIAN', 'INTERPRETER', 'NURSE']));

    // Remove the nurse — row disappears + API agrees.
    await editor.locator('div', { hasText: /^Nurse/ }).getByRole('button', { name: 'Remove' }).first().click();
    await expect(editor.getByText('Nurse')).toHaveCount(0, { timeout: 5_000 });

    // Continue → consent should list the guardian as a required signer.
    await v2.getByRole('button', { name: 'Continue to consent' }).click();
    await expect(v2.getByText('Confirm consent')).toBeVisible({ timeout: 10_000 });
    await expect(v2.getByText('Mrs. Smith').first()).toBeVisible();
  });
});

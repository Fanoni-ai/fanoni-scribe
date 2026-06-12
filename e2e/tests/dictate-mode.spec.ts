/* Dictate mode — V2 flow + API round-trip.
 *
 *   1. POST /api/visits accepts mode='dictate' and persists it
 *   2. PATCH /api/visits/:id flips mode back
 *   3. The V2 setup step's "Dictation" card PATCHes the flow's visit
 *      to mode='dictate' when continuing
 */
import { test, expect } from '@playwright/test';
import { loginAsOwner, getAccessToken, createTestPatient } from '../helpers';

test.describe('Dictate mode — live api (V2)', () => {
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-chrome',
      'Flow is validated once on desktop-chrome.');
  });

  test('mode round-trips via API and the V2 setup step', async ({ page }) => {
    await loginAsOwner(page);
    const request = page.context().request;
    const token = await getAccessToken(page, request);
    const auth = { Authorization: `Bearer ${token}` };

    // 1+2. API contract.
    const apiPatient = await createTestPatient(request, token);
    const visitRes = await request.post('/api/visits', {
      headers: auth,
      data: { patientId: apiPatient.id, chiefComplaint: 'Dictate test', mode: 'dictate' },
    });
    expect(visitRes.ok()).toBeTruthy();
    const seeded = await visitRes.json() as { id: string; mode: string };
    expect(seeded.mode).toBe('dictate');
    const patchRes = await request.patch(`/api/visits/${seeded.id}`, { headers: auth, data: { mode: 'record' } });
    expect((await patchRes.json() as { mode: string }).mode).toBe('record');

    // 3. UI: the V2 setup step.
    const patient = await createTestPatient(request, token);
    await page.goto('/dashboard');
    const v2 = page.locator('.fanoni-v2');
    await v2.getByRole('button', { name: 'New visit' }).first().click();
    await v2.getByPlaceholder('Search patients…').fill(patient.name);
    await v2.locator('button', { hasText: patient.name }).first().click();
    await expect(v2.getByText('Visit setup')).toBeVisible({ timeout: 15_000 });
    await v2.getByText('Dictation', { exact: true }).click();
    await v2.getByRole('button', { name: 'Continue to consent' }).click();

    // The PATCH is fire-and-forget — poll the flow's visit until mode flips.
    let mode: string | null = null;
    const started = Date.now();
    while (Date.now() - started < 8_000) {
      const r = await request.get(`/api/visits?patientId=${patient.id}`, { headers: auth });
      const { visits } = await r.json() as { visits: Array<{ mode: string }> };
      if (visits[0]?.mode === 'dictate') { mode = 'dictate'; break; }
      await page.waitForTimeout(250);
    }
    expect(mode, 'flow visit mode never flipped to dictate').toBe('dictate');
  });
});

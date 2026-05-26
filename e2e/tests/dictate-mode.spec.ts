/* Real e2e for dictation mode.
 *
 * Hits the live api. No mocks. Covers:
 *   1. Source picker has THREE tabs after this PR: Record / Upload / Dictate
 *   2. Clicking the Dictate tab swaps the UI to the dictation copy
 *      ("Tap to start dictating. Speak the note directly — no patient…")
 *   3. The click also PATCHes visit.mode='dictate' on the real api
 *   4. POST /api/visits with mode='dictate' is accepted + persisted
 *   5. PATCH /api/visits/:id with {mode:'record'} reverts the mode
 *
 * The Gemini prompt switch is unit-test territory (no real Gemini call
 * in CI — would cost money + need creds). This spec verifies the data
 * is in the right place so the pipeline picks the right prompt.
 */
import { test, expect } from '@playwright/test';
import { loginAsOwner, getAccessToken, createTestPatient } from '../helpers';

test.describe('Dictate mode — live api', () => {
  test('source picker + visit.mode round-trip end-to-end', async ({ page }) => {
    await loginAsOwner(page);
    const request = page.context().request;
    const token = await getAccessToken(page, request);
    const auth = { Authorization: `Bearer ${token}` };

    // 1. POST /visits accepts mode='dictate' and persists it
    const patient = await createTestPatient(request, token);
    const visitRes = await request.post('/api/visits', {
      headers: auth,
      data: { patientId: patient.id, chiefComplaint: 'Dictate test', mode: 'dictate' },
    });
    expect(visitRes.ok(), `POST /api/visits failed: ${visitRes.status()} ${await visitRes.text()}`).toBeTruthy();
    const visit = await visitRes.json() as { id: string; mode: string };
    expect(visit.mode).toBe('dictate');

    // 2. Reset the visit's mode back to 'record' so the UI test starts in a
    //    known state, and verify PATCH accepts mode
    const patchRes = await request.patch(`/api/visits/${visit.id}`, {
      headers: auth, data: { mode: 'record' },
    });
    expect(patchRes.ok(), `PATCH failed: ${patchRes.status()} ${await patchRes.text()}`).toBeTruthy();
    expect((await patchRes.json() as { mode: string }).mode).toBe('record');

    // 3. Seed consent so RecordingPage's IdleView renders
    const consentRes = await request.post('/api/_test/sign-consent', {
      headers: auth, data: { patientId: patient.id },
    });
    expect(consentRes.ok(), `seed consent failed: ${await consentRes.text()}`).toBeTruthy();

    // 4. Open the recording page
    await page.goto(`/web/visits/${visit.id}/record`);
    await expect(page.getByTestId('source-picker')).toBeVisible();
    await expect(page.getByTestId('source-tab-record')).toBeVisible();
    await expect(page.getByTestId('source-tab-upload')).toBeVisible();
    await expect(page.getByTestId('source-tab-dictate')).toBeVisible();

    // 5. Click Dictate → dictation hint becomes visible
    await page.getByTestId('source-tab-dictate').click();
    await expect(page.getByTestId('dictate-hint')).toBeVisible();
    await expect(page.getByTestId('dictate-hint')).toContainText(/Speak the note directly/i);
    // Original record-start button must be hidden when Dictate is selected
    await expect(page.getByTestId('record-start')).toBeHidden();

    // 6. The PATCH fires fire-and-forget. Poll the visit until mode flips.
    let observedMode: string | null = null;
    const started = Date.now();
    while (Date.now() - started < 5_000) {
      const r = await request.get(`/api/visits/${visit.id}`, { headers: auth });
      const v = await r.json() as { mode: string };
      if (v.mode === 'dictate') { observedMode = v.mode; break; }
      await page.waitForTimeout(150);
    }
    expect(observedMode, 'visit.mode never flipped to dictate after tab click').toBe('dictate');

    // 7. Click back to Record → mode flips back
    await page.getByTestId('source-tab-record').click();
    let backToRecord = false;
    const t2 = Date.now();
    while (Date.now() - t2 < 5_000) {
      const r = await request.get(`/api/visits/${visit.id}`, { headers: auth });
      const v = await r.json() as { mode: string };
      if (v.mode === 'record') { backToRecord = true; break; }
      await page.waitForTimeout(150);
    }
    expect(backToRecord).toBe(true);
  });
});

/* Real e2e for the V2 record flow's upload path.
 *
 * Drives the actual overlay: New visit → pick patient → setup →
 * consent (pre-seeded annual consent → continue) → record step →
 * "upload an audio file instead" → asserts the real
 * POST /api/visits/:id/audio landed (audioBytes > 0).
 *
 * The mic is unavailable in headless CI — the record step treats that
 * as non-fatal and keeps the upload path usable (by design).
 * We do NOT wait for /transcribe (Gemini costs money / lacks creds in CI).
 */
import path from 'node:path';
import { writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { test, expect } from '@playwright/test';
import { loginAsOwner, getAccessToken, createTestPatient } from '../helpers';

function tinyWavBuffer(): Buffer {
  const dataSize = 16;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8); buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(8000, 24); buf.writeUInt32LE(8000, 28);
  buf.writeUInt16LE(1, 32); buf.writeUInt16LE(8, 34);
  buf.write('data', 36); buf.writeUInt32LE(dataSize, 40);
  for (let i = 0; i < dataSize; i++) buf[44 + i] = 128;
  return buf;
}

test.describe('V2 record flow — upload path', () => {
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-chrome',
      'Flow is validated once on desktop-chrome.');
  });

  test('uploading a WAV through the flow stores audio on the visit', async ({ page }, testInfo) => {
    await loginAsOwner(page);
    const request = page.context().request;
    const token = await getAccessToken(page, request);
    const auth = { Authorization: `Bearer ${token}` };

    const patient = await createTestPatient(request, token);
    // Annual consent on file → the consent step shows "Continue to recording".
    const consentRes = await request.post('/api/_test/sign-consent', {
      headers: auth, data: { patientId: patient.id },
    });
    expect(consentRes.ok(), `seed consent failed: ${await consentRes.text()}`).toBeTruthy();

    const dir = path.join(tmpdir(), 'fanoni-upload-tests', testInfo.workerIndex.toString());
    await mkdir(dir, { recursive: true });
    const filePath = path.join(dir, `tiny-${Date.now()}.wav`);
    await writeFile(filePath, tinyWavBuffer());

    // Drive the V2 overlay.
    await page.goto('/dashboard');
    const v2 = page.locator('.fanoni-v2');
    await v2.getByRole('button', { name: 'New visit' }).first().click();
    await v2.getByPlaceholder('Search patients…').fill(patient.name);
    await v2.locator('button', { hasText: patient.name }).first().click();
    await expect(v2.getByText('Visit setup')).toBeVisible({ timeout: 15_000 });
    await v2.getByRole('button', { name: 'Continue to consent' }).click();
    await expect(v2.getByText('Confirm consent')).toBeVisible({ timeout: 10_000 });
    await v2.getByRole('button', { name: 'Continue to recording' }).click();

    // Record step (mic may be blocked — upload stays available).
    await page.getByTestId('v2-upload-audio').setInputFiles(filePath);

    // The flow created the visit — find it via the API and poll audioBytes.
    const vres = await request.get(`/api/visits?patientId=${patient.id}`, { headers: auth });
    const { visits } = await vres.json() as { visits: Array<{ id: string }> };
    expect(visits.length).toBeGreaterThan(0);
    const visitId = visits[0].id;

    let audioBytes: number | null = null;
    const started = Date.now();
    while (Date.now() - started < 10_000) {
      const r = await request.get(`/api/visits/${visitId}`, { headers: auth });
      const v = await r.json() as { hasAudio: boolean; audioBytes: number | string | null };
      if (v.hasAudio && v.audioBytes && Number(v.audioBytes) > 0) { audioBytes = Number(v.audioBytes); break; }
      await page.waitForTimeout(300);
    }
    expect(audioBytes, 'visit.audioBytes never became > 0 after upload').toBe(60);
  });
});

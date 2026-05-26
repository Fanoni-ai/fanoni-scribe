/* Real e2e for audio upload source.
 *
 * Tests:
 *   1. Source picker is visible on the recording page
 *   2. Clicking Upload tab switches the UI from mic button to drop zone
 *   3. Picking a file via the hidden <input type=file> triggers the
 *      real /api/visits/:id/audio POST and the visit's audioBytes
 *      becomes > 0
 *
 * Note: we do NOT wait for /transcribe to complete (that would call
 * Gemini and either cost money or fail in CI). We assert the upload
 * step succeeded and trust the existing pipeline integration tested
 * elsewhere.
 */
import path from 'node:path';
import { writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { test, expect } from '@playwright/test';
import { loginAsOwner, getAccessToken, createTestPatient } from '../helpers';

/** Minimum-valid WAV: 44-byte RIFF header + a few sample bytes.
 *  The /audio endpoint only checks bytes > 0 and stores via the
 *  storage adapter — content doesn't need to be playable for the
 *  upload-acceptance test. */
function tinyWavBuffer(): Buffer {
  const dataSize = 16;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);          // PCM chunk size
  buf.writeUInt16LE(1, 20);           // PCM format
  buf.writeUInt16LE(1, 22);           // mono
  buf.writeUInt32LE(8000, 24);        // 8kHz
  buf.writeUInt32LE(8000 * 1, 28);    // byte rate
  buf.writeUInt16LE(1, 32);           // block align
  buf.writeUInt16LE(8, 34);           // 8-bit
  buf.write('data', 36);
  buf.writeUInt32LE(dataSize, 40);
  // Fill data with silence.
  for (let i = 0; i < dataSize; i++) buf[44 + i] = 128;
  return buf;
}

test.describe('Audio upload source — live api', () => {
  test('picking a WAV file uploads it to the visit', async ({ page }, testInfo) => {
    await loginAsOwner(page);
    const request = page.context().request;
    const token = await getAccessToken(page, request);
    const auth = { Authorization: `Bearer ${token}` };

    // Real patient + real visit (in-progress is the default state)
    const patient = await createTestPatient(request, token);
    const visitRes = await request.post('/api/visits', {
      headers: auth,
      data: { patientId: patient.id, chiefComplaint: 'Upload test' },
    });
    expect(visitRes.ok()).toBeTruthy();
    const visit = await visitRes.json() as { id: string };

    // The RecordingPage refuses to render its IdleView (with our source picker)
    // until a signed consent exists for the patient. Seed one via the test helper.
    const consentRes = await request.post('/api/_test/sign-consent', {
      headers: auth, data: { patientId: patient.id },
    });
    expect(consentRes.ok(), `seed consent failed: ${await consentRes.text()}`).toBeTruthy();

    // Write a tiny WAV to disk for setInputFiles()
    const dir = path.join(tmpdir(), 'fanoni-upload-tests', testInfo.workerIndex.toString());
    await mkdir(dir, { recursive: true });
    const filePath = path.join(dir, `tiny-${Date.now()}.wav`);
    await writeFile(filePath, tinyWavBuffer());

    // Navigate to the recording page
    await page.goto(`/web/visits/${visit.id}/record`);

    // The source picker is visible by default
    await expect(page.getByTestId('source-picker')).toBeVisible();
    await expect(page.getByTestId('source-tab-record')).toBeVisible();

    // Click "Upload" → mic button disappears, drop zone appears
    await page.getByTestId('source-tab-upload').click();
    await expect(page.getByTestId('record-start')).toBeHidden();
    await expect(page.getByTestId('audio-upload-zone')).toBeVisible();

    // Pick the file via the hidden file input (the click-to-pick path)
    await page.getByTestId('audio-upload-input').setInputFiles(filePath);

    // The upload starts immediately. The UI moves to 'uploading' then 'processing'.
    // We poll the visit row via the api until audioBytes > 0 (max 10s — generous).
    let audioBytes: number | null = null;
    const started = Date.now();
    while (Date.now() - started < 10_000) {
      const r = await request.get(`/api/visits/${visit.id}`, { headers: auth });
      const v = await r.json() as { hasAudio: boolean; audioBytes: number | string | null };
      if (v.hasAudio && v.audioBytes && Number(v.audioBytes) > 0) {
        audioBytes = Number(v.audioBytes);
        break;
      }
      await page.waitForTimeout(300);
    }
    expect(audioBytes, 'visit.audioBytes never became > 0 after upload').toBeGreaterThan(0);
    expect(audioBytes).toBe(60);   // 44-byte WAV header + 16-byte data chunk
  });
});

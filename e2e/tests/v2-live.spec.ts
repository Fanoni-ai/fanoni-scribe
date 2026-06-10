/* Design V2 live wiring (W1 + W2) — full flow against the real stack.
 *
 * Proves the design-pack screens at /v2 run on production data:
 *   1. Real session carries into /v2 (no design-mock sign-in needed)
 *   2. Dashboard shows the LIVE tenant identity (not the pack's
 *      "Brightpath Family Clinic" sample)
 *   3. A draft visit seeded with a real SOAP renders that SOAP in the
 *      design's visit detail (chief complaint, ICD code with provenance)
 *   4. "Sign & send" performs the REAL sign (status flips to Signed and
 *      the API confirms signedAt)
 */
import { test, expect } from '@playwright/test';
import { loginAsOwner, getAccessToken, createTestPatient } from '../helpers';

test.describe('Design V2 — live wiring full flow', () => {
  test('live identity + draft renders real SOAP + signs for real', async ({ page }) => {
    await loginAsOwner(page);
    const request = page.context().request;
    const token = await getAccessToken(page, request);
    const patient = await createTestPatient(request, token);

    // Seed a DRAFT with a realistic SOAP (incl. cross-verified ICD code).
    const seedRes = await request.post('/api/_test/visit-as-signed', {
      headers: { Authorization: `Bearer ${token}` },
      data: {
        patientId: patient.id,
        status: 'draft',
        chiefComplaint: 'V2 live-wiring sign test',
        soap: {
          chiefComplaint: 'Knee pain after a fall',
          hpi: 'Patient reports right knee pain for two days after a fall while hiking.',
          ros: { Musculoskeletal: 'Positive for right knee pain. No other joint involvement.' },
          exam: { Knee: 'Mild effusion, tender medial joint line, ligaments stable.' },
          assessment: ['Acute right knee strain'],
          plan: ['RICE protocol', 'Ibuprofen 400mg q6h prn', 'Return if not improving in 1 week'],
          icd10: [{
            code: 'S83.91XA', display: 'Sprain of unspecified site of right knee',
            confidence: 'high', source: 'llm+aws-comprehend-medical',
            rationale: 'Documented right knee strain after trauma.',
          }],
          cpt: [], em: '99213',
        },
      },
    });
    expect(seedRes.ok(), `seed draft failed: ${await seedRes.text()}`).toBeTruthy();
    const visit = await seedRes.json() as { id: string };

    // V2 boots from localStorage — make sure it lands on the dashboard.
    await page.goto('/v2');
    await page.evaluate(() => localStorage.setItem('fanoniV2.route', 'dashboard'));
    await page.goto('/v2');

    // 1+2. Live identity in the design's sidebar (mock would say Brightpath).
    const v2 = page.locator('.fanoni-v2');
    await expect(v2).toBeVisible({ timeout: 15_000 });
    await expect(v2.getByText('Fanoni Health').first()).toBeVisible({ timeout: 15_000 });

    // 3. Open the seeded visit through the design's Visits table.
    await v2.getByRole('button', { name: 'Visits', exact: false }).first().click();
    await v2.getByRole('button', { name: new RegExp(patient.name) }).first().click();

    // Structured data is the always-visible pane on drafts; the SOAP text
    // lives in a collapsed accordion by design.
    await expect(v2.getByText('S83.91XA').first()).toBeVisible({ timeout: 10_000 });
    await expect(v2.getByText('✓ VERIFIED').first()).toBeVisible();   // provenance badge
    await v2.getByRole('button', { name: /SOAP note/ }).first().click();
    await expect(v2.getByText('Knee pain after a fall').first()).toBeVisible();

    // 4. Real sign. Status badge flips; API confirms.
    await v2.getByRole('button', { name: /sign & send/i }).click();
    await expect(v2.getByText('Note signed').first()).toBeVisible({ timeout: 10_000 });
    await expect.poll(async () => {
      const r = await request.get(`/api/visits/${visit.id}`, { headers: { Authorization: `Bearer ${token}` } });
      const j = await r.json() as { status: string; signedAt: string | null };
      return j.status === 'signed' && !!j.signedAt;
    }, { timeout: 10_000 }).toBe(true);
  });
});

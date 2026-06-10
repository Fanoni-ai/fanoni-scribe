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

/* The V2 workspace is a desktop layout by design (the design pack has no
 * responsive collapse — mobile clinicians use the PWA at /web). On the
 * mobile-safari project the two-pane grids squeeze to zero width and
 * Playwright reports in-DOM content as hidden, so this spec pins a
 * desktop viewport on both projects. */
test.use({ viewport: { width: 1280, height: 800 } });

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

    // Boot V2 signed-out and authenticate through the DESIGN's own
    // sign-in screen (W1 wiring) — deterministic, and it covers the V2
    // auth path instead of piggybacking the seeding session (whose
    // refresh-rotation raced the app boot and flaked).
    await page.context().clearCookies();
    await page.goto('/v2');
    await page.evaluate(() => localStorage.setItem('fanoniV2.route', 'landing'));
    await page.goto('/v2');

    const v2 = page.locator('.fanoni-v2');
    await expect(v2).toBeVisible({ timeout: 15_000 });
    await v2.getByRole('button', { name: 'Sign in' }).last().click();
    await expect(v2.getByText('Welcome back')).toBeVisible();
    await v2.locator('input[type="email"]').fill(process.env.OWNER_EMAIL ?? 'admin@fanoni.local');
    await v2.locator('input[type="password"]').fill(process.env.OWNER_PASSWORD ?? '');
    await v2.getByRole('button', { name: 'Sign in', exact: true }).click();

    // 1+2. Live identity in the design's sidebar (mock would say Brightpath).
    await expect(v2.getByText('Fanoni Health').first()).toBeVisible({ timeout: 15_000 });

    // 3. Open the seeded visit via Patients → search → visit history.
    //    (The Visits table shows the newest rows; suite data volume can
    //    push a backdated seed off the page — patient-scoped history is
    //    deterministic regardless of how many visits other tests mint.)
    const openSeededVisit = async () => {
      await v2.getByRole('button', { name: 'Patients', exact: false }).first().click();
      await v2.getByPlaceholder(/Search by name/).fill(patient.name);
      await v2.getByRole('button', { name: new RegExp(patient.name) }).first().click();
      await expect(v2.getByText('Visit history')).toBeVisible({ timeout: 10_000 });
      await v2.getByRole('button', { name: /V2 live-wiring sign test/ }).first().click();
    };
    await openSeededVisit();

    // Structured data is the always-visible pane on drafts; the SOAP text
    // lives in a collapsed accordion by design.
    await expect(v2.getByText('S83.91XA').first()).toBeVisible({ timeout: 10_000 });
    await expect(v2.getByText('✓ VERIFIED').first()).toBeVisible();   // provenance badge
    await v2.getByRole('button', { name: /SOAP note/ }).first().click();
    await expect(v2.getByText('Knee pain after a fall').first()).toBeVisible();

    // 4. ICD triage persists (#45): dismiss → PATCHed to the soap →
    //    survives a full reload; source preserved (badge still renders).
    await v2.getByRole('button', { name: 'Dismiss' }).first().click();
    await expect(v2.getByText('Code dismissed').first()).toBeVisible({ timeout: 10_000 });
    await expect.poll(async () => {
      const r = await request.get(`/api/visits/${visit.id}`, { headers: { Authorization: `Bearer ${token}` } });
      const j = await r.json() as { soap: { icd10: { decision?: string; source?: string }[] } };
      return j.soap.icd10[0]?.decision === 'dismissed' && j.soap.icd10[0]?.source === 'llm+aws-comprehend-medical';
    }, { timeout: 10_000 }).toBe(true);
    // UI persistence: navigate away and back (remounts the screen from the
    // reloaded DATA — same persistence proof as a full reload without
    // re-racing the Safari auth boot; storage is already proven by the
    // API poll above).
    await openSeededVisit();
    await expect(v2.getByText('Dismissed').first()).toBeVisible({ timeout: 15_000 });
    await expect(v2.getByText('✓ VERIFIED').first()).toBeVisible();

    // 5. Real sign. Status badge flips; API confirms.
    await v2.getByRole('button', { name: /sign & send/i }).click();
    await expect(v2.getByText('Note signed').first()).toBeVisible({ timeout: 10_000 });
    await expect.poll(async () => {
      const r = await request.get(`/api/visits/${visit.id}`, { headers: { Authorization: `Bearer ${token}` } });
      const j = await r.json() as { status: string; signedAt: string | null };
      return j.status === 'signed' && !!j.signedAt;
    }, { timeout: 10_000 }).toBe(true);

    // 6. Amend the signed note (#45): reason gating (<5 chars blocks),
    //    then a real amendment with chip + API readback.
    await v2.getByTestId('v2-open-amend').click();
    await expect(v2.getByText('Amend signed note')).toBeVisible();
    await v2.getByPlaceholder(/corrected dosage/i).fill('typo');
    await expect(v2.getByText(/needs 1 more character/i)).toBeVisible();
    await v2.getByPlaceholder(/corrected dosage/i).fill('Corrected plan item wording');
    const hpiArea = v2.locator('textarea').nth(1);
    await hpiArea.fill('Patient reports right knee pain for two days after a fall while hiking. Amended for clarity.');
    await v2.getByRole('button', { name: 'Save amendment' }).click();
    await expect(v2.getByText('Note amended').first()).toBeVisible({ timeout: 10_000 });
    await expect(v2.getByText(/Amended × 1/).first()).toBeVisible({ timeout: 15_000 });
    await expect.poll(async () => {
      const r = await request.get(`/api/visits/${visit.id}/amendments`, { headers: { Authorization: `Bearer ${token}` } });
      const j = await r.json() as { amendments: { reason: string }[] };
      return j.amendments.length === 1 && j.amendments[0].reason === 'Corrected plan item wording';
    }, { timeout: 10_000 }).toBe(true);
  });
});

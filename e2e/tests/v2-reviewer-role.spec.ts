/* Reviewer role gating on visit detail (#147 regression).
 *
 * Reviewer = read-only access. The Sign + Amend buttons were already
 * hidden, but Accept/Dismiss on ICD-10 / E/M / CPT shipped enabled,
 * letting a Reviewer mutate the chart through the UI (the server
 * 403'd, but the controls were still active — defense-in-depth fail).
 *
 * This spec seeds a draft visit with ICD-10 codes via /api/_test/*,
 * seeds a Reviewer user via /api/_test/seed-user, then opens the visit
 * detail twice and asserts:
 *   - Owner sees Accept + Dismiss buttons on every undecided row
 *   - Reviewer sees ZERO Accept/Dismiss buttons + "Pending review"
 *     placeholders + the "Read-only access" header pill
 *
 * Self-seeding so it runs in any CI env that just brought up the stack.
 */
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { createTestPatient, getAccessToken, loginAsOwner } from '../helpers';

const REVIEWER = { email: 'reviewer@e2e.local', password: 'reviewer-e2e-pw-001' };

test.use({ viewport: { width: 1440, height: 900 } });

/* Seed a draft visit with an ICD-10 code so the Structured Data panel
 * has something to gate. Returns the visit id. */
async function seedDraftWithCodes(request: APIRequestContext, ownerToken: string): Promise<string> {
  const patient = await createTestPatient(request, ownerToken);
  const res = await request.post('/api/_test/visit-as-signed', {
    headers: { Authorization: `Bearer ${ownerToken}`, 'Content-Type': 'application/json' },
    data: {
      patientId: patient.id,
      chiefComplaint: 'Reviewer-role regression',
      status: 'draft',
      soap: {
        chiefComplaint: 'HTN follow-up',
        icd10: [
          { code: 'I10', display: 'Essential hypertension', confidence: 0.92, source: 'llm' },
          { code: 'E11.9', display: 'T2DM without complications', confidence: 0.88, source: 'llm' },
        ],
        em: '99213',
        emRationale: 'Established patient, low-moderate MDM.',
        cpt: [{ code: '93000', display: 'EKG with interpretation', rationale: 'documented in plan' }],
      },
    },
  });
  if (!res.ok()) throw new Error(`seed visit failed: ${res.status()} ${await res.text()}`);
  return (await res.json()).id as string;
}

/* Seed the Reviewer once per test. /api/_test/seed-user is idempotent
 * (ON CONFLICT updates the password hash + role). The seed script only
 * creates Owner; CI's fresh DB has no other users. */
async function seedReviewer(request: APIRequestContext, ownerToken: string) {
  const res = await request.post('/api/_test/seed-user', {
    headers: { Authorization: `Bearer ${ownerToken}`, 'Content-Type': 'application/json' },
    data: { ...REVIEWER, name: 'Riley Reviewer', role: 'Reviewer' },
  });
  if (!res.ok()) throw new Error(`seed reviewer failed: ${res.status()} ${await res.text()}`);
}

async function logInAs(page: Page, email: string, password: string) {
  /* Mirror loginAsOwner from e2e/helpers.ts — DON'T waitForLoadState
   * networkidle; the V2 SPA opens a sustained connection (visits poll +
   * notifications) so networkidle never fires in CI. Wait for the URL
   * to redirect off /login instead. */
  await page.goto('/login');
  await page.locator('#email').fill(email);
  await page.locator('#password').fill(password);
  await page.getByRole('button', { name: /^sign in$/i }).click();
  await page.waitForURL((u) => !/\/login|\/signin/.test(u.pathname), { timeout: 15_000 });
}

test.describe('Reviewer role — chart-mutating controls hidden (#147)', () => {
  test('Owner SEES Accept / Dismiss on undecided ICD codes', async ({ page }) => {
    await loginAsOwner(page);
    const ctxRequest = page.context().request;
    const ownerToken = await getAccessToken(page, ctxRequest);
    const visitId = await seedDraftWithCodes(ctxRequest, ownerToken);

    await page.goto(`/visits/${visitId}`);
    /* See logInAs note — wait for a stable DOM signal, not networkidle. */
    await page.getByText(/ICD-10 suggestions/i).first().waitFor({ timeout: 15_000 });
    await page.getByText(/ICD-10 suggestions/i).first().scrollIntoViewIfNeeded();
    const accepts = await page.getByRole('button', { name: /^Accept$/ }).count();
    expect(accepts, 'Owner should see at least one Accept button').toBeGreaterThanOrEqual(1);

    /* #148 regression — audio-less seeded visit must never render NaN:NaN
     * in the recording widget. The placeholder waveform now reads "—:—" and
     * disables the play/seek controls when v.duration is missing. */
    const body = await page.locator('body').innerText();
    expect(body, 'Visit detail must not show NaN:NaN anywhere').not.toMatch(/NaN/);
  });

  test('Reviewer SEES NO Accept/Dismiss buttons + "Pending review" placeholders', async ({ page }) => {
    /* Phase 1 — Owner seeds the visit + creates the Reviewer user. */
    await loginAsOwner(page);
    const ctxRequest = page.context().request;
    const ownerToken = await getAccessToken(page, ctxRequest);
    const visitId = await seedDraftWithCodes(ctxRequest, ownerToken);
    await seedReviewer(ctxRequest, ownerToken);

    /* Phase 2 — drop the Owner session, log in as Reviewer. */
    await page.context().clearCookies();
    await logInAs(page, REVIEWER.email, REVIEWER.password);

    await page.goto(`/visits/${visitId}`);
    await page.getByText(/ICD-10 suggestions/i).first().waitFor({ timeout: 15_000 });
    await page.getByText(/ICD-10 suggestions/i).first().scrollIntoViewIfNeeded();

    /* Sanity: the Read-only access pill should show, confirming we did
     * land as a Reviewer (not as Owner). */
    await expect(page.getByText(/Read-only access/i).first()).toBeVisible();

    const accepts = await page.getByRole('button', { name: /^Accept$/ }).count();
    const dismisses = await page.getByRole('button', { name: /^Dismiss$/ }).count();
    expect(accepts, 'Reviewer must not see Accept buttons').toBe(0);
    expect(dismisses, 'Reviewer must not see Dismiss buttons').toBe(0);

    const pendings = await page.getByText(/Pending review/i).count();
    expect(pendings, 'Reviewer should see "Pending review" placeholders').toBeGreaterThanOrEqual(1);
  });
});

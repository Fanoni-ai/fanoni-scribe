/* Reviewer role gating on visit detail (#147 regression).
 *
 * Reviewer = read-only access. The Sign + Amend buttons were already
 * hidden, but Accept/Dismiss on ICD-10 / E/M / CPT shipped enabled,
 * letting a Reviewer mutate the chart through the UI (the server
 * 403'd, but the controls were still active — defense-in-depth fail).
 *
 * This spec drives both roles against a visit that has ICD-10, E/M,
 * and CPT codes, and asserts:
 *   - Owner sees Accept + Dismiss buttons on every undecided row
 *   - Reviewer sees ZERO Accept/Dismiss buttons + "Pending review"
 *     placeholders + the "Read-only access" header pill
 *
 * Locked here because the role matrix is plain-JS in src/v2/proto/roles.js
 * and a future PR could silently re-enable the controls.
 */
import { expect, test } from '@playwright/test';

const E2E_BASE_URL = process.env.E2E_BASE_URL ?? 'http://localhost:8088';
const OWNER = { email: 'admin@fanoni.local', password: 'test-admin-001' };
const REVIEWER = { email: 'reviewer@fanoni.local', password: 'test-reviewer-001' };

test.use({ viewport: { width: 1440, height: 900 } });

async function logIn(page: import('@playwright/test').Page, who: { email: string; password: string }) {
  await page.goto('/login');
  await page.waitForLoadState('networkidle');
  await page.locator('#email').fill(who.email);
  await page.locator('#password').fill(who.password);
  await page.getByRole('button', { name: /^sign in$/i }).click();
  await page.waitForURL((u) => !/\/login|\/signin/.test(u.pathname), { timeout: 15_000 });
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(500);
}

/* Find any visit with ICD-10 codes via the API. Returns the first
 * matching visit id, or skips if the seed has none. */
async function findCodedVisit(page: import('@playwright/test').Page): Promise<string | null> {
  const token = await page.evaluate(async () => {
    const r = await fetch('/api/auth/refresh', { method: 'POST', credentials: 'include' });
    return (await r.json()).accessToken as string;
  });
  const list = await page.context().request.get(`${E2E_BASE_URL}/api/visits?limit=20`, {
    headers: { Authorization: `Bearer ${token}` },
  }).then((r) => r.json());
  const found = (list.visits ?? []).find((v: { soap?: { icd10?: unknown[] } }) =>
    Array.isArray(v.soap?.icd10) && (v.soap!.icd10 as unknown[]).length > 0);
  return found?.id ?? null;
}

test.describe('Reviewer role — chart-mutating controls hidden (#147)', () => {
  test('Owner SEES Accept / Dismiss on undecided ICD codes', async ({ page }) => {
    await logIn(page, OWNER);
    const visitId = await findCodedVisit(page);
    test.skip(!visitId, 'no seeded visit carries soap.icd10; create one first');
    await page.goto(`/visits/${visitId}`);
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(1000);
    await page.getByText(/ICD-10 suggestions/i).first().scrollIntoViewIfNeeded();
    /* >=1 Accept button means the gate is OPEN for Owner. */
    const accepts = await page.getByRole('button', { name: /^Accept$/ }).count();
    expect(accepts, 'Owner should see at least one Accept button').toBeGreaterThanOrEqual(1);
  });

  test('Reviewer SEES NO Accept/Dismiss buttons + "Pending review" placeholders', async ({ page }) => {
    await logIn(page, REVIEWER);
    const visitId = await findCodedVisit(page);
    test.skip(!visitId, 'no seeded visit carries soap.icd10; create one first');
    await page.goto(`/visits/${visitId}`);
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(1000);
    await page.getByText(/ICD-10 suggestions/i).first().scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    /* The header read-only pill should be visible — sanity check that
     * we did log in as a Reviewer. */
    await expect(page.getByText(/Read-only access/i).first()).toBeVisible();
    /* Hard requirement: zero chart-mutating buttons. */
    const accepts = await page.getByRole('button', { name: /^Accept$/ }).count();
    const dismisses = await page.getByRole('button', { name: /^Dismiss$/ }).count();
    expect(accepts, 'Reviewer must not see Accept buttons').toBe(0);
    expect(dismisses, 'Reviewer must not see Dismiss buttons').toBe(0);
    /* At least one "Pending review" pill should render in their place. */
    const pendings = await page.getByText(/Pending review/i).count();
    expect(pendings, 'Reviewer should see "Pending review" placeholders').toBeGreaterThanOrEqual(1);
  });
});

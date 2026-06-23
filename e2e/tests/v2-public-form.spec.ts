/* Public form route — patient submits a tokenized link end-to-end (#155).
 *
 * Owner creates a form + share link via the authed API; a FRESH browser
 * context (no session cookie) opens the URL, fills the form, submits.
 * The Owner then verifies the response landed. We also exercise the
 * three negative paths: single-use replay, revoke, and bad-token shape.
 *
 * Conventions per docs/TEST_PLAN.md §15:
 *   * one spec per module ("v2-*.spec.ts")
 *   * API-only seeding (no UI-driven form creation — that's another spec)
 *   * sequence discipline: loginAsOwner → getAccessToken → createTestPatient
 *   * desktop-chrome + mobile-safari both green
 *
 * Costs: no Gemini, no Comprehend. Pure HTTP + DOM. Safe in default CI.
 */
import { expect, test } from '@playwright/test';
import { getAccessToken, loginAsOwner } from '../helpers';

const E2E_BASE_URL = process.env.E2E_BASE_URL ?? 'http://localhost:8088';
const FIELDS = [
  { key: 'q1', label: 'Mood today', type: 'select', required: true,
    options: ['Good', 'OK', 'Bad'] },
  { key: 'comments', label: 'Anything else?', type: 'textarea' },
];

async function seedPublishedForm(request: import('@playwright/test').APIRequestContext, token: string) {
  const form = await request.post(`${E2E_BASE_URL}/api/forms`, {
    headers: { Authorization: `Bearer ${token}` },
    data: { name: 'PHQ-mini', description: 'Quick mood check', fields: FIELDS },
  }).then((r) => r.json());
  await request.patch(`${E2E_BASE_URL}/api/forms/${form.id}`, {
    headers: { Authorization: `Bearer ${token}` },
    data: { status: 'published' },
  });
  return form;
}

async function issueLink(
  request: import('@playwright/test').APIRequestContext,
  token: string,
  formId: string,
  opts: { singleUse?: boolean; expiresInDays?: number } = {},
) {
  return request.post(`${E2E_BASE_URL}/api/forms/${formId}/share-links`, {
    headers: { Authorization: `Bearer ${token}` },
    data: opts,
  }).then((r) => r.json());
}

test.describe('Public forms — tokenized patient access (#155)', () => {
  test('E-1: patient opens link in fresh context, fills, submits — server stores the response', async ({ page, browser }) => {
    await loginAsOwner(page);
    const ctxRequest = page.context().request;
    const ownerToken = await getAccessToken(page, ctxRequest);
    const form = await seedPublishedForm(ctxRequest, ownerToken);
    const link = await issueLink(ctxRequest, ownerToken, form.id, { singleUse: true });

    /* New browser context — no auth cookies inherited from the Owner. */
    const patientCtx = await browser.newContext();
    const patientPage = await patientCtx.newPage();
    /* The link's URL is built against FRONTEND_ORIGIN. Replace with the
     * test base URL so we hit the local stack. */
    const patientUrl = String(link.url).replace(/^https?:\/\/[^/]+/, E2E_BASE_URL);
    await patientPage.goto(patientUrl);
    await expect(patientPage.getByRole('heading', { name: /PHQ-mini/i })).toBeVisible();
    await patientPage.locator('select').selectOption('OK');
    await patientPage.locator('textarea').fill('Slept seven hours last night.');
    await patientPage.getByRole('button', { name: /^submit$/i }).click();
    await expect(patientPage.getByRole('heading', { name: /thank you/i })).toBeVisible();
    await patientCtx.close();

    /* Owner re-fetches; the response landed. */
    const resp = await ctxRequest.get(`${E2E_BASE_URL}/api/forms/${form.id}/responses`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    }).then((r) => r.json());
    expect(Array.isArray(resp.responses)).toBe(true);
    expect(resp.responses.length).toBeGreaterThanOrEqual(1);
    expect(resp.responses[0].answers).toMatchObject({ q1: 'OK' });
  });

  test('E-2: single-use replay — second open shows "already submitted"', async ({ page, browser }) => {
    await loginAsOwner(page);
    const ctxRequest = page.context().request;
    const ownerToken = await getAccessToken(page, ctxRequest);
    const form = await seedPublishedForm(ctxRequest, ownerToken);
    const link = await issueLink(ctxRequest, ownerToken, form.id, { singleUse: true });
    const patientUrl = String(link.url).replace(/^https?:\/\/[^/]+/, E2E_BASE_URL);

    const ctxA = await browser.newContext();
    const pA = await ctxA.newPage();
    await pA.goto(patientUrl);
    await pA.locator('select').selectOption('Good');
    await pA.getByRole('button', { name: /^submit$/i }).click();
    await expect(pA.getByRole('heading', { name: /thank you/i })).toBeVisible();
    await ctxA.close();

    const ctxB = await browser.newContext();
    const pB = await ctxB.newPage();
    await pB.goto(patientUrl);
    await expect(pB.getByText(/already been submitted/i)).toBeVisible();
    await ctxB.close();
  });

  test('E-3: revoked link — patient sees "Link unavailable"', async ({ page, browser }) => {
    await loginAsOwner(page);
    const ctxRequest = page.context().request;
    const ownerToken = await getAccessToken(page, ctxRequest);
    const form = await seedPublishedForm(ctxRequest, ownerToken);
    const link = await issueLink(ctxRequest, ownerToken, form.id, { singleUse: false });
    await ctxRequest.post(`${E2E_BASE_URL}/api/forms/${form.id}/share-links/${link.id}/revoke`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    });

    const ctx = await browser.newContext();
    const p = await ctx.newPage();
    const patientUrl = String(link.url).replace(/^https?:\/\/[^/]+/, E2E_BASE_URL);
    await p.goto(patientUrl);
    await expect(p.getByRole('heading', { name: /unavailable/i })).toBeVisible();
    await expect(p.getByText(/no longer valid/i)).toBeVisible();
    await ctx.close();
  });

  test('E-4: malformed token in URL → "Link unavailable"', async ({ browser }) => {
    const ctx = await browser.newContext();
    const p = await ctx.newPage();
    await p.goto(`${E2E_BASE_URL}/p/forms?token=not-a-real-token`);
    await expect(p.getByRole('heading', { name: /unavailable/i })).toBeVisible();
    await ctx.close();
  });

  /* E-5 (regression): single-use must hold under concurrent submission.
   * The original implementation read used_count = 0 in checkShareLink,
   * then unconditionally incremented — two simultaneous POSTs could both
   * pass the check and both store a response. Closed by an atomic
   * conditional UPDATE that re-asserts the single-use invariant inside
   * the transaction. PR #145 review thread carries the original finding. */
  test('E-5: 8 concurrent POSTs against a single-use link — exactly one wins', async ({ page }) => {
    await loginAsOwner(page);
    const ctxRequest = page.context().request;
    const ownerToken = await getAccessToken(page, ctxRequest);
    const form = await seedPublishedForm(ctxRequest, ownerToken);
    const link = await issueLink(ctxRequest, ownerToken, form.id, { singleUse: true });

    /* Fire 8 POSTs in parallel via Promise.all; the runtime gives them
     * the closest thing to simultaneous arrival we can produce here. */
    const codes = await Promise.all(Array.from({ length: 8 }, (_, i) =>
      ctxRequest.post(`${E2E_BASE_URL}/api/p/forms/responses`, {
        headers: { 'Content-Type': 'application/json' },
        data: { token: link.token, answers: { q1: `parallel-${i}` } },
      }).then((r) => r.status())
    ));
    const won = codes.filter((c) => c === 201).length;
    const blocked = codes.filter((c) => c === 410).length;
    expect(won, `expected exactly one 201, got codes ${JSON.stringify(codes)}`).toBe(1);
    expect(blocked).toBe(7);

    /* And the server stores exactly one response. */
    const resp = await ctxRequest.get(`${E2E_BASE_URL}/api/forms/${form.id}/responses`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    }).then((r) => r.json());
    expect(resp.responses.length).toBe(1);
  });
});

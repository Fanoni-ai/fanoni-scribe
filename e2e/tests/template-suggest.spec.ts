/* Real e2e for AI-suggested templates panel.
 *
 * Hits the live api. No mocks. Covers:
 *   1. POST /api/templates/suggest accepts {chiefComplaint} and returns a
 *      well-formed {suggestions:[]} shape (possibly empty when Gemini is
 *      unconfigured — that's an OK state, the UI degrades gracefully).
 *   2. When suggestions ARE returned, every templateId in the response
 *      points to an actual template the caller can see (no hallucinated ids).
 *   3. UI: on the briefing page, typing a chief complaint reveals the
 *      'Suggested templates' panel. With Gemini unconfigured the panel
 *      renders the empty-fallback copy ("default SOAP will be used").
 *
 * The "user picks a suggestion → visit.template_id stored" path is
 * conditionally exercised — only when Gemini actually returned at least
 * one suggestion. We don't fake suggestions because the whole feature is
 * about asking a real LLM.
 */
import { test, expect } from '@playwright/test';
import { loginAsOwner, getAccessToken, createTestPatient } from '../helpers';

test.describe('Template suggest — live api', () => {
  test('endpoint contract + briefing panel renders', async ({ page }) => {
    await loginAsOwner(page);
    const request = page.context().request;
    const token = await getAccessToken(page, request);
    const auth = { Authorization: `Bearer ${token}` };

    // 1. The endpoint accepts a chief complaint and returns suggestions[]
    const suggestRes = await request.post('/api/templates/suggest', {
      headers: auth,
      data: { chiefComplaint: 'Productive cough x 5 days with low grade fever', limit: 3 },
    });
    expect(suggestRes.ok(), `suggest failed: ${suggestRes.status()} ${await suggestRes.text()}`).toBeTruthy();
    const { suggestions } = await suggestRes.json() as {
      suggestions: { templateId: string; templateName: string; confidence: string; rationale: string }[];
    };
    expect(Array.isArray(suggestions)).toBe(true);
    expect(suggestions.length).toBeLessThanOrEqual(3);

    // 2. Every returned templateId must point to a real visible template
    const listRes = await request.get('/api/templates', { headers: auth });
    const { templates } = await listRes.json() as { templates: { id: string }[] };
    const visibleIds = new Set(templates.map((t) => t.id));
    for (const s of suggestions) {
      expect(visibleIds.has(s.templateId), `suggestion templateId ${s.templateId} not in visible templates`).toBe(true);
      expect(['high', 'medium', 'low']).toContain(s.confidence);
      expect(s.rationale.length).toBeGreaterThan(0);
    }

    // 3. UI: panel appears once chief complaint is typed
    const patient = await createTestPatient(request, token);
    // V2 cutover: /patient/:id now deep-links to the V2 patient detail.
    // The briefing panel under test lives on the legacy scaffolding route
    // until V2 grows a chief-complaint step (Phase 5 spec migration).
    await page.goto(`/web/patients/${patient.id}/start`);

    // Panel hidden initially (no reason typed)
    await expect(page.getByTestId('template-suggest-panel')).toHaveCount(0);

    // Type a reason → panel shows up (debounced ~450ms, so allow for it).
    await page.locator('#reason').fill('Annual physical exam');
    await expect(page.getByTestId('template-suggest-panel')).toBeVisible({ timeout: 5_000 });

    // Loading indicator OR the eventual content must appear.
    // Wait until the loading state goes away, indicating the request settled.
    // Live Gemini call — observed latency up to ~9s under parallel suite
    // load (two projects fire concurrently), so give it real headroom.
    await expect(page.getByTestId('template-suggest-loading')).toHaveCount(0, { timeout: 25_000 });

    // 4. When Gemini returned suggestions, pick the first and confirm the
    //    Start Recording button POSTs a visit carrying that templateId.
    //    When it didn't (unconfigured), assert the empty-fallback copy.
    const listVisible = await page.getByTestId('template-suggest-list').count();
    if (listVisible > 0) {
      const buttons = page.locator('[data-testid^="template-suggest-pick-"]');
      const first = buttons.first();
      const testid = await first.getAttribute('data-testid');
      const pickedId = testid?.replace('template-suggest-pick-', '');
      expect(pickedId).toBeTruthy();
      await first.click();
      await expect(first).toHaveAttribute('aria-pressed', 'true');

      // Capture the POST /api/visits payload to verify templateId is sent.
      const [visitReq] = await Promise.all([
        page.waitForRequest((r) => r.url().endsWith('/api/visits') && r.method() === 'POST', { timeout: 10_000 }),
        page.getByRole('button', { name: /start recording/i }).click(),
      ]);
      const payload = JSON.parse(visitReq.postData() ?? '{}') as { templateId?: string };
      expect(payload.templateId).toBe(pickedId);
    } else {
      // Gemini unconfigured → empty fallback copy is rendered.
      await expect(page.getByTestId('template-suggest-panel')).toContainText(/default SOAP will be used/i);
    }
  });
});

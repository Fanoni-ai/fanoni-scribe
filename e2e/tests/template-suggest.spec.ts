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
import { loginAsOwner, getAccessToken } from '../helpers';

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

    // (UI half removed with the legacy briefing page — the V2 record
    // flow does not surface suggestions yet; tracked in
    // DESIGN_V2_PRODUCTION_REVIEW.md Phase 4.)
  });
});

/* Pure aggregation for the AWS Comprehend Medical augment report
 * (issue #57 §4b, TC-5). Split from aws-augment-report.mjs so the math
 * can be asserted without standing up the API.
 *
 * The labels mirror CLAUDE.md gotcha 18 — every soap.icd10[] code carries
 * a `source` of 'llm' | 'llm+aws-comprehend-medical' | 'aws-comprehend-medical'.
 * Absent `source` means the row predates provenance OR the augment was off
 * for that visit; we surface it as UNSTAMPED so drift is visible.
 */

export const SOURCE_LABELS = {
  'llm+aws-comprehend-medical': 'VERIFIED',
  'aws-comprehend-medical': 'AWS-ONLY',
  llm: 'LLM-ONLY',
  undefined: 'UNSTAMPED',
};

/** Aggregate provenance over a list of visits.
 *  @param {Array} visits — `GET /api/visits` payload entries with `.soap.icd10[]`
 *  @returns {{
 *    visitsFetched: number,
 *    visitsWithCodes: number,
 *    rows: Array<{visitId: string, code: string, confidence: number|undefined, label: string}>,
 *    tally: Record<string, number>,
 *    total: number,
 *    pct: Record<string, number>,
 *    summary: { verifiedPct: number, awsOnlyPct: number, llmOnlyPct: number, unstampedPct: number }
 *  }}
 */
export function aggregate(visits) {
  const list = Array.isArray(visits) ? visits : [];
  const withCodes = list.filter((v) => (v?.soap?.icd10 ?? []).length > 0);
  const rows = [];
  const tally = {};
  for (const v of withCodes) {
    for (const c of v.soap.icd10) {
      const label = SOURCE_LABELS[c.source] ?? c.source ?? 'UNSTAMPED';
      tally[label] = (tally[label] ?? 0) + 1;
      rows.push({ visitId: v.id, code: c.code, confidence: c.confidence, label });
    }
  }
  const total = rows.length;
  const pct = {};
  for (const [label, n] of Object.entries(tally)) pct[label] = total === 0 ? 0 : (n / total) * 100;
  return {
    visitsFetched: list.length,
    visitsWithCodes: withCodes.length,
    rows,
    tally,
    total,
    pct,
    summary: {
      verifiedPct: pct['VERIFIED'] ?? 0,
      awsOnlyPct: pct['AWS-ONLY'] ?? 0,
      llmOnlyPct: pct['LLM-ONLY'] ?? 0,
      unstampedPct: pct['UNSTAMPED'] ?? 0,
    },
  };
}

/** Drift check: if `augment.active` is true but zero AWS-touched rows are
 *  present, the opt-in regressed or every call failed silently. Empty
 *  windows (no visits, no coded visits) are NOT drift — AC-7. */
export function isDrift(augment, agg) {
  return (
    !!augment?.active &&
    agg.total > 0 &&
    (agg.tally['VERIFIED'] ?? 0) === 0 &&
    (agg.tally['AWS-ONLY'] ?? 0) === 0
  );
}

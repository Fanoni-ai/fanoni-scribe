/* Unit tests for the AWS Comprehend Medical aggregate (issue #57 TC-5).
 *
 * Pure-function over a `visits` array. Verifies the labeling, the
 * percentage math, the empty-state path (AC-7), and the drift signal.
 */
import { describe, it, expect } from 'vitest';
import { aggregate, isDrift, SOURCE_LABELS } from './aws-augment-aggregate.mjs';

const mixed = [
  {
    id: 'v_001',
    soap: {
      icd10: [
        { code: 'I10', confidence: 0.92, source: 'llm+aws-comprehend-medical' },
        { code: 'E11.9', confidence: 0.88, source: 'llm' },
      ],
    },
  },
  {
    id: 'v_002',
    soap: {
      icd10: [
        { code: 'J44.1', confidence: 0.7, source: 'aws-comprehend-medical' },
        { code: 'Z79.4', confidence: 0.5 }, // unstamped
      ],
    },
  },
  { id: 'v_003', soap: {} },                 // no codes
  { id: 'v_004' },                            // no soap
];

describe('aggregate', () => {
  it('labels codes by source and counts each label', () => {
    const agg = aggregate(mixed);
    expect(agg.visitsFetched).toBe(4);
    expect(agg.visitsWithCodes).toBe(2);
    expect(agg.total).toBe(4);
    expect(agg.tally).toEqual({
      VERIFIED: 1,
      'LLM-ONLY': 1,
      'AWS-ONLY': 1,
      UNSTAMPED: 1,
    });
  });

  it('computes percentages and summary fields', () => {
    const { pct, summary } = aggregate(mixed);
    expect(pct.VERIFIED).toBeCloseTo(25);
    expect(pct['AWS-ONLY']).toBeCloseTo(25);
    expect(pct['LLM-ONLY']).toBeCloseTo(25);
    expect(pct.UNSTAMPED).toBeCloseTo(25);
    expect(summary.verifiedPct).toBeCloseTo(25);
    expect(summary.awsOnlyPct).toBeCloseTo(25);
    expect(summary.llmOnlyPct).toBeCloseTo(25);
    expect(summary.unstampedPct).toBeCloseTo(25);
  });

  it('keeps row metadata for table rendering', () => {
    const agg = aggregate(mixed);
    expect(agg.rows[0]).toEqual({
      visitId: 'v_001', code: 'I10', confidence: 0.92, label: 'VERIFIED',
    });
    expect(agg.rows.find((r) => r.code === 'Z79.4').label).toBe('UNSTAMPED');
  });

  // AC-7 empty-state
  it('returns a valid empty aggregate when fetched array is []', () => {
    const agg = aggregate([]);
    expect(agg.visitsFetched).toBe(0);
    expect(agg.visitsWithCodes).toBe(0);
    expect(agg.rows).toEqual([]);
    expect(agg.total).toBe(0);
    expect(agg.tally).toEqual({});
    expect(agg.summary.verifiedPct).toBe(0);
  });

  it('treats undefined input as empty (defensive against non-array fetch)', () => {
    expect(aggregate(undefined).visitsFetched).toBe(0);
    expect(aggregate(null).visitsFetched).toBe(0);
  });

  it('exposes the source-label mapping as a constant', () => {
    expect(SOURCE_LABELS['llm+aws-comprehend-medical']).toBe('VERIFIED');
    expect(SOURCE_LABELS['aws-comprehend-medical']).toBe('AWS-ONLY');
    expect(SOURCE_LABELS.llm).toBe('LLM-ONLY');
    expect(SOURCE_LABELS.undefined).toBe('UNSTAMPED');
  });
});

describe('isDrift', () => {
  it('flags drift when augment is active but every code is LLM-only / unstamped', () => {
    const visits = [
      { id: 'v1', soap: { icd10: [{ code: 'I10', source: 'llm' }] } },
      { id: 'v2', soap: { icd10: [{ code: 'E11', source: 'llm' }] } },
    ];
    expect(isDrift({ active: true }, aggregate(visits))).toBe(true);
  });

  it('does NOT flag drift on an empty window — AC-7', () => {
    expect(isDrift({ active: true }, aggregate([]))).toBe(false);
  });

  it('does NOT flag drift when at least one VERIFIED or AWS-ONLY row exists', () => {
    const verified = [{ id: 'v1', soap: { icd10: [{ code: 'I10', source: 'llm+aws-comprehend-medical' }] } }];
    const awsOnly = [{ id: 'v1', soap: { icd10: [{ code: 'I10', source: 'aws-comprehend-medical' }] } }];
    expect(isDrift({ active: true }, aggregate(verified))).toBe(false);
    expect(isDrift({ active: true }, aggregate(awsOnly))).toBe(false);
  });

  it('does NOT flag drift when augment is inactive (off by design)', () => {
    const visits = [{ id: 'v1', soap: { icd10: [{ code: 'I10', source: 'llm' }] } }];
    expect(isDrift({ active: false }, aggregate(visits))).toBe(false);
    expect(isDrift({}, aggregate(visits))).toBe(false);
  });
});

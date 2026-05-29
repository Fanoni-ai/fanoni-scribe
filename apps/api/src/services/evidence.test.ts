import { describe, expect, it } from 'vitest';
import { sanitizeEvidence, type EvidenceSuggestion } from './gemini.js';

// sanitizeEvidence is the pure, offline-testable guard that keeps the persisted
// soap.evidence[] shape stable regardless of model drift. The live Gemini call
// (suggestEvidence) is exercised by the evidence-live harness; here we pin the
// deterministic post-processing the pipeline relies on.

function mk(over: Partial<EvidenceSuggestion>): EvidenceSuggestion {
  return {
    recommendation: 'Order HbA1c now',
    rationale: 'Documented type 2 diabetes, last A1c >3 months ago.',
    guidelineSource: 'ADA Standards of Care 2025',
    strength: 'strong',
    category: 'monitoring',
    sources: [2, 5],
    ...over,
  };
}

describe('sanitizeEvidence (Step 3.5 evidence guard)', () => {
  it('passes a well-formed suggestion through unchanged', () => {
    const out = sanitizeEvidence([mk({})], 10);
    expect(out).toHaveLength(1);
    expect(out[0].recommendation).toBe('Order HbA1c now');
    expect(out[0].sources).toEqual([2, 5]);
  });

  it('drops entries with an empty/too-short recommendation', () => {
    const out = sanitizeEvidence([mk({ recommendation: '  ' }), mk({ recommendation: 'x' })], 10);
    expect(out).toHaveLength(0);
  });

  it('de-dupes by recommendation text (case-insensitive)', () => {
    const out = sanitizeEvidence([mk({}), mk({ recommendation: 'ORDER HBA1C NOW' })], 10);
    expect(out).toHaveLength(1);
  });

  it('coerces an unknown strength to "informational"', () => {
    const out = sanitizeEvidence([mk({ strength: 'definitely' as unknown as EvidenceSuggestion['strength'] })], 10);
    expect(out[0].strength).toBe('informational');
  });

  it('coerces an unknown category to "treatment"', () => {
    const out = sanitizeEvidence([mk({ category: 'made-up' })], 10);
    expect(out[0].category).toBe('treatment');
  });

  it('defaults a blank guidelineSource to "General clinical guidance"', () => {
    const out = sanitizeEvidence([mk({ guidelineSource: '   ' })], 10);
    expect(out[0].guidelineSource).toBe('General clinical guidance');
  });

  it('drops out-of-range, negative, and non-integer source indices', () => {
    const out = sanitizeEvidence([mk({ sources: [-1, 0, 3, 99, 2.5 as number] })], 5);
    expect(out[0].sources).toEqual([0, 3]);
  });

  it('de-dupes source indices', () => {
    const out = sanitizeEvidence([mk({ sources: [2, 2, 3] })], 10);
    expect(out[0].sources).toEqual([2, 3]);
  });

  it('tolerates a missing sources array', () => {
    const out = sanitizeEvidence([mk({ sources: undefined as unknown as number[] })], 10);
    expect(out[0].sources).toEqual([]);
  });

  it('caps the list at 8 suggestions', () => {
    const many = Array.from({ length: 20 }, (_, i) => mk({ recommendation: `rec ${i}` }));
    expect(sanitizeEvidence(many, 10)).toHaveLength(8);
  });

  it('returns [] for undefined input', () => {
    expect(sanitizeEvidence(undefined, 10)).toEqual([]);
  });

  it('drops ALL source indices when there is no transcript (maxIndex -1)', () => {
    // suggestEvidence passes maxIdx = transcript.length - 1, which is -1 when
    // the visit has no transcript. A model can't legitimately cite a
    // non-existent utterance, so every source index must be dropped — never
    // let a spurious [0] through (the UI would jump to nothing).
    const out = sanitizeEvidence([mk({ sources: [0, 1, 2] })], -1);
    expect(out[0].sources).toEqual([]);
  });
});

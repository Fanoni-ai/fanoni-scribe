/* Unit tests for the Comprehend Medical augmenter — pure-function logic
 * only, no AWS calls. Network paths (inferIcd10Cm) are exercised by the
 * live e2e against a real AWS account. */
import { describe, expect, it } from 'vitest';
import {
  augmentWithComprehend,
  detectPmhConflicts,
  ComprehendMedicalNotConfiguredError,
  type ComprehendIcd10Suggestion,
  type ComprehendSnomedCondition,
} from './comprehend-medical.js';

const mkCm = (code: string, display: string, score: number, evidence = 'foo'): ComprehendIcd10Suggestion =>
  ({ code, display, score, entityScore: 0.95, evidence });

describe('Comprehend Medical augmenter', () => {
  it('marks codes both vendors agreed on, keeps LLM ordering', () => {
    const llm = [
      { code: 'I10',    display: 'Hypertension',                confidence: 'high' as const, rationale: 'LLM rationale' },
      { code: 'E11.9',  display: 'Type 2 diabetes',             confidence: 'high' as const, rationale: 'LLM rationale' },
    ];
    const cm = [mkCm('I10', 'Essential hypertension', 0.97), mkCm('R07.9', 'Chest pain', 0.92)];
    const out = augmentWithComprehend(llm, cm, 0.7);
    expect(out.agreed).toEqual(['I10']);
    expect(out.onlyLlm).toEqual(['E11.9']);
    expect(out.onlyComprehend).toEqual(['R07.9']);
    expect(out.merged.map((c) => c.code)).toEqual(['I10', 'E11.9', 'R07.9']);
    // Comprehend-added code carries derived confidence + rationale
    const r07 = out.merged.find((c) => c.code === 'R07.9');
    expect(r07?.confidence).toBe('high');
    expect(r07?.rationale).toMatch(/AWS Comprehend Medical InferICD10CM/);
  });

  it('filters Comprehend codes below the min-score threshold', () => {
    const llm: { code: string; display: string }[] = [];
    const cm = [
      mkCm('I10', 'Hypertension',  0.92),   // pass
      mkCm('E11.9', 'Diabetes',    0.55),   // fail at default 0.7
      mkCm('R07.9', 'Chest pain',  0.71),   // pass
    ];
    const out = augmentWithComprehend(llm, cm, 0.7);
    expect(out.onlyComprehend).toEqual(['I10', 'R07.9']);
    expect(out.merged.map((c) => c.code).sort()).toEqual(['I10', 'R07.9']);
  });

  it('does NOT drop LLM codes even when Comprehend disagrees', () => {
    const llm = [{ code: 'F33.41', display: 'MDD recurrent in partial remission' }];
    const cm = [mkCm('F33.2', 'MDD severe', 0.99)];
    const out = augmentWithComprehend(llm, cm, 0.7);
    expect(out.merged.map((c) => c.code)).toEqual(['F33.41', 'F33.2']);
    // Both are kept — disagreement is observability data, not a vote.
  });

  it('confidence buckets — score >= 0.9 high, >= 0.75 medium, else low', () => {
    const llm: { code: string; display: string }[] = [];
    const cm = [mkCm('A', 'A', 0.95), mkCm('B', 'B', 0.80), mkCm('C', 'C', 0.71)];
    const out = augmentWithComprehend(llm, cm, 0.7);
    expect(out.merged.find((c) => c.code === 'A')?.confidence).toBe('high');
    expect(out.merged.find((c) => c.code === 'B')?.confidence).toBe('medium');
    expect(out.merged.find((c) => c.code === 'C')?.confidence).toBe('low');
  });

  it('ComprehendMedicalNotConfiguredError carries the right name', () => {
    const e = new ComprehendMedicalNotConfiguredError();
    expect(e.name).toBe('ComprehendMedicalNotConfiguredError');
    expect(e.message).toContain('AWS_ACCESS_KEY_ID');
  });

  it('DROPS Comprehend ICD-10 additions whose evidence matches a SNOMED-negated text', () => {
    const llm: { code: string; display: string }[] = [];
    // Comprehend wants to add codes for "chest pain" + "palpitations" + a real finding
    const cm = [
      mkCm('R07.9',  'Chest pain',    0.95, 'chest pain'),
      mkCm('R00.2',  'Palpitations',  0.92, 'palpitations'),
      mkCm('I10',    'Hypertension',  0.94, 'hypertension'),
    ];
    // SNOMED detected "chest pain" + "palpitations" as NEGATED — patient denied them
    const out = augmentWithComprehend(llm, cm, 0.7, ['chest pain', 'palpitations']);
    expect(out.merged.map((c) => c.code)).toEqual(['I10']);
    expect(out.droppedAsNegated).toHaveLength(2);
    expect(out.droppedAsNegated.join(' ')).toMatch(/R07.9.*chest pain/);
    expect(out.droppedAsNegated.join(' ')).toMatch(/R00.2.*palpitations/);
  });

  it('does NOT drop LLM-emitted codes even when SNOMED says negated — LLM has its own context', () => {
    const llm = [{ code: 'R07.9', display: 'Chest pain' }];
    const cm = [mkCm('R07.9', 'Chest pain', 0.95, 'chest pain')];
    const out = augmentWithComprehend(llm, cm, 0.7, ['chest pain']);
    // LLM had it — kept as agreed. Only Comprehend-side additions are filtered.
    expect(out.merged.map((c) => c.code)).toEqual(['R07.9']);
    expect(out.agreed).toEqual(['R07.9']);
  });
});

describe('SNOMED PMH-conflict detector (hallucination guard)', () => {
  const mkSnomed = (
    text: string,
    overrides: Partial<ComprehendSnomedCondition> = {},
  ): ComprehendSnomedCondition => ({
    text,
    snomedCode: '12345', snomedDescription: 'X', snomedScore: 0.95, entityScore: 0.95,
    pertainsToFamily: false, negated: false, hypothetical: false,
    ...overrides,
  });

  it('flags an LLM PMH item that Comprehend marked PERTAINS_TO_FAMILY', () => {
    const llmPmh = [{ display: 'Colon cancer' }];
    const snomed = [mkSnomed('colon cancer', { pertainsToFamily: true })];
    const out = detectPmhConflicts(llmPmh, snomed);
    expect(out).toHaveLength(1);
    expect(out[0].reason).toBe('pertains-to-family');
    expect(out[0].llmDisplay).toBe('Colon cancer');
  });

  it('flags an LLM PMH item that Comprehend marked NEGATION', () => {
    const llmPmh = [{ display: 'Chest pain' }];
    const snomed = [mkSnomed('chest pain', { negated: true })];
    expect(detectPmhConflicts(llmPmh, snomed)[0].reason).toBe('negated');
  });

  it('flags an LLM PMH item that Comprehend marked HYPOTHETICAL', () => {
    const llmPmh = [{ display: 'Lupus' }];
    const snomed = [mkSnomed('lupus', { hypothetical: true })];
    expect(detectPmhConflicts(llmPmh, snomed)[0].reason).toBe('hypothetical');
  });

  it('does not flag when Comprehend agrees the condition is real (no traits)', () => {
    const llmPmh = [{ display: 'Hypertension' }];
    const snomed = [mkSnomed('hypertension')];
    expect(detectPmhConflicts(llmPmh, snomed)).toEqual([]);
  });

  it('loose word-stem match — "diabetes" in LLM matches "type 2 diabetes" in Comprehend', () => {
    const llmPmh = [{ display: 'Diabetes' }];
    const snomed = [mkSnomed('type 2 diabetes', { pertainsToFamily: true })];
    expect(detectPmhConflicts(llmPmh, snomed)).toHaveLength(1);
  });

  it('skips short stop-words to avoid false positives', () => {
    const llmPmh = [{ display: 'HTN' }];
    // "the" / "and" type short words must not anchor matches
    const snomed = [mkSnomed('something the patient said', { pertainsToFamily: true })];
    expect(detectPmhConflicts(llmPmh, snomed)).toEqual([]);
  });
});

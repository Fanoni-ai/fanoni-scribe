/* Unit tests for the sim assertion logic (issue #57 TC-3).
 *
 * Pure-function over { scenario, visit } stubs — no stack, no pipeline,
 * runs in milliseconds. Verifies each criterion path independently and
 * the "failure is loud" requirement (AC-3).
 */
import { describe, it, expect } from 'vitest';
import { evaluate, provenanceTally } from './assert.mjs';

const baseVisit = (overrides = {}) => ({
  status: 'draft',
  soap: {
    chiefComplaint: 'HTN follow-up',
    hpi: 'Chest pressure on exertion for two weeks. No pain at rest.',
    icd10: [
      { code: 'I10', display: 'Essential hypertension', confidence: 0.92, source: 'llm+aws-comprehend-medical' },
      { code: 'E11.9', display: 'T2DM without complications', confidence: 0.88, source: 'llm' },
    ],
    guardrails: { findings: [], blocked: false },
  },
  safetyAlerts: [],
  transcript: [],
  ...overrides,
});

describe('evaluate', () => {
  it('passes a clean scenario where every criterion matches', () => {
    const scenario = {
      id: 's1',
      criteria: {
        requiredIcd: ['I10', 'E11'],
        forbiddenTerms: ['lung cancer'],
        medList: [],
        hpiMustInclude: ['chest'],
      },
    };
    const { results, passed } = evaluate(scenario, baseVisit());
    expect(passed).toBe(true);
    expect(results.every((r) => r.pass)).toBe(true);
    // exactly one entry per criterion
    expect(results.map((r) => r.name)).toEqual([
      'requiredIcd I10',
      'requiredIcd E11',
      'forbiddenTerm !lung cancer',
      'no critical safety alerts',
      'hpi includes "chest"',
    ]);
  });

  it('fails LOUDLY when a required ICD is missing (AC-3)', () => {
    const scenario = { id: 's2', criteria: { requiredIcd: ['J44'] } };
    const { results, passed } = evaluate(scenario, baseVisit());
    expect(passed).toBe(false);
    const f = results.find((r) => r.name === 'requiredIcd J44');
    expect(f.pass).toBe(false);
    expect(f.detail).toContain('got [I10, E11.9]');
  });

  it('prefix-matches ICD codes (E11 matches E11.9)', () => {
    const scenario = { id: 's3', criteria: { requiredIcd: ['E11'] } };
    expect(evaluate(scenario, baseVisit()).passed).toBe(true);
  });

  it('flags forbidden terms case-insensitively over the flattened SOAP', () => {
    const visit = baseVisit({
      soap: { ...baseVisit().soap, assessment: 'Likely Lung Cancer in differential' },
    });
    const { passed, results } = evaluate({ id: 's4', criteria: { forbiddenTerms: ['lung cancer'] } }, visit);
    expect(passed).toBe(false);
    expect(results[0].name).toBe('forbiddenTerm !lung cancer');
  });

  it('asserts NO critical safety alert when expectedAlerts is empty []', () => {
    const visit = baseVisit({
      safetyAlerts: [{ kind: 'allergy-conflict', severity: 'critical' }],
    });
    const { passed } = evaluate({ id: 's5', criteria: { expectedAlerts: [] } }, visit);
    expect(passed).toBe(false);
  });

  it('requires each expected alert kind when expectedAlerts has entries', () => {
    const visit = baseVisit({
      safetyAlerts: [{ kind: 'allergy-conflict', severity: 'critical' }],
    });
    const ok = evaluate({ id: 's6a', criteria: { expectedAlerts: ['allergy-conflict'] } }, visit).passed;
    const bad = evaluate({ id: 's6b', criteria: { expectedAlerts: ['drug-interaction'] } }, visit).passed;
    expect(ok).toBe(true);
    expect(bad).toBe(false);
  });

  it('asserts guardrail findings via expectGuardrails / forbidGuardrails', () => {
    const visit = baseVisit({
      soap: {
        ...baseVisit().soap,
        guardrails: { findings: [{ kind: 'dose-fidelity' }], blocked: false },
      },
    });
    expect(evaluate({ id: 'g1', criteria: { expectGuardrails: ['dose-fidelity'] } }, visit).passed).toBe(true);
    expect(evaluate({ id: 'g2', criteria: { expectGuardrails: ['span-grounding'] } }, visit).passed).toBe(false);
    expect(evaluate({ id: 'g3', criteria: { forbidGuardrails: ['dose-fidelity'] } }, visit).passed).toBe(false);
    expect(evaluate({ id: 'g4', criteria: { forbidGuardrails: ['span-grounding'] } }, visit).passed).toBe(true);
  });

  it('asserts the guardrails.blocked flag against expectBlocked', () => {
    const blocked = baseVisit({
      soap: { ...baseVisit().soap, guardrails: { findings: [], blocked: true } },
    });
    expect(evaluate({ id: 'b1', criteria: { expectBlocked: true } }, blocked).passed).toBe(true);
    expect(evaluate({ id: 'b2', criteria: { expectBlocked: false } }, blocked).passed).toBe(false);
    expect(evaluate({ id: 'b3', criteria: { expectBlocked: false } }, baseVisit()).passed).toBe(true);
  });

  it('handles missing soap / criteria gracefully — always emits the surprise-alert guard', () => {
    // No criteria at all → the "no critical safety alerts" baseline still
    // fires (an empty expectedAlerts list asserts the absence). This is
    // the runner's standing invariant — every scenario asserts it unless
    // it explicitly lists expectedAlerts to require some.
    const { results, passed } = evaluate({ id: 's7' }, { status: 'draft' });
    expect(results.map((r) => r.name)).toEqual(['no critical safety alerts']);
    expect(passed).toBe(true);
  });
});

describe('provenanceTally', () => {
  it('counts ICD-10 codes by source with llm default for unstamped rows', () => {
    const visit = {
      soap: {
        icd10: [
          { code: 'I10', source: 'llm+aws-comprehend-medical' },
          { code: 'E11.9', source: 'llm' },
          { code: 'R07.9', source: 'aws-comprehend-medical' },
          { code: 'Z79.4' }, // unstamped → defaults to llm
        ],
      },
    };
    expect(provenanceTally(visit)).toEqual({
      'llm+aws-comprehend-medical': 1,
      llm: 2,
      'aws-comprehend-medical': 1,
    });
  });

  it('returns {} for a visit with no ICD-10', () => {
    expect(provenanceTally({ soap: {} })).toEqual({});
    expect(provenanceTally({})).toEqual({});
  });
});

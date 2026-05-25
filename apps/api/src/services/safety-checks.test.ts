import { describe, expect, it } from 'vitest';
import { evaluateSafety } from './safety-checks.js';

describe('evaluateSafety', () => {
  it('flags suicidal ideation from ICD-10 and assessment text', () => {
    const alerts = evaluateSafety({
      assessment: ['Major depressive disorder with passive suicidal ideation'],
      icd10: [{ code: 'R45.851', display: 'Suicidal ideation' }],
    });

    expect(alerts).toContainEqual(expect.objectContaining({
      code: 'RED_FLAG_SI',
      severity: 'critical',
    }));
  });

  it('flags penicillin-class prescribing with a penicillin allergy', () => {
    const alerts = evaluateSafety({
      plan: ['Start amoxicillin twice daily for 10 days.'],
    }, ['Penicillin']);

    expect(alerts).toContainEqual(expect.objectContaining({
      code: 'ALLERGY_MED_CONFLICT',
      severity: 'critical',
    }));
  });

  it('does not flag unrelated allergy and medication classes', () => {
    const alerts = evaluateSafety({
      plan: ['Start cetirizine daily.'],
    }, ['Penicillin']);

    expect(alerts).toEqual([]);
  });
});


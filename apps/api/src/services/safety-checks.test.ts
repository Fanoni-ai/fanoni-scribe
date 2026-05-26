import { describe, expect, it } from 'vitest';
import { evaluateSafety } from './safety-checks.js';

describe('evaluateSafety — false-positive guards (Anna Park regression)', () => {
  it('does NOT flag chest-pain+dyspnea when both are explicitly denied in HPI', () => {
    const alerts = evaluateSafety({
      hpi: 'Patient denies chest pain. No shortness of breath. No palpitations.',
      assessment: ['Hypertension, well controlled'],
      plan: ['Continue lisinopril'],
    });
    expect(alerts.find((a) => a.code === 'RED_FLAG_CHEST_PAIN_DYSPNEA')).toBeUndefined();
  });

  it('does NOT flag chest-pain+dyspnea when ROS-style mid-sentence negation appears', () => {
    const alerts = evaluateSafety({
      hpi: 'A review of systems is negative for chest pain, shortness of breath, or palpitations.',
      assessment: ['Stable'],
      plan: ['Routine follow-up'],
    });
    expect(alerts.find((a) => a.code === 'RED_FLAG_CHEST_PAIN_DYSPNEA')).toBeUndefined();
  });

  it('does NOT flag focal neuro deficit when only mentioned as a return-precaution in Plan', () => {
    const alerts = evaluateSafety({
      hpi: 'Patient with hand stiffness, no acute findings.',
      assessment: ['Osteoarthritis, hands'],
      plan: ['Return precautions for new chest pain, focal weakness, severe headache, or sudden vision loss.'],
    });
    expect(alerts.find((a) => a.code === 'RED_FLAG_NEURO_DEFICIT')).toBeUndefined();
    expect(alerts.find((a) => a.code === 'RED_FLAG_CHEST_PAIN_DYSPNEA')).toBeUndefined();
  });

  it('STILL flags chest-pain+dyspnea when both are actively present (positive case)', () => {
    const alerts = evaluateSafety({
      hpi: '62-year-old male with substernal chest pain radiating to left arm and shortness of breath for 2 hours.',
      assessment: ['Acute coronary syndrome, rule out'],
      plan: ['Aspirin 325 chewed, serial troponins, cardiology consult'],
    });
    expect(alerts.find((a) => a.code === 'RED_FLAG_CHEST_PAIN_DYSPNEA')).toBeDefined();
  });

  it('STILL flags focal neuro deficit when actually present (positive case)', () => {
    const alerts = evaluateSafety({
      hpi: '71-year-old with sudden onset right-sided weakness and slurred speech.',
      assessment: ['Acute ischemic stroke'],
      plan: ['Stat CT head, neurology consult'],
    });
    expect(alerts.find((a) => a.code === 'RED_FLAG_NEURO_DEFICIT')).toBeDefined();
  });
});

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

  it('surfaces a major drug-interaction from soap.medicationInteractions as a critical alert', () => {
    const alerts = evaluateSafety({
      plan: ['Continue warfarin', 'Add ibuprofen prn'],
      medicationInteractions: [{
        id: 'nsaid+warfarin',
        severity: 'major',
        drugA: 'NSAID',
        drugB: 'warfarin',
        mechanism: 'Additive bleeding risk.',
        recommendation: 'Avoid the combination if possible.',
      }],
    });
    const ddi = alerts.find((a) => a.kind === 'drug-interaction');
    expect(ddi).toBeDefined();
    expect(ddi?.severity).toBe('critical');
    expect(ddi?.title).toMatch(/Major interaction/);
    expect(ddi?.evidence).toMatch(/bleeding/);
  });

  it('renders a moderate interaction as a warning, not a blocker', () => {
    const alerts = evaluateSafety({
      plan: ['Continue clopidogrel and omeprazole'],
      medicationInteractions: [{
        id: 'clopidogrel+omeprazole',
        severity: 'moderate',
        drugA: 'clopidogrel',
        drugB: 'omeprazole',
        mechanism: 'CYP2C19 inhibition.',
        recommendation: 'Use pantoprazole instead.',
      }],
    });
    const ddi = alerts.find((a) => a.kind === 'drug-interaction');
    expect(ddi?.severity).toBe('warning');
  });
});


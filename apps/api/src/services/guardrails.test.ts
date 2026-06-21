import { describe, expect, it } from 'vitest';
import {
  verifyCitations,
  checkDoseFidelity,
  detectOmissions,
  pmhConflictFindings,
  evaluateGuardrails,
} from './guardrails.js';

/* Real transcript shapes (TranscriptUtterance[]) + real SOAP shapes (the denorm
 * snapshot the pipeline persists). No mocks — these are the actual data
 * structures flowing through the system, exercising the detectors end-to-end. */

const u = (speaker: string, text: string) => ({ speaker, text });

describe('verifyCitations — span grounding', () => {
  const transcript = [
    u('DOCTOR', 'What brings you in today?'),
    u('PATIENT', 'I have had a bad cough and fever for three days.'),
    u('PATIENT', 'My left knee has also been swollen.'),
    u('DOCTOR', 'I will start you on amoxicillin.'),
  ];

  it('passes a claim whose cited span shares clinical content', () => {
    const soap = { hpi: 'Patient reports cough and fever for three days.', hpiSources: [1] };
    const findings = verifyCitations(soap, transcript);
    expect(findings).toHaveLength(0);
  });

  it('flags a wrong-but-non-empty citation index (the gap the unverified pill missed)', () => {
    // Claim is about cough/fever but cites utterance [3] (amoxicillin) — no overlap.
    const soap = { hpi: 'Patient reports cough and fever for three days.', hpiSources: [3] };
    const findings = verifyCitations(soap, transcript);
    expect(findings).toHaveLength(1);
    expect(findings[0].kind).toBe('unsupported-citation');
  });

  it('flags an out-of-range citation index', () => {
    const soap = { assessment: ['Acute bronchitis'], assessmentSources: [[99]] };
    const findings = verifyCitations(soap, transcript);
    expect(findings[0].kind).toBe('invalid-citation');
    expect(findings[0].field).toBe('assessment[0]');
  });

  it('flags a clinical claim with no citation at all', () => {
    const soap = { assessment: ['Acute bronchitis'], assessmentSources: [[]] };
    const findings = verifyCitations(soap, transcript);
    expect(findings[0].kind).toBe('unverified-claim');
  });

  it('BLOCKS when an unsupported claim is clinically critical', () => {
    const soap = { assessment: ['Chest pain radiating to the left arm'], assessmentSources: [[0]] };
    const findings = verifyCitations(soap, transcript);
    expect(findings[0].severity).toBe('critical');
    expect(findings[0].blocking).toBe(true);
  });

  it('accepts a clinical synonym: "Hyperlipidemia" cited to "managing your cholesterol" (BUG-032)', () => {
    const tx = [u('DOCTOR', "We're managing your cholesterol.")];
    const soap = { assessment: ['Hyperlipidemia'], assessmentSources: [[0]] };
    expect(verifyCitations(soap, tx)).toHaveLength(0);
  });
});

describe('checkDoseFidelity — the 5mg→50mg class of error', () => {
  it('passes when the documented dose was actually said', () => {
    const transcript = [u('DOCTOR', 'Start metformin 500 mg twice daily.')];
    const soap = { plan: ['Metformin 500 mg PO BID'] };
    expect(checkDoseFidelity(soap, transcript)).toHaveLength(0);
  });

  it('flags a dose that does not appear in the transcript (dose trap)', () => {
    // Doctor said 1000; note says 500 — invisible before this check.
    const transcript = [u('DOCTOR', 'Increase metformin to one thousand milligrams.')];
    const soap = { plan: ['Metformin 500 mg PO BID'] };
    const findings = checkDoseFidelity(soap, transcript);
    expect(findings).toHaveLength(1);
    expect(findings[0].kind).toBe('dose-fidelity');
  });

  it('matches spoken numbers: "one thousand milligrams" supports "1000 mg"', () => {
    const transcript = [u('DOCTOR', 'Increase metformin to one thousand milligrams.')];
    const soap = { plan: ['Metformin 1000 mg PO BID'] };
    expect(checkDoseFidelity(soap, transcript)).toHaveLength(0);
  });

  it('checks doses in medication citations too', () => {
    const transcript = [u('DOCTOR', 'He takes lisinopril ten milligrams daily.')];
    const soap = { citations: { medications: [{ name: 'lisinopril', dose: '40 mg' }] } };
    const findings = checkDoseFidelity(soap, transcript);
    expect(findings[0].field).toBe('medications[0]');
  });

  it('matches digit-grouped doses: "1,000 milligrams" supports "1000 mg" (BUG-032)', () => {
    const transcript = [u('DOCTOR', 'Continue metformin 1,000 milligrams twice daily.')];
    const soap = { citations: { medications: [{ name: 'metformin', dose: '1000 mg' }] } };
    expect(checkDoseFidelity(soap, transcript)).toHaveLength(0);
  });
});

describe('detectOmissions — red-flag recall (the #1 blind spot)', () => {
  it('flags a red-flag said in the transcript but absent from the note', () => {
    const transcript = [
      u('PATIENT', 'I have had some chest pain that radiates to my arm and I am sweating.'),
      u('DOCTOR', 'How long has the cough lasted?'),
    ];
    const soap = { hpi: 'Patient presents with a cough for three days.', assessment: ['Acute bronchitis'] };
    const findings = detectOmissions(soap, transcript);
    const codes = findings.map((f) => f.code);
    expect(codes).toContain('OMIT_CHEST_PAIN');
    expect(codes).toContain('OMIT_RADIATION');
    expect(codes).toContain('OMIT_DIAPHORESIS');
  });

  it('does NOT flag when the red-flag is charted', () => {
    const transcript = [u('PATIENT', 'I have chest pain radiating to my arm.')];
    const soap = { hpi: 'Patient reports chest pain radiating to the left arm.', assessment: [] };
    expect(detectOmissions(soap, transcript)).toHaveLength(0);
  });

  it('does NOT flag a red-flag the patient explicitly DENIED', () => {
    const transcript = [u('PATIENT', 'No chest pain, no shortness of breath.')];
    const soap = { hpi: 'Denies chest pain and dyspnea.', assessment: [] };
    expect(detectOmissions(soap, transcript)).toHaveLength(0);
  });
});

describe('pmhConflictFindings — family-hx must DROP, not just log (attribution trap)', () => {
  it('blocks on family-history-as-PMH', () => {
    const f = pmhConflictFindings([{ llmDisplay: 'diabetes', reason: 'pertains-to-family' }]);
    expect(f[0].kind).toBe('pmh-family-history');
    expect(f[0].blocking).toBe(true);
    expect(f[0].severity).toBe('critical');
  });

  it('warns (not blocks) on negated / hypothetical PMH', () => {
    const f = pmhConflictFindings([
      { llmDisplay: 'asthma', reason: 'negated' },
      { llmDisplay: 'lupus', reason: 'hypothetical' },
    ]);
    expect(f.every((x) => !x.blocking)).toBe(true);
  });
});

describe('evaluateGuardrails — aggregate + metrics + block decision', () => {
  it('denied-then-affirmed: symptom affirmed later must be chartable without an omission flag', () => {
    const transcript = [
      u('PATIENT', 'No chest pain... actually, yes, some chest pressure now.'),
    ];
    const soap = {
      hpi: 'Patient initially denied then reported chest pressure.',
      hpiSources: [0],
      assessment: [],
      plan: [],
    };
    const result = evaluateGuardrails({ soap, transcript });
    // It IS charted, so no omission; and the citation is supported.
    expect(result.findings.filter((f) => f.kind === 'omission')).toHaveLength(0);
  });

  it('aggregates a blocking finding into blocked=true', () => {
    const transcript = [u('PATIENT', 'My mother has diabetes, I do not.')];
    const result = evaluateGuardrails({
      soap: { hpi: 'PMH diabetes', hpiSources: [0], assessment: [], plan: [] },
      transcript,
      pmhConflicts: [{ llmDisplay: 'diabetes', reason: 'pertains-to-family' }],
    });
    expect(result.blocked).toBe(true);
  });

  it('reports metrics', () => {
    const transcript = [u('PATIENT', 'I have a cough.')];
    const result = evaluateGuardrails({
      soap: { hpi: 'Cough', hpiSources: [0], assessment: ['Bronchitis'], assessmentSources: [[0]], plan: [] },
      transcript,
    });
    expect(result.metrics.claimsChecked).toBeGreaterThan(0);
    expect(typeof result.metrics.redFlagsInTranscript).toBe('number');
  });

  it('handles empty/garbage input without throwing (silence → no hallucinated findings)', () => {
    expect(() => evaluateGuardrails({ soap: {}, transcript: [] })).not.toThrow();
    expect(evaluateGuardrails({ soap: null, transcript: null }).findings).toEqual([]);
  });
});

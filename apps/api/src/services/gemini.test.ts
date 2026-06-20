import { describe, expect, it } from 'vitest';
import {
  ALL_SPEAKER_ROLES,
  augmentCptFromDocumentedText,
  distinctSpeakers,
  needsRediarization,
  normalizeIcd10FromDocumentedText,
  type Participant,
  type SpeakerRole,
  type TranscriptUtterance,
} from './gemini.js';

const u = (speaker: string, text = 'x'): TranscriptUtterance =>
  ({ speaker: speaker as SpeakerRole, text, startMs: 0, endMs: 0 });

// We import buildTranscribeSchema + participantsLine via the module record so
// they can be exercised without hitting the live Vertex AI client.
// They're not exported, so re-test by reflecting on the public contract:
//   - the SpeakerRole union covers all 8 documented roles
//   - participants are typed correctly for the pipeline contract
//
// (The model-prompt assembly is integration-tested by the worker pipeline.
// This file documents the type-level invariants the rest of the codebase
// depends on — change them and you break the multi-party diarization wire
// format.)

describe('Multi-party diarization contract (Tier 3.8)', () => {
  it('declares exactly the 8 documented speaker roles', () => {
    const roles: SpeakerRole[] = [
      'DOCTOR',
      'PATIENT',
      'LEGAL_GUARDIAN',
      'INTERPRETER',
      'NURSE',
      'FAMILY_MEMBER',
      'OTHER_PROVIDER',
      'OTHER',
    ];
    expect(new Set(ALL_SPEAKER_ROLES)).toEqual(new Set(roles));
    expect(ALL_SPEAKER_ROLES).toHaveLength(8);
  });

  it('Participant accepts the documented optional fields', () => {
    // Pure type-shape test: this should compile, and if someone breaks
    // the Participant interface in a breaking way, the failure surfaces
    // here at typecheck rather than at runtime in the pipeline.
    const guardian: Participant = {
      role: 'LEGAL_GUARDIAN',
      name: 'Jane Smith',
      relationship: 'mother',
    };
    const interpreter: Participant = {
      role: 'INTERPRETER',
      lang: 'es',
    };
    const bare: Participant = { role: 'OTHER' };

    expect(guardian.role).toBe('LEGAL_GUARDIAN');
    expect(interpreter.lang).toBe('es');
    expect(bare.name).toBeUndefined();
  });
});

describe('#103 diarization guard', () => {
  it('counts distinct speaker labels', () => {
    expect(distinctSpeakers([u('PATIENT'), u('PATIENT'), u('PATIENT')])).toBe(1);
    expect(distinctSpeakers([u('DOCTOR'), u('PATIENT'), u('DOCTOR')])).toBe(2);
    expect(distinctSpeakers([])).toBe(0);
  });

  it('flags a conversation that collapsed to a single speaker', () => {
    // the exact failure QA reported: every line labeled PATIENT
    expect(needsRediarization([u('PATIENT'), u('PATIENT')], 2, false)).toBe(true);
    expect(needsRediarization([u('DOCTOR'), u('DOCTOR'), u('DOCTOR')], 2, false)).toBe(true);
  });

  it('does NOT re-diarize when both speakers are present', () => {
    expect(needsRediarization([u('DOCTOR'), u('PATIENT')], 2, false)).toBe(false);
  });

  it('does NOT re-diarize dictation (single speaker is correct there)', () => {
    expect(needsRediarization([u('DOCTOR'), u('DOCTOR')], 1, true)).toBe(false);
  });

  it('does NOT re-diarize a single-utterance transcript (can\'t have two speakers)', () => {
    expect(needsRediarization([u('PATIENT')], 2, false)).toBe(false);
    expect(needsRediarization([], 2, false)).toBe(false);
  });
});

describe('CPT deterministic augmentation', () => {
  const base = {
    hpi: '',
    assessment: [],
    plan: [],
    isEstablished: false,
  };

  it('adds documented surgical orders that the model may omit', () => {
    const cpt = augmentCptFromDocumentedText({
      ...base,
      plan: [
        'Urgent CT abdomen and pelvis with contrast',
        'IV fluids normal saline at 125 milliliters per hour',
        'IV morphine 4 milligrams for pain',
        'Pregnancy test pending',
      ],
      transcript: [{ speaker: 'DOCTOR', text: 'Plan, urgent CT abdomen and pelvis with contrast. IV fluids normal saline at 125 milliliters per hour. IV morphine 4 milligrams for pain. Pregnancy test pending.' }],
    }, []);

    expect(cpt.map((c) => c.code)).toEqual(['74177', '96360', '96374', '81025']);
  });

  it('drops duplicate serum HCG when only a generic pregnancy test is documented', () => {
    const cpt = augmentCptFromDocumentedText({
      ...base,
      plan: ['Pregnancy test pending'],
    }, [{ code: '84703', display: 'Human chorionic gonadotropin (HCG); qualitative', rationale: 'model' }]);

    expect(cpt.map((c) => c.code)).toEqual(['81025']);
  });

  it('adds distinct anaphylaxis interventions without duplicating IV push', () => {
    const cpt = augmentCptFromDocumentedText({
      ...base,
      hpi: 'Treated in the ED with IM epinephrine, IV diphenhydramine, IV methylprednisolone, nebulized albuterol, and an IV normal saline bolus.',
    }, [{ code: '96374', display: 'IV push', rationale: 'model' }, { code: '96374', display: 'IV push', rationale: 'duplicate' }]);

    expect(cpt.map((c) => c.code)).toEqual(['96374', '96360', '96372', '96375', '94640']);
  });

  it('adds 96127 from screener results in the transcript', () => {
    const cpt = augmentCptFromDocumentedText({
      ...base,
      transcript: [{ speaker: 'DOCTOR', text: 'PHQ-9 today scored 22 and C-SSRS is positive.' }],
    }, []);

    expect(cpt.map((c) => c.code)).toEqual(['96127']);
  });
});

describe('ICD-10 deterministic normalization', () => {
  it('corrects simple febrile seizure when the model emits the complex code with a simple display', () => {
    const icd10 = normalizeIcd10FromDocumentedText({
      hpi: 'First seizure, lasted 30 seconds.',
      assessment: ['Simple febrile seizure'],
      plan: [],
      isEstablished: false,
    }, [{
      code: 'R56.01',
      display: 'Simple febrile convulsion',
      confidence: 'high',
      rationale: 'assessment',
    }]);

    expect(icd10[0]).toMatchObject({
      code: 'R56.00',
      display: 'Simple febrile convulsions',
    });
  });

  it('corrects simple febrile seizure when the model emits R56.01 with a generic febrile display', () => {
    const icd10 = normalizeIcd10FromDocumentedText({
      hpi: 'Generalized seizure lasted two minutes with fever.',
      assessment: ['Simple febrile seizure secondary to otitis media'],
      plan: [],
      isEstablished: false,
    }, [{
      code: 'R56.01',
      display: 'Febrile seizure',
      confidence: 'high',
      rationale: 'assessment',
    }]);

    expect(icd10[0]).toMatchObject({
      code: 'R56.00',
      display: 'Simple febrile convulsions',
    });
  });

  it('does not rewrite documented complex febrile seizures', () => {
    const icd10 = normalizeIcd10FromDocumentedText({
      hpi: 'Generalized febrile seizure lasted 20 minutes.',
      assessment: ['Complex febrile seizure'],
      plan: [],
      isEstablished: false,
    }, [{
      code: 'R56.01',
      display: 'Complex febrile convulsions',
      confidence: 'high',
      rationale: 'assessment',
    }]);

    expect(icd10[0]).toMatchObject({
      code: 'R56.01',
      display: 'Complex febrile convulsions',
    });
  });

  it('corrects observed respiratory-code mismatch for rhinorrhea/nasal congestion', () => {
    const icd10 = normalizeIcd10FromDocumentedText({
      hpi: 'Runny nose for two days.',
      assessment: ['Simple febrile seizure'],
      plan: [],
      isEstablished: false,
    }, [{
      code: 'R06.81',
      display: 'Rhinorrhea',
      confidence: 'high',
      rationale: 'hpi',
    }]);

    expect(icd10[0]).toMatchObject({
      code: 'R09.81',
      display: 'Nasal congestion',
    });
  });
});

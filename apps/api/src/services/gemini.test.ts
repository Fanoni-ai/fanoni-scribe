import { describe, expect, it } from 'vitest';
import { ALL_SPEAKER_ROLES, type Participant, type SpeakerRole } from './gemini.js';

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
      name: 'Adaeze Smith',
      relationship: 'father',
    };
    const interpreter: Participant = {
      role: 'INTERPRETER',
      lang: 'yo',
    };
    const bare: Participant = { role: 'OTHER' };

    expect(guardian.role).toBe('LEGAL_GUARDIAN');
    expect(interpreter.lang).toBe('yo');
    expect(bare.name).toBeUndefined();
  });
});

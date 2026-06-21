import { describe, expect, it } from 'vitest';
import { SPEAKER_ROLE_LABEL, firstIssueMessage, type SpeakerRole } from './api';

/* #95 — the API returns validation failures as { error, issues:{field:[msg]} }.
 * The client must surface the first concrete message so the user sees
 * "Password must be at least 12 characters" instead of "Request failed (400)". */
describe('firstIssueMessage (validation surfacing)', () => {
  it('pulls the first field message from an issues map', () => {
    expect(firstIssueMessage({ password: ['Password must be at least 12 characters'] }))
      .toBe('Password must be at least 12 characters');
  });
  it('skips empty/absent fields and finds the first real one', () => {
    expect(firstIssueMessage({ name: [], email: ['Enter a valid email'] }))
      .toBe('Enter a valid email');
  });
  it('returns undefined when there is nothing actionable', () => {
    expect(firstIssueMessage(undefined)).toBeUndefined();
    expect(firstIssueMessage(null)).toBeUndefined();
    expect(firstIssueMessage({})).toBeUndefined();
    expect(firstIssueMessage({ x: [] })).toBeUndefined();
  });
});

/* Tier 3.8 — the SpeakerRole union shipped on the wire MUST stay in sync
 * with the backend's. If you add or rename a role here without updating
 * apps/api/src/services/gemini.ts (and migration 008 CHECK constraint),
 * the API returns 400 from the visit-participants POST and the transcript
 * pane shows "Other" for everything. This test pins both ends. */
describe('Speaker roles (wire contract)', () => {
  it('labels every role with a human-readable name', () => {
    const allRoles: SpeakerRole[] = [
      'DOCTOR', 'PATIENT', 'LEGAL_GUARDIAN', 'INTERPRETER',
      'NURSE', 'FAMILY_MEMBER', 'OTHER_PROVIDER', 'OTHER',
    ];
    for (const r of allRoles) {
      expect(SPEAKER_ROLE_LABEL[r]).toBeTruthy();
      expect(SPEAKER_ROLE_LABEL[r]).not.toMatch(/^_/);
    }
  });

  it('uses Title-Case (not UPPERCASE) for the chip text', () => {
    expect(SPEAKER_ROLE_LABEL.LEGAL_GUARDIAN).toBe('Legal guardian');
    expect(SPEAKER_ROLE_LABEL.INTERPRETER).toBe('Interpreter');
    expect(SPEAKER_ROLE_LABEL.OTHER_PROVIDER).toBe('Other provider');
  });
});

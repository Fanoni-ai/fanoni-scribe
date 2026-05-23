import { describe, expect, it } from 'vitest';
import { classifyConsent, isSignerRole, SIGNER_ROLES } from './consent-store.js';

/* Tier 3.13 — annual-consent policy. Tests pin the rules so a refactor
 * doesn't accidentally start auto-extending an expired consent or showing
 * a revoked one as "active". */

describe('classifyConsent', () => {
  const now = new Date('2026-05-01T12:00:00Z');

  it('returns "missing" when no consent on file', () => {
    expect(classifyConsent(null, now)).toBe('missing');
  });

  it('returns "revoked" the moment revoked_at is set, regardless of validity', () => {
    expect(classifyConsent({
      revoked_at:  new Date('2026-04-01T00:00:00Z'),
      valid_until: new Date('2027-01-01T00:00:00Z'), // still in the future
    }, now)).toBe('revoked');
  });

  it('returns "expired" when valid_until is in the past', () => {
    expect(classifyConsent({
      revoked_at:  null,
      valid_until: new Date('2025-12-31T00:00:00Z'),
    }, now)).toBe('expired');
  });

  it('returns "active" when not revoked and valid_until is in the future', () => {
    expect(classifyConsent({
      revoked_at:  null,
      valid_until: new Date('2027-05-01T00:00:00Z'),
    }, now)).toBe('active');
  });

  it('returns "expired" exactly at the boundary (>, not >=)', () => {
    expect(classifyConsent({
      revoked_at:  null,
      valid_until: now,
    }, now)).toBe('expired');
  });

  it('accepts ISO string valid_until values', () => {
    expect(classifyConsent({
      revoked_at:  null,
      valid_until: '2027-05-01T00:00:00.000Z',
    }, now)).toBe('active');
  });
});

describe('SIGNER_ROLES exemption policy', () => {
  it('includes the four roles that must sign annual consent', () => {
    expect(new Set(SIGNER_ROLES)).toEqual(
      new Set(['PATIENT', 'LEGAL_GUARDIAN', 'FAMILY_MEMBER', 'OTHER']),
    );
  });

  it('exempts clinic staff covered by the tenant BAA', () => {
    for (const exempt of ['INTERPRETER', 'NURSE', 'OTHER_PROVIDER', 'DOCTOR']) {
      expect(isSignerRole(exempt)).toBe(false);
    }
  });

  it('isSignerRole accepts the four required signer roles', () => {
    for (const r of SIGNER_ROLES) {
      expect(isSignerRole(r)).toBe(true);
    }
  });
});

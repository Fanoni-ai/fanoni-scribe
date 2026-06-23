/* Unit tests for the share-token utilities (#155).
 *
 * The DB-integration parts (insert, lookup, RLS) live in route tests;
 * here we lock down the pure-function pieces: token shape, hashing,
 * the rejection gate.
 */
import { describe, expect, it } from 'vitest';
import {
  generateShareToken,
  hashShareToken,
  tokenHashesEqual,
  looksLikeShareToken,
  checkShareLink,
  DEFAULT_EXPIRY_DAYS,
  MAX_EXPIRY_DAYS,
} from './share-tokens';

describe('generateShareToken', () => {
  it('produces base64url tokens of the expected length range', () => {
    const t = generateShareToken();
    expect(typeof t).toBe('string');
    expect(t).toMatch(/^[A-Za-z0-9_-]{42,44}$/);
  });

  it('produces unique tokens on repeated calls (collision probe over 200 samples)', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 200; i++) seen.add(generateShareToken());
    expect(seen.size).toBe(200);
  });
});

describe('hashShareToken', () => {
  it('returns a 32-byte SHA-256 digest', () => {
    const h = hashShareToken('hello-world');
    expect(Buffer.isBuffer(h)).toBe(true);
    expect(h.length).toBe(32);
  });

  it('is deterministic — same input, same hash', () => {
    const a = hashShareToken('same-token');
    const b = hashShareToken('same-token');
    expect(tokenHashesEqual(a, b)).toBe(true);
  });

  it('different tokens produce different hashes', () => {
    const a = hashShareToken('token-a');
    const b = hashShareToken('token-b');
    expect(tokenHashesEqual(a, b)).toBe(false);
  });

  it('round-trip with generateShareToken works end-to-end', () => {
    const t = generateShareToken();
    const h1 = hashShareToken(t);
    const h2 = hashShareToken(t);
    expect(tokenHashesEqual(h1, h2)).toBe(true);
  });
});

describe('looksLikeShareToken', () => {
  it('accepts real tokens', () => {
    for (let i = 0; i < 50; i++) {
      expect(looksLikeShareToken(generateShareToken())).toBe(true);
    }
  });

  it('rejects junk shapes', () => {
    expect(looksLikeShareToken('')).toBe(false);
    expect(looksLikeShareToken('too-short')).toBe(false);
    expect(looksLikeShareToken('contains spaces yyyyyyyyyyyyyyyyyyyyyyyyyyyyy')).toBe(false);
    expect(looksLikeShareToken('contains/slash/yyyyyyyyyyyyyyyyyyyyyyyyyyyy')).toBe(false);
    expect(looksLikeShareToken('A'.repeat(60))).toBe(false);
    expect(looksLikeShareToken(undefined)).toBe(false);
    expect(looksLikeShareToken(null)).toBe(false);
    expect(looksLikeShareToken(42)).toBe(false);
  });
});

describe('checkShareLink', () => {
  const futureRow = {
    id: 'fsl_a',
    tenant_id: 't1',
    form_id: 'frm_1',
    patient_id: null,
    expires_at: new Date(Date.now() + 86_400_000).toISOString(),
    single_use: true,
    used_count: 0,
    revoked_at: null,
  };

  it('null/undefined → not-found', () => {
    expect(checkShareLink(null)).toEqual({ kind: 'not-found' });
    expect(checkShareLink(undefined)).toEqual({ kind: 'not-found' });
  });

  it('clean future single-use row → null (accept)', () => {
    expect(checkShareLink(futureRow)).toBeNull();
  });

  it('revoked → revoked, even if not expired', () => {
    expect(checkShareLink({ ...futureRow, revoked_at: new Date().toISOString() }))
      .toEqual({ kind: 'revoked' });
  });

  it('expired → expired', () => {
    expect(checkShareLink({ ...futureRow, expires_at: new Date(Date.now() - 1000).toISOString() }))
      .toEqual({ kind: 'expired' });
  });

  it('single-use with used_count > 0 → consumed', () => {
    expect(checkShareLink({ ...futureRow, used_count: 1 }))
      .toEqual({ kind: 'consumed' });
  });

  it('multi-use with used_count > 0 → still accept', () => {
    expect(checkShareLink({ ...futureRow, single_use: false, used_count: 7 })).toBeNull();
  });

  it('revoke wins over expire (consistent ordering)', () => {
    const row = { ...futureRow,
      expires_at: new Date(Date.now() - 1000).toISOString(),
      revoked_at: new Date(Date.now() - 500).toISOString() };
    expect(checkShareLink(row)).toEqual({ kind: 'revoked' });
  });
});

describe('expiry constants', () => {
  it('DEFAULT < MAX', () => {
    expect(DEFAULT_EXPIRY_DAYS).toBeLessThanOrEqual(MAX_EXPIRY_DAYS);
  });

  it('MAX is reasonable (< 1 year)', () => {
    expect(MAX_EXPIRY_DAYS).toBeLessThanOrEqual(365);
  });
});

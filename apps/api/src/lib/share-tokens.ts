/* Share-token utilities for public form access (#155).
 *
 * Token model:
 *   * Plaintext is 32 random bytes, base64url-encoded (~43 chars), URL-safe.
 *   * We never store the plaintext — only the SHA-256 hash. The clinician
 *     sees the plaintext exactly once, when they create the link.
 *   * Comparing on lookup: SHA-256 the inbound token, look up by hash.
 *     We use a direct DB index lookup (not a constant-time compare across
 *     all rows) because the hash space is large enough that timing
 *     leaks aren't an attack — the only thing a timing attack could reveal
 *     is whether a token hash exists, which is the same thing a 410/404
 *     response reveals anyway.
 *
 * URL construction:
 *   * Tokens go in the query string, NOT the path. The request logger
 *     in server.ts only logs req.path (line ~124), so query params are
 *     never persisted to logs. Forms that submit POST send the token in
 *     the body, removing it from the URL entirely.
 *   * If we ever switch the logger to log req.url, we MUST add a
 *     redaction step before doing so.
 */
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

/** 32 bytes ≈ 256 bits, base64url. ~43 chars, URL-safe, no padding. */
export function generateShareToken(): string {
  return randomBytes(32).toString('base64url');
}

/** SHA-256 of the token's UTF-8 bytes. Returns the raw Buffer suitable for bytea. */
export function hashShareToken(plaintext: string): Buffer {
  return createHash('sha256').update(plaintext, 'utf8').digest();
}

/** Constant-time equality between two same-length Buffers. Convenience —
 *  the DB index lookup is what we actually rely on for correctness. */
export function tokenHashesEqual(a: Buffer, b: Buffer): boolean {
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/* Reject obvious garbage before hitting the DB. Doesn't decide validity
 * — that's still the DB lookup — just keeps malformed traffic out of
 * the rate limiter and audit trail. */
const BASE64URL_RE = /^[A-Za-z0-9_-]{42,44}$/;
export function looksLikeShareToken(s: unknown): s is string {
  return typeof s === 'string' && BASE64URL_RE.test(s);
}

export interface ShareLinkRow {
  id: string;
  tenant_id: string;
  form_id: string;
  patient_id: string | null;
  expires_at: string;
  single_use: boolean;
  used_count: number;
  revoked_at: string | null;
}

/** Pure-function gate over a freshly-fetched row. Returns an error kind
 *  the route can translate to a 404/410. */
export type ShareLinkRejection =
  | { kind: 'not-found' }
  | { kind: 'revoked' }
  | { kind: 'expired' }
  | { kind: 'consumed' };

export function checkShareLink(row: ShareLinkRow | null | undefined, now = new Date()): ShareLinkRejection | null {
  if (!row) return { kind: 'not-found' };
  if (row.revoked_at) return { kind: 'revoked' };
  if (new Date(row.expires_at).getTime() <= now.getTime()) return { kind: 'expired' };
  if (row.single_use && row.used_count > 0) return { kind: 'consumed' };
  return null;
}

/** Default expiry — long enough that a patient who got the link by email
 *  can still open it next week, short enough to limit theft windows. */
export const DEFAULT_EXPIRY_DAYS = 30;

/** Maximum acceptable expiry, enforced at the zod schema. */
export const MAX_EXPIRY_DAYS = 90;

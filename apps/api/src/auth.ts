/* Password hashing + JWT sign/verify. */
import bcrypt from 'bcrypt';
import jwt, { type SignOptions } from 'jsonwebtoken';
import { env } from './env.js';

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, env.BCRYPT_ROUNDS);
}

export async function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

export interface AccessClaims {
  sub: string;          // user id
  tid: string;          // tenant id
  role: 'Owner' | 'Admin' | 'Provider' | 'Reviewer';
  name: string;
  typ: 'access';
}

export interface RefreshClaims {
  sub: string;
  tid: string;
  jti: string;          // refresh token row id
  typ: 'refresh';
}

// #70 — pin the signing algorithm. HMAC secrets are symmetric; without an
// explicit `algorithms` allow-list on verify, a forged token with alg=none (or
// an RS/HS confusion attack) could pass. Sign + verify are both locked to HS256.
const JWT_ALG = 'HS256' as const;

export function signAccess(claims: Omit<AccessClaims, 'typ'>): string {
  return jwt.sign({ ...claims, typ: 'access' }, env.JWT_ACCESS_SECRET, {
    expiresIn: env.JWT_ACCESS_TTL as SignOptions['expiresIn'],
    algorithm: JWT_ALG,
  });
}

export function signRefresh(claims: Omit<RefreshClaims, 'typ'>): string {
  return jwt.sign({ ...claims, typ: 'refresh' }, env.JWT_REFRESH_SECRET, {
    expiresIn: env.JWT_REFRESH_TTL as SignOptions['expiresIn'],
    algorithm: JWT_ALG,
  });
}

export function verifyAccess(token: string): AccessClaims {
  const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET, { algorithms: [JWT_ALG] }) as unknown as AccessClaims;
  if (decoded.typ !== 'access') throw new Error('Not an access token');
  return decoded;
}

export function verifyRefresh(token: string): RefreshClaims {
  const decoded = jwt.verify(token, env.JWT_REFRESH_SECRET, { algorithms: [JWT_ALG] }) as unknown as RefreshClaims;
  if (decoded.typ !== 'refresh') throw new Error('Not a refresh token');
  return decoded;
}

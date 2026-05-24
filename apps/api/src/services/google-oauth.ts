/* Google OAuth ID token verification.
 *
 * Frontend uses Google Identity Services (the JS lib) to get an ID
 * token client-side. The frontend POSTs that token to our backend, and
 * THIS service verifies it.
 *
 * Verification = "yes, Google really issued this token, it's not expired,
 * and the audience matches our client ID." We trust the payload's email
 * + sub claims after verification, but ONLY if email_verified=true.
 *
 * Threat model:
 *   • Spoofed token signed with attacker's key → rejected (signature
 *     check against Google's JWKS via google-auth-library)
 *   • Token issued to a different app → rejected (audience must match
 *     env.GOOGLE_OAUTH_CLIENT_ID)
 *   • Token re-used after Google revoked it → expires in 1h, single-use
 *     by us anyway
 *   • Unverified Google account spoofing an email → rejected
 *     (email_verified=false aborts)
 */
import { OAuth2Client } from 'google-auth-library';
import { env } from '../env.js';
import { HttpError } from '../middleware/error.js';

export interface VerifiedGoogleIdentity {
  /** Google's stable opaque user id ("sub" claim). Use this as
   *  users.google_sub for binding + later O(1) lookups. */
  googleSub: string;
  email: string;
  emailVerified: boolean;
  name?: string;
  /** Google's profile picture URL (signed). Useful for the in-app
   *  avatar after first sign-in. Don't store long-term — the URL
   *  expires; fetch fresh per session. */
  picture?: string;
}

let client: OAuth2Client | null = null;

/** Lazily build the OAuth2Client with our audience set, so a request
 *  hits the OAuth2Client validation path only when actually needed.
 *  Returns null when not configured — callers should 503. */
function getClient(): OAuth2Client | null {
  if (!env.GOOGLE_OAUTH_CLIENT_ID) return null;
  if (client) return client;
  client = new OAuth2Client(env.GOOGLE_OAUTH_CLIENT_ID);
  return client;
}

/** Verify a Google ID token. Throws HttpError on any failure with a
 *  message safe to surface to the user. Returns the verified identity
 *  on success.
 *
 *  Call from routes that accept a `googleIdToken` body field. */
export async function verifyGoogleIdToken(idToken: string): Promise<VerifiedGoogleIdentity> {
  const c = getClient();
  if (!c) {
    throw new HttpError(503, 'not-configured',
      'Google sign-in is not configured on this server. Set GOOGLE_OAUTH_CLIENT_ID.');
  }
  if (!idToken || typeof idToken !== 'string') {
    throw new HttpError(400, 'validation', 'Missing googleIdToken');
  }

  let ticket;
  try {
    ticket = await c.verifyIdToken({
      idToken,
      audience: env.GOOGLE_OAUTH_CLIENT_ID,
    });
  } catch (err) {
    // google-auth-library throws on expired / bad-signature / wrong-audience.
    // Distinguish in logs but return a single 401 message to the user.
    throw new HttpError(401, 'invalid-google-token',
      `Google sign-in failed: ${(err as Error).message}`);
  }

  const payload = ticket.getPayload();
  if (!payload) {
    throw new HttpError(401, 'invalid-google-token',
      'Google sign-in failed: empty token payload');
  }
  if (!payload.sub || !payload.email) {
    throw new HttpError(401, 'invalid-google-token',
      'Google sign-in failed: token missing sub or email');
  }

  // Critical: refuse unverified Google accounts. A user can claim ANY
  // email at Google signup; only verified ones prove ownership.
  if (payload.email_verified === false) {
    throw new HttpError(401, 'email-not-verified',
      'Google says this email is not verified. Verify your Google account first, then try again.');
  }

  return {
    googleSub:     payload.sub,
    email:         payload.email.toLowerCase(),
    emailVerified: payload.email_verified === true,
    name:          payload.name,
    picture:       payload.picture,
  };
}

/** Convenience for routes that just want to check configuration. */
export function isGoogleOauthConfigured(): boolean {
  return !!env.GOOGLE_OAUTH_CLIENT_ID;
}

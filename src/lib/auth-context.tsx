/* Auth context — single source of truth for the current user.
 *
 * On mount, attempts to silently refresh a session from the refresh cookie.
 * On a 401 from any API call, clears state and the rest of the UI re-routes
 * to /login.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { auth, configure, setAccessToken, ApiError, type ApiUser } from './api';
import { signInWithGoogle as gsiToken } from './google-oauth';

interface AuthState {
  user: ApiUser | null;
  loading: boolean;
  signIn(email: string, password: string): Promise<void>;
  signOut(): Promise<void>;
  /** PR 1a — self-serve clinic signup. Creates tenant + Owner + session
   *  in one round-trip; returns the fresh tenant + the dev verify link
   *  (only in non-prod) so the SignupPage can surface it. */
  signUp(input: {
    clinicName: string; name: string; email: string; password: string; acceptedBaa: true;
  }): Promise<{ tenant: { id: string; name: string; status: string }; verifyEmailSent: boolean; devVerifyLink?: string }>;
  /* Google SSO sign-in for an EXISTING account. Throws `{ needsSignup: true }`
   * (an Error with that flag) when no Scribe account matches the Google email,
   * so the caller can switch to the signup screen. */
  signInWithGoogle(): Promise<void>;
  /* Google SSO sign-UP — creates a new clinic + Owner from the Google profile. */
  signUpWithGoogle(input: { clinicName: string }): Promise<{ tenant: { id: string; name: string; status: string } }>;
}

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<ApiUser | null>(null);
  const [loading, setLoading] = useState(true);
  const mounted = useRef(true);

  useEffect(() => () => { mounted.current = false; }, []);

  useEffect(() => {
    configure({ onUnauthorized: () => {
      setAccessToken(null);
      if (mounted.current) setUser(null);
    }});
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const restored = await auth.tryRestore();
      if (!cancelled) {
        setUser(restored);
        setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    const res = await auth.login(email, password);
    setUser(res.user);
  }, []);

  const signOut = useCallback(async () => {
    await auth.logout();
    setUser(null);
  }, []);

  const signUp = useCallback(async (input: {
    clinicName: string; name: string; email: string; password: string; acceptedBaa: true;
  }) => {
    const res = await auth.signup(input);
    setUser(res.user);
    return {
      tenant: res.tenant,
      verifyEmailSent: res.verifyEmailSent,
      devVerifyLink: res.devVerifyLink,
    };
  }, []);

  const signInWithGoogle = useCallback(async () => {
    const idToken = await gsiToken();
    try {
      const res = await auth.ssoGoogle(idToken);
      setUser(res.user);
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        const e = new Error('No Scribe account for this Google address — sign up first.') as Error & { needsSignup?: boolean };
        e.needsSignup = true;
        throw e;
      }
      throw err;
    }
  }, []);

  const signUpWithGoogle = useCallback(async (input: { clinicName: string }) => {
    const idToken = await gsiToken();
    const res = await auth.signupGoogle({ googleIdToken: idToken, clinicName: input.clinicName, acceptedBaa: true });
    setUser(res.user);
    return { tenant: res.tenant };
  }, []);

  const value = useMemo<AuthState>(
    () => ({ user, loading, signIn, signOut, signUp, signInWithGoogle, signUpWithGoogle }),
    [user, loading, signIn, signOut, signUp, signInWithGoogle, signUpWithGoogle],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}

/* Convenience for pages that should be auth-gated. Returns null while loading;
 * if loading completes with no user, calls onUnauthenticated. */
export function useRequireUser(onUnauthenticated: () => void): ApiUser | null {
  const { user, loading } = useAuth();
  useEffect(() => {
    if (!loading && !user) onUnauthenticated();
  }, [loading, user, onUnauthenticated]);
  return user;
}

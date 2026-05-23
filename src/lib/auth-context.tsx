/* Auth context — single source of truth for the current user.
 *
 * On mount, attempts to silently refresh a session from the refresh cookie.
 * On a 401 from any API call, clears state and the rest of the UI re-routes
 * to /login.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { auth, configure, setAccessToken, type ApiUser } from './api';

interface AuthState {
  user: ApiUser | null;
  loading: boolean;
  signIn(email: string, password: string): Promise<void>;
  signOut(): Promise<void>;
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

  const value = useMemo<AuthState>(() => ({ user, loading, signIn, signOut }), [user, loading, signIn, signOut]);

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

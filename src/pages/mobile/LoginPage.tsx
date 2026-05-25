/* LoginPage — Untitled UI migration.
 *
 * Preserves all PR 1c functionality:
 *   - Email + password sign-in via useAuth().signIn
 *   - Continue with Google (popup OAuth via @react-oauth/google flow)
 *   - 404 from /auth/sso/google → push user to /signup (no Scribe account)
 *   - ?next= post-login redirect
 *   - "Forgot password" link pre-filled with typed email
 *   - Inline error surfacing
 *
 * Visual: Untitled UI Button + Input on top of UU's theme (Inter, semantic
 * colors, 8px radius). No legacy CSS class names used here — this is the
 * first Phase 2 migration. Pattern reused for all auth screens.
 */
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../lib/auth-context';
import { auth, ApiError } from '../../lib/api';
import { isGoogleConfigured, preloadGoogleSignIn, signInWithGoogle } from '../../lib/google-oauth';
import { Button } from '@/components/base/buttons/button';
import { Input } from '@/components/base/input/input';

/* Everyone goes to /web — the responsive shell adapts to viewport width. */
function destAfterLogin(): string {
  if (typeof window === 'undefined') return '/web';
  const next = new URLSearchParams(window.location.search).get('next');
  if (next) return next;
  return '/web';
}

export function LoginPage() {
  const navigate = useNavigate();
  const { user, signIn } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (user) navigate(destAfterLogin(), { replace: true });
  }, [user, navigate]);

  useEffect(() => { void preloadGoogleSignIn(); }, []);

  const canSubmit = email.length > 0 && password.length > 0 && !submitting && !googleSubmitting;

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    setSubmitting(true);
    setError(null);
    try {
      await signIn(email, password);
      navigate(destAfterLogin(), { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Sign-in failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  async function onGoogleClick() {
    setError(null);
    if (!isGoogleConfigured()) {
      setError('Google sign-in is not configured. Set VITE_GOOGLE_OAUTH_CLIENT_ID — see README.');
      return;
    }
    setGoogleSubmitting(true);
    try {
      const googleIdToken = await signInWithGoogle();
      await auth.ssoGoogle(googleIdToken);
      navigate(destAfterLogin(), { replace: true });
    } catch (err) {
      setGoogleSubmitting(false);
      if (err instanceof ApiError && err.status === 404) {
        // No account → push them to signup. Friendly, not punitive.
        navigate('/signup', { replace: false });
        return;
      }
      setError(err instanceof ApiError ? err.message : (err as Error).message ?? 'Google sign-in failed.');
    }
  }

  return (
    <div className="min-h-svh flex items-center justify-center bg-secondary p-6">
      <div className="w-full max-w-sm">
        {/* Brand */}
        <div className="mb-8 flex flex-col items-center gap-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-brand-solid text-white text-lg font-semibold">
            F
          </div>
          <div className="text-center">
            <h1 className="text-display-xs font-semibold text-primary">Welcome back</h1>
            <p className="mt-2 text-md text-tertiary">Sign in to start a visit.</p>
          </div>
        </div>

        {/* Card */}
        <div className="rounded-xl border border-secondary bg-primary p-6 shadow-sm">
          <form className="flex flex-col gap-5" onSubmit={onSubmit} noValidate>
            <Input
              label="Work email"
              type="email"
              autoComplete="email"
              inputMode="email"
              placeholder="you@clinic.com"
              value={email}
              onChange={setEmail}
              isRequired
            />
            <Input
              label="Password"
              type="password"
              autoComplete="current-password"
              placeholder="••••••••"
              value={password}
              onChange={setPassword}
              isRequired
              hint={
                <Link
                  to={`/forgot-password${email ? `?email=${encodeURIComponent(email)}` : ''}`}
                  className="text-sm font-semibold text-brand-secondary hover:text-brand-secondary_hover"
                >
                  Forgot password?
                </Link>
              }
            />

            {error && (
              <div role="alert" className="rounded-lg border border-error_subtle bg-error-primary px-3 py-2 text-sm text-error-primary">
                {error}
              </div>
            )}

            <Button
              type="submit"
              size="lg"
              color="primary"
              className="w-full"
              isDisabled={!canSubmit}
              isLoading={submitting}
            >
              {submitting ? 'Signing in…' : 'Sign in'}
            </Button>

            <div className="relative my-1">
              <div className="border-t border-secondary" />
              <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 bg-primary px-3 text-xs uppercase tracking-wide text-tertiary">
                Or
              </span>
            </div>

            <Button
              type="button"
              size="lg"
              color="secondary"
              className="w-full"
              onClick={onGoogleClick}
              isDisabled={submitting || googleSubmitting}
              isLoading={googleSubmitting}
            >
              <svg viewBox="0 0 24 24" className="size-5" data-icon>
                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.99.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
              </svg>
              {googleSubmitting ? 'Opening Google…' : 'Continue with Google'}
            </Button>

            {!isGoogleConfigured() && (
              <p className="text-center text-xs text-tertiary">
                Google sign-in needs setup — see README.
              </p>
            )}
          </form>
        </div>

        {/* Footer */}
        <p className="mt-6 text-center text-sm text-tertiary">
          Don't have an account?{' '}
          <Link to="/signup" className="font-semibold text-brand-secondary hover:text-brand-secondary_hover">
            Start a free trial →
          </Link>
        </p>
      </div>
    </div>
  );
}

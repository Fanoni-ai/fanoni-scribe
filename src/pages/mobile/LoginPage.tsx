import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../lib/auth-context';
import { auth, ApiError } from '../../lib/api';
import { isGoogleConfigured, preloadGoogleSignIn, signInWithGoogle } from '../../lib/google-oauth';
import { AuthSplit } from '../../components/AuthSplit';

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

  const canSubmit = email.length > 0 && password.length > 0 && !submitting;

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

  // PR 1c — Google sign-in. Reuses the same signInWithGoogle() helper
  // as Signup. The backend route returns 404 when no Scribe account
  // exists for the Google email — we redirect to /signup so the user
  // can create a clinic instead of getting a generic error.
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
    <AuthSplit>
    <div className="mobile-shell">
      <div className="login">
        <div className="login__hero">
          <h1 className="login__title">
            be present.<br />
            <em>we'll write.</em>
          </h1>
          <p className="login__subtitle">Sign in to start a visit.</p>
        </div>

        <button
          type="button"
          className="auth-sso-button"
          onClick={onGoogleClick}
          disabled={googleSubmitting}
          style={{ marginBottom: 'var(--s-3)' }}
        >
          <span className="auth-sso-logo auth-sso-logo--google">G</span>
          <span>{googleSubmitting ? 'Opening Google…' : 'Continue with Google'}</span>
        </button>
        {!isGoogleConfigured() && (
          <p style={{
            textAlign: 'center', margin: '4px 0 var(--s-3)',
            fontSize: 'var(--t-small)', color: 'var(--fg-3)',
          }}>
            Google sign-in needs setup — see README.
          </p>
        )}

        <div className="auth-divider" style={{ margin: '16px 0' }}>
          <span /><span className="auth-divider-text">OR USE EMAIL</span><span />
        </div>

        <form className="login__form" onSubmit={onSubmit} noValidate>
          <div className="field">
            <label className="field__label" htmlFor="email">Work email</label>
            <input
              id="email"
              className="input"
              type="email"
              autoComplete="email"
              inputMode="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>

          <div className="field">
            <label className="field__label" htmlFor="password">Password</label>
            <input
              id="password"
              className="input"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>

          {error && (
            <div role="alert" style={{
              padding: 'var(--s-3)',
              borderRadius: 'var(--r-2)',
              background: 'var(--err-soft)',
              color: 'var(--err)',
              fontSize: 'var(--t-small)',
            }}>{error}</div>
          )}

          <button
            type="submit"
            className="btn btn--primary btn--block"
            disabled={!canSubmit}
            style={{ marginTop: 'var(--s-4)' }}
          >
            {submitting ? 'Signing in…' : 'Sign in'}
          </button>

          <Link
            to={`/forgot-password${email ? `?email=${encodeURIComponent(email)}` : ''}`}
            style={{ alignSelf: 'center', marginTop: 'var(--s-3)', fontSize: 'var(--t-small)', color: 'var(--blue-600)' }}
          >
            Forgot password
          </Link>

          <p style={{
            alignSelf: 'center', marginTop: 'var(--s-2)',
            fontSize: 'var(--t-small)', color: 'var(--fg-3)',
          }}>
            Don't have an account?{' '}
            <Link to="/signup" style={{ color: 'var(--blue-600)', fontWeight: 500 }}>
              Start a free trial →
            </Link>
          </p>
        </form>
      </div>
    </div>
    </AuthSplit>
  );
}

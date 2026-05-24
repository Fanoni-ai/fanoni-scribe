import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../lib/auth-context';
import { ApiError } from '../../lib/api';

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
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (user) navigate(destAfterLogin(), { replace: true });
  }, [user, navigate]);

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

  return (
    <div className="mobile-shell">
      <div className="login">
        <div className="login__hero">
          <h1 className="login__title">
            be present.<br />
            <em>we'll write.</em>
          </h1>
          <p className="login__subtitle">Sign in to start a visit.</p>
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

          <a
            href="#"
            onClick={(e) => { e.preventDefault(); }}
            style={{ alignSelf: 'center', marginTop: 'var(--s-3)', fontSize: 'var(--t-small)' }}
          >
            Forgot password
          </a>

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
  );
}

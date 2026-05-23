import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../lib/auth-context';
import { ApiError } from '../../lib/api';
import { Icon } from '../../components/Icon';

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

  // Tier 4 gap #01 — visible SSO entry point. The backend SSO flow
  // (POST /api/auth/sso/ehr) is initiated FROM the EHR; this button
  // is a no-op redirect for clinicians who landed on /login directly
  // and want to go open the EHR first. The URL is build-time config
  // via VITE_EHR_LOGIN_URL — clinics on Fanoni EHR set it; everyone
  // else gets a plain email/password page (button is hidden).
  const ehrLoginUrl = (import.meta as unknown as { env?: { VITE_EHR_LOGIN_URL?: string } }).env?.VITE_EHR_LOGIN_URL ?? '';
  const ehrHost = ehrLoginUrl ? (() => { try { return new URL(ehrLoginUrl).host; } catch { return ''; } })() : '';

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

        {ehrLoginUrl && (
          <>
            <a
              className="login__sso"
              href={ehrLoginUrl}
              aria-label="Continue with Fanoni EHR"
            >
              <span className="login__sso-logo">F</span>
              <span className="login__sso-text">
                <span className="login__sso-title">Continue with Fanoni EHR</span>
                {ehrHost && <span className="login__sso-host">{ehrHost}</span>}
              </span>
              <span className="login__sso-chev" aria-hidden>›</span>
            </a>
            <div className="login__sso-rec">● RECOMMENDED · USES YOUR EHR SESSION</div>
            <div className="login__divider">
              <span className="login__divider-line" />
              <span className="login__divider-text">OR USE EMAIL</span>
              <span className="login__divider-line" />
            </div>
          </>
        )}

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
            onClick={(e) => { e.preventDefault(); alert('Password reset via SMTP lands later. Ask your admin to reset it from Settings → Team for now.'); }}
            style={{ alignSelf: 'center', marginTop: 'var(--s-3)', fontSize: 'var(--t-small)' }}
          >
            Forgot password
          </a>
        </form>

        <div className="login__audit-note">
          <Icon.Lock style={{ width: 13, height: 13, color: 'var(--fg-3)', flexShrink: 0, marginTop: 2 }} />
          <span>Sign-in events are written to your organization's audit log. By continuing you accept the BAA.</span>
        </div>
      </div>
    </div>
  );
}

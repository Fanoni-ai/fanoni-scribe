/* ForgotPasswordPage — request a password reset email.
 *
 * PR 1b. Lands at /forgot-password. Submit sends the email; the screen
 * replaces inline with the "Check your inbox" state (no redirect, no
 * modal — feels instant). Phrasing is enumeration-safe: we always say
 * "if X is on Fanoni Scribe" even when we know the email isn't.
 *
 * See docs/AUTH_AND_ONBOARDING_PLAN.md §6 + 11.5 screen 7 spec.
 */
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { auth, ApiError } from '../../lib/api';

export function ForgotPasswordPage() {
  // If the user came from /login with an email already typed, pre-fill it.
  const [params] = useSearchParams();
  const [email, setEmail] = useState(params.get('email') ?? '');
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const emailLooksValid = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim());
  const canSubmit = emailLooksValid && !submitting;

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    setSubmitting(true);
    setError(null);
    try {
      await auth.forgotPassword(email.trim().toLowerCase());
      setSent(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not send reset link. Try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="auth-shell">
      <div className="auth-card">
        <div className="auth-brand">
          <span className="auth-brand-mark">F</span>
          <span className="auth-brand-name">Fanoni Scribe</span>
        </div>

        {!sent ? (
          <>
            <Link to="/login" className="auth-back-link">← Back to sign in</Link>
            <h1 className="auth-headline">Forgot your password?</h1>
            <p className="auth-subhead">
              No problem. Enter the email you signed up with and we'll send
              a reset link.
            </p>

            <form className="auth-form" onSubmit={onSubmit} noValidate>
              <div className="auth-field">
                <label htmlFor="forgot-email">Work email</label>
                <input
                  id="forgot-email"
                  className="input"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  required
                  autoFocus
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="jane@mercyhealth.com"
                />
              </div>

              {error && <div role="alert" className="auth-error">{error}</div>}

              <button
                type="submit"
                className="btn btn-primary btn-lg auth-submit"
                disabled={!canSubmit}
              >
                {submitting ? 'Sending reset link…' : 'Send reset link'}
              </button>
            </form>
          </>
        ) : (
          <>
            <h1 className="auth-headline">✓ Check your inbox.</h1>
            <p className="auth-subhead">
              If <strong>{email}</strong> is on Fanoni Scribe, we sent a
              reset link. It expires in 30 minutes.
            </p>

            <div style={{
              marginTop: 'var(--s-3)',
              padding: 'var(--s-3)',
              background: 'var(--surface-2)',
              borderRadius: 'var(--r-2)',
              fontSize: 13,
              color: 'var(--fg-2)',
              lineHeight: 1.6,
            }}>
              <strong>Didn't get it?</strong>
              <ul style={{ margin: '6px 0 0 18px', padding: 0 }}>
                <li>Check spam — sender is <code className="t-mono">noreply@scribe.fanoni.ai</code></li>
                <li>Wait 60 seconds and try again</li>
                <li>Check the email is the one you signed up with</li>
              </ul>
            </div>

            <p className="auth-footer-link" style={{ marginTop: 'var(--s-4)' }}>
              <Link to="/login">← Back to sign in</Link>
            </p>
          </>
        )}
      </div>
    </div>
  );
}

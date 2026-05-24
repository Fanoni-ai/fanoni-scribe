/* ResetPasswordPage — set a new password from an emailed link.
 *
 * PR 1b. Lands at /reset-password?token=… (the link the user clicked
 * in the forgot-password email). On success: auto-signed in, routes to
 * /web with a success toast.
 *
 * If the token is missing or invalid, the screen replaces inline with
 * an "expired link" state that points back at /forgot-password.
 *
 * See docs/AUTH_AND_ONBOARDING_PLAN.md §6 + 11.5 screen 8 spec.
 */
import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { auth, ApiError } from '../../lib/api';
import { useAuth } from '../../lib/auth-context';

export function ResetPasswordPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const { user } = useAuth();

  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // If they're already signed in (rare but possible — they kept a tab
  // open), don't render the form; just route home.
  useEffect(() => {
    if (user) navigate('/web', { replace: true });
  }, [user, navigate]);

  if (!token) {
    return <InvalidLink reason="missing" />;
  }

  // Simple strength scoring for the meter — NIST guidance is "longer >
  // complex," but a tiny mix bonus keeps the meter useful at the lower end.
  const len = password.length;
  const hasUpper  = /[A-Z]/.test(password);
  const hasLower  = /[a-z]/.test(password);
  const hasDigit  = /\d/.test(password);
  const hasSymbol = /[^A-Za-z0-9]/.test(password);
  const strengthScore = Math.min(5,
    (len >= 12 ? 2 : len >= 8 ? 1 : 0)
    + (len >= 16 ? 1 : 0)
    + (hasUpper && hasLower ? 1 : 0)
    + (hasDigit ? 0.5 : 0) + (hasSymbol ? 0.5 : 0)
  );
  const strengthLabel =
    len === 0 ? '' :
    len < 12 ? 'Too short — needs 12+ characters' :
    strengthScore >= 4 ? 'Strong' :
    strengthScore >= 3 ? 'Good' :
    'OK — consider adding a number or symbol';
  const strengthColor =
    len === 0 ? 'var(--fg-4)' :
    len < 12 ? 'var(--danger)' :
    strengthScore >= 4 ? 'var(--success)' :
    strengthScore >= 3 ? 'var(--blue-600)' :
    'var(--warning)';

  const canSubmit = len >= 12 && !submitting;

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    setSubmitting(true);
    setError(null);
    try {
      await auth.resetPassword(token, password);
      // resetPassword sets the session via the auth API — but
      // AuthContext doesn't have a setUser exposed. Force a hard
      // navigation to /web, where tryRestore + useAuth pick up the
      // fresh session from the refresh cookie + access token.
      window.location.assign('/web?password=reset');
    } catch (err) {
      setSubmitting(false);
      if (err instanceof ApiError && err.code === 'invalid-token') {
        // Replace the form with the InvalidLink state.
        setError('__INVALID__');
      } else {
        setError(err instanceof ApiError ? err.message : 'Could not update your password. Try again.');
      }
    }
  }

  if (error === '__INVALID__') return <InvalidLink reason="expired" />;

  return (
    <div className="auth-shell">
      <div className="auth-card">
        <div className="auth-brand">
          <span className="auth-brand-mark">F</span>
          <span className="auth-brand-name">Fanoni Scribe</span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--success)', fontSize: 13, marginBottom: 4 }}>
          <span>✓</span> <span>Reset link valid.</span>
        </div>
        <h1 className="auth-headline">Set a new password.</h1>

        <form className="auth-form" onSubmit={onSubmit} noValidate>
          <div className="auth-field">
            <div className="auth-field-row">
              <label htmlFor="reset-pw">New password</label>
              <button
                type="button"
                className="auth-show-toggle"
                onClick={() => setShowPw((v) => !v)}
                aria-label={showPw ? 'Hide password' : 'Show password'}
              >
                {showPw ? 'hide' : 'show'}
              </button>
            </div>
            <input
              id="reset-pw"
              className="input"
              type={showPw ? 'text' : 'password'}
              autoComplete="new-password"
              required
              minLength={12}
              autoFocus
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <p className="auth-field-hint">Min 12 characters · mix of letter case + digit</p>
            {len > 0 && (
              <div style={{ marginTop: 6 }}>
                <div style={{ display: 'flex', gap: 3 }}>
                  {[1,2,3,4,5].map((i) => (
                    <span
                      key={i}
                      style={{
                        flex: 1, height: 4, borderRadius: 2,
                        background: i <= strengthScore ? strengthColor : 'var(--surface-3)',
                        transition: 'background var(--dur, 200ms) ease',
                      }}
                    />
                  ))}
                </div>
                <p style={{ fontSize: 11, color: strengthColor, marginTop: 4 }}>
                  Strength: {strengthLabel}
                </p>
              </div>
            )}
          </div>

          {error && error !== '__INVALID__' && (
            <div role="alert" className="auth-error">{error}</div>
          )}

          <button
            type="submit"
            className="btn btn-primary btn-lg auth-submit"
            disabled={!canSubmit}
          >
            {submitting ? 'Updating…' : 'Update password'}
          </button>

          <p className="auth-footer-link">
            <Link to="/login">← Back to sign in</Link>
          </p>
        </form>
      </div>
    </div>
  );
}

function InvalidLink({ reason }: { reason: 'missing' | 'expired' }) {
  return (
    <div className="auth-shell">
      <div className="auth-card">
        <div className="auth-brand">
          <span className="auth-brand-mark">F</span>
          <span className="auth-brand-name">Fanoni Scribe</span>
        </div>
        <h1 className="auth-headline">
          {reason === 'missing' ? 'Reset link missing.' : 'Reset link expired.'}
        </h1>
        <p className="auth-subhead">
          {reason === 'missing'
            ? 'This URL is missing a reset token. Make sure you opened the link from your email.'
            : 'This reset link is no longer valid. Request a new one and try again — links expire after 30 minutes.'}
        </p>
        <Link to="/forgot-password" className="btn btn-primary btn-lg auth-submit"
              style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
          Send a new reset link →
        </Link>
        <p className="auth-footer-link">
          <Link to="/login">← Back to sign in</Link>
        </p>
      </div>
    </div>
  );
}

/* AcceptInvitePage — invitee redeems an emailed invite link.
 *
 * PR 1b. Lands at /accept-invite?token=… (from the team-invite email).
 * Previews who invited them + which clinic + what role, then accepts
 * via password OR Google. Email field is locked — they were invited at
 * a specific email and we won't let them change it during accept.
 *
 * See docs/AUTH_AND_ONBOARDING_PLAN.md §7 + 11.5 screen 9 spec.
 */
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { auth, ApiError } from '../../lib/api';
import { useAuth } from '../../lib/auth-context';
import { isGoogleConfigured, signInWithGoogle } from '../../lib/google-oauth';

interface InvitePreview {
  clinic:  { id: string; name: string };
  invitee: { email: string; name: string; role: string };
  inviter: { name: string; email: string };
  expiresAt: string;
}

export function AcceptInvitePage() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const { user } = useAuth();

  const [preview, setPreview] = useState<InvitePreview | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(true);

  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // If they're already signed in (different email maybe), don't preview
  // the invite — show a "you're already signed in" hand-off.
  useEffect(() => {
    if (user) {
      // Don't auto-redirect — show them a message so they can sign out
      // and accept as the right user.
      return;
    }
  }, [user]);

  useEffect(() => {
    if (!token) {
      setPreviewError('This URL is missing an invite token. Open the link from your email instead.');
      setPreviewLoading(false);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const p = await auth.previewInvite(token);
        if (!cancelled) {
          setPreview(p);
          setPreviewLoading(false);
        }
      } catch (err) {
        if (!cancelled) {
          setPreviewError(err instanceof ApiError ? err.message : 'Could not load this invitation.');
          setPreviewLoading(false);
        }
      }
    })();
    return () => { cancelled = true; };
  }, [token]);

  async function onPasswordSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (password.length < 12 || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await auth.acceptInvite({ token, password });
      // Hard nav so AuthContext re-restores from the fresh session.
      window.location.assign('/web?welcome=invite');
    } catch (err) {
      setSubmitting(false);
      setError(err instanceof ApiError ? err.message : 'Could not accept the invitation. Try again.');
    }
  }

  async function onGoogleClick() {
    setError(null);
    if (!isGoogleConfigured()) {
      setError('Google sign-in is not configured. Set a password below instead.');
      return;
    }
    setGoogleSubmitting(true);
    try {
      const googleIdToken = await signInWithGoogle();
      await auth.acceptInvite({ token, googleIdToken });
      window.location.assign('/web?welcome=invite');
    } catch (err) {
      setGoogleSubmitting(false);
      setError(err instanceof ApiError ? err.message : (err as Error).message ?? 'Google sign-in failed.');
    }
  }

  // Loading state
  if (previewLoading) {
    return (
      <div className="auth-shell">
        <div className="auth-card">
          <div className="auth-brand">
            <span className="auth-brand-mark">F</span>
            <span className="auth-brand-name">Fanoni Scribe</span>
          </div>
          <p style={{ fontSize: 14, color: 'var(--fg-3)' }}>Loading invitation…</p>
        </div>
      </div>
    );
  }

  // Bad token state
  if (previewError || !preview) {
    return (
      <div className="auth-shell">
        <div className="auth-card">
          <div className="auth-brand">
            <span className="auth-brand-mark">F</span>
            <span className="auth-brand-name">Fanoni Scribe</span>
          </div>
          <h1 className="auth-headline">Invitation problem.</h1>
          <p className="auth-subhead">{previewError ?? 'This invitation could not be loaded.'}</p>
          <p className="auth-footer-link" style={{ marginTop: 'var(--s-4)' }}>
            Already have an account? <Link to="/login">Sign in →</Link>
          </p>
        </div>
      </div>
    );
  }

  // Already signed in as a different user — hand-off state.
  if (user && user.email !== preview.invitee.email) {
    return (
      <div className="auth-shell">
        <div className="auth-card">
          <div className="auth-brand">
            <span className="auth-brand-mark">F</span>
            <span className="auth-brand-name">Fanoni Scribe</span>
          </div>
          <h1 className="auth-headline">You're signed in as someone else.</h1>
          <p className="auth-subhead">
            This invitation is for <strong>{preview.invitee.email}</strong>, but you're
            currently signed in as <strong>{user.email}</strong>. Sign out and re-open
            the invite link.
          </p>
          <Link to="/login" className="btn btn-primary btn-lg auth-submit"
                style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
            Sign out
          </Link>
        </div>
      </div>
    );
  }

  // Happy path — show the accept form.
  return (
    <div className="auth-shell">
      <div className="auth-card">
        <div className="auth-brand">
          <span className="auth-brand-mark">F</span>
          <span className="auth-brand-name">Fanoni Scribe</span>
        </div>

        <h1 className="auth-headline" style={{ fontSize: 24 }}>
          You're invited to {preview.clinic.name}.
        </h1>
        <p className="auth-subhead">
          <strong>{preview.inviter.name}</strong> ({preview.inviter.email}) invited
          you to join {preview.clinic.name} on Fanoni Scribe as a{' '}
          <span style={{
            display: 'inline-block', padding: '2px 8px', borderRadius: 999,
            background: 'var(--blue-50)', color: 'var(--blue-700)',
            fontSize: 12, fontWeight: 500,
          }}>{preview.invitee.role}</span>.
        </p>

        <button
          type="button"
          className="auth-sso-button"
          onClick={onGoogleClick}
          disabled={googleSubmitting || submitting}
        >
          <span className="auth-sso-logo auth-sso-logo--google">G</span>
          <span>{googleSubmitting ? 'Opening Google…' : 'Continue with Google'}</span>
        </button>
        {!isGoogleConfigured() && (
          <p className="auth-field-hint" style={{ textAlign: 'center', marginTop: 4 }}>
            Google sign-in isn't set up yet — set a password instead.
          </p>
        )}

        <div className="auth-divider">
          <span /><span className="auth-divider-text">OR SET A PASSWORD</span><span />
        </div>

        <form className="auth-form" onSubmit={onPasswordSubmit} noValidate>
          <div className="auth-field">
            <label htmlFor="invite-email">Email</label>
            <input
              id="invite-email"
              className="input"
              type="email"
              value={preview.invitee.email}
              readOnly
              aria-readonly
              style={{ background: 'var(--surface-2)', color: 'var(--fg-3)' }}
            />
            <p className="auth-field-hint">
              You were invited at this email — it can't be changed here.
            </p>
          </div>

          <div className="auth-field">
            <div className="auth-field-row">
              <label htmlFor="invite-pw">Password</label>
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
              id="invite-pw"
              className="input"
              type={showPw ? 'text' : 'password'}
              autoComplete="new-password"
              required
              minLength={12}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <p className="auth-field-hint">Min 12 characters · mix of letter case + digit</p>
          </div>

          {error && <div role="alert" className="auth-error">{error}</div>}

          <button
            type="submit"
            className="btn btn-primary btn-lg auth-submit"
            disabled={password.length < 12 || submitting || googleSubmitting}
          >
            {submitting ? 'Joining…' : 'Accept invitation'}
          </button>
        </form>
      </div>
    </div>
  );
}

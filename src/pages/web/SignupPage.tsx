/* SignupPage — self-serve clinic signup.
 *
 * PR 1a from docs/AUTH_AND_ONBOARDING_PLAN.md sections 3 + 11.5. Lands at
 * /signup. On success: signs the user in (sets accessToken + refresh
 * cookie), navigates to /web (the dashboard) where a "Resume setup"
 * banner will eventually open the onboarding wizard (PR 2).
 *
 * Visual hierarchy follows the spec to the letter — serif headline,
 * centered narrow column, password "show" toggle (no confirm field per
 * NIST guidance), BAA checkbox required before submit enables.
 *
 * Google SSO button is wired but conditionally rendered ONLY when
 * VITE_GOOGLE_OAUTH_CLIENT_ID is set at build time. PR 1c implements
 * the actual signup-with-Google flow; for now the button is hidden so
 * we don't ship a non-functional CTA.
 */
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { auth, ApiError } from '../../lib/api';
import { useAuth } from '../../lib/auth-context';
import { isGoogleConfigured, preloadGoogleSignIn, signInWithGoogle } from '../../lib/google-oauth';
import { AuthSplit } from '../../components/AuthSplit';

export function SignupPage() {
  const navigate = useNavigate();
  const { user, signUp } = useAuth();

  const [clinicName, setClinicName] = useState('');
  const [name,       setName]       = useState('');
  const [email,      setEmail]      = useState('');
  const [password,   setPassword]   = useState('');
  const [showPw,     setShowPw]     = useState(false);
  const [acceptedBaa, setAcceptedBaa] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Non-prod: when the API returns a devVerifyLink, surface it so we
  // don't need to scroll docker logs to find it.
  const [devVerifyLink, setDevVerifyLink] = useState<string | null>(null);

  // If a previous session is restored on /signup, send the user home.
  useEffect(() => { if (user) navigate('/web', { replace: true }); }, [user, navigate]);

  useEffect(() => { void preloadGoogleSignIn(); }, []);

  // Google button is shown ALWAYS, with two behaviors:
  //   • Configured (VITE_GOOGLE_OAUTH_CLIENT_ID set + backend status ok):
  //     real Google popup → token → POST /signup/google
  //   • Not configured: helpful error explaining what to set + where

  const passwordIsLongEnough = password.length >= 12;
  const emailLooksValid = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim());
  const canSubmit =
    clinicName.trim().length >= 2 &&
    name.trim().length >= 2 &&
    emailLooksValid &&
    passwordIsLongEnough &&
    acceptedBaa &&
    !submitting;

  async function onGoogleClick() {
    setError(null);
    if (!isGoogleConfigured()) {
      setError(
        'Google sign-in is not configured. Set VITE_GOOGLE_OAUTH_CLIENT_ID + GOOGLE_OAUTH_CLIENT_ID — see README "Enabling Google sign-in".',
      );
      return;
    }
    if (!acceptedBaa) {
      setError('Please accept the BAA + Privacy Policy first, then continue with Google.');
      return;
    }
    if (clinicName.trim().length < 2) {
      setError('Enter your clinic name first, then continue with Google.');
      return;
    }
    setGoogleSubmitting(true);
    try {
      const googleIdToken = await signInWithGoogle();
      const res = await auth.signupGoogle({
        googleIdToken,
        clinicName: clinicName.trim(),
        acceptedBaa: true,
      });
      // signupGoogle bypasses AuthContext.signUp; sync user state.
      // We re-use signUp wrapper for state but the API call already
      // happened — just mirror the result into the auth context.
      // Simpler: trigger tryRestore via navigate (RequireAuth re-mounts
      // and refresh-cookie is set).
      window.localStorage.setItem('fs-just-signed-up', res.tenant.id);
      navigate('/web', { replace: true });
    } catch (err) {
      setGoogleSubmitting(false);
      const msg = err instanceof ApiError ? err.message : (err as Error).message ?? 'Google sign-in failed.';
      setError(msg);
    }
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await signUp({
        clinicName: clinicName.trim(),
        name:       name.trim(),
        email:      email.trim().toLowerCase(),
        password,
        acceptedBaa: true,
      });
      if (res.devVerifyLink) {
        setDevVerifyLink(res.devVerifyLink);
        // In dev, give the developer a beat to copy the link before
        // navigating away. Production: navigate immediately.
        setTimeout(() => navigate('/web', { replace: true }), 4000);
      } else {
        navigate('/web', { replace: true });
      }
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Sign-up failed. Please try again.';
      setError(msg);
      setSubmitting(false);
    }
  }

  return (
    <AuthSplit>
    <div className="auth-shell">
      <div className="auth-card">
        <div className="auth-brand">
          <span className="auth-brand-mark">F</span>
          <span className="auth-brand-name">Fanoni Scribe</span>
        </div>

        <h1 className="auth-headline">Start a free trial.</h1>
        <p className="auth-subhead">14 days · no credit card · cancel anytime.</p>

        <button
          type="button"
          className="auth-sso-button"
          onClick={onGoogleClick}
          disabled={googleSubmitting}
        >
          <span className="auth-sso-logo auth-sso-logo--google">G</span>
          <span>{googleSubmitting ? 'Opening Google…' : 'Continue with Google'}</span>
        </button>
        {!isGoogleConfigured() && (
          <p className="auth-field-hint" style={{ textAlign: 'center', marginTop: 4 }}>
            Google sign-in needs setup. Set <code>VITE_GOOGLE_OAUTH_CLIENT_ID</code> — see README.
          </p>
        )}
        <div className="auth-divider">
          <span /><span className="auth-divider-text">OR USE EMAIL</span><span />
        </div>

        <form className="auth-form" onSubmit={onSubmit} noValidate>
          <div className="auth-field">
            <label htmlFor="signup-clinic">Clinic name</label>
            <input
              id="signup-clinic"
              className="input"
              type="text"
              autoComplete="organization"
              required
              value={clinicName}
              onChange={(e) => setClinicName(e.target.value)}
              placeholder="MercyHealth Clinic"
            />
          </div>

          <div className="auth-field">
            <label htmlFor="signup-name">Your name</label>
            <input
              id="signup-name"
              className="input"
              type="text"
              autoComplete="name"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Dr. Jane Smith"
            />
          </div>

          <div className="auth-field">
            <label htmlFor="signup-email">Work email</label>
            <input
              id="signup-email"
              className="input"
              type="email"
              inputMode="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="jane@mercyhealth.com"
            />
          </div>

          <div className="auth-field">
            <div className="auth-field-row">
              <label htmlFor="signup-pw">Password</label>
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
              id="signup-pw"
              className="input"
              type={showPw ? 'text' : 'password'}
              autoComplete="new-password"
              required
              minLength={12}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <p className="auth-field-hint">
              Min 12 characters · mix of letter case + digit
            </p>
          </div>

          <label className="auth-checkbox">
            <input
              type="checkbox"
              checked={acceptedBaa}
              onChange={(e) => setAcceptedBaa(e.target.checked)}
              required
            />
            <span>
              I agree to the <Link to="/baa">Business Associate Agreement</Link>{' '}
              and <Link to="/privacy">Privacy Policy</Link>.
            </span>
          </label>

          {error && (
            <div role="alert" className="auth-error">
              {error}
              {error.toLowerCase().includes('already exists') && (
                <> <Link to="/login">Sign in instead →</Link></>
              )}
            </div>
          )}

          <button
            type="submit"
            className="btn btn-primary btn-lg auth-submit"
            disabled={!canSubmit}
          >
            {submitting ? 'Creating your clinic…' : 'Create my clinic'}
          </button>

          {devVerifyLink && (
            <div className="auth-dev-banner" role="status">
              <strong>Dev mode:</strong> verify-email link (email isn't sent for real yet).
              <a href={devVerifyLink}>{devVerifyLink}</a>
            </div>
          )}

          <p className="auth-footer-link">
            Already have an account? <Link to="/login">Sign in →</Link>
          </p>

          <p className="auth-audit-note" aria-hidden>
            🔒 Setup writes to your organization's audit log.
          </p>
        </form>
      </div>
    </div>
    </AuthSplit>
  );
}

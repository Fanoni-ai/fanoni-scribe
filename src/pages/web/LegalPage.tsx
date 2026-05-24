/* Placeholder Legal pages for /baa and /privacy.
 *
 * Real documents land before the first paid customer; for trial-only +
 * pre-launch use, this placeholder satisfies the SignupPage's
 * "I agree to the BAA and Privacy Policy" links without pretending we
 * have something we don't. The honest stub is: "Contact us — current
 * documents available on request."
 *
 * When the real BAA + Privacy Policy lands, swap this for two real
 * Markdown-rendered pages (or a single LegalPage that loads from
 * docs/legal/*.md).
 */
import { Link } from 'react-router-dom';

interface Props {
  doc: 'baa' | 'privacy';
}

export function LegalPage({ doc }: Props) {
  const title = doc === 'baa'
    ? 'Business Associate Agreement (BAA)'
    : 'Privacy Policy';

  return (
    <div className="auth-shell">
      <div className="auth-card" style={{ maxWidth: 560 }}>
        <div className="auth-brand">
          <span className="auth-brand-mark">F</span>
          <span className="auth-brand-name">Fanoni Scribe</span>
        </div>

        <h1 className="auth-headline" style={{ fontSize: 24 }}>{title}</h1>

        <p style={{ fontSize: 14, color: 'var(--fg-2)', lineHeight: 1.6, marginTop: 16 }}>
          We're finalizing the production version of this document with our
          legal team. For the current draft text (or to discuss a custom
          {' '}{doc === 'baa' ? 'BAA' : 'Privacy Policy'} for your clinic),
          email <a href="mailto:hello@fanoni.ai" style={{ color: 'var(--blue-600)' }}>hello@fanoni.ai</a>.
        </p>

        <p style={{ fontSize: 13, color: 'var(--fg-3)', lineHeight: 1.6, marginTop: 12 }}>
          During the trial period, your data is processed under our
          standard data-handling commitments documented in the
          {' '}<a href="https://github.com/Fanoni-ai/fanoni-scribe/blob/main/docs/PRODUCTION_PLAN.md" style={{ color: 'var(--blue-600)' }}>PRODUCTION_PLAN</a> security section.
          A signed BAA is required before processing real PHI in production.
        </p>

        <p style={{ marginTop: 24, fontSize: 13 }}>
          <Link to="/signup" style={{ color: 'var(--blue-600)' }}>← Back to signup</Link>
        </p>
      </div>
    </div>
  );
}

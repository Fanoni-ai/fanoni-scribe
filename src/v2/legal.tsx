/* Legal pages (/baa, /privacy) in the V2 design language — Figma node
 * 13060:2703 ("Fanoni — Legal · Privacy"). Content stays the honest
 * placeholder the old LegalPage shipped: real documents land before the
 * first paid customer; meanwhile the stub points at hello@fanoni.ai
 * rather than pretending a finished policy exists. */

export function LegalDoc({ doc, go }: { doc: 'baa' | 'privacy'; go: (r: string) => void }) {
  const title = doc === 'baa' ? 'Business Associate Agreement (BAA)' : 'Privacy Policy';
  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg)' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 32px', height: 64, background: 'var(--surface)', borderBottom: '1px solid var(--line)' }}>
        <span style={{ fontWeight: 700, fontSize: 19, letterSpacing: '-0.01em' }}>Fanoni</span>
        <a onClick={() => go('landing')} style={{ fontSize: 13, fontWeight: 700, color: 'var(--o-700)', cursor: 'pointer' }}>Back to fanoni.ai</a>
      </div>
      <div className="card" style={{ maxWidth: 760, margin: '40px auto', padding: '40px 48px' }}>
        <div className="label-eyebrow">LEGAL</div>
        <h1 style={{ fontSize: 28, fontWeight: 700, marginTop: 8, letterSpacing: '-0.02em' }}>{title}</h1>
        <p style={{ fontSize: 13, color: 'var(--muted)', marginTop: 6 }}>Draft · applies to scribe.fanoni.ai</p>
        <div style={{ height: 1, background: 'var(--line)', margin: '20px 0' }} />
        <p style={{ fontSize: 14.5, color: 'var(--ink-2)', lineHeight: 1.65 }}>
          We&rsquo;re finalizing the production version of this document with our legal team.
          For the current draft text (or to discuss a custom {doc === 'baa' ? 'BAA' : 'Privacy Policy'} for
          your clinic), email <a href="mailto:hello@fanoni.ai" style={{ color: 'var(--o-700)', fontWeight: 600 }}>hello@fanoni.ai</a>.
        </p>
        <p style={{ fontSize: 13.5, color: 'var(--muted)', lineHeight: 1.65, marginTop: 14 }}>
          During the trial period, your data is processed under our standard data-handling
          commitments. A signed BAA is required before processing real PHI in production.
        </p>
        <p style={{ marginTop: 24 }}>
          <a onClick={() => go('signup')} style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--o-700)', cursor: 'pointer' }}>&larr; Back to signup</a>
        </p>
      </div>
    </div>
  );
}

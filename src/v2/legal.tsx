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
        {doc === 'privacy' ? (
          <>
            <p style={{ fontSize: 13, color: 'var(--muted)', marginTop: 6 }}>Effective June 1, 2026 · Version 2.1 · Applies to scribe.fanoni.ai</p>
            <div style={{ height: 1, background: 'var(--line)', margin: '20px 0' }} />
            <h2 style={{ fontSize: 16, fontWeight: 600, color: 'var(--ink)', margin: 0 }}>What we collect</h2>
            <p style={{ fontSize: 14, color: 'var(--muted)', lineHeight: '22px', marginTop: 8 }}>
              Fanoni processes visit audio, transcripts, and the clinical notes generated from them on behalf of your clinic, which remains the data controller. We also store account details for clinic staff (name, email, role) and audit events for every access to patient data.
            </p>
            <h2 style={{ fontSize: 16, fontWeight: 600, color: 'var(--ink)', margin: '14px 0 0' }}>How visit audio is handled</h2>
            <p style={{ fontSize: 14, color: 'var(--muted)', lineHeight: '22px', marginTop: 8 }}>
              Audio is encrypted in transit and at rest, processed only to produce the visit documentation, and automatically deleted at the end of your clinic&rsquo;s retention window (30 days by default, configurable by the clinic). Signed notes are written to your clinic&rsquo;s chart as FHIR and are never used to train models.
            </p>
            <h2 style={{ fontSize: 16, fontWeight: 600, color: 'var(--ink)', margin: '14px 0 0' }}>Your rights</h2>
            <p style={{ fontSize: 14, color: 'var(--muted)', lineHeight: '22px', marginTop: 8 }}>
              Patients can request access, amendment, or deletion of their information through their clinic. Clinics can export or delete their workspace data at any time. For privacy questions or requests, contact <a href="mailto:privacy@fanoni.ai" style={{ color: 'var(--brand)', fontWeight: 600 }}>privacy@fanoni.ai</a>.
            </p>
            <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginTop: 24, fontSize: 13 }}>
              <a onClick={() => go('privacy')} style={{ fontWeight: 600, color: 'var(--brand)', cursor: 'pointer' }}>Privacy</a>
              <a onClick={() => go('baa')} style={{ fontWeight: 600, color: 'var(--brand)', cursor: 'pointer' }}>BAA</a>
              <span style={{ fontWeight: 600, color: 'var(--brand)' }}>Terms</span>
              <span style={{ color: 'var(--muted)' }}>© 2026 Fanoni Health, Inc.</span>
            </div>
          </>
        ) : (
          <>
            <p style={{ fontSize: 13, color: 'var(--muted)', marginTop: 6 }}>Draft · applies to scribe.fanoni.ai</p>
            <div style={{ height: 1, background: 'var(--line)', margin: '20px 0' }} />
            <p style={{ fontSize: 14.5, color: 'var(--ink-2)', lineHeight: 1.65 }}>
              We&rsquo;re finalizing the production version of this document with our legal team.
              For the current draft text (or to discuss a custom BAA for
              your clinic), email <a href="mailto:hello@fanoni.ai" style={{ color: 'var(--o-700)', fontWeight: 600 }}>hello@fanoni.ai</a>.
            </p>
            <p style={{ fontSize: 13.5, color: 'var(--muted)', lineHeight: 1.65, marginTop: 14 }}>
              During the trial period, your data is processed under our standard data-handling
              commitments. A signed BAA is required before processing real PHI in production.
            </p>
            <p style={{ marginTop: 24 }}>
              <a onClick={() => go('signup')} style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--o-700)', cursor: 'pointer' }}>&larr; Back to signup</a>
            </p>
          </>
        )}
      </div>
    </div>
  );
}

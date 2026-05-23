import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import '../mobile/screens.css';
import { IOSDevice } from '../frames/IosFrame';
import { Recording } from '../mobile/Screens2';

type NavFn = (to: string, ctx?: Record<string, unknown>) => void;

const STAGES = [
  { key: 'recording',  label: 'Recording',      desc: 'Active ambient recording state — ambient waveform, end button.' },
  { key: 'processing', label: 'Processing',      desc: 'Audio sent to model. Indeterminate progress indicator.' },
  { key: 'error',      label: 'Error',           desc: 'Recording failed. Retry and dismiss options.' },
  { key: 'complete',   label: 'Note ready',      desc: 'Draft is ready. Tap to review SOAP note.' },
];

export function RecordingPage() {
  const [theme, setTheme] = useState(() => { try { return localStorage.getItem('fs-theme') || 'light'; } catch { return 'light'; } });
  useEffect(() => { document.body.setAttribute('data-theme', theme); }, [theme]);

  const setT = (k: string) => { setTheme(k); try { localStorage.setItem('fs-theme', k); } catch { /* noop */ } };
  const noop: NavFn = () => { /* recording page is a static showcase */ };

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg)' }}>
      <div style={{ padding: '28px 32px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border)' }}>
        <Link to="/" style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--fg-3)', textDecoration: 'none' }}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><path d="M19 12H5M11 18l-6-6 6-6"/></svg>
          Back to overview
        </Link>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--fg-3)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Recording Explorations</span>
          <div style={{ width: 1, height: 14, background: 'var(--border)', margin: '0 4px' }} />
          <div style={{ display: 'flex', gap: 2, padding: 3, background: 'var(--surface)', borderRadius: 8, border: '1px solid var(--border)' }}>
            {(['light', 'dark'] as const).map(k => (
              <button key={k} onClick={() => setT(k)} style={{
                padding: '4px 10px', borderRadius: 6, border: 'none',
                fontSize: 12, fontFamily: 'inherit',
                background: theme === k ? 'var(--surface-2)' : 'transparent',
                color: theme === k ? 'var(--fg)' : 'var(--fg-3)',
                cursor: 'pointer', textTransform: 'capitalize',
              }}>{k}</button>
            ))}
          </div>
        </div>
      </div>

      <div style={{ padding: '48px 32px 80px' }}>
        <div style={{ maxWidth: 1180, margin: '0 auto' }}>
          <div style={{ marginBottom: 48 }}>
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--fg-3)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 12 }}>04 — Variations</div>
            <h1 style={{ fontSize: 36, fontWeight: 600, letterSpacing: '-0.02em', margin: '0 0 12px' }}>Recording Explorations</h1>
            <p style={{ fontSize: 16, color: 'var(--fg-2)', lineHeight: 1.6, maxWidth: '60ch', margin: 0 }}>
              Four states of the most important screen in the product. The phone lives in a coat pocket during a visit — each treatment balances ambient presence with one-handed usability.
            </p>
          </div>

          <div style={{ display: 'flex', gap: 40, flexWrap: 'wrap', alignItems: 'flex-start' }}>
            {STAGES.map(s => (
              <div key={s.key} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 20 }}>
                <IOSDevice dark={theme === 'dark'} width={280} height={600}>
                  <div style={{ width: '100%', height: '100%' }}>
                    <Recording nav={noop} ctx={{ patientId: 'maria', stage: s.key }} />
                  </div>
                </IOSDevice>
                <div style={{ textAlign: 'center', maxWidth: 280 }}>
                  <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 4 }}>{s.label}</div>
                  <div style={{ fontSize: 12, color: 'var(--fg-3)', lineHeight: 1.5 }}>{s.desc}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

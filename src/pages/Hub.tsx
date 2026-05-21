import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';

const WAVE_DELAYS = [0, 0.1, 0.2, 0.3, 0.15, 0.05, 0.25, 0.35, 0.4, 0.2, 0.1, 0.3, 0.15, 0.25, 0.05, 0.35, 0.1, 0.2];

const PRINCIPLES = [
  {
    n: '01', title: 'Mobile is primary.',
    body: 'The phone is the recorder. Every mobile screen is designed for one-handed use during a visit. Web exists for everything that doesn\'t happen with a patient in the room.',
  },
  {
    n: '02', title: 'One action per screen.',
    body: 'The doctor is mid-visit. There is exactly one obvious next thing on every screen. Nothing else competes for attention.',
  },
  {
    n: '03', title: 'The recording screen lives in a pocket.',
    body: 'Full-bleed ambient state. Giant end-visit target. Nothing accidentally tappable. The phone goes face-down on the desk or into a coat pocket and keeps working.',
  },
  {
    n: '04', title: 'Medical, not sterile.',
    body: 'Soft neutrals, a single navy brand color, a Newsreader italic for warmth on titles. This is not an AWS console. It\'s also not a wellness app.',
  },
  {
    n: '05', title: 'Consent is a feature, not a popup.',
    body: 'The consent screen is patient-facing, full-page, signed. It looks like the legal step it is. Skipping it is friction; that\'s the point.',
  },
];

export function Hub() {
  const [dark, setDark] = useState(() => {
    try { return localStorage.getItem('fs-theme') === 'dark'; } catch { return false; }
  });

  useEffect(() => {
    document.body.setAttribute('data-theme', dark ? 'dark' : 'light');
    try { localStorage.setItem('fs-theme', dark ? 'dark' : 'light'); } catch { /* noop */ }
  }, [dark]);

  const Arrow = () => (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
      <path d="M5 12h14M13 6l6 6-6 6"/>
    </svg>
  );

  return (
    <>
      <style>{`
        .hub-wrap { max-width: 1180px; margin: 0 auto; padding: 88px 32px 120px; }
        .hub-eyebrow { display: inline-flex; align-items: center; gap: 10px; font-family: var(--font-mono); font-size: 12px; color: var(--fg-3); text-transform: uppercase; letter-spacing: 0.08em; }
        .hub-eyebrow::before { content: ''; width: 18px; height: 1px; background: var(--fg-4); }
        .hub-grid { display: grid; grid-template-columns: repeat(12, 1fr); gap: 20px; margin-top: 64px; }
        .hub-tile { grid-column: span 4; display: flex; flex-direction: column; min-height: 280px; padding: 24px; background: var(--surface); border: 1px solid var(--border); border-radius: var(--r-4); text-decoration: none; color: inherit; transition: 180ms ease; position: relative; overflow: hidden; }
        .hub-tile:hover { transform: translateY(-2px); box-shadow: var(--shadow-2); border-color: var(--border-strong); }
        .hub-tile .num { font-family: var(--font-mono); font-size: 11px; color: var(--fg-4); letter-spacing: 0.06em; }
        .hub-tile h3 { margin: 12px 0 6px; font-size: 22px; font-weight: 600; letter-spacing: -0.01em; }
        .hub-tile p { margin: 0; color: var(--fg-2); font-size: 14px; line-height: 1.5; flex: 1; }
        .hub-tile .arrow { align-self: flex-end; width: 36px; height: 36px; border-radius: 50%; background: var(--brand-900); color: var(--on-brand); display: flex; align-items: center; justify-content: center; margin-top: 16px; }
        [data-theme="dark"] .hub-tile .arrow { background: var(--blue-600); }
        .hub-tile.wide { grid-column: span 8; }
        .hub-tile.wave-tile { grid-column: span 4; justify-content: center; align-items: center; }
        .hub-wave { display: flex; align-items: center; gap: 4px; height: 120px; }
        .hub-wave span { display: block; width: 3px; border-radius: 2px; background: var(--brand-700); animation: hpulse 2.4s ease-in-out infinite; }
        [data-theme="dark"] .hub-wave span { background: var(--blue-500); }
        @keyframes hpulse { 0%, 100% { height: 8px; opacity: 0.45; } 50% { height: 60px; opacity: 1; } }
        .principle-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 32px 64px; }
        .principle .num { font-family: var(--font-mono); font-size: 12px; color: var(--fg-4); }
        .principle h4 { margin: 8px 0 6px; font-size: 17px; font-weight: 600; }
        .principle p { margin: 0; color: var(--fg-2); font-size: 14px; line-height: 1.55; }
        .theme-toggle { position: fixed; top: 24px; right: 24px; display: inline-flex; height: 36px; padding: 0 14px; align-items: center; gap: 8px; background: var(--surface); border: 1px solid var(--border); border-radius: var(--r-pill); color: var(--fg-2); font-size: 13px; font-family: inherit; cursor: pointer; box-shadow: var(--shadow-1); }
        .brand-mark { display: inline-flex; align-items: center; gap: 10px; font-weight: 600; font-size: 15px; letter-spacing: -0.01em; }
        .brand-mark .glyph { width: 26px; height: 26px; border-radius: 8px; background: var(--brand-900); color: var(--on-brand); display: flex; align-items: center; justify-content: center; font-family: var(--font-serif); font-style: italic; font-weight: 500; font-size: 16px; }
        [data-theme="dark"] .brand-mark .glyph { background: var(--blue-600); }
        .hub-meta { display: flex; gap: 28px; margin-top: 32px; font-size: 13px; color: var(--fg-3); }
        .hub-meta span strong { color: var(--fg); font-weight: 500; }
      `}</style>

      <button className="theme-toggle" type="button" onClick={() => setDark(d => !d)}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M12 3a9 9 0 109 9c0-.46-.03-.92-.08-1.37A6 6 0 0112 3z"/>
        </svg>
        {dark ? 'Light' : 'Dark'}
      </button>

      <div className="hub-wrap">
        <div className="brand-mark">
          <span className="glyph">F</span>Fanoni Scribe
        </div>

        <div style={{ marginTop: 56 }}>
          <div className="hub-eyebrow">Design Pass · v1 · May 15</div>
          <h1 className="t-display" style={{ margin: '18px 0 16px', maxWidth: '18ch' }}>
            An ambient AI scribe for clinicians who'd rather <em style={{ fontFamily: 'var(--font-serif)', fontWeight: 400, color: 'var(--brand-700)', fontStyle: 'italic' }}>be present</em>.
          </h1>
          <p style={{ fontSize: 19, lineHeight: 1.55, color: 'var(--fg-2)', maxWidth: '64ch', margin: 0 }}>
            Phone in the pocket. Note on the screen. This is a complete design pass for Fanoni Scribe —
            a calm-clinical system covering the mobile capture flow, the desktop review portal,
            and the foundations underneath them both.
          </p>
          <div className="hub-meta">
            <span><strong>4</strong> · Surfaces</span>
            <span><strong>22</strong> · Screens</span>
            <span><strong>iOS + Android</strong> · Both frames</span>
            <span><strong>Light + Dark</strong> · Tweakable</span>
          </div>
        </div>

        <div className="hub-grid">
          {/* Design System — wide tile */}
          <Link to="/design-system" className="hub-tile wide" style={{ background: 'var(--brand-900)', color: 'var(--on-brand)', borderColor: 'var(--brand-900)' }}>
            <span className="num" style={{ color: 'rgba(244,246,251,0.55)' }}>01 — Foundations</span>
            <h3>Design System</h3>
            <p style={{ color: 'rgba(244,246,251,0.7)' }}>Color, type, spacing, and the components that recur across every surface — recording button, waveform, SOAP card, speaker labels, status badges.</p>
            <div className="arrow" style={{ background: 'var(--on-brand)', color: 'var(--brand-900)' }}>
              <Arrow />
            </div>
          </Link>

          {/* Waveform decoration tile */}
          <div className="hub-tile wave-tile">
            <div className="hub-wave">
              {WAVE_DELAYS.map((d, i) => (
                <span key={i} style={{ animationDelay: `${d}s` }} />
              ))}
            </div>
          </div>

          {/* Mobile App */}
          <Link to="/mobile" className="hub-tile">
            <span className="num">02 — Primary</span>
            <h3>Mobile App</h3>
            <p>The full visit flow — auth, worklist, consent, recording (all states), SOAP review, sign &amp; send. Clickable, both iOS and Android frames.</p>
            <div className="arrow"><Arrow /></div>
          </Link>

          {/* Web Portal */}
          <Link to="/web" className="hub-tile">
            <span className="num">03 — Secondary</span>
            <h3>Web Portal</h3>
            <p>Desktop review. Two-panel transcript + SOAP, audio scrub, patient roster, team management, admin, audit log, analytics.</p>
            <div className="arrow"><Arrow /></div>
          </Link>

          {/* Recording Explorations */}
          <Link to="/recording" className="hub-tile">
            <span className="num">04 — Variations</span>
            <h3>Recording Explorations</h3>
            <p>Three takes on the most important screen in the product — different ambient treatments of the in-room recording state.</p>
            <div className="arrow"><Arrow /></div>
          </Link>
        </div>

        <section style={{ marginTop: 96 }}>
          <h2 style={{ fontSize: 32, fontWeight: 600, letterSpacing: '-0.015em', margin: '0 0 32px' }}>
            Five principles for a{' '}
            <em style={{ fontFamily: 'var(--font-serif)', fontWeight: 400, color: 'var(--brand-700)', fontStyle: 'italic' }}>clinical</em> tool.
          </h2>
          <div className="principle-grid">
            {PRINCIPLES.map(p => (
              <div key={p.n} className="principle">
                <div className="num">{p.n}</div>
                <h4>{p.title}</h4>
                <p>{p.body}</p>
              </div>
            ))}
          </div>
        </section>
      </div>
    </>
  );
}

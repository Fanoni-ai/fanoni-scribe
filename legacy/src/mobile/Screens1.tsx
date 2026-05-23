import React, { useState, useEffect } from 'react';
import { Icon } from './icons';
import { PERSONAS, VISITS_RECENT } from './data';

type NavFn = (to: string, ctx?: Record<string, unknown>) => void;

function Tabbar({ nav, active }: { nav: NavFn; active: string }) {
  const tabs = [
    { id: 'home',    label: 'Home',    icon: <Icon.Home />,    to: 'worklist' },
    { id: 'history', label: 'History', icon: <Icon.History />, to: 'history' },
    { id: 'profile', label: 'Profile', icon: <Icon.User />,    to: 'profile' },
  ];
  return (
    <div className="tabbar">
      {tabs.map(t => (
        <button key={t.id} className={'tab ' + (active === t.id ? 'active' : '')} onClick={() => nav(t.to)}>
          {t.icon}
          <span>{t.label}</span>
        </button>
      ))}
    </div>
  );
}

function Splash({ nav }: { nav: NavFn }) {
  useEffect(() => {
    const t = setTimeout(() => nav('login'), 1400);
    return () => clearTimeout(t);
  }, []);
  return (
    <div className="mscreen mtop" style={{ alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 28 }}>
        <div style={{ width: 80, height: 80, borderRadius: 24, background: 'var(--brand-900)', color: 'var(--on-brand)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontSize: 48, fontWeight: 400, boxShadow: '0 12px 32px rgba(11,18,32,0.25)' }}>F</div>
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontSize: 22, fontWeight: 600, letterSpacing: '-0.01em' }}>Fanoni Scribe</div>
          <div style={{ fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontSize: 15, color: 'var(--fg-3)', marginTop: 4 }}>be present</div>
        </div>
      </div>
      <div style={{ padding: '0 0 56px' }}>
        <div style={{ width: 28, height: 4, borderRadius: 2, background: 'var(--surface-2)', overflow: 'hidden' }}>
          <div style={{ width: '60%', height: '100%', background: 'var(--brand-900)', animation: 'splashbar 1.4s ease-in-out infinite' }} />
        </div>
      </div>
      <style>{`@keyframes splashbar { 0% { transform: translateX(-100%); } 100% { transform: translateX(200%); } }`}</style>
    </div>
  );
}

function Login({ nav }: { nav: NavFn }) {
  const [email, setEmail] = useState('hassan@fanoni.health');
  const [pw, setPw] = useState('••••••••••');
  return (
    <div className="mscreen mtop">
      <div className="mbody" style={{ paddingTop: 36 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 36 }}>
          <div style={{ width: 32, height: 32, borderRadius: 10, background: 'var(--brand-900)', color: 'var(--on-brand)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontWeight: 500, fontSize: 18 }}>F</div>
          <div style={{ fontWeight: 600, fontSize: 16 }}>Fanoni Scribe</div>
        </div>
        <h1 style={{ fontSize: 28, fontWeight: 600, letterSpacing: '-0.015em', margin: '0 0 8px' }}>Welcome back, <span style={{ fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontWeight: 400, color: 'var(--brand-700)' }}>doctor.</span></h1>
        <p style={{ fontSize: 14, color: 'var(--fg-3)', margin: '0 0 32px', lineHeight: 1.5 }}>Sign in to access your worklist and unsigned notes.</p>
        <div className="field"><label>Work email</label><input value={email} onChange={e => setEmail(e.target.value)} /></div>
        <div className="field"><label>Password</label><input type="password" value={pw} onChange={e => setPw(e.target.value)} /></div>
        <button className="bigbtn" style={{ marginTop: 8 }} onClick={() => nav('worklist')}>Sign in</button>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, margin: '24px 0', color: 'var(--fg-4)', fontSize: 12 }}>
          <div style={{ flex: 1, height: 1, background: 'var(--border)' }} />
          <span>or</span>
          <div style={{ flex: 1, height: 1, background: 'var(--border)' }} />
        </div>
        <button className="bigbtn ghost" onClick={() => nav('worklist')} style={{ gap: 10 }}>
          <Icon.FaceId /> Continue with Face ID
        </button>
        <div style={{ textAlign: 'center', marginTop: 24, fontSize: 13, color: 'var(--fg-3)' }}>
          <a href="#" onClick={(e) => { e.preventDefault(); nav('forgot'); }} style={{ color: 'var(--blue-600)', textDecoration: 'none' }}>Forgot password</a>
        </div>
      </div>
    </div>
  );
}

function Worklist({ nav, android }: { nav: NavFn; android?: boolean; ctx?: Record<string, unknown> }) {
  const todays = PERSONAS.filter(p => p.status === 'scheduled');
  const drafts = VISITS_RECENT.filter(v => v.status === 'draft');
  return (
    <div className={'mscreen ' + (android ? 'mtop-android' : 'mtop')}>
      <div className="mhead">
        <div className="greeting">
          <span className="greet-1">Tuesday · May 15</span>
          <span className="greet-2">Good morning, Hassan</span>
        </div>
        <button onClick={() => nav('settings')} aria-label="Settings"><Icon.User /></button>
      </div>
      <div className="mbody">
        {drafts.length > 0 && (
          <div style={{ background: 'var(--warning-bg)', border: '1px solid transparent', borderRadius: 14, padding: '12px 14px', display: 'flex', alignItems: 'center', gap: 12, marginTop: 6, cursor: 'pointer' }} onClick={() => nav('history')}>
            <div style={{ width: 8, height: 8, borderRadius: 4, background: 'var(--warning)' }} />
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--warning)' }}>{drafts.length} unsigned note{drafts.length > 1 ? 's' : ''}</div>
              <div style={{ fontSize: 12, color: 'var(--fg-2)' }}>From earlier today — tap to review</div>
            </div>
            <Icon.ChevR style={{ color: 'var(--warning)' }} />
          </div>
        )}
        <div className="section-label"><span>Today's schedule</span><span className="count">{todays.length}</span></div>
        <div className="mlist">
          {todays.map(p => (
            <div key={p.id} className="row" onClick={() => { nav('briefing', { patientId: p.id }); }}>
              <div className="avatar">{p.initials}</div>
              <div className="row-main">
                <div className="row-name">{p.name}</div>
                <div className="row-meta">{p.sex} · {p.age} · {p.todayReason}</div>
              </div>
              <div className="row-right">
                <span className="row-time">{p.apptTime}</span>
                <span className="mchip scheduled">Scheduled</span>
              </div>
            </div>
          ))}
        </div>
        <div className="section-label"><span>Walk-in</span></div>
        <button className="row" style={{ width: '100%', justifyContent: 'flex-start', border: '1px dashed var(--border-strong)', background: 'transparent', textAlign: 'left' }} onClick={() => nav('patient-picker')}>
          <div className="avatar" style={{ background: 'var(--brand-900)', color: 'var(--on-brand)', borderColor: 'transparent' }}><Icon.Plus /></div>
          <div className="row-main">
            <div className="row-name">New visit</div>
            <div className="row-meta">Pick a patient or add a walk-in</div>
          </div>
          <Icon.ChevR style={{ color: 'var(--fg-3)' }} />
        </button>
      </div>
      <Tabbar nav={nav} active="home" />
    </div>
  );
}

function ForgotPassword({ nav }: { nav: NavFn }) {
  const [email, setEmail] = useState('hassan@fanoni.health');
  const [sent, setSent] = useState(false);
  return (
    <div className="mscreen mtop">
      <div className="mhead">
        <button onClick={() => nav('login')}><Icon.ChevL /></button>
        <span className="title" style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--fg-3)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>Forgot password</span>
        <button style={{ visibility: 'hidden' }} />
      </div>
      <div className="mbody" style={{ paddingTop: 24 }}>
        {!sent ? (
          <>
            <div style={{ width: 48, height: 48, borderRadius: 14, background: 'var(--surface-2)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '8px 0 20px' }}>
              <Icon.Lock style={{ color: 'var(--brand-700)' }} />
            </div>
            <h1 style={{ fontSize: 26, fontWeight: 600, letterSpacing: '-0.015em', lineHeight: 1.2, margin: '0 0 8px' }}>
              Send a reset link to <span style={{ fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontWeight: 400, color: 'var(--brand-700)' }}>your work email.</span>
            </h1>
            <p style={{ fontSize: 14, color: 'var(--fg-3)', margin: '0 0 24px', lineHeight: 1.5 }}>We'll email a one-time link that signs you back in. The link expires in 15 minutes.</p>
            <div className="field"><label>Work email</label><input value={email} onChange={e => setEmail(e.target.value)} autoFocus /></div>
            <button className="bigbtn" onClick={() => setSent(true)}>Send reset link</button>
            <div style={{ marginTop: 24, padding: 14, background: 'var(--surface-2)', borderRadius: 12, fontSize: 12, color: 'var(--fg-3)', lineHeight: 1.5 }}>
              Need to switch accounts? <a href="#" onClick={(e) => { e.preventDefault(); nav('login'); }} style={{ color: 'var(--blue-600)', textDecoration: 'none' }}>Use a different email</a>
            </div>
          </>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', padding: '24px 0' }}>
            <div style={{ width: 72, height: 72, borderRadius: 36, background: 'var(--success-bg)', color: 'var(--success)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon.Check style={{ width: 32, height: 32 }} /></div>
            <h1 style={{ fontSize: 22, fontWeight: 600, letterSpacing: '-0.015em', margin: '24px 0 8px' }}>Check <span style={{ fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontWeight: 400, color: 'var(--brand-700)' }}>your inbox.</span></h1>
            <p style={{ fontSize: 14, color: 'var(--fg-2)', margin: '0 0 4px', lineHeight: 1.5, maxWidth: 280 }}>We sent a sign-in link to <strong style={{ color: 'var(--fg)', fontWeight: 600 }}>{email}</strong>.</p>
            <p style={{ fontSize: 12, color: 'var(--fg-4)', margin: 0, fontFamily: 'var(--font-mono)' }}>Expires in 15:00</p>
            <button className="bigbtn ghost" style={{ marginTop: 32 }} onClick={() => nav('login')}>Back to sign in</button>
            <button style={{ marginTop: 8, background: 'none', border: 'none', fontSize: 13, color: 'var(--fg-3)', fontFamily: 'inherit', cursor: 'pointer', padding: 8 }} onClick={() => setSent(false)}>Didn't get it? Send again</button>
          </div>
        )}
      </div>
    </div>
  );
}

function BiometricLock({ nav }: { nav: NavFn }) {
  const [phase, setPhase] = useState<'idle' | 'scanning' | 'success'>('idle');
  useEffect(() => {
    if (phase !== 'scanning') return;
    const t = setTimeout(() => setPhase('success'), 1400);
    return () => clearTimeout(t);
  }, [phase]);
  useEffect(() => {
    if (phase !== 'success') return;
    const t = setTimeout(() => nav('worklist'), 600);
    return () => clearTimeout(t);
  }, [phase]);

  const ringColor = phase === 'success' ? 'var(--success)' : phase === 'scanning' ? 'var(--blue-500)' : 'var(--border-strong)';

  return (
    <div className="mscreen mtop" style={{ background: 'var(--brand-900)', color: 'white' }}>
      <div style={{ padding: '56px 20px 0', display: 'flex', justifyContent: 'space-between' }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
          <span style={{ width: 22, height: 22, borderRadius: 7, background: 'rgba(255,255,255,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontWeight: 500, fontSize: 13, color: 'white' }}>F</span>
          <span style={{ fontSize: 13, fontWeight: 500 }}>Fanoni Scribe</span>
        </span>
        <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'rgba(255,255,255,0.55)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>Locked</span>
      </div>
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 32, textAlign: 'center' }}>
        <div style={{ position: 'relative', width: 140, height: 140 }}>
          <div style={{ position: 'absolute', inset: 0, borderRadius: '50%', border: `2px solid ${ringColor}`, opacity: 0.35, transition: '240ms ease' }} />
          {phase === 'scanning' && <div style={{ position: 'absolute', inset: -8, borderRadius: '50%', border: '1px solid var(--blue-300)', animation: 'biopulse 1.4s ease-out infinite' }} />}
          <div style={{ position: 'absolute', inset: 14, borderRadius: '50%', background: phase === 'success' ? 'var(--success-bg)' : 'rgba(255,255,255,0.04)', color: phase === 'success' ? 'var(--success)' : 'white', display: 'flex', alignItems: 'center', justifyContent: 'center', transition: '240ms ease' }}>
            {phase === 'success' ? (
              <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M5 13l4 4 10-12" /></svg>
            ) : (
              <svg width="56" height="56" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
                <path d="M5 8V6a1 1 0 011-1h2M19 8V6a1 1 0 00-1-1h-2M5 16v2a1 1 0 001 1h2M19 16v2a1 1 0 01-1 1h-2M9 9v2M15 9v2M9 16s1 1 3 1 3-1 3-1M12 9v4h-1" />
              </svg>
            )}
          </div>
        </div>
        <h2 style={{ fontSize: 22, fontWeight: 600, letterSpacing: '-0.01em', margin: '32px 0 6px' }}>
          {phase === 'success' ? 'Welcome back, Hassan.' : <>Welcome back, <span style={{ fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontWeight: 400, color: 'var(--blue-300)' }}>doctor.</span></>}
        </h2>
        <p style={{ fontSize: 14, color: 'rgba(255,255,255,0.65)', margin: 0, lineHeight: 1.5 }}>
          {phase === 'idle' && 'Look at your phone to unlock.'}
          {phase === 'scanning' && 'Scanning…'}
          {phase === 'success' && 'Unlocked.'}
        </p>
        <div style={{ marginTop: 40, padding: '10px 14px', background: 'rgba(255,255,255,0.06)', borderRadius: 10, fontSize: 11, color: 'rgba(255,255,255,0.55)', fontFamily: 'var(--font-mono)', letterSpacing: '0.04em' }}>PHI access · biometric required</div>
      </div>
      <div className="mfoot" style={{ background: 'transparent', borderTop: '1px solid rgba(255,255,255,0.08)' }}>
        <button className="bigbtn" style={{ background: 'rgba(255,255,255,0.1)', color: 'white', border: '1px solid rgba(255,255,255,0.16)' }} onClick={() => setPhase('scanning')} disabled={phase !== 'idle'}>
          <Icon.FaceId /> {phase === 'idle' ? 'Use Face ID' : phase === 'scanning' ? 'Scanning…' : 'Unlocked'}
        </button>
        <button style={{ width: '100%', marginTop: 10, padding: 10, background: 'transparent', border: 'none', color: 'rgba(255,255,255,0.7)', fontSize: 13, fontFamily: 'inherit', cursor: 'pointer' }} onClick={() => nav('login')}>Use password instead</button>
      </div>
      <style>{`@keyframes biopulse { 0% { transform: scale(0.95); opacity: 0.7; } 100% { transform: scale(1.15); opacity: 0; } }`}</style>
    </div>
  );
}

function PatientPicker({ nav }: { nav: NavFn }) {
  const [q, setQ] = useState('');
  const filtered = PERSONAS.filter(p => p.name.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="mscreen mtop">
      <div className="mhead">
        <button onClick={() => nav('worklist')} aria-label="Back"><Icon.ChevL /></button>
        <span className="title">New visit</span>
        <button style={{ visibility: 'hidden' }} />
      </div>
      <div className="mbody">
        <div className="search" style={{ marginTop: 4 }}>
          <Icon.Search />
          <input placeholder="Search by name, DOB, or MRN" value={q} onChange={e => setQ(e.target.value)} autoFocus />
        </div>
        <div className="section-label"><span>Recent</span></div>
        <div className="mlist">
          {filtered.map(p => (
            <div key={p.id} className="row" onClick={() => nav('briefing', { patientId: p.id })}>
              <div className="avatar">{p.initials}</div>
              <div className="row-main">
                <div className="row-name">{p.name}</div>
                <div className="row-meta">{p.sex} · {p.age} · MRN {p.mrn}</div>
              </div>
              <Icon.ChevR style={{ color: 'var(--fg-3)' }} />
            </div>
          ))}
        </div>
        <div style={{ marginTop: 32 }}>
          <button className="bigbtn ghost" style={{ borderStyle: 'dashed', background: 'transparent', border: '1px dashed var(--border-strong)' }}>
            <Icon.Plus /> Add walk-in patient
          </button>
        </div>
      </div>
    </div>
  );
}

function Snap({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, padding: 14 }}>
      <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--fg-3)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>{label}</div>
      <div style={{ fontSize: 14, marginTop: 6, color: tone === 'warn' ? 'var(--warning)' : 'var(--fg)', fontWeight: tone === 'warn' ? 600 : 400 }}>{value}</div>
    </div>
  );
}

function Briefing({ nav, ctx }: { nav: NavFn; ctx: Record<string, unknown> }) {
  const p = PERSONAS.find(x => x.id === ctx.patientId) || PERSONAS[0];
  return (
    <div className="mscreen mtop">
      <div className="mhead">
        <button onClick={() => nav('worklist')} aria-label="Back"><Icon.ChevL /></button>
        <span className="title">Pre-visit</span>
        <button aria-label="More"><Icon.ChevD /></button>
      </div>
      <div className="mbody">
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginTop: 4 }}>
          <div className="avatar" style={{ width: 56, height: 56, fontSize: 18 }}>{p.initials}</div>
          <div>
            <div style={{ fontSize: 22, fontWeight: 600, letterSpacing: '-0.01em' }}>{p.name}</div>
            <div style={{ fontSize: 13, color: 'var(--fg-3)', marginTop: 2 }}>{p.sex} · {p.age} · DOB {p.dob} · MRN {p.mrn}</div>
          </div>
        </div>
        <div className="section-label" style={{ marginTop: 24 }}><span>Today's reason</span></div>
        <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, padding: 14 }}>
          <div style={{ fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontSize: 17, lineHeight: 1.4 }}>"{p.todayReason}"</div>
          <div style={{ fontSize: 12, color: 'var(--fg-3)', marginTop: 8 }}>{p.apptTime} · 20 min scheduled</div>
        </div>
        <div className="section-label"><span>Snapshot</span></div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <Snap label="Allergies" value={p.allergies.join(', ') || 'None known'} tone={p.allergies.length && p.allergies[0] !== 'None known' ? 'warn' : ''} />
          <Snap label="Conditions" value={p.conditions.join(', ') || '—'} />
        </div>
        <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, padding: 14, marginTop: 8 }}>
          <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--fg-3)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 8 }}>Active medications</div>
          {p.meds.map((m, i) => (
            <div key={i} style={{ fontSize: 14, padding: '6px 0', borderTop: i ? '1px solid var(--hairline)' : 'none' }}>{m}</div>
          ))}
        </div>
        <div className="section-label"><span>Last visit</span></div>
        <div style={{ background: 'var(--surface-2)', borderRadius: 14, padding: 14, fontSize: 13, color: 'var(--fg-2)', lineHeight: 1.5 }}>{p.lastVisit}</div>
      </div>
      <div className="mfoot">
        <button className="bigbtn" onClick={() => nav('consent', { patientId: p.id })}><Icon.Mic /> Start visit</button>
      </div>
    </div>
  );
}

export { Splash, Login, ForgotPassword, BiometricLock, Worklist, PatientPicker, Briefing, Tabbar };

// Screens15.tsx — Worklist, Pre-visit briefing, Live recording, Draft review, Visit DX audit
// Ported from screens-1-5.jsx with minimal changes (window.LR → LR import, IIFE → named exports).

import React from 'react';
import { LR } from './tokens';

const { c, font, serif, mono, Icon, Avatar, Tag } = LR;

// ── Shared chrome ─────────────────────────────────────────────────
const TopBar: React.FC<{ title: string; subtitle?: string; right?: React.ReactNode }> = ({ title, subtitle, right }) => (
  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '18px 28px', borderBottom: `1px solid ${c.hair}`, background: c.panel }}>
    <div>
      <h1 style={{ margin: 0, fontSize: 18, fontWeight: 500, letterSpacing: -0.3, color: c.ink }}>{title}</h1>
      {subtitle && <div style={{ fontSize: 11.5, color: c.ink3, fontFamily: mono, marginTop: 3 }}>{subtitle}</div>}
    </div>
    <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>{right}</div>
  </div>
);

const Btn: React.FC<{ children: React.ReactNode; kind?: 'primary' | 'secondary' | 'accent' | 'ghost'; onClick?: () => void; icon?: string }> = ({ children, kind = 'secondary', onClick, icon }) => {
  const styles = ({
    primary: { bg: c.ink, fg: '#fff', border: c.ink },
    secondary: { bg: c.panel, fg: c.ink, border: c.hair2 },
    accent: { bg: c.accent, fg: '#fff', border: c.accent },
    ghost: { bg: 'transparent', fg: c.ink2, border: 'transparent' },
  } as const)[kind];
  return (
    <button onClick={onClick} style={{
      display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 14px',
      background: styles.bg, color: styles.fg, border: `1px solid ${styles.border}`,
      borderRadius: 8, fontSize: 12.5, fontWeight: 500, cursor: 'pointer', fontFamily: font,
    }}>{icon && <Icon name={icon} size={13} />}{children}</button>
  );
};

// ── 1. WORKLIST ───────────────────────────────────────────────────
function Worklist({ onNav }: { onNav: (id: any) => void }) {
  const visits = [
    { time: '08:30', name: 'Eleanor Park', age: 67, dob: '04.22.1958', dur: '24m', status: 'sent', reason: 'Annual wellness', last: 'A1c 6.4 · stable' },
    { time: '09:15', name: 'Marcus Coleman', age: 56, dob: '06.18.1969', dur: '19m', status: 'recording', reason: 'Diabetes f/u · CKD stage 4', last: 'GFR 22 · adjust Lantus' },
    { time: '09:45', name: 'Jerome Wallace', age: 60, dob: '11.13.1965', dur: '31m', status: 'draft', reason: 'Hypertension f/u', last: 'BP elevated · added HCTZ' },
    { time: '10:30', name: 'Amaya Okonkwo', age: 54, dob: '09.02.1971', dur: '—', status: 'upcoming', reason: 'New patient · fatigue', last: '—' },
    { time: '11:00', name: 'David Reichmann', age: 70, dob: '02.27.1955', dur: '—', status: 'upcoming', reason: 'Chest pain f/u · cards', last: 'Stress test pending' },
    { time: '11:45', name: 'Priya Subramanian', age: 41, dob: '07.14.1984', dur: '—', status: 'upcoming', reason: 'Migraine consult', last: '—' },
    { time: '01:30', name: 'Hector Vela', age: 63, dob: '12.05.1962', dur: '—', status: 'upcoming', reason: 'COPD · medication review', last: 'O2 sat 92%' },
    { time: '02:15', name: 'Rosa Castellanos', age: 49, dob: '03.11.1976', dur: '—', status: 'upcoming', reason: 'Annual wellness', last: 'Up to date' },
  ];
  const StatusBadge = ({ s }: { s: string }) => {
    const m = ({
      sent: { kind: 'ok', label: 'Sent · 6 codes' },
      recording: { kind: 'live', label: '● Recording' },
      draft: { kind: 'warn', label: 'Draft · review' },
      upcoming: { kind: 'neutral', label: 'Upcoming' },
    } as Record<string, { kind: string; label: string }>)[s];
    return <Tag kind={m.kind} mono={s !== 'recording'}>{m.label}</Tag>;
  };
  return (
    <>
      <TopBar
        title="Today · Friday, May 1"
        subtitle="8 visits scheduled · 2 completed · 1 in progress"
        right={<>
          <Btn icon="search" kind="ghost">Search patients</Btn>
          <Btn icon="cal" kind="secondary">Week view</Btn>
          <Btn icon="plus" kind="accent">Walk-in visit</Btn>
        </>}
      />
      <div style={{ flex: 1, overflow: 'auto', padding: '24px 28px' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 24 }}>
          {[
            { label: 'CHARTING TIME TODAY', value: '34m', hint: 'vs. 2.7h pre-Larchat', tone: c.ok },
            { label: 'NOTES SIGNED', value: '2 / 8', hint: 'on track' },
            { label: 'HCC OPPORTUNITIES', value: '4 open', hint: 'across 3 patients', tone: c.warn },
            { label: 'AVG. DRAFT TIME', value: '4.1s', hint: 'P50 latency' },
          ].map((s, i) => (
            <div key={i} style={{ background: c.panel, border: `1px solid ${c.hair}`, borderRadius: 10, padding: '14px 16px' }}>
              <div style={{ fontSize: 10, color: c.ink3, fontFamily: mono, letterSpacing: 0.6, marginBottom: 6 }}>{s.label}</div>
              <div style={{ fontSize: 22, fontWeight: 500, color: (s as any).tone || c.ink, letterSpacing: -0.5 }}>{s.value}</div>
              <div style={{ fontSize: 11, color: c.ink3, marginTop: 2 }}>{s.hint}</div>
            </div>
          ))}
        </div>

        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 12 }}>
          <h2 style={{ margin: 0, fontSize: 13, fontWeight: 600, letterSpacing: 0.6, color: c.ink2, textTransform: 'uppercase', fontFamily: mono }}>Schedule</h2>
          <div style={{ display: 'flex', gap: 14, fontSize: 11.5, color: c.ink3 }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}><span style={{ width: 7, height: 7, background: c.ok, borderRadius: 4 }} />Sent</span>
            <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}><span style={{ width: 7, height: 7, background: c.warn, borderRadius: 4 }} />Draft</span>
            <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}><span style={{ width: 7, height: 7, background: c.accent, borderRadius: 4 }} />Recording</span>
          </div>
        </div>

        <div style={{ background: c.panel, border: `1px solid ${c.hair}`, borderRadius: 10, overflow: 'hidden' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '88px 1fr 200px 220px 140px 32px', padding: '10px 16px', fontSize: 10, fontFamily: mono, letterSpacing: 0.6, color: c.ink3, borderBottom: `1px solid ${c.hair}`, background: c.panel2, textTransform: 'uppercase' }}>
            <span>Time</span><span>Patient</span><span>Reason</span><span>Last visit</span><span>Status</span><span />
          </div>
          {visits.map((v, i) => (
            <div key={i} onClick={() => v.status === 'recording' ? onNav('recording') : v.status === 'draft' ? onNav('draft') : onNav('briefing')} style={{
              display: 'grid', gridTemplateColumns: '88px 1fr 200px 220px 140px 32px',
              alignItems: 'center', padding: '14px 16px', borderBottom: i < visits.length - 1 ? `1px solid ${c.hair}` : 'none',
              cursor: 'pointer', background: v.status === 'recording' ? c.accentSoft : 'transparent',
            }}>
              <span style={{ fontFamily: mono, fontSize: 12, color: c.ink2 }}>{v.time}</span>
              <span style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                <Avatar name={v.name} size={28} hue={(i * 47) % 360} />
                <span>
                  <div style={{ fontSize: 13, fontWeight: 500, color: c.ink }}>{v.name}</div>
                  <div style={{ fontSize: 10.5, color: c.ink3, fontFamily: mono }}>{v.age}y · DOB {v.dob}</div>
                </span>
              </span>
              <span style={{ fontSize: 12, color: c.ink2 }}>{v.reason}</span>
              <span style={{ fontSize: 11.5, color: c.ink3 }}>{v.last}</span>
              <span><StatusBadge s={v.status} /></span>
              <span style={{ color: c.ink3 }}><Icon name="chevR" size={14} /></span>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

// ── 2. PRE-VISIT BRIEFING ─────────────────────────────────────────
function Briefing({ onNav }: { onNav: (id: any) => void }) {
  return (
    <>
      <TopBar
        title="Marcus Coleman"
        subtitle="56 y/o male · DOB 06.18.1969 · MRN 4471·203 · Visit at 09:15"
        right={<>
          <Btn icon="book" kind="ghost">Open chart in Epic</Btn>
          <Btn icon="mic" kind="accent" onClick={() => onNav('recording')}>Start visit</Btn>
        </>}
      />
      <div style={{ flex: 1, overflow: 'auto', padding: '24px 28px', display: 'grid', gridTemplateColumns: '1.4fr 1fr', gap: 20 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ background: c.panel, border: `1px solid ${c.hair}`, borderRadius: 12, padding: 20, position: 'relative', overflow: 'hidden' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
              <span style={{ color: c.accent }}><Icon name="sparkle" size={14} /></span>
              <span style={{ fontSize: 11, fontWeight: 600, fontFamily: mono, letterSpacing: 0.6, color: c.accent }}>30-SEC BRIEF · GENERATED 2 MIN AGO</span>
            </div>
            <p style={{ margin: 0, fontFamily: serif, fontSize: 18, lineHeight: 1.5, color: c.ink, fontWeight: 400 }}>
              Marcus is here for a <em style={{ color: c.accent, fontStyle: 'normal', background: c.accentSoft, padding: '0 4px', borderRadius: 3 }}>diabetes follow-up</em>.
              Last visit 6 weeks ago, you adjusted his Lantus to <em style={{ color: c.accent, fontStyle: 'normal', background: c.accentSoft, padding: '0 4px', borderRadius: 3 }}>45 units AM / 30 units PM</em> after a vacation-related sugar spike.
              His latest A1c is <em style={{ color: c.accent, fontStyle: 'normal', background: c.accentSoft, padding: '0 4px', borderRadius: 3 }}>7.2%</em> (down from 8.1%) and GFR is holding at <em style={{ color: c.accent, fontStyle: 'normal', background: c.accentSoft, padding: '0 4px', borderRadius: 3 }}>20 — CKD stage 4</em>.
              He has 2 open HCC opportunities from your last visit that weren't coded.
            </p>
          </div>

          <div style={{ background: c.panel, border: `1px solid ${c.hair}`, borderRadius: 12, padding: '18px 20px' }}>
            <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 12 }}>
              <h3 style={{ margin: 0, fontSize: 13, fontWeight: 600, color: c.ink }}>Open HCC opportunities</h3>
              <span style={{ fontSize: 10.5, color: c.ink3, fontFamily: mono }}>2 · re-document this visit</span>
            </div>
            {[
              { title: 'Diabetic Polyneuropathy', code: 'E11.42', last: 'Documented Aug 2025 — not addressed since', risk: '+0.302 RAF' },
              { title: 'Major Depression, Recurrent', code: 'F33.1', last: 'Documented Mar 2025 — patient on sertraline', risk: '+0.395 RAF' },
            ].map((h, i) => (
              <div key={i} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 0', borderTop: `1px solid ${c.hair}` }}>
                <div>
                  <div style={{ fontSize: 13, fontWeight: 500, color: c.ink, marginBottom: 2 }}>{h.title}</div>
                  <div style={{ fontSize: 11, color: c.ink3 }}>{h.last}</div>
                </div>
                <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <Tag kind="hcc" mono>{h.code}</Tag>
                  <Tag kind="ok" mono>{h.risk}</Tag>
                </div>
              </div>
            ))}
          </div>

          <div style={{ background: c.panel, border: `1px solid ${c.hair}`, borderRadius: 12, padding: '18px 20px' }}>
            <h3 style={{ margin: '0 0 12px', fontSize: 13, fontWeight: 600, color: c.ink }}>Recent labs · last 90 days</h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12 }}>
              {[
                { l: 'A1c', v: '7.2', u: '%', d: '↓ 0.9', tone: c.ok },
                { l: 'GFR', v: '20', u: 'mL/min', d: 'stable', tone: c.warn },
                { l: 'Creatinine', v: '2.7', u: 'mg/dL', d: '↑ 0.2', tone: c.warn },
                { l: 'eGFR Trend', v: '—', u: '', d: '6 mo', sparkline: true },
              ].map((lab: any, i) => (
                <div key={i} style={{ padding: '10px 12px', background: c.panel2, borderRadius: 8, border: `1px solid ${c.hair}` }}>
                  <div style={{ fontSize: 10, fontFamily: mono, color: c.ink3, letterSpacing: 0.5, marginBottom: 4 }}>{lab.l}</div>
                  {lab.sparkline ? (
                    <svg width="100%" height="32" viewBox="0 0 100 32"><polyline points="0,8 15,10 30,12 45,15 60,18 75,22 90,24 100,26" fill="none" stroke={c.warn} strokeWidth="1.6" /><circle cx="100" cy="26" r="2.5" fill={c.warn} /></svg>
                  ) : (
                    <>
                      <div style={{ fontSize: 18, fontWeight: 500, color: c.ink }}>{lab.v}<span style={{ fontSize: 11, color: c.ink3, marginLeft: 3 }}>{lab.u}</span></div>
                      <div style={{ fontSize: 10.5, color: lab.tone || c.ink3, marginTop: 2 }}>{lab.d}</div>
                    </>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ background: c.panel, border: `1px solid ${c.hair}`, borderRadius: 12, padding: '18px 20px' }}>
            <h3 style={{ margin: '0 0 12px', fontSize: 13, fontWeight: 600 }}>Active medications</h3>
            {[
              { n: 'Lantus (insulin glargine)', d: '45u AM / 30u PM SC', tone: c.accent },
              { n: 'Novolog (insulin aspart)', d: 'sliding scale w/ meals' },
              { n: 'Lisinopril', d: '20 mg PO daily' },
              { n: 'Atorvastatin', d: '40 mg PO QHS' },
              { n: 'Sertraline', d: '50 mg PO daily' },
            ].map((m: any, i) => (
              <div key={i} style={{ display: 'flex', gap: 10, padding: '8px 0', borderTop: i ? `1px solid ${c.hair}` : 'none' }}>
                <span style={{ color: m.tone || c.ink3, paddingTop: 2 }}><Icon name="pill" size={14} /></span>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 12.5, fontWeight: 500, color: c.ink }}>{m.n}</div>
                  <div style={{ fontSize: 11, color: c.ink3, fontFamily: mono }}>{m.d}</div>
                </div>
              </div>
            ))}
          </div>

          <div style={{ background: c.panel, border: `1px solid ${c.hair}`, borderRadius: 12, padding: '18px 20px' }}>
            <h3 style={{ margin: '0 0 8px', fontSize: 13, fontWeight: 600 }}>Last visit · 6 weeks ago</h3>
            <p style={{ margin: 0, fontSize: 12, lineHeight: 1.6, color: c.ink2 }}>
              "BG running 240–280 on vacation. Adjusted Lantus from 35→45 AM, kept 30 PM. Discussed dietary triggers. Recheck A1c at 90 days; recheck kidney function in 4 months."
            </p>
            <div style={{ marginTop: 10, fontSize: 11, color: c.ink3, fontFamily: mono }}>SIGNED · 03.20.2026 · 2:34 PM</div>
          </div>

          <div style={{ background: c.tint, borderRadius: 12, padding: '16px 18px' }}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 6, color: c.warn }}>
              <Icon name="warn" size={14} />
              <span style={{ fontSize: 11.5, fontWeight: 600, letterSpacing: 0.4, fontFamily: mono, textTransform: 'uppercase' }}>Care gap</span>
            </div>
            <p style={{ margin: 0, fontSize: 12.5, lineHeight: 1.5, color: c.ink2 }}>
              Diabetic foot exam due (last 14 mo). Annual eye exam due (last 13 mo). Consider addressing today.
            </p>
          </div>
        </div>
      </div>
    </>
  );
}

// ── 3. LIVE RECORDING ─────────────────────────────────────────────
function renderHighlights(text: string, highlights: { s: string; kind: string }[]) {
  let parts: any[] = [text];
  for (const h of highlights) {
    const next: any[] = [];
    for (const p of parts) {
      if (typeof p !== 'string') { next.push(p); continue; }
      const idx = p.indexOf(h.s);
      if (idx === -1) { next.push(p); continue; }
      next.push(p.slice(0, idx));
      const tone = h.kind === 'hcc' ? c.accent : c.ok;
      const bg = h.kind === 'hcc' ? c.accentSoft : c.okSoft;
      next.push(<mark key={Math.random()} style={{ background: bg, color: tone, padding: '0 3px', borderRadius: 3 }}>{h.s}</mark>);
      next.push(p.slice(idx + h.s.length));
    }
    parts = next;
  }
  return parts;
}

function Recording({ onNav }: { onNav: (id: any) => void }) {
  return (
    <>
      <TopBar
        title="Marcus Coleman"
        subtitle="Visit started 09:15 · Listening on this device + iPhone"
        right={<>
          <Btn icon="pause" kind="secondary">Pause</Btn>
          <Btn icon="stop" kind="accent" onClick={() => onNav('draft')}>End & draft note</Btn>
        </>}
      />
      <div style={{ flex: 1, overflow: 'hidden', display: 'grid', gridTemplateColumns: '1fr 380px' }}>
        <div style={{ padding: '24px 28px', overflow: 'auto', borderRight: `1px solid ${c.hair}` }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 18 }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '6px 12px', background: c.accent, color: '#fff', borderRadius: 20, fontSize: 11.5, fontWeight: 600, fontFamily: mono, letterSpacing: 0.6 }}>
              <span style={{ width: 7, height: 7, borderRadius: 4, background: '#fff', animation: 'lr-pulse 1.4s infinite' }} />
              RECORDING · 12:24
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 10px', background: c.okSoft, color: c.ok, borderRadius: 6, fontSize: 11, fontFamily: mono, fontWeight: 600, letterSpacing: 0.4 }}>
              <Icon name="wifi" size={11} /> ENCRYPTED · LOCAL FIRST
            </span>
            <div style={{ flex: 1 }} />
            <div style={{ display: 'flex', gap: 2.5, alignItems: 'center', height: 28 }}>
              {Array.from({ length: 28 }).map((_, i) => {
                const h = 4 + Math.abs(Math.sin(i * 0.7) * 18) + Math.abs(Math.cos(i * 1.3) * 6);
                return <span key={i} style={{ width: 2.5, height: h, background: c.accent, opacity: 0.5 + Math.sin(i) * 0.4, borderRadius: 1.5 }} />;
              })}
            </div>
          </div>

          {[
            { who: 'Dr. Lin', t: '+0:12', text: 'How have your sugars been since we adjusted the Lantus?' },
            { who: 'Marcus', t: '+0:18', text: 'Better. They were running pretty high on vacation, like 240 to 280, but now they\'re mostly in the 130 to 160 range. The morning ones especially.', highlights: [{ s: 'mostly in the 130 to 160 range', kind: 'finding' }] },
            { who: 'Dr. Lin', t: '+0:42', text: 'Good. And how are you feeling otherwise? Any tingling in the feet, vision changes?' },
            { who: 'Marcus', t: '+0:58', text: 'Yeah, some numbness in both feet, especially at night. It\'s been there for a few months actually.', highlights: [{ s: 'numbness in both feet', kind: 'hcc' }] },
            { who: 'Dr. Lin', t: '+1:14', text: 'Okay, that sounds like it could be diabetic neuropathy. We\'ll do a monofilament exam today. Any changes in your urination, swelling?' },
            { who: 'Marcus', t: '+1:34', text: 'No swelling. Going to the bathroom about the same as usual.' },
          ].map((u: any, i) => (
            <div key={i} style={{ padding: '14px 0', borderBottom: i < 5 ? `1px solid ${c.hair}` : 'none', display: 'grid', gridTemplateColumns: '90px 60px 1fr', gap: 14, alignItems: 'baseline' }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: u.who === 'Dr. Lin' ? c.accent : c.ink }}>{u.who}</span>
              <span style={{ fontSize: 10.5, color: c.ink3, fontFamily: mono }}>{u.t}</span>
              <span style={{ fontSize: 14, lineHeight: 1.55, color: c.ink2 }}>
                {u.highlights ? renderHighlights(u.text, u.highlights) : u.text}
              </span>
            </div>
          ))}
          <div style={{ display: 'grid', gridTemplateColumns: '90px 60px 1fr', gap: 14, padding: '14px 0', alignItems: 'baseline' }}>
            <span style={{ fontSize: 12, fontWeight: 600, color: c.ink }}>Marcus</span>
            <span style={{ fontSize: 10.5, color: c.ink3, fontFamily: mono }}>+1:48</span>
            <span style={{ fontSize: 14, lineHeight: 1.55, color: c.ink2 }}>
              I have been a little more down than usual lately, like I'm dragging<span style={{ display: 'inline-block', width: 2, height: 16, background: c.accent, animation: 'lr-pulse 1s infinite', verticalAlign: '-3px', marginLeft: 1 }} />
            </span>
          </div>
        </div>

        <div style={{ padding: '20px 22px', overflow: 'auto', display: 'flex', flexDirection: 'column', gap: 14, background: c.panel2 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: c.accent, marginBottom: 8 }}>
              <Icon name="sparkle" size={14} />
              <span style={{ fontSize: 11, fontWeight: 600, fontFamily: mono, letterSpacing: 0.6, textTransform: 'uppercase' }}>AI is finding</span>
            </div>
            <p style={{ margin: 0, fontSize: 11.5, color: c.ink3, lineHeight: 1.5 }}>
              Larchat surfaces findings as you talk. Confirm or dismiss — no codes are sent until you sign the note.
            </p>
          </div>

          {[
            { kind: 'hcc', conf: 'high', title: 'Diabetic polyneuropathy', code: 'E11.42 · HCC 37', why: 'Patient reported "numbness in both feet, especially at night, for a few months" at 0:58.', state: 'pending' },
            { kind: 'finding', conf: 'high', title: 'BG improved on adjusted Lantus', why: '"Mostly in the 130–160 range" vs prior 240–280 on vacation.', state: 'confirmed' },
            { kind: 'flag', conf: 'med', title: 'Possible depression worsening', why: 'F33 active in problem list. Patient just said "more down than usual lately."', state: 'listening' },
            { kind: 'task', title: 'Order monofilament exam', why: 'You said you would do this today.', state: 'queued' },
          ].map((f: any, i) => (
            <div key={i} style={{ background: c.panel, border: `1px solid ${c.hair}`, borderRadius: 10, padding: '12px 14px', borderLeft: `3px solid ${f.state === 'confirmed' ? c.ok : f.state === 'listening' ? c.accent : f.state === 'queued' ? c.info : c.warn}` }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 6 }}>
                <span style={{ fontSize: 12.5, fontWeight: 600, color: c.ink }}>{f.title}</span>
                {f.code && <Tag kind="hcc" mono>{f.code}</Tag>}
              </div>
              <p style={{ margin: 0, fontSize: 11.5, lineHeight: 1.5, color: c.ink2 }}>{f.why}</p>
              {f.state === 'pending' && (
                <div style={{ display: 'flex', gap: 6, marginTop: 10 }}>
                  <Btn kind="primary" icon="check">Confirm</Btn>
                  <Btn kind="ghost" icon="close">Dismiss</Btn>
                </div>
              )}
              {f.state === 'confirmed' && <div style={{ display: 'flex', gap: 5, alignItems: 'center', marginTop: 8, color: c.ok, fontSize: 10.5, fontFamily: mono, fontWeight: 600 }}><Icon name="check" size={11} />CONFIRMED · YOU CAN UNDO LATER</div>}
              {f.state === 'listening' && <div style={{ display: 'flex', gap: 5, alignItems: 'center', marginTop: 8, color: c.accent, fontSize: 10.5, fontFamily: mono, fontWeight: 600 }}><span style={{ width: 5, height: 5, background: c.accent, borderRadius: 3, animation: 'lr-pulse 1.4s infinite' }} />STILL LISTENING…</div>}
              {f.state === 'queued' && <div style={{ display: 'flex', gap: 5, alignItems: 'center', marginTop: 8, color: c.info, fontSize: 10.5, fontFamily: mono, fontWeight: 600 }}><Icon name="plus" size={11} />QUEUED FOR ORDERS</div>}
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

// ── 4. DRAFT REVIEW ───────────────────────────────────────────────
const NoteSection: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <div style={{ marginBottom: 26 }}>
    <h2 style={{ margin: '0 0 10px', fontSize: 14, fontWeight: 600, color: c.ink, letterSpacing: -0.1 }}>{title}</h2>
    <div style={{ fontSize: 13.5, lineHeight: 1.65, color: c.ink2 }}>{children}</div>
  </div>
);
const Source: React.FC<{ children: React.ReactNode }> = ({ children }) => <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 10, color: c.accent, fontFamily: mono, background: c.accentSoft, padding: '0 4px', borderRadius: 3, marginLeft: 4, cursor: 'pointer' }}>↗ {children}</span>;
const Suggested: React.FC<{ children: React.ReactNode }> = ({ children }) => <span style={{ background: 'rgba(45,91,161,0.10)', color: c.info, padding: '0 3px', borderRadius: 3, borderBottom: `1.5px dashed ${c.info}` }}>{children}</span>;
const Exam: React.FC<{ label: string; v: React.ReactNode }> = ({ label, v }) => (
  <div style={{ display: 'flex', gap: 14, marginBottom: 4 }}>
    <span style={{ minWidth: 110, fontSize: 10.5, fontWeight: 600, letterSpacing: 0.6, color: c.ink3, fontFamily: mono, paddingTop: 3 }}>{label}</span>
    <span style={{ flex: 1 }}>{v}</span>
  </div>
);

function Draft({ onNav }: { onNav: (id: any) => void }) {
  return (
    <>
      <TopBar
        title="Marcus Coleman · Draft note"
        subtitle="Drafted in 4.2s · 3 AI suggestions to review · not yet signed"
        right={<>
          <Btn icon="refresh" kind="ghost">Regenerate section</Btn>
          <Btn icon="audit" kind="secondary" onClick={() => onNav('visitdx')}>Review codes →</Btn>
          <Btn icon="send" kind="accent" onClick={() => onNav('send')}>Sign & send</Btn>
        </>}
      />
      <div style={{ flex: 1, overflow: 'hidden', display: 'grid', gridTemplateColumns: '1fr 360px' }}>
        <div style={{ overflow: 'auto', padding: '24px 36px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 }}>
            <select style={{ border: `1px solid ${c.hair2}`, padding: '6px 12px', borderRadius: 8, fontSize: 12, fontFamily: font, background: c.panel }}>
              <option>Standard SOAP note · IM</option>
              <option>Diabetes f/u template</option>
            </select>
            <div style={{ display: 'flex', gap: 8 }}>
              <Tag kind="ok" mono><Icon name="check" size={10} /> 12 sources cited</Tag>
              <Tag kind="info" mono>3 AI suggestions</Tag>
            </div>
          </div>

          <NoteSection title="History of Present Illness">
            <p>The patient is a 53-year-old male with type 2 diabetes, chronic kidney disease stage 4, and hypertension presenting for diabetes follow-up.</p>
            <p>His blood sugars were elevated on vacation (240–280 range) due to dietary changes. <Source>0:18</Source> Currently running mostly 130–160 in the morning. <Source>0:22</Source> He is taking <strong>Lantus 45 units AM / 30 units PM</strong> and Novolog with meals, adjusting based on pre-meal glucose. His most recent A1c was 7.2% (down from 8.1%).</p>
            <p>He reports <Suggested>numbness in both feet, especially at night, present for several months</Suggested> — concerning for diabetic polyneuropathy. <Source>0:58</Source> No vision changes, no urinary symptoms, no edema. <Source>1:14</Source></p>
            <p>CKD stage 4 with stable GFR 20, creatinine 2.7, no significant proteinuria. No new symptoms.</p>
          </NoteSection>

          <NoteSection title="Physical Exam">
            <Exam label="VITALS" v="BP 138/82 · HR 72 · T 98.4 · SpO2 98% · Wt 198 lb" />
            <Exam label="GENERAL" v="Alert, oriented, in no acute distress." />
            <Exam label="CARDIOVASCULAR" v="Regular rate and rhythm. S1 S2 normal. No murmurs, rubs, or gallops." />
            <Exam label="CHEST" v="Lungs clear to auscultation bilaterally." />
            <Exam label="ABDOMINAL" v="Soft, non-tender, non-distended. No organomegaly." />
            <Exam label="EXTREMITIES" v="No edema. Pedal pulses 2+ bilaterally." />
            <Exam label="NEURO" v={<><Suggested>Decreased sensation to monofilament, bilateral feet, distal &gt; proximal</Suggested>. DTRs 1+ at ankles. No focal deficits.</>} />
          </NoteSection>

          <NoteSection title="Assessment & Plan">
            <p><strong style={{ color: c.ink, fontWeight: 600 }}>1. Type 2 Diabetes Mellitus with diabetic chronic kidney disease and <Suggested>diabetic polyneuropathy</Suggested>.</strong> A1c 7.2%, improving. Continue current insulin regimen. Counsel on continued dietary adherence.</p>
            <p><strong style={{ color: c.ink, fontWeight: 600 }}>2. Chronic kidney disease, stage 4 (severe).</strong> GFR 20, stable. No significant proteinuria. Continue lisinopril for renoprotection. Recheck BMP and UACR in 4 months.</p>
            <p><strong style={{ color: c.ink, fontWeight: 600 }}>3. Hypertension, controlled.</strong> Continue lisinopril 20 mg daily.</p>
            <p><strong style={{ color: c.ink, fontWeight: 600 }}>4. Major depressive disorder, recurrent.</strong> Patient reports feeling "more down than usual" — consider PHQ-9 today and re-evaluate sertraline dose. <Suggested>Suggested addition based on conversation at 1:48.</Suggested></p>
          </NoteSection>
        </div>

        <div style={{ overflow: 'auto', padding: '20px 22px', background: c.panel2, borderLeft: `1px solid ${c.hair}`, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h3 style={{ margin: '0 0 4px', fontSize: 12, fontWeight: 600, fontFamily: mono, letterSpacing: 0.6, color: c.ink2, textTransform: 'uppercase' }}>AI suggestions · 3</h3>
          <p style={{ margin: '0 0 6px', fontSize: 11.5, color: c.ink3, lineHeight: 1.5 }}>Larchat is unsure about these. Accept to keep them in the note, reject to remove.</p>

          {[
            { title: 'Add diabetic polyneuropathy', why: 'Patient reported sustained foot numbness; physical exam corroborates.', conf: 91, code: 'E11.42 · HCC 37' },
            { title: 'Add monofilament exam finding', why: 'You said you would perform it. Marking as decreased sensation, bilateral.', conf: 84 },
            { title: 'Add depression note', why: 'Patient said "more down than usual." Active F33 in problem list.', conf: 62, lower: true },
          ].map((s: any, i) => (
            <div key={i} style={{ background: c.panel, border: `1px solid ${c.hair}`, borderRadius: 10, padding: '12px 14px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                <Tag kind={s.conf > 80 ? 'ok' : s.conf > 70 ? 'info' : 'warn'} mono>{s.conf}% confidence</Tag>
                {s.code && <Tag kind="hcc" mono>{s.code}</Tag>}
              </div>
              <div style={{ fontSize: 13, fontWeight: 600, color: c.ink, marginBottom: 4 }}>{s.title}</div>
              <p style={{ margin: 0, fontSize: 11.5, color: c.ink2, lineHeight: 1.5 }}>{s.why}</p>
              <div style={{ display: 'flex', gap: 6, marginTop: 10 }}>
                <Btn kind="primary" icon="check">Accept</Btn>
                <Btn kind="ghost" icon="close">Reject</Btn>
                <Btn kind="ghost">Edit</Btn>
              </div>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

// ── 5. VISIT DX AUDIT ─────────────────────────────────────────────
function VisitDx({ onNav }: { onNav: (id: any) => void }) {
  return (
    <>
      <TopBar
        title="Visit DX · Audit"
        subtitle="5 codes found · 1 needs review · estimated +0.697 RAF lift"
        right={<>
          <Btn icon="flag" kind="ghost" onClick={() => onNav('codereview')}>Dispute a code</Btn>
          <Btn icon="audit" kind="secondary">View MEAT criteria</Btn>
          <Btn icon="send" kind="accent" onClick={() => onNav('send')}>Approve & send</Btn>
        </>}
      />
      <div style={{ flex: 1, overflow: 'auto', padding: '24px 28px' }}>
        <div style={{ background: 'linear-gradient(180deg, #fff, #fbfaf6)', border: `1px solid ${c.hair}`, borderRadius: 12, padding: '20px 24px', marginBottom: 20, display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 24 }}>
          <div>
            <div style={{ fontSize: 10.5, fontFamily: mono, color: c.ink3, letterSpacing: 0.6, marginBottom: 6 }}>RAF SCORE</div>
            <div style={{ fontSize: 28, fontWeight: 500, fontFamily: serif, letterSpacing: -0.8, color: c.ink }}>2.847</div>
            <div style={{ fontSize: 11.5, color: c.ok, marginTop: 2 }}>↑ +0.697 this visit</div>
          </div>
          <div>
            <div style={{ fontSize: 10.5, fontFamily: mono, color: c.ink3, letterSpacing: 0.6, marginBottom: 6 }}>HCC CAPTURE</div>
            <div style={{ fontSize: 28, fontWeight: 500, fontFamily: serif, letterSpacing: -0.8, color: c.ink }}>3 / 4</div>
            <div style={{ fontSize: 11.5, color: c.warn, marginTop: 2 }}>1 opportunity remains</div>
          </div>
          <div>
            <div style={{ fontSize: 10.5, fontFamily: mono, color: c.ink3, letterSpacing: 0.6, marginBottom: 6 }}>ICD-10 SPECIFICITY</div>
            <div style={{ fontSize: 28, fontWeight: 500, fontFamily: serif, letterSpacing: -0.8, color: c.ink }}>98%</div>
            <div style={{ fontSize: 11.5, color: c.ok, marginTop: 2 }}>Highly specific</div>
          </div>
          <div>
            <div style={{ fontSize: 10.5, fontFamily: mono, color: c.ink3, letterSpacing: 0.6, marginBottom: 6 }}>EST. REIMBURSEMENT</div>
            <div style={{ fontSize: 28, fontWeight: 500, fontFamily: serif, letterSpacing: -0.8, color: c.ink }}>+$2,140</div>
            <div style={{ fontSize: 11.5, color: c.ink3, marginTop: 2 }}>Annualized · Medicare</div>
          </div>
        </div>

        <h2 style={{ margin: '0 0 12px', fontSize: 13, fontWeight: 600, fontFamily: mono, letterSpacing: 0.6, color: c.ink2, textTransform: 'uppercase' }}>Diagnoses · 5 found</h2>
        {[
          { title: 'Type 2 Diabetes Mellitus with diabetic chronic kidney disease', icd: 'E11.22', hcc: 'HCC 37', meat: { M: 1, E: 1, A: 1, T: 1 }, evidence: 'A1c 7.2% (improving), GFR 20. Lantus 45/30, Novolog. Continue current regimen, recheck 4mo.' },
          { title: 'Diabetic polyneuropathy', icd: 'E11.42', hcc: 'HCC 37', meat: { M: 1, E: 1, A: 1, T: 0 }, evidence: 'Numbness in both feet x several months. Decreased monofilament sensation distal > proximal.', warn: 'Treatment plan recommended', flagged: true },
          { title: 'Chronic kidney disease, stage 4 (severe)', icd: 'N18.4', hcc: 'HCC 327', meat: { M: 1, E: 1, A: 1, T: 1 }, evidence: 'GFR 20, creatinine 2.7. Lisinopril for renoprotection. UACR + BMP in 4mo.' },
          { title: 'Hypertensive chronic kidney disease w/ stage 1 through 4 CKD, or unspecified', icd: 'I12.9', meat: { M: 1, E: 1, A: 1, T: 1 }, evidence: 'BP 138/82. Lisinopril 20mg daily.' },
          { title: 'Major depressive disorder, recurrent', icd: 'F33.1', hcc: 'HCC 155', meat: { M: 1, E: 0, A: 0, T: 0 }, evidence: '"More down than usual lately." Active dx. On sertraline 50mg.', warn: 'Insufficient documentation for HCC capture this visit', flagged: true, lowConf: true },
        ].map((d: any, i) => (
          <div key={i} style={{ background: c.panel, border: `1px solid ${d.flagged ? c.warn : c.hair}`, borderLeft: `3px solid ${d.flagged ? c.warn : c.ok}`, borderRadius: 10, padding: '14px 18px', marginBottom: 10 }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16 }}>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 13.5, fontWeight: 600, color: c.ink, marginBottom: 4 }}>{d.title}</div>
                <div style={{ fontSize: 12, color: c.ink2, lineHeight: 1.5 }}>{d.evidence}</div>
                {d.warn && <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 8, fontSize: 11.5, color: c.warn }}><Icon name="warn" size={12} />{d.warn}</div>}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'flex-end' }}>
                <div style={{ display: 'flex', gap: 6 }}>
                  {d.hcc && <Tag kind="hcc" mono>{d.hcc}</Tag>}
                  <Tag mono>{d.icd}</Tag>
                </div>
                <div style={{ display: 'flex', gap: 3, marginTop: 4 }}>
                  {Object.entries(d.meat).map(([L, on]) => (
                    <span key={L} title={`${L}EAT criterion`} style={{
                      width: 22, height: 22, borderRadius: 4,
                      background: on ? c.accent : 'transparent',
                      border: on ? 'none' : `1px solid ${c.hair2}`,
                      color: on ? '#fff' : c.ink4,
                      fontSize: 10.5, fontWeight: 600, fontFamily: mono,
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                    }}>{L}</span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

export const Screens15 = { Worklist, Briefing, Recording, Draft, VisitDx };

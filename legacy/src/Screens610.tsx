// Screens610.tsx — Code review modal, Send to EHR, States, Settings, Admin
// Ported from screens-6-10.jsx with minimal changes.

import React from 'react';
import { LR } from './tokens';

const { c, font, serif, mono, Icon, Avatar, Tag } = LR;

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
    <button onClick={onClick} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 14px', background: styles.bg, color: styles.fg, border: `1px solid ${styles.border}`, borderRadius: 8, fontSize: 12.5, fontWeight: 500, cursor: 'pointer', fontFamily: font }}>{icon && <Icon name={icon} size={13} />}{children}</button>
  );
};

// ── 6. CODE REVIEW MODAL ──────────────────────────────────────────
function CodeReview({ onNav }: { onNav: (id: any) => void }) {
  return (
    <>
      <TopBar
        title="Visit DX · Audit"
        subtitle="Reviewing F33.1 · Major depressive disorder, recurrent"
        right={<Btn icon="close" kind="ghost" onClick={() => onNav('visitdx')}>Close review</Btn>}
      />
      <div style={{ flex: 1, position: 'relative', overflow: 'hidden' }}>
        <div style={{ position: 'absolute', inset: 0, background: 'rgba(15,17,21,0.32)', backdropFilter: 'blur(2px)' }} />
        <div style={{
          position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)',
          width: 720, maxHeight: '90%', background: c.panel, borderRadius: 14,
          boxShadow: '0 30px 80px -10px rgba(15,17,21,0.45)', overflow: 'hidden',
          display: 'flex', flexDirection: 'column',
        }}>
          <div style={{ padding: '20px 24px', borderBottom: `1px solid ${c.hair}`, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 6 }}>
                <Tag kind="hcc" mono>HCC 155</Tag>
                <Tag mono>F33.1</Tag>
                <Tag kind="warn" mono>FLAGGED · INSUFFICIENT MEAT</Tag>
              </div>
              <h2 style={{ margin: 0, fontSize: 18, fontWeight: 500, color: c.ink, letterSpacing: -0.3 }}>Major depressive disorder, recurrent</h2>
            </div>
            <Btn icon="close" kind="ghost" onClick={() => onNav('visitdx')}>Close</Btn>
          </div>

          <div style={{ overflow: 'auto', padding: '20px 24px' }}>
            <div style={{ background: c.warnSoft, border: `1px solid ${c.warn}`, borderRadius: 10, padding: '14px 16px', marginBottom: 18 }}>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 6, color: c.warn }}>
                <Icon name="warn" size={14} />
                <span style={{ fontSize: 11, fontWeight: 600, fontFamily: mono, letterSpacing: 0.6, textTransform: 'uppercase' }}>Why this is flagged</span>
              </div>
              <p style={{ margin: 0, fontSize: 12.5, color: c.ink2, lineHeight: 1.55 }}>
                Larchat captured <strong>Monitor</strong> evidence (patient reported feeling "more down than usual") but did not detect <strong>Evaluate</strong>, <strong>Assess</strong>, or <strong>Treat</strong> evidence. Without all four MEAT criteria — or at least two with strong documentation — this HCC is unlikely to survive a CMS RADV audit.
              </p>
            </div>

            <h3 style={{ margin: '0 0 10px', fontSize: 11, fontWeight: 600, fontFamily: mono, letterSpacing: 0.6, color: c.ink3, textTransform: 'uppercase' }}>MEAT criteria · current state</h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10, marginBottom: 22 }}>
              {[
                { L: 'M', n: 'Monitor', met: true, ev: '"More down than usual lately" — patient self-report at 1:48' },
                { L: 'E', n: 'Evaluate', met: false, hint: 'Consider PHQ-9 today' },
                { L: 'A', n: 'Assess', met: false, hint: 'Severity / response to current tx' },
                { L: 'T', n: 'Treat', met: false, hint: 'Adjust sertraline / refer / counsel' },
              ].map((m: any) => (
                <div key={m.L} style={{ background: m.met ? c.okSoft : c.tint, border: `1px solid ${m.met ? c.ok : c.hair2}`, borderRadius: 10, padding: 12 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                    <span style={{ width: 22, height: 22, borderRadius: 4, background: m.met ? c.ok : 'transparent', border: m.met ? 'none' : `1px solid ${c.hair2}`, color: m.met ? '#fff' : c.ink4, fontSize: 10.5, fontWeight: 600, fontFamily: mono, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{m.L}</span>
                    <span style={{ fontSize: 12, fontWeight: 600, color: m.met ? c.ok : c.ink2 }}>{m.n}</span>
                  </div>
                  <div style={{ fontSize: 11, color: c.ink2, lineHeight: 1.4 }}>{m.met ? m.ev : m.hint}</div>
                </div>
              ))}
            </div>

            <h3 style={{ margin: '0 0 10px', fontSize: 11, fontWeight: 600, fontFamily: mono, letterSpacing: 0.6, color: c.ink3, textTransform: 'uppercase' }}>How to fix it</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {[
                { t: 'Administer PHQ-9 in this visit', d: 'Adds Evaluate + Assess. Larchat will auto-document the score.', primary: true },
                { t: 'Recharacterize sertraline as active treatment', d: 'Adds Treat. Note will read "continue sertraline 50 mg for management of recurrent MDD."' },
                { t: 'Drop the F33.1 code', d: 'If depression isn\'t the focus today, remove from this visit\'s DX list and re-document at next visit.', destructive: true },
              ].map((opt: any, i) => (
                <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 14px', background: opt.primary ? c.accentSoft : c.panel2, border: `1px solid ${opt.primary ? c.accent : c.hair}`, borderRadius: 8 }}>
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 600, color: opt.destructive ? c.err : c.ink, marginBottom: 2 }}>{opt.t}</div>
                    <div style={{ fontSize: 11.5, color: c.ink3 }}>{opt.d}</div>
                  </div>
                  <Btn kind={opt.primary ? 'accent' : opt.destructive ? 'ghost' : 'secondary'} icon={opt.destructive ? 'close' : 'arrowR'}>
                    {opt.destructive ? 'Drop code' : opt.primary ? 'Add PHQ-9' : 'Apply'}
                  </Btn>
                </div>
              ))}
            </div>
          </div>

          <div style={{ padding: '14px 24px', borderTop: `1px solid ${c.hair}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: c.panel2 }}>
            <span style={{ fontSize: 11, color: c.ink3, fontFamily: mono }}>Larchat will not send this code until you resolve the flag.</span>
            <div style={{ display: 'flex', gap: 8 }}>
              <Btn kind="ghost">Send anyway · I'll document later</Btn>
              <Btn kind="primary" icon="check">Resolve & continue</Btn>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

// ── 7. SEND TO EHR ────────────────────────────────────────────────
function Send({ onNav }: { onNav: (id: any) => void }) {
  return (
    <>
      <TopBar
        title="Sign & send"
        subtitle="Marcus Coleman · Diabetes f/u · 09:15"
        right={<Btn icon="close" kind="ghost" onClick={() => onNav('draft')}>Cancel</Btn>}
      />
      <div style={{ flex: 1, overflow: 'auto', padding: '40px 28px', display: 'flex', justifyContent: 'center' }}>
        <div style={{ width: 760, display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div style={{ background: c.panel, border: `1px solid ${c.hair}`, borderRadius: 12, padding: '24px 28px' }}>
            <h2 style={{ margin: '0 0 18px', fontSize: 16, fontWeight: 500, color: c.ink, letterSpacing: -0.2 }}>Pre-flight checklist</h2>
            {[
              { ok: true, l: 'Note · 4 sections · 312 words', sub: 'All sections cited from transcript timestamps.' },
              { ok: true, l: '5 ICD-10 codes · 3 HCCs', sub: 'E11.22, E11.42, N18.4, I12.9, F33.1.' },
              { ok: true, l: 'MEAT criteria audited', sub: '4/5 codes with full MEAT.' },
              { ok: false, l: 'F33.1 · Major depressive disorder', sub: 'Insufficient MEAT — added PHQ-9 of 12 (moderate). Now meets E + A. Treat plan: continue sertraline.', resolved: true },
              { ok: true, l: 'Orders queued · 2', sub: 'BMP + UACR in 4mo. Diabetic foot exam (today, completed).' },
              { ok: true, l: 'Patient summary (PVS) drafted', sub: 'Will be sent to MyChart on signing.' },
            ].map((row: any, i) => (
              <div key={i} style={{ display: 'flex', gap: 14, padding: '12px 0', borderTop: i ? `1px solid ${c.hair}` : 'none' }}>
                <span style={{ width: 22, height: 22, borderRadius: 11, background: row.ok ? c.okSoft : c.warnSoft, color: row.ok ? c.ok : c.warn, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <Icon name={row.ok ? 'check' : 'warn'} size={12} />
                </span>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 13, fontWeight: 500, color: c.ink, display: 'flex', gap: 8, alignItems: 'center' }}>
                    {row.l}
                    {row.resolved && <Tag kind="ok" mono>Resolved</Tag>}
                  </div>
                  <div style={{ fontSize: 11.5, color: c.ink3, marginTop: 2 }}>{row.sub}</div>
                </div>
              </div>
            ))}
          </div>

          <div style={{ background: c.panel, border: `1px solid ${c.hair}`, borderRadius: 12, padding: '20px 24px' }}>
            <h3 style={{ margin: '0 0 12px', fontSize: 13, fontWeight: 600, color: c.ink }}>Destination</h3>
            <div style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '12px 14px', background: c.tint, borderRadius: 10 }}>
              <div style={{ width: 36, height: 36, background: '#0F1115', borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: 13, fontWeight: 700, fontFamily: mono }}>Ep</div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 13, fontWeight: 500, color: c.ink }}>Epic · Mercy Health · Cardiology Clinic</div>
                <div style={{ fontSize: 11, color: c.ink3, fontFamily: mono }}>Encounter #99847211 · open · ready to receive</div>
              </div>
              <Tag kind="ok" mono><Icon name="check" size={10} /> Connected</Tag>
            </div>
          </div>

          <div style={{ background: c.panel, border: `1px solid ${c.hair}`, borderRadius: 12, padding: '20px 24px' }}>
            <h3 style={{ margin: '0 0 12px', fontSize: 13, fontWeight: 600, color: c.ink }}>Sign with</h3>
            <div style={{ display: 'flex', gap: 10 }}>
              <label style={{ flex: 1, display: 'flex', gap: 10, alignItems: 'center', padding: '12px 14px', border: `2px solid ${c.accent}`, borderRadius: 10, cursor: 'pointer' }}>
                <input type="radio" defaultChecked style={{ accentColor: c.accent }} />
                <div>
                  <div style={{ fontSize: 13, fontWeight: 500, color: c.ink }}>Touch ID · Dr. Anna Lin</div>
                  <div style={{ fontSize: 11, color: c.ink3, fontFamily: mono }}>NPI 1234567890 · DEA: on file</div>
                </div>
              </label>
              <label style={{ flex: 1, display: 'flex', gap: 10, alignItems: 'center', padding: '12px 14px', border: `1px solid ${c.hair2}`, borderRadius: 10, cursor: 'pointer' }}>
                <input type="radio" style={{ accentColor: c.accent }} />
                <div>
                  <div style={{ fontSize: 13, fontWeight: 500, color: c.ink }}>Co-sign required</div>
                  <div style={{ fontSize: 11, color: c.ink3, fontFamily: mono }}>For residents / fellows</div>
                </div>
              </label>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
            <Btn kind="secondary">Save draft only</Btn>
            <Btn kind="accent" icon="send">Sign & send to Epic</Btn>
          </div>
        </div>
      </div>
    </>
  );
}

// ── 8. EMPTY / ERROR / OFFLINE STATES ─────────────────────────────
function States() {
  const Card: React.FC<{ title: string; kind: 'ok' | 'warn' | 'err' | 'info' | 'neutral'; icon: string; msg: string; primary?: string; secondary?: string }> = ({ title, kind, icon, msg, primary, secondary }) => {
    const accentTone = ({ ok: c.ok, warn: c.warn, err: c.err, info: c.info, neutral: c.ink3 } as Record<string, string>)[kind];
    const bgTone = ({ ok: c.okSoft, warn: c.warnSoft, err: c.errSoft, info: c.infoSoft, neutral: c.tint } as Record<string, string>)[kind];
    return (
      <div style={{ background: c.panel, border: `1px solid ${c.hair}`, borderRadius: 12, padding: '32px 28px', display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 14, height: '100%', boxSizing: 'border-box' }}>
        <span style={{ width: 44, height: 44, borderRadius: 22, background: bgTone, color: accentTone, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={icon} size={20} />
        </span>
        <div>
          <h3 style={{ margin: 0, fontSize: 15, fontWeight: 500, color: c.ink, letterSpacing: -0.2 }}>{title}</h3>
          <p style={{ margin: '6px 0 0', fontSize: 12.5, color: c.ink2, lineHeight: 1.55 }}>{msg}</p>
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 'auto' }}>
          {primary && <Btn kind="accent">{primary}</Btn>}
          {secondary && <Btn kind="ghost">{secondary}</Btn>}
        </div>
      </div>
    );
  };
  return (
    <>
      <TopBar title="Empty / error / offline states" subtitle="Edge cases the product handles gracefully" />
      <div style={{ flex: 1, overflow: 'auto', padding: '24px 28px' }}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 14, marginBottom: 14 }}>
          <Card kind="neutral" icon="cal" title="No visits today" msg="You're all caught up. Your next visit is Monday at 8:30 with Eleanor Park. Larchat will brief you 15 minutes before." primary="Add walk-in" secondary="View week" />
          <Card kind="info" icon="mic_off" title="Microphone permission needed" msg="Larchat needs microphone access to record this visit. Your audio is processed on this device — never uploaded raw." primary="Grant access" secondary="Use mobile only" />
          <Card kind="warn" icon="wifi_off" title="Working offline" msg="No connection. We're recording locally and queuing the note. Larchat will draft and send when you reconnect — no lost work." primary="Try again" secondary="Continue offline" />
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 14, marginBottom: 14 }}>
          <Card kind="err" icon="warn" title="Epic connection lost" msg="We saved your signed note locally. It will sync to Epic the moment the connection returns. 3 notes pending." primary="Retry sync" secondary="View pending" />
          <Card kind="warn" icon="info" title="Low confidence draft" msg="The audio was unusually noisy and several segments were unclear. We've drafted what we could — please review carefully before signing." primary="Open with caution" secondary="Re-record" />
          <Card kind="info" icon="user" title="New patient · no chart" msg="No prior records for Amaya Okonkwo. We'll build a baseline from this visit. Consider asking about active medications and allergies." primary="Start visit" secondary="Pull from referral" />
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 14 }}>
          <Card kind="warn" icon="refresh" title="Note regeneration in progress" msg="Re-drafting Assessment & Plan with updated context. Original draft is preserved — you can roll back at any time." primary="View original" />
          <Card kind="err" icon="close" title="Code rejected by EHR" msg="Epic returned: 'F33.1 requires authorizing provider signature.' Send this code to Dr. Hassan for co-signature?" primary="Send for co-sign" secondary="Drop code" />
          <Card kind="ok" icon="check" title="All notes signed for today" msg="8 of 8 visits documented. Average draft time 4.1s. You saved 2h 47m vs. baseline. Have a good evening, Dr. Lin." secondary="See today's summary" />
        </div>
      </div>
    </>
  );
}

// ── 9. SETTINGS ───────────────────────────────────────────────────
const Field: React.FC<{ label: string; value: string; mono?: boolean }> = ({ label, value, mono: m }) => (
  <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 0', borderTop: `1px solid ${c.hair}` }}>
    <span style={{ fontSize: 12.5, color: c.ink2 }}>{label}</span>
    <span style={{ fontSize: 12.5, color: c.ink, fontFamily: m ? mono : font }}>{value}</span>
  </div>
);
const SettingsBlock: React.FC<{ title: string; hint?: string; children: React.ReactNode }> = ({ title, hint, children }) => (
  <div style={{ background: c.panel, border: `1px solid ${c.hair}`, borderRadius: 12, padding: '20px 24px' }}>
    <h3 style={{ margin: '0 0 4px', fontSize: 14, fontWeight: 600, color: c.ink, letterSpacing: -0.2 }}>{title}</h3>
    {hint && <p style={{ margin: '0 0 14px', fontSize: 11.5, color: c.ink3 }}>{hint}</p>}
    {children}
  </div>
);
const Slider: React.FC<{ label: string; left: string; right: string; value: number }> = ({ label, left, right, value }) => (
  <div style={{ marginBottom: 16 }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 8 }}>
      <span style={{ fontSize: 12.5, fontWeight: 500, color: c.ink }}>{label}</span>
      <span style={{ fontSize: 11, fontFamily: mono, color: c.ink3 }}>{value}/100</span>
    </div>
    <div style={{ position: 'relative', height: 6, background: c.tint, borderRadius: 3 }}>
      <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${value}%`, background: c.accent, borderRadius: 3 }} />
      <div style={{ position: 'absolute', left: `calc(${value}% - 8px)`, top: -5, width: 16, height: 16, borderRadius: 8, background: c.panel, border: `2px solid ${c.accent}` }} />
    </div>
    <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 6, fontSize: 10.5, color: c.ink3, fontFamily: mono, letterSpacing: 0.4 }}>
      <span>{left.toUpperCase()}</span><span>{right.toUpperCase()}</span>
    </div>
  </div>
);
const Toggle: React.FC<{ label: string; on: boolean }> = ({ label, on }) => (
  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 0', borderTop: `1px solid ${c.hair}` }}>
    <span style={{ fontSize: 13, color: c.ink }}>{label}</span>
    <span style={{ width: 36, height: 20, borderRadius: 10, background: on ? c.accent : c.hair2, position: 'relative', cursor: 'pointer' }}>
      <span style={{ position: 'absolute', top: 2, left: on ? 18 : 2, width: 16, height: 16, borderRadius: 8, background: '#fff', boxShadow: '0 1px 3px rgba(0,0,0,0.2)' }} />
    </span>
  </div>
);

const TemplatesTab = () => (
  <>
    <SettingsBlock title="Default note template" hint="Larchat will use this template for new visits. You can override per-visit.">
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        {[
          { n: 'Standard SOAP · IM', d: 'HPI · Exam · A&P · Plan', sel: true },
          { n: 'Diabetes-focused f/u', d: 'A1c trend · Meds · Foot/eye · Plan' },
          { n: 'Annual wellness · Medicare AWV', d: 'HRA · Screenings · ACP · Care plan' },
          { n: 'New patient', d: 'CC · HPI · Full ROS · Past med Hx · Plan' },
        ].map((t: any) => (
          <label key={t.n} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '12px 14px', border: `${t.sel ? 2 : 1}px solid ${t.sel ? c.accent : c.hair2}`, borderRadius: 10, cursor: 'pointer' }}>
            <input type="radio" defaultChecked={t.sel} style={{ accentColor: c.accent, marginTop: 2 }} />
            <div>
              <div style={{ fontSize: 13, fontWeight: 500, color: c.ink }}>{t.n}</div>
              <div style={{ fontSize: 11, color: c.ink3, fontFamily: mono, marginTop: 2 }}>{t.d}</div>
            </div>
          </label>
        ))}
      </div>
    </SettingsBlock>
    <SettingsBlock title="Writing style" hint="How Larchat phrases the note in your voice.">
      <Slider label="Conciseness" left="Verbose" right="Terse" value={68} />
      <Slider label="Formality" left="Conversational" right="Formal · clinical" value={82} />
      <Slider label="Explanation depth" left="Bullet points only" right="Full clinical reasoning" value={50} />
    </SettingsBlock>
    <SettingsBlock title="Auto-include in every note" hint="Sections Larchat will always populate, even if not discussed.">
      {[
        { l: 'Vitals from EHR', on: true },
        { l: 'Active medications list', on: true },
        { l: 'Recent labs (last 90 days)', on: true },
        { l: 'Open HCC opportunities flagged', on: true },
        { l: 'Care gaps + screening reminders', on: false },
        { l: 'Patient education summary (PVS)', on: true },
      ].map((row, i) => <Toggle key={i} label={row.l} on={row.on} />)}
    </SettingsBlock>
  </>
);
const ProfileTab = () => (
  <SettingsBlock title="Your profile" hint="Used in note signatures and clinician identification.">
    <Field label="Full name" value="Dr. Anna Lin" />
    <Field label="Credentials" value="MD, FACP" />
    <Field label="NPI" value="1234567890" mono />
    <Field label="DEA" value="BL••••42" mono />
    <Field label="Email" value="alin@mercy.health" />
    <Field label="Default location" value="Mercy Internal Medicine · Bldg C, Rm 214" />
  </SettingsBlock>
);
const SpecialtyTab = () => (
  <SettingsBlock title="Clinical specialty" hint="Tunes vocabulary, expected sections, and HCC priorities.">
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
      {[
        { n: 'Internal medicine', d: 'Adult primary care', sel: true },
        { n: 'Family medicine', d: 'Across age groups' },
        { n: 'Cardiology', d: 'CV-focused vocabulary' },
        { n: 'Endocrinology', d: 'DM, thyroid, metabolic' },
      ].map((s: any) => (
        <label key={s.n} style={{ display: 'flex', gap: 10, padding: '12px 14px', border: `${s.sel ? 2 : 1}px solid ${s.sel ? c.accent : c.hair2}`, borderRadius: 10, cursor: 'pointer' }}>
          <input type="radio" defaultChecked={s.sel} style={{ accentColor: c.accent, marginTop: 2 }} />
          <div><div style={{ fontSize: 13, fontWeight: 500, color: c.ink }}>{s.n}</div><div style={{ fontSize: 11, color: c.ink3, fontFamily: mono, marginTop: 2 }}>{s.d}</div></div>
        </label>
      ))}
    </div>
  </SettingsBlock>
);
const VoiceTab = () => (
  <>
    <SettingsBlock title="Microphones" hint="Audio is processed on-device. Raw audio never leaves your computer.">
      <Field label="Default mic" value="MacBook Pro Microphone" />
      <Field label="Phone pairing" value="iPhone 15 · paired · last used 12 min ago" mono />
      <Toggle label="Auto-mute when patient leaves the room" on={true} />
      <Toggle label="Detect multiple speakers (diarization)" on={true} />
      <Toggle label="Filter background noise" on={true} />
    </SettingsBlock>
    <SettingsBlock title="Wake word" hint='Say "Hey Larchat" to start a visit hands-free.'>
      <Toggle label="Enable wake word" on={false} />
    </SettingsBlock>
  </>
);
const AiTab = () => (
  <SettingsBlock title="How Larchat behaves when uncertain" hint="Govern the AI's risk tolerance.">
    {[
      { l: 'Flag low-confidence findings (under 70%)', on: true },
      { l: 'Never auto-add HCC codes — always require my confirmation', on: true },
      { l: 'Show citation timestamps inline in the note', on: true },
      { l: 'Ask before regenerating a section I\'ve edited', on: true },
      { l: 'Suggest care gaps from EHR problem list', on: false },
    ].map((r, i) => <Toggle key={i} label={r.l} on={r.on} />)}
  </SettingsBlock>
);
const TeamTab = () => (
  <SettingsBlock title="Team & co-signers" hint="Residents and fellows route through their attendings.">
    {[
      { n: 'Dr. Anna Lin', r: 'Attending · Internal medicine', you: true },
      { n: 'Dr. Priya Hassan', r: 'Attending · co-signer' },
      { n: 'Dr. Marcus Patel', r: 'Resident PGY-3 · routes to Dr. Lin' },
      { n: 'Sarah Okafor, RN', r: 'Care coordinator' },
    ].map((m: any, i) => (
      <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 0', borderTop: i ? `1px solid ${c.hair}` : 'none' }}>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <Avatar name={m.n} size={30} hue={(i * 60) % 360} />
          <div><div style={{ fontSize: 13, fontWeight: 500 }}>{m.n} {m.you && <Tag mono>YOU</Tag>}</div><div style={{ fontSize: 11, color: c.ink3, fontFamily: mono }}>{m.r}</div></div>
        </div>
        <Btn kind="ghost">Manage</Btn>
      </div>
    ))}
  </SettingsBlock>
);
const SecurityTab = () => (
  <>
    <SettingsBlock title="Compliance & encryption">
      {[{ l: 'SOC 2 Type II', v: 'Audited · Q1 2026' }, { l: 'HIPAA', v: 'BAA on file' }, { l: 'HITRUST', v: 'r2 certified' }, { l: 'Audio encryption', v: 'AES-256 at rest · TLS 1.3 in transit' }, { l: 'Data residency', v: 'US-East · your tenant' }].map((r) => (
        <Field key={r.l} label={r.l} value={r.v} mono />
      ))}
    </SettingsBlock>
    <SettingsBlock title="Sign-in">
      <Toggle label="Require Touch ID for note signing" on={true} />
      <Toggle label="Auto-lock after 10 minutes of inactivity" on={true} />
      <Toggle label="SSO via Mercy Health Okta" on={true} />
    </SettingsBlock>
  </>
);
const BillingTab = () => (
  <SettingsBlock title="Plan" hint="Mercy Health enterprise license.">
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 16px', background: c.tint, borderRadius: 10, marginBottom: 12 }}>
      <div>
        <div style={{ fontSize: 14, fontWeight: 500 }}>Enterprise · unlimited visits</div>
        <div style={{ fontSize: 11, color: c.ink3, fontFamily: mono, marginTop: 3 }}>RENEWS 04.30.2027 · BILLED TO MERCY HEALTH</div>
      </div>
      <Tag kind="ok" mono>ACTIVE</Tag>
    </div>
    <Field label="Notes this month" value="241" mono />
    <Field label="Avg. drafts/day" value="12" mono />
    <Field label="Last invoice" value="04.01.2026 · $0 (enterprise)" mono />
  </SettingsBlock>
);
const EhrTab = () => (
  <SettingsBlock title="EHR integrations" hint="Larchat can post notes, pull problem lists, and queue orders.">
    {[
      { n: 'Epic · Mercy Health', s: 'Connected · NPI 1234567890', kind: 'ok' },
      { n: 'Cerner · Sandbox', s: 'Available — connect to test', kind: 'info' },
      { n: 'Athenahealth', s: 'Not connected', kind: 'neutral' },
      { n: 'eClinicalWorks', s: 'Not connected', kind: 'neutral' },
      { n: 'NextGen', s: 'Not connected', kind: 'neutral' },
    ].map((e: any, i) => (
      <div key={e.n} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 0', borderTop: i ? `1px solid ${c.hair}` : 'none' }}>
        <div>
          <div style={{ fontSize: 13, fontWeight: 500, color: c.ink }}>{e.n}</div>
          <div style={{ fontSize: 11, color: c.ink3, fontFamily: mono }}>{e.s}</div>
        </div>
        <Btn kind={e.kind === 'ok' ? 'ghost' : 'secondary'}>{e.kind === 'ok' ? 'Manage' : 'Connect'}</Btn>
      </div>
    ))}
  </SettingsBlock>
);

function Settings() {
  const [tab, setTab] = React.useState('templates');
  const tabs = [
    { id: 'profile', l: 'Profile' },
    { id: 'templates', l: 'Note templates' },
    { id: 'specialty', l: 'Specialty' },
    { id: 'voice', l: 'Voice & audio' },
    { id: 'ai', l: 'AI behavior' },
    { id: 'ehr', l: 'EHR integrations' },
    { id: 'team', l: 'Team' },
    { id: 'security', l: 'Security' },
    { id: 'billing', l: 'Billing' },
  ];
  return (
    <>
      <TopBar title="Settings" subtitle={tabs.find((t) => t.id === tab)!.l} right={<Btn kind="primary" icon="check">Save changes</Btn>} />
      <div style={{ flex: 1, overflow: 'auto', padding: '24px 28px', display: 'grid', gridTemplateColumns: '200px 1fr', gap: 24 }}>
        <nav style={{ display: 'flex', flexDirection: 'column', gap: 2, position: 'sticky', top: 0, alignSelf: 'start' }}>
          {tabs.map((t) => (
            <a key={t.id} onClick={() => setTab(t.id)} style={{ padding: '8px 12px', borderRadius: 6, fontSize: 12.5, fontWeight: tab === t.id ? 500 : 400, color: tab === t.id ? c.ink : c.ink2, background: tab === t.id ? c.tint : 'transparent', cursor: 'pointer' }}>{t.l}</a>
          ))}
        </nav>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18, maxWidth: 720 }}>
          {tab === 'profile' && <ProfileTab />}
          {tab === 'specialty' && <SpecialtyTab />}
          {tab === 'voice' && <VoiceTab />}
          {tab === 'ai' && <AiTab />}
          {tab === 'team' && <TeamTab />}
          {tab === 'security' && <SecurityTab />}
          {tab === 'billing' && <BillingTab />}
          {tab === 'ehr' && <EhrTab />}
          {tab === 'templates' && <TemplatesTab />}
        </div>
      </div>
    </>
  );
}

// ── 10. ADMIN / COMPLIANCE DASHBOARD ──────────────────────────────
function Admin() {
  return (
    <>
      <TopBar title="Compliance · Coding team view" subtitle="Mercy Health · Internal medicine · April 2026" right={<>
        <Btn icon="cal" kind="secondary">April 2026</Btn>
        <Btn icon="send" kind="ghost">Export audit pack</Btn>
      </>} />
      <div style={{ flex: 1, overflow: 'auto', padding: '24px 28px' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 12, marginBottom: 22 }}>
          {[
            { l: 'NOTES SIGNED', v: '4,217', d: '↑ 12% MoM', tone: c.ok },
            { l: 'AVG. CHART TIME', v: '38m', d: '↓ from 2.7h baseline', tone: c.ok },
            { l: 'HCC RECAPTURE', v: '94.2%', d: 'vs. 71% pre-Larchat', tone: c.ok },
            { l: 'FLAGGED CODES', v: '47', d: 'across 12 clinicians', tone: c.warn },
            { l: 'EST. RAF LIFT', v: '+0.214', d: 'panel average', tone: c.ok },
          ].map((s, i) => (
            <div key={i} style={{ background: c.panel, border: `1px solid ${c.hair}`, borderRadius: 10, padding: '14px 16px' }}>
              <div style={{ fontSize: 10, color: c.ink3, fontFamily: mono, letterSpacing: 0.6, marginBottom: 6 }}>{s.l}</div>
              <div style={{ fontSize: 22, fontWeight: 500, color: c.ink, letterSpacing: -0.5 }}>{s.v}</div>
              <div style={{ fontSize: 11, color: s.tone, marginTop: 2 }}>{s.d}</div>
            </div>
          ))}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr', gap: 16 }}>
          <div style={{ background: c.panel, border: `1px solid ${c.hair}`, borderRadius: 12, padding: '20px 24px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 16 }}>
              <h3 style={{ margin: 0, fontSize: 13, fontWeight: 600, color: c.ink }}>Charting time saved · daily</h3>
              <span style={{ fontSize: 11, color: c.ink3, fontFamily: mono }}>30 days · all clinicians</span>
            </div>
            <svg width="100%" height="180" viewBox="0 0 600 180" preserveAspectRatio="none">
              <line x1="0" y1="40" x2="600" y2="40" stroke={c.hair} strokeDasharray="4 4" />
              <line x1="0" y1="90" x2="600" y2="90" stroke={c.hair} strokeDasharray="4 4" />
              <line x1="0" y1="140" x2="600" y2="140" stroke={c.hair} strokeDasharray="4 4" />
              {Array.from({ length: 30 }).map((_, i) => {
                const h = 30 + Math.abs(Math.sin(i * 0.6) * 60) + Math.abs(Math.cos(i * 0.3) * 30) + i * 0.8;
                const x = (i / 29) * 580 + 10;
                return <rect key={i} x={x - 7} y={170 - h} width={14} height={h} rx={2} fill={i === 29 ? c.accent : c.tint2} />;
              })}
              <text x="10" y="14" fontSize="10" fill={c.ink3} fontFamily="JetBrains Mono">3h</text>
              <text x="10" y="64" fontSize="10" fill={c.ink3} fontFamily="JetBrains Mono">2h</text>
              <text x="10" y="114" fontSize="10" fill={c.ink3} fontFamily="JetBrains Mono">1h</text>
            </svg>
            <div style={{ marginTop: 12, fontSize: 11.5, color: c.ink3 }}>
              Average <strong style={{ color: c.ok }}>2h 19m saved per clinician per day</strong>. 12,540 hours saved across the panel this month.
            </div>
          </div>

          <div style={{ background: c.panel, border: `1px solid ${c.hair}`, borderRadius: 12, padding: '20px 24px' }}>
            <h3 style={{ margin: '0 0 12px', fontSize: 13, fontWeight: 600, color: c.ink }}>Top RAF contributors · this month</h3>
            {[
              { n: 'CKD stage 4 (N18.4)', count: 84, lift: '+0.302' },
              { n: 'Diabetic polyneuropathy (E11.42)', count: 71, lift: '+0.302' },
              { n: 'MDD recurrent (F33.1)', count: 62, lift: '+0.395' },
              { n: 'Vascular disease, ASCVD (I25.10)', count: 58, lift: '+0.299' },
              { n: 'COPD severe (J44.9)', count: 41, lift: '+0.328' },
            ].map((r, i) => (
              <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 0', borderTop: i ? `1px solid ${c.hair}` : 'none' }}>
                <span style={{ fontSize: 12, color: c.ink, flex: 1, paddingRight: 8 }}>{r.n}</span>
                <span style={{ fontSize: 11, color: c.ink3, fontFamily: mono, marginRight: 10 }}>{r.count}×</span>
                <Tag kind="ok" mono>{r.lift}</Tag>
              </div>
            ))}
          </div>
        </div>

        <div style={{ background: c.panel, border: `1px solid ${c.hair}`, borderRadius: 12, padding: '20px 24px', marginTop: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 14 }}>
            <h3 style={{ margin: 0, fontSize: 13, fontWeight: 600, color: c.ink }}>Codes needing review · 47 flagged</h3>
            <Btn kind="ghost">Filter by clinician →</Btn>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 180px 100px 120px 140px 100px', padding: '8px 0', fontSize: 10, fontFamily: mono, letterSpacing: 0.6, color: c.ink3, borderBottom: `1px solid ${c.hair}`, textTransform: 'uppercase' }}>
            <span>Patient · Visit</span><span>Code</span><span>MEAT</span><span>Risk</span><span>Clinician</span><span>Status</span>
          </div>
          {[
            { p: 'Marcus Coleman · Apr 30', c: 'F33.1 · MDD', meat: 'M---', risk: '+$840', clin: 'Dr. Lin', st: 'In review' },
            { p: 'Eleanor Park · Apr 29', c: 'E11.22 · DM CKD', meat: 'MEA-', risk: '+$320', clin: 'Dr. Patel', st: 'Pending E&M' },
            { p: 'Hector Vela · Apr 28', c: 'J44.9 · COPD', meat: 'M-A-', risk: '+$610', clin: 'Dr. Hassan', st: 'Returned' },
            { p: 'Rosa Castellanos · Apr 27', c: 'I25.10 · ASCVD', meat: 'ME-T', risk: '+$420', clin: 'Dr. Lin', st: 'Pending sig.' },
          ].map((r, i) => (
            <div key={i} style={{ display: 'grid', gridTemplateColumns: '1fr 180px 100px 120px 140px 100px', padding: '12px 0', borderBottom: `1px solid ${c.hair}`, alignItems: 'center', fontSize: 12 }}>
              <span style={{ color: c.ink, fontWeight: 500 }}>{r.p}</span>
              <Tag kind="hcc" mono>{r.c}</Tag>
              <span style={{ fontFamily: mono, fontSize: 11.5, color: c.warn }}>{r.meat}</span>
              <span style={{ fontFamily: mono, fontSize: 12, color: c.ink2 }}>{r.risk}</span>
              <span style={{ color: c.ink2 }}>{r.clin}</span>
              <Tag kind="warn" mono>{r.st}</Tag>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

export const Screens610 = { CodeReview, Send, States, Settings, Admin };

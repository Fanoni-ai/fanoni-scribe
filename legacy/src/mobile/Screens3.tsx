import React, { useState } from 'react';
import { Icon } from './icons';
import { SOAP_MARIA, TRANSCRIPT_MARIA, VISITS_RECENT } from './data';
import { SignaturePad } from './Screens2';
import { Tabbar } from './Screens1';

type NavFn = (to: string, ctx?: Record<string, unknown>) => void;

function SoapNoteContent({ note }: { note: typeof SOAP_MARIA }) {
  return (
    <div>
      {note.sections.map(s => (
        <div className="soap-block" key={s.key}>
          <div className="soap-title-row">
            <h6>{s.title}</h6>
            <button className="edit-pill"><Icon.Edit style={{ width: 14, height: 14 }} /></button>
          </div>
          <p>{s.body}</p>
          {'codes' in s && s.codes && (
            <div className="icd-row">
              {s.codes.map(c => (
                <span key={c.code} className={'icd-pill ' + (c.confidence === 'med' ? 'med' : '')}>
                  <span className="conf-dot" /><code>{c.code}</code>{c.label}
                </span>
              ))}
            </div>
          )}
        </div>
      ))}
      <div style={{ fontSize: 11, color: 'var(--fg-4)', textAlign: 'center', padding: '20px 0 8px', fontFamily: 'var(--font-mono)' }}>
        Drafted by Fanoni · review before signing
      </div>
    </div>
  );
}

function TranscriptContent() {
  return (
    <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, padding: '4px 16px' }}>
      {TRANSCRIPT_MARIA.map((line, i) => (
        <div key={i} className={'tx-line ' + line.who}>
          <span className="who"><span className="dot" />{line.who === 'doctor' ? 'Dr. Hassan' : 'Maria'}<span className="t">{line.t}</span></span>
          <p>{line.text}</p>
        </div>
      ))}
      <div style={{ fontSize: 11, color: 'var(--fg-4)', textAlign: 'center', padding: '12px 0', fontFamily: 'var(--font-mono)' }}>
        Transcript trimmed · 14:32 total
      </div>
    </div>
  );
}

function SoapReview({ nav }: { nav: NavFn }) {
  const note = SOAP_MARIA;
  const [view, setView] = useState<'note' | 'transcript'>('note');
  return (
    <div className="mscreen mtop" style={{ background: 'var(--bg)' }}>
      <div className="mhead">
        <button onClick={() => nav('worklist')}><Icon.X /></button>
        <span className="title">Visit note</span>
        <button aria-label="More"><Icon.ChevD /></button>
      </div>
      <div style={{ padding: '0 20px 12px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
          <div className="avatar" style={{ width: 36, height: 36, fontSize: 12, borderRadius: 18, background: 'var(--surface-2)', border: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--fg-2)', fontWeight: 600 }}>{note.patient.initials}</div>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 15, fontWeight: 600 }}>{note.patient.name}</div>
            <div style={{ fontSize: 12, color: 'var(--fg-3)' }}>{note.recordedAt} · {note.duration}</div>
          </div>
          <span className="mchip draft">Draft</span>
        </div>
        <div style={{ display: 'flex', gap: 0, padding: 4, background: 'var(--surface-2)', borderRadius: 12 }}>
          {(['note', 'transcript'] as const).map(v => (
            <button key={v} onClick={() => setView(v)} style={{ flex: 1, padding: '8px 12px', borderRadius: 8, fontFamily: 'inherit', fontSize: 13, fontWeight: 500, background: view === v ? 'var(--surface)' : 'transparent', color: view === v ? 'var(--fg)' : 'var(--fg-3)', border: 'none', cursor: 'pointer', boxShadow: view === v ? 'var(--shadow-1)' : 'none', textTransform: 'capitalize' }}>{v === 'note' ? 'SOAP note' : 'Transcript'}</button>
          ))}
        </div>
      </div>
      <div className="mbody" style={{ paddingTop: 4 }}>
        {view === 'note' ? <SoapNoteContent note={note} /> : <TranscriptContent />}
      </div>
      <div className="mfoot">
        <button className="bigbtn" onClick={() => nav('sign')}><Icon.Send /> Review &amp; sign</button>
      </div>
    </div>
  );
}

function SendRow({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
      <div style={{ width: 80, fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--fg-3)', textTransform: 'uppercase', letterSpacing: '0.06em', paddingTop: 2 }}>{label}</div>
      <div style={{ flex: 1 }}>
        <div style={{ fontSize: 14, fontWeight: 500, color: tone === 'blue' ? 'var(--blue-600)' : 'var(--fg)' }}>{value}</div>
        {sub && <div style={{ fontSize: 12, color: 'var(--fg-3)' }}>{sub}</div>}
      </div>
    </div>
  );
}

function SignSend({ nav }: { nav: NavFn }) {
  const note = SOAP_MARIA;
  const [signed, setSigned] = useState(false);
  return (
    <div className="mscreen mtop" style={{ background: 'var(--surface)' }}>
      <div className="mhead">
        <button onClick={() => nav('review')}><Icon.ChevL /></button>
        <span className="title">Sign &amp; send</span>
        <button style={{ visibility: 'hidden' }} />
      </div>
      <div className="mbody">
        <div style={{ background: 'var(--surface-2)', borderRadius: 14, padding: 16, marginTop: 4 }}>
          <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--fg-3)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>You're about to send</div>
          <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <SendRow label="Patient" value={note.patient.name} sub={`DOB ${note.patient.dob} · MRN ${note.patient.mrn}`} />
            <SendRow label="Provider" value="Hassan Ali, MD" sub="NPI 1234567890" />
            <SendRow label="Visit" value={note.recordedAt} sub={`${note.duration} · acute bronchitis`} />
            <SendRow label="Destination" value="Epic — Mercy Health" sub="FHIR · live" tone="blue" />
          </div>
        </div>
        <div style={{ marginTop: 24 }}>
          <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--fg-3)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 8 }}>Provider signature</div>
          <SignaturePad signed={signed} onSign={() => setSigned(true)} onClear={() => setSigned(false)} />
          <div style={{ fontSize: 12, color: 'var(--fg-3)', marginTop: 10, lineHeight: 1.5 }}>By signing, I attest that this note accurately reflects the encounter and any AI-generated content has been reviewed.</div>
        </div>
      </div>
      <div className="mfoot">
        <button className="bigbtn blue" disabled={!signed} style={{ opacity: signed ? 1 : 0.4 }} onClick={() => nav('confirm')}><Icon.Send /> Sign &amp; send to Epic</button>
      </div>
    </div>
  );
}

function Confirm({ nav }: { nav: NavFn }) {
  return (
    <div className="mscreen mtop" style={{ background: 'var(--surface)' }}>
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 32, textAlign: 'center' }}>
        <div style={{ width: 96, height: 96, borderRadius: 48, background: 'var(--success-bg)', color: 'var(--success)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M5 13l4 4 10-12" /></svg>
        </div>
        <h2 style={{ fontSize: 26, fontWeight: 600, letterSpacing: '-0.015em', margin: '32px 0 12px' }}>Sent to <span style={{ fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontWeight: 400, color: 'var(--brand-700)' }}>Epic.</span></h2>
        <p style={{ fontSize: 14, color: 'var(--fg-2)', margin: '0 0 4px', lineHeight: 1.5, maxWidth: 280 }}>Maria Reyes' visit note is now in her chart. The audio recording will be deleted in 30 days.</p>
        <div style={{ marginTop: 24, padding: '12px 16px', background: 'var(--surface-2)', borderRadius: 12, fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--fg-3)' }}>Confirmation · EPC-2026-05-15-2814</div>
      </div>
      <div className="mfoot"><button className="bigbtn" onClick={() => nav('worklist')}>Back to worklist</button></div>
    </div>
  );
}

function VisitRow({ v, onClick }: { v: (typeof VISITS_RECENT)[0]; onClick: () => void }) {
  return (
    <div className="row" onClick={onClick}>
      <div className="avatar"><Icon.Doc style={{ color: 'var(--fg-3)' }} /></div>
      <div className="row-main">
        <div className="row-name">{v.patient}</div>
        <div className="row-meta">{v.when}{v.duration ? ' · ' + v.duration : ''}</div>
      </div>
      <span className={'mchip ' + v.status}>{v.status[0].toUpperCase() + v.status.slice(1)}</span>
    </div>
  );
}

function History({ nav, android }: { nav: NavFn; android?: boolean }) {
  return (
    <div className={'mscreen ' + (android ? 'mtop-android' : 'mtop')}>
      <div className="mhead">
        <button style={{ visibility: 'hidden' }} />
        <span className="title">History</span>
        <button><Icon.Search /></button>
      </div>
      <div className="mbody">
        <div className="section-label"><span>Today</span></div>
        <div className="mlist">
          {VISITS_RECENT.filter(v => v.when.includes('Today')).map(v => (
            <VisitRow key={v.id} v={v} onClick={() => v.status === 'draft' ? nav('review') : nav('past', { visitId: v.id })} />
          ))}
        </div>
        <div className="section-label"><span>Yesterday</span></div>
        <div className="mlist">
          {VISITS_RECENT.filter(v => v.when.includes('Yesterday')).map(v => (
            <VisitRow key={v.id} v={v} onClick={() => nav('past', { visitId: v.id })} />
          ))}
        </div>
      </div>
      <Tabbar nav={nav} active="history" />
    </div>
  );
}

function PastNote({ nav }: { nav: NavFn }) {
  const note = SOAP_MARIA;
  return (
    <div className="mscreen mtop">
      <div className="mhead">
        <button onClick={() => nav('history')}><Icon.ChevL /></button>
        <span className="title">Visit note</span>
        <button aria-label="More"><Icon.ChevD /></button>
      </div>
      <div className="mbody">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 4, marginBottom: 14 }}>
          <div>
            <div style={{ fontSize: 16, fontWeight: 600 }}>{note.patient.name}</div>
            <div style={{ fontSize: 12, color: 'var(--fg-3)' }}>Yesterday · 4:20 PM · {note.duration}</div>
          </div>
          <span className="mchip signed">Signed</span>
        </div>
        <SoapNoteContent note={note} />
      </div>
    </div>
  );
}

function Stat({ n, l, mono }: { n: string; l: string; mono?: boolean }) {
  return (
    <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, padding: 14, textAlign: 'center' }}>
      <div style={{ fontFamily: mono ? 'var(--font-mono)' : 'inherit', fontSize: 22, fontWeight: 600, letterSpacing: '-0.01em' }}>{n}</div>
      <div style={{ fontSize: 11, color: 'var(--fg-3)', marginTop: 4, fontFamily: 'var(--font-mono)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>{l}</div>
    </div>
  );
}

function ProfileRow({ icon, label, last, danger, onClick }: { icon: React.ReactNode; label: string; last?: boolean; danger?: boolean; onClick?: () => void }) {
  return (
    <button onClick={onClick} style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px', border: 'none', borderBottom: last ? 'none' : '1px solid var(--hairline)', background: 'transparent', color: danger ? 'var(--danger)' : 'var(--fg)', fontFamily: 'inherit', fontSize: 15, cursor: 'pointer', textAlign: 'left' }}>
      <span style={{ color: danger ? 'var(--danger)' : 'var(--fg-3)' }}>{icon}</span>
      <span style={{ flex: 1 }}>{label}</span>
      {!danger && <Icon.ChevR style={{ color: 'var(--fg-4)' }} />}
    </button>
  );
}

function Profile({ nav, android }: { nav: NavFn; android?: boolean }) {
  return (
    <div className={'mscreen ' + (android ? 'mtop-android' : 'mtop')}>
      <div className="mhead">
        <button style={{ visibility: 'hidden' }} />
        <span className="title">Profile</span>
        <button onClick={() => nav('settings')}><Icon.Settings /></button>
      </div>
      <div className="mbody">
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '20px 0 24px' }}>
          <div style={{ width: 84, height: 84, borderRadius: 42, background: 'var(--brand-900)', color: 'var(--on-brand)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 28, fontWeight: 600 }}>HA</div>
          <div style={{ marginTop: 14, fontSize: 22, fontWeight: 600, letterSpacing: '-0.01em' }}>Hassan Ali, MD</div>
          <div style={{ fontSize: 13, color: 'var(--fg-3)', marginTop: 4 }}>Internal Medicine · Mercy Health</div>
          <div style={{ marginTop: 12, display: 'flex', gap: 8 }}>
            <span className="mchip" style={{ background: 'var(--surface-2)', color: 'var(--fg-2)' }}>NPI 1234567890</span>
            <span className="mchip" style={{ background: 'var(--surface-2)', color: 'var(--fg-2)' }}>DEA active</span>
          </div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
          <Stat n="142" l="This week" />
          <Stat n="11:42" l="Avg visit" mono />
          <Stat n="1:48" l="Avg note" mono />
        </div>
        <div className="section-label"><span>Account</span></div>
        <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, overflow: 'hidden' }}>
          <ProfileRow icon={<Icon.Settings />} label="Settings" onClick={() => nav('settings')} />
          <ProfileRow icon={<Icon.Shield />} label="Privacy & security" />
          <ProfileRow icon={<Icon.Doc />} label="Templates" />
          <ProfileRow icon={<Icon.Lock />} label="Sign out" last danger />
        </div>
      </div>
      <Tabbar nav={nav} active="profile" />
    </div>
  );
}

function ToggleRow({ label, sub, value, onChange, disabled }: { label: string; sub?: string; value: boolean; onChange?: (v: boolean) => void; disabled?: boolean }) {
  const [v, setV] = useState(value);
  const toggle = () => { if (disabled) return; const next = !v; setV(next); onChange?.(next); };
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px' }}>
      <div style={{ flex: 1 }}>
        <div style={{ fontSize: 15 }}>{label}</div>
        {sub && <div style={{ fontSize: 12, color: 'var(--fg-3)', marginTop: 2 }}>{sub}</div>}
      </div>
      <button onClick={toggle} disabled={disabled} style={{ width: 44, height: 26, borderRadius: 13, padding: 2, border: 'none', background: v ? 'var(--blue-600)' : 'var(--surface-3)', opacity: disabled ? 0.5 : 1, cursor: disabled ? 'default' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: v ? 'flex-end' : 'flex-start', transition: '180ms ease' }}>
        <span style={{ width: 22, height: 22, borderRadius: 11, background: 'white', boxShadow: '0 1px 3px rgba(0,0,0,0.2)' }} />
      </button>
    </div>
  );
}

function SegRow({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: [string, string][] }) {
  return (
    <div style={{ padding: '14px 16px' }}>
      <div style={{ fontSize: 15, marginBottom: 8 }}>{label}</div>
      <div style={{ display: 'flex', gap: 0, padding: 3, background: 'var(--surface-2)', borderRadius: 10 }}>
        {options.map(([k, lbl]) => (
          <button key={k} onClick={() => onChange(k)} style={{ flex: 1, padding: '6px 8px', borderRadius: 8, border: 'none', fontFamily: 'inherit', fontSize: 12, background: value === k ? 'var(--surface)' : 'transparent', color: value === k ? 'var(--fg)' : 'var(--fg-3)', boxShadow: value === k ? 'var(--shadow-1)' : 'none', cursor: 'pointer' }}>{lbl}</button>
        ))}
      </div>
    </div>
  );
}

function LinkRow({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px', cursor: 'pointer' }}>
      <div style={{ flex: 1, fontSize: 15 }}>{label}</div>
      <span style={{ fontSize: 13, color: 'var(--fg-3)' }}>{value}</span>
      <Icon.ChevR style={{ color: 'var(--fg-4)' }} />
    </div>
  );
}

function SettingGroup({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, overflow: 'hidden' }}>
      {React.Children.map(children, (c, i) => (
        <div style={{ borderTop: i ? '1px solid var(--hairline)' : 'none' }}>{c}</div>
      ))}
    </div>
  );
}

function Settings({ nav }: { nav: NavFn }) {
  const [audio, setAudio] = useState('hd');
  const [notif, setNotif] = useState(true);
  return (
    <div className="mscreen mtop">
      <div className="mhead">
        <button onClick={() => nav('profile')}><Icon.ChevL /></button>
        <span className="title">Settings</span>
        <button style={{ visibility: 'hidden' }} />
      </div>
      <div className="mbody">
        <div className="section-label"><span>Recording</span></div>
        <SettingGroup>
          <SegRow label="Audio quality" value={audio} onChange={setAudio} options={[['sd','Standard'],['hd','High'],['lossless','Lossless']]} />
          <ToggleRow label="Auto-pause on phone call" sub="Pauses recording if a call comes in" value={true} />
          <ToggleRow label="Save audio for 30 days" sub="Required for compliance review" value={true} disabled />
        </SettingGroup>
        <div className="section-label"><span>Notifications</span></div>
        <SettingGroup>
          <ToggleRow label="Note ready" sub="When a draft is processed" value={notif} onChange={setNotif} />
          <ToggleRow label="Unsigned reminders" sub="Daily at 5 PM" value={true} />
        </SettingGroup>
        <div className="section-label"><span>Consent</span></div>
        <SettingGroup>
          <LinkRow label="Consent template" value="Standard · Maryland" />
          <LinkRow label="Default language" value="English" />
        </SettingGroup>
        <div style={{ marginTop: 32, padding: '0 4px', fontSize: 12, color: 'var(--fg-4)', fontFamily: 'var(--font-mono)', textAlign: 'center' }}>Fanoni Scribe · v1.4.2 · Build 8821</div>
      </div>
    </div>
  );
}

export { SoapReview, SignSend, Confirm, History, PastNote, Profile, Settings };

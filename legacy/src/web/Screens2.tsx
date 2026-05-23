import { useState, useRef } from 'react';
import { Icon } from '../mobile/icons';
import { PERSONAS, SOAP_MARIA, TRANSCRIPT_MARIA } from '../mobile/data';
import { Topbar } from './Screens1';

type NavFn = (to: string, ctx?: Record<string, unknown>) => void;

// ─────────────────────────────────────────────────────────────
// VISIT DETAIL
// ─────────────────────────────────────────────────────────────
export function VisitDetail({ nav }: { nav: NavFn }) {
  const note = SOAP_MARIA;
  const [playing, setPlaying] = useState(false);
  const [cursor, setCursor] = useState(180);
  const [editing, setEditing] = useState(false);
  const [dirty, setDirty] = useState(false);
  const total = 14 * 60 + 32;

  useState(() => {
    if (!playing) return;
    const id = setInterval(() => setCursor(c => Math.min(c + 1, total)), 1000);
    return () => clearInterval(id);
  });

  return (
    <>
      <Topbar
        crumb={
          <>
            <a href="#" onClick={(e) => { e.preventDefault(); nav('visits'); }} style={{ color: 'inherit', textDecoration: 'none' }}>
              Visits
            </a>{' '}
            · Today 10:30 AM
          </>
        }
        title={note.patient.name}
        action={
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <span className="wchip draft">Draft</span>
            {!editing ? (
              <>
                <button className="btn btn-sm" onClick={() => setEditing(true)}>
                  <Icon.Edit style={{ width: 13, height: 13 }} /> Edit
                </button>
                <button className="btn btn-blue btn-sm">
                  <Icon.Send style={{ width: 14, height: 14 }} /> Sign &amp; send
                </button>
              </>
            ) : (
              <>
                <button className="btn btn-sm" onClick={() => { setEditing(false); setDirty(false); }}>Cancel</button>
                <button
                  className="btn btn-primary btn-sm"
                  disabled={!dirty}
                  style={{ opacity: dirty ? 1 : 0.5 }}
                  onClick={() => { setEditing(false); setDirty(false); }}
                >
                  Save changes
                </button>
              </>
            )}
          </div>
        }
      />
      <div className="page" style={{ paddingTop: 20 }}>
        {editing && (
          <div style={{
            display: 'flex', alignItems: 'center', gap: 12,
            padding: '10px 16px', marginBottom: 16,
            background: 'var(--blue-50)', borderRadius: 10,
            border: '1px solid transparent',
          }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, color: 'var(--blue-700)', fontWeight: 600 }}>
              <Icon.Edit style={{ width: 14, height: 14 }} /> Editing
            </span>
            <span style={{ fontSize: 12, color: 'var(--fg-2)' }}>
              Click any section to edit. Changes are tracked and shown in the audit log on save.
            </span>
            <span style={{ marginLeft: 'auto', fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--fg-3)' }}>
              {dirty ? '● unsaved' : 'no changes'}
            </span>
          </div>
        )}

        {/* Patient banner */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 16, padding: '16px 20px', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14 }}>
          <div className="wavatar" style={{ width: 44, height: 44, fontSize: 14, cursor: 'pointer' }} onClick={() => nav('patient')}>
            {note.patient.initials}
          </div>
          <div style={{ flex: 1, cursor: 'pointer' }} onClick={() => nav('patient')}>
            <div style={{ fontSize: 16, fontWeight: 600 }}>{note.patient.name}</div>
            <div style={{ fontSize: 12, color: 'var(--fg-3)' }}>
              {note.patient.sex} · {note.patient.age} · DOB {note.patient.dob} · MRN {note.patient.mrn}
            </div>
          </div>
          <Banner label="Allergies" value="Penicillin" tone="warn" />
          <Banner label="Conditions" value="HTN, Hyperlipidemia" />
          <Banner label="Provider" value="Hassan Ali, MD" />
          <Banner label="Duration" value={note.duration} mono />
        </div>

        {/* Audio scrub */}
        <div className="audio-player">
          <button className="play" onClick={() => setPlaying(p => !p)}>
            {playing ? <Icon.Pause /> : <Icon.Play />}
          </button>
          <span className="time">{formatTimeWeb(cursor)}</span>
          <Scrubber duration={total} cursor={cursor} onSeek={setCursor} />
          <span className="time" style={{ textAlign: 'right' }}>{formatTimeWeb(total)}</span>
          <span style={{ width: 1, height: 24, background: 'var(--border)' }} />
          <button className="btn btn-sm" style={{ height: 32 }}>1.0×</button>
          <button className="btn btn-sm" style={{ height: 32 }}><Icon.Wave style={{ width: 14, height: 14 }} /></button>
        </div>

        {/* Two-panel */}
        <div className="visit-detail">
          {/* Left: transcript */}
          <div className="pane">
            <div className="pane-head">
              <h3>Transcript</h3>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 11, color: 'var(--blue-600)' }}>
                  <span style={{ width: 5, height: 5, borderRadius: 3, background: 'var(--blue-600)' }} /> Dr. Hassan
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 11, color: 'var(--sage-700)' }}>
                  <span style={{ width: 5, height: 5, borderRadius: 3, background: 'var(--sage-700)' }} /> Maria
                </span>
                <button className="btn btn-sm" style={{ height: 28 }}>Copy</button>
              </div>
            </div>
            <div className="pane-body">
              {TRANSCRIPT_MARIA.map((line, i) => (
                <div key={i} className={'wtx-line ' + line.who}>
                  <div className="wtx-meta">
                    <span className="wtx-who">
                      <span className="dot" />{line.who === 'doctor' ? 'Dr. Hassan' : 'Maria'}
                    </span>
                    <span className="wtx-time">{line.t}</span>
                  </div>
                  <p>
                    {line.text.split(' ').map((w, j) => (
                      <span key={j} className="word" onClick={() => setCursor(timeToSecs(line.t))}>{w}{' '}</span>
                    ))}
                  </p>
                </div>
              ))}
              <div style={{ textAlign: 'center', padding: '20px 0 4px', fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--fg-4)' }}>
                Showing 00:00 — 00:58 · {total - 58}s remaining
              </div>
            </div>
          </div>

          {/* Right: SOAP */}
          <div className="pane">
            <div className="pane-head">
              <h3>SOAP note</h3>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--fg-3)' }}>Standard SOAP · v2.1</span>
                {!editing && (
                  <button className="btn btn-sm" style={{ height: 28 }} onClick={() => setEditing(true)}>
                    <Icon.Edit style={{ width: 13, height: 13 }} /> Edit
                  </button>
                )}
              </div>
            </div>
            <div className="pane-body">
              {note.sections.map(s => (
                <div
                  className="wsoap"
                  key={s.key}
                  style={editing ? { padding: 12, margin: '-12px -12px 10px', borderRadius: 10, transition: 'background 120ms', border: '1px dashed var(--border)' } : {}}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                    <h5 style={{ margin: 0 }}>{s.title}</h5>
                    {editing && (
                      <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10, color: 'var(--fg-4)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                        click to edit
                      </span>
                    )}
                  </div>
                  <p
                    contentEditable={editing}
                    suppressContentEditableWarning
                    onInput={() => setDirty(true)}
                    style={editing ? { outline: 'none', cursor: 'text', minHeight: 22, padding: 6, margin: '0 -6px', borderRadius: 6, background: 'var(--surface-2)' } : {}}
                  >
                    {s.body}
                  </p>
                  {'codes' in s && s.codes && (
                    <div className="icd-row">
                      {s.codes.map(c => (
                        <span key={c.code} className={'icd-pill ' + (c.confidence === 'med' ? 'med' : '')}>
                          <span className="conf-dot" />
                          <code>{c.code}</code>{c.label}
                          {editing && (
                            <button
                              style={{ marginLeft: 4, background: 'none', border: 'none', cursor: 'pointer', color: 'var(--fg-4)', display: 'inline-flex' }}
                              onClick={() => setDirty(true)}
                            >
                              <Icon.X style={{ width: 10, height: 10 }} />
                            </button>
                          )}
                        </span>
                      ))}
                      {editing && (
                        <button
                          onClick={() => setDirty(true)}
                          style={{
                            display: 'inline-flex', alignItems: 'center', gap: 4,
                            padding: '3px 8px', borderRadius: 999,
                            background: 'transparent', border: '1px dashed var(--border-strong)',
                            color: 'var(--fg-3)', fontSize: 11, cursor: 'pointer', fontFamily: 'inherit',
                          }}
                        >
                          <Icon.Plus style={{ width: 10, height: 10 }} /> Add code
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ))}
              <div style={{ marginTop: 24, padding: 14, background: 'var(--surface-2)', borderRadius: 10, fontSize: 12, color: 'var(--fg-3)', lineHeight: 1.5 }}>
                <strong style={{ color: 'var(--fg-2)' }}>Confidence indicators</strong> — green dots are high confidence (model is sure); amber means review before signing.
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

function Banner({ label, value, tone, mono }: { label: string; value: string; tone?: string; mono?: boolean }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 2, paddingLeft: 16, borderLeft: '1px solid var(--hairline)' }}>
      <div style={{ fontFamily: 'var(--font-mono)', fontSize: 10, color: 'var(--fg-3)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>{label}</div>
      <div style={{ fontSize: 13, fontWeight: tone === 'warn' ? 600 : 500, color: tone === 'warn' ? 'var(--warning)' : 'var(--fg)', fontFamily: mono ? 'var(--font-mono)' : 'inherit' }}>
        {value}
      </div>
    </div>
  );
}

function Scrubber({ duration, cursor, onSeek }: { duration: number; cursor: number; onSeek: (s: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const bars = 80;
  const amps = Array.from({ length: bars }, (_, i) => {
    const seed = Math.sin(i * 0.83) * Math.cos(i * 1.7) + Math.sin(i * 0.4);
    return 0.2 + Math.abs(seed) * 0.45 + (i % 5 === 0 ? 0.15 : 0);
  });
  const playedTo = (cursor / duration) * bars;
  const handleClick = (e: React.MouseEvent) => {
    if (!ref.current) return;
    const r = ref.current.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    onSeek(Math.round(x * duration));
  };
  return (
    <div ref={ref} className="scrub" onClick={handleClick}>
      {amps.map((a, i) => (
        <span
          key={i}
          className={i < playedTo - 0.5 ? 'played' : (Math.abs(i - playedTo) < 0.6 ? 'cursor' : '')}
          style={{ height: `${a * 100}%`, minHeight: 4 }}
        />
      ))}
    </div>
  );
}

function formatTimeWeb(s: number) {
  const m = Math.floor(s / 60);
  return [m, s % 60].map(n => String(n).padStart(2, '0')).join(':');
}

function timeToSecs(t: string) {
  const parts = t.split(':').map(Number);
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return parts[0] * 60 + parts[1];
}

// ─────────────────────────────────────────────────────────────
// PATIENTS
// ─────────────────────────────────────────────────────────────
const PATIENT_ROWS = [
  { initials: 'MR', name: 'Maria Reyes',       meta: 'F · 45 · MRN 8842-117', last: 'Today',     visits: 8,  conditions: 'HTN, Hyperlipidemia' },
  { initials: 'JO', name: 'James Okafor',      meta: 'M · 62 · MRN 7110-882', last: 'Mar 4',     visits: 14, conditions: 'T2DM, CKD-2' },
  { initials: 'PS', name: 'Priya Subramanian', meta: 'F · 31 · MRN 9421-308', last: 'Jan 18',    visits: 5,  conditions: 'GAD' },
  { initials: 'LT', name: 'Lina Tanaka',       meta: 'F · 54 · MRN 6209-441', last: 'Today',     visits: 11, conditions: 'Hypothyroidism' },
  { initials: 'CB', name: 'Clara Bauer',       meta: 'F · 38 · MRN 4477-110', last: 'Yesterday', visits: 3,  conditions: '—' },
  { initials: 'AS', name: 'Adam Schroeder',    meta: 'M · 58 · MRN 8201-336', last: 'Yesterday', visits: 22, conditions: 'Chronic LBP' },
  { initials: 'MA', name: 'Mary Aleyamma',     meta: 'F · 71 · MRN 3380-552', last: 'Yesterday', visits: 18, conditions: 'T2DM, HTN, CAD' },
  { initials: 'RF', name: 'Robert Frost',      meta: 'M · 66 · MRN 1102-998', last: 'Yesterday', visits: 9,  conditions: 'HFrEF' },
  { initials: 'DC', name: 'David Choi',        meta: 'M · 49 · MRN 7733-204', last: 'May 13',    visits: 12, conditions: 'HTN' },
  { initials: 'AK', name: 'Anna Kovács',       meta: 'F · 28 · MRN 6611-040', last: 'May 13',    visits: 2,  conditions: 'Migraine' },
];

export function Patients({ nav }: { nav: NavFn }) {
  return (
    <>
      <Topbar crumb="Workspace" title="Patients" action={<button className="btn btn-primary btn-sm">Add patient</button>} />
      <div className="page">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
          <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            <div className="search" style={{ display: 'inline-flex', alignItems: 'center', gap: 8, height: 32, padding: '0 12px', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 8, color: 'var(--fg-3)', fontSize: 13, minWidth: 320 }}>
              <Icon.Search />
              <input placeholder="Search by name, DOB, or MRN" style={{ background: 'transparent', border: 'none', outline: 'none', fontSize: 13, color: 'var(--fg)', flex: 1, fontFamily: 'inherit' }} />
            </div>
            <span style={{ fontSize: 13, color: 'var(--fg-3)' }}>{PATIENT_ROWS.length} of 218 patients</span>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn btn-sm">All providers <Icon.ChevD style={{ width: 12, height: 12 }} /></button>
            <button className="btn btn-sm">Sort: Recent <Icon.ChevD style={{ width: 12, height: 12 }} /></button>
          </div>
        </div>

        <div className="wcard">
          <table className="wtable">
            <thead><tr><th>Patient</th><th>Conditions</th><th>Last visit</th><th>Total visits</th><th></th></tr></thead>
            <tbody>
              {PATIENT_ROWS.map((r, i) => (
                <tr key={i} onClick={() => nav('patient')}>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <span className="wavatar" style={{ width: 32, height: 32, fontSize: 12 }}>{r.initials}</span>
                      <div>
                        <div style={{ fontWeight: 500 }}>{r.name}</div>
                        <div style={{ fontSize: 11, color: 'var(--fg-3)' }}>{r.meta}</div>
                      </div>
                    </div>
                  </td>
                  <td style={{ color: 'var(--fg-2)' }}>{r.conditions}</td>
                  <td style={{ color: 'var(--fg-2)' }}>{r.last}</td>
                  <td style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--fg-2)' }}>{r.visits}</td>
                  <td style={{ width: 24 }}><Icon.ChevR style={{ color: 'var(--fg-4)', width: 16, height: 16 }} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}

// ─────────────────────────────────────────────────────────────
// TEAM
// ─────────────────────────────────────────────────────────────
const TEAM_MEMBERS = [
  { initials: 'HA', name: 'Hassan Ali, MD',    email: 'hassan@mercyhealth.org',   role: 'Provider · Admin',  last: 'Now',          status: 'active' },
  { initials: 'RM', name: 'Rachel Mensah, NP', email: 'rachel.m@mercyhealth.org', role: 'Nurse Practitioner', last: 'Today 9:20 AM', status: 'active' },
  { initials: 'JK', name: 'Jonathan Kim, MD',  email: 'jkim@mercyhealth.org',     role: 'Provider',          last: 'Today 8:45 AM', status: 'active' },
  { initials: 'SP', name: 'Sofia Petrov, MD',  email: 'spetrov@mercyhealth.org',  role: 'Provider',          last: 'Yesterday',     status: 'active' },
  { initials: 'TB', name: 'Tariq Bennett',     email: 'tbennett@mercyhealth.org', role: 'Read-only',         last: '3 days ago',    status: 'active' },
  { initials: 'IH', name: 'Inara Holland',     email: 'ihol@mercyhealth.org',     role: 'Admin',             last: 'Today 10:01 AM',status: 'active' },
  { initials: 'NF', name: 'noah.fern@…',        email: 'noah.fern@mercyhealth.org',role: 'Provider',          last: '—',             status: 'pending' },
];

export function Team({ nav: _nav }: { nav: NavFn }) {
  return (
    <>
      <Topbar crumb="Workspace" title="Team" action={<button className="btn btn-primary btn-sm"><Icon.Plus style={{ width: 14, height: 14 }} /> Invite</button>} />
      <div className="page">
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 16, marginBottom: 24 }}>
          <StatMini label="Members" value="6" />
          <StatMini label="Pending invites" value="1" />
          <StatMini label="Roles in use" value="4" sub="Provider, NP, Admin, Read-only" />
          <StatMini label="Seats" value="6 / 25" />
        </div>

        <div className="wcard">
          <div className="wcard-head"><h3>Members</h3></div>
          <table className="wtable">
            <thead><tr><th>Member</th><th>Role</th><th>Last active</th><th>Status</th><th></th></tr></thead>
            <tbody>
              {TEAM_MEMBERS.map((m, i) => (
                <tr key={i}>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <span className="wavatar" style={{ width: 32, height: 32, fontSize: 12 }}>{m.initials}</span>
                      <div>
                        <div style={{ fontWeight: 500 }}>{m.name}</div>
                        <div style={{ fontSize: 11, color: 'var(--fg-3)' }}>{m.email}</div>
                      </div>
                    </div>
                  </td>
                  <td style={{ color: 'var(--fg-2)' }}>{m.role}</td>
                  <td style={{ color: 'var(--fg-3)', fontSize: 12 }}>{m.last}</td>
                  <td>
                    {m.status === 'active'
                      ? <span className="wchip signed">Active</span>
                      : <span className="wchip processing">Pending</span>
                    }
                  </td>
                  <td style={{ width: 24 }}><Icon.ChevR style={{ color: 'var(--fg-4)', width: 16, height: 16 }} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}

export function StatMini({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="stat-card">
      <div className="stat-label">{label}</div>
      <div className="stat-value" style={{ fontSize: 24 }}>{value}</div>
      {sub && <div className="stat-trend">{sub}</div>}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// PATIENT PROFILE
// ─────────────────────────────────────────────────────────────
const VISIT_HISTORY = [
  { date: "Today",        time: '10:30 AM', reason: 'Productive cough x 3d',  provider: 'Hassan Ali, MD',    duration: '14:32', status: 'draft',  codes: 'J20.9, R05.9' },
  { date: "Sep 12 '25",  time: '11:00 AM', reason: 'Annual physical',         provider: 'Hassan Ali, MD',    duration: '22:18', status: 'signed', codes: 'Z00.00, E78.5, I10' },
  { date: "May 03 '25",  time: '03:45 PM', reason: 'URI symptoms',            provider: 'Sofia Petrov, MD',  duration: '09:22', status: 'signed', codes: 'J06.9' },
  { date: "Feb 14 '25",  time: '10:15 AM', reason: 'HTN medication review',   provider: 'Hassan Ali, MD',    duration: '11:48', status: 'signed', codes: 'I10' },
  { date: "Nov 22 '24",  time: '02:00 PM', reason: 'Lipid panel follow-up',   provider: 'Hassan Ali, MD',    duration: '13:12', status: 'signed', codes: 'E78.5' },
  { date: "Aug 08 '24",  time: '09:30 AM', reason: 'Anxiety, situational',    provider: 'Rachel Mensah, NP', duration: '18:04', status: 'signed', codes: 'F41.9' },
  { date: "May 17 '24",  time: '04:20 PM', reason: 'Sprained ankle, R',       provider: 'Jonathan Kim, MD',  duration: '08:36', status: 'signed', codes: 'S93.401A' },
  { date: "Feb 01 '24",  time: '11:30 AM', reason: 'Annual physical',         provider: 'Hassan Ali, MD',    duration: '24:50', status: 'signed', codes: 'Z00.00' },
];

type VisitRow = typeof VISIT_HISTORY[0];

export function PatientProfile({ nav }: { nav: NavFn }) {
  const p = PERSONAS[0];
  const [tab, setTab] = useState('overview');

  return (
    <>
      <Topbar
        crumb={
          <>
            <a href="#" onClick={(e) => { e.preventDefault(); nav('patients'); }} style={{ color: 'inherit', textDecoration: 'none' }}>Patients</a>
            {' · '}{p.name}
          </>
        }
        title={p.name}
        action={
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn btn-sm">Export chart</button>
            <button className="btn btn-primary btn-sm">New visit</button>
          </div>
        }
      />
      <div className="page" style={{ paddingTop: 20 }}>
        {/* Patient hero */}
        <div style={{
          display: 'grid', gridTemplateColumns: 'auto 1fr auto', gap: 24,
          background: 'var(--surface)', border: '1px solid var(--border)',
          borderRadius: 14, padding: 24, alignItems: 'center',
        }}>
          <div className="wavatar" style={{ width: 72, height: 72, fontSize: 22, fontWeight: 600 }}>{p.initials}</div>
          <div>
            <div style={{ fontSize: 24, fontWeight: 600, letterSpacing: '-0.015em' }}>{p.name}</div>
            <div style={{ fontSize: 13, color: 'var(--fg-3)', marginTop: 4 }}>
              {p.sex} · {p.age} · DOB {p.dob} · MRN {p.mrn} · 301 St. Paul Pl, Baltimore MD
            </div>
            <div style={{ display: 'flex', gap: 6, marginTop: 12 }}>
              <span className="wchip" style={{ color: 'var(--warning)', background: 'var(--warning-bg)', borderColor: 'transparent' }}>Penicillin allergy</span>
              <span className="wchip">HTN</span>
              <span className="wchip">Hyperlipidemia</span>
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, auto)', gap: 24, textAlign: 'right' }}>
            <Stat3 label="Visits" value={VISIT_HISTORY.length} />
            <Stat3 label="Last visit" value="Today" />
            <Stat3 label="First seen" value="Feb '23" />
          </div>
        </div>

        {/* Tabs */}
        <div style={{ marginTop: 24, marginBottom: 16, display: 'flex', borderBottom: '1px solid var(--border)' }}>
          {([['overview', 'Overview'], ['visits', `Visits · ${VISIT_HISTORY.length}`], ['medications', 'Medications'], ['documents', 'Documents']] as [string, string][]).map(([k, l]) => (
            <button key={k} onClick={() => setTab(k)} style={{
              padding: '12px 16px', border: 'none',
              background: 'transparent', cursor: 'pointer',
              fontFamily: 'inherit', fontSize: 13, fontWeight: 500,
              color: tab === k ? 'var(--fg)' : 'var(--fg-3)',
              borderBottom: tab === k ? '2px solid var(--brand-900)' : '2px solid transparent',
              marginBottom: -1,
            }}>{l}</button>
          ))}
        </div>

        {tab === 'overview'    && <PatientOverview p={p} nav={nav} visits={VISIT_HISTORY} />}
        {tab === 'visits'      && <PatientVisits nav={nav} visits={VISIT_HISTORY} />}
        {tab === 'medications' && <PatientMeds p={p} />}
        {tab === 'documents'   && <PatientDocs />}
      </div>
    </>
  );
}

function Stat3({ label, value }: { label: string; value: string | number }) {
  return (
    <div>
      <div style={{ fontFamily: 'var(--font-mono)', fontSize: 10, color: 'var(--fg-3)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>{label}</div>
      <div style={{ fontSize: 18, fontWeight: 600, marginTop: 4 }}>{value}</div>
    </div>
  );
}

function PatientOverview({ p, nav, visits }: { p: typeof PERSONAS[0]; nav: NavFn; visits: VisitRow[] }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1.5fr 1fr', gap: 24 }}>
      <div className="wcard">
        <div className="wcard-head"><h3>Recent visits</h3><button className="btn btn-sm" style={{ height: 28 }}>View all</button></div>
        <table className="wtable">
          <thead><tr><th>Date</th><th>Reason</th><th>Provider</th><th>Status</th><th></th></tr></thead>
          <tbody>
            {visits.slice(0, 4).map((v, i) => (
              <tr key={i} onClick={() => nav('visit')}>
                <td>
                  <div style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}>{v.date}</div>
                  <div style={{ fontSize: 11, color: 'var(--fg-3)' }}>{v.time}</div>
                </td>
                <td style={{ color: 'var(--fg-2)' }}>{v.reason}</td>
                <td style={{ color: 'var(--fg-2)' }}>{v.provider}</td>
                <td><span className={'wchip ' + v.status}>{v.status[0].toUpperCase() + v.status.slice(1)}</span></td>
                <td style={{ width: 24 }}><Icon.ChevR style={{ color: 'var(--fg-4)', width: 16, height: 16 }} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div className="wcard">
          <div className="wcard-head">
            <h3>Active medications</h3>
            <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--fg-3)' }}>{p.meds.length}</span>
          </div>
          <div className="wcard-body" style={{ paddingTop: 4 }}>
            {p.meds.map((m, i) => (
              <div key={i} style={{ padding: '10px 0', borderTop: i ? '1px solid var(--hairline)' : 'none', fontSize: 13 }}>{m}</div>
            ))}
          </div>
        </div>
        <div className="wcard">
          <div className="wcard-head"><h3>Problem list</h3></div>
          <div className="wcard-body" style={{ paddingTop: 4 }}>
            {p.conditions.map((c, i) => (
              <div key={i} style={{ padding: '10px 0', borderTop: i ? '1px solid var(--hairline)' : 'none', display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                <span>{c}</span>
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--fg-3)' }}>{(['I10', 'E78.5'] as string[])[i] || 'Active'}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="wcard">
          <div className="wcard-head"><h3>Allergies</h3></div>
          <div className="wcard-body" style={{ paddingTop: 4 }}>
            {p.allergies.map((a, i) => (
              <div key={i} style={{ padding: '10px 0', borderTop: i ? '1px solid var(--hairline)' : 'none', display: 'flex', alignItems: 'center', gap: 10 }}>
                <span style={{ width: 6, height: 6, borderRadius: 3, background: 'var(--warning)' }} />
                <span style={{ fontSize: 13 }}>{a}</span>
                <span style={{ marginLeft: 'auto', fontSize: 11, color: 'var(--fg-3)' }}>Severity unknown</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function PatientVisits({ nav, visits }: { nav: NavFn; visits: VisitRow[] }) {
  return (
    <div className="wcard">
      <table className="wtable">
        <thead><tr><th>Date</th><th>Reason</th><th>Provider</th><th>Duration</th><th>Codes</th><th>Status</th><th></th></tr></thead>
        <tbody>
          {visits.map((v, i) => (
            <tr key={i} onClick={() => nav('visit')}>
              <td>
                <div style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}>{v.date}</div>
                <div style={{ fontSize: 11, color: 'var(--fg-3)' }}>{v.time}</div>
              </td>
              <td style={{ color: 'var(--fg-2)' }}>{v.reason}</td>
              <td style={{ color: 'var(--fg-2)' }}>{v.provider}</td>
              <td style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--fg-2)' }}>{v.duration}</td>
              <td style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--fg-3)' }}>{v.codes}</td>
              <td><span className={'wchip ' + v.status}>{v.status[0].toUpperCase() + v.status.slice(1)}</span></td>
              <td style={{ width: 24 }}><Icon.ChevR style={{ color: 'var(--fg-4)', width: 16, height: 16 }} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function PatientMeds({ p }: { p: typeof PERSONAS[0] }) {
  const meds = [
    { name: 'Lisinopril',   dose: '10 mg', sig: 'daily, by mouth',   for: 'Hypertension',    since: "Feb '23",  refills: '2 remaining' },
    { name: 'Atorvastatin', dose: '20 mg', sig: 'nightly, by mouth', for: 'Hyperlipidemia',  since: "Nov '24",  refills: '4 remaining' },
  ];
  void p;
  return (
    <div className="wcard">
      <table className="wtable">
        <thead><tr><th>Medication</th><th>Sig</th><th>For</th><th>Started</th><th>Refills</th></tr></thead>
        <tbody>
          {meds.map((m, i) => (
            <tr key={i}>
              <td><strong style={{ fontWeight: 600 }}>{m.name}</strong> · <span style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}>{m.dose}</span></td>
              <td style={{ color: 'var(--fg-2)' }}>{m.sig}</td>
              <td style={{ color: 'var(--fg-2)' }}>{m.for}</td>
              <td style={{ color: 'var(--fg-2)' }}>{m.since}</td>
              <td><span className="wchip signed">{m.refills}</span></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function PatientDocs() {
  const docs = [
    { name: 'CBC w/ diff',             date: 'Sep 12, 2025', kind: 'Lab' },
    { name: 'Lipid panel',             date: 'Sep 12, 2025', kind: 'Lab' },
    { name: 'ECG · 12-lead',           date: 'Feb 14, 2025', kind: 'Diagnostic' },
    { name: 'Penicillin allergy report', date: 'Feb 01, 2024', kind: 'Allergy' },
  ];
  return (
    <div className="wcard">
      <table className="wtable">
        <thead><tr><th>Document</th><th>Kind</th><th>Date</th><th></th></tr></thead>
        <tbody>
          {docs.map((d, i) => (
            <tr key={i}>
              <td><div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><Icon.Doc style={{ color: 'var(--fg-3)', width: 16, height: 16 }} />{d.name}</div></td>
              <td style={{ color: 'var(--fg-2)' }}>{d.kind}</td>
              <td style={{ color: 'var(--fg-2)' }}>{d.date}</td>
              <td style={{ width: 24 }}><Icon.ChevR style={{ color: 'var(--fg-4)', width: 16, height: 16 }} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

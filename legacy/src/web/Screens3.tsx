import { useState } from 'react';
import { Icon } from '../mobile/icons';
import { Topbar } from './Screens1';
import { StatMini } from './Screens2';

type NavFn = (to: string, ctx?: Record<string, unknown>) => void;

// ─────────────────────────────────────────────────────────────
// ADMIN / SETTINGS
// ─────────────────────────────────────────────────────────────
export function Admin({ nav: _nav }: { nav: NavFn }) {
  const [tab, setTab] = useState('tenant');
  return (
    <>
      <Topbar crumb="Admin" title="Settings" />
      <div className="page">
        <div className="pill-tabs" style={{ marginBottom: 20 }}>
          {([['tenant','Tenant'],['ehr','EHR integration'],['templates','Templates'],['consent','Consent'],['retention','Data retention'],['billing','Billing']] as [string,string][]).map(([k,l]) => (
            <button key={k} onClick={() => setTab(k)} className={tab === k ? 'active' : ''}>{l}</button>
          ))}
        </div>
        <div className="wcard">
          {tab === 'tenant'    && <TenantSettings />}
          {tab === 'ehr'       && <EHRSettings />}
          {tab === 'templates' && <TemplateSettings />}
          {tab === 'consent'   && <ConsentSettings />}
          {tab === 'retention' && <RetentionSettings />}
          {tab === 'billing'   && <BillingSettings />}
        </div>
      </div>
    </>
  );
}

function AdminRow({ label, sub, children }: { label: string; sub?: string; children: React.ReactNode }) {
  return (
    <div className="admin-row">
      <div className="label-col">
        <h6>{label}</h6>
        {sub && <p>{sub}</p>}
      </div>
      <div className="control-col">{children}</div>
    </div>
  );
}

function TenantSettings() {
  return (
    <div>
      <AdminRow label="Organization name" sub="Shown in patient consent and signed notes.">
        <input defaultValue="Mercy Health · Internal Medicine" />
      </AdminRow>
      <AdminRow label="Logo" sub="PNG or SVG, square, transparent background.">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ width: 56, height: 56, borderRadius: 12, background: 'var(--brand-900)', color: 'var(--on-brand)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontSize: 24 }}>M</div>
          <button className="btn btn-sm">Upload</button>
          <button className="btn btn-sm btn-ghost">Remove</button>
        </div>
      </AdminRow>
      <AdminRow label="Address" sub="Used on patient-facing communications.">
        <textarea rows={3} defaultValue={'301 St. Paul Place\nBaltimore, MD 21202'} />
      </AdminRow>
      <AdminRow label="Primary timezone">
        <select defaultValue="et">
          <option value="et">Eastern (US &amp; Canada)</option>
          <option value="ct">Central</option>
          <option value="mt">Mountain</option>
          <option value="pt">Pacific</option>
        </select>
      </AdminRow>
      <AdminRow label="State of practice" sub="Determines consent language and applicable law.">
        <select defaultValue="md">
          <option value="md">Maryland</option>
          <option value="ca">California</option>
          <option value="ny">New York</option>
        </select>
      </AdminRow>
    </div>
  );
}

function EHRSettings() {
  return (
    <div>
      <div style={{ padding: '14px 20px', display: 'flex', alignItems: 'center', gap: 12, background: 'var(--success-bg)', borderTopLeftRadius: 14, borderTopRightRadius: 14, borderBottom: '1px solid var(--hairline)' }}>
        <div style={{ width: 8, height: 8, borderRadius: 4, background: 'var(--success)' }} />
        <div style={{ fontSize: 13, color: 'var(--success)', fontWeight: 600 }}>Connected to Epic via FHIR · last sync 38 seconds ago</div>
        <span style={{ marginLeft: 'auto', fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--fg-3)' }}>v4.18.2</span>
      </div>
      <AdminRow label="FHIR endpoint" sub="Your hospital's FHIR R4 base URL.">
        <input defaultValue="https://fhir.mercyhealth.org/api/FHIR/R4/" />
      </AdminRow>
      <AdminRow label="Authentication" sub="OAuth 2.0 with SMART backend services.">
        <div style={{ display: 'flex', gap: 8 }}>
          <input defaultValue="••••••••••••••••3a9c" style={{ flex: 1 }} />
          <button className="btn btn-sm">Rotate</button>
        </div>
      </AdminRow>
      <AdminRow label="Destination" sub="Where notes are filed in the patient chart.">
        <select defaultValue="encounter">
          <option value="encounter">Encounter note (DocumentReference)</option>
          <option value="progress">Progress note</option>
          <option value="ambulatory">Ambulatory note</option>
        </select>
      </AdminRow>
      <AdminRow label="Auto-attach audio" sub="Send the recording as a binary attachment alongside the note.">
        <Toggle defaultChecked={false} />
      </AdminRow>
    </div>
  );
}

function TemplateSettings() {
  const templates = [
    { name: 'Standard SOAP',    sub: 'Subjective / Objective / Assessment / Plan', active: true,  info: 'v2.1 · 134 notes this month' },
    { name: 'H&P (Admission)',  sub: 'Full history and physical',                  active: false, info: 'v1.0 · 12 notes' },
    { name: 'GIRP (Behavioral)',sub: 'Goal / Intervention / Response / Plan',      active: false, info: 'v1.4 · 0 notes' },
    { name: 'DAP (Mental health)',sub: 'Data / Assessment / Plan',                 active: false, info: 'v1.0 · 0 notes' },
  ];
  return (
    <div>
      {templates.map((t, i) => (
        <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '16px 20px', borderBottom: i === templates.length - 1 ? 'none' : '1px solid var(--hairline)' }}>
          <div style={{ width: 36, height: 36, borderRadius: 10, background: 'var(--surface-2)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--fg-3)' }}>
            <Icon.Doc />
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: 500, fontSize: 14 }}>{t.name}</div>
            <div style={{ fontSize: 12, color: 'var(--fg-3)' }}>{t.sub}</div>
          </div>
          <div style={{ fontSize: 11, color: 'var(--fg-3)', fontFamily: 'var(--font-mono)' }}>{t.info}</div>
          {t.active ? <span className="wchip signed">Default</span> : <button className="btn btn-sm">Make default</button>}
          <Icon.ChevR style={{ color: 'var(--fg-4)', width: 16, height: 16 }} />
        </div>
      ))}
    </div>
  );
}

function ConsentSettings() {
  return (
    <div>
      <AdminRow label="Default language" sub="Recording requires patient consent in two-party states.">
        <select defaultValue="en"><option value="en">English</option><option value="es">Spanish</option></select>
      </AdminRow>
      <AdminRow label="Consent template" sub="Edit the words your patient sees on the consent screen.">
        <textarea rows={6} defaultValue={`Dr. {provider} would like to use Fanoni Scribe during today's visit to help create your medical note.\n\n• The visit will be recorded with audio only — no video.\n• The recording is used to draft your note, then deleted within {retention_days} days.\n• Your provider reviews and signs every note before it enters your chart.\n• You can withdraw consent at any time — just say so or tap End.`} />
      </AdminRow>
      <AdminRow label="Require signature" sub="If off, a tap-to-consent button is shown instead.">
        <Toggle defaultChecked={true} />
      </AdminRow>
      <AdminRow label="Witness signature" sub="Some states require a witness for recorded encounters.">
        <Toggle defaultChecked={false} />
      </AdminRow>
    </div>
  );
}

function RetentionSettings() {
  return (
    <div>
      <AdminRow label="Audio retention" sub="How long recordings are stored before automatic deletion.">
        <select defaultValue="30"><option value="7">7 days</option><option value="30">30 days</option><option value="90">90 days</option></select>
      </AdminRow>
      <AdminRow label="Transcript retention" sub="Signed notes are always retained per HIPAA. This applies to drafts only.">
        <select defaultValue="90"><option value="30">30 days</option><option value="90">90 days</option><option value="365">365 days</option></select>
      </AdminRow>
      <AdminRow label="Data residency" sub="Where your patient data is stored at rest.">
        <select defaultValue="us-east">
          <option value="us-east">US East (Virginia) — Default</option>
          <option value="us-west">US West (Oregon)</option>
        </select>
      </AdminRow>
      <AdminRow label="Export full data archive" sub="Download every note, transcript, and audit record. Takes ~30 min for an org of this size.">
        <button className="btn btn-sm">Request archive</button>
      </AdminRow>
    </div>
  );
}

function BillingSettings() {
  return (
    <div>
      <div style={{ padding: '20px', borderBottom: '1px solid var(--hairline)' }}>
        <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--fg-3)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Current plan</div>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, marginTop: 4 }}>
          <span style={{ fontSize: 24, fontWeight: 600 }}>Group · $99/seat/month</span>
          <span style={{ color: 'var(--fg-3)', fontSize: 13 }}>billed annually</span>
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 0, borderBottom: '1px solid var(--hairline)' }}>
        <div style={{ padding: 20, borderRight: '1px solid var(--hairline)' }}>
          <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--fg-3)', textTransform: 'uppercase' }}>Visits this month</div>
          <div style={{ fontSize: 22, fontWeight: 600 }}>1,284</div>
          <div style={{ fontSize: 12, color: 'var(--fg-3)' }}>Unlimited on Group plan</div>
        </div>
        <div style={{ padding: 20, borderRight: '1px solid var(--hairline)' }}>
          <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--fg-3)', textTransform: 'uppercase' }}>Audio minutes</div>
          <div style={{ fontSize: 22, fontWeight: 600 }}>18,420</div>
          <div style={{ fontSize: 12, color: 'var(--fg-3)' }}>~14 min avg per visit</div>
        </div>
        <div style={{ padding: 20 }}>
          <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--fg-3)', textTransform: 'uppercase' }}>Next invoice</div>
          <div style={{ fontSize: 22, fontWeight: 600 }}>$594.00</div>
          <div style={{ fontSize: 12, color: 'var(--fg-3)' }}>Jun 01, 2026 · Visa ••4242</div>
        </div>
      </div>
      <AdminRow label="Payment method">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{ width: 32, height: 22, background: 'var(--surface-2)', borderRadius: 4, fontSize: 10, fontFamily: 'var(--font-mono)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--fg-3)' }}>VISA</div>
          •••• 4242 · expires 09/27
          <button className="btn btn-sm btn-ghost" style={{ marginLeft: 10 }}>Update</button>
        </div>
      </AdminRow>
    </div>
  );
}

function Toggle({ defaultChecked }: { defaultChecked: boolean }) {
  const [v, setV] = useState(defaultChecked);
  return (
    <button onClick={() => setV(!v)} style={{
      width: 44, height: 24, borderRadius: 12, padding: 2, border: 'none',
      background: v ? 'var(--blue-600)' : 'var(--surface-3)',
      display: 'flex', alignItems: 'center', justifyContent: v ? 'flex-end' : 'flex-start',
      cursor: 'pointer', transition: '180ms ease',
    }}>
      <span style={{ width: 20, height: 20, borderRadius: 10, background: 'white', boxShadow: '0 1px 3px rgba(0,0,0,0.2)' }} />
    </button>
  );
}

// ─────────────────────────────────────────────────────────────
// AUDIT LOG
// ─────────────────────────────────────────────────────────────
const AUDIT_EVENTS = [
  { at: 'May 15, 10:44 AM', actor: 'Hassan Ali, MD',  action: 'signed and sent',   target: 'Note · Lina Tanaka',    ip: '108.41.22.18' },
  { at: 'May 15, 10:42 AM', actor: 'Fanoni Scribe',   action: 'drafted',           target: 'Note · Maria Reyes',    ip: 'system' },
  { at: 'May 15, 10:30 AM', actor: 'Hassan Ali, MD',  action: 'started recording', target: 'Visit · Maria Reyes',   ip: '108.41.22.18' },
  { at: 'May 15, 10:30 AM', actor: 'Maria Reyes',     action: 'signed consent',    target: 'Visit · Maria Reyes',   ip: 'in-person · iOS' },
  { at: 'May 15, 09:18 AM', actor: 'Hassan Ali, MD',  action: 'edited HPI',        target: 'Note · Daniel Park',    ip: '108.41.22.18' },
  { at: 'May 15, 09:15 AM', actor: 'Hassan Ali, MD',  action: 'started recording', target: 'Visit · Daniel Park',   ip: '108.41.22.18' },
  { at: 'May 14, 04:21 PM', actor: 'Inara Holland',   action: 'invited',           target: 'noah.fern@…',           ip: '74.13.88.221' },
  { at: 'May 14, 04:20 PM', actor: 'Hassan Ali, MD',  action: 'signed and sent',   target: 'Note · Clara Bauer',    ip: '108.41.22.18' },
  { at: 'May 14, 03:00 PM', actor: 'Hassan Ali, MD',  action: 'signed and sent',   target: 'Note · A. Schroeder',   ip: '108.41.22.18' },
  { at: 'May 14, 11:11 AM', actor: 'Hassan Ali, MD',  action: 'viewed transcript', target: 'Note · M. Aleyamma',   ip: '108.41.22.18' },
  { at: 'May 14, 10:48 AM', actor: 'Inara Holland',   action: 'changed setting',   target: 'Audio retention → 30d', ip: '74.13.88.221' },
  { at: 'May 14, 09:00 AM', actor: 'Hassan Ali, MD',  action: 'signed in',         target: 'Mobile · iOS',          ip: '108.41.22.18' },
];

export function Audit({ nav: _nav }: { nav: NavFn }) {
  return (
    <>
      <Topbar crumb="Admin" title="Audit log" action={<button className="btn btn-sm">Export CSV</button>} />
      <div className="page">
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 16 }}>
          <div className="search" style={{ display: 'inline-flex', alignItems: 'center', gap: 8, height: 32, padding: '0 12px', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 8, color: 'var(--fg-3)', fontSize: 13, minWidth: 320 }}>
            <Icon.Search />
            <input placeholder="Filter by actor, action, target" style={{ background: 'transparent', border: 'none', outline: 'none', fontSize: 13, color: 'var(--fg)', flex: 1, fontFamily: 'inherit' }} />
          </div>
          <button className="btn btn-sm">All actions <Icon.ChevD style={{ width: 12, height: 12 }} /></button>
          <button className="btn btn-sm">Last 7 days <Icon.ChevD style={{ width: 12, height: 12 }} /></button>
          <span style={{ marginLeft: 'auto', fontSize: 12, color: 'var(--fg-3)' }}>HIPAA-compliant · retained for 7 years</span>
        </div>
        <div className="wcard">
          <table className="wtable">
            <thead><tr><th>Timestamp</th><th>Actor</th><th>Action</th><th>Target</th><th>Source</th></tr></thead>
            <tbody>
              {AUDIT_EVENTS.map((e, i) => (
                <tr key={i}>
                  <td style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--fg-2)' }}>{e.at}</td>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span className="wavatar" style={{ width: 22, height: 22, fontSize: 9 }}>
                        {e.actor === 'Fanoni Scribe' ? 'F' : e.actor.split(' ').map(x => x[0]).join('').slice(0, 2)}
                      </span>
                      {e.actor}
                    </div>
                  </td>
                  <td style={{ color: 'var(--fg-2)' }}>{e.action}</td>
                  <td>{e.target}</td>
                  <td style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--fg-3)' }}>{e.ip}</td>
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
// ANALYTICS
// ─────────────────────────────────────────────────────────────
export function Analytics({ nav: _nav }: { nav: NavFn }) {
  return (
    <>
      <Topbar
        crumb="Workspace"
        title="Analytics"
        action={
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn btn-sm">Last 30 days <Icon.ChevD style={{ width: 12, height: 12 }} /></button>
            <button className="btn btn-sm">Export</button>
          </div>
        }
      />
      <div className="page">
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 16 }}>
          <StatMini label="Total visits" value="1,284" sub="+18% vs prev. period" />
          <StatMini label="Avg recording length" value="13:42" sub="−42s from baseline" />
          <StatMini label="Avg note time" value="1m 48s" sub="−14s from baseline" />
          <StatMini label="Same-day sign rate" value="92%" sub="+4 pts" />
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 24, marginTop: 24 }}>
          <div className="wcard">
            <div className="wcard-head">
              <h3>Visits per day</h3>
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--fg-3)' }}>Apr 15 — May 15</span>
            </div>
            <div className="wcard-body"><BigBarChart /></div>
          </div>
          <div className="wcard">
            <div className="wcard-head"><h3>Provider utilization</h3></div>
            <div className="wcard-body">
              <UtilRow name="Hassan Ali, MD"   pct={92} visits={142} />
              <UtilRow name="Sofia Petrov, MD"  pct={78} visits={108} />
              <UtilRow name="Jonathan Kim, MD"  pct={71} visits={94}  />
              <UtilRow name="Rachel Mensah, NP" pct={64} visits={71}  />
            </div>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24, marginTop: 24 }}>
          <div className="wcard">
            <div className="wcard-head"><h3>Top ICD-10 codes</h3></div>
            <div className="wcard-body" style={{ paddingTop: 4 }}>
              {[
                { code: 'E11.9', label: 'T2DM without complications',   n: 184 },
                { code: 'I10',   label: 'Essential hypertension',        n: 162 },
                { code: 'J06.9', label: 'Acute URI, unspecified',        n: 98  },
                { code: 'E78.5', label: 'Hyperlipidemia, unspecified',   n: 84  },
                { code: 'M54.5', label: 'Low back pain',                 n: 73  },
                { code: 'F41.1', label: 'Generalized anxiety disorder',  n: 51  },
              ].map((r, i) => (
                <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0', borderTop: i ? '1px solid var(--hairline)' : 'none' }}>
                  <code style={{ fontFamily: 'var(--font-mono)', background: 'var(--surface-2)', padding: '2px 8px', borderRadius: 999, fontSize: 11, fontWeight: 500 }}>{r.code}</code>
                  <span style={{ flex: 1, fontSize: 13, color: 'var(--fg-2)' }}>{r.label}</span>
                  <span style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--fg-3)' }}>{r.n}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="wcard">
            <div className="wcard-head"><h3>Quality signals</h3></div>
            <div className="wcard-body" style={{ paddingTop: 4 }}>
              <QualRow label="Edit rate (% of notes edited before sign)" value="34%"   detail="Target ≤ 40%"                  tone="ok" />
              <QualRow label="ICD coding accuracy"                        value="96.4%" detail="vs. coder-reviewed sample"     tone="ok" />
              <QualRow label="Avg edits per note"                         value="2.1"   detail="−0.4 from baseline"            tone="ok" />
              <QualRow label="Notes flagged for review"                   value="7"     detail="of 1,284 this month"           tone="warn" />
              <QualRow label="Recordings >25 min"                         value="14%"   detail="No upper limit on plan"        tone="neutral" />
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

function BigBarChart() {
  const data = Array.from({ length: 30 }, (_, i) => 32 + Math.round(Math.sin(i * 0.5) * 8) + Math.round(((i * 7 + 13) % 12)));
  const max = Math.max(...data);
  return (
    <div style={{ display: 'flex', alignItems: 'flex-end', gap: 4, height: 180 }}>
      {data.map((v, i) => (
        <div key={i} style={{
          flex: 1, height: `${(v / max) * 100}%`,
          background: i === data.length - 1 ? 'var(--brand-900)' : (i >= data.length - 5 ? 'var(--brand-700)' : 'var(--surface-3)'),
          borderRadius: 3,
        }} />
      ))}
    </div>
  );
}

function UtilRow({ name, pct, visits }: { name: string; pct: number; visits: number }) {
  return (
    <div style={{ padding: '10px 0', borderTop: '1px solid var(--hairline)' }}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 6 }}>
        <span style={{ fontSize: 13, fontWeight: 500 }}>{name}</span>
        <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--fg-3)' }}>{visits} visits · {pct}%</span>
      </div>
      <div style={{ height: 6, borderRadius: 3, background: 'var(--surface-2)', overflow: 'hidden' }}>
        <div style={{ width: pct + '%', height: '100%', background: 'var(--blue-500)', borderRadius: 3 }} />
      </div>
    </div>
  );
}

function QualRow({ label, value, detail, tone }: { label: string; value: string; detail: string; tone: 'ok' | 'warn' | 'neutral' }) {
  const color = tone === 'ok' ? 'var(--success)' : tone === 'warn' ? 'var(--warning)' : 'var(--fg-2)';
  return (
    <div style={{ padding: '12px 0', borderTop: '1px solid var(--hairline)', display: 'flex', alignItems: 'center', gap: 12 }}>
      <div style={{ flex: 1 }}>
        <div style={{ fontSize: 13 }}>{label}</div>
        <div style={{ fontSize: 11, color: 'var(--fg-3)', marginTop: 2 }}>{detail}</div>
      </div>
      <div style={{ fontSize: 16, fontWeight: 600, color }}>{value}</div>
    </div>
  );
}

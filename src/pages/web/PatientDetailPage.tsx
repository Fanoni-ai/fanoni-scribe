/* Patient detail — Overview / Visits / Medications / Family history / Documents.
 *
 * All clinical resources come from the dedicated /api/patients/:id/* endpoints
 * — written by the 3-step ambient-scribe pipeline. The legacy patient.meds /
 * patient.problems JSONB arrays are still available for cases where they were
 * set manually before the pipeline ran.
 */
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  patients as patientsApi,
  visits as visitsApi,
  clinical as clinicalApi,
  consents as consentsApi,
  type ApiPatient,
  type ApiCondition,
  type ApiAllergy,
  type ApiMedication,
  type ApiFamilyHistory,
  type ApiDocumentRef,
  type ApiVisit,
  type ApiPersonConsent,
} from '../../lib/api';
import { useFetch } from '../../lib/use-fetch';
import { Topbar } from '../../components/WebShell';
import { Icon } from '../../components/Icon';
import { Loading, ErrorView, Empty } from '../../components/AsyncState';
import { PatientEditSheet } from '../../components/PatientEditSheet';
import { fmtDate, fmtDateTime, fmtDuration } from '../../lib/format';

type Tab = 'overview' | 'visits' | 'medications' | 'family' | 'documents' | 'consent';

export function PatientDetailPage() {
  const { id } = useParams<{ id: string }>();
  if (!id) return <Empty title="Bad URL — missing patient id." />;
  return <PatientDetail id={id} />;
}

function PatientDetail({ id }: { id: string }) {
  const navigate = useNavigate();
  const [tab, setTab] = useState<Tab>('overview');
  const [editing, setEditing] = useState(false);

  // Identity + summary lists
  const patient    = useFetch(`pat:${id}`,            () => patientsApi.get(id),                                  [id]);
  const history    = useFetch(`pat:${id}:vh`,         () => visitsApi.list({ patientId: id }).then((r) => r.visits), [id]);
  const conditions = useFetch(`pat:${id}:cnd`,        () => clinicalApi.conditions(id).then((r) => r.conditions),    [id]);
  const allergies  = useFetch(`pat:${id}:aly`,        () => clinicalApi.allergies(id).then((r) => r.allergies),      [id]);
  const meds       = useFetch(`pat:${id}:med`,        () => clinicalApi.medications(id).then((r) => r.medications),  [id]);
  const family     = useFetch(`pat:${id}:fh`,         () => clinicalApi.familyHistory(id).then((r) => r.familyHistory), [id]);
  const docs       = useFetch(`pat:${id}:docs`,       () => clinicalApi.documents(id).then((r) => r.documents),      [id]);
  const consentRows = useFetch(`pat:${id}:consents`,  () => consentsApi.forPatient(id).then((r) => r.consents),       [id]);

  if (patient.loading) return <><Topbar crumb="PATIENTS" title="Loading…" /><div className="page"><Loading /></div></>;
  if (patient.error)   return <><Topbar crumb="PATIENTS" title="Error"   /><div className="page"><ErrorView error={patient.error} onRetry={patient.refetch} /></div></>;
  if (!patient.data)   return <><Topbar crumb="PATIENTS" title="Not found" /><div className="page"><Empty title="Patient not found." /></div></>;
  const p = patient.data;

  // Roll up active rows (from the relational tables) into chips on the hero.
  const activeAllergies = (allergies.data ?? []).filter((a) => a.status === 'active');
  const activeProblems  = (conditions.data ?? []).filter((c) => c.status === 'active' && c.source !== 'claude-icd10');

  return (
    <>
      <Topbar
        hideSearch
        crumb={<><Link to="/web/patients" style={{ color: 'inherit' }}>PATIENTS</Link> · {p.name.toUpperCase()}</>}
        title={p.name}
        action={<div style={{ display: 'flex', gap: 8 }}>
          <button className="btn btn-sm" onClick={() => setEditing(true)}>
            <Icon.Edit style={{ width: 14, height: 14 }} /> Edit
          </button>
          <button className="btn btn-primary btn-sm" onClick={() => navigate(`/web/patients/${p.id}/start`)}>New visit</button>
        </div>}
      />

      <div className="page" style={{ paddingTop: 20 }}>
        {/* Hero */}
        <div className="patient-hero">
          <div className="wavatar" style={{ width: 72, height: 72, fontSize: 22, fontWeight: 600 }}>{initials(p.name)}</div>
          <div>
            <div style={{ fontSize: 24, fontWeight: 600, letterSpacing: '-0.015em' }}>{p.name}</div>
            <div style={{ fontSize: 13, color: 'var(--fg-3)', marginTop: 4 }}>
              {p.sex ?? '—'} · {p.age ?? '—'} · {p.dob ? `DOB ${fmtDate(p.dob)} · ` : ''}MRN {p.mrn}
            </div>
            <div style={{ display: 'flex', gap: 6, marginTop: 12, flexWrap: 'wrap' }}>
              {activeAllergies.map((a) => (
                <span key={a.id} className="wchip" style={{ color: 'var(--warning)', background: 'var(--warning-bg)', borderColor: 'transparent' }}>
                  {a.substance}
                </span>
              ))}
              {activeAllergies.length === 0 && p.allergies.map((a) => (
                <span key={a} className="wchip" style={{ color: 'var(--warning)', background: 'var(--warning-bg)', borderColor: 'transparent' }}>{a}</span>
              ))}
              {activeProblems.map((c) => <span key={c.id} className="wchip">{c.display}</span>)}
              {activeProblems.length === 0 && p.problems.map((c) => <span key={c} className="wchip">{c}</span>)}
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, auto)', gap: 24, textAlign: 'right' }}>
            <Stat3 label="Visits"     value={(history.data ?? []).length} />
            <Stat3 label="Last visit" value={p.lastVisitAt ? relDate(p.lastVisitAt) : '—'} />
            <Stat3 label="Patient since" value={p.createdAt ? relDate(p.createdAt) : '—'} />
          </div>
        </div>

        {/* Tabs */}
        <div style={{ marginTop: 24, marginBottom: 16, display: 'flex', borderBottom: '1px solid var(--border)' }}>
          {([
            ['overview',     'Overview'],
            ['visits',       `Visits · ${(history.data ?? []).length}`],
            ['medications',  `Medications · ${(meds.data ?? []).length}`],
            ['family',       `Family hx · ${(family.data ?? []).length}`],
            ['documents',    `Documents · ${(docs.data ?? []).length}`],
            ['consent',      `Consent · ${(consentRows.data ?? []).filter((c) => c.status === 'active').length} active`],
          ] as const).map(([k, l]) => (
            <button
              key={k}
              onClick={() => setTab(k)}
              style={{
                padding: '12px 16px', border: 'none', background: 'transparent', cursor: 'pointer',
                fontFamily: 'inherit', fontSize: 13, fontWeight: 500,
                color: tab === k ? 'var(--fg)' : 'var(--fg-3)',
                borderBottom: tab === k ? '2px solid var(--brand-900)' : '2px solid transparent',
                marginBottom: -1,
              }}
            >{l}</button>
          ))}
        </div>

        {tab === 'overview'    && <Overview
          patient={p}
          visits={history.data ?? []}
          historyLoading={history.loading}
          conditions={conditions.data ?? []}
          medications={meds.data ?? []}
          allergies={allergies.data ?? []}
        />}
        {tab === 'visits'      && <VisitsTab visits={history.data ?? []} loading={history.loading} />}
        {tab === 'medications' && <MedsTab medications={meds.data ?? []} loading={meds.loading} />}
        {tab === 'family'      && <FamilyTab family={family.data ?? []} loading={family.loading} />}
        {tab === 'documents'   && <DocumentsTab docs={docs.data ?? []} loading={docs.loading} />}
        {tab === 'consent'     && <ConsentTab
          patientId={id}
          consents={consentRows.data ?? []}
          loading={consentRows.loading}
          onRefresh={consentRows.refetch}
        />}
      </div>

      {editing && (
        <PatientEditSheet
          patient={p}
          onClose={() => setEditing(false)}
          onSaved={() => patient.refetch()}
        />
      )}
    </>
  );
}

function Overview({
  patient, visits, historyLoading,
  conditions, medications, allergies,
}: {
  patient: ApiPatient;
  visits: ApiVisit[];
  historyLoading: boolean;
  conditions: ApiCondition[];
  medications: ApiMedication[];
  allergies: ApiAllergy[];
}) {
  // Show only conditions from PMH (not Claude's per-visit ICD-10 suggestions)
  // and only active rows.
  const problems = conditions.filter((c) => c.source !== 'claude-icd10' && c.status === 'active');
  const activeMeds = medications.filter((m) => m.status === 'active');
  const activeAllergies = allergies.filter((a) => a.status === 'active');

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1.5fr 1fr', gap: 24 }}>
      <div className="wcard">
        <div className="wcard-head">
          <h3>Recent visits</h3>
          <span className="t-mono" style={{ fontSize: 11, color: 'var(--fg-3)' }}>{visits.length}</span>
        </div>
        {historyLoading ? <Loading /> : visits.length === 0 ? <Empty title="No visits yet." /> : (
          <table className="wtable">
            <thead><tr><th>Date</th><th>Reason</th><th>Provider</th><th>Status</th><th /></tr></thead>
            <tbody>
              {visits.slice(0, 5).map((v) => (
                <tr key={v.id} className="row--link" onClick={() => (window.location.href = `/web/visits/${v.id}`)}>
                  <td className="t-mono" style={{ fontSize: 12 }}>{fmtDateTime(v.startedAt)}</td>
                  <td style={{ color: 'var(--fg-2)' }}>{v.chiefComplaint ?? '—'}</td>
                  <td style={{ color: 'var(--fg-2)' }}>{v.providerName}</td>
                  <td><span className={`wchip ${v.status}`}>{cap(v.status)}</span></td>
                  <td style={{ width: 24 }}><Icon.ChevR style={{ color: 'var(--fg-4)', width: 16, height: 16 }} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div className="wcard">
          <div className="wcard-head">
            <h3>Active medications</h3>
            <span className="t-mono" style={{ fontSize: 11, color: 'var(--fg-3)' }}>{activeMeds.length}</span>
          </div>
          <div className="wcard-body" style={{ paddingTop: 4 }}>
            {activeMeds.length === 0
              ? <div style={{ fontSize: 13, color: 'var(--fg-3)' }}>
                  {patient.meds.length === 0 ? 'None on file.' : patient.meds.join(' · ')}
                </div>
              : activeMeds.map((m, i) => (
                  <div key={m.id} style={{ padding: '10px 0', borderTop: i ? '1px solid var(--hairline)' : 'none', fontSize: 13 }}>
                    <strong>{m.name}</strong>
                    {m.dose && <> · <span className="t-mono">{m.dose}</span></>}
                    {m.frequency && <span style={{ color: 'var(--fg-3)' }}> · {m.frequency}</span>}
                    {m.route && <span style={{ color: 'var(--fg-3)' }}> · {m.route}</span>}
                  </div>
                ))}
          </div>
        </div>

        <div className="wcard">
          <div className="wcard-head">
            <h3>Problem list</h3>
            <span className="t-mono" style={{ fontSize: 11, color: 'var(--fg-3)' }}>{problems.length}</span>
          </div>
          <div className="wcard-body" style={{ paddingTop: 4 }}>
            {problems.length === 0
              ? <div style={{ fontSize: 13, color: 'var(--fg-3)' }}>
                  {patient.problems.length === 0 ? 'No active problems.' : patient.problems.join(' · ')}
                </div>
              : problems.map((c, i) => (
                  <div key={c.id} style={{ padding: '10px 0', borderTop: i ? '1px solid var(--hairline)' : 'none', display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                    <span>{c.display}</span>
                    {c.snomedCt && <span className="t-mono" style={{ fontSize: 11, color: 'var(--fg-3)' }}>{c.snomedCt}</span>}
                  </div>
                ))}
          </div>
        </div>

        <div className="wcard">
          <div className="wcard-head">
            <h3>Allergies</h3>
            <span className="t-mono" style={{ fontSize: 11, color: 'var(--fg-3)' }}>{activeAllergies.length}</span>
          </div>
          <div className="wcard-body" style={{ paddingTop: 4 }}>
            {activeAllergies.length === 0
              ? <div style={{ fontSize: 13, color: 'var(--fg-3)' }}>
                  {patient.allergies.length === 0 ? 'NKDA — no known drug allergies.' : patient.allergies.join(' · ')}
                </div>
              : activeAllergies.map((a, i) => (
                  <div key={a.id} style={{ padding: '10px 0', borderTop: i ? '1px solid var(--hairline)' : 'none', display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span style={{ width: 6, height: 6, borderRadius: 3, background: 'var(--warning)' }} />
                    <span style={{ fontSize: 13, flex: 1 }}>{a.substance}</span>
                    {a.reaction && <span style={{ fontSize: 11, color: 'var(--fg-3)' }}>{a.reaction}</span>}
                    {a.severity && <span className={`wchip ${a.severity === 'severe' ? 'recording' : a.severity === 'moderate' ? 'processing' : ''}`} style={{ height: 18 }}>{a.severity}</span>}
                  </div>
                ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function VisitsTab({ visits, loading }: { visits: ApiVisit[]; loading: boolean }) {
  if (loading) return <Loading />;
  if (visits.length === 0) return <Empty title="No visits yet." />;
  return (
    <div className="wcard">
      <table className="wtable">
        <thead><tr><th>Date</th><th>Reason</th><th>Provider</th><th>Duration</th><th>Status</th><th /></tr></thead>
        <tbody>
          {visits.map((v) => (
            <tr key={v.id} className="row--link" onClick={() => (window.location.href = `/web/visits/${v.id}`)}>
              <td className="t-mono" style={{ fontSize: 12 }}>{fmtDateTime(v.startedAt)}</td>
              <td style={{ color: 'var(--fg-2)' }}>{v.chiefComplaint ?? '—'}</td>
              <td style={{ color: 'var(--fg-2)' }}>{v.providerName}</td>
              <td className="t-mono" style={{ fontSize: 12, color: 'var(--fg-2)' }}>{v.durationSec ? fmtDuration(v.durationSec) : '—'}</td>
              <td><span className={`wchip ${v.status}`}>{cap(v.status)}</span></td>
              <td style={{ width: 24 }}><Icon.ChevR style={{ color: 'var(--fg-4)', width: 16, height: 16 }} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function MedsTab({ medications, loading }: { medications: ApiMedication[]; loading: boolean }) {
  if (loading) return <Loading />;
  if (medications.length === 0) return <Empty title="No medications on file." hint="Medications are extracted from visits by the ambient-scribe pipeline." />;
  return (
    <div className="wcard">
      <table className="wtable">
        <thead><tr><th>Medication</th><th>Dose</th><th>Frequency</th><th>Route</th><th>Status</th><th>Source</th></tr></thead>
        <tbody>
          {medications.map((m) => (
            <tr key={m.id}>
              <td><strong>{m.name}</strong></td>
              <td className="t-mono" style={{ fontSize: 12 }}>{m.dose ?? '—'}</td>
              <td style={{ color: 'var(--fg-2)' }}>{m.frequency ?? '—'}</td>
              <td style={{ color: 'var(--fg-2)' }}>{m.route ?? '—'}</td>
              <td><span className={`wchip ${m.status === 'active' ? 'signed' : 'draft'}`}>{cap(m.status)}</span></td>
              <td><span className="wchip no-dot" style={{ fontSize: 10 }}>{m.source.replace('-', ' ')}</span></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function FamilyTab({ family, loading }: { family: ApiFamilyHistory[]; loading: boolean }) {
  if (loading) return <Loading />;
  if (family.length === 0) return <Empty title="No family history on file." hint="Family history is extracted from visits by the ambient-scribe pipeline." />;
  return (
    <div className="wcard">
      <table className="wtable">
        <thead><tr><th>Relation</th><th>Condition</th><th>Age at onset</th><th>Status</th></tr></thead>
        <tbody>
          {family.map((f) => (
            <tr key={f.id}>
              <td>{cap(f.relation)}</td>
              <td>{f.condition}</td>
              <td className="t-mono" style={{ fontSize: 12, color: 'var(--fg-2)' }}>{f.ageAtOnset ?? '—'}</td>
              <td style={{ color: 'var(--fg-2)' }}>{f.status ?? '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function DocumentsTab({ docs, loading }: { docs: ApiDocumentRef[]; loading: boolean }) {
  if (loading) return <Loading />;
  if (docs.length === 0) return <Empty title="No documents on file." hint="Audio + transcript are saved per visit by the pipeline." />;
  return (
    <div className="wcard">
      <table className="wtable">
        <thead><tr><th>Title</th><th>Kind</th><th>Visit</th><th>Created</th><th>Size</th></tr></thead>
        <tbody>
          {docs.map((d) => (
            <tr key={d.id}>
              <td><div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><Icon.Doc style={{ color: 'var(--fg-3)', width: 16, height: 16 }} />{d.title}</div></td>
              <td style={{ color: 'var(--fg-2)' }}>{d.kind}</td>
              <td className="t-mono" style={{ fontSize: 11, color: 'var(--fg-3)' }}>{d.visitId ?? '—'}</td>
              <td className="t-mono" style={{ fontSize: 12, color: 'var(--fg-2)' }}>{fmtDateTime(d.createdAt)}</td>
              <td className="t-mono" style={{ fontSize: 12, color: 'var(--fg-2)' }}>{d.bytes ? fmtBytes(d.bytes) : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Stat3({ label, value }: { label: string; value: string | number }) {
  return (
    <div>
      <div className="t-mono" style={{ fontSize: 10, color: 'var(--fg-3)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>{label}</div>
      <div style={{ fontSize: 18, fontWeight: 600, marginTop: 4 }}>{value}</div>
    </div>
  );
}

function initials(name: string): string {
  return name.split(' ').map((p) => p[0]).join('').slice(0, 2).toUpperCase();
}

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function relDate(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime();
  const day = 86_400_000;
  if (ms < day)        return 'Today';
  if (ms < day * 2)    return 'Yesterday';
  if (ms < day * 7)    return `${Math.floor(ms / day)} days ago`;
  return fmtDate(iso);
}

function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

/* Tier 3.13 — annual consent history per patient.
 *
 * Lists every consent ever signed on this chart (PATIENT + any
 * non-staff participant who signed for visits with this patient).
 * Active rows are highlighted; expired/revoked rows stay for the
 * audit trail. Owner/Admin/Provider can revoke an active consent. */
function ConsentTab({
  patientId,
  consents,
  loading,
  onRefresh,
}: {
  patientId: string;
  consents: ApiPersonConsent[];
  loading: boolean;
  onRefresh: () => void;
}) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (loading) return <Loading />;
  if (consents.length === 0) {
    return (
      <Empty
        title="No consent on file."
        hint="The patient signs the consent screen on their first recorded visit. The signature is then valid for 1 year — they won't be re-prompted on subsequent visits unless revoked."
      />
    );
  }

  async function revoke(c: ApiPersonConsent) {
    const reason = prompt(`Revoke consent from ${c.signerName ?? c.signerRole}? (optional reason)`);
    if (reason === null) return; // cancelled
    setBusyId(c.id);
    setError(null);
    try {
      await consentsApi.revoke(patientId, c.id, reason || undefined);
      onRefresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <p className="text-3 t-small" style={{ margin: 0 }}>
        Each consent is valid for 1 year from signing. Revoking forces a fresh signature on the next visit. Past consents stay on the chart as an audit record.
      </p>
      {error && (
        <div role="alert" style={{ padding: 'var(--s-3)', borderRadius: 'var(--r-2)', background: 'var(--err-soft)', color: 'var(--err)' }}>
          {error}
        </div>
      )}
      <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
        {consents.map((c) => {
          const isActive = c.status === 'active';
          return (
            <li
              key={c.id}
              style={{
                display: 'grid', gridTemplateColumns: '1fr auto auto', gap: 12, alignItems: 'center',
                padding: '12px 14px', borderRadius: 10, border: '1px solid var(--hairline)',
                background: isActive ? 'var(--ok-soft, #e7f7ec)' : 'var(--surface-1)',
              }}
            >
              <div>
                <div style={{ fontWeight: 500 }}>
                  {c.signerName ?? '(unnamed)'}
                  <span className="text-3 t-small" style={{ marginLeft: 8 }}>
                    · {c.signerRole.toLowerCase().replace('_', ' ')}
                  </span>
                </div>
                <div className="text-3 t-small">
                  Signed {fmtDate(c.signedAt)} · {' '}
                  {c.status === 'active'  && <>Active · valid until {fmtDate(c.validUntil)}</>}
                  {c.status === 'expired' && <>Expired {fmtDate(c.validUntil)}</>}
                  {c.status === 'revoked' && <>Revoked {c.revokedAt ? fmtDate(c.revokedAt) : ''}{c.revokedReason ? ` · ${c.revokedReason}` : ''}</>}
                  {c.status === 'missing' && <>—</>}
                </div>
              </div>
              <span
                className="wchip"
                style={{
                  background: isActive ? 'var(--ok, #16a34a)' : 'var(--fg-4)',
                  color: 'white', borderColor: 'transparent',
                }}
              >
                {c.status}
              </span>
              {isActive ? (
                <button
                  className="btn btn-sm"
                  disabled={busyId === c.id}
                  onClick={() => revoke(c)}
                >
                  {busyId === c.id ? 'Revoking…' : 'Revoke'}
                </button>
              ) : (
                <span style={{ width: 80 }} />
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

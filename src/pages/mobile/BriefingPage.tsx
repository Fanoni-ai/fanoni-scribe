import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { patients as patientsApi, visits as visitsApi, ApiError } from '../../lib/api';
import { useFetch } from '../../lib/use-fetch';
import { fmtDate, fmtDateTime, fmtDuration } from '../../lib/format';
import { Loading, ErrorView, Empty } from '../../components/AsyncState';

/* Patient briefing — the moment before recording.
 *
 *  • Renders demographics, active problems, meds, allergies, last visit.
 *  • A short "scheduled for" note serves as the chief-complaint hint Gemini
 *    will receive alongside the audio (passed as patient context).
 *  • "Start recording" creates a Visit row, then navigates to /visit/:id/record.
 *
 * URL: /patient/:patientId
 */
export function BriefingPage() {
  const { patientId } = useParams<{ patientId: string }>();
  if (!patientId) return <Empty title="Bad URL — missing patient id." />;
  return <Briefing patientId={patientId} />;
}

function Briefing({ patientId }: { patientId: string }) {
  const navigate = useNavigate();
  const patient  = useFetch(`pat:${patientId}`,    () => patientsApi.get(patientId), [patientId]);
  const history  = useFetch(`pat:${patientId}:vh`, () => visitsApi.list({ patientId }).then((r) => r.visits), [patientId]);

  const [reason, setReason]   = useState('');
  const [starting, setStarting] = useState(false);
  const [error, setError]     = useState<string | null>(null);

  async function startRecording() {
    setStarting(true);
    setError(null);
    try {
      const visit = await visitsApi.create(patientId, reason || undefined);
      // Pre-visit setup: declare additional voices (guardian, interpreter,
      // nurse, family member). Doctor + Patient are implicit — the setup
      // page lets the provider skip straight to consent if it's a standard
      // 2-person visit.
      navigate(`/web/visits/${visit.id}/setup`, { replace: true });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not start visit.');
      setStarting(false);
    }
  }

  if (patient.loading) return <Loading what="Loading patient…" />;
  if (patient.error)   return <ErrorView error={patient.error} onRetry={patient.refetch} />;
  if (!patient.data)   return <Empty title="Patient not found." />;

  const p = patient.data;
  const lastVisit = (history.data ?? [])[0];

  return (
    <div className="mobile-shell">
      <header className="mobile-header">
        {/* Mobile back link — hidden on desktop via the .main .mobile-header
         * rule in web.css. Desktop users see the topbar below instead. */}
        <Link to="/web" className="t-small">← Dashboard</Link>
        <div className="mobile-header__title">New visit</div>
        <span style={{ width: 56 }} />
      </header>

      <section className="mobile-content briefing">
        <div className="briefing__head">
          <div className="briefing__avatar">
            {p.name.split(' ').slice(0, 2).map((n) => n[0]).join('')}
          </div>
          <h1 className="t-h2 briefing__name">{p.name}</h1>
          <div className="text-3 t-small">
            {p.age ?? '—'}{p.sex ?? ''} · MRN {p.mrn}
            {p.dob ? <> · DOB {fmtDate(p.dob)}</> : null}
          </div>
        </div>

        {/* Reason / chief-complaint hint — also goes to Gemini as context */}
        <div className="field" style={{ marginTop: 'var(--s-6)' }}>
          <label className="field__label" htmlFor="reason">Reason for visit (optional)</label>
          <input
            id="reason"
            className="input"
            placeholder="e.g. Productive cough × 5 days"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            autoCorrect="off"
          />
          <p className="text-3 t-small" style={{ marginTop: 'var(--s-1)' }}>
            Helps the AI focus the note. You can leave this blank.
          </p>
        </div>

        <section className="briefing__group">
          <h2 className="t-micro text-3">Active problems</h2>
          {p.problems.length === 0
            ? <div className="briefing__empty">No active problems on file.</div>
            : <ul className="briefing__list">{p.problems.map((x) => <li key={x}>{x}</li>)}</ul>}
        </section>

        <section className="briefing__group">
          <h2 className="t-micro text-3">Current medications</h2>
          {p.meds.length === 0
            ? <div className="briefing__empty">None on file.</div>
            : <ul className="briefing__list">{p.meds.map((x) => <li key={x}>{x}</li>)}</ul>}
        </section>

        <section className="briefing__group">
          <h2 className="t-micro text-3">Allergies</h2>
          <ul className="briefing__list briefing__list--inline">
            {p.allergies.length === 0
              ? <li><span className="briefing__empty">NKDA</span></li>
              : p.allergies.map((a) => <li key={a}><span className="tag tag--draft">{a}</span></li>)}
          </ul>
        </section>

        <section className="briefing__group">
          <h2 className="t-micro text-3">Last visit</h2>
          {history.loading
            ? <div className="briefing__empty">Loading…</div>
            : lastVisit
              ? <div className="briefing__last-visit">
                  <div className="briefing__last-visit-meta t-small">
                    {fmtDateTime(lastVisit.startedAt)} · {fmtDuration(lastVisit.durationSec ?? 0)}
                    <span className={`tag tag--${lastVisit.status}`} style={{ marginLeft: 'var(--s-2)' }}>{lastVisit.status}</span>
                  </div>
                  <div style={{ marginTop: 'var(--s-1)' }}>
                    {lastVisit.chiefComplaint || lastVisit.soap?.chiefComplaint || <span className="text-3">No chief complaint recorded.</span>}
                  </div>
                </div>
              : <div className="briefing__empty">No prior visits.</div>}
        </section>

        {error && (
          <div role="alert" style={{
            padding: 'var(--s-3)', borderRadius: 'var(--r-2)',
            background: 'var(--err-soft)', color: 'var(--err)',
            fontSize: 'var(--t-small)', marginTop: 'var(--s-4)',
          }}>{error}</div>
        )}
      </section>

      <footer className="mobile-footer">
        <button
          className="btn btn--primary btn--block"
          disabled={starting}
          onClick={startRecording}
        >
          {starting ? 'Starting…' : 'Start recording →'}
        </button>
      </footer>
    </div>
  );
}

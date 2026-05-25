import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  patients as patientsApi,
  visits as visitsApi,
  templates as templatesApi,
  ApiError,
  type ApiPatient,
  type ApiTemplateSuggestion,
} from '../../lib/api';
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
  const [pickedTemplateId, setPickedTemplateId] = useState<string | null>(null);

  async function startRecording() {
    setStarting(true);
    setError(null);
    try {
      const visit = await visitsApi.create(
        patientId,
        reason || undefined,
        pickedTemplateId ?? undefined,
      );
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

        <TemplateSuggestPanel
          reason={reason}
          patient={p}
          pickedTemplateId={pickedTemplateId}
          onPick={setPickedTemplateId}
        />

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

/* AI-suggested templates. Debounces on the reason input — when the doctor
 * has typed >= 3 characters, hits POST /api/templates/suggest and renders
 * the top 3 picks. Picking a card stores the templateId, which startRecording
 * threads into POST /api/visits so the Gemini pipeline uses that template's
 * sections.
 *
 * Hidden until reason is long enough — empty panels would be noise. */
function TemplateSuggestPanel({
  reason, patient, pickedTemplateId, onPick,
}: {
  reason: string;
  patient: ApiPatient;
  pickedTemplateId: string | null;
  onPick: (id: string | null) => void;
}) {
  const [suggestions, setSuggestions] = useState<ApiTemplateSuggestion[]>([]);
  const [loading, setLoading] = useState(false);
  // Track the latest request so a slow earlier one can't clobber a faster
  // later one (race condition when the doctor types quickly).
  const reqId = useRef(0);

  useEffect(() => {
    const trimmed = reason.trim();
    if (trimmed.length < 3) {
      setSuggestions([]);
      setLoading(false);
      return;
    }
    const myId = ++reqId.current;
    setLoading(true);
    const ctxBits = [
      patient.age != null ? `${patient.age}${patient.sex ?? ''}` : null,
      patient.problems.length ? `known problems: ${patient.problems.slice(0, 6).join(', ')}` : null,
    ].filter(Boolean).join(' · ');

    const t = setTimeout(() => {
      templatesApi.suggest({
        chiefComplaint: trimmed,
        patientContext: ctxBits || undefined,
        limit: 3,
      }).then((res) => {
        if (myId !== reqId.current) return; // a newer request superseded us
        setSuggestions(res.suggestions);
      }).catch(() => {
        if (myId !== reqId.current) return;
        setSuggestions([]);
      }).finally(() => {
        if (myId !== reqId.current) return;
        setLoading(false);
      });
    }, 450); // debounce so we don't fire on every keystroke
    return () => clearTimeout(t);
  }, [reason, patient.age, patient.sex, patient.problems]);

  if (reason.trim().length < 3) return null;

  return (
    <section
      className="briefing__group"
      data-testid="template-suggest-panel"
      style={{ marginTop: 'var(--s-4)' }}
    >
      <h2 className="t-micro text-3">Suggested templates</h2>
      {loading && suggestions.length === 0 ? (
        <div className="briefing__empty" data-testid="template-suggest-loading">
          Asking the AI for the best fit…
        </div>
      ) : suggestions.length === 0 ? (
        <div className="briefing__empty">
          No suggestions yet — default SOAP will be used.
        </div>
      ) : (
        <ul
          className="briefing__list"
          data-testid="template-suggest-list"
          style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: 'var(--s-2)' }}
        >
          {suggestions.map((s) => {
            const picked = pickedTemplateId === s.templateId;
            return (
              <li key={s.templateId}>
                <button
                  type="button"
                  data-testid={`template-suggest-pick-${s.templateId}`}
                  onClick={() => onPick(picked ? null : s.templateId)}
                  aria-pressed={picked}
                  style={{
                    width: '100%', textAlign: 'left',
                    padding: 'var(--s-3)',
                    borderRadius: 'var(--r-2)',
                    border: picked
                      ? '2px solid var(--brand-blue)'
                      : '1px solid var(--border)',
                    // Subtle tint of the brand blue when picked. Use a low-alpha
                    // overlay rather than a new token so it works in light + dark.
                    background: picked
                      ? 'color-mix(in srgb, var(--brand-blue) 10%, var(--surface))'
                      : 'var(--surface)',
                    boxShadow: picked
                      ? '0 0 0 3px color-mix(in srgb, var(--brand-blue) 18%, transparent)'
                      : 'none',
                    cursor: 'pointer',
                    transition: 'border-color 120ms, background 120ms, box-shadow 120ms',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--s-2)' }}>
                    {/* Always-on checkbox-style affordance — readable even when
                     *  color contrast isn't (color-blind a11y). Filled when picked. */}
                    <span
                      aria-hidden="true"
                      style={{
                        width: 18, height: 18, borderRadius: 4, flexShrink: 0,
                        border: `2px solid ${picked ? 'var(--brand-blue)' : 'var(--border-strong)'}`,
                        background: picked ? 'var(--brand-blue)' : 'transparent',
                        display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                        color: '#fff', fontSize: 12, lineHeight: 1, fontWeight: 700,
                      }}
                    >{picked ? '✓' : ''}</span>
                    <strong>{s.templateName}</strong>
                    <span
                      className={`tag tag--${s.confidence === 'high' ? 'signed' : s.confidence === 'medium' ? 'draft' : 'processing'}`}
                      style={{ marginLeft: 'auto' }}
                    >
                      {s.confidence}
                    </span>
                  </div>
                  <div className="text-3 t-small" style={{ marginTop: 'var(--s-1)', paddingLeft: 26 }}>
                    {s.rationale}
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

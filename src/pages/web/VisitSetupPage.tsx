import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  visits as visitsApi,
  visitParticipants as vpApi,
  type ApiVisitParticipant,
  type SpeakerRole,
  SPEAKER_ROLE_LABEL,
  ApiError,
} from '../../lib/api';
import { useFetch } from '../../lib/use-fetch';
import { Loading, ErrorView, Empty } from '../../components/AsyncState';

/* Visit setup — declare everyone the recording will capture.
 *
 * DOCTOR + PATIENT are implicit on every visit (the pipeline falls back to
 * them when no participants are declared). This page lets the provider add
 * any additional voices BEFORE the consent + record step:
 *
 *   LEGAL_GUARDIAN  parent / spouse with power of attorney
 *   INTERPRETER     language interpreter (with BCP-47 language tag)
 *   NURSE           clinic staff present + speaking
 *   FAMILY_MEMBER   family in the room
 *   OTHER_PROVIDER  resident / specialist
 *   OTHER           anyone else
 *
 * The list is sent to Gemini as participant context — the model uses it to
 * diarize utterances by role and to attribute statements correctly in the
 * SOAP narrative ("Per guardian, the patient has had…").
 *
 * "Continue" advances to the consent screen. Per-participant consent
 * signatures land in Phase 3a-2 (see PRODUCTION_PLAN Tier 3.13).
 *
 * URL: /web/visits/:id/setup
 */
export function VisitSetupPage() {
  const { id } = useParams<{ id: string }>();
  if (!id) return <Empty title="Bad URL — missing visit id." />;
  return <Setup visitId={id} />;
}

const ADD_ROLES: SpeakerRole[] = [
  'LEGAL_GUARDIAN',
  'INTERPRETER',
  'NURSE',
  'FAMILY_MEMBER',
  'OTHER_PROVIDER',
  'OTHER',
];

// BCP-47 tags + display names for the interpreter language picker.
// USA-first — US Census top non-English languages, in roughly that order
// of speaker count. The Gemini model accepts any BCP-47 tag — this list
// is just for the UI dropdown. Extend it for niche cases if a clinic
// asks. (Tenant documentation language is configured separately in
// Settings → Tenant.)
const LANG_OPTIONS: { code: string; label: string }[] = [
  { code: 'en', label: 'English' },
  { code: 'es', label: 'Spanish' },
  { code: 'zh', label: 'Chinese (Mandarin/Cantonese)' },
  { code: 'vi', label: 'Vietnamese' },
  { code: 'tl', label: 'Tagalog (Filipino)' },
  { code: 'ar', label: 'Arabic' },
  { code: 'ko', label: 'Korean' },
  { code: 'ru', label: 'Russian' },
  { code: 'fr', label: 'French / Haitian Creole' },
  { code: 'pt', label: 'Portuguese' },
];

function Setup({ visitId }: { visitId: string }) {
  const navigate = useNavigate();

  const visit = useFetch(
    `visit:${visitId}`,
    () => visitsApi.get(visitId),
    [visitId],
  );

  const parts = useFetch(
    `visit:${visitId}:participants`,
    () => vpApi.list(visitId).then((r) => r.participants),
    [visitId],
  );

  const [role, setRole] = useState<SpeakerRole>('LEGAL_GUARDIAN');
  const [name, setName] = useState('');
  const [relationship, setRelationship] = useState('');
  const [lang, setLang] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // For INTERPRETER, language is the most useful field — show it prominently.
  // For LEGAL_GUARDIAN / FAMILY_MEMBER, relationship is the useful one.
  const showRelationship = role === 'LEGAL_GUARDIAN' || role === 'FAMILY_MEMBER';
  const showLang = role === 'INTERPRETER';

  // Has the provider already declared the new participant's role? Roles like
  // LEGAL_GUARDIAN have no "one per visit" constraint, but it's good UX to
  // warn before posting.
  const dupWarning = useMemo(() => {
    if (!parts.data) return null;
    const same = parts.data.filter((p) => p.role === role);
    if (same.length === 0) return null;
    return `Already added: ${same.map((p) => p.name ?? SPEAKER_ROLE_LABEL[p.role]).join(', ')}.`;
  }, [parts.data, role]);

  async function addParticipant() {
    setBusy(true);
    setError(null);
    try {
      await vpApi.add(visitId, {
        role,
        name: name.trim() || null,
        relationship: showRelationship ? relationship.trim() || null : null,
        lang: showLang ? lang || null : null,
      });
      setName('');
      setRelationship('');
      setLang('');
      await parts.refetch();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not add participant.');
    } finally {
      setBusy(false);
    }
  }

  async function removeParticipant(p: ApiVisitParticipant) {
    setError(null);
    try {
      await vpApi.remove(visitId, p.id);
      await parts.refetch();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not remove.');
    }
  }

  if (visit.loading) return <Loading what="Loading visit…" />;
  if (visit.error)   return <ErrorView error={visit.error} onRetry={visit.refetch} />;
  if (!visit.data)   return <Empty title="Visit not found." />;

  const v = visit.data;
  if (v.status === 'signed' || v.status === 'cancelled') {
    return (
      <Empty
        title={`This visit is ${v.status}.`}
        hint="Participants can only be edited before the note is signed."
      />
    );
  }

  const extras = parts.data ?? [];

  return (
    <div className="page page--narrow">
      <header className="page__head">
        <div>
          <div className="t-micro text-3">Visit setup · Step 1 of 3</div>
          <h1 className="t-h2">Who's in the room?</h1>
          <p className="text-3" style={{ maxWidth: 560 }}>
            Declare everyone whose voice will be on the recording. The doctor
            and patient are assumed — only add additional voices: a guardian
            speaking for the patient, an interpreter, a nurse, family, or
            another provider. Gemini uses this list to label each utterance.
          </p>
        </div>
        <div className="t-small text-3">
          <strong>{v.patientName}</strong> · {v.patientMrn ?? '—'}
        </div>
      </header>

      <section className="card" style={{ marginTop: 'var(--s-4)' }}>
        <h2 className="t-h3">Implicit roles</h2>
        <p className="text-3 t-small">Always present — no action needed.</p>
        <ul className="participant-list">
          <li className="participant-row">
            <span className="participant-row__role tag tag--draft">Doctor</span>
            <span className="participant-row__name">{v.providerName}</span>
          </li>
          <li className="participant-row">
            <span className="participant-row__role tag tag--draft">Patient</span>
            <span className="participant-row__name">{v.patientName}</span>
          </li>
        </ul>
      </section>

      <section className="card" style={{ marginTop: 'var(--s-4)' }}>
        <h2 className="t-h3">Additional voices</h2>
        {extras.length === 0
          ? <p className="text-3 t-small">None added yet. A standard 2-person visit is fine — leave this blank and continue.</p>
          : (
            <ul className="participant-list">
              {extras.map((p) => (
                <li key={p.id} className="participant-row">
                  <span className="participant-row__role tag tag--draft">
                    {SPEAKER_ROLE_LABEL[p.role]}
                  </span>
                  <span className="participant-row__name">
                    {p.name || <span className="text-3">(unnamed)</span>}
                    {p.relationship && <span className="text-3 t-small"> · {p.relationship}</span>}
                    {p.lang && <span className="text-3 t-small"> · speaks {p.lang}</span>}
                  </span>
                  <button
                    className="btn btn--ghost btn--sm"
                    onClick={() => removeParticipant(p)}
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )
        }
      </section>

      <section className="card" style={{ marginTop: 'var(--s-4)' }}>
        <h2 className="t-h3">Add a voice</h2>
        <div className="field-grid">
          <div className="field">
            <label className="field__label" htmlFor="vp-role">Role</label>
            <select
              id="vp-role"
              className="input"
              value={role}
              onChange={(e) => setRole(e.target.value as SpeakerRole)}
            >
              {ADD_ROLES.map((r) => (
                <option key={r} value={r}>{SPEAKER_ROLE_LABEL[r]}</option>
              ))}
            </select>
          </div>

          <div className="field">
            <label className="field__label" htmlFor="vp-name">Name (optional)</label>
            <input
              id="vp-name"
              className="input"
              placeholder="e.g. Jane Smith"
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoCorrect="off"
            />
          </div>

          {showRelationship && (
            <div className="field">
              <label className="field__label" htmlFor="vp-rel">Relationship</label>
              <input
                id="vp-rel"
                className="input"
                placeholder={role === 'LEGAL_GUARDIAN' ? 'e.g. father, spouse, power of attorney' : 'e.g. son, sister'}
                value={relationship}
                onChange={(e) => setRelationship(e.target.value)}
                autoCorrect="off"
              />
            </div>
          )}

          {showLang && (
            <div className="field">
              <label className="field__label" htmlFor="vp-lang">Interprets to / from</label>
              <select
                id="vp-lang"
                className="input"
                value={lang}
                onChange={(e) => setLang(e.target.value)}
              >
                <option value="">— pick a language —</option>
                {LANG_OPTIONS.map((l) => (
                  <option key={l.code} value={l.code}>{l.label} ({l.code})</option>
                ))}
              </select>
              <p className="text-3 t-small" style={{ marginTop: 'var(--s-1)' }}>
                The interpreter's lines stay in the spoken language in the
                transcript. The SOAP note attributes content to whoever they
                were translating for.
              </p>
            </div>
          )}
        </div>

        {dupWarning && (
          <p className="text-3 t-small" style={{ marginTop: 'var(--s-2)' }}>{dupWarning}</p>
        )}
        {error && (
          <div role="alert" style={{
            padding: 'var(--s-3)', borderRadius: 'var(--r-2)',
            background: 'var(--err-soft)', color: 'var(--err)',
            fontSize: 'var(--t-small)', marginTop: 'var(--s-3)',
          }}>{error}</div>
        )}

        <button
          className="btn btn--secondary"
          style={{ marginTop: 'var(--s-3)' }}
          disabled={busy}
          onClick={addParticipant}
        >
          {busy ? 'Adding…' : '+ Add participant'}
        </button>
      </section>

      <footer className="page__footer" style={{ marginTop: 'var(--s-6)', display: 'flex', justifyContent: 'space-between', gap: 'var(--s-3)' }}>
        <Link to="/web" className="btn btn--ghost">← Back</Link>
        <button
          className="btn btn--primary"
          onClick={() => navigate(`/web/visits/${visitId}/consent`)}
        >
          Continue to consent →
        </button>
      </footer>
    </div>
  );
}

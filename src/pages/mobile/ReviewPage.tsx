import { useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { visits as visitsApi } from '../../lib/api';
import { useFetch } from '../../lib/use-fetch';
import { fmtMs } from '../../lib/format';
import { Loading, ErrorView, Empty } from '../../components/AsyncState';

/* Mobile-formatted SOAP review.
 *
 * Single-column. Transcript collapsed by default (keeps the SOAP front-and-
 * center on small screens). Tap "Sign & send" to finalize.
 *
 * URL: /visit/:id/review
 */
export function ReviewPage() {
  const { id } = useParams<{ id: string }>();
  // On desktop, send the user to the rich visit-detail page instead of the
  // mobile-shaped review. They get the audio player, two-pane transcript +
  // SOAP, ICD-10 panel, Sign & send button — all the desktop affordances.
  const isDesktop = typeof window !== 'undefined' &&
    window.matchMedia('(min-width: 1024px)').matches;
  if (!id) return <Empty title="Bad URL — missing visit id." />;
  if (isDesktop) return <Navigate to={`/web/visits/${id}`} replace />;
  return <Review id={id} />;
}

function Review({ id }: { id: string }) {
  const navigate = useNavigate();
  const visit = useFetch(`visit:${id}`, () => visitsApi.get(id), [id]);
  const [showTranscript, setShowTranscript] = useState(false);
  const [signing, setSigning] = useState(false);
  const [signed, setSigned] = useState(false);

  async function onSign() {
    setSigning(true);
    try {
      await visitsApi.sign(id);
      setSigned(true);
      // After signing, land on the rich visit-detail page for read-only review.
      setTimeout(() => navigate(`/web/visits/${id}`, { replace: true }), 1200);
    } catch (e) {
      alert((e as Error).message);
      setSigning(false);
    }
  }

  if (visit.loading) return <Loading what="Loading note…" />;
  if (visit.error)   return <ErrorView error={visit.error} onRetry={visit.refetch} />;
  if (!visit.data)   return <Empty title="Visit not found." />;

  const v = visit.data;
  const soap = v.soap;

  if (signed) {
    return (
      <div className="mobile-shell">
        <section className="mobile-content record__stage" style={{ alignItems: 'center', justifyContent: 'center' }}>
          <svg width="80" height="80" viewBox="0 0 64 64" fill="none">
            <circle cx="32" cy="32" r="30" fill="var(--ok-soft)" />
            <path d="M18 33 28 43 46 23" stroke="var(--ok)" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" fill="none" />
          </svg>
          <p className="t-h2" style={{ margin: 'var(--s-3) 0 0' }}>Signed</p>
          <p className="text-3 t-small">Returning to worklist…</p>
        </section>
      </div>
    );
  }

  return (
    <div className="mobile-shell">
      <header className="mobile-header">
        <Link to="/web/visits" className="t-small">← Visits</Link>
        <div className="mobile-header__title">Review</div>
        <span style={{ width: 56 }} />
      </header>

      <section className="mobile-content">
        <div style={{ marginBottom: 'var(--s-4)' }}>
          <div className="t-micro text-3">{v.patientName}</div>
          <h1 className="t-h2" style={{ margin: 'var(--s-1) 0 0' }}>
            {soap?.chiefComplaint || v.chiefComplaint || 'Visit note'}
          </h1>
          <span className={`tag tag--${v.status}`} style={{ marginTop: 'var(--s-2)', display: 'inline-flex' }}>
            {v.status}
          </span>
        </div>

        {v.status === 'error' && (
          <div role="alert" style={{
            padding: 'var(--s-3)', borderRadius: 'var(--r-2)',
            background: 'var(--err-soft)', color: 'var(--err)',
            fontSize: 'var(--t-small)', marginBottom: 'var(--s-4)',
          }}>
            Transcription failed. Audio is preserved — try again from the recording screen.
          </div>
        )}

        {soap ? <SoapBody soap={soap} /> : (
          <p className="text-3">No SOAP note yet. The visit may still be processing.</p>
        )}

        {v.transcript && v.transcript.length > 0 && (
          <div className="review__transcript">
            <button
              className="btn btn--ghost btn--block"
              onClick={() => setShowTranscript((s) => !s)}
              aria-expanded={showTranscript}
            >
              {showTranscript ? 'Hide' : 'Show'} transcript · {v.transcript.length} utterances
            </button>
            {showTranscript && (
              <div className="review__transcript-body">
                {v.transcript.map((line, i) => (
                  <div key={i} className="transcript-line" data-speaker={line.speaker}>
                    <span className="transcript-line__meta">{fmtMs(line.startMs ?? 0)}</span>
                    <span>
                      <span className="transcript-line__speaker">{line.speaker}</span>
                      <span className="transcript-line__text">{line.text}</span>
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      <footer className="mobile-footer">
        {v.status === 'signed' ? (
          <Link to="/web/visits" className="btn btn--ghost btn--block">Back to visits</Link>
        ) : (
          <button
            className="btn btn--primary btn--block"
            onClick={onSign}
            disabled={signing || v.status !== 'draft'}
          >
            {signing ? 'Signing…' : 'Sign & send'}
          </button>
        )}
      </footer>
    </div>
  );
}

function SoapBody({ soap }: { soap: NonNullable<ReturnType<typeof useFetch<ReturnType<typeof visitsApi.get> extends Promise<infer V> ? V : never>>['data']>['soap'] }) {
  if (!soap) return null;
  return (
    <div className="review__soap">
      <Section label="History of present illness">{soap.hpi || '—'}</Section>
      {Object.keys(soap.ros ?? {}).length > 0 && (
        <Section label="Review of systems">
          {Object.entries(soap.ros).map(([sys, txt]) => (
            <div key={sys} style={{ marginBottom: 'var(--s-2)' }}>
              <strong>{sys}.</strong> <span className="text-2">{txt}</span>
            </div>
          ))}
        </Section>
      )}
      {Object.keys(soap.exam ?? {}).length > 0 && (
        <Section label="Physical exam">
          {Object.entries(soap.exam).map(([sys, txt]) => (
            <div key={sys} style={{ marginBottom: 'var(--s-2)' }}>
              <strong>{sys}.</strong> <span className="text-2">{txt}</span>
            </div>
          ))}
        </Section>
      )}
      {(soap.assessment ?? []).length > 0 && (
        <Section label="Assessment">
          <ul>{soap.assessment.map((a, i) => <li key={i}>{a}</li>)}</ul>
        </Section>
      )}
      {(soap.plan ?? []).length > 0 && (
        <Section label="Plan">
          <ul>{soap.plan.map((p, i) => <li key={i}>{p}</li>)}</ul>
        </Section>
      )}
      {(soap.icd10 ?? []).length > 0 && (
        <Section label={`Codes · E/M ${soap.em || '—'}`}>
          <div className="code-pills" style={{ marginBottom: 'var(--s-2)' }}>
            {soap.icd10.map((c) => (
              <span key={c.code} className="code-pill">
                <span className={`code-pill__confidence code-pill__confidence--${c.confidence}`} />
                <span>{c.code}</span>
                <span className="code-pill__display">{c.display}</span>
              </span>
            ))}
          </div>
          <div className="code-pills">
            {(soap.cpt ?? []).map((c) => (
              <span key={c.code} className="code-pill">
                <span>{c.code}</span>
                <span className="code-pill__display">{c.display}</span>
              </span>
            ))}
          </div>
        </Section>
      )}
    </div>
  );
}

function Section({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="soap-section">
      <div className="soap-section__label">{label}</div>
      <div className="soap-section__body">{children}</div>
    </div>
  );
}

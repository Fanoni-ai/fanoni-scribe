/* Full-screen consent gate.
 *
 * Shown after Briefing's "Start recording" creates the visit, BEFORE the
 * RecordingPage will let the doctor tap the mic.
 *
 * The screen is patient-facing — language is plain English (or the tenant's
 * consent template once that lands in Admin → Consent). The signature pad
 * captures touch/mouse strokes. On Confirm:
 *   • PNG of the signature is POSTed to /api/visits/:id/consent
 *   • Server writes a DocumentReference(kind=consent) + audit event
 *   • We navigate to /visit/:id/record
 *
 * On Decline:
 *   • POST /api/visits/:id/cancel
 *   • Navigate back to /worklist
 */
import { useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { visits as visitsApi, tenant as tenantApi, type ApiVisit } from '../../lib/api';
import { useFetch } from '../../lib/use-fetch';
import { Loading, ErrorView, Empty } from '../../components/AsyncState';
import { SignaturePad, type SignaturePadHandle } from '../../components/SignaturePad';

export function ConsentPage() {
  const { id } = useParams<{ id: string }>();
  if (!id) return <Empty title="Bad URL — missing visit id." />;
  return <Consent id={id} />;
}

function Consent({ id }: { id: string }) {
  const navigate = useNavigate();
  const visit  = useFetch(`visit:${id}`, () => visitsApi.get(id), [id]);
  // Tenant-defined consent template. Falls back to the built-in English text
  // below if the tenant hasn't customized it.
  const tenant = useFetch('tenant:consent', () => tenantApi.get(), []);

  const padRef = useRef<SignaturePadHandle>(null);
  const [hasSignature, setHasSignature] = useState(false);
  const [strokeCount, setStrokeCount] = useState(0);
  const [pointCount, setPointCount] = useState(0);
  const [agreed, setAgreed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (visit.loading) return <Loading what="Loading visit…" />;
  if (visit.error)   return <ErrorView error={visit.error} onRetry={visit.refetch} />;
  if (!visit.data)   return <Empty title="Visit not found." />;

  const v = visit.data;
  // Accept either ≥3 separate strokes (printed signature: J. S.) OR a single
  // continuous stroke with enough motion (cursive). Rejects an accidental tap
  // (1 stroke, ~1 point).
  const meaningfulSig = hasSignature && (strokeCount >= 3 || pointCount >= 30);
  const canConfirm = agreed && meaningfulSig && !submitting;

  async function onConfirm() {
    if (!canConfirm) return;
    const png = padRef.current?.toPng();
    if (!png) return;
    setSubmitting(true);
    setError(null);
    try {
      await visitsApi.consent(id, png);
      navigate(`/web/visits/${id}/record`, { replace: true });
    } catch (e) {
      setError((e as Error).message);
      setSubmitting(false);
    }
  }

  async function onDecline() {
    if (!confirm('Decline consent and cancel this visit?')) return;
    try {
      await visitsApi.cancel(id);
    } catch { /* best-effort */ }
    navigate('/web', { replace: true });
  }

  return (
    <div className="mobile-shell">
      <header className="mobile-header">
        <span style={{ width: 56 }} />
        <div className="mobile-header__title">Consent</div>
        <span style={{ width: 56 }} />
      </header>

      <section className="mobile-content consent">
        <PatientCard visit={v} />

        <h1 className="t-h2 consent__title" style={{ marginTop: 'var(--s-5)' }}>
          We&apos;d like to record your visit.
        </h1>

        <div className="consent__body">
          {tenant.data?.consentTemplate ? (
            // Tenant has a custom template — render as plain text with {provider}
            // and {retention_days} interpolation. Preserves line breaks via
            // white-space: pre-wrap.
            <p style={{ whiteSpace: 'pre-wrap', fontSize: 15, lineHeight: 1.55 }}>
              {tenant.data.consentTemplate
                .replaceAll('{provider}',        v.providerName)
                .replaceAll('{retention_days}', '30')}
            </p>
          ) : (
            <>
              <ConsentLine
                head="What it does"
                body="An audio recording helps your provider write your medical note without typing during the visit. They can focus on you."
              />
              <ConsentLine
                head="What it doesn't do"
                body="Audio only — never video. The recording is used to draft your note, then deleted within 30 days."
              />
              <ConsentLine
                head="Who sees it"
                body={`Only ${v.providerName} and the care team at your clinic. Your provider reviews and signs every note before it enters your chart.`}
              />
              <ConsentLine
                head="You can stop anytime"
                body="Say so during the visit, or tap the End button. The recording is deleted immediately."
              />
            </>
          )}
        </div>

        <label className="consent__check">
          <input
            type="checkbox"
            checked={agreed}
            onChange={(e) => setAgreed(e.target.checked)}
          />
          <span>I consent to having today&apos;s visit recorded by Fanoni Scribe for the purposes above.</span>
        </label>

        <div className="consent__sign">
          <div className="consent__sign-head">
            <span className="t-micro text-3">Patient signature</span>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => { padRef.current?.clear(); setHasSignature(false); setStrokeCount(0); setPointCount(0); }}
              disabled={!hasSignature}
            >Clear</button>
          </div>
          <SignaturePad
            ref={padRef}
            onChange={(empty, strokes, points) => {
              setHasSignature(!empty);
              setStrokeCount(strokes);
              setPointCount(points);
            }}
          />
        </div>

        {error && (
          <div role="alert" className="consent__error">{error}</div>
        )}
      </section>

      <footer className="mobile-footer consent__footer">
        <button className="btn btn-ghost btn--block" onClick={onDecline} disabled={submitting}>
          Decline
        </button>
        <button
          className="btn btn-primary btn--block"
          onClick={onConfirm}
          disabled={!canConfirm}
        >
          {submitting ? 'Recording consent…' : 'I agree — start visit'}
        </button>
      </footer>
    </div>
  );
}

function PatientCard({ visit }: { visit: ApiVisit }) {
  const initials = visit.patientName.split(' ').slice(0, 2).map((n) => n[0]).join('');
  return (
    <div className="consent__patient">
      <span className="consent__patient-avatar">{initials}</span>
      <div style={{ flex: 1 }}>
        <div style={{ fontWeight: 500 }}>{visit.patientName}</div>
        <div className="text-3 t-small">
          {visit.patientSex ?? '—'} · MRN {visit.patientMrn ?? '—'} · {visit.providerName}
        </div>
      </div>
    </div>
  );
}

function ConsentLine({ head, body }: { head: string; body: string }) {
  return (
    <div className="consent__line">
      <div className="consent__line-head">{head}</div>
      <div className="consent__line-body">{body}</div>
    </div>
  );
}

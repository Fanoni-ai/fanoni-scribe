/* Full-screen consent gate — TIER 3.13 annual evergreen edition.
 *
 * Shown after Briefing → Setup. For each REQUIRED signer (patient + any
 * non-staff participant: legal guardian / family / other), check whether
 * an active annual consent is already on file:
 *
 *   - Active (signed within the last 365 days, not revoked) → show a
 *     green "Already on file · valid until {date}" banner and let the
 *     provider advance without re-prompting.
 *   - Missing / expired / revoked → present the signature pad for THAT
 *     signer. Saves to person_consents (annual store) + visit_consents
 *     (audit snapshot).
 *
 * Clinic staff (interpreter / nurse / other provider) are NEVER prompted
 * — they're covered by the tenant BAA. The backend's
 * requiredSignersForVisit() filters them out.
 *
 * On Decline: cancels the visit.
 *
 * URL: /web/visits/:id/consent
 */
import { useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  visits as visitsApi,
  tenant as tenantApi,
  consents as consentsApi,
  type ApiVisit,
  type ApiSignerSlot,
} from '../../lib/api';
import { useFetch } from '../../lib/use-fetch';
import { fmtDate } from '../../lib/format';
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
  const tenant = useFetch('tenant:consent', () => tenantApi.get(), []);
  const status = useFetch(
    `visit:${id}:consents`,
    () => consentsApi.forVisit(id),
    [id],
  );

  const padRef = useRef<SignaturePadHandle>(null);
  const [hasSignature, setHasSignature] = useState(false);
  const [strokeCount, setStrokeCount] = useState(0);
  const [pointCount, setPointCount] = useState(0);
  const [agreed, setAgreed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The "current signer" is the first slot that's NOT active. When every
  // signer is active, currentSigner is null and the footer shows a single
  // "Continue to recording" button.
  const currentSigner: ApiSignerSlot | null = useMemo(() => {
    const signers = status.data?.signers ?? [];
    return signers.find((s) => s.status !== 'active') ?? null;
  }, [status.data]);

  if (visit.loading || status.loading) return <Loading what="Loading consent…" />;
  if (visit.error)   return <ErrorView error={visit.error}  onRetry={visit.refetch} />;
  if (status.error)  return <ErrorView error={status.error} onRetry={status.refetch} />;
  if (!visit.data || !status.data) return <Empty title="Visit not found." />;

  const v = visit.data;
  const signers = status.data.signers;
  const allSigned = status.data.allSigned;

  // Signature meaningful? Either 3+ strokes (printed) or a single
  // continuous stroke with enough motion (cursive).
  const meaningfulSig = hasSignature && (strokeCount >= 3 || pointCount >= 30);
  const canConfirm = agreed && meaningfulSig && !submitting && currentSigner !== null;

  async function onConfirm() {
    if (!canConfirm || !currentSigner) return;
    const png = padRef.current?.toPng();
    if (!png) return;
    setSubmitting(true);
    setError(null);
    try {
      const tpl = tenant.data?.consentTemplate ?? undefined;
      await consentsApi.signForVisit(id, {
        signerKey:    currentSigner.signerKey,
        signaturePng: png,
        templateText: tpl,
      });
      // Reset pad + checkbox for the next signer, refresh signer list.
      padRef.current?.clear();
      setHasSignature(false);
      setStrokeCount(0);
      setPointCount(0);
      setAgreed(false);
      await status.refetch();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  function onContinue() {
    navigate(`/web/visits/${id}/record`, { replace: true });
  }

  async function onDecline() {
    if (!confirm('Decline consent and cancel this visit?')) return;
    try { await visitsApi.cancel(id); } catch { /* best-effort */ }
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

        {/* Per-signer status strip — one row per required signer. Active
            rows show a green check + valid-until date; pending rows show
            the role + name with a pencil icon. */}
        <SignerStatusList signers={signers} currentKey={currentSigner?.signerKey ?? null} />

        {currentSigner ? (
          <>
            <h1 className="t-h2 consent__title" style={{ marginTop: 'var(--s-5)' }}>
              {currentSigner.signerRole === 'PATIENT'
                ? <>We&apos;d like to record your visit.</>
                : <>Consent needed from {currentSigner.signerName}.</>}
            </h1>

            <div className="consent__body">
              {/* Audio retention quoted to the patient comes from the
                  tenant setting (Admin → Data retention), bounded by the
                  GCS bucket lifecycle. Never hardcode this number — what
                  the patient is told MUST match what the cleanup cron
                  actually does. */}
              {tenant.data?.consentTemplate ? (
                <p style={{ whiteSpace: 'pre-wrap', fontSize: 15, lineHeight: 1.55 }}>
                  {tenant.data.consentTemplate
                    .replaceAll('{provider}',        v.providerName)
                    .replaceAll('{retention_days}', String(tenant.data.audioRetentionDays))}
                </p>
              ) : (
                <>
                  <ConsentLine head="What it does" body="An audio recording helps your provider write your medical note without typing during the visit. They can focus on you." />
                  <ConsentLine head="What it doesn't do" body={`Audio only — never video. The recording is used to draft your note, then deleted within ${tenant.data?.audioRetentionDays ?? 30} days.`} />
                  <ConsentLine head="Who sees it" body={`Only ${v.providerName} and the care team at your clinic. Your provider reviews and signs every note before it enters your chart.`} />
                  <ConsentLine head="You can stop anytime" body="Say so during the visit, or tap the End button. The recording is deleted immediately." />
                </>
              )}

              {/* Annual-consent banner shown for BOTH the default copy AND
                  any tenant-custom template. Tier 3.13 changed this from
                  per-visit signing to once-per-365-days, and the patient
                  needs to see that regardless of which template the clinic
                  uses. */}
              <ConsentLine
                head="Annual consent"
                body="Sign once — this consent is valid for one year. You can revoke it any time and you won't be asked again at every visit until then."
              />
            </div>

            <label className="consent__check">
              <input
                type="checkbox"
                checked={agreed}
                onChange={(e) => setAgreed(e.target.checked)}
              />
              <span>I, {currentSigner.signerName} ({currentSigner.signerRole.toLowerCase().replace('_', ' ')}), consent to recording for the purposes above. This consent is valid for 1 year.</span>
            </label>

            <div className="consent__sign">
              <div className="consent__sign-head">
                <span className="t-micro text-3">{currentSigner.signerRole === 'PATIENT' ? 'Patient signature' : `${currentSigner.signerName} — signature`}</span>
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
          </>
        ) : (
          // All signers active — nothing to do here, just continue.
          <div className="consent__all-set" style={{ marginTop: 'var(--s-5)' }}>
            <h1 className="t-h2">Consent already on file.</h1>
            <p className="text-3">
              Every required signer has an active annual consent. No signatures needed today.
            </p>
          </div>
        )}

        {error && (
          <div role="alert" className="consent__error">{error}</div>
        )}
      </section>

      <footer className="mobile-footer consent__footer">
        <button className="btn btn-ghost btn--block" onClick={onDecline} disabled={submitting}>
          Decline
        </button>
        {currentSigner ? (
          <button
            className="btn btn-primary btn--block"
            onClick={onConfirm}
            disabled={!canConfirm}
          >
            {submitting
              ? 'Saving…'
              : (currentSigner.signerRole === 'PATIENT'
                  ? 'I agree — start visit'
                  : `Save signature for ${currentSigner.signerName}`)}
          </button>
        ) : (
          <button
            className="btn btn-primary btn--block"
            onClick={onContinue}
            disabled={!allSigned}
          >
            Continue to recording →
          </button>
        )}
      </footer>
    </div>
  );
}

function SignerStatusList({
  signers,
  currentKey,
}: {
  signers: ApiSignerSlot[];
  currentKey: string | null;
}) {
  if (signers.length === 0) return null;
  return (
    <ul className="consent__signers" style={{ listStyle: 'none', margin: '12px 0 0', padding: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
      {signers.map((s) => {
        const isCurrent = s.signerKey === currentKey;
        const isActive  = s.status === 'active';
        return (
          <li
            key={s.signerKey}
            style={{
              display: 'flex', alignItems: 'center', gap: 10,
              padding: '8px 10px', borderRadius: 8,
              border: '1px solid var(--hairline)',
              background: isActive ? 'var(--ok-soft, #e7f7ec)' : (isCurrent ? 'var(--surface-2)' : 'var(--surface-1)'),
            }}
          >
            <span style={{
              width: 18, height: 18, borderRadius: '50%',
              display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
              background: isActive ? 'var(--ok, #16a34a)' : 'var(--fg-4)',
              color: 'white', fontSize: 11, fontWeight: 700,
            }}>{isActive ? '✓' : '…'}</span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 500, fontSize: 14 }}>
                {s.signerName}
                <span className="text-3 t-small" style={{ marginLeft: 6 }}>
                  · {s.signerRole.toLowerCase().replace('_', ' ')}
                </span>
              </div>
              <div className="text-3 t-small">
                {s.status === 'active' && s.activeConsent
                  ? `Active · valid until ${fmtDate(s.activeConsent.validUntil)}`
                  : s.status === 'expired'
                    ? 'Annual consent expired — needs re-signing.'
                    : s.status === 'revoked'
                      ? 'Previously revoked — needs re-signing.'
                      : 'No active consent on file.'}
              </div>
            </div>
          </li>
        );
      })}
    </ul>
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

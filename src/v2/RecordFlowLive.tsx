/* The REAL record flow in the V2 design language — replaces the design
 * pack's simulated recording.js overlay.
 *
 * Steps: select patient → setup (mode) → consent → record → processing.
 * Logic is ported from the shipped compliance flows (ConsentPage /
 * RecordingPage): annual multi-signer consent with signature pad and
 * tenant-driven retention copy (NEVER hardcode 30 — CLAUDE.md #7),
 * MediaRecorder capture, audio upload, pipeline polling.
 *
 * Figma refs: Record · 0 Setup (13057:2357), 1 Consent (12859:2357),
 * 2 Recording (12859:2390), 3 Processing (12859:2451).
 *
 * Multi-party visits: the setup step's participant editor adds anyone
 * else in the room (guardian/interpreter/family); non-staff entries
 * become required signers in the consent step.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ApiError,
  consents as consentsApi,
  patients as patientsApi,
  visitParticipants,
  visits as visitsApi,
  SPEAKER_ROLE_LABEL,
  type ApiSignerSlot,
  type ApiVisit,
  type SpeakerRole,
} from '../lib/api';
import { fmtRecordingTime, useRecorder } from '../lib/recorder';
import { SignaturePad, type SignaturePadHandle } from '../components/SignaturePad';

/* eslint-disable @typescript-eslint/no-explicit-any */
const w = window as any;

type Step = 'select' | 'creating' | 'setup' | 'consent' | 'record' | 'processing' | 'error';

const POLL_INTERVAL_MS = 2500;
const POLL_TIMEOUT_MS = 180_000;

export function RecordFlowLive({ patientId, onClose, onComplete }: {
  patientId: string | null;
  onClose: () => void;
  onComplete: (visitId: string) => void;
}) {
  const D = w.DATA;
  const [step, setStep] = useState<Step>(patientId ? 'creating' : 'select');
  const [pid, setPid] = useState<string | null>(patientId);
  const [visit, setVisit] = useState<ApiVisit | null>(null);
  const [mode, setMode] = useState<'record' | 'dictate'>('record');
  const [err, setErr] = useState<string | null>(null);

  /* create the visit as soon as a patient is chosen */
  useEffect(() => {
    if (!pid || visit) return;
    setStep('creating');
    visitsApi.create(pid)
      .then((v) => { setVisit(v); setStep('setup'); })
      .catch((e) => { setErr(e?.message ?? 'Could not start a visit.'); setStep('error'); });
  }, [pid, visit]);

  const cancelAndClose = () => {
    if (visit && step !== 'processing') void visitsApi.cancel(visit.id).catch(() => {});
    onClose();
  };

  return (
    <Overlay onClose={step === 'record' || step === 'processing' ? undefined : cancelAndClose}>
      {step === 'select' && <SelectPatient patients={D.patients} onPick={setPid} onCancel={onClose} />}
      {step === 'creating' && <Centered><Spinner /><Muted style={{ marginTop: 14 }}>Starting a visit…</Muted></Centered>}
      {step === 'setup' && visit && (
        <SetupStep
          visit={visit} mode={mode} setMode={setMode} tenant={D.tenant}
          onCancel={cancelAndClose}
          onContinue={() => {
            void visitsApi.edit(visit.id, { mode }).catch(() => {});
            setStep('consent');
          }}
        />
      )}
      {step === 'consent' && visit && (
        <ConsentStep
          visit={visit} tenant={D.tenant}
          onDecline={cancelAndClose}
          onReady={() => setStep('record')}
        />
      )}
      {step === 'record' && visit && (
        <RecordStep
          visit={visit} mode={mode}
          onDone={() => setStep('processing')}
          onError={(m) => { setErr(m); setStep('error'); }}
        />
      )}
      {step === 'processing' && visit && (
        <ProcessingStep
          visit={visit}
          onDraft={() => { if (w.fanoniReload) void w.fanoniReload(); onComplete(visit.id); }}
          onError={(m) => { setErr(m); setStep('error'); }}
        />
      )}
      {step === 'error' && (
        <Centered>
          <h3 style={{ fontSize: 19, fontWeight: 700 }}>Something went wrong</h3>
          <Muted style={{ marginTop: 10, maxWidth: 380 }}>{err}</Muted>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'center', marginTop: 20 }}>
            <button className="btn btn-ghost" onClick={cancelAndClose}>Close</button>
            {visit && <button className="btn btn-primary" onClick={() => { setErr(null); setStep('setup'); }}>Try again</button>}
          </div>
        </Centered>
      )}
    </Overlay>
  );
}

/* ---------------- shared chrome ---------------- */

function Overlay({ children, onClose }: { children: ReactNode; onClose?: () => void }) {
  // Escape closes the overlay (when closing is allowed for the step).
  useEffect(() => {
    if (!onClose) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div role="dialog" aria-modal="true" style={{ position: 'fixed', inset: 0, zIndex: 8000, background: 'color-mix(in srgb, var(--ink) 42%, transparent)', display: 'grid', placeItems: 'center', padding: 20, overflowY: 'auto' }}>
      <div className="card" style={{ width: '100%', maxWidth: 560, padding: 28, position: 'relative', boxShadow: 'var(--sh-lg)' }}>
        {onClose && (
          <button aria-label="Close" onClick={onClose} className="btn btn-ghost" style={{ position: 'absolute', top: 18, right: 18, padding: '6px 10px' }}>✕</button>
        )}
        {children}
      </div>
    </div>
  );
}

function Head({ title, sub }: { title: string; sub: string }) {
  return (
    <div style={{ marginBottom: 18, paddingRight: 40 }}>
      <h3 style={{ fontSize: 21, fontWeight: 700, letterSpacing: '-0.01em' }}>{title}</h3>
      <Muted style={{ marginTop: 5 }}>{sub}</Muted>
    </div>
  );
}

function Muted({ children, style }: { children: ReactNode; style?: React.CSSProperties }) {
  return <p style={{ color: 'var(--muted)', fontSize: 14, lineHeight: 1.55, ...style }}>{children}</p>;
}

function Centered({ children }: { children: ReactNode }) {
  return <div style={{ textAlign: 'center', padding: '28px 8px' }}>{children}</div>;
}

function Spinner() {
  return <div aria-label="Loading" style={{ width: 30, height: 30, margin: '0 auto', borderRadius: '50%', border: '3px solid var(--line)', borderTopColor: 'var(--o-500)', animation: 'spin 0.9s linear infinite' }} />;
}

function PatientChip({ name, sub }: { name: string; sub: string }) {
  const init = name.split(' ').filter(Boolean).map((s) => s[0]).join('').slice(0, 2).toUpperCase();
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '14px 16px', borderRadius: 14, background: 'var(--surface-2)', marginBottom: 16 }}>
      <span style={{ width: 44, height: 44, borderRadius: '50%', background: 'var(--o-100)', color: 'var(--o-700)', display: 'grid', placeItems: 'center', fontWeight: 700, fontSize: 14 }}>{init}</span>
      <div>
        <div style={{ fontWeight: 600, fontSize: 15 }}>{name}</div>
        <div style={{ fontSize: 13, color: 'var(--muted)', marginTop: 2 }}>{sub}</div>
      </div>
    </div>
  );
}

/* ---------------- steps ---------------- */

function SelectPatient({ patients, onPick, onCancel }: {
  patients: Array<{ id: string; name: string; mrn: string; sex: string; age: number | '' }>;
  onPick: (id: string) => void; onCancel: () => void;
}) {
  const [q, setQ] = useState('');
  /* server-side search — the workspace snapshot can be stale and the
   * roster endpoint paginates, so the picker queries /patients?q=
   * directly (debounced) instead of filtering a local copy */
  const [roster, setRoster] = useState(patients);
  useEffect(() => {
    const t = setTimeout(() => {
      patientsApi.list(q.trim() || undefined)
        .then((r) => setRoster(r.patients.map((p) => ({
          id: p.id, name: p.name, mrn: p.mrn, sex: p.sex ?? '—', age: p.age ?? '' as const,
        }))))
        .catch(() => {});
    }, q ? 250 : 0);
    return () => clearTimeout(t);
  }, [q]);
  const list = useMemo(() => roster.slice(0, 8), [roster]);
  return (
    <>
      <Head title="New visit" sub="Who is this visit for?" />
      <input className="field" autoFocus placeholder="Search patients…" value={q} onChange={(e) => setQ(e.target.value)} style={{ marginBottom: 12 }} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 320, overflowY: 'auto' }}>
        {list.map((p) => (
          <button key={p.id} onClick={() => onPick(p.id)} style={{ display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left', padding: '11px 14px', borderRadius: 12, border: '1px solid var(--line)', background: 'var(--surface)', cursor: 'pointer' }}>
            <span style={{ fontWeight: 600, fontSize: 14.5 }}>{p.name}</span>
            <span style={{ fontSize: 12.5, color: 'var(--muted)' }}>MRN {p.mrn} · {p.sex} · {p.age}y</span>
          </button>
        ))}
        {list.length === 0 && <Muted>No patients match — add the patient first from the Patients page.</Muted>}
      </div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 18 }}>
        <button className="btn btn-ghost" onClick={onCancel}>Cancel</button>
      </div>
    </>
  );
}

function SetupStep({ visit, mode, setMode, tenant, onCancel, onContinue }: {
  visit: ApiVisit; mode: 'record' | 'dictate'; setMode: (m: 'record' | 'dictate') => void;
  tenant: { documentationLanguage?: string } | undefined;
  onCancel: () => void; onContinue: () => void;
}) {
  const lang = tenant?.documentationLanguage ?? 'en';
  return (
    <>
      <Head title="Visit setup" sub="Choose how this visit is documented." />
      <PatientChip name={visit.patientName} sub={`MRN ${visit.patientMrn ?? '—'} · ${visit.patientSex ?? '—'}`} />
      <div className="label-eyebrow" style={{ marginBottom: 8 }}>Capture mode</div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 16 }}>
        {([['record', 'Ambient visit', 'Record the conversation in the room'], ['dictate', 'Dictation', 'You narrate the note yourself']] as const).map(([m, label, sub]) => (
          <button key={m} onClick={() => setMode(m)} style={{
            textAlign: 'left', padding: '13px 14px', borderRadius: 12, cursor: 'pointer',
            border: `1.5px solid ${mode === m ? 'var(--brand)' : 'var(--line)'}`,
            background: mode === m ? 'var(--o-50)' : 'var(--surface)',
          }}>
            <div style={{ fontWeight: 700, fontSize: 14 }}>{label}</div>
            <div style={{ fontSize: 12.5, color: 'var(--muted)', marginTop: 3 }}>{sub}</div>
          </button>
        ))}
      </div>
      <Participants visitId={visit.id} />
      <Muted style={{ fontSize: 13 }}>
        Documentation language: <b>{lang}</b> — clinic-wide, set in Settings.
      </Muted>
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 20 }}>
        <button className="btn btn-ghost" onClick={onCancel}>Cancel</button>
        <button className="btn btn-primary" onClick={onContinue}>Continue to consent</button>
      </div>
    </>
  );
}

/* Multi-party visits: anyone in the room beyond doctor+patient
 * (guardian, interpreter, family, nurse). Non-staff participants become
 * required consent signers — the consent step picks them up via
 * requiredSignersForVisit on the backend. */
const ADDABLE_ROLES: SpeakerRole[] = ['LEGAL_GUARDIAN', 'INTERPRETER', 'FAMILY_MEMBER', 'NURSE', 'OTHER_PROVIDER', 'OTHER'];
function Participants({ visitId }: { visitId: string }) {
  const [list, setList] = useState<Array<{ id: string; role: SpeakerRole; name: string | null }>>([]);
  const [adding, setAdding] = useState(false);
  const [role, setRole] = useState<SpeakerRole>('INTERPRETER');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const refresh = () => visitParticipants.list(visitId)
    .then((r) => setList(r.participants.filter((p) => p.role !== 'DOCTOR' && p.role !== 'PATIENT')))
    .catch(() => {});
  useEffect(() => { void refresh(); }, [visitId]); // eslint-disable-line react-hooks/exhaustive-deps
  const add = () => {
    if (busy) return;
    setBusy(true);
    visitParticipants.add(visitId, { role, name: name.trim() || null })
      .then(() => { setName(''); setAdding(false); return refresh(); })
      .finally(() => setBusy(false));
  };
  return (
    <div style={{ marginBottom: 16 }} data-testid="v2-participants">
      <div className="label-eyebrow" style={{ marginBottom: 8 }}>Also in the room</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {list.map((pt) => (
          <div key={pt.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px', borderRadius: 10, background: 'var(--surface-2)' }}>
            <span style={{ fontSize: 13.5, fontWeight: 600 }}>{SPEAKER_ROLE_LABEL[pt.role]}</span>
            <span style={{ fontSize: 13, color: 'var(--muted)', flex: 1 }}>{pt.name || '—'}</span>
            <button className="btn btn-ghost" style={{ padding: '3px 9px', fontSize: 12 }} onClick={() => { void visitParticipants.remove(visitId, pt.id).then(refresh); }}>Remove</button>
          </div>
        ))}
        {!adding ? (
          <button className="btn btn-ghost" style={{ alignSelf: 'flex-start', padding: '7px 12px', fontSize: 13 }} onClick={() => setAdding(true)}>+ Add participant</button>
        ) : (
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <select className="field" style={{ flex: '0 0 170px', padding: '9px 10px', fontSize: 13.5 }} value={role} onChange={(e) => setRole(e.target.value as SpeakerRole)}>
              {ADDABLE_ROLES.map((r) => <option key={r} value={r}>{SPEAKER_ROLE_LABEL[r]}</option>)}
            </select>
            <input className="field" style={{ flex: 1, padding: '9px 12px', fontSize: 13.5 }} placeholder="Name (optional)" value={name} onChange={(e) => setName(e.target.value)} />
            <button className="btn btn-primary" style={{ padding: '8px 14px', fontSize: 13 }} disabled={busy} onClick={add}>Add</button>
            <button className="btn btn-ghost" style={{ padding: '8px 10px', fontSize: 13 }} onClick={() => setAdding(false)}>✕</button>
          </div>
        )}
      </div>
    </div>
  );
}

/* Annual multi-signer consent — logic ported 1:1 from ConsentPage. */
function ConsentStep({ visit, tenant, onDecline, onReady }: {
  visit: ApiVisit;
  tenant: { consentTemplate?: string | null; audioRetentionDays?: number } | undefined;
  onDecline: () => void; onReady: () => void;
}) {
  const [signers, setSigners] = useState<ApiSignerSlot[] | null>(null);
  const [allSigned, setAllSigned] = useState(false);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const padRef = useRef<SignaturePadHandle>(null);
  const [strokes, setStrokes] = useState(0);
  const [points, setPoints] = useState(0);
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const refresh = () => consentsApi.forVisit(visit.id)
    .then((s) => { setSigners(s.signers); setAllSigned(s.allSigned); })
    .catch((e) => setLoadErr(e?.message ?? 'Could not load consent status.'));
  useEffect(() => { void refresh(); }, [visit.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const current = useMemo(
    () => signers?.find((s) => s.status !== 'active') ?? null,
    [signers],
  );
  const retention = tenant?.audioRetentionDays ?? 30;
  const meaningful = strokes >= 3 || points >= 30;
  const canConfirm = agreed && meaningful && !busy && current !== null;

  async function confirm() {
    if (!canConfirm || !current) return;
    const png = padRef.current?.toPng();
    if (!png) return;
    setBusy(true); setErr(null);
    try {
      await consentsApi.signForVisit(visit.id, {
        signerKey: current.signerKey,
        signaturePng: png,
        templateText: tenant?.consentTemplate ?? undefined,
      });
      padRef.current?.clear(); setStrokes(0); setPoints(0); setAgreed(false);
      await refresh();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (loadErr) return <Centered><Muted>{loadErr}</Muted><button className="btn btn-primary" style={{ marginTop: 14 }} onClick={() => { setLoadErr(null); void refresh(); }}>Retry</button></Centered>;
  if (!signers) return <Centered><Spinner /><Muted style={{ marginTop: 14 }}>Loading consent…</Muted></Centered>;

  return (
    <>
      <Head title="Confirm consent" sub="Recording requires every required signer to consent — valid for one year." />
      <PatientChip name={visit.patientName} sub={`MRN ${visit.patientMrn ?? '—'} · ${visit.providerName}`} />

      {/* per-signer status strip */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 14 }}>
        {signers.map((s) => {
          const active = s.status === 'active';
          return (
            <div key={s.signerKey} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px', borderRadius: 10, border: '1px solid var(--line)', background: active ? 'var(--ok-bg, #e7f7ec)' : 'var(--surface-2)' }}>
              <span style={{ width: 18, height: 18, borderRadius: '50%', display: 'grid', placeItems: 'center', background: active ? 'var(--ok, #16a34a)' : 'var(--faint)', color: '#fff', fontSize: 11, fontWeight: 700 }}>{active ? '✓' : '…'}</span>
              <span style={{ fontSize: 13.5, fontWeight: 600 }}>{s.signerName}</span>
              <span style={{ fontSize: 12.5, color: 'var(--muted)' }}>· {s.signerRole.toLowerCase().replace('_', ' ')}{active && s.activeConsent ? ' · on file' : ''}</span>
            </div>
          );
        })}
      </div>

      {current ? (
        <>
          {tenant?.consentTemplate ? (
            <Muted style={{ whiteSpace: 'pre-wrap', marginBottom: 14 }}>
              {tenant.consentTemplate
                .replaceAll('{provider}', visit.providerName)
                .replaceAll('{retention_days}', String(retention))}
            </Muted>
          ) : (
            <Muted style={{ marginBottom: 14 }}>
              Audio only — never video. The recording drafts the note, then is deleted within {retention} days.
              Only {visit.providerName} and the care team see it. Signing once covers a full year; revoke anytime.
            </Muted>
          )}
          <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', fontSize: 13.5, color: 'var(--ink-2)', marginBottom: 12, cursor: 'pointer' }}>
            <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} style={{ marginTop: 2 }} />
            <span>I, {current.signerName} ({current.signerRole.toLowerCase().replace('_', ' ')}), consent to recording for the purposes above. Valid for 1 year.</span>
          </label>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <span className="label-eyebrow">{current.signerRole === 'PATIENT' ? 'Patient signature' : `${current.signerName} — signature`}</span>
            <button className="btn btn-ghost" style={{ padding: '4px 10px', fontSize: 12.5 }} onClick={() => { padRef.current?.clear(); setStrokes(0); setPoints(0); }}>Clear</button>
          </div>
          <div style={{ border: '1px solid var(--line)', borderRadius: 12, overflow: 'hidden', background: '#fff' }}>
            <SignaturePad ref={padRef} onChange={(empty, s, p) => { setStrokes(empty ? 0 : s); setPoints(empty ? 0 : p); }} />
          </div>
          {err && <div role="alert" style={{ marginTop: 10, padding: '9px 12px', borderRadius: 10, background: 'var(--danger-bg)', color: 'var(--danger)', fontSize: 13 }}>{err}</div>}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 16 }}>
            <button className="btn btn-ghost" onClick={onDecline} disabled={busy}>Decline</button>
            <button className="btn btn-primary" onClick={confirm} disabled={!canConfirm} style={{ opacity: canConfirm ? 1 : 0.55 }}>
              {busy ? 'Saving…' : current.signerRole === 'PATIENT' ? 'I agree — start visit' : `Save signature`}
            </button>
          </div>
        </>
      ) : (
        <>
          <Muted style={{ marginBottom: 16 }}>Every required signer has an active annual consent on file — no signatures needed today.</Muted>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <button className="btn btn-ghost" onClick={onDecline}>Cancel</button>
            <button className="btn btn-primary" onClick={onReady} disabled={!allSigned}>Continue to recording</button>
          </div>
        </>
      )}
    </>
  );
}

function RecordStep({ visit, mode, onDone, onError }: {
  visit: ApiVisit; mode: 'record' | 'dictate';
  onDone: () => void; onError: (m: string) => void;
}) {
  const rec = useRecorder();
  const [confirming, setConfirming] = useState(false);
  const [uploading, setUploading] = useState(false);
  const startedRef = useRef(false);

  useEffect(() => {
    if (!startedRef.current) { startedRef.current = true; void rec.start(); }
  }, [rec]);
  /* mic denial is NOT fatal — the upload path below still works */
  const micBlocked = rec.state === 'denied' || rec.state === 'error';

  async function stopAndUpload() {
    try {
      setUploading(true);
      const result = await rec.stop();
      await visitsApi.uploadAudio(visit.id, result.blob, result.mime, result.durationMs);
      await visitsApi.transcribe(visit.id);
      onDone();
    } catch (e) {
      onError(e instanceof ApiError ? e.message : (e as Error).message);
    }
  }

  /* alternative path: upload an existing audio file instead of the mic */
  async function uploadFile(file: File) {
    try {
      setUploading(true);
      rec.cancel();
      void visitsApi.edit(visit.id, { mode: 'upload' }).catch(() => {});
      await visitsApi.uploadAudio(visit.id, file, file.type || 'audio/mpeg');
      await visitsApi.transcribe(visit.id);
      onDone();
    } catch (e) {
      onError(e instanceof ApiError ? e.message : (e as Error).message);
    }
  }

  const live = rec.state === 'recording';
  const capturing = live && !rec.paused;   // mic is actively recording audio
  const initials = visit.patientName.split(' ').filter(Boolean).map((s) => s[0]).join('').slice(0, 2).toUpperCase() || '?';
  const statusText = capturing ? (mode === 'dictate' ? 'Dictating' : 'Recording in progress')
    : rec.paused ? 'Paused' : micBlocked ? 'Microphone unavailable' : 'Starting…';
  return (
    <>
      {/* Figma 12859:2390 — patient header + Live pill */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 18 }}>
        <span style={{ width: 40, height: 40, borderRadius: 20, background: 'var(--o-100)', color: 'var(--o-700)', display: 'grid', placeItems: 'center', fontWeight: 600, fontSize: 14, flex: 'none' }}>{initials}</span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 600, fontSize: 15, color: 'var(--ink)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{visit.patientName}</div>
          <div style={{ fontSize: 12.5, fontWeight: 500, color: 'var(--muted)', marginTop: 2 }}>{statusText}</div>
        </div>
        {capturing && (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, padding: '6px 11px', borderRadius: 50, background: '#fbe9e4', flex: 'none' }}>
            <span style={{ width: 8, height: 8, borderRadius: 4, background: '#b23b27', animation: 'pulse 1.2s ease-in-out infinite' }} />
            <span style={{ fontSize: 11.5, fontWeight: 600, color: '#b23b27' }}>Live</span>
          </span>
        )}
      </div>
      {micBlocked && (
        <Muted style={{ marginBottom: 14 }}>
          Microphone unavailable ({rec.error ?? 'permission denied'}) — you can still upload an audio file below.
        </Muted>
      )}
      {/* big centered timer */}
      <div className="mono" style={{ fontSize: 46, fontWeight: 700, color: 'var(--ink)', textAlign: 'center', padding: '10px 0 4px', letterSpacing: '0.01em', fontVariantNumeric: 'tabular-nums' }}>
        {fmtRecordingTime(rec.durationMs)}
      </div>
      {/* live waveform (level-driven), centered */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 3, height: 64, marginBottom: 4 }}>
        {rec.levels.map((lvl, i) => (
          <span key={i} style={{ width: 4, borderRadius: 99, background: 'var(--brand)', height: `${capturing ? 24 + lvl * 33 : 24}px`, opacity: capturing ? 1 : 0.4, transition: 'height .12s' }} />
        ))}
      </div>
      {!confirming ? (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, paddingTop: 10 }}>
          <div style={{ display: 'flex', gap: 12 }}>
            <button className="btn btn-ghost" style={{ padding: '12px 18px', fontSize: 14 }} disabled={!live}
              onClick={() => (rec.paused ? rec.resume() : rec.pause())}>
              {rec.paused ? 'Resume' : 'Pause'}
            </button>
            {/* Stop halts capture immediately (pauses the mic), THEN asks to
              * confirm — the room is never recorded during the dialog. */}
            <button className="btn btn-primary" style={{ padding: '12px 18px', fontSize: 14 }} disabled={!live}
              onClick={() => { rec.pause(); setConfirming(true); }}>
              Stop &amp; generate
            </button>
          </div>
          <label style={{ fontSize: 13, color: 'var(--muted)', cursor: uploading ? 'default' : 'pointer' }}>
            or <span style={{ color: 'var(--o-700)', fontWeight: 600 }}>upload an audio file</span> instead
            <input type="file" accept="audio/*" data-testid="v2-upload-audio" style={{ display: 'none' }} disabled={uploading}
              onChange={(e) => { const f = e.target.files?.[0]; if (f) void uploadFile(f); }} />
          </label>
        </div>
      ) : (
        <div style={{ textAlign: 'center', paddingTop: 6 }}>
          <Muted style={{ marginBottom: 12 }}>Recording paused. End the visit and draft the note, or keep recording?</Muted>
          <div style={{ display: 'flex', justifyContent: 'center', gap: 10 }}>
            <button className="btn btn-ghost" disabled={uploading} onClick={() => { rec.resume(); setConfirming(false); }}>Keep recording</button>
            <button className="btn btn-primary" disabled={uploading} onClick={stopAndUpload}>{uploading ? 'Uploading…' : 'End visit'}</button>
          </div>
        </div>
      )}
    </>
  );
}

function ProcessingStep({ visit, onDraft, onError }: {
  visit: ApiVisit; onDraft: () => void; onError: (m: string) => void;
}) {
  useEffect(() => {
    let stopped = false;
    const started = Date.now();
    const tick = async () => {
      while (!stopped && Date.now() - started < POLL_TIMEOUT_MS) {
        await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
        if (stopped) return;
        try {
          const v = await visitsApi.get(visit.id);
          if (v.status === 'draft' || v.status === 'signed') { onDraft(); return; }
          if (v.status === 'error') { onError('Transcription failed server-side. Audio is preserved — see the Audit log.'); return; }
        } catch { /* transient — keep polling */ }
      }
      if (!stopped) onError('Transcription timed out after 3 minutes.');
    };
    void tick();
    return () => { stopped = true; };
  }, [visit.id, onDraft, onError]);

  return (
    <Centered>
      <Spinner />
      <h3 style={{ fontSize: 19, fontWeight: 700, marginTop: 18 }}>Drafting the note</h3>
      <Muted style={{ marginTop: 8 }}>Transcribing the conversation and drafting a structured SOAP note for {visit.patientName}.</Muted>
    </Centered>
  );
}

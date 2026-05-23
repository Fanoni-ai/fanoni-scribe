import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ApiError, visits as visitsApi, type ApiVisit } from '../../lib/api';
import { useFetch } from '../../lib/use-fetch';
import { fmtRecordingTime, useRecorder } from '../../lib/recorder';
import { useLivePreview, type LivePreviewState } from '../../lib/use-live-preview';
import { Loading, ErrorView, Empty } from '../../components/AsyncState';

type Phase =
  | 'idle'           // waiting for user to tap the mic
  | 'recording'      // capturing audio
  | 'confirming'     // "End visit?" confirmation
  | 'uploading'      // POST /audio in flight
  | 'processing'     // server-side Gemini call running
  | 'done'           // ready to navigate to review
  | 'error';         // anything died

const POLL_INTERVAL_MS = 2500;
const POLL_TIMEOUT_MS  = 180_000;
const MIN_DURATION_MS  = 5_000;

export function RecordingPage() {
  const { id: visitId } = useParams<{ id: string }>();
  if (!visitId) return <Empty title="Bad URL — missing visit id." />;
  return <Recording visitId={visitId} />;
}

function Recording({ visitId }: { visitId: string }) {
  const navigate = useNavigate();
  const visit = useFetch(`visit:${visitId}`, () => visitsApi.get(visitId), [visitId]);
  const consent = useFetch(`visit:${visitId}:consent`, () => visitsApi.consentStatus(visitId), [visitId]);

  const rec  = useRecorder();
  const live = useLivePreview();
  const [phase, setPhase] = useState<Phase>('idle');
  const [progress, setProgress] = useState(0);
  const [statusMsg, setStatusMsg] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const cancelledRef = useRef(false);

  // Sync phase with recorder state changes
  useEffect(() => {
    if (rec.state === 'recording' && phase !== 'recording' && phase !== 'confirming') {
      setPhase('recording');
    }
    if (rec.state === 'denied' || rec.state === 'error') {
      setError(rec.error ?? 'Microphone error');
      setPhase('error');
    }
  }, [rec.state, rec.error, phase]);

  async function onStartTap() {
    setError(null);
    live.clear();
    live.start();              // browser preview, parallel + independent
    await rec.start();         // the real audio capture we upload
  }

  async function onEndVisit() {
    setPhase('confirming');
  }

  async function onConfirmEnd() {
    try {
      live.stop();             // the canonical transcript comes from Vertex
      const result = await rec.stop();
      setPhase('uploading');
      setStatusMsg('Uploading audio…');
      cancelledRef.current = false;
      await uploadAndTranscribe(result.blob, result.mime, result.durationMs);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setPhase('error');
    }
  }

  async function uploadAndTranscribe(blob: Blob, mime: string, _durationMs: number) {
    try {
      await visitsApi.uploadAudio(visitId, blob, mime);
      if (cancelledRef.current) return;
      setProgress(50);
      setStatusMsg('Analyzing visit…');
      setPhase('processing');
      await visitsApi.transcribe(visitId);

      // Poll for completion.
      const started = Date.now();
      while (Date.now() - started < POLL_TIMEOUT_MS) {
        if (cancelledRef.current) return;
        await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
        const v = await visitsApi.get(visitId);
        if (v.status === 'draft' || v.status === 'signed') {
          setProgress(100);
          setPhase('done');
          setTimeout(() => navigate(`/web/visits/${visitId}`, { replace: true }), 600);
          return;
        }
        if (v.status === 'error') {
          throw new Error('Server-side transcription failed. Audio is preserved — see Audit log.');
        }
      }
      throw new Error('Transcription timed out after 3 minutes.');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : (e as Error).message);
      setPhase('error');
    }
  }

  function onResume() {
    setPhase('recording');
  }

  function onDiscardAndRetry() {
    cancelledRef.current = true;
    rec.cancel();
    live.stop();
    live.clear();
    setPhase('idle');
    setError(null);
    setProgress(0);
  }

  if (visit.loading) return <Loading what="Loading visit…" />;
  if (visit.error)   return <ErrorView error={visit.error} onRetry={visit.refetch} />;
  if (!visit.data)   return <Empty title="Visit not found." />;

  // Hard gate: cannot start a recording without patient consent on file.
  if (consent.data && !consent.data.signed) {
    return (
      <div className="mobile-shell">
        <header className="mobile-header">
          <Link to="/web" className="t-small">← Dashboard</Link>
          <div className="mobile-header__title">Consent required</div>
          <span style={{ width: 56 }} />
        </header>
        <section className="mobile-content record__body">
          <div className="record__stage">
            <div className="record__error-mark">!</div>
            <h2 className="t-h3" style={{ margin: 0 }}>Consent missing</h2>
            <p className="text-2 t-small" style={{ textAlign: 'center', maxWidth: 320 }}>
              The patient hasn&apos;t signed the consent form for this visit yet.
              You can&apos;t record until that&apos;s done.
            </p>
            <button className="btn btn-primary" onClick={() => navigate(`/web/visits/${visitId}/consent`, { replace: true })}>
              Open consent
            </button>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="mobile-shell record">
      <header className="mobile-header">
        {phase === 'recording' || phase === 'confirming' ? (
          <span style={{ width: 56 }} />
        ) : (
          <Link to="/web" className="t-small">← Dashboard</Link>
        )}
        <div className="mobile-header__title">{visit.data.patientName}</div>
        <span style={{ width: 56 }} />
      </header>

      <section className="mobile-content record__body">
        {phase === 'idle' && <IdleView onStart={onStartTap} requesting={rec.state === 'requesting'} visit={visit.data} />}
        {(phase === 'recording' || phase === 'confirming') && (
          <ActiveView
            recorder={rec}
            live={live}
            onEnd={onEndVisit}
            confirming={phase === 'confirming'}
            onConfirm={onConfirmEnd}
            onResume={onResume}
          />
        )}
        {phase === 'uploading'  && <ProgressView progress={progress} statusMsg={statusMsg} />}
        {phase === 'processing' && <ProgressView progress={progress} statusMsg={statusMsg} />}
        {phase === 'done'       && <DoneView />}
        {phase === 'error'      && <ErrorPanel message={error ?? 'Something went wrong.'} onRetry={onDiscardAndRetry} />}
      </section>
    </div>
  );
}

function IdleView({ onStart, requesting, visit }: { onStart(): void; requesting: boolean; visit: ApiVisit }) {
  return (
    <div className="record__stage">
      <div className="t-micro text-3">Ready when you are</div>
      <p className="record__cc">{visit.chiefComplaint || 'Tap to start the visit.'}</p>

      <button
        className="record__mic record__mic--idle"
        onClick={onStart}
        disabled={requesting}
        aria-label="Start recording"
      >
        <MicIcon />
      </button>

      <p className="text-3 t-small record__hint">
        {requesting ? 'Requesting microphone…' : 'Tap to start recording'}
      </p>
    </div>
  );
}

interface ActiveViewProps {
  recorder: ReturnType<typeof useRecorder>;
  live: LivePreviewState;
  onEnd(): void;
  confirming: boolean;
  onConfirm(): void;
  onResume(): void;
}

function ActiveView({ recorder, live, onEnd, confirming, onConfirm, onResume }: ActiveViewProps) {
  const tooShort = recorder.durationMs < MIN_DURATION_MS;

  return (
    <div className="record__stage record__stage--live">
      <div className="record__timer t-mono" aria-live="polite">
        {fmtRecordingTime(recorder.durationMs)}
      </div>
      <Waveform levels={recorder.levels} />

      <LivePreviewPanel live={live} />

      <button
        className="record__mic record__mic--live"
        onClick={onEnd}
        disabled={confirming}
        aria-label="End visit"
      >
        <StopIcon />
      </button>
      <p className="text-3 t-small record__hint">
        {tooShort ? 'Hold for a few more seconds before ending…' : 'Tap to end visit'}
      </p>

      {confirming && (
        <div className="record__confirm" role="dialog" aria-label="End visit?">
          <h2 className="t-h3">End visit?</h2>
          <p className="text-2 t-small">
            We&apos;ll process the audio and produce a SOAP note. You&apos;ll review it before signing.
          </p>
          <div className="record__confirm-actions">
            <button className="btn btn--ghost btn--block" onClick={onResume}>Keep recording</button>
            <button
              className="btn btn--primary btn--block"
              onClick={onConfirm}
              disabled={tooShort}
            >
              End visit
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function ProgressView({ progress, statusMsg }: { progress: number; statusMsg: string }) {
  return (
    <div className="record__stage">
      <div className="t-micro text-3">{statusMsg}</div>
      <div className="record__spinner" aria-hidden />
      <p className="text-3 t-small record__hint">
        Gemini 2.5 Pro is transcribing and structuring the note. This usually takes 30–90 seconds.
      </p>
      <div className="record__progress-track">
        <div className="record__progress-fill" style={{ width: `${progress}%` }} />
      </div>
    </div>
  );
}

function DoneView() {
  return (
    <div className="record__stage">
      <div className="record__check" aria-hidden>
        <svg width="64" height="64" viewBox="0 0 64 64" fill="none">
          <circle cx="32" cy="32" r="30" fill="var(--ok-soft)" />
          <path d="M18 33 28 43 46 23" stroke="var(--ok)" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" fill="none" />
        </svg>
      </div>
      <p className="t-h3" style={{ margin: 0 }}>Note ready</p>
      <p className="text-3 t-small">Opening review…</p>
    </div>
  );
}

function ErrorPanel({ message, onRetry }: { message: string; onRetry(): void }) {
  return (
    <div className="record__stage">
      <div className="record__error-mark" aria-hidden>!</div>
      <h2 className="t-h3" style={{ margin: 0 }}>Recording problem</h2>
      <p className="text-2 t-small" style={{ textAlign: 'center', maxWidth: 320 }}>{message}</p>
      <button className="btn btn--primary" onClick={onRetry}>Try again</button>
    </div>
  );
}

function Waveform({ levels }: { levels: number[] }) {
  return (
    <div className="waveform" aria-hidden>
      {levels.map((v, i) => (
        <span key={i} className="waveform__bar" style={{ height: `${Math.max(8, Math.min(100, v * 110))}%` }} />
      ))}
    </div>
  );
}

function MicIcon() {
  return (
    <svg width="36" height="36" viewBox="0 0 24 24" fill="none" aria-hidden>
      <rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" />
      <path d="M5 11a7 7 0 0 0 14 0M12 18v3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function StopIcon() {
  return (
    <svg width="32" height="32" viewBox="0 0 24 24" fill="none" aria-hidden>
      <rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" />
    </svg>
  );
}

/* Live preview panel. Auto-scrolls to the bottom as new lines arrive so the
 * most-recent utterance is always visible. Final transcript still comes from
 * the server-side Vertex AI pipeline; this is purely a "what is the mic
 * hearing" affordance. */
function LivePreviewPanel({ live }: { live: LivePreviewState }) {
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [live.lines, live.interim]);

  if (!live.supported) {
    return (
      <div className="record__preview record__preview--unsupported">
        <span className="t-micro text-3">
          Live preview not available in this browser — the note will still be transcribed when you end the visit.
        </span>
      </div>
    );
  }

  const hasContent = live.lines.length > 0 || live.interim.length > 0;

  return (
    <div className="record__preview" aria-live="polite" aria-atomic="false">
      <div className="record__preview-head">
        <span className="t-micro text-3">Live preview</span>
        <span className="t-micro text-3 record__preview-note">
          Final transcript from Vertex AI on End visit.
        </span>
      </div>
      <div className="record__preview-body" ref={scrollRef}>
        {!hasContent && (
          <span className="text-3 t-small" style={{ fontStyle: 'italic' }}>
            Listening… start talking.
          </span>
        )}
        {live.lines.map((line, i) => (
          <p key={i} className="record__preview-line">{line}</p>
        ))}
        {live.interim && (
          <p className="record__preview-line record__preview-line--interim">{live.interim}</p>
        )}
      </div>
    </div>
  );
}

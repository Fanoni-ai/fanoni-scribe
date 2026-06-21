/* MediaRecorder wrapper as a React hook.
 *
 *   const r = useRecorder()
 *   r.start()    // requests mic, starts capturing
 *   r.stop()     // returns the recorded Blob
 *   r.cancel()   // discards mid-stream
 *   r.state      // 'idle' | 'requesting' | 'recording' | 'stopped' | 'denied' | 'error'
 *   r.durationMs // monotonic since start
 *   r.levels     // Float32Array<8> — peak level over short windows for the waveform
 *
 * Mic permission, codec fallback (webm→mp4 on Safari), level metering, and
 * chunk concatenation all live here so the page stays declarative.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

export type RecorderState = 'idle' | 'requesting' | 'recording' | 'stopped' | 'denied' | 'error';

export interface RecorderResult {
  state: RecorderState;
  paused: boolean;
  durationMs: number;
  levels: number[];
  error: string | null;
  start(): Promise<void>;
  stop(): Promise<{ blob: Blob; mime: string; durationMs: number }>;
  pause(): void;
  resume(): void;
  cancel(): void;
}

/* Pick the first MIME the browser actually supports. */
function pickMime(): string {
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',         // Safari iOS ≥ 14.5
    'audio/mp4;codecs=mp4a.40.2',
    'audio/ogg;codecs=opus',
    '',                  // last resort — let the browser pick
  ];
  for (const c of candidates) {
    if (c === '' || (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(c))) {
      return c;
    }
  }
  return '';
}

const NUM_LEVEL_BUCKETS = 32;

export function useRecorder(): RecorderResult {
  const [state, setState]       = useState<RecorderState>('idle');
  const [paused, setPaused]     = useState(false);
  const [durationMs, setDur]    = useState(0);
  const [levels, setLevels]     = useState<number[]>(() => new Array(NUM_LEVEL_BUCKETS).fill(0));
  const [error, setError]       = useState<string | null>(null);

  const streamRef     = useRef<MediaStream | null>(null);
  const recorderRef   = useRef<MediaRecorder | null>(null);
  const chunksRef     = useRef<Blob[]>([]);
  const startedAtRef  = useRef<number>(0);
  /* Pause accounting: durationMs is wall-clock since start MINUS the time
   * spent paused, so a paused recorder freezes its timer (and captures no
   * audio while paused). pauseStartRef is the in-progress pause's start;
   * pausedAccumRef is the total completed paused time. */
  const pauseStartRef = useRef<number>(0);
  const pausedAccumRef = useRef<number>(0);
  const mimeRef       = useRef<string>('');
  const audioCtxRef   = useRef<AudioContext | null>(null);
  const analyserRef   = useRef<AnalyserNode | null>(null);
  const rafRef        = useRef<number>(0);
  const stopResolveRef = useRef<((v: { blob: Blob; mime: string; durationMs: number }) => void) | null>(null);
  const stopRejectRef  = useRef<((e: Error) => void) | null>(null);
  const levelBufRef    = useRef<number[]>(new Array(NUM_LEVEL_BUCKETS).fill(0));

  const cleanup = useCallback(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = 0;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    audioCtxRef.current?.close().catch(() => {});
    audioCtxRef.current = null;
    analyserRef.current = null;
    recorderRef.current = null;
    chunksRef.current = [];
  }, []);

  useEffect(() => () => cleanup(), [cleanup]);

  const start = useCallback(async () => {
    setError(null);
    setState('requesting');
    setPaused(false);
    setDur(0);
    pauseStartRef.current = 0;
    pausedAccumRef.current = 0;
    chunksRef.current = [];
    levelBufRef.current = new Array(NUM_LEVEL_BUCKETS).fill(0);
    setLevels(levelBufRef.current.slice());

    if (typeof MediaRecorder === 'undefined') {
      setError('Recording not supported in this browser.');
      setState('error');
      return;
    }

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: false,
      });
    } catch (e) {
      const name = (e as Error).name;
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setError('Microphone permission denied. Enable mic access in your browser settings.');
        setState('denied');
      } else {
        setError(`Cannot access microphone: ${(e as Error).message}`);
        setState('error');
      }
      return;
    }
    streamRef.current = stream;

    const mime = pickMime();
    mimeRef.current = mime;
    const rec = mime ? new MediaRecorder(stream, { mimeType: mime, audioBitsPerSecond: 64_000 })
                     : new MediaRecorder(stream);
    recorderRef.current = rec;

    rec.addEventListener('dataavailable', (e) => {
      if (e.data && e.data.size > 0) chunksRef.current.push(e.data);
    });
    rec.addEventListener('stop', () => {
      const finalMime = mime || rec.mimeType || 'audio/webm';
      const blob = new Blob(chunksRef.current, { type: finalMime });
      // discount any paused time (including an in-progress pause) from the duration
      const extraPause = pauseStartRef.current ? Date.now() - pauseStartRef.current : 0;
      const durMs = Date.now() - startedAtRef.current - pausedAccumRef.current - extraPause;
      cleanup();
      stopResolveRef.current?.({ blob, mime: finalMime, durationMs: durMs });
      stopResolveRef.current = null;
      stopRejectRef.current = null;
    });
    rec.addEventListener('error', (e) => {
      const msg = (e as ErrorEvent).message || 'Recorder error';
      setError(msg);
      stopRejectRef.current?.(new Error(msg));
      stopResolveRef.current = null;
      stopRejectRef.current = null;
      setState('error');
      cleanup();
    });

    // Web-Audio level metering. The AnalyserNode runs alongside the recorder.
    try {
      type WebkitWindow = typeof window & { webkitAudioContext?: typeof AudioContext };
      const Ctx = window.AudioContext ?? (window as WebkitWindow).webkitAudioContext;
      if (Ctx) {
        const ctx = new Ctx();
        const src = ctx.createMediaStreamSource(stream);
        const an = ctx.createAnalyser();
        an.fftSize = 1024;
        src.connect(an);
        audioCtxRef.current = ctx;
        analyserRef.current = an;
      }
    } catch { /* level metering is best-effort */ }

    rec.start(250); // emit chunks every 250ms
    startedAtRef.current = Date.now();
    setState('recording');

    const buf = new Uint8Array(analyserRef.current?.fftSize ?? 0);
    let bucket = 0;
    const tick = () => {
      const r = recorderRef.current;
      // keep the RAF loop alive while paused (state === 'paused') so resume
      // picks straight back up; only stop it once the recorder is inactive.
      if (!r || r.state === 'inactive') return;
      if (r.state !== 'recording') { rafRef.current = requestAnimationFrame(tick); return; }
      setDur(Date.now() - startedAtRef.current - pausedAccumRef.current);
      if (analyserRef.current) {
        analyserRef.current.getByteTimeDomainData(buf);
        let peak = 0;
        for (let i = 0; i < buf.length; i++) {
          const v = Math.abs((buf[i] - 128) / 128);
          if (v > peak) peak = v;
        }
        levelBufRef.current[bucket] = peak;
        bucket = (bucket + 1) % NUM_LEVEL_BUCKETS;
        setLevels(levelBufRef.current.slice());
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  }, [cleanup]);

  const stop = useCallback(() => {
    return new Promise<{ blob: Blob; mime: string; durationMs: number }>((resolve, reject) => {
      const rec = recorderRef.current;
      if (!rec || rec.state === 'inactive') {
        reject(new Error('Nothing to stop'));
        return;
      }
      stopResolveRef.current = resolve;
      stopRejectRef.current = reject;
      setState('stopped');
      setPaused(false);
      rec.stop(); // triggers the 'stop' event handler above
    });
  }, []);

  /* Pause/resume halt audio capture without ending the session — nothing is
   * recorded while paused, so the room can hold a private aside mid-visit. */
  const pause = useCallback(() => {
    const rec = recorderRef.current;
    if (rec && rec.state === 'recording') {
      try { rec.pause(); } catch { /* ignore */ }
      pauseStartRef.current = Date.now();
      setPaused(true);
    }
  }, []);

  const resume = useCallback(() => {
    const rec = recorderRef.current;
    if (rec && rec.state === 'paused') {
      if (pauseStartRef.current) {
        pausedAccumRef.current += Date.now() - pauseStartRef.current;
        pauseStartRef.current = 0;
      }
      try { rec.resume(); } catch { /* ignore */ }
      setPaused(false);
    }
  }, []);

  const cancel = useCallback(() => {
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') {
      try { rec.stop(); } catch { /* ignore */ }
    }
    cleanup();
    setState('idle');
    setPaused(false);
    setDur(0);
    pauseStartRef.current = 0;
    pausedAccumRef.current = 0;
  }, [cleanup]);

  return { state, paused, durationMs, levels, error, start, stop, pause, resume, cancel };
}

export function fmtRecordingTime(ms: number): string {
  const total = Math.floor(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

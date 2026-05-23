/* Live transcript preview using the browser's Web Speech API.
 *
 * Runs in parallel with the real MediaRecorder so the provider can see what
 * the mic is hearing while the visit is recorded. The text shown here is a
 * PREVIEW — the canonical transcript is what Vertex AI Gemini produces from
 * the uploaded audio after the recording ends.
 *
 * Why a separate transcription path:
 *   • Vertex AI multimodal Gemini doesn't stream from the browser; we'd need
 *     a server-side websocket relay. Building that is Tier 4.1.
 *   • Web Speech API gives a "good enough" preview at zero cost. In Chrome
 *     it routes to Google's cloud STT; in Safari to Apple's. Both are
 *     separate from our HIPAA pipeline, so we must:
 *       - Label this clearly as "Preview" UI
 *       - Persist NOTHING from this transcript (the real one comes from
 *         Vertex AI on the uploaded audio)
 *       - Be defensive: feature-detect and degrade silently if unsupported
 *
 * API:
 *   const live = useLivePreview();
 *   live.start();    // requests its own mic stream (parallel to MediaRecorder)
 *   live.stop();
 *   live.lines;      // finalized utterances, oldest first
 *   live.interim;    // text the recognizer hasn't committed yet
 *   live.supported;  // false on unsupported browsers
 *   live.error;      // string|null
 */
import { useCallback, useEffect, useRef, useState } from 'react';

/* eslint-disable @typescript-eslint/no-explicit-any */
type AnyWindow = typeof window & {
  SpeechRecognition?: any;
  webkitSpeechRecognition?: any;
};

function getCtor(): any | null {
  if (typeof window === 'undefined') return null;
  const w = window as AnyWindow;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export interface LivePreviewState {
  supported: boolean;
  active: boolean;
  lines: string[];           // committed utterances
  interim: string;           // current uncommitted text
  error: string | null;
  start: () => void;
  stop: () => void;
  clear: () => void;
}

export function useLivePreview(): LivePreviewState {
  const ctor = getCtor();
  const supported = !!ctor;

  const recRef = useRef<any>(null);
  const [active, setActive]   = useState(false);
  const [lines,   setLines]   = useState<string[]>([]);
  const [interim, setInterim] = useState('');
  const [error,   setError]   = useState<string | null>(null);

  // We use refs so the SpeechRecognition handlers (which capture closure at
  // construction time) can always read+write the latest state.
  const linesRef = useRef<string[]>([]);
  useEffect(() => { linesRef.current = lines; }, [lines]);

  const start = useCallback(() => {
    if (!supported) { setError('Live transcript not supported in this browser'); return; }
    if (recRef.current) return; // already running

    try {
      const r = new ctor();
      r.continuous     = true;
      r.interimResults = true;
      r.lang           = navigator.language || 'en-US';

      r.onresult = (event: any) => {
        let stillInterim = '';
        const newFinals: string[] = [];
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const result = event.results[i];
          const text   = (result[0]?.transcript ?? '').trim();
          if (!text) continue;
          if (result.isFinal) newFinals.push(text);
          else stillInterim += (stillInterim ? ' ' : '') + text;
        }
        if (newFinals.length) {
          const merged = [...linesRef.current, ...newFinals];
          setLines(merged);
        }
        setInterim(stillInterim);
      };

      r.onerror = (event: any) => {
        // 'no-speech' is fine — just means silence. Treat 'not-allowed' /
        // 'service-not-allowed' as the user blocking the API.
        const code = event?.error ?? 'unknown';
        if (code === 'no-speech' || code === 'aborted') return;
        setError(`Live transcript: ${code}`);
      };

      r.onend = () => {
        // Chrome stops the recognizer automatically every ~60s. Restart it
        // while we're still meant to be running.
        if (recRef.current === r) {
          try { r.start(); } catch { /* already started */ }
        }
      };

      r.start();
      recRef.current = r;
      setActive(true);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [supported, ctor]);

  const stop = useCallback(() => {
    const r = recRef.current;
    recRef.current = null;
    if (r) {
      try { r.onend = null; r.stop(); } catch { /* ignore */ }
    }
    setActive(false);
    setInterim('');
  }, []);

  const clear = useCallback(() => {
    linesRef.current = [];
    setLines([]);
    setInterim('');
  }, []);

  // Cleanup on unmount.
  useEffect(() => () => stop(), [stop]);

  return { supported, active, lines, interim, error, start, stop, clear };
}

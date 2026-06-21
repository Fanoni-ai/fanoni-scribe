/* Visit audio player (#106, and the surface that makes #102/#104/#105
 * observable in-app). The design pack shipped a playback UI in Figma with
 * Speed + Settings controls but no implementation; this is the real player.
 *
 * Two constraints shape it:
 *   - The audio GET is Bearer-gated, so a plain <audio src> can't
 *     authenticate. We fetch the bytes with the token (fanoniVisits.audioBlobUrl)
 *     and play from an object URL.
 *   - MediaRecorder WebM blobs report a corrupt/Infinity media duration, so we
 *     display the server-stored durationSec (accurate wall-clock) for the total
 *     and the seek-bar range rather than trusting audio.duration.
 *
 * Exposed as window.VisitAudioPlayer so the proto visit-detail screen
 * (proto/visit.js) can mount it via React.createElement.
 */
import { useEffect, useRef, useState } from 'react';

const SPEEDS = [0.75, 1, 1.25, 1.5, 2] as const;

function fmt(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) sec = 0;
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function VisitAudioPlayer({ visitId, durationSec, mime }: {
  visitId: string;
  durationSec: number | null;
  mime?: string | null;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [cur, setCur] = useState(0);
  const [rate, setRate] = useState(1);
  const [speedMenu, setSpeedMenu] = useState(false);
  const [settings, setSettings] = useState(false);

  /* prefer the server's accurate duration; fall back to the (often broken)
   * media duration only if the server didn't store one. */
  const total = durationSec && durationSec > 0 ? durationSec : 0;

  useEffect(() => {
    let cancelled = false;
    let made: string | null = null;
    setLoading(true); setErr(null);
    const bridge = window.fanoniVisits;
    if (!bridge?.audioBlobUrl) { setErr('Audio playback unavailable.'); setLoading(false); return; }
    bridge.audioBlobUrl(visitId)
      .then((u: string) => { if (cancelled) { URL.revokeObjectURL(u); return; } made = u; setUrl(u); })
      .catch((e: unknown) => { if (!cancelled) setErr((e as Error)?.message || 'Could not load audio.'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; if (made) URL.revokeObjectURL(made); };
  }, [visitId]);

  const togglePlay = () => {
    const a = audioRef.current;
    if (!a) return;
    if (a.paused) void a.play().catch(() => setErr('Playback failed in this browser.'));
    else a.pause();
  };

  const pickSpeed = (r: number) => {
    setRate(r);
    if (audioRef.current) audioRef.current.playbackRate = r;
    setSpeedMenu(false);
  };

  const onSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const a = audioRef.current;
    if (!a || !total) return;
    const t = (Number(e.target.value) / 1000) * total;
    a.currentTime = t;
    setCur(t);
  };

  const frac = total > 0 ? Math.min(1, cur / total) : 0;

  return (
    <div className="card" style={{ padding: '14px 18px', marginBottom: 18 }} data-testid="v2-audio-player">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
        <h3 style={{ fontSize: 14.5, color: 'var(--ink)' }}>Recording</h3>
        {mime && <span className="mono" style={{ fontSize: 11.5, color: 'var(--faint)' }}>{mime.replace('audio/', '').split(';')[0]}</span>}
      </div>

      {err ? (
        <p style={{ color: 'var(--muted)', fontSize: 13.5 }}>{err}</p>
      ) : loading ? (
        <p style={{ color: 'var(--muted)', fontSize: 13.5 }}>Loading audio…</p>
      ) : (
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          {url && (
            <audio
              ref={audioRef}
              src={url}
              preload="metadata"
              onPlay={() => setPlaying(true)}
              onPause={() => setPlaying(false)}
              onEnded={() => setPlaying(false)}
              onTimeUpdate={() => setCur(audioRef.current?.currentTime ?? 0)}
            />
          )}
          <button aria-label={playing ? 'Pause' : 'Play'} onClick={togglePlay} className="btn btn-primary"
            style={{ width: 44, height: 44, borderRadius: '50%', padding: 0, display: 'grid', placeItems: 'center', flex: 'none', fontSize: 16 }}>
            {playing ? '❚❚' : '▶'}
          </button>

          <span className="mono" style={{ fontSize: 13, color: 'var(--ink-2)', flex: 'none', minWidth: 42 }}>{fmt(cur)}</span>

          <input type="range" min={0} max={1000} value={Math.round(frac * 1000)} onChange={onSeek}
            aria-label="Seek" disabled={!total}
            style={{ flex: 1, accentColor: 'var(--brand)', cursor: total ? 'pointer' : 'default' }} />

          <span className="mono" style={{ fontSize: 13, color: 'var(--faint)', flex: 'none', minWidth: 42 }}>{fmt(total)}</span>

          {/* Speed (#106) */}
          <div style={{ position: 'relative', flex: 'none' }}>
            <button className="btn btn-ghost" style={{ fontWeight: 600, fontSize: 13, padding: '7px 10px' }}
              onClick={() => { setSpeedMenu((o) => !o); setSettings(false); }}>{rate}×</button>
            {speedMenu && (
              <div className="card" style={{ position: 'absolute', bottom: 'calc(100% + 6px)', right: 0, zIndex: 30, padding: 6, minWidth: 92, boxShadow: 'var(--sh-lg)' }}>
                {SPEEDS.map((s) => (
                  <button key={s} onClick={() => pickSpeed(s)} style={{
                    display: 'block', width: '100%', textAlign: 'left', padding: '7px 12px', borderRadius: 8, border: 'none',
                    background: rate === s ? 'var(--surface-2)' : 'transparent', cursor: 'pointer', fontSize: 13.5, fontWeight: rate === s ? 700 : 500, color: 'var(--ink-2)',
                  }}>{s}×</button>
                ))}
              </div>
            )}
          </div>

          {/* Settings (#106) */}
          <div style={{ position: 'relative', flex: 'none' }}>
            <button aria-label="Playback settings" className="btn btn-ghost" style={{ padding: '7px 10px', fontSize: 15 }}
              onClick={() => { setSettings((o) => !o); setSpeedMenu(false); }}>⚙</button>
            {settings && (
              <div className="card" style={{ position: 'absolute', bottom: 'calc(100% + 6px)', right: 0, zIndex: 30, padding: 10, minWidth: 180, boxShadow: 'var(--sh-lg)' }}>
                <div className="label-eyebrow" style={{ marginBottom: 8 }}>Playback</div>
                <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, fontSize: 13.5, color: 'var(--ink-2)', marginBottom: 8 }}>
                  Loop
                  <input type="checkbox" onChange={(e) => { if (audioRef.current) audioRef.current.loop = e.target.checked; }} />
                </label>
                {url && (
                  <a href={url} download={`visit-${visitId}.webm`} className="btn btn-ghost" style={{ width: '100%', justifyContent: 'center', fontSize: 13 }} onClick={() => setSettings(false)}>
                    Download audio
                  </a>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/* expose for the proto visit-detail screen (same React instance via globals.ts);
 * typed on Window in bridge.ts so a rename can't silently break visit.js */
window.VisitAudioPlayer = VisitAudioPlayer;

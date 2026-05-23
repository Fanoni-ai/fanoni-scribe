import React, { useState, useEffect, useRef } from 'react';
import { Icon } from './icons';
import { PERSONAS } from './data';

type NavFn = (to: string, ctx?: Record<string, unknown>) => void;

export function SignaturePad({ signed, onSign, onClear }: { signed: boolean; onSign: () => void; onClear: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [drawing, setDrawing] = useState(false);
  const [hasInk, setHasInk] = useState(false);

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const dpr = window.devicePixelRatio || 1;
    const rect = c.getBoundingClientRect();
    c.width = rect.width * dpr;
    c.height = rect.height * dpr;
    const ctx = c.getContext('2d')!;
    ctx.scale(dpr, dpr);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 2;
    ctx.strokeStyle = getComputedStyle(document.body).getPropertyValue('--fg');
  }, []);

  const point = (e: React.MouseEvent | React.TouchEvent) => {
    const c = ref.current!;
    const r = c.getBoundingClientRect();
    const t = 'touches' in e ? e.touches[0] : e;
    return { x: t.clientX - r.left, y: t.clientY - r.top };
  };
  const start = (e: React.MouseEvent | React.TouchEvent) => {
    e.preventDefault();
    setDrawing(true);
    const { x, y } = point(e);
    const ctx = ref.current!.getContext('2d')!;
    ctx.beginPath(); ctx.moveTo(x, y);
  };
  const move = (e: React.MouseEvent | React.TouchEvent) => {
    if (!drawing) return;
    e.preventDefault();
    const { x, y } = point(e);
    const ctx = ref.current!.getContext('2d')!;
    ctx.lineTo(x, y); ctx.stroke();
    if (!hasInk) { setHasInk(true); onSign(); }
  };
  const end = () => setDrawing(false);
  const clear = () => {
    const c = ref.current!;
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, c.width, c.height);
    setHasInk(false); onClear();
  };

  return (
    <div style={{ position: 'relative' }}>
      <canvas ref={ref} style={{ display: 'block', width: '100%', height: 110, background: 'var(--surface-2)', borderRadius: 12, border: '1px solid var(--border)', touchAction: 'none' }}
        onMouseDown={start} onMouseMove={move} onMouseUp={end} onMouseLeave={end}
        onTouchStart={start} onTouchMove={move} onTouchEnd={end}
      />
      <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--fg-4)', fontSize: 13, pointerEvents: 'none', opacity: hasInk ? 0 : 1 }}>Sign here with your finger</div>
      {hasInk && <button onClick={clear} style={{ position: 'absolute', top: 8, right: 10, background: 'transparent', border: 'none', color: 'var(--fg-3)', fontSize: 12, cursor: 'pointer' }}>Clear</button>}
    </div>
  );
}

function ConsentRow({ text }: { text: string }) {
  return (
    <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
      <div style={{ width: 22, height: 22, borderRadius: 11, flexShrink: 0, background: 'var(--success-bg)', color: 'var(--success)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginTop: 1 }}>
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 13l4 4 10-12" /></svg>
      </div>
      <div style={{ fontSize: 14, lineHeight: 1.45, color: 'var(--fg)' }}>{text}</div>
    </div>
  );
}

function Consent({ nav, ctx }: { nav: NavFn; ctx: Record<string, unknown> }) {
  const p = PERSONAS.find(x => x.id === ctx.patientId) || PERSONAS[0];
  const [signed, setSigned] = useState(false);
  return (
    <div className="mscreen mtop" style={{ background: 'var(--surface)' }}>
      <div className="mhead">
        <button onClick={() => nav('briefing', { patientId: p.id })} aria-label="Back"><Icon.X /></button>
        <span className="title" style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--fg-3)', textTransform: 'uppercase', letterSpacing: '0.08em', fontWeight: 600 }}>Consent · Step 2 of 2</span>
        <button style={{ visibility: 'hidden' }} />
      </div>
      <div className="mbody">
        <div style={{ width: 48, height: 48, borderRadius: 14, background: 'var(--surface-2)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '8px 0 16px' }}>
          <Icon.Shield style={{ color: 'var(--brand-700)' }} />
        </div>
        <h1 style={{ fontSize: 26, fontWeight: 600, letterSpacing: '-0.015em', lineHeight: 1.2, margin: '0 0 12px' }}>
          Before we begin, {p.name.split(' ')[0]} — <span style={{ fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontWeight: 400, color: 'var(--brand-700)' }}>your consent matters.</span>
        </h1>
        <p style={{ fontSize: 15, color: 'var(--fg-2)', lineHeight: 1.55, margin: '0 0 20px' }}>Dr. Hassan would like to use Fanoni Scribe during today's visit to help create your medical note.</p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <ConsentRow text="The visit will be recorded with audio only — no video." />
          <ConsentRow text="The recording is used to draft your note, then permanently deleted within 30 days." />
          <ConsentRow text="Your provider reviews and signs every note before it enters your chart." />
          <ConsentRow text="You can withdraw consent at any time — just say so or tap End." />
        </div>
        <div style={{ marginTop: 24, padding: 14, background: 'var(--surface-2)', borderRadius: 12, fontSize: 12, color: 'var(--fg-3)', lineHeight: 1.5 }}>
          Recording is encrypted in transit and at rest. Compliant with HIPAA and Maryland state law on patient consent for recorded encounters.
        </div>
        <div style={{ marginTop: 24 }}>
          <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--fg-3)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 8 }}>Signature</div>
          <SignaturePad signed={signed} onSign={() => setSigned(true)} onClear={() => setSigned(false)} />
        </div>
        <div style={{ fontSize: 12, color: 'var(--fg-3)', marginTop: 12 }}>By signing, {p.name} consents to audio recording for the purpose of clinical documentation.</div>
      </div>
      <div className="mfoot">
        <button className="bigbtn" disabled={!signed} style={{ opacity: signed ? 1 : 0.4 }} onClick={() => nav('record', { patientId: p.id })}>I consent · Start recording</button>
      </div>
    </div>
  );
}

function formatTime(s: number): string {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return [h, m, sec].map(n => String(n).padStart(2, '0')).join(':');
  return [m, sec].map(n => String(n).padStart(2, '0')).join(':');
}

export function AmbientWave({ count = 28, dark = false }: { count?: number; dark?: boolean }) {
  return (
    <div className="record-wave-full">
      {Array.from({ length: count }).map((_, i) => (
        <span key={i} style={{ animationDelay: `${(i * 0.06) % 1.2}s`, background: dark ? '#E5544B' : undefined }} />
      ))}
    </div>
  );
}

function RecordingIdle({ nav, p, onStart }: { nav: NavFn; p: (typeof PERSONAS)[0]; onStart: () => void }) {
  return (
    <div className="mscreen mtop">
      <div className="mhead">
        <button onClick={() => nav('briefing', { patientId: p.id })}><Icon.ChevL /></button>
        <span className="title" style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--fg-3)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>Ready</span>
        <button style={{ visibility: 'hidden' }} />
      </div>
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 32 }}>
        <div className="ambient-meta" style={{ marginBottom: 8 }}>{p.apptTime} · Visit ready</div>
        <h2 className="ambient-name">{p.name}</h2>
        <div style={{ marginTop: 48, width: 160, height: 160, position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ position: 'absolute', inset: -8, borderRadius: '50%', border: '1px solid var(--border)' }} />
          <div style={{ position: 'absolute', inset: -24, borderRadius: '50%', border: '1px solid var(--border)', opacity: 0.5 }} />
          <button onClick={onStart} aria-label="Start recording" style={{ width: 144, height: 144, borderRadius: '50%', background: 'var(--brand-900)', color: 'var(--on-brand)', border: 'none', cursor: 'pointer', boxShadow: '0 20px 50px rgba(11,18,32,0.25)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <svg width="48" height="48" viewBox="0 0 24 24" fill="currentColor"><path d="M12 3a3 3 0 00-3 3v6a3 3 0 006 0V6a3 3 0 00-3-3zM5 11a1 1 0 012 0v1a5 5 0 0010 0v-1a1 1 0 112 0v1a7 7 0 01-6 6.93V21a1 1 0 11-2 0v-2.07A7 7 0 015 12v-1z"/></svg>
          </button>
        </div>
        <div style={{ marginTop: 32, fontSize: 15, color: 'var(--fg-2)' }}>Tap to start the visit.</div>
        <div style={{ marginTop: 6, fontSize: 12, color: 'var(--fg-3)' }}>You can pocket the phone after.</div>
      </div>
    </div>
  );
}

function RecordingActive({ p, time, onEnd, onPause }: { p: (typeof PERSONAS)[0]; time: string; onEnd: () => void; onPause: () => void }) {
  return (
    <div className="mscreen mtop record-stage dark-mode">
      <div style={{ position: 'absolute', top: 0, left: 0, right: 0, padding: '56px 20px 0', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontFamily: 'var(--font-mono)', fontSize: 11, color: 'rgba(255,255,255,0.75)', textTransform: 'uppercase', letterSpacing: '0.1em' }}>
          <span style={{ width: 8, height: 8, borderRadius: 4, background: 'var(--record)', boxShadow: '0 0 0 4px rgba(215,55,46,0.25)', animation: 'recpulse 1.4s ease-in-out infinite' }} />
          Recording
        </span>
        <button onClick={onPause} style={{ width: 36, height: 36, borderRadius: 18, background: 'rgba(255,255,255,0.1)', border: 'none', color: 'rgba(255,255,255,0.9)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}><Icon.Pause /></button>
      </div>
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '0 20px', width: '100%' }}>
        <div style={{ width: '100%', maxWidth: 320 }}><AmbientWave count={28} dark /></div>
        <div className="ambient-timer" style={{ color: '#fff', marginTop: 32 }}>{time}</div>
        <div style={{ marginTop: 24, textAlign: 'center' }}>
          <div style={{ fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontSize: 18, color: 'rgba(255,255,255,0.85)' }}>{p.name}</div>
          <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'rgba(255,255,255,0.5)', textTransform: 'uppercase', letterSpacing: '0.08em', marginTop: 4 }}>Phone safe to pocket</div>
        </div>
      </div>
      <div style={{ padding: '0 20px 36px' }}>
        <button className="end-btn" onClick={onEnd}><Icon.Stop /> End visit</button>
      </div>
      <style>{`@keyframes recpulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.5; } }`}</style>
    </div>
  );
}

function RecordingPaused({ p, time, onResume, onEnd }: { p: (typeof PERSONAS)[0]; time: string; onResume: () => void; onEnd: () => void }) {
  return (
    <div className="mscreen mtop record-stage" style={{ background: 'var(--surface)' }}>
      <div style={{ position: 'absolute', top: 0, left: 0, right: 0, padding: '56px 20px 0', textAlign: 'center' }}>
        <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--warning)', textTransform: 'uppercase', letterSpacing: '0.1em', fontWeight: 600 }}>Paused</span>
      </div>
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', width: '100%' }}>
        <div className="ambient-timer">{time}</div>
        <div style={{ marginTop: 12, fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontSize: 17, color: 'var(--fg-2)' }}>{p.name}</div>
      </div>
      <div style={{ padding: '0 20px 36px', display: 'flex', gap: 10 }}>
        <button className="end-btn" style={{ flex: 1, background: 'var(--surface-2)' }} onClick={onEnd}>End</button>
        <button className="end-btn" style={{ flex: 2, background: 'var(--brand-900)', color: 'var(--on-brand)', border: 'none' }} onClick={onResume}><Icon.Play /> Resume</button>
      </div>
    </div>
  );
}

function RecordingUpload({ p, progress, time }: { p: (typeof PERSONAS)[0]; progress: number; time: string }) {
  return (
    <div className="mscreen mtop" style={{ alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 32, width: '100%' }}>
        <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--fg-3)', textTransform: 'uppercase', letterSpacing: '0.1em' }}>Uploading</div>
        <div className="ambient-timer" style={{ marginTop: 16 }}>{time}</div>
        <div style={{ marginTop: 8, fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontSize: 17, color: 'var(--fg-2)' }}>{p.name}</div>
        <div className="progress" style={{ width: '100%', maxWidth: 240, marginTop: 40 }}>
          <div style={{ width: progress + '%' }} />
        </div>
        <div style={{ marginTop: 12, fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--fg-3)' }}>{progress}%</div>
      </div>
    </div>
  );
}

function RecordingProcessing({ p, time }: { p: (typeof PERSONAS)[0]; time: string }) {
  return (
    <div className="mscreen mtop" style={{ alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 32 }}>
        <div style={{ position: 'relative', width: 120, height: 120, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <svg width="120" height="120" viewBox="0 0 120 120" style={{ animation: 'spin 2s linear infinite' }}>
            <circle cx="60" cy="60" r="54" fill="none" stroke="var(--surface-2)" strokeWidth="4" />
            <circle cx="60" cy="60" r="54" fill="none" stroke="var(--brand-900)" strokeWidth="4" strokeLinecap="round" strokeDasharray="60 339" />
          </svg>
          <div style={{ position: 'absolute', fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontSize: 22, color: 'var(--brand-700)' }}>AI</div>
        </div>
        <div style={{ marginTop: 32, fontSize: 17, fontWeight: 600 }}>Analyzing visit</div>
        <div style={{ marginTop: 8, fontSize: 14, color: 'var(--fg-3)', textAlign: 'center', maxWidth: 240, lineHeight: 1.45 }}>Drafting your SOAP note. Usually 1–3 minutes for a {time} visit.</div>
        <div style={{ marginTop: 32, fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontSize: 15, color: 'var(--fg-3)' }}>{p.name}</div>
      </div>
      <div className="mfoot" style={{ padding: '12px 20px 36px' }}>
        <div style={{ fontSize: 12, color: 'var(--fg-3)', textAlign: 'center' }}>You can close the app — we'll send a notification.</div>
      </div>
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}

function RecordingComplete({ p, time, nav }: { p: (typeof PERSONAS)[0]; time: string; nav: NavFn }) {
  return (
    <div className="mscreen mtop" style={{ background: 'var(--surface)' }}>
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 32, textAlign: 'center' }}>
        <div style={{ width: 96, height: 96, borderRadius: 48, background: 'var(--success-bg)', color: 'var(--success)', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 0 0 16px rgba(46,125,91,0.06)' }}>
          <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M5 13l4 4 10-12" /></svg>
        </div>
        <h2 style={{ fontSize: 24, fontWeight: 600, letterSpacing: '-0.015em', margin: '32px 0 8px' }}>Note <span style={{ fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontWeight: 400, color: 'var(--brand-700)' }}>ready.</span></h2>
        <p style={{ fontSize: 14, color: 'var(--fg-2)', margin: '0 0 4px', lineHeight: 1.5 }}>Drafted from your {time} visit with {p.name}.</p>
        <p style={{ fontSize: 12, color: 'var(--fg-4)', margin: 0, fontFamily: 'var(--font-mono)' }}>2 ICD-10 codes · 5 sections</p>
      </div>
      <div className="mfoot">
        <button className="bigbtn" onClick={() => nav('review', { patientId: p.id })}><Icon.Doc /> Review note</button>
        <button className="bigbtn ghost" style={{ marginTop: 8 }} onClick={() => nav('worklist')}>Review later</button>
      </div>
    </div>
  );
}

function RecordingError({ p, time, nav, onRetry }: { p: (typeof PERSONAS)[0]; time: string; nav: NavFn; onRetry: () => void }) {
  return (
    <div className="mscreen mtop" style={{ background: 'var(--surface)' }}>
      <div className="mhead">
        <button onClick={() => nav('worklist')}><Icon.X /></button>
        <span className="title" style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--danger)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>Couldn't upload</span>
        <button style={{ visibility: 'hidden' }} />
      </div>
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 32, textAlign: 'center' }}>
        <div style={{ width: 88, height: 88, borderRadius: 44, background: 'var(--danger-bg)', color: 'var(--danger)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 9v4M12 17h.01" /><circle cx="12" cy="12" r="9" /></svg>
        </div>
        <h2 style={{ fontSize: 22, fontWeight: 600, letterSpacing: '-0.015em', margin: '24px 0 8px' }}>We couldn't reach the server.</h2>
        <p style={{ fontSize: 14, color: 'var(--fg-2)', margin: '0 0 4px', lineHeight: 1.5, maxWidth: 280 }}>Your <strong style={{ color: 'var(--fg)', fontWeight: 600 }}>{time}</strong> recording with {p.name} is safe on this device. Retry when you're back on a network.</p>
        <div style={{ marginTop: 24, padding: '10px 14px', background: 'var(--surface-2)', borderRadius: 10, fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--fg-3)', display: 'flex', gap: 14 }}>
          <span><span style={{ color: 'var(--danger)' }}>●</span> Wi-Fi: offline</span>
          <span><span style={{ color: 'var(--success)' }}>●</span> Recording: safe</span>
        </div>
        <div style={{ marginTop: 16, fontSize: 12, color: 'var(--fg-4)', fontFamily: 'var(--font-mono)' }}>err · NET_TIMEOUT</div>
      </div>
      <div className="mfoot">
        <button className="bigbtn" onClick={onRetry}><Icon.History /> Retry upload</button>
        <button className="bigbtn ghost" style={{ marginTop: 8 }} onClick={() => nav('worklist')}>Save for later</button>
      </div>
    </div>
  );
}

function Recording({ nav, ctx }: { nav: NavFn; ctx: Record<string, unknown> }) {
  const p = PERSONAS.find(x => x.id === ctx.patientId) || PERSONAS[0];
  const [stage, setStage] = useState<string>((ctx.stage as string) || 'idle');
  const [seconds, setSeconds] = useState(stage === 'recording' ? 0 : 872);
  const [progress, setProgress] = useState(0);

  const sessionIdRef = useRef<string | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const pollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Recording timer
  useEffect(() => {
    if (stage !== 'recording') return;
    const id = setInterval(() => setSeconds(s => s + 1), 1000);
    return () => clearInterval(id);
  }, [stage]);

  // Demo fake upload progress — only when no real audio blob was captured
  useEffect(() => {
    if (stage !== 'uploading' || chunksRef.current.length > 0) return;
    setProgress(0);
    const id = setInterval(() => {
      setProgress(v => {
        if (v >= 100) { clearInterval(id); setTimeout(() => setStage('processing'), 200); return 100; }
        return v + 6;
      });
    }, 140);
    return () => clearInterval(id);
  }, [stage]);

  // Demo fake processing timeout — only when no real session exists
  useEffect(() => {
    if (stage !== 'processing' || sessionIdRef.current) return;
    const t = setTimeout(() => setStage('complete'), 2200);
    return () => clearTimeout(t);
  }, [stage]);

  // Real polling when a HealthScribe session is in progress
  useEffect(() => {
    if (stage !== 'processing' || !sessionIdRef.current) return;
    const poll = async () => {
      try {
        const res = await fetch(`/api/sessions/${sessionIdRef.current}/poll`);
        const data = await res.json() as { status: string };
        if (data.status === 'completed') { setStage('complete'); return; }
        if (data.status === 'failed') { setStage('error'); return; }
      } catch { /* keep polling */ }
      pollTimerRef.current = setTimeout(poll, 5000);
    };
    pollTimerRef.current = setTimeout(poll, 5000);
    return () => { if (pollTimerRef.current) clearTimeout(pollTimerRef.current); };
  }, [stage]);

  useEffect(() => () => {
    if (pollTimerRef.current) clearTimeout(pollTimerRef.current);
    if (recorderRef.current?.state !== 'inactive') {
      recorderRef.current?.stop();
      recorderRef.current?.stream.getTracks().forEach(t => t.stop());
    }
  }, []);

  const doUpload = async () => {
    setStage('uploading');
    setProgress(0);
    if (!sessionIdRef.current || chunksRef.current.length === 0) return;
    const blob = new Blob(chunksRef.current, { type: 'audio/webm' });
    const tickId = setInterval(() => setProgress(v => Math.min(v + 3, 90)), 150);
    try {
      const form = new FormData();
      form.append('audio', blob, 'recording.webm');
      const res = await fetch(`/api/sessions/${sessionIdRef.current}/upload`, { method: 'POST', body: form });
      clearInterval(tickId);
      if (res.ok) { setProgress(100); setTimeout(() => setStage('processing'), 300); }
      else setStage('error');
    } catch {
      clearInterval(tickId);
      setStage('error');
    }
  };

  const handleStart = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const res = await fetch('/api/sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ patientName: p.name }),
      });
      const session = await res.json() as { id: string };
      sessionIdRef.current = session.id;
      const recorder = new MediaRecorder(stream);
      recorderRef.current = recorder;
      chunksRef.current = [];
      recorder.ondataavailable = (e) => { if (e.data.size > 0) chunksRef.current.push(e.data); };
      recorder.start(1000);
    } catch { /* demo mode — no mic or API unavailable */ }
    setStage('recording');
  };

  const handleEnd = () => {
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      recorder.onstop = () => void doUpload();
      recorder.stop();
      recorder.stream.getTracks().forEach(t => t.stop());
    } else {
      setStage('uploading');
    }
  };

  const handleRetry = () => {
    if (chunksRef.current.length > 0) void doUpload();
    else setStage('uploading');
  };

  const time = formatTime(seconds);
  if (stage === 'idle') return <RecordingIdle nav={nav} p={p} onStart={() => void handleStart()} />;
  if (stage === 'recording') return <RecordingActive p={p} time={time} onEnd={handleEnd} onPause={() => setStage('paused')} />;
  if (stage === 'paused') return <RecordingPaused p={p} time={time} onResume={() => setStage('recording')} onEnd={handleEnd} />;
  if (stage === 'uploading') return <RecordingUpload p={p} progress={progress} time={time} />;
  if (stage === 'processing') return <RecordingProcessing p={p} time={time} />;
  if (stage === 'error') return <RecordingError p={p} time={time} nav={nav} onRetry={handleRetry} />;
  return <RecordingComplete p={p} time={time} nav={nav} />;
}

export { Consent, Recording };

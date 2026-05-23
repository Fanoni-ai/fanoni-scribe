import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useState, useEffect, useRef } from 'react';
import { Icon } from './icons';
import { PERSONAS } from './data';
export function SignaturePad({ signed, onSign, onClear }) {
    const ref = useRef(null);
    const [drawing, setDrawing] = useState(false);
    const [hasInk, setHasInk] = useState(false);
    useEffect(() => {
        const c = ref.current;
        if (!c)
            return;
        const dpr = window.devicePixelRatio || 1;
        const rect = c.getBoundingClientRect();
        c.width = rect.width * dpr;
        c.height = rect.height * dpr;
        const ctx = c.getContext('2d');
        ctx.scale(dpr, dpr);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.lineWidth = 2;
        ctx.strokeStyle = getComputedStyle(document.body).getPropertyValue('--fg');
    }, []);
    const point = (e) => {
        const c = ref.current;
        const r = c.getBoundingClientRect();
        const t = 'touches' in e ? e.touches[0] : e;
        return { x: t.clientX - r.left, y: t.clientY - r.top };
    };
    const start = (e) => {
        e.preventDefault();
        setDrawing(true);
        const { x, y } = point(e);
        const ctx = ref.current.getContext('2d');
        ctx.beginPath();
        ctx.moveTo(x, y);
    };
    const move = (e) => {
        if (!drawing)
            return;
        e.preventDefault();
        const { x, y } = point(e);
        const ctx = ref.current.getContext('2d');
        ctx.lineTo(x, y);
        ctx.stroke();
        if (!hasInk) {
            setHasInk(true);
            onSign();
        }
    };
    const end = () => setDrawing(false);
    const clear = () => {
        const c = ref.current;
        const ctx = c.getContext('2d');
        ctx.clearRect(0, 0, c.width, c.height);
        setHasInk(false);
        onClear();
    };
    return (_jsxs("div", { style: { position: 'relative' }, children: [_jsx("canvas", { ref: ref, style: { display: 'block', width: '100%', height: 110, background: 'var(--surface-2)', borderRadius: 12, border: '1px solid var(--border)', touchAction: 'none' }, onMouseDown: start, onMouseMove: move, onMouseUp: end, onMouseLeave: end, onTouchStart: start, onTouchMove: move, onTouchEnd: end }), _jsx("div", { style: { position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--fg-4)', fontSize: 13, pointerEvents: 'none', opacity: hasInk ? 0 : 1 }, children: "Sign here with your finger" }), hasInk && _jsx("button", { onClick: clear, style: { position: 'absolute', top: 8, right: 10, background: 'transparent', border: 'none', color: 'var(--fg-3)', fontSize: 12, cursor: 'pointer' }, children: "Clear" })] }));
}
function ConsentRow({ text }) {
    return (_jsxs("div", { style: { display: 'flex', gap: 12, alignItems: 'flex-start' }, children: [_jsx("div", { style: { width: 22, height: 22, borderRadius: 11, flexShrink: 0, background: 'var(--success-bg)', color: 'var(--success)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginTop: 1 }, children: _jsx("svg", { width: "12", height: "12", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "3", strokeLinecap: "round", strokeLinejoin: "round", children: _jsx("path", { d: "M5 13l4 4 10-12" }) }) }), _jsx("div", { style: { fontSize: 14, lineHeight: 1.45, color: 'var(--fg)' }, children: text })] }));
}
function Consent({ nav, ctx }) {
    const p = PERSONAS.find(x => x.id === ctx.patientId) || PERSONAS[0];
    const [signed, setSigned] = useState(false);
    return (_jsxs("div", { className: "mscreen mtop", style: { background: 'var(--surface)' }, children: [_jsxs("div", { className: "mhead", children: [_jsx("button", { onClick: () => nav('briefing', { patientId: p.id }), "aria-label": "Back", children: _jsx(Icon.X, {}) }), _jsx("span", { className: "title", style: { fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--fg-3)', textTransform: 'uppercase', letterSpacing: '0.08em', fontWeight: 600 }, children: "Consent \u00B7 Step 2 of 2" }), _jsx("button", { style: { visibility: 'hidden' } })] }), _jsxs("div", { className: "mbody", children: [_jsx("div", { style: { width: 48, height: 48, borderRadius: 14, background: 'var(--surface-2)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '8px 0 16px' }, children: _jsx(Icon.Shield, { style: { color: 'var(--brand-700)' } }) }), _jsxs("h1", { style: { fontSize: 26, fontWeight: 600, letterSpacing: '-0.015em', lineHeight: 1.2, margin: '0 0 12px' }, children: ["Before we begin, ", p.name.split(' ')[0], " \u2014 ", _jsx("span", { style: { fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontWeight: 400, color: 'var(--brand-700)' }, children: "your consent matters." })] }), _jsx("p", { style: { fontSize: 15, color: 'var(--fg-2)', lineHeight: 1.55, margin: '0 0 20px' }, children: "Dr. Hassan would like to use Fanoni Scribe during today's visit to help create your medical note." }), _jsxs("div", { style: { display: 'flex', flexDirection: 'column', gap: 12 }, children: [_jsx(ConsentRow, { text: "The visit will be recorded with audio only \u2014 no video." }), _jsx(ConsentRow, { text: "The recording is used to draft your note, then permanently deleted within 30 days." }), _jsx(ConsentRow, { text: "Your provider reviews and signs every note before it enters your chart." }), _jsx(ConsentRow, { text: "You can withdraw consent at any time \u2014 just say so or tap End." })] }), _jsx("div", { style: { marginTop: 24, padding: 14, background: 'var(--surface-2)', borderRadius: 12, fontSize: 12, color: 'var(--fg-3)', lineHeight: 1.5 }, children: "Recording is encrypted in transit and at rest. Compliant with HIPAA and Maryland state law on patient consent for recorded encounters." }), _jsxs("div", { style: { marginTop: 24 }, children: [_jsx("div", { style: { fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--fg-3)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 8 }, children: "Signature" }), _jsx(SignaturePad, { signed: signed, onSign: () => setSigned(true), onClear: () => setSigned(false) })] }), _jsxs("div", { style: { fontSize: 12, color: 'var(--fg-3)', marginTop: 12 }, children: ["By signing, ", p.name, " consents to audio recording for the purpose of clinical documentation."] })] }), _jsx("div", { className: "mfoot", children: _jsx("button", { className: "bigbtn", disabled: !signed, style: { opacity: signed ? 1 : 0.4 }, onClick: () => nav('record', { patientId: p.id }), children: "I consent \u00B7 Start recording" }) })] }));
}
function formatTime(s) {
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    if (h > 0)
        return [h, m, sec].map(n => String(n).padStart(2, '0')).join(':');
    return [m, sec].map(n => String(n).padStart(2, '0')).join(':');
}
export function AmbientWave({ count = 28, dark = false }) {
    return (_jsx("div", { className: "record-wave-full", children: Array.from({ length: count }).map((_, i) => (_jsx("span", { style: { animationDelay: `${(i * 0.06) % 1.2}s`, background: dark ? '#E5544B' : undefined } }, i))) }));
}
function RecordingIdle({ nav, p, onStart }) {
    return (_jsxs("div", { className: "mscreen mtop", children: [_jsxs("div", { className: "mhead", children: [_jsx("button", { onClick: () => nav('briefing', { patientId: p.id }), children: _jsx(Icon.ChevL, {}) }), _jsx("span", { className: "title", style: { fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--fg-3)', textTransform: 'uppercase', letterSpacing: '0.08em' }, children: "Ready" }), _jsx("button", { style: { visibility: 'hidden' } })] }), _jsxs("div", { style: { flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 32 }, children: [_jsxs("div", { className: "ambient-meta", style: { marginBottom: 8 }, children: [p.apptTime, " \u00B7 Visit ready"] }), _jsx("h2", { className: "ambient-name", children: p.name }), _jsxs("div", { style: { marginTop: 48, width: 160, height: 160, position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center' }, children: [_jsx("div", { style: { position: 'absolute', inset: -8, borderRadius: '50%', border: '1px solid var(--border)' } }), _jsx("div", { style: { position: 'absolute', inset: -24, borderRadius: '50%', border: '1px solid var(--border)', opacity: 0.5 } }), _jsx("button", { onClick: onStart, "aria-label": "Start recording", style: { width: 144, height: 144, borderRadius: '50%', background: 'var(--brand-900)', color: 'var(--on-brand)', border: 'none', cursor: 'pointer', boxShadow: '0 20px 50px rgba(11,18,32,0.25)', display: 'flex', alignItems: 'center', justifyContent: 'center' }, children: _jsx("svg", { width: "48", height: "48", viewBox: "0 0 24 24", fill: "currentColor", children: _jsx("path", { d: "M12 3a3 3 0 00-3 3v6a3 3 0 006 0V6a3 3 0 00-3-3zM5 11a1 1 0 012 0v1a5 5 0 0010 0v-1a1 1 0 112 0v1a7 7 0 01-6 6.93V21a1 1 0 11-2 0v-2.07A7 7 0 015 12v-1z" }) }) })] }), _jsx("div", { style: { marginTop: 32, fontSize: 15, color: 'var(--fg-2)' }, children: "Tap to start the visit." }), _jsx("div", { style: { marginTop: 6, fontSize: 12, color: 'var(--fg-3)' }, children: "You can pocket the phone after." })] })] }));
}
function RecordingActive({ p, time, onEnd, onPause }) {
    return (_jsxs("div", { className: "mscreen mtop record-stage dark-mode", children: [_jsxs("div", { style: { position: 'absolute', top: 0, left: 0, right: 0, padding: '56px 20px 0', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }, children: [_jsxs("span", { style: { display: 'inline-flex', alignItems: 'center', gap: 8, fontFamily: 'var(--font-mono)', fontSize: 11, color: 'rgba(255,255,255,0.75)', textTransform: 'uppercase', letterSpacing: '0.1em' }, children: [_jsx("span", { style: { width: 8, height: 8, borderRadius: 4, background: 'var(--record)', boxShadow: '0 0 0 4px rgba(215,55,46,0.25)', animation: 'recpulse 1.4s ease-in-out infinite' } }), "Recording"] }), _jsx("button", { onClick: onPause, style: { width: 36, height: 36, borderRadius: 18, background: 'rgba(255,255,255,0.1)', border: 'none', color: 'rgba(255,255,255,0.9)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }, children: _jsx(Icon.Pause, {}) })] }), _jsxs("div", { style: { flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '0 20px', width: '100%' }, children: [_jsx("div", { style: { width: '100%', maxWidth: 320 }, children: _jsx(AmbientWave, { count: 28, dark: true }) }), _jsx("div", { className: "ambient-timer", style: { color: '#fff', marginTop: 32 }, children: time }), _jsxs("div", { style: { marginTop: 24, textAlign: 'center' }, children: [_jsx("div", { style: { fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontSize: 18, color: 'rgba(255,255,255,0.85)' }, children: p.name }), _jsx("div", { style: { fontFamily: 'var(--font-mono)', fontSize: 11, color: 'rgba(255,255,255,0.5)', textTransform: 'uppercase', letterSpacing: '0.08em', marginTop: 4 }, children: "Phone safe to pocket" })] })] }), _jsx("div", { style: { padding: '0 20px 36px' }, children: _jsxs("button", { className: "end-btn", onClick: onEnd, children: [_jsx(Icon.Stop, {}), " End visit"] }) }), _jsx("style", { children: `@keyframes recpulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.5; } }` })] }));
}
function RecordingPaused({ p, time, onResume, onEnd }) {
    return (_jsxs("div", { className: "mscreen mtop record-stage", style: { background: 'var(--surface)' }, children: [_jsx("div", { style: { position: 'absolute', top: 0, left: 0, right: 0, padding: '56px 20px 0', textAlign: 'center' }, children: _jsx("span", { style: { fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--warning)', textTransform: 'uppercase', letterSpacing: '0.1em', fontWeight: 600 }, children: "Paused" }) }), _jsxs("div", { style: { flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', width: '100%' }, children: [_jsx("div", { className: "ambient-timer", children: time }), _jsx("div", { style: { marginTop: 12, fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontSize: 17, color: 'var(--fg-2)' }, children: p.name })] }), _jsxs("div", { style: { padding: '0 20px 36px', display: 'flex', gap: 10 }, children: [_jsx("button", { className: "end-btn", style: { flex: 1, background: 'var(--surface-2)' }, onClick: onEnd, children: "End" }), _jsxs("button", { className: "end-btn", style: { flex: 2, background: 'var(--brand-900)', color: 'var(--on-brand)', border: 'none' }, onClick: onResume, children: [_jsx(Icon.Play, {}), " Resume"] })] })] }));
}
function RecordingUpload({ p, progress, time }) {
    return (_jsx("div", { className: "mscreen mtop", style: { alignItems: 'center', justifyContent: 'center' }, children: _jsxs("div", { style: { flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 32, width: '100%' }, children: [_jsx("div", { style: { fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--fg-3)', textTransform: 'uppercase', letterSpacing: '0.1em' }, children: "Uploading" }), _jsx("div", { className: "ambient-timer", style: { marginTop: 16 }, children: time }), _jsx("div", { style: { marginTop: 8, fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontSize: 17, color: 'var(--fg-2)' }, children: p.name }), _jsx("div", { className: "progress", style: { width: '100%', maxWidth: 240, marginTop: 40 }, children: _jsx("div", { style: { width: progress + '%' } }) }), _jsxs("div", { style: { marginTop: 12, fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--fg-3)' }, children: [progress, "%"] })] }) }));
}
function RecordingProcessing({ p, time }) {
    return (_jsxs("div", { className: "mscreen mtop", style: { alignItems: 'center', justifyContent: 'center' }, children: [_jsxs("div", { style: { flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 32 }, children: [_jsxs("div", { style: { position: 'relative', width: 120, height: 120, display: 'flex', alignItems: 'center', justifyContent: 'center' }, children: [_jsxs("svg", { width: "120", height: "120", viewBox: "0 0 120 120", style: { animation: 'spin 2s linear infinite' }, children: [_jsx("circle", { cx: "60", cy: "60", r: "54", fill: "none", stroke: "var(--surface-2)", strokeWidth: "4" }), _jsx("circle", { cx: "60", cy: "60", r: "54", fill: "none", stroke: "var(--brand-900)", strokeWidth: "4", strokeLinecap: "round", strokeDasharray: "60 339" })] }), _jsx("div", { style: { position: 'absolute', fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontSize: 22, color: 'var(--brand-700)' }, children: "AI" })] }), _jsx("div", { style: { marginTop: 32, fontSize: 17, fontWeight: 600 }, children: "Analyzing visit" }), _jsxs("div", { style: { marginTop: 8, fontSize: 14, color: 'var(--fg-3)', textAlign: 'center', maxWidth: 240, lineHeight: 1.45 }, children: ["Drafting your SOAP note. Usually 1\u20133 minutes for a ", time, " visit."] }), _jsx("div", { style: { marginTop: 32, fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontSize: 15, color: 'var(--fg-3)' }, children: p.name })] }), _jsx("div", { className: "mfoot", style: { padding: '12px 20px 36px' }, children: _jsx("div", { style: { fontSize: 12, color: 'var(--fg-3)', textAlign: 'center' }, children: "You can close the app \u2014 we'll send a notification." }) }), _jsx("style", { children: `@keyframes spin { to { transform: rotate(360deg); } }` })] }));
}
function RecordingComplete({ p, time, nav }) {
    return (_jsxs("div", { className: "mscreen mtop", style: { background: 'var(--surface)' }, children: [_jsxs("div", { style: { flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 32, textAlign: 'center' }, children: [_jsx("div", { style: { width: 96, height: 96, borderRadius: 48, background: 'var(--success-bg)', color: 'var(--success)', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 0 0 16px rgba(46,125,91,0.06)' }, children: _jsx("svg", { width: "44", height: "44", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2.5", strokeLinecap: "round", strokeLinejoin: "round", children: _jsx("path", { d: "M5 13l4 4 10-12" }) }) }), _jsxs("h2", { style: { fontSize: 24, fontWeight: 600, letterSpacing: '-0.015em', margin: '32px 0 8px' }, children: ["Note ", _jsx("span", { style: { fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontWeight: 400, color: 'var(--brand-700)' }, children: "ready." })] }), _jsxs("p", { style: { fontSize: 14, color: 'var(--fg-2)', margin: '0 0 4px', lineHeight: 1.5 }, children: ["Drafted from your ", time, " visit with ", p.name, "."] }), _jsx("p", { style: { fontSize: 12, color: 'var(--fg-4)', margin: 0, fontFamily: 'var(--font-mono)' }, children: "2 ICD-10 codes \u00B7 5 sections" })] }), _jsxs("div", { className: "mfoot", children: [_jsxs("button", { className: "bigbtn", onClick: () => nav('review', { patientId: p.id }), children: [_jsx(Icon.Doc, {}), " Review note"] }), _jsx("button", { className: "bigbtn ghost", style: { marginTop: 8 }, onClick: () => nav('worklist'), children: "Review later" })] })] }));
}
function RecordingError({ p, time, nav, onRetry }) {
    return (_jsxs("div", { className: "mscreen mtop", style: { background: 'var(--surface)' }, children: [_jsxs("div", { className: "mhead", children: [_jsx("button", { onClick: () => nav('worklist'), children: _jsx(Icon.X, {}) }), _jsx("span", { className: "title", style: { fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--danger)', textTransform: 'uppercase', letterSpacing: '0.08em' }, children: "Couldn't upload" }), _jsx("button", { style: { visibility: 'hidden' } })] }), _jsxs("div", { style: { flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 32, textAlign: 'center' }, children: [_jsx("div", { style: { width: 88, height: 88, borderRadius: 44, background: 'var(--danger-bg)', color: 'var(--danger)', display: 'flex', alignItems: 'center', justifyContent: 'center' }, children: _jsxs("svg", { width: "40", height: "40", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round", children: [_jsx("path", { d: "M12 9v4M12 17h.01" }), _jsx("circle", { cx: "12", cy: "12", r: "9" })] }) }), _jsx("h2", { style: { fontSize: 22, fontWeight: 600, letterSpacing: '-0.015em', margin: '24px 0 8px' }, children: "We couldn't reach the server." }), _jsxs("p", { style: { fontSize: 14, color: 'var(--fg-2)', margin: '0 0 4px', lineHeight: 1.5, maxWidth: 280 }, children: ["Your ", _jsx("strong", { style: { color: 'var(--fg)', fontWeight: 600 }, children: time }), " recording with ", p.name, " is safe on this device. Retry when you're back on a network."] }), _jsxs("div", { style: { marginTop: 24, padding: '10px 14px', background: 'var(--surface-2)', borderRadius: 10, fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--fg-3)', display: 'flex', gap: 14 }, children: [_jsxs("span", { children: [_jsx("span", { style: { color: 'var(--danger)' }, children: "\u25CF" }), " Wi-Fi: offline"] }), _jsxs("span", { children: [_jsx("span", { style: { color: 'var(--success)' }, children: "\u25CF" }), " Recording: safe"] })] }), _jsx("div", { style: { marginTop: 16, fontSize: 12, color: 'var(--fg-4)', fontFamily: 'var(--font-mono)' }, children: "err \u00B7 NET_TIMEOUT" })] }), _jsxs("div", { className: "mfoot", children: [_jsxs("button", { className: "bigbtn", onClick: onRetry, children: [_jsx(Icon.History, {}), " Retry upload"] }), _jsx("button", { className: "bigbtn ghost", style: { marginTop: 8 }, onClick: () => nav('worklist'), children: "Save for later" })] })] }));
}
function Recording({ nav, ctx }) {
    const p = PERSONAS.find(x => x.id === ctx.patientId) || PERSONAS[0];
    const [stage, setStage] = useState(ctx.stage || 'idle');
    const [seconds, setSeconds] = useState(stage === 'recording' ? 0 : 872);
    const [progress, setProgress] = useState(0);
    const sessionIdRef = useRef(null);
    const recorderRef = useRef(null);
    const chunksRef = useRef([]);
    const pollTimerRef = useRef(null);
    // Recording timer
    useEffect(() => {
        if (stage !== 'recording')
            return;
        const id = setInterval(() => setSeconds(s => s + 1), 1000);
        return () => clearInterval(id);
    }, [stage]);
    // Demo fake upload progress — only when no real audio blob was captured
    useEffect(() => {
        if (stage !== 'uploading' || chunksRef.current.length > 0)
            return;
        setProgress(0);
        const id = setInterval(() => {
            setProgress(v => {
                if (v >= 100) {
                    clearInterval(id);
                    setTimeout(() => setStage('processing'), 200);
                    return 100;
                }
                return v + 6;
            });
        }, 140);
        return () => clearInterval(id);
    }, [stage]);
    // Demo fake processing timeout — only when no real session exists
    useEffect(() => {
        if (stage !== 'processing' || sessionIdRef.current)
            return;
        const t = setTimeout(() => setStage('complete'), 2200);
        return () => clearTimeout(t);
    }, [stage]);
    // Real polling when a HealthScribe session is in progress
    useEffect(() => {
        if (stage !== 'processing' || !sessionIdRef.current)
            return;
        const poll = async () => {
            try {
                const res = await fetch(`/api/sessions/${sessionIdRef.current}/poll`);
                const data = await res.json();
                if (data.status === 'completed') {
                    setStage('complete');
                    return;
                }
                if (data.status === 'failed') {
                    setStage('error');
                    return;
                }
            }
            catch { /* keep polling */ }
            pollTimerRef.current = setTimeout(poll, 5000);
        };
        pollTimerRef.current = setTimeout(poll, 5000);
        return () => { if (pollTimerRef.current)
            clearTimeout(pollTimerRef.current); };
    }, [stage]);
    useEffect(() => () => {
        if (pollTimerRef.current)
            clearTimeout(pollTimerRef.current);
        if (recorderRef.current?.state !== 'inactive') {
            recorderRef.current?.stop();
            recorderRef.current?.stream.getTracks().forEach(t => t.stop());
        }
    }, []);
    const doUpload = async () => {
        setStage('uploading');
        setProgress(0);
        if (!sessionIdRef.current || chunksRef.current.length === 0)
            return;
        const blob = new Blob(chunksRef.current, { type: 'audio/webm' });
        const tickId = setInterval(() => setProgress(v => Math.min(v + 3, 90)), 150);
        try {
            const form = new FormData();
            form.append('audio', blob, 'recording.webm');
            const res = await fetch(`/api/sessions/${sessionIdRef.current}/upload`, { method: 'POST', body: form });
            clearInterval(tickId);
            if (res.ok) {
                setProgress(100);
                setTimeout(() => setStage('processing'), 300);
            }
            else
                setStage('error');
        }
        catch {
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
            const session = await res.json();
            sessionIdRef.current = session.id;
            const recorder = new MediaRecorder(stream);
            recorderRef.current = recorder;
            chunksRef.current = [];
            recorder.ondataavailable = (e) => { if (e.data.size > 0)
                chunksRef.current.push(e.data); };
            recorder.start(1000);
        }
        catch { /* demo mode — no mic or API unavailable */ }
        setStage('recording');
    };
    const handleEnd = () => {
        const recorder = recorderRef.current;
        if (recorder && recorder.state !== 'inactive') {
            recorder.onstop = () => void doUpload();
            recorder.stop();
            recorder.stream.getTracks().forEach(t => t.stop());
        }
        else {
            setStage('uploading');
        }
    };
    const handleRetry = () => {
        if (chunksRef.current.length > 0)
            void doUpload();
        else
            setStage('uploading');
    };
    const time = formatTime(seconds);
    if (stage === 'idle')
        return _jsx(RecordingIdle, { nav: nav, p: p, onStart: () => void handleStart() });
    if (stage === 'recording')
        return _jsx(RecordingActive, { p: p, time: time, onEnd: handleEnd, onPause: () => setStage('paused') });
    if (stage === 'paused')
        return _jsx(RecordingPaused, { p: p, time: time, onResume: () => setStage('recording'), onEnd: handleEnd });
    if (stage === 'uploading')
        return _jsx(RecordingUpload, { p: p, progress: progress, time: time });
    if (stage === 'processing')
        return _jsx(RecordingProcessing, { p: p, time: time });
    if (stage === 'error')
        return _jsx(RecordingError, { p: p, time: time, nav: nav, onRetry: handleRetry });
    return _jsx(RecordingComplete, { p: p, time: time, nav: nav });
}
export { Consent, Recording };

import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import '../mobile/screens.css';
import { IOSDevice } from '../frames/IosFrame';
import { Recording } from '../mobile/Screens2';
const STAGES = [
    { key: 'recording', label: 'Recording', desc: 'Active ambient recording state — ambient waveform, end button.' },
    { key: 'processing', label: 'Processing', desc: 'Audio sent to model. Indeterminate progress indicator.' },
    { key: 'error', label: 'Error', desc: 'Recording failed. Retry and dismiss options.' },
    { key: 'complete', label: 'Note ready', desc: 'Draft is ready. Tap to review SOAP note.' },
];
export function RecordingPage() {
    const [theme, setTheme] = useState(() => { try {
        return localStorage.getItem('fs-theme') || 'light';
    }
    catch {
        return 'light';
    } });
    useEffect(() => { document.body.setAttribute('data-theme', theme); }, [theme]);
    const setT = (k) => { setTheme(k); try {
        localStorage.setItem('fs-theme', k);
    }
    catch { /* noop */ } };
    const noop = () => { };
    return (_jsxs("div", { style: { minHeight: '100vh', background: 'var(--bg)' }, children: [_jsxs("div", { style: { padding: '28px 32px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border)' }, children: [_jsxs(Link, { to: "/", style: { display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--fg-3)', textDecoration: 'none' }, children: [_jsx("svg", { width: "14", height: "14", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2.5", strokeLinecap: "round", children: _jsx("path", { d: "M19 12H5M11 18l-6-6 6-6" }) }), "Back to overview"] }), _jsxs("div", { style: { display: 'flex', alignItems: 'center', gap: 8 }, children: [_jsx("span", { style: { fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--fg-3)', textTransform: 'uppercase', letterSpacing: '0.06em' }, children: "Recording Explorations" }), _jsx("div", { style: { width: 1, height: 14, background: 'var(--border)', margin: '0 4px' } }), _jsx("div", { style: { display: 'flex', gap: 2, padding: 3, background: 'var(--surface)', borderRadius: 8, border: '1px solid var(--border)' }, children: ['light', 'dark'].map(k => (_jsx("button", { onClick: () => setT(k), style: {
                                        padding: '4px 10px', borderRadius: 6, border: 'none',
                                        fontSize: 12, fontFamily: 'inherit',
                                        background: theme === k ? 'var(--surface-2)' : 'transparent',
                                        color: theme === k ? 'var(--fg)' : 'var(--fg-3)',
                                        cursor: 'pointer', textTransform: 'capitalize',
                                    }, children: k }, k))) })] })] }), _jsx("div", { style: { padding: '48px 32px 80px' }, children: _jsxs("div", { style: { maxWidth: 1180, margin: '0 auto' }, children: [_jsxs("div", { style: { marginBottom: 48 }, children: [_jsx("div", { style: { fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--fg-3)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 12 }, children: "04 \u2014 Variations" }), _jsx("h1", { style: { fontSize: 36, fontWeight: 600, letterSpacing: '-0.02em', margin: '0 0 12px' }, children: "Recording Explorations" }), _jsx("p", { style: { fontSize: 16, color: 'var(--fg-2)', lineHeight: 1.6, maxWidth: '60ch', margin: 0 }, children: "Four states of the most important screen in the product. The phone lives in a coat pocket during a visit \u2014 each treatment balances ambient presence with one-handed usability." })] }), _jsx("div", { style: { display: 'flex', gap: 40, flexWrap: 'wrap', alignItems: 'flex-start' }, children: STAGES.map(s => (_jsxs("div", { style: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 20 }, children: [_jsx(IOSDevice, { dark: theme === 'dark', width: 280, height: 600, children: _jsx("div", { style: { width: '100%', height: '100%' }, children: _jsx(Recording, { nav: noop, ctx: { patientId: 'maria', stage: s.key } }) }) }), _jsxs("div", { style: { textAlign: 'center', maxWidth: 280 }, children: [_jsx("div", { style: { fontWeight: 600, fontSize: 14, marginBottom: 4 }, children: s.label }), _jsx("div", { style: { fontSize: 12, color: 'var(--fg-3)', lineHeight: 1.5 }, children: s.desc })] })] }, s.key))) })] }) })] }));
}

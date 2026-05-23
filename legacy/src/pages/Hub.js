import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
const WAVE_DELAYS = [0, 0.1, 0.2, 0.3, 0.15, 0.05, 0.25, 0.35, 0.4, 0.2, 0.1, 0.3, 0.15, 0.25, 0.05, 0.35, 0.1, 0.2];
const PRINCIPLES = [
    {
        n: '01', title: 'Mobile is primary.',
        body: 'The phone is the recorder. Every mobile screen is designed for one-handed use during a visit. Web exists for everything that doesn\'t happen with a patient in the room.',
    },
    {
        n: '02', title: 'One action per screen.',
        body: 'The doctor is mid-visit. There is exactly one obvious next thing on every screen. Nothing else competes for attention.',
    },
    {
        n: '03', title: 'The recording screen lives in a pocket.',
        body: 'Full-bleed ambient state. Giant end-visit target. Nothing accidentally tappable. The phone goes face-down on the desk or into a coat pocket and keeps working.',
    },
    {
        n: '04', title: 'Medical, not sterile.',
        body: 'Soft neutrals, a single navy brand color, a Newsreader italic for warmth on titles. This is not an AWS console. It\'s also not a wellness app.',
    },
    {
        n: '05', title: 'Consent is a feature, not a popup.',
        body: 'The consent screen is patient-facing, full-page, signed. It looks like the legal step it is. Skipping it is friction; that\'s the point.',
    },
];
export function Hub() {
    const [dark, setDark] = useState(() => {
        try {
            return localStorage.getItem('fs-theme') === 'dark';
        }
        catch {
            return false;
        }
    });
    useEffect(() => {
        document.body.setAttribute('data-theme', dark ? 'dark' : 'light');
        try {
            localStorage.setItem('fs-theme', dark ? 'dark' : 'light');
        }
        catch { /* noop */ }
    }, [dark]);
    const Arrow = () => (_jsx("svg", { width: "14", height: "14", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2.5", strokeLinecap: "round", children: _jsx("path", { d: "M5 12h14M13 6l6 6-6 6" }) }));
    return (_jsxs(_Fragment, { children: [_jsx("style", { children: `
        .hub-wrap { max-width: 1180px; margin: 0 auto; padding: 88px 32px 120px; }
        .hub-eyebrow { display: inline-flex; align-items: center; gap: 10px; font-family: var(--font-mono); font-size: 12px; color: var(--fg-3); text-transform: uppercase; letter-spacing: 0.08em; }
        .hub-eyebrow::before { content: ''; width: 18px; height: 1px; background: var(--fg-4); }
        .hub-grid { display: grid; grid-template-columns: repeat(12, 1fr); gap: 20px; margin-top: 64px; }
        .hub-tile { grid-column: span 4; display: flex; flex-direction: column; min-height: 280px; padding: 24px; background: var(--surface); border: 1px solid var(--border); border-radius: var(--r-4); text-decoration: none; color: inherit; transition: 180ms ease; position: relative; overflow: hidden; }
        .hub-tile:hover { transform: translateY(-2px); box-shadow: var(--shadow-2); border-color: var(--border-strong); }
        .hub-tile .num { font-family: var(--font-mono); font-size: 11px; color: var(--fg-4); letter-spacing: 0.06em; }
        .hub-tile h3 { margin: 12px 0 6px; font-size: 22px; font-weight: 600; letter-spacing: -0.01em; }
        .hub-tile p { margin: 0; color: var(--fg-2); font-size: 14px; line-height: 1.5; flex: 1; }
        .hub-tile .arrow { align-self: flex-end; width: 36px; height: 36px; border-radius: 50%; background: var(--brand-900); color: var(--on-brand); display: flex; align-items: center; justify-content: center; margin-top: 16px; }
        [data-theme="dark"] .hub-tile .arrow { background: var(--blue-600); }
        .hub-tile.wide { grid-column: span 8; }
        .hub-tile.wave-tile { grid-column: span 4; justify-content: center; align-items: center; }
        .hub-wave { display: flex; align-items: center; gap: 4px; height: 120px; }
        .hub-wave span { display: block; width: 3px; border-radius: 2px; background: var(--brand-700); animation: hpulse 2.4s ease-in-out infinite; }
        [data-theme="dark"] .hub-wave span { background: var(--blue-500); }
        @keyframes hpulse { 0%, 100% { height: 8px; opacity: 0.45; } 50% { height: 60px; opacity: 1; } }
        .principle-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 32px 64px; }
        .principle .num { font-family: var(--font-mono); font-size: 12px; color: var(--fg-4); }
        .principle h4 { margin: 8px 0 6px; font-size: 17px; font-weight: 600; }
        .principle p { margin: 0; color: var(--fg-2); font-size: 14px; line-height: 1.55; }
        .theme-toggle { position: fixed; top: 24px; right: 24px; display: inline-flex; height: 36px; padding: 0 14px; align-items: center; gap: 8px; background: var(--surface); border: 1px solid var(--border); border-radius: var(--r-pill); color: var(--fg-2); font-size: 13px; font-family: inherit; cursor: pointer; box-shadow: var(--shadow-1); }
        .brand-mark { display: inline-flex; align-items: center; gap: 10px; font-weight: 600; font-size: 15px; letter-spacing: -0.01em; }
        .brand-mark .glyph { width: 26px; height: 26px; border-radius: 8px; background: var(--brand-900); color: var(--on-brand); display: flex; align-items: center; justify-content: center; font-family: var(--font-serif); font-style: italic; font-weight: 500; font-size: 16px; }
        [data-theme="dark"] .brand-mark .glyph { background: var(--blue-600); }
        .hub-meta { display: flex; gap: 28px; margin-top: 32px; font-size: 13px; color: var(--fg-3); }
        .hub-meta span strong { color: var(--fg); font-weight: 500; }
      ` }), _jsxs("button", { className: "theme-toggle", type: "button", onClick: () => setDark(d => !d), children: [_jsx("svg", { width: "14", height: "14", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", children: _jsx("path", { d: "M12 3a9 9 0 109 9c0-.46-.03-.92-.08-1.37A6 6 0 0112 3z" }) }), dark ? 'Light' : 'Dark'] }), _jsxs("div", { className: "hub-wrap", children: [_jsxs("div", { className: "brand-mark", children: [_jsx("span", { className: "glyph", children: "F" }), "Fanoni Scribe"] }), _jsxs("div", { style: { marginTop: 56 }, children: [_jsx("div", { className: "hub-eyebrow", children: "Design Pass \u00B7 v1 \u00B7 May 15" }), _jsxs("h1", { className: "t-display", style: { margin: '18px 0 16px', maxWidth: '18ch' }, children: ["An ambient AI scribe for clinicians who'd rather ", _jsx("em", { style: { fontFamily: 'var(--font-serif)', fontWeight: 400, color: 'var(--brand-700)', fontStyle: 'italic' }, children: "be present" }), "."] }), _jsx("p", { style: { fontSize: 19, lineHeight: 1.55, color: 'var(--fg-2)', maxWidth: '64ch', margin: 0 }, children: "Phone in the pocket. Note on the screen. This is a complete design pass for Fanoni Scribe \u2014 a calm-clinical system covering the mobile capture flow, the desktop review portal, and the foundations underneath them both." }), _jsxs("div", { className: "hub-meta", children: [_jsxs("span", { children: [_jsx("strong", { children: "4" }), " \u00B7 Surfaces"] }), _jsxs("span", { children: [_jsx("strong", { children: "22" }), " \u00B7 Screens"] }), _jsxs("span", { children: [_jsx("strong", { children: "iOS + Android" }), " \u00B7 Both frames"] }), _jsxs("span", { children: [_jsx("strong", { children: "Light + Dark" }), " \u00B7 Tweakable"] })] })] }), _jsxs("div", { className: "hub-grid", children: [_jsxs(Link, { to: "/design-system", className: "hub-tile wide", style: { background: 'var(--brand-900)', color: 'var(--on-brand)', borderColor: 'var(--brand-900)' }, children: [_jsx("span", { className: "num", style: { color: 'rgba(244,246,251,0.55)' }, children: "01 \u2014 Foundations" }), _jsx("h3", { children: "Design System" }), _jsx("p", { style: { color: 'rgba(244,246,251,0.7)' }, children: "Color, type, spacing, and the components that recur across every surface \u2014 recording button, waveform, SOAP card, speaker labels, status badges." }), _jsx("div", { className: "arrow", style: { background: 'var(--on-brand)', color: 'var(--brand-900)' }, children: _jsx(Arrow, {}) })] }), _jsx("div", { className: "hub-tile wave-tile", children: _jsx("div", { className: "hub-wave", children: WAVE_DELAYS.map((d, i) => (_jsx("span", { style: { animationDelay: `${d}s` } }, i))) }) }), _jsxs(Link, { to: "/mobile", className: "hub-tile", children: [_jsx("span", { className: "num", children: "02 \u2014 Primary" }), _jsx("h3", { children: "Mobile App" }), _jsx("p", { children: "The full visit flow \u2014 auth, worklist, consent, recording (all states), SOAP review, sign & send. Clickable, both iOS and Android frames." }), _jsx("div", { className: "arrow", children: _jsx(Arrow, {}) })] }), _jsxs(Link, { to: "/web", className: "hub-tile", children: [_jsx("span", { className: "num", children: "03 \u2014 Secondary" }), _jsx("h3", { children: "Web Portal" }), _jsx("p", { children: "Desktop review. Two-panel transcript + SOAP, audio scrub, patient roster, team management, admin, audit log, analytics." }), _jsx("div", { className: "arrow", children: _jsx(Arrow, {}) })] }), _jsxs(Link, { to: "/recording", className: "hub-tile", children: [_jsx("span", { className: "num", children: "04 \u2014 Variations" }), _jsx("h3", { children: "Recording Explorations" }), _jsx("p", { children: "Three takes on the most important screen in the product \u2014 different ambient treatments of the in-room recording state." }), _jsx("div", { className: "arrow", children: _jsx(Arrow, {}) })] })] }), _jsxs("section", { style: { marginTop: 96 }, children: [_jsxs("h2", { style: { fontSize: 32, fontWeight: 600, letterSpacing: '-0.015em', margin: '0 0 32px' }, children: ["Five principles for a", ' ', _jsx("em", { style: { fontFamily: 'var(--font-serif)', fontWeight: 400, color: 'var(--brand-700)', fontStyle: 'italic' }, children: "clinical" }), " tool."] }), _jsx("div", { className: "principle-grid", children: PRINCIPLES.map(p => (_jsxs("div", { className: "principle", children: [_jsx("div", { className: "num", children: p.n }), _jsx("h4", { children: p.title }), _jsx("p", { children: p.body })] }, p.n))) })] })] })] }));
}

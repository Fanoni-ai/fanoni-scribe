import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
// AppShell.tsx — top-level shell with sidebar nav and screen switcher.
// Each screen is registered by id and rendered into the main pane.
import React from 'react';
import { LR } from './tokens';
const { c, font, mono, Icon, Wordmark, Avatar } = LR;
function Sidebar({ current, onNav }) {
    const items = [
        { id: 'worklist', label: 'Worklist', icon: 'home' },
        { id: 'briefing', label: 'Pre-visit briefing', icon: 'book' },
        { id: 'recording', label: 'Live recording', icon: 'mic' },
        { id: 'draft', label: 'Draft review', icon: 'edit' },
        { id: 'visitdx', label: 'Visit DX audit', icon: 'audit' },
        { id: 'codereview', label: 'Code review', icon: 'flag' },
        { id: 'send', label: 'Send to EHR', icon: 'send' },
        { id: 'states', label: 'Empty / error states', icon: 'wifi_off' },
        { id: 'settings', label: 'Settings', icon: 'settings' },
        { id: 'admin', label: 'Compliance dashboard', icon: 'chart' },
    ];
    return (_jsxs("div", { style: {
            width: 220,
            background: c.panel2,
            borderRight: `1px solid ${c.hair}`,
            display: 'flex',
            flexDirection: 'column',
            flexShrink: 0,
        }, children: [_jsx("div", { style: { padding: '20px 18px 16px', borderBottom: `1px solid ${c.hair}` }, children: _jsx(Wordmark, { size: 16 }) }), _jsxs("div", { style: { padding: '12px 10px', flex: 1, overflow: 'auto' }, children: [_jsx("div", { style: {
                            fontSize: 10,
                            color: c.ink3,
                            fontFamily: mono,
                            letterSpacing: 1,
                            padding: '4px 10px 8px',
                            textTransform: 'uppercase',
                        }, children: "Screens \u00B7 1\u201310" }), items.map((it, i) => (_jsxs("button", { onClick: () => onNav(it.id), style: {
                            display: 'flex',
                            alignItems: 'center',
                            gap: 10,
                            width: '100%',
                            padding: '8px 10px',
                            border: 'none',
                            cursor: 'pointer',
                            background: current === it.id ? c.tint : 'transparent',
                            borderRadius: 6,
                            fontFamily: font,
                            textAlign: 'left',
                            color: current === it.id ? c.ink : c.ink2,
                            fontSize: 12.5,
                            fontWeight: current === it.id ? 500 : 400,
                            marginBottom: 2,
                        }, children: [_jsx("span", { style: { width: 18, textAlign: 'center', fontSize: 10, color: c.ink3, fontFamily: mono }, children: String(i + 1).padStart(2, '0') }), _jsx(Icon, { name: it.icon, size: 14 }), it.label] }, it.id)))] }), _jsxs("div", { style: {
                    padding: 14,
                    borderTop: `1px solid ${c.hair}`,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                }, children: [_jsx(Avatar, { name: "Dr. Lin", size: 28, hue: 20 }), _jsxs("div", { style: { flex: 1, minWidth: 0 }, children: [_jsx("div", { style: { fontSize: 12, fontWeight: 500, color: c.ink }, children: "Dr. Anna Lin" }), _jsx("div", { style: { fontSize: 10.5, color: c.ink3, fontFamily: mono }, children: "Internal medicine" })] }), _jsx(Icon, { name: "settings", size: 14, color: c.ink3 })] })] }));
}
function ScreenFrame({ children }) {
    return (_jsx("div", { style: {
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            background: c.bg,
            overflow: 'hidden',
            position: 'relative',
            fontFamily: font,
            color: c.ink,
        }, children: children }));
}
function Placeholder({ name }) {
    return (_jsxs("div", { style: { padding: 40, color: c.ink3 }, children: ["Screen ", _jsx("strong", { children: name }), " not registered."] }));
}
export function App({ initial = 'worklist', screens }) {
    const [screen, setScreen] = React.useState(initial);
    const Screen = screens[screen] || (() => _jsx(Placeholder, { name: screen }));
    return (_jsxs("div", { style: {
            width: 1440,
            height: 900,
            display: 'flex',
            background: c.bg,
            fontFamily: font,
            color: c.ink,
            boxShadow: '0 30px 80px -30px rgba(15,17,21,0.25)',
            borderRadius: 14,
            overflow: 'hidden',
            border: `1px solid ${c.hair2}`,
        }, children: [_jsx(Sidebar, { current: screen, onNav: setScreen }), _jsx(ScreenFrame, { children: _jsx(Screen, { onNav: setScreen }) })] }));
}

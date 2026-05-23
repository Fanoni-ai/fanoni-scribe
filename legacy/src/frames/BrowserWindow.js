import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
const CHROME_C = {
    barBg: '#202124',
    tabBg: '#35363a',
    text: '#e8eaed',
    dim: '#9aa0a6',
    urlBg: '#282a2d',
};
function ChromeTrafficLights() {
    return (_jsxs("div", { style: { display: 'flex', gap: 8, padding: '0 14px' }, children: [_jsx("div", { style: { width: 12, height: 12, borderRadius: '50%', background: '#ff5f57' } }), _jsx("div", { style: { width: 12, height: 12, borderRadius: '50%', background: '#febc2e' } }), _jsx("div", { style: { width: 12, height: 12, borderRadius: '50%', background: '#28c840' } })] }));
}
function ChromeTab({ title = 'New Tab', active = false }) {
    const curve = (flip) => (_jsx("svg", { width: "8", height: "10", viewBox: "0 0 8 10", style: { position: 'absolute', bottom: 0, [flip ? 'right' : 'left']: -8, transform: flip ? 'scaleX(-1)' : 'none' }, children: _jsx("path", { d: "M0 10C2 9 6 8 8 0V10H0Z", fill: CHROME_C.tabBg }) }));
    return (_jsxs("div", { style: {
            position: 'relative', height: 34, alignSelf: 'flex-end',
            padding: '0 12px', display: 'flex', alignItems: 'center', gap: 8,
            background: active ? CHROME_C.tabBg : 'transparent',
            borderRadius: '8px 8px 0 0', minWidth: 120, maxWidth: 220,
            fontFamily: 'system-ui, sans-serif', fontSize: 12,
            color: active ? CHROME_C.text : CHROME_C.dim,
        }, children: [active && curve(false), active && curve(true), _jsx("div", { style: { width: 14, height: 14, borderRadius: '50%', background: '#5f6368', flexShrink: 0 } }), _jsx("span", { style: { flex: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }, children: title })] }));
}
function ChromeTabBar({ tabs = [{ title: 'New Tab' }], activeIndex = 0 }) {
    return (_jsxs("div", { style: { display: 'flex', alignItems: 'center', height: 44, background: CHROME_C.barBg, paddingRight: 8 }, children: [_jsx(ChromeTrafficLights, {}), _jsx("div", { style: { display: 'flex', alignItems: 'flex-end', height: '100%', paddingLeft: 4, flex: 1 }, children: tabs.map((t, i) => _jsx(ChromeTab, { title: t.title, active: i === activeIndex }, i)) })] }));
}
function ChromeToolbar({ url = 'example.com' }) {
    const iconDot = (_jsx("div", { style: { width: 28, height: 28, display: 'flex', alignItems: 'center', justifyContent: 'center' }, children: _jsx("div", { style: { width: 16, height: 16, borderRadius: '50%', background: CHROME_C.dim, opacity: 0.4 } }) }));
    return (_jsxs("div", { style: { height: 40, background: CHROME_C.tabBg, display: 'flex', alignItems: 'center', gap: 4, padding: '0 8px' }, children: [iconDot, _jsxs("div", { style: { flex: 1, height: 30, borderRadius: 15, background: CHROME_C.urlBg, display: 'flex', alignItems: 'center', gap: 8, padding: '0 14px', margin: '0 6px' }, children: [_jsx("div", { style: { width: 12, height: 12, borderRadius: '50%', background: CHROME_C.dim, opacity: 0.4 } }), _jsx("span", { style: { flex: 1, color: CHROME_C.text, fontSize: 13, fontFamily: 'system-ui, sans-serif' }, children: url })] }), iconDot] }));
}
export function ChromeWindow({ tabs = [{ title: 'New Tab' }], activeIndex = 0, url = 'example.com', width = 900, height = 600, children }) {
    return (_jsxs("div", { style: {
            width, height, borderRadius: 10, overflow: 'hidden',
            boxShadow: '0 24px 80px rgba(0,0,0,0.35), 0 0 0 1px rgba(0,0,0,0.1)',
            display: 'flex', flexDirection: 'column', background: CHROME_C.tabBg,
        }, children: [_jsx(ChromeTabBar, { tabs: tabs, activeIndex: activeIndex }), _jsx(ChromeToolbar, { url: url }), _jsx("div", { style: { flex: 1, background: '#fff', overflow: 'auto' }, children: children })] }));
}
export { ChromeTabBar, ChromeToolbar, ChromeTab, ChromeTrafficLights };

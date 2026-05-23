import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import '../web/web.css';
import { ChromeWindow } from '../frames/BrowserWindow';
import { Sidebar, Dashboard, VisitsList } from '../web/Screens1';
import { VisitDetail, Patients, PatientProfile, Team } from '../web/Screens2';
import { Admin, Audit, Analytics } from '../web/Screens3';
const WEB_ROUTES = {
    dashboard: Dashboard,
    visits: VisitsList,
    visit: VisitDetail,
    patients: Patients,
    patient: PatientProfile,
    team: Team,
    admin: Admin,
    audit: Audit,
    analytics: Analytics,
};
function WebApp() {
    const [route, setRoute] = useState('dashboard');
    const nav = (to) => setRoute(to);
    const Component = WEB_ROUTES[route] || Dashboard;
    return (_jsxs("div", { className: "wapp", children: [_jsx(Sidebar, { route: route, nav: nav }), _jsx("main", { className: "main", children: _jsx(Component, { nav: nav }) })] }));
}
export function WebPage() {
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
    return (_jsxs("div", { style: { minHeight: '100vh', background: 'var(--surface-2)', padding: '28px 32px 56px' }, children: [_jsxs("div", { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24, maxWidth: 1480, margin: '0 auto 24px' }, children: [_jsxs(Link, { to: "/", style: { display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--fg-3)', textDecoration: 'none' }, children: [_jsx("svg", { width: "14", height: "14", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2.5", strokeLinecap: "round", children: _jsx("path", { d: "M19 12H5M11 18l-6-6 6-6" }) }), "Back to overview"] }), _jsxs("div", { style: { display: 'flex', alignItems: 'center', gap: 8 }, children: [_jsx("span", { style: { fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--fg-3)', textTransform: 'uppercase', letterSpacing: '0.06em' }, children: "Web Portal" }), _jsx("div", { style: { width: 1, height: 14, background: 'var(--border)', margin: '0 4px' } }), _jsx("div", { style: { display: 'flex', gap: 2, padding: 3, background: 'var(--surface)', borderRadius: 8, border: '1px solid var(--border)' }, children: ['light', 'dark'].map(k => (_jsx("button", { onClick: () => setT(k), style: {
                                        padding: '4px 10px', borderRadius: 6, border: 'none',
                                        fontSize: 12, fontFamily: 'inherit',
                                        background: theme === k ? 'var(--surface-2)' : 'transparent',
                                        color: theme === k ? 'var(--fg)' : 'var(--fg-3)',
                                        cursor: 'pointer', textTransform: 'capitalize',
                                    }, children: k }, k))) })] })] }), _jsx("div", { style: { maxWidth: 1480, margin: '0 auto' }, children: _jsx(ChromeWindow, { tabs: [{ title: 'Fanoni Scribe' }], activeIndex: 0, url: "app.fanoni.health", width: 1480, height: 900, children: _jsx(WebApp, {}) }) })] }));
}

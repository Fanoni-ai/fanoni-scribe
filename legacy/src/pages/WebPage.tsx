import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import '../web/web.css';
import { ChromeWindow } from '../frames/BrowserWindow';
import { Sidebar, Dashboard, VisitsList } from '../web/Screens1';
import { VisitDetail, Patients, PatientProfile, Team } from '../web/Screens2';
import { Admin, Audit, Analytics } from '../web/Screens3';

type NavFn = (to: string, ctx?: Record<string, unknown>) => void;

type RouteKey = 'dashboard' | 'visits' | 'visit' | 'patients' | 'patient' | 'team' | 'admin' | 'audit' | 'analytics';

const WEB_ROUTES: Record<RouteKey, React.ComponentType<{ nav: NavFn }>> = {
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
  const [route, setRoute] = useState<RouteKey>('dashboard');
  const nav: NavFn = (to) => setRoute(to as RouteKey);
  const Component = WEB_ROUTES[route] || Dashboard;
  return (
    <div className="wapp">
      <Sidebar route={route} nav={nav} />
      <main className="main">
        <Component nav={nav} />
      </main>
    </div>
  );
}

export function WebPage() {
  const [theme, setTheme] = useState(() => { try { return localStorage.getItem('fs-theme') || 'light'; } catch { return 'light'; } });
  useEffect(() => { document.body.setAttribute('data-theme', theme); }, [theme]);

  const setT = (k: string) => { setTheme(k); try { localStorage.setItem('fs-theme', k); } catch { /* noop */ } };

  return (
    <div style={{ minHeight: '100vh', background: 'var(--surface-2)', padding: '28px 32px 56px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24, maxWidth: 1480, margin: '0 auto 24px' }}>
        <Link to="/" style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--fg-3)', textDecoration: 'none' }}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><path d="M19 12H5M11 18l-6-6 6-6"/></svg>
          Back to overview
        </Link>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--fg-3)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Web Portal</span>
          <div style={{ width: 1, height: 14, background: 'var(--border)', margin: '0 4px' }} />
          <div style={{ display: 'flex', gap: 2, padding: 3, background: 'var(--surface)', borderRadius: 8, border: '1px solid var(--border)' }}>
            {(['light', 'dark'] as const).map(k => (
              <button key={k} onClick={() => setT(k)} style={{
                padding: '4px 10px', borderRadius: 6, border: 'none',
                fontSize: 12, fontFamily: 'inherit',
                background: theme === k ? 'var(--surface-2)' : 'transparent',
                color: theme === k ? 'var(--fg)' : 'var(--fg-3)',
                cursor: 'pointer', textTransform: 'capitalize',
              }}>{k}</button>
            ))}
          </div>
        </div>
      </div>

      <div style={{ maxWidth: 1480, margin: '0 auto' }}>
        <ChromeWindow
          tabs={[{ title: 'Fanoni Scribe' }]}
          activeIndex={0}
          url="app.fanoni.health"
          width={1480}
          height={900}
        >
          <WebApp />
        </ChromeWindow>
      </div>
    </div>
  );
}

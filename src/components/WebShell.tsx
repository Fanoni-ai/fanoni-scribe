/* Web portal shell — sidebar + topbar.
 *
 * Layout ported from the design pack's web/screens-1.jsx (`Sidebar` + `Topbar`)
 * and web.css. Two-column grid with sticky sidebar (240px) on the left and a
 * scrolling main column on the right.
 *
 * Responsive: at <1024px the sidebar slides off-screen and a hamburger in the
 * main column toggles it. The recording flow renders inside this shell too
 * (consent / record / review) so the user never has to leave the desktop
 * chrome to record a visit.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Icon } from './Icon';
import { BrandMark } from './Brand';
import { useAuth } from '../lib/auth-context';
import { useFetch } from '../lib/use-fetch';
import { visits as visitsApi, tenant as tenantApi } from '../lib/api';

interface NavItem {
  to: string;
  label: string;
  icon: ReactNode;
  badge?: string;
  end?: boolean;
}

export function WebShell() {
  const [navOpen, setNavOpen] = useState(false);
  const loc = useLocation();

  // Auto-close the sidebar after any route change on narrow screens.
  useEffect(() => { setNavOpen(false); }, [loc.pathname]);

  return (
    <div className="wapp" data-nav-open={navOpen ? 'true' : 'false'}>
      <Sidebar />
      <main className="main">
        {/* Hamburger appears only at <1024px (see web.css media query). */}
        <button
          type="button"
          className="wapp__hamburger"
          aria-label={navOpen ? 'Close menu' : 'Open menu'}
          aria-expanded={navOpen}
          onClick={() => setNavOpen((v) => !v)}
          style={{ position: 'absolute', top: 16, left: 16, zIndex: 65 }}
        >
          <Icon.Menu />
        </button>
        <Outlet />
      </main>
    </div>
  );
}

function Sidebar() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const isAdmin = user?.role === 'Owner' || user?.role === 'Admin';

  // Unsigned-drafts count drives the badge on the Visits nav item.
  const { data: drafts } = useFetch('sidebar:drafts', () => visitsApi.list({ status: 'draft' }).then((r) => r.visits));
  // Real tenant data for the org pill (was hardcoded to "Fanoni Health · Internal Medicine").
  const { data: tenant } = useFetch('sidebar:tenant', () => tenantApi.get());

  const items: NavItem[] = [
    { to: '/web',          label: 'Dashboard', icon: <Icon.Home />, end: true },
    { to: '/web/visits',   label: 'Visits',    icon: <Icon.Doc />,  badge: drafts && drafts.length > 0 ? String(drafts.length) : undefined },
    { to: '/web/patients', label: 'Patients',  icon: <Icon.User /> },
    { to: '/web/team',     label: 'Team',      icon: <Icon.Team /> },
    { to: '/web/analytics', label: 'Analytics', icon: <Icon.Trend /> },
  ];

  const admin: NavItem[] = [
    { to: '/web/admin', label: 'Settings',  icon: <Icon.Settings /> },
    { to: '/web/audit', label: 'Audit log', icon: <Icon.Shield /> },
  ];

  async function onSignOut() {
    await signOut();
    navigate('/login', { replace: true });
  }

  // Initials derived from REAL clinic name (was using last 2 chars of tenantId).
  const tenantName = tenant?.name ?? 'Loading…';
  const orgInitials = tenant
    ? tenant.name.split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase()
    : '··';
  // Subtext: state of practice (if set) or region. Empty if neither is set.
  const orgSubtext = tenant?.stateOfPractice
    || (tenant?.region && tenant.region !== 'United States' ? tenant.region : '')
    || (tenant ? 'Clinic' : '');
  const userInitials = (user?.name ?? '?').split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase();

  return (
    <aside className="sidebar">
      <div className="brand" style={{ gap: 10 }}>
        <BrandMark size={26} />
        <span>Fanoni Scribe</span>
      </div>

      {/* Org pill — real tenant name + state from GET /api/tenant. */}
      <button className="org-pill" aria-label="Switch workspace">
        <span className="org-glyph">{orgInitials}</span>
        <span className="org-info">
          <span className="org-name">{tenantName}</span>
          {orgSubtext && <span className="org-sub">{orgSubtext}</span>}
        </span>
        <Icon.ChevD style={{ color: 'var(--fg-3)', width: 14, height: 14 }} />
      </button>

      <h6>Workspace</h6>
      {items.map((i) => (
        <NavLink key={i.to} to={i.to} end={i.end} className="navlink">
          <span className="navicon">{i.icon}</span>
          <span>{i.label}</span>
          {i.badge && <span className="badge">{i.badge}</span>}
        </NavLink>
      ))}

      {isAdmin && (
        <>
          <h6>Admin</h6>
          {admin.map((i) => (
            <NavLink key={i.to} to={i.to} className="navlink">
              <span className="navicon">{i.icon}</span>
              <span>{i.label}</span>
            </NavLink>
          ))}
        </>
      )}

      {user && (
        <div className="user">
          <div className="avatar">{userInitials}</div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="name">{user.name}</div>
            <div className="role">{user.role}</div>
          </div>
          <button
            className="navlink"
            style={{ width: 28, height: 28, padding: 0, justifyContent: 'center', flexShrink: 0 }}
            onClick={() => { void onSignOut(); }}
            title="Sign out"
            aria-label="Sign out"
          >
            <span className="navicon"><Icon.LogOut /></span>
          </button>
        </div>
      )}
    </aside>
  );
}

interface TopbarProps {
  crumb?: ReactNode;
  title: ReactNode;
  action?: ReactNode;
  /** Hide the centered search box, used on pages that have their own filter row. */
  hideSearch?: boolean;
}

/* The top bar — used inside each page rather than fixed by the shell, so each
 * page can supply its own crumb / title / action set. */
export function Topbar({ crumb, title, action, hideSearch }: TopbarProps) {
  return (
    <div className="topbar">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        {crumb && <span className="crumb">{crumb}</span>}
        <h1>{title}</h1>
      </div>
      <div className="spacer" />
      {!hideSearch && (
        <div className="search">
          <Icon.Search style={{ width: 16, height: 16 }} />
          <input placeholder="Search patients, visits, codes…" aria-label="Search" />
          <span className="kbd" style={{ marginLeft: 'auto' }}>⌘K</span>
        </div>
      )}
      <button className="icon-btn" aria-label="Notifications">
        <Icon.Bell style={{ width: 16, height: 16 }} />
      </button>
      {action}
    </div>
  );
}


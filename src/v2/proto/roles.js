/* Role-based permissions: matrix, context, guards, shared role UI */
(function () {
  const Icon = window.Icon;

  const ROLES = {
    owner:    { label: 'Owner',    tone: 'brand',   desc: 'Full access, including billing.' },
    admin:    { label: 'Admin',    tone: 'indigo',  desc: 'Manages clinic, team & settings.' },
    provider: { label: 'Provider', tone: 'neutral', desc: 'Records visits & signs notes.' },
    reviewer: { label: 'Reviewer', tone: 'warn',    desc: 'Read-only access to records.' },
  };

  // capability -> set of roles that have it
  const MATRIX = {
    create:        ['owner', 'admin', 'provider'], // new visit / add patient
    sign:          ['owner', 'provider'],
    /* #147 — Accept/Dismiss on ICD-10 / E/M / CPT mutates the chart.
     * Reviewer is strictly read-only (see ReadOnlyPill on the header).
     * Without this gate the UI shipped the buttons even though the
     * Sign button was hidden — defense-in-depth fail. */
    reviewCodes:   ['owner', 'admin', 'provider'],
    editPatients:  ['owner', 'admin', 'provider'],
    analytics:     ['owner', 'admin', 'provider', 'reviewer'],
    teamManage:    ['owner', 'admin'],
    settingsAll:   ['owner'],
    settingsClinic:['owner', 'admin'],
    audit:         ['owner', 'admin'],
    billing:       ['owner'],
    notifications: ['owner', 'admin', 'provider', 'reviewer'],
  };
  const can = (role, cap) => (MATRIX[cap] || []).includes(role);
  const isReadOnly = (role) => role === 'reviewer';

  // which routes a role may open (others -> NoAccess). Unlisted routes = allowed.
  // #50 — Settings + Team were openable by Provider/Reviewer even though their
  // writes 403 server-side; gate the whole route so they see NoAccess instead.
  const ROUTE_CAP = { audit: 'audit', billing: 'billing', settings: 'settingsClinic', team: 'teamManage' };
  const routeAllowed = (role, route) => { const cap = ROUTE_CAP[route]; return cap ? can(role, cap) : true; };

  const RoleCtx = React.createContext({ role: 'owner', seatsFull: false });
  const useApp = () => React.useContext(RoleCtx);
  const useRole = () => React.useContext(RoleCtx).role;

  function ReadOnlyPill() {
    return React.createElement('span', { className: 'badge', style: { color: 'var(--warn)', background: 'var(--warn-bg)', border: '1px solid var(--warn-line)', padding: '8px 14px', fontSize: 13 } },
      React.createElement(Icon, { name: 'eye', size: 15 }), 'Read-only access');
  }

  function RolePill({ role, size = 'sm' }) {
    const r = ROLES[role] || ROLES.provider;
    const tones = {
      brand:   { fg: 'var(--o-700)', bg: 'var(--o-50)', bd: 'var(--o-150)', dot: 'var(--o-500)' },
      indigo:  { fg: '#4338ca', bg: '#eef2ff', bd: '#c7d2fe', dot: '#6366f1' },
      neutral: { fg: 'var(--ink-2)', bg: 'var(--bg-2)', bd: 'var(--line-2)' },
      warn:    { fg: 'var(--warn)', bg: 'var(--warn-bg)', bd: 'var(--warn-line)', dot: 'var(--warn)' },
    };
    const t = tones[r.tone];
    return React.createElement('span', { className: 'badge', style: { color: t.fg, background: t.bg, border: `1px solid ${t.bd}`, fontSize: size === 'lg' ? 13 : 12, padding: size === 'lg' ? '6px 12px' : '4px 10px' } },
      t.dot && React.createElement('span', { className: 'dot', style: { background: t.dot } }), r.label);
  }

  function NoAccess({ route, go }) {
    return React.createElement('div', { style: { display: 'grid', placeItems: 'center', minHeight: '70vh' } },
      React.createElement('div', { className: 'card', style: { padding: '52px 56px', textAlign: 'center', maxWidth: 460 } },
        React.createElement('div', { style: { width: 56, height: 56, borderRadius: 'var(--r-pill)', background: 'var(--o-50)', display: 'grid', placeItems: 'center', margin: '0 auto 20px' } },
          React.createElement('span', { style: { fontSize: 24, fontWeight: 700, color: 'var(--brand)', lineHeight: 1 } }, '!')),
        React.createElement('h2', { style: { fontSize: 18, fontWeight: 600, color: 'var(--ink)' } }, "You don't have access to this"),
        React.createElement('p', { style: { color: 'var(--muted)', marginTop: 10, lineHeight: 1.55 } }, 'This area is limited to certain roles in your clinic. Ask your clinic owner if you need access.'),
        React.createElement('div', { style: { display: 'flex', gap: 10, alignItems: 'center', marginTop: 24 } },
          React.createElement('button', { onClick: () => go('dashboard'), className: 'btn', style: { background: 'var(--surface)', border: '1px solid var(--line)', color: 'var(--ink-2)' } }, 'Back to dashboard'),
          React.createElement('button', { onClick: () => go('dashboard'), className: 'btn btn-primary' }, 'Request access'))),
    );
  }

  Object.assign(window, { ROLES, MATRIX, can, isReadOnly, routeAllowed, RoleCtx, useRole, useApp, ReadOnlyPill, RolePill, NoAccess });
})();

/* Role-based permissions: matrix, context, guards, shared role UI */
(function () {
  const Icon = window.Icon;

  const ROLES = {
    owner:    { label: 'Owner',    tone: 'brand',   desc: 'Full access, including billing.' },
    admin:    { label: 'Admin',    tone: 'blue',    desc: 'Manages clinic, team & settings.' },
    provider: { label: 'Provider', tone: 'neutral', desc: 'Records visits & signs notes.' },
    reviewer: { label: 'Reviewer', tone: 'warn',    desc: 'Read-only access to records.' },
  };

  // capability -> set of roles that have it
  const MATRIX = {
    create:        ['owner', 'admin', 'provider'], // new visit / add patient
    sign:          ['owner', 'provider'],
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

  // which routes a role may open (others -> 403). Unlisted routes = allowed.
  const ROUTE_CAP = { audit: 'audit', billing: 'billing' };
  const routeAllowed = (role, route) => { const cap = ROUTE_CAP[route]; return cap ? can(role, cap) : true; };

  const RoleCtx = React.createContext({ role: 'owner', seatsFull: false });
  const useApp = () => React.useContext(RoleCtx);
  const useRole = () => React.useContext(RoleCtx).role;

  function ReadOnlyPill() {
    return React.createElement('span', { className: 'badge', style: { color: '#9a6a12', background: '#fbf2dd', border: '1px solid #eed9a8', padding: '8px 14px', fontSize: 13 } },
      React.createElement(Icon, { name: 'eye', size: 15 }), 'Read-only access');
  }

  function RolePill({ role, size = 'sm' }) {
    const r = ROLES[role] || ROLES.provider;
    const tones = {
      brand:   { fg: 'var(--o-700)', bg: 'var(--o-50)', bd: 'var(--o-150)', dot: 'var(--o-500)' },
      blue:    { fg: '#3a5a8c', bg: '#eef3fb', bd: '#d6e2f3', dot: '#3a5a8c' },
      neutral: { fg: 'var(--ink-2)', bg: 'var(--bg-2)', bd: 'var(--line-2)' },
      warn:    { fg: '#9a6a12', bg: '#fbf2dd', bd: '#eed9a8', dot: '#c2641c' },
    };
    const t = tones[r.tone];
    return React.createElement('span', { className: 'badge', style: { color: t.fg, background: t.bg, border: `1px solid ${t.bd}`, fontSize: size === 'lg' ? 13 : 12, padding: size === 'lg' ? '6px 12px' : '4px 10px' } },
      t.dot && React.createElement('span', { className: 'dot', style: { background: t.dot } }), r.label);
  }

  function NoAccess({ route, go }) {
    return React.createElement('div', { style: { display: 'grid', placeItems: 'center', minHeight: '70vh' } },
      React.createElement('div', { className: 'card', style: { padding: '52px 56px', textAlign: 'center', maxWidth: 460 } },
        React.createElement('div', { style: { width: 64, height: 64, borderRadius: 18, background: 'var(--warn-bg)', border: '1px solid #f0d9b6', display: 'grid', placeItems: 'center', margin: '0 auto 20px' } },
          React.createElement(Icon, { name: 'ban', size: 30, color: 'var(--o-600)' })),
        React.createElement('h2', { style: { fontSize: 22, fontWeight: 700 } }, "You don't have access to this"),
        React.createElement('p', { style: { color: 'var(--muted)', marginTop: 10, lineHeight: 1.55 } }, 'This area is limited to certain roles in your clinic. Ask your clinic owner if you need access.'),
        React.createElement('button', { onClick: () => go('dashboard'), className: 'btn btn-primary', style: { marginTop: 24 } }, 'Back to dashboard')),
    );
  }

  Object.assign(window, { ROLES, MATRIX, can, isReadOnly, routeAllowed, RoleCtx, useRole, useApp, ReadOnlyPill, RolePill, NoAccess });
})();

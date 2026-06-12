/* Shared UI: Logo, Avatar, badges, waveform, sidebar shell */
(function () {
  const Icon = window.Icon;

  function Logo({ size = 30, showText = true, light = false }) {
    return React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 11 } },
      React.createElement('div', { style: {
        width: size, height: size, borderRadius: size * 0.3,
        background: light ? 'rgba(255,255,255,.16)' : 'linear-gradient(150deg, var(--o-400), var(--o-600))',
        border: light ? '1px solid rgba(255,255,255,.25)' : 'none',
        display: 'grid', placeItems: 'center', color: '#fff', flex: 'none',
        boxShadow: light ? 'none' : '0 3px 8px rgba(138,66,20,.35)',
      } }, React.createElement(Icon, { name: 'fileText', size: size * 0.56, stroke: 2 })),
      showText && React.createElement('span', {
        className: 'serif',
        style: { fontSize: size * 0.62, fontWeight: 600, letterSpacing: '-0.02em', color: light ? '#fff' : 'var(--ink)' },
      }, 'Fanoni'),
    );
  }

  function Avatar({ init, size = 38, tone = 'brand' }) {
    const tones = {
      brand: { bg: 'var(--o-100)', fg: 'var(--o-700)', bd: 'var(--o-200)' },
      plain: { bg: 'var(--bg-2)', fg: 'var(--ink-2)', bd: 'var(--line-2)' },
    };
    const t = tones[tone] || tones.brand;
    return React.createElement('div', { style: {
      width: size, height: size, borderRadius: '50%', background: t.bg, color: t.fg,
      border: `1px solid ${t.bd}`, display: 'grid', placeItems: 'center', flex: 'none',
      fontSize: size * 0.36, fontWeight: 700, letterSpacing: '.01em',
    } }, init);
  }

  const STATUS = {
    signed:     { label: 'Signed',     fg: 'var(--o-700)',  bg: 'var(--o-50)',   bd: 'var(--o-150)' },
    draft:      { label: 'Draft',      fg: 'var(--ink-2)',  bg: 'var(--bg-2)',   bd: 'var(--line-2)' },
    processing: { label: 'Processing', fg: '#9a6a12',       bg: '#fbf2dd',       bd: '#eed9a8' },
    recording:  { label: 'Recording',  fg: '#b23b27',       bg: '#fbe9e4',       bd: '#f1c9bd', pulse: true },
    error:      { label: 'Error',      fg: '#b23b27',       bg: '#fbe9e4',       bd: '#f1c9bd' },
  };

  function StatusBadge({ status }) {
    const s = STATUS[status] || STATUS.draft;
    return React.createElement('span', {
      className: 'badge',
      style: { color: s.fg, background: s.bg, border: `1px solid ${s.bd}` },
    },
      React.createElement('span', { className: s.pulse ? 'dot dot-pulse' : 'dot', style: { background: s.fg } }),
      s.label,
    );
  }

  function Pill({ children, tone = 'plain' }) {
    const tones = {
      plain: { fg: 'var(--ink-2)', bg: 'var(--bg-2)', bd: 'var(--line-2)' },
      brand: { fg: 'var(--o-700)', bg: 'var(--o-50)', bd: 'var(--o-150)' },
      warnDot: { fg: 'var(--ink-2)', bg: 'var(--bg-2)', bd: 'var(--line-2)', dot: '#c2641c' },
      blue:  { fg: '#3a5a8c', bg: '#eef3fb', bd: '#d6e2f3' },
    };
    const t = tones[tone] || tones.plain;
    return React.createElement('span', { className: 'badge', style: { color: t.fg, background: t.bg, border: `1px solid ${t.bd}` } },
      t.dot && React.createElement('span', { className: 'dot', style: { background: t.dot } }),
      children,
    );
  }

  /* deterministic pseudo-random bar heights */
  function bars(n, seed) {
    let s = seed;
    const out = [];
    for (let i = 0; i < n; i++) {
      s = (s * 9301 + 49297) % 233280;
      const r = s / 233280;
      out.push(0.22 + r * 0.78);
    }
    return out;
  }

  function Waveform({ total = '8:22', seed = 7, height = 56 }) {
    const [playing, setPlaying] = React.useState(false);
    const [pos, setPos] = React.useState(0); // 0..1
    const hs = React.useMemo(() => bars(68, seed), [seed]);
    React.useEffect(() => {
      if (!playing) return;
      const id = setInterval(() => setPos(p => { const n = p + 0.0025; if (n >= 1) { setPlaying(false); return 1; } return n; }), 30);
      return () => clearInterval(id);
    }, [playing]);
    const totalSecs = (() => { const [m, s] = total.split(':').map(Number); return m * 60 + s; })();
    const cur = Math.floor(totalSecs * pos);
    const fmt = (x) => `${Math.floor(x / 60)}:${String(x % 60).padStart(2, '0')}`;
    return React.createElement('div', { className: 'card', style: {
      display: 'flex', alignItems: 'center', gap: 16, padding: '12px 16px', borderRadius: 'var(--r-lg)',
    } },
      React.createElement('button', {
        onClick: () => setPlaying(p => !p),
        style: { width: 46, height: 46, borderRadius: '50%', border: 'none', background: 'var(--brand)', color: '#fff',
          display: 'grid', placeItems: 'center', boxShadow: '0 4px 12px rgba(138,66,20,.32)', flex: 'none', paddingLeft: playing ? 0 : 2 },
      }, React.createElement(Icon, { name: playing ? 'pause' : 'play', size: 20, stroke: 0, color: '#fff', style: { fill: '#fff' } })),
      React.createElement('span', { className: 'mono', style: { fontSize: 13, color: 'var(--muted)', width: 38 } }, fmt(cur)),
      React.createElement('div', {
        onClick: (e) => { const r = e.currentTarget.getBoundingClientRect(); setPos(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width))); },
        style: { flex: 1, display: 'flex', alignItems: 'center', gap: 3, height, cursor: 'pointer' },
      }, hs.map((h, i) => {
        const played = i / hs.length <= pos;
        return React.createElement('div', { key: i, style: {
          flex: 1, height: `${h * 100}%`, borderRadius: 99,
          background: played ? 'var(--brand)' : 'var(--o-150)', transition: 'background .12s',
        } });
      })),
      React.createElement('span', { className: 'mono', style: { fontSize: 13, color: 'var(--muted)', width: 38 } }, total),
      React.createElement('span', { style: { fontSize: 12, fontWeight: 700, color: 'var(--ink-2)', border: '1px solid var(--line-2)', borderRadius: 'var(--r-pill)', padding: '5px 10px' } }, '1.0\u00d7'),
      React.createElement('button', { className: 'btn-quiet', style: { width: 34, height: 34, borderRadius: 8, display: 'grid', placeItems: 'center', border: 'none' } },
        React.createElement(Icon, { name: 'settings', size: 17, color: 'var(--muted)' })),
    );
  }

  /* ---- Sidebar ---- */
  const NAV = [
    { sec: 'WORKSPACE', items: [
      { id: 'dashboard', label: 'Dashboard', icon: 'home' },
      { id: 'visits',    label: 'Visits',    icon: 'fileText', badge: 2 },
      { id: 'patients',  label: 'Patients',  icon: 'user' },
      { id: 'team',      label: 'Team',      icon: 'users' },
      { id: 'analytics', label: 'Analytics', icon: 'trending' },
    ]},
    { sec: 'LIBRARY', items: [
      { id: 'templates', label: 'My Templates', icon: 'template' },
      { id: 'forms',     label: 'My Forms',     icon: 'form' },
    ]},
    { sec: 'COMMUNITY', items: [
      { id: 'community', label: 'Templates', icon: 'globe' },
    ]},
    { sec: 'ADMIN', items: [
      { id: 'settings', label: 'Settings',  icon: 'settings' },
      { id: 'billing',  label: 'Billing',   icon: 'card', cap: 'billing' },
      { id: 'audit',    label: 'Audit log', icon: 'shield', cap: 'audit' },
    ]},
  ];

  /* Member identity per role (shown in the sidebar footer) */
  const ME = {
    owner:    { init: 'DR', name: 'Dr. Amelia Reyes', sub: 'Owner' },
    admin:    { init: 'PN', name: 'Priya Nair',       sub: 'Admin' },
    provider: { init: 'DP', name: 'Dr. Jordan Pike',  sub: 'Provider' },
    reviewer: { init: 'LF', name: 'Lena Fox',         sub: 'Reviewer' },
  };

  const NOTIFS = [
    { icon: 'alert', tone: 'warn',  title: '2 notes awaiting signature', body: 'Grace Okafor, Henry Novak', time: '12m', unread: true },
    { icon: 'mic',   tone: 'brand', title: 'Recording finished', body: "Grace Okafor's visit is ready to review", time: '1h', unread: true },
    { icon: 'users', tone: 'brand', title: 'Lena Fox joined the clinic', body: 'Invited as Reviewer', time: '3h', unread: false },
    { icon: 'trending', tone: 'brand', title: 'Weekly analytics ready', body: 'Signed rate up 12% vs last week', time: '1d', unread: false },
  ];

  function NotifPanel({ onClose }) {
    return React.createElement('div', null,
      React.createElement('div', { onClick: onClose, style: { position: 'fixed', inset: 0, zIndex: 40 } }),
      React.createElement('div', { className: 'card', style: { position: 'absolute', top: 46, left: 6, width: 340, zIndex: 41, boxShadow: 'var(--sh-lg)', overflow: 'hidden' } },
        React.createElement('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 16px', borderBottom: '1px solid var(--line)' } },
          React.createElement('h4', { style: { fontSize: 15 } }, 'Notifications'),
          !window.DATA.live && React.createElement('a', { style: { fontSize: 12.5, fontWeight: 600, color: 'var(--o-700)', cursor: 'pointer' } }, 'Mark all read')),
        React.createElement('div', { style: { maxHeight: 340, overflowY: 'auto' } },
          window.DATA.live
            ? React.createElement('div', { style: { padding: '26px 16px', textAlign: 'center', color: 'var(--muted)', fontSize: 13.5 } }, 'You\u2019re all caught up \u2014 notifications are coming soon.')
            : NOTIFS.map((n, i) => React.createElement('div', { key: i, style: { display: 'flex', gap: 12, padding: '13px 16px', borderTop: i ? '1px solid var(--line)' : 'none', background: n.unread ? 'var(--o-50)' : 'transparent' } },
            React.createElement('div', { style: { width: 34, height: 34, borderRadius: 9, background: 'var(--surface)', border: '1px solid var(--o-100)', display: 'grid', placeItems: 'center', flex: 'none' } },
              React.createElement(Icon, { name: n.icon, size: 16, color: 'var(--o-600)' })),
            React.createElement('div', { style: { flex: 1, minWidth: 0 } },
              React.createElement('div', { style: { fontWeight: 600, fontSize: 13.5 } }, n.title),
              React.createElement('div', { style: { fontSize: 12.5, color: 'var(--muted)', marginTop: 2 } }, n.body)),
            React.createElement('span', { style: { fontSize: 11.5, color: 'var(--faint)', flex: 'none' } }, n.time))),
        ),
      ),
    );
  }

  function Sidebar({ route, go }) {
    const role = window.useRole();
    /* live wiring (W1): real signed-in identity when the adapter has run */
    const D = window.DATA || {};
    const me = (D.live && D.me) || ME[role] || ME.owner;
    const [notifOpen, setNotifOpen] = React.useState(false);
    const NavItem = ({ it }) => {
      const active = route === it.id;
      return React.createElement('button', {
        onClick: () => go(it.id),
        style: {
          display: 'flex', alignItems: 'center', gap: 13, width: '100%', textAlign: 'left',
          padding: '12px 12px', borderRadius: 10, border: 'none', cursor: 'pointer',
          background: active ? 'var(--o-50)' : 'transparent',
          color: active ? 'var(--o-700)' : 'var(--ink)',
          fontSize: 16, fontWeight: active ? 700 : 600, transition: 'background .14s, color .14s',
          position: 'relative',
        },
        onMouseEnter: (e) => { if (!active) e.currentTarget.style.background = 'var(--bg-2)'; },
        onMouseLeave: (e) => { if (!active) e.currentTarget.style.background = 'transparent'; },
      },
        active && React.createElement('span', { style: { position: 'absolute', left: -10, top: 8, bottom: 8, width: 3, borderRadius: 99, background: 'var(--brand)' } }),
        React.createElement(Icon, { name: it.icon, size: 21, stroke: active ? 2.2 : 2 }),
        React.createElement('span', { style: { flex: 1 } }, it.label),
        it.badge && React.createElement('span', { style: {
          fontSize: 11, fontWeight: 700, minWidth: 20, height: 20, padding: '0 6px', borderRadius: 99,
          background: active ? 'var(--brand)' : 'var(--o-100)', color: active ? '#fff' : 'var(--o-700)',
          display: 'grid', placeItems: 'center',
        } }, it.badge),
      );
    };

    return React.createElement('aside', { style: {
      width: 268, flex: 'none', background: 'var(--surface)', border: '1px solid var(--line)',
      borderRadius: 'var(--r-xl)', margin: 12, marginRight: 0, padding: 16,
      display: 'flex', flexDirection: 'column', boxShadow: 'var(--sh-sm)',
      height: 'calc(100vh - 24px)', position: 'sticky', top: 12,
    } },
      React.createElement('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '4px 6px 14px', borderBottom: '1px solid var(--line)', position: 'relative' } },
        React.createElement(Logo, { size: 30 }),
        React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 2 } },
          React.createElement('button', { onClick: () => setNotifOpen(o => !o), className: 'btn-quiet', style: { border: 'none', width: 30, height: 30, borderRadius: 8, display: 'grid', placeItems: 'center', background: notifOpen ? 'var(--o-50)' : 'transparent', position: 'relative' } },
            React.createElement(Icon, { name: 'bell', size: 18, color: notifOpen ? 'var(--o-700)' : 'var(--faint)' }),
            React.createElement('span', { style: { position: 'absolute', top: 5, right: 6, width: 7, height: 7, borderRadius: '50%', background: 'var(--o-500)', border: '1.5px solid var(--surface)' } })),
          React.createElement('button', { className: 'btn-quiet', style: { border: 'none', width: 30, height: 30, borderRadius: 8, display: 'grid', placeItems: 'center', background: 'transparent' } },
            React.createElement(Icon, { name: 'panel', size: 19, color: 'var(--faint)' }))),
        notifOpen && React.createElement(NotifPanel, { onClose: () => setNotifOpen(false) }),
      ),
      React.createElement('nav', { style: { flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4, paddingRight: 2, marginTop: 8 } },
        NAV.map((g, gi) => {
          const items = g.items.filter(it => !it.cap || window.can(role, it.cap));
          if (!items.length) return null;
          return React.createElement('div', { key: gi, style: { marginBottom: 6 } },
            React.createElement('div', { className: 'label-eyebrow', style: { padding: '12px 12px 6px' } }, g.sec),
            items.map(it => React.createElement(NavItem, { key: it.id, it })),
          );
        }),
      ),
      // footer: clinic switcher (moved down) + user
      React.createElement('div', { style: { borderTop: '1px solid var(--line)', paddingTop: 10, marginTop: 8 } },
        React.createElement('button', { style: {
          display: 'flex', alignItems: 'center', gap: 11, width: '100%', textAlign: 'left',
          padding: '9px 8px', borderRadius: 10, border: 'none', background: 'transparent', marginBottom: 4, cursor: 'pointer', transition: 'background .14s' },
          onMouseEnter: e => e.currentTarget.style.background = 'var(--bg-2)', onMouseLeave: e => e.currentTarget.style.background = 'transparent' },
          React.createElement('div', { style: { flex: 1, minWidth: 0 } },
            React.createElement('div', { style: { fontWeight: 600, fontSize: 13.5, lineHeight: 1.25, color: 'var(--ink)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } }, (D.live && D.clinic ? D.clinic.name : 'Brightpath Family Clinic')),
            React.createElement('div', { style: { fontSize: 12, color: 'var(--muted)', marginTop: 2, display: 'flex', alignItems: 'center', gap: 5 } },
              React.createElement('span', { className: 'dot', style: { background: 'var(--o-500)', width: 5, height: 5 } }), (D.live && D.clinic ? D.clinic.location : `${me.sub} \u00b7 Austin, TX`))),
          React.createElement(Icon, { name: 'chevD', size: 15, color: 'var(--faint)', style: { flex: 'none' } })),
        React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 10 } },
          React.createElement('button', { onClick: () => go('profile'), style: { flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 10, border: 'none', background: 'transparent', cursor: 'pointer', textAlign: 'left', padding: '6px 6px', borderRadius: 10, transition: 'background .14s' },
            onMouseEnter: e => e.currentTarget.style.background = 'var(--bg-2)', onMouseLeave: e => e.currentTarget.style.background = 'transparent' },
            React.createElement(Avatar, { init: me.init, size: 36 }),
            React.createElement('div', { style: { flex: 1, minWidth: 0 } },
              React.createElement('div', { style: { fontWeight: 600, fontSize: 13.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } }, me.name),
              React.createElement('div', { style: { fontSize: 12, color: 'var(--muted)' } }, me.sub)),
          ),
          React.createElement('button', { onClick: () => go('__logout'), className: 'btn-quiet', style: { border: 'none', width: 32, height: 32, borderRadius: 8, display: 'grid', placeItems: 'center', flex: 'none' } },
            React.createElement(Icon, { name: 'logout', size: 17, color: 'var(--muted)' })),
        ),
      ),
    );
  }

  function AppShell({ route, go, children }) {
    return React.createElement('div', { style: { display: 'flex', minHeight: '100vh', background: 'var(--bg)', position: 'relative' } },
      React.createElement('div', { style: { position: 'fixed', inset: 0, pointerEvents: 'none',
        background: 'radial-gradient(1100px 500px at 78% -8%, var(--o-50), transparent 60%), radial-gradient(900px 420px at 10% 110%, var(--o-50), transparent 55%)' } }),
      React.createElement(Sidebar, { route, go }),
      React.createElement('main', { style: { flex: 1, minWidth: 0, position: 'relative', zIndex: 1 } },
        React.createElement('div', { key: route, className: 'fade-in', style: { padding: '32px 40px 56px', maxWidth: 1320, margin: '0 auto' } }, children),
      ),
    );
  }

  Object.assign(window, { Logo, Avatar, StatusBadge, Pill, Waveform, Sidebar, AppShell });
})();

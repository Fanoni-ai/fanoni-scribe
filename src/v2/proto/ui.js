/* Shared UI: Logo, Avatar, badges, waveform, sidebar shell */
(function () {
  const Icon = window.Icon;

  /* Logo mark — the Figma "Fanoni Logo Mark": a 2x2 cluster of overlapping
   * gradient circles (violet / blue / indigo / cyan). Full-colour on both the
   * navy sidebar and light surfaces, exactly as in the Figma file. `light`
   * only flips the wordmark colour. Gradient ids are shared across instances
   * (identical defs, so duplicate ids resolve to the same gradient). */
  function Logo({ size = 30, showText = true, light = false }) {
    const mark = React.createElement('svg', {
      width: size, height: size, viewBox: '8 2 24 24', fill: 'none',
      xmlns: 'http://www.w3.org/2000/svg', 'aria-hidden': true,
      style: { flex: 'none', display: 'block' },
    },
      React.createElement('defs', null,
        React.createElement('linearGradient', { id: 'fanoniMarkA', x1: 9, y1: 3, x2: 23, y2: 17, gradientUnits: 'userSpaceOnUse' },
          React.createElement('stop', { stopColor: '#7C3AED' }),
          React.createElement('stop', { offset: 1, stopColor: '#6D28D9' })),
        React.createElement('linearGradient', { id: 'fanoniMarkB', x1: 17, y1: 3, x2: 31, y2: 17, gradientUnits: 'userSpaceOnUse' },
          React.createElement('stop', { stopColor: '#3B82F6' }),
          React.createElement('stop', { offset: 1, stopColor: '#2563EB' })),
        React.createElement('linearGradient', { id: 'fanoniMarkC', x1: 9, y1: 11, x2: 23, y2: 25, gradientUnits: 'userSpaceOnUse' },
          React.createElement('stop', { stopColor: '#8B5CF6' }),
          React.createElement('stop', { offset: 1, stopColor: '#6366F1' })),
        React.createElement('linearGradient', { id: 'fanoniMarkD', x1: 17, y1: 11, x2: 31, y2: 25, gradientUnits: 'userSpaceOnUse' },
          React.createElement('stop', { stopColor: '#06B6D4' }),
          React.createElement('stop', { offset: 1, stopColor: '#22D3EE' }))),
      React.createElement('circle', { cx: 16, cy: 10, r: 7, fill: 'url(#fanoniMarkA)', opacity: 0.85 }),
      React.createElement('circle', { cx: 24, cy: 10, r: 7, fill: 'url(#fanoniMarkB)', opacity: 0.75 }),
      React.createElement('circle', { cx: 16, cy: 18, r: 7, fill: 'url(#fanoniMarkC)', opacity: 0.75 }),
      React.createElement('circle', { cx: 24, cy: 18, r: 7, fill: 'url(#fanoniMarkD)', opacity: 0.75 }),
    );
    return React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: Math.round(size * 0.34) } },
      mark,
      showText && React.createElement('span', {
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
    signed:     { label: 'Signed',     fg: 'var(--brand)',  bg: 'var(--o-50)',   bd: 'var(--o-150)' },
    draft:      { label: 'Draft',      fg: 'var(--ink-2)',  bg: 'var(--bg-2)',   bd: 'var(--line-2)' },
    processing: { label: 'Processing', fg: 'var(--warn)',   bg: 'var(--warn-bg)',   bd: 'var(--warn-line)' },
    recording:  { label: 'Recording',  fg: 'var(--danger)', bg: 'var(--danger-bg)', bd: 'var(--danger-line)', pulse: true },
    error:      { label: 'Error',      fg: 'var(--danger)', bg: 'var(--danger-bg)', bd: 'var(--danger-line)' },
  };

  function StatusBadge({ status }) {
    const s = STATUS[status] || STATUS.draft;
    return React.createElement('span', {
      className: 'badge',
      style: { color: s.fg, background: s.bg, border: `1px solid ${s.bd}` },
    },
      React.createElement('span', { className: s.pulse ? 'dot-pulse' : '', style: { width: 7, height: 7, borderRadius: 2, background: s.fg, flex: 'none' } }),
      s.label,
    );
  }

  function Pill({ children, tone = 'plain' }) {
    const tones = {
      plain: { fg: 'var(--ink-2)', bg: 'var(--bg-2)', bd: 'var(--line-2)' },
      brand: { fg: 'var(--o-700)', bg: 'var(--o-50)', bd: 'var(--o-150)' },
      warnDot: { fg: 'var(--ink-2)', bg: 'var(--bg-2)', bd: 'var(--line-2)', dot: 'var(--warn)' },
      blue:  { fg: 'var(--o-700)', bg: 'var(--o-50)', bd: 'var(--o-200)' },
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

  /* #148 — Em-dash placeholder when no duration metadata. Single source of
   * truth in src/lib/format.ts (DURATION_PLACEHOLDER) — keep them in sync. */
  const DASH_TIME = '—:—';
  function Waveform({ total = '8:22', seed = 7, height = 56 }) {
    const [playing, setPlaying] = React.useState(false);
    const [pos, setPos] = React.useState(0); // 0..1
    const hs = React.useMemo(() => bars(68, seed), [seed]);
    /* Parse `total` from "m:ss" → seconds. Returns NaN for missing / em-dash
     * / malformed strings so the render path can fall back to the dash. */
    const totalSecs = (() => {
      if (typeof total !== 'string') return NaN;
      const parts = total.split(':');
      if (parts.length !== 2) return NaN;
      const m = Number(parts[0]); const s = Number(parts[1]);
      if (!Number.isFinite(m) || !Number.isFinite(s)) return NaN;
      return m * 60 + s;
    })();
    const hasDuration = Number.isFinite(totalSecs) && totalSecs > 0;
    React.useEffect(() => {
      if (!playing || !hasDuration) return;
      const id = setInterval(() => setPos(p => { const n = p + 0.0025; if (n >= 1) { setPlaying(false); return 1; } return n; }), 30);
      return () => clearInterval(id);
    }, [playing, hasDuration]);
    const cur = hasDuration ? Math.floor(totalSecs * pos) : 0;
    const fmt = (x) => Number.isFinite(x) ? `${Math.floor(x / 60)}:${String(x % 60).padStart(2, '0')}` : DASH_TIME;
    const curLabel = hasDuration ? fmt(cur) : DASH_TIME;
    const totalLabel = hasDuration ? total : DASH_TIME;
    return React.createElement('div', { className: 'card', style: {
      display: 'flex', alignItems: 'center', gap: 16, padding: '12px 16px', borderRadius: 'var(--r-lg)',
    } },
      React.createElement('button', {
        onClick: () => { if (hasDuration) setPlaying(p => !p); },
        disabled: !hasDuration,
        'aria-label': playing ? 'Pause' : 'Play',
        style: { width: 46, height: 46, borderRadius: '50%', border: 'none', background: 'var(--brand)', color: '#fff',
          display: 'grid', placeItems: 'center', boxShadow: '0 4px 12px rgba(31,109,178,.32)', flex: 'none', paddingLeft: playing ? 0 : 2,
          opacity: hasDuration ? 1 : 0.5, cursor: hasDuration ? 'pointer' : 'not-allowed' },
      }, React.createElement(Icon, { name: playing ? 'pause' : 'play', size: 20, stroke: 0, color: '#fff', style: { fill: '#fff' } })),
      React.createElement('span', { className: 'mono', style: { fontSize: 13, color: 'var(--muted)', width: 38 } }, curLabel),
      React.createElement('div', {
        onClick: (e) => { if (!hasDuration) return; const r = e.currentTarget.getBoundingClientRect(); setPos(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width))); },
        style: { flex: 1, display: 'flex', alignItems: 'center', gap: 3, height, cursor: hasDuration ? 'pointer' : 'default' },
      }, hs.map((h, i) => {
        const played = hasDuration && i / hs.length <= pos;
        return React.createElement('div', { key: i, style: {
          flex: 1, height: `${h * 100}%`, borderRadius: 99,
          background: played ? 'var(--brand)' : 'var(--o-150)', transition: 'background .12s',
        } });
      })),
      React.createElement('span', { className: 'mono', style: { fontSize: 13, color: 'var(--muted)', width: 38 } }, totalLabel),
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

  function NotifPanel({ onClose, align }) {
    const D = window.DATA || {};
    const live = D.live;
    const items = live ? (D.notifications || []) : NOTIFS.map((n) => ({ ...n, read: !n.unread }));
    const hasUnread = live ? items.some((n) => !n.read) : NOTIFS.some((n) => n.unread);
    const fx = window.useFx ? window.useFx() : null;

    const markAll = async () => {
      if (!live) return;
      try {
        await window.fanoniNotifications.markAllRead();
        if (window.fanoniReload) await window.fanoniReload();
        if (fx) fx.toast('All caught up', { tone: 'info' });
      } catch (e) {
        if (fx) fx.toast('Could not update', { body: (e && e.message) || '', tone: 'error' });
      }
    };

    return React.createElement('div', null,
      React.createElement('div', { onClick: onClose, style: { position: 'fixed', inset: 0, zIndex: 40 } }),
      React.createElement('div', { className: 'card notif-panel', style: { position: 'absolute', top: 46, width: 340, zIndex: 41, boxShadow: 'var(--sh-lg)', overflow: 'hidden', ...(align === 'right' ? { right: 0 } : { left: 6 }) } },
        React.createElement('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 16px', borderBottom: '1px solid var(--line)' } },
          React.createElement('h4', { style: { fontSize: 15 } }, 'Notifications'),
          hasUnread && React.createElement('button', { onClick: markAll, className: 'btn-quiet', style: { border: 'none', background: 'none', padding: 0, fontSize: 12.5, fontWeight: 600, color: 'var(--o-700)', cursor: 'pointer' } }, 'Mark all read')),
        React.createElement('div', { style: { maxHeight: 340, overflowY: 'auto' } },
          items.length === 0
            ? React.createElement('div', { style: { padding: '26px 16px', textAlign: 'center', color: 'var(--muted)', fontSize: 13.5 } }, 'You\u2019re all caught up.')
            : items.map((n, i) => React.createElement('div', { key: n.id || i, style: { display: 'flex', gap: 12, padding: '13px 16px', borderTop: i ? '1px solid var(--line)' : 'none', background: !n.read ? 'var(--o-50)' : 'transparent' } },
            React.createElement('div', { style: { width: 34, height: 34, borderRadius: 9, background: 'var(--surface)', border: '1px solid var(--o-100)', display: 'grid', placeItems: 'center', flex: 'none' } },
              React.createElement(Icon, { name: n.icon, size: 16, color: 'var(--o-600)' })),
            React.createElement('div', { style: { flex: 1, minWidth: 0 } },
              React.createElement('div', { style: { fontWeight: 600, fontSize: 13.5 } }, n.title),
              n.body && React.createElement('div', { style: { fontSize: 12.5, color: 'var(--muted)', marginTop: 2 } }, n.body)),
            React.createElement('span', { style: { fontSize: 11.5, color: 'var(--faint)', flex: 'none' } }, n.time))),
        ),
      ),
    );
  }

  function Sidebar({ route, go, open, onNavigate }) {
    const role = window.useRole();
    /* live wiring (W1): real signed-in identity when the adapter has run */
    const D = window.DATA || {};
    const me = (D.live && D.me) || ME[role] || ME.owner;
    /* On mobile the sidebar is a drawer — navigating closes it. */
    const navTo = (id) => { if (onNavigate) onNavigate(); go(id); };
    const NavItem = ({ it }) => {
      const active = route === it.id;
      return React.createElement('button', {
        onClick: () => navTo(it.id),
        style: {
          /* Figma dark sidebar: active = solid brand pill, inactive #cbd5e1 */
          display: 'flex', alignItems: 'center', gap: 13, width: '100%', textAlign: 'left',
          padding: '11px 12px', borderRadius: 10, border: 'none', cursor: 'pointer',
          background: active ? 'var(--brand)' : 'transparent',
          color: active ? '#ffffff' : '#cbd5e1',
          fontSize: 15, fontWeight: active ? 700 : 600, transition: 'background .14s, color .14s',
          position: 'relative',
        },
        onMouseEnter: (e) => { if (!active) e.currentTarget.style.background = 'rgba(255,255,255,.06)'; },
        onMouseLeave: (e) => { if (!active) e.currentTarget.style.background = 'transparent'; },
      },
        React.createElement(Icon, { name: it.icon, size: 20, stroke: active ? 2.2 : 2 }),
        React.createElement('span', { style: { flex: 1 } }, it.label),
        it.badge && React.createElement('span', { style: {
          fontSize: 11, fontWeight: 700, minWidth: 20, height: 20, padding: '0 6px', borderRadius: 99,
          background: active ? '#ffffff' : 'rgba(255,255,255,.12)', color: active ? 'var(--brand)' : '#cbd5e1',
          display: 'grid', placeItems: 'center',
        } }, it.badge),
      );
    };

    return React.createElement('aside', { className: 'v2-sidebar' + (open ? ' open' : ''), style: {
      width: 252, flex: 'none', background: '#0f172a', border: 'none',
      borderRadius: 0, margin: 0, padding: 16,
      display: 'flex', flexDirection: 'column',
      height: '100vh', position: 'sticky', top: 0,
    } },
      React.createElement('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '4px 6px 14px', borderBottom: '1px solid rgba(255,255,255,.08)' } },
        React.createElement(Logo, { size: 30, light: true }),
        React.createElement('button', { 'aria-label': 'Collapse panel', className: 'btn-quiet', style: { border: 'none', width: 30, height: 30, borderRadius: 8, display: 'grid', placeItems: 'center', background: 'transparent' } },
          React.createElement(Icon, { name: 'panel', size: 19, color: '#64748b' }))),
      React.createElement('nav', { style: { flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4, paddingRight: 2, marginTop: 8 } },
        NAV.map((g, gi) => {
          const items = g.items.filter(it => !it.cap || window.can(role, it.cap));
          if (!items.length) return null;
          return React.createElement('div', { key: gi, style: { marginBottom: 6 } },
            React.createElement('div', { className: 'label-eyebrow', style: { padding: '12px 12px 6px', color: '#7c8aa5' } }, g.sec),
            items.map(it => React.createElement(NavItem, { key: it.id, it })),
          );
        }),
      ),
      // footer: clinic switcher (moved down) + user
      React.createElement('div', { style: { borderTop: '1px solid rgba(255,255,255,.08)', paddingTop: 10, marginTop: 8 } },
        React.createElement('button', { style: {
          display: 'flex', alignItems: 'center', gap: 11, width: '100%', textAlign: 'left',
          padding: '9px 8px', borderRadius: 10, border: 'none', background: 'transparent', marginBottom: 4, cursor: 'pointer', transition: 'background .14s' },
          onMouseEnter: e => e.currentTarget.style.background = 'rgba(255,255,255,.06)', onMouseLeave: e => e.currentTarget.style.background = 'transparent' },
          React.createElement('div', { style: { flex: 1, minWidth: 0 } },
            React.createElement('div', { style: { fontWeight: 600, fontSize: 13.5, lineHeight: 1.25, color: '#ffffff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } }, (D.live && D.clinic ? D.clinic.name : 'Brightpath Family Clinic')),
            React.createElement('div', { style: { fontSize: 12, color: '#7c8aa5', marginTop: 2, display: 'flex', alignItems: 'center', gap: 5 } },
              React.createElement('span', { className: 'dot', style: { background: 'var(--o-500)', width: 5, height: 5 } }), (D.live && D.clinic ? D.clinic.location : `${me.sub} \u00b7 Austin, TX`))),
          React.createElement(Icon, { name: 'chevD', size: 15, color: 'var(--faint)', style: { flex: 'none' } })),
        React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 10 } },
          React.createElement('button', { onClick: () => navTo('profile'), style: { flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 10, border: 'none', background: 'transparent', cursor: 'pointer', textAlign: 'left', padding: '6px 6px', borderRadius: 10, transition: 'background .14s' },
            onMouseEnter: e => e.currentTarget.style.background = 'rgba(255,255,255,.06)', onMouseLeave: e => e.currentTarget.style.background = 'transparent' },
            React.createElement(Avatar, { init: me.init, size: 36 }),
            React.createElement('div', { style: { flex: 1, minWidth: 0 } },
              React.createElement('div', { style: { fontWeight: 600, fontSize: 13.5, color: '#ffffff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } }, me.name),
              React.createElement('div', { style: { fontSize: 12, color: '#7c8aa5' } }, me.sub)),
          ),
          React.createElement('button', { onClick: () => navTo('__logout'), 'aria-label': 'Sign out', className: 'btn-quiet', style: { border: 'none', width: 32, height: 32, borderRadius: 8, display: 'grid', placeItems: 'center', flex: 'none' } },
            React.createElement(Icon, { name: 'logout', size: 17, color: '#7c8aa5' })),
        ),
      ),
    );
  }

  /* Notification bell + panel, reused in the desktop top bar and the mobile
   * top bar. tone 'dark' = on the navy sidebar/drawer; 'light' = on a surface. */
  function NotifBell({ align = 'right', tone = 'light' }) {
    const D = window.DATA || {};
    const [open, setOpen] = React.useState(false);
    const unread = (D.live ? (D.notifUnread > 0) : true);
    const dark = tone === 'dark';
    return React.createElement('div', { style: { position: 'relative', flex: 'none' } },
      React.createElement('button', {
        onClick: () => setOpen(o => !o), 'aria-label': 'Notifications', className: dark ? 'btn-quiet' : 'btn btn-ghost',
        style: dark
          ? { border: 'none', width: 38, height: 38, borderRadius: 9, display: 'grid', placeItems: 'center', background: open ? 'rgba(255,255,255,.1)' : 'transparent' }
          : { width: 40, height: 40, padding: 0, display: 'grid', placeItems: 'center' },
      },
        React.createElement(Icon, { name: 'bell', size: 18, color: dark ? (open ? '#fff' : '#64748b') : 'var(--ink-2)' }),
        unread && React.createElement('span', { 'aria-hidden': 'true', style: { position: 'absolute', top: 8, right: 9, width: 7, height: 7, borderRadius: '50%', background: 'var(--danger)', border: '1.5px solid ' + (dark ? '#0f172a' : 'var(--surface)') } })),
      open && React.createElement(NotifPanel, { onClose: () => setOpen(false), align }),
    );
  }

  /* Global top bar (Figma: search + New visit + notifications), shown on every
   * authed screen on desktop. Hidden <=820px (the mobile top bar takes over). */
  function TopBar() {
    const fx = window.useFx ? window.useFx() : null;
    const role = window.useRole ? window.useRole() : 'owner';
    const canCreate = window.can ? window.can(role, 'create') : true;
    return React.createElement('div', { className: 'v2-desktop-top', style: {
      alignItems: 'center', gap: 14, padding: '12px 40px',
      borderBottom: '1px solid var(--line)', background: 'var(--surface)',
      position: 'sticky', top: 0, zIndex: 25,
    } },
      React.createElement('div', { style: { flex: 1, maxWidth: 460, display: 'flex', alignItems: 'center', gap: 9, padding: '9px 13px', background: 'var(--bg-2)', border: '1px solid var(--line-2)', borderRadius: 10 } },
        React.createElement(Icon, { name: 'search', size: 16, color: 'var(--muted)' }),
        React.createElement('input', { 'aria-label': 'Search', placeholder: 'Search patients, visits…', style: { flex: 1, border: 'none', outline: 'none', background: 'transparent', fontSize: 14, color: 'var(--ink)' } })),
      React.createElement('div', { style: { flex: 1 } }),
      canCreate && fx && React.createElement('button', { onClick: () => fx.startRecording(), className: 'btn btn-primary' },
        React.createElement(Icon, { name: 'mic', size: 16 }), 'New visit'),
      React.createElement(NotifBell, { align: 'right', tone: 'light' }),
    );
  }

  /* Mobile bottom tab bar (Figma mobile frames): Home / Visits / Patients /
   * Templates / More. Hidden on desktop (>=820px) via .v2-tabbar CSS. */
  function MobileTabBar({ route, go, onMore }) {
    const items = [
      { id: 'dashboard', label: 'Home',      icon: 'home' },
      { id: 'visits',    label: 'Visits',    icon: 'fileText' },
      { id: 'patients',  label: 'Patients',  icon: 'user' },
      { id: 'templates', label: 'Templates', icon: 'template' },
      { id: '__more',    label: 'More',      icon: 'dots' },
    ];
    return React.createElement('nav', { className: 'v2-tabbar', 'aria-label': 'Primary' },
      items.map(it => {
        const active = route === it.id;
        return React.createElement('button', {
          key: it.id,
          onClick: () => it.id === '__more' ? onMore() : go(it.id),
          'aria-label': it.label, 'aria-current': active ? 'page' : undefined,
          style: { flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3, padding: '8px 0 6px', border: 'none', background: 'transparent', cursor: 'pointer', color: active ? 'var(--brand)' : 'var(--muted)' },
        },
          React.createElement(Icon, { name: it.icon, size: 21, stroke: active ? 2.2 : 2 }),
          React.createElement('span', { style: { fontSize: 10.5, fontWeight: active ? 700 : 600 } }, it.label));
      }));
  }

  function AppShell({ route, go, children }) {
    const [navOpen, setNavOpen] = React.useState(false);
    /* Close the drawer on route change (covers programmatic navigation too). */
    React.useEffect(() => { setNavOpen(false); }, [route]);
    return React.createElement('div', { style: { display: 'flex', minHeight: '100vh', background: 'var(--bg)', position: 'relative' } },
      React.createElement('div', { style: { position: 'fixed', inset: 0, pointerEvents: 'none',
        background: 'radial-gradient(1100px 500px at 78% -8%, var(--o-50), transparent 60%), radial-gradient(900px 420px at 10% 110%, var(--o-50), transparent 55%)' } }),
      navOpen && React.createElement('div', { className: 'v2-nav-backdrop', onClick: () => setNavOpen(false), 'aria-hidden': 'true' }),
      React.createElement(Sidebar, { route, go, open: navOpen, onNavigate: () => setNavOpen(false) }),
      React.createElement('main', { style: { flex: 1, minWidth: 0, position: 'relative', zIndex: 1 } },
        // Mobile-only top bar (hidden ≥820px via .v2-mobile-top): hamburger +
        // logo + notification bell.
        React.createElement('div', { className: 'v2-mobile-top' },
          React.createElement('button', { onClick: () => setNavOpen(true), 'aria-label': 'Open menu', className: 'btn-quiet', style: { border: '1px solid var(--line-2)', width: 38, height: 38, borderRadius: 9, display: 'grid', placeItems: 'center', background: 'var(--surface)', cursor: 'pointer' } },
            React.createElement(Icon, { name: 'panel', size: 19, color: 'var(--ink-2)' })),
          React.createElement(Logo, { size: 26 }),
          React.createElement('div', { style: { flex: 1 } }),
          React.createElement(NotifBell, { align: 'right', tone: 'light' })),
        // Desktop top bar (Figma): global search + New visit + notifications.
        React.createElement(TopBar),
        React.createElement('div', { key: route, className: 'fade-in', style: { padding: '32px 40px 56px', maxWidth: 1320, margin: '0 auto' } }, children),
        React.createElement(MobileTabBar, { route, go, onMore: () => setNavOpen(true) }),
      ),
    );
  }

  Object.assign(window, { Logo, Avatar, StatusBadge, Pill, Waveform, Sidebar, AppShell });
})();

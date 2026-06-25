/* Workspace B: Team, Analytics, Settings */
(function () {
  const Icon = window.Icon, Avatar = window.Avatar, Pill = window.Pill, PageHead = window.PageHead;
  const D = window.DATA;

  function MetricCard({ icon, value, label, accent }) {
    return React.createElement('div', { className: 'card', style: { padding: '22px 20px', textAlign: 'center' } },
      React.createElement('div', { style: { width: 44, height: 44, borderRadius: 12, background: 'var(--o-50)', border: '1px solid var(--o-100)', display: 'grid', placeItems: 'center', margin: '0 auto 14px' } },
        React.createElement(Icon, { name: icon, size: 21, color: 'var(--o-600)' })),
      React.createElement('div', { style: { fontSize: 30, fontWeight: 700, letterSpacing: '-0.02em', color: accent ? 'var(--o-700)' : 'var(--ink)' } }, value),
      React.createElement('div', { className: 'label-eyebrow', style: { marginTop: 6 } }, label),
    );
  }

  /* ---------- TEAM ---------- */
  function Team({ go }) {
    const { role, seatsFull } = window.useApp();
    const canManage = window.can(role, 'teamManage');
    const roleTones = { brand: 'brand', neutral: 'plain', blue: 'blue', warn: 'warnDot' };
    const cols = canManage ? '1.7fr 0.9fr 1fr 1fr 90px' : '1.9fr 0.9fr 1fr 1fr';
    const [menu, setMenu] = React.useState(null);     // member index
    const [modal, setModal] = React.useState(null);   // { type, m }
    const seatCount = seatsFull ? 25 : (D.team ? D.team.length : 5);
    /* BUG-020: live-derive the metric cards. Pending invites comes from
     * team_invites (D.teamPendingInvites); roles-in-use is the distinct
     * member roles. Mock/preview keeps the design pack's illustrative values. */
    const live = !!D.live;
    const pendingInvites = live ? (D.teamPendingInvites ?? 0) : 1;
    const rolesInUse = live ? (D.teamRolesInUse ?? new Set((D.team || []).map((m) => m.role)).size) : 4;

    const MenuItem = ({ icon, label, danger, onClick }) => React.createElement('button', { onClick, style: {
      display: 'flex', alignItems: 'center', gap: 10, width: '100%', textAlign: 'left', padding: '9px 12px', border: 'none', background: 'transparent', cursor: 'pointer',
      fontSize: 14, fontWeight: 500, color: danger ? 'var(--danger)' : 'var(--ink-2)' },
      onMouseEnter: e => e.currentTarget.style.background = danger ? 'var(--danger-bg)' : 'var(--bg-2)',
      onMouseLeave: e => e.currentTarget.style.background = 'transparent' },
      React.createElement(Icon, { name: icon, size: 16 }), label);

    return React.createElement('div', null,
      React.createElement(PageHead, { title: 'Team', sub: 'Manage clinic members and roles',
        actions: [
          !canManage && React.createElement('span', { key: 'r', style: { alignSelf: 'center' } }, React.createElement(window.ReadOnlyPill)),
          canManage && React.createElement('button', { key: 'i', disabled: seatsFull, onClick: () => !seatsFull && setModal({ type: 'invite' }), className: 'btn btn-primary', style: seatsFull ? { opacity: .5, cursor: 'not-allowed' } : null },
            React.createElement(Icon, { name: 'plus', size: 17 }), 'Invite member'),
        ] }),

      seatsFull && canManage && React.createElement('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, background: 'var(--warn-bg)', border: '1px solid #f0d9b6', borderRadius: 'var(--r-lg)', padding: '14px 20px', marginBottom: 20 } },
        React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 12 } },
          React.createElement(Icon, { name: 'alert', size: 19, color: 'var(--o-600)' }),
          React.createElement('div', { style: { fontSize: 14.5 } }, React.createElement('b', { style: { color: 'var(--o-700)' } }, 'All 25 seats are in use.'), React.createElement('span', { style: { color: 'var(--ink-2)' } }, '  Upgrade your plan or remove a member to invite someone new.'))),
        window.can(role, 'billing') && React.createElement('button', { onClick: () => go('billing'), className: 'btn', style: { background: '#fff', color: 'var(--o-700)', border: '1px solid #f0d9b6' } }, 'Upgrade plan')),

      React.createElement('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 16, marginBottom: 22 } },
        React.createElement(MetricCard, { icon: 'users', value: String(seatCount), label: 'MEMBERS' }),
        React.createElement(MetricCard, { icon: 'bell', value: String(pendingInvites), label: 'PENDING INVITES' }),
        React.createElement(MetricCard, { icon: 'shield', value: String(rolesInUse), label: 'ROLES IN USE' }),
        React.createElement(MetricCard, { icon: 'user', value: `${seatCount} / 25`, label: 'SEAT CAPACITY', accent: seatsFull }),
      ),
      React.createElement('style', null, `@media (max-width: 820px){
        .team-thead{ display:none !important; }
        .team-trow{ display:flex !important; flex-wrap:wrap; align-items:center; gap:11px !important; }
        .team-trow > .team-c-member{ flex:1 1 auto; min-width:0; }
        .team-trow > .team-c-role{ flex:0 0 auto; }
        .team-trow > .team-c-active, .team-trow > .team-c-joined{ flex:1 1 100%; padding-left:51px; }
        .team-trow > .team-c-manage{ flex:0 0 auto; margin-left:auto; }
      }`),
      React.createElement('div', { className: 'card', style: { overflow: 'visible' } },
        React.createElement('div', { className: 'team-thead', style: { display: 'grid', gridTemplateColumns: cols, gap: 16, padding: '14px 22px', borderBottom: '1px solid var(--line)' } },
          ['MEMBER', 'ROLE', 'LAST ACTIVE', 'JOINED', canManage && 'MANAGE'].filter(Boolean).map((h, i) => React.createElement('div', { key: i, className: 'label-eyebrow' }, h))),
        D.team.map((m, i) => React.createElement('div', { key: i, className: 'team-trow', style: {
          display: 'grid', gridTemplateColumns: cols, gap: 16, alignItems: 'center', padding: '16px 22px',
          borderTop: i ? '1px solid var(--line)' : 'none' } },
          React.createElement('div', { className: 'team-c-member', style: { display: 'flex', alignItems: 'center', gap: 12 } },
            React.createElement(Avatar, { init: m.init, size: 40 }),
            React.createElement('div', null,
              React.createElement('div', { style: { fontWeight: 600, fontSize: 14.5 } }, m.name),
              React.createElement('div', { style: { fontSize: 12.5, color: 'var(--faint)', marginTop: 1 } }, m.email))),
          React.createElement('div', { className: 'team-c-role' }, React.createElement(Pill, { tone: roleTones[m.roleTone] }, m.role)),
          React.createElement('div', { className: 'team-c-active', style: { fontSize: 13.5, color: m.active === 'Never' ? 'var(--faint)' : 'var(--ink-2)' } }, m.active),
          React.createElement('div', { className: 'team-c-joined', style: { fontSize: 13.5, fontWeight: 500, color: 'var(--muted)' } }, m.joined),
          canManage && React.createElement('div', { className: 'team-c-manage', style: { position: 'relative', justifySelf: 'start' } },
            React.createElement('button', { onClick: () => setMenu(menu === i ? null : i), className: 'btn-quiet', 'aria-label': `Manage ${m.name}`, 'aria-haspopup': 'menu', 'aria-expanded': menu === i, title: 'Manage', style: { border: 'none', display: 'grid', placeItems: 'center', width: 32, height: 32, borderRadius: 8, background: menu === i ? 'var(--o-50)' : 'transparent' } }, React.createElement(Icon, { name: 'dots', size: 18, color: menu === i ? 'var(--o-700)' : 'var(--muted)' })),
            menu === i && React.createElement(React.Fragment, null,
              React.createElement('div', { onClick: () => setMenu(null), style: { position: 'fixed', inset: 0, zIndex: 30 } }),
              React.createElement('div', { className: 'card', style: { position: 'absolute', top: 38, right: 0, width: 184, zIndex: 31, padding: 6, boxShadow: 'var(--sh-lg)' } },
                React.createElement(MenuItem, { icon: 'shield', label: 'Change role', onClick: () => { setMenu(null); setModal({ type: 'role', m }); } }),
                m.active === 'Never' && React.createElement(MenuItem, { icon: 'refresh', label: 'Resend invite', onClick: () => { setMenu(null); setModal({ type: 'resend', m }); } }),
                m.role !== 'Owner' && React.createElement(MenuItem, { icon: 'trash', label: 'Remove member', danger: true, onClick: () => { setMenu(null); setModal({ type: 'remove', m }); } }),
              )),
          ),
        )),
      ),
      modal && React.createElement(TeamModal, { modal, onClose: () => setModal(null) }),
    );
  }

  function TeamModal({ modal, onClose }) {
    const { type, m } = modal;
    React.useEffect(() => {
      const h = (ev) => { if (ev.key === 'Escape') onClose(); };
      window.addEventListener('keydown', h);
      return () => window.removeEventListener('keydown', h);
    }, [onClose]);
    const trapRef = window.useModalFocus ? window.useModalFocus() : null;   // #79
    const [pickRole, setPickRole] = React.useState(m ? m.role : 'Provider');
    const title = { role: 'Change role', remove: 'Remove member', resend: 'Resend invitation', invite: 'Invite member' }[type];
    const roleOpts = ['Owner', 'Admin', 'Provider', 'Reviewer'];
    /* live wiring: invite goes through POST /api/team/invite; the other
     * member actions have no backend endpoint yet and stay preview-only
     * on live data (DESIGN_V2_PRODUCTION_REVIEW.md Phase 4). */
    const live = !!D.live;
    // #48 \u2014 invite, role change, and member removal are all wired now. Only the
    // member-level "resend" (an invite concept) stays preview on a member row.
    const gated = live && !['invite', 'role', 'remove'].includes(type);
    const [invName, setInvName] = React.useState('');
    const [invEmail, setInvEmail] = React.useState('');
    const [busy, setBusy] = React.useState(false);
    const [err, setErr] = React.useState(null);
    const done = (msg) => { window.fanoniToast(msg); if (window.fanoniReload) window.fanoniReload(); onClose(); };
    const fail = (e) => { setErr((e && e.message) || 'Something went wrong.'); setBusy(false); };
    const submit = () => {
      if (!live) { onClose(); return; }
      if (type === 'invite') {
        if (!invEmail.trim() || !invName.trim()) { setErr('Name and email are both required.'); return; }
        setBusy(true); setErr(null);
        window.fanoniTeam.invite({ name: invName.trim(), email: invEmail.trim(), role: pickRole })
          .then((r) => done(r.emailSent ? `Invitation emailed to ${invEmail.trim()}.` : 'Invite created \u2014 email delivery is disabled here.'))
          .catch(fail);
        return;
      }
      if (type === 'role') {
        if (!m || !m.id) { onClose(); return; }
        setBusy(true); setErr(null);
        window.fanoniTeam.changeRole(m.id, pickRole).then(() => done(`${m.name} is now ${pickRole}.`)).catch(fail);
        return;
      }
      if (type === 'remove') {
        if (!m || !m.id) { onClose(); return; }
        setBusy(true); setErr(null);
        window.fanoniTeam.deactivate(m.id).then(() => done(`${m.name} was removed from the clinic.`)).catch(fail);
        return;
      }
      onClose();
    };
    return React.createElement('div', { onClick: onClose, style: { position: 'fixed', inset: 0, zIndex: 60, background: 'rgba(15,23,42,.45)', display: 'grid', placeItems: 'center', padding: 24 } },
      React.createElement('div', { ref: trapRef, onClick: e => e.stopPropagation(), role: 'dialog', 'aria-modal': 'true', 'aria-label': title, className: 'card fade-up', style: { width: 440, maxWidth: '100%', padding: 28, boxShadow: 'var(--sh-lg)' } },
        React.createElement('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 } },
          React.createElement('h3', { style: { fontSize: 20, fontWeight: 700 } }, title),
          React.createElement('button', { onClick: onClose, 'aria-label': 'Close', className: 'btn-quiet', style: { border: 'none', width: 32, height: 32, borderRadius: 8, display: 'grid', placeItems: 'center' } }, React.createElement(Icon, { name: 'x', size: 18, color: 'var(--muted)' }))),
        m && React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 12, padding: '14px 0 18px' } },
          React.createElement(Avatar, { init: m.init, size: 42 }),
          React.createElement('div', null, React.createElement('div', { style: { fontWeight: 600 } }, m.name), React.createElement('div', { style: { fontSize: 13, color: 'var(--muted)' } }, m.email))),

        type === 'role' && React.createElement('div', { style: { display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 22 } },
          roleOpts.map(r => React.createElement('button', { key: r, onClick: () => setPickRole(r), style: {
            display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', borderRadius: 12, cursor: 'pointer', textAlign: 'left',
            border: `1.5px solid ${pickRole === r ? 'var(--o-400)' : 'var(--line-2)'}`, background: pickRole === r ? 'var(--o-50)' : 'var(--surface)' } },
            React.createElement('span', { style: { width: 18, height: 18, borderRadius: '50%', border: `1.5px solid ${pickRole === r ? 'var(--brand)' : 'var(--line-2)'}`, display: 'grid', placeItems: 'center', flex: 'none' } },
              pickRole === r && React.createElement('span', { style: { width: 9, height: 9, borderRadius: '50%', background: 'var(--brand)' } })),
            React.createElement('div', null, React.createElement('div', { style: { fontWeight: 600, fontSize: 14.5 } }, r), React.createElement('div', { style: { fontSize: 12.5, color: 'var(--muted)' } }, (window.ROLES[r.toLowerCase()] || {}).desc)))),
        ),
        type === 'invite' && React.createElement('div', { style: { display: 'flex', flexDirection: 'column', gap: 14, margin: '6px 0 22px' } },
          React.createElement('div', null, React.createElement('label', { className: 'label-eyebrow', style: { display: 'block', marginBottom: 7 } }, 'Name'), React.createElement('input', { className: 'field', placeholder: 'Dr. Lena Fox', value: invName, onChange: e => setInvName(e.target.value) })),
          React.createElement('div', null, React.createElement('label', { className: 'label-eyebrow', style: { display: 'block', marginBottom: 7 } }, 'Email'), React.createElement('input', { className: 'field', placeholder: 'name@clinic.com', value: invEmail, onChange: e => setInvEmail(e.target.value) })),
          React.createElement(SSelect, { label: 'Role', value: pickRole, options: roleOpts, onChange: setPickRole }),
          err && React.createElement('div', { role: 'alert', style: { padding: '9px 12px', borderRadius: 10, background: 'var(--danger-bg)', color: 'var(--danger)', fontSize: 13 } }, err)),
        (type === 'remove' || type === 'resend') && React.createElement('p', { style: { color: 'var(--ink-2)', fontSize: 14.5, lineHeight: 1.55, marginBottom: 22 } },
          type === 'remove' ? 'They will immediately lose access to this clinic. Their signed notes remain in the record. This cannot be undone.' : `We'll send a fresh invitation link to ${m && m.email}. The previous link will stop working.`),

        gated && React.createElement('p', { style: { fontSize: 13, color: 'var(--muted)', marginBottom: 14 } }, 'Coming soon \u2014 this action isn\u2019t wired to the backend yet.'),
        (err && type !== 'invite') && React.createElement('div', { role: 'alert', style: { padding: '9px 12px', borderRadius: 10, background: 'var(--danger-bg)', color: 'var(--danger)', fontSize: 13, marginBottom: 14 } }, err),
        React.createElement('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: 12 } },
          React.createElement('button', { onClick: onClose, className: 'btn btn-ghost' }, 'Cancel'),
          React.createElement('button', { onClick: gated ? undefined : submit, disabled: gated || busy, className: 'btn btn-primary', style: Object.assign({}, type === 'remove' ? { background: 'var(--danger)' } : null, (gated || busy) ? { opacity: .5, cursor: 'not-allowed' } : null) },
            busy ? 'Sending\u2026' : { role: 'Save role', remove: 'Remove member', resend: 'Resend invite', invite: 'Send invite' }[type])),
      ),
    );
  }

  /* ---------- ANALYTICS ---------- */
  /* Rebuilt per Figma 12881:2357: four KPI tiles, "Visits per week"
   * bar chart, "Notes by provider", "Top diagnoses". Computed from
   * DATA.visits (works on sample data too). */
  function Analytics() {
    const e = React.createElement;
    const all = D.visits || [];
    const signed = all.filter(v => v.status === 'signed');
    const durSecs = all.map(v => {
      if (v._live) return v._live.durationSec || 0;
      if (!v.duration || v.duration === '\u2014') return 0;
      const m = String(v.duration).split(':');
      return (parseInt(m[0], 10) || 0) * 60 + (parseInt(m[1], 10) || 0);
    }).filter(Boolean);
    const avgSec = durSecs.length ? Math.round(durSecs.reduce((a, b) => a + b, 0) / durSecs.length) : 0;
    const avgLabel = avgSec ? `${Math.floor(avgSec / 60)}m ${String(avgSec % 60).padStart(2, '0')}s` : '\u2014';
    const firstPass = signed.length ? Math.round((signed.filter(v => !v._live || !v._live.amendmentCount).length / signed.length) * 100) : 0;
    // visits per week (last 8 weeks)
    const weeks = new Array(8).fill(0);
    const now = Date.now();
    all.forEach(v => {
      const t = v._live ? new Date(v._live.startedAt).getTime() : now;
      const w = Math.floor((now - t) / (7 * 86400000));
      if (w >= 0 && w < 8) weeks[7 - w]++;
    });
    const wMax = Math.max(1, ...weeks);
    // notes by provider
    const provCounts = new Map();
    all.forEach(v => provCounts.set(v.provider, (provCounts.get(v.provider) || 0) + 1));
    const provs = [...provCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
    const pMax = Math.max(1, ...provs.map(x => x[1]));
    // top diagnoses
    const dx = (D.icdCodes || []).slice(0, 5);
    const dMax = Math.max(1, ...dx.map(c => c.n));

    // Per Figma 12881:2766 — top row (icon tile + optional trend pill),
    // eyebrow label, then large value. The pill is rendered ONLY when a
    // real trend value is supplied; the analytics data has no trend field
    // yet, so call sites pass none and the pill is omitted (no faked deltas).
    const kpi = (label, value, icon, trend) => e('div', { className: 'card', style: { padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: 12 } },
      e('div', { style: { display: 'flex', alignItems: 'flex-start', gap: 12 } },
        e('div', { style: { width: 38, height: 38, borderRadius: 10, background: 'var(--o-50)', display: 'grid', placeItems: 'center', flexShrink: 0 } },
          e(Icon, { name: icon, size: 19, color: 'var(--o-600)' })),
        e('div', { style: { flex: 1 } }),
        trend != null ? e('div', { style: { display: 'flex', alignItems: 'center', padding: '4px 9px', borderRadius: 'var(--r-pill)', background: 'var(--ok-bg)' } },
          e('span', { style: { fontSize: 11, fontWeight: 600, color: 'var(--ok)', whiteSpace: 'nowrap' } }, trend)) : null),
      e('div', { style: { display: 'flex', flexDirection: 'column', gap: 3 } },
        e('div', { className: 'label-eyebrow', style: { fontSize: 11, letterSpacing: '0.04em' } }, label),
        e('div', { style: { fontSize: 28, fontWeight: 700, letterSpacing: '-0.02em' } }, value)));
    // Per Figma 12881:2847 — stacked: label (13.5px --ink) + spacer + value
    // (13.5px bold) on the top line, then a full-width 6px track/fill below.
    const barRow = (label, n, max, i, total) => e('div', { key: i, style: { display: 'flex', flexDirection: 'column', gap: 6, marginBottom: i === total - 1 ? 0 : 14 } },
      e('div', { style: { display: 'flex', alignItems: 'center', gap: 12 } },
        e('span', { style: { flex: 1, minWidth: 0, fontSize: 13.5, fontWeight: 500, color: 'var(--ink)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } }, label),
        e('span', { style: { flex: 'none', fontSize: 13.5, fontWeight: 600, color: 'var(--ink)' } }, n)),
      e('div', { style: { width: '100%', height: 6, borderRadius: 99, background: 'var(--bg-2)', overflow: 'hidden' } },
        e('div', { style: { width: `${Math.round((n / max) * 100)}%`, height: '100%', borderRadius: 99, background: 'var(--brand)' } })));

    return e('div', null,
      e(PageHead, { title: 'Analytics', sub: 'Documentation performance \u00b7 last 30 days', actions: [
        e('button', { key: 'd', className: 'btn btn-ghost', style: { fontWeight: 500, color: 'var(--ink-2)' } }, 'Last 30 days', e(Icon, { name: 'chevD', size: 15, color: 'var(--muted)' })),
      ] }),
      e('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 16, marginBottom: 20 } },
        kpi('NOTES SIGNED', String(signed.length), 'checkCircle'),
        kpi('AVG NOTE TIME', avgLabel, 'clock'),
        kpi('FIRST-PASS SIGNED', `${firstPass}%`, 'activity'),
        kpi('VISITS', String(all.length), 'user')),
      e('div', { className: 'card', style: { padding: 24, marginBottom: 20 } },
        e('h3', { style: { fontSize: 17, marginBottom: 18 } }, 'Visits per week'),
        e('div', { style: { display: 'flex', alignItems: 'flex-end', gap: 14, height: 160 } },
          weeks.map((n, i) => e('div', { key: i, style: { flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, height: '100%', justifyContent: 'flex-end' } },
            e('div', { style: { width: '100%', maxWidth: 46, height: `${Math.max(4, Math.round((n / wMax) * 100))}%`, borderRadius: 8, background: i === 7 ? 'var(--brand)' : 'var(--o-150)' } }),
            e('span', { style: { fontSize: 11.5, color: 'var(--muted)', fontWeight: 600 } }, `W${i + 1}`))))),
      e('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 } },
        // Per Figma 12881:2843 \u2014 card title in a padded header with a
        // bottom divider, then the stacked bar rows in a separate body.
        e('div', { className: 'card', style: { padding: 0 } },
          e('div', { style: { padding: '16px 22px', borderBottom: '1px solid var(--line)' } },
            e('h3', { style: { fontSize: 16 } }, 'Notes by provider')),
          e('div', { style: { padding: '18px 22px' } },
            provs.length === 0 ? e('p', { style: { color: 'var(--muted)', fontSize: 13.5 } }, 'No visits yet.') :
            provs.map(([name, n], i) => barRow(name, n, pMax, i, provs.length)))),
        e('div', { className: 'card', style: { padding: 0 } },
          e('div', { style: { padding: '16px 22px', borderBottom: '1px solid var(--line)' } },
            e('h3', { style: { fontSize: 16 } }, 'Top diagnoses')),
          e('div', { style: { padding: '18px 22px' } },
            dx.length === 0 ? e('p', { style: { color: 'var(--muted)', fontSize: 13.5 } }, 'No ICD-10 codes yet.') :
            dx.map((c, i) => barRow(`${c.code} \u00b7 ${c.label}`, c.n, dMax, i, dx.length))))),
    );
  }

  /* ---------- SETTINGS ---------- */
  function Toggle({ on, label }) {
    const [v, setV] = React.useState(!!on);
    return React.createElement('button', { onClick: () => setV(x => !x), role: 'switch', 'aria-checked': v, 'aria-label': label, style: {
      width: 42, height: 24, borderRadius: 99, border: 'none', cursor: 'pointer', flex: 'none',
      background: v ? 'var(--brand)' : 'var(--line-2)', position: 'relative', transition: 'background .18s' } },
      React.createElement('span', { 'aria-hidden': 'true', style: { position: 'absolute', top: 3, left: v ? 21 : 3, width: 18, height: 18, borderRadius: '50%', background: '#fff', boxShadow: '0 1px 3px rgba(0,0,0,.25)', transition: 'left .18s' } }));
  }
  const SInp = ({ label, value, locked, full, onChange }) => React.createElement('div', { style: full ? { gridColumn: '1 / -1' } : null },
    React.createElement('label', { className: 'label-eyebrow', style: { display: 'block', marginBottom: 7 } }, label),
    React.createElement('input', Object.assign({ className: 'field', readOnly: locked, style: locked ? { background: 'var(--o-50)', borderColor: 'var(--o-100)', color: 'var(--o-700)' } : {} },
      onChange ? { value: value == null ? '' : value, onChange: e => onChange(e.target.value) } : { defaultValue: value })),
  );
  const SSelect = ({ label, value, options, onChange }) => React.createElement('div', null,
    React.createElement('label', { className: 'label-eyebrow', style: { display: 'block', marginBottom: 7 } }, label),
    React.createElement('select', { className: 'field', ...(onChange ? { value, onChange: e => onChange(e.target.value) } : { defaultValue: value }), style: { cursor: 'pointer', appearance: 'none', backgroundImage: 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'16\' height=\'16\' viewBox=\'0 0 24 24\' fill=\'none\' stroke=\'%238c8073\' stroke-width=\'2\' stroke-linecap=\'round\'%3E%3Cpath d=\'m6 9 6 6 6-6\'/%3E%3C/svg%3E")', backgroundRepeat: 'no-repeat', backgroundPosition: 'right 14px center', paddingRight: 40 } },
      (options || [value]).map((o, i) => React.createElement('option', { key: i }, o))),
  );
  function ToggleRow({ title, desc, on, last }) {
    return React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 18, padding: '16px 0', borderBottom: last ? 'none' : '1px solid var(--line)' } },
      React.createElement('div', { style: { flex: 1 } },
        React.createElement('div', { style: { fontWeight: 600, fontSize: 15 } }, title),
        desc && React.createElement('div', { style: { fontSize: 13.5, color: 'var(--muted)', marginTop: 3, lineHeight: 1.5 } }, desc)),
      React.createElement(Toggle, { on, label: title }));
  }
  function SCard({ title, desc, children }) {
    return React.createElement('div', { className: 'card', style: { marginBottom: 20 } },
      title && React.createElement('div', { style: { padding: '16px 22px', borderBottom: '1px solid var(--line)' } },
        React.createElement('h3', { style: { fontSize: 16 } }, title),
        desc && React.createElement('p', { style: { color: 'var(--muted)', fontSize: 14, marginTop: 5 } }, desc)),
      React.createElement('div', { style: { padding: '0 22px' } }, children));
  }
  function SaveBar({ onSave, onCancel, busy, dirty } = {}) {
    const gated = !!D.live && !onSave;   // wired sections pass onSave; the rest are preview-only on live data
    /* #152 \u2014 Cancel is disabled when nothing's changed (parity with Save).
     * Save is disabled both when not dirty and when busy/gated. */
    const saveDisabled = gated || !!busy || !dirty;
    const cancelDisabled = gated || !!busy || !dirty;
    return React.createElement('div', { style: { display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 12, marginTop: 4 } },
      gated && React.createElement('span', { style: { fontSize: 13, color: 'var(--muted)', marginRight: 'auto' } }, 'Preview \u2014 these controls aren\u2019t wired to your clinic yet.'),
      React.createElement('button', { className: 'btn btn-quiet', disabled: cancelDisabled, onClick: onCancel,
        style: cancelDisabled ? { opacity: .5, cursor: 'not-allowed' } : null }, 'Cancel'),
      React.createElement('button', { className: 'btn btn-primary', disabled: saveDisabled, onClick: onSave,
        style: saveDisabled ? { opacity: .5, cursor: 'not-allowed' } : null }, busy ? 'Saving\u2026' : 'Save changes'));
  }
  const grid = (cols, mb) => ({ display: 'grid', gridTemplateColumns: `repeat(${cols}, 1fr)`, gap: 18, marginBottom: mb });

  /* live sections — bound to the real tenant settings (PATCH /api/tenant).
   * Field set matches the backend contract: name/address/stateOfPractice/
   * timezone, consentTemplate, audio+transcript retention. */
  function useTenantSave() {
    const [busy, setBusy] = React.useState(false);
    const save = (patch) => {
      setBusy(true);
      window.fanoniTenant.save(patch)
        .then(() => { window.fanoniToast('Settings saved', { body: 'Clinic configuration updated.' }); if (window.fanoniReload) window.fanoniReload(); })
        .catch((e) => window.fanoniToast('Save failed', { body: (e && e.message) || 'Please try again.' }))
        .finally(() => setBusy(false));
    };
    return { busy, save };
  }
  /* Settings — rebuilt 1:1 from the Figma frame 12886:2357: a single
   * column of cards (Clinic profile / Note defaults / Recording /
   * Integrations) with label-left rows. Live-wired fields: clinic name,
   * transcription (documentation) language, audio retention, consent
   * script. Controls without a backend render preview-disabled. */
  /* Per Figma 12886:2357 — label-left row with a compact, content-hugging
   * control aligned right. Consistent 16px vertical row padding; the control
   * column caps at 280px but the selects/inputs size to their content rather
   * than stretching to fill it. */
  function SRow({ label, sub, control, last }) {
    return React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 18, padding: '16px 0', borderBottom: last ? 'none' : '1px solid var(--line)' } },
      React.createElement('div', { style: { flex: 1, minWidth: 0 } },
        React.createElement('div', { style: { fontWeight: 600, fontSize: 14.5 } }, label),
        sub && React.createElement('div', { style: { fontSize: 12.5, color: 'var(--muted)', marginTop: 2 } }, sub)),
      React.createElement('div', { style: { flex: 'none', maxWidth: 280, display: 'flex', justifyContent: 'flex-end' } }, control));
  }
  // Compact select: a Figma-style chevron, sizes to content (min 140px), right-aligned text.
  const SELECT_CHEV = 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'16\' height=\'16\' viewBox=\'0 0 24 24\' fill=\'none\' stroke=\'%2364748b\' stroke-width=\'2\' stroke-linecap=\'round\'%3E%3Cpath d=\'m6 9 6 6 6-6\'/%3E%3C/svg%3E")';
  const sInput = (props) => React.createElement('input', Object.assign({ className: 'field', style: { width: 280, maxWidth: '100%', padding: '9px 12px', fontSize: 14, textAlign: 'right' } }, props.onChange ? { value: props.value == null ? '' : props.value, onChange: e => props.onChange(e.target.value), readOnly: props.readOnly } : { defaultValue: props.value, readOnly: props.readOnly }));
  const sSelect = ({ value, options, onChange, disabled }) => React.createElement('select', { className: 'field', disabled, style: { width: 'auto', minWidth: 140, maxWidth: 280, padding: '9px 36px 9px 12px', fontSize: 14, cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? .6 : 1, appearance: 'none', backgroundImage: SELECT_CHEV, backgroundRepeat: 'no-repeat', backgroundPosition: 'right 12px center' }, ...(onChange ? { value, onChange: e => onChange(e.target.value) } : { defaultValue: value }) },
    (options || [value]).map((o, i) => React.createElement('option', { key: i, value: typeof o === 'object' ? o.v : o }, typeof o === 'object' ? o.l : o)));
  /* Controlled toggle for backed-by-real-DB Settings rows. The local-state
   * `Toggle` above is decorative; this one drives the Settings form state
   * via onChange so SaveBar can PATCH /api/tenant with the new value. */
  function WiredToggle({ on, onChange, label }) {
    return React.createElement('button', { onClick: () => onChange(!on), role: 'switch', 'aria-checked': !!on, 'aria-label': label, style: {
      width: 42, height: 24, borderRadius: 99, border: 'none', cursor: 'pointer', flex: 'none',
      background: on ? 'var(--brand)' : 'var(--line-2)', position: 'relative', transition: 'background .18s' } },
      React.createElement('span', { 'aria-hidden': 'true', style: { position: 'absolute', top: 3, left: on ? 21 : 3, width: 18, height: 18, borderRadius: '50%', background: '#fff', boxShadow: '0 1px 3px rgba(0,0,0,.25)', transition: 'left .18s' } }));
  }
  /* "Coming soon" placeholder for features we've explicitly designed but
   * not yet shipped — disabled, with a tooltip + pill so users know the
   * toggle is informational rather than broken (#151). */
  function ComingSoonRow({ label, sub, last }) {
    return React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 18, padding: '16px 0', borderBottom: last ? 'none' : '1px solid var(--line)' } },
      React.createElement('div', { style: { flex: 1, minWidth: 0 } },
        React.createElement('div', { style: { fontWeight: 600, fontSize: 14.5 } }, label),
        sub && React.createElement('div', { style: { fontSize: 12.5, color: 'var(--muted)', marginTop: 2 } }, sub)),
      React.createElement('div', { style: { flex: 'none', display: 'flex', alignItems: 'center', gap: 12 } },
        React.createElement('span', { style: { fontSize: 11, fontWeight: 700, letterSpacing: '0.04em', color: 'var(--muted)', background: 'var(--bg-2)', border: '1px solid var(--line-2)', borderRadius: 'var(--r-pill)', padding: '4px 10px' } }, 'COMING SOON'),
        React.createElement('div', { 'aria-hidden': 'true', title: 'Not yet available', style: { opacity: .35, pointerEvents: 'none' } }, React.createElement(Toggle, { on: false, label }))));
  }

  const LANG_LABELS = { en: 'English (US)', es: 'Spanish', zh: 'Chinese', vi: 'Vietnamese', tl: 'Tagalog', ar: 'Arabic', fr: 'French', patient: "Patient's language" };

  /* US states + common IANA zones for the compliance-relevant fields
   * that were dropped in the redesign and are restored here. */
  const US_STATES = ['', 'Alabama', 'Alaska', 'Arizona', 'Arkansas', 'California', 'Colorado', 'Connecticut', 'Delaware', 'Florida', 'Georgia', 'Hawaii', 'Idaho', 'Illinois', 'Indiana', 'Iowa', 'Kansas', 'Kentucky', 'Louisiana', 'Maine', 'Maryland', 'Massachusetts', 'Michigan', 'Minnesota', 'Mississippi', 'Missouri', 'Montana', 'Nebraska', 'Nevada', 'New Hampshire', 'New Jersey', 'New Mexico', 'New York', 'North Carolina', 'North Dakota', 'Ohio', 'Oklahoma', 'Oregon', 'Pennsylvania', 'Rhode Island', 'South Carolina', 'South Dakota', 'Tennessee', 'Texas', 'Utah', 'Vermont', 'Virginia', 'Washington', 'West Virginia', 'Wisconsin', 'Wyoming'];
  const TIMEZONES = ['America/New_York', 'America/Chicago', 'America/Denver', 'America/Phoenix', 'America/Los_Angeles', 'America/Anchorage', 'Pacific/Honolulu'];

  function Settings({ go }) {
    const t = D.tenant || {};
    /* #152 — snapshot of the initial tenant values, derived once per
     * D.tenant reference. Drives both the controlled inputs' initial
     * state and the SaveBar's dirty/reset behaviour. */
    const initial = React.useMemo(() => ({
      name:             t.name || 'Brightpath Family Clinic',
      lang:             t.documentationLanguage || 'en',
      audio:            String(t.audioRetentionDays || 30),
      consentTpl:       t.consentTemplate || '',
      stateP:           t.stateOfPractice || '',
      tz:               t.timezone || 'America/Chicago',
      address:          t.address || '',
      txnRet:           String(t.transcriptRetentionDays || 365),
      /* #151 — formerly dead PreviewToggles, now wired to real tenant
       * columns. Defaults match the migration's column DEFAULTs so an
       * older tenant row (predating migration 026) is treated as
       * opted-in. */
      includeCitations: t.includeCitations !== undefined ? !!t.includeCitations : true,
      ambientMode:      t.ambientMode      !== undefined ? !!t.ambientMode      : true,
    }), [t]);
    const [name, setName]                         = React.useState(initial.name);
    const [lang, setLang]                         = React.useState(initial.lang);
    const [audio, setAudio]                       = React.useState(initial.audio);
    const [consentTpl, setConsentTpl]             = React.useState(initial.consentTpl);
    const [stateP, setStateP]                     = React.useState(initial.stateP);
    const [tz, setTz]                             = React.useState(initial.tz);
    const [address, setAddress]                   = React.useState(initial.address);
    const [txnRet, setTxnRet]                     = React.useState(initial.txnRet);
    const [includeCitations, setIncludeCitations] = React.useState(initial.includeCitations);
    const [ambientMode, setAmbientMode]           = React.useState(initial.ambientMode);
    /* When the underlying tenant reloads (post-save), reset the controlled
     * values back to the new snapshot so the form reflects what just saved. */
    React.useEffect(() => {
      setName(initial.name); setLang(initial.lang); setAudio(initial.audio);
      setConsentTpl(initial.consentTpl); setStateP(initial.stateP); setTz(initial.tz);
      setAddress(initial.address); setTxnRet(initial.txnRet);
      setIncludeCitations(initial.includeCitations); setAmbientMode(initial.ambientMode);
    }, [initial]);
    const current = { name, lang, audio, consentTpl, stateP, tz, address, txnRet, includeCitations, ambientMode };
    const isDirty = Object.keys(initial).some((k) => initial[k] !== current[k]);
    /* #152 — reset every controlled field back to the snapshot. Mirrors what
     * "Cancel" means everywhere else in the product: discard unsaved edits. */
    const reset = () => {
      setName(initial.name); setLang(initial.lang); setAudio(initial.audio);
      setConsentTpl(initial.consentTpl); setStateP(initial.stateP); setTz(initial.tz);
      setAddress(initial.address); setTxnRet(initial.txnRet);
      setIncludeCitations(initial.includeCitations); setAmbientMode(initial.ambientMode);
    };
    const { busy, save } = useTenantSave();
    const live = !!D.live;
    /* BUG-027 — honest placeholder for clinic-profile fields the tenant API
     * doesn't carry yet (specialty/NPI/default-template/note-format). */
    const notSet = () => React.createElement('span', { style: { fontSize: 14, color: 'var(--faint)' } }, 'Not set');
    const onSave = () => save({
      name,
      documentationLanguage: lang,
      audioRetentionDays: Number(audio),
      consentTemplate: consentTpl.trim() ? consentTpl : null,
      stateOfPractice: stateP || null,
      timezone: tz,
      address: address.trim() ? address : null,
      transcriptRetentionDays: Number(txnRet),
      includeCitations,
      ambientMode,
    });
    /* Personal theme preference (#146). Per-user, persisted to localStorage
     * via window.fanoniSetTheme — not a tenant setting, so it bypasses the
     * SaveBar and applies instantly. Defaults to whatever the OS prefers. */
    const [theme, setThemeState] = React.useState(
      (window.fanoniGetTheme && window.fanoniGetTheme()) || 'system');
    const onThemeChange = (next) => {
      setThemeState(next);
      if (window.fanoniSetTheme) window.fanoniSetTheme(next);
    };

    return React.createElement('div', { style: { maxWidth: 860 } },
      React.createElement('h1', { style: { fontSize: 28, fontWeight: 700, letterSpacing: '-0.02em' } }, 'Settings'),
      React.createElement('p', { style: { color: 'var(--muted)', marginTop: 4, marginBottom: 24 } }, 'Clinic, note, and recording preferences'),

      React.createElement(SCard, { title: 'Appearance', pad: '8px 28px 10px' },
        React.createElement(SRow, { label: 'Theme', sub: 'Light, dark, or follow your system. Personal preference — not shared.',
          last: true,
          control: sSelect({ value: theme, onChange: onThemeChange,
            options: [{ v: 'system', l: 'Match system' }, { v: 'light', l: 'Light' }, { v: 'dark', l: 'Dark' }] }) })),

      React.createElement(SCard, { title: 'Clinic profile' },
        React.createElement(SRow, { label: 'Clinic name', control: sInput({ value: name, onChange: setName }) }),
        React.createElement(SRow, { label: 'Street address', sub: 'Appears on documents and claims', control: sInput({ value: address, onChange: setAddress }) }),
        React.createElement(SRow, { label: 'State of practice', sub: 'Drives state-specific consent and compliance text', control: sSelect({ value: stateP, options: US_STATES.map(s => ({ v: s, l: s || '— Select —' })), onChange: setStateP }) }),
        React.createElement(SRow, { label: 'Timezone', sub: "Schedule and “today” are computed in this zone", control: sSelect({ value: tz, options: TIMEZONES, onChange: setTz }) }),
        React.createElement(SRow, { label: 'Specialty', control: live ? notSet() : sSelect({ value: 'Family medicine', options: ['Family medicine', 'Internal medicine', 'Pediatrics', 'Cardiology', 'Psychiatry'], disabled: true }) }),
        // BUG-027: no tenant field for NPI yet — show honest "Not set" on live,
        // never a fabricated regulatory identifier.
        React.createElement(SRow, { label: 'NPI', last: true, control: live ? notSet() : React.createElement('span', { className: 'mono', style: { fontSize: 14, color: 'var(--ink-2)' } }, '1356824099') })),

      React.createElement(SCard, { title: 'Note defaults', pad: '8px 28px 10px' },
        React.createElement(SRow, { label: 'Default template', sub: 'Applied to new visits', control: live ? notSet() : sSelect({ value: 'SOAP — General', options: ['SOAP — General'], disabled: true }) }),
        React.createElement(SRow, { label: 'Note format', control: live ? notSet() : sSelect({ value: 'SOAP', options: ['SOAP', 'APSO', 'Narrative'], disabled: true }) }),
        /* #151 — wired to tenants.include_citations (migration 026). */
        React.createElement(SRow, { label: 'Include citations', sub: 'Link note lines to transcript', last: true,
          control: React.createElement(WiredToggle, { on: includeCitations, onChange: setIncludeCitations, label: 'Include citations' }) })),

      React.createElement(SCard, { title: 'Recording', pad: '8px 28px 10px' },
        React.createElement(SRow, { label: 'Transcription language', sub: 'Documentation language for drafted notes', control: sSelect({ value: lang, options: Object.entries(LANG_LABELS).map(([v, l]) => ({ v, l })), onChange: setLang }) }),
        React.createElement(SRow, { label: 'Audio retention', sub: 'Quoted to patients on the consent screen', control: sSelect({
          value: audio,
          /* #150 — only offer values the GCS bucket lifecycle honors.
           * Cap surfaced by GET /api/tenant.audioRetentionMaxDays; falls
           * back to 30 (current bucket lifecycle) when the field is
           * absent (older API, mock data). Anything higher would cause
           * the consent text to quote a longer retention than GCS
           * actually enforces — see apps/api/src/lib/retention.ts. */
          options: [7, 14, 30, 60, 90]
            .filter((d) => d <= ((t && t.audioRetentionMaxDays) || 30))
            .map((d) => ({ v: String(d), l: `${d} days` })),
          onChange: setAudio,
        }) }),
        React.createElement(SRow, { label: 'Transcript retention', sub: 'How long unsigned draft transcripts are kept', control: sSelect({ value: txnRet, options: [{ v: '90', l: '90 days' }, { v: '180', l: '180 days' }, { v: '365', l: '1 year' }, { v: '1095', l: '3 years' }, { v: '2555', l: '7 years' }], onChange: setTxnRet }) }),
        /* #151 — wired to tenants.ambient_mode (migration 026). */
        React.createElement(SRow, { label: 'Ambient mode', sub: 'Hands-free start on visit open', last: true,
          control: React.createElement(WiredToggle, { on: ambientMode, onChange: setAmbientMode, label: 'Ambient mode' }) }),
        React.createElement('div', { style: { padding: '4px 0 16px' } },
          React.createElement('div', { style: { fontWeight: 600, fontSize: 14.5, marginBottom: 6 } }, 'Consent script'),
          React.createElement('textarea', { className: 'field', rows: 4, style: { resize: 'vertical', lineHeight: 1.55, fontSize: 13.5 }, value: consentTpl, onChange: e => setConsentTpl(e.target.value), placeholder: 'Leave empty for the standard copy. Placeholders: {provider}, {retention_days}.' }))),

      /* #151 — Integrations card was 3 dead toggles. EHR sync is honest
       * "Coming soon" (the FHIR_BACKEND env var drives the real mirror —
       * #124 — but it's a deploy-time toggle, not user-facing). Calendar +
       * Fax deleted; no backend exists and the design ticket for either
       * would file its own UI when it lands. */
      React.createElement(SCard, { title: 'Integrations', pad: '8px 28px 10px' },
        React.createElement(ComingSoonRow, { label: 'EHR sync', sub: 'Push signed notes to the chart. Configured by your administrator at deploy.', last: true })),

      // #113 — make the BAA + Privacy Policy reachable from inside the app
      // (they were only linked from the public marketing footer). go('baa') /
      // go('privacy') open the existing legal routes, readable while signed in.
      React.createElement(SCard, { title: 'Legal & compliance', pad: '8px 28px 10px' },
        React.createElement(SRow, { label: 'Business Associate Agreement', sub: 'Agreed at signup · required before processing PHI',
          control: React.createElement('a', { 'data-testid': 'settings-view-baa', onClick: () => go('baa'), style: { cursor: 'pointer', fontSize: 14, fontWeight: 600, color: 'var(--o-700)' } }, 'View BAA →') }),
        React.createElement(SRow, { label: 'Privacy Policy', last: true,
          control: React.createElement('a', { 'data-testid': 'settings-view-privacy', onClick: () => go('privacy'), style: { cursor: 'pointer', fontSize: 14, fontWeight: 600, color: 'var(--o-700)' } }, 'View →') })),

      React.createElement(SaveBar, { busy, dirty: isDirty,
        onSave: live ? onSave : undefined,
        onCancel: live ? reset : undefined }));
  }

  Object.assign(window, { Team, Analytics, Settings, ToggleRow });
})();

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
  function Team() {
    const { role, seatsFull } = window.useApp();
    const canManage = window.can(role, 'teamManage');
    const roleTones = { brand: 'brand', neutral: 'plain', blue: 'blue', warn: 'warnDot' };
    const cols = canManage ? '1.7fr 0.9fr 1fr 1fr 90px' : '1.9fr 0.9fr 1fr 1fr';
    const [menu, setMenu] = React.useState(null);     // member index
    const [modal, setModal] = React.useState(null);   // { type, m }
    const seatCount = seatsFull ? 25 : (D.team ? D.team.length : 5);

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
        React.createElement('button', { className: 'btn', style: { background: '#fff', color: 'var(--o-700)', border: '1px solid #f0d9b6' } }, 'Upgrade plan')),

      React.createElement('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 16, marginBottom: 22 } },
        React.createElement(MetricCard, { icon: 'users', value: String(seatCount), label: 'MEMBERS' }),
        React.createElement(MetricCard, { icon: 'bell', value: '1', label: 'PENDING INVITES' }),
        React.createElement(MetricCard, { icon: 'shield', value: '4', label: 'ROLES IN USE' }),
        React.createElement(MetricCard, { icon: 'user', value: `${seatCount} / 25`, label: 'SEAT CAPACITY', accent: seatsFull }),
      ),
      React.createElement('div', { className: 'card', style: { overflow: 'visible' } },
        React.createElement('div', { style: { display: 'grid', gridTemplateColumns: cols, gap: 16, padding: '14px 22px', borderBottom: '1px solid var(--line)' } },
          ['MEMBER', 'ROLE', 'LAST ACTIVE', 'JOINED', canManage && 'MANAGE'].filter(Boolean).map((h, i) => React.createElement('div', { key: i, className: 'label-eyebrow' }, h))),
        D.team.map((m, i) => React.createElement('div', { key: i, style: {
          display: 'grid', gridTemplateColumns: cols, gap: 16, alignItems: 'center', padding: '16px 22px',
          borderTop: i ? '1px solid var(--line)' : 'none' } },
          React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 12 } },
            React.createElement(Avatar, { init: m.init, size: 40 }),
            React.createElement('div', null,
              React.createElement('div', { style: { fontWeight: 600, fontSize: 14.5 } }, m.name),
              React.createElement('div', { style: { fontSize: 13, color: 'var(--muted)', marginTop: 1 } }, m.email))),
          React.createElement('div', null, React.createElement(Pill, { tone: roleTones[m.roleTone] }, m.role)),
          React.createElement('div', { style: { fontSize: 13.5, color: m.active === 'Never' ? 'var(--faint)' : 'var(--ink-2)' } }, m.active),
          React.createElement('div', { className: 'mono', style: { fontSize: 13, color: 'var(--muted)' } }, m.joined),
          canManage && React.createElement('div', { style: { position: 'relative', justifySelf: 'start' } },
            React.createElement('button', { onClick: () => setMenu(menu === i ? null : i), className: 'btn-quiet', style: { border: 'none', display: 'flex', alignItems: 'center', gap: 6, fontSize: 14, fontWeight: 600, color: 'var(--o-700)', padding: '6px 8px', borderRadius: 8, background: menu === i ? 'var(--o-50)' : 'transparent' } }, 'Manage', React.createElement(Icon, { name: 'chevD', size: 14 })),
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
    const [pickRole, setPickRole] = React.useState(m ? m.role : 'Provider');
    const title = { role: 'Change role', remove: 'Remove member', resend: 'Resend invitation', invite: 'Invite member' }[type];
    const roleOpts = ['Owner', 'Admin', 'Provider', 'Reviewer'];
    /* live wiring: invite goes through POST /api/team/invite; the other
     * member actions have no backend endpoint yet and stay preview-only
     * on live data (DESIGN_V2_PRODUCTION_REVIEW.md Phase 4). */
    const live = !!D.live;
    const gated = live && type !== 'invite';
    const [invName, setInvName] = React.useState('');
    const [invEmail, setInvEmail] = React.useState('');
    const [busy, setBusy] = React.useState(false);
    const [err, setErr] = React.useState(null);
    const submit = () => {
      if (!live || type !== 'invite') { onClose(); return; }
      if (!invEmail.trim() || !invName.trim()) { setErr('Name and email are both required.'); return; }
      setBusy(true); setErr(null);
      window.fanoniTeam.invite({ name: invName.trim(), email: invEmail.trim(), role: pickRole })
        .then((r) => {
          window.fanoniToast('Invite sent', { body: r.emailSent ? `Invitation emailed to ${invEmail.trim()}.` : 'Invite created \u2014 email delivery is disabled in this environment.' });
          if (window.fanoniReload) window.fanoniReload();
          onClose();
        })
        .catch((e) => { setErr((e && e.message) || 'Invite failed.'); setBusy(false); });
    };
    return React.createElement('div', { onClick: onClose, style: { position: 'fixed', inset: 0, zIndex: 60, background: 'rgba(42,32,24,.45)', display: 'grid', placeItems: 'center', padding: 24 } },
      React.createElement('div', { onClick: e => e.stopPropagation(), className: 'card fade-up', style: { width: 440, maxWidth: '100%', padding: 28, boxShadow: 'var(--sh-lg)' } },
        React.createElement('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 } },
          React.createElement('h3', { style: { fontSize: 20, fontWeight: 700 } }, title),
          React.createElement('button', { onClick: onClose, className: 'btn-quiet', style: { border: 'none', width: 32, height: 32, borderRadius: 8, display: 'grid', placeItems: 'center' } }, React.createElement(Icon, { name: 'x', size: 18, color: 'var(--muted)' }))),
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
        React.createElement('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: 12 } },
          React.createElement('button', { onClick: onClose, className: 'btn btn-ghost' }, 'Cancel'),
          React.createElement('button', { onClick: gated ? undefined : submit, disabled: gated || busy, className: 'btn btn-primary', style: Object.assign({}, type === 'remove' ? { background: 'var(--danger)' } : null, (gated || busy) ? { opacity: .5, cursor: 'not-allowed' } : null) },
            busy ? 'Sending\u2026' : { role: 'Save role', remove: 'Remove member', resend: 'Resend invite', invite: 'Send invite' }[type])),
      ),
    );
  }

  /* ---------- ANALYTICS ---------- */
  function Analytics() {
    /* live wiring (W1): KPIs + provider utilization computed from DATA.visits
     * (works identically on the pack's sample data). Markup unchanged. */
    const all = D.visits || [];
    const signed = all.filter(v => v.status === 'signed');
    const drafts = all.filter(v => v.status === 'draft');
    const durSecs = all.map(v => {
      if (v._live) return v._live.durationSec || 0;
      if (!v.duration || v.duration === '\u2014') return 0;
      const m = String(v.duration).split(':');
      return (parseInt(m[0], 10) || 0) * 60 + (parseInt(m[1], 10) || 0);
    }).filter(Boolean);
    const avgSec = durSecs.length ? Math.round(durSecs.reduce((a, b) => a + b, 0) / durSecs.length) : 0;
    const avgLabel = avgSec ? `${Math.floor(avgSec / 60)}m ${String(avgSec % 60).padStart(2, '0')}s` : '\u2014';
    const signedRate = all.length ? Math.round((signed.length / all.length) * 100) : 0;
    const sameDay = signed.filter(v => !v._live || (v._live.signedAt && new Date(v._live.signedAt).toDateString() === new Date(v._live.startedAt).toDateString()));
    const sameDayRate = signed.length ? Math.round((sameDay.length / signed.length) * 100) : 0;
    const provCounts = new Map();
    all.forEach(v => provCounts.set(v.provider, (provCounts.get(v.provider) || 0) + 1));
    const provMax = Math.max(1, ...provCounts.values());
    const providers = [...provCounts.entries()].sort((a, b) => b[1] - a[1]).map(([name, n]) => ({
      init: name.split(' ').filter(Boolean).map(w => w[0]).join('').slice(0, 2).toUpperCase(),
      name, v: n, pct: Math.round((n / provMax) * 100),
    }));
    return React.createElement('div', null,
      React.createElement(PageHead, { title: 'Analytics', sub: 'How your clinic is documenting — visits, coding, and provider activity.',
        actions: [
          React.createElement('button', { key: 'd', className: 'btn btn-ghost', style: { fontWeight: 500, color: 'var(--ink-2)' } }, 'Last 30 days', React.createElement(Icon, { name: 'chevD', size: 15, color: 'var(--muted)' })),
          React.createElement('button', { key: 'e', className: 'btn btn-ghost' }, React.createElement(Icon, { name: 'download', size: 16 }), 'Export'),
        ] }),
      React.createElement('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 16, marginBottom: 22 } },
        React.createElement(MetricCard, { icon: 'fileText', value: String(all.length), label: 'TOTAL VISITS' }),
        React.createElement(MetricCard, { icon: 'clock', value: avgLabel, label: 'AVG RECORDING' }),
        React.createElement(MetricCard, { icon: 'check', value: `${signedRate}%`, label: 'SIGNED RATE' }),
        React.createElement(MetricCard, { icon: 'trending', value: `${sameDayRate}%`, label: 'SAME-DAY SIGN' }),
        React.createElement(MetricCard, { icon: 'edit', value: String(drafts.length), label: 'OPEN DRAFTS', accent: true }),
      ),
      React.createElement('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20 } },
        // ICD codes
        React.createElement('div', { className: 'card', style: { padding: 26 } },
          React.createElement('h3', { style: { fontSize: 19, marginBottom: 20 } }, 'Top ICD-10 codes'),
          (D.icdCodes.length === 0 ? [React.createElement('p', { key: 'none', style: { color: 'var(--muted)', fontSize: 14 } }, 'No ICD-10 codes yet.')] :
          D.icdCodes.map((c, i) => React.createElement('div', { key: i, style: { marginBottom: i === D.icdCodes.length - 1 ? 0 : 20 } },
            React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 12, marginBottom: 9 } },
              React.createElement('span', { style: { fontSize: 13, fontWeight: 700, color: 'var(--muted)', width: 14 } }, i + 1),
              React.createElement('span', { className: 'mono', style: { fontSize: 12.5, fontWeight: 600, color: 'var(--o-700)', background: 'var(--o-50)', border: '1px solid var(--o-100)', borderRadius: 7, padding: '3px 8px' } }, c.code),
              React.createElement('span', { style: { flex: 1, fontSize: 14, color: 'var(--ink-2)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } }, c.label),
              React.createElement('span', { style: { fontWeight: 700, fontSize: 15 } }, c.n)),
            React.createElement('div', { style: { height: 8, borderRadius: 99, background: 'var(--bg-2)', overflow: 'hidden', marginLeft: 26 } },
              React.createElement('div', { style: { width: `${(c.n / Math.max(1, ...D.icdCodes.map(x => x.n))) * 100}%`, height: '100%', borderRadius: 99, background: 'linear-gradient(90deg, var(--o-400), var(--o-600))' } })),
          ))),
        ),
        // provider utilization
        React.createElement('div', { className: 'card', style: { padding: 26 } },
          React.createElement('h3', { style: { fontSize: 19, marginBottom: 20 } }, 'Provider utilization'),
          providers.map((p, i) =>
            React.createElement('div', { key: i, style: { marginBottom: i === providers.length - 1 ? 0 : 24 } },
              React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 12, marginBottom: 10 } },
                React.createElement(Avatar, { init: p.init, size: 38 }),
                React.createElement('span', { style: { flex: 1, fontWeight: 600, fontSize: 15 } }, p.name),
                React.createElement('span', { style: { fontSize: 13.5, color: 'var(--muted)' } }, `${p.v} visits \u00b7 ${p.pct}%`)),
              React.createElement('div', { style: { height: 8, borderRadius: 99, background: 'var(--bg-2)', overflow: 'hidden', marginLeft: 50 } },
                React.createElement('div', { style: { width: `${p.pct}%`, height: '100%', borderRadius: 99, background: 'linear-gradient(90deg, var(--o-300), var(--o-500))' } })),
            )),
        ),
      ),
    );
  }

  /* ---------- SETTINGS ---------- */
  function Toggle({ on }) {
    const [v, setV] = React.useState(!!on);
    return React.createElement('button', { onClick: () => setV(x => !x), style: {
      width: 44, height: 26, borderRadius: 99, border: 'none', cursor: 'pointer', flex: 'none',
      background: v ? 'var(--brand)' : 'var(--line-2)', position: 'relative', transition: 'background .18s' } },
      React.createElement('span', { style: { position: 'absolute', top: 3, left: v ? 21 : 3, width: 20, height: 20, borderRadius: '50%', background: '#fff', boxShadow: '0 1px 3px rgba(0,0,0,.25)', transition: 'left .18s' } }));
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
      React.createElement(Toggle, { on }));
  }
  function SCard({ title, desc, children, pad = 28 }) {
    return React.createElement('div', { className: 'card', style: { padding: pad, marginBottom: 20 } },
      title && React.createElement('h3', { style: { fontSize: 18 } }, title),
      desc && React.createElement('p', { style: { color: 'var(--muted)', fontSize: 14, marginTop: 5, marginBottom: 22 } }, desc),
      children);
  }
  function SaveBar({ onSave, busy } = {}) {
    const gated = !!D.live && !onSave;   // wired sections pass onSave; the rest are preview-only on live data
    return React.createElement('div', { style: { display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 12, marginTop: 4 } },
      gated && React.createElement('span', { style: { fontSize: 13, color: 'var(--muted)', marginRight: 'auto' } }, 'Preview \u2014 these controls aren\u2019t wired to your clinic yet.'),
      React.createElement('button', { className: 'btn btn-quiet', disabled: gated, style: gated ? { opacity: .5, cursor: 'not-allowed' } : null }, 'Cancel'),
      React.createElement('button', { className: 'btn btn-primary', disabled: gated || !!busy, onClick: onSave, style: gated ? { opacity: .5, cursor: 'not-allowed' } : null }, busy ? 'Saving\u2026' : 'Save changes'));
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
  function TenantSectionLive() {
    const t = D.tenant || {};
    const [name, setName] = React.useState(t.name || '');
    const [address, setAddress] = React.useState(t.address || '');
    const [state, setState] = React.useState(t.stateOfPractice || '');
    const [tz, setTz] = React.useState(t.timezone || 'America/Chicago');
    const { busy, save } = useTenantSave();
    return React.createElement(React.Fragment, null,
      React.createElement(SCard, { title: 'Clinic profile', desc: 'Identifies your organisation on documents and the patient-facing consent screen.' },
        React.createElement('div', { style: grid(2, 18) },
          React.createElement(SInp, { label: 'Clinic name', value: name, onChange: setName }),
          React.createElement(SInp, { label: 'State of practice', value: state, onChange: setState })),
        React.createElement('div', { style: grid(2, 0) },
          React.createElement(SInp, { label: 'Street address', value: address, onChange: setAddress }),
          React.createElement(SInp, { label: 'Timezone (IANA)', value: tz, onChange: setTz }))),
      React.createElement(SaveBar, { busy, onSave: () => save({ name, address, stateOfPractice: state, timezone: tz }) }));
  }
  function ConsentSectionLive() {
    const t = D.tenant || {};
    const [tpl, setTpl] = React.useState(t.consentTemplate || '');
    const { busy, save } = useTenantSave();
    return React.createElement(React.Fragment, null,
      React.createElement(SCard, { title: 'Consent script', desc: 'Read or shown to the patient before a recorded visit. Placeholders: {provider}, {retention_days} \u2014 the retention number always reflects the Data-retention setting below.' },
        React.createElement('textarea', { className: 'field', rows: 6, style: { resize: 'vertical', lineHeight: 1.55 }, value: tpl, onChange: e => setTpl(e.target.value), placeholder: 'Leave empty to use the standard consent copy.' })),
      React.createElement(SaveBar, { busy, onSave: () => save({ consentTemplate: tpl.trim() ? tpl : null }) }));
  }
  function RetentionSectionLive() {
    const t = D.tenant || {};
    const [audio, setAudio] = React.useState(String(t.audioRetentionDays || 30));
    const [txn, setTxn] = React.useState(String(t.transcriptRetentionDays || 365));
    const { busy, save } = useTenantSave();
    return React.createElement(React.Fragment, null,
      React.createElement(SCard, { title: 'Retention periods', desc: 'How long each artifact is kept before automatic deletion. The audio number is quoted to patients on the consent screen and must match the storage lifecycle.' },
        React.createElement('div', { style: grid(2, 0) },
          React.createElement(SSelect, { label: 'Audio recordings (days)', value: audio, options: ['7', '14', '30', '60', '90'], onChange: setAudio }),
          React.createElement(SSelect, { label: 'Transcripts (days)', value: txn, options: ['90', '180', '365', '1095', '2555'], onChange: setTxn }))),
      React.createElement(SaveBar, { busy, onSave: () => save({ audioRetentionDays: Number(audio), transcriptRetentionDays: Number(txn) }) }));
  }

  function SettingsContent({ id }) {
    if (D.live) {
      if (id === 'tenant') return React.createElement(TenantSectionLive);
      if (id === 'consent') return React.createElement(ConsentSectionLive);
      if (id === 'retention') return React.createElement(RetentionSectionLive);
    }
    if (id === 'account') return React.createElement(React.Fragment, null,
      React.createElement(SCard, { title: 'About you', desc: 'This information appears on signed notes and audit records.' },
        React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 18, marginBottom: 26 } },
          React.createElement(Avatar, { init: 'DR', size: 64 }),
          React.createElement('div', null,
            React.createElement('button', { className: 'btn btn-ghost' }, React.createElement(Icon, { name: 'user', size: 16 }), 'Upload image'),
            React.createElement('p', { style: { fontSize: 13, color: 'var(--muted)', marginTop: 8 } }, 'JPG or PNG, up to 5MB.'))),
        React.createElement('div', { style: grid(3, 18) }, React.createElement(SInp, { label: 'Title', value: 'Dr.' }), React.createElement(SInp, { label: 'First name', value: 'Amelia' }), React.createElement(SInp, { label: 'Last name', value: 'Reyes' })),
        React.createElement('div', { style: { marginBottom: 18 } }, React.createElement(SInp, { label: 'Specialty', value: 'Family Medicine' })),
        React.createElement('div', { style: grid(3, 18) }, React.createElement(SInp, { label: 'Organisation name', value: 'Brightpath Family Clinic' }), React.createElement(SInp, { label: 'Company size', value: '1\u201310' }), React.createElement(SInp, { label: 'Your role', value: 'Owner' })),
        React.createElement('div', { style: grid(2, 0) }, React.createElement(SInp, { label: 'Country', value: 'United States', locked: true }), React.createElement(SInp, { label: 'State / Region', value: 'Texas' })),
        React.createElement('a', { style: { display: 'inline-block', marginTop: 14, fontSize: 14, fontWeight: 600, color: 'var(--o-700)', cursor: 'pointer' } }, "Why can't I change this?")),
      React.createElement(SCard, { title: 'Login details', desc: 'Used to sign in to your clinic workspace.' },
        React.createElement('div', { style: grid(2, 24) },
          React.createElement(SInp, { label: 'Email', value: 'a.reyes@brightpathclinic.com' }),
          React.createElement('div', null, React.createElement('label', { className: 'label-eyebrow', style: { display: 'block', marginBottom: 7 } }, 'Password'),
            React.createElement('button', { className: 'btn btn-ghost', style: { width: '100%', justifyContent: 'space-between' } }, 'Change password', React.createElement(Icon, { name: 'chevR', size: 15, color: 'var(--muted)' })))),
        React.createElement(SaveBar)));

    if (id === 'tenant') return React.createElement(React.Fragment, null,
      React.createElement(SCard, { title: 'Clinic profile', desc: 'Identifies your organisation on documents, claims, and the patient-facing consent screen.' },
        React.createElement('div', { style: grid(2, 18) }, React.createElement(SInp, { label: 'Clinic name', value: 'Brightpath Family Clinic' }), React.createElement(SInp, { label: 'Legal entity', value: 'Brightpath Health PLLC' })),
        React.createElement('div', { style: grid(2, 18) }, React.createElement(SInp, { label: 'NPI', value: '1043219876' }), React.createElement(SInp, { label: 'Tax ID (EIN)', value: '87-2049113' })),
        React.createElement('div', { style: { marginBottom: 18 } }, React.createElement(SInp, { label: 'Street address', value: '2200 Lavaca St, Suite 140' })),
        React.createElement('div', { style: grid(3, 0) }, React.createElement(SInp, { label: 'City', value: 'Austin' }), React.createElement(SInp, { label: 'State', value: 'Texas' }), React.createElement(SSelect, { label: 'Timezone', value: 'Central (CT)', options: ['Eastern (ET)', 'Central (CT)', 'Mountain (MT)', 'Pacific (PT)'] }))),
      React.createElement(SCard, { title: 'Defaults', desc: 'Applied to new visits across the clinic.' },
        React.createElement('div', { style: grid(2, 0) }, React.createElement(SSelect, { label: 'Default note template', value: 'Standard SOAP', options: ['Standard SOAP', 'Problem-focused', 'Pediatric visit', 'Telehealth'] }), React.createElement(SSelect, { label: 'Default visit duration', value: '15 minutes', options: ['10 minutes', '15 minutes', '20 minutes', '30 minutes'] }))),
      React.createElement(SaveBar));

    if (id === 'ai') return React.createElement(React.Fragment, null,
      React.createElement(SCard, { title: 'Note generation', desc: 'How Fanoni drafts the note after a visit is recorded.', pad: '20px 28px' },
        React.createElement('div', { style: grid(2, 4) }, React.createElement(SSelect, { label: 'Default note format', value: 'Standard SOAP', options: ['Standard SOAP', 'APSO', 'Narrative', 'Problem-oriented'] }), React.createElement(SSelect, { label: 'Transcription language', value: 'English (US)', options: ['English (US)', 'English (UK)', 'Spanish', 'Auto-detect'] })),
        React.createElement(ToggleRow, { title: 'Auto-generate after recording', desc: 'Start drafting the note as soon as a recording finishes.', on: true }),
        React.createElement(ToggleRow, { title: 'Suggest ICD-10 codes', desc: 'Surface likely diagnosis codes in the structured-data panel.', on: true }),
        React.createElement(ToggleRow, { title: 'Extract structured data', desc: 'Pull vitals, medications, and history into discrete fields.', on: true, last: true })),
      React.createElement(SCard, { title: 'Confidence & redaction', pad: '20px 28px' },
        React.createElement('div', { style: { padding: '16px 0', borderBottom: '1px solid var(--line)' } },
          React.createElement('div', { style: { display: 'flex', justifyContent: 'space-between', marginBottom: 10 } },
            React.createElement('div', { style: { fontWeight: 600, fontSize: 15 } }, 'Low-confidence threshold'),
            React.createElement('span', { className: 'mono', style: { fontSize: 13, color: 'var(--o-700)', fontWeight: 600 } }, '72%')),
          React.createElement('input', { type: 'range', min: 50, max: 95, defaultValue: 72, style: { width: '100%', accentColor: 'var(--brand)' } })),
        React.createElement(ToggleRow, { title: 'Flag low-confidence sections', desc: 'Mark sections below the threshold with an amber dot for review.', on: true }),
        React.createElement(ToggleRow, { title: 'Redact PII in exports', desc: 'Strip identifiers from transcripts when exporting outside the EHR.', on: false, last: true })),
      React.createElement(SaveBar));

    if (id === 'consent') return React.createElement(React.Fragment, null,
      React.createElement(SCard, { title: 'Patient consent', desc: 'Recording requires patient awareness. Configure how consent is captured.', pad: '20px 28px' },
        React.createElement(ToggleRow, { title: 'Require verbal consent', desc: 'Prompt the provider to confirm consent before recording can start.', on: true }),
        React.createElement(ToggleRow, { title: 'Show consent banner to patient', desc: 'Display a notice on any patient-facing screen during recording.', on: true, last: true })),
      React.createElement(SCard, { title: 'Consent script', desc: 'Read or shown to the patient at the start of a recorded visit.' },
        React.createElement('textarea', { className: 'field', rows: 4, style: { resize: 'vertical', lineHeight: 1.55 }, defaultValue: 'I use an AI assistant to take notes during our visit so I can focus on you. It records our conversation, and only our care team can access it. Is that okay with you?' })),
      React.createElement(SaveBar));

    if (id === 'retention') return React.createElement(React.Fragment, null,
      React.createElement(SCard, { title: 'Retention periods', desc: 'How long each artifact is kept before automatic deletion.' },
        React.createElement('div', { style: grid(3, 0) },
          React.createElement(SSelect, { label: 'Audio recordings', value: '30 days', options: ['7 days', '30 days', '90 days', 'Until note signed'] }),
          React.createElement(SSelect, { label: 'Transcripts', value: '1 year', options: ['90 days', '1 year', '3 years', '7 years'] }),
          React.createElement(SSelect, { label: 'Signed notes', value: '7 years', options: ['3 years', '7 years', '10 years', 'Indefinite'] }))),
      React.createElement(SCard, { title: 'Automatic cleanup', pad: '20px 28px' },
        React.createElement(ToggleRow, { title: 'Auto-delete recordings after retention', desc: 'Permanently remove audio once its retention window passes.', on: true }),
        React.createElement(ToggleRow, { title: 'Purge errored visits after 7 days', desc: 'Clear recordings that failed to process and were not retried.', on: true, last: true })),
      React.createElement(SaveBar));

    if (id === 'security') return React.createElement(React.Fragment, null,
      React.createElement(SCard, { title: 'Authentication', pad: '20px 28px' },
        React.createElement(ToggleRow, { title: 'Two-factor authentication', desc: 'Require a second factor for every member at sign-in.', on: true }),
        React.createElement(ToggleRow, { title: 'Single sign-on (SSO)', desc: 'Let members sign in with your identity provider.', on: false }),
        React.createElement('div', { style: { padding: '16px 0 0' } }, React.createElement('div', { style: { maxWidth: 280 } }, React.createElement(SSelect, { label: 'Session timeout', value: '30 minutes', options: ['15 minutes', '30 minutes', '1 hour', '4 hours'] })))),
      React.createElement(SCard, { title: 'Account activity', pad: '20px 28px' },
        React.createElement(ToggleRow, { title: 'Alert on new device sign-in', desc: 'Email the owner when a member signs in from a new device.', on: true, last: true }),
        React.createElement('button', { className: 'btn btn-ghost', style: { marginTop: 16 } }, React.createElement(Icon, { name: 'download', size: 16 }), 'Export audit log')),
      React.createElement(SaveBar));

    if (id === 'ehr') return React.createElement(React.Fragment, null,
      React.createElement(SCard, { title: 'Connected EHR', desc: 'Signed notes and structured data sync to your record system.', pad: '24px 28px' },
        React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 16, padding: 18, borderRadius: 14, background: 'var(--o-50)', border: '1px solid var(--o-100)' } },
          React.createElement('div', { style: { width: 44, height: 44, borderRadius: 11, background: 'var(--surface)', border: '1px solid var(--o-100)', display: 'grid', placeItems: 'center', flex: 'none' } }, React.createElement(Icon, { name: 'users', size: 22, color: 'var(--o-600)' })),
          React.createElement('div', { style: { flex: 1 } }, React.createElement('div', { style: { fontWeight: 600, fontSize: 15.5 } }, 'athenahealth'), React.createElement('div', { style: { fontSize: 13, color: 'var(--muted)', marginTop: 2 } }, 'Connected \u00b7 last sync 4m ago')),
          React.createElement('span', { className: 'badge', style: { color: 'var(--o-700)', background: 'var(--surface)', border: '1px solid var(--o-150)' } }, React.createElement('span', { className: 'dot', style: { background: 'var(--o-600)' } }), 'Active'),
          React.createElement('button', { className: 'btn btn-ghost' }, 'Manage'))),
      React.createElement(SCard, { title: 'Sync behaviour', pad: '20px 28px' },
        React.createElement(ToggleRow, { title: 'Push signed notes', desc: 'Write the SOAP note back to the patient chart on sign.', on: true }),
        React.createElement(ToggleRow, { title: 'Push ICD-10 codes', desc: 'Attach accepted diagnosis codes to the encounter.', on: true }),
        React.createElement(ToggleRow, { title: 'Pull patient demographics', desc: 'Keep patient names, MRNs, and allergies in sync.', on: true, last: true })),
      React.createElement(SaveBar));

    if (id === 'email') return React.createElement(React.Fragment, null,
      React.createElement(SCard, { title: 'Notifications', desc: 'Decide what lands in your inbox.', pad: '20px 28px' },
        React.createElement(ToggleRow, { title: 'Daily digest', desc: 'A morning summary of unsigned notes and the day\u2019s schedule.', on: true }),
        React.createElement(ToggleRow, { title: 'Unsigned-note reminders', desc: 'Nudge at end of day if any notes are still in draft.', on: true }),
        React.createElement(ToggleRow, { title: 'New team member', desc: 'When someone joins or is invited to the clinic.', on: false }),
        React.createElement(ToggleRow, { title: 'Weekly analytics', desc: 'Documentation stats and provider utilisation each Monday.', on: true, last: true })),
      React.createElement(SCard, { title: 'Sender', desc: 'The address clinic emails are sent from.' },
        React.createElement('div', { style: { maxWidth: 360 } }, React.createElement(SInp, { label: 'From address', value: 'no-reply@brightpathclinic.com' }))),
      React.createElement(SaveBar));

    return null;
  }

  function Settings() {
    const [active, setActive] = React.useState('account');
    const groups = [
      { sec: 'PERSONAL', items: [
        { id: 'account', label: 'Account', icon: 'user' },
        { id: 'tenant', label: 'Tenant', icon: 'settings' },
        { id: 'ai', label: 'AI / Pipeline', icon: 'trending' },
        { id: 'consent', label: 'Consent', icon: 'fileText' },
        { id: 'retention', label: 'Data retention', icon: 'clock' },
        { id: 'security', label: 'Security', icon: 'shield' },
      ]},
      { sec: 'INTEGRATIONS', items: [
        { id: 'ehr', label: 'EHR integration', icon: 'users' },
        { id: 'email', label: 'Email', icon: 'bell' },
      ]},
    ];
    let current = { sec: '', label: '' };
    groups.forEach(g => g.items.forEach(it => { if (it.id === active) current = { sec: g.sec, label: it.label }; }));

    return React.createElement('div', { style: { display: 'grid', gridTemplateColumns: '230px 1fr', gap: 32 } },
      React.createElement('div', null,
        React.createElement('h1', { className: 'serif', style: { fontSize: 34, fontWeight: 600, marginBottom: 20 } }, 'Settings'),
        React.createElement('div', { style: { position: 'relative', marginBottom: 18 } },
          React.createElement(Icon, { name: 'search', size: 16, color: 'var(--faint)', style: { position: 'absolute', left: 13, top: '50%', transform: 'translateY(-50%)' } }),
          React.createElement('input', { className: 'field', placeholder: 'Search settings\u2026', style: { paddingLeft: 40, padding: '10px 12px 10px 40px', fontSize: 14 } })),
        groups.map((g, gi) => React.createElement('div', { key: gi, style: { marginBottom: 18 } },
          React.createElement('div', { className: 'label-eyebrow', style: { padding: '4px 4px 8px' } }, g.sec),
          g.items.map(it => React.createElement('button', { key: it.id, onClick: () => setActive(it.id), style: {
            display: 'flex', alignItems: 'center', gap: 11, width: '100%', textAlign: 'left', padding: '9px 12px', borderRadius: 9, border: 'none', cursor: 'pointer',
            background: active === it.id ? 'var(--o-50)' : 'transparent', color: active === it.id ? 'var(--o-700)' : 'var(--ink-2)', fontWeight: active === it.id ? 600 : 500, fontSize: 14.5 } },
            React.createElement(Icon, { name: it.icon, size: 18 }), it.label)),
        )),
      ),
      React.createElement('div', { key: active, className: 'fade-in' },
        React.createElement('div', { className: 'label-eyebrow', style: { marginBottom: 4 } }, current.sec),
        React.createElement('h2', { style: { fontSize: 28, fontWeight: 700, marginBottom: 22, letterSpacing: '-0.02em' } }, current.label),
        React.createElement(SettingsContent, { id: active }),
      ),
    );
  }

  Object.assign(window, { Team, Analytics, Settings, ToggleRow });
})();

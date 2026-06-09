/* Workspace A: Dashboard, Visits, Patients */
(function () {
  const Icon = window.Icon, Avatar = window.Avatar, StatusBadge = window.StatusBadge, Pill = window.Pill;
  const D = window.DATA;

  function PageHead({ title, sub, actions }) {
    return React.createElement('div', { style: { display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16, marginBottom: 26 } },
      React.createElement('div', null,
        React.createElement('h1', { className: 'serif', style: { fontSize: 38, fontWeight: 600, letterSpacing: '-0.02em' } }, title),
        sub && React.createElement('p', { style: { color: 'var(--muted)', marginTop: 6, fontSize: 15 } }, sub),
      ),
      actions && React.createElement('div', { style: { display: 'flex', gap: 10, flex: 'none' } }, actions),
    );
  }

  /* ---------- DASHBOARD ---------- */
  function StatCard({ icon, eyebrow, value, sub, trend, pct }) {
    return React.createElement('div', { className: 'card', style: { padding: 22, display: 'flex', flexDirection: 'column', gap: 12 } },
      React.createElement('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' } },
        React.createElement('div', { style: { width: 40, height: 40, borderRadius: 11, background: 'var(--o-50)', border: '1px solid var(--o-100)', display: 'grid', placeItems: 'center' } },
          React.createElement(Icon, { name: icon, size: 20, color: 'var(--o-600)' })),
        trend && React.createElement('span', { className: 'badge', style: { background: 'var(--o-50)', color: 'var(--o-700)', border: '1px solid var(--o-100)' } },
          React.createElement(Icon, { name: 'trending', size: 13 }), trend),
      ),
      React.createElement('div', null,
        React.createElement('div', { className: 'label-eyebrow' }, eyebrow),
        React.createElement('div', { style: { fontSize: 32, fontWeight: 700, letterSpacing: '-0.02em', marginTop: 4 } }, value),
        React.createElement('div', { style: { fontSize: 13.5, color: 'var(--muted)', marginTop: 2 } }, sub),
      ),
      pct != null && React.createElement('div', { style: { height: 6, borderRadius: 99, background: 'var(--bg-2)', overflow: 'hidden' } },
        React.createElement('div', { style: { width: `${pct}%`, height: '100%', borderRadius: 99, background: 'linear-gradient(90deg, var(--o-400), var(--o-600))' } })),
    );
  }

  function Dashboard({ go, openVisit }) {
    const role = window.useRole();
    const isReadOnly = window.isReadOnly(role);
    const miniStat = (n, l) => React.createElement('div', { style: { background: 'rgba(255,255,255,.14)', border: '1px solid rgba(255,255,255,.18)', borderRadius: 14, padding: '14px 18px', flex: 1 } },
      React.createElement('div', { style: { fontSize: 28, fontWeight: 700 } }, n),
      React.createElement('div', { style: { fontSize: 11, fontWeight: 700, letterSpacing: '.08em', color: 'rgba(255,255,255,.8)', marginTop: 2 } }, l));

    return React.createElement('div', null,
      // alert banner (hidden for read-only reviewers)
      !isReadOnly && React.createElement('div', { className: 'fade-up', style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16,
        background: 'var(--warn-bg)', border: '1px solid #f0d9b6', borderRadius: 'var(--r-lg)', padding: '16px 20px', marginBottom: 20 } },
        React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 14 } },
          React.createElement('div', { style: { width: 38, height: 38, borderRadius: 10, background: '#fff', display: 'grid', placeItems: 'center', flex: 'none' } },
            React.createElement(Icon, { name: 'alert', size: 19, color: 'var(--o-600)' })),
          React.createElement('div', { style: { fontSize: 15 } },
            React.createElement('b', { style: { color: 'var(--o-700)' } }, '2 unsigned notes'), React.createElement('span', { style: { color: 'var(--ink-2)' } }, '  \u00b7  Grace Okafor, Henry Novak')),
        ),
        React.createElement('button', { onClick: () => go('visits'), className: 'btn', style: { background: '#fff', color: 'var(--o-700)', border: '1px solid #f0d9b6' } }, 'Review now'),
      ),

      React.createElement('div', { style: { display: 'grid', gridTemplateColumns: '1.15fr 1fr', gap: 20, alignItems: 'stretch' } },
        // hero
        React.createElement('div', { className: 'fade-up', style: { background: 'var(--hero-grad)', color: '#fff', borderRadius: 'var(--r-xl)', padding: 32, position: 'relative', overflow: 'hidden', boxShadow: 'var(--sh)', animationDelay: '.04s' } },
          React.createElement('div', { style: { position: 'absolute', inset: 0, background: 'radial-gradient(600px 300px at 90% -10%, rgba(255,255,255,.14), transparent 60%)' } }),
          React.createElement('div', { style: { position: 'relative' } },
            React.createElement('div', { style: { fontSize: 12, fontWeight: 700, letterSpacing: '.1em', color: 'rgba(255,255,255,.78)' } }, 'SATURDAY, MAY 30'),
            React.createElement('h1', { className: 'serif', style: { fontSize: 46, fontWeight: 600, lineHeight: 1.05, marginTop: 12, letterSpacing: '-0.02em' } }, 'Good afternoon,', React.createElement('br'), 'Doctor.'),
            React.createElement('p', { style: { fontSize: 16, color: 'rgba(255,255,255,.88)', marginTop: 16, maxWidth: 420, lineHeight: 1.55 } }, "You have 9 visits on today's schedule. 5 signed so far — nice pace."),
            React.createElement('div', { style: { display: 'flex', gap: 12, marginTop: 26, alignItems: 'center' } },
              window.can(role, 'create') && React.createElement('button', { onClick: () => openVisit('v1'), className: 'btn', style: { background: '#fff', color: 'var(--o-700)' } }, React.createElement(Icon, { name: 'plus', size: 17 }), 'New visit'),
              React.createElement('button', { onClick: () => go('visits'), className: 'btn', style: { background: 'rgba(255,255,255,.16)', color: '#fff', border: '1px solid rgba(255,255,255,.22)' } }, isReadOnly ? 'View visits' : 'Review drafts'),
              isReadOnly && React.createElement('span', { className: 'badge', style: { background: 'rgba(255,255,255,.16)', color: '#fff', border: '1px solid rgba(255,255,255,.25)', padding: '8px 13px', fontSize: 13 } }, React.createElement(Icon, { name: 'eye', size: 15 }), 'Read-only'),
            ),
            React.createElement('div', { style: { display: 'flex', gap: 12, marginTop: 26 } }, miniStat('9', 'TODAY'), miniStat('5', 'SIGNED'), miniStat('23', 'THIS WEEK')),
          ),
        ),
        // 2x2 stats
        React.createElement('div', { className: 'fade-up', style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gridTemplateRows: '1fr 1fr', gap: 16, animationDelay: '.08s' } },
          React.createElement(StatCard, { icon: 'fileText', eyebrow: "TODAY'S VISITS", value: '9', sub: '2 remaining', pct: 78 }),
          React.createElement(StatCard, { icon: 'trending', eyebrow: 'THIS WEEK', value: '23', sub: '+12% vs last week', trend: '12%', pct: 64 }),
          React.createElement(StatCard, { icon: 'clock', eyebrow: 'AVG NOTE TIME', value: '3m 12s', sub: 'down from 4m 05s', pct: 56 }),
          React.createElement(StatCard, { icon: 'check', eyebrow: 'SIGNED TODAY', value: '5/9', sub: 'on track', pct: 56 }),
        ),
      ),

      React.createElement('div', { style: { display: 'grid', gridTemplateColumns: '1.6fr 1fr', gap: 20, marginTop: 20 } },
        // schedule
        React.createElement('div', { className: 'card fade-up', style: { padding: 24, animationDelay: '.12s' } },
          React.createElement('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 } },
            React.createElement('div', { style: { display: 'flex', alignItems: 'baseline', gap: 12 } },
              React.createElement('h3', { style: { fontSize: 19 } }, "Today's schedule"),
              React.createElement('span', { style: { fontSize: 13, color: 'var(--muted)' } }, '5 done \u00b7 4 remaining')),
            React.createElement('a', { onClick: () => go('visits'), style: { fontSize: 14, fontWeight: 600, color: 'var(--o-700)', cursor: 'pointer' } }, 'View all \u2192'),
          ),
          D.schedule.map((s, i) => {
            const p = D.byId(s.patient);
            return React.createElement('button', { key: i, onClick: () => openVisit(s.status === 'signed' ? 'v4' : 'v3'),
              style: { display: 'flex', alignItems: 'center', gap: 16, width: '100%', textAlign: 'left', padding: '14px 8px', borderRadius: 12, border: 'none', background: 'transparent', borderTop: i ? '1px solid var(--line)' : 'none', cursor: 'pointer' },
              onMouseEnter: e => e.currentTarget.style.background = 'var(--surface-2)',
              onMouseLeave: e => e.currentTarget.style.background = 'transparent' },
              React.createElement('span', { className: 'mono', style: { fontSize: 12.5, color: 'var(--muted)', width: 56, flex: 'none' } }, s.time),
              React.createElement(Avatar, { init: p.init, size: 38 }),
              React.createElement('div', { style: { flex: 1, minWidth: 0 } },
                React.createElement('div', { style: { fontWeight: 600, fontSize: 15 } }, p.name),
                React.createElement('div', { style: { fontSize: 13.5, color: 'var(--muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } }, s.reason)),
              React.createElement('span', { className: 'mono', style: { fontSize: 13, color: 'var(--faint)' } }, s.dur),
              React.createElement(StatusBadge, { status: s.status }),
              React.createElement(Icon, { name: 'chevR', size: 17, color: 'var(--faint)' }),
            );
          }),
        ),
        // recent activity
        React.createElement('div', { className: 'card fade-up', style: { padding: 24, animationDelay: '.16s' } },
          React.createElement('h3', { style: { fontSize: 19, marginBottom: 14 } }, 'Recent activity'),
          D.activity.map((a, i) => {
            const p = D.byId(a.patient);
            return React.createElement('div', { key: i, style: { display: 'flex', alignItems: 'center', gap: 13, padding: '13px 0', borderTop: i ? '1px solid var(--line)' : 'none' } },
              React.createElement('div', { style: { width: 36, height: 36, borderRadius: 10, background: 'var(--o-50)', border: '1px solid var(--o-100)', display: 'grid', placeItems: 'center', flex: 'none' } },
                React.createElement(Icon, { name: a.icon, size: 17, color: 'var(--o-600)' })),
              React.createElement('div', { style: { flex: 1, minWidth: 0 } },
                React.createElement('div', { style: { fontWeight: 600, fontSize: 14.5 } }, p.name),
                React.createElement('div', { style: { fontSize: 13, color: 'var(--muted)' } }, a.text)),
              React.createElement('span', { style: { fontSize: 12.5, color: 'var(--faint)', flex: 'none' } }, a.time),
            );
          }),
        ),
      ),
    );
  }

  /* ---------- VISITS ---------- */
  function Visits({ openVisit }) {
    const role = window.useRole();
    const fx = window.useFx();
    const [tab, setTab] = React.useState('all');
    const tabs = [
      { id: 'all', label: 'All visits', n: D.visits.length },
      { id: 'draft', label: 'Drafts', n: D.visits.filter(v => v.status === 'draft').length },
      { id: 'signed', label: 'Signed', n: D.visits.filter(v => v.status === 'signed').length },
      { id: 'error', label: 'Errors', n: D.visits.filter(v => v.status === 'error').length },
    ];
    const rows = D.visits.filter(v => tab === 'all' ? true : v.status === tab);
    const cols = '150px 1.1fr 1.6fr 1fr 90px 130px 28px';

    return React.createElement('div', null,
      React.createElement(PageHead, { title: 'Visits', sub: '10 visits \u00b7 2 awaiting signature',
        actions: [
          window.isReadOnly(role) && React.createElement('span', { key: 'r', style: { alignSelf: 'center' } }, React.createElement(window.ReadOnlyPill)),
          React.createElement('button', { key: 'e', className: 'btn btn-ghost' }, React.createElement(Icon, { name: 'download', size: 16 }), 'Export'),
          window.can(role, 'create') && React.createElement('button', { key: 'n', onClick: () => fx.startRecording(), className: 'btn btn-primary' }, React.createElement(Icon, { name: 'plus', size: 17 }), 'New visit'),
        ] }),
      React.createElement('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16, flexWrap: 'wrap', gap: 12 } },
        React.createElement('div', { style: { display: 'flex', gap: 6, background: 'var(--bg-2)', padding: 5, borderRadius: 12 } },
          tabs.map(t => React.createElement('button', { key: t.id, onClick: () => setTab(t.id), style: {
            display: 'flex', alignItems: 'center', gap: 8, padding: '8px 14px', borderRadius: 8, border: 'none', cursor: 'pointer',
            background: tab === t.id ? 'var(--surface)' : 'transparent', color: tab === t.id ? 'var(--o-700)' : 'var(--ink-2)',
            fontWeight: 600, fontSize: 14, boxShadow: tab === t.id ? 'var(--sh-sm)' : 'none' } },
            t.label, React.createElement('span', { style: { fontSize: 11, fontWeight: 700, minWidth: 18, height: 18, padding: '0 5px', borderRadius: 99, background: tab === t.id ? 'var(--o-100)' : 'var(--line-2)', color: tab === t.id ? 'var(--o-700)' : 'var(--muted)', display: 'grid', placeItems: 'center' } }, t.n))),
        ),
        React.createElement('div', { style: { display: 'flex', gap: 10 } },
          React.createElement('button', { className: 'btn btn-ghost', style: { fontWeight: 500, color: 'var(--ink-2)' } }, React.createElement(Icon, { name: 'calendar', size: 16, color: 'var(--muted)' }), 'Last 7 days'),
          React.createElement('button', { className: 'btn btn-ghost', style: { fontWeight: 500, color: 'var(--ink-2)' } }, 'All providers', React.createElement(Icon, { name: 'chevD', size: 15, color: 'var(--muted)' })),
        ),
      ),
      React.createElement('div', { className: 'card', style: { overflow: 'hidden' } },
        React.createElement('div', { style: { display: 'grid', gridTemplateColumns: cols, gap: 16, padding: '14px 22px', borderBottom: '1px solid var(--line)' } },
          ['DATE & TIME', 'PATIENT', 'REASON', 'PROVIDER', 'DURATION', 'STATUS', ''].map((h, i) =>
            React.createElement('div', { key: i, className: 'label-eyebrow' }, h))),
        rows.map((v, i) => {
          const p = D.byId(v.patient);
          return React.createElement('button', { key: v.id, onClick: () => v.status === 'error' ? fx.toast('Retrying transcription', { body: `${p.name}'s recording is being re-processed.`, tone: 'warn' }) : openVisit(v.id), style: {
            display: 'grid', gridTemplateColumns: cols, gap: 16, alignItems: 'center', padding: '16px 22px', width: '100%', textAlign: 'left',
            border: 'none', borderTop: i ? '1px solid var(--line)' : 'none', background: 'transparent', cursor: 'pointer' },
            onMouseEnter: e => e.currentTarget.style.background = 'var(--surface-2)',
            onMouseLeave: e => e.currentTarget.style.background = 'transparent' },
            React.createElement('div', null,
              React.createElement('div', { style: { fontWeight: 600, fontSize: 14 } }, v.date),
              React.createElement('div', { className: 'mono', style: { fontSize: 12.5, color: 'var(--muted)', marginTop: 2 } }, v.time)),
            React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 11, minWidth: 0 } },
              React.createElement(Avatar, { init: p.init, size: 34 }),
              React.createElement('span', { style: { fontWeight: 600, fontSize: 14.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } }, p.name)),
            React.createElement('div', { style: { fontSize: 14, color: 'var(--ink-2)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } }, v.reason),
            React.createElement('div', { style: { fontSize: 13.5, color: 'var(--muted)' } }, v.provider),
            React.createElement('div', { className: 'mono', style: { fontSize: 13, color: v.duration === '—' ? 'var(--faint)' : 'var(--ink-2)' } }, v.duration),
            React.createElement('div', { style: { justifySelf: 'start' } }, React.createElement(StatusBadge, { status: v.status })),
            React.createElement(Icon, { name: 'chevR', size: 16, color: 'var(--faint)' }),
          );
        }),
      ),
    );
  }

  /* ---------- PATIENTS ---------- */
  function Patients({ go }) {
    const role = window.useRole();
    const fx = window.useFx();
    const [q, setQ] = React.useState('');
    const cols = '1.3fr 1.6fr 1.1fr 150px 28px';
    const list = D.patients.filter(p => !q.trim() || (p.name + ' ' + p.mrn + ' ' + p.dob).toLowerCase().includes(q.toLowerCase()));
    return React.createElement('div', null,
      React.createElement(PageHead, { title: 'Patients', sub: `${D.patients.length} patients in your clinic`,
        actions: [
          window.isReadOnly(role) && React.createElement('span', { key: 'r', style: { alignSelf: 'center' } }, React.createElement(window.ReadOnlyPill)),
          window.can(role, 'editPatients') && React.createElement('button', { key: 'a', className: 'btn btn-primary' }, React.createElement(Icon, { name: 'plus', size: 17 }), 'Add patient'),
        ] }),
      React.createElement('div', { style: { display: 'flex', gap: 12, marginBottom: 16 } },
        React.createElement('div', { style: { flex: 1, position: 'relative' } },
          React.createElement(Icon, { name: 'search', size: 17, color: 'var(--faint)', style: { position: 'absolute', left: 15, top: '50%', transform: 'translateY(-50%)' } }),
          React.createElement('input', { className: 'field', value: q, onChange: e => setQ(e.target.value), placeholder: 'Search by name, date of birth, or MRN\u2026', style: { paddingLeft: 44 } })),
        React.createElement('button', { className: 'btn btn-ghost', style: { fontWeight: 500, color: 'var(--ink-2)' } }, 'All providers', React.createElement(Icon, { name: 'chevD', size: 15, color: 'var(--muted)' })),
        React.createElement('button', { className: 'btn btn-ghost', style: { fontWeight: 500, color: 'var(--ink-2)' } }, 'Recent first', React.createElement(Icon, { name: 'chevD', size: 15, color: 'var(--muted)' })),
      ),
      React.createElement('div', { className: 'card', style: { overflow: 'hidden' } },
        React.createElement('div', { style: { display: 'grid', gridTemplateColumns: cols, gap: 16, padding: '14px 22px', borderBottom: '1px solid var(--line)' } },
          ['PATIENT', 'ACTIVE CONDITIONS', 'ALLERGIES', 'LAST VISIT', ''].map((h, i) => React.createElement('div', { key: i, className: 'label-eyebrow' }, h))),
        list.length === 0
          ? React.createElement('div', { style: { padding: 40, textAlign: 'center', color: 'var(--muted)' } }, 'No patients match your search.')
          : list.map((p, i) => React.createElement('button', { key: p.id, onClick: () => fx.openPatient(p.id), style: {
          display: 'grid', gridTemplateColumns: cols, gap: 16, alignItems: 'center', padding: '16px 22px', width: '100%', textAlign: 'left',
          border: 'none', borderTop: i ? '1px solid var(--line)' : 'none', background: 'transparent', cursor: 'pointer' },
          onMouseEnter: e => e.currentTarget.style.background = 'var(--surface-2)',
          onMouseLeave: e => e.currentTarget.style.background = 'transparent' },
          React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 12 } },
            React.createElement(Avatar, { init: p.init, size: 40 }),
            React.createElement('div', null,
              React.createElement('div', { style: { fontWeight: 600, fontSize: 14.5 } }, p.name),
              React.createElement('div', { className: 'mono', style: { fontSize: 12, color: 'var(--muted)', marginTop: 2 } }, `${p.sex} \u00b7 ${p.age}y \u00b7 MRN ${p.mrn}`))),
          React.createElement('div', { style: { display: 'flex', gap: 6, flexWrap: 'wrap' } },
            p.conditions.length === 0 ? React.createElement('span', { style: { color: 'var(--faint)' } }, '\u2014')
              : [...p.conditions.slice(0, 2).map((c, j) => React.createElement(Pill, { key: j }, c)),
                 p.conditions.length > 2 && React.createElement('span', { key: 'm', style: { fontSize: 12.5, color: 'var(--muted)', alignSelf: 'center' } }, `+${p.conditions.length - 2} more`)]),
          React.createElement('div', { style: { display: 'flex', gap: 6, flexWrap: 'wrap' } },
            p.allergies.length === 0 ? React.createElement(Pill, null, 'NKDA')
              : p.allergies.map((a, j) => React.createElement(Pill, { key: j, tone: 'warnDot' }, a))),
          React.createElement('div', { style: { fontSize: 13.5, color: p.lastVisit === 'Never' ? 'var(--faint)' : 'var(--ink-2)' } }, p.lastVisit),
          React.createElement(Icon, { name: 'chevR', size: 16, color: 'var(--faint)' }),
        )),
      ),
    );
  }

  Object.assign(window, { Dashboard, Visits, Patients, PageHead });
})();

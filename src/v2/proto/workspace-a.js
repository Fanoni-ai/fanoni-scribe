/* Workspace A: Dashboard, Visits, Patients */
(function () {
  const Icon = window.Icon, Avatar = window.Avatar, StatusBadge = window.StatusBadge, Pill = window.Pill;
  const D = window.DATA;

  /* Match the CSS 820px breakpoint in JS so Patients can render a real mobile
   * card layout instead of a squashed table (the global rule collapses every
   * inline grid to one column below 820px, which makes table rows unreadable). */
  function useIsMobile() {
    const query = '(max-width: 820px)';
    const get = () => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(query).matches : false);
    const [mobile, setMobile] = React.useState(get);
    React.useEffect(() => {
      if (typeof window === 'undefined' || !window.matchMedia) return undefined;
      const mq = window.matchMedia(query);
      const onChange = () => setMobile(mq.matches);
      onChange();
      if (mq.addEventListener) { mq.addEventListener('change', onChange); return () => mq.removeEventListener('change', onChange); }
      mq.addListener(onChange); return () => mq.removeListener(onChange);
    }, []);
    return mobile;
  }

  function PageHead({ title, sub, actions }) {
    return React.createElement('div', { style: { display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16, marginBottom: 26 } },
      React.createElement('div', null,
        React.createElement('h1', { style: { fontSize: 30, fontWeight: 700, letterSpacing: '-0.02em' } }, title),
        sub && React.createElement('p', { style: { color: 'var(--muted)', marginTop: 6, fontSize: 15 } }, sub),
      ),
      actions && React.createElement('div', { style: { display: 'flex', gap: 10, flex: 'none' } }, actions),
    );
  }

  /* ---------- DASHBOARD ---------- */
  function StatCard({ icon, eyebrow, value, sub, trend, pct }) {
    return React.createElement('div', { className: 'card', style: { padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: 12 } },
      React.createElement('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' } },
        React.createElement('div', { style: { width: 40, height: 40, borderRadius: 11, background: '#ebf3fc', display: 'grid', placeItems: 'center' } },
          React.createElement(Icon, { name: icon, size: 20, color: 'var(--o-600)' })),
        trend && React.createElement('span', { className: 'badge', style: { background: 'var(--ok-bg)', color: 'var(--ok)', border: '1px solid var(--ok-line)' } },
          React.createElement(Icon, { name: 'trending', size: 13 }), trend),
      ),
      React.createElement('div', null,
        React.createElement('div', { className: 'label-eyebrow' }, eyebrow),
        React.createElement('div', { style: { fontSize: 30, fontWeight: 700, letterSpacing: '-0.02em', marginTop: 4 } }, value),
        React.createElement('div', { style: { fontSize: 13.5, color: 'var(--muted)', marginTop: 2 } }, sub),
      ),
      pct != null && React.createElement('div', { style: { height: 6, borderRadius: 99, background: 'var(--bg-2)', overflow: 'hidden' } },
        React.createElement('div', { style: { width: `${pct}%`, height: '100%', borderRadius: 99, background: 'linear-gradient(90deg, var(--o-400), var(--o-600))' } })),
    );
  }

  function Dashboard({ go, openVisit }) {
    const role = window.useRole();
    const isReadOnly = window.isReadOnly(role);
    const fx = window.useFx();
    const miniStat = (n, l) => React.createElement('div', { style: { background: '#2c72ad', borderRadius: 12, padding: '12px 16px', flex: 1 } },
      React.createElement('div', { style: { fontSize: 26, fontWeight: 700 } }, n),
      React.createElement('div', { style: { fontSize: 10.5, fontWeight: 700, letterSpacing: '.06em', color: '#bbd7f0', marginTop: 2 } }, l));

    /* live wiring (W1): the design's hardcoded demo numbers become computed
     * values when the live adapter has populated DATA. Markup unchanged. */
    const live = !!D.live;
    const all = D.visits || [];
    const startOf = (v) => (v._live ? new Date(v._live.startedAt).getTime() : 0);
    const today0 = new Date(); today0.setHours(0, 0, 0, 0);
    const week0 = new Date(today0); week0.setDate(week0.getDate() - 7);
    const todays = all.filter(v => startOf(v) >= today0.getTime());
    const drafts = all.filter(v => v.status === 'draft');
    const signedToday = todays.filter(v => v.status === 'signed');
    const signedWeek = all.filter(v => v.status === 'signed' && startOf(v) >= week0.getTime());
    const durs = live ? all.map(v => (v._live && v._live.durationSec) || 0).filter(Boolean) : [];
    const avgSec = durs.length ? Math.round(durs.reduce((a, b) => a + b, 0) / durs.length) : 0;
    const N = live ? {
      today: todays.length, signed: signedToday.length, week: signedWeek.length,
      remaining: Math.max(0, todays.length - signedToday.length),
      avg: avgSec ? `${Math.floor(avgSec / 60)}m ${String(avgSec % 60).padStart(2, '0')}s` : '—',
      avgSub: 'across all visits',
      dateLabel: new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }).toUpperCase(),
      pctSigned: todays.length ? Math.round((signedToday.length / todays.length) * 100) : 0,
    } : {
      today: 9, signed: 5, week: 23, remaining: 2, avg: '3m 12s', avgSub: 'down from 4m 05s',
      dateLabel: 'SATURDAY, MAY 30', pctSigned: 56,
    };
    const greet = (h => h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening')(new Date().getHours());
    const meName = D.me && D.me.name ? `${D.me.name.split(' ')[0]}.` : 'Doctor.';
    const draftNames = drafts.slice(0, 2).map(d => { const p = D.byId(d.patient); return p ? p.name : ''; }).filter(Boolean).join(', ')
      + (drafts.length > 2 ? ` and ${drafts.length - 2} more` : '');

    return React.createElement('div', null,
      // alert banner (hidden for read-only reviewers / when no drafts)
      !isReadOnly && drafts.length > 0 && React.createElement('div', { className: 'fade-up', style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16,
        background: 'var(--warn-bg)', border: '1px solid #f0d9b6', borderRadius: 'var(--r-lg)', padding: '16px 20px', marginBottom: 20 } },
        React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 14 } },
          React.createElement('div', { style: { width: 38, height: 38, borderRadius: 10, background: '#fff', display: 'grid', placeItems: 'center', flex: 'none' } },
            React.createElement(Icon, { name: 'alert', size: 19, color: 'var(--o-600)' })),
          React.createElement('div', { style: { fontSize: 15 } },
            React.createElement('b', { style: { color: 'var(--o-700)' } }, `${drafts.length} unsigned ${drafts.length === 1 ? 'note' : 'notes'}`), React.createElement('span', { style: { color: 'var(--ink-2)' } }, `  \u00b7  ${draftNames}`)),
        ),
        React.createElement('button', { onClick: () => go('/visits?tab=draft'), className: 'btn', style: { background: '#fff', color: 'var(--o-700)', border: '1px solid #f0d9b6' } }, 'Review now'),
      ),

      React.createElement('div', { style: { display: 'grid', gridTemplateColumns: '1.15fr 1fr', gap: 20, alignItems: 'stretch' } },
        // hero
        React.createElement('div', { className: 'fade-up', style: { background: 'var(--hero-grad)', color: '#fff', borderRadius: 'var(--r-lg)', padding: 32, position: 'relative', overflow: 'hidden', boxShadow: 'var(--sh)', animationDelay: '.04s' } },
          React.createElement('div', { style: { position: 'absolute', inset: 0, background: 'radial-gradient(600px 300px at 90% -10%, rgba(255,255,255,.14), transparent 60%)' } }),
          React.createElement('div', { style: { position: 'relative' } },
            React.createElement('div', { style: { fontSize: 12, fontWeight: 700, letterSpacing: '.1em', color: 'rgba(255,255,255,.78)' } }, N.dateLabel),
            React.createElement('h1', { className: 'serif', style: { fontSize: 38, fontWeight: 700, lineHeight: 1.05, marginTop: 12, letterSpacing: '-0.02em' } }, `${greet},`, React.createElement('br'), meName),
            React.createElement('p', { style: { fontSize: 16, color: 'rgba(255,255,255,.88)', marginTop: 16, maxWidth: 420, lineHeight: 1.55 } },
              N.today === 0
                ? 'No visits on today’s schedule yet — start one from a patient chart.'
                : `You have ${N.today} ${N.today === 1 ? 'visit' : 'visits'} on today's schedule. ${N.signed} signed so far${N.pctSigned >= 50 ? ' — nice pace.' : '.'}`),
            React.createElement('div', { style: { display: 'flex', gap: 12, marginTop: 26, alignItems: 'center' } },
              window.can(role, 'create') && React.createElement('button', { onClick: () => fx.startRecording(), className: 'btn', style: { background: '#fff', color: 'var(--o-700)' } }, React.createElement(Icon, { name: 'plus', size: 17 }), 'New visit'),
              React.createElement('button', { onClick: () => go(isReadOnly ? 'visits' : '/visits?tab=draft'), className: 'btn', style: { background: 'rgba(255,255,255,.16)', color: '#fff', border: '1px solid rgba(255,255,255,.22)' } }, isReadOnly ? 'View visits' : 'Review drafts'),
              isReadOnly && React.createElement('span', { className: 'badge', style: { background: 'rgba(255,255,255,.16)', color: '#fff', border: '1px solid rgba(255,255,255,.25)', padding: '8px 13px', fontSize: 13 } }, React.createElement(Icon, { name: 'eye', size: 15 }), 'Read-only'),
            ),
            React.createElement('div', { style: { display: 'flex', gap: 12, marginTop: 26 } }, miniStat(String(N.today), 'TODAY'), miniStat(String(N.signed), 'SIGNED'), miniStat(String(N.week), 'THIS WEEK')),
          ),
        ),
        // 2x2 stats
        React.createElement('div', { className: 'fade-up', style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gridTemplateRows: '1fr 1fr', gap: 16, animationDelay: '.08s' } },
          React.createElement(StatCard, { icon: 'fileText', eyebrow: "TODAY'S VISITS", value: String(N.today), sub: `${N.remaining} remaining`, pct: N.pctSigned }),
          React.createElement(StatCard, { icon: 'trending', eyebrow: 'THIS WEEK', value: String(N.week), sub: 'signed this week', pct: Math.min(100, N.week * 10) }),
          React.createElement(StatCard, { icon: 'clock', eyebrow: 'AVG NOTE TIME', value: N.avg, sub: N.avgSub, pct: 56 }),
          React.createElement(StatCard, { icon: 'check', eyebrow: 'SIGNED TODAY', value: `${N.signed}/${N.today}`, sub: drafts.length ? `${drafts.length} draft${drafts.length === 1 ? '' : 's'} open` : 'on track', pct: N.pctSigned }),
        ),
      ),

      React.createElement('div', { style: { display: 'grid', gridTemplateColumns: '1.6fr 1fr', gap: 20, marginTop: 20 } },
        // schedule
        React.createElement('div', { className: 'card fade-up', style: { padding: 24, animationDelay: '.12s' } },
          React.createElement('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 } },
            React.createElement('div', { style: { display: 'flex', alignItems: 'baseline', gap: 12 } },
              React.createElement('h3', { style: { fontSize: 19 } }, "Today's schedule"),
              React.createElement('span', { style: { fontSize: 13, color: 'var(--muted)' } }, `${N.signed} done \u00b7 ${N.remaining} remaining`)),
            React.createElement('a', { onClick: () => go('visits'), style: { fontSize: 14, fontWeight: 600, color: 'var(--o-700)', cursor: 'pointer' } }, 'View all \u2192'),
          ),
          D.schedule.map((s, i) => {
            const p = D.byId(s.patient);
            if (!p) return null;
            /* B1: never fall back to mock visit ids on live data — the
             * demo fallback only applies to the sample dataset. */
            return React.createElement('button', { key: i, onClick: () => {
              const vid = s.visitId || (!D.live && (s.status === 'signed' ? 'v4' : 'v3')) || null;
              if (vid) openVisit(vid);
            },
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
            if (!p) return null;
            return React.createElement('div', { key: i, style: { display: 'flex', alignItems: 'center', gap: 13, padding: '13px 0', borderTop: i ? '1px solid var(--line)' : 'none' } },
              React.createElement(Avatar, { init: p.init, size: 34 }),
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
  function Visits({ openVisit, initialTab }) {
    const role = window.useRole();
    const fx = window.useFx();
    const TAB_IDS = ['all', 'draft', 'signed', 'error'];
    const [tab, setTab] = React.useState(TAB_IDS.includes(initialTab) ? initialTab : 'all');
    /* deep-link support (#108/#112): dashboard "Review drafts" / "Review now"
     * navigate to /visits?tab=draft — sync the active tab when that changes. */
    React.useEffect(() => { if (TAB_IDS.includes(initialTab)) setTab(initialTab); }, [initialTab]);
    // provider filter (#110): a real dropdown over the distinct providers
    const [prov, setProv] = React.useState('all');
    const [provOpen, setProvOpen] = React.useState(false);
    const providers = Array.from(new Set(D.visits.map(v => v.provider).filter(x => x && x !== '—')));
    const tabs = [
      { id: 'all', label: 'All visits', n: D.visits.length },
      { id: 'draft', label: 'Drafts', n: D.visits.filter(v => v.status === 'draft').length },
      { id: 'signed', label: 'Signed', n: D.visits.filter(v => v.status === 'signed').length },
      { id: 'error', label: 'Errors', n: D.visits.filter(v => v.status === 'error').length },
    ];
    const rows = D.visits.filter(v => (tab === 'all' || v.status === tab) && (prov === 'all' || v.provider === prov));
    const cols = '150px 240px 300px 160px 110px 120px 28px';

    return React.createElement('div', null,
      React.createElement(PageHead, { title: 'Visits', sub: `${D.visits.length} visits \u00b7 ${D.visits.filter(v => v.status === 'draft').length} awaiting signature`,
        actions: [
          window.isReadOnly(role) && React.createElement('span', { key: 'r', style: { alignSelf: 'center' } }, React.createElement(window.ReadOnlyPill)),
          React.createElement('button', { key: 'e', className: 'btn btn-ghost' }, React.createElement(Icon, { name: 'download', size: 16 }), 'Export'),
          window.can(role, 'create') && React.createElement('button', { key: 'n', onClick: () => fx.startRecording(), className: 'btn btn-primary' }, React.createElement(Icon, { name: 'plus', size: 17 }), 'New visit'),
        ] }),
      React.createElement('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20, flexWrap: 'wrap', gap: 12 } },
        React.createElement('div', { style: { display: 'flex', gap: 6, background: 'var(--bg-2)', padding: 5, borderRadius: 12 } },
          tabs.map(t => React.createElement('button', { key: t.id, onClick: () => setTab(t.id), style: {
            display: 'flex', alignItems: 'center', gap: 8, padding: '8px 14px', borderRadius: 8, border: 'none', cursor: 'pointer',
            background: tab === t.id ? 'var(--surface)' : 'transparent', color: tab === t.id ? 'var(--o-700)' : 'var(--ink-2)',
            fontWeight: 600, fontSize: 14, boxShadow: tab === t.id ? 'var(--sh-sm)' : 'none' } },
            t.label, React.createElement('span', { style: { fontSize: 11, fontWeight: 700, minWidth: 18, height: 18, padding: '0 5px', borderRadius: 99, background: tab === t.id ? 'var(--o-100)' : 'var(--line-2)', color: tab === t.id ? 'var(--o-700)' : 'var(--muted)', display: 'grid', placeItems: 'center' } }, t.n))),
        ),
        React.createElement('div', { style: { display: 'flex', gap: 10 } },
          React.createElement('button', { className: 'btn btn-ghost', style: { fontWeight: 500, color: 'var(--ink-2)' } }, React.createElement(Icon, { name: 'calendar', size: 16, color: 'var(--muted)' }), 'Last 7 days'),
          React.createElement('div', { style: { position: 'relative' } },
            React.createElement('button', { className: 'btn btn-ghost', style: { fontWeight: 500, color: 'var(--ink-2)' }, onClick: () => setProvOpen(o => !o) },
              prov === 'all' ? 'All providers' : prov, React.createElement(Icon, { name: 'chevD', size: 15, color: 'var(--muted)' })),
            provOpen && React.createElement('div', { className: 'card', style: { position: 'absolute', top: 'calc(100% + 6px)', right: 0, zIndex: 30, minWidth: 200, padding: 6, boxShadow: 'var(--sh-lg)' } },
              ['all'].concat(providers).map(pv => React.createElement('button', { key: pv, onClick: () => { setProv(pv); setProvOpen(false); }, style: {
                display: 'block', width: '100%', textAlign: 'left', padding: '9px 12px', borderRadius: 8, border: 'none',
                background: prov === pv ? 'var(--surface-2)' : 'transparent', cursor: 'pointer', fontSize: 14, color: 'var(--ink-2)', fontWeight: prov === pv ? 600 : 500 } },
                pv === 'all' ? 'All providers' : pv))),
          ),
        ),
      ),
      React.createElement('div', { className: 'card', style: { overflow: 'hidden' } },
        React.createElement('div', { style: { display: 'grid', gridTemplateColumns: cols, gap: 16, padding: '13px 22px', borderBottom: '1px solid var(--line)' } },
          ['DATE & TIME', 'PATIENT', 'REASON', 'PROVIDER', 'DURATION', 'STATUS', ''].map((h, i) =>
            React.createElement('div', { key: i, className: 'label-eyebrow' }, h))),
        rows.map((v, i) => {
          const p = D.byId(v.patient);
          if (!p) return null;
          return React.createElement('button', { key: v.id, onClick: () => v.status === 'error' ? fx.toast('Retrying transcription', { body: `${p.name}'s recording is being re-processed.`, tone: 'warn' }) : openVisit(v.id), style: {
            display: 'grid', gridTemplateColumns: cols, gap: 16, alignItems: 'center', padding: '19px 22px', width: '100%', textAlign: 'left',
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
    const mobile = useIsMobile();
    const [q, setQ] = React.useState('');
    const [adding, setAdding] = React.useState(false);
    const [recentFirst, setRecentFirst] = React.useState(true);
    const cols = '1.3fr 1.6fr 1.1fr 150px 28px';
    const filtered = D.patients.filter(p => !q.trim() || (p.name + ' ' + p.mrn + ' ' + p.dob).toLowerCase().includes(q.toLowerCase()));
    // recency = the patient's most recent visit timestamp (from D.visits._live)
    const lastVisitTs = {};
    for (const v of D.visits) {
      const ts = v._live && v._live.startedAt ? new Date(v._live.startedAt).getTime() : 0;
      if (ts > (lastVisitTs[v.patient] || 0)) lastVisitTs[v.patient] = ts;
    }
    const list = filtered.slice().sort((a, b) => {
      const d = (lastVisitTs[b.id] || 0) - (lastVisitTs[a.id] || 0);
      return recentFirst ? d : -d;
    });
    // #46 — quick add. A full intake modal is future work; this captures the
    // two required fields (name + MRN) and creates a real patient.
    const addPatient = async () => {
      if (!D.live) { fx.toast('Preview mode', { body: 'Sign in to a live clinic to add patients.', tone: 'info' }); return; }
      const name = window.prompt('Patient full name'); if (!name || !name.trim()) return;
      const mrn = window.prompt('Medical record number (MRN)'); if (!mrn || !mrn.trim()) return;
      setAdding(true);
      try {
        const p = await window.fanoniPatients.create({ name: name.trim(), mrn: mrn.trim() });
        if (window.fanoniReload) await window.fanoniReload();
        fx.toast('Patient added', { body: name.trim(), tone: 'success' });
        if (p && p.id && fx.openPatient) fx.openPatient(p.id);
      } catch (e) {
        fx.toast('Could not add patient', { body: (e && e.message) || '', tone: 'error' });
      } finally { setAdding(false); }
    };
    return React.createElement('div', null,
      React.createElement(PageHead, { title: 'Patients', sub: `${D.patients.length} patients in your clinic`,
        actions: [
          window.isReadOnly(role) && React.createElement('span', { key: 'r', style: { alignSelf: 'center' } }, React.createElement(window.ReadOnlyPill)),
          window.can(role, 'editPatients') && React.createElement('button', { key: 'a', onClick: addPatient, disabled: adding, className: 'btn btn-primary' }, React.createElement(Icon, { name: 'plus', size: 17 }), adding ? 'Adding…' : 'Add patient'),
        ] }),
      React.createElement('div', { style: { display: 'flex', gap: 12, marginBottom: 20 } },
        React.createElement('div', { style: { flex: 1, position: 'relative' } },
          React.createElement(Icon, { name: 'search', size: 17, color: 'var(--faint)', style: { position: 'absolute', left: 15, top: '50%', transform: 'translateY(-50%)' } }),
          React.createElement('input', { className: 'field', value: q, onChange: e => setQ(e.target.value), placeholder: 'Search by name, date of birth, or MRN\u2026', style: { paddingLeft: 44 } })),
        React.createElement('button', { className: 'btn btn-ghost', style: { fontWeight: 500, color: 'var(--ink-2)' } }, 'All providers', React.createElement(Icon, { name: 'chevD', size: 15, color: 'var(--muted)' })),
        // sort toggle (#111): newest-visit-first vs oldest-first
        React.createElement('button', { className: 'btn btn-ghost', style: { fontWeight: 500, color: 'var(--ink-2)' }, onClick: () => setRecentFirst(v => !v) }, recentFirst ? 'Recent first' : 'Oldest first', React.createElement(Icon, { name: 'chevD', size: 15, color: 'var(--muted)' })),
      ),
      // Mobile (<=820px): real card layout \u2014 avatar + name + "sex \u00b7 age \u00b7 MRN" +
      // chevron, then a wrapped pill row of conditions + allergies. The desktop
      // table collapses to one unreadable column below 820px, so we branch here.
      mobile
        ? (list.length === 0
            ? React.createElement('div', { className: 'card', style: { padding: 40, textAlign: 'center', color: 'var(--muted)' } }, 'No patients match your search.')
            : React.createElement('div', { style: { display: 'flex', flexDirection: 'column', gap: 14 } },
                list.map((p) => React.createElement('button', { key: p.id, onClick: () => fx.openPatient(p.id), className: 'card', style: {
                  display: 'flex', flexDirection: 'column', gap: 9, alignItems: 'stretch', padding: 14, width: '100%', textAlign: 'left', cursor: 'pointer' },
                  onMouseEnter: e => e.currentTarget.style.background = 'var(--surface-2)',
                  onMouseLeave: e => e.currentTarget.style.background = 'var(--surface)' },
                  React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 11 } },
                    React.createElement(Avatar, { init: p.init, size: 40 }),
                    React.createElement('div', { style: { flex: 1, minWidth: 0 } },
                      React.createElement('div', { style: { fontWeight: 600, fontSize: 15 } }, p.name),
                      React.createElement('div', { className: 'mono', style: { fontSize: 12, color: 'var(--faint)', marginTop: 2 } }, `${p.sex} \u00b7 ${p.age}y \u00b7 MRN ${p.mrn}`)),
                    React.createElement(Icon, { name: 'chevR', size: 16, color: 'var(--faint)' })),
                  React.createElement('div', { style: { display: 'flex', gap: 6, flexWrap: 'wrap' } },
                    [...p.conditions.map((c, j) => React.createElement(Pill, { key: `c${j}` }, c)),
                     ...(p.allergies.length === 0 ? [React.createElement(Pill, { key: 'nkda' }, 'NKDA')]
                       : p.allergies.map((a, j) => React.createElement(Pill, { key: `a${j}`, tone: 'warnDot' }, a)))]))))
          )
        : React.createElement('div', { className: 'card', style: { overflow: 'hidden' } },
        React.createElement('div', { style: { display: 'grid', gridTemplateColumns: cols, gap: 16, padding: '14px 22px', borderBottom: '1px solid var(--line)' } },
          ['PATIENT', 'ACTIVE CONDITIONS', 'ALLERGIES', 'LAST VISIT', ''].map((h, i) => React.createElement('div', { key: i, className: 'label-eyebrow' }, h))),
        list.length === 0
          ? React.createElement('div', { style: { padding: 40, textAlign: 'center', color: 'var(--muted)' } }, 'No patients match your search.')
          : list.map((p, i) => React.createElement('button', { key: p.id, onClick: () => fx.openPatient(p.id), style: {
          display: 'grid', gridTemplateColumns: cols, gap: 16, alignItems: 'center', padding: '15px 22px', width: '100%', textAlign: 'left',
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

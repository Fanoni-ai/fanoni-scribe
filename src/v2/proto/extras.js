/* Audit log + My Forms */
(function () {
  const Icon = window.Icon, Avatar = window.Avatar, PageHead = window.PageHead, Pill = window.Pill;

  /* Match the CSS 820px breakpoint in JS so we can render a mobile card layout
   * instead of a squashed table (the global rule collapses every inline grid to
   * one column below 820px, which makes table rows unreadable). */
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

  const ACTIONS = {
    sign: { label: 'Signed note', icon: 'check', tone: 'brand' },
    view: { label: 'Viewed record', icon: 'eye', tone: 'plain' },
    export: { label: 'Exported data', icon: 'download', tone: 'warn' },
    edit: { label: 'Edited note', icon: 'edit', tone: 'plain' },
    invite: { label: 'Invited member', icon: 'users', tone: 'brand' },
    login: { label: 'Signed in', icon: 'logout', tone: 'plain' },
    role: { label: 'Changed role', icon: 'shield', tone: 'brand' },
  };
  const EVENTS = [
    { ts: 'May 30, 2026 · 11:42 AM', who: 'Dr. Amelia Reyes', init: 'DR', act: 'sign', target: 'Sofia Ramirez — Visit note', ip: '24.18.x.x' },
    { ts: 'May 30, 2026 · 11:20 AM', who: 'Dr. Jordan Pike', init: 'DP', act: 'view', target: 'Henry Novak — Chart', ip: '24.18.x.x' },
    { ts: 'May 30, 2026 · 10:58 AM', who: 'Priya Nair', init: 'PN', act: 'export', target: 'Analytics — Last 30 days (CSV)', ip: '99.42.x.x' },
    { ts: 'May 30, 2026 · 10:41 AM', who: 'Dr. Amelia Reyes', init: 'DR', act: 'edit', target: 'Grace Okafor — Draft note', ip: '24.18.x.x' },
    { ts: 'May 29, 2026 · 4:15 PM', who: 'Priya Nair', init: 'PN', act: 'invite', target: 'l.fox@brightpathclinic.com (Reviewer)', ip: '99.42.x.x' },
    { ts: 'May 29, 2026 · 9:02 AM', who: 'Lena Fox', init: 'LF', act: 'login', target: 'New device — macOS · Safari', ip: '71.66.x.x' },
    { ts: 'May 28, 2026 · 3:30 PM', who: 'Dr. Amelia Reyes', init: 'DR', act: 'role', target: 'Tom Barnes → Provider', ip: '24.18.x.x' },
    { ts: 'May 28, 2026 · 11:47 AM', who: 'Dr. Amelia Reyes', init: 'DR', act: 'sign', target: 'David Chen — Visit note', ip: '24.18.x.x' },
  ];

  function AuditLog() {
    const cols = '180px 210px 1fr 110px';
    const isMobile = useIsMobile();
    /* live wiring (W1): real audit events when the adapter has run */
    const D = window.DATA || {};
    const ROWS = (D.live && D.audit && D.audit.length) ? D.audit : EVENTS;

    const head = React.createElement(PageHead, { title: 'Audit log', sub: 'Immutable record of every action taken in your clinic.',
      actions: [
        React.createElement('button', { key: 'f', className: 'btn btn-ghost', style: { fontWeight: 500, color: 'var(--ink-2)' } }, React.createElement(Icon, { name: 'filter', size: 16, color: 'var(--muted)' }), 'All actions', React.createElement(Icon, { name: 'chevD', size: 14, color: 'var(--muted)' })),
        React.createElement('button', { key: 'e', className: 'btn btn-ghost' }, React.createElement(Icon, { name: 'download', size: 16 }), 'Export log'),
      ] });

    /* Single inline phrase: action + target on one line (Figma EVENT cell). */
    const eventPhrase = (a, e) => React.createElement('span', { style: { minWidth: 0, fontSize: 13.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } },
      React.createElement('span', { style: { fontWeight: 500, color: 'var(--ink-2)' } }, a.label),
      e.target ? React.createElement('span', { style: { fontWeight: 600, color: 'var(--ink)' } }, ' · ' + e.target) : null);

    if (isMobile) {
      /* Mobile: stacked cards — icon + inline event phrase, then actor · time. */
      return React.createElement('div', null, head,
        React.createElement('div', { style: { display: 'flex', flexDirection: 'column', gap: 12 } },
          ROWS.map((e, i) => {
            const a = ACTIONS[e.act] || { label: e.actLabel || e.act, icon: 'eye', tone: 'plain' };
            return React.createElement('div', { key: i, className: 'card', style: { display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px' } },
              React.createElement('span', { style: { display: 'grid', placeItems: 'center', width: 34, height: 34, borderRadius: 'var(--r-sm)', background: 'var(--o-50)', border: '1px solid var(--o-100)', flex: 'none' } }, React.createElement(Icon, { name: a.icon, size: 16, color: 'var(--o-600)' })),
              React.createElement('div', { style: { minWidth: 0, flex: 1 } },
                React.createElement('div', { style: { display: 'flex', minWidth: 0 } }, eventPhrase(a, e)),
                React.createElement('div', { style: { fontSize: 12, color: 'var(--muted)', marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } }, e.who + ' · ' + e.ts)));
          })));
    }

    return React.createElement('div', null, head,
      React.createElement('div', { className: 'card', style: { overflow: 'hidden' } },
        React.createElement('div', { style: { display: 'grid', gridTemplateColumns: cols, gap: 16, padding: '13px 22px', borderBottom: '1px solid var(--line)' } },
          ['TIME', 'USER', 'EVENT', 'IP'].map((h, i) => React.createElement('div', { key: i, className: 'label-eyebrow', style: { color: 'var(--faint)' } }, h))),
        ROWS.map((e, i) => {
          const a = ACTIONS[e.act] || { label: e.actLabel || e.act, icon: 'eye', tone: 'plain' };
          return React.createElement('div', { key: i, style: { display: 'grid', gridTemplateColumns: cols, gap: 16, alignItems: 'center', padding: '15px 22px', borderTop: i ? '1px solid var(--line)' : 'none' } },
            React.createElement('div', { style: { fontSize: 13, color: 'var(--muted)' } }, e.ts),
            React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 } },
              React.createElement(Avatar, { init: e.init, size: 30 }), React.createElement('span', { style: { fontWeight: 600, fontSize: 13.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } }, e.who)),
            React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 } },
              React.createElement('span', { style: { display: 'grid', placeItems: 'center', width: 26, height: 26, borderRadius: 7, background: 'var(--bg-2)', flex: 'none' } }, React.createElement(Icon, { name: a.icon, size: 14, color: 'var(--ink-2)' })),
              eventPhrase(a, e)),
            React.createElement('div', { style: { fontSize: 12.5, color: 'var(--faint)' } }, e.ip));
        }),
      ),
    );
  }

  /* Default field set for a freshly-created form \u2014 immediately usable. */
  const STARTER_FIELDS = [
    { key: 'fullName', label: 'Full name', type: 'text', required: true },
    { key: 'dateOfBirth', label: 'Date of birth', type: 'date', required: true },
    { key: 'reasonForVisit', label: 'Reason for visit', type: 'textarea' },
  ];
  const MOCK_FORMS = [
    { title: 'New patient intake', fields: 18, used: 142, status: 'Published' },
    { title: 'Consent to record', fields: 4, used: 320, status: 'Published' },
    { title: 'Pre-visit questionnaire', fields: 11, used: 88, status: 'Published' },
    { title: 'PHQ-9 depression screen', fields: 9, used: 54, status: 'Published' },
    { title: 'Annual wellness checklist', fields: 22, used: 0, status: 'Draft' },
  ];

  function MyForms({ go }) {
    const fx = window.useFx();
    const role = window.useRole();
    const isMobile = useIsMobile();
    const D = window.DATA || {};
    const live = D.live;
    const canEdit = role === 'owner' || role === 'admin';
    const [busy, setBusy] = React.useState(false);
    const forms = live ? (D.forms || []) : MOCK_FORMS;

    const createForm = async () => {
      const name = window.prompt('Name your new form', 'New patient intake');
      if (!name || !name.trim()) return;
      setBusy(true);
      try {
        await window.fanoniForms.create({ name: name.trim(), fields: STARTER_FIELDS, status: 'draft' });
        if (window.fanoniReload) await window.fanoniReload();
        fx.toast('Form created', { body: `"${name.trim()}" is ready to edit.`, tone: 'success' });
      } catch (e) {
        fx.toast('Could not create form', { body: (e && e.message) || 'Please try again.', tone: 'error' });
      } finally { setBusy(false); }
    };

    const deleteForm = async (e, f) => {
      e.stopPropagation();
      if (!window.confirm(`Archive "${f.title}"? Existing responses are kept.`)) return;
      try {
        await window.fanoniForms.remove(f.id);
        if (window.fanoniReload) await window.fanoniReload();
        fx.toast('Form archived', { tone: 'info' });
      } catch (err) {
        fx.toast('Could not archive form', { body: (err && err.message) || 'Please try again.', tone: 'error' });
      }
    };

    const openForm = (f) => {
      fx.toast(f.title, { body: live ? `${f.fields} fields \u00b7 ${f.used} responses` : 'This is a sample form.', tone: 'info' });
    };

    const actions = canEdit
      ? [React.createElement('button', { key: 'c', disabled: busy, onClick: createForm, className: 'btn btn-primary' }, React.createElement(Icon, { name: 'plus', size: 17 }), busy ? 'Creating\u2026' : 'Create form')]
      : [];

    return React.createElement('div', null,
      React.createElement(PageHead, { title: 'My Forms', sub: 'Reusable intake & assessment forms patients can complete before a visit.', actions }),
      forms.length === 0
        ? React.createElement('div', { className: 'card', style: { padding: '48px 26px', textAlign: 'center' } },
            React.createElement('div', { style: { width: 52, height: 52, borderRadius: 13, background: 'var(--o-50)', border: '1px solid var(--o-100)', display: 'grid', placeItems: 'center', margin: '0 auto 14px' } }, React.createElement(Icon, { name: 'form', size: 24, color: 'var(--o-600)' })),
            React.createElement('h3', { style: { fontSize: 17 } }, 'No forms yet'),
            React.createElement('p', { style: { color: 'var(--muted)', fontSize: 14, marginTop: 6 } }, canEdit ? 'Create your first intake or assessment form.' : 'Your clinic hasn\u2019t published any forms yet.'))
        : (function renderForms() {
            /* Per-form derived values shared by the desktop row + mobile card. */
            const meta = (f) => {
              const isDraft = f.status === 'Draft';
              const isArchived = f.status === 'Archived';
              return {
                dotColor: isDraft ? 'var(--muted)' : isArchived ? 'var(--warn)' : 'var(--ok)',
                pillBg: isDraft ? 'var(--bg-2)' : isArchived ? 'var(--warn-bg)' : 'var(--ok-bg)',
                pillLine: isDraft ? 'var(--line)' : isArchived ? 'var(--warn-line)' : 'var(--ok-line)',
                pillText: isDraft ? 'var(--ink-2)' : isArchived ? 'var(--warn)' : 'var(--ok)',
                subtitle: (f.description && f.description.trim()) ? f.description : `${f.fields} fields`,
              };
            };
            const statusPill = (f, m) => React.createElement('span', { style: { display: 'inline-flex', alignItems: 'center', gap: 6, padding: '4px 9px', borderRadius: 'var(--r-pill)', background: m.pillBg, border: `1px solid ${m.pillLine}`, flex: 'none' } },
              React.createElement('span', { style: { width: 7, height: 7, borderRadius: 4, background: m.dotColor, flex: 'none' } }),
              React.createElement('span', { style: { fontWeight: 600, fontSize: 11, color: m.pillText } }, f.status));
            const overflow = (f) => (live && canEdit && f.id)
              ? React.createElement('span', { role: 'button', tabIndex: 0, 'aria-label': `Archive ${f.title}`,
                  onClick: (e) => deleteForm(e, f),
                  onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); deleteForm(e, f); } },
                  style: { display: 'grid', placeItems: 'center', width: 28, height: 28, borderRadius: 8, cursor: 'pointer', flex: 'none' },
                  onMouseEnter: e => { e.currentTarget.style.background = 'var(--surface-2)'; },
                  onMouseLeave: e => { e.currentTarget.style.background = 'transparent'; } },
                  React.createElement(Icon, { name: 'dots', size: 18, color: 'var(--muted)' }))
              : React.createElement('div', { style: { display: 'grid', placeItems: 'center', width: 28, height: 28, flex: 'none' } }, React.createElement(Icon, { name: 'dots', size: 18, color: 'var(--faint)' }));

            if (isMobile) {
              /* Mobile: bordered rounded cards — icon + name + subtitle, then a
               * TYPE · STATUS · RESPONSES meta row, plus the overflow control. */
              return React.createElement('div', { className: 'forms-grid', style: { display: 'flex', flexDirection: 'column', gap: 12 } },
                forms.map((f, i) => {
                  const m = meta(f);
                  return React.createElement('div', { key: f.id || i, role: 'button', tabIndex: 0, onClick: () => openForm(f),
                    onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openForm(f); } },
                    className: 'card', style: { padding: '13px 14px', cursor: 'pointer' } },
                    React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 11, minWidth: 0 } },
                      React.createElement('div', { style: { width: 36, height: 36, borderRadius: 'var(--r-sm)', background: 'var(--o-50)', border: '1px solid var(--o-100)', display: 'grid', placeItems: 'center', flex: 'none' } }, React.createElement(Icon, { name: 'form', size: 18, color: 'var(--o-600)' })),
                      React.createElement('div', { style: { minWidth: 0, flex: 1 } },
                        React.createElement('h3', { style: { fontWeight: 600, fontSize: 14.5, color: 'var(--ink)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } }, f.title),
                        React.createElement('div', { style: { fontSize: 12, color: 'var(--faint)', marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } }, m.subtitle)),
                      overflow(f)),
                    React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 10, marginTop: 11, flexWrap: 'wrap' } },
                      statusPill(f, m),
                      React.createElement('span', { style: { fontSize: 12.5, color: 'var(--muted)' } }, (f.type || '—') + ' · ' + f.used + ' responses')));
                }));
            }

            return React.createElement('div', { className: 'card', style: { padding: 0, overflow: 'hidden' } },
              React.createElement('div', { style: { display: 'grid', gridTemplateColumns: '1fr 180px 160px 150px 28px', gap: 16, alignItems: 'center', padding: '13px 22px', borderBottom: '1px solid var(--line)' } },
                ['FORM', 'TYPE', 'STATUS', 'RESPONSES', ''].map((h, i) => React.createElement('div', { key: i, className: 'label-eyebrow', style: { color: 'var(--faint)' } }, h))),
              forms.map((f, i) => {
                const m = meta(f);
                return React.createElement('div', { key: f.id || i, role: 'button', tabIndex: 0, onClick: () => openForm(f),
                  onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openForm(f); } },
                  style: { display: 'grid', gridTemplateColumns: '1fr 180px 160px 150px 28px', gap: 16, alignItems: 'center', padding: '15px 22px', borderTop: i ? '1px solid var(--line)' : 'none', cursor: 'pointer', transition: 'background .12s' },
                  onMouseEnter: e => { e.currentTarget.style.background = 'var(--bg-2)'; },
                  onMouseLeave: e => { e.currentTarget.style.background = 'transparent'; } },
                  React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 11, minWidth: 0 } },
                    React.createElement('div', { style: { width: 36, height: 36, borderRadius: 'var(--r-sm)', background: 'var(--o-50)', border: '1px solid var(--o-100)', display: 'grid', placeItems: 'center', flex: 'none' } }, React.createElement(Icon, { name: 'form', size: 18, color: 'var(--o-600)' })),
                    React.createElement('div', { style: { minWidth: 0 } },
                      React.createElement('h3', { style: { fontWeight: 600, fontSize: 14.5, color: 'var(--ink)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } }, f.title),
                      React.createElement('div', { style: { fontSize: 12, color: 'var(--faint)', marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } }, m.subtitle))),
                  React.createElement('div', { style: { fontWeight: 500, fontSize: 13.5, color: 'var(--ink-2)' } }, f.type || '—'),
                  React.createElement('div', null, statusPill(f, m)),
                  React.createElement('div', { style: { fontWeight: 600, fontSize: 13.5, color: 'var(--ink)' } }, f.used),
                  overflow(f));
              }),
            );
          })(),
    );
  }

  Object.assign(window, { AuditLog, MyForms });
})();

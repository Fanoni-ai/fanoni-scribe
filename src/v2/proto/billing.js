/* Billing & Subscription (Owner) + User Profile screens */
(function () {
  const Icon = window.Icon, Avatar = window.Avatar, PageHead = window.PageHead;

  function Bill({ title, desc, children, pad = 26 }) {
    return React.createElement('div', { className: 'card', style: { padding: pad, marginBottom: 20 } },
      title && React.createElement('h3', { style: { fontSize: 18 } }, title),
      desc && React.createElement('p', { style: { color: 'var(--muted)', fontSize: 14, marginTop: 5, marginBottom: 20 } }, desc),
      children);
  }

  function Billing() {
    const invoices = [
      { id: 'INV-2026-005', date: 'May 1, 2026', amount: '$245.00', status: 'Paid' },
      { id: 'INV-2026-004', date: 'Apr 1, 2026', amount: '$245.00', status: 'Paid' },
      { id: 'INV-2026-003', date: 'Mar 1, 2026', amount: '$196.00', status: 'Paid' },
      { id: 'INV-2026-002', date: 'Feb 1, 2026', amount: '$196.00', status: 'Paid' },
    ];
    const usageRow = (label, val, pct, sub) => React.createElement('div', { style: { marginBottom: 18 } },
      React.createElement('div', { style: { display: 'flex', justifyContent: 'space-between', marginBottom: 8 } },
        React.createElement('span', { style: { fontWeight: 600, fontSize: 14.5 } }, label),
        React.createElement('span', { style: { fontSize: 13.5, color: 'var(--muted)' } }, sub)),
      React.createElement('div', { style: { height: 8, borderRadius: 99, background: 'var(--bg-2)', overflow: 'hidden' } },
        React.createElement('div', { style: { width: `${pct}%`, height: '100%', borderRadius: 99, background: 'linear-gradient(90deg, var(--o-400), var(--o-600))' } })));

    return React.createElement('div', null,
      React.createElement(PageHead, { title: 'Billing & Subscription', sub: 'Manage your plan, payment method, and invoices.',
        actions: [React.createElement('button', { key: 'b', className: 'btn btn-ghost' }, React.createElement(Icon, { name: 'download', size: 16 }), 'Download all')] }),
      React.createElement('div', { style: { display: 'grid', gridTemplateColumns: '1.5fr 1fr', gap: 20, alignItems: 'start' } },
        React.createElement('div', null,
          // current plan
          React.createElement('div', { className: 'card', style: { padding: 0, overflow: 'hidden', marginBottom: 20 } },
            React.createElement('div', { style: { background: 'var(--hero-grad)', color: '#fff', padding: 26, position: 'relative', overflow: 'hidden' } },
              React.createElement('div', { style: { position: 'absolute', inset: 0, background: 'radial-gradient(500px 240px at 88% -20%, rgba(255,255,255,.16), transparent 60%)' } }),
              React.createElement('div', { style: { position: 'relative', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' } },
                React.createElement('div', null,
                  React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, fontWeight: 700, letterSpacing: '.08em', color: 'rgba(255,255,255,.82)' } }, React.createElement(Icon, { name: 'sparkle', size: 14 }), 'CURRENT PLAN'),
                  React.createElement('h2', { className: 'serif', style: { fontSize: 34, fontWeight: 600, marginTop: 8 } }, 'Clinic Pro'),
                  React.createElement('p', { style: { color: 'rgba(255,255,255,.85)', marginTop: 6, fontSize: 14.5 } }, 'Billed monthly \u00b7 renews Jun 1, 2026')),
                React.createElement('div', { style: { textAlign: 'right' } },
                  React.createElement('div', { style: { fontSize: 36, fontWeight: 700 } }, '$245', React.createElement('span', { style: { fontSize: 15, fontWeight: 500, opacity: .8 } }, '/mo')),
                  React.createElement('div', { style: { fontSize: 13, color: 'rgba(255,255,255,.8)', marginTop: 2 } }, '5 seats \u00d7 $49'))),
              React.createElement('div', { style: { position: 'relative', display: 'flex', gap: 12, marginTop: 22 } },
                window.DATA.live
                  ? React.createElement('span', { className: 'badge', style: { background: 'rgba(255,255,255,.16)', color: '#fff', border: '1px solid rgba(255,255,255,.3)', padding: '8px 14px', fontSize: 13.5 } }, 'Included during pilot \u2014 self-serve billing is coming soon')
                  : React.createElement(React.Fragment, null,
                      React.createElement('button', { className: 'btn', style: { background: '#fff', color: 'var(--o-700)' } }, 'Upgrade plan'),
                      React.createElement('button', { className: 'btn', style: { background: 'rgba(255,255,255,.16)', color: '#fff', border: '1px solid rgba(255,255,255,.25)' } }, 'Change billing cycle')))),
            React.createElement('div', { style: { padding: 24 } },
              React.createElement('div', { className: 'label-eyebrow', style: { marginBottom: 16 } }, 'THIS PERIOD'),
              usageRow('Seats', '5 / 25', 20, '5 of 25 used'),
              usageRow('Visits recorded', '', 46, '230 / 500'),
              usageRow('Storage', '', 31, '6.2 / 20 GB'))),
          // payment method
          React.createElement(Bill, { title: 'Payment method' },
            React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 14, padding: 16, borderRadius: 12, border: '1px solid var(--line-2)', background: 'var(--surface-2)' } },
              React.createElement('div', { style: { width: 46, height: 32, borderRadius: 7, background: 'linear-gradient(135deg, var(--o-500), var(--o-700))', display: 'grid', placeItems: 'center', flex: 'none' } }, React.createElement(Icon, { name: 'card', size: 18, color: '#fff' })),
              React.createElement('div', { style: { flex: 1 } }, React.createElement('div', { style: { fontWeight: 600, fontSize: 14.5 } }, 'Visa ending 4242'), React.createElement('div', { style: { fontSize: 13, color: 'var(--muted)' } }, 'Expires 09 / 2028')),
              !window.DATA.live && React.createElement('button', { className: 'btn btn-ghost' }, 'Update'))),
        ),
        // invoices
        React.createElement(Bill, { pad: 0 },
          React.createElement('div', { style: { padding: '20px 24px 6px' } },
            React.createElement('h3', { style: { fontSize: 18 } }, 'Invoices'),
            React.createElement('p', { style: { color: 'var(--muted)', fontSize: 14, marginTop: 5 } }, 'Past statements for your clinic.')),
          invoices.map((inv, i) => React.createElement('div', { key: i, style: { display: 'flex', alignItems: 'center', gap: 12, padding: '14px 24px', borderTop: '1px solid var(--line)' } },
            React.createElement('div', { style: { flex: 1 } },
              React.createElement('div', { className: 'mono', style: { fontSize: 13, fontWeight: 600 } }, inv.id),
              React.createElement('div', { style: { fontSize: 12.5, color: 'var(--muted)', marginTop: 2 } }, inv.date)),
            React.createElement('span', { style: { fontWeight: 600, fontSize: 14 } }, inv.amount),
            React.createElement('span', { className: 'badge', style: { color: 'var(--o-700)', background: 'var(--o-50)', border: '1px solid var(--o-150)' } }, React.createElement('span', { className: 'dot', style: { background: 'var(--o-600)' } }), inv.status),
            React.createElement('button', { className: 'btn-quiet', style: { border: 'none', width: 32, height: 32, borderRadius: 8, display: 'grid', placeItems: 'center' } }, React.createElement(Icon, { name: 'download', size: 16, color: 'var(--muted)' })))),
        ),
      ),
    );
  }

  /* ---------- USER PROFILE ---------- */
  function UserProfile() {
    const role = window.useRole();
    const me = { owner: ['DR', 'Dr. Amelia Reyes', 'a.reyes@brightpathclinic.com', 'Family Medicine'],
      admin: ['PN', 'Priya Nair', 'p.nair@brightpathclinic.com', 'Practice Administration'],
      provider: ['DP', 'Dr. Jordan Pike', 'j.pike@brightpathclinic.com', 'Internal Medicine'],
      reviewer: ['LF', 'Lena Fox', 'l.fox@brightpathclinic.com', 'Clinical Review'] }[role] || ['DR', 'Dr. Amelia Reyes', 'a.reyes@brightpathclinic.com', 'Family Medicine'];
    const Field = ({ label, value, full }) => React.createElement('div', { style: full ? { gridColumn: '1 / -1' } : null },
      React.createElement('label', { className: 'label-eyebrow', style: { display: 'block', marginBottom: 7 } }, label),
      React.createElement('input', { className: 'field', defaultValue: value }));
    const PrefRow = ({ title, desc, on, last }) => React.createElement(window.ToggleRow ? window.ToggleRow : 'div', { title, desc, on, last });

    return React.createElement('div', { style: { maxWidth: 760 } },
      React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600, color: 'var(--muted)', marginBottom: 16 } }, 'Account \u203a Profile'),
      React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 18, marginBottom: 28 } },
        React.createElement(Avatar, { init: me[0], size: 72 }),
        React.createElement('div', { style: { flex: 1 } },
          React.createElement('h1', { className: 'serif', style: { fontSize: 32, fontWeight: 600 } }, me[1]),
          React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 10, marginTop: 6 } }, React.createElement(window.RolePill, { role, size: 'lg' }), React.createElement('span', { style: { fontSize: 14, color: 'var(--muted)' } }, me[2]))),
        React.createElement('button', { className: 'btn btn-ghost' }, React.createElement(Icon, { name: 'user', size: 16 }), 'Change photo')),

      React.createElement('div', { className: 'card', style: { padding: 26, marginBottom: 20 } },
        React.createElement('h3', { style: { fontSize: 18, marginBottom: 18 } }, 'Personal details'),
        React.createElement('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 18 } },
          React.createElement(Field, { label: 'Full name', value: me[1] }),
          React.createElement(Field, { label: 'Specialty', value: me[3] }),
          React.createElement(Field, { label: 'Email', value: me[2] }),
          React.createElement(Field, { label: 'Phone', value: '+1 (512) 555-0142' })),
        React.createElement('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: 12, marginTop: 22 } },
          React.createElement('button', { className: 'btn btn-quiet' }, 'Cancel'), React.createElement('button', { className: 'btn btn-primary' }, 'Save changes'))),

      React.createElement('div', { className: 'card', style: { padding: 26, marginBottom: 20 } },
        React.createElement('h3', { style: { fontSize: 18, marginBottom: 6 } }, 'Password'),
        React.createElement('p', { style: { color: 'var(--muted)', fontSize: 14, marginBottom: 20 } }, 'Last changed 3 months ago.'),
        React.createElement('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 18 } },
          React.createElement(Field, { label: 'New password', value: '' }),
          React.createElement(Field, { label: 'Confirm password', value: '' })),
        React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 10, marginTop: 16, padding: '12px 14px', borderRadius: 10, background: 'var(--o-50)', border: '1px solid var(--o-100)' } },
          React.createElement(Icon, { name: 'key', size: 16, color: 'var(--o-600)' }),
          React.createElement('span', { style: { fontSize: 13.5, color: 'var(--ink-2)' } }, 'Use at least 8 characters with a mix of letters and numbers.'))),

      React.createElement('div', { className: 'card', style: { padding: '20px 26px' } },
        React.createElement('h3', { style: { fontSize: 18, marginBottom: 4 } }, 'Preferences'),
        window.ToggleRow ? React.createElement(React.Fragment, null,
          React.createElement(window.ToggleRow, { title: 'Email notifications', desc: 'Digests, reminders, and clinic activity.', on: true }),
          React.createElement(window.ToggleRow, { title: 'Sound on new recording', desc: 'Play a chime when a recording finishes processing.', on: false }),
          React.createElement(window.ToggleRow, { title: 'Compact note view', desc: 'Show denser transcripts and SOAP layouts.', on: false, last: true }),
        ) : null),
    );
  }

  Object.assign(window, { Billing, UserProfile });
})();

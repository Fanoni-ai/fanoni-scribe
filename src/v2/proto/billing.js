/* Billing & Subscription (Owner) + User Profile screens */
(function () {
  const Icon = window.Icon, Avatar = window.Avatar, PageHead = window.PageHead;

  function Bill({ title, desc, children, pad = 26 }) {
    return React.createElement('div', { className: 'card', style: { padding: pad, marginBottom: 20 } },
      title && React.createElement('h3', { style: { fontSize: 16 } }, title),
      desc && React.createElement('p', { style: { color: 'var(--muted)', fontSize: 14, marginTop: 5, marginBottom: 20 } }, desc),
      children);
  }

  function Billing() {
    const D = window.DATA || {};
    const b = D.billing || { configured: false, status: 'none', seats: 0, hasSubscription: false };
    const live = D.live;
    const role = window.useRole();
    const isOwner = role === 'owner';
    const fx = window.useFx ? window.useFx() : null;
    const [busy, setBusy] = React.useState('');
    const planLabel = b.plan || 'Clinic Pro';
    const renewText = b.currentPeriodEnd
      ? `${b.cancelAtPeriodEnd ? 'Cancels' : 'Renews'} ${b.currentPeriodEnd}`
      : 'Billed monthly';

    const startCheckout = async () => {
      setBusy('checkout');
      try { await window.fanoniBilling.checkout(Math.max(1, b.seats || 5)); }
      catch (e) { if (fx) fx.toast('Could not start checkout', { body: (e && e.message) || '', tone: 'error' }); setBusy(''); }
    };
    const openPortal = async () => {
      setBusy('portal');
      try { await window.fanoniBilling.portal(); }
      catch (e) { if (fx) fx.toast('Could not open billing portal', { body: (e && e.message) || '', tone: 'error' }); setBusy(''); }
    };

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
        // #134 — "Download all" has no handler; on live, statement downloads
        // live in the Stripe billing portal (linked below), so only show the
        // demo button in preview/mock mode.
        actions: live ? [] : [React.createElement('button', { key: 'b', className: 'btn btn-ghost' }, React.createElement(Icon, { name: 'download', size: 16 }), 'Download all')] }),
      // (a) plan card \u2014 FULL WIDTH dark navy hero
      React.createElement('div', { className: 'card', style: { padding: 0, overflow: 'hidden', marginBottom: 20 } },
        React.createElement('div', { style: { background: 'var(--o-950)', color: '#fff', padding: 26, position: 'relative', overflow: 'hidden' } },
          React.createElement('div', { style: { position: 'absolute', inset: 0, background: 'radial-gradient(500px 240px at 88% -20%, rgba(255,255,255,.16), transparent 60%)' } }),
          React.createElement('div', { style: { position: 'relative', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' } },
            React.createElement('div', null,
              React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, fontWeight: 700, letterSpacing: '.08em', color: 'rgba(255,255,255,.82)' } }, React.createElement(Icon, { name: 'sparkle', size: 14 }), 'CURRENT PLAN'),
              React.createElement('h2', { className: 'serif', style: { fontSize: 22, fontWeight: 700, marginTop: 8 } }, planLabel),
              React.createElement('p', { style: { color: 'rgba(255,255,255,.85)', marginTop: 6, fontSize: 14.5 } }, renewText)),
            React.createElement('div', { style: { textAlign: 'right' } },
              // BUG-022: the live API exposes no price/amount, so show the real
              // seat count in live mode; keep the rich $/seat mock for preview.
              live
                ? React.createElement('div', { style: { fontSize: 22, fontWeight: 700 } }, `${b.seats || 0} active ${(b.seats === 1) ? 'seat' : 'seats'}`)
                : React.createElement(React.Fragment, null,
                    React.createElement('div', { style: { fontSize: 36, fontWeight: 700 } }, '$245', React.createElement('span', { style: { fontSize: 15, fontWeight: 500, opacity: .8 } }, '/mo')),
                    React.createElement('div', { style: { fontSize: 13, color: 'rgba(255,255,255,.8)', marginTop: 2 } }, '5 seats \u00d7 $49')))),
          React.createElement('div', { style: { position: 'relative', display: 'flex', gap: 12, marginTop: 22, flexWrap: 'wrap' } },
            (live && !b.configured)
              ? React.createElement('span', { className: 'badge', style: { background: 'rgba(255,255,255,.16)', color: '#fff', border: '1px solid rgba(255,255,255,.3)', padding: '8px 14px', fontSize: 13.5 } }, 'Included during pilot \u2014 self-serve billing is coming soon')
              : (!isOwner)
                ? React.createElement('span', { className: 'badge', style: { background: 'rgba(255,255,255,.16)', color: '#fff', border: '1px solid rgba(255,255,255,.3)', padding: '8px 14px', fontSize: 13.5 } }, 'Contact your clinic owner to manage billing')
                : b.hasSubscription
                  ? React.createElement('button', { onClick: openPortal, disabled: busy === 'portal', className: 'btn', style: { background: '#fff', color: 'var(--o-700)' } }, busy === 'portal' ? 'Opening\u2026' : 'Manage plan')
                  : React.createElement('button', { onClick: startCheckout, disabled: busy === 'checkout', className: 'btn', style: { background: '#fff', color: 'var(--o-700)' } }, busy === 'checkout' ? 'Starting\u2026' : 'Start subscription'))),
        React.createElement('div', { style: { padding: 24 } },
          React.createElement('div', { className: 'label-eyebrow', style: { marginBottom: 16 } }, 'THIS PERIOD'),
          usageRow('Seats', '', live ? Math.min(100, ((b.seats || 0) / 25) * 100) : 20, live ? `${b.seats || 0} active` : '5 of 25 used'),
          !live && usageRow('Visits recorded', '', 46, '230 / 500'),
          !live && usageRow('Storage', '', 31, '6.2 / 20 GB'))),
      // (b) two-column row \u2014 payment method (left) + next invoice (right)
      React.createElement('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, alignItems: 'stretch', marginBottom: 20 } },
        // payment method — BUG-022: the live API carries no card data. Show the
        // real state (portal-managed with a subscription, or none) in live mode;
        // keep the mock Visa card only for preview.
        React.createElement(Bill, { title: 'Payment method' },
          (live && !b.hasSubscription)
            ? React.createElement('div', { style: { padding: 16, borderRadius: 12, border: '1px solid var(--line-2)', background: 'var(--surface-2)', color: 'var(--muted)', fontSize: 13.5 } }, 'No payment method on file — added when you start a subscription.')
            : React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 14, padding: 16, borderRadius: 12, border: '1px solid var(--line-2)', background: 'var(--surface-2)' } },
                React.createElement('div', { style: { width: 46, height: 32, borderRadius: 7, background: 'linear-gradient(135deg, var(--o-500), var(--o-700))', display: 'grid', placeItems: 'center', flex: 'none' } }, React.createElement(Icon, { name: 'card', size: 18, color: '#fff' })),
                React.createElement('div', { style: { flex: 1 } },
                  React.createElement('div', { style: { fontWeight: 600, fontSize: 14.5 } }, live ? 'Card on file' : 'Visa ending 4242'),
                  React.createElement('div', { style: { fontSize: 13, color: 'var(--muted)' } }, live ? 'Managed in the billing portal' : 'Expires 09 / 2028')),
                (isOwner && b.hasSubscription) && React.createElement('button', { onClick: openPortal, className: 'btn btn-ghost' }, 'Update'))),
        // next invoice — BUG-022: no amount from the live API. With a live
        // subscription show the renew date (amount lives in the portal); with
        // no subscription show an honest empty state; preview keeps the mock.
        React.createElement(Bill, { title: 'Next invoice' },
          (live && !b.hasSubscription)
            ? React.createElement('div', { style: { color: 'var(--muted)', fontSize: 13.5 } }, 'No upcoming invoice.')
            : React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 12 } },
                React.createElement('div', { style: { flex: 1 } },
                  React.createElement('div', { style: { fontSize: 24, fontWeight: 700, color: 'var(--ink)' } }, live ? renewText : '$245.00'),
                  !live && React.createElement('div', { style: { fontSize: 13, color: 'var(--muted)', marginTop: 3 } }, renewText)),
                b.hasSubscription && React.createElement('span', { className: 'badge', style: { color: 'var(--ok)', background: 'var(--ok-bg)', border: '1px solid var(--ok-line)' } }, React.createElement('span', { className: 'dot', style: { background: 'var(--ok)' } }), 'Auto-pay on'))),
      ),
      // (c) invoices \u2014 FULL WIDTH list
      React.createElement(Bill, { pad: 0 },
        React.createElement('div', { style: { padding: '20px 24px 6px' } },
          React.createElement('h3', { style: { fontSize: 16 } }, 'Invoices'),
          React.createElement('p', { style: { color: 'var(--muted)', fontSize: 14, marginTop: 5 } }, 'Past statements for your clinic.')),
        (live && b.configured && b.hasSubscription) ? React.createElement('div', { style: { padding: '8px 24px 22px' } },
          React.createElement('button', { onClick: openPortal, className: 'btn btn-ghost' }, React.createElement(Icon, { name: 'download', size: 16 }), 'View invoices in billing portal'))
        : (live && !b.hasSubscription) ? React.createElement('div', { style: { padding: '8px 24px 24px', color: 'var(--muted)', fontSize: 13.5 } }, 'Invoices will appear here once a subscription is active.')
        : invoices.map((inv, i) => React.createElement('div', { key: i, style: { display: 'flex', alignItems: 'center', gap: 12, padding: '14px 24px', borderTop: '1px solid var(--line)' } },
          React.createElement('div', { style: { flex: 1 } },
            React.createElement('div', { style: { fontSize: 14, fontWeight: 600, color: 'var(--ink)' } }, inv.date),
            React.createElement('div', { className: 'mono', style: { fontSize: 12.5, color: 'var(--muted)', marginTop: 2 } }, inv.id)),
          React.createElement('span', { style: { fontWeight: 600, fontSize: 14, minWidth: 96 } }, inv.amount),
          React.createElement('span', { className: 'badge', style: { color: 'var(--ok)', background: 'var(--ok-bg)', border: '1px solid var(--ok-line)' } }, React.createElement('span', { className: 'dot', style: { background: 'var(--ok)' } }), inv.status),
          React.createElement('button', { className: 'btn-quiet', style: { border: 'none', display: 'flex', alignItems: 'center', gap: 6, padding: '6px 8px', borderRadius: 8, color: 'var(--o-700)', fontSize: 13, fontWeight: 600 } }, React.createElement(Icon, { name: 'download', size: 16, color: 'var(--o-600)' }), 'Download'))),
      ),
    );
  }

  /* ---------- USER PROFILE ---------- */
  function UserProfile() {
    const role = window.useRole();
    const D = window.DATA || {};
    const live = D.live;
    const fx = window.useFx ? window.useFx() : null;
    const MOCK = { owner: ['DR', 'Dr. Amelia Reyes', 'a.reyes@brightpathclinic.com', 'Family Medicine'],
      admin: ['PN', 'Priya Nair', 'p.nair@brightpathclinic.com', 'Practice Administration'],
      provider: ['DP', 'Dr. Jordan Pike', 'j.pike@brightpathclinic.com', 'Internal Medicine'],
      reviewer: ['LF', 'Lena Fox', 'l.fox@brightpathclinic.com', 'Clinical Review'] }[role] || ['DR', 'Dr. Amelia Reyes', 'a.reyes@brightpathclinic.com', 'Family Medicine'];
    const p = (live && D.profile) ? D.profile : { init: MOCK[0], name: MOCK[1], email: MOCK[2], specialty: MOCK[3], phone: '+1 (512) 555-0142' };

    const [form, setForm] = React.useState({ name: p.name || '', specialty: p.specialty || '', phone: p.phone || '' });
    const [saving, setSaving] = React.useState(false);
    const dirty = live && (form.name !== (p.name || '') || form.specialty !== (p.specialty || '') || form.phone !== (p.phone || ''));

    const onSave = async () => {
      if (!live) { if (fx) fx.toast('Preview mode', { body: 'Sign in to a live clinic to save.', tone: 'info' }); return; }
      if (!form.name.trim()) { if (fx) fx.toast('Name is required', { tone: 'error' }); return; }
      setSaving(true);
      try {
        await window.fanoniProfile.save({ name: form.name.trim(), specialty: form.specialty.trim() || null, phone: form.phone.trim() || null });
        if (window.fanoniReload) await window.fanoniReload();
        if (fx) fx.toast('Profile saved', { tone: 'success' });
      } catch (e) {
        if (fx) fx.toast('Could not save profile', { body: (e && e.message) || '', tone: 'error' });
      } finally { setSaving(false); }
    };
    const onCancel = () => setForm({ name: p.name || '', specialty: p.specialty || '', phone: p.phone || '' });

    // #56 — change password (current + new + confirm → POST /auth/change-password).
    const [pw, setPw] = React.useState({ current: '', next: '', confirm: '' });
    const [pwBusy, setPwBusy] = React.useState(false);
    const pwReady = live && pw.current && pw.next.length >= 8 && pw.next === pw.confirm;
    const onChangePassword = async () => {
      if (!live) { if (fx) fx.toast('Preview mode', { body: 'Sign in to a live clinic to change your password.', tone: 'info' }); return; }
      if (pw.next.length < 8) { if (fx) fx.toast('Password too short', { body: 'Use at least 8 characters.', tone: 'error' }); return; }
      if (pw.next !== pw.confirm) { if (fx) fx.toast('Passwords don’t match', { tone: 'error' }); return; }
      setPwBusy(true);
      try {
        await window.fanoniProfile.changePassword(pw.current, pw.next);
        setPw({ current: '', next: '', confirm: '' });
        if (fx) fx.toast('Password changed', { body: 'Other sessions were signed out.', tone: 'success' });
      } catch (e) {
        if (fx) fx.toast('Could not change password', { body: (e && e.message) || '', tone: 'error' });
      } finally { setPwBusy(false); }
    };

    const Field = ({ label, value, onChange, readOnly, k }) => React.createElement('div', null,
      React.createElement('label', { style: { display: 'block', marginBottom: 7, fontSize: 12, fontWeight: 600, color: 'var(--muted)' } }, label),
      React.createElement('input', { className: 'field', value: value, readOnly: readOnly,
        'aria-label': label,
        onChange: onChange ? (e) => onChange(e.target.value) : undefined,
        style: readOnly ? { background: 'var(--surface-2)', color: 'var(--muted)' } : null }));

    // card header strip: title row (padding 22/16) + 1px --line bottom divider
    const cardHead = (title) => React.createElement('div', { style: { padding: '16px 22px', borderBottom: '1px solid var(--line)' } },
      React.createElement('h3', { style: { fontSize: 16 } }, title));

    return React.createElement('div', { style: { maxWidth: 760 } },
      React.createElement(PageHead, { title: 'Profile', sub: 'Your personal account' }),

      // (1) Personal information \u2014 header strip + body with avatar row at top
      React.createElement('div', { className: 'card', style: { padding: 0, marginBottom: 20 } },
        cardHead('Personal information'),
        React.createElement('div', { style: { padding: '20px 22px', display: 'flex', flexDirection: 'column', gap: 18 } },
          // avatar row: 64px circle (--o-50 bg, initials in --brand) + name/sub + Change photo
          React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 16 } },
            React.createElement('div', { style: { width: 64, height: 64, borderRadius: '50%', background: 'var(--o-50)', color: 'var(--brand)', display: 'grid', placeItems: 'center', flex: 'none', fontSize: 21, fontWeight: 600, letterSpacing: '.01em' } }, p.init || MOCK[0]),
            React.createElement('div', { style: { flex: 1, minWidth: 0 } },
              React.createElement('div', { style: { fontSize: 18, fontWeight: 700, color: 'var(--ink)' } }, p.name),
              React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 10, marginTop: 4 } },
                React.createElement(window.RolePill, { role, size: 'lg' }),
                React.createElement('span', { style: { fontSize: 13, color: 'var(--muted)' } }, p.email))),
            React.createElement('button', { className: 'btn btn-quiet', style: { flex: 'none' } }, 'Change photo')),
          // existing fields \u2014 kept
          React.createElement('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 18 } },
            React.createElement(Field, { label: 'Full name', value: form.name, onChange: (v) => setForm((s) => ({ ...s, name: v })) }),
            React.createElement(Field, { label: 'Specialty', value: form.specialty, onChange: (v) => setForm((s) => ({ ...s, specialty: v })) }),
            React.createElement(Field, { label: 'Email', value: p.email, readOnly: true }),
            React.createElement(Field, { label: 'Phone', value: form.phone, onChange: (v) => setForm((s) => ({ ...s, phone: v })) })),
          React.createElement('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: 12 } },
            React.createElement('button', { className: 'btn btn-quiet', onClick: onCancel, disabled: !dirty }, 'Cancel'),
            React.createElement('button', { className: 'btn btn-primary', onClick: onSave, disabled: saving || (live && !dirty) }, saving ? 'Saving\u2026' : 'Save changes')))),

      // (2) two-column row: Password (left, compact) + Notifications (right)
      React.createElement('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, alignItems: 'start', marginBottom: 20 } },
        // Password card — header strip + body keeping the full change-password form
        React.createElement('div', { className: 'card', style: { padding: 0 } },
          cardHead('Password'),
          React.createElement('div', { style: { padding: '20px 22px', display: 'flex', flexDirection: 'column', gap: 14 } },
            React.createElement('p', { style: { color: 'var(--muted)', fontSize: 13.5 } }, 'Choose a strong password. Changing it signs out your other devices.'),
            React.createElement('div', null,
              React.createElement('label', { style: { display: 'block', marginBottom: 7, fontSize: 12, fontWeight: 600, color: 'var(--muted)' } }, 'Current password'),
              React.createElement('input', { className: 'field', type: 'password', autoComplete: 'current-password', 'aria-label': 'Current password', value: pw.current, onChange: (e) => setPw((s) => ({ ...s, current: e.target.value })) })),
            React.createElement('div', null,
              React.createElement('label', { style: { display: 'block', marginBottom: 7, fontSize: 12, fontWeight: 600, color: 'var(--muted)' } }, 'New password'),
              React.createElement('input', { className: 'field', type: 'password', autoComplete: 'new-password', 'aria-label': 'New password', value: pw.next, onChange: (e) => setPw((s) => ({ ...s, next: e.target.value })) })),
            React.createElement('div', null,
              React.createElement('label', { style: { display: 'block', marginBottom: 7, fontSize: 12, fontWeight: 600, color: 'var(--muted)' } }, 'Confirm password'),
              React.createElement('input', { className: 'field', type: 'password', autoComplete: 'new-password', 'aria-label': 'Confirm password', value: pw.confirm, onChange: (e) => setPw((s) => ({ ...s, confirm: e.target.value })) })),
            React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 10, padding: '12px 14px', borderRadius: 10, background: 'var(--o-50)', border: '1px solid var(--o-100)' } },
              React.createElement(Icon, { name: 'lock', size: 16, color: 'var(--o-600)' }),
              React.createElement('span', { style: { fontSize: 13.5, color: 'var(--ink-2)' } }, 'Use at least 8 characters with a mix of letters and numbers.')),
            React.createElement('div', { style: { display: 'flex', justifyContent: 'flex-end' } },
              React.createElement('button', { className: 'btn btn-primary', onClick: onChangePassword, disabled: pwBusy || (live && !pwReady) }, pwBusy ? 'Updating…' : 'Change password')))),

        // Notifications card (renamed from Preferences) — header strip + toggle rows
        React.createElement('div', { className: 'card', style: { padding: 0 } },
          cardHead('Notifications'),
          React.createElement('div', { style: { padding: '0 22px' } },
            // #134 — no notification-preferences API yet; on live these toggles
            // persist nothing, so disable them with an honest "Preview" affordance
            // (matching the Settings PreviewToggle). Preview/mock stays interactive.
            window.ToggleRow ? React.createElement('div', { style: live ? { opacity: .45, pointerEvents: 'none' } : null, title: live ? 'Preview — not wired to your clinic yet' : undefined },
              React.createElement(window.ToggleRow, { title: 'Email notifications', desc: 'Digests, reminders, and clinic activity.', on: true }),
              React.createElement(window.ToggleRow, { title: 'Sound on new recording', desc: 'Play a chime when a recording finishes processing.', on: false }),
              React.createElement(window.ToggleRow, { title: 'Compact note view', desc: 'Show denser transcripts and SOAP layouts.', on: false, last: true }),
            ) : null,
            live && React.createElement('p', { style: { fontSize: 12.5, color: 'var(--faint)', padding: '2px 0 14px' } }, 'Preview — notification preferences aren’t wired to your clinic yet.')))),
    );
  }

  Object.assign(window, { Billing, UserProfile });
})();

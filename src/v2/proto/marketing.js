/* Marketing + auth: Landing, SignUp, SignIn */
(function () {
  const Icon = window.Icon, Logo = window.Logo;

  function TopBar({ go }) {
    return React.createElement('div', { style: {
      position: 'absolute', top: 0, left: 0, right: 0, zIndex: 5,
      display: 'flex', alignItems: 'center', justifyContent: 'space-between',
      padding: '26px clamp(24px, 6vw, 80px)',
    } },
      React.createElement(Logo, { size: 34 }),
      React.createElement('button', { onClick: () => go('signin'), className: 'btn btn-quiet', style: { fontSize: 15 } }, 'Sign in'),
    );
  }

  /* Landing — rebuilt 1:1 from the Figma frame 12893:2409:
   * top nav (Features/Pricing/Templates/Security · Sign in · Get started),
   * hero copy + note-mock card, three feature cards, footer. */
  function Landing({ go }) {
    const e = React.createElement;
    const scrollTo = (id) => { const el = document.getElementById(id); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
    const navActions = {
      Features: () => scrollTo('v2-features'),
      Pricing: () => go('signup'),
      Templates: () => go('signup'),
      Security: () => go('baa'),
    };
    /* Real <button> (keyboard-operable) styled as a nav link. */
    const navLink = (l) => e('button', { key: l, onClick: navActions[l] || (() => go('signup')),
      style: { fontSize: 14, fontWeight: 600, color: 'var(--ink-2)', cursor: 'pointer', border: 'none', background: 'transparent', padding: 0, font: 'inherit' } }, l);
    const line = (w) => e('div', { style: { width: w, height: 9, borderRadius: 5, background: 'var(--bg-2)', marginTop: 7 } });
    const msec = (label, lines) => e('div', { style: { marginBottom: 16 } },
      e('div', { className: 'label-eyebrow', style: { fontSize: 10.5, color: 'var(--o-700)' } }, label),
      lines.map((w, i) => e(React.Fragment, { key: i }, line(w))));
    const feats = [
      { icon: 'mic',      title: 'Record the visit',  body: 'Tap once. Fanoni captures the conversation with consent and a live transcript.' },
      { icon: 'fileText', title: 'AI drafts the note', body: 'A structured SOAP note appears in seconds, with citations back to the transcript.' },
      { icon: 'check',    title: 'Review & sign',      body: 'Check the draft, accept ICD-10 codes, and sign to the chart — in under a minute.' },
    ];
    return e('div', { style: { minHeight: '100vh', background: 'radial-gradient(1200px 700px at 80% -5%, var(--o-100), transparent 55%), radial-gradient(900px 600px at 5% 100%, var(--o-50), transparent 50%), var(--bg)' } },
      // top nav
      e('div', { style: { display: 'flex', alignItems: 'center', gap: 28, padding: '0 clamp(24px, 5vw, 64px)', height: 80 } },
        e(Logo, { size: 28 }),
        e('div', { style: { display: 'flex', gap: 24, marginLeft: 16 } }, ['Features', 'Pricing', 'Templates', 'Security'].map(navLink)),
        e('div', { style: { flex: 1 } }),
        e('button', { onClick: () => go('signin'), style: { fontSize: 14, fontWeight: 600, color: 'var(--ink-2)', cursor: 'pointer', border: 'none', background: 'transparent', padding: 0 } }, 'Sign in'),
        e('button', { onClick: () => go('signup'), className: 'btn btn-primary', style: { padding: '12px 18px' } }, 'Get started'),
      ),
      // hero
      e('div', { style: { display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: 56, alignItems: 'center', maxWidth: 1320, margin: '0 auto', padding: '64px clamp(24px, 5vw, 64px) 48px' } },
        e('div', null,
          e('div', { className: 'fade-up', style: { display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 11.5, fontWeight: 700, letterSpacing: '.08em', color: 'var(--o-700)', background: 'var(--o-50)', border: '1px solid var(--o-100)', borderRadius: 999, padding: '6px 12px' } },
            e(Icon, { name: 'mic', size: 14 }), 'AMBIENT AI SCRIBE'),
          e('h1', { className: 'fade-up', style: { fontSize: 'clamp(40px, 4.5vw, 52px)', lineHeight: 1.18, marginTop: 22, fontWeight: 700, letterSpacing: '-0.02em', animationDelay: '.05s' } },
            'Clinical notes that write themselves.'),
          e('p', { className: 'fade-up', style: { fontSize: 17, color: 'var(--ink-2)', maxWidth: 620, marginTop: 18, lineHeight: 1.6, animationDelay: '.1s' } },
            'Fanoni listens to the visit and drafts a structured, signed-ready SOAP note in seconds — with citations and ICD-10 suggestions. Spend less time typing and more time with patients.'),
          e('div', { className: 'fade-up', style: { display: 'flex', gap: 12, marginTop: 28, flexWrap: 'wrap', animationDelay: '.15s' } },
            e('button', { onClick: () => go('signup'), className: 'btn btn-primary', style: { padding: '14px 22px', fontSize: 14 } }, e(Icon, { name: 'chevR', size: 16 }), 'Start free trial'),
            e('button', { onClick: () => go('signin'), className: 'btn btn-ghost', style: { padding: '14px 18px', fontSize: 14 } }, e(Icon, { name: 'play', size: 16 }), 'Watch demo')),
          e('div', { className: 'fade-up', style: { display: 'flex', alignItems: 'center', gap: 8, marginTop: 26, fontSize: 13.5, fontWeight: 600, color: 'var(--muted)', animationDelay: '.2s' } },
            e(Icon, { name: 'shield', size: 16, color: 'var(--o-600)' }), 'Trusted by 1,200+ clinicians \u00b7 SOC 2 \u00b7 HIPAA'),
        ),
        // note mock card
        e('div', { className: 'card fade-up', style: { padding: 0, overflow: 'hidden', boxShadow: 'var(--sh-lg)', animationDelay: '.15s' } },
          e('div', { style: { display: 'flex', alignItems: 'center', gap: 12, padding: '16px 20px', borderBottom: '1px solid var(--line)' } },
            e('span', { style: { width: 34, height: 34, borderRadius: '50%', background: 'var(--o-100)', color: 'var(--o-700)', display: 'grid', placeItems: 'center', fontWeight: 700, fontSize: 12.5 } }, 'GO'),
            e('div', { style: { flex: 1 } },
              e('div', { style: { fontWeight: 600, fontSize: 14.5 } }, 'Grace Okafor'),
              e('div', { style: { fontSize: 12.5, color: 'var(--muted)', marginTop: 1 } }, 'Hypertension follow-up \u00b7 18:33')),
            e('span', { className: 'badge', style: { background: 'var(--ok-bg, #e7f7ec)', color: 'var(--ok, #16a34a)', border: '1px solid #cdeed8', gap: 6 } },
              e('span', { className: 'dot', style: { background: 'var(--ok, #16a34a)' } }), 'Signed')),
          e('div', { style: { padding: '20px' } },
            msec('CHIEF COMPLAINT', [360]),
            msec('HISTORY OF PRESENT ILLNESS', [440, 440, 300]),
            msec('ASSESSMENT & PLAN', [440, 380]))),
      ),
      // feature cards
      e('div', { id: 'v2-features', style: { display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 24, maxWidth: 1320, margin: '0 auto', padding: '0 clamp(24px, 5vw, 64px) 56px', scrollMarginTop: 90 } },
        feats.map((f, i) => e('div', { key: i, className: 'card fade-up', style: { padding: 24, animationDelay: `${.2 + i * .05}s` } },
          e('div', { style: { width: 48, height: 48, borderRadius: 12, background: 'var(--o-50)', border: '1px solid var(--o-100)', display: 'grid', placeItems: 'center', marginBottom: 14 } },
            e(Icon, { name: f.icon, size: 22, color: 'var(--o-600)' })),
          e('h3', { style: { fontSize: 18, marginBottom: 6 } }, f.title),
          e('p', { style: { fontSize: 14, color: 'var(--ink-2)', lineHeight: 1.55 } }, f.body))),
      ),
      // footer
      e('div', { style: { display: 'flex', alignItems: 'center', gap: 18, maxWidth: 1320, margin: '0 auto', padding: '18px clamp(24px, 5vw, 64px) 28px', borderTop: '1px solid var(--line)', fontSize: 13, color: 'var(--muted)' } },
        e('span', null, '\u00a9 2026 Fanoni Health. All Rights Reserved'),
        e('div', { style: { flex: 1 } }),
        e('button', { onClick: () => go('privacy'), style: { cursor: 'pointer', fontWeight: 600, border: 'none', background: 'transparent', color: 'var(--muted)', font: 'inherit', padding: 0 } }, 'Privacy'),
        e('button', { onClick: () => go('baa'), style: { cursor: 'pointer', fontWeight: 600, border: 'none', background: 'transparent', color: 'var(--muted)', font: 'inherit', padding: 0 } }, 'Terms'),
        e('button', { onClick: () => go('baa'), style: { cursor: 'pointer', fontWeight: 600, border: 'none', background: 'transparent', color: 'var(--muted)', font: 'inherit', padding: 0 } }, 'Security'),
        e('a', { href: 'mailto:hello@fanoni.ai', style: { cursor: 'pointer', fontWeight: 600, color: 'var(--muted)', textDecoration: 'none' } }, 'Contact'),
      ),
    );
  }

  /* Auth layout per the Figma frames (12893:2502/2534): a single
   * centered card on the light canvas — logo, then the form. The old
   * split-hero panel is not in the Figma file. */
  function AuthSplit({ children }) {
    return React.createElement('div', { style: { minHeight: '100vh', display: 'grid', placeItems: 'center', background: 'var(--bg)', padding: 24 } },
      React.createElement('div', { className: 'card fade-up', style: { width: '100%', maxWidth: 440, padding: '40px 40px 36px', boxShadow: 'var(--sh-lg)' } },
        React.createElement('div', { style: { marginBottom: 24 } }, React.createElement(Logo, { size: 30 })),
        children,
      ),
    );
  }

  function Field({ label, type = 'text', placeholder, value, onChange, icon, right, id }) {
    return React.createElement('div', { style: { marginBottom: 18 } },
      React.createElement('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 7 } },
        React.createElement('label', { style: { fontSize: 12.5, fontWeight: 600, color: '#334155', letterSpacing: 0, textTransform: 'none' } }, label),
        right,
      ),
      React.createElement('div', { style: { position: 'relative' } },
        React.createElement('input', { className: 'field', id, type, placeholder, value, onChange: e => onChange && onChange(e.target.value), style: icon ? { paddingRight: 44 } : {} }),
        icon && React.createElement('span', { style: { position: 'absolute', right: 14, top: '50%', transform: 'translateY(-50%)' } }, React.createElement(Icon, { name: icon, size: 17, color: 'var(--faint)' })),
      ),
    );
  }

  function SignUp({ go }) {
    const [agree, setAgree] = React.useState(false);
    const [name, setName] = React.useState('');
    /* live wiring (W1): controlled fields + real signup via window.fanoniAuth.
     * Markup below is unchanged from the design. */
    const [clinic, setClinic] = React.useState('');
    const [email, setEmail] = React.useState('');
    const [password, setPassword] = React.useState('');
    const [busy, setBusy] = React.useState(false);
    const [err, setErr] = React.useState(null);
    const submit = () => {
      if (!agree || busy) return;
      const bridge = window.fanoniAuth;
      if (!bridge) { go('dashboard'); return; }
      /* Client-side validation mirrors the API's SignupInput (#95) so a too-short
       * password etc. shows an actionable message here instead of bouncing off
       * the server as a generic "Request failed (400)". */
      if (clinic.trim().length < 2) { setErr('Enter your clinic name (at least 2 characters).'); return; }
      if (name.trim().length < 2) { setErr('Enter your name (at least 2 characters).'); return; }
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) { setErr('Enter a valid email address.'); return; }
      if (password.length < 12) { setErr('Password must be at least 12 characters.'); return; }
      setBusy(true); setErr(null);
      bridge.signUp({ clinicName: clinic.trim(), name: name.trim(), email: email.trim(), password })
        .then(() => go('dashboard'))
        .catch((e) => { setErr((e && e.message) || 'Sign-up failed.'); setBusy(false); });
    };
    return React.createElement(AuthSplit, null,
      React.createElement('div', { className: 'fade-up' },
        React.createElement('h2', { style: { fontSize: 24, fontWeight: 700, letterSpacing: '-0.01em' } }, 'Create your clinic'),
        React.createElement('p', { style: { color: 'var(--muted)', marginTop: 6, marginBottom: 22 } }, 'Set up a new workspace in under a minute.'),
        React.createElement(Field, { label: 'Clinic name', placeholder: 'Brightpath Family Clinic', value: clinic, onChange: setClinic }),
        React.createElement(Field, { label: 'Your name', placeholder: 'Dr. Amelia Reyes', value: name, onChange: setName }),
        React.createElement(Field, { label: 'Email', type: 'email', placeholder: 'you@clinic.com', value: email, onChange: setEmail }),
        React.createElement(Field, { label: 'Password', type: 'password', placeholder: 'At least 12 characters', icon: 'lock', value: password, onChange: setPassword }),
        err && React.createElement('div', { role: 'alert', style: { padding: '10px 14px', borderRadius: 10, background: 'var(--danger-bg)', color: 'var(--danger)', fontSize: 13.5, marginBottom: 14 } }, err),
        React.createElement('label', { style: { display: 'flex', gap: 10, alignItems: 'flex-start', fontSize: 14, color: 'var(--ink-2)', margin: '4px 0 22px', cursor: 'pointer' } },
          React.createElement('button', { type: 'button', onClick: () => setAgree(a => !a), style: { width: 20, height: 20, borderRadius: 6, border: `1.5px solid ${agree ? 'var(--brand)' : 'var(--line-2)'}`, background: agree ? 'var(--brand)' : 'var(--surface)', display: 'grid', placeItems: 'center', flex: 'none', marginTop: 1, cursor: 'pointer' } },
            agree && React.createElement(Icon, { name: 'check', size: 13, color: '#fff' })),
          React.createElement('span', null, 'I agree to the ', React.createElement('b', { style: { color: 'var(--o-700)' } }, 'Business Associate Agreement'), ' on behalf of my clinic.'),
        ),
        React.createElement('button', { onClick: submit, disabled: !agree || busy, className: 'btn btn-primary', style: { width: '100%', justifyContent: 'center', padding: '13px 18px', fontSize: 14, opacity: agree && !busy ? 1 : 0.55, cursor: agree && !busy ? 'pointer' : 'not-allowed' } }, busy ? 'Creating clinic…' : 'Create clinic'),
        /* Google SSO sign-up — needs the clinic name + BAA, then the Google
         * profile supplies name/email. Shown only when configured. */
        window.FANONI_GOOGLE && React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 14, margin: '22px 0', color: 'var(--faint)', fontSize: 13 } },
          React.createElement('div', { style: { flex: 1, height: 1, background: 'var(--line)' } }), 'or', React.createElement('div', { style: { flex: 1, height: 1, background: 'var(--line)' } })),
        window.FANONI_GOOGLE && React.createElement('button', { disabled: busy, onClick: () => {
          if (busy) return;
          if (!clinic.trim()) { setErr('Enter your clinic name first.'); return; }
          if (!agree) { setErr('Please accept the Business Associate Agreement.'); return; }
          setBusy(true); setErr(null);
          window.fanoniAuth.googleSignUp({ clinicName: clinic.trim() })
            .then(() => go('dashboard'))
            .catch((e) => { setErr((e && e.message) || 'Google sign-up failed.'); setBusy(false); });
        }, className: 'btn btn-ghost', style: { width: '100%', justifyContent: 'center', padding: 14, fontSize: 15.5 } },
          React.createElement(Icon, { name: 'google', size: 19, stroke: 0 }), 'Sign up with Google'),
        React.createElement('p', { style: { textAlign: 'center', marginTop: 20, fontSize: 13.5, color: 'var(--muted)' } }, 'Already have an account? ',
          React.createElement('a', { onClick: () => go('signin'), style: { color: 'var(--o-700)', fontWeight: 600, cursor: 'pointer' } }, 'Sign in')),
      ),
    );
  }

  function SignIn({ go }) {
    const [remember, setRemember] = React.useState(true);
    /* live wiring (W1): controlled fields + real session via window.fanoniAuth.
     * Markup below is unchanged from the design. */
    const [email, setEmail] = React.useState('');
    const [password, setPassword] = React.useState('');
    const [busy, setBusy] = React.useState(false);
    const [err, setErr] = React.useState(null);
    const submit = () => {
      if (busy) return;
      const bridge = window.fanoniAuth;
      if (!bridge) { go('dashboard'); return; }
      setBusy(true); setErr(null);
      bridge.signIn(email, password)
        .then(() => go('dashboard'))
        .catch((e) => { setErr((e && e.message) || 'Sign-in failed.'); setBusy(false); });
    };
    return React.createElement(AuthSplit, null,
      React.createElement('div', { className: 'fade-up' },
        React.createElement('h2', { style: { fontSize: 24, fontWeight: 700, letterSpacing: '-0.01em' } }, 'Welcome back'),
        React.createElement('p', { style: { color: 'var(--muted)', marginTop: 8, marginBottom: 28 } }, 'Sign in to your Fanoni workspace.'),
        React.createElement(Field, { label: 'Email', type: 'email', id: 'email', value: email, onChange: setEmail }),
        React.createElement(Field, { label: 'Password', type: 'password', id: 'password', value: password, onChange: setPassword, icon: 'lock' }),
        React.createElement('div', { style: { display: 'flex', justifyContent: 'flex-end', marginTop: -10, marginBottom: 18 } },
          React.createElement('a', { onClick: () => go('forgot-password'), style: { fontSize: 13, fontWeight: 700, color: 'var(--o-700)', cursor: 'pointer' } }, 'Forgot password?')),
        err && React.createElement('div', { role: 'alert', style: { padding: '10px 14px', borderRadius: 10, background: 'var(--danger-bg)', color: 'var(--danger)', fontSize: 13.5, marginBottom: 14 } }, err),
        React.createElement('label', { style: { display: 'flex', gap: 10, alignItems: 'center', fontSize: 14.5, color: 'var(--ink-2)', margin: '4px 0 22px', cursor: 'pointer' } },
          React.createElement('button', { type: 'button', onClick: () => setRemember(r => !r), style: { width: 20, height: 20, borderRadius: 6, border: `1.5px solid ${remember ? 'var(--brand)' : 'var(--line-2)'}`, background: remember ? 'var(--brand)' : 'var(--surface)', display: 'grid', placeItems: 'center', flex: 'none', cursor: 'pointer' } },
            remember && React.createElement(Icon, { name: 'check', size: 13, color: '#fff' })),
          'Remember me on this device'),
        React.createElement('button', { onClick: submit, className: 'btn btn-primary', style: { width: '100%', justifyContent: 'center', padding: 15, fontSize: 16, opacity: busy ? 0.6 : 1 } }, busy ? 'Signing in…' : 'Sign in'),
        /* Google SSO — shown only when GIS + backend are both configured
         * (window.FANONI_GOOGLE, set by V2App). Real popup via window.fanoniAuth. */
        window.FANONI_GOOGLE && React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 14, margin: '22px 0', color: 'var(--faint)', fontSize: 13 } },
          React.createElement('div', { style: { flex: 1, height: 1, background: 'var(--line)' } }), 'or', React.createElement('div', { style: { flex: 1, height: 1, background: 'var(--line)' } })),
        window.FANONI_GOOGLE && React.createElement('button', { disabled: busy, onClick: () => {
          if (busy) return;
          setBusy(true); setErr(null);
          window.fanoniAuth.googleSignIn()
            .then(() => go('dashboard'))
            .catch((e) => {
              if (e && e.needsSignup) { setBusy(false); go('signup'); return; }
              setErr((e && e.message) || 'Google sign-in failed.'); setBusy(false);
            });
        }, className: 'btn btn-ghost', style: { width: '100%', justifyContent: 'center', padding: 14, fontSize: 15.5 } },
          React.createElement(Icon, { name: 'google', size: 19, stroke: 0 }), 'Continue with Google'),
        React.createElement('p', { style: { textAlign: 'center', marginTop: 20, fontSize: 14.5, color: 'var(--muted)' } }, 'New to Fanoni? ',
          React.createElement('a', { onClick: () => go('signup'), style: { color: 'var(--o-700)', fontWeight: 700, cursor: 'pointer' } }, 'Create a clinic')),
      ),
    );
  }

  Object.assign(window, { Landing, SignUp, SignIn, AuthSplit, AuthField: Field });
})();

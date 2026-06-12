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

  function Landing({ go }) {
    const feats = [
      { icon: 'mic',   title: 'Record the visit', body: 'One tap to capture the conversation, ambiently, in the background.' },
      { icon: 'fileText', title: 'It drafts the note', body: 'A structured SOAP note — coded, cited, and organized in seconds.' },
      { icon: 'check', title: 'Review & sign',  body: 'Skim the citations, fix anything, and sign. The chart is done.' },
    ];
    return React.createElement('div', { style: { minHeight: '100vh', position: 'relative', overflow: 'hidden',
      background: 'radial-gradient(1200px 700px at 80% -5%, var(--o-100), transparent 55%), radial-gradient(900px 600px at 5% 100%, var(--o-50), transparent 50%), var(--bg)' } },
      React.createElement(TopBar, { go }),
      React.createElement('div', { style: { maxWidth: 880, margin: '0 auto', padding: '150px 24px 80px', textAlign: 'center' } },
        React.createElement('div', { className: 'fade-up', style: { display: 'inline-flex', alignItems: 'center', gap: 8, background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 999, padding: '8px 16px', boxShadow: 'var(--sh-sm)', fontSize: 14, fontWeight: 600, color: 'var(--o-700)', whiteSpace: 'nowrap' } },
          React.createElement('span', { className: 'dot dot-pulse', style: { background: 'var(--brand)' } }), 'Ambient AI medical scribe'),
        React.createElement('h1', { className: 'serif fade-up', style: { fontSize: 'clamp(52px, 8vw, 96px)', lineHeight: 0.98, marginTop: 30, fontWeight: 600, letterSpacing: '-0.03em', animationDelay: '.05s' } },
          'The note writes', React.createElement('br'),
          React.createElement('span', { style: { color: 'var(--brand)', fontStyle: 'italic' } }, 'itself.')),
        React.createElement('p', { className: 'fade-up', style: { fontSize: 19, color: 'var(--ink-2)', maxWidth: 620, margin: '28px auto 0', lineHeight: 1.6, animationDelay: '.1s' } },
          'Record the visit. Fanoni transcribes the conversation and drafts a structured SOAP note — coded, cited, and ready for you to review and sign in seconds.'),
        React.createElement('div', { className: 'fade-up', style: { display: 'flex', gap: 14, justifyContent: 'center', marginTop: 40, flexWrap: 'wrap', animationDelay: '.15s' } },
          React.createElement('button', { onClick: () => go('signup'), className: 'btn btn-primary', style: { padding: '16px 26px', fontSize: 16, borderRadius: 14 } }, 'Create your clinic', React.createElement(Icon, { name: 'chevR', size: 18 })),
          React.createElement('button', { onClick: () => go('signin'), className: 'btn btn-ghost', style: { padding: '16px 26px', fontSize: 16, borderRadius: 14 } }, 'Sign in'),
        ),
        React.createElement('p', { className: 'fade-up', style: { marginTop: 22, fontSize: 14, color: 'var(--muted)', fontWeight: 600, animationDelay: '.2s' } },
          React.createElement('span', { style: { color: 'var(--o-600)' } }, 'HIPAA-shaped'), ' \u00b7 Multi-tenant \u00b7 No credit card to start'),
        React.createElement('div', { className: 'fade-up', style: { display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 18, marginTop: 72, textAlign: 'left', animationDelay: '.25s' } },
          feats.map((f, i) => React.createElement('div', { key: i, className: 'card', style: { padding: 24 } },
            React.createElement('div', { style: { width: 44, height: 44, borderRadius: 12, background: 'var(--o-50)', border: '1px solid var(--o-100)', display: 'grid', placeItems: 'center', marginBottom: 16 } },
              React.createElement(Icon, { name: f.icon, size: 22, color: 'var(--o-600)' })),
            React.createElement('h3', { style: { fontSize: 17, marginBottom: 7 } }, f.title),
            React.createElement('p', { style: { fontSize: 14.5, color: 'var(--ink-2)', lineHeight: 1.55 } }, f.body),
          )),
        ),
      ),
    );
  }

  function AuthSplit({ children }) {
    return React.createElement('div', { style: { minHeight: '100vh', display: 'grid', gridTemplateColumns: '1fr 1fr' } },
      React.createElement('div', { style: { background: 'var(--hero-grad)', color: '#fff', padding: 'clamp(40px, 6vw, 72px)', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', position: 'relative', overflow: 'hidden' } },
        React.createElement('div', { style: { position: 'absolute', inset: 0, background: 'radial-gradient(700px 400px at 80% 10%, rgba(255,255,255,.12), transparent 60%)' } }),
        React.createElement('div', { style: { position: 'relative' } }, React.createElement(Logo, { size: 36, light: true })),
        React.createElement('div', { style: { position: 'relative' } },
          React.createElement('h2', { className: 'serif', style: { fontSize: 'clamp(34px, 4vw, 50px)', lineHeight: 1.05, fontWeight: 600, letterSpacing: '-0.02em' } },
            'Documentation that', React.createElement('br'), 'disappears into the visit.'),
          React.createElement('p', { style: { fontSize: 17, lineHeight: 1.6, marginTop: 22, color: 'rgba(255,255,255,.85)', maxWidth: 440 } },
            'Ambient AI that listens, drafts a structured SOAP note, and hands it back ready to review & sign — so you can stay present with the patient in front of you.'),
        ),
        React.createElement('div', { style: { position: 'relative', display: 'flex', gap: 26, fontSize: 14, fontWeight: 600, color: 'rgba(255,255,255,.85)' } },
          React.createElement('span', { style: { display: 'flex', alignItems: 'center', gap: 8 } }, React.createElement(Icon, { name: 'shield', size: 17 }), 'HIPAA-shaped'),
          React.createElement('span', { style: { display: 'flex', alignItems: 'center', gap: 8 } }, React.createElement(Icon, { name: 'lock', size: 16 }), 'Encrypted & multi-tenant'),
        ),
      ),
      React.createElement('div', { style: { display: 'grid', placeItems: 'center', padding: 40, background: 'var(--bg)' } },
        React.createElement('div', { style: { width: '100%', maxWidth: 420 } }, children),
      ),
    );
  }

  function Field({ label, type = 'text', placeholder, value, onChange, icon, right, id }) {
    return React.createElement('div', { style: { marginBottom: 18 } },
      React.createElement('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 7 } },
        React.createElement('label', { className: 'label-eyebrow' }, label),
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
      setBusy(true); setErr(null);
      bridge.signUp({ clinicName: clinic, name, email, password })
        .then(() => go('dashboard'))
        .catch((e) => { setErr((e && e.message) || 'Sign-up failed.'); setBusy(false); });
    };
    return React.createElement(AuthSplit, null,
      React.createElement('div', { className: 'fade-up' },
        React.createElement('h2', { style: { fontSize: 30, fontWeight: 700, letterSpacing: '-0.02em' } }, 'Create your clinic'),
        React.createElement('p', { style: { color: 'var(--muted)', marginTop: 8, marginBottom: 28 } }, 'Set up a new workspace in under a minute.'),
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
        React.createElement('button', { onClick: submit, disabled: !agree || busy, className: 'btn btn-primary', style: { width: '100%', justifyContent: 'center', padding: 15, fontSize: 16, opacity: agree && !busy ? 1 : 0.55, cursor: agree && !busy ? 'pointer' : 'not-allowed' } }, busy ? 'Creating clinic…' : 'Create clinic'),
        React.createElement('p', { style: { textAlign: 'center', marginTop: 20, fontSize: 14.5, color: 'var(--muted)' } }, 'Already have an account? ',
          React.createElement('a', { onClick: () => go('signin'), style: { color: 'var(--o-700)', fontWeight: 700, cursor: 'pointer' } }, 'Sign in')),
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
        React.createElement('h2', { style: { fontSize: 30, fontWeight: 700, letterSpacing: '-0.02em' } }, 'Welcome back'),
        React.createElement('p', { style: { color: 'var(--muted)', marginTop: 8, marginBottom: 28 } }, 'Sign in to your clinic workspace.'),
        React.createElement(Field, { label: 'Email', type: 'email', id: 'email', value: email, onChange: setEmail }),
        React.createElement(Field, { label: 'Password', type: 'password', id: 'password', value: password, onChange: setPassword, icon: 'lock',
          right: React.createElement('a', { onClick: () => go('forgot-password'), style: { fontSize: 13, fontWeight: 700, color: 'var(--o-700)', cursor: 'pointer' } }, 'Forgot password?') }),
        err && React.createElement('div', { role: 'alert', style: { padding: '10px 14px', borderRadius: 10, background: 'var(--danger-bg)', color: 'var(--danger)', fontSize: 13.5, marginBottom: 14 } }, err),
        React.createElement('label', { style: { display: 'flex', gap: 10, alignItems: 'center', fontSize: 14.5, color: 'var(--ink-2)', margin: '4px 0 22px', cursor: 'pointer' } },
          React.createElement('button', { type: 'button', onClick: () => setRemember(r => !r), style: { width: 20, height: 20, borderRadius: 6, border: `1.5px solid ${remember ? 'var(--brand)' : 'var(--line-2)'}`, background: remember ? 'var(--brand)' : 'var(--surface)', display: 'grid', placeItems: 'center', flex: 'none', cursor: 'pointer' } },
            remember && React.createElement(Icon, { name: 'check', size: 13, color: '#fff' })),
          'Remember me on this device'),
        React.createElement('button', { onClick: submit, className: 'btn btn-primary', style: { width: '100%', justifyContent: 'center', padding: 15, fontSize: 16, opacity: busy ? 0.6 : 1 } }, busy ? 'Signing in…' : 'Sign in'),
        /* Google SSO button is a prototype stub (it faked a sign-in) —
         * hidden on production builds until GIS wiring lands. */
        !window.FANONI_LIVE_BUILD && React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 14, margin: '22px 0', color: 'var(--faint)', fontSize: 13 } },
          React.createElement('div', { style: { flex: 1, height: 1, background: 'var(--line)' } }), 'or', React.createElement('div', { style: { flex: 1, height: 1, background: 'var(--line)' } })),
        !window.FANONI_LIVE_BUILD && React.createElement('button', { onClick: () => go('dashboard'), className: 'btn btn-ghost', style: { width: '100%', justifyContent: 'center', padding: 14, fontSize: 15.5 } },
          React.createElement(Icon, { name: 'google', size: 19, stroke: 0 }), 'Continue with Google'),
        React.createElement('p', { style: { textAlign: 'center', marginTop: 20, fontSize: 14.5, color: 'var(--muted)' } }, 'New to Fanoni? ',
          React.createElement('a', { onClick: () => go('signup'), style: { color: 'var(--o-700)', fontWeight: 700, cursor: 'pointer' } }, 'Create a clinic')),
      ),
    );
  }

  Object.assign(window, { Landing, SignUp, SignIn, AuthSplit, AuthField: Field });
})();

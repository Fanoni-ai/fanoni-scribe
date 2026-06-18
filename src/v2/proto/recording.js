/* Live recording flow — consent → record → processing → draft */
(function () {
  const Icon = window.Icon, Avatar = window.Avatar, D = window.DATA;

  function bars(n, seed) { let s = seed, o = []; for (let i = 0; i < n; i++) { s = (s * 9301 + 49297) % 233280; o.push(0.25 + (s / 233280) * 0.75); } return o; }

  function LiveWave({ active }) {
    const [tick, setTick] = React.useState(0);
    React.useEffect(() => { if (!active) return; const id = setInterval(() => setTick(t => t + 1), 110); return () => clearInterval(id); }, [active]);
    const hs = bars(40, tick + 3);
    return React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 3, height: 64, justifyContent: 'center' } },
      hs.map((h, i) => React.createElement('div', { key: i, style: { width: 4, borderRadius: 99, height: `${(active ? h : 0.18) * 100}%`, background: active ? 'var(--brand)' : 'var(--o-150)', transition: 'height .12s ease' } })));
  }

  function RecordingFlow({ patientId, onClose, onComplete }) {
    const [step, setStep] = React.useState(patientId ? 'consent' : 'select');
    const [pid, setPid] = React.useState(patientId || null);
    const [consent, setConsent] = React.useState(false);
    const [paused, setPaused] = React.useState(false);
    const [secs, setSecs] = React.useState(0);
    const p = pid ? D.byId(pid) : null;

    React.useEffect(() => {
      if (step !== 'recording' || paused) return;
      const id = setInterval(() => setSecs(s => s + 1), 1000);
      return () => clearInterval(id);
    }, [step, paused]);
    React.useEffect(() => {
      if (step !== 'processing') return;
      const id = setTimeout(() => setStep('done'), 2600);
      return () => clearTimeout(id);
    }, [step]);

    const fmt = (x) => `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`;
    const shell = (children, w = 520) => React.createElement('div', { onClick: onClose, style: { position: 'fixed', inset: 0, zIndex: 70, background: 'rgba(15,23,42,.5)', backdropFilter: 'blur(2px)', display: 'grid', placeItems: 'center', padding: 24 } },
      React.createElement('div', { onClick: e => e.stopPropagation(), className: 'card fade-up', style: { width: w, maxWidth: '100%', padding: 28, boxShadow: 'var(--sh-lg)' } }, children));
    const head = (title, sub) => React.createElement('div', { style: { display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 18 } },
      React.createElement('div', null, React.createElement('h3', { style: { fontSize: 21, fontWeight: 700 } }, title), sub && React.createElement('p', { style: { color: 'var(--muted)', fontSize: 14, marginTop: 4 } }, sub)),
      React.createElement('button', { onClick: onClose, className: 'btn-quiet', style: { border: 'none', width: 32, height: 32, borderRadius: 8, display: 'grid', placeItems: 'center' } }, React.createElement(Icon, { name: 'x', size: 18, color: 'var(--muted)' })));

    if (step === 'select') return shell(React.createElement(React.Fragment, null,
      head('New visit', 'Who are you seeing?'),
      React.createElement('div', { style: { display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 360, overflowY: 'auto' } },
        D.patients.map(pt => React.createElement('button', { key: pt.id, onClick: () => { setPid(pt.id); setStep('consent'); }, style: {
          display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', borderRadius: 12, border: '1px solid var(--line-2)', background: 'var(--surface)', cursor: 'pointer', textAlign: 'left' },
          onMouseEnter: e => { e.currentTarget.style.borderColor = 'var(--o-300)'; e.currentTarget.style.background = 'var(--o-50)'; },
          onMouseLeave: e => { e.currentTarget.style.borderColor = 'var(--line-2)'; e.currentTarget.style.background = 'var(--surface)'; } },
          React.createElement(Avatar, { init: pt.init, size: 40 }),
          React.createElement('div', { style: { flex: 1 } },
            React.createElement('div', { style: { fontWeight: 600, fontSize: 14.5 } }, pt.name),
            React.createElement('div', { className: 'mono', style: { fontSize: 12, color: 'var(--muted)', marginTop: 2 } }, `${pt.sex} \u00b7 ${pt.age}y \u00b7 MRN ${pt.mrn}`)),
          React.createElement(Icon, { name: 'chevR', size: 16, color: 'var(--faint)' })))),
    ));

    if (step === 'setup') return shell(React.createElement(React.Fragment, null,
      head('Visit setup', 'Choose how this visit is documented.'),
      React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 12, padding: 16, borderRadius: 'var(--r)', background: 'var(--surface-2)', border: '1px solid var(--line)', marginBottom: 18 } },
        React.createElement(Avatar, { init: p.init, size: 44 }),
        React.createElement('div', null, React.createElement('div', { style: { fontWeight: 600, fontSize: 15 } }, p.name), React.createElement('div', { className: 'mono', style: { fontSize: 12.5, color: 'var(--muted)', marginTop: 2 } }, `MRN ${p.mrn} · ${p.sex} · ${p.age}y`))),
      React.createElement('div', { style: { display: 'flex', flexDirection: 'column', gap: 7, marginBottom: 18 } },
        React.createElement('div', { style: { fontSize: 12.5, fontWeight: 600, color: 'var(--ink-2)' } }, 'Documentation language'),
        React.createElement('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '13px 14px', borderRadius: 10, border: '1px solid var(--line-2)', background: 'var(--surface)', fontSize: 14.5, color: 'var(--ink)' } }, 'English (en)', React.createElement(Icon, { name: 'chevD', size: 14, color: 'var(--muted)' }))),
      React.createElement('div', { style: { display: 'flex', flexDirection: 'column', gap: 7, marginBottom: 24 } },
        React.createElement('div', { style: { fontSize: 12.5, fontWeight: 600, color: 'var(--ink-2)' } }, 'Interpreter'),
        React.createElement('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '13px 14px', borderRadius: 10, border: '1px solid var(--line-2)', background: 'var(--surface)', fontSize: 14.5, color: 'var(--ink)' } }, 'None — visit conducted in English', React.createElement(Icon, { name: 'chevD', size: 14, color: 'var(--muted)' }))),
      React.createElement('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: 12 } },
        React.createElement('button', { onClick: onClose, className: 'btn btn-ghost' }, 'Cancel'),
        React.createElement('button', { onClick: () => setStep('consent'), className: 'btn btn-primary' }, React.createElement(Icon, { name: 'mic', size: 16 }), 'Continue to consent')),
    ));

    if (step === 'consent') return shell(React.createElement(React.Fragment, null,
      head('Confirm consent', 'Recording requires the patient to be aware.'),
      React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px', borderRadius: 12, background: 'var(--surface-2)', border: '1px solid var(--line)', marginBottom: 18 } },
        React.createElement(Avatar, { init: p.init, size: 44 }),
        React.createElement('div', null, React.createElement('div', { style: { fontWeight: 600 } }, p.name), React.createElement('div', { className: 'mono', style: { fontSize: 12.5, color: 'var(--muted)', marginTop: 2 } }, `MRN ${p.mrn} \u00b7 ${p.sex} \u00b7 ${p.age}y`))),
      p.allergies.length > 0 && React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 10, padding: '12px 14px', borderRadius: 10, background: 'var(--warn-bg)', border: '1px solid var(--warn-line)', marginBottom: 18 } },
        React.createElement(Icon, { name: 'shieldAlert', size: 17, color: 'var(--warn)' }), React.createElement('span', { style: { fontSize: 13.5, color: 'var(--warn)' } }, `Allergies on file: ${p.allergies.join(', ')}`)),
      React.createElement('label', { onClick: () => setConsent(c => !c), style: { display: 'flex', gap: 11, alignItems: 'flex-start', cursor: 'pointer', marginBottom: 24 } },
        React.createElement('span', { style: { width: 20, height: 20, borderRadius: 6, border: `1.5px solid ${consent ? 'var(--brand)' : 'var(--line-2)'}`, background: consent ? 'var(--brand)' : 'var(--surface)', display: 'grid', placeItems: 'center', flex: 'none', marginTop: 1 } }, consent && React.createElement(Icon, { name: 'check', size: 13, color: '#fff' })),
        React.createElement('span', { style: { fontSize: 14, color: 'var(--ink-2)', lineHeight: 1.5 } }, 'I confirm the patient has been informed that this visit will be recorded for note-taking.')),
      React.createElement('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: 12 } },
        React.createElement('button', { onClick: onClose, className: 'btn btn-ghost' }, 'Cancel'),
        React.createElement('button', { onClick: () => consent && setStep('recording'), className: 'btn btn-primary', style: consent ? null : { opacity: .5, cursor: 'not-allowed' } }, React.createElement(Icon, { name: 'mic', size: 16 }), 'Start recording')),
    ));

    if (step === 'recording') return shell(React.createElement(React.Fragment, null,
      React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 12, marginBottom: 22 } },
        React.createElement(Avatar, { init: p.init, size: 40 }),
        React.createElement('div', { style: { flex: 1 } }, React.createElement('div', { style: { fontWeight: 600, fontSize: 15 } }, p.name), React.createElement('div', { style: { fontSize: 12.5, color: 'var(--muted)' } }, 'Recording in progress')),
        React.createElement('span', { className: 'badge', style: { color: 'var(--danger)', background: 'var(--danger-bg)', border: '1px solid var(--danger-line)' } }, React.createElement('span', { className: paused ? 'dot' : 'dot dot-pulse', style: { background: 'var(--danger)' } }), paused ? 'Paused' : 'Live')),
      React.createElement('div', { style: { textAlign: 'center', padding: '8px 0 4px' } }, React.createElement('div', { className: 'mono', style: { fontSize: 46, fontWeight: 700, letterSpacing: '-0.01em' } }, fmt(secs))),
      React.createElement('div', { style: { margin: '14px 0 26px' } }, React.createElement(LiveWave, { active: !paused })),
      React.createElement('div', { style: { display: 'flex', justifyContent: 'center', gap: 12 } },
        React.createElement('button', { onClick: () => setPaused(x => !x), className: 'btn btn-ghost', style: { padding: '12px 18px' } }, React.createElement(Icon, { name: paused ? 'play' : 'pause', size: 17 }), paused ? 'Resume' : 'Pause'),
        React.createElement('button', { onClick: () => setStep('processing'), className: 'btn btn-primary', style: { padding: '12px 18px' } }, React.createElement(Icon, { name: 'check', size: 17 }), 'Stop & generate')),
    ));

    if (step === 'processing') return shell(React.createElement('div', { style: { textAlign: 'center', padding: '24px 8px' } },
      React.createElement('div', { style: { width: 64, height: 64, margin: '0 auto 18px', borderRadius: '50%', border: '4px solid var(--o-100)', borderTopColor: 'var(--brand)', animation: 'spin 0.9s linear infinite' } }),
      React.createElement('h3', { style: { fontSize: 21, fontWeight: 700 } }, 'Generating note\u2026'),
      React.createElement('p', { style: { color: 'var(--muted)', fontSize: 14, marginTop: 18, lineHeight: 1.5 } }, `Transcribing the conversation and drafting a structured SOAP note for ${p.name}.`)),
    );

    // done
    return shell(React.createElement('div', { style: { textAlign: 'center', padding: '20px 8px' } },
      React.createElement('div', { style: { width: 64, height: 64, margin: '0 auto 18px', borderRadius: '50%', background: 'var(--o-50)', display: 'grid', placeItems: 'center' } }, React.createElement(Icon, { name: 'checkCircle', size: 32, color: 'var(--o-600)' })),
      React.createElement('h3', { style: { fontSize: 22, fontWeight: 700 } }, 'Draft is ready'),
      React.createElement('p', { style: { color: 'var(--muted)', marginTop: 8, lineHeight: 1.5 } }, `${fmt(secs)} recorded \u00b7 SOAP note drafted with citations and ICD-10 suggestions.`),
      React.createElement('div', { style: { display: 'flex', justifyContent: 'center', gap: 12, marginTop: 26 } },
        React.createElement('button', { onClick: onClose, className: 'btn btn-ghost' }, 'Close'),
        React.createElement('button', { onClick: onComplete, className: 'btn btn-primary' }, React.createElement(Icon, { name: 'arrowR', size: 16 }), 'Review draft'))),
    );
  }

  window.RecordingFlow = RecordingFlow;
})();

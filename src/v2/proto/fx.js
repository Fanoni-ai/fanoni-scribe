/* App-wide actions context + self-contained Toast host (event bus) */
(function () {
  const Icon = window.Icon;
  const bus = [];
  const emit = (title, opts) => bus.forEach(fn => fn(title, opts || {}));

  function ToastHost() {
    const [toasts, setToasts] = React.useState([]);
    React.useEffect(() => {
      const fn = (title, opts) => {
        const id = Math.random().toString(36).slice(2);
        setToasts(ts => [...ts, { id, title, body: opts.body, tone: opts.tone || 'success' }]);
        setTimeout(() => setToasts(ts => ts.filter(t => t.id !== id)), 4200);
      };
      bus.push(fn);
      return () => { const i = bus.indexOf(fn); if (i >= 0) bus.splice(i, 1); };
    }, []);
    const dismiss = (id) => setToasts(ts => ts.filter(t => t.id !== id));
    const tones = {
      success: { icon: 'checkCircle', fg: 'var(--o-700)', bd: 'var(--o-150)', bar: 'var(--o-500)' },
      info:    { icon: 'bell',        fg: 'var(--ink)',   bd: 'var(--line-2)', bar: 'var(--o-400)' },
      warn:    { icon: 'alert',       fg: '#9a6a12',      bd: '#eed9a8',       bar: '#c98a1e' },
    };
    return React.createElement('div', { role: 'status', 'aria-live': 'polite', 'aria-atomic': 'false', style: { position: 'fixed', bottom: 24, right: 24, zIndex: 95, display: 'flex', flexDirection: 'column', gap: 10, width: 340, maxWidth: 'calc(100vw - 32px)' } },
      toasts.map(t => {
        const tn = tones[t.tone] || tones.success;
        return React.createElement('div', { key: t.id, className: 'card fade-up', style: { display: 'flex', alignItems: 'flex-start', gap: 12, padding: '14px 16px', boxShadow: 'var(--sh-lg)', borderColor: tn.bd, overflow: 'hidden', position: 'relative' } },
          React.createElement('span', { style: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 4, background: tn.bar } }),
          React.createElement('div', { style: { width: 32, height: 32, borderRadius: 9, background: 'var(--o-50)', border: '1px solid var(--o-100)', display: 'grid', placeItems: 'center', flex: 'none' } },
            React.createElement(Icon, { name: tn.icon, size: 17, color: tn.fg })),
          React.createElement('div', { style: { flex: 1, minWidth: 0, paddingTop: 1 } },
            React.createElement('div', { style: { fontWeight: 600, fontSize: 14, color: 'var(--ink)' } }, t.title),
            t.body && React.createElement('div', { style: { fontSize: 13, color: 'var(--muted)', marginTop: 2, lineHeight: 1.45 } }, t.body)),
          React.createElement('button', { onClick: () => dismiss(t.id), className: 'btn-quiet', style: { border: 'none', width: 26, height: 26, borderRadius: 7, display: 'grid', placeItems: 'center', flex: 'none', marginTop: -2 } },
            React.createElement(Icon, { name: 'x', size: 15, color: 'var(--faint)' })),
        );
      }),
    );
  }

  const FxCtx = React.createContext({ toast: emit, startRecording: () => {}, openPatient: () => {}, go: () => {}, openVisit: () => {} });
  const useFx = () => React.useContext(FxCtx);

  Object.assign(window, { FxCtx, useFx, ToastHost, fanoniToast: emit });
})();

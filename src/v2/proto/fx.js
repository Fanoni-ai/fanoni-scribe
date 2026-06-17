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
      success: { icon: 'checkCircle', fg: 'var(--ok)',    bd: 'var(--ok-line)',   bar: 'var(--ok)' },
      info:    { icon: 'bell',        fg: 'var(--ink)',   bd: 'var(--line-2)',    bar: 'var(--brand)' },
      warn:    { icon: 'alert',       fg: 'var(--warn)',  bd: 'var(--warn-line)', bar: 'var(--warn)' },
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

  /* #79 — modal accessibility hook. Returns a ref to attach to the modal
   * surface. On mount: remember the previously-focused element, move focus
   * into the modal, and trap Tab inside it. On unmount: restore focus to
   * wherever the user was. Pair with the modal's own Escape handler. */
  const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
  function useModalFocus() {
    const ref = React.useRef(null);
    React.useEffect(() => {
      const node = ref.current;
      if (!node) return;
      const prev = document.activeElement;
      const visible = () => Array.prototype.slice.call(node.querySelectorAll(FOCUSABLE))
        .filter((el) => el.offsetParent !== null);
      const f0 = visible()[0];
      if (f0 && f0.focus) f0.focus();
      const onKey = (ev) => {
        if (ev.key !== 'Tab') return;
        const f = visible();
        if (!f.length) return;
        const first = f[0], last = f[f.length - 1];
        if (ev.shiftKey && document.activeElement === first) { ev.preventDefault(); last.focus(); }
        else if (!ev.shiftKey && document.activeElement === last) { ev.preventDefault(); first.focus(); }
      };
      node.addEventListener('keydown', onKey);
      return () => {
        node.removeEventListener('keydown', onKey);
        if (prev && prev.focus) { try { prev.focus(); } catch (e) { /* element gone */ } }
      };
    }, []);
    return ref;
  }

  Object.assign(window, { FxCtx, useFx, ToastHost, fanoniToast: emit, useModalFocus });
})();

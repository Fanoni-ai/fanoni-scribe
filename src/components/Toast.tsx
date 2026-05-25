/* Toast notifications — lightweight, accessible, no dependencies.
 *
 * Wraps the app in <ToastProvider> (in main.tsx). Any component can fire
 * a toast with the useToast() hook:
 *
 *   const toast = useToast();
 *   toast.success('Invite sent');
 *   toast.error('Could not save settings', { duration: 8000 });
 *
 * Design choices:
 *   - Bottom-right stack (matches GitHub/Vercel patterns; doesn't fight
 *     for attention with top-of-page banners we already use for "Resume
 *     setup" / system messages)
 *   - Auto-dismiss with a default 4s duration; manual close always available
 *   - role="status" for success/info, role="alert" for error/warning
 *     (per W3C ARIA live region guidance — alert is more interruptive)
 *   - prefers-reduced-motion disables slide-in animation
 *
 * No portal — we mount directly into the DOM tree. The fixed-position
 * container has high z-index but is event-transparent except for toasts.
 */
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';

export type ToastVariant = 'success' | 'error' | 'info' | 'warning';

export interface ToastItem {
  id:       string;
  variant:  ToastVariant;
  message:  string;
  /** Optional secondary line under the message (e.g. an undo hint or detail). */
  detail?:  string;
  /** Auto-dismiss after this many ms. 0 = sticky (manual close only). Default 4000. */
  duration: number;
}

interface ToastApi {
  push: (variant: ToastVariant, message: string, opts?: { detail?: string; duration?: number }) => string;
  success: (message: string, opts?: { detail?: string; duration?: number }) => string;
  error:   (message: string, opts?: { detail?: string; duration?: number }) => string;
  info:    (message: string, opts?: { detail?: string; duration?: number }) => string;
  warning: (message: string, opts?: { detail?: string; duration?: number }) => string;
  dismiss: (id: string) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    // Throw in dev so missing provider is obvious; fall back to console
    // in case the provider hasn't mounted yet (early-render race).
    if (typeof window !== 'undefined' && import.meta.env?.DEV) {
      throw new Error('useToast must be used inside <ToastProvider>');
    }
    return noopToastApi;
  }
  return ctx;
}

/* Fallback so a call outside the provider doesn't crash production. */
const noopToastApi: ToastApi = {
  push:    () => '',
  success: () => '',
  error:   () => '',
  info:    () => '',
  warning: () => '',
  dismiss: () => {},
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: string) => {
    setItems((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const push = useCallback((
    variant: ToastVariant,
    message: string,
    opts?: { detail?: string; duration?: number },
  ): string => {
    const id = `t-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const item: ToastItem = {
      id, variant, message,
      detail: opts?.detail,
      duration: opts?.duration ?? 4000,
    };
    setItems((prev) => [...prev, item]);
    return id;
  }, []);

  const api: ToastApi = {
    push,
    success: (m, o) => push('success', m, o),
    error:   (m, o) => push('error',   m, o),
    info:    (m, o) => push('info',    m, o),
    warning: (m, o) => push('warning', m, o),
    dismiss,
  };

  return (
    <ToastContext.Provider value={api}>
      {children}
      <ToastContainer items={items} onDismiss={dismiss} />
    </ToastContext.Provider>
  );
}

function ToastContainer({ items, onDismiss }: { items: ToastItem[]; onDismiss: (id: string) => void }) {
  if (items.length === 0) return null;
  return (
    <div
      className="toast-container"
      aria-live="polite"
      aria-atomic="false"
    >
      {items.map((t) => (
        <Toast key={t.id} item={t} onDismiss={() => onDismiss(t.id)} />
      ))}
    </div>
  );
}

function Toast({ item, onDismiss }: { item: ToastItem; onDismiss: () => void }) {
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (item.duration <= 0) return; // sticky
    timerRef.current = window.setTimeout(onDismiss, item.duration);
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, [item.duration, onDismiss]);

  // Pause the timer when the user hovers — accessibility win for users
  // who need more time to read.
  function pause() {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }
  function resume() {
    if (item.duration <= 0 || timerRef.current !== null) return;
    timerRef.current = window.setTimeout(onDismiss, item.duration);
  }

  // role=alert is more interruptive for SR users — reserve for error/warning.
  const role = item.variant === 'error' || item.variant === 'warning' ? 'alert' : 'status';

  return (
    <div
      className={`toast toast--${item.variant}`}
      role={role}
      onMouseEnter={pause}
      onMouseLeave={resume}
      onFocus={pause}
      onBlur={resume}
    >
      <span className="toast-icon" aria-hidden>{ICONS[item.variant]}</span>
      <div className="toast-body">
        <div className="toast-message">{item.message}</div>
        {item.detail && <div className="toast-detail">{item.detail}</div>}
      </div>
      <button
        type="button"
        className="toast-close"
        aria-label="Dismiss"
        onClick={onDismiss}
      >×</button>
    </div>
  );
}

const ICONS: Record<ToastVariant, string> = {
  success: '✓',
  error:   '!',
  info:    'i',
  warning: '!',
};

/* Shared loading / error / empty primitives. */
import type { ReactNode } from 'react';
import { ApiError } from '../lib/api';

export function Loading({ what = 'Loading…' }: { what?: string }) {
  return (
    <div style={{ padding: 'var(--s-7)', color: 'var(--text-3)', textAlign: 'center' }}>
      {what}
    </div>
  );
}

export function ErrorView({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const e = error as ApiError | Error;
  const message = e?.message ?? 'Something went wrong.';
  const status = e instanceof ApiError ? e.status : undefined;
  return (
    <div className="empty">
      <h3>{status === 404 ? 'Not found.' : 'Could not load.'}</h3>
      <p style={{ color: 'var(--text-3)' }}>{message}</p>
      {onRetry && <button className="btn btn--ghost btn-sm" onClick={onRetry} style={{ marginTop: 'var(--s-3)' }}>Try again</button>}
    </div>
  );
}

export function Empty({ title, hint }: { title: string; hint?: ReactNode }) {
  return (
    <div className="empty">
      <h3>{title}</h3>
      {hint && <p>{hint}</p>}
    </div>
  );
}

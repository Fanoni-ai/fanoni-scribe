/* Tiny formatters used by web pages. */

/* Em-dash placeholder rendered when duration is missing/NaN/negative. The
 * visit-detail audio player used to show `NaN:NaN` here when a visit had no
 * `duration_sec` (seeded visits, EHR imports, errored uploads) — #148. */
export const DURATION_PLACEHOLDER = '—:—';

export function fmtDuration(seconds: number | null | undefined): string {
  if (seconds == null || !Number.isFinite(seconds) || seconds < 0) return DURATION_PLACEHOLDER;
  const total = Math.floor(seconds);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function fmtMs(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms) || ms < 0) return DURATION_PLACEHOLDER;
  return fmtDuration(Math.floor(ms / 1000));
}

export function fmtDateTime(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString(undefined, {
    month: 'short', day: 'numeric',
    hour: 'numeric', minute: '2-digit',
  });
}

export function fmtDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    month: 'short', day: 'numeric', year: 'numeric',
  });
}

export function fmtTimeAgo(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime();
  const s = Math.floor(ms / 1000);
  if (s < 60)        return `${s}s ago`;
  if (s < 3600)      return `${Math.floor(s / 60)}m ago`;
  if (s < 86_400)    return `${Math.floor(s / 3600)}h ago`;
  if (s < 604_800)   return `${Math.floor(s / 86_400)}d ago`;
  return fmtDate(iso);
}

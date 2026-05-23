/* Mobile history / drafts list.
 *
 * Reached from Worklist → "Review" on the draft banner. Shows every visit
 * the current provider has worked on (drafts first, then signed), grouped
 * by date. Tapping a row jumps to /visit/:id/review.
 *
 * Replaces the PR-7 stub.
 */
import { useMemo } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { visits as visitsApi, type ApiVisit } from '../../lib/api';
import { useFetch } from '../../lib/use-fetch';
import { Loading, ErrorView, Empty } from '../../components/AsyncState';
import { StatusBadge } from '../../components/StatusBadge';

export function HistoryPage() {
  const navigate = useNavigate();
  const visits = useFetch('history:visits', () => visitsApi.list().then((r) => r.visits), []);
  const grouped = useMemo(() => groupByDay(visits.data ?? []), [visits.data]);

  // Desktop has a proper Visits table at /web/visits — bounce there.
  // (All hooks called above this line so the Rules of Hooks are satisfied.)
  const isDesktop = typeof window !== 'undefined' &&
    window.matchMedia('(min-width: 1024px)').matches;
  if (isDesktop) return <Navigate to="/web/visits" replace />;

  return (
    <div className="mobile-shell">
      <header className="mobile-header">
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => navigate('/web')}
        >← Dashboard</button>
        <div className="mobile-header__title">History</div>
        <span style={{ width: 56 }} />
      </header>

      <section className="mobile-content">
        {visits.loading ? <Loading what="Loading visits…" /> :
         visits.error   ? <ErrorView error={visits.error} onRetry={visits.refetch} /> :
         (visits.data ?? []).length === 0 ? (
           <Empty title="No visits yet." hint="Pick a patient from Worklist to record one." />
         ) : (
           <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--s-4)' }}>
             {grouped.map(({ label, rows }) => (
               <div key={label}>
                 <div className="worklist__section-label">{label}</div>
                 <ul className="history__list">
                   {rows.map((v) => (
                     <li key={v.id}>
                       <button
                         type="button"
                         className="history__row"
                         onClick={() => navigate(resumeRoute(v))}
                       >
                         <div className="history__row-main">
                           <div className="history__row-name">{v.patientName}</div>
                           <div className="text-3 t-small">
                             {fmtTime(v.startedAt)} · {v.chiefComplaint || '—'}
                           </div>
                           <div className="t-micro text-3" style={{ marginTop: 2 }}>
                             {resumeHint(v)}
                           </div>
                         </div>
                         <StatusBadge kind={badgeKind(v.status)}>{labelFor(v.status)}</StatusBadge>
                       </button>
                     </li>
                   ))}
                 </ul>
               </div>
             ))}
           </div>
         )}
      </section>
    </div>
  );
}

/* Where tapping a visit row should land you, based on how far along the
 * visit got. Consent is idempotent so resending in-progress visits there is
 * safe even if they've already signed. */
function resumeRoute(v: ApiVisit): string {
  switch (v.status) {
    case 'in-progress':
      // No audio yet → consent or record screen.
      return v.hasAudio ? `/web/visits/${v.id}/record` : `/web/visits/${v.id}/consent`;
    case 'processing':
    case 'draft':
    case 'signed':
    case 'error':
    case 'cancelled':
    default:
      // Send to the rich desktop visit-detail page (with audio player,
      // two-pane transcript+SOAP, ICD-10 panel, Sign & send for drafts).
      return `/web/visits/${v.id}`;
  }
}

function resumeHint(v: ApiVisit): string {
  switch (v.status) {
    case 'in-progress': return v.hasAudio ? 'Tap to re-run transcription' : 'Tap to resume — consent then record';
    case 'processing':  return 'Pipeline running — tap to watch';
    case 'draft':       return 'Tap to review & sign';
    case 'signed':      return 'Tap to view signed note';
    case 'error':       return 'Tap to inspect — pipeline failed';
    case 'cancelled':   return 'Cancelled';
    default:            return '';
  }
}

function badgeKind(status: ApiVisit['status']): 'draft' | 'ready' | 'live' {
  if (status === 'signed')    return 'ready';
  if (status === 'processing' || status === 'in-progress') return 'live';
  // 'error' + 'cancelled' fall through to 'draft' (muted) since StatusBadge
  // doesn't have a danger variant yet.
  return 'draft';
}

function labelFor(status: ApiVisit['status']): string {
  switch (status) {
    case 'in-progress': return 'In progress';
    case 'processing':  return 'Processing';
    case 'draft':       return 'Draft';
    case 'signed':      return 'Signed';
    case 'error':       return 'Error';
    case 'cancelled':   return 'Cancelled';
    default:            return status;
  }
}

function groupByDay(visits: ApiVisit[]): Array<{ label: string; rows: ApiVisit[] }> {
  // Drafts (any non-signed/cancelled) float to a "Needs review" group at the
  // top; everything else groups by calendar day, newest first.
  const drafts:  ApiVisit[] = [];
  const byDay:   Record<string, ApiVisit[]> = {};
  for (const v of visits) {
    if (v.status === 'draft' || v.status === 'error' || v.status === 'processing' || v.status === 'in-progress') {
      drafts.push(v);
    } else {
      const day = new Date(v.startedAt).toISOString().slice(0, 10);
      (byDay[day] ||= []).push(v);
    }
  }
  const groups: Array<{ label: string; rows: ApiVisit[] }> = [];
  if (drafts.length) groups.push({ label: `Needs review · ${drafts.length}`, rows: drafts });
  for (const day of Object.keys(byDay).sort().reverse()) {
    groups.push({ label: fmtDay(day), rows: byDay[day] });
  }
  return groups;
}

function fmtDay(iso: string): string {
  const d = new Date(iso + 'T00:00:00');
  const today = new Date(); today.setHours(0,0,0,0);
  const days = Math.round((today.getTime() - d.getTime()) / 86_400_000);
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  return d.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
}

function fmtTime(iso: string): string {
  return new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

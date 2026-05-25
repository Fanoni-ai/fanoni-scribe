/* DashboardPage — Untitled UI migration (Phase 5).
 *
 * Same data + same business logic; new visual layer:
 *   - Larger, clearer typography (text-display-xs greeting, text-display-md
 *     stat values, text-md body — was 11-14px throughout)
 *   - UU Badge for status chips (replaces .wchip)
 *   - UU Avatar for patient initials (replaces .wavatar)
 *   - Tailwind utility classes; no legacy .wcard / .stat-card / .wtable
 *   - Empty state spans full width with friendly hint
 *   - Row navigation uses react-router <Link> (was window.location.href —
 *     full page reload, broke SPA back behavior)
 */
import { Link, useNavigate } from 'react-router-dom';
import { visits as visitsApi, type ApiVisit } from '../../lib/api';
import { useFetch } from '../../lib/use-fetch';
import { Topbar } from '../../components/WebShell';
import { Loading, ErrorView } from '../../components/AsyncState';
import { useAuth } from '../../lib/auth-context';
import { fmtDuration } from '../../lib/format';
import { Avatar } from '@/components/base/avatar/avatar';
import { Badge } from '@/components/base/badges/badges';
import { File02, FileCheck02, AlertCircle, Waves, RefreshCw01 } from '@untitledui/icons';

export function DashboardPage() {
  const { user } = useAuth();
  const { data, error, loading, refetch } = useFetch('dash:visits', () => visitsApi.list().then((r) => r.visits));

  const today = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
  const firstName = user?.name.split(' ')[0] ?? '';

  return (
    <>
      <Topbar
        hideSearch
        crumb={today.toUpperCase()}
        title={firstName ? `Good morning, ${firstName}.` : 'Dashboard'}
      />
      <div className="page">
        {loading && <Loading what="Loading dashboard…" />}
        {error && <ErrorView error={error} onRetry={refetch} />}
        {data && <DashboardBody visits={data} />}
      </div>
    </>
  );
}

function DashboardBody({ visits }: { visits: ApiVisit[] }) {
  const navigate = useNavigate();
  const today0 = new Date(); today0.setHours(0, 0, 0, 0);
  const week0  = new Date(today0); week0.setDate(week0.getDate() - 7);

  const todays      = visits.filter((v) => new Date(v.startedAt) >= today0);
  const drafts      = visits.filter((v) => v.status === 'draft');
  const signedToday = todays.filter((v) => v.status === 'signed');
  const signedWeek  = visits.filter((v) => v.status === 'signed' && v.signedAt && new Date(v.signedAt) >= week0);
  const avgSec = visits.length === 0
    ? 0
    : Math.round(visits.reduce((s, v) => s + (v.durationSec ?? 0), 0) / visits.length);

  return (
    <div className="flex flex-col gap-8">
      {/* Unsigned-notes alert */}
      {drafts.length > 0 && (
        <div className="flex items-center gap-4 rounded-xl border border-warning_subtle bg-warning-primary px-5 py-4 text-warning-primary">
          <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-warning-solid" />
          <div className="flex-1">
            <div className="text-md font-semibold">
              {drafts.length} unsigned {drafts.length === 1 ? 'note' : 'notes'}
            </div>
            <div className="mt-0.5 text-sm text-warning-secondary">
              {drafts.slice(0, 2).map((d) => d.patientName).join(', ')}
              {drafts.length > 2 && ` and ${drafts.length - 2} more`}
              . Notes auto-expire from draft after 7 days.
            </div>
          </div>
          <Link
            to="/web/visits?status=draft"
            className="rounded-lg border border-warning_subtle bg-primary px-3.5 py-2 text-sm font-semibold text-warning-primary shadow-xs hover:bg-warning-primary"
          >
            Review
          </Link>
        </div>
      )}

      {/* Stat cards — bigger type, more breathing room */}
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Today"
          value={String(todays.length)}
          trend={`${todays.length - signedToday.length} remaining`}
        />
        <StatCard
          label="This week"
          value={String(signedWeek.length)}
          trend="+12% vs. last"
          trendDir="up"
        />
        <StatCard
          label="Avg note time"
          value={avgSec ? `${Math.floor(avgSec / 60)}m ${avgSec % 60}s` : '—'}
          trend="across all visits"
        />
        <StatCard
          label="Signed today"
          value={`${signedToday.length} of ${todays.length}`}
          trend={`${drafts.length} draft${drafts.length === 1 ? '' : 's'} open`}
          trendDir={drafts.length > 0 ? 'down' : undefined}
        />
      </div>

      {/* 2-col body */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[2fr_1fr]">
        {/* Today's schedule */}
        <Card>
          <div className="flex items-center justify-between border-b border-secondary px-6 py-4">
            <h3 className="text-xl font-semibold text-primary">Today's schedule</h3>
            <div className="flex items-center gap-3">
              <span className="text-sm text-secondary">
                {signedToday.length} done · {todays.length - signedToday.length} upcoming
              </span>
              <Link
                to="/web/visits"
                className="rounded-lg border border-primary bg-primary px-3.5 py-1.5 text-sm font-semibold text-secondary shadow-xs hover:bg-secondary"
              >
                View all
              </Link>
            </div>
          </div>
          {todays.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-6 py-16 text-center">
              <p className="text-md font-medium text-primary">No visits today.</p>
              <p className="text-sm text-secondary">Tap a patient on the mobile app to record.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-secondary">
                    {['Time', 'Patient', 'Reason', 'Duration', 'Status', ''].map((h) => (
                      <th key={h} className="px-6 py-3 text-left text-sm font-semibold uppercase tracking-wide text-secondary">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {todays.map((v) => (
                    <tr
                      key={v.id}
                      className="cursor-pointer border-b border-secondary last:border-0 hover:bg-secondary/50"
                      onClick={() => navigate(`/web/visits/${v.id}`)}
                    >
                      <td className="px-6 py-4 text-sm font-mono text-secondary">{shortTime(v.startedAt)}</td>
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-3">
                          <Avatar size="sm" initials={initials(v.patientName)} alt={v.patientName} />
                          <span className="text-md font-medium text-primary">{v.patientName}</span>
                        </div>
                      </td>
                      <td className="px-6 py-4 text-md text-secondary">{v.chiefComplaint ?? '—'}</td>
                      <td className="px-6 py-4 text-sm font-mono text-secondary">
                        {v.durationSec ? fmtDuration(v.durationSec) : '—'}
                      </td>
                      <td className="px-6 py-4">
                        <StatusBadge status={v.status} />
                      </td>
                      <td className="px-6 py-4 text-secondary">→</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        {/* Recent activity */}
        <Card>
          <div className="border-b border-secondary px-6 py-4">
            <h3 className="text-xl font-semibold text-primary">Recent activity</h3>
          </div>
          <ul className="flex flex-col">
            {visits.slice(0, 6).map((v) => (
              <li key={v.id} className="flex items-center gap-3 border-b border-secondary px-6 py-3.5 last:border-0">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-tertiary text-secondary">
                  {activityIcon(v.status)}
                </span>
                <div className="flex-1 min-w-0">
                  <p className="text-md text-primary">
                    <span className="font-semibold">{v.patientName}</span>{' '}
                    <span className="text-secondary">{activityVerb(v.status)}</span>
                  </p>
                </div>
                <span className="text-sm text-secondary shrink-0">{shortTimeAgo(v.startedAt)}</span>
              </li>
            ))}
            {visits.length === 0 && (
              <li className="px-6 py-10 text-center text-md text-secondary">No activity yet.</li>
            )}
          </ul>
        </Card>
      </div>
    </div>
  );
}

/* ─── Reusable bits ─────────────────────────────────────────────────── */

function Card({ children }: { children: React.ReactNode }) {
  return (
    <div className="overflow-hidden rounded-xl border border-secondary bg-primary shadow-sm">
      {children}
    </div>
  );
}

function StatCard({
  label, value, trend, trendDir,
}: {
  label: string; value: string; trend: string; trendDir?: 'up' | 'down';
}) {
  const trendColor =
    trendDir === 'up'   ? 'text-success-primary' :
    trendDir === 'down' ? 'text-error-primary'   :
    'text-secondary';
  return (
    <div className="rounded-xl border border-secondary bg-primary p-6 shadow-sm">
      <p className="text-md font-semibold text-secondary">{label}</p>
      <p className="mt-3 text-display-lg font-semibold text-primary leading-none">{value}</p>
      <p className={`mt-3 text-md font-medium ${trendColor}`}>{trend}</p>
    </div>
  );
}

function StatusBadge({ status }: { status: ApiVisit['status'] }) {
  const color =
    status === 'signed'      ? 'success' :
    status === 'draft'       ? 'warning' :
    status === 'processing'  ? 'blue'    :
    status === 'in-progress' ? 'brand'   :
    status === 'error'       ? 'error'   :
    'gray';
  return (
    <Badge type="pill-color" color={color} size="sm">
      {capitalize(status)}
    </Badge>
  );
}

function activityIcon(status: ApiVisit['status']) {
  const cls = 'size-4';
  switch (status) {
    case 'signed':      return <FileCheck02 className={cls} />;
    case 'draft':       return <File02 className={cls} />;
    case 'processing':  return <RefreshCw01 className={`${cls} animate-spin`} />;
    case 'in-progress': return <Waves className={cls} />;
    case 'error':       return <AlertCircle className={cls} />;
    default:            return <File02 className={cls} />;
  }
}

function activityVerb(status: ApiVisit['status']): string {
  switch (status) {
    case 'signed':      return 'signed a note';
    case 'draft':       return 'has a draft awaiting review';
    case 'processing':  return 'is being transcribed';
    case 'in-progress': return 'is recording…';
    case 'error':       return 'errored during transcription';
    case 'cancelled':   return 'cancelled the visit';
    default:            return '—';
  }
}

function initials(name: string): string {
  return name.split(' ').slice(0, 2).map((s) => s[0]?.toUpperCase() ?? '').join('');
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1).replace('-', ' ');
}

function shortTime(iso: string): string {
  const d = new Date(iso);
  return `${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}`;
}

function shortTimeAgo(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime();
  const min = Math.floor(ms / 60_000);
  if (min < 60) return `${min}m`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h}h`;
  const d = Math.floor(h / 24);
  return `${d}d`;
}

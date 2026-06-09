/* Dashboard — ported from design pack's web/screens-1.jsx.
 *
 *   • Greeting topbar with crumb
 *   • Unsigned-drafts alert bar (warning tone)
 *   • Four stat cards (Today, This week, Avg note time, Signed today)
 *   • 2/3 + 1/3 grid: Today's schedule table | Recent activity feed
 */
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { visits as visitsApi, type ApiVisit } from '../../lib/api';
import { useFetch } from '../../lib/use-fetch';
import { Topbar } from '../../components/WebShell';
import { Icon } from '../../components/Icon';
import { Loading, ErrorView, Empty } from '../../components/AsyncState';
import { useAuth } from '../../lib/auth-context';
import { fmtDuration } from '../../lib/format';

export function DashboardPage() {
  const { user } = useAuth();
  const { data, error, loading, refetch } = useFetch('dash:visits', () => visitsApi.list().then((r) => r.visits));

  const firstName = user?.name.split(' ')[0] ?? '';

  return (
    <>
      <Topbar hideSearch crumb="WORKSPACE" title="Dashboard" />
      <div className="page">
        {loading && <Loading what="Loading dashboard…" />}
        {error && <ErrorView error={error} onRetry={refetch} />}
        {data && <DashboardBody visits={data} firstName={firstName} />}
      </div>
    </>
  );
}

function greeting(): string {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}

function DashboardBody({ visits, firstName }: { visits: ApiVisit[]; firstName: string }) {
  const today0 = new Date(); today0.setHours(0, 0, 0, 0);
  const week0  = new Date(today0); week0.setDate(week0.getDate() - 7);

  const todays = visits.filter((v) => new Date(v.startedAt) >= today0);
  const drafts = visits.filter((v) => v.status === 'draft');
  const signedToday  = todays.filter((v) => v.status === 'signed');
  const signedWeek   = visits.filter((v) => v.status === 'signed' && v.signedAt && new Date(v.signedAt) >= week0);
  const avgSec = visits.length === 0 ? 0 : Math.round(visits.reduce((s, v) => s + (v.durationSec ?? 0), 0) / visits.length);

  const todayLabel = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  const pctSigned = todays.length === 0 ? 0 : Math.round((signedToday.length / todays.length) * 100);

  return (
    <>
      {/* Unsigned alert */}
      {drafts.length > 0 && (
        <div style={{
          background: 'var(--warning-bg)', border: '1px solid transparent',
          borderRadius: 12, padding: '14px 18px',
          display: 'flex', alignItems: 'center', gap: 14, marginBottom: 20,
        }}>
          <span style={{ width: 8, height: 8, borderRadius: 4, background: 'var(--warning)', flexShrink: 0 }} />
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--warning)' }}>
              {drafts.length} unsigned {drafts.length === 1 ? 'note' : 'notes'}
            </div>
            <div style={{ fontSize: 12, color: 'var(--fg-2)' }}>
              {drafts.slice(0, 2).map((d) => d.patientName).join(', ')}
              {drafts.length > 2 && ` and ${drafts.length - 2} more`}
              . Notes auto-expire from draft after 7 days.
            </div>
          </div>
          <Link to="/web/visits?status=draft" className="btn btn-sm" style={{
            background: 'transparent', border: '1px solid var(--warning)', color: 'var(--warning)',
          }}>Review</Link>
        </div>
      )}

      {/* Hero + 2x2 stats (V2 layout) */}
      <div style={{ display: 'grid', gridTemplateColumns: '1.15fr 1fr', gap: 20, alignItems: 'stretch' }}>
        <div className="dash-hero">
          <div className="hero-date">{todayLabel}</div>
          <h2>{greeting()},<br />{firstName ? `${firstName}.` : 'Doctor.'}</h2>
          <p className="hero-sub">
            {todays.length === 0
              ? 'No visits on the schedule yet — start one from a patient chart.'
              : `You have ${todays.length} ${todays.length === 1 ? 'visit' : 'visits'} on today's schedule. ${signedToday.length} signed so far${pctSigned >= 50 ? ' — nice pace.' : '.'}`}
          </p>
          <div className="hero-actions">
            <Link to="/web/patients" className="hero-btn"><Icon.Plus style={{ width: 16, height: 16 }} />New visit</Link>
            <Link to="/web/visits?status=draft" className="hero-btn ghost">Review drafts</Link>
          </div>
          <div className="hero-stats">
            <div className="hero-stat"><div className="n">{todays.length}</div><div className="l">Today</div></div>
            <div className="hero-stat"><div className="n">{signedToday.length}</div><div className="l">Signed</div></div>
            <div className="hero-stat"><div className="n">{signedWeek.length}</div><div className="l">This week</div></div>
          </div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gridTemplateRows: '1fr 1fr', gap: 16 }}>
          <StatCard icon={<Icon.Doc />}   label="Today's visits" value={todays.length}    trend={`${todays.length - signedToday.length} remaining`} pct={pctSigned} />
          <StatCard icon={<Icon.Trend />} label="This week"      value={signedWeek.length} trend="signed this week" pct={Math.min(100, signedWeek.length * 10)} />
          <StatCard icon={<Icon.Wave />}  label="Avg note time"  value={avgSec ? `${Math.floor(avgSec / 60)}m ${avgSec % 60}s` : '—'} trend="across all visits" pct={avgSec ? Math.min(100, Math.round(avgSec / 6)) : 0} />
          <StatCard icon={<Icon.Check />} label="Signed today"   value={`${signedToday.length}/${todays.length || 0}`} trend={`${drafts.length} draft${drafts.length === 1 ? '' : 's'} open`} trendDir={drafts.length > 0 ? 'down' : undefined} pct={pctSigned} />
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 24, marginTop: 24 }}>
        {/* Today's schedule */}
        <div className="wcard">
          <div className="wcard-head">
            <h3>Today's schedule</h3>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <span className="t-mono" style={{ fontSize: 11, color: 'var(--fg-3)' }}>
                {signedToday.length} done · {todays.length - signedToday.length} upcoming
              </span>
              <Link to="/web/visits" className="btn btn-sm">View all</Link>
            </div>
          </div>
          {todays.length === 0 ? (
            <Empty title="No visits today." hint="Tap a patient on the mobile app to record." />
          ) : (
            <table className="wtable">
              <thead><tr><th>Time</th><th>Patient</th><th>Reason</th><th>Duration</th><th>Status</th><th /></tr></thead>
              <tbody>
                {todays.map((v) => (
                  <tr key={v.id} className="row--link" onClick={() => (window.location.href = `/web/visits/${v.id}`)}>
                    <td className="t-mono" style={{ fontSize: 12 }}>{shortTime(v.startedAt)}</td>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <span className="wavatar">{initials(v.patientName)}</span>
                        {v.patientName}
                      </div>
                    </td>
                    <td style={{ color: 'var(--fg-2)' }}>{v.chiefComplaint ?? '—'}</td>
                    <td className="t-mono" style={{ fontSize: 12, color: 'var(--fg-2)' }}>{v.durationSec ? fmtDuration(v.durationSec) : '—'}</td>
                    <td><span className={`wchip ${v.status}`}>{capitalize(v.status)}</span></td>
                    <td style={{ width: 24 }}><Icon.ChevR style={{ color: 'var(--fg-4)', width: 16, height: 16 }} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Activity */}
        <div className="wcard">
          <div className="wcard-head"><h3>Recent activity</h3></div>
          <div className="wcard-body">
            {visits.slice(0, 6).map((v) => (
              <div key={v.id} className="activity-row">
                <div className="act-icon">{activityIcon(v.status)}</div>
                <div className="act-text">
                  <strong>{v.patientName}</strong>{' '}{activityVerb(v.status)}
                </div>
                <div className="act-time">{shortTimeAgo(v.startedAt)}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}

function StatCard({ icon, label, value, trend, trendDir, pct }: {
  icon?: ReactNode; label: string; value: string | number; trend: string;
  trendDir?: 'up' | 'down'; pct?: number;
}) {
  return (
    <div className="stat-card">
      {icon && <div className="stat-ico">{icon}</div>}
      <div className="stat-label">{label}</div>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 }}>
        <span className="stat-value">{value}</span>
      </div>
      <div className={'stat-trend ' + (trendDir || '')}>{trend}</div>
      {pct != null && <div className="stat-bar"><span style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} /></div>}
    </div>
  );
}

function activityIcon(status: ApiVisit['status']) {
  switch (status) {
    case 'signed':      return <Icon.Check />;
    case 'draft':       return <Icon.Doc />;
    case 'processing':  return <Icon.Wave />;
    case 'in-progress': return <Icon.Mic />;
    case 'error':       return <Icon.X />;
    default:            return <Icon.Doc />;
  }
}

function activityVerb(status: ApiVisit['status']): string {
  switch (status) {
    case 'signed':      return 'signed and sent';
    case 'draft':       return 'note drafted';
    case 'processing':  return 'is processing…';
    case 'in-progress': return 'is recording…';
    case 'error':       return 'errored during transcription';
    case 'cancelled':   return 'cancelled';
  }
}

function initials(name: string): string {
  return name.split(' ').map((p) => p[0]).join('').slice(0, 2).toUpperCase();
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function shortTime(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

function shortTimeAgo(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime();
  const m = Math.floor(ms / 60_000);
  if (m < 1)    return 'just now';
  if (m < 60)   return `${m}m`;
  if (m < 1440) return `${Math.floor(m / 60)}h`;
  return `${Math.floor(m / 1440)}d`;
}

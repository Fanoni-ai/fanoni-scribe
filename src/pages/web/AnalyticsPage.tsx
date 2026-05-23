/* Analytics — "Your week" dashboard.
 *
 * Tier 4 gap #05. The KPI tiles + week / month metrics now pull from
 * /api/analytics/dashboard (real Postgres aggregates) instead of being
 * client-side reductions over the visits list. Top ICD-10 codes +
 * provider utilization still aggregate client-side over the visits list
 * — fine for tenants with <500 lifetime visits; will move server-side
 * when we paginate that endpoint.
 */
import { Topbar } from '../../components/WebShell';
import { Icon } from '../../components/Icon';
import {
  analytics as analyticsApi,
  visits as visitsApi,
  type ApiAnalyticsDashboard,
  type ApiVisit,
} from '../../lib/api';
import { useFetch } from '../../lib/use-fetch';
import { Loading, ErrorView } from '../../components/AsyncState';

const DOW_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function AnalyticsPage() {
  const dash    = useFetch('analytics:dashboard', () => analyticsApi.dashboard());
  const visits  = useFetch('analytics:visits',    () => visitsApi.list().then((r) => r.visits));

  return (
    <>
      <Topbar
        hideSearch
        crumb="WORKSPACE"
        title="Analytics"
        action={<div style={{ display: 'flex', gap: 8 }}>
          <button className="btn btn-sm">Last 30 days <Icon.ChevD style={{ width: 12, height: 12 }} /></button>
          <button className="btn btn-sm">Export</button>
        </div>}
      />
      <div className="page">
        {dash.loading && <Loading what="Loading analytics…" />}
        {dash.error && <ErrorView error={dash.error} onRetry={dash.refetch} />}
        {dash.data && (
          <Body
            d={dash.data}
            visits={visits.data ?? []}
            visitsLoading={visits.loading}
          />
        )}
      </div>
    </>
  );
}

function Body({ d, visits, visitsLoading }: { d: ApiAnalyticsDashboard; visits: ApiVisit[]; visitsLoading: boolean }) {
  // Server-side weekly KPIs.
  const signedRatePct = d.weekCount === 0 ? 0 : Math.round((d.weekSigned / d.weekCount) * 100);

  // Client-side ICD-10 + provider aggregation (over all visits).
  const icdCounts = new Map<string, { count: number; display: string }>();
  for (const v of visits) {
    for (const c of v.soap?.icd10 ?? []) {
      const e = icdCounts.get(c.code) ?? { count: 0, display: c.display };
      e.count++;
      icdCounts.set(c.code, e);
    }
  }
  const topIcd = [...icdCounts.entries()].sort((a, b) => b[1].count - a[1].count).slice(0, 6);

  const providers = new Map<string, number>();
  for (const v of visits) providers.set(v.providerName, (providers.get(v.providerName) ?? 0) + 1);
  const utilization = [...providers.entries()].sort((a, b) => b[1] - a[1]);
  const maxProv = utilization.length === 0 ? 1 : utilization[0][1];

  // Pre-fill all 7 days so the chart bars are stable even on light days.
  const dowMap = new Map(d.byDayOfWeek.map((e) => [e.dow, e.count]));
  const maxDow = Math.max(1, ...d.byDayOfWeek.map((e) => e.count));

  return (
    <>
      {/* TODAY + WEEK */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 16 }}>
        <Mini label="Today's visits" value={d.todayCount} sub={`${d.todaySigned} signed · ${d.todayInProgress} in progress`} />
        <Mini label="This week"      value={d.weekCount} sub={`${d.weekSigned} signed · ${signedRatePct}%`} />
        <Mini label="Avg visit length"     value={fmtDurationOrDash(d.avgDurationSecMonth)} sub="past 30 days" />
        <Mini label="Avg note turnaround"  value={fmtDurationOrDash(d.avgNoteTimeSecMonth)} sub="recording end → signed" />
      </div>

      {/* PATIENT MIX + ERRORS */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 16, marginTop: 16 }}>
        <Mini label="Unique patients" value={d.uniquePatientsMonth} sub="past 30 days" />
        <Mini label="New patients"    value={d.newPatientsMonth}    sub="past 30 days" />
        <Mini label="Drafts open"     value={d.weekDrafts}          sub="this week" />
        <Mini label="Errors"          value={d.weekErrors}          sub="this week"
              tone={d.weekErrors > 0 ? 'warn' : undefined} />
      </div>

      {/* DAY OF WEEK BAR CHART */}
      <div className="wcard" style={{ marginTop: 24 }}>
        <div className="wcard-head"><h3>By day of week · past 30 days</h3></div>
        <div className="wcard-body" style={{ paddingTop: 12 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 12, alignItems: 'end', minHeight: 140 }}>
            {DOW_LABELS.map((label, i) => {
              const count = dowMap.get(i) ?? 0;
              const pct = Math.round((count / maxDow) * 100);
              return (
                <div key={i} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
                  <div style={{ flex: 1, width: '100%', display: 'flex', alignItems: 'flex-end' }}>
                    <div style={{
                      width: '100%',
                      height: `${pct}%`,
                      minHeight: count > 0 ? 4 : 0,
                      background: count > 0 ? 'var(--blue-500)' : 'var(--surface-2)',
                      borderRadius: '4px 4px 0 0',
                    }} />
                  </div>
                  <div className="t-mono" style={{ fontSize: 11, color: 'var(--fg-3)' }}>{label}</div>
                  <div className="t-mono" style={{ fontSize: 11, fontWeight: 600 }}>{count}</div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* TOP REASONS */}
      {d.topReasons.length > 0 && (
        <div className="wcard" style={{ marginTop: 24 }}>
          <div className="wcard-head"><h3>Top chief complaints · past 30 days</h3></div>
          <div className="wcard-body">
            {d.topReasons.map((r, i) => {
              const max = Math.max(...d.topReasons.map((x) => x.count));
              const pct = Math.round((r.count / max) * 100);
              return (
                <div key={r.reason} style={{ padding: '10px 0', borderTop: i ? '1px solid var(--hairline)' : 'none' }}>
                  <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 6 }}>
                    <span style={{ fontSize: 13 }}>{r.reason}</span>
                    <span className="t-mono" style={{ fontSize: 11, color: 'var(--fg-3)' }}>{r.count}</span>
                  </div>
                  <div style={{ height: 5, borderRadius: 3, background: 'var(--surface-2)', overflow: 'hidden' }}>
                    <div style={{ width: pct + '%', height: '100%', background: 'var(--sage-500)', borderRadius: 3 }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ICD-10 + PROVIDER UTILIZATION (client-side over all visits) */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24, marginTop: 24 }}>
        <div className="wcard">
          <div className="wcard-head"><h3>Top ICD-10 codes</h3></div>
          <div className="wcard-body" style={{ paddingTop: 4 }}>
            {visitsLoading ? <div style={{ fontSize: 13, color: 'var(--fg-3)' }}>Loading…</div> :
              topIcd.length === 0 ? <div style={{ fontSize: 13, color: 'var(--fg-3)' }}>No ICD-10 codes yet.</div> :
              topIcd.map(([code, e], i) => (
                <div key={code} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0', borderTop: i ? '1px solid var(--hairline)' : 'none' }}>
                  <code style={{ fontFamily: 'var(--font-mono)', background: 'var(--surface-2)', padding: '2px 8px', borderRadius: 999, fontSize: 11, fontWeight: 500 }}>{code}</code>
                  <span style={{ flex: 1, fontSize: 13, color: 'var(--fg-2)' }}>{e.display}</span>
                  <span className="t-mono" style={{ fontSize: 12, color: 'var(--fg-3)' }}>{e.count}</span>
                </div>
              ))}
          </div>
        </div>

        <div className="wcard">
          <div className="wcard-head"><h3>Provider utilization</h3></div>
          <div className="wcard-body">
            {visitsLoading ? <div style={{ fontSize: 13, color: 'var(--fg-3)' }}>Loading…</div> :
              utilization.length === 0 ? <div style={{ fontSize: 13, color: 'var(--fg-3)' }}>No data.</div> :
              utilization.map(([name, n]) => {
                const pct = Math.round((n / maxProv) * 100);
                return (
                  <div key={name} style={{ padding: '10px 0', borderTop: '1px solid var(--hairline)' }}>
                    <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 6 }}>
                      <span style={{ fontSize: 13, fontWeight: 500 }}>{name}</span>
                      <span className="t-mono" style={{ fontSize: 11, color: 'var(--fg-3)' }}>{n} visit{n === 1 ? '' : 's'} · {pct}%</span>
                    </div>
                    <div style={{ height: 6, borderRadius: 3, background: 'var(--surface-2)', overflow: 'hidden' }}>
                      <div style={{ width: pct + '%', height: '100%', background: 'var(--blue-500)', borderRadius: 3 }} />
                    </div>
                  </div>
                );
              })}
          </div>
        </div>
      </div>
    </>
  );
}

function Mini({ label, value, sub, tone }: {
  label: string;
  value: string | number;
  sub?: string;
  tone?: 'warn';
}) {
  return (
    <div className="stat-card" style={tone === 'warn' ? { borderColor: 'var(--warning)' } : undefined}>
      <div className="stat-label">{label}</div>
      <div className="stat-value" style={tone === 'warn' ? { color: 'var(--warning)' } : undefined}>{value}</div>
      {sub && <div className="stat-trend">{sub}</div>}
    </div>
  );
}

function fmtDurationOrDash(seconds: number | null): string {
  if (seconds === null || seconds === 0) return '—';
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  if (m === 0) return `${s}s`;
  return `${m}m ${String(s).padStart(2, '0')}s`;
}

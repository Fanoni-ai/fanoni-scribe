/* Analytics — ported from web/screens-3.jsx Analytics.
 * Computes from the live visits dataset where possible; falls back to
 * placeholder values for "vs previous period" deltas until we have history.
 */
import { Topbar } from '../../components/WebShell';
import { Icon } from '../../components/Icon';
import { visits as visitsApi, type ApiVisit } from '../../lib/api';
import { useFetch } from '../../lib/use-fetch';
import { Loading, ErrorView } from '../../components/AsyncState';

export function AnalyticsPage() {
  const { data, error, loading, refetch } = useFetch('analytics:visits', () => visitsApi.list().then((r) => r.visits));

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
        {loading && <Loading what="Loading analytics…" />}
        {error && <ErrorView error={error} onRetry={refetch} />}
        {data && <Body visits={data} />}
      </div>
    </>
  );
}

function Body({ visits }: { visits: ApiVisit[] }) {
  const totalVisits = visits.length;
  const totalDuration = visits.reduce((s, v) => s + (v.durationSec ?? 0), 0);
  const avgRecording = totalVisits === 0 ? 0 : Math.round(totalDuration / totalVisits);
  const signed = visits.filter((v) => v.status === 'signed');
  const sameDay = signed.filter((v) => v.signedAt && new Date(v.signedAt).toDateString() === new Date(v.startedAt).toDateString());
  const sameDayRate = signed.length === 0 ? 0 : Math.round((sameDay.length / signed.length) * 100);

  // Aggregate ICD-10 codes from all SOAP notes
  const icdCounts = new Map<string, { count: number; display: string }>();
  for (const v of visits) {
    for (const c of v.soap?.icd10 ?? []) {
      const e = icdCounts.get(c.code) ?? { count: 0, display: c.display };
      e.count++;
      icdCounts.set(c.code, e);
    }
  }
  const topIcd = [...icdCounts.entries()].sort((a, b) => b[1].count - a[1].count).slice(0, 6);

  // Provider utilization
  const providers = new Map<string, number>();
  for (const v of visits) providers.set(v.providerName, (providers.get(v.providerName) ?? 0) + 1);
  const utilization = [...providers.entries()].sort((a, b) => b[1] - a[1]);
  const maxProv = utilization.length === 0 ? 1 : utilization[0][1];

  return (
    <>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 16 }}>
        <Mini icon={<Icon.Doc style={{ width: 19, height: 19 }} />}   label="Total visits"         value={totalVisits} sub="all-time" />
        <Mini icon={<Icon.Wave style={{ width: 19, height: 19 }} />}  label="Avg recording"        value={fmtDuration(avgRecording)} sub={totalVisits > 0 ? `${totalVisits} visits` : '—'} />
        <Mini icon={<Icon.Check style={{ width: 19, height: 19 }} />} label="Signed rate"          value={`${Math.round((signed.length / Math.max(1, totalVisits)) * 100)}%`} sub={`${signed.length} signed`} />
        <Mini icon={<Icon.Trend style={{ width: 19, height: 19 }} />} label="Same-day sign"        value={`${sameDayRate}%`} sub={`${sameDay.length} of ${signed.length}`} />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24, marginTop: 24 }}>
        <div className="wcard">
          <div className="wcard-head"><h3>Top ICD-10 codes</h3></div>
          <div className="wcard-body" style={{ paddingTop: 4 }}>
            {topIcd.length === 0 ? <div style={{ fontSize: 13, color: 'var(--fg-3)' }}>No ICD-10 codes yet.</div> : topIcd.map(([code, e], i) => {
              const maxIcd = topIcd[0][1].count;
              return (
                <div key={code} style={{ padding: '10px 0', borderTop: i ? '1px solid var(--border)' : 'none' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 8 }}>
                    <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--fg-3)', width: 14 }}>{i + 1}</span>
                    <code style={{ fontFamily: 'var(--font-mono)', background: 'var(--brand-tint)', border: '1px solid var(--brand-tint-2)', color: 'var(--blue-700)', padding: '3px 8px', borderRadius: 7, fontSize: 12, fontWeight: 600 }}>{code}</code>
                    <span style={{ flex: 1, fontSize: 14, color: 'var(--fg-2)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{e.display}</span>
                    <span style={{ fontWeight: 700, fontSize: 15 }}>{e.count}</span>
                  </div>
                  <div style={{ height: 8, borderRadius: 999, background: 'var(--surface-2)', overflow: 'hidden', marginLeft: 26 }}>
                    <div style={{ width: `${Math.round((e.count / maxIcd) * 100)}%`, height: '100%', borderRadius: 999, background: 'linear-gradient(90deg, var(--o-400), var(--o-600))' }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="wcard">
          <div className="wcard-head"><h3>Provider utilization</h3></div>
          <div className="wcard-body">
            {utilization.length === 0 ? <div style={{ fontSize: 13, color: 'var(--fg-3)' }}>No data.</div> : utilization.map(([name, n]) => {
              const pct = Math.round((n / maxProv) * 100);
              return (
                <div key={name} style={{ padding: '10px 0', borderTop: '1px solid var(--hairline)' }}>
                  <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 6 }}>
                    <span style={{ fontSize: 13, fontWeight: 500 }}>{name}</span>
                    <span className="t-mono" style={{ fontSize: 11, color: 'var(--fg-3)' }}>{n} visit{n === 1 ? '' : 's'} · {pct}%</span>
                  </div>
                  <div style={{ height: 8, borderRadius: 999, background: 'var(--surface-2)', overflow: 'hidden' }}>
                    <div style={{ width: pct + '%', height: '100%', background: 'linear-gradient(90deg, var(--o-300), var(--o-500))', borderRadius: 999 }} />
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

function Mini({ icon, label, value, sub }: { icon: React.ReactNode; label: string; value: string | number; sub?: string }) {
  return (
    <div className="stat-card" style={{ alignItems: 'center', textAlign: 'center', gap: 4 }}>
      <div className="stat-ico" style={{ marginBottom: 6 }}>{icon}</div>
      <div className="stat-value" style={{ fontSize: 26 }}>{value}</div>
      <div className="stat-label">{label}</div>
      {sub && <div className="stat-trend">{sub}</div>}
    </div>
  );
}

function fmtDuration(seconds: number): string {
  if (seconds === 0) return '—';
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

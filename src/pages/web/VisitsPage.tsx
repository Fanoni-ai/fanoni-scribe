/* Visits list — ported from web/screens-1.jsx VisitsList. */
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { visits as visitsApi, type ApiVisit } from '../../lib/api';
import { useFetch } from '../../lib/use-fetch';
import { Topbar } from '../../components/WebShell';
import { Icon } from '../../components/Icon';
import { Loading, ErrorView, Empty } from '../../components/AsyncState';
import { fmtDuration } from '../../lib/format';

type Filter = 'all' | 'draft' | 'signed' | 'error';

export function VisitsPage() {
  const [params, setParams] = useSearchParams();
  const initial = (params.get('status') as Filter) ?? 'all';
  const [filter, setFilter] = useState<Filter>(initial);

  const { data, error, loading, refetch } = useFetch(
    `visits:${filter}`,
    () => visitsApi.list(filter === 'all' ? undefined : { status: filter as ApiVisit['status'] }).then((r) => r.visits),
    [filter],
  );

  function setFilterAndUrl(f: Filter) {
    setFilter(f);
    const next = new URLSearchParams(params);
    if (f === 'all') next.delete('status');
    else next.set('status', f);
    setParams(next, { replace: true });
  }

  return (
    <>
      <Topbar
        hideSearch
        crumb="WORKSPACE"
        title="Visits"
        action={<div style={{ display: 'flex', gap: 8 }}>
          <button className="btn btn-sm">Export</button>
          <Link to="/worklist" className="btn btn-primary btn-sm">New visit</Link>
        </div>}
      />
      <div className="page">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
          <div className="pill-tabs">
            {(['all', 'draft', 'signed', 'error'] as const).map((k) => (
              <button key={k} onClick={() => setFilterAndUrl(k)} className={filter === k ? 'active' : ''}>
                {k === 'all' ? 'All' : capitalize(k) + 's'}
              </button>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn btn-sm">Last 7 days <Icon.ChevD style={{ width: 12, height: 12 }} /></button>
            <button className="btn btn-sm">All providers <Icon.ChevD style={{ width: 12, height: 12 }} /></button>
          </div>
        </div>

        <div className="wcard">
          {loading ? <Loading what="Loading visits…" /> :
           error ? <ErrorView error={error} onRetry={refetch} /> :
           (data ?? []).length === 0 ? <Empty title="No visits match." hint="Try clearing filters." /> : (
            <table className="wtable">
              <thead><tr><th>Date</th><th>Patient</th><th>Reason</th><th>Provider</th><th>Duration</th><th>Status</th><th /></tr></thead>
              <tbody>
                {(data ?? []).map((v) => {
                  const d = new Date(v.startedAt);
                  return (
                    <tr key={v.id} className="row--link" onClick={() => (window.location.href = `/web/visits/${v.id}`)}>
                      <td>
                        <div className="t-mono" style={{ fontSize: 12 }}>{d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</div>
                        <div style={{ fontSize: 11, color: 'var(--fg-3)' }}>{shortDate(d)}</div>
                      </td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <span className="wavatar">{initials(v.patientName)}</span>
                          {v.patientName}
                        </div>
                      </td>
                      <td style={{ color: 'var(--fg-2)' }}>{v.chiefComplaint ?? '—'}</td>
                      <td style={{ color: 'var(--fg-2)' }}>{v.providerName}</td>
                      <td className="t-mono" style={{ fontSize: 12, color: 'var(--fg-2)' }}>{v.durationSec ? fmtDuration(v.durationSec) : '—'}</td>
                      <td><span className={`wchip ${v.status}`}>{capitalize(v.status)}</span></td>
                      <td style={{ width: 24 }}><Icon.ChevR style={{ color: 'var(--fg-4)', width: 16, height: 16 }} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </>
  );
}

function initials(name: string): string {
  return name.split(' ').map((p) => p[0]).join('').slice(0, 2).toUpperCase();
}
function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
function shortDate(d: Date): string {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const yesterday = new Date(today); yesterday.setDate(today.getDate() - 1);
  const that0 = new Date(d); that0.setHours(0, 0, 0, 0);
  if (that0.getTime() === today.getTime())     return 'Today';
  if (that0.getTime() === yesterday.getTime()) return 'Yesterday';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

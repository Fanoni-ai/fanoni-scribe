/* VisitsPage — Untitled UI migration with accessibility-first typography.
 *
 * Bigger text + higher contrast for older clinicians (text-md baseline,
 * font-semibold on patient name + status, UU Badge for status chips,
 * UU Avatar for patient initials).
 *
 * Functionality preserved:
 *   - Filter pill-tabs: All / Drafts / Signeds / Errors
 *   - ?status= URL query param (filter persists on back/forward)
 *   - Row navigation now uses SPA navigate() (was window.location.href —
 *     full reload, broke back-button behavior)
 *   - Topbar actions: Export (stub), New visit
 *
 * Date-range + provider filter buttons remain as stubs — wired later.
 */
import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { visits as visitsApi, type ApiVisit } from '../../lib/api';
import { useFetch } from '../../lib/use-fetch';
import { Topbar } from '../../components/WebShell';
import { Loading, ErrorView } from '../../components/AsyncState';
import { fmtDuration } from '../../lib/format';
import { Avatar } from '@/components/base/avatar/avatar';
import { Badge } from '@/components/base/badges/badges';
import { ChevronDown, Download01 } from '@untitledui/icons';

type Filter = 'all' | 'draft' | 'signed' | 'error';

export function VisitsPage() {
  const navigate = useNavigate();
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
        action={
          <div className="flex items-center gap-3">
            <button
              type="button"
              className="inline-flex items-center gap-2 rounded-lg border border-primary bg-primary px-4 py-2.5 text-md font-semibold text-secondary shadow-xs hover:bg-secondary"
            >
              <Download01 className="size-4" />
              Export
            </button>
            <Link
              to="/worklist"
              className="rounded-lg bg-brand-solid px-4 py-2.5 text-md font-semibold text-white shadow-sm hover:bg-brand-solid_hover"
            >
              + New visit
            </Link>
          </div>
        }
      />
      <div className="page">
        <div className="flex flex-col gap-6">
          {/* Filter row */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <FilterTabs filter={filter} onChange={setFilterAndUrl} />
            <div className="flex items-center gap-3">
              <button
                type="button"
                className="inline-flex items-center gap-2 rounded-lg border border-primary bg-primary px-4 py-2.5 text-md font-medium text-secondary shadow-xs hover:bg-secondary"
              >
                Last 7 days
                <ChevronDown className="size-4 text-tertiary" />
              </button>
              <button
                type="button"
                className="inline-flex items-center gap-2 rounded-lg border border-primary bg-primary px-4 py-2.5 text-md font-medium text-secondary shadow-xs hover:bg-secondary"
              >
                All providers
                <ChevronDown className="size-4 text-tertiary" />
              </button>
            </div>
          </div>

          {/* Visits table */}
          <Card>
            {loading ? (
              <div className="p-6"><Loading what="Loading visits…" /></div>
            ) : error ? (
              <div className="p-6"><ErrorView error={error} onRetry={refetch} /></div>
            ) : (data ?? []).length === 0 ? (
              <div className="px-6 py-16 text-center">
                <p className="text-md font-medium text-primary">No visits match.</p>
                <p className="mt-1 text-md text-secondary">
                  {filter === 'all'
                    ? 'Visits will appear here once your team records them.'
                    : `No ${filter} visits. Try a different filter.`}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-secondary">
                      {['Date', 'Patient', 'Reason', 'Provider', 'Duration', 'Status', ''].map((h) => (
                        <th key={h} className="px-6 py-4 text-left text-sm font-semibold uppercase tracking-wide text-secondary">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {(data ?? []).map((v) => {
                      const d = new Date(v.startedAt);
                      return (
                        <tr
                          key={v.id}
                          className="cursor-pointer border-b border-secondary last:border-0 hover:bg-secondary/40"
                          onClick={() => navigate(`/web/visits/${v.id}`)}
                        >
                          <td className="px-6 py-5">
                            <div className="text-md font-mono font-semibold text-primary">
                              {d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}
                            </div>
                            <div className="mt-0.5 text-md text-secondary">{shortDate(d)}</div>
                          </td>
                          <td className="px-6 py-5">
                            <div className="flex items-center gap-3">
                              <Avatar size="md" initials={initials(v.patientName)} alt={v.patientName} />
                              <span className="text-md font-semibold text-primary">{v.patientName}</span>
                            </div>
                          </td>
                          <td className="px-6 py-5 text-md text-secondary">{v.chiefComplaint ?? '—'}</td>
                          <td className="px-6 py-5 text-md font-medium text-secondary">{v.providerName}</td>
                          <td className="px-6 py-5 text-md font-mono text-secondary">
                            {v.durationSec ? fmtDuration(v.durationSec) : '—'}
                          </td>
                          <td className="px-6 py-5">
                            <StatusBadge status={v.status} />
                          </td>
                          <td className="px-6 py-5 text-tertiary text-lg">→</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}

/* ─── Reusable bits ─────────────────────────────────────────────────── */

function FilterTabs({ filter, onChange }: { filter: Filter; onChange: (f: Filter) => void }) {
  const tabs: { id: Filter; label: string }[] = [
    { id: 'all',    label: 'All' },
    { id: 'draft',  label: 'Drafts' },
    { id: 'signed', label: 'Signed' },
    { id: 'error',  label: 'Errors' },
  ];
  return (
    <div className="inline-flex rounded-lg border border-primary bg-primary p-1 shadow-xs">
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          onClick={() => onChange(t.id)}
          className={`rounded-md px-4 py-2 text-md font-semibold transition-colors ${
            filter === t.id
              ? 'bg-secondary text-primary shadow-xs'
              : 'text-secondary hover:bg-secondary/60 hover:text-primary'
          }`}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  return (
    <div className="overflow-hidden rounded-xl border border-secondary bg-primary shadow-sm">
      {children}
    </div>
  );
}

function StatusBadge({ status }: { status: ApiVisit['status'] }) {
  const color: 'success' | 'warning' | 'blue' | 'brand' | 'error' | 'gray' =
    status === 'signed'      ? 'success' :
    status === 'draft'       ? 'warning' :
    status === 'processing'  ? 'blue'    :
    status === 'in-progress' ? 'brand'   :
    status === 'error'       ? 'error'   :
    'gray';
  return (
    <Badge type="pill-color" color={color} size="md">
      {capitalize(status)}
    </Badge>
  );
}

function initials(name: string): string {
  return name.split(' ').map((p) => p[0]).join('').slice(0, 2).toUpperCase();
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1).replace('-', ' ');
}

function shortDate(d: Date): string {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const yesterday = new Date(today); yesterday.setDate(today.getDate() - 1);
  const that0 = new Date(d); that0.setHours(0, 0, 0, 0);
  if (that0.getTime() === today.getTime())     return 'Today';
  if (that0.getTime() === yesterday.getTime()) return 'Yesterday';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

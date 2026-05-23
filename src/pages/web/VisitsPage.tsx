/* Visits list — table + filter + multi-select bulk actions.
 *
 * Tier 4 gap #07 (visits bulk). The "Select" CTA toggles a checkbox
 * column on the table; selecting one or more rows reveals a toolbar
 * with "Cancel selected" + "Export CSV" actions. Bulk cancel calls
 * POST /api/visits/bulk/cancel which skips already-signed visits and
 * reports per-id outcomes (so we can show "3 cancelled, 1 already
 * signed" instead of failing the whole request).
 */
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { visits as visitsApi, type ApiVisit, ApiError } from '../../lib/api';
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
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkMsg, setBulkMsg] = useState<string | null>(null);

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
    // Clear selection when filter changes — IDs in the previous view
    // may not be in the new view.
    setSelected(new Set());
  }

  function toggleSelectMode() {
    setSelectMode((m) => !m);
    setSelected(new Set());
    setBulkMsg(null);
  }

  function toggleRow(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  // "Select all" — only includes cancellable rows (not signed / not already cancelled).
  const cancellable = (data ?? []).filter((v) => v.status !== 'signed' && v.status !== 'cancelled');
  function toggleAll() {
    setSelected((prev) => {
      if (prev.size === cancellable.length && cancellable.length > 0) return new Set();
      return new Set(cancellable.map((v) => v.id));
    });
  }

  async function bulkCancel() {
    if (selected.size === 0) return;
    if (!confirm(`Cancel ${selected.size} visit${selected.size === 1 ? '' : 's'}? Signed visits will be skipped. This writes to the audit log.`)) return;
    setBulkBusy(true);
    setBulkMsg(null);
    try {
      const res = await visitsApi.bulkCancel([...selected]);
      const parts = [`${res.cancelled.length} cancelled`];
      if (res.skipped.length) parts.push(`${res.skipped.length} skipped (already signed/cancelled)`);
      if (res.notFound.length) parts.push(`${res.notFound.length} not found`);
      setBulkMsg(parts.join(' · '));
      setSelected(new Set());
      void refetch();
    } catch (err) {
      setBulkMsg(err instanceof ApiError ? err.message : 'Bulk cancel failed');
    } finally {
      setBulkBusy(false);
    }
  }

  function exportCsv() {
    const ids = selected.size > 0 ? [...selected] : (data ?? []).map((v) => v.id);
    if (ids.length === 0) return;
    // Build a client-side CSV from the current rows + selection. No
    // backend endpoint needed — we already have the data in memory.
    const rows = (data ?? []).filter((v) => ids.includes(v.id));
    const header = ['id', 'patient', 'mrn', 'reason', 'provider', 'status', 'duration_sec', 'started_at', 'signed_at'];
    const csv = [
      header.join(','),
      ...rows.map((v) => [
        v.id,
        csvEsc(v.patientName),
        csvEsc(v.patientMrn ?? ''),
        csvEsc(v.chiefComplaint ?? ''),
        csvEsc(v.providerName),
        v.status,
        v.durationSec ?? '',
        v.startedAt,
        v.signedAt ?? '',
      ].join(',')),
    ].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `visits-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const allSelected = selected.size > 0 && selected.size === cancellable.length;
  const someSelected = selected.size > 0 && !allSelected;

  return (
    <>
      <Topbar
        hideSearch
        crumb="WORKSPACE"
        title="Visits"
        action={<div style={{ display: 'flex', gap: 8 }}>
          <button
            className={`btn btn-sm${selectMode ? ' btn-blue' : ''}`}
            onClick={toggleSelectMode}
          >
            {selectMode ? 'Done' : 'Select'}
          </button>
          <button className="btn btn-sm" onClick={exportCsv}>Export CSV</button>
          <Link to="/web/today" className="btn btn-primary btn-sm">New visit</Link>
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

        {selectMode && selected.size > 0 && (
          <div className="bulk-toolbar">
            <span className="bulk-toolbar__count">
              <strong>{selected.size}</strong> selected
            </span>
            <button
              className="btn btn-sm"
              onClick={bulkCancel}
              disabled={bulkBusy}
              style={{ color: 'var(--danger)' }}
            >
              {bulkBusy ? 'Cancelling…' : `Cancel ${selected.size}`}
            </button>
            <button className="btn btn-sm" onClick={exportCsv}>Export selected</button>
            <button className="btn btn-ghost btn-sm" onClick={() => setSelected(new Set())}>
              Clear
            </button>
          </div>
        )}
        {bulkMsg && (
          <div className="bulk-toolbar__msg" role="status">{bulkMsg}</div>
        )}

        <div className="wcard">
          {loading ? <Loading what="Loading visits…" /> :
           error ? <ErrorView error={error} onRetry={refetch} /> :
           (data ?? []).length === 0 ? <Empty title="No visits match." hint="Try clearing filters." /> : (
            <table className="wtable">
              <thead>
                <tr>
                  {selectMode && (
                    <th style={{ width: 40 }}>
                      <input
                        type="checkbox"
                        checked={allSelected}
                        ref={(el) => { if (el) el.indeterminate = someSelected; }}
                        onChange={toggleAll}
                        aria-label={allSelected ? 'Deselect all' : 'Select all cancellable'}
                      />
                    </th>
                  )}
                  <th>Date</th><th>Patient</th><th>Reason</th><th>Provider</th><th>Duration</th><th>Status</th><th />
                </tr>
              </thead>
              <tbody>
                {(data ?? []).map((v) => {
                  const d = new Date(v.startedAt);
                  const isTerminal = v.status === 'signed' || v.status === 'cancelled';
                  const isSelected = selected.has(v.id);
                  const onRowClick = selectMode
                    ? () => { if (!isTerminal) toggleRow(v.id); }
                    : () => { window.location.href = `/web/visits/${v.id}`; };
                  return (
                    <tr
                      key={v.id}
                      className="row--link"
                      onClick={onRowClick}
                      style={{
                        background: isSelected ? 'var(--blue-50)' : undefined,
                        opacity: selectMode && isTerminal ? 0.5 : 1,
                        cursor: selectMode && isTerminal ? 'not-allowed' : 'pointer',
                      }}
                    >
                      {selectMode && (
                        <td onClick={(e) => e.stopPropagation()} style={{ width: 40 }}>
                          <input
                            type="checkbox"
                            checked={isSelected}
                            disabled={isTerminal}
                            onChange={() => toggleRow(v.id)}
                            aria-label={`Select visit for ${v.patientName}`}
                          />
                        </td>
                      )}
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

function csvEsc(v: string): string {
  if (/[",\n]/.test(v)) return `"${v.replace(/"/g, '""')}"`;
  return v;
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

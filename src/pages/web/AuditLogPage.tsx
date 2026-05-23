/* Audit log — ported from web/screens-3.jsx Audit. */
import { useState } from 'react';
import { audit as auditApi } from '../../lib/api';
import { useFetch } from '../../lib/use-fetch';
import { Topbar } from '../../components/WebShell';
import { Icon } from '../../components/Icon';
import { Loading, ErrorView, Empty } from '../../components/AsyncState';
import { fmtDateTime } from '../../lib/format';

const ACTION_LABELS: Record<string, string> = {
  'visit.created':     'started recording',
  'visit.recorded':    'recorded',
  'visit.transcribed': 'drafted',
  'visit.signed':      'signed and sent',
  'visit.edited':      'edited',
  'visit.viewed':      'viewed',
  'visit.cancelled':   'cancelled',
  'audio.uploaded':    'uploaded audio',
  'audio.played':      'played audio',
  'patient.created':   'created patient',
  'patient.viewed':    'viewed patient',
  'patient.updated':   'updated patient',
  'team.invited':      'invited',
  'team.role-changed': 'changed role',
  'login.success':     'signed in',
  'login.failure':     'sign-in failed',
  'logout.success':    'signed out',
  'token.refreshed':   'refreshed session',
  'export.audit-log':  'exported audit log',
};

export function AuditLogPage() {
  const [outcome, setOutcome] = useState<'all' | 'success' | 'failure'>('all');
  const [query, setQuery] = useState('');

  const { data, error, loading, refetch } = useFetch(
    `audit:${outcome}`,
    () => auditApi.list({ outcome: outcome === 'all' ? undefined : outcome, limit: 500 }).then((r) => r.events),
    [outcome],
  );

  const events = (data ?? []).filter((e) => {
    if (!query) return true;
    const q = query.toLowerCase();
    return (
      (e.actorName ?? '').toLowerCase().includes(q) ||
      (e.targetLabel ?? '').toLowerCase().includes(q) ||
      (ACTION_LABELS[e.action] ?? e.action).toLowerCase().includes(q)
    );
  });

  return (
    <>
      <Topbar
        hideSearch
        crumb="ADMIN"
        title="Audit log"
        action={<a href={auditApi.exportCsvUrl()} download className="btn btn-sm">Export CSV</a>}
      />
      <div className="page">
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 16 }}>
          <div style={{
            display: 'inline-flex', alignItems: 'center', gap: 8,
            height: 32, padding: '0 12px',
            background: 'var(--surface)', border: '1px solid var(--border)',
            borderRadius: 8, color: 'var(--fg-3)', fontSize: 13, minWidth: 320,
          }}>
            <Icon.Search style={{ width: 14, height: 14 }} />
            <input
              placeholder="Filter by actor, action, target"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              style={{ background: 'transparent', border: 'none', outline: 'none', fontSize: 13, color: 'var(--fg)', flex: 1, fontFamily: 'inherit' }}
            />
          </div>
          <div className="pill-tabs">
            {(['all', 'success', 'failure'] as const).map((k) => (
              <button key={k} onClick={() => setOutcome(k)} className={outcome === k ? 'active' : ''}>
                {k === 'all' ? 'All' : k.charAt(0).toUpperCase() + k.slice(1)}
              </button>
            ))}
          </div>
          <span style={{ marginLeft: 'auto', fontSize: 12, color: 'var(--fg-3)' }}>
            HIPAA-compliant · retained for 7 years
          </span>
        </div>

        <div className="wcard">
          {loading ? <Loading what="Loading audit log…" /> :
           error ? <ErrorView error={error} onRetry={refetch} /> :
           events.length === 0 ? <Empty title="No matching events." /> : (
            <table className="wtable">
              <thead><tr><th>Timestamp</th><th>Actor</th><th>Action</th><th>Target</th><th>Source</th><th>Outcome</th></tr></thead>
              <tbody>
                {events.map((e) => (
                  <tr key={e.id}>
                    <td className="t-mono" style={{ fontSize: 12, color: 'var(--fg-2)' }}>{fmtDateTime(e.at)}</td>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span className="wavatar" style={{ width: 22, height: 22, fontSize: 9 }}>
                          {e.actorName ? initials(e.actorName) : '—'}
                        </span>
                        {e.actorName ?? <span style={{ color: 'var(--fg-4)' }}>—</span>}
                      </div>
                    </td>
                    <td style={{ color: 'var(--fg-2)' }}>{ACTION_LABELS[e.action] ?? e.action}</td>
                    <td>{e.targetLabel ?? e.targetId ?? <span style={{ color: 'var(--fg-4)' }}>—</span>}</td>
                    <td className="t-mono" style={{ fontSize: 11, color: 'var(--fg-3)' }}>{e.ip ?? '—'}</td>
                    <td>
                      <span className={`wchip ${e.outcome === 'success' ? 'signed' : 'error'}`}>
                        {capitalize(e.outcome)}
                      </span>
                    </td>
                  </tr>
                ))}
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

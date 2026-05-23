/* Patients list — ported from web/screens-2.jsx Patients. */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { patients as patientsApi } from '../../lib/api';
import { useFetch } from '../../lib/use-fetch';
import { Topbar } from '../../components/WebShell';
import { Icon } from '../../components/Icon';
import { Loading, ErrorView, Empty } from '../../components/AsyncState';
import { fmtDate } from '../../lib/format';

export function PatientsPage() {
  const [query, setQuery] = useState('');
  const { data, error, loading, refetch } = useFetch(
    `patients:${query}`,
    () => patientsApi.list(query || undefined).then((r) => r.patients),
    [query],
  );

  return (
    <>
      <Topbar
        hideSearch
        crumb="WORKSPACE"
        title="Patients"
        action={<button className="btn btn-primary btn-sm" disabled title="Add via API for now"><Icon.Plus style={{ width: 14, height: 14 }} /> Add patient</button>}
      />
      <div className="page">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
          <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            <div style={{
              display: 'inline-flex', alignItems: 'center', gap: 8,
              height: 32, padding: '0 12px',
              background: 'var(--surface)', border: '1px solid var(--border)',
              borderRadius: 8, color: 'var(--fg-3)', fontSize: 13, minWidth: 320,
            }}>
              <Icon.Search style={{ width: 14, height: 14 }} />
              <input
                placeholder="Search by name, DOB, or MRN"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                style={{ background: 'transparent', border: 'none', outline: 'none', fontSize: 13, color: 'var(--fg)', flex: 1, fontFamily: 'inherit' }}
              />
            </div>
            <span style={{ fontSize: 13, color: 'var(--fg-3)' }}>
              {(data?.length ?? 0)} patient{(data?.length ?? 0) === 1 ? '' : 's'}
            </span>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn btn-sm">All providers <Icon.ChevD style={{ width: 12, height: 12 }} /></button>
            <button className="btn btn-sm">Sort: Recent <Icon.ChevD style={{ width: 12, height: 12 }} /></button>
          </div>
        </div>

        <div className="wcard">
          {loading ? <Loading what="Loading patients…" /> :
           error ? <ErrorView error={error} onRetry={refetch} /> :
           (data ?? []).length === 0 ? <Empty title="No patients found." hint="Create one via POST /api/patients." /> : (
            <table className="wtable">
              <thead><tr><th>Patient</th><th>Conditions</th><th>Last visit</th><th>Allergies</th><th /></tr></thead>
              <tbody>
                {(data ?? []).map((p) => (
                  <tr key={p.id} className="row--link" onClick={() => (window.location.href = `/web/patients/${p.id}`)}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        <span className="wavatar" style={{ width: 32, height: 32, fontSize: 12 }}>{initials(p.name)}</span>
                        <div>
                          <Link to={`/web/patients/${p.id}`} style={{ fontWeight: 500, color: 'inherit' }}>{p.name}</Link>
                          <div style={{ fontSize: 11, color: 'var(--fg-3)' }}>
                            {p.sex ?? '—'} · {p.age ?? '—'} · MRN {p.mrn}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td style={{ color: 'var(--fg-2)' }}>{p.problems.length === 0 ? '—' : p.problems.join(', ')}</td>
                    <td style={{ color: 'var(--fg-2)' }}>{p.lastVisitAt ? fmtDate(p.lastVisitAt) : '—'}</td>
                    <td style={{ color: 'var(--fg-2)' }}>{p.allergies.length === 0 ? 'NKDA' : p.allergies.join(', ')}</td>
                    <td style={{ width: 24 }}><Icon.ChevR style={{ color: 'var(--fg-4)', width: 16, height: 16 }} /></td>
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

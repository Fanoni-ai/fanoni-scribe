/* Team — ported from web/screens-2.jsx Team. */
import { team as teamApi } from '../../lib/api';
import { useFetch } from '../../lib/use-fetch';
import { Topbar } from '../../components/WebShell';
import { Icon } from '../../components/Icon';
import { Loading, ErrorView, Empty } from '../../components/AsyncState';
import { fmtDate } from '../../lib/format';

export function TeamPage() {
  const { data, error, loading, refetch } = useFetch('team', () => teamApi.list().then((r) => r.team));

  const counts = {
    total: data?.length ?? 0,
    pending: 0,
    roles: data ? new Set(data.map((m) => m.role)).size : 0,
  };

  return (
    <>
      <Topbar
        hideSearch
        crumb="WORKSPACE"
        title="Team"
        action={<button className="btn btn-primary btn-sm" disabled title="Invite arrives in PR 6">
          <Icon.Plus style={{ width: 14, height: 14 }} /> Invite
        </button>}
      />
      <div className="page">
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 16, marginBottom: 24 }}>
          <Mini label="Members"        value={counts.total} />
          <Mini label="Pending invites" value={counts.pending} />
          <Mini label="Roles in use"   value={counts.roles} />
          <Mini label="Seats"          value={`${counts.total} / 25`} />
        </div>

        <div className="wcard">
          <div className="wcard-head"><h3>Members</h3></div>
          {loading ? <Loading what="Loading team…" /> :
           error ? <ErrorView error={error} onRetry={refetch} /> :
           (data ?? []).length === 0 ? <Empty title="No team members." /> : (
            <table className="wtable">
              <thead><tr><th>Member</th><th>Role</th><th>Last active</th><th>Joined</th><th /></tr></thead>
              <tbody>
                {(data ?? []).map((m) => (
                  <tr key={m.id}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        <span className="wavatar" style={{ width: 32, height: 32, fontSize: 12 }}>{initials(m.name)}</span>
                        <div>
                          <div style={{ fontWeight: 500 }}>{m.name}</div>
                          <div style={{ fontSize: 11, color: 'var(--fg-3)' }}>{m.email}</div>
                        </div>
                      </div>
                    </td>
                    <td style={{ color: 'var(--fg-2)' }}>{m.role}</td>
                    <td style={{ color: 'var(--fg-3)', fontSize: 12 }}>
                      {m.lastLoginAt ? relDate(m.lastLoginAt) : <span style={{ color: 'var(--fg-4)' }}>never</span>}
                    </td>
                    <td className="t-mono" style={{ fontSize: 12, color: 'var(--fg-2)' }}>{fmtDate(m.createdAt)}</td>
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

function Mini({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="stat-card">
      <div className="stat-label">{label}</div>
      <div className="stat-value" style={{ fontSize: 24 }}>{value}</div>
    </div>
  );
}

function initials(name: string): string {
  return name.split(' ').map((p) => p[0]).join('').slice(0, 2).toUpperCase();
}

function relDate(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime();
  const m = Math.floor(ms / 60_000);
  if (m < 1)     return 'just now';
  if (m < 60)    return `${m}m ago`;
  if (m < 1440)  return `${Math.floor(m / 60)}h ago`;
  return `${Math.floor(m / 1440)}d ago`;
}

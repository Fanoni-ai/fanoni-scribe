/* Team — list members + pending invites; invite / cancel / resend. */
import { useState } from 'react';
import { team as teamApi, ApiError, type ApiTeamInvite } from '../../lib/api';
import { useAuth } from '../../lib/auth-context';
import { useFetch } from '../../lib/use-fetch';
import { Topbar } from '../../components/WebShell';
import { Icon } from '../../components/Icon';
import { Loading, ErrorView, Empty } from '../../components/AsyncState';
import { InviteModal } from '../../components/InviteModal';
import { fmtDate } from '../../lib/format';

export function TeamPage() {
  const { user } = useAuth();
  const canManage = user?.role === 'Owner' || user?.role === 'Admin';

  const members = useFetch('team', () => teamApi.list().then((r) => r.team));
  // Only Owners/Admins can read invites (API 403s otherwise) — resolve to an
  // empty list for everyone else so the hook never fires a forbidden call.
  const invites = useFetch(
    'team-invites',
    () => (canManage ? teamApi.listInvites().then((r) => r.invites) : Promise.resolve<ApiTeamInvite[]>([])),
    [canManage],
  );

  const [inviteOpen, setInviteOpen] = useState(false);

  const counts = {
    total: members.data?.length ?? 0,
    pending: invites.data?.length ?? 0,
    roles: members.data ? new Set(members.data.map((m) => m.role)).size : 0,
  };

  return (
    <>
      <Topbar
        hideSearch
        crumb="WORKSPACE"
        title="Team"
        action={
          <button
            className="btn btn-primary btn-sm"
            disabled={!canManage}
            title={canManage ? 'Invite a teammate' : 'Only Owners and Admins can invite'}
            onClick={() => setInviteOpen(true)}
            data-testid="team-invite-open"
          >
            <Icon.Plus style={{ width: 14, height: 14 }} /> Invite
          </button>
        }
      />
      <div className="page">
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 16, marginBottom: 24 }}>
          <Mini icon={<Icon.Team style={{ width: 19, height: 19 }} />}   label="Members"         value={counts.total} />
          <Mini icon={<Icon.Bell style={{ width: 19, height: 19 }} />}   label="Pending invites" value={counts.pending} />
          <Mini icon={<Icon.Shield style={{ width: 19, height: 19 }} />} label="Roles in use"    value={counts.roles} />
          <Mini icon={<Icon.User style={{ width: 19, height: 19 }} />}   label="Seat capacity"   value={`${counts.total} / 25`} />
        </div>

        <div className="wcard">
          <div className="wcard-head"><h3>Members</h3></div>
          {members.loading ? <Loading what="Loading team…" /> :
           members.error ? <ErrorView error={members.error} onRetry={members.refetch} /> :
           (members.data ?? []).length === 0 ? <Empty title="No team members." /> : (
            <table className="wtable">
              <thead><tr><th>Member</th><th>Role</th><th>Last active</th><th>Joined</th><th /></tr></thead>
              <tbody>
                {(members.data ?? []).map((m) => (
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

        {canManage && (
          <div className="wcard" style={{ marginTop: 24 }}>
            <div className="wcard-head"><h3>Pending invites</h3></div>
            <PendingInvites
              loading={invites.loading}
              error={invites.error}
              invites={invites.data ?? []}
              onRetry={invites.refetch}
              onChanged={invites.refetch}
            />
          </div>
        )}
      </div>

      {inviteOpen && (
        <InviteModal
          onClose={() => setInviteOpen(false)}
          onInvited={() => { void invites.refetch(); }}
        />
      )}
    </>
  );
}

function PendingInvites({
  loading, error, invites, onRetry, onChanged,
}: {
  loading: boolean;
  error: unknown;
  invites: ApiTeamInvite[];
  onRetry: () => void;
  onChanged: () => void;
}) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  async function cancel(id: string) {
    setBusyId(id);
    setActionError(null);
    try {
      await teamApi.cancelInvite(id);
      onChanged();
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Could not cancel invite.');
    } finally {
      setBusyId(null);
    }
  }

  async function resend(id: string) {
    setBusyId(id);
    setActionError(null);
    try {
      await teamApi.resendInvite(id);
      onChanged();
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Could not resend invite.');
    } finally {
      setBusyId(null);
    }
  }

  if (loading) return <Loading what="Loading invites…" />;
  if (error) return <ErrorView error={error} onRetry={onRetry} />;
  if (invites.length === 0) return <Empty title="No pending invites." />;

  return (
    <>
      {actionError && (
        <div role="alert" style={{
          margin: '0 16px 12px', padding: 10, borderRadius: 8,
          background: 'var(--err-soft)', color: 'var(--err)', fontSize: 13,
        }}>{actionError}</div>
      )}
      <table className="wtable">
        <thead><tr><th>Invitee</th><th>Role</th><th>Invited</th><th>Expires</th><th /></tr></thead>
        <tbody>
          {invites.map((inv) => (
            <tr key={inv.id}>
              <td>
                <div style={{ fontWeight: 500 }}>{inv.name}</div>
                <div style={{ fontSize: 11, color: 'var(--fg-3)' }}>{inv.email}</div>
              </td>
              <td style={{ color: 'var(--fg-2)' }}>{inv.role}</td>
              <td style={{ color: 'var(--fg-3)', fontSize: 12 }}>{relDate(inv.invitedAt)}</td>
              <td className="t-mono" style={{ fontSize: 12, color: 'var(--fg-2)' }}>{fmtDate(inv.expiresAt)}</td>
              <td style={{ whiteSpace: 'nowrap', textAlign: 'right' }}>
                <button
                  className="btn btn-sm"
                  disabled={busyId === inv.id}
                  onClick={() => void resend(inv.id)}
                  data-testid={`invite-resend-${inv.id}`}
                >
                  {busyId === inv.id ? '…' : 'Resend'}
                </button>{' '}
                <button
                  className="btn btn-sm"
                  disabled={busyId === inv.id}
                  onClick={() => void cancel(inv.id)}
                  data-testid={`invite-cancel-${inv.id}`}
                >
                  Cancel
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

function Mini({ icon, label, value }: { icon: React.ReactNode; label: string; value: string | number }) {
  return (
    <div className="stat-card" style={{ alignItems: 'center', textAlign: 'center', gap: 4 }}>
      <div className="stat-ico" style={{ marginBottom: 6 }}>{icon}</div>
      <div className="stat-value" style={{ fontSize: 26 }}>{value}</div>
      <div className="stat-label">{label}</div>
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

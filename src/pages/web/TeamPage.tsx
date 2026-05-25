/* TeamPage — Untitled UI migration with accessibility-first typography.
 *
 * Bigger text + higher contrast for older clinicians:
 *   - Body: text-md (16px) minimum, never text-sm for user-visible content
 *   - Labels: text-secondary (not tertiary) for readable hierarchy
 *   - Stat values: text-display-lg (~48px) — the headline metric
 *   - Table rows: 16px padding, font-medium throughout
 *
 * Functionality unchanged — still uses teamApi.list() + Topbar action.
 * Invite button stays disabled until PR 6 wires the bulk-invite UI.
 */
import { Link } from 'react-router-dom';
import { team as teamApi } from '../../lib/api';
import { useFetch } from '../../lib/use-fetch';
import { Topbar } from '../../components/WebShell';
import { Loading, ErrorView } from '../../components/AsyncState';
import { fmtDate } from '../../lib/format';
import { Avatar } from '@/components/base/avatar/avatar';
import { Badge } from '@/components/base/badges/badges';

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
        action={
          <Link
            to="/web/team"
            className="rounded-lg bg-brand-solid px-4 py-2.5 text-md font-semibold text-white shadow-sm hover:bg-brand-solid_hover"
            aria-disabled
            title="Invite arrives in PR 6"
          >
            + Invite
          </Link>
        }
      />
      <div className="page">
        <div className="flex flex-col gap-8">
          {/* Stat row */}
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Members"         value={String(counts.total)} />
            <Stat label="Pending invites" value={String(counts.pending)} />
            <Stat label="Roles in use"    value={String(counts.roles)} />
            <Stat label="Seats"           value={`${counts.total} / 25`} />
          </div>

          {/* Members card */}
          <Card>
            <div className="border-b border-secondary px-6 py-5">
              <h3 className="text-xl font-semibold text-primary">Members</h3>
            </div>
            {loading ? (
              <div className="p-6"><Loading what="Loading team…" /></div>
            ) : error ? (
              <div className="p-6"><ErrorView error={error} onRetry={refetch} /></div>
            ) : (data ?? []).length === 0 ? (
              <div className="px-6 py-16 text-center">
                <p className="text-md font-medium text-primary">No team members yet.</p>
                <p className="mt-1 text-md text-secondary">Invite providers from your clinic to start recording visits.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-secondary">
                      {['Member', 'Role', 'Last active', 'Joined', ''].map((h) => (
                        <th key={h} className="px-6 py-4 text-left text-sm font-semibold uppercase tracking-wide text-secondary">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {(data ?? []).map((m) => (
                      <tr key={m.id} className="border-b border-secondary last:border-0 hover:bg-secondary/40">
                        <td className="px-6 py-5">
                          <div className="flex items-center gap-4">
                            <Avatar size="md" initials={initials(m.name)} alt={m.name} />
                            <div>
                              <div className="text-md font-semibold text-primary">{m.name}</div>
                              <div className="mt-0.5 text-md text-secondary">{m.email}</div>
                            </div>
                          </div>
                        </td>
                        <td className="px-6 py-5">
                          <Badge type="pill-color" color={roleColor(m.role)} size="md">
                            {m.role}
                          </Badge>
                        </td>
                        <td className="px-6 py-5 text-md text-secondary">
                          {m.lastLoginAt
                            ? <span className="font-medium">{relDate(m.lastLoginAt)}</span>
                            : <span className="text-tertiary italic">never</span>}
                        </td>
                        <td className="px-6 py-5 text-md font-medium text-secondary">{fmtDate(m.createdAt)}</td>
                        <td className="px-6 py-5 text-secondary text-lg">→</td>
                      </tr>
                    ))}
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

function Card({ children }: { children: React.ReactNode }) {
  return (
    <div className="overflow-hidden rounded-xl border border-secondary bg-primary shadow-sm">
      {children}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-secondary bg-primary p-6 shadow-sm">
      <p className="text-md font-semibold text-secondary">{label}</p>
      <p className="mt-3 text-display-lg font-semibold text-primary leading-none">{value}</p>
    </div>
  );
}

function roleColor(role: string): 'brand' | 'blue' | 'gray' | 'success' {
  switch (role) {
    case 'Owner':    return 'brand';
    case 'Admin':    return 'blue';
    case 'Provider': return 'success';
    default:         return 'gray';
  }
}

function initials(name: string): string {
  return name.split(' ').map((p) => p[0]).join('').slice(0, 2).toUpperCase();
}

function relDate(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime();
  const m = Math.floor(ms / 60_000);
  if (m < 1)    return 'just now';
  if (m < 60)   return `${m}m ago`;
  if (m < 1440) return `${Math.floor(m / 60)}h ago`;
  return `${Math.floor(m / 1440)}d ago`;
}

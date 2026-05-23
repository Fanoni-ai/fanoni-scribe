/* Team — list members + invite + role-change + deactivate / reactivate.
 *
 * Tier 4 gap screen #06. Before this, the page was read-only and any
 * change required SQL. Now Owners + Admins can run the whole user-
 * management story from the UI. The "Invite" CTA opens a bottom sheet
 * (TeamInviteSheet) that creates a user with a temp password — the
 * admin gets the password on success and is responsible for handing
 * it to the invitee out-of-band (proper email-link invites land later
 * when SMTP is wired).
 *
 * Role-change + deactivate live in a per-row menu (TeamRowMenu). Both
 * actions enforce server-side: you can't change your own role, you
 * can't deactivate yourself, you can't demote / deactivate the last
 * Owner.
 */
import { useState } from 'react';
import {
  team as teamApi,
  type ApiTeamMember,
  type TeamRole,
  ApiError,
} from '../../lib/api';
import { useAuth } from '../../lib/auth-context';
import { useFetch } from '../../lib/use-fetch';
import { Topbar } from '../../components/WebShell';
import { Icon } from '../../components/Icon';
import { Loading, ErrorView, Empty } from '../../components/AsyncState';
import { fmtDate } from '../../lib/format';

const ROLES: TeamRole[] = ['Owner', 'Admin', 'Provider', 'Reviewer'];

export function TeamPage() {
  const { user } = useAuth();
  const { data, error, loading, refetch } = useFetch(
    'team',
    () => teamApi.list().then((r) => r.team),
  );
  const [inviting, setInviting] = useState(false);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [inviteResult, setInviteResult] = useState<{ email: string; tempPassword: string } | null>(null);

  const canManage = user?.role === 'Owner' || user?.role === 'Admin';

  const counts = {
    total:    data?.filter((m) => m.status === 'active').length ?? 0,
    inactive: data?.filter((m) => m.status === 'deactivated').length ?? 0,
    roles:    data ? new Set(data.filter((m) => m.status === 'active').map((m) => m.role)).size : 0,
  };

  return (
    <>
      <Topbar
        hideSearch
        crumb="WORKSPACE"
        title="Team"
        action={canManage ? (
          <button
            className="btn btn-primary btn-sm"
            onClick={() => setInviting(true)}
          >
            <Icon.Plus style={{ width: 14, height: 14 }} /> Invite
          </button>
        ) : null}
      />
      <div className="page">
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 16, marginBottom: 24 }}>
          <Mini label="Active members"   value={counts.total} />
          <Mini label="Deactivated"      value={counts.inactive} />
          <Mini label="Roles in use"     value={counts.roles} />
          <Mini label="Seats"            value={`${counts.total} / 25`} />
        </div>

        <div className="wcard">
          <div className="wcard-head"><h3>Members</h3></div>
          {loading ? <Loading what="Loading team…" /> :
           error ? <ErrorView error={error} onRetry={refetch} /> :
           (data ?? []).length === 0 ? <Empty title="No team members." /> : (
            <table className="wtable">
              <thead>
                <tr>
                  <th>Member</th><th>Role</th><th>Last active</th><th>Joined</th>
                  {canManage && <th style={{ width: 80 }} />}
                </tr>
              </thead>
              <tbody>
                {(data ?? []).map((m) => (
                  <tr key={m.id} style={{ opacity: m.status === 'deactivated' ? 0.55 : 1 }}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        <span className="wavatar" style={{ width: 32, height: 32, fontSize: 12 }}>{initials(m.name)}</span>
                        <div>
                          <div style={{ fontWeight: 500, display: 'flex', alignItems: 'center', gap: 8 }}>
                            {m.name}
                            {m.status === 'deactivated' && (
                              <span className="wchip" style={{ background: 'var(--surface-3)', color: 'var(--fg-3)', borderColor: 'transparent' }}>Deactivated</span>
                            )}
                            {m.id === user?.id && (
                              <span className="wchip" style={{ background: 'var(--blue-50)', color: 'var(--blue-700)', borderColor: 'transparent' }}>You</span>
                            )}
                          </div>
                          <div style={{ fontSize: 11, color: 'var(--fg-3)' }}>{m.email}</div>
                        </div>
                      </div>
                    </td>
                    <td style={{ color: 'var(--fg-2)' }}>
                      {canManage && m.id !== user?.id && m.status === 'active' ? (
                        <RoleSelector member={m} onChanged={refetch} disableOwner={user?.role !== 'Owner'} />
                      ) : m.role}
                    </td>
                    <td style={{ color: 'var(--fg-3)', fontSize: 12 }}>
                      {m.lastLoginAt ? relDate(m.lastLoginAt) : <span style={{ color: 'var(--fg-4)' }}>never</span>}
                    </td>
                    <td className="t-mono" style={{ fontSize: 12, color: 'var(--fg-2)' }}>{fmtDate(m.createdAt)}</td>
                    {canManage && (
                      <td style={{ width: 80, textAlign: 'right', position: 'relative' }}>
                        {m.id !== user?.id && (
                          <button
                            className="btn btn-ghost btn-sm"
                            onClick={() => setMenuFor(menuFor === m.id ? null : m.id)}
                            aria-label={`Actions for ${m.name}`}
                          >⋯</button>
                        )}
                        {menuFor === m.id && (
                          <TeamRowMenu
                            member={m}
                            onClose={() => setMenuFor(null)}
                            onChanged={() => { setMenuFor(null); refetch(); }}
                          />
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {inviting && (
        <TeamInviteSheet
          inviterIsOwner={user?.role === 'Owner'}
          onClose={() => setInviting(false)}
          onInvited={(res) => {
            setInviting(false);
            setInviteResult({ email: res.user.email, tempPassword: res.tempPassword });
            void refetch();
          }}
        />
      )}

      {inviteResult && (
        <InviteResultModal
          email={inviteResult.email}
          tempPassword={inviteResult.tempPassword}
          onClose={() => setInviteResult(null)}
        />
      )}
    </>
  );
}

/* — Inline role selector — */
function RoleSelector({
  member, onChanged, disableOwner,
}: { member: ApiTeamMember; onChanged: () => void; disableOwner: boolean }) {
  const [busy, setBusy] = useState(false);
  return (
    <select
      defaultValue={member.role}
      disabled={busy}
      onChange={async (e) => {
        const role = e.target.value as TeamRole;
        if (role === member.role) return;
        if (!confirm(`Change ${member.name}'s role from ${member.role} to ${role}?`)) {
          e.target.value = member.role;
          return;
        }
        setBusy(true);
        try {
          await teamApi.update(member.id, { role });
          onChanged();
        } catch (err) {
          alert(err instanceof ApiError ? err.message : 'Role change failed');
          e.target.value = member.role;
        } finally {
          setBusy(false);
        }
      }}
      style={{
        background: 'transparent', border: '1px solid var(--border)',
        borderRadius: 6, padding: '4px 24px 4px 8px',
        fontFamily: 'inherit', fontSize: 13, color: 'var(--fg-2)',
        cursor: 'pointer',
      }}
    >
      {ROLES.filter((r) => !(r === 'Owner' && disableOwner && member.role !== 'Owner')).map((r) => (
        <option key={r} value={r}>{r}</option>
      ))}
    </select>
  );
}

/* — Per-row menu (deactivate / reactivate) — */
function TeamRowMenu({
  member, onClose, onChanged,
}: { member: ApiTeamMember; onClose: () => void; onChanged: () => void }) {
  async function deactivate() {
    if (!confirm(`Deactivate ${member.name}? They will no longer be able to log in. Their audit history is preserved.`)) {
      onClose(); return;
    }
    try { await teamApi.deactivate(member.id); onChanged(); }
    catch (err) { alert(err instanceof ApiError ? err.message : 'Deactivate failed'); }
  }
  async function reactivate() {
    try { await teamApi.reactivate(member.id); onChanged(); }
    catch (err) { alert(err instanceof ApiError ? err.message : 'Reactivate failed'); }
  }
  return (
    <>
      <div onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 50 }} />
      <div style={{
        position: 'absolute', right: 0, top: '100%', marginTop: 4,
        background: 'var(--surface)', border: '1px solid var(--border)',
        borderRadius: 8, boxShadow: 'var(--shadow-2)',
        minWidth: 180, zIndex: 60, padding: 4,
      }}>
        {member.status === 'active' ? (
          <button
            onClick={deactivate}
            style={menuItemStyle('var(--danger)')}
          >
            Deactivate user
          </button>
        ) : (
          <button
            onClick={reactivate}
            style={menuItemStyle('var(--success)')}
          >
            Reactivate user
          </button>
        )}
      </div>
    </>
  );
}

function menuItemStyle(color: string): React.CSSProperties {
  return {
    display: 'block', width: '100%', textAlign: 'left',
    padding: '8px 12px', borderRadius: 5, border: 'none',
    background: 'transparent', color, fontSize: 13,
    fontFamily: 'inherit', cursor: 'pointer',
  };
}

/* — Invite bottom sheet — */
function TeamInviteSheet({
  inviterIsOwner, onClose, onInvited,
}: {
  inviterIsOwner: boolean;
  onClose: () => void;
  onInvited: (res: { user: ApiTeamMember; tempPassword: string }) => void;
}) {
  const [email, setEmail] = useState('');
  const [name, setName]   = useState('');
  const [role, setRole]   = useState<TeamRole>('Provider');
  const [busy, setBusy]   = useState(false);
  const [error, setError] = useState<string | null>(null);

  const validEmail = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim());
  const canSubmit = validEmail && name.trim().length >= 2 && !busy;

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    setBusy(true);
    setError(null);
    try {
      const res = await teamApi.invite({
        email: email.trim().toLowerCase(),
        name: name.trim(),
        role,
      });
      onInvited(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Invite failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="patient-edit-sheet" role="dialog" aria-modal="true" aria-label="Invite team member">
      <div className="patient-edit-sheet__backdrop" onClick={onClose} />
      <form
        onSubmit={onSubmit}
        className="patient-edit-sheet__sheet"
        style={{ maxHeight: '70vh' }}
      >
        <div className="patient-edit-sheet__handle" />
        <div className="patient-edit-sheet__header">
          <button type="button" className="patient-edit-sheet__hdr-btn" onClick={onClose}>Cancel</button>
          <div className="patient-edit-sheet__title">Invite team member</div>
          <button
            type="submit"
            className="patient-edit-sheet__hdr-btn patient-edit-sheet__hdr-btn--primary"
            disabled={!canSubmit}
          >
            {busy ? 'Inviting…' : 'Invite'}
          </button>
        </div>

        <div className="patient-edit-sheet__body">
          <label className="patient-edit-sheet__field" style={{ gridTemplateColumns: '110px 1fr' }}>
            <span className="patient-edit-sheet__field-label">Email</span>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoFocus
              placeholder="dr.smith@clinic.com"
              className="patient-edit-sheet__input"
              style={{ textAlign: 'left' }}
            />
          </label>
          <label className="patient-edit-sheet__field" style={{ gridTemplateColumns: '110px 1fr' }}>
            <span className="patient-edit-sheet__field-label">Full name</span>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              placeholder="Dr. Jane Smith"
              className="patient-edit-sheet__input"
              style={{ textAlign: 'left' }}
            />
          </label>
          <label className="patient-edit-sheet__field" style={{ gridTemplateColumns: '110px 1fr' }}>
            <span className="patient-edit-sheet__field-label">Role</span>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as TeamRole)}
              className="patient-edit-sheet__input"
              style={{ textAlign: 'left' }}
            >
              {ROLES.map((r) => (
                <option key={r} value={r} disabled={r === 'Owner' && !inviterIsOwner}>
                  {r}{r === 'Owner' && !inviterIsOwner ? ' (Owners only)' : ''}
                </option>
              ))}
            </select>
          </label>

          <p style={{ fontSize: 12, color: 'var(--fg-3)', marginTop: 14, lineHeight: 1.55 }}>
            We'll generate a temporary password for the invitee. You'll see it once on the next screen — copy it and share via 1Password or in person. The invitee should rotate it on first login.
          </p>
        </div>

        {error && (
          <div role="alert" className="patient-edit-sheet__error">{error}</div>
        )}

        <div className="patient-edit-sheet__footer">
          <button type="submit" className="btn btn-primary btn-lg btn--block" disabled={!canSubmit}>
            {busy ? 'Creating account…' : 'Generate invite'}
          </button>
          <div className="patient-edit-sheet__audit-note">WRITES TO AUDIT LOG</div>
        </div>
      </form>
    </div>
  );
}

/* — One-shot temp-password reveal — */
function InviteResultModal({
  email, tempPassword, onClose,
}: { email: string; tempPassword: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  async function copyAll() {
    const text = `Email: ${email}\nPassword: ${tempPassword}\nLogin: https://scribe.fanoni.ai/login`;
    await navigator.clipboard?.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }
  return (
    <div className="patient-edit-sheet" role="dialog" aria-modal="true" aria-label="Temporary password">
      <div className="patient-edit-sheet__backdrop" onClick={onClose} />
      <div className="patient-edit-sheet__sheet" style={{ maxHeight: '60vh' }}>
        <div className="patient-edit-sheet__handle" />
        <div className="patient-edit-sheet__header">
          <span />
          <div className="patient-edit-sheet__title">Invite created</div>
          <button className="patient-edit-sheet__hdr-btn patient-edit-sheet__hdr-btn--primary" onClick={onClose}>Done</button>
        </div>
        <div className="patient-edit-sheet__body">
          <p style={{ fontSize: 14, color: 'var(--fg-2)', lineHeight: 1.55, margin: '0 0 16px' }}>
            Share these credentials with the invitee <strong>once</strong>. We won't show this password again.
          </p>
          <div style={{
            background: 'var(--surface-2)', border: '1px solid var(--border)',
            borderRadius: 10, padding: 14,
            fontFamily: 'var(--font-mono)', fontSize: 13, lineHeight: 1.7,
            wordBreak: 'break-all',
          }}>
            <div><span style={{ color: 'var(--fg-3)' }}>Email&nbsp;&nbsp;&nbsp;</span>{email}</div>
            <div><span style={{ color: 'var(--fg-3)' }}>Password</span> {tempPassword}</div>
          </div>
          <button
            type="button"
            className="btn btn-blue btn--block"
            style={{ marginTop: 16 }}
            onClick={copyAll}
          >
            {copied ? '✓ Copied' : 'Copy email + password'}
          </button>
          <p style={{ fontSize: 12, color: 'var(--fg-3)', marginTop: 16, lineHeight: 1.5 }}>
            Tell the invitee to log in at <code className="t-mono">scribe.fanoni.ai</code> and change their password under Account → Change password on first sign-in.
          </p>
        </div>
      </div>
    </div>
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

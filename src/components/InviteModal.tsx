/* InviteModal — invite a new teammate to the clinic.
 *
 * Wires the long-shipped backend invite endpoints (POST /api/team/invite,
 * email via SES) to the UI. The endpoint is Owner/Admin-gated; the "Owner"
 * role option is only offered when the current user is an Owner (the API
 * also enforces this — 403 otherwise).
 *
 * In non-production envs the API returns `devInviteLink` (no real email
 * sent); we surface it so local/dev testers can complete the accept flow
 * without an inbox. Production redacts the link — only `emailSent` shows.
 */
import { useState } from 'react';
import { team as teamApi, ApiError, type ApiTeamInvite } from '../lib/api';
import { useAuth } from '../lib/auth-context';

type Role = 'Owner' | 'Admin' | 'Provider' | 'Reviewer';

interface Props {
  onClose: () => void;
  onInvited: (invite: ApiTeamInvite) => void;
}

const ROLE_HINT: Record<Role, string> = {
  Owner:    'Full control, including billing and inviting other Owners.',
  Admin:    'Manage team, settings, templates, and audit log.',
  Provider: 'Record visits and sign their own notes.',
  Reviewer: 'Read-only access to visits and notes.',
};

export function InviteModal({ onClose, onInvited }: Props) {
  const { user } = useAuth();
  const isOwner = user?.role === 'Owner';

  const [email, setEmail]   = useState('');
  const [name, setName]     = useState('');
  const [role, setRole]     = useState<Role>('Provider');
  const [sending, setSending] = useState(false);
  const [error, setError]   = useState<string | null>(null);
  const [devLink, setDevLink] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);

  const emailOk = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim());
  const canSend = emailOk && name.trim().length >= 2 && !sending;

  async function onSend() {
    if (!canSend) return;
    setSending(true);
    setError(null);
    try {
      const res = await teamApi.invite({
        email: email.trim().toLowerCase(),
        name: name.trim(),
        role,
      });
      onInvited(res.invite);
      if (res.devInviteLink) {
        // Dev/local — no real email; show the accept link inline.
        setDevLink(res.devInviteLink);
        setSentTo(res.invite.email);
      } else {
        onClose();
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not send invite.');
    } finally {
      setSending(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="invite-modal-title"
      style={{
        position: 'fixed', inset: 0, zIndex: 60,
        background: 'rgba(0,0,0,0.45)',
        display: 'flex', alignItems: 'flex-start', justifyContent: 'center',
        padding: '8vh 16px', overflowY: 'auto',
      }}
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div style={{
        width: '100%', maxWidth: 480, background: 'var(--surface)',
        borderRadius: 12, boxShadow: '0 24px 64px rgba(0,0,0,0.25)',
        display: 'flex', flexDirection: 'column',
      }}>
        <header style={{
          padding: '18px 22px', borderBottom: '1px solid var(--border)',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        }}>
          <h2 id="invite-modal-title" style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>
            Invite teammate
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            style={{
              width: 32, height: 32, border: 0, borderRadius: 6,
              background: 'transparent', cursor: 'pointer', fontSize: 18,
              color: 'var(--fg-3)',
            }}
          >×</button>
        </header>

        {devLink ? (
          /* Dev mode — show the accept link instead of closing. */
          <div style={{ padding: '18px 22px', display: 'flex', flexDirection: 'column', gap: 12 }}>
            <p style={{ margin: 0, fontSize: 14, color: 'var(--fg-2)' }}>
              Invite created for <strong>{sentTo}</strong>. No email is sent in this
              environment — share this accept link:
            </p>
            <input
              className="input"
              readOnly
              value={devLink}
              onFocus={(e) => e.currentTarget.select()}
              data-testid="invite-dev-link"
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-primary btn-sm" onClick={onClose}>
                Done
              </button>
            </div>
          </div>
        ) : (
          <>
            <div style={{ padding: '18px 22px', display: 'flex', flexDirection: 'column', gap: 16 }}>
              <Field label="Email" required>
                <input
                  className="input"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="dr.smith@clinic.com"
                  autoFocus
                  data-testid="invite-email"
                />
              </Field>
              <Field label="Name" required>
                <input
                  className="input"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Dr. Jane Smith"
                  data-testid="invite-name"
                />
              </Field>
              <Field label="Role" hint={ROLE_HINT[role]}>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as Role)}
                  data-testid="invite-role"
                >
                  <option value="Provider">Provider</option>
                  <option value="Reviewer">Reviewer</option>
                  <option value="Admin">Admin</option>
                  {isOwner && <option value="Owner">Owner</option>}
                </select>
              </Field>

              {error && (
                <div role="alert" style={{
                  padding: 10, borderRadius: 8,
                  background: 'var(--err-soft)', color: 'var(--err)', fontSize: 13,
                }}>{error}</div>
              )}
            </div>

            <footer style={{
              padding: '14px 22px', borderTop: '1px solid var(--border)',
              display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 8,
            }}>
              <button type="button" className="btn btn-sm" onClick={onClose} disabled={sending}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={onSend}
                disabled={!canSend}
                title={!emailOk ? 'Enter a valid email' : name.trim().length < 2 ? 'Enter a name' : ''}
                data-testid="invite-send"
              >
                {sending ? 'Sending…' : 'Send invite'}
              </button>
            </footer>
          </>
        )}
      </div>
    </div>
  );
}

function Field({
  label, required, hint, children,
}: {
  label: string; required?: boolean; hint?: string; children: React.ReactNode;
}) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <span style={{ fontSize: 13, fontWeight: 500, color: 'var(--fg-2)' }}>
        {label}{required && <span style={{ color: 'var(--err)' }}> *</span>}
      </span>
      {children}
      {hint && <span style={{ fontSize: 12, color: 'var(--fg-3)' }}>{hint}</span>}
    </label>
  );
}

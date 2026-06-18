/* V2 auth extras — Forgot password, Reset password, Accept invite.
 *
 * These are the three screens the design pack didn't ship; designed in
 * Figma 2026-06-12 (nodes 13056:2357/2427/2497) and built here in the
 * design's language via the marketing module's exported AuthSplit +
 * AuthField (window globals, same contract as SignIn/SignUp).
 *
 * All backend endpoints predate this file: auth.forgotPassword /
 * resetPassword / previewInvite / acceptInvite in src/lib/api.ts.
 */
import { useEffect, useState, createElement as h, type ReactNode } from 'react';
import { auth } from '../lib/api';

/* eslint-disable @typescript-eslint/no-explicit-any */
const w = window as any;

function Shell({ children }: { children: ReactNode }) {
  return h(w.AuthSplit, null, h('div', { className: 'fade-up' }, children));
}

function Title({ text, sub }: { text: string; sub: string }) {
  return (
    <>
      {h('h2', { style: { fontSize: 24, fontWeight: 700, letterSpacing: '-0.01em' } }, text)}
      {h('p', { style: { color: 'var(--muted)', marginTop: 8, marginBottom: 28 } }, sub)}
    </>
  );
}

function ErrorBox({ msg }: { msg: string }) {
  return h('div', { role: 'alert', style: { padding: '10px 14px', borderRadius: 10, background: 'var(--danger-bg)', color: 'var(--danger)', fontSize: 13.5, marginBottom: 14 } }, msg);
}

function Primary({ label, busy, onClick, disabled }: { label: string; busy?: boolean; onClick: () => void; disabled?: boolean }) {
  return h('button', {
    onClick, disabled: disabled || busy, className: 'btn btn-primary',
    style: { width: '100%', justifyContent: 'center', padding: '13px 18px', fontSize: 14, fontWeight: 600, opacity: disabled || busy ? 0.6 : 1 },
  }, busy ? 'Working…' : label);
}

function FootLink({ lead, label, onClick }: { lead: string; label: string; onClick: () => void }) {
  return h('p', { style: { textAlign: 'center', marginTop: 20, fontSize: 13.5, color: 'var(--muted)' } }, `${lead} `,
    h('a', { onClick, style: { color: 'var(--o-700)', fontWeight: 600, cursor: 'pointer' } }, label));
}

export function ForgotPassword({ go }: { go: (r: string) => void }) {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const submit = () => {
    if (busy || !email) return;
    setBusy(true); setErr(null);
    auth.forgotPassword(email)
      .then(() => { setSent(true); setBusy(false); })
      .catch((e) => { setErr(e?.message ?? 'Request failed.'); setBusy(false); });
  };
  return (
    <Shell>
      <Title text="Reset your password" sub="Enter your clinic email — we'll send a reset link." />
      {sent ? (
        <div className="card" style={{ padding: '18px 20px', fontSize: 14.5, lineHeight: 1.55, color: 'var(--ink-2)' }}>
          If an account exists for <b>{email}</b>, a reset link is on its way. Check your inbox.
        </div>
      ) : (
        <>
          {h(w.AuthField, { label: 'Email', type: 'email', id: 'email', placeholder: 'you@clinic.com', value: email, onChange: setEmail })}
          {err && <ErrorBox msg={err} />}
          <Primary label="Send reset link" busy={busy} onClick={submit} disabled={!email} />
        </>
      )}
      <FootLink lead="Remembered it?" label="Back to sign in" onClick={() => go('signin')} />
    </Shell>
  );
}

export function ResetPassword({ go }: { go: (r: string) => void }) {
  const token = new URLSearchParams(window.location.search).get('token') ?? '';
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const submit = () => {
    if (busy) return;
    if (pw.length < 12) { setErr('Password must be at least 12 characters.'); return; }
    if (pw !== pw2) { setErr('Passwords don’t match.'); return; }
    setBusy(true); setErr(null);
    auth.resetPassword(token, pw)
      .then(() => { window.location.assign('/dashboard'); })
      .catch((e) => { setErr(e?.message ?? 'Reset failed — the link may have expired.'); setBusy(false); });
  };
  return (
    <Shell>
      <Title text="Choose a new password" sub="Set a new password for your workspace account." />
      {!token && <ErrorBox msg="This reset link is missing its token — request a new one." />}
      {h(w.AuthField, { label: 'New password', type: 'password', id: 'password', placeholder: 'At least 12 characters', icon: 'lock', value: pw, onChange: setPw })}
      {h(w.AuthField, { label: 'Confirm password', type: 'password', id: 'password2', placeholder: '••••••••', icon: 'lock', value: pw2, onChange: setPw2 })}
      {err && <ErrorBox msg={err} />}
      <Primary label="Set new password" busy={busy} onClick={submit} disabled={!token || !pw || !pw2} />
      <FootLink lead="Link expired?" label="Request a new one" onClick={() => go('forgot-password')} />
    </Shell>
  );
}

export function AcceptInvite({ go }: { go: (r: string) => void }) {
  const token = new URLSearchParams(window.location.search).get('token') ?? '';
  const [info, setInfo] = useState<Awaited<ReturnType<typeof auth.previewInvite>> | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!token) { setLoadErr('This invite link is missing its token.'); return; }
    auth.previewInvite(token)
      .then(setInfo)
      .catch((e) => setLoadErr(e?.message ?? 'This invite is invalid or has expired.'));
  }, [token]);

  const submit = () => {
    if (busy || !info) return;
    if (pw.length < 12) { setErr('Password must be at least 12 characters.'); return; }
    setBusy(true); setErr(null);
    auth.acceptInvite({ token, password: pw })
      .then(() => { window.location.assign('/dashboard'); })
      .catch((e) => { setErr(e?.message ?? 'Could not accept the invite.'); setBusy(false); });
  };

  return (
    <Shell>
      <Title
        text="You're invited"
        sub={info
          ? `${info.inviter.name} invited you to join ${info.clinic.name} as a ${info.invitee.role}.`
          : loadErr ? 'There’s a problem with this invite.' : 'Checking your invite…'}
      />
      {loadErr && <ErrorBox msg={loadErr} />}
      {info && (
        <>
          {h(w.AuthField, { label: 'Email', type: 'email', id: 'email', value: info.invitee.email, onChange: () => {} })}
          {h(w.AuthField, { label: 'Password', type: 'password', id: 'password', placeholder: 'Create a password (12+ characters)', icon: 'lock', value: pw, onChange: setPw })}
          {err && <ErrorBox msg={err} />}
          <Primary label="Accept invite & join" busy={busy} onClick={submit} disabled={!pw} />
        </>
      )}
      <FootLink lead="Not you?" label="Sign in instead" onClick={() => go('signin')} />
    </Shell>
  );
}

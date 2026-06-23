/* PublicFormPage — patient-facing form completion screen (#155).
 *
 * Mobile-first, unauthenticated. Token comes from ?token=… in the URL,
 * is moved into POST body on submit so it never sits in the request
 * line that gets logged.
 *
 * State machine: loading → ready → submitting → done | invalid | expired
 *   loading   spinner
 *   ready     form rendered, accepts input
 *   submitting save in flight
 *   done      success card
 *   invalid   "this link is no longer valid" (404/410)
 *   expired   same shape, different message
 *
 * The rendering is intentionally plain — no app chrome, no nav, no
 * logo links anywhere off this page. The patient sees exactly the
 * form, fills it, and a confirmation.
 */
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

interface PublicField {
  key: string;
  label: string;
  type: 'text' | 'textarea' | 'select' | 'checkbox' | 'date' | 'number' | string;
  required?: boolean;
  options?: string[];
  placeholder?: string;
}
interface PublicForm {
  name: string;
  description: string | null;
  fields: PublicField[];
  expiresAt: string;
  singleUse: boolean;
  alreadySubmitted: boolean;
}

type Phase =
  | { kind: 'loading' }
  | { kind: 'ready'; form: PublicForm }
  | { kind: 'submitting'; form: PublicForm }
  | { kind: 'done'; form: PublicForm }
  | { kind: 'error'; status: 'invalid' | 'expired' | 'used' | 'unavailable' | 'rate-limited' | 'unknown'; message: string };

export default function PublicFormPage() {
  const [sp] = useSearchParams();
  const token = sp.get('token') ?? '';
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' });
  const [answers, setAnswers] = useState<Record<string, unknown>>({});
  const [fieldErr, setFieldErr] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!token) {
      setPhase({ kind: 'error', status: 'invalid', message: 'This link is missing its access code.' });
      return;
    }
    let dead = false;
    fetch(`/api/p/forms?token=${encodeURIComponent(token)}`)
      .then(async (r) => {
        if (dead) return;
        if (r.status === 200) {
          const body = (await r.json()) as PublicForm;
          if (body.alreadySubmitted && body.singleUse) {
            setPhase({ kind: 'error', status: 'used', message: 'This form has already been submitted.' });
            return;
          }
          setPhase({ kind: 'ready', form: body });
        } else if (r.status === 410) {
          setPhase({ kind: 'error', status: 'expired', message: 'This link is no longer valid.' });
        } else if (r.status === 429) {
          setPhase({ kind: 'error', status: 'rate-limited', message: 'Too many attempts. Please wait a minute and try again.' });
        } else if (r.status === 404 || r.status === 400) {
          setPhase({ kind: 'error', status: 'invalid', message: 'This link is no longer valid.' });
        } else {
          setPhase({ kind: 'error', status: 'unknown', message: 'Something went wrong loading the form.' });
        }
      })
      .catch(() => {
        if (!dead) setPhase({ kind: 'error', status: 'unknown', message: 'Could not reach the server.' });
      });
    return () => { dead = true; };
  }, [token]);

  const onSubmit = async () => {
    if (phase.kind !== 'ready') return;
    const errs: Record<string, string> = {};
    for (const f of phase.form.fields) {
      if (f.required) {
        const v = answers[f.key];
        if (v === undefined || v === '' || v === null) errs[f.key] = 'Required';
      }
    }
    setFieldErr(errs);
    if (Object.keys(errs).length > 0) return;
    setPhase({ kind: 'submitting', form: phase.form });
    try {
      const r = await fetch('/api/p/forms/responses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, answers }),
      });
      if (r.status === 201) {
        setPhase({ kind: 'done', form: phase.form });
      } else if (r.status === 410) {
        setPhase({ kind: 'error', status: 'expired', message: 'This link is no longer valid.' });
      } else if (r.status === 429) {
        setPhase({ kind: 'error', status: 'rate-limited', message: 'Too many attempts. Please wait a minute.' });
      } else if (r.status === 400) {
        const body = await r.json().catch(() => ({}));
        setPhase({ kind: 'error', status: 'invalid', message: body.message || 'Please check your answers and try again.' });
      } else {
        setPhase({ kind: 'error', status: 'unknown', message: 'Something went wrong submitting your answers.' });
      }
    } catch {
      setPhase({ kind: 'error', status: 'unknown', message: 'Could not reach the server.' });
    }
  };

  const card: React.CSSProperties = useMemo(() => ({
    maxWidth: 560, margin: '32px auto', padding: '28px 22px',
    background: '#fff', borderRadius: 12, border: '1px solid #e5e7eb',
    fontFamily: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
    color: '#0f172a', lineHeight: 1.5,
  }), []);

  if (phase.kind === 'loading') {
    return <Shell><div style={card}><p style={{ color: '#64748b' }}>Loading…</p></div></Shell>;
  }
  if (phase.kind === 'error') {
    return (
      <Shell>
        <div style={card}>
          <h1 style={{ fontSize: 22, fontWeight: 700, margin: 0 }}>Link unavailable</h1>
          <p style={{ marginTop: 12, color: '#475569' }}>{phase.message}</p>
          <p style={{ marginTop: 18, fontSize: 13, color: '#94a3b8' }}>
            If you believe this is wrong, contact your clinic.
          </p>
        </div>
      </Shell>
    );
  }
  if (phase.kind === 'done') {
    return (
      <Shell>
        <div style={card}>
          <h1 style={{ fontSize: 22, fontWeight: 700, margin: 0, color: '#0f766e' }}>Thank you</h1>
          <p style={{ marginTop: 12, color: '#475569' }}>Your answers have been received by your clinic.</p>
          <p style={{ marginTop: 18, fontSize: 13, color: '#94a3b8' }}>You can close this page.</p>
        </div>
      </Shell>
    );
  }
  const submitting = phase.kind === 'submitting';
  const form = phase.form;
  return (
    <Shell>
      <div style={card}>
        <h1 style={{ fontSize: 24, fontWeight: 700, margin: 0 }}>{form.name}</h1>
        {form.description && <p style={{ marginTop: 10, color: '#475569' }}>{form.description}</p>}
        <form
          onSubmit={(e) => { e.preventDefault(); onSubmit(); }}
          style={{ marginTop: 22, display: 'flex', flexDirection: 'column', gap: 18 }}
        >
          {form.fields.map((f) => (
            <FieldRow
              key={f.key}
              field={f}
              value={answers[f.key]}
              onChange={(v) => { setAnswers((a) => ({ ...a, [f.key]: v })); if (fieldErr[f.key]) setFieldErr((e) => { const c = { ...e }; delete c[f.key]; return c; }); }}
              error={fieldErr[f.key]}
            />
          ))}
          <button
            type="submit"
            disabled={submitting}
            style={{
              marginTop: 8, padding: '12px 16px', borderRadius: 10, border: 0,
              background: submitting ? '#94a3b8' : '#1f6db2', color: '#fff',
              fontWeight: 700, fontSize: 16, cursor: submitting ? 'wait' : 'pointer',
            }}
          >
            {submitting ? 'Submitting…' : 'Submit'}
          </button>
          <p style={{ marginTop: 4, fontSize: 12, color: '#94a3b8' }}>
            Your answers are sent directly to your clinic.
          </p>
        </form>
      </div>
    </Shell>
  );
}

function FieldRow({ field, value, onChange, error }: { field: PublicField; value: unknown; onChange: (v: unknown) => void; error?: string }) {
  const labelStyle: React.CSSProperties = { fontWeight: 600, fontSize: 14, color: '#0f172a', display: 'block', marginBottom: 6 };
  const inputStyle: React.CSSProperties = {
    width: '100%', padding: '10px 12px', borderRadius: 8,
    border: error ? '1px solid #dc2626' : '1px solid #cbd5e1',
    fontSize: 16, lineHeight: 1.4, background: '#fff', color: '#0f172a',
  };
  const requiredMark = field.required ? <span style={{ color: '#dc2626' }}> *</span> : null;
  const errMsg = error ? <p style={{ marginTop: 6, color: '#dc2626', fontSize: 12 }}>{error}</p> : null;

  switch (field.type) {
    case 'textarea':
      return (
        <div>
          <label style={labelStyle}>{field.label}{requiredMark}</label>
          <textarea
            rows={4} placeholder={field.placeholder} value={(value as string) ?? ''}
            onChange={(e) => onChange(e.target.value)}
            style={{ ...inputStyle, resize: 'vertical', minHeight: 96, fontFamily: 'inherit' }}
          />
          {errMsg}
        </div>
      );
    case 'select':
      return (
        <div>
          <label style={labelStyle}>{field.label}{requiredMark}</label>
          <select value={(value as string) ?? ''} onChange={(e) => onChange(e.target.value)} style={inputStyle}>
            <option value="">— Select —</option>
            {(field.options ?? []).map((opt) => <option key={opt} value={opt}>{opt}</option>)}
          </select>
          {errMsg}
        </div>
      );
    case 'checkbox':
      return (
        <div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer' }}>
            <input
              type="checkbox" checked={!!value}
              onChange={(e) => onChange(e.target.checked)}
              style={{ width: 18, height: 18 }}
            />
            <span style={{ fontSize: 14, color: '#0f172a' }}>{field.label}{requiredMark}</span>
          </label>
          {errMsg}
        </div>
      );
    case 'date':
    case 'number':
      return (
        <div>
          <label style={labelStyle}>{field.label}{requiredMark}</label>
          <input type={field.type} placeholder={field.placeholder} value={(value as string) ?? ''}
            onChange={(e) => onChange(e.target.value)} style={inputStyle} />
          {errMsg}
        </div>
      );
    case 'text':
    default:
      return (
        <div>
          <label style={labelStyle}>{field.label}{requiredMark}</label>
          <input type="text" placeholder={field.placeholder} value={(value as string) ?? ''}
            onChange={(e) => onChange(e.target.value)} style={inputStyle} />
          {errMsg}
        </div>
      );
  }
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ minHeight: '100vh', background: '#f1f5f9', padding: '12px 12px 40px' }}>
      {children}
    </div>
  );
}

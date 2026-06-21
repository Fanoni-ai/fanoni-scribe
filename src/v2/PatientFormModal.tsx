/* Patient intake / edit modal (#96 + #97).
 *
 * Replaces the window.prompt() quick-add/edit stubs with a real form that
 * captures the full patient record the API supports: name, MRN, DOB, sex,
 * phone, email, problems, meds, allergies. Designed in Figma alongside the
 * existing Fanoni Scribe modals ("Add patient" 13463:5454 / "Edit patient"
 * 13463:5506) and built with the app's shared .card/.field/.btn classes so it
 * matches the Amend modal it's modeled on.
 *
 * Mounted at the V2App level (like RecordFlowLive) and opened via
 * fx.openPatientForm('add' | 'edit', patientId?). The list fields are
 * comma-separated; create/update go through window.fanoniPatients.
 */
import { useEffect, useState, type ReactNode } from 'react';

type Mode = 'add' | 'edit';
type Sex = 'F' | 'M' | 'X' | 'U' | '';

interface PatientRecord {
  id?: string;
  name?: string; mrn?: string; dob?: string | null; sex?: Sex | null;
  phone?: string | null; email?: string | null;
  problems?: string[]; meds?: string[]; allergies?: string[];
}

const SEX_OPTIONS: Array<[Sex, string]> = [
  ['', 'Select'], ['F', 'Female'], ['M', 'Male'], ['X', 'Other'], ['U', 'Unknown'],
];

const splitList = (s: string): string[] => s.split(',').map((x) => x.trim()).filter(Boolean);

export function PatientFormModal({ mode, patientId, onClose, onSaved }: {
  mode: Mode;
  patientId?: string;
  onClose: () => void;
  onSaved: (id: string, name: string) => void;
}) {
  const [name, setName] = useState('');
  const [mrn, setMrn] = useState('');
  const [dob, setDob] = useState('');
  const [sex, setSex] = useState<Sex>('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [problems, setProblems] = useState('');
  const [meds, setMeds] = useState('');
  const [allergies, setAllergies] = useState('');
  const [loading, setLoading] = useState(mode === 'edit');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  /* edit: fetch the FULL record (the workspace snapshot omits phone/email/meds
   * and only carries a formatted DOB) so the form prefills accurately. */
  useEffect(() => {
    if (mode !== 'edit' || !patientId) return;
    let cancelled = false;
    const bridge = window.fanoniPatients;
    Promise.resolve(bridge?.get(patientId))
      .then((p: PatientRecord) => {
        if (cancelled || !p) return;
        setName(p.name ?? ''); setMrn(p.mrn ?? '');
        // the API returns dob as a full ISO timestamp; <input type="date"> only
        // accepts YYYY-MM-DD, so slice the date part or it renders blank.
        setDob((p.dob ?? '').slice(0, 10)); setSex((p.sex as Sex) ?? '');
        setPhone(p.phone ?? ''); setEmail(p.email ?? '');
        setProblems((p.problems ?? []).join(', '));
        setMeds((p.meds ?? []).join(', '));
        setAllergies((p.allergies ?? []).join(', '));
      })
      .catch((e: unknown) => { if (!cancelled) setErr((e as Error)?.message ?? 'Could not load patient.'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [mode, patientId]);

  // Escape closes the modal
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, busy]);

  const init = name.split(' ').filter(Boolean).map((s) => s[0]).join('').slice(0, 2).toUpperCase() || '?';

  async function submit() {
    if (busy) return;
    if (name.trim().length < 1) { setErr('Enter the patient’s name.'); return; }
    if (mrn.trim().length < 1) { setErr('Enter a medical record number (MRN).'); return; }
    if (dob && !/^\d{4}-\d{2}-\d{2}$/.test(dob)) { setErr('Date of birth must be YYYY-MM-DD.'); return; }
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) { setErr('Enter a valid email address.'); return; }
    const bridge = window.fanoniPatients;
    if (!bridge) { setErr('Not connected.'); return; }

    // Only send changed/meaningful fields. Lists always sent (server defaults []).
    const body: Record<string, unknown> = {
      name: name.trim(), mrn: mrn.trim(),
      problems: splitList(problems), meds: splitList(meds), allergies: splitList(allergies),
    };
    if (dob) body.dob = dob;
    if (sex) body.sex = sex;
    if (phone.trim()) body.phone = phone.trim();
    if (email.trim()) body.email = email.trim();

    setBusy(true); setErr(null);
    try {
      const saved = mode === 'add'
        ? await bridge.create(body)
        : await bridge.update(patientId!, body);
      if (window.fanoniReload) await window.fanoniReload();
      onSaved(saved?.id ?? patientId ?? '', body.name as string);
    } catch (e) {
      setErr((e as Error)?.message ?? 'Could not save the patient.');
      setBusy(false);
    }
  }

  const isAdd = mode === 'add';
  return (
    <Overlay onClose={busy ? undefined : onClose}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, marginBottom: 18 }}>
        <div>
          <h3 style={{ fontSize: 21, fontWeight: 700, color: 'var(--ink)' }}>{isAdd ? 'Add patient' : 'Edit patient'}</h3>
          <p style={{ fontSize: 14, color: 'var(--muted)', marginTop: 5 }}>{isAdd ? 'Create a new patient record.' : "Update this patient's record."}</p>
        </div>
        <button aria-label="Close" onClick={() => !busy && onClose()} className="btn btn-ghost" style={{ padding: '6px 10px' }}>✕</button>
      </div>

      {!isAdd && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px', background: 'var(--surface-2)', border: '1px solid var(--line)', borderRadius: 12, marginBottom: 16 }}>
          <span style={{ width: 44, height: 44, borderRadius: '50%', background: 'var(--o-100)', color: 'var(--o-700)', display: 'grid', placeItems: 'center', fontWeight: 700, fontSize: 15 }}>{init}</span>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 600, fontSize: 15 }}>{name || '—'}</div>
            <div className="mono" style={{ fontSize: 12.5, color: 'var(--muted)', marginTop: 2 }}>MRN {mrn || '—'}{sex ? ` · ${sex}` : ''}</div>
          </div>
        </div>
      )}

      {loading ? (
        <p style={{ color: 'var(--muted)', fontSize: 14, padding: '12px 0' }}>Loading…</p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <Field label="Full name"><input className="field" autoFocus={isAdd} value={name} onChange={(e) => setName(e.target.value)} placeholder="Grace Okafor" /></Field>
          <Field label="Medical record number (MRN)"><input className="field" value={mrn} onChange={(e) => setMrn(e.target.value)} placeholder="GO-4821" /></Field>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <Field label="Date of birth"><input className="field" type="date" value={dob} onChange={(e) => setDob(e.target.value)} /></Field>
            <Field label="Sex">
              <select className="field" value={sex} onChange={(e) => setSex(e.target.value as Sex)}>
                {SEX_OPTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </Field>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <Field label="Phone"><input className="field" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="(555) 010-2233" /></Field>
            <Field label="Email"><input className="field" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="grace@example.com" /></Field>
          </div>
          <Field label="Active problems"><input className="field" value={problems} onChange={(e) => setProblems(e.target.value)} placeholder="Comma-separated — e.g. Asthma, Hypertension" /></Field>
          <Field label="Medications"><input className="field" value={meds} onChange={(e) => setMeds(e.target.value)} placeholder="Comma-separated — e.g. Albuterol 90mcg PRN" /></Field>
          <Field label="Allergies"><input className="field" value={allergies} onChange={(e) => setAllergies(e.target.value)} placeholder="Comma-separated — e.g. Penicillin" /></Field>
        </div>
      )}

      {err && <div role="alert" style={{ marginTop: 14, padding: '9px 12px', borderRadius: 10, background: 'var(--danger-bg)', color: 'var(--danger)', fontSize: 13 }}>{err}</div>}

      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12, marginTop: 18 }}>
        <button className="btn btn-ghost" disabled={busy} onClick={() => !busy && onClose()}>Cancel</button>
        <button className="btn btn-primary" disabled={busy || loading} onClick={submit}>{busy ? 'Saving…' : isAdd ? 'Add patient' : 'Save changes'}</button>
      </div>
    </Overlay>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label style={{ display: 'block' }}>
      <div className="label-eyebrow" style={{ marginBottom: 6 }}>{label}</div>
      {children}
    </label>
  );
}

function Overlay({ children, onClose }: { children: ReactNode; onClose?: () => void }) {
  return (
    <div role="dialog" aria-modal="true" onClick={() => onClose?.()}
      style={{ position: 'fixed', inset: 0, zIndex: 8000, background: 'color-mix(in srgb, var(--ink) 42%, transparent)', display: 'grid', placeItems: 'center', padding: 20, overflowY: 'auto' }}>
      <div className="card" onClick={(e) => e.stopPropagation()} style={{ width: '100%', maxWidth: 520, padding: 28, boxShadow: 'var(--sh-lg)' }}>
        {children}
      </div>
    </div>
  );
}

/* registered on Window in bridge.ts so proto/visit.js-style screens could mount
 * it too; V2App imports this module and renders it directly. */
window.PatientFormModal = PatientFormModal;

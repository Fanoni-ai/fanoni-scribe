/* PatientEditSheet — inline patient editing as a slide-up bottom sheet.
 *
 * Tier 4 gap-screen #02 ("Patient inline edit"). The Patients page used to
 * be read-only — admins fixed typos via SQL or the API. This component
 * gives them an in-app sheet that PATCHes /api/patients/:id with only the
 * fields they actually changed (server-side schema is `PatientInput.partial()`).
 *
 * UI behavior matches the design pack:
 *   • Slide-up sheet covering ~88% of the screen
 *   • Sections: Identity / Allergies / Contact
 *   • Each edited field gets a blue "dirty" highlight + the section gets a
 *     "● EDITED" badge
 *   • Footer button reads "Save N changes" with a live count
 *   • "Writes to audit log" footer copy keeps the audit-trail-as-UX promise
 *
 * Opens from PatientDetailPage's "Edit patient" CTA. Cancel = discard;
 * Save = PATCH + close + refresh the chart.
 */
import { useEffect, useMemo, useState } from 'react';
import { patients as patientsApi, type ApiPatient, ApiError } from '../lib/api';

interface Props {
  patient: ApiPatient;
  onClose: () => void;
  onSaved: (updated: ApiPatient) => void;
}

interface DraftPatient {
  name: string;
  mrn: string;
  dob: string;          // YYYY-MM-DD
  sex: 'F' | 'M' | 'X' | 'U' | '';
  phone: string;
  email: string;
  problems: string[];
  meds: string[];
  allergies: string[];
}

function toDraft(p: ApiPatient): DraftPatient {
  return {
    name:      p.name,
    mrn:       p.mrn,
    dob:       p.dob ? p.dob.slice(0, 10) : '',
    sex:       (p.sex as DraftPatient['sex']) ?? '',
    phone:     p.phone ?? '',
    email:     p.email ?? '',
    problems:  [...p.problems],
    meds:      [...p.meds],
    allergies: [...p.allergies],
  };
}

export function PatientEditSheet({ patient, onClose, onSaved }: Props) {
  const original = useMemo(() => toDraft(patient), [patient.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const [draft, setDraft] = useState<DraftPatient>(original);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Compute which fields are dirty by comparing to original.
  const dirty = useMemo(() => ({
    name:      draft.name !== original.name,
    mrn:       draft.mrn !== original.mrn,
    dob:       draft.dob !== original.dob,
    sex:       draft.sex !== original.sex,
    phone:     draft.phone !== original.phone,
    email:     draft.email !== original.email,
    allergies: !arraysEqual(draft.allergies, original.allergies),
    problems:  !arraysEqual(draft.problems, original.problems),
    meds:      !arraysEqual(draft.meds, original.meds),
  }), [draft, original]);
  const dirtyCount = Object.values(dirty).filter(Boolean).length;

  // Lock body scroll while the sheet is open.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, []);

  async function onSave() {
    if (dirtyCount === 0) { onClose(); return; }
    setSubmitting(true);
    setError(null);
    try {
      // Only send the fields that actually changed — keeps audit-log noise
      // down + matches the server's partial schema.
      const patch: Partial<ApiPatient> = {};
      if (dirty.name)      patch.name = draft.name.trim();
      if (dirty.mrn)       patch.mrn = draft.mrn.trim();
      if (dirty.dob)       patch.dob = draft.dob || null;
      if (dirty.sex)       patch.sex = (draft.sex || null) as ApiPatient['sex'];
      if (dirty.phone)     patch.phone = draft.phone.trim() || null;
      if (dirty.email)     patch.email = draft.email.trim() || null;
      if (dirty.allergies) patch.allergies = draft.allergies;
      if (dirty.problems)  patch.problems  = draft.problems;
      if (dirty.meds)      patch.meds      = draft.meds;
      const updated = await patientsApi.update(patient.id, patch);
      onSaved(updated);
      onClose();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not save.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="patient-edit-sheet" role="dialog" aria-modal="true" aria-label="Edit patient">
      <div className="patient-edit-sheet__backdrop" onClick={onClose} />
      <div className="patient-edit-sheet__sheet">
        <div className="patient-edit-sheet__handle" />
        <div className="patient-edit-sheet__header">
          <button className="patient-edit-sheet__hdr-btn" onClick={onClose}>Cancel</button>
          <div className="patient-edit-sheet__title">Edit patient</div>
          <button
            className="patient-edit-sheet__hdr-btn patient-edit-sheet__hdr-btn--primary"
            onClick={onSave}
            disabled={submitting || dirtyCount === 0}
          >
            {submitting ? 'Saving…' : 'Save'}
          </button>
        </div>

        {dirtyCount > 0 && (
          <div className="patient-edit-sheet__dirty-strip">
            <span className="patient-edit-sheet__dirty-pill">● {dirtyCount} unsaved</span>
            <span className="patient-edit-sheet__dirty-hint">autosaves locally · syncs on save</span>
          </div>
        )}

        <div className="patient-edit-sheet__body">
          <Section label="Identity" edited={dirty.name || dirty.mrn || dirty.dob || dirty.sex}>
            <Field
              label="Name"
              value={draft.name}
              dirty={dirty.name}
              onChange={(v) => setDraft({ ...draft, name: v })}
            />
            <Field
              label="MRN"
              value={draft.mrn}
              dirty={dirty.mrn}
              mono
              onChange={(v) => setDraft({ ...draft, mrn: v })}
            />
            <Field
              label="Date of birth"
              type="date"
              value={draft.dob}
              dirty={dirty.dob}
              mono
              onChange={(v) => setDraft({ ...draft, dob: v })}
            />
            <SelectField
              label="Sex"
              value={draft.sex}
              dirty={dirty.sex}
              onChange={(v) => setDraft({ ...draft, sex: v as DraftPatient['sex'] })}
              options={[['', '—'], ['F', 'Female'], ['M', 'Male'], ['X', 'Non-binary'], ['U', 'Unknown']]}
            />
          </Section>

          <Section label="Allergies" edited={dirty.allergies}>
            <ChipEditor
              items={draft.allergies}
              color="warn"
              placeholder="Type an allergy + press Enter"
              onChange={(items) => setDraft({ ...draft, allergies: items })}
            />
          </Section>

          <Section label="Active problems" edited={dirty.problems}>
            <ChipEditor
              items={draft.problems}
              color="info"
              placeholder="Type a problem + press Enter"
              onChange={(items) => setDraft({ ...draft, problems: items })}
            />
          </Section>

          <Section label="Current medications" edited={dirty.meds}>
            <ChipEditor
              items={draft.meds}
              color="neutral"
              placeholder="Type a medication + press Enter"
              onChange={(items) => setDraft({ ...draft, meds: items })}
            />
          </Section>

          <Section label="Contact" edited={dirty.phone || dirty.email}>
            <Field
              label="Phone"
              value={draft.phone}
              dirty={dirty.phone}
              mono
              placeholder="(415) 555-0184"
              onChange={(v) => setDraft({ ...draft, phone: v })}
            />
            <Field
              label="Email"
              type="email"
              value={draft.email}
              dirty={dirty.email}
              placeholder="patient@example.com"
              onChange={(v) => setDraft({ ...draft, email: v })}
            />
          </Section>
        </div>

        {error && (
          <div role="alert" className="patient-edit-sheet__error">{error}</div>
        )}

        <div className="patient-edit-sheet__footer">
          <button
            className="btn btn-primary btn-lg btn--block"
            onClick={onSave}
            disabled={submitting || dirtyCount === 0}
          >
            {submitting
              ? 'Saving…'
              : dirtyCount === 0
                ? 'No changes'
                : `Save ${dirtyCount} change${dirtyCount === 1 ? '' : 's'}`}
          </button>
          <div className="patient-edit-sheet__audit-note">WRITES TO AUDIT LOG</div>
        </div>
      </div>
    </div>
  );
}

function Section({ label, edited, children }: { label: string; edited: boolean; children: React.ReactNode }) {
  return (
    <div className="patient-edit-sheet__section">
      <div className="patient-edit-sheet__section-head">
        <span className="patient-edit-sheet__section-label">{label}</span>
        {edited && <span className="patient-edit-sheet__section-edited">● EDITED</span>}
      </div>
      {children}
    </div>
  );
}

function Field({
  label, value, onChange, dirty, mono, type = 'text', placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  dirty?: boolean;
  mono?: boolean;
  type?: 'text' | 'date' | 'email';
  placeholder?: string;
}) {
  return (
    <label className="patient-edit-sheet__field">
      <span className="patient-edit-sheet__field-label">{label}</span>
      <input
        type={type}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className={`patient-edit-sheet__input${dirty ? ' patient-edit-sheet__input--dirty' : ''}${mono ? ' patient-edit-sheet__input--mono' : ''}`}
      />
    </label>
  );
}

function SelectField({
  label, value, onChange, dirty, options,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  dirty?: boolean;
  options: [string, string][];
}) {
  return (
    <label className="patient-edit-sheet__field">
      <span className="patient-edit-sheet__field-label">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`patient-edit-sheet__input${dirty ? ' patient-edit-sheet__input--dirty' : ''}`}
      >
        {options.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </select>
    </label>
  );
}

function ChipEditor({
  items, onChange, placeholder, color = 'neutral',
}: {
  items: string[];
  onChange: (next: string[]) => void;
  placeholder?: string;
  color?: 'warn' | 'info' | 'neutral';
}) {
  const [draft, setDraft] = useState('');
  function add() {
    const v = draft.trim();
    if (!v || items.includes(v)) { setDraft(''); return; }
    onChange([...items, v]);
    setDraft('');
  }
  function remove(idx: number) {
    onChange(items.filter((_, i) => i !== idx));
  }
  return (
    <div className={`patient-edit-sheet__chips patient-edit-sheet__chips--${color}`}>
      {items.map((it, i) => (
        <span key={`${it}:${i}`} className={`patient-edit-sheet__chip patient-edit-sheet__chip--${color}`}>
          {it}
          <button
            type="button"
            onClick={() => remove(i)}
            aria-label={`Remove ${it}`}
            className="patient-edit-sheet__chip-x"
          >×</button>
        </span>
      ))}
      <input
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(); }
          if (e.key === 'Backspace' && draft === '' && items.length > 0) {
            // pop the last chip
            onChange(items.slice(0, -1));
          }
        }}
        onBlur={() => { if (draft.trim()) add(); }}
        placeholder={items.length === 0 ? placeholder : ''}
        className="patient-edit-sheet__chip-input"
      />
    </div>
  );
}

function arraysEqual(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

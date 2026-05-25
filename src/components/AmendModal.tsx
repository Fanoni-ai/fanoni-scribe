/* AmendModal — full-screen overlay for editing a SIGNED visit's SOAP.
 *
 * HIPAA addendum pattern: the original signature stays; this writes an
 * amendment row that captures (prior soap, new soap, reason) and bumps
 * the visit's amendment_count. The original signed_at / signed_by are
 * preserved on the visit row.
 *
 * UI scope for v1:
 *   - Edit Chief Complaint (single-line)
 *   - Edit HPI (multi-line)
 *   - Edit Assessment items (one per line)
 *   - Edit Plan items (one per line)
 *   - Required reason field (>= 5 chars; gates the Save button)
 * Deferred to follow-ups:
 *   - ICD-10 / CPT editor (structured, needs typeahead)
 *   - Vitals / medications (own resource UIs)
 *   - Inline diff visualization (we show before/after in the History drawer)
 */
import { useMemo, useState } from 'react';
import { visits as visitsApi, ApiError, type ApiSoap, type ApiVisit } from '../lib/api';

interface Props {
  visit: ApiVisit;
  onClose: () => void;
  onAmended: (updated: ApiVisit) => void;
}

export function AmendModal({ visit, onClose, onAmended }: Props) {
  const original = useMemo<ApiSoap>(() => visit.soap ?? emptySoap(), [visit.soap]);
  const [chiefComplaint, setChiefComplaint] = useState(visit.chiefComplaint ?? '');
  const [hpi, setHpi]                       = useState(original.hpi);
  const [assessment, setAssessment]         = useState((original.assessment ?? []).join('\n'));
  const [plan, setPlan]                     = useState((original.plan ?? []).join('\n'));
  const [reason, setReason]                 = useState('');
  const [saving, setSaving]                 = useState(false);
  const [error, setError]                   = useState<string | null>(null);

  // Track which sections actually changed — surfaced as a badge on the
  // amendment entry in the history drawer.
  const changedSections = useMemo<string[]>(() => {
    const out: string[] = [];
    if (chiefComplaint !== (visit.chiefComplaint ?? '')) out.push('chiefComplaint');
    if (hpi !== original.hpi) out.push('hpi');
    if (assessment !== (original.assessment ?? []).join('\n')) out.push('assessment');
    if (plan !== (original.plan ?? []).join('\n')) out.push('plan');
    return out;
  }, [chiefComplaint, hpi, assessment, plan, visit.chiefComplaint, original]);

  const canSave = reason.trim().length >= 5 && changedSections.length > 0 && !saving;

  async function onSave() {
    if (!canSave) return;
    setSaving(true);
    setError(null);

    const newSoap: ApiSoap = {
      ...original,
      hpi,
      assessment: linesToArray(assessment),
      plan: linesToArray(plan),
    };

    try {
      const updated = await visitsApi.amend(visit.id, {
        soap: newSoap,
        chiefComplaint,
        reason: reason.trim(),
        changedSections,
      });
      onAmended(updated);
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save amendment.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="amend-modal-title"
      style={{
        position: 'fixed', inset: 0, zIndex: 60,
        background: 'rgba(0,0,0,0.45)',
        display: 'flex', alignItems: 'flex-start', justifyContent: 'center',
        padding: '4vh 16px', overflowY: 'auto',
      }}
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div style={{
        width: '100%', maxWidth: 760, background: 'var(--surface)',
        borderRadius: 12, boxShadow: '0 24px 64px rgba(0,0,0,0.25)',
        display: 'flex', flexDirection: 'column',
      }}>
        {/* Header */}
        <header style={{
          padding: '18px 22px', borderBottom: '1px solid var(--border)',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        }}>
          <div>
            <h2 id="amend-modal-title" style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>
              Amend signed note
            </h2>
            <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--fg-3)' }}>
              {visit.patientName} · {visit.signedAt ? new Date(visit.signedAt).toLocaleString() : ''}
              {visit.amendmentCount > 0 && (
                <> · {visit.amendmentCount} prior amendment{visit.amendmentCount === 1 ? '' : 's'}</>
              )}
            </p>
          </div>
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

        {/* Body */}
        <div style={{ padding: '18px 22px', display: 'flex', flexDirection: 'column', gap: 16 }}>
          <NoteField label="Chief complaint" value={chiefComplaint} onChange={setChiefComplaint} rows={1} data-testid="amend-chief" />
          <NoteField label="HPI" value={hpi} onChange={setHpi} rows={5} data-testid="amend-hpi" />
          <NoteField
            label="Assessment"
            value={assessment}
            onChange={setAssessment}
            rows={4}
            hint="One diagnosis per line."
            data-testid="amend-assessment"
          />
          <NoteField
            label="Plan"
            value={plan}
            onChange={setPlan}
            rows={4}
            hint="One action per line."
            data-testid="amend-plan"
          />

          <hr style={{ border: 0, borderTop: '1px solid var(--border)', margin: '4px 0' }} />

          <NoteField
            label="Reason for amendment"
            required
            value={reason}
            onChange={setReason}
            rows={2}
            placeholder="e.g. Corrected transcription error in HPI; ICD-10 code mismatched the Assessment."
            hint={
              reason.trim().length === 0
                ? 'Required. Type a reason — it goes into the permanent audit trail with your name.'
                : reason.trim().length < 5
                  ? `Reason needs ${5 - reason.trim().length} more character${5 - reason.trim().length === 1 ? '' : 's'} (minimum 5).`
                  : 'Goes into the permanent audit trail with your name.'
            }
            hintTone={reason.trim().length > 0 && reason.trim().length < 5 ? 'warn' : undefined}
            data-testid="amend-reason"
          />

          {error && (
            <div role="alert" style={{
              padding: 10, borderRadius: 8,
              background: 'var(--err-soft)', color: 'var(--err)', fontSize: 13,
            }}>{error}</div>
          )}
        </div>

        {/* Footer */}
        <footer style={{
          padding: '14px 22px', borderTop: '1px solid var(--border)',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12,
        }}>
          <span style={{ fontSize: 12, color: 'var(--fg-3)' }}>
            {changedSections.length === 0
              ? 'No changes yet'
              : `Changes: ${changedSections.map(sectionLabel).join(' · ')}`}
          </span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-sm" onClick={onClose} disabled={saving} data-testid="amend-cancel">
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={onSave}
              disabled={!canSave}
              title={
                reason.trim().length < 5 ? 'Enter a reason (5+ chars)' :
                changedSections.length === 0 ? 'Edit at least one section' : ''
              }
              data-testid="amend-save"
            >
              {saving ? 'Saving…' : 'Save amendment'}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}

/* ─── Internal bits ─────────────────────────────────────────────────── */

function NoteField({
  label, value, onChange, rows = 3, placeholder, hint, hintTone, required,
  'data-testid': testid,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  rows?: number;
  placeholder?: string;
  hint?: string;
  hintTone?: 'warn';
  required?: boolean;
  'data-testid'?: string;
}) {
  const hintColor = hintTone === 'warn' ? 'var(--warning, #b45309)' : 'var(--fg-3)';
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <span style={{ fontSize: 13, fontWeight: 500, color: 'var(--fg-2)' }}>
        {label}{required && <span style={{ color: 'var(--err)' }}> *</span>}
      </span>
      {rows <= 1 ? (
        <input
          className="input"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          style={{ fontFamily: 'inherit' }}
          data-testid={testid}
        />
      ) : (
        <textarea
          rows={rows}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          style={{
            width: '100%',
            padding: '10px 12px',
            border: '1px solid var(--border)',
            borderRadius: 8,
            background: 'var(--bg)',
            color: 'var(--fg)',
            fontFamily: 'inherit',
            fontSize: 14,
            lineHeight: 1.5,
            resize: 'vertical',
          }}
          data-testid={testid}
        />
      )}
      {hint && <span style={{ fontSize: 12, color: hintColor, fontWeight: hintTone ? 500 : 400 }}>{hint}</span>}
    </label>
  );
}

function emptySoap(): ApiSoap {
  return {
    chiefComplaint: '', hpi: '', ros: {}, exam: {},
    assessment: [], plan: [], icd10: [], cpt: [], em: '',
  };
}

function linesToArray(s: string): string[] {
  return s.split('\n').map((line) => line.trim()).filter(Boolean);
}

function sectionLabel(s: string): string {
  switch (s) {
    case 'chiefComplaint': return 'Chief complaint';
    case 'hpi':            return 'HPI';
    case 'assessment':     return 'Assessment';
    case 'plan':           return 'Plan';
    default:               return s;
  }
}

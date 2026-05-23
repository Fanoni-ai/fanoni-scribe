/* Admin — ported from web/screens-3.jsx Admin.
 * Pill tabs across the top. We wire only the bits we have backend support for;
 * the rest are read-only mock controls per the design.
 */
import { useEffect, useRef, useState } from 'react';
import { Topbar } from '../../components/WebShell';
import { Icon } from '../../components/Icon';
import { useAuth } from '../../lib/auth-context';
import {
  health as healthApi,
  tenant as tenantApi,
  type DocumentationLanguage,
  type TenantPatch,
} from '../../lib/api';
import { useFetch } from '../../lib/use-fetch';

type Tab = 'tenant' | 'ehr' | 'templates' | 'consent' | 'retention' | 'security';

export function AdminPage() {
  const [tab, setTab] = useState<Tab>('tenant');
  return (
    <>
      <Topbar hideSearch crumb="ADMIN" title="Settings" />
      <div className="page">
        <div className="pill-tabs" style={{ marginBottom: 20 }}>
          {([
            ['tenant',    'Tenant'],
            ['ehr',       'EHR integration'],
            ['templates', 'Templates'],
            ['consent',   'Consent'],
            ['retention', 'Data retention'],
            ['security',  'Security'],
          ] as const).map(([k, l]) => (
            <button key={k} onClick={() => setTab(k)} className={tab === k ? 'active' : ''}>{l}</button>
          ))}
        </div>

        <div className="wcard">
          {tab === 'tenant'    && <TenantTab />}
          {tab === 'ehr'       && <EhrTab />}
          {tab === 'templates' && <TemplatesTab />}
          {tab === 'consent'   && <ConsentTab />}
          {tab === 'retention' && <RetentionTab />}
          {tab === 'security'  && <SecurityTab />}
        </div>
      </div>
    </>
  );
}

function Row({ label, sub, children }: { label: string; sub?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="admin-row">
      <div className="label-col">
        <h6>{label}</h6>
        {sub && <p>{sub}</p>}
      </div>
      <div className="control-col">{children}</div>
    </div>
  );
}

/* Shared hook: gives every Settings tab a tenant snapshot + a `save(patch)`
 * that PATCHes and refetches. Renders a tiny "Saving… / ✓ Saved" indicator.
 *
 * Components call `save({ name: e.target.value })` on blur or change. We
 * debounce only the indicator label flap so it doesn't blink. */
function useTenantSettings() {
  const q = useFetch('tenant', () => tenantApi.get());
  const [savingAt, setSavingAt] = useState<number | null>(null);
  const [savedAt, setSavedAt]   = useState<number | null>(null);
  const [err, setErr]           = useState<string | null>(null);

  async function save(patch: TenantPatch) {
    setSavingAt(Date.now()); setErr(null);
    try {
      await tenantApi.update(patch);
      await q.refetch();
      setSavedAt(Date.now());
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setSavingAt(null);
    }
  }
  const status =
    err       ? <span style={{ color: 'var(--danger, #b91c1c)' }}>{err}</span> :
    savingAt  ? <span style={{ color: 'var(--fg-3)' }}>Saving…</span> :
    savedAt && Date.now() - savedAt < 2000 ? <span style={{ color: 'var(--success, #16a34a)' }}>✓ Saved</span> :
    null;
  return { tenant: q.data, loading: q.loading, error: q.error, save, status };
}

/* Debounced text input that PATCHes the tenant on blur OR after typing pause.
 * Avoids spamming the API on every keystroke. */
function DebouncedField({
  value, onSave, multiline, placeholder, rows,
}: {
  value: string;
  onSave: (next: string) => void;
  multiline?: boolean;
  placeholder?: string;
  rows?: number;
}) {
  const [local, setLocal] = useState(value);
  const t = useRef<number | null>(null);
  // Keep local in sync when parent value updates after a save.
  useEffect(() => { setLocal(value); }, [value]);
  function schedule(v: string) {
    setLocal(v);
    if (t.current) window.clearTimeout(t.current);
    t.current = window.setTimeout(() => {
      if (v !== value) onSave(v);
    }, 700);
  }
  function flush() {
    if (t.current) { window.clearTimeout(t.current); t.current = null; }
    if (local !== value) onSave(local);
  }
  if (multiline) {
    return (
      <textarea
        rows={rows ?? 3}
        value={local}
        placeholder={placeholder}
        onChange={(e) => schedule(e.target.value)}
        onBlur={flush}
      />
    );
  }
  return (
    <input
      type="text"
      value={local}
      placeholder={placeholder}
      onChange={(e) => schedule(e.target.value)}
      onBlur={flush}
    />
  );
}

function TenantTab() {
  const { user } = useAuth();
  const { tenant, save, status } = useTenantSettings();

  return (
    <>
      <Row label="Organization name" sub="Shown on patient consent and signed notes.">
        <DebouncedField
          value={tenant?.name ?? ''}
          onSave={(v) => save({ name: v })}
          placeholder="Fanoni Health · Internal Medicine"
        />
        <span style={{ marginLeft: 12, fontSize: 12 }}>{status}</span>
      </Row>
      <Row label="Tenant ID">
        <input value={user?.tenantId ?? ''} readOnly className="t-mono" />
      </Row>
      <Row
        label="Documentation language"
        sub="What language SOAP notes are written in. The transcript always stays in the spoken language; only the structured note is translated. ICD-10 codes are international (same code regardless of language)."
      >
        <select
          value={tenant?.documentationLanguage ?? 'en'}
          onChange={(e) => void save({ documentationLanguage: e.target.value as DocumentationLanguage })}
          disabled={!tenant}
        >
          <option value="en">English</option>
          <option value="fr">French / Français</option>
          <option value="yo">Yoruba / Yorùbá</option>
          <option value="ha">Hausa</option>
          <option value="ig">Igbo / Ásụ̀sụ̀ Ìgbò</option>
          <option value="patient">Match patient's language</option>
        </select>
      </Row>
      <Row label="Address" sub="Used on patient-facing communications.">
        <DebouncedField
          multiline rows={3}
          value={tenant?.address ?? ''}
          onSave={(v) => save({ address: v || null })}
          placeholder="123 Main St…"
        />
      </Row>
      <Row label="Primary timezone">
        <select
          value={tenant?.timezone ?? 'UTC'}
          onChange={(e) => void save({ timezone: e.target.value })}
          disabled={!tenant}
        >
          <option value="UTC">UTC</option>
          <option value="America/New_York">Eastern (US &amp; Canada)</option>
          <option value="America/Chicago">Central</option>
          <option value="America/Los_Angeles">Pacific</option>
          <option value="Africa/Lagos">Africa/Lagos</option>
        </select>
      </Row>
      <Row label="State / region of practice" sub="Determines consent language and applicable law.">
        <select
          value={tenant?.stateOfPractice ?? ''}
          onChange={(e) => void save({ stateOfPractice: e.target.value || null })}
          disabled={!tenant}
        >
          <option value="">— select —</option>
          <option value="Maryland">Maryland</option>
          <option value="California">California</option>
          <option value="New York">New York</option>
          <option value="Nigeria (NDPR)">Nigeria (NDPR)</option>
          <option value="United Kingdom">United Kingdom (UK GDPR)</option>
        </select>
      </Row>
    </>
  );
}

function EhrTab() {
  const { data, loading, error } = useFetch('health', () => healthApi.get());
  return (
    <>
      {loading && <div style={{ padding: 20, color: 'var(--fg-3)' }}>Probing…</div>}
      {error   && <div style={{ padding: 20, color: 'var(--danger)' }}>Could not reach API health endpoint.</div>}
      {data && (
        <div style={{
          padding: '14px 20px', display: 'flex', alignItems: 'center', gap: 12,
          background: data.db ? 'var(--success-bg)' : 'var(--danger-bg)',
          borderTopLeftRadius: 14, borderTopRightRadius: 14,
          borderBottom: '1px solid var(--hairline)',
        }}>
          <span style={{ width: 8, height: 8, borderRadius: 4, background: data.db ? 'var(--success)' : 'var(--danger)' }} />
          <div style={{ fontSize: 13, color: data.db ? 'var(--success)' : 'var(--danger)', fontWeight: 600 }}>
            {data.db ? 'Postgres connected' : 'Postgres unreachable'}
            {' · '}
            {data.llm.configured ? `Gemini configured (${data.llm.proModel})` : 'Gemini not configured'}
          </div>
          <span className="t-mono" style={{ marginLeft: 'auto', fontSize: 11, color: 'var(--fg-3)' }}>{data.version}</span>
        </div>
      )}
      <Row label="LLM provider" sub="Single Gemini key powers ambient-scribe (Pro) and coding-suggest (Flash).">
        <input value="Google · Gemini" readOnly />
      </Row>
      <Row label="Ambient-scribe model">
        <input value={data?.llm.proModel ?? '—'} readOnly className="t-mono" />
      </Row>
      <Row label="Coding-suggest model">
        <input value={data?.llm.flashModel ?? '—'} readOnly className="t-mono" />
      </Row>
      <Row label="FHIR destination" sub="Where signed notes will be pushed (v1.5).">
        <select defaultValue="fanoni">
          <option value="fanoni">Fanoni FHIR (default)</option>
          <option value="epic">Epic (HL7 v2 — v1.5)</option>
          <option value="openmrs">OpenMRS (v1.5)</option>
          <option value="bahmni">Bahmni (v1.5)</option>
        </select>
      </Row>
    </>
  );
}

function TemplatesTab() {
  const templates = [
    { name: 'Standard SOAP',  sub: 'Subjective / Objective / Assessment / Plan', active: true,  versions: 'v2.1 · default' },
    { name: 'H&P (Admission)', sub: 'Full history and physical',                  active: false, versions: 'v1.0' },
    { name: 'GIRP (Behavioral)', sub: 'Goal / Intervention / Response / Plan',    active: false, versions: 'v1.4' },
    { name: 'DAP (Mental health)', sub: 'Data / Assessment / Plan',               active: false, versions: 'v1.0' },
  ];
  return (
    <>
      {templates.map((t, i) => (
        <div key={i} style={{
          display: 'flex', alignItems: 'center', gap: 14,
          padding: '16px 20px',
          borderBottom: i === templates.length - 1 ? 'none' : '1px solid var(--hairline)',
        }}>
          <div style={{
            width: 36, height: 36, borderRadius: 10, background: 'var(--surface-2)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--fg-3)',
          }}><Icon.Doc /></div>
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: 500, fontSize: 14 }}>{t.name}</div>
            <div style={{ fontSize: 12, color: 'var(--fg-3)' }}>{t.sub}</div>
          </div>
          <div className="t-mono" style={{ fontSize: 11, color: 'var(--fg-3)' }}>{t.versions}</div>
          {t.active ? <span className="wchip signed">Default</span> : <button className="btn btn-sm">Make default</button>}
          <Icon.ChevR style={{ color: 'var(--fg-4)', width: 16, height: 16 }} />
        </div>
      ))}
    </>
  );
}

const DEFAULT_CONSENT_TEMPLATE = `Dr. {provider} would like to use Fanoni Scribe during today's visit to help create your medical note.

• The visit will be recorded with audio only — no video.
• The recording is used to draft your note, then deleted within {retention_days} days.
• Your provider reviews and signs every note before it enters your chart.
• You can withdraw consent at any time — just say so or tap End.`;

function ConsentTab() {
  const { tenant, save, status } = useTenantSettings();
  return (
    <>
      <Row
        label="Consent template"
        sub={
          <>
            Edit the words your patient sees on the consent screen. You can use{' '}
            <code className="t-mono t-small">{'{provider}'}</code> and{' '}
            <code className="t-mono t-small">{'{retention_days}'}</code>{' '}
            — they are filled in per visit. Save happens automatically.
          </>
        }
      >
        <DebouncedField
          multiline
          rows={8}
          value={tenant?.consentTemplate ?? DEFAULT_CONSENT_TEMPLATE}
          onSave={(v) => save({ consentTemplate: v === DEFAULT_CONSENT_TEMPLATE ? null : v })}
          placeholder={DEFAULT_CONSENT_TEMPLATE}
        />
        <span style={{ marginLeft: 12, fontSize: 12 }}>{status}</span>
      </Row>
      <Row label="Default language" sub="The consent flow itself uses the tenant Documentation language.">
        <span className="wchip draft no-dot">
          {tenant?.documentationLanguage === 'en' ? 'English'
           : tenant?.documentationLanguage === 'fr' ? 'French'
           : tenant?.documentationLanguage === 'yo' ? 'Yoruba'
           : tenant?.documentationLanguage === 'ha' ? 'Hausa'
           : tenant?.documentationLanguage === 'ig' ? 'Igbo'
           : 'Match patient'}
        </span>
      </Row>
      <Row label="Require signature" sub="Recording cannot start until the patient signs.">
        <span className="wchip signed">Always on</span>
      </Row>
    </>
  );
}

function RetentionTab() {
  return (
    <>
      <Row label="Audio retention" sub="How long recordings are stored before automatic deletion.">
        <select defaultValue="30">
          <option value="7">7 days</option>
          <option value="30">30 days</option>
          <option value="90">90 days</option>
        </select>
      </Row>
      <Row label="Transcript retention" sub="Signed notes are always retained per HIPAA. This applies to drafts only.">
        <select defaultValue="90">
          <option value="30">30 days</option>
          <option value="90">90 days</option>
          <option value="365">365 days</option>
        </select>
      </Row>
      <Row label="Data residency" sub="Where your patient data is stored at rest.">
        <select defaultValue="us-east">
          <option value="us-east">US East (Virginia) — Default</option>
          <option value="us-west">US West (Oregon)</option>
          <option value="ng">Africa (Lagos)</option>
        </select>
      </Row>
    </>
  );
}

function SecurityTab() {
  const { data: health } = useFetch('admin:health', () => healthApi.get());

  // Pipeline + LLM status come straight from /api/health — no manual config.
  const baaEligible = health?.pipeline?.gemini?.baaEligible === true;
  const llmMode     = health?.pipeline?.gemini?.mode ?? 'unknown';

  return (
    <>
      <Row label="Password hashing"><input value="bcrypt, cost 12" readOnly /></Row>
      <Row label="JWT"><input value="access 15m · refresh 14d (httpOnly, rotated)" readOnly /></Row>
      <Row label="Tenant isolation"><input value="Postgres row-level security, NOBYPASSRLS app role, every query under withTenant()" readOnly /></Row>
      <Row label="Audit log"><input value="Every mutation logged. CSV export available. 7-year retention." readOnly /></Row>
      <Row
        label="BAA status"
        sub="Vertex AI on the fanoni GCP project is covered by Google's BAA. The public Generative Language API is NOT."
      >
        {baaEligible ? (
          <span className="wchip signed">✓ Active — Vertex AI ({llmMode})</span>
        ) : (
          <span className="wchip processing">Not BAA-eligible — currently {llmMode}</span>
        )}
      </Row>
      <Row label="TLS" sub="Cloud Run terminates HTTPS with a Google-managed certificate. All traffic between client + scribe + api is HTTPS.">
        <span className="wchip signed">✓ HTTPS (Cloud Run-managed)</span>
      </Row>
      <Row label="Audio storage" sub="GCS bucket with 30-day object lifecycle. SSE-KMS at rest.">
        <span className="wchip signed">✓ Encrypted, 30-day lifecycle</span>
      </Row>
      <Row label="Clinical mirror" sub="FHIR R4 dual-write to GCP Healthcare API for EHR compatibility.">
        <span className="wchip signed">✓ Active</span>
      </Row>
    </>
  );
}


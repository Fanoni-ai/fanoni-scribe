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
  admin as adminApi,
  ApiError,
  type DocumentationLanguage,
  type TenantPatch,
  type ApiSuppression,
} from '../../lib/api';
import { useFetch } from '../../lib/use-fetch';

/* 50 US states + DC + Puerto Rico, alphabetized. Used in Settings →
 * Tenant → State of practice. Driving clinical-licensure UI off this
 * list also forces us to add new states deliberately (vs. accepting
 * free text that gets misspelled). */
const US_STATES: { code: string; name: string }[] = [
  { code: 'AL', name: 'Alabama' }, { code: 'AK', name: 'Alaska' },
  { code: 'AZ', name: 'Arizona' }, { code: 'AR', name: 'Arkansas' },
  { code: 'CA', name: 'California' }, { code: 'CO', name: 'Colorado' },
  { code: 'CT', name: 'Connecticut' }, { code: 'DE', name: 'Delaware' },
  { code: 'DC', name: 'District of Columbia' }, { code: 'FL', name: 'Florida' },
  { code: 'GA', name: 'Georgia' }, { code: 'HI', name: 'Hawaii' },
  { code: 'ID', name: 'Idaho' }, { code: 'IL', name: 'Illinois' },
  { code: 'IN', name: 'Indiana' }, { code: 'IA', name: 'Iowa' },
  { code: 'KS', name: 'Kansas' }, { code: 'KY', name: 'Kentucky' },
  { code: 'LA', name: 'Louisiana' }, { code: 'ME', name: 'Maine' },
  { code: 'MD', name: 'Maryland' }, { code: 'MA', name: 'Massachusetts' },
  { code: 'MI', name: 'Michigan' }, { code: 'MN', name: 'Minnesota' },
  { code: 'MS', name: 'Mississippi' }, { code: 'MO', name: 'Missouri' },
  { code: 'MT', name: 'Montana' }, { code: 'NE', name: 'Nebraska' },
  { code: 'NV', name: 'Nevada' }, { code: 'NH', name: 'New Hampshire' },
  { code: 'NJ', name: 'New Jersey' }, { code: 'NM', name: 'New Mexico' },
  { code: 'NY', name: 'New York' }, { code: 'NC', name: 'North Carolina' },
  { code: 'ND', name: 'North Dakota' }, { code: 'OH', name: 'Ohio' },
  { code: 'OK', name: 'Oklahoma' }, { code: 'OR', name: 'Oregon' },
  { code: 'PA', name: 'Pennsylvania' }, { code: 'PR', name: 'Puerto Rico' },
  { code: 'RI', name: 'Rhode Island' }, { code: 'SC', name: 'South Carolina' },
  { code: 'SD', name: 'South Dakota' }, { code: 'TN', name: 'Tennessee' },
  { code: 'TX', name: 'Texas' }, { code: 'UT', name: 'Utah' },
  { code: 'VT', name: 'Vermont' }, { code: 'VA', name: 'Virginia' },
  { code: 'WA', name: 'Washington' }, { code: 'WV', name: 'West Virginia' },
  { code: 'WI', name: 'Wisconsin' }, { code: 'WY', name: 'Wyoming' },
];

/* Human-readable labels for the DocumentationLanguage values exposed in
 * Settings → Tenant. Kept in one place so the language pill in the
 * Consent tab + any other display surface stay in sync with the
 * dropdown. */
const LANGUAGE_DISPLAY: Record<DocumentationLanguage, string> = {
  en: 'English',
  es: 'Spanish',
  zh: 'Chinese',
  vi: 'Vietnamese',
  tl: 'Tagalog',
  ar: 'Arabic',
  fr: 'French',
  patient: 'Match patient',
};

type Tab = 'tenant' | 'pipeline' | 'ehr' | 'templates' | 'consent' | 'retention' | 'security' | 'email';

export function AdminPage() {
  const [tab, setTab] = useState<Tab>('tenant');
  return (
    <>
      <Topbar hideSearch crumb="ADMIN" title="Settings" />
      <div className="page">
        <div className="pill-tabs" style={{ marginBottom: 20 }}>
          {([
            ['tenant',    'Tenant'],
            ['pipeline',  'AI / Pipeline'],
            ['ehr',       'EHR integration'],
            ['templates', 'Templates'],
            ['consent',   'Consent'],
            ['retention', 'Data retention'],
            ['security',  'Security'],
            ['email',     'Email'],
          ] as const).map(([k, l]) => (
            <button key={k} onClick={() => setTab(k)} className={tab === k ? 'active' : ''}>{l}</button>
          ))}
        </div>

        <div className="wcard">
          {tab === 'tenant'    && <TenantTab />}
          {tab === 'pipeline'  && <PipelineTab />}
          {tab === 'ehr'       && <EhrTab />}
          {tab === 'templates' && <TemplatesTab />}
          {tab === 'consent'   && <ConsentTab />}
          {tab === 'retention' && <RetentionTab />}
          {tab === 'security'  && <SecurityTab />}
          {tab === 'email'     && <EmailTab />}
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
          {/* USA-first language set — US Census top non-English languages.
              Listed roughly in order of speaker count. ICD-10 codes stay
              identical across all languages — only the human-readable
              descriptor differs. */}
          <option value="en">English</option>
          <option value="es">Spanish / Español</option>
          <option value="zh">Chinese / 中文</option>
          <option value="vi">Vietnamese / Tiếng Việt</option>
          <option value="tl">Tagalog / Filipino</option>
          <option value="ar">Arabic / العربية</option>
          <option value="fr">French / Français</option>
          <option value="patient">Match patient's language</option>
        </select>
      </Row>
      <Row label="Address" sub="Used on patient-facing communications + signed notes.">
        <DebouncedField
          multiline rows={3}
          value={tenant?.address ?? ''}
          onSave={(v) => save({ address: v || null })}
          placeholder="123 Main St, Suite 400&#10;San Francisco, CA 94105"
        />
      </Row>
      <Row label="Primary timezone">
        <select
          value={tenant?.timezone ?? 'America/New_York'}
          onChange={(e) => void save({ timezone: e.target.value })}
          disabled={!tenant}
        >
          <option value="America/New_York">Eastern (ET)</option>
          <option value="America/Chicago">Central (CT)</option>
          <option value="America/Denver">Mountain (MT)</option>
          <option value="America/Phoenix">Arizona (no DST)</option>
          <option value="America/Los_Angeles">Pacific (PT)</option>
          <option value="America/Anchorage">Alaska (AKT)</option>
          <option value="Pacific/Honolulu">Hawaii (HST)</option>
          <option value="UTC">UTC</option>
        </select>
      </Row>
      <Row label="State of practice" sub="Drives state-specific consent language + applicable medical-board rules.">
        <select
          value={tenant?.stateOfPractice ?? ''}
          onChange={(e) => void save({ stateOfPractice: e.target.value || null })}
          disabled={!tenant}
        >
          <option value="">— select state —</option>
          {US_STATES.map((s) => (
            <option key={s.code} value={s.name}>{s.name}</option>
          ))}
        </select>
      </Row>
    </>
  );
}

/* AI / Pipeline tab — what was previously the "EHR integration" tab. Shows
 * the LLM provider, the two Gemini model IDs, and the AWS Comprehend Medical
 * augment status. This is internal AI-pipeline configuration, NOT EHR
 * interop — they belong on separate tabs. */
function PipelineTab() {
  const { data, loading, error } = useFetch('health', () => healthApi.get());
  /* `health` is now richer than the legacy `llm` field — pull the
   * comprehend-medical augment block off the new shape when present. */
  const cm = data?.pipeline?.comprehendMedicalAugment;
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
        <input value="Google · Gemini (Vertex AI · BAA-eligible)" readOnly />
      </Row>
      <Row label="Ambient-scribe model" sub="Step 1 (transcribe) + step 2 (structured extract).">
        <input value={data?.llm.proModel ?? '—'} readOnly className="t-mono" />
      </Row>
      <Row label="Coding-suggest model" sub="Step 3 (ICD-10 + CPT + E/M).">
        <input value={data?.llm.flashModel ?? '—'} readOnly className="t-mono" />
      </Row>
      <Row label="AWS Comprehend Medical augment" sub="Optional cross-vendor verification on every visit (ICD-10 + RxNorm + SNOMED).">
        <input
          value={cm
            ? `${cm.active ? 'Active' : 'Inactive'} · ${cm.region} · min-score ${cm.minScore}${!cm.configured ? ' · NOT CONFIGURED' : ''}`
            : 'unavailable on this build'}
          readOnly
          className="t-mono"
        />
      </Row>
    </>
  );
}

/* EHR integration tab — REAL EHR interop config. Shows the destination
 * for signed-note FHIR push + per-vendor connection status. Today only
 * the built-in Fanoni FHIR is wired up; the others list a "Coming soon"
 * status until tenant operators wire each vendor's SMART-on-FHIR
 * launch URL + OAuth credentials. */
/* EHR vendor logos use Clearbit's free Logo API (https://logo.clearbit.com/{domain}).
 * It's the de-facto standard for SaaS company logos — no API key, no rate limit
 * for reasonable use, returns a clean PNG. If a logo fails to load (vendor
 * deindexed, network error, etc.) we fall back to a brand-colored letter
 * tile via the <VendorLogo> onError handler — so the UI never looks broken. */
function VendorLogo({ name, domain, color }: { name: string; domain?: string; color: string }) {
  const [errored, setErrored] = useState(false);
  const initial = name.replace(/[^A-Za-z]/g, '').slice(0, 1).toUpperCase() || '?';
  const showFallback = errored || !domain;
  return (
    <div style={{
      width: 44, height: 44, borderRadius: 10,
      background: showFallback ? color : '#fff',
      border: '1px solid var(--hairline)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      flexShrink: 0, overflow: 'hidden',
    }}>
      {showFallback ? (
        <span style={{ color: '#fff', fontWeight: 700, fontSize: 18, letterSpacing: -0.5 }}>{initial}</span>
      ) : (
        <img
          src={`https://logo.clearbit.com/${domain}`}
          alt={`${name} logo`}
          width={36}
          height={36}
          style={{ objectFit: 'contain', maxWidth: '80%', maxHeight: '80%' }}
          onError={() => setErrored(true)}
          loading="lazy"
        />
      )}
    </div>
  );
}

interface Vendor {
  id: string;
  name: string;
  status: 'connected' | 'available' | 'planned';
  note: string;
  domain?: string;   // Clearbit logo lookup; omit for non-company entries (custom endpoint)
  color: string;     // Brand color used by the letter-mark fallback
}

function EhrTab() {
  const vendors: Vendor[] = [
    { id: 'fanoni',           name: 'Fanoni EHR',                  status: 'connected', note: 'Built-in. Reads FHIR R4 from FANONI_EHR_FHIR_BASE_URL; SSO auto-provisions provider accounts.', domain: 'fanoni.ai',          color: '#0ea5e9' },
    { id: 'gcp-healthcare',   name: 'Google Cloud Healthcare API', status: 'connected', note: 'Dual-write of every signed visit to FHIR R4 store (BAA-eligible). Backend: postgres + fhir-store.', domain: 'cloud.google.com', color: '#4285f4' },
    { id: 'epic',             name: 'Epic',                        status: 'available', note: 'SMART on FHIR launch + OAuth 2.0. Needs Epic AppOrchard registration + client ID per tenant.', domain: 'epic.com',            color: '#c8102e' },
    { id: 'cerner-oracle',    name: 'Cerner / Oracle Health',      status: 'available', note: 'SMART on FHIR launch. Needs Oracle Health Developer Console app registration.',                    domain: 'oracle.com',          color: '#c74634' },
    { id: 'athenahealth',     name: 'Athenahealth',                status: 'available', note: 'Athena More Disruption Please (MDP) API + OAuth. Needs Athena partner credentials.',                domain: 'athenahealth.com',    color: '#7e2e8c' },
    { id: 'allscripts',       name: 'Allscripts (Veradigm)',       status: 'available', note: 'FHIR R4 + dbMotion. Needs Veradigm Developer Program credentials.',                                  domain: 'veradigm.com',        color: '#005eb8' },
    { id: 'nextgen',          name: 'NextGen Healthcare',          status: 'available', note: 'NextGen FHIR API + OAuth. Practice-level credentials.',                                              domain: 'nextgen.com',         color: '#f47920' },
    { id: 'ecw',              name: 'eClinicalWorks',              status: 'available', note: 'eCW Developer Portal + FHIR R4 endpoint.',                                                           domain: 'eclinicalworks.com',  color: '#0078c7' },
    { id: 'practice-fusion',  name: 'Practice Fusion',             status: 'available', note: 'Veradigm-owned. FHIR R4 + OAuth.',                                                                   domain: 'practicefusion.com',  color: '#00a98f' },
    { id: 'openemr',          name: 'OpenEMR',                     status: 'planned',   note: 'Self-hosted open-source EHR with FHIR R4 module.',                                                   domain: 'open-emr.org',        color: '#0a5ea4' },
    { id: 'openmrs',          name: 'OpenMRS',                     status: 'planned',   note: 'Open-source EHR with FHIR R4 module (LMIC-focused).',                                                domain: 'openmrs.org',         color: '#1a936f' },
    { id: 'custom',           name: 'Custom FHIR endpoint',        status: 'available', note: 'Bring your own FHIR R4 base URL + bearer token. For tenants on home-grown EHRs.',                    color: '#6b7280' },
  ];
  const pill = (s: Vendor['status']) => {
    if (s === 'connected') return { bg: 'rgba(16,185,129,0.12)', fg: '#059669', text: 'Connected' };
    if (s === 'available') return { bg: 'rgba(245,158,11,0.12)', fg: '#b45309', text: 'Available' };
    return { bg: 'rgba(107,114,128,0.12)', fg: '#4b5563', text: 'Planned' };
  };
  return (
    <>
      <Row label="FHIR destination" sub="Where signed notes get pushed when the provider clicks Sign.">
        <select defaultValue="fanoni">
          <option value="fanoni">Fanoni EHR (default · built-in)</option>
          <option value="gcp-healthcare">Google Cloud Healthcare API (FHIR R4 store)</option>
          <option value="epic" disabled>Epic — needs tenant credentials</option>
          <option value="cerner-oracle" disabled>Cerner / Oracle Health — needs tenant credentials</option>
          <option value="athenahealth" disabled>Athenahealth — needs tenant credentials</option>
          <option value="allscripts" disabled>Allscripts (Veradigm) — needs tenant credentials</option>
          <option value="nextgen" disabled>NextGen — needs tenant credentials</option>
          <option value="ecw" disabled>eClinicalWorks — needs tenant credentials</option>
          <option value="practice-fusion" disabled>Practice Fusion — needs tenant credentials</option>
          <option value="custom" disabled>Custom FHIR endpoint — paste URL + token</option>
        </select>
      </Row>
      <div style={{ padding: 20, borderTop: '1px solid var(--hairline)' }}>
        <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 4 }}>Available EHR integrations</div>
        <div style={{ fontSize: 12, color: 'var(--fg-3)', marginBottom: 16 }}>
          Each card below is a vendor Fanoni Scribe can connect to. To enable an "Available" vendor,
          register Scribe as an app in the vendor's developer portal and add the resulting client
          credentials to Secret Manager (one secret per tenant). Engineering can wire them in a follow-up PR.
        </div>
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
          gap: 12,
        }}>
          {vendors.map((v) => {
            const p = pill(v.status);
            return (
              <div key={v.id} style={{
                border: '1px solid var(--hairline)',
                borderRadius: 12,
                padding: 14,
                background: 'var(--surface-1, #fff)',
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
                minHeight: 132,
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <VendorLogo name={v.name} domain={v.domain} color={v.color} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 14, fontWeight: 600, lineHeight: 1.2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{v.name}</div>
                    <span style={{
                      display: 'inline-block',
                      marginTop: 4,
                      padding: '2px 8px',
                      borderRadius: 999,
                      fontSize: 11,
                      fontWeight: 600,
                      background: p.bg,
                      color: p.fg,
                    }}>{p.text}</span>
                  </div>
                </div>
                <div style={{ fontSize: 12, color: 'var(--fg-3)', lineHeight: 1.45 }}>{v.note}</div>
              </div>
            );
          })}
        </div>
      </div>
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
  const { user } = useAuth();
  const { tenant, save, status } = useTenantSettings();

  // Whatever the user is currently editing — local copy so we can render
  // the live "as patient will see it" preview without round-tripping the
  // server on every keystroke.
  const stored = tenant?.consentTemplate ?? '';
  const isUsingDefault = !tenant?.consentTemplate;
  const [draft, setDraft] = useState(stored || DEFAULT_CONSENT_TEMPLATE);
  // When tenant.consentTemplate changes after a save (or initial load),
  // sync the editor.
  useEffect(() => { setDraft(stored || DEFAULT_CONSENT_TEMPLATE); }, [stored]);

  // Debounced save — 700ms after the last keystroke.
  const t = useRef<number | null>(null);
  function onChange(v: string) {
    setDraft(v);
    if (t.current) window.clearTimeout(t.current);
    t.current = window.setTimeout(() => {
      const isExactDefault = v === DEFAULT_CONSENT_TEMPLATE;
      if (v === stored) return;
      if (isExactDefault && isUsingDefault) return; // no-op
      void save({ consentTemplate: isExactDefault ? null : v });
    }, 700);
  }
  function flush() {
    if (t.current) { window.clearTimeout(t.current); t.current = null; }
    const isExactDefault = draft === DEFAULT_CONSENT_TEMPLATE;
    if (draft === stored) return;
    if (isExactDefault && isUsingDefault) return;
    void save({ consentTemplate: isExactDefault ? null : draft });
  }
  function resetToDefault() {
    setDraft(DEFAULT_CONSENT_TEMPLATE);
    void save({ consentTemplate: null });
  }

  // Live preview — exactly what the patient sees on the consent screen.
  // Substitute {provider} with the signed-in clinician's name and
  // {retention_days} with the tenant's actual audio retention value.
  const previewProvider = user?.name ?? 'Provider';
  const previewRetention = tenant?.audioRetentionDays ?? 30;
  const previewText = draft
    .replaceAll('{provider}',        previewProvider)
    .replaceAll('{retention_days}', String(previewRetention));

  return (
    <>
      <div style={{ padding: '18px 20px', borderBottom: '1px solid var(--hairline)' }}>
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 }}>
          <div>
            <h6 style={{ margin: 0, fontSize: 14, fontWeight: 600 }}>Consent template</h6>
            <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--fg-3)', lineHeight: 1.5 }}>
              Edit what the patient sees on the consent screen. Use{' '}
              <code className="t-mono t-small">{'{provider}'}</code> and{' '}
              <code className="t-mono t-small">{'{retention_days}'}</code>{' '}
              — they fill in per visit. Auto-saves 700ms after you stop typing.
              {' '}
              <span style={{ color: isUsingDefault ? 'var(--fg-3)' : 'var(--brand-900)' }}>
                {isUsingDefault ? 'Currently using built-in default.' : 'Currently using a custom template.'}
              </span>
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 12 }}>{status}</span>
            <button
              className="btn btn-sm"
              onClick={resetToDefault}
              disabled={isUsingDefault && draft === DEFAULT_CONSENT_TEMPLATE}
              title="Restore the built-in default consent text"
            >Reset to default</button>
          </div>
        </div>

        {/* Two-pane editor — full width on desktop, stacks on narrow viewports.
            Left: textarea with real room. Right: live preview as the patient
            sees it. */}
        <div
          style={{
            marginTop: 14,
            display: 'grid',
            gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)',
            gap: 16,
          }}
        >
          <textarea
            value={draft}
            onChange={(e) => onChange(e.target.value)}
            onBlur={flush}
            spellCheck
            style={{
              minHeight: 320,
              width: '100%',
              padding: 14,
              background: 'var(--surface)',
              border: '1px solid var(--border)',
              borderRadius: 10,
              color: 'var(--fg)',
              fontFamily: 'inherit',
              fontSize: 14,
              lineHeight: 1.6,
              resize: 'vertical',
              outline: 'none',
            }}
            aria-label="Consent template editor"
          />
          <div
            style={{
              minHeight: 320,
              padding: 16,
              background: 'var(--surface-2)',
              border: '1px solid var(--hairline)',
              borderRadius: 10,
            }}
            aria-label="Live preview"
          >
            <div className="t-micro text-3" style={{ marginBottom: 8, letterSpacing: '.04em' }}>
              AS PATIENT WILL SEE IT
            </div>
            <p style={{ whiteSpace: 'pre-wrap', margin: 0, fontSize: 14, lineHeight: 1.6, color: 'var(--fg)' }}>
              {previewText}
            </p>
            <div className="text-3 t-small" style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--hairline)' }}>
              Preview shows your name as the provider and the tenant's{' '}
              <strong>{previewRetention}-day</strong> audio retention.
              These substitute per visit on the live consent screen.
            </div>
          </div>
        </div>
      </div>

      <Row label="Default language" sub="The consent flow itself uses the tenant Documentation language.">
        <span className="wchip draft no-dot">
          {LANGUAGE_DISPLAY[tenant?.documentationLanguage ?? 'en']}
        </span>
      </Row>
      <Row label="Require signature" sub="Recording cannot start until the patient signs. Once signed, the consent is valid for 1 year (Tier 3.13).">
        <span className="wchip signed">Always on</span>
      </Row>
    </>
  );
}

function RetentionTab() {
  const { tenant, save, status } = useTenantSettings();
  return (
    <>
      <Row
        label="Audio retention"
        sub={
          <>
            How long recordings are stored before automatic deletion. This
            number is interpolated into the patient consent template as{' '}
            <code className="t-mono t-small">{'{retention_days}'}</code>{' '}
            — keep it accurate. Capped at 30 days by the GCS bucket
            lifecycle (raise in <code className="t-mono t-small">deploy/scripts/04b-gcs-bucket.sh</code> first to unlock higher values).
          </>
        }
      >
        <select
          value={tenant?.audioRetentionDays ?? 30}
          onChange={(e) => void save({ audioRetentionDays: Number(e.target.value) })}
        >
          <option value="7">7 days</option>
          <option value="14">14 days</option>
          <option value="30">30 days (default)</option>
        </select>
        <span style={{ marginLeft: 12, fontSize: 12 }}>{status}</span>
      </Row>
      <Row
        label="Transcript retention (drafts)"
        sub="Signed notes are always retained per HIPAA (typically 7+ years). This setting only affects unsigned drafts."
      >
        <select
          value={tenant?.transcriptRetentionDays ?? 90}
          onChange={(e) => void save({ transcriptRetentionDays: Number(e.target.value) })}
        >
          <option value="30">30 days</option>
          <option value="60">60 days</option>
          <option value="90">90 days (default)</option>
          <option value="180">180 days</option>
          <option value="365">365 days</option>
        </select>
      </Row>
      <Row label="Data residency" sub="Where your patient data is stored at rest. All US options are BAA-eligible Google Cloud regions.">
        <select defaultValue="us-central">
          {/* Mirror to actual GCP region in deploy/scripts/_env.sh:REGION
              when this becomes editable end-to-end. Today it's display-only
              and the stack actually runs in us-central1. */}
          <option value="us-central">US Central (Iowa) — Default</option>
          <option value="us-east">US East (Virginia)</option>
          <option value="us-west">US West (Oregon)</option>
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

/* ─── Email tab — manage the bounce/complaint suppression list ────── */
function EmailTab() {
  const { user } = useAuth();
  const [list, setList] = useState<ApiSuppression[] | null>(null);
  const [includeRemoved, setIncludeRemoved] = useState(false);
  const [adding, setAdding] = useState(false);
  const [addEmail, setAddEmail] = useState('');
  const [addReason, setAddReason] = useState('');
  const [error, setError] = useState<string | null>(null);

  // Owner-only; show a friendly gate for everyone else (the endpoint
  // would 403 anyway, but no point hitting it).
  if (user?.role !== 'Owner') {
    return (
      <div style={{ padding: 'var(--s-6)', textAlign: 'center', color: 'var(--fg-3)' }}>
        Email suppression management is Owner-only. Ask your clinic Owner if you need an address unsuppressed.
      </div>
    );
  }

  async function load() {
    setError(null);
    try {
      const res = await adminApi.suppressions.list({ includeRemoved });
      setList(res.suppressions);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load suppressions.');
    }
  }
  useEffect(() => { void load(); }, [includeRemoved]);

  async function onAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!addEmail.trim() || adding) return;
    setAdding(true);
    setError(null);
    try {
      await adminApi.suppressions.add(addEmail.trim(), addReason.trim() || undefined);
      setAddEmail('');
      setAddReason('');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not add suppression.');
    } finally {
      setAdding(false);
    }
  }

  async function onRemove(id: string, email: string) {
    if (!window.confirm(`Remove suppression for ${email}? Future sends to this address will be attempted again.`)) return;
    try {
      await adminApi.suppressions.remove(id, 'Removed via admin UI');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not remove suppression.');
    }
  }

  return (
    <>
      <h2 style={{ marginTop: 0, marginBottom: 8 }}>Email suppression list</h2>
      <p style={{ marginTop: 0, marginBottom: 16, fontSize: 14, color: 'var(--fg-3)' }}>
        Addresses below will not receive any email from Fanoni Scribe. Bounces and complaints are added automatically; you can also add an address manually (e.g. a user who asked to be removed via support email).
      </p>

      <form onSubmit={onAdd} style={{
        display: 'flex', gap: 8, alignItems: 'flex-end', marginBottom: 20,
        padding: 12, background: 'var(--surface-2)', borderRadius: 8,
      }}>
        <div style={{ flex: 1 }}>
          <label htmlFor="suppress-email" style={{ fontSize: 12, color: 'var(--fg-3)', display: 'block', marginBottom: 4 }}>Email to suppress</label>
          <input
            id="suppress-email"
            className="input"
            type="email"
            value={addEmail}
            onChange={(e) => setAddEmail(e.target.value)}
            placeholder="user@example.com"
            disabled={adding}
          />
        </div>
        <div style={{ flex: 1 }}>
          <label htmlFor="suppress-reason" style={{ fontSize: 12, color: 'var(--fg-3)', display: 'block', marginBottom: 4 }}>Reason (optional)</label>
          <input
            id="suppress-reason"
            className="input"
            value={addReason}
            onChange={(e) => setAddReason(e.target.value)}
            placeholder="Requested via support email"
            disabled={adding}
          />
        </div>
        <button type="submit" className="btn btn-primary" disabled={!addEmail.trim() || adding}>
          {adding ? 'Adding…' : 'Suppress'}
        </button>
      </form>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
        <label style={{ fontSize: 13, color: 'var(--fg-3)', display: 'flex', alignItems: 'center', gap: 6 }}>
          <input
            type="checkbox"
            checked={includeRemoved}
            onChange={(e) => setIncludeRemoved(e.target.checked)}
          />
          Show historical (removed) entries
        </label>
        <button type="button" className="btn btn-ghost" onClick={() => void load()}>Refresh</button>
      </div>

      {error && (
        <div role="alert" style={{
          padding: 12, marginBottom: 12, background: 'var(--err-soft)',
          color: 'var(--err)', borderRadius: 6, fontSize: 13,
        }}>{error}</div>
      )}

      {list === null && (
        <p style={{ color: 'var(--fg-3)', fontSize: 14 }}>Loading…</p>
      )}

      {list && list.length === 0 && (
        <p style={{ color: 'var(--fg-3)', fontSize: 14, textAlign: 'center', padding: 'var(--s-6)' }}>
          No suppressed addresses. Outbound email is flowing cleanly.
        </p>
      )}

      {list && list.length > 0 && (
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
          <thead>
            <tr style={{ textAlign: 'left', borderBottom: '1px solid var(--border)', color: 'var(--fg-3)' }}>
              <th style={{ padding: '8px 4px' }}>Email</th>
              <th style={{ padding: '8px 4px' }}>Reason</th>
              <th style={{ padding: '8px 4px' }}>Added</th>
              <th style={{ padding: '8px 4px', textAlign: 'right' }}>Status</th>
            </tr>
          </thead>
          <tbody>
            {list.map((s) => (
              <tr key={s.id} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                <td style={{ padding: '10px 4px', fontFamily: 'var(--font-mono, monospace)' }}>
                  {s.email}
                </td>
                <td style={{ padding: '10px 4px' }}>
                  <span style={{
                    display: 'inline-block', padding: '2px 8px', borderRadius: 4,
                    fontSize: 11, fontWeight: 500,
                    background: s.reason === 'bounce' ? 'var(--err-soft)' : s.reason === 'complaint' ? 'var(--warn-soft, #fef3c7)' : 'var(--surface-3)',
                    color:      s.reason === 'bounce' ? 'var(--err)'      : s.reason === 'complaint' ? 'var(--warn, #92400e)' : 'var(--fg-2)',
                  }}>
                    {s.reason}{s.bounceType ? ` · ${s.bounceType}` : ''}
                  </span>
                </td>
                <td style={{ padding: '10px 4px', color: 'var(--fg-3)' }}>
                  {new Date(s.notedAt).toLocaleDateString()}
                </td>
                <td style={{ padding: '10px 4px', textAlign: 'right' }}>
                  {s.removedAt ? (
                    <span style={{ fontSize: 11, color: 'var(--fg-3)' }}>
                      Removed {new Date(s.removedAt).toLocaleDateString()}
                    </span>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-ghost"
                      style={{ fontSize: 12, padding: '4px 10px' }}
                      onClick={() => void onRemove(s.id, s.email)}
                    >
                      Unsuppress
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}


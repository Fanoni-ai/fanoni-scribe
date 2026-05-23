/* Typed REST client + auth state.
 *
 * The API base path is `/api`. In dev (Vite) it goes through the proxy in
 * vite.config.ts. In prod, nginx forwards `/api/*` to the api container.
 */

const BASE = '/api';

/* Build a query string from an object, dropping null/undefined values
 * (URLSearchParams turns `undefined` into the literal string "undefined"). */
function qs(params?: Record<string, string | number | boolean | undefined | null>): string {
  if (!params) return '';
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '') continue;
    sp.set(k, String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : '';
}

let accessToken: string | null = null;
let onUnauthorized: (() => void) | null = null;

/* Pulled in by AuthProvider so a 401 triggers a logout. */
export function configure(handlers: { onUnauthorized: () => void }) {
  onUnauthorized = handlers.onUnauthorized;
}

export function setAccessToken(token: string | null) { accessToken = token; }
export function getAccessToken(): string | null { return accessToken; }

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) {
    super(message);
  }
}

interface ApiOpts {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  signal?: AbortSignal;
  skipRefresh?: boolean;
}

async function rawFetch<T>(path: string, opts: ApiOpts = {}): Promise<T> {
  const headers: HeadersInit = { 'Accept': 'application/json' };
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  if (accessToken) headers['Authorization'] = `Bearer ${accessToken}`;

  const res = await fetch(BASE + path, {
    method: opts.method ?? 'GET',
    headers,
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    credentials: 'include', // refresh cookie
    signal: opts.signal,
  });

  if (res.status === 204) return undefined as T;

  let payload: unknown = null;
  const ct = res.headers.get('content-type') ?? '';
  if (ct.includes('application/json')) {
    payload = await res.json().catch(() => null);
  } else {
    payload = await res.text().catch(() => null);
  }

  if (!res.ok) {
    const err = payload as { error?: string; message?: string; details?: unknown } | null;
    throw new ApiError(
      res.status,
      err?.error ?? 'http-error',
      err?.message ?? `Request failed (${res.status})`,
      err?.details,
    );
  }

  return payload as T;
}

/* Wrap rawFetch with one-shot 401-recovery via /api/auth/refresh. */
let inflightRefresh: Promise<string | null> | null = null;
async function ensureRefresh(): Promise<string | null> {
  if (!inflightRefresh) {
    inflightRefresh = (async () => {
      try {
        const res = await fetch(BASE + '/auth/refresh', {
          method: 'POST',
          credentials: 'include',
        });
        if (!res.ok) return null;
        const data = await res.json() as { accessToken: string };
        accessToken = data.accessToken;
        return data.accessToken;
      } catch {
        return null;
      } finally {
        // clear after a tick so concurrent callers see the same promise
        setTimeout(() => { inflightRefresh = null; }, 0);
      }
    })();
  }
  return inflightRefresh;
}

export async function api<T = unknown>(path: string, opts: ApiOpts = {}): Promise<T> {
  try {
    return await rawFetch<T>(path, opts);
  } catch (err) {
    if (err instanceof ApiError && err.status === 401 && !opts.skipRefresh) {
      const refreshed = await ensureRefresh();
      if (refreshed) return rawFetch<T>(path, opts);
      onUnauthorized?.();
    }
    throw err;
  }
}

/* — typed shapes returned by the API — */

export interface ApiUser {
  id: string;
  email: string;
  name: string;
  role: 'Owner' | 'Admin' | 'Provider' | 'Reviewer';
  tenantId: string;
  lastLoginAt?: string | null;
}

export interface ApiPatient {
  id: string;
  mrn: string;
  name: string;
  dob: string | null;
  sex: 'F' | 'M' | 'X' | 'U' | null;
  age: number | null;
  phone: string | null;
  email: string | null;
  problems: string[];
  meds: string[];
  allergies: string[];
  createdAt: string;
  updatedAt: string;
  lastVisitAt: string | null;
}

export interface ApiVisit {
  id: string;
  patientId: string;
  patientName: string;
  patientDob: string | null;
  patientSex: string | null;
  patientMrn: string | null;
  patientProblems: string[];
  patientAllergies: string[];
  chiefComplaint: string | null;
  status: 'in-progress' | 'processing' | 'draft' | 'signed' | 'error' | 'cancelled';
  startedAt: string;
  endedAt: string | null;
  durationSec: number | null;
  hasAudio: boolean;
  audioMime: string | null;
  audioBytes: number | null;
  transcript: { speaker: string; text: string; startMs?: number; endMs?: number }[] | null;
  soap: ApiSoap | null;
  providerName: string;
  signedByName: string | null;
  signedAt: string | null;
}

export interface ApiSoap {
  chiefComplaint: string;
  hpi: string;
  /** Transcript utterance indices that ground the HPI narrative. */
  hpiSources?: number[];
  ros: Record<string, string>;
  exam: Record<string, string>;
  assessment: string[];
  /** Per-assessment-item sources, indexed against assessment[]. */
  assessmentSources?: number[][];
  plan: string[];
  /** Per-plan-item sources, indexed against plan[]. */
  planSources?: number[][];
  icd10: { code: string; display: string; confidence: 'high' | 'medium' | 'low' }[];
  cpt: { code: string; display: string }[];
  em: string;
  /** Self-contained citation manifest with structured items + sources. */
  citations?: {
    pmh?:           { display: string; sources: number[] }[];
    medications?:   { name: string; dose?: string | null; sources: number[] }[];
    allergies?:     { substance: string; sources: number[] }[];
    familyHistory?: { relation: string; condition: string; sources: number[] }[];
    vitals?:        { code: string; display: string; sources: number[] }[];
  };
}

export type TeamRole = 'Owner' | 'Admin' | 'Provider' | 'Reviewer';
export type TeamStatus = 'active' | 'deactivated';

export interface ApiTeamMember {
  id: string;
  email: string;
  name: string;
  role: TeamRole;
  status: TeamStatus;
  createdAt: string;
  lastLoginAt: string | null;
}

export interface ApiTeamInviteResult {
  user: ApiTeamMember;
  /** One-time temporary password — must be delivered to the invitee
   *  out-of-band (1Password share, in-person, etc.). NEVER logged. */
  tempPassword: string;
  mustRotateOnFirstLogin: boolean;
}

export interface ApiAuditEvent {
  id: string;
  at: string;
  actorId: string | null;
  actorName: string | null;
  action: string;
  targetKind: string | null;
  targetId: string | null;
  targetLabel: string | null;
  ip: string | null;
  outcome: 'success' | 'failure';
  meta: unknown;
}

/* — endpoint helpers — */

export const auth = {
  async login(email: string, password: string): Promise<{ accessToken: string; user: ApiUser }> {
    const res = await api<{ accessToken: string; user: ApiUser }>('/auth/login', {
      method: 'POST',
      body: { email, password },
      skipRefresh: true,
    });
    accessToken = res.accessToken;
    return res;
  },
  async logout(): Promise<void> {
    await api('/auth/logout', { method: 'POST', skipRefresh: true }).catch(() => {});
    accessToken = null;
  },
  async me(): Promise<ApiUser> {
    return api<ApiUser>('/auth/me');
  },
  /* Try to silently restore a session via the refresh cookie. */
  async tryRestore(): Promise<ApiUser | null> {
    const token = await ensureRefresh();
    if (!token) return null;
    try { return await api<ApiUser>('/auth/me'); } catch { return null; }
  },
};

export const patients = {
  list:   (q?: string) => api<{ patients: ApiPatient[] }>(`/patients${qs({ q })}`),
  get:    (id: string) => api<ApiPatient>(`/patients/${id}`),
  create: (body: Partial<ApiPatient> & { mrn: string; name: string }) => api<ApiPatient>('/patients', { method: 'POST', body }),
  update: (id: string, body: Partial<ApiPatient>) => api<ApiPatient>(`/patients/${id}`, { method: 'PATCH', body }),
};

export const visits = {
  list:   (params?: { status?: ApiVisit['status']; patientId?: string }) =>
    api<{ visits: ApiVisit[] }>(`/visits${qs(params)}`),
  get:    (id: string) => api<ApiVisit>(`/visits/${id}`),
  create: (patientId: string, chiefComplaint?: string) => api<ApiVisit>('/visits', { method: 'POST', body: { patientId, chiefComplaint } }),
  edit:   (id: string, body: { chiefComplaint?: string; soap?: ApiSoap }) => api<ApiVisit>(`/visits/${id}`, { method: 'PATCH', body }),
  sign:   (id: string) => api<ApiVisit>(`/visits/${id}/sign`, { method: 'POST' }),
  cancel: (id: string) => api<{ ok: true }>(`/visits/${id}/cancel`, { method: 'POST' }),
  bulkCancel: (visitIds: string[]) =>
    api<{
      cancelled: string[];
      skipped: { id: string; reason: string }[];
      notFound: string[];
    }>('/visits/bulk/cancel', { method: 'POST', body: { visitIds } }),
  /** Legacy single-signer consent — kept for backwards compatibility.
   *  Hits the patient slot. New code should use `consents.signForVisit()`
   *  which lets a guardian/family signer sign their own slot. */
  consent: (id: string, signaturePng: string) =>
    api<{ ok: true; bytes: number; fromExisting: boolean; validUntil: string }>(
      `/visits/${id}/consent`, { method: 'POST', body: { signaturePng } },
    ),
  consentStatus: (id: string) =>
    api<{
      signed: boolean;
      at?: string | null;
      validUntil?: string | null;
      bytes?: number | null;
      signers: ApiSignerSlot[];
    }>(`/visits/${id}/consent`),

  async uploadAudio(id: string, blob: Blob, mime: string): Promise<{ bytes: number; sha256: string }> {
    const fd = new FormData();
    fd.append('audio', new File([blob], 'recording', { type: mime }));
    const headers: HeadersInit = {};
    if (accessToken) headers['Authorization'] = `Bearer ${accessToken}`;
    const res = await fetch(`${BASE}/visits/${id}/audio`, {
      method: 'POST',
      body: fd,
      headers,
      credentials: 'include',
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null) as { error?: string; message?: string } | null;
      throw new ApiError(res.status, err?.error ?? 'http-error', err?.message ?? `Upload failed (${res.status})`);
    }
    return res.json();
  },
  transcribe: (id: string) => api<{ status: 'processing' }>(`/visits/${id}/transcribe`, { method: 'POST' }),
  audioUrl:   (id: string) => `${BASE}/visits/${id}/audio`,
};

export const team = {
  list: () => api<{ team: ApiTeamMember[] }>('/team'),
  invite: (body: { email: string; name: string; role: TeamRole }) =>
    api<ApiTeamInviteResult>('/team/invite', { method: 'POST', body }),
  update: (id: string, body: { role?: TeamRole; name?: string }) =>
    api<ApiTeamMember>(`/team/${id}`, { method: 'PATCH', body }),
  deactivate: (id: string) =>
    api<{ ok: true; alreadyDeactivated?: boolean }>(`/team/${id}`, { method: 'DELETE' }),
  reactivate: (id: string) =>
    api<{ ok: true }>(`/team/${id}/reactivate`, { method: 'POST' }),
};

/* Multi-party visit roles. The two-person default (DOCTOR + PATIENT) is
 * implicit — the pipeline falls back to those when no participants are
 * declared. The pre-visit setup screen adds anyone else (guardian,
 * interpreter, nurse, family, other provider). */
export type SpeakerRole =
  | 'DOCTOR'
  | 'PATIENT'
  | 'LEGAL_GUARDIAN'
  | 'INTERPRETER'
  | 'NURSE'
  | 'FAMILY_MEMBER'
  | 'OTHER_PROVIDER'
  | 'OTHER';

export const SPEAKER_ROLE_LABEL: Record<SpeakerRole, string> = {
  DOCTOR:         'Doctor',
  PATIENT:        'Patient',
  LEGAL_GUARDIAN: 'Legal guardian',
  INTERPRETER:    'Interpreter',
  NURSE:          'Nurse',
  FAMILY_MEMBER:  'Family member',
  OTHER_PROVIDER: 'Other provider',
  OTHER:          'Other',
};

export interface ApiVisitParticipant {
  id: string;
  visitId: string;
  role: SpeakerRole;
  name: string | null;
  relationship: string | null;
  lang: string | null;
  voiceSamplePath: string | null;
  createdAt: string;
}

/* Tier 3.13 — annual evergreen consent. Patient (and any non-staff
 * participant) signs once, valid for 365 days, revocable any time. */
export type ConsentSignerRole = 'PATIENT' | 'LEGAL_GUARDIAN' | 'FAMILY_MEMBER' | 'OTHER';
export type ConsentStatus = 'active' | 'expired' | 'revoked' | 'missing';

export interface ApiSignerSlot {
  signerKey:  string;          // 'patient' or visit_participants.id
  signerRole: ConsentSignerRole;
  signerName: string;
  status:     ConsentStatus;
  activeConsent?: {
    id:         string;
    signedAt:   string;
    validUntil: string;
    bytes:      number;
  };
}

export interface ApiVisitConsents {
  signers:   ApiSignerSlot[];
  allSigned: boolean;
}

export interface ApiPersonConsent {
  id:              string;
  patientId:       string;
  signerRole:      ConsentSignerRole;
  signerName:      string | null;
  signedAt:        string;
  validUntil:      string;
  revokedAt:       string | null;
  revokedReason:   string | null;
  signedInVisitId: string | null;
  status:          ConsentStatus;
}

export const consents = {
  forVisit: (visitId: string) =>
    api<ApiVisitConsents>(`/visits/${visitId}/consents`),
  signForVisit: (visitId: string, body: {
    signerKey: string;
    signaturePng: string;
    templateText?: string;
  }) =>
    api<{
      consent: { consentId: string; signedAt: string; validUntil: string; fromExisting: boolean };
      signers: ApiSignerSlot[];
      allSigned: boolean;
    }>(`/visits/${visitId}/consents`, { method: 'POST', body }),
  forPatient: (patientId: string) =>
    api<{ consents: ApiPersonConsent[] }>(`/patients/${patientId}/consents`),
  signForPatient: (patientId: string, body: {
    signerRole: ConsentSignerRole;
    signerName: string;
    signaturePng: string;
    templateText?: string;
  }) =>
    api<{ consentId: string; signedAt: string; validUntil: string; fromExisting: boolean }>(
      `/patients/${patientId}/consents`, { method: 'POST', body },
    ),
  revoke: (patientId: string, consentId: string, reason?: string) =>
    api<{ ok: true; revokedAt: string }>(
      `/patients/${patientId}/consents/${consentId}`,
      { method: 'DELETE', body: { reason } },
    ),
};

export const visitParticipants = {
  list: (visitId: string) =>
    api<{ participants: ApiVisitParticipant[] }>(`/visits/${visitId}/participants`),
  add: (visitId: string, body: {
    role: SpeakerRole;
    name?: string | null;
    relationship?: string | null;
    lang?: string | null;
  }) =>
    api<ApiVisitParticipant>(`/visits/${visitId}/participants`, { method: 'POST', body }),
  remove: (visitId: string, id: string) =>
    api<{ ok: true }>(`/visits/${visitId}/participants/${id}`, { method: 'DELETE' }),
};

export type DocumentationLanguage = 'en' | 'es' | 'zh' | 'vi' | 'tl' | 'ar' | 'fr' | 'patient';

export interface ApiTenant {
  id: string;
  name: string;
  region: string;
  timezone: string;
  documentationLanguage: DocumentationLanguage;
  address: string | null;
  stateOfPractice: string | null;
  consentTemplate: string | null;
  /** Days the audio file is retained. Quoted to the patient in the
   *  consent template ({retention_days}). Bounded by the GCS bucket
   *  lifecycle floor (currently 30 days). */
  audioRetentionDays: number;
  /** Days a DRAFT (unsigned) transcript is kept. Signed notes are
   *  retained per HIPAA forever regardless of this value. */
  transcriptRetentionDays: number;
  createdAt: string;
}

export type TenantPatch = Partial<Pick<ApiTenant,
  'name' | 'region' | 'timezone' | 'documentationLanguage' |
  'address' | 'stateOfPractice' | 'consentTemplate' |
  'audioRetentionDays' | 'transcriptRetentionDays'
>>;

export const tenant = {
  get: () => api<ApiTenant>('/tenant'),
  update: (patch: TenantPatch) =>
    api<ApiTenant>('/tenant', { method: 'PATCH', body: patch }),
};

/* Tier 4 gap #05 — analytics dashboard KPIs. Pure counts + averages
 * scoped to the current tenant via RLS; no PHI in the response. */
export interface ApiAnalyticsDashboard {
  todayCount: number;
  todaySigned: number;
  todayInProgress: number;
  weekCount: number;
  weekSigned: number;
  weekDrafts: number;
  weekErrors: number;
  avgDurationSecMonth: number | null;
  avgNoteTimeSecMonth: number | null;
  uniquePatientsMonth: number;
  newPatientsMonth: number;
  topReasons:  { reason: string; count: number }[];
  byDayOfWeek: { dow: number; count: number }[];
}

export const analytics = {
  dashboard: () => api<ApiAnalyticsDashboard>('/analytics/dashboard'),
};

export const audit = {
  list: (params?: { outcome?: 'success' | 'failure'; action?: string; limit?: number }) =>
    api<{ events: ApiAuditEvent[] }>(`/audit${qs(params)}`),
  exportCsvUrl: () => `${BASE}/audit/export.csv`,
};

export interface ApiHealth {
  ok: boolean;
  db: boolean;
  pipeline: {
    gemini: {
      configured: boolean;
      mode: 'vertex-ai' | 'public-api';
      baaEligible: boolean;
      proModel: string;
    };
    claude: {
      configured: boolean;
      model: string;
    };
  };
  llm: {  // legacy shape
    provider: 'gemini';
    configured: boolean;
    proModel: string;
    flashModel: string;
  };
  version: string;
}

// — clinical resources written by the 3-step pipeline —

export interface ApiCondition {
  id: string; visitId: string | null;
  display: string; code: string | null; codeSystem: string | null; snomedCt: string | null;
  status: 'active' | 'resolved' | 'inactive';
  onset: string | null;
  confidence: 'high' | 'medium' | 'low' | null;
  rationale: string | null;
  source: 'manual' | 'gemini-extract' | 'claude-icd10' | 'imported';
  createdAt: string;
}

export interface ApiAllergy {
  id: string; visitId: string | null;
  substance: string; reaction: string | null;
  severity: 'mild' | 'moderate' | 'severe' | null;
  status: 'active' | 'resolved' | 'inactive';
  source: string; createdAt: string;
}

export interface ApiMedication {
  id: string; visitId: string | null;
  name: string; dose: string | null; route: string | null;
  frequency: string | null; startedAt: string | null;
  status: 'active' | 'stopped' | 'completed';
  source: string; createdAt: string;
}

export interface ApiFamilyHistory {
  id: string; visitId: string | null;
  relation: string; condition: string;
  ageAtOnset: string | null;
  status: 'alive' | 'deceased' | 'unknown' | null;
  source: string; createdAt: string;
}

export interface ApiObservation {
  id: string; visitId: string | null;
  kind: 'vital-sign' | 'ros' | 'social-history' | 'exam';
  code: string | null; display: string; value: string; unit: string | null;
  source: string; createdAt: string;
}

export interface ApiDocumentRef {
  id: string; visitId: string | null;
  kind: 'audio' | 'transcript' | 'soap-note' | 'consent';
  title: string;
  content: string | null;
  storagePath: string | null;
  mime: string | null; bytes: number | null; sha256: string | null;
  source: string; createdAt: string;
}

export interface ApiVisitClinicalBundle {
  conditions: ApiCondition[];
  allergies: ApiAllergy[];
  medications: ApiMedication[];
  familyHistory: ApiFamilyHistory[];
  observations: ApiObservation[];
  documents: ApiDocumentRef[];
  questionnaireResponse: {
    status: 'in-progress' | 'completed' | 'failed';
    completedAt: string | null;
    meta: unknown;
  } | null;
}

export const health = {
  get: () => api<ApiHealth>('/health', { skipRefresh: true }),
};

export const clinical = {
  conditions:    (patientId: string) => api<{ conditions:    ApiCondition[]     }>(`/patients/${patientId}/conditions`),
  allergies:     (patientId: string) => api<{ allergies:     ApiAllergy[]       }>(`/patients/${patientId}/allergies`),
  medications:   (patientId: string) => api<{ medications:   ApiMedication[]    }>(`/patients/${patientId}/medications`),
  familyHistory: (patientId: string) => api<{ familyHistory: ApiFamilyHistory[] }>(`/patients/${patientId}/family-history`),
  observations:  (patientId: string, kind?: ApiObservation['kind']) =>
    api<{ observations: ApiObservation[] }>(`/patients/${patientId}/observations${qs({ kind })}`),
  documents:     (patientId: string) => api<{ documents:     ApiDocumentRef[]   }>(`/patients/${patientId}/documents`),
  visitBundle:   (visitId: string)   => api<ApiVisitClinicalBundle>(`/visits/${visitId}/clinical`),
};

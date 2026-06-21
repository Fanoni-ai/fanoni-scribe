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

/* The API's validation errors arrive as { error:'validation', issues:{field:[msg]} }.
 * Pull the first concrete message so the UI can show "Password must be at least
 * 12 characters" instead of a generic "Request failed (400)". */
export function firstIssueMessage(issues?: Record<string, string[] | undefined> | null): string | undefined {
  if (!issues) return undefined;
  for (const msgs of Object.values(issues)) {
    if (msgs && msgs.length) return msgs[0];
  }
  return undefined;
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
    const err = payload as { error?: string; message?: string; issues?: Record<string, string[] | undefined>; details?: unknown } | null;
    throw new ApiError(
      res.status,
      err?.error ?? 'http-error',
      err?.message ?? firstIssueMessage(err?.issues) ?? `Request failed (${res.status})`,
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
  phone?: string | null;
  specialty?: string | null;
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
  /** Recording source. 'dictate' uses a monologue Gemini prompt;
   *  the others use the diarized-conversation prompt. */
  mode: 'record' | 'upload' | 'dictate' | 'telehealth';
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
  /** Number of HIPAA-style amendments to this signed note. 0 = unedited. */
  amendmentCount: number;
  /** Timestamp of the most recent amendment, or null if never amended. */
  lastAmendedAt: string | null;
  /** Display name of the user who most recently amended. */
  lastAmendedByName: string | null;
  /** Safety checks derived from the note and patient chart. Critical allergy
   *  conflicts block signing on the API. */
  safetyAlerts: ApiSafetyAlert[];
}

export interface ApiSafetyAlert {
  kind: 'red-flag' | 'allergy-conflict' | 'drug-interaction';
  severity: 'info' | 'warning' | 'critical';
  code: string;
  title: string;
  message: string;
  /** Free-text excerpt from the SOAP that triggered the alert. May contain
   *  newlines (the backend joins multi-line plan items). The UI splits on
   *  newlines for display — do not call .join() directly. For
   *  drug-interaction alerts, this carries the mechanism summary. */
  evidence?: string;
}

/** One row from /api/visits/:id/amendments. Newest first. */
export interface ApiVisitAmendment {
  id: string;
  amendedAt: string;
  amendedBy: { id: string; name: string };
  /** Full SOAP snapshot BEFORE this amendment. Used to compute diffs. */
  priorSoap: ApiSoap | null;
  /** Full SOAP snapshot AFTER this amendment. Matches what the visit looked
   *  like immediately post-edit (the latest one equals current visit.soap). */
  newSoap: ApiSoap | null;
  reason: string;
  changedSections: string[];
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
  icd10: {
    code: string;
    display: string;
    confidence: 'high' | 'medium' | 'low';
    /** Free-text rationale from the LLM ("this sentence supports it") or
     *  AWS Comprehend ("InferICD10CM linked '...' (score 0.92)"). */
    rationale?: string;
    /** Provenance:
     *    'llm'                              — only the LLM emitted this code
     *    'llm+aws-comprehend-medical'       — both vendors agreed (highest conf)
     *    'aws-comprehend-medical'           — Comprehend caught what the LLM missed
     *    undefined                          — legacy data from before provenance tracking */
    source?: 'llm' | 'llm+aws-comprehend-medical' | 'aws-comprehend-medical';
    /** Clinician triage of the suggestion (issue #45). Persisted via
     *  PATCH /visits/:id on drafts; source/rationale are preserved
     *  (gotcha 18). Absent = undecided. */
    decision?: 'accepted' | 'dismissed';
  }[];
  cpt: { code: string; display: string; modifier?: string }[];
  em: string;
  /** Self-contained citation manifest with structured items + sources. */
  citations?: {
    pmh?:           { display: string; sources: number[] }[];
    medications?:   { name: string; dose?: string | null; sources: number[] }[];
    allergies?:     { substance: string; sources: number[] }[];
    familyHistory?: { relation: string; condition: string; sources: number[] }[];
    vitals?:        { code: string; display: string; sources: number[] }[];
  };
  /** Step 3.5 evidence layer — advisory, guideline-cited suggestions grounded
   *  in the documented A&P. Present only when EVIDENCE_SUGGESTIONS is enabled.
   *  ADVISORY: the doctor reviews and chooses to act; never auto-applied. */
  evidence?: ApiEvidenceSuggestion[];
}

export interface ApiEvidenceSuggestion {
  recommendation: string;
  rationale: string;
  guidelineSource: string;
  strength: 'strong' | 'moderate' | 'weak' | 'informational';
  category: string;
  /** Transcript utterance indices that make this suggestion relevant. */
  sources: number[];
}

export interface ApiTeamMember {
  id: string;
  email: string;
  name: string;
  role: 'Owner' | 'Admin' | 'Provider' | 'Reviewer';
  createdAt: string;
  lastLoginAt: string | null;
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
  /* Update the signed-in user's own profile (name / phone / specialty).
   * email + role are not editable here. */
  async updateMe(patch: { name?: string; phone?: string | null; specialty?: string | null }): Promise<ApiUser> {
    return api<ApiUser>('/auth/me', { method: 'PATCH', body: patch });
  },
  /* #56 — change the signed-in user's password. Revokes other sessions. */
  async changePassword(currentPassword: string, newPassword: string): Promise<{ ok: true }> {
    return api<{ ok: true }>('/auth/change-password', { method: 'POST', body: { currentPassword, newPassword } });
  },
  /* Try to silently restore a session via the refresh cookie. */
  async tryRestore(): Promise<ApiUser | null> {
    const token = await ensureRefresh();
    if (!token) return null;
    try { return await api<ApiUser>('/auth/me'); } catch { return null; }
  },
  /* PR 1a — self-serve clinic signup. Creates a new tenant + Owner.
   * Returns the same session shape as login + the freshly-minted tenant
   * + an optional devVerifyLink (dev/CI only; production strips it). */
  async signup(input: {
    clinicName: string; name: string; email: string; password: string; acceptedBaa: true;
  }): Promise<{
    accessToken: string;
    user: ApiUser;
    tenant: { id: string; name: string; status: 'trial' | 'active' };
    verifyEmailSent: boolean;
    devVerifyLink?: string;
  }> {
    const res = await api<{
      accessToken: string;
      user: ApiUser;
      tenant: { id: string; name: string; status: 'trial' | 'active' };
      verifyEmailSent: boolean;
      devVerifyLink?: string;
    }>('/auth/signup', { method: 'POST', body: input, skipRefresh: true });
    accessToken = res.accessToken;
    return res;
  },

  /* PR 1c — Google SSO sign-in (existing user). 404 when no Scribe
   * account exists for the Google email — callers should redirect to
   * /signup. 503 when backend Google client id isn't configured. */
  async ssoGoogle(googleIdToken: string): Promise<{ accessToken: string; user: ApiUser }> {
    const res = await api<{ accessToken: string; user: ApiUser }>('/auth/sso/google', {
      method: 'POST', body: { googleIdToken }, skipRefresh: true,
    });
    accessToken = res.accessToken;
    return res;
  },

  /* PR 1c — Google SSO sign-UP (new clinic + Owner from Google profile).
   * Same response shape as auth.signup(); email is auto-verified because
   * Google already validated it. */
  async signupGoogle(input: { googleIdToken: string; clinicName: string; acceptedBaa: true }): Promise<{
    accessToken: string;
    user: ApiUser;
    tenant: { id: string; name: string; status: 'trial' | 'active' };
    verifyEmailSent: boolean;
  }> {
    const res = await api<{
      accessToken: string;
      user: ApiUser;
      tenant: { id: string; name: string; status: 'trial' | 'active' };
      verifyEmailSent: boolean;
    }>('/auth/signup/google', { method: 'POST', body: input, skipRefresh: true });
    accessToken = res.accessToken;
    return res;
  },

  /* Cheap check — does the backend have a Google client id configured?
   * The frontend ALSO checks its own VITE_GOOGLE_OAUTH_CLIENT_ID; the
   * Google button is shown only when both ends are configured. */
  async googleStatus(): Promise<{ configured: boolean }> {
    return api<{ configured: boolean }>('/auth/sso/google/status', { skipRefresh: true });
  },

  /* PR 1b — Forgot password. Always resolves with { ok: true }
   * regardless of whether the email exists (enumeration-safe). */
  async forgotPassword(email: string): Promise<{ ok: true }> {
    return api<{ ok: true }>('/auth/forgot-password', {
      method: 'POST', body: { email }, skipRefresh: true,
    });
  },

  /* PR 1b — Reset password. Returns a fresh session (signs the user
   * in automatically). Throws 400 'invalid-token' when the link is
   * expired or already used. */
  async resetPassword(token: string, password: string): Promise<{ accessToken: string; user: ApiUser }> {
    const res = await api<{ accessToken: string; user: ApiUser }>('/auth/reset-password', {
      method: 'POST', body: { token, password }, skipRefresh: true,
    });
    accessToken = res.accessToken;
    return res;
  },

  /* PR 1b — Preview an invite for the AcceptInvitePage. Returns
   * inviter + clinic + role + invitee email so we can render a
   * branded "You're invited to MercyHealth as a Provider" screen. */
  async previewInvite(token: string): Promise<{
    clinic:  { id: string; name: string };
    invitee: { email: string; name: string; role: string };
    inviter: { name: string; email: string };
    expiresAt: string;
  }> {
    return api<{
      clinic:  { id: string; name: string };
      invitee: { email: string; name: string; role: string };
      inviter: { name: string; email: string };
      expiresAt: string;
    }>(`/auth/invite/${encodeURIComponent(token)}`, { skipRefresh: true });
  },

  /* PR 1b — Accept an invite. Either set a password OR present a
   * Google ID token (mutually exclusive). Returns the new session. */
  async acceptInvite(input: { token: string; password?: string; googleIdToken?: string }): Promise<{
    accessToken: string;
    user: ApiUser;
    tenant: { id: string };
  }> {
    const res = await api<{ accessToken: string; user: ApiUser; tenant: { id: string } }>(
      '/auth/accept-invite',
      { method: 'POST', body: input, skipRefresh: true },
    );
    accessToken = res.accessToken;
    return res;
  },
};

export const patients = {
  list:   (q?: string) => api<{ patients: ApiPatient[] }>(`/patients${qs({ q })}`),
  get:    (id: string) => api<ApiPatient>(`/patients/${id}`),
  create: (body: Partial<ApiPatient> & { mrn: string; name: string }) => api<ApiPatient>('/patients', { method: 'POST', body }),
  update: (id: string, body: Partial<ApiPatient>) => api<ApiPatient>(`/patients/${id}`, { method: 'PATCH', body }),
};

export const visits = {
  list:   (params?: { status?: ApiVisit['status']; patientId?: string; providerId?: string; from?: string; to?: string; limit?: number; offset?: number }) =>
    api<{ visits: ApiVisit[]; total: number; limit: number; offset: number }>(`/visits${qs(params)}`),
  get:    (id: string) => api<ApiVisit>(`/visits/${id}`),
  create: (patientId: string, chiefComplaint?: string, templateId?: string) =>
    api<ApiVisit>('/visits', { method: 'POST', body: { patientId, chiefComplaint, templateId } }),
  edit:   (id: string, body: { chiefComplaint?: string; soap?: ApiSoap; mode?: ApiVisit['mode'] }) => api<ApiVisit>(`/visits/${id}`, { method: 'PATCH', body }),
  sign:   (id: string) => api<ApiVisit>(`/visits/${id}/sign`, { method: 'POST' }),
  cancel: (id: string) => api<{ ok: true }>(`/visits/${id}/cancel`, { method: 'POST' }),
  /** Amend a SIGNED visit. Reason is required (>=5 chars) and goes into
   *  the audit trail. The original sign + signature are preserved; an
   *  amendment row records the prior + new SOAP. Use edit() for drafts. */
  amend:  (id: string, body: { soap: ApiSoap; chiefComplaint?: string; reason: string; changedSections?: string[] }) =>
    api<ApiVisit>(`/visits/${id}/amend`, { method: 'POST', body }),
  /** Full amendment history for a visit, newest first. */
  amendments: (id: string) =>
    api<{ amendments: ApiVisitAmendment[] }>(`/visits/${id}/amendments`),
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

  async uploadAudio(id: string, blob: Blob, mime: string, durationMs?: number): Promise<{ bytes: number; sha256: string }> {
    const fd = new FormData();
    fd.append('audio', new File([blob], 'recording', { type: mime }));
    // accurate wall-clock duration (#104/#105) — the server prefers this over
    // `now - started_at` and the corrupt WebM container header.
    if (durationMs && durationMs > 0) fd.append('durationSec', String(Math.round(durationMs / 1000)));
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
  /* The audio GET is Bearer-gated, so an <audio src> can't authenticate.
   * Fetch it with the token and hand back an object URL the player can use.
   * Caller is responsible for URL.revokeObjectURL when done. */
  async audioBlobUrl(id: string): Promise<string> {
    const headers: HeadersInit = {};
    if (accessToken) headers['Authorization'] = `Bearer ${accessToken}`;
    const res = await fetch(`${BASE}/visits/${id}/audio`, { headers, credentials: 'include' });
    if (!res.ok) {
      const err = await res.json().catch(() => null) as { error?: string; message?: string } | null;
      throw new ApiError(res.status, err?.error ?? 'http-error', err?.message ?? `Audio fetch failed (${res.status})`);
    }
    return URL.createObjectURL(await res.blob());
  },
};

export interface ApiTeamInvite {
  id: string;
  email: string;
  name: string;
  role: 'Owner' | 'Admin' | 'Provider' | 'Reviewer';
  invitedAt: string;
  expiresAt: string;
  inviterName: string;
}

export const team = {
  list: () => api<{ team: ApiTeamMember[] }>('/team'),

  /* PR 1b — invite endpoints */
  listInvites: () => api<{ invites: ApiTeamInvite[] }>('/team/invites'),
  invite: (input: {
    email: string; name: string; role: 'Owner' | 'Admin' | 'Provider' | 'Reviewer';
  }) =>
    api<{
      invite: ApiTeamInvite;
      emailSent: boolean;
      devInviteLink?: string;
    }>('/team/invite', { method: 'POST', body: input }),
  cancelInvite: (id: string) =>
    api<{ ok: true }>(`/team/invites/${id}`, { method: 'DELETE' }),
  resendInvite: (id: string) =>
    api<{ ok: true; emailSent: boolean; devInviteLink?: string }>(
      `/team/invites/${id}/resend`, { method: 'POST' },
    ),
  /* #48 — member lifecycle */
  changeRole: (id: string, role: 'Owner' | 'Admin' | 'Provider' | 'Reviewer') =>
    api<{ ok: true; id: string; role: string }>(`/team/${id}/role`, { method: 'PATCH', body: { role } }),
  deactivate: (id: string) =>
    api<{ ok: true }>(`/team/${id}`, { method: 'DELETE' }),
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

/* Email suppression list — Owner-only management UI on the Admin page.
 * Populated by SES bounce/complaint webhooks (see backend webhooks router)
 * and by manual add. Removing a row means future sends to that address
 * will be attempted again. */
export interface ApiSuppression {
  id:            string;
  email:         string;
  reason:        'bounce' | 'complaint' | 'manual';
  bounceType:    string | null;
  bounceSubtype: string | null;
  notedAt:       string;
  removedAt:     string | null;
  removedReason: string | null;
}

export const admin = {
  suppressions: {
    list: (opts?: { includeRemoved?: boolean }) =>
      api<{ suppressions: ApiSuppression[] }>(
        `/admin/suppressions${opts?.includeRemoved ? '?include=all' : ''}`,
      ),
    add: (email: string, reason?: string) =>
      api<ApiSuppression>('/admin/suppressions', {
        method: 'POST', body: { email, reason },
      }),
    remove: (id: string, reason?: string) =>
      api<ApiSuppression>(`/admin/suppressions/${id}`, {
        method: 'DELETE', body: reason ? { reason } : undefined,
      }),
  },
};

export const audit = {
  list: (params?: { outcome?: 'success' | 'failure'; action?: string; limit?: number; offset?: number }) =>
    api<{ events: ApiAuditEvent[] }>(`/audit${qs(params)}`),
  /** #51 — export honors the active filters so the CSV matches the on-screen list. */
  exportCsvUrl: (params?: { outcome?: 'success' | 'failure'; action?: string }) =>
    `${BASE}/audit/export.csv${qs(params)}`,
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
    claude?: {
      configured: boolean;
      model: string;
    };
    /** AWS Comprehend Medical augment status (added 2026-05). When `active`
     *  is true the pipeline runs InferICD10CM/RxNorm/SNOMEDCT on every visit
     *  and merges high-confidence codes alongside the LLM output. */
    comprehendMedicalAugment?: {
      active: boolean;
      configured: boolean;
      region: string;
      minScore: number;
      note?: string;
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

// — note templates —

export interface ApiTemplateSection {
  key: string;
  label: string;
  type: 'text' | 'list' | 'object';
  prompt_hint: string;
}

export interface ApiTemplate {
  id: string;
  /** null = community template (visible to every tenant, immutable). */
  tenantId: string | null;
  name: string;
  description: string | null;
  category: 'soap' | 'dap' | 'discharge' | 'h-and-p' | 'group-therapy'
          | 'initial-interview' | 'follow-up' | 'custom';
  sections: ApiTemplateSection[];
  isDefault: boolean;
  isCommunity: boolean;
  isFavourite?: boolean;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ApiTemplateSuggestion {
  templateId: string;
  templateName: string;
  confidence: 'high' | 'medium' | 'low';
  rationale: string;
}

export const templates = {
  list: (includeArchived = false) =>
    api<{ templates: ApiTemplate[] }>(`/templates${qs({ includeArchived: includeArchived ? 'true' : undefined })}`),
  get: (id: string) => api<ApiTemplate>(`/templates/${id}`),
  /** Gemini-Flash-ranked template picks for a chief complaint. Returns []
   *  if Gemini is unconfigured — UI should hide the panel in that case. */
  suggest: (body: { chiefComplaint: string; patientContext?: string; limit?: number }) =>
    api<{ suggestions: ApiTemplateSuggestion[] }>(`/templates/suggest`, { method: 'POST', body }),
  create: (body: {
    name: string; description?: string; category: ApiTemplate['category'];
    sections: ApiTemplateSection[]; isDefault?: boolean;
  }) => api<ApiTemplate>('/templates', { method: 'POST', body }),
  update: (id: string, body: Partial<{
    name: string; description: string | null; category: ApiTemplate['category'];
    sections: ApiTemplateSection[]; isDefault: boolean;
  }>) => api<ApiTemplate>(`/templates/${id}`, { method: 'PATCH', body }),
  remove: (id: string) => api<{ ok: true }>(`/templates/${id}`, { method: 'DELETE' }),
  /** Community templates are read-only — duplicate copies one into the tenant. */
  duplicate: (id: string) => api<ApiTemplate>(`/templates/${id}/duplicate`, { method: 'POST' }),
  /** #52 — per-user favourites. */
  favourite:   (id: string) => api<{ ok: true; isFavourite: true }>(`/templates/${id}/favourite`, { method: 'POST' }),
  unfavourite: (id: string) => api<{ ok: true; isFavourite: false }>(`/templates/${id}/favourite`, { method: 'DELETE' }),
};

// — analytics (#49) —

export interface ApiAnalyticsSummary {
  total: number;
  notesSigned: number;
  avgNoteTimeSec: number;
  firstPassRate: number;
  visitsPerWeek: Array<{ week: string; count: number }>;
  notesByProvider: Array<{ provider: string; count: number }>;
  topIcd: Array<{ code: string; display: string; count: number }>;
}

export const analytics = {
  summary: (params?: { from?: string; to?: string }) =>
    api<ApiAnalyticsSummary>(`/analytics/summary${qs(params)}`),
  exportCsvUrl: (params?: { from?: string; to?: string }) =>
    `${BASE}/analytics/export.csv${qs(params)}`,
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

// — notifications (the V2 bell) —

export interface ApiNotification {
  id: string;
  kind: 'info' | 'visit' | 'draft' | 'signed' | 'error' | 'invite' | 'billing' | 'system';
  title: string;
  body: string | null;
  link: string | null;
  read: boolean;
  readAt: string | null;
  createdAt: string;
}

export const notifications = {
  list: (opts?: { unread?: boolean; limit?: number }) =>
    api<{ notifications: ApiNotification[]; unread: number }>(
      `/notifications${qs({ unread: opts?.unread ? 'true' : undefined, limit: opts?.limit })}`,
    ),
  markRead: (id: string) => api<ApiNotification>(`/notifications/${id}/read`, { method: 'POST' }),
  markAllRead: () => api<{ ok: true; marked: number }>(`/notifications/read-all`, { method: 'POST' }),
};

// — clinic forms (intake / clinical questionnaires) —

export interface ApiFormField {
  key: string;
  label: string;
  type: 'text' | 'textarea' | 'select' | 'checkbox' | 'date' | 'number';
  required?: boolean;
  options?: string[];
}

export interface ApiForm {
  id: string;
  name: string;
  description: string | null;
  fields: ApiFormField[];
  status: 'draft' | 'published' | 'archived';
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  responseCount?: number;
}

export interface ApiFormResponse {
  id: string;
  formId: string;
  patientId: string | null;
  visitId: string | null;
  answers: Record<string, unknown>;
  submittedAt: string;
}

export const forms = {
  list: (includeArchived = false) =>
    api<{ forms: ApiForm[] }>(`/forms${qs({ includeArchived: includeArchived ? 'true' : undefined })}`),
  get: (id: string) => api<ApiForm>(`/forms/${id}`),
  create: (body: { name: string; description?: string; fields?: ApiFormField[]; status?: 'draft' | 'published' }) =>
    api<ApiForm>('/forms', { method: 'POST', body }),
  update: (id: string, body: Partial<{ name: string; description: string | null; fields: ApiFormField[]; status: 'draft' | 'published' | 'archived' }>) =>
    api<ApiForm>(`/forms/${id}`, { method: 'PATCH', body }),
  remove: (id: string) => api<ApiForm>(`/forms/${id}`, { method: 'DELETE' }),
  responses: (id: string) => api<{ responses: ApiFormResponse[] }>(`/forms/${id}/responses`),
  submit: (id: string, body: { patientId?: string | null; visitId?: string | null; answers: Record<string, unknown> }) =>
    api<ApiFormResponse>(`/forms/${id}/responses`, { method: 'POST', body }),
};

// — billing (Stripe subscription) —

export interface ApiBilling {
  configured: boolean;
  status: 'none' | 'trialing' | 'active' | 'past_due' | 'canceled' | 'incomplete' | 'unpaid';
  plan: string | null;
  seats: number;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  hasSubscription: boolean;
}

export const billing = {
  get: () => api<ApiBilling>('/billing'),
  checkout: (seats: number) => api<{ url: string | null }>('/billing/checkout', { method: 'POST', body: { seats } }),
  portal: () => api<{ url: string | null }>('/billing/portal', { method: 'POST' }),
};

/* Live-data adapter — fills the design pack's `window.DATA` contract from
 * the real API, so the V2 screens render production data without any
 * markup changes (the screens keep reading D.patients / D.visits / …).
 *
 * W1 scope: patients, visits, schedule, activity, icdCodes, team, audit,
 * me/clinic identity. Visit-detail narrative fields (transcript / soap /
 * structured) stay on the pack's sample until W2 wires them per-visit.
 */
import {
  analytics as analyticsApi,
  audit as auditApi,
  auth as authApi,
  billing as billingApi,
  clinical as clinicalApi,
  forms as formsApi,
  notifications as notificationsApi,
  patients as patientsApi,
  team as teamApi,
  templates as templatesApi,
  tenant as tenantApi,
  visits as visitsApi,
  ApiError,
  type ApiAuditEvent,
  type ApiBilling,
  type ApiForm,
  type ApiNotification,
  type ApiPatient,
  type ApiTeamInvite,
  type ApiUser,
  type ApiVisit,
} from '../lib/api';
import { freezeDataReference } from './bridge';

/* Action bridge for the proto screens (W2): real sign / retry / refresh.
 * Installed once at module load; V2App sets window.fanoniReload. */
window.fanoniVisits = {
  sign: async (id: string) => {
    try {
      return await visitsApi.sign(id);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        throw new Error(err.message || 'Signing blocked by a critical safety alert.');
      }
      throw err;
    }
  },
  amend: (id: string, body: Parameters<typeof visitsApi.amend>[1]) => visitsApi.amend(id, body),
  edit: (id: string, body: Parameters<typeof visitsApi.edit>[1]) => visitsApi.edit(id, body),
  transcribe: (id: string) => visitsApi.transcribe(id),
  audioUrl: (id: string) => visitsApi.audioUrl(id),
  audioBlobUrl: (id: string) => visitsApi.audioBlobUrl(id),
};

/* Bridges for the proto screens that write back (Settings / Team /
 * Templates). Same pattern as fanoniVisits: the design's markup calls
 * these; the API layer stays in TS. */
window.fanoniTenant = {
  save: (patch: Parameters<typeof tenantApi.update>[0]) => tenantApi.update(patch),
};
window.fanoniTeam = {
  invite: (input: Parameters<typeof teamApi.invite>[0]) => teamApi.invite(input),
  changeRole: (id: string, role: Parameters<typeof teamApi.changeRole>[1]) => teamApi.changeRole(id, role),
  deactivate: (id: string) => teamApi.deactivate(id),
};
window.fanoniTemplates = {
  list: () => templatesApi.list().then((r) => r.templates),
  get: (id: string) => templatesApi.get(id),
  duplicate: (id: string) => templatesApi.duplicate(id),
  favourite: (id: string) => templatesApi.favourite(id),
  unfavourite: (id: string) => templatesApi.unfavourite(id),
};
window.fanoniAnalytics = {
  summary: (params?: { from?: string; to?: string }) => analyticsApi.summary(params),
  exportCsvUrl: (params?: { from?: string; to?: string }) => analyticsApi.exportCsvUrl(params),
};
window.fanoniPatients = {
  get: (id: string) => patientsApi.get(id),
  create: (body: Parameters<typeof patientsApi.create>[0]) => patientsApi.create(body),
  update: (id: string, body: Parameters<typeof patientsApi.update>[1]) => patientsApi.update(id, body),
  medications: (id: string) => clinicalApi.medications(id).then((r) => r.medications),
};

/* Phase 4 bridges: notifications, forms, billing, profile. Same pattern —
 * the proto markup calls these; the API layer stays in TS. After a mutation
 * the screen calls window.fanoniReload() to refresh window.DATA. */
window.fanoniNotifications = {
  markRead: (id: string) => notificationsApi.markRead(id),
  markAllRead: () => notificationsApi.markAllRead(),
};
window.fanoniForms = {
  list: () => formsApi.list().then((r) => r.forms),
  get: (id: string) => formsApi.get(id),
  create: (body: Parameters<typeof formsApi.create>[0]) => formsApi.create(body),
  update: (id: string, body: Parameters<typeof formsApi.update>[1]) => formsApi.update(id, body),
  remove: (id: string) => formsApi.remove(id),
  responses: (id: string) => formsApi.responses(id).then((r) => r.responses),
  submit: (id: string, body: Parameters<typeof formsApi.submit>[1]) => formsApi.submit(id, body),
};
window.fanoniBilling = {
  get: () => billingApi.get(),
  checkout: async (seats: number) => {
    const { url } = await billingApi.checkout(seats);
    if (url) window.location.assign(url);
    return url;
  },
  portal: async () => {
    const { url } = await billingApi.portal();
    if (url) window.location.assign(url);
    return url;
  },
};
window.fanoniProfile = {
  save: (patch: Parameters<typeof authApi.updateMe>[0]) => authApi.updateMe(patch),
  changePassword: (current: string, next: string) => authApi.changePassword(current, next),
};

/* ---------- formatting helpers (match the mock data's shapes) ---------- */

const fmtDate = (iso: string | null): string =>
  iso ? new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : 'Never';

const fmtTime = (iso: string): string =>
  new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

const fmtDur = (sec: number | null): string => {
  if (!sec) return '—';
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
};

const rel = (iso: string | null): string => {
  if (!iso) return 'Never';
  const m = Math.floor((Date.now() - new Date(iso).getTime()) / 60_000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  if (m < 1440) return `${Math.floor(m / 60)}h ago`;
  return `${Math.floor(m / 1440)}d ago`;
};

const initials = (name: string): string =>
  name.split(' ').filter(Boolean).map((w) => w[0]).join('').slice(0, 2).toUpperCase();

const ageFrom = (dob: string | null): number | '' => {
  if (!dob) return '';
  const ms = Date.now() - new Date(dob).getTime();
  return Math.floor(ms / (365.25 * 24 * 3600 * 1000));
};

/* design status vocabulary: recording | processing | draft | signed | error */
const STATUS_MAP: Record<ApiVisit['status'], string> = {
  'in-progress': 'recording',
  processing: 'processing',
  draft: 'draft',
  signed: 'signed',
  error: 'error',
  cancelled: 'cancelled', // filtered out below
};

/* audit actions → the design's ACTIONS keys where they exist */
const ACT_MAP: Array<[RegExp, string]> = [
  [/sign/i, 'sign'], [/export/i, 'export'], [/amend|edit|update|patch/i, 'edit'],
  [/invite/i, 'invite'], [/login|signin|auth/i, 'login'], [/role/i, 'role'],
  [/view|read|get/i, 'view'],
];

/* ---------- shape builders ---------- */

function shapePatient(p: ApiPatient) {
  return {
    id: p.id,
    name: p.name,
    init: initials(p.name),
    sex: p.sex ?? 'U',
    age: p.age ?? ageFrom(p.dob),
    dob: p.dob ? fmtDate(p.dob) : '—',
    mrn: p.mrn,
    conditions: p.problems ?? [],
    allergies: p.allergies ?? [],
    lastVisit: fmtDate(p.lastVisitAt),
  };
}

function shapeVisit(v: ApiVisit) {
  return {
    id: v.id,
    patient: v.patientId,
    date: fmtDate(v.startedAt),
    time: fmtTime(v.startedAt),
    reason: v.chiefComplaint ?? '—',
    provider: v.providerName,
    duration: fmtDur(v.durationSec),
    status: STATUS_MAP[v.status],
    /* extras the W2 visit-detail wiring will use; harmless to W1 screens */
    _live: v,
  };
}

const ACTIVITY_ICON: Record<string, string> = {
  recording: 'mic', processing: 'clock', draft: 'fileText', signed: 'check', error: 'alert',
};
const ACTIVITY_TEXT: Record<string, string> = {
  recording: 'Recording in progress', processing: 'Generating note…',
  draft: 'Draft created', signed: 'Note signed', error: 'Transcription error',
};

export interface LiveData {
  loadedAt: number;
  me: { init: string; name: string; sub: string } | null;
  clinic: { name: string; location: string };
}

/* Fetch everything W1 needs and merge it into window.DATA (the design's
 * mock module stays as fallback for fields W2 hasn't wired yet). */
export async function loadLiveData(user: ApiUser): Promise<void> {
  const canAudit = user.role === 'Owner' || user.role === 'Admin';

  const [visitsRes, patientsRes, teamRes, auditRes, tenantRes, notifsRes, formsRes, billingRes, meRes, invitesRes] =
    await Promise.allSettled([
      visitsApi.list({ limit: 200 }).then((r) => r.visits),
      patientsApi.list().then((r) => r.patients),
      teamApi.list().then((r) => r.team),
      canAudit ? auditApi.list({ limit: 50 }).then((r) => r.events) : Promise.resolve<ApiAuditEvent[]>([]),
      tenantApi.get(),
      notificationsApi.list({ limit: 30 }),
      formsApi.list().then((r) => r.forms),
      billingApi.get(),
      authApi.me(),
      /* Pending invites live in the separate team_invites table (Owner/Admin
       * only, same gate as the roster + audit). Best-effort — non-admins and
       * any failure fall through to 0 so the Team metric never shows a mock. */
      canAudit ? teamApi.listInvites().then((r) => r.invites) : Promise.resolve<ApiTeamInvite[]>([]),
    ]);

  /* S1: the core clinical fetches failing means we have nothing real to
   * show — reject so V2App's LiveGate fails loud instead of rendering a
   * silently-empty (or stale) workspace. Secondary fetches (team/audit/
   * tenant) stay best-effort. */
  if (visitsRes.status === 'rejected' && patientsRes.status === 'rejected') {
    throw visitsRes.reason instanceof Error ? visitsRes.reason : new Error('live data unavailable');
  }

  const apiVisits = visitsRes.status === 'fulfilled' ? visitsRes.value : [];
  const apiPatients = patientsRes.status === 'fulfilled' ? patientsRes.value : [];
  const apiTeam = teamRes.status === 'fulfilled' ? teamRes.value : [];
  const apiAudit = auditRes.status === 'fulfilled' ? auditRes.value : [];
  const apiTenant = tenantRes.status === 'fulfilled' ? tenantRes.value : null;
  const apiNotifs = notifsRes.status === 'fulfilled' ? notifsRes.value : { notifications: [] as ApiNotification[], unread: 0 };
  const apiForms = formsRes.status === 'fulfilled' ? formsRes.value : [];
  const apiBilling: ApiBilling | null = billingRes.status === 'fulfilled' ? billingRes.value : null;
  const apiMe = meRes.status === 'fulfilled' ? meRes.value : null;

  const patients = apiPatients.map(shapePatient);
  const known = new Set(patients.map((p) => p.id));

  const liveVisits = apiVisits.filter((v) => v.status !== 'cancelled');

  /* Visits can reference patients beyond the first page of /patients —
   * synthesize roster entries from the visit payload so D.byId never
   * comes back undefined for a rendered row. */
  for (const v of liveVisits) {
    if (!known.has(v.patientId)) {
      known.add(v.patientId);
      patients.push({
        id: v.patientId,
        name: v.patientName,
        init: initials(v.patientName),
        sex: (v.patientSex as 'F' | 'M' | 'X' | 'U' | null) ?? 'U',
        age: ageFrom(v.patientDob),
        dob: v.patientDob ? fmtDate(v.patientDob) : '—',
        mrn: v.patientMrn ?? '—',
        conditions: v.patientProblems ?? [],
        allergies: v.patientAllergies ?? [],
        lastVisit: fmtDate(v.startedAt),
      });
    }
  }

  const visits = liveVisits.map(shapeVisit);

  const today0 = new Date(); today0.setHours(0, 0, 0, 0);
  const todays = liveVisits.filter((v) => new Date(v.startedAt).getTime() >= today0.getTime());
  const schedule = todays.slice(0, 8).map((v) => ({
    time: fmtTime(v.startedAt),
    patient: v.patientId,
    reason: v.chiefComplaint ?? '—',
    dur: fmtDur(v.durationSec),
    status: STATUS_MAP[v.status],
    visitId: v.id,
  }));

  const activity = liveVisits.slice(0, 6).map((v) => ({
    icon: ACTIVITY_ICON[STATUS_MAP[v.status]] ?? 'fileText',
    patient: v.patientId,
    text: ACTIVITY_TEXT[STATUS_MAP[v.status]] ?? 'Updated',
    time: rel(v.startedAt),
  }));

  /* ICD aggregation for Analytics */
  const icdCounts = new Map<string, { n: number; label: string }>();
  for (const v of liveVisits) {
    for (const c of v.soap?.icd10 ?? []) {
      const e = icdCounts.get(c.code) ?? { n: 0, label: c.display };
      e.n++;
      icdCounts.set(c.code, e);
    }
  }
  const icdCodes = [...icdCounts.entries()]
    .sort((a, b) => b[1].n - a[1].n).slice(0, 6)
    .map(([code, e]) => ({ code, n: e.n, label: e.label }));

  const ROLE_TONE: Record<string, string> = { Owner: 'brand', Admin: 'blue', Provider: 'neutral', Reviewer: 'warn' };
  const team = apiTeam.map((m) => ({
    id: m.id,
    init: initials(m.name),
    name: m.name,
    email: m.email,
    role: m.role,
    roleTone: ROLE_TONE[m.role] ?? 'neutral',
    active: m.lastLoginAt ? rel(m.lastLoginAt) : 'Never',
    joined: fmtDate(m.createdAt),
    isSelf: m.id === user.id,
  }));

  /* Team metric cards — derived from live data (BUG-020). Pending invites
   * come from team_invites; roles-in-use is the distinct active-member roles. */
  const apiInvites = invitesRes.status === 'fulfilled' ? invitesRes.value : [];
  const teamPendingInvites = apiInvites.length;
  const teamRolesInUse = new Set(team.map((m) => m.role)).size;

  const audit = apiAudit.map((e) => ({
    ts: `${fmtDate(e.at)} · ${fmtTime(e.at)}`,
    who: e.actorName ?? 'System',
    init: initials(e.actorName ?? 'Sy'),
    act: ACT_MAP.find(([re]) => re.test(e.action))?.[1] ?? 'view',
    actLabel: e.action,
    target: e.targetLabel ?? e.targetId ?? '—',
    ip: e.ip ?? '—',
  }));

  /* notifications → bell panel shape */
  const NOTIF_ICON: Record<string, string> = {
    info: 'bell', visit: 'mic', draft: 'fileText', signed: 'check',
    error: 'alert', invite: 'users', billing: 'card', system: 'settings',
  };
  const notifications = apiNotifs.notifications.map((n: ApiNotification) => ({
    id: n.id,
    icon: NOTIF_ICON[n.kind] ?? 'info',
    kind: n.kind,
    title: n.title,
    body: n.body ?? '',
    time: rel(n.createdAt),
    read: n.read,
    link: n.link,
  }));
  const notifUnread = apiNotifs.unread;

  /* forms → My Forms card grid shape */
  const forms = apiForms.map((f: ApiForm) => ({
    id: f.id,
    title: f.name,
    description: f.description ?? '',
    fields: Array.isArray(f.fields) ? f.fields.length : 0,
    fieldDefs: f.fields,
    used: f.responseCount ?? 0,
    status: f.status === 'published' ? 'Published' : f.status === 'archived' ? 'Archived' : 'Draft',
  }));

  /* billing → Billing screen shape (null/pilot-safe) */
  const billing = apiBilling
    ? {
        configured: apiBilling.configured,
        status: apiBilling.status,
        plan: apiBilling.plan,
        seats: apiBilling.seats,
        currentPeriodEnd: apiBilling.currentPeriodEnd ? fmtDate(apiBilling.currentPeriodEnd) : null,
        cancelAtPeriodEnd: apiBilling.cancelAtPeriodEnd,
        hasSubscription: apiBilling.hasSubscription,
      }
    : { configured: false, status: 'none', plan: null, seats: 0, currentPeriodEnd: null, cancelAtPeriodEnd: false, hasSubscription: false };

  /* profile → editable account fields (real, from /auth/me) */
  const profile = {
    name: apiMe?.name ?? user.name,
    email: apiMe?.email ?? '',
    phone: apiMe?.phone ?? '',
    specialty: apiMe?.specialty ?? '',
    role: apiMe?.role ?? user.role,
    init: initials(apiMe?.name ?? user.name),
  };

  const data = window.DATA;
  if (!data) throw new Error('window.DATA not initialized — proto data module did not load before live data');
  const byId = (id: string) => patients.find((p) => p.id === id);

  /* MUTATE the mock module's object — the proto screens captured
   * `const D = window.DATA` at module load, so replacing the reference
   * would leave them reading stale mock data forever. Live fields win;
   * un-wired narrative fields (transcript / soap / structured) keep the
   * pack's sample until W2. */
  Object.assign(data, {
    patients, visits, schedule, activity, icdCodes, team, audit, byId,
    teamPendingInvites, teamRolesInUse,
    /* Phase 4 live surfaces */
    notifications, notifUnread, forms, billing, profile,
    /* full tenant settings — Settings screen + record-flow consent
     * (retention/template/language) read these (CLAUDE.md #7). */
    tenant: apiTenant,
    me: { init: initials(user.name), name: user.name, sub: user.role },
    clinic: {
      name: apiTenant?.name ?? 'Your clinic',
      location: apiTenant?.stateOfPractice ? `${user.role} · ${apiTenant.stateOfPractice}` : user.role,
    },
    live: true,
    loadedAt: Date.now(),
  });

  /* #80 — lock the window.DATA reference now that live data is in. Keys stay
   * mutable (fanoniReload re-runs this Object.assign), but a stray
   * `window.DATA = {…}` can no longer silently revert every screen to mock. */
  freezeDataReference();
}

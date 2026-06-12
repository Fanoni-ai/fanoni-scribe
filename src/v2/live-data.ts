/* Live-data adapter — fills the design pack's `window.DATA` contract from
 * the real API, so the V2 screens render production data without any
 * markup changes (the screens keep reading D.patients / D.visits / …).
 *
 * W1 scope: patients, visits, schedule, activity, icdCodes, team, audit,
 * me/clinic identity. Visit-detail narrative fields (transcript / soap /
 * structured) stay on the pack's sample until W2 wires them per-visit.
 */
import {
  audit as auditApi,
  patients as patientsApi,
  team as teamApi,
  templates as templatesApi,
  tenant as tenantApi,
  visits as visitsApi,
  ApiError,
  type ApiAuditEvent,
  type ApiPatient,
  type ApiUser,
  type ApiVisit,
} from '../lib/api';

/* Action bridge for the proto screens (W2): real sign / retry / refresh.
 * Installed once at module load; V2App sets window.fanoniReload. */
(window as unknown as { fanoniVisits: unknown }).fanoniVisits = {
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
};

/* Bridges for the proto screens that write back (Settings / Team /
 * Templates). Same pattern as fanoniVisits: the design's markup calls
 * these; the API layer stays in TS. */
(window as unknown as { fanoniTenant: unknown }).fanoniTenant = {
  save: (patch: Parameters<typeof tenantApi.update>[0]) => tenantApi.update(patch),
};
(window as unknown as { fanoniTeam: unknown }).fanoniTeam = {
  invite: (input: Parameters<typeof teamApi.invite>[0]) => teamApi.invite(input),
};
(window as unknown as { fanoniTemplates: unknown }).fanoniTemplates = {
  list: () => templatesApi.list().then((r) => r.templates),
  get: (id: string) => templatesApi.get(id),
  duplicate: (id: string) => templatesApi.duplicate(id),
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

  const [visitsRes, patientsRes, teamRes, auditRes, tenantRes] = await Promise.allSettled([
    visitsApi.list({ limit: 200 }).then((r) => r.visits),
    patientsApi.list().then((r) => r.patients),
    teamApi.list().then((r) => r.team),
    canAudit ? auditApi.list({ limit: 50 }).then((r) => r.events) : Promise.resolve<ApiAuditEvent[]>([]),
    tenantApi.get(),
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
    init: initials(m.name),
    name: m.name,
    email: m.email,
    role: m.role,
    roleTone: ROLE_TONE[m.role] ?? 'neutral',
    active: m.lastLoginAt ? rel(m.lastLoginAt) : 'Never',
    joined: fmtDate(m.createdAt),
  }));

  const audit = apiAudit.map((e) => ({
    ts: `${fmtDate(e.at)} · ${fmtTime(e.at)}`,
    who: e.actorName ?? 'System',
    init: initials(e.actorName ?? 'Sy'),
    act: ACT_MAP.find(([re]) => re.test(e.action))?.[1] ?? 'view',
    actLabel: e.action,
    target: e.targetLabel ?? e.targetId ?? '—',
    ip: e.ip ?? '—',
  }));

  const w = window as unknown as { DATA: Record<string, unknown> };
  const byId = (id: string) => patients.find((p) => p.id === id);

  /* MUTATE the mock module's object — the proto screens captured
   * `const D = window.DATA` at module load, so replacing the reference
   * would leave them reading stale mock data forever. Live fields win;
   * un-wired narrative fields (transcript / soap / structured) keep the
   * pack's sample until W2. */
  Object.assign(w.DATA, {
    patients, visits, schedule, activity, icdCodes, team, audit, byId,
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
}

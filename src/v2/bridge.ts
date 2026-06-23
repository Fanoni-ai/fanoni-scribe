/* Typed seam between the proto (designer-authored .js) screens and the live
 * TypeScript app (issue #80).
 *
 * Before this, the entire /v2 render path was OUTSIDE the type system: the
 * `window.fanoni*` action bridges and `window.DATA` were assigned through
 * `(window as unknown as { … }).x = …` casts, so a typo in a bridge method
 * name or a DATA key compiled silently — on the most compliance-sensitive
 * screens (sign / amend / ICD / safety). This file declares the contract:
 *
 *   - `declare global` augments `Window` with every bridge + DATA + flags, so
 *     `window.fanoniVisits.sign(...)` etc. are type-checked instead of `any`.
 *   - `isLiveData()` / `liveOrMock()` centralize the per-screen `!!D.live`
 *     convention into one helper.
 *   - `freezeDataReference()` locks the `window.DATA` *reference* (keys stay
 *     mutable) so a stray `window.DATA = {…}` can never silently revert every
 *     screen to mock data next to real PHI.
 *
 * Bridge methods are typed with method syntax (bivariant params) so the
 * concrete, more-specific implementations in live-data.ts assign cleanly.
 * Method NAMES + arity are what we're protecting here; richer arg/return types
 * can tighten over time.
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

export interface FanoniVisitsBridge {
  sign(id: string): Promise<any>;
  amend(id: string, body: any): Promise<any>;
  edit(id: string, body: any): Promise<any>;
  transcribe(id: string): Promise<any>;
  audioUrl(id: string): string;
  audioBlobUrl(id: string): Promise<string>;
}
export interface FanoniTenantBridge {
  save(patch: any): Promise<any>;
}
export interface FanoniTeamBridge {
  invite(input: any): Promise<any>;
  changeRole(id: string, role: any): Promise<any>;
  deactivate(id: string): Promise<any>;
}
export interface FanoniTemplatesBridge {
  list(): Promise<any>;
  get(id: string): Promise<any>;
  duplicate(id: string): Promise<any>;
  favourite(id: string): Promise<any>;
  unfavourite(id: string): Promise<any>;
}
export interface FanoniAnalyticsBridge {
  summary(params?: { from?: string; to?: string }): Promise<any>;
  exportCsvUrl(params?: { from?: string; to?: string }): string;
}
export interface FanoniPatientsBridge {
  get(id: string): Promise<any>;
  create(body: any): Promise<any>;
  update(id: string, body: any): Promise<any>;
  medications(id: string): Promise<any[]>;
}
export interface FanoniNotificationsBridge {
  markRead(id: string): Promise<any>;
  markAllRead(): Promise<any>;
}
export interface FanoniFormsBridge {
  list(): Promise<any>;
  get(id: string): Promise<any>;
  create(body: any): Promise<any>;
  update(id: string, body: any): Promise<any>;
  remove(id: string): Promise<any>;
  responses(id: string): Promise<any>;
  submit(id: string, body: any): Promise<any>;
}
export interface FanoniBillingBridge {
  get(): Promise<any>;
  checkout(seats: number): Promise<any>;
  portal(): Promise<any>;
}
export interface FanoniProfileBridge {
  save(patch: any): Promise<any>;
  changePassword(current: string, next: string): Promise<any>;
}
export interface FanoniAuthBridge {
  signIn(input: any): Promise<any>;
  signUp(input: any): Promise<any>;
  signOut(): Promise<any> | void;
  googleSignIn(cred: any): Promise<any>;
  googleSignUp(input: any): Promise<any>;
}

/** The design pack's data contract. Proto screens read `D.patients`, `D.live`,
 *  etc.; the live adapter (live-data.ts) fills these keys from the real API.
 *  Indexed so the many pack-specific fields stay accessible without enumerating
 *  every one here. */
export interface FanoniData {
  live?: boolean;
  loadedAt?: number;
  /* Team metric cards — live-derived (BUG-020). Undefined in mock/preview. */
  teamPendingInvites?: number;
  teamRolesInUse?: number;
  [key: string]: unknown;
}

declare global {
  interface Window {
    DATA?: FanoniData;
    React?: unknown;
    fanoniVisits?: FanoniVisitsBridge;
    fanoniTenant?: FanoniTenantBridge;
    fanoniTeam?: FanoniTeamBridge;
    fanoniTemplates?: FanoniTemplatesBridge;
    fanoniAnalytics?: FanoniAnalyticsBridge;
    fanoniPatients?: FanoniPatientsBridge;
    fanoniNotifications?: FanoniNotificationsBridge;
    fanoniForms?: FanoniFormsBridge;
    fanoniBilling?: FanoniBillingBridge;
    fanoniProfile?: FanoniProfileBridge;
    fanoniAuth?: FanoniAuthBridge;
    fanoniReload?: () => Promise<void> | void;
    fanoniToast?: (message: string, opts?: unknown) => void;
    /* Personal theme preference (#146). proto Settings calls these to flip
     * the SPA between light / dark / system without a page reload. */
    fanoniSetTheme?: (choice: 'light' | 'dark' | 'system') => void;
    fanoniGetTheme?: () => 'light' | 'dark' | 'system';
    /* React component (registered by VisitAudioPlayer.tsx) that proto/visit.js
     * mounts via React.createElement — declared here so a typo can't compile
     * silently (gotcha #20). */
    VisitAudioPlayer?: (props: { visitId: string; durationSec: number | null; mime?: string | null }) => unknown;
    PatientFormModal?: (props: { mode: 'add' | 'edit'; patientId?: string; onClose: () => void; onSaved: (id: string, name: string) => void }) => unknown;
    FANONI_GOOGLE?: boolean;
    FANONI_LIVE_BUILD?: boolean;
  }
}

/* eslint-enable @typescript-eslint/no-explicit-any */

/** Single source of truth for "are we rendering live data or the pack's mock?"
 *  Replaces the scattered per-screen `!!D.live` / `!!window.DATA.live` checks. */
export function isLiveData(): boolean {
  return !!window.DATA?.live;
}

/** Pick the live value when live data is loaded, else the pack's mock value. */
export function liveOrMock<T>(live: T, mock: T): T {
  return isLiveData() ? live : mock;
}

/** Lock the `window.DATA` *reference* (keys stay mutable). After this, a stray
 *  `window.DATA = {…}` throws in strict mode instead of silently swapping the
 *  whole dataset back to mock. No-op if DATA is missing or already locked. */
export function freezeDataReference(): void {
  const current = window.DATA;
  if (!current) return;
  const desc = Object.getOwnPropertyDescriptor(window, 'DATA');
  if (desc && desc.writable === false) return; // already frozen
  try {
    Object.defineProperty(window, 'DATA', { value: current, writable: false, configurable: false });
  } catch {
    /* non-fatal — best-effort hardening */
  }
}

/* V2 design — the design pack's Fanoni.html app shell, ported 1:1.
 *
 * The screens themselves (src/v2/proto/*.js) are the designer's modules
 * VERBATIM — landing, auth, dashboard, visits, visit detail, patients,
 * patient detail, team (+modals), analytics, settings, billing, profile,
 * audit, my templates, template community, my forms, recording-flow
 * overlay, roles/permissions, notifications, toasts. This file only
 * recreates the router/state glue that Fanoni.html provided, so the
 * whole prototype runs natively inside the product at /v2.
 *
 * Data is the design pack's mock dataset (proto/data.js). API wiring
 * happens per-screen by swapping window.DATA accessors — without
 * touching the screens' markup.
 */
import { useEffect, useRef, useState, createElement as h } from 'react';
import { useAuth } from '../lib/auth-context';
import { loadLiveData } from './live-data';

import './globals';            // window.React — MUST precede proto imports
import './theme.css';          // design tokens/styles, scoped to .fanoni-v2
import './proto/icons.js';
import './proto/data.js';
import './proto/roles.js';
import './proto/fx.js';
import './proto/ui.js';
import './proto/marketing.js';
import './proto/workspace-a.js';
import './proto/workspace-b.js';
import './proto/billing.js';
import './proto/visit.js';
import './proto/templates.js';
import './proto/extras.js';
import './proto/recording.js';
import './proto/patient-detail.js';

/* eslint-disable @typescript-eslint/no-explicit-any */
const w = window as any;

/* ---- brand preset scales (verbatim from Fanoni.html) ---- */
const SCALES: Record<string, { name: string; s: Record<string, string> }> = {
  '#c2641c': { name: 'Terracotta', s: { 50: '#fdf4ec', 100: '#f9e6d4', 150: '#f4d6ba', 200: '#edbf95', 300: '#e2a06a', 400: '#d57f3f', 500: '#c2641c', 600: '#a85316', 700: '#8a4214', 800: '#6b3413', 900: '#4a2511', 950: '#311807' } },
  '#e8660a': { name: 'Pumpkin',    s: { 50: '#fff4e9', 100: '#ffe6cc', 150: '#ffd6ab', 200: '#ffbe80', 300: '#ff9f4d', 400: '#fb7f1e', 500: '#e8660a', 600: '#cc5306', 700: '#a3410a', 800: '#7d330e', 900: '#52220c', 950: '#331405' } },
  '#a14a2c': { name: 'Clay',       s: { 50: '#fbf2ee', 100: '#f5e0d6', 150: '#eccab9', 200: '#dfac93', 300: '#cc8466', 400: '#b86345', 500: '#a14a2c', 600: '#8a3d23', 700: '#6f3120', 800: '#56281c', 900: '#3a1b14', 950: '#260f0a' } },
  '#d26a0a': { name: 'Marigold',   s: { 50: '#fff5e6', 100: '#ffe7c2', 150: '#fed79c', 200: '#fbc06b', 300: '#f5a23a', 400: '#ea8316', 500: '#d26a0a', 600: '#b35608', 700: '#8f430c', 800: '#6e340f', 900: '#48220b', 950: '#2e1505' } },
};

const DEFAULTS = { brand: '#d26a0a', role: 'owner', seatsFull: false };
const ROLES = ['owner', 'admin', 'provider', 'reviewer'];

const ls = {
  get: (k: string, fallback: string) => localStorage.getItem(`fanoniV2.${k}`) ?? fallback,
  set: (k: string, v: string) => localStorage.setItem(`fanoniV2.${k}`, v),
};

export default function V2App() {
  const { user, loading: authLoading, signIn, signOut, signUp } = useAuth();
  const [brand, setBrand] = useState(() => ls.get('brand', DEFAULTS.brand));
  const [previewRole, setPreviewRole] = useState<string | null>(null);
  const [seatsFull, setSeatsFull] = useState(() => ls.get('seatsFull', '0') === '1');
  const [route, setRoute] = useState(() => ls.get('route', 'landing'));
  const [dataTick, setDataTick] = useState(0);   // bumps when live DATA lands
  /* live-data gate: the workspace renders ONLY once real data is in.
   * In production a load failure shows an error screen — never the
   * pack's sample patients (S1 in DESIGN_V2_PRODUCTION_REVIEW.md). */
  const [dataState, setDataState] = useState<'loading' | 'ready' | 'error'>('loading');

  /* real role from the session; the preview select can act *down* from it */
  const realRole = user ? user.role.toLowerCase() : DEFAULTS.role;
  const role = previewRole ?? realRole;
  /* empty defaults — never seed entity ids from the mock dataset (B5) */
  const [visitId, setVisitId] = useState(() => ls.get('visit', ''));
  const [templateId, setTemplateId] = useState(() => ls.get('template', ''));
  const [patientId, setPatientId] = useState(() => ls.get('patient', ''));
  const [recording, setRecording] = useState<string | boolean | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  /* ---- auth bridge for the design's SignIn / SignUp screens ---- */
  useEffect(() => {
    w.fanoniAuth = {
      signIn: async (email: string, password: string) => { await signIn(email, password); },
      signUp: async (input: { clinicName: string; name: string; email: string; password: string }) => {
        await signUp({ ...input, acceptedBaa: true });
      },
      signOut: async () => { await signOut(); },
    };
    return () => { delete w.fanoniAuth; };
  }, [signIn, signOut, signUp]);

  /* ---- live data: fill window.DATA from the real API once signed in ---- */
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    const reload = () => {
      setDataState('loading');
      return loadLiveData(user)
        .then(() => { if (!cancelled) { setDataTick((t) => t + 1); setDataState('ready'); } })
        .catch(() => {
          if (cancelled) return;
          /* DEV: fall back to the pack's sample data so the prototype
           * stays explorable offline. PROD: fail loud — a clinician
           * must never mistake sample patients for real ones. */
          setDataState(import.meta.env.DEV ? 'ready' : 'error');
        });
    };
    w.fanoniReload = reload;          // proto screens call this after sign/retry
    void reload();
    return () => { cancelled = true; delete w.fanoniReload; };
  }, [user, route === 'landing' || route === 'signin' || route === 'signup' ? 'auth' : 'app']);

  /* signed-in users skip the marketing screens; signed-out users can't
   * reach the workspace */
  useEffect(() => {
    if (authLoading) return;
    const onMarketing = route === 'landing' || route === 'signin' || route === 'signup';
    if (user && onMarketing) setRoute('dashboard');
    if (!user && !onMarketing) setRoute('landing');
  }, [user, authLoading, route]);

  useEffect(() => { ls.set('route', route); }, [route]);
  useEffect(() => { ls.set('visit', visitId); }, [visitId]);
  useEffect(() => { ls.set('template', templateId); }, [templateId]);
  useEffect(() => { ls.set('patient', patientId); }, [patientId]);
  useEffect(() => { ls.set('brand', brand); }, [brand]);
  useEffect(() => { ls.set('seatsFull', seatsFull ? '1' : '0'); }, [seatsFull]);

  /* applyBrand — same scale swap as Fanoni.html, but written to the
   * .fanoni-v2 wrapper instead of <html> so the rest of the product
   * keeps its own tokens. */
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const scale = (SCALES[brand] ?? SCALES['#c2641c']).s;
    Object.entries(scale).forEach(([k, v]) => el.style.setProperty(`--o-${k}`, v));
  }, [brand, route]);

  const toast = w.fanoniToast;
  const go = (id: string) => {
    if (id === '__logout') {
      /* drop persisted entity pointers — ids tied to PHI shouldn't
       * survive the session on shared terminals (S2) */
      for (const k of ['visit', 'patient', 'template', 'route']) localStorage.removeItem(`fanoniV2.${k}`);
      void signOut().finally(() => { setRoute('landing'); window.scrollTo(0, 0); });
      return;
    }
    setRoute(id); window.scrollTo(0, 0);
  };
  const openVisit = (id: string) => { setVisitId(id); setRoute('visit'); window.scrollTo(0, 0); };
  const openTemplate = (id: string) => { setTemplateId(id); setRoute('template'); window.scrollTo(0, 0); };
  const openPatient = (id: string) => { setPatientId(id); setRoute('patient'); window.scrollTo(0, 0); };
  const startRecording = (pid?: string) => setRecording(pid || true);
  const fx = { toast, startRecording, openPatient, openVisit, go };

  let body;
  if (route === 'landing') body = h(w.Landing, { go });
  else if (route === 'signin') body = h(w.SignIn, { go });
  else if (route === 'signup') body = h(w.SignUp, { go });
  else if (!user || dataState !== 'ready') {
    /* workspace routes render only with a session AND live data (S1);
     * until then: loading shell, or a loud error with retry. */
    body = h(LiveGate, {
      state: !user || dataState === 'loading' ? 'loading' : 'error',
      onRetry: () => { if (w.fanoniReload) void w.fanoniReload(); },
      onSignOut: () => go('__logout'),
    });
  } else {
    let inner;
    if (!w.routeAllowed(role, route)) inner = h(w.NoAccess, { route, go });
    else if (route === 'visit') inner = h(w.VisitDetail, { visitId, go });
    else if (route === 'patient') inner = h(w.PatientDetail, { patientId, go });
    else if (route === 'community') inner = h(w.CommunityTemplates, { go, open: openTemplate });
    else if (route === 'template') inner = h(w.TemplateDetail, { templateId, go });
    else if (route === 'templates') inner = h(w.MyTemplates, { go, open: openTemplate });
    else if (route === 'forms') inner = h(w.MyForms, { go });
    else if (route === 'audit') inner = h(w.AuditLog, { go });
    else if (route === 'billing') inner = h(w.Billing, { go });
    else if (route === 'profile') inner = h(w.UserProfile, { go });
    else if (route === 'visits') inner = h(w.Visits, { go, openVisit });
    else if (route === 'patients') inner = h(w.Patients, { go, openVisit });
    else if (route === 'team') inner = h(w.Team, { go, openVisit });
    else if (route === 'analytics') inner = h(w.Analytics, { go, openVisit });
    else if (route === 'settings') inner = h(w.Settings, { go, openVisit });
    else inner = h(w.Dashboard, { go, openVisit });
    const navMap: Record<string, string> = { visit: 'visits', template: 'community', patient: 'patients', profile: '' };
    const navRoute = navMap[route] !== undefined ? navMap[route] : route;
    body = h(w.AppShell, { route: navRoute, go }, inner);
  }

  return (
    <div ref={wrapRef} className="fanoni-v2" data-live-tick={dataTick}>
      {h(w.RoleCtx.Provider, { value: { role, seatsFull } },
        h(w.FxCtx.Provider, { value: fx },
          body,
          recording != null && h(w.RecordingFlow, {
            patientId: typeof recording === 'string' ? recording : null,
            onClose: () => setRecording(null),
            onComplete: () => { setRecording(null); toast('Draft saved', { body: 'The note is ready to review and sign.' }); openVisit('v3'); },
          }),
          h(w.ToastHost, null),
        ),
      )}
      {import.meta.env.DEV && (
        <PreviewBar role={role} setRole={(r) => setPreviewRole(r === realRole ? null : r)} brand={brand} setBrand={setBrand} seatsFull={seatsFull} setSeatsFull={setSeatsFull} />
      )}
    </div>
  );
}

/* Gate shown on workspace routes while live data loads — and the loud
 * failure state that replaces the old silent fall-back to sample
 * patients (S1/P9 in DESIGN_V2_PRODUCTION_REVIEW.md). */
function LiveGate({ state, onRetry, onSignOut }: {
  state: 'loading' | 'error'; onRetry: () => void; onSignOut: () => void;
}) {
  return (
    <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24 }}>
      <div className="card" style={{ padding: '48px 56px', textAlign: 'center', maxWidth: 440 }}>
        {state === 'error' ? (
          <>
            <h3 style={{ fontSize: 19, fontWeight: 700 }}>We couldn&rsquo;t load your clinic&rsquo;s data</h3>
            <p style={{ color: 'var(--muted)', marginTop: 10, lineHeight: 1.5 }}>
              The server didn&rsquo;t respond, and patient data can&rsquo;t be shown until it does.
              Check your connection and try again.
            </p>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'center', marginTop: 22 }}>
              <button className="btn btn-ghost" onClick={onSignOut}>Sign out</button>
              <button className="btn btn-primary" onClick={onRetry}>Retry</button>
            </div>
          </>
        ) : (
          <>
            <div aria-label="Loading" style={{
              width: 28, height: 28, margin: '0 auto', borderRadius: '50%',
              border: '3px solid var(--line)', borderTopColor: 'var(--o-500)',
              animation: 'spin 0.9s linear infinite',
            }} />
            <p style={{ color: 'var(--muted)', marginTop: 16 }}>Loading your workspace&hellip;</p>
          </>
        )}
      </div>
    </div>
  );
}

/* Compact stand-in for the prototype's Tweaks panel: role preview, brand
 * presets, seats-full — the demo controls the design pack exposes. */
function PreviewBar({ role, setRole, brand, setBrand, seatsFull, setSeatsFull }: {
  role: string; setRole: (r: string) => void;
  brand: string; setBrand: (b: string) => void;
  seatsFull: boolean; setSeatsFull: (v: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div style={{ position: 'fixed', right: 16, bottom: 16, zIndex: 9000, display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 8 }}>
      {open && (
        <div className="card" style={{ padding: 14, width: 230, boxShadow: 'var(--sh-lg)', display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div className="label-eyebrow">Preview role</div>
          <select className="field" style={{ padding: '8px 10px', fontSize: 14 }} value={role} onChange={(e) => setRole(e.target.value)}>
            {ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
          <div className="label-eyebrow" style={{ marginTop: 4 }}>Brand</div>
          <div style={{ display: 'flex', gap: 8 }}>
            {Object.entries(SCALES).map(([hex, s]) => (
              <button key={hex} title={s.name} onClick={() => setBrand(hex)} style={{
                width: 34, height: 26, borderRadius: 7, border: brand === hex ? '2px solid var(--ink)' : '1px solid var(--line-2)',
                background: hex, cursor: 'pointer',
              }} aria-label={s.name} />
            ))}
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13.5, color: 'var(--ink-2)', cursor: 'pointer', marginTop: 4 }}>
            <input type="checkbox" checked={seatsFull} onChange={(e) => setSeatsFull(e.target.checked)} />
            Seats full (25/25)
          </label>
        </div>
      )}
      <button className="btn btn-ghost" style={{ boxShadow: 'var(--sh)' }} onClick={() => setOpen((o) => !o)}>
        {open ? 'Close' : `Preview · ${role}`}
      </button>
    </div>
  );
}

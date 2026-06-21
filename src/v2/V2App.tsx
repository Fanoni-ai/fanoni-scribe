/* V2 design — the design pack's Fanoni.html app shell, ported 1:1.
 *
 * The screens themselves (src/v2/proto/*.js) are the designer's modules
 * VERBATIM — landing, auth, dashboard, visits, visit detail, patients,
 * patient detail, team (+modals), analytics, settings, billing, profile,
 * audit, my templates, template community, my forms, recording-flow
 * overlay, roles/permissions, notifications, toasts. This file recreates
 * the router/state glue — now on real react-router URLs (deep links,
 * back button, bookmarkable entities) instead of the prototype's
 * localStorage route state.
 *
 * Data: window.DATA is filled from the real API (live-data.ts) once
 * signed in; the pack's mock module is a DEV-only fallback.
 */
import { useEffect, useRef, useState, createElement as h } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth-context';
import { isGoogleConfigured, preloadGoogleSignIn } from '../lib/google-oauth';
import { auth as authApi } from '../lib/api';
import { loadLiveData } from './live-data';
import { ForgotPassword, ResetPassword, AcceptInvite } from './auth-screens';
import { LegalDoc } from './legal';
import { RecordFlowLive } from './RecordFlowLive';
import { PatientFormModal } from './PatientFormModal';
import './VisitAudioPlayer';   // registers window.VisitAudioPlayer for proto/visit.js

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
/* Proto modules can't read import.meta.env — expose the build flavor so
 * they can hide prototype-only stubs (e.g. the fake Google button). */
w.FANONI_LIVE_BUILD = !import.meta.env.DEV;

/* ---- brand scale ----
 * The single source of truth is the Figma "Fanoni — Scribe" blue (primary
 * #1f6db2 — verified by canvas audit: 698 uses, zero stray). These values
 * MUST stay in sync with the --o-* scale in theme.css / tokens.css —
 * applyBrand() writes them onto the .fanoni-v2 wrapper at runtime, so a
 * mismatch here silently overrides the CSS. The logo keeps its own gradient. */
const SCALES: Record<string, { name: string; s: Record<string, string> }> = {
  '#1f6db2': { name: 'Fanoni Blue', s: { 50: '#eef5fb', 100: '#d8e8f5', 150: '#c0daf0', 200: '#9cc5e6', 300: '#6ea9d8', 400: '#4288c5', 500: '#1f6db2', 600: '#185a96', 700: '#14497a', 800: '#11395e', 900: '#0c2740', 950: '#071a2c' } },
};

/* Brand = the Figma file's blue, exactly (#1f6db2 + derived scale). */
const FIGMA_BLUE = '#1f6db2';
const DEFAULTS = { brand: FIGMA_BLUE, role: 'owner', seatsFull: false };
const ROLES = ['owner', 'admin', 'provider', 'reviewer'];

const ls = {
  get: (k: string, fallback: string) => localStorage.getItem(`fanoniV2.${k}`) ?? fallback,
  set: (k: string, v: string) => localStorage.setItem(`fanoniV2.${k}`, v),
};

/* ---- URL ↔ route-id mapping. The proto screens speak route ids
 * ('dashboard', 'visit', …); the browser speaks paths. go()/openX()
 * below adapt between them so the screens' markup stays untouched. */
const ROUTE_PATH: Record<string, string> = {
  landing: '/', signin: '/signin', signup: '/signup',
  'forgot-password': '/forgot-password', 'reset-password': '/reset-password', 'accept-invite': '/accept-invite',
  baa: '/baa', privacy: '/privacy',
  dashboard: '/dashboard', visits: '/visits', patients: '/patients', team: '/team',
  analytics: '/analytics', settings: '/settings', templates: '/templates', community: '/community',
  forms: '/forms', audit: '/audit', billing: '/billing', profile: '/profile',
};
const PATH_ROUTE: Record<string, string> = Object.fromEntries(
  Object.entries(ROUTE_PATH).map(([r, p]) => [p, r]),
);

interface Parsed { route: string; visitId: string; patientId: string; templateId: string }
function parsePath(pathname: string): Parsed {
  const clean = pathname.replace(/\/+$/, '') || '/';
  const m = /^\/(visits|patients|templates)\/([^/]+)$/.exec(clean);
  if (m) {
    const [, kind, id] = m;
    if (kind === 'visits') return { route: 'visit', visitId: id, patientId: '', templateId: '' };
    if (kind === 'patients') return { route: 'patient', visitId: '', patientId: id, templateId: '' };
    return { route: 'template', visitId: '', patientId: '', templateId: id };
  }
  const route = PATH_ROUTE[clean] ?? (clean === '/v2' ? 'landing' : 'dashboard');
  return { route, visitId: '', patientId: '', templateId: '' };
}

const MARKETING = new Set(['landing', 'signin', 'signup', 'forgot-password', 'reset-password', 'accept-invite', 'baa', 'privacy']);

export default function V2App() {
  const { user, loading: authLoading, signIn, signOut, signUp, signInWithGoogle, signUpWithGoogle } = useAuth();
  /* Google SSO is shown only when BOTH the frontend client id and the backend
   * are configured. Resolve once and expose to the proto auth screens. */
  const [googleReady, setGoogleReady] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  /* production renders the Figma brand exactly; the brand picker (and a
   * previously stored choice) only applies in DEV via the PreviewBar */
  const [brand, setBrand] = useState(() => (import.meta.env.DEV ? ls.get('brand', DEFAULTS.brand) : DEFAULTS.brand));
  const [previewRole, setPreviewRole] = useState<string | null>(null);
  const [seatsFull, setSeatsFull] = useState(() => ls.get('seatsFull', '0') === '1');
  const [dataTick, setDataTick] = useState(0);   // bumps when live DATA lands
  /* live-data gate: the workspace renders ONLY once real data is in.
   * In production a load failure shows an error screen — never the
   * pack's sample patients (S1 in DESIGN_V2_PRODUCTION_REVIEW.md). */
  const [dataState, setDataState] = useState<'loading' | 'ready' | 'error'>('loading');

  /* URL is the routing state — deep links and back button just work. */
  const { route, visitId, patientId, templateId } = parsePath(location.pathname);
  const onMarketing = MARKETING.has(route);

  /* real role from the session; the preview select can act *down* from it */
  const realRole = user ? user.role.toLowerCase() : DEFAULTS.role;
  const role = previewRole ?? realRole;
  const [recording, setRecording] = useState<string | boolean | null>(null);
  const [patientForm, setPatientForm] = useState<{ mode: 'add' | 'edit'; patientId?: string } | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  /* ---- auth bridge for the design's SignIn / SignUp screens ---- */
  useEffect(() => {
    w.fanoniAuth = {
      signIn: async (email: string, password: string) => { await signIn(email, password); },
      signUp: async (input: { clinicName: string; name: string; email: string; password: string }) => {
        await signUp({ ...input, acceptedBaa: true });
      },
      signOut: async () => { await signOut(); },
      /* Google SSO. signInWithGoogle throws err.needsSignup when no account
       * exists — the proto SignIn screen routes to /signup on that flag. */
      googleSignIn: async () => { await signInWithGoogle(); },
      googleSignUp: async (input: { clinicName: string }) => { await signUpWithGoogle(input); },
    };
    return () => { delete w.fanoniAuth; };
  }, [signIn, signOut, signUp, signInWithGoogle, signUpWithGoogle]);

  /* Decide whether to show the Google button: frontend client id present AND
   * backend reports configured. Preload GSI so the popup opens on first click. */
  useEffect(() => {
    let cancelled = false;
    if (!isGoogleConfigured()) { setGoogleReady(false); return; }
    void authApi.googleStatus()
      .then((s) => { if (!cancelled && s.configured) { setGoogleReady(true); void preloadGoogleSignIn(); } })
      .catch(() => { if (!cancelled) setGoogleReady(false); });
    return () => { cancelled = true; };
  }, []);

  /* Expose readiness to the proto auth screens (they read window.FANONI_GOOGLE). */
  useEffect(() => { w.FANONI_GOOGLE = googleReady; }, [googleReady]);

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
  }, [user]);

  /* signed-in users skip the marketing screens; signed-out users can't
   * reach the workspace. (Reset/accept-invite stay reachable signed-in?
   * No — both mint a fresh session; signed-in users go to the app.) */
  useEffect(() => {
    if (authLoading) return;
    if (route === 'baa' || route === 'privacy') return;   // legal docs are readable signed-in or out
    if (user && onMarketing) navigate('/dashboard', { replace: true });
    if (!user && !onMarketing) navigate('/signin', { replace: true });
  }, [user, authLoading, onMarketing, navigate]);

  useEffect(() => { ls.set('brand', brand); }, [brand]);
  useEffect(() => { ls.set('seatsFull', seatsFull ? '1' : '0'); }, [seatsFull]);
  useEffect(() => { window.scrollTo(0, 0); }, [location.pathname]);

  /* applyBrand — same scale swap as Fanoni.html, but written to the
   * .fanoni-v2 wrapper instead of <html> so the rest of the product
   * keeps its own tokens. */
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const scale = (SCALES[brand] ?? SCALES[FIGMA_BLUE]).s;
    Object.entries(scale).forEach(([k, v]) => el.style.setProperty(`--o-${k}`, v));
  }, [brand, route]);

  const toast = w.fanoniToast;
  const go = (id: string) => {
    if (id === '__logout') {
      /* drop persisted entity pointers — ids tied to PHI shouldn't
       * survive the session on shared terminals (S2) */
      for (const k of ['visit', 'patient', 'template', 'route']) localStorage.removeItem(`fanoniV2.${k}`);
      void signOut().finally(() => { navigate('/', { replace: true }); });
      return;
    }
    /* absolute paths (e.g. '/visits?tab=draft') navigate verbatim so screens
     * can deep-link into a filtered view; bare ids map through ROUTE_PATH. */
    if (id.startsWith('/')) { navigate(id); return; }
    navigate(ROUTE_PATH[id] ?? '/dashboard');
  };
  const openVisit = (id: string) => navigate(`/visits/${id}`);
  const openTemplate = (id: string) => navigate(`/templates/${id}`);
  const openPatient = (id: string) => navigate(`/patients/${id}`);
  const startRecording = (pid?: string) => setRecording(pid || true);
  const openPatientForm = (mode: 'add' | 'edit', patientId?: string) => setPatientForm({ mode, patientId });
  const fx = { toast, startRecording, openPatient, openVisit, openPatientForm, go };

  let body;
  if (route === 'landing') body = h(w.Landing, { go });
  else if (route === 'signin') body = h(w.SignIn, { go });
  else if (route === 'signup') body = h(w.SignUp, { go });
  else if (route === 'forgot-password') body = h(ForgotPassword, { go });
  else if (route === 'reset-password') body = h(ResetPassword, { go });
  else if (route === 'accept-invite') body = h(AcceptInvite, { go });
  else if (route === 'baa' || route === 'privacy') body = h(LegalDoc, { doc: route as 'baa' | 'privacy', go });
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
    else if (route === 'visits') inner = h(w.Visits, { go, openVisit, initialTab: new URLSearchParams(location.search).get('tab') ?? '' });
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
          recording != null && h(RecordFlowLive, {
            patientId: typeof recording === 'string' ? recording : null,
            onClose: () => setRecording(null),
            onComplete: (newVisitId: string) => {
              setRecording(null);
              toast('Draft saved', { body: 'The note is ready to review and sign.' });
              openVisit(newVisitId);
            },
          }),
          patientForm != null && h(PatientFormModal, {
            mode: patientForm.mode,
            patientId: patientForm.patientId,
            onClose: () => setPatientForm(null),
            onSaved: (id: string, name: string) => {
              const adding = patientForm.mode === 'add';
              setPatientForm(null);
              toast(adding ? 'Patient added' : 'Patient updated', { body: name });
              if (adding && id) openPatient(id);
            },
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

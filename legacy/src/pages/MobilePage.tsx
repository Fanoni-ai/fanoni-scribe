import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import '../mobile/screens.css';
import { IOSDevice } from '../frames/IosFrame';
import { AndroidDevice } from '../frames/AndroidFrame';
import { Splash, Login, ForgotPassword, BiometricLock, Worklist, PatientPicker, Briefing } from '../mobile/Screens1';
import { Consent, Recording } from '../mobile/Screens2';
import { SoapReview, SignSend, Confirm, History, PastNote, Profile, Settings } from '../mobile/Screens3';

type NavFn = (to: string, ctx?: Record<string, unknown>) => void;
type Ctx = Record<string, unknown>;

type ScreenKey = 'splash' | 'login' | 'forgot' | 'biometric' | 'worklist' | 'patient-picker' | 'briefing' | 'consent' | 'record' | 'review' | 'sign' | 'confirm' | 'history' | 'past' | 'profile' | 'settings';

const ROUTES: Record<ScreenKey, React.ComponentType<{ nav: NavFn; ctx: Ctx; android?: boolean }>> = {
  splash: Splash,
  login: Login,
  forgot: ForgotPassword,
  biometric: BiometricLock,
  worklist: Worklist,
  'patient-picker': PatientPicker,
  briefing: Briefing,
  consent: Consent,
  record: Recording,
  review: SoapReview,
  sign: SignSend,
  confirm: Confirm,
  history: History,
  past: PastNote,
  profile: Profile,
  settings: Settings,
};

const JUMPS: { label: string; to: ScreenKey; extra?: Ctx }[] = [
  { label: 'Splash',             to: 'splash' },
  { label: 'Login',              to: 'login' },
  { label: 'Forgot password',    to: 'forgot' },
  { label: 'Biometric lock',     to: 'biometric' },
  { label: 'Worklist',           to: 'worklist' },
  { label: 'Patient',            to: 'briefing',  extra: { patientId: 'maria' } },
  { label: 'Consent',            to: 'consent',   extra: { patientId: 'maria' } },
  { label: 'Recording',         to: 'record',    extra: { patientId: 'maria', stage: 'recording' } },
  { label: 'Processing',        to: 'record',    extra: { patientId: 'maria', stage: 'processing' } },
  { label: 'Recording error',   to: 'record',    extra: { patientId: 'maria', stage: 'error' } },
  { label: 'Note ready',         to: 'record',    extra: { patientId: 'maria', stage: 'complete' } },
  { label: 'SOAP',               to: 'review' },
  { label: 'Sign',               to: 'sign' },
  { label: 'Confirm',            to: 'confirm' },
  { label: 'History',            to: 'history' },
  { label: 'Profile',            to: 'profile' },
  { label: 'Settings',           to: 'settings' },
];

function SyncedApp({ android, route, ctx, nav }: { android: boolean; route: string; ctx: Ctx; nav: NavFn }) {
  const Component = (ROUTES as Record<string, typeof ROUTES[ScreenKey]>)[route] || Worklist;
  return <Component nav={nav} ctx={ctx} android={android} />;
}

export function MobilePage() {
  const [route, setRoute] = useState<string>('worklist');
  const [ctx, setCtx] = useState<Ctx>({ patientId: 'maria' });
  const [theme, setTheme] = useState(() => { try { return localStorage.getItem('fs-theme') || 'light'; } catch { return 'light'; } });
  const [mode, setMode] = useState<'both' | 'ios' | 'android'>('both');

  useEffect(() => { document.body.setAttribute('data-theme', theme); }, [theme]);

  const nav: NavFn = (to, extra) => {
    setRoute(to);
    if (extra) setCtx(c => ({ ...c, ...extra }));
  };

  const jump = (to: string, extra?: Ctx) => nav(to, extra);
  const showIOS = mode !== 'android';
  const showAndroid = mode !== 'ios';
  const stageKey = (ctx.stage as string) || '_';
  const renderKey = route + ':' + stageKey + ':' + ((ctx.patientId as string) || '_');

  const segBtn = (active: boolean, onClick: () => void, label: string) => (
    <button onClick={onClick} style={{
      flex: 1, padding: '6px', borderRadius: 8, border: 'none',
      fontSize: 12, fontFamily: 'inherit',
      background: active ? 'var(--surface)' : 'transparent',
      color: active ? 'var(--fg)' : 'var(--fg-3)',
      boxShadow: active ? 'var(--shadow-1)' : 'none',
      cursor: 'pointer',
    }}>{label}</button>
  );

  return (
    <div style={{ minHeight: '100vh', display: 'flex' }}>
      <aside style={{
        width: 280, padding: 28, flexShrink: 0,
        background: 'var(--surface)', borderRight: '1px solid var(--border)',
        position: 'sticky', top: 0, height: '100vh', overflow: 'auto',
      }}>
        <Link to="/" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, color: 'var(--fg-3)', textDecoration: 'none', marginBottom: 24 }}>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><path d="M19 12H5M11 18l-6-6 6-6"/></svg>
          Back
        </Link>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 28 }}>
          <div style={{ width: 28, height: 28, borderRadius: 9, background: 'var(--brand-900)', color: 'var(--on-brand)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontSize: 16 }}>F</div>
          <div style={{ fontWeight: 600 }}>Mobile App</div>
        </div>

        <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--fg-4)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 10 }}>Show</div>
        <div style={{ display: 'flex', gap: 4, padding: 3, background: 'var(--surface-2)', borderRadius: 10, marginBottom: 24 }}>
          {segBtn(mode === 'both', () => setMode('both'), 'Both')}
          {segBtn(mode === 'ios', () => setMode('ios'), 'iOS')}
          {segBtn(mode === 'android', () => setMode('android'), 'Android')}
        </div>

        <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--fg-4)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 10 }}>Theme</div>
        <div style={{ display: 'flex', gap: 4, padding: 3, background: 'var(--surface-2)', borderRadius: 10, marginBottom: 24 }}>
          {segBtn(theme === 'light', () => { setTheme('light'); try { localStorage.setItem('fs-theme', 'light'); } catch { /* noop */ } }, 'Light')}
          {segBtn(theme === 'dark', () => { setTheme('dark'); try { localStorage.setItem('fs-theme', 'dark'); } catch { /* noop */ } }, 'Dark')}
        </div>

        <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--fg-4)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 10 }}>Jump to screen</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          {JUMPS.map(j => (
            <button key={j.label} onClick={() => jump(j.to, j.extra)} style={{
              textAlign: 'left', padding: '7px 10px', borderRadius: 6, border: 'none',
              background: route === j.to && (!j.extra?.stage || ctx.stage === j.extra.stage) ? 'var(--surface-2)' : 'transparent',
              color: route === j.to ? 'var(--fg)' : 'var(--fg-2)',
              fontFamily: 'inherit', fontSize: 13, cursor: 'pointer',
            }}>{j.label}</button>
          ))}
        </div>

        <div style={{ marginTop: 32, padding: 14, background: 'var(--surface-2)', borderRadius: 10, fontSize: 12, color: 'var(--fg-3)', lineHeight: 1.5 }}>
          Both phones stay in sync. Click anywhere in either frame to navigate the full flow.
        </div>
      </aside>

      <main style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 56, padding: '48px 32px', background: 'var(--bg)', minHeight: '100vh' }}>
        {showIOS && (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16 }}>
            <IOSDevice key={'ios-' + renderKey} dark={theme === 'dark'} width={393} height={852}>
              <div style={{ width: '100%', height: '100%' }}>
                <SyncedApp android={false} route={route} ctx={ctx} nav={nav} />
              </div>
            </IOSDevice>
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--fg-3)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>iOS · iPhone 16</div>
          </div>
        )}
        {showAndroid && (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16 }}>
            <AndroidDevice key={'and-' + renderKey} dark={theme === 'dark'} width={393} height={852}>
              <div style={{ width: '100%', height: '100%' }}>
                <SyncedApp android={true} route={route} ctx={ctx} nav={nav} />
              </div>
            </AndroidDevice>
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--fg-3)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>Android · Pixel 9</div>
          </div>
        )}
      </main>
    </div>
  );
}

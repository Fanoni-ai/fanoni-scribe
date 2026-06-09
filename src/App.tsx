import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes, useParams } from 'react-router-dom';
import { ThemeToggle } from './components/ThemeToggle';
import { WebShell } from './components/WebShell';
import { RequireAuth } from './components/RequireAuth';
import { AuthSplit } from './components/AuthSplit';

const V2AppLazy = lazy(() => import('./v2/V2App'));

import { SplashPage } from './pages/mobile/SplashPage';
import { LandingPage } from './pages/web/LandingPage';
import { LoginPage } from './pages/mobile/LoginPage';
import { SignupPage } from './pages/web/SignupPage';
import { LegalPage } from './pages/web/LegalPage';
import { ForgotPasswordPage } from './pages/web/ForgotPasswordPage';
import { ResetPasswordPage } from './pages/web/ResetPasswordPage';
import { AcceptInvitePage } from './pages/web/AcceptInvitePage';
import { WorklistPage } from './pages/mobile/WorklistPage';
import { BriefingPage } from './pages/mobile/BriefingPage';
import { RecordingPage } from './pages/mobile/RecordingPage';
import { ReviewPage } from './pages/mobile/ReviewPage';
import { ConsentPage } from './pages/mobile/ConsentPage';
import { HistoryPage } from './pages/mobile/HistoryPage';

import { DashboardPage } from './pages/web/DashboardPage';
import { VisitsPage } from './pages/web/VisitsPage';
import { VisitDetailPage } from './pages/web/VisitDetailPage';
import { VisitSetupPage } from './pages/web/VisitSetupPage';
import { PatientsPage } from './pages/web/PatientsPage';
import { PatientDetailPage } from './pages/web/PatientDetailPage';
import { TeamPage } from './pages/web/TeamPage';
import { AdminPage } from './pages/web/AdminPage';
import { AuditLogPage } from './pages/web/AuditLogPage';
import { AnalyticsPage } from './pages/web/AnalyticsPage';

/* Route topology (Phase 1 of shell unification):
 *
 *   Public:
 *     /         splash
 *     /login    login form
 *
 *   Authenticated, inside the responsive WebShell (sidebar + main):
 *     /web                         dashboard
 *     /web/visits                  visit list (desktop view)
 *     /web/visits/:id              visit detail / review
 *     /web/visits/:id/consent      patient consent screen
 *     /web/visits/:id/record       recording screen (mic + live preview)
 *     /web/visits/:id/review       review + sign (same page as detail)
 *     /web/patients                patient list
 *     /web/patients/:id            patient detail (with "Start visit" CTA)
 *     /web/patients/:id/start      briefing → creates visit → redirects to /web/visits/:id/consent
 *     /web/team, /web/analytics, /web/admin, /web/audit, /web/history
 *
 *   Legacy mobile-only routes (preserved for any bookmarked PWA URLs;
 *   redirect into the unified /web/* shell). The user no longer "falls out"
 *   of the desktop chrome into a mobile shell.
 *     /worklist                 → /web
 *     /history                  → /web/history
 *     /patient/:patientId       → /web/patients/:patientId/start
 *     /visit/:id/consent        → /web/visits/:id/consent
 *     /visit/:id/record         → /web/visits/:id/record
 *     /visit/:id/review         → /web/visits/:id/review
 */

export function App() {
  return (
    <>
      <ThemeToggle />
      <Routes>
        {/* Public */}
        <Route path="/" element={<HomeGate />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/signup" element={<SignupPage />} />
        <Route path="/forgot-password" element={<AuthSplit><ForgotPasswordPage /></AuthSplit>} />
        <Route path="/reset-password"  element={<AuthSplit><ResetPasswordPage /></AuthSplit>} />
        <Route path="/accept-invite"   element={<AuthSplit><AcceptInvitePage /></AuthSplit>} />
        <Route path="/baa"     element={<LegalPage doc="baa" />} />
        <Route path="/privacy" element={<LegalPage doc="privacy" />} />

        {/* V2 design — the design pack's screens verbatim, running natively
          * (mock data; API wiring lands per-screen). Lazy so the main bundle
          * doesn't carry the prototype modules. */}
        <Route path="/v2" element={
          <Suspense fallback={null}>
            <V2AppLazy />
          </Suspense>
        } />

        {/* Web portal — single responsive shell that adapts at <1024px. */}
        <Route path="/web" element={<RequireAuth><WebShell /></RequireAuth>}>
          <Route index                          element={<DashboardPage />} />
          <Route path="visits"                  element={<VisitsPage />} />
          <Route path="visits/:id"              element={<VisitDetailPage />} />
          <Route path="visits/:id/setup"        element={<VisitSetupPage />} />
          <Route path="visits/:id/consent"      element={<ConsentPage />} />
          <Route path="visits/:id/record"       element={<RecordingPage />} />
          <Route path="visits/:id/review"       element={<ReviewPage />} />
          <Route path="patients"                element={<PatientsPage />} />
          <Route path="patients/:id"            element={<PatientDetailPage />} />
          <Route path="patients/:patientId/start" element={<BriefingPage />} />
          <Route path="team"                    element={<TeamPage />} />
          <Route path="analytics"               element={<AnalyticsPage />} />
          <Route path="admin"                   element={<AdminPage />} />
          <Route path="audit"                   element={<AuditLogPage />} />
          <Route path="history"                 element={<HistoryPage />} />
          <Route path="today"                   element={<WorklistPage />} />
        </Route>

        {/* Legacy redirects — anything from the old mobile-only route tree
         * lands at its /web equivalent so refresh/back/bookmarks keep working. */}
        <Route path="/worklist"                  element={<Navigate to="/web/today" replace />} />
        <Route path="/history"                   element={<Navigate to="/web/history" replace />} />
        <Route path="/profile"                   element={<Navigate to="/web" replace />} />
        <Route path="/settings"                  element={<Navigate to="/web/admin" replace />} />
        <Route path="/patient/:patientId"        element={<LegacyToStart />} />
        <Route path="/visit/:id/consent"         element={<LegacyVisit kind="consent" />} />
        <Route path="/visit/:id/record"          element={<LegacyVisit kind="record" />} />
        <Route path="/visit/:id/review"          element={<LegacyVisit kind="review" />} />
        <Route path="/visit/:patientId/briefing" element={<LegacyToStart />} />
        <Route path="/visit/new"                 element={<Navigate to="/web/patients" replace />} />
        <Route path="/visit/:id/sign"            element={<LegacyVisit kind="review" />} />

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  );
}

/* Redirect a legacy /patient/:patientId → /web/patients/:patientId/start. */
function LegacyToStart() {
  const { patientId } = useParams<{ patientId: string }>();
  if (!patientId) return <Navigate to="/web/patients" replace />;
  return <Navigate to={`/web/patients/${patientId}/start`} replace />;
}

/* Redirect a legacy /visit/:id/<kind> → /web/visits/:id/<kind>. */
function LegacyVisit({ kind }: { kind: 'consent' | 'record' | 'review' }) {
  const { id } = useParams<{ id: string }>();
  if (!id) return <Navigate to="/web/visits" replace />;
  return <Navigate to={`/web/visits/${id}/${kind}`} replace />;
}

/* `/` — V2 marketing landing on desktop; the PWA splash (install prompt,
 * mobile-first hero) on narrow viewports. Width check happens once at
 * render; a resize across the boundary just needs a reload, which is the
 * same trade-off the rest of the responsive shell makes. */
function HomeGate() {
  const isDesktop = typeof window !== 'undefined'
    && window.matchMedia('(min-width: 768px)').matches;
  return isDesktop ? <LandingPage /> : <SplashPage />;
}

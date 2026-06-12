import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes, useParams } from 'react-router-dom';
import { ThemeToggle } from './components/ThemeToggle';
import { WebShell } from './components/WebShell';
import { RequireAuth } from './components/RequireAuth';

const V2AppLazy = lazy(() => import('./v2/V2App'));

import { LegalPage } from './pages/web/LegalPage';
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

/* Route topology — V2 (the Figma design) IS the product:
 *
 *   V2 catch-all (src/v2/V2App.tsx, lazy):
 *     /                    landing (signed out) / redirect to dashboard
 *     /signin /signup /forgot-password /reset-password /accept-invite
 *     /dashboard /visits /visits/:id /patients /patients/:id
 *     /team /analytics /settings /templates /templates/:id /community
 *     /forms /audit /billing /profile
 *
 *   Static docs:  /baa /privacy
 *
 *   /web/* — the RETIRED shell. No UI links here anymore; it stays
 *   mounted ONLY as scaffolding for the e2e specs that still drive the
 *   old flows (multi-party consent, dictate/upload modes) until those
 *   specs migrate to V2 (Phase 5 of DESIGN_V2_PRODUCTION_REVIEW.md
 *   deletes the subtree + src/pages entirely).
 *
 *   Everything else legacy (/login, /worklist, /history, /today,
 *   /patient/:id, /visit/:id/*) 30x-redirects into V2 paths.
 */

export function App() {
  return (
    <>
      <ThemeToggle />
      <Routes>
        {/* Static legal docs */}
        <Route path="/baa"     element={<LegalPage doc="baa" />} />
        <Route path="/privacy" element={<LegalPage doc="privacy" />} />

        {/* Retired shell — e2e scaffolding only (see header comment). */}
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

        {/* Legacy entry points → V2 equivalents */}
        <Route path="/login"                     element={<Navigate to="/signin" replace />} />
        <Route path="/v2"                        element={<Navigate to="/" replace />} />
        <Route path="/v2/*"                      element={<Navigate to="/" replace />} />
        <Route path="/worklist"                  element={<Navigate to="/dashboard" replace />} />
        <Route path="/history"                   element={<Navigate to="/visits" replace />} />
        <Route path="/today"                     element={<Navigate to="/dashboard" replace />} />
        <Route path="/patient/:patientId"        element={<LegacyPatient />} />
        <Route path="/visit/new"                 element={<Navigate to="/patients" replace />} />
        <Route path="/visit/:id/consent"         element={<LegacyVisit />} />
        <Route path="/visit/:id/record"          element={<LegacyVisit />} />
        <Route path="/visit/:id/review"          element={<LegacyVisit />} />
        <Route path="/visit/:id/sign"            element={<LegacyVisit />} />
        <Route path="/visit/:patientId/briefing" element={<LegacyPatient />} />

        {/* V2 — the Figma design, every other path. */}
        <Route path="*" element={
          <Suspense fallback={null}>
            <V2AppLazy />
          </Suspense>
        } />
      </Routes>
    </>
  );
}

/* Legacy /patient/:patientId → the V2 patient detail. */
function LegacyPatient() {
  const { patientId } = useParams<{ patientId: string }>();
  if (!patientId) return <Navigate to="/patients" replace />;
  return <Navigate to={`/patients/${patientId}`} replace />;
}

/* Legacy /visit/:id/<anything> → the V2 visit detail (record/consent run
 * inside the V2 flow overlay now). */
function LegacyVisit() {
  const { id } = useParams<{ id: string }>();
  if (!id) return <Navigate to="/visits" replace />;
  return <Navigate to={`/visits/${id}`} replace />;
}

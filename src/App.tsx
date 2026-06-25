import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes, useParams } from 'react-router-dom';

const V2AppLazy = lazy(() => import('./v2/V2App'));
const PublicFormPageLazy = lazy(() => import('./pages/public/PublicFormPage'));

/* Route topology — the Figma design (src/v2) IS the product. Every path
 * renders V2; the old shell is gone (deleted 2026-06-12, see
 * docs/DESIGN_V2_PRODUCTION_REVIEW.md Phase 5). What remains here is
 * the legacy-URL redirect table so old bookmarks and PWA deep links
 * keep working.
 *
 *   V2 paths: / /signin /signup /forgot-password /reset-password
 *   /accept-invite /baa /privacy /dashboard /visits /visits/:id
 *   /patients /patients/:id /team /analytics /settings /templates
 *   /templates/:id /community /forms /audit /billing /profile
 */

export function App() {
  return (
    <Routes>
      {/* Legacy entry points → V2 equivalents */}
      <Route path="/login"                     element={<Navigate to="/signin" replace />} />
      <Route path="/v2"                        element={<Navigate to="/" replace />} />
      <Route path="/v2/*"                      element={<Navigate to="/" replace />} />
      <Route path="/worklist"                  element={<Navigate to="/dashboard" replace />} />
      <Route path="/history"                   element={<Navigate to="/visits" replace />} />
      <Route path="/today"                     element={<Navigate to="/dashboard" replace />} />
      <Route path="/web"                       element={<Navigate to="/dashboard" replace />} />
      <Route path="/web/*"                     element={<LegacyWeb />} />
      <Route path="/patient/:patientId"        element={<LegacyPatient />} />
      <Route path="/visit/new"                 element={<Navigate to="/patients" replace />} />
      <Route path="/visit/:id/consent"         element={<LegacyVisit />} />
      <Route path="/visit/:id/record"          element={<LegacyVisit />} />
      <Route path="/visit/:id/review"          element={<LegacyVisit />} />
      <Route path="/visit/:id/sign"            element={<LegacyVisit />} />
      <Route path="/visit/:patientId/briefing" element={<LegacyPatient />} />

      {/* #155 — public, unauthenticated patient form (token in querystring).
       * Mounted BEFORE the V2 catch-all so it never renders the workspace
       * shell or the auth provider. */}
      <Route path="/p/forms" element={
        <Suspense fallback={null}>
          <PublicFormPageLazy />
        </Suspense>
      } />

      {/* V2 — the Figma design, every other path. */}
      <Route path="*" element={
        <Suspense fallback={null}>
          <V2AppLazy />
        </Suspense>
      } />
    </Routes>
  );
}

/* Old /web/<section>[/:id] paths map 1:1 onto the V2 paths. */
function LegacyWeb() {
  const splat = useParams()['*'] ?? '';
  const [section, id] = splat.split('/');
  const map: Record<string, string> = {
    visits: '/visits', patients: '/patients', team: '/team',
    analytics: '/analytics', admin: '/settings', audit: '/audit',
    history: '/visits', today: '/dashboard',
  };
  const base = map[section] ?? '/dashboard';
  const to = id && (section === 'visits' || section === 'patients') ? `${base}/${id}` : base;
  return <Navigate to={to} replace />;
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

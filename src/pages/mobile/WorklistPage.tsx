import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { Wordmark } from '../../components/Brand';
import { useAuth } from '../../lib/auth-context';
import { patients as patientsApi, visits as visitsApi, type ApiVisit } from '../../lib/api';
import { useFetch } from '../../lib/use-fetch';
import { fmtTimeAgo } from '../../lib/format';
import { Loading, ErrorView, Empty } from '../../components/AsyncState';
import { StatusBadge } from '../../components/StatusBadge';

function labelFor(status: ApiVisit['status']): string {
  switch (status) {
    case 'in-progress': return 'In progress';
    case 'processing':  return 'Processing';
    case 'draft':       return 'Draft';
    case 'signed':      return 'Signed';
    case 'error':       return 'Error';
    case 'cancelled':   return 'Cancelled';
    default:            return status;
  }
}

export function WorklistPage() {
  const navigate = useNavigate();
  const { user, signOut } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);

  // On desktop, the dashboard at /web is the proper home — show the rich KPI
  // dashboard instead of this mobile-shaped worklist. Mobile keeps the
  // worklist; the threshold matches the responsive sidebar collapse.
  const isDesktop = typeof window !== 'undefined' &&
    window.matchMedia('(min-width: 1024px)').matches;
  if (isDesktop) return <Navigate to="/web" replace />;

  async function onSignOut() {
    if (!confirm('Sign out of Fanoni Scribe?')) return;
    setMenuOpen(false);
    await signOut();
  }

  const patientsQ = useFetch('worklist:patients', () => patientsApi.list().then((r) => r.patients));
  // We also surface in-progress visits in the "needs review" banner so the
  // user can resume them — not just signed-pending drafts.
  const visitsQ   = useFetch('worklist:unsigned', () =>
    Promise.all([
      visitsApi.list({ status: 'draft' }).then((r) => r.visits),
      visitsApi.list({ status: 'in-progress' }).then((r) => r.visits),
      visitsApi.list({ status: 'processing' }).then((r) => r.visits),
    ]).then(([a, b, c]) => [...a, ...b, ...c])
  );

  const today = new Date().toLocaleDateString(undefined, {
    weekday: 'long', month: 'short', day: 'numeric',
  });

  const loading = patientsQ.loading || visitsQ.loading;
  const error   = patientsQ.error || visitsQ.error;

  return (
    <div className="mobile-shell">
      <header className="mobile-header">
        <Link to="/web" className="t-small" title="Open desktop dashboard">
          <Wordmark size={18} />
        </Link>
        <button
          aria-label="Account menu"
          aria-expanded={menuOpen}
          className="worklist__avatar"
          onClick={() => setMenuOpen((v) => !v)}
          title="Account menu"
        >
          {user?.name.split(' ').slice(-1)[0]?.[0] ?? '?'}
        </button>
        {menuOpen && (
          <>
            {/* Click-away catcher */}
            <div
              className="worklist__menu-scrim"
              onClick={() => setMenuOpen(false)}
              aria-hidden
            />
            <nav className="worklist__menu" role="menu" aria-label="Account">
              <div className="worklist__menu-id">
                <div className="t-small" style={{ fontWeight: 500 }}>{user?.name}</div>
                <div className="t-micro text-3">{user?.email}</div>
              </div>
              <Link to="/web"     role="menuitem" onClick={() => setMenuOpen(false)}>Open desktop dashboard →</Link>
              <Link to="/web/history" role="menuitem" onClick={() => setMenuOpen(false)}>History · all visits</Link>
              <button role="menuitem" onClick={onSignOut} className="worklist__menu-danger">Sign out</button>
            </nav>
          </>
        )}
      </header>

      <section className="mobile-content">
        <div style={{ marginBottom: 'var(--s-5)' }}>
          <div className="t-micro text-3">{user?.name ?? 'Today'}</div>
          <h1 className="t-h1" style={{ margin: 'var(--s-1) 0 0' }}>{today}</h1>
          <p className="t-small text-3" style={{ marginTop: 'var(--s-1)' }}>
            {(patientsQ.data?.length ?? 0)} {patientsQ.data?.length === 1 ? 'patient' : 'patients'} on file
            {visitsQ.data && visitsQ.data.length > 0 ? ` · ${visitsQ.data.length} unsigned` : ''}
          </p>
        </div>

        {visitsQ.data && visitsQ.data.length > 0 && (() => {
          // If there's exactly one unsigned visit, jump straight to its
          // resume point. Otherwise go to /history for the user to choose.
          const list = visitsQ.data;
          const isSingle = list.length === 1;
          const v = list[0];
          const resumeHref =
            v.status === 'in-progress' ? (v.hasAudio ? `/web/visits/${v.id}/record` : `/web/visits/${v.id}/consent`) :
            `/web/visits/${v.id}`;
          return (
            <div className="worklist__draft-banner">
              <div>
                <StatusBadge kind="draft">{isSingle ? labelFor(v.status) : 'Drafts'}</StatusBadge>
                <div className="worklist__draft-banner__text" style={{ marginTop: 4 }}>
                  {isSingle
                    ? <>{v.patientName} · {v.chiefComplaint || 'no chief complaint'}</>
                    : <>{list.length} unsigned notes waiting.</>}
                </div>
              </div>
              <button
                className="btn btn--ghost"
                style={{ height: 36, padding: '0 var(--s-3)' }}
                onClick={() => navigate(isSingle ? resumeHref : '/web/history')}
              >
                {isSingle ? 'Resume' : 'Review'}
              </button>
            </div>
          );
        })()}

        <div className="worklist__section-label">Patients</div>

        {loading ? <Loading what="Loading…" /> :
         error ? <ErrorView error={error} onRetry={() => { patientsQ.refetch(); visitsQ.refetch(); }} /> :
         (patientsQ.data ?? []).length === 0 ? (
           <Empty
             title="No patients yet."
             hint={<>Create one via the web portal at <code className="t-mono t-small">/web/patients</code>.</>}
           />
         ) : (
           (patientsQ.data ?? []).map((p) => (
             <button
               key={p.id}
               className="patient-card"
               onClick={() => navigate(`/web/patients/${p.id}/start`)}
             >
               <span className="patient-card__avatar">
                 {p.name.split(' ').slice(0, 2).map((n) => n[0]).join('')}
               </span>
               <span className="patient-card__body">
                 <span className="patient-card__name">{p.name}</span>
                 <span className="patient-card__meta">
                   {p.age ?? '—'}{p.sex ?? ''} · {p.mrn}
                 </span>
               </span>
               <span className="patient-card__time">
                 {p.lastVisitAt ? fmtTimeAgo(p.lastVisitAt) : ''}
               </span>
             </button>
           ))
         )}
      </section>

      <footer className="mobile-footer">
        <button
          className="btn btn--primary btn--block"
          onClick={() => navigate('/web/patients')}
        >
          + New visit
        </button>
      </footer>
    </div>
  );
}

/* Compare visit to previous — Tier 4 gap #04.
 *
 * Opens from VisitDetailPage's "Compare ↔" action. Loads the current
 * visit + the most recent prior SIGNED visit for the same patient, then
 * renders the two SOAP notes side-by-side with simple "now" vs "prev"
 * pickers at the top. The richer diff design (per-section accordions
 * with added/removed line-level highlights + diff-stat tiles) needs a
 * proper text-diff engine — out of scope for v1, follow-up tracked in
 * UI_UX_GUIDE.md. Side-by-side is enough to be useful today.
 *
 * URL: /web/visits/:id/compare
 */
import { useMemo } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { visits as visitsApi, type ApiVisit } from '../../lib/api';
import { useFetch } from '../../lib/use-fetch';
import { Topbar } from '../../components/WebShell';
import { Loading, ErrorView, Empty } from '../../components/AsyncState';
import { fmtDate, fmtDuration } from '../../lib/format';

export function CompareVisitsPage() {
  const { id } = useParams<{ id: string }>();
  if (!id) return <Empty title="Bad URL — missing visit id." />;
  return <Compare visitId={id} />;
}

function Compare({ visitId }: { visitId: string }) {
  const navigate = useNavigate();
  const current = useFetch(
    `visit:${visitId}`,
    () => visitsApi.get(visitId),
    [visitId],
  );

  // The previous-signed-visit query depends on the current visit, so it's
  // chained: fetch the full visit list for this patient (sorted desc),
  // then pick the first signed visit older than the current.
  const patientId = current.data?.patientId ?? '';
  const allForPatient = useFetch(
    `visits:patient:${patientId}`,
    () => patientId
      ? visitsApi.list({ patientId }).then((r) => r.visits)
      : Promise.resolve([] as ApiVisit[]),
    [patientId],
  );

  const previousSigned = useMemo(() => {
    if (!current.data || !allForPatient.data) return null;
    const curStarted = new Date(current.data.startedAt).getTime();
    // Most recent signed visit BEFORE the current one
    return allForPatient.data
      .filter((v) => v.id !== current.data!.id)
      .filter((v) => v.status === 'signed')
      .filter((v) => new Date(v.startedAt).getTime() < curStarted)
      .sort((a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime())[0]
      ?? null;
  }, [current.data, allForPatient.data]);

  if (current.loading) return <><Topbar crumb="VISITS" title="Compare" /><div className="page"><Loading what="Loading visit…" /></div></>;
  if (current.error)   return <><Topbar crumb="VISITS" title="Error"   /><div className="page"><ErrorView error={current.error} onRetry={current.refetch} /></div></>;
  if (!current.data)   return <Empty title="Visit not found." />;

  const cur = current.data;

  if (allForPatient.loading) return <Loading what="Loading prior visits…" />;
  if (!previousSigned) {
    return (
      <>
        <Topbar
          hideSearch
          crumb={<><Link to="/web/visits" style={{ color: 'inherit' }}>VISITS</Link> · COMPARE</>}
          title={`Compare — ${cur.patientName}`}
        />
        <div className="page">
          <Empty
            title="No prior signed visit to compare against."
            hint={`This is the first signed visit for ${cur.patientName}. Once another visit is signed, you'll be able to compare it side-by-side here.`}
          />
        </div>
      </>
    );
  }

  return (
    <>
      <Topbar
        hideSearch
        crumb={<><Link to={`/web/visits/${cur.id}`} style={{ color: 'inherit' }}>VISIT</Link> · COMPARE TO PREVIOUS</>}
        title={`${cur.patientName} — visit comparison`}
        action={<button className="btn btn-sm" onClick={() => navigate(`/web/visits/${cur.id}`)}>Back to visit</button>}
      />
      <div className="page">
        {/* Picker — design pack calls these "now" vs "prev" cards */}
        <div className="compare-picker">
          <PickerRow tone="now" visit={cur} />
          <PickerRow tone="prev" visit={previousSigned} />
        </div>

        {/* Side-by-side SOAP */}
        <div className="compare-grid">
          <CompareSection label="Chief complaint"
            curr={cur.chiefComplaint ?? cur.soap?.chiefComplaint ?? '—'}
            prev={previousSigned.chiefComplaint ?? previousSigned.soap?.chiefComplaint ?? '—'}
          />
          <CompareSection label="History of present illness"
            curr={cur.soap?.hpi ?? '—'}
            prev={previousSigned.soap?.hpi ?? '—'}
          />
          <CompareList label="Assessment"
            curr={cur.soap?.assessment ?? []}
            prev={previousSigned.soap?.assessment ?? []}
          />
          <CompareList label="Plan"
            curr={cur.soap?.plan ?? []}
            prev={previousSigned.soap?.plan ?? []}
          />
          <CompareIcd label="ICD-10 codes"
            curr={cur.soap?.icd10 ?? []}
            prev={previousSigned.soap?.icd10 ?? []}
          />
        </div>
      </div>
    </>
  );
}

function PickerRow({ tone, visit }: { tone: 'now' | 'prev'; visit: ApiVisit }) {
  const d = new Date(visit.startedAt);
  return (
    <div className="compare-picker__row">
      <span className={`compare-picker__chip compare-picker__chip--${tone}`}>{tone === 'now' ? 'NOW' : 'PREV'}</span>
      <div className="compare-picker__meta">
        <div className="compare-picker__when">
          {d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}
          {' · '}
          {d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}
        </div>
        <div className="compare-picker__why">
          {visit.chiefComplaint ?? visit.soap?.chiefComplaint ?? '—'}
          {visit.durationSec ? <> · <span className="t-mono">{fmtDuration(visit.durationSec)}</span></> : null}
          {visit.signedAt && <> · signed {fmtDate(visit.signedAt)}</>}
        </div>
      </div>
      <span className={`wchip ${visit.status}`}>{capitalize(visit.status)}</span>
    </div>
  );
}

function CompareSection({ label, curr, prev }: { label: string; curr: string; prev: string }) {
  const changed = curr.trim() !== prev.trim();
  return (
    <div className="compare-section">
      <div className="compare-section__head">
        <h3>{label}</h3>
        {changed && <span className="compare-section__badge">changed</span>}
      </div>
      <div className="compare-section__cols">
        <div className="compare-section__col compare-section__col--prev">
          <div className="compare-section__col-label">PREVIOUS</div>
          <p className="compare-section__body">{prev}</p>
        </div>
        <div className="compare-section__col compare-section__col--curr">
          <div className="compare-section__col-label">CURRENT</div>
          <p className="compare-section__body">{curr}</p>
        </div>
      </div>
    </div>
  );
}

function CompareList({ label, curr, prev }: { label: string; curr: string[]; prev: string[] }) {
  const added   = curr.filter((x) => !prev.includes(x));
  const removed = prev.filter((x) => !curr.includes(x));
  const kept    = curr.filter((x) => prev.includes(x));
  return (
    <div className="compare-section">
      <div className="compare-section__head">
        <h3>{label}</h3>
        <span className="compare-section__counts">
          {added.length > 0   && <span style={{ color: 'var(--success)' }}>+{added.length}</span>}
          {removed.length > 0 && <span style={{ color: 'var(--danger)', marginLeft: 8 }}>−{removed.length}</span>}
          {added.length === 0 && removed.length === 0 && <span style={{ color: 'var(--fg-3)' }}>no change</span>}
        </span>
      </div>
      <div className="compare-section__cols">
        <div className="compare-section__col compare-section__col--prev">
          <div className="compare-section__col-label">PREVIOUS</div>
          {prev.length === 0 ? <p className="compare-section__empty">—</p> : (
            <ul className="compare-list">
              {prev.map((x, i) => (
                <li key={`prev:${i}`} className={curr.includes(x) ? '' : 'compare-list__removed'}>{x}</li>
              ))}
            </ul>
          )}
        </div>
        <div className="compare-section__col compare-section__col--curr">
          <div className="compare-section__col-label">CURRENT</div>
          {curr.length === 0 ? <p className="compare-section__empty">—</p> : (
            <ul className="compare-list">
              {curr.map((x, i) => (
                <li key={`curr:${i}`} className={prev.includes(x) ? '' : 'compare-list__added'}>{x}</li>
              ))}
            </ul>
          )}
        </div>
      </div>
      {(added.length > 0 || removed.length > 0 || kept.length > 0) && (
        <div className="compare-section__summary">
          {added.length > 0 && (
            <div><strong style={{ color: 'var(--success)' }}>New:</strong> {added.join(' · ')}</div>
          )}
          {removed.length > 0 && (
            <div><strong style={{ color: 'var(--danger)' }}>Resolved/removed:</strong> {removed.join(' · ')}</div>
          )}
        </div>
      )}
    </div>
  );
}

function CompareIcd({ label, curr, prev }: {
  label: string;
  curr: { code: string; display: string }[];
  prev: { code: string; display: string }[];
}) {
  const currCodes = new Set(curr.map((c) => c.code));
  const prevCodes = new Set(prev.map((c) => c.code));
  return (
    <div className="compare-section">
      <div className="compare-section__head">
        <h3>{label}</h3>
      </div>
      <div className="compare-section__cols">
        <div className="compare-section__col compare-section__col--prev">
          <div className="compare-section__col-label">PREVIOUS</div>
          {prev.length === 0 ? <p className="compare-section__empty">—</p> : (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {prev.map((c) => (
                <span key={c.code} className={`icd-pill${!currCodes.has(c.code) ? ' compare-list__removed' : ''}`}>
                  <code>{c.code}</code> {c.display}
                </span>
              ))}
            </div>
          )}
        </div>
        <div className="compare-section__col compare-section__col--curr">
          <div className="compare-section__col-label">CURRENT</div>
          {curr.length === 0 ? <p className="compare-section__empty">—</p> : (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {curr.map((c) => (
                <span key={c.code} className={`icd-pill${!prevCodes.has(c.code) ? ' compare-list__added' : ''}`}>
                  <code>{c.code}</code> {c.display}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

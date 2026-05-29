/* Visit Detail — the hero of the web portal.
 * Ported from the design pack's web/screens-2.jsx VisitDetail.
 *
 * Patient banner with vertical-divided info columns.
 * Audio scrubber with waveform bars.
 * Two-pane: speaker-labeled transcript (left) ↔ SOAP note (right).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import {
  visits as visitsApi,
  clinical as clinicalApi,
  ApiError,
  getAccessToken,
  type ApiVisit,
  type ApiSafetyAlert,
  type ApiVisitClinicalBundle,
} from '../../lib/api';
import { useFetch } from '../../lib/use-fetch';
import { Topbar } from '../../components/WebShell';
import { Icon } from '../../components/Icon';
import { CitationBadge } from '../../components/CitationBadge';
import { Loading, ErrorView, Empty } from '../../components/AsyncState';
import { fmtDateTime, fmtDuration } from '../../lib/format';
import { AmendModal } from '../../components/AmendModal';
import { AmendHistoryDrawer } from '../../components/AmendHistoryDrawer';

const WAVE_BARS = 80;

export function VisitDetailPage() {
  const { id } = useParams<{ id: string }>();
  if (!id) return <Empty title="Bad URL — missing visit id." />;
  return <VisitDetail id={id} />;
}

function VisitDetail({ id }: { id: string }) {
  const navigate = useNavigate();
  const { data: visit, error, loading, refetch } = useFetch(`visit:${id}`, () => visitsApi.get(id), [id]);
  const [signing, setSigning] = useState(false);
  const [amendOpen, setAmendOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [signError, setSignError] = useState<string | null>(null);
  const [signErrorAlerts, setSignErrorAlerts] = useState<ApiSafetyAlert[]>([]);

  async function onSign() {
    if (!visit) return;
    setSigning(true);
    setSignError(null);
    setSignErrorAlerts([]);
    try {
      await visitsApi.sign(visit.id);
      refetch();
    } catch (e) {
      if (e instanceof ApiError) {
        const details = e.details as { alerts?: ApiSafetyAlert[] } | undefined;
        setSignError(e.message);
        setSignErrorAlerts(details?.alerts ?? []);
      } else {
        setSignError((e as Error).message);
      }
    } finally {
      setSigning(false);
    }
  }

  if (loading) return <><Topbar crumb="Visits" title="Loading…" /><div className="page"><Loading /></div></>;
  if (error)   return <><Topbar crumb="Visits" title="Error" /><div className="page"><ErrorView error={error} onRetry={refetch} /></div></>;
  if (!visit)  return <><Topbar crumb="Visits" title="Not found" /><div className="page"><Empty title="Visit not found." /></div></>;

  const isDraft = visit.status === 'draft';
  const isSigned = visit.status === 'signed';
  const safetyAlerts = visit.safetyAlerts ?? [];
  const blockingSafety = safetyAlerts.some((a) => a.kind === 'allergy-conflict' && a.severity === 'critical');

  const action = (
    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
      <span className={`wchip ${visit.status}`}>{capitalize(visit.status)}</span>
      {visit.amendmentCount > 0 && (
        <button
          type="button"
          onClick={() => setHistoryOpen(true)}
          className="btn btn-sm"
          title={`${visit.amendmentCount} amendment${visit.amendmentCount === 1 ? '' : 's'} — view history`}
          style={{ background: 'var(--blue-50, #eef4ff)', color: 'var(--blue-700, #1e3a8a)', border: 'none' }}
          data-testid="amend-count-chip"
        >
          Amended × {visit.amendmentCount}
        </button>
      )}
      {isDraft && (
        <>
          <button className="btn btn-sm" onClick={() => navigate(`/web/visits/${visit.id}/review`)}>
            <Icon.Edit style={{ width: 13, height: 13 }} /> Edit
          </button>
          <button
            className="btn btn-blue btn-sm"
            onClick={onSign}
            disabled={signing || blockingSafety}
            title={blockingSafety ? 'Resolve critical allergy conflicts before signing' : undefined}
          >
            <Icon.Send style={{ width: 14, height: 14 }} />
            {signing ? 'Signing…' : 'Sign & send'}
          </button>
        </>
      )}
      {isSigned && (
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => setAmendOpen(true)}
          title="Edit + re-sign this note (HIPAA addendum)"
          data-testid="open-amend-modal"
        >
          <Icon.Edit style={{ width: 13, height: 13 }} /> Edit &amp; re-sign
        </button>
      )}
    </div>
  );

  return (
    <>
      <Topbar
        hideSearch
        crumb={<>
          <Link to="/web/visits" style={{ color: 'inherit' }}>Visits</Link>
          {' · '}
          {fmtDateTime(visit.startedAt)}
        </>}
        title={visit.patientName}
        action={action}
      />

      <div className="page" style={{ paddingTop: 20 }}>
        {/* Patient banner */}
        <div style={{
          display: 'flex', alignItems: 'center', gap: 16,
          padding: '16px 20px', background: 'var(--surface)',
          border: '1px solid var(--border)', borderRadius: 14,
        }}>
          <Link to={`/web/patients/${visit.patientId}`} className="wavatar" style={{ width: 44, height: 44, fontSize: 14, textDecoration: 'none' }}>
            {initials(visit.patientName)}
          </Link>
          <Link to={`/web/patients/${visit.patientId}`} style={{ flex: 1, color: 'inherit', textDecoration: 'none' }}>
            <div style={{ fontSize: 16, fontWeight: 600 }}>{visit.patientName}</div>
            <div style={{ fontSize: 12, color: 'var(--fg-3)' }}>
              {patientLine(visit)}
            </div>
          </Link>
          <Banner
            label="Allergies"
            value={visit.patientAllergies.length === 0 ? 'NKDA' : visit.patientAllergies.join(', ')}
            tone={visit.patientAllergies.length > 0 ? 'warn' : undefined}
          />
          <Banner
            label="Conditions"
            value={visit.patientProblems.length === 0 ? '—' : visit.patientProblems.join(', ')}
          />
          <Banner label="Provider"   value={visit.providerName} />
          <Banner label="Duration"   value={visit.durationSec ? fmtDuration(visit.durationSec) : '—'} mono />
        </div>

        <SafetyAlertsPanel alerts={safetyAlerts} />
        {signError && (
          <SafetyAlertsPanel
            alerts={signErrorAlerts}
            fallbackTitle="Signing blocked"
            fallbackMessage={signError}
          />
        )}

        {/* Audio scrubber */}
        <AudioScrubberRow visit={visit} />

        {/* Two-pane: transcript ↔ SOAP */}
        <Panes visit={visit} />

        {/* Structured-extraction bundle — populated by the 3-step LLM pipeline */}
        <ClinicalBundleSection visitId={visit.id} soap={visit.soap ?? null} />
      </div>

      {isSigned && (
        <div style={{ padding: '0 32px 32px', display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{
            padding: '12px 16px', background: 'var(--success-bg)',
            color: 'var(--success)', borderRadius: 10,
            fontSize: 13, display: 'inline-flex', alignItems: 'center', gap: 8,
          }}>
            <Icon.Check style={{ width: 14, height: 14 }} />
            Signed {visit.signedAt ? fmtDateTime(visit.signedAt) : ''} by {visit.signedByName}.
          </div>
          {visit.amendmentCount > 0 && (
            <div style={{
              padding: '10px 14px', background: 'var(--surface-2, #f4f6fa)',
              color: 'var(--fg-2)', borderRadius: 10,
              fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 8,
            }}>
              <Icon.Edit style={{ width: 12, height: 12 }} />
              Amended {visit.amendmentCount} time{visit.amendmentCount === 1 ? '' : 's'}
              {visit.lastAmendedAt && (
                <> · last by {visit.lastAmendedByName} {fmtDateTime(visit.lastAmendedAt)}</>
              )}
              {' · '}
              <button
                type="button"
                onClick={() => setHistoryOpen(true)}
                style={{ background: 'transparent', border: 0, padding: 0, color: 'var(--blue-600)', cursor: 'pointer', fontSize: 12 }}
              >View history</button>
            </div>
          )}
        </div>
      )}

      {amendOpen && (
        <AmendModal
          visit={visit}
          onClose={() => setAmendOpen(false)}
          onAmended={() => { refetch(); }}
        />
      )}
      {historyOpen && (
        <AmendHistoryDrawer
          visitId={visit.id}
          onClose={() => setHistoryOpen(false)}
        />
      )}
    </>
  );
}

function SafetyAlertsPanel({
  alerts,
  fallbackTitle,
  fallbackMessage,
}: {
  alerts: ApiSafetyAlert[];
  fallbackTitle?: string;
  fallbackMessage?: string;
}) {
  if (alerts.length === 0 && !fallbackMessage) return null;
  const highest = alerts.some((a) => a.severity === 'critical')
    ? 'critical'
    : alerts.some((a) => a.severity === 'warning') ? 'warning' : 'info';
  const tone = highest === 'critical'
    ? { bg: 'var(--danger-bg)', fg: 'var(--danger)', border: 'rgba(198,54,44,0.28)' }
    : highest === 'warning'
      ? { bg: 'var(--warning-bg)', fg: 'var(--warning)', border: 'rgba(179,106,26,0.28)' }
      : { bg: 'var(--surface-2)', fg: 'var(--fg-2)', border: 'var(--border)' };

  return (
    <div
      role={highest === 'critical' ? 'alert' : 'status'}
      style={{
        marginTop: 14,
        padding: '14px 16px',
        borderRadius: 12,
        background: tone.bg,
        color: tone.fg,
        border: `1px solid ${tone.border}`,
        display: 'grid',
        gap: 10,
      }}
    >
      {fallbackMessage && alerts.length === 0 && (
        <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
          <Icon.Shield style={{ width: 16, height: 16, marginTop: 1, flexShrink: 0 }} />
          <div>
            <div style={{ fontSize: 13, fontWeight: 700 }}>{fallbackTitle ?? 'Safety check'}</div>
            <div style={{ fontSize: 13, lineHeight: 1.45, marginTop: 2 }}>{fallbackMessage}</div>
          </div>
        </div>
      )}
      {alerts.map((alert) => (
        <div key={`${alert.kind}-${alert.code}-${alert.message}`} style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
          <Icon.Shield style={{ width: 16, height: 16, marginTop: 1, flexShrink: 0 }} />
          <div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'baseline', flexWrap: 'wrap' }}>
              <span style={{ fontSize: 13, fontWeight: 700 }}>{alert.title}</span>
              <span className="t-mono" style={{ fontSize: 10, textTransform: 'uppercase', opacity: 0.78 }}>
                {alert.severity}
              </span>
            </div>
            <div style={{ fontSize: 13, lineHeight: 1.45, marginTop: 2 }}>{alert.message}</div>
            {alert.evidence && alert.evidence.length > 0 && (
              <div style={{ fontSize: 12, lineHeight: 1.45, marginTop: 4, opacity: 0.82, whiteSpace: 'pre-line' }}>
                Evidence: {alert.evidence}
              </div>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

/* Structured-extraction bundle.
 *
 * Sources from /api/visits/:id/clinical — the FHIR-shaped rows the 3-step
 * LLM pipeline wrote (Conditions / Allergies / Medications / FamilyHistory /
 * Observations / DocumentReferences / QuestionnaireResponse).
 *
 * Renders as a 3-column grid of polished cards. Collapses gracefully when
 * the bundle is empty (e.g. the visit hasn't been transcribed yet).
 */
function ClinicalBundleSection({ visitId, soap }: { visitId: string; soap: import('../../lib/api').ApiSoap | null }) {
  // Build lookup maps from item label → source utterance indices. The Gemini
  // pipeline writes both: (a) DB rows that show up in `bundle` and (b) a
  // separate citation manifest on `soap.citations`. We match by display string
  // so each card item can render its CitationBadge.
  const cit = soap?.citations ?? {};
  const pmhSources       = new Map((cit.pmh           ?? []).map((c) => [norm(c.display),                   c.sources ?? []]));
  const medSources       = new Map((cit.medications   ?? []).map((m) => [norm(m.name),                      m.sources ?? []]));
  const allergySources   = new Map((cit.allergies     ?? []).map((a) => [norm(a.substance),                 a.sources ?? []]));
  const familySources    = new Map((cit.familyHistory ?? []).map((f) => [`${norm(f.relation)}|${norm(f.condition)}`, f.sources ?? []]));
  const vitalSources     = new Map((cit.vitals        ?? []).map((v) => [norm(v.display),                   v.sources ?? []]));
  // For ICD-10 codes we cite the union of the HPI + Assessment sources —
  // those are what the Flash reasoner saw as input. If neither is available,
  // the badge renders as "unverified".
  const icd10Fallback: number[] = Array.from(new Set([
    ...(soap?.hpiSources ?? []),
    ...((soap?.assessmentSources ?? []).flat()),
  ])).sort((a, b) => a - b);

  // Allow the bundle component below to look up sources by item label.
  const lookups = {
    pmh:      (display: string) => pmhSources.get(norm(display)) ?? [],
    med:      (name: string) => medSources.get(norm(name)) ?? [],
    allergy:  (substance: string) => allergySources.get(norm(substance)) ?? [],
    family:   (relation: string, condition: string) => familySources.get(`${norm(relation)}|${norm(condition)}`) ?? [],
    vital:    (display: string) => vitalSources.get(norm(display)) ?? [],
    icd10:    () => icd10Fallback,
  };
  return <ClinicalBundleInner visitId={visitId} lookups={lookups} />;
}

function norm(s: string): string {
  return (s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
}

interface CitationLookups {
  pmh:     (display: string) => number[];
  med:     (name: string) => number[];
  allergy: (substance: string) => number[];
  family:  (relation: string, condition: string) => number[];
  vital:   (display: string) => number[];
  icd10:   () => number[];
}

function ClinicalBundleInner({ visitId, lookups }: { visitId: string; lookups: CitationLookups }) {
  const { data: bundle, loading, error, refetch } = useFetch(
    `visit:${visitId}:clinical`,
    () => clinicalApi.visitBundle(visitId),
    [visitId],
  );

  if (loading) {
    return (
      <div className="wcard" style={{ marginTop: 24 }}>
        <div className="wcard-head"><h3>Structured data</h3></div>
        <div className="wcard-body"><Loading what="Loading clinical bundle…" /></div>
      </div>
    );
  }
  if (error) {
    return (
      <div className="wcard" style={{ marginTop: 24 }}>
        <div className="wcard-head"><h3>Structured data</h3></div>
        <div className="wcard-body"><ErrorView error={error} onRetry={refetch} /></div>
      </div>
    );
  }
  if (!bundle) return null;

  const total =
    bundle.conditions.length +
    bundle.allergies.length +
    bundle.medications.length +
    bundle.familyHistory.length +
    bundle.observations.length;

  if (total === 0) {
    return null; // No structured data yet — keep the page clean
  }

  // ICD-10 suggestions are conditions tagged claude-icd10 / llm-icd10
  const icd10Codes  = bundle.conditions.filter((c) => c.source === 'claude-icd10' || c.code != null);
  const pmh         = bundle.conditions.filter((c) => c.source === 'gemini-extract');
  const vitals      = bundle.observations.filter((o) => o.kind === 'vital-sign');
  const rosFindings = bundle.observations.filter((o) => o.kind === 'ros');
  const examFindings = bundle.observations.filter((o) => o.kind === 'exam');
  const social      = bundle.observations.filter((o) => o.kind === 'social-history');

  const meta = bundle.questionnaireResponse?.meta as Record<string, number> | undefined;

  return (
    <section style={{ marginTop: 32 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 12 }}>
        <h2 style={{ margin: 0, fontSize: 18, fontWeight: 600, letterSpacing: '-0.01em' }}>
          Structured data
        </h2>
        <div className="t-mono" style={{ fontSize: 11, color: 'var(--fg-3)', display: 'flex', gap: 12 }}>
          {bundle.questionnaireResponse && (
            <span>
              {bundle.questionnaireResponse.status === 'completed' ? '✓ ' : ''}
              {bundle.questionnaireResponse.status}
            </span>
          )}
          {meta?.totalMs != null && <span>{Math.round(meta.totalMs / 1000)}s pipeline</span>}
          {meta?.utterances != null && <span>{meta.utterances} utterances</span>}
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 16 }}>
        {/* ICD-10 — the headline card (LLM-suggested codes for the encounter) */}
        {icd10Codes.length > 0 && (
          <div className="wcard" style={{ gridColumn: 'span 2' }}>
            <div className="wcard-head">
              <h3>ICD-10 suggestions</h3>
              <span className="t-mono" style={{ fontSize: 11, color: 'var(--fg-3)' }}>{icd10Codes.length} code{icd10Codes.length === 1 ? '' : 's'}</span>
            </div>
            <div className="wcard-body" style={{ paddingTop: 0, paddingBottom: 0 }}>
              {icd10Codes.map((c, i) => (
                <div key={c.id} style={{ padding: '12px 0', borderTop: i ? '1px solid var(--hairline)' : 'none' }}>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
                    <span className={`icd-pill ${c.confidence === 'medium' ? 'med' : c.confidence === 'low' ? 'low' : ''}`}>
                      <span className="conf-dot" />
                      <code>{c.code}</code>
                      {c.display}
                    </span>
                    {c.confidence && (
                      <span className="t-mono" style={{ fontSize: 10, color: 'var(--fg-3)', textTransform: 'uppercase' }}>
                        {c.confidence} confidence
                      </span>
                    )}
                    <CitationBadge sources={lookups.icd10()} onJump={jumpToUtterance} />
                  </div>
                  {c.rationale && (
                    <div style={{ marginTop: 6, fontSize: 13, lineHeight: 1.5, color: 'var(--fg-2)' }}>
                      {c.rationale}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Vitals */}
        {vitals.length > 0 && (
          <VitalsCard vitals={vitals} sourcesFor={lookups.vital} />
        )}

        {/* Medications mentioned/prescribed in the visit */}
        {bundle.medications.length > 0 && (
          <MedsCard meds={bundle.medications} sourcesFor={lookups.med} />
        )}

        {/* Past medical history surfaced by the extract */}
        {pmh.length > 0 && (
          <ListCard
            title="Past medical history"
            count={pmh.length}
            items={pmh.map((c) => ({
              key: c.id, primary: c.display,
              secondary: c.snomedCt ?? c.onset ?? null,
              sources: lookups.pmh(c.display),
            }))}
          />
        )}

        {/* Allergies */}
        {bundle.allergies.length > 0 && (
          <AllergiesCard allergies={bundle.allergies} sourcesFor={lookups.allergy} />
        )}

        {/* Family history */}
        {bundle.familyHistory.length > 0 && (
          <ListCard
            title="Family history"
            count={bundle.familyHistory.length}
            items={bundle.familyHistory.map((f) => ({
              key: f.id,
              primary: `${capitalize(f.relation)} · ${f.condition}`,
              secondary: f.ageAtOnset ? `Age at onset ${f.ageAtOnset}` : (f.status ?? null),
              sources: lookups.family(f.relation, f.condition),
            }))}
          />
        )}

        {/* Review of systems */}
        {rosFindings.length > 0 && (
          <SystemsCard title="Review of systems" rows={rosFindings} />
        )}

        {/* Physical exam */}
        {examFindings.length > 0 && (
          <SystemsCard title="Physical exam" rows={examFindings} />
        )}

        {/* Social history */}
        {social.length > 0 && (
          <SystemsCard title="Social history" rows={social} />
        )}
      </div>
    </section>
  );
}

function VitalsCard({ vitals, sourcesFor }: { vitals: ApiVisitClinicalBundle['observations']; sourcesFor?: (display: string) => number[] }) {
  return (
    <div className="wcard">
      <div className="wcard-head">
        <h3>Vitals</h3>
        <span className="t-mono" style={{ fontSize: 11, color: 'var(--fg-3)' }}>{vitals.length}</span>
      </div>
      <div className="wcard-body" style={{ paddingTop: 8 }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 14 }}>
          {vitals.map((v) => (
            <div key={v.id}>
              <div className="t-mono" style={{ fontSize: 10, color: 'var(--fg-3)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 2 }}>
                {v.display}
                {sourcesFor && <CitationBadge sources={sourcesFor(v.display)} onJump={jumpToUtterance} />}
              </div>
              <div style={{ fontSize: 20, fontWeight: 600, fontVariantNumeric: 'tabular-nums', letterSpacing: '-0.01em' }}>
                {v.value}
                {v.unit && <span style={{ fontSize: 13, fontWeight: 400, color: 'var(--fg-3)', marginLeft: 4 }}>{v.unit}</span>}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function MedsCard({ meds, sourcesFor }: { meds: ApiVisitClinicalBundle['medications']; sourcesFor?: (name: string) => number[] }) {
  return (
    <div className="wcard">
      <div className="wcard-head">
        <h3>Medications</h3>
        <span className="t-mono" style={{ fontSize: 11, color: 'var(--fg-3)' }}>{meds.length}</span>
      </div>
      <div className="wcard-body" style={{ paddingTop: 0 }}>
        {meds.map((m, i) => (
          <div key={m.id} style={{ padding: '12px 0', borderTop: i ? '1px solid var(--hairline)' : 'none' }}>
            <div style={{ fontWeight: 500, fontSize: 14 }}>
              {m.name}
              {sourcesFor && <CitationBadge sources={sourcesFor(m.name)} onJump={jumpToUtterance} />}
            </div>
            <div style={{ display: 'flex', gap: 12, marginTop: 4, fontSize: 12, color: 'var(--fg-3)' }}>
              {m.dose && <span className="t-mono">{m.dose}</span>}
              {m.route && <span>{m.route}</span>}
              {m.frequency && <span>{m.frequency}</span>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function AllergiesCard({ allergies, sourcesFor }: { allergies: ApiVisitClinicalBundle['allergies']; sourcesFor?: (substance: string) => number[] }) {
  return (
    <div className="wcard">
      <div className="wcard-head">
        <h3>Allergies</h3>
        <span className="t-mono" style={{ fontSize: 11, color: 'var(--fg-3)' }}>{allergies.length}</span>
      </div>
      <div className="wcard-body" style={{ paddingTop: 0 }}>
        {allergies.map((a, i) => (
          <div key={a.id} style={{
            padding: '12px 0',
            borderTop: i ? '1px solid var(--hairline)' : 'none',
            display: 'flex', alignItems: 'center', gap: 10,
          }}>
            <span style={{ width: 8, height: 8, borderRadius: 4, background: 'var(--warning)', flexShrink: 0 }} />
            <span style={{ flex: 1, fontSize: 14, fontWeight: 500 }}>
              {a.substance}
              {sourcesFor && <CitationBadge sources={sourcesFor(a.substance)} onJump={jumpToUtterance} />}
            </span>
            {a.severity && (
              <span className={`wchip ${a.severity === 'severe' ? 'recording' : a.severity === 'moderate' ? 'processing' : ''}`} style={{ height: 20 }}>
                {a.severity}
              </span>
            )}
            {a.reaction && (
              <span style={{ fontSize: 11, color: 'var(--fg-3)' }}>{a.reaction}</span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function ListCard({ title, count, items }: { title: string; count: number; items: { key: string; primary: string; secondary: string | null; sources?: number[] }[] }) {
  return (
    <div className="wcard">
      <div className="wcard-head">
        <h3>{title}</h3>
        <span className="t-mono" style={{ fontSize: 11, color: 'var(--fg-3)' }}>{count}</span>
      </div>
      <div className="wcard-body" style={{ paddingTop: 0 }}>
        {items.map((it, i) => (
          <div key={it.key} style={{ padding: '12px 0', borderTop: i ? '1px solid var(--hairline)' : 'none' }}>
            <div style={{ fontSize: 14 }}>
              {it.primary}
              {it.sources && <CitationBadge sources={it.sources} onJump={jumpToUtterance} />}
            </div>
            {it.secondary && (
              <div style={{ fontSize: 12, color: 'var(--fg-3)', marginTop: 2 }}>{it.secondary}</div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function SystemsCard({ title, rows }: { title: string; rows: ApiVisitClinicalBundle['observations'] }) {
  return (
    <div className="wcard">
      <div className="wcard-head">
        <h3>{title}</h3>
        <span className="t-mono" style={{ fontSize: 11, color: 'var(--fg-3)' }}>{rows.length}</span>
      </div>
      <div className="wcard-body" style={{ paddingTop: 0 }}>
        {rows.map((r, i) => (
          <div key={r.id} style={{ padding: '10px 0', borderTop: i ? '1px solid var(--hairline)' : 'none' }}>
            <div className="t-mono" style={{ fontSize: 10, color: 'var(--fg-3)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
              {r.display}
            </div>
            <div style={{ fontSize: 13, color: 'var(--fg-2)', marginTop: 2, lineHeight: 1.5 }}>
              {r.value}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function Banner({ label, value, mono, tone }: { label: string; value: string; mono?: boolean; tone?: 'warn' }) {
  return (
    <div style={{
      display: 'flex', flexDirection: 'column', gap: 2,
      paddingLeft: 16, borderLeft: '1px solid var(--hairline)',
    }}>
      <div className="t-mono" style={{ fontSize: 10, color: 'var(--fg-3)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>{label}</div>
      <div style={{
        fontSize: 13,
        fontWeight: tone === 'warn' ? 600 : 500,
        color: tone === 'warn' ? 'var(--warning)' : 'var(--fg)',
        fontFamily: mono ? 'var(--font-mono)' : 'inherit',
      }}>{value}</div>
    </div>
  );
}

/* Audio scrubber row — play/pause + waveform bars + time + speed buttons.
 * The waveform is generated deterministically from the visit id so the bars
 * look stable rather than randomly redrawing on every render.
 */
function AudioScrubberRow({ visit }: { visit: ApiVisit }) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [audioObjectUrl, setAudioObjectUrl] = useState<string | null>(null);
  const [hasAudio, setHasAudio] = useState(false);
  const [currentMs, setCurrentMs] = useState(0);
  const [playing, setPlaying] = useState(false);

  const fallbackTotalMs = useMemo(() => {
    const last = visit.transcript?.[visit.transcript.length - 1];
    return last?.endMs ?? (visit.durationSec ? visit.durationSec * 1000 : 0);
  }, [visit.transcript, visit.durationSec]);
  const [durationMs, setDurationMs] = useState(fallbackTotalMs);

  useEffect(() => {
    if (!visit.hasAudio) return;
    let cancelled = false;
    let url: string | null = null;
    (async () => {
      const token = getAccessToken();
      const res = await fetch(visitsApi.audioUrl(visit.id), {
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) { setHasAudio(false); return; }
      const blob = await res.blob();
      if (cancelled) return;
      url = URL.createObjectURL(blob);
      setAudioObjectUrl(url);
    })().catch(() => setHasAudio(false));
    return () => { cancelled = true; if (url) URL.revokeObjectURL(url); };
  }, [visit.id, visit.hasAudio]);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    const onReady = () => { setHasAudio(true); if (el.duration) setDurationMs(Math.round(el.duration * 1000)); };
    const onErr   = () => setHasAudio(false);
    const onTime  = () => setCurrentMs(Math.floor(el.currentTime * 1000));
    const onEnd   = () => setPlaying(false);
    el.addEventListener('loadedmetadata', onReady);
    el.addEventListener('error', onErr);
    el.addEventListener('timeupdate', onTime);
    el.addEventListener('ended', onEnd);
    return () => {
      el.removeEventListener('loadedmetadata', onReady);
      el.removeEventListener('error', onErr);
      el.removeEventListener('timeupdate', onTime);
      el.removeEventListener('ended', onEnd);
    };
  }, [audioObjectUrl]);

  const total = durationMs || fallbackTotalMs || 1;

  function togglePlay() {
    const el = audioRef.current;
    if (!el || !hasAudio) return;
    if (playing) { el.pause(); setPlaying(false); }
    else { el.play().then(() => setPlaying(true)).catch(() => setPlaying(false)); }
  }

  function seekTo(ms: number) {
    setCurrentMs(ms);
    const el = audioRef.current;
    if (el && hasAudio) el.currentTime = ms / 1000;
  }

  const amps = useMemo(() => buildWave(visit.id, WAVE_BARS), [visit.id]);
  const playedTo = (currentMs / total) * WAVE_BARS;

  return (
    <>
      <div className="audio-player">
        <button className="play" onClick={togglePlay} aria-label={playing ? 'Pause' : 'Play'} disabled={!hasAudio}>
          {playing ? <Icon.Pause /> : <Icon.Play />}
        </button>
        <span className="time">{fmtTime(currentMs)}</span>
        <div
          className="scrub"
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            const x = (e.clientX - r.left) / r.width;
            seekTo(Math.round(x * total));
          }}
        >
          {amps.map((a, i) => (
            <span
              key={i}
              className={i < playedTo - 0.5 ? 'played' : (Math.abs(i - playedTo) < 0.6 ? 'cursor' : '')}
              style={{ height: `${a * 100}%`, minHeight: 4 }}
            />
          ))}
        </div>
        <span className="time" style={{ textAlign: 'right' }}>{fmtTime(total)}</span>
        <span style={{ width: 1, height: 24, background: 'var(--border)' }} />
        <button className="btn btn-sm" style={{ height: 32 }}>1.0×</button>
        <button className="btn btn-sm" style={{ height: 32 }} aria-label="Audio settings">
          <Icon.Wave style={{ width: 14, height: 14 }} />
        </button>
      </div>
      {audioObjectUrl && (
        <audio ref={audioRef} src={audioObjectUrl} preload="metadata" style={{ display: 'none' }} />
      )}
    </>
  );
}

/* Two-pane transcript ↔ SOAP body */
function Panes({ visit }: { visit: ApiVisit }) {
  if (!visit.transcript || !visit.soap) {
    return (
      <div className="wcard" style={{ marginTop: 16 }}>
        <div className="wcard-body">
          <p className="t-body" style={{ margin: 0, color: 'var(--fg-2)' }}>
            {visit.status === 'in-progress' && 'Recording in progress on the mobile device.'}
            {visit.status === 'processing'  && 'Transcribing the visit — Gemini usually takes 30–90 seconds.'}
            {visit.status === 'error'       && 'Transcription failed. The audio is preserved; retry from the mobile app.'}
            {visit.status === 'cancelled'   && 'This visit was cancelled.'}
            {!['in-progress','processing','error','cancelled'].includes(visit.status) && 'No content yet.'}
          </p>
        </div>
      </div>
    );
  }
  return <TranscriptAndSoap visit={visit} />;
}

function TranscriptAndSoap({ visit }: { visit: ApiVisit }) {
  const transcript = visit.transcript ?? [];
  const soap = visit.soap!;
  return (
    <div className="visit-detail">
      {/* Left: transcript */}
      <div className="pane">
        <div className="pane-head">
          <h3>Transcript</h3>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <SpeakerLegend />
            <button
              className="btn btn-sm"
              style={{ height: 28 }}
              onClick={() => {
                const text = transcript.map((u) => `${u.speaker}: ${u.text}`).join('\n');
                navigator.clipboard?.writeText(text);
              }}
            >Copy</button>
          </div>
        </div>
        <div className="pane-body">
          {transcript.map((line, i) => {
            const kind = classifySpeaker(line.speaker);
            return (
              <div
                key={i}
                id={`utt-${i}`}
                data-utt={i}
                className={`wtx-line utterance-row ${kind}`}
              >
                <div className="wtx-meta">
                  <span className="wtx-who">
                    <span className="dot" />
                    {multiPartyLabel(visit, kind)}
                  </span>
                  <span className="wtx-time">[{i}] · {fmtClock(line.startMs ?? 0)}</span>
                </div>
                <p>{line.text}</p>
              </div>
            );
          })}
        </div>
      </div>

      {/* Right: SOAP */}
      <div className="pane">
        <div className="pane-head">
          <h3>SOAP note</h3>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <span className="t-mono" style={{ fontSize: 11, color: 'var(--fg-3)' }}>Standard SOAP · v2.1</span>
          </div>
        </div>
        <div className="pane-body">
          <SoapSection title="Chief Complaint">{soap.chiefComplaint || em()}</SoapSection>
          <SoapSection title="History of Present Illness">
            {soap.hpi ? (
              <>
                {soap.hpi}
                <CitationBadge sources={soap.hpiSources} onJump={jumpToUtterance} />
              </>
            ) : em()}
          </SoapSection>

          <SoapSection title="Review of Systems">
            {Object.keys(soap.ros ?? {}).length === 0
              ? em()
              : Object.entries(soap.ros).map(([sys, txt]) => (
                  <div key={sys} className="ros-row"><strong>{sys}.</strong> {txt}</div>
                ))}
          </SoapSection>

          <SoapSection title="Physical Examination">
            {Object.keys(soap.exam ?? {}).length === 0
              ? em()
              : Object.entries(soap.exam).map(([sys, txt]) => (
                  <div key={sys} className="exam-row"><strong>{sys}.</strong> {txt}</div>
                ))}
          </SoapSection>

          <SoapSection title="Assessment & Plan">
            <SoapList items={soap.assessment} perItemSources={soap.assessmentSources} onJump={jumpToUtterance} />
            {soap.plan?.length > 0 && (
              <>
                <div style={{ fontWeight: 600, marginTop: 12, marginBottom: 4 }}>Plan</div>
                <SoapList items={soap.plan} perItemSources={soap.planSources} onJump={jumpToUtterance} />
              </>
            )}
            {soap.icd10?.length > 0 && (
              <div className="icd-row">
                {soap.icd10.map((c) => (
                  <span
                    key={c.code}
                    className={`icd-pill ${c.confidence === 'medium' ? 'med' : c.confidence === 'low' ? 'low' : ''}`}
                    title={c.rationale ?? undefined}
                  >
                    <span className="conf-dot" />
                    <code>{c.code}</code>
                    {c.display}
                    {/* Provenance badge — shows ✓ when both vendors agreed
                     *  (highest-confidence cross-vendor verification) or AWS
                     *  badge when ONLY Comprehend caught the code. */}
                    {c.source === 'llm+aws-comprehend-medical' && (
                      <span
                        title="Cross-verified by Gemini and AWS Comprehend Medical"
                        style={{
                          marginLeft: 6, padding: '1px 6px',
                          borderRadius: 8, fontSize: 9, fontWeight: 700,
                          background: 'rgba(16, 185, 129, 0.15)',
                          color: '#047857',
                          letterSpacing: '0.04em',
                        }}
                      >✓ VERIFIED</span>
                    )}
                    {c.source === 'aws-comprehend-medical' && (
                      <span
                        title="Surfaced by AWS Comprehend Medical (LLM did not emit this code)"
                        style={{
                          marginLeft: 6, padding: '1px 6px',
                          borderRadius: 8, fontSize: 9, fontWeight: 700,
                          background: 'rgba(255, 153, 0, 0.15)',
                          color: '#b45309',
                          letterSpacing: '0.04em',
                        }}
                      >AWS</span>
                    )}
                  </span>
                ))}
              </div>
            )}
            {(soap.cpt?.length > 0 || soap.em) && (
              <div className="icd-row" style={{ marginTop: 8 }}>
                {soap.em && (
                  <span className="icd-pill">
                    <span className="conf-dot" />
                    <code>{soap.em}</code>
                    E/M level
                  </span>
                )}
                {soap.cpt?.map((c) => (
                  <span key={`${c.code}-${c.modifier ?? ''}`} className="icd-pill">
                    <span className="conf-dot" />
                    <code>{c.code}{c.modifier ? `-${c.modifier}` : ''}</code>
                    {c.display}
                  </span>
                ))}
              </div>
            )}
          </SoapSection>

          {(soap.evidence?.length ?? 0) > 0 && (
            <SoapSection title="Evidence & guidelines">
              <div style={{ fontSize: 11, color: 'var(--fg-3)', marginBottom: 10, lineHeight: 1.5 }}>
                Advisory, guideline-concordant suggestions grounded in this visit. Not a
                diagnosis — review and add to the plan at your discretion.
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {soap.evidence!.map((e, i) => (
                  <div
                    key={i}
                    style={{
                      padding: '10px 12px', borderRadius: 10,
                      border: '1px solid var(--border)', background: 'var(--surface-2)',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <StrengthChip strength={e.strength} />
                      <span style={{ fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--fg-4)' }}>
                        {e.category}
                      </span>
                      <CitationBadge sources={e.sources} onJump={jumpToUtterance} />
                    </div>
                    <div style={{ fontWeight: 600, marginTop: 6 }}>{e.recommendation}</div>
                    {e.rationale && (
                      <div style={{ fontSize: 13, color: 'var(--fg-2)', marginTop: 4, lineHeight: 1.5 }}>{e.rationale}</div>
                    )}
                    <div style={{ fontSize: 11, color: 'var(--fg-3)', marginTop: 6 }}>
                      Source: {e.guidelineSource}
                    </div>
                  </div>
                ))}
              </div>
            </SoapSection>
          )}

          <div style={{
            marginTop: 24, padding: 14,
            background: 'var(--surface-2)', borderRadius: 10,
            fontSize: 12, color: 'var(--fg-3)', lineHeight: 1.5,
          }}>
            <strong style={{ color: 'var(--fg-2)' }}>Confidence indicators</strong> — green dots are high confidence; amber means review before signing.
          </div>
        </div>
      </div>
    </div>
  );
}

function SpeakerLegend() {
  return (
    <>
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 11, color: 'var(--blue-600)' }}>
        <span style={{ width: 5, height: 5, borderRadius: 3, background: 'var(--blue-600)' }} />
        Doctor
      </span>
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 11, color: 'var(--sage-700)' }}>
        <span style={{ width: 5, height: 5, borderRadius: 3, background: 'var(--sage-700)' }} />
        Patient
      </span>
    </>
  );
}

function SoapSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="wsoap">
      <h5>{title}</h5>
      <div>{children}</div>
    </div>
  );
}

function StrengthChip({ strength }: { strength: 'strong' | 'moderate' | 'weak' | 'informational' }) {
  const palette: Record<string, { bg: string; fg: string }> = {
    strong:        { bg: 'rgba(16, 185, 129, 0.15)', fg: '#047857' },
    moderate:      { bg: 'rgba(59, 130, 246, 0.15)', fg: '#1d4ed8' },
    weak:          { bg: 'rgba(255, 153, 0, 0.15)',  fg: '#b45309' },
    informational: { bg: 'var(--surface)',           fg: 'var(--fg-3)' },
  };
  const c = palette[strength] ?? palette.informational;
  return (
    <span style={{
      padding: '1px 7px', borderRadius: 8, fontSize: 9, fontWeight: 700,
      textTransform: 'uppercase', letterSpacing: '0.04em',
      background: c.bg, color: c.fg,
    }}>{strength}</span>
  );
}

function SoapList({
  items,
  perItemSources,
  onJump,
}: {
  items: string[];
  perItemSources?: number[][];
  onJump?: (utteranceIndex: number) => void;
}) {
  if (!items?.length) return em();
  return (
    <ul style={{ margin: 0, paddingLeft: 18 }}>
      {items.map((x, i) => (
        <li key={i} style={{ fontSize: 14, lineHeight: 1.55, marginBottom: 4 }}>
          {x}
          {perItemSources && <CitationBadge sources={perItemSources[i]} onJump={onJump} />}
        </li>
      ))}
    </ul>
  );
}

/* Scroll the transcript pane to the requested utterance and briefly flash
 * its background so the source of a citation is unmistakable. Safe to call
 * with out-of-range indices — it just no-ops. */
function jumpToUtterance(idx: number) {
  const el = document.getElementById(`utt-${idx}`);
  if (!el) return;
  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  el.classList.remove('utterance-row--highlight');
  // Force reflow so re-adding the class restarts the animation.
  void el.offsetWidth;
  el.classList.add('utterance-row--highlight');
}

function em() { return <span style={{ color: 'var(--fg-4)' }}>—</span>; }

function fmtTime(ms: number): string {
  const total = Math.floor(ms / 1000);
  return [Math.floor(total / 60), total % 60].map((n) => String(n).padStart(2, '0')).join(':');
}

function fmtClock(ms: number): string {
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return [h, m, s].map((n) => String(n).padStart(2, '0')).join(':');
}

function initials(name: string): string {
  return name.split(' ').map((p) => p[0]).join('').slice(0, 2).toUpperCase();
}

function patientLine(v: ApiVisit): string {
  const sex = v.patientSex ? `${v.patientSex} · ` : '';
  let age = '';
  if (v.patientDob) {
    const a = Math.floor((Date.now() - new Date(v.patientDob).getTime()) / (365.25 * 86_400_000));
    age = `${a} · `;
  }
  let dob = '';
  if (v.patientDob) {
    const d = new Date(v.patientDob);
    dob = `DOB ${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}/${d.getFullYear()} · `;
  }
  const mrn = v.patientMrn ?? v.patientId.slice(-7);
  return `${sex}${age}${dob}MRN ${mrn}`;
}

function speakerLabel(v: ApiVisit, role: 'doctor' | 'patient'): string {
  if (role === 'doctor')  return v.providerName.startsWith('Dr.') ? v.providerName : `Dr. ${v.providerName.split(' ').slice(-1)[0]}`;
  return v.patientName.split(' ')[0];
}

/* Multi-party diarization (Tier 3.8). Maps an upper-cased speaker role from
 * the transcript to a human-readable label + a CSS modifier so the row
 * gets a distinct color. DOCTOR/PATIENT keep their existing rendering. */
type SpeakerKind = 'doctor' | 'patient' | 'guardian' | 'interpreter' | 'nurse' | 'family' | 'other-provider' | 'other';

function classifySpeaker(speaker: string): SpeakerKind {
  const s = (speaker || '').toUpperCase();
  if (s === 'DOCTOR' || s === 'CLINICIAN' || s === 'PROVIDER') return 'doctor';
  if (s === 'PATIENT')        return 'patient';
  if (s === 'LEGAL_GUARDIAN') return 'guardian';
  if (s === 'INTERPRETER')    return 'interpreter';
  if (s === 'NURSE')          return 'nurse';
  if (s === 'FAMILY_MEMBER')  return 'family';
  if (s === 'OTHER_PROVIDER') return 'other-provider';
  return 'other';
}

function multiPartyLabel(v: ApiVisit, kind: SpeakerKind): string {
  switch (kind) {
    case 'doctor':         return speakerLabel(v, 'doctor');
    case 'patient':        return speakerLabel(v, 'patient');
    case 'guardian':       return 'Legal guardian';
    case 'interpreter':    return 'Interpreter';
    case 'nurse':          return 'Nurse';
    case 'family':         return 'Family member';
    case 'other-provider': return 'Other provider';
    case 'other':          return 'Other';
  }
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/* Deterministic waveform amplitudes for the scrubber bars. Same id → same shape. */
function buildWave(id: string, bars: number): number[] {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  const rand = () => { h = (h * 1664525 + 1013904223) >>> 0; return h / 4294967296; };
  return Array.from({ length: bars }, (_, i) => {
    const seed = Math.sin(i * 0.83) * Math.cos(i * 1.7) + Math.sin(i * 0.4);
    return 0.2 + Math.abs(seed) * 0.45 + (i % 5 === 0 ? 0.15 : 0) + rand() * 0.05;
  });
}

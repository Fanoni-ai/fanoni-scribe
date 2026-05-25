/* AmendHistoryDrawer — right-side panel listing every amendment on a
 * signed visit. Newest first.
 *
 * Each entry shows: who, when, reason, which sections were touched, and
 * a collapsible "Show prior" toggle that reveals the SOAP snapshot AS
 * IT WAS before this amendment. The current SOAP is on the visit row
 * itself; comparing the two lets the user reconstruct the change.
 */
import { useEffect, useState } from 'react';
import { visits as visitsApi, type ApiVisitAmendment } from '../lib/api';

interface Props {
  visitId: string;
  onClose: () => void;
}

export function AmendHistoryDrawer({ visitId, onClose }: Props) {
  const [amendments, setAmendments] = useState<ApiVisitAmendment[] | null>(null);
  const [error, setError]           = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    visitsApi.amendments(visitId)
      .then((r) => { if (!cancelled) setAmendments(r.amendments); })
      .catch((e) => { if (!cancelled) setError((e as Error).message); });
    return () => { cancelled = true; };
  }, [visitId]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="amend-history-title"
      style={{
        position: 'fixed', inset: 0, zIndex: 55,
        background: 'rgba(0,0,0,0.30)',
        display: 'flex', justifyContent: 'flex-end',
      }}
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <aside style={{
        width: '100%', maxWidth: 480, background: 'var(--surface)',
        height: '100vh', display: 'flex', flexDirection: 'column',
        boxShadow: '-12px 0 32px rgba(0,0,0,0.18)',
      }}>
        <header style={{
          padding: '18px 22px', borderBottom: '1px solid var(--border)',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        }}>
          <h2 id="amend-history-title" style={{ margin: 0, fontSize: 17, fontWeight: 600 }}>
            Amendment history
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            style={{
              width: 32, height: 32, border: 0, borderRadius: 6,
              background: 'transparent', cursor: 'pointer', fontSize: 18,
              color: 'var(--fg-3)',
            }}
          >×</button>
        </header>

        <div style={{ flex: 1, overflowY: 'auto', padding: 18 }}>
          {error && (
            <div role="alert" style={{
              padding: 10, borderRadius: 8,
              background: 'var(--err-soft)', color: 'var(--err)', fontSize: 13,
            }}>{error}</div>
          )}
          {!amendments && !error && (
            <p style={{ fontSize: 13, color: 'var(--fg-3)' }}>Loading…</p>
          )}
          {amendments && amendments.length === 0 && (
            <p style={{ fontSize: 13, color: 'var(--fg-3)' }}>No amendments yet.</p>
          )}
          {amendments && amendments.length > 0 && (
            <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 14 }}>
              {amendments.map((a) => <AmendmentEntry key={a.id} amendment={a} />)}
            </ol>
          )}
        </div>
      </aside>
    </div>
  );
}

function AmendmentEntry({ amendment }: { amendment: ApiVisitAmendment }) {
  const [showPrior, setShowPrior] = useState(false);
  return (
    <li style={{
      border: '1px solid var(--border)', borderRadius: 10,
      padding: 14, background: 'var(--bg)',
    }}>
      {/* Top row: avatar dot + actor + when */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <span style={{
          width: 30, height: 30, borderRadius: '50%',
          background: 'var(--surface-2, #eef0f3)',
          display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
          fontSize: 11, fontWeight: 600, color: 'var(--fg-2)',
        }}>{initials(amendment.amendedBy.name)}</span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--fg)' }}>
            {amendment.amendedBy.name}
          </div>
          <div style={{ fontSize: 11, color: 'var(--fg-3)' }}>
            {new Date(amendment.amendedAt).toLocaleString()}
          </div>
        </div>
      </div>

      {/* Changed sections badges */}
      {amendment.changedSections.length > 0 && (
        <div style={{ marginTop: 8, display: 'flex', flexWrap: 'wrap', gap: 4 }}>
          {amendment.changedSections.map((s) => (
            <span key={s} style={{
              padding: '2px 8px', borderRadius: 999,
              background: 'var(--blue-50, #eef4ff)',
              color: 'var(--blue-700, #1e3a8a)',
              fontSize: 11, fontWeight: 500,
            }}>{sectionLabel(s)}</span>
          ))}
        </div>
      )}

      {/* Reason */}
      <p style={{
        margin: '10px 0 0', fontSize: 13, color: 'var(--fg-2)',
        whiteSpace: 'pre-wrap',
      }}>{amendment.reason}</p>

      {/* Prior snapshot toggle */}
      <button
        type="button"
        onClick={() => setShowPrior((v) => !v)}
        style={{
          marginTop: 10, padding: '2px 0', border: 0, background: 'transparent',
          color: 'var(--blue-600)', fontSize: 12, fontWeight: 500, cursor: 'pointer',
        }}
      >
        {showPrior ? 'Hide prior snapshot' : 'Show prior snapshot'}
      </button>

      {showPrior && amendment.priorSoap && (
        <pre style={{
          marginTop: 8, padding: 10, borderRadius: 8,
          background: 'var(--bg-2, #f6f7f9)',
          border: '1px solid var(--border)',
          fontSize: 11, lineHeight: 1.5, color: 'var(--fg-2)',
          maxHeight: 220, overflow: 'auto',
          whiteSpace: 'pre-wrap',
        }}>{JSON.stringify(amendment.priorSoap, null, 2)}</pre>
      )}
    </li>
  );
}

function initials(name: string): string {
  return name.split(' ').map((p) => p[0]).join('').slice(0, 2).toUpperCase();
}

function sectionLabel(s: string): string {
  switch (s) {
    case 'chiefComplaint': return 'Chief complaint';
    case 'hpi':            return 'HPI';
    case 'assessment':     return 'Assessment';
    case 'plan':           return 'Plan';
    default:               return s;
  }
}

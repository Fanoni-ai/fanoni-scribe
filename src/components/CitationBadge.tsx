/* Transcript-anchored citation badge.
 *
 *   <CitationBadge sources={[3, 7]} onJump={(i) => scrollToUtterance(i)} />
 *
 * Renders one of:
 *   • `[3, 7]` — small clickable superscript chips, one per source index
 *   • `unverified` — red pill when sources is empty/missing
 *
 * Clicking a chip calls onJump(index). The page wires that up to scroll the
 * transcript pane to that utterance and briefly highlight it.
 *
 * Why this exists: every claim in a SOAP note is one of three things —
 * (a) directly spoken in the visit, (b) inferred from context, (c) wholly
 * fabricated. The first is safe. The third is malpractice. The badge makes
 * the distinction visible at a glance: a number means it's anchored, the
 * red "unverified" pill means the model could not point to the source.
 */
import type { CSSProperties } from 'react';

interface Props {
  sources?: number[];
  onJump?: (utteranceIndex: number) => void;
  /** Subtle style for inline within paragraphs vs solid for chip rows. */
  variant?: 'inline' | 'solid';
}

export function CitationBadge({ sources, onJump, variant = 'inline' }: Props) {
  const list = sources ?? [];

  if (list.length === 0) {
    return (
      <span
        className="citation citation--unverified"
        title="No transcript source found — this claim was not anchored to a spoken statement"
      >
        unverified
      </span>
    );
  }

  // For inline display: render as superscript chips. For solid: small pills.
  return (
    <span className={`citation citation--${variant}`} aria-label={`Sources: utterances ${list.join(', ')}`}>
      {list.map((idx, i) => (
        <button
          key={idx}
          type="button"
          className="citation__chip"
          onClick={(e) => { e.stopPropagation(); onJump?.(idx); }}
          title={`Jump to utterance #${idx}`}
          style={i > 0 ? leftGap : undefined}
        >
          {idx}
        </button>
      ))}
    </span>
  );
}

const leftGap: CSSProperties = { marginLeft: 2 };

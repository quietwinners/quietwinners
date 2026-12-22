import type { ReactNode } from "react";

// Chinese counter words follow the number without a gap: set apart, the most common one (U+4E2A)
// looks like an arrow pointing up
const HAN_START = /^\p{Script=Han}/u;

export interface NumberRow {
  key: string;
  value: string;
  qualifier?: string;
  unit?: string;
  /** What the number is, with its footnote mark and source numbers. */
  label: ReactNode;
  /** Small print below the label, side by side; empty parts are skipped. */
  meta?: readonly ReactNode[];
  /** Small print below that, one line each. */
  notes?: readonly string[];
}

/**
 * Numbers in a list: what each one is on the left, the number itself right-aligned in a column. The
 * total comes last in the same column, under a stronger line.
 */
export function NumberList({ rows, total }: { rows: readonly NumberRow[]; total?: NumberRow }) {
  return (
    <ul className="rq-numlist">
      {(total ? [...rows, total] : rows).map((row) => {
        const meta = (row.meta ?? []).filter(Boolean);
        return (
          <li key={row.key} className="rq-num" data-total={row === total || undefined}>
            <span className="rq-num-text">
              <span className="rq-num-label">{row.label}</span>
              {meta.length > 0 && (
                <span className="rq-num-meta">
                  {meta.map((part, i) => (
                    <span key={i}>{part}</span>
                  ))}
                </span>
              )}
              {row.notes?.map((note, i) => (
                <span key={i} className="rq-num-note">
                  {note}
                </span>
              ))}
            </span>
            <span className="rq-num-value">
              {row.qualifier && <span className="rq-num-qual">{row.qualifier}</span>}
              <span className="rq-num-big">{row.value}</span>
              {row.unit && (
                <span className="rq-num-unit" data-tight={HAN_START.test(row.unit) || undefined}>
                  {row.unit}
                </span>
              )}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

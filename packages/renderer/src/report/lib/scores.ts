// The two numbers derived from a scorecard: the mean of each dimension and the overall score.

import type { ReportDocument } from "../types.js";

/** Mean (out of 5) of the rounds that gave a score, or null when none did. */
export function scoreMean(cell: { samples: readonly (number | null)[] }): number | null {
  const scored = cell.samples.filter((rank): rank is number => rank !== null);
  return scored.length ? scored.reduce((sum, rank) => sum + rank, 0) / scored.length : null;
}

/** With fewer scored dimensions than this there is no overall score. */
export const COMPOSITE_MIN_DIMENSIONS = 3;

/**
 * Overall score out of 100: the means of the scored dimensions, averaged, times 20, rounded half up.
 * A mean covers 1 to 5 rounds, so scaling it by 60 keeps the sum an integer and the rounding exact.
 */
export function compositeScore(scorecard: ReportDocument["verdict"]["scorecard"]): number | null {
  let total = 0;
  let dimensions = 0;
  for (const cell of Object.values(scorecard)) {
    const scored = cell.samples.filter((rank): rank is number => rank !== null);
    if (!scored.length) continue;
    total += (scored.reduce((sum, rank) => sum + rank, 0) * 60) / scored.length;
    dimensions += 1;
  }
  if (dimensions < COMPOSITE_MIN_DIMENSIONS) return null;
  return Math.floor((2 * total + 3 * dimensions) / (6 * dimensions));
}

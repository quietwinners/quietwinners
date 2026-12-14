// Pure SSR-safe layout and text-offset helpers for block-aligned margin citations.

// Punctuation and whitespace immediately following a preceding citation belong to the previous sentence.
const CITE_LEAD_RE = /^[\s\u2060\u3002\uff0c\u3001\uff1b\uff1a\uff01\uff1f\u2026,.;:!?)\]\uff09\u3011\u300d\u300f\u201d\u2019"']*/u;

/** Returns the leading character count that belongs to the previous sentence after a citation pill. */
export function citeLeadLength(text: string): number {
  return CITE_LEAD_RE.exec(text)?.[0].length ?? 0;
}

/**
 * Computes the available resting height and overflow tolerance for a side-by-side cover source list.
 * Lists fill up to the larger of the adjacent brief height or reserved expanded-card height.
 */
export function coverRestArea({
  brief,
  reserve,
  row,
  gap,
}: {
  brief: number;
  reserve: number;
  row: number;
  gap: number;
}): { area: number; tolerance: number } {
  const area = Math.max(brief, reserve);
  return { area, tolerance: Math.max(0, brief + row + gap - area) };
}

/** Fitted visibility and excerpt clipping result for a fixed-budget source list. */
export interface RowFit {
  /** Zero-based indices of visible source rows in ascending order. */
  visible: number[];
  /** Number of rows folded into the toggle row (0 hides the fold row). */
  hidden: number;
  /** Maximum height budget for the expanded row when full expansion overflows; null when unclipped. */
  budget: number | null;
}

/**
 * Fits source cards into a fixed vertical budget without changing page height on hover or expansion.
 * When an expanded row overflows, sibling rows fold into a compact toggle row; if still too tall,
 * returns a height budget so the caller can clip excerpts on a clean line boundary.
 */
export function fitRows({
  heights,
  gap,
  fold,
  area,
  current = null,
  tolerance = 0,
}: {
  heights: readonly number[];
  gap: number;
  fold: number;
  area: number;
  current?: { index: number; height: number } | null;
  tolerance?: number;
}): RowFit {
  const all = heights.map((_, index) => index);
  const stack = (rows: readonly number[]) =>
    rows.reduce(
      (total, index, k) =>
        total +
        (k > 0 ? gap : 0) +
        (index === current?.index ? current.height : (heights[index] ?? 0)),
      0,
    );

  if (current === null) {
    if (stack(all) <= area + tolerance) return { visible: all, hidden: 0, budget: null };
    const visible: number[] = [];
    for (const index of all) {
      if (stack([...visible, index]) + fold > area) break;
      visible.push(index);
    }
    return { visible, hidden: all.length - visible.length, budget: null };
  }

  if (stack(all) <= area) return { visible: all, hidden: 0, budget: null };
  let visible = [current.index];
  for (const index of all) {
    if (index === current.index) continue;
    const next = [...visible, index].sort((a, b) => a - b);
    if (stack(next) + fold <= area) visible = next;
  }
  const hidden = all.length - visible.length;
  const room = area - (hidden > 0 ? fold : 0) - (stack(visible) - current.height);
  return { visible, hidden, budget: current.height > room ? Math.max(0, room) : null };
}

/**
 * Computes the clipped excerpt box max-height snapped to a whole line bottom inside budget.
 * Returns 0 when not even the first line fits, preserving the title and action bar.
 */
export function excerptClip(
  lineBottoms: readonly number[],
  rest: number,
  budget: number,
): number {
  const room = budget - rest;
  return lineBottoms.reduce((cut, bottom) => (bottom <= room ? Math.max(cut, bottom) : cut), 0);
}

/** Stacking positions and pile linkage flags for margin citation groups within one section. */
export interface MarginPiles {
  /** Settled top coordinate for each margin group. */
  tops: number[];
  /** True when the following group stacks directly onto this group's pile (reserve deferred). */
  joined: boolean[];
}

/**
 * Determines which consecutive margin citation groups form a single contiguous pile.
 * Only the bottom group of each pile reserves minimum expansion height so adjacent short blocks
 * do not leave uneven vertical gaps in the margin column.
 */
export function marginPiles({
  anchors,
  contents,
  reserves,
  gaps,
}: {
  anchors: readonly number[];
  contents: readonly number[];
  reserves: readonly number[];
  gaps: readonly number[];
}): MarginPiles {
  const tops: number[] = [];
  const joined: boolean[] = [];
  let floor = Number.NEGATIVE_INFINITY;
  anchors.forEach((anchor, k) => {
    const top = Math.max(anchor, floor);
    const content = contents[k] ?? 0;
    const reserved = Math.max(content, reserves[k] ?? 0);
    const gap = gaps[k + 1] ?? 0;
    const next = anchors[k + 1];
    const join = next !== undefined && next < top + reserved + gap;
    tops.push(top);
    joined.push(join);
    floor = top + (join ? content : reserved) + gap;
  });
  return { tops, joined };
}

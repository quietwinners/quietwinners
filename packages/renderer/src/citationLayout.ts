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
 *
 * `limit` is how many rows a group shows at rest when that is not all of them. The current row then
 * takes the place of the last one instead of adding to them.
 */
export function fitRows({
  heights,
  gap,
  fold,
  area,
  current = null,
  tolerance = 0,
  limit = heights.length,
}: {
  heights: readonly number[];
  gap: number;
  fold: number;
  area: number;
  current?: { index: number; height: number } | null;
  tolerance?: number;
  limit?: number;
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

  if (limit >= all.length && stack(all) <= area) return { visible: all, hidden: 0, budget: null };
  let visible = [current.index];
  for (const index of all) {
    if (index === current.index || visible.length >= limit) continue;
    const next = [...visible, index].sort((a, b) => a - b);
    // Rows that fit at rest have to fit now too, whatever the rounding of measured heights
    if (stack(next) + fold <= area + 0.5) visible = next;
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

/** Heights inside a margin group. `fold` is the toggle row together with the gap above it. */
export interface RowSizes {
  row: number;
  gap: number;
  fold: number;
}

/** Height of a margin group that shows `shown` of its `count` collapsed rows. */
export function groupHeight(shown: number, count: number, { row, gap, fold }: RowSizes): number {
  return shown * row + Math.max(0, shown - 1) * gap + (shown < count ? fold : 0);
}

/** A margin group keeps at least this many rows. With the toggle row they take the room it reserves. */
export const LEAST_ROWS = 3;

/**
 * How many rows each margin group of a section shows at rest: all of them, unless the margin runs
 * on below the text by more than a row and would leave a gap under it. Then the groups that push
 * the end down give up rows until the margin ends with the text: the longest one first, and the
 * next only once that is down to its least, so that as few groups as possible are cut. A group
 * folds two rows or more, as the toggle row takes the room of one.
 */
export function restingRows({
  anchors,
  counts,
  reserves,
  gaps,
  sizes,
  bottom,
}: {
  anchors: readonly number[];
  counts: readonly number[];
  reserves: readonly number[];
  gaps: readonly number[];
  sizes: RowSizes;
  /** Where the text ends, less the space kept below the last group. */
  bottom: number;
}): number[] {
  const rows = [...counts];
  const last = rows.length - 1;
  const reserve = reserves[last] ?? 0;
  // Level with its block, the last group still keeps room for expanding a row
  const floor = Math.max(bottom, (anchors[last] ?? 0) + reserve);
  const place = () => {
    const contents = rows.map((shown, k) => groupHeight(shown, counts[k] ?? 0, sizes));
    const { tops } = marginPiles({ anchors, contents, reserves, gaps });
    return { tops, over: (tops[last] ?? 0) + Math.max(contents[last] ?? 0, reserve) - floor };
  };
  let { tops, over } = place();
  if (over <= sizes.row + sizes.gap) return rows;
  while (over > 0.5) {
    let first = last;
    while (first > 0 && (tops[first] ?? 0) > (anchors[first] ?? 0) + 0.5) first -= 1;
    let cut = -1;
    let whole = true;
    for (let k = first; k <= last; k += 1) {
      const shown = rows[k] ?? 0;
      if (shown < (counts[k] ?? 0)) {
        if (shown <= LEAST_ROWS) continue;
        cut = k;
        whole = false;
        break;
      }
      if (shown >= LEAST_ROWS + 2 && shown >= (rows[cut] ?? 0)) cut = k;
    }
    if (cut < 0) break;
    rows[cut] = (rows[cut] ?? 0) - (whole ? 2 : 1);
    ({ tops, over } = place());
  }
  return rows;
}

// Where to cut a score star that is partly filled. The left and right tips of a star are thin: cut
// at 20% of its width, only about 5% of its area is inked, and at 80% about 95%, so small stars
// would look empty or full. The cut goes where the area to its left is the share to ink.

/** A five-pointed star on a 24 by 24 grid. The view box "2 2 20 19" trims the space around it. */
export const STAR_PATH =
  "M12 2.6l2.85 5.95 6.5.8-4.8 4.5 1.25 6.45L12 17.1l-5.8 3.2 1.25-6.45-4.8-4.5 6.5-.8z";

type Point = readonly [number, number];

/** Corners of a path, in order. Reads only what the star uses: `M`, `L`, relative `l`, and `z`. */
function pathPoints(path: string): Point[] {
  const tokens = path.match(/[MLlz]|-?\d*\.?\d+/g) ?? [];
  const points: Point[] = [];
  let command = "";
  let at: Point = [0, 0];
  for (let i = 0; i < tokens.length; ) {
    const token = tokens[i] ?? "";
    if (/^[MLlz]$/.test(token)) {
      command = token;
      i += 1;
      continue;
    }
    const x = Number(token);
    const y = Number(tokens[i + 1]);
    i += 2;
    at = command === "l" ? [at[0] + x, at[1] + y] : [x, y];
    points.push(at);
  }
  return points;
}

function area(points: readonly Point[]): number {
  let sum = 0;
  points.forEach(([x1, y1], i) => {
    const [x2, y2] = points[(i + 1) % points.length] ?? [x1, y1];
    sum += x1 * y2 - x2 * y1;
  });
  return Math.abs(sum) / 2;
}

/**
 * The part of a shape left of the vertical line at `x`, clipped edge by edge. Concave shapes work
 * too: the extra edges lie on the line and enclose no area.
 */
function leftOf(points: readonly Point[], x: number): Point[] {
  const out: Point[] = [];
  points.forEach((p, i) => {
    const q = points[(i + 1) % points.length] ?? p;
    if (p[0] <= x) out.push(p);
    if (p[0] <= x !== q[0] <= x) out.push([x, p[1] + ((x - p[0]) / (q[0] - p[0])) * (q[1] - p[1])]);
  });
  return out;
}

const POINTS = pathPoints(STAR_PATH);
const LEFT = Math.min(...POINTS.map(([x]) => x));
const RIGHT = Math.max(...POINTS.map(([x]) => x));
const TOTAL = area(POINTS);

/** Share of the star's area that is inked when it is cut at `cut` (0 to 1) of its width. */
export function starInk(cut: number): number {
  return area(leftOf(POINTS, LEFT + cut * (RIGHT - LEFT))) / TOTAL;
}

const cuts = new Map<number, number>();

/** Where to cut, as a share of the width (0 to 1), to ink `fraction` of the area. */
export function starCut(fraction: number): number {
  if (fraction <= 0) return 0;
  if (fraction >= 1) return 1;
  const known = cuts.get(fraction);
  if (known !== undefined) return known;
  let [low, high] = [0, 1];
  for (let i = 0; i < 40; i++) {
    const mid = (low + high) / 2;
    if (starInk(mid) < fraction) low = mid;
    else high = mid;
  }
  const cut = Math.round(((low + high) / 2) * 10_000) / 10_000;
  cuts.set(fraction, cut);
  return cut;
}

/**
 * Cuts of the five stars for a mean score of 0 to 5: 0 is an empty star, 1 a full one. A score of
 * 3.8 fills three stars and inks 80% of the fourth. Each share is rounded to three decimals first,
 * so that a floating-point error in the mean does not leave an invisible sliver.
 */
export function starCuts(value: number): number[] {
  return [0, 1, 2, 3, 4].map((index) => {
    const fraction = Math.round(Math.min(Math.max(value - index, 0), 1) * 1000) / 1000;
    return starCut(fraction);
  });
}

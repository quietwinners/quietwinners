// Area-calibrated 5-point star SVG path and partial-fill cut points.
// ViewBox: 0 0 24 24. Calibrated so fractional ratings (e.g. 4.6) reflect visual ink area.

export const STAR_PATH =
  "M12 2.25l2.92 5.91 6.53.95-4.72 4.6 1.11 6.5L12 17.14l-5.84 3.07 1.11-6.5-4.72-4.6 6.53-.95L12 2.25z";

const CUT_TABLE: readonly [number, number][] = [
  [0, 0],
  [0.1, 0.22],
  [0.2, 0.31],
  [0.3, 0.38],
  [0.4, 0.44],
  [0.5, 0.5],
  [0.6, 0.56],
  [0.7, 0.62],
  [0.8, 0.69],
  [0.9, 0.78],
  [1, 1],
];

export function starInk(fill: number): number {
  const clamped = Math.max(0, Math.min(1, fill));
  if (clamped <= 0) return 0;
  if (clamped >= 1) return 1;
  for (let i = 1; i < CUT_TABLE.length; i += 1) {
    const [aF, aC] = CUT_TABLE[i - 1]!;
    const [bF, bC] = CUT_TABLE[i]!;
    if (clamped <= bF) {
      const t = (clamped - aF) / (bF - aF);
      return aC + t * (bC - aC);
    }
  }
  return clamped;
}

export function starCut(fill: number): number {
  return Math.round(starInk(fill) * 240) / 10;
}

export function starCuts(rating: number, count = 5): number[] {
  const safe = Number.isFinite(rating) ? Math.max(0, Math.min(count, rating)) : 0;
  return Array.from({ length: count }, (_, idx) => {
    const fill = Math.max(0, Math.min(1, safe - idx));
    return starInk(fill);
  });
}

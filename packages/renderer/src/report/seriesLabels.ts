// Where the numbers of a line chart stand: beside their dots, clear of each other and of the line.

import { textPx } from "./coverModel.js";

/** A dot with its texts, the longest first: a shorter one is used where that has no room. */
export interface LabelledDot {
  x: number;
  y: number;
  texts: readonly string[];
}

/** The text that found a place, with the anchor and the baseline to write it at. */
export interface PlacedLabel {
  text: string;
  x: number;
  y: number;
  anchor: "start" | "middle" | "end";
}

export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

const FONT = 12.5;
// From the baseline of a line of text to its top and bottom
const ASCENT = 10;
const DESCENT = 3;
const DOT = 6;
const GAP = 3;

const width = (text: string) => textPx(text, FONT) * 1.06;

const touch = (a: Rect, b: Rect, gap = 0) =>
  a.x0 < b.x1 + gap && b.x0 < a.x1 + gap && a.y0 < b.y1 + gap && b.y0 < a.y1 + gap;

/** Whether the piece of a line from `a` to `b` runs through a rectangle. */
function crosses(a: LabelledDot, b: LabelledDot, rect: Rect): boolean {
  let [from, to] = [0, 1];
  for (const [start, delta, low, high] of [
    [a.x, b.x - a.x, rect.x0, rect.x1],
    [a.y, b.y - a.y, rect.y0, rect.y1],
  ] as const) {
    if (delta === 0) {
      if (start < low || start > high) return false;
      continue;
    }
    const [enter, leave] = [(low - start) / delta, (high - start) / delta].sort((x, y) => x - y);
    from = Math.max(from, enter ?? 0);
    to = Math.min(to, leave ?? 1);
  }
  return from < to;
}

/** Places beside a dot, best first. The line ends at the last one, which leaves room behind it. */
function places(
  { x, y }: LabelledDot,
  text: string,
  last: boolean,
): { label: PlacedLabel; rect: Rect }[] {
  const w = width(text);
  const at = (anchor: PlacedLabel["anchor"], tx: number, ty: number) => {
    const x0 = anchor === "middle" ? tx - w / 2 : anchor === "end" ? tx - w : tx;
    return {
      label: { text, x: tx, y: ty, anchor },
      rect: { x0, y0: ty - ASCENT, x1: x0 + w, y1: ty + DESCENT },
    };
  };
  const right = at("start", x + 10, y + 4);
  return [
    ...(last ? [right] : []),
    at("middle", x, y - 11),
    at("end", x + 4, y - 11),
    at("start", x - 4, y - 11),
    at("end", x - 10, y + 4),
    right,
    at("middle", x, y + 20),
  ];
}

// Dots this close to one with a text stay without: their texts could not be told apart
const CROWDED = 16;

/**
 * A place for the text of every dot, or null where there is none. `frame` holds all of them, `taken`
 * is used up already, and `pieces` are the dots that a line joins, by index. The last dot and the
 * highest one choose first.
 */
export function placeLabels(
  dots: readonly LabelledDot[],
  pieces: readonly (readonly [number, number])[],
  frame: Rect,
  taken: readonly Rect[] = [],
): (PlacedLabel | null)[] {
  const placed = dots.map((): PlacedLabel | null => null);
  const used = [...taken];
  const last = dots.length - 1;
  const top = dots.reduce((best, dot, i) => (dot.y < (dots[best]?.y ?? Infinity) ? i : best), 0);
  for (const i of new Set([last, top, 0, ...dots.keys()])) {
    const dot = dots[i];
    if (!dot) continue;
    const crowded = dots.some(
      (other, k) => placed[k] && Math.hypot(other.x - dot.x, other.y - dot.y) < CROWDED,
    );
    if (crowded) continue;
    const fits = ({ rect }: { rect: Rect }) =>
      rect.x0 >= frame.x0 &&
      rect.x1 <= frame.x1 &&
      rect.y0 >= frame.y0 &&
      rect.y1 <= frame.y1 &&
      !used.some((other) => touch(rect, other, GAP)) &&
      !dots.some(
        ({ x, y }, k) =>
          k !== i && touch(rect, { x0: x - DOT, y0: y - DOT, x1: x + DOT, y1: y + DOT }),
      ) &&
      !pieces.some(([a, b]) => {
        const [from, to] = [dots[a], dots[b]];
        return from && to && crosses(from, to, rect);
      });
    for (const text of dot.texts) {
      const place = places(dot, text, i === last).find(fits);
      if (!place) continue;
      placed[i] = place.label;
      used.push(place.rect);
      break;
    }
  }
  return placed;
}

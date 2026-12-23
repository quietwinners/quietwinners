// Rows of the key moments (KeyMoments.tsx), and what is left of them when readers pick one kind.

import type { ReportDocument } from "./types.js";

export type MomentKind = ReportDocument["timeline"][number]["kind"];

// The same order in every report, with the kinds that most reports have first
const KIND_ORDER: readonly MomentKind[] = ["product", "growth", "identity", "public", "deal"];

/** Kinds that occur in a timeline, in a fixed order. */
export function momentKinds(moments: readonly { kind: MomentKind }[]): MomentKind[] {
  const present = new Set(moments.map(({ kind }) => kind));
  return KIND_ORDER.filter((kind) => present.has(kind));
}

/**
 * A row of the timeline. `off` rows have no height on the page and are no part of the line. `lead`
 * rows have no event above them, so the line only starts below.
 */
export type MomentRow = { off: boolean } & (
  | { type: "year"; year: string; lead: boolean }
  | { type: "asof"; lead: boolean }
  | {
      type: "event";
      /** Place of the event in the list given. */
      index: number;
      /** Later than the research date. */
      future: boolean;
      first: boolean;
      last: boolean;
    }
);

/**
 * Events in the order given, with a row for each year and one for the research date ahead of the
 * first event after it. An event without a date stays with the one before it. With `kind`, the other
 * events are off, and so is a year or the research date when no event is left below it.
 */
export function momentRows(
  moments: readonly { kind: MomentKind; date: string | null }[],
  asOf: string | null,
  kind: MomentKind | null = null,
): MomentRow[] {
  const shows = (moment: { kind: MomentKind }) => kind === null || moment.kind === kind;
  const isFuture = ({ date }: { date: string | null }) => !!date && !!asOf && date > asOf;
  const first = moments.findIndex(shows);
  const last = moments.findLastIndex(shows);
  const rows: MomentRow[] = [];
  let heading: Extract<MomentRow, { type: "year" }> | null = null;
  let asOfShown = false;
  moments.forEach((moment, index) => {
    const lead = index <= first;
    const year = moment.date ? moment.date.slice(0, 4) : null;
    const future = isFuture(moment);
    const above: MomentRow[] = [];
    if (year && year !== heading?.year) {
      heading = { type: "year", year, lead, off: true };
      above.push(heading);
    }
    if (future && !asOfShown) {
      asOfShown = true;
      const off = !moments.some((item) => isFuture(item) && shows(item));
      const row: MomentRow = { type: "asof", lead, off };
      // The research date goes below its own year, but above a later one
      if (year === asOf?.slice(0, 4)) above.push(row);
      else above.unshift(row);
    }
    const off = !shows(moment);
    if (heading && !off) heading.off = false;
    rows.push(...above, {
      type: "event",
      index,
      future,
      first: index === first,
      last: index === last,
      off,
    });
  });
  return rows;
}

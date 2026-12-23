// What a check of a draft says back: what is wrong anywhere in the draft, and for the figures of the
// call the values the server looked up. It never repeats the draft. An agent that gets its own words
// back with every check starts cutting its figures to make the reply shorter.
import type { Draft, DraftProblem, LengthEntry } from "./draft.js";
import type { ShownFigure } from "./figureValues.js";

/** What the checks found, on the whole draft and with paths by position. */
export interface CheckFindings {
  errors: readonly DraftProblem[];
  /** Ready to send: some of them point into the call and not into the draft. */
  warnings: DraftProblem[];
  lengths: readonly LengthEntry[];
  shown: ShownFigure[];
}

/**
 * The result of a check as its `draft_id` keeps it, with every figure of the draft, for an agent that
 * takes the draft over. The call that asked for the check gets `replyToCall` of it.
 */
export function checkResult(
  draft: Draft,
  { errors, warnings, lengths, shown }: CheckFindings,
): { errors: DraftProblem[]; warnings: DraftProblem[]; figures?: ShownFigure[]; lengths?: LengthEntry[] } {
  return {
    errors: sameMistakesOnce(namedPaths(draft, errors)),
    warnings,
    ...(shown.length ? { figures: shown } : {}),
    ...(draft.one_pager || draft.chapters?.length ? { lengths: namedPaths(draft, lengths) } : {}),
  };
}

/**
 * A result with only the figures its call has to hear about: the ones it sent, and any whose values are
 * no longer those of the last check, because an answer they cite changed in between and the prose may
 * still have the old number. `before` are the figures of that check. A result without figures, such as
 * that of a save, stays as it is.
 */
export function replyToCall(
  result: Readonly<Record<string, unknown>>,
  call: Readonly<Record<string, unknown>>,
  before: readonly ShownFigure[] = [],
): Record<string, unknown> {
  const { figures: all = [], ...rest } = result as { figures?: ShownFigure[] };
  const sent = new Set((call.figures as Draft["figures"])?.map(({ id }) => id));
  const last = new Map(before.map(({ id, shows }) => [id, valuesOf(shows)]));
  const figures = all.flatMap(({ id, shows }) => {
    const changed = shows && last.has(id) && last.get(id) !== valuesOf(shows);
    return sent.has(id) || changed ? [{ id, ...(shows ? { shows } : {}) }] : [];
  });
  return figures.length ? { ...result, figures } : rest;
}

/** Values to compare. Labels are the draft's own words, which an edit may have changed. */
const valuesOf = (shows: ShownFigure["shows"] = []) => JSON.stringify(shows.map(({ value, source }) => [value, source]));

/**
 * Paths with their chapter or figure by name (`figures[visits].rows[2]`). Its position says nothing to
 * an agent that sent the parts of the draft over several calls.
 */
export function namedPaths<T extends { path: string }>(
  draft: Pick<Draft, "chapters" | "figures">,
  entries: readonly T[],
): T[] {
  const names = {
    chapters: draft.chapters?.map(({ key }) => key),
    figures: draft.figures?.map(({ id }) => id),
  };
  return entries.map((entry) => ({
    ...entry,
    path: entry.path.replace(
      /^(chapters|figures)\[(\d+)\]/,
      (place, list: keyof typeof names, position: string) => {
        const name = names[list]?.[Number(position)];
        return name === undefined ? place : `${list}[${name}]`;
      },
    ),
  }));
}

/**
 * The same mistake made in several places as one problem that says where they all are, so that one
 * mistake in forty rows does not read as forty.
 */
export function sameMistakesOnce(problems: readonly DraftProblem[]): DraftProblem[] {
  const alike = new Map<string, DraftProblem[]>();
  for (const problem of problems) {
    const key = `${problem.code}|${problem.problem}`;
    alike.set(key, [...(alike.get(key) ?? []), problem]);
  }
  return [...alike.values()].map((group) => {
    const [path = "", ...others] = joinRows(group.map((problem) => problem.path));
    const [first] = group as [DraftProblem];
    const problem = others.length ? `${first.problem} (the same in ${others.join(", ")})` : first.problem;
    return { ...first, path, problem };
  });
}

/** Paths that differ only in their row as one, with the rows as ranges: `rows[0-3,5].cells[0]`. */
function joinRows(paths: readonly string[]): string[] {
  const rows = new Map<string, number[]>();
  for (const path of paths) {
    const row = /\.rows\[(\d+)\]/.exec(path);
    const shape = row ? path.replace(row[0], ".rows[*]") : path;
    rows.set(shape, [...(rows.get(shape) ?? []), ...(row ? [Number(row[1])] : [])]);
  }
  return [...rows].map(([shape, numbers]) => {
    const ranges: [number, number][] = [];
    for (const row of numbers.sort((a, b) => a - b)) {
      const last = ranges.at(-1);
      if (last && row <= last[1] + 1) last[1] = row;
      else ranges.push([row, row]);
    }
    const written = ranges.map(([from, to]) => (from === to ? `${from}` : `${from}-${to}`));
    return shape.replace("[*]", `[${written.join()}]`);
  });
}

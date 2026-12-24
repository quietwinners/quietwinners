// Figures that show words: quote cards, tables, test logs, contrasts, and build plans.

import type { DraftProblem } from "@quietwinners/core";
import { planTimeOf, statesTime } from "@quietwinners/core/browser";

import { fieldsOf } from "../lib/fields.js";
import type {
  CheckResult,
  ContrastPoint,
  ContrastRelation,
  PlanRow,
  PlanSpan,
  QuoteItem,
  VerdictLevel,
} from "../types.js";
import {
  countOk,
  type FigureOf,
  type FinishJob,
  isEvidenceId,
  itemsPath,
  pathOf,
  realDate,
  refuse,
  rowSourcesOf,
  sourcesOf,
  union,
} from "./job.js";

const QUOTE_DATE_RE = /^[0-9]{4}(-(0[1-9]|1[0-2])(-(0[1-9]|[12][0-9]|3[01]))?)?$/;

function hostOf(url: string | null): string | null {
  if (!url) return null;
  try {
    return new URL(url).hostname.replace(/^www\./, "") || null;
  } catch {
    return null;
  }
}

export function quotes(job: FinishJob): FigureOf<"quotes"> | null {
  const items: QuoteItem[] = [];
  const started = job.problems.length;
  job.figure.resolved.refs.forEach(({ ref, display }, i) => {
    const cited = isEvidenceId(ref);
    const line = cited ? job.context.evidence.get(ref) : undefined;
    if (line?.kind !== "quote" || !line.quote?.trim())
      return refuse(
        job,
        "FIGURE_VALUE",
        pathOf(job, `refs[${i}]`),
        cited
          ? `${ref} is not a quote (it records an observation or comes from a data source); quote cards show quotes only`
          : "quote cards take the evidence IDs of quotes (e12); put findings and data in another figure",
      );
    const speaker = line.author?.trim();
    const date = line.published_at;
    const site = hostOf(line.url);
    items.push({
      text: display,
      source: [ref],
      ...(speaker ? { speaker } : {}),
      ...(date && QUOTE_DATE_RE.test(date) && realDate(date) ? { date } : {}),
      ...(site ? { site } : {}),
    });
  });
  if (job.problems.length > started) return null;
  if (!countOk(job, items.length, [1, Infinity], "quotes")) return null;
  return { ...job.base, type: "quotes", items };
}

/** The words of one cell, or why there are none. */
function cellText(
  { figure, context }: FinishJob,
  [r, c]: readonly [number, number],
  path: string,
): { text: string; source: string[] } | DraftProblem {
  const none = (problem: string): DraftProblem => ({ code: "FIGURE_VALUE", path, problem });
  const text = figure.rows?.[r]?.cells[c]?.text;
  if (text !== undefined) return { text, source: [] };
  const resolved = figure.resolved.cells[r]?.[c];
  if (!resolved) return none("this cell has nothing to show");
  const { ref, display } = resolved;
  const line = isEvidenceId(ref) ? context.evidence.get(ref) : undefined;
  if (line && !line.quote?.trim())
    return none(
      `${ref} has no text to show (it records data from a source); write the fact as text and put ${ref} in the row's refs`,
    );
  return display.trim()
    ? { text: display, source: sourcesOf(resolved) }
    : none(`${ref} has no text to show`);
}

const cellPath = (job: FinishJob, r: number, c: number) =>
  pathOf(job, `rows[${r}].cells[${c}]${job.figure.rows?.[r]?.cells[c]?.ref ? ".ref" : ""}`);

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Where a row of the finished table came from: a row of the draft, or a list in its `refs`. */
type RowOrigin = { row: number } | { ref: number };

interface TableBody {
  columns: string[];
  rows: string[][];
  row_sources: string[][];
  origins: RowOrigin[];
}

/**
 * Columns and rows of a table. Row labels fill a first column without a header; a list in `refs`
 * adds a row per item, its label and the rest of its fields.
 */
function tableBody(job: FinishJob): TableBody | null {
  const { figure } = job;
  const heads = figure.columns ?? [];
  const draftRows = figure.rows ?? [];
  const rows: string[][] = [];
  const rowSources: string[][] = [];
  const origins: RowOrigin[] = [];
  const started = job.problems.length;
  const oneHeadTooMany =
    draftRows.length > 0 && draftRows.every(({ cells }) => cells.length === heads.length - 1);
  if (oneHeadTooMany)
    refuse(
      job,
      "FIGURE_CONTRACT",
      pathOf(job, "columns"),
      "one header too many: each cell of a row takes a header, and the row label takes none. Leave out the header written for the labels, or add the cell that every row lacks",
    );
  draftRows.forEach((row, r) => {
    if (row.cells.length !== heads.length && !oneHeadTooMany)
      return refuse(
        job,
        "FIGURE_CONTRACT",
        pathOf(job, `rows[${r}].cells`),
        `this row has ${plural(row.cells.length, "cell")} but the figure has ${plural(heads.length, "column header")}; give one header per cell (the row label needs none)`,
      );
    const cells = row.cells.flatMap((_, c) => {
      const cell = cellText(job, [r, c], cellPath(job, r, c));
      if (!("problem" in cell)) return [cell];
      job.problems.push(cell);
      return [];
    });
    rows.push([row.label, ...cells.map(({ text }) => text)]);
    rowSources.push(union([...cells.map(({ source }) => source), rowSourcesOf(job, r)]));
    origins.push({ row: r });
  });
  let listed = false;
  figure.resolved.refs.forEach((resolved, i) => {
    if (!Array.isArray(resolved.value) || !resolved.rows)
      return refuse(
        job,
        "FIGURE_CONTRACT",
        pathOf(job, `refs[${i}]`),
        `refs on a ${figure.kind} expand a list into rows; ${resolved.ref} is a single value, so put it in a row's cell`,
      );
    for (const item of resolved.rows) {
      rows.push([item.label, item.display]);
      rowSources.push(sourcesOf(resolved));
      origins.push({ ref: i });
      listed = true;
    }
  });
  if (job.problems.length > started) return null;
  if (!rows.length)
    return refuse(
      job,
      "FIGURE_CONTRACT",
      itemsPath(job),
      `a ${figure.kind} needs at least one row, and the lists in its refs are empty`,
    );
  const columns = ["", ...heads];
  if (listed && !heads.length) columns.push("");
  for (const row of rows) while (row.length < columns.length) row.push("");
  return { columns, rows, row_sources: rowSources, origins };
}

/** A table. Verdicts grade every row or none, and become its last column. */
export function table(job: FinishJob): FigureOf<"table"> | null {
  const body = tableBody(job);
  if (!body) return null;
  const { origins, ...cells } = body;
  const rows = job.figure.rows ?? [];
  const levels: VerdictLevel[] = [];
  if (rows.some(({ verdict }) => verdict !== undefined)) {
    for (const origin of origins) {
      const written = "row" in origin;
      const verdict = written ? rows[origin.row]?.verdict : undefined;
      if (verdict !== undefined) levels.push(verdict as VerdictLevel);
      else
        refuse(
          job,
          "FIGURE_CONTRACT",
          pathOf(job, written ? `rows[${origin.row}].verdict` : `refs[${origin.ref}]`),
          written
            ? "give every row a verdict, or none: the verdict column grades every row"
            : "rows expanded from refs can't carry a verdict; drop the verdicts or write these rows out",
        );
    }
    if (levels.length < origins.length) return null;
  }
  return {
    ...job.base,
    type: "table",
    ...cells,
    source: union(cells.row_sources),
    ...(levels.length ? { verdict_column: cells.columns.length - 1, verdict_levels: levels } : {}),
  };
}

/** A test log is a table of steps, each checked against what was claimed. */
export function probeLog(job: FinishJob): FigureOf<"table"> | null {
  const body = tableBody(job);
  if (!body) return null;
  const { origins, ...cells } = body;
  return {
    ...job.base,
    type: "table",
    ...cells,
    source: union(cells.row_sources),
    steps: true,
    checks: origins.map((origin) => {
      const result = "row" in origin ? job.figure.rows?.[origin.row]?.result : undefined;
      return (result as CheckResult | undefined) ?? "untested";
    }),
  };
}

/** Two sides that answer each other row by row. The row labels have no place on the page. */
export function contrast(job: FinishJob): FigureOf<"bull_bear"> | null {
  const { figure } = job;
  const left: ContrastPoint[] = [];
  const right: ContrastPoint[] = [];
  const pairs: { for: number; against: number[]; check?: CheckResult }[] = [];
  const started = job.problems.length;
  (figure.rows ?? []).forEach((row, r) => {
    const sides = row.cells.slice(0, 2).flatMap((_, c) => {
      const side = cellText(job, [r, c], cellPath(job, r, c));
      if (!("problem" in side)) return [side];
      job.problems.push(side);
      return [];
    });
    const [a, b] = sides;
    if (!a || !b) return;
    // They belong to a side that says nothing about its source. Where both do, or neither, no telling
    const own = rowSourcesOf(job, r);
    const bare = [a, b].filter(({ source }) => !source.length);
    for (const side of bare.length ? bare : [a, b]) side.source = union([side.source, own]);
    pairs.push({
      for: left.length,
      against: [right.length],
      ...(row.result ? { check: row.result as CheckResult } : {}),
    });
    left.push({ point: a.text, source: a.source });
    right.push({ point: b.text, source: b.source });
  });
  if (job.problems.length > started) return null;
  if (!countOk(job, pairs.length, [1, Infinity], "rows")) return null;
  const [for_label = "", against_label = ""] = figure.columns ?? [];
  return {
    ...job.base,
    type: "bull_bear",
    relation: figure.relation as ContrastRelation,
    for_label,
    against_label,
    for: left,
    against: right,
    pairs,
  };
}

/** Times a build plan has no bar for. They are refused rather than passed over. */
const OTHER_TIME_UNITS: ReadonlySet<unknown> = new Set([
  "milliseconds",
  "seconds",
  "minutes",
  "years",
]);

/** The time a value states, why a plan cannot show it, or null for a value that is no time. */
function planTime(value: unknown, step: string): PlanSpan | { problem: string } | null {
  const unit = fieldsOf(value)?.unit;
  if (OTHER_TIME_UNITS.has(unit))
    return {
      problem: `a build step's time is in hours, days, weeks or months; this one is in ${String(unit)}`,
    };
  if (!statesTime(value)) return null;
  const time = planTimeOf(value, step);
  if (time.high < time.low)
    return { problem: `this range ends at ${value.high}, below where it starts (${value.low})` };
  if (time.low <= 0) return { problem: "a build step's time is more than zero" };
  return time;
}

/**
 * A build plan: work to do, waits for someone else, and gates that hold until a condition is met.
 * The text cell of a row says more about its step; on a gate it is the condition. How long a step
 * takes is written in the row, or read from a value it cites.
 */
export function buildPlan(job: FinishJob): FigureOf<"build_plan"> | null {
  const draftRows = job.figure.rows ?? [];
  if (!countOk(job, draftRows.length, [3, 8], "rows")) return null;
  const separator = /^zh\b/i.test(job.context.language) ? "\uff1a" : ": ";
  const rows: PlanRow[] = [];
  const started = job.problems.length;
  draftRows.forEach((row, r) => {
    const { step: kind } = row;
    if (kind !== "work" && kind !== "wait" && kind !== "gate")
      return refuse(
        job,
        "FIGURE_CONTRACT",
        pathOf(job, `rows[${r}].step`),
        "each build_plan row needs a step: work, wait or gate",
      );
    let time: PlanSpan | undefined = row.time && planTimeOf(row.time, kind);
    const sources = [rowSourcesOf(job, r)];
    row.cells.forEach((cell, c) => {
      const resolved = job.figure.resolved.cells[r]?.[c];
      if (!cell.ref || !resolved) return;
      sources.push(sourcesOf(resolved));
      const stated = planTime(resolved.value, kind);
      if (!stated) return;
      const path = cellPath(job, r, c);
      if (row.time)
        return refuse(
          job,
          "FIGURE_CONTRACT",
          pathOf(job, `rows[${r}].time`),
          `${cell.ref} already gives how long this step takes; leave out time, or cite a finding that explains it instead`,
        );
      if ("problem" in stated) return refuse(job, "FIGURE_UNIT", path, stated.problem);
      if (kind === "gate")
        return refuse(
          job,
          "FIGURE_CONTRACT",
          path,
          "a gate row waits for a condition and has no time; put the time on a work or wait row",
        );
      if (time) return refuse(job, "FIGURE_CONTRACT", path, "a build_plan row takes one time");
      time = stated;
    });
    const note = row.cells.find(({ text }) => text !== undefined)?.text?.trim();
    rows.push({
      text: kind !== "gate" && note ? `${row.label}${separator}${note}` : row.label,
      kind,
      ...(time ? { time } : {}),
      ...(kind === "gate" && note ? { condition: note } : {}),
      source: union(sources),
    });
  });
  if (job.problems.length > started) return null;
  if (!rows.some(({ kind }) => kind === "work"))
    return refuse(
      job,
      "FIGURE_CONTRACT",
      pathOf(job, "rows"),
      "a build_plan needs at least one work row (a step you or a coding assistant do)",
    );
  const later = (job.figure.not_in_first ?? []).map((feature) => feature.trim()).filter(Boolean);
  return { ...job.base, type: "build_plan", rows, not_in_first: later };
}

// Tables whose rows are dates: which of them hold numbers that change over time, and which only
// events. No React.

import { emptyCell, leadsWithNumber, stripCitations } from "./cells.js";
import { formatDate, textPx, WORD_JOINER } from "./coverModel.js";
import { type Quantity, quantityColumn } from "./lib/quantity.js";
import { citedEvidence } from "./lib/refs.js";
import type { Table } from "./types.js";
import type { ReportLocale } from "./vocab.js";

// ---- Dates ----

// `YYYY-MM`, with or without a day
const MONTH_DAY_RE = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/;

/**
 * Position of a date on a time axis, in months. `YYYY-MM` is the start of the month; a day adds the
 * part of the month that is over. Null for anything else.
 */
export function monthPosition(date: string): number | null {
  const match = MONTH_DAY_RE.exec(date);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = match[3] ? Number(match[3]) : 1;
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return year * 12 + (month - 1) + (day - 1) / days;
}

// Starts of a cell that read as a date: ISO dates, "Oct 1, 2026", "Q2 2026", or a year in Chinese.
// At most DATE_TAIL_MAX characters may follow. A bare year has to fill the cell, or "2000 credits"
// would count as a date.
const YEAR_ONLY_RE = /^(?:19|20)\d{2}$/;
const DATE_PREFIX_RES = [
  /^(?:19|20)\d{2}-\d{2}(?:-\d{2})?(?!\d)/,
  /^(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+(?:\d{1,2},?\s+)?(?:19|20)\d{2}(?!\d)/i,
  /^q[1-4]\s+(?:19|20)\d{2}(?!\d)/i,
  /^(?:19|20)\d{2}\s*\u5e74/,
];
const DATE_TAIL_MAX = 24;

/** Whether a table lists things by date: at least two rows, each with a date in its first cell. */
export function dateFirstTable(rows: readonly (readonly string[])[]): boolean {
  return (
    rows.length >= 2 &&
    rows.every((row) => {
      const cell = stripCitations(row[0] ?? "").trim();
      if (YEAR_ONLY_RE.test(cell)) return true;
      const head = DATE_PREFIX_RES.map((re) => re.exec(cell)?.[0]).find(Boolean);
      return head !== undefined && cell.length - head.length <= DATE_TAIL_MAX;
    })
  );
}

const MONTHS = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");
const EN_DATE_RE = /^([a-z]{3})[a-z]*\.?\s+(?:(\d{1,2}),?\s+)?((?:19|20)\d{2})(?!\d)/i;
// Year, month, and day with their words behind them, in Chinese, Japanese, and Korean
const CJK_DATE_RE =
  /^((?:19|20)\d{2})\s*[\u5e74\ub144](?:\s*(\d{1,2})\s*[\u6708\uc6d4](?:\s*(\d{1,2})\s*[\u65e5\uc77c])?)?/;
const ISO_HEAD_RE = /^((?:19|20)\d{2}-\d{2}(?:-\d{2})?)(?!\d)/;

const isoDate = (year: string, month?: number, day?: string) =>
  [year, month, day && Number(day)]
    .filter((part) => part !== undefined && part !== "")
    .map((part) => String(part).padStart(2, "0"))
    .join("-");

/** The date a cell starts with, as `YYYY`, `YYYY-MM`, or `YYYY-MM-DD`, and the text behind it. */
function leadingDate(cell: string): { date: string; rest: string } | null {
  const text = stripCitations(cell).trim();
  const found = (match: RegExpExecArray, date: string) => ({
    date,
    rest: text.slice(match[0].length).trim(),
  });
  const iso = ISO_HEAD_RE.exec(text);
  if (iso?.[1]) return found(iso, iso[1]);
  const year = /^(?:19|20)\d{2}$/.exec(text);
  if (year) return found(year, year[0]);
  const cjk = CJK_DATE_RE.exec(text);
  if (cjk?.[1]) return found(cjk, isoDate(cjk[1], cjk[2] ? Number(cjk[2]) : undefined, cjk[3]));
  const en = EN_DATE_RE.exec(text);
  const month = en ? MONTHS.indexOf((en[1] ?? "").toLowerCase()) : -1;
  return en?.[3] && month !== -1 ? found(en, isoDate(en[3], month + 1, en[2])) : null;
}

/** Position of a date from `leadingDate`; a year alone stands at its start. */
const positionOf = (date: string) => monthPosition(date.length === 4 ? `${date}-01` : date);

// ---- Events ----

/** A table row as an event on a timeline. */
export interface TimelineEvent {
  row: number;
  /** Position in months, null unless the first cell starts with a date that has one. */
  at: number | null;
  /** Whether it lies after the research date; null without a position. */
  future: boolean | null;
}

/**
 * Turns a table with dates in its first column into events, earliest first; rows without a position
 * come last, in their order.
 */
export function timelineEvents(
  rows: readonly (readonly string[])[],
  runDate: string,
): TimelineEvent[] {
  const asOf = monthPosition(runDate);
  const events = rows.map((row, r): TimelineEvent => {
    const date = leadingDate(row[0] ?? "")?.date;
    const at = date === undefined ? null : positionOf(date);
    return { row: r, at, future: at === null || asOf === null ? null : at > asOf };
  });
  return events.sort((a, b) => {
    if (a.at === null || b.at === null)
      return a.at === b.at ? a.row - b.row : a.at === null ? 1 : -1;
    return a.at - b.at || a.row - b.row;
  });
}

const ISO_IN_TEXT_RE = /(?<!\d)(?:19|20)\d{2}-\d{2}(?:-\d{2})?(?!\d)/g;

/** A text with the ISO dates in it written for readers. */
export const writtenDates = (text: string, locale: ReportLocale): string =>
  text.replace(ISO_IN_TEXT_RE, (iso) => wrappingDate(formatDate(iso, locale)));

/** The date cell of a timeline row, written for readers. */
export const timelineDate = (cell: string, locale: ReportLocale): string =>
  writtenDates(stripCitations(cell).trim(), locale);

// Number and unit in one piece where no space is written between them
const glueUnits = (text: string) =>
  text.replace(/(?<=\d)(?=\p{L})|(?<=\p{L})(?=\d)/gu, WORD_JOINER);

/**
 * A written date for a cell that can be narrower than it. Dates come in one piece, which such a cell
 * would cut just anywhere, so this one has a place to wrap: between the year and the rest.
 */
export function wrappingDate(date: string): string {
  // Chinese, Japanese, and Korean start with the year, and Japanese has no space after it
  const [, year, space, rest] = /^(\d{4}\u00a0?[\u5e74\ub144])(\u00a0?)(.+)$/u.exec(date) ?? [];
  if (year && rest) return `${glueUnits(year)}${space ? " " : "\u200b"}${glueUnits(rest)}`;
  return date.replace(/\u00a0(?=(?:de\u00a0)?\d{4}$)/u, " ");
}

// ---- Numbers over time ----

/** A row of such a table. */
export interface SeriesRow {
  row: number;
  /** `YYYY`, `YYYY-MM`, or `YYYY-MM-DD`. */
  date: string;
  /** What stands in brackets after the date. */
  note: string;
  /** Position in months. */
  at: number;
}

/** A column of numbers, by position in `DatedSeries.rows`. */
export interface NumberColumn {
  col: number;
  name: string;
  /** Words behind all of its numbers, and in front of them. */
  unit: string;
  lead: string;
  /** A note that all of its numbers have. */
  note: string;
  cells: (Quantity | null)[];
  /** What the cells without a number say; empty for blank ones and those with a number. */
  words: string[];
}

/** A table of one or two numbers that change over time. */
export interface DatedSeries {
  form: "bars" | "line";
  /** Earliest first. */
  rows: SeriesRow[];
  numbers: NumberColumn[];
  /** The column that says in words what happened, if there is one. */
  words: number | null;
  /** Or a column that says the same on every date, such as how the numbers were counted. */
  remark: number | null;
}

// With more numbers than this a table compares them better than one chart below another
const NUMBERS_MAX = 2;

const filled = (rows: readonly (readonly string[])[], col: number) =>
  rows.some((row) => !emptyCell(row[col] ?? ""));

/** Columns after the first that have something to say. */
function filledColumns({ columns, rows }: Pick<Table, "columns" | "rows">): number[] {
  return columns.flatMap((_, col) => (col > 0 && filled(rows, col) ? [col] : []));
}

const NOTE_ONLY_RE = /^[(\uff08]([^()\uff08\uff09]+)[)\uff09]$/;

/** The rows by date, or null unless every row stands for one date of its own. */
function seriesRows(rows: Table["rows"]): SeriesRow[] | null {
  const read = rows.map((cells, row): SeriesRow | null => {
    const lead = leadingDate(cells[0] ?? "");
    const at = lead && positionOf(lead.date);
    // Anything but a note, such as the end of a range or a name, makes it more than a date
    const [, note = ""] = NOTE_ONLY_RE.exec(lead?.rest ?? "") ?? [];
    return !lead || at === null || (lead.rest && !note) ? null : { row, date: lead.date, note, at };
  });
  const dated = read.filter((row) => row !== null).sort((a, b) => a.at - b.at);
  const distinct = new Set(dated.map(({ at }) => at)).size === rows.length;
  return distinct ? dated : null;
}

const dayOf = (date: string) => Date.parse(`${date}T00:00:00Z`) / 86_400_000;

/** Whether the dates are equally far apart, counted in months or in days. */
function evenlySpaced(rows: readonly SeriesRow[]): boolean {
  if (new Set(rows.map(({ date }) => date.length)).size > 1) return false;
  const even = (values: readonly number[]) => {
    const gaps = values.slice(1).map((value, i) => value - (values[i] ?? 0));
    return gaps.every((gap) => Math.abs(gap - (gaps[0] ?? 0)) < 1e-6);
  };
  const sameDay = new Set(rows.map(({ date }) => date.slice(8))).size === 1;
  if (sameDay) return even(rows.map(({ at }) => Math.floor(at)));
  return even(rows.map(({ date }) => dayOf(date)));
}

// Upright bars take as many rows as `barsAsColumns` allows
const BARS_MAX = 8;
// Room for the bars on a phone 360px wide, and the size and the line height of the numbers on them
const PHONE_BARS_WIDTH = 294;
const BAR_VALUE_SIZE = 13.5;
const BAR_VALUE_LINE = 20;
const BAR_HEIGHT = 140;

/** Whether the numbers on top of upright bars stay clear of each other on a phone. */
function barValuesFit(cells: readonly (Quantity | null)[]): boolean {
  const slot = PHONE_BARS_WIDTH / cells.length;
  const top = Math.max(...cells.map((cell) => cell?.value ?? 0)) || 1;
  return cells.every((cell, i) => {
    const next = cells[i + 1];
    if (!cell || !next) return true;
    const width = (textPx(cell.shown, BAR_VALUE_SIZE) + textPx(next.shown, BAR_VALUE_SIZE)) / 2;
    const apart = (Math.abs(cell.value - next.value) / top) * BAR_HEIGHT;
    return width + 2 <= slot || apart >= BAR_VALUE_LINE;
  });
}

function numberColumn(
  { columns, rows }: Pick<Table, "columns" | "rows">,
  col: number,
  order: readonly SeriesRow[],
  locale: ReportLocale,
): NumberColumn | null {
  const texts = order.map(({ row }) => stripCitations(rows[row]?.[col] ?? "").trim());
  const read = quantityColumn(texts, locale);
  if (!read) return null;
  const notes = new Set(read.cells.flatMap((cell) => (cell ? [cell.note] : [])));
  const [shared = ""] = notes.size === 1 ? notes : [];
  return {
    col,
    name: columns[col] ?? "",
    unit: read.unit,
    lead: read.lead,
    note: shared,
    cells: shared ? read.cells.map((cell) => cell && { ...cell, note: "" }) : read.cells,
    words: texts.map((text, i) => (read.cells[i] || emptyCell(text) ? "" : text)),
  };
}

/**
 * The numbers of a table whose rows are dates, or null when it is about something else: a chart needs
 * a single date in every row, one or two columns of numbers, and at most one column of words. Dates
 * at even steps give upright bars, as long as they are few; all others give a line with a dot for
 * each date.
 */
export function datedSeries(
  figure: Pick<Table, "columns" | "rows" | "verdict_column">,
  locale: ReportLocale,
): DatedSeries | null {
  if (figure.verdict_column !== undefined) return null;
  const columns = filledColumns(figure);
  if (!columns.length || columns.length > NUMBERS_MAX + 1) return null;
  const rows = seriesRows(figure.rows);
  if (!rows) return null;
  const read = columns.map((col) => ({ col, numbers: numberColumn(figure, col, rows, locale) }));
  const numbers = read.flatMap((column) => (column.numbers ? [column.numbers] : []));
  const words = read.filter((column) => !column.numbers).map(({ col }) => col);
  if (numbers.length > NUMBERS_MAX || words.length > 1) return null;
  // One number may be known for a few dates only, as long as the other is for at least half of them
  const known = numbers.map(({ cells }) => cells.filter(Boolean).length);
  if (Math.max(0, ...known) * 2 < rows.length) return null;
  const upright =
    rows.length <= BARS_MAX &&
    evenlySpaced(rows) &&
    numbers.every(
      ({ cells }) => cells.every((cell) => !cell || cell.value >= 0) && barValuesFit(cells),
    );
  const [said = null] = words;
  const same = said !== null && new Set(figure.rows.map((row) => row[said]?.trim())).size === 1;
  return {
    form: upright ? "bars" : "line",
    rows,
    numbers,
    words: same ? null : said,
    remark: same ? said : null,
  };
}

/** Sources of numbers over time, by position in `rows`. */
export interface SeriesSources {
  /** Those of the numbers alone, for each column of numbers. */
  numbers: string[][][];
  /** The others: what the words of the row rest on, or the row as a whole. */
  rows: string[][];
}

/** Tells the sources of the numbers from the rest, as far as the cells name them. */
export function seriesSources(figure: Table, { rows, numbers }: DatedSeries): SeriesSources {
  const named = (row: number, col: number) => [
    ...(figure.cell_sources?.find(([r, c]) => r === row && c === col)?.[2] ?? []),
    ...citedEvidence(figure.rows[row]?.[col] ?? ""),
  ];
  const own = rows.map(({ row }) => numbers.map(({ col }) => [...new Set(named(row, col))]));
  return {
    numbers: own,
    rows: rows.map(({ row }, i) => {
      const known = new Set(own[i]?.flat());
      return (figure.row_sources[row] ?? []).filter((id) => !known.has(id));
    }),
  };
}

/**
 * The only column that says anything beside the dates, or null when there are more or none. Numbers
 * alone say nothing without the name of their column, which a timeline leaves out.
 */
export function eventColumn(
  figure: Pick<Table, "columns" | "rows" | "verdict_column">,
): number | null {
  const [column, ...more] = filledColumns(figure);
  if (column === undefined || more.length || figure.verdict_column !== undefined) return null;
  const numbers = figure.rows.filter((row) => leadsWithNumber(row[column] ?? ""));
  return numbers.length * 2 > figure.rows.length ? null : column;
}

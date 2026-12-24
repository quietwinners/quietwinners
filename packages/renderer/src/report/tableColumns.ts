// Widths of the columns of a table on wide screens, where rows should be read without scrolling
// sideways. On phones tables change their form instead (TableScroll.tsx).

import { stripCitations } from "./cells.js";
import { compoundParts, fitWords, linePx, type Measure, unbroken } from "./fitText.js";
import { citePx } from "./model.js";

/** A column and its cells as they are written, with Markdown. */
export interface TableColumn {
  name: string;
  cells: readonly string[];
  /** Numbers, each on one line. */
  numeric?: boolean;
  /** Width (px) of what stands above the text of a cell and does not wrap, such as a verdict. */
  mark?: number;
  /** Source numbers behind the text of each cell, as printed. */
  cites?: readonly (readonly string[])[];
}

/**
 * What is done to a table that is too wide: its cells have less padding, then the names of its rows
 * wrap even when all of them are short, and at most the padding shrinks once more.
 */
export type TableTightness = "cells" | "names" | "most";

export interface TableFit {
  /** Least width (px) of every column, with its padding and line. */
  widths: number[];
  tight: TableTightness;
  /** Compound words wider than this (px) break between their parts, and ids anywhere (`fitWords`). */
  word: number;
}

// What a table has in the narrowest text column of a wide screen: 600px, less the 46px of the frame
// of its figure. In a wider one the columns share what is left by how much their cells say.
const TABLE_ROOM = 554;
// Padding on both sides of a cell and the line behind it, as in figures.css like all sizes here
const FRAME = 25;
const TIGHT_FRAMES: Readonly<Record<TableTightness, number>> = { cells: 17, names: 17, most: 13 };
// Text by where it stands: the name of a column, that of a row, or any other cell
const TEXT_PX = {
  head: (text) => linePx(text, 12.5, { bold: true }),
  name: (text) => linePx(text, 14, { bold: true }),
  cell: (text) => linePx(text, 14),
} as const satisfies Record<string, Measure>;
// Least widths of the columns of a table that nothing is done about
const TEXT_MIN = 112;
const VERDICT_MIN = 126;

// How far to tighten a table: the first of these that fits is taken. Columns of text keep `text` px
// if they say as much, which is five square characters a line and four in the end. A table that is
// too wide even then scrolls.
interface Step extends Omit<TableFit, "widths"> {
  text: number;
}
const LAST_STEP: Step = { tight: "most", text: 58, word: 72 };
const STEPS: readonly Step[] = [
  { tight: "cells", text: 70, word: Number.POSITIVE_INFINITY },
  { tight: "cells", text: 70, word: 118 },
  { tight: "names", text: 70, word: 118 },
  { tight: "names", text: 70, word: 90 },
  LAST_STEP,
];

const widest = (widths: readonly number[]) => Math.max(0, ...widths);
const sum = (widths: readonly number[]) => widths.reduce((all, width) => all + width, 0);
// With the line on the left
const tableWidth = (columns: readonly number[]) => sum(columns) + 1;
const pills = (cites: readonly string[] = []) => cites.map((no) => citePx(no, 14));

/** The text of a cell without source numbers and the marks of Markdown. */
const shownText = (cell: string) =>
  stripCitations(cell)
    .replace(/\[([^\]]+)\]\([^)\s]*\)/g, "$1")
    .replace(/\*\*|`/g, "");

/** Least width of a column with nothing done about it. */
function plainWidth(column: TableColumn, first: boolean, shortNames: boolean): number {
  const { name, numeric = false, mark = 0, cites } = column;
  const cells = column.cells.map(shownText);
  const line = first ? TEXT_PX.name : TEXT_PX.cell;
  const pieces = (text: string) => (numeric || (first && shortNames) ? [text] : unbroken(text));
  const content = widest([
    mark,
    ...(numeric ? [name] : unbroken(name)).map(TEXT_PX.head),
    ...cells.flatMap(pieces).map(line),
    // Source numbers stay together, on the line of the last word
    ...cells.map((cell, r) => line(pieces(cell).at(-1) ?? "") + sum(pills(cites?.[r]))),
  ]);
  return Math.max(content + FRAME, numeric ? 0 : mark ? VERDICT_MIN : TEXT_MIN);
}

/** The same in a tightened table, where cells have less padding and source numbers wrap. */
function tightWidth(column: TableColumn, first: boolean, shortNames: boolean, step: Step): number {
  const { name, numeric = false, mark = 0, cites } = column;
  const cells = column.cells.map(shownText);
  const line = first ? TEXT_PX.name : TEXT_PX.cell;
  const whole = numeric || (first && shortNames && step.tight === "cells");
  const content = widest([
    mark,
    ...fitWords(name, step.word, TEXT_PX.head),
    ...(whole ? cells.map(line) : cells.flatMap((cell) => fitWords(cell, step.word, line))),
    numeric ? 0 : Math.min(step.text, widest(cells.map(line))),
    // Two source numbers on a line
    ...(cites ?? []).map(pills).flatMap((px) => px.map((width, i) => width + (px[i + 1] ?? 0))),
  ]);
  return Math.ceil(content) + TIGHT_FRAMES[step.tight];
}

/**
 * How to fit a table into the text column of a wide screen when it is wider as it is: least widths
 * for its columns, so that text wraps between words and the table only scrolls when its words alone
 * are too wide. Undefined for tables that fit already. `shortNames` tells that the first column would
 * stay on one line.
 */
export function fitTable(
  columns: readonly TableColumn[],
  { shortNames }: { shortNames: boolean },
): TableFit | undefined {
  if (tableWidth(columns.map((column, i) => plainWidth(column, i === 0, shortNames))) <= TABLE_ROOM)
    return undefined;
  const widths = (step: Step) =>
    columns.map((column, i) => tightWidth(column, i === 0, shortNames, step));
  const step = STEPS.find((step) => tableWidth(widths(step)) <= TABLE_ROOM) ?? LAST_STEP;
  return { widths: widths(step), tight: step.tight, word: step.word };
}

/** Cuts a text of a tightened table where a `<wbr>` lets a line break (`compoundParts`). */
export const splitWords =
  ({ word }: TableFit, place: keyof typeof TEXT_PX) =>
  (text: string): string[] =>
    compoundParts(text, word, TEXT_PX[place]);

/**
 * Whether a table of dates has to be tightened. It has least widths of its own (`datedTableWidths`),
 * for which less padding is enough. `lines` are the dates if each stays on one line.
 */
export function tightDates(widths: readonly number[], lines: readonly string[]): boolean {
  const dates = widest(lines.map((date) => TEXT_PX.name(date) + FRAME));
  const [first = 0, ...others] = widths;
  return tableWidth([Math.max(first, dates), ...others]) > TABLE_ROOM;
}

// What the cells of a table say, as plain text.

import { CITE_CLUSTER_RE, textWidth } from "./coverModel.js";
import type { Table } from "./types.js";

/** Text without its citation marks, for places that do not render markdown. */
export function stripCitations(text: string): string {
  return text
    .replace(CITE_CLUSTER_RE, "")
    .replace(/\s+([\u3002\uff0c\u3001\uff1b\uff1a.,;:])/g, "$1")
    .trim();
}

// Ways to say that a cell has no content
const EMPTY_CELLS = new Set(["", "—", "–", "-", "none", "n/a"]);

/** Whether a table cell is blank or holds only a placeholder. Citations do not count. */
export function emptyCell(cell: string): boolean {
  return EMPTY_CELLS.has(stripCitations(cell).trim().toLowerCase());
}

/** Columns after the first that have something to say. */
export function filledColumns({ columns, rows }: Pick<Table, "columns" | "rows">): number[] {
  return columns.flatMap((_, col) =>
    col > 0 && rows.some((row) => !emptyCell(row[col] ?? "")) ? [col] : [],
  );
}

// The widest column of text gets this many times the room of the narrowest, at most
const SHARE_MAX = 2.4;

/**
 * Shares of the width for some columns of text, by how much their cells say. The square root keeps
 * the rows low without squeezing a column of short cells.
 */
export function columnShares({ rows }: Pick<Table, "rows">, columns: readonly number[]): number[] {
  const sizes = columns.map((col) => {
    const cells = rows.map((row) => row[col] ?? "").filter((cell) => !emptyCell(cell));
    const widths = cells.map((cell) => textWidth(stripCitations(cell)));
    return widths.reduce((sum, width) => sum + width, 0) / Math.max(cells.length, 1);
  });
  const least = Math.max(Math.min(...sizes), 1);
  return sizes.map((size) => Math.round(Math.min(Math.sqrt(size / least), SHARE_MAX) * 100) / 100);
}

/** Widest cell in a column of numbers (CJK characters count 2): one line in a narrow column. */
export const NUMBER_CELL_MAX = 16;

/** Whether a cell is one short line that starts with a number, like "6", "$8", or "71 photos". */
export function leadsWithNumber(cell: string): boolean {
  const text = stripCitations(cell).trim();
  return /^\P{L}*\d/u.test(text) && textWidth(text) <= NUMBER_CELL_MAX;
}

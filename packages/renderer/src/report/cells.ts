// What the cells of a table say, as plain text.

import { CITE_CLUSTER_RE, textWidth } from "./coverModel.js";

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

/** Widest cell in a column of numbers (CJK characters count 2): one line in a narrow column. */
export const NUMBER_CELL_MAX = 16;

/** Whether a cell is one short line that starts with a number, like "6", "$8", or "71 photos". */
export function leadsWithNumber(cell: string): boolean {
  const text = stripCitations(cell).trim();
  return /^\P{L}*\d/u.test(text) && textWidth(text) <= NUMBER_CELL_MAX;
}

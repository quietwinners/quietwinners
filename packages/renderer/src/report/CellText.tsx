import { RichText } from "./Citations.js";
import type { Table } from "./types.js";

/** What one cell of a table says: a quote letter by letter, anything else as Markdown. */
export function CellText({ figure, row, col }: { figure: Table; row: number; col: number }) {
  const text = figure.rows[row]?.[col] ?? "";
  const quoted = figure.quoted?.some(([r, c]) => r === row && c === col);
  return quoted ? text : <RichText markdown={text} inline />;
}

import { Fragment } from "react";

import { RichText } from "./Citations.js";
import type { Table } from "./types.js";

/** Plain text in pieces with a place to break between them. */
export function BreakableText({ parts }: { parts: readonly string[] }) {
  return parts.map((part, i) => (
    <Fragment key={i}>
      {i > 0 && <wbr />}
      {part}
    </Fragment>
  ));
}

/**
 * What one cell of a table says: a quote letter by letter, anything else as Markdown. `split` cuts it
 * where a line may break besides the usual places.
 */
export function CellText({
  figure,
  row,
  col,
  split,
}: {
  figure: Table;
  row: number;
  col: number;
  split?: (text: string) => readonly string[];
}) {
  const text = figure.rows[row]?.[col] ?? "";
  const quoted = figure.quoted?.some(([r, c]) => r === row && c === col);
  if (quoted) return split ? <BreakableText parts={split(text)} /> : text;
  return <RichText markdown={text} inline split={split} />;
}

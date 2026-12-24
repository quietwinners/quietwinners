import type { CSSProperties } from "react";

import { CellText } from "./CellText.js";
import { Cites, RichText } from "./Citations.js";
import { reportText } from "./lib/copy.js";
import { columnShares, emptyCell, filledColumns, groupCites, groupRows } from "./model.js";
import { ItemCites, LiftedCites, useLiftedCites } from "./Panel.js";
import { useChartEnv } from "./ReportContext.js";
import type { Table } from "./types.js";

/** Tells the lines of a row apart where the names of their columns stand in a legend on top. */
function ColumnMark({ at }: { at: number }) {
  return <span className="rq-mark" data-mark={at + 1} aria-hidden="true" />;
}

/** The names of some columns, written once above the rows, each with the mark its lines have. */
function ColumnNames({
  figure,
  columns,
  marked,
}: {
  figure: Table;
  columns: readonly number[];
  marked: boolean;
}) {
  if (!columns.some((col) => figure.columns[col])) return null;
  return (
    <div className="rq-names" aria-hidden="true">
      {columns.map((col, k) => (
        <span key={col} style={{ "--rq-col": k + 2 } as CSSProperties}>
          {marked && <ColumnMark at={k} />}
          {figure.columns[col]}
        </span>
      ))}
    </div>
  );
}

/** The name of a column in front of a cell, for screen readers, which do not see the names on top. */
function SpokenName({ name }: { name: string | undefined }) {
  const { locale } = useChartEnv();
  return name ? (
    <span className="sr-only">
      {name}
      {reportText(locale)("punct.colon")}
    </span>
  ) : null;
}

/** The title of step `n` without its number, which stands beside it already. May leave nothing. */
function stepTitle(cell: string, n: number): string {
  const number = /^\s*(\d+)(?:[.)]\s+|[.)]?\s*$)/.exec(cell);
  return number && Number(number[1]) === n ? cell.slice(number[0].length) : cell;
}

/**
 * Table with rows in order, drawn as numbered steps. The first cell names the step, unless it only
 * counts. The others stand below in columns, or one below the other on phones.
 */
export function StepsList({ figure }: { figure: Table }) {
  const columns = filledColumns(figure);
  const marked = columns.length > 1;
  const widths = columnShares(figure, columns).map((share) => `minmax(0, ${share}fr)`);
  return (
    <div className="rq-steps" style={{ "--rq-cols": widths.join(" ") } as CSSProperties}>
      <ColumnNames figure={figure} columns={columns} marked={marked} />
      <ol>
        {figure.rows.map((row, r) => {
          const title = stepTitle(row[0] ?? "", r + 1);
          const filled = columns.filter((col) => !emptyCell(row[col] ?? ""));
          const cites = <ItemCites refs={figure.row_sources[r] ?? []} />;
          return (
            <li key={r} className="rq-step">
              <span className="rq-step-n" aria-hidden="true">
                {r + 1}
              </span>
              {title && (
                <p className="rq-step-title">
                  <b>
                    <RichText markdown={title} inline />
                  </b>
                  {!filled.length && cites}
                </p>
              )}
              {filled.map((col) => {
                const k = columns.indexOf(col);
                return (
                  <p
                    key={col}
                    className="rq-step-cell"
                    style={{ "--rq-col": k + 2 } as CSSProperties}
                  >
                    {marked && <ColumnMark at={k} />}
                    <span>
                      <SpokenName name={figure.columns[col]} />
                      <CellText figure={figure} row={r} col={col} />
                      {col === filled.at(-1) && cites}
                    </span>
                  </p>
                );
              })}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/**
 * Table with `row_groups`, drawn as a list per group, in the order the groups first appear. The
 * first cell names a row, the next column is its text, and the rest follow in small print, a line
 * for each, with the mark that its name has on top.
 */
export function GroupedRows({ figure }: { figure: Table }) {
  const { numbers } = useChartEnv();
  const lifted = useLiftedCites();
  const [main, ...rest] = filledColumns(figure);
  const rowCites = (r: number) => figure.row_sources[r] ?? [];
  return (
    <div className="rq-groups">
      <ColumnNames figure={figure} columns={rest} marked />
      {groupRows(figure.row_groups ?? []).map((group) => {
        const cites = groupCites(group.rows.map(rowCites), lifted, numbers);
        return (
          <section key={group.name} className="rq-group">
            <h4>
              {group.name}
              <Cites refs={cites} />
              <span>{group.rows.length}</span>
            </h4>
            <LiftedCites ids={cites}>
              <ol>
                {group.rows.map((r) => {
                  const row = figure.rows[r] ?? [];
                  const has = (col: number | undefined) =>
                    col !== undefined && !emptyCell(row[col] ?? "");
                  const last = rest.filter(has).at(-1);
                  const own = <ItemCites refs={rowCites(r)} />;
                  return (
                    <li
                      key={r}
                      className="rq-group-row"
                      data-hl={r === figure.highlight_row || undefined}
                    >
                      <span className="rq-group-name">
                        <RichText markdown={row[0] ?? ""} inline />
                      </span>
                      <div className="rq-group-body">
                        {main !== undefined && has(main) && (
                          <p>
                            <CellText figure={figure} row={r} col={main} />
                            {last === undefined && own}
                          </p>
                        )}
                        {rest.map(
                          (col, k) =>
                            has(col) && (
                              <p key={col} className="rq-group-meta">
                                <ColumnMark at={k} />
                                <span>
                                  <SpokenName name={figure.columns[col]} />
                                  <CellText figure={figure} row={r} col={col} />
                                  {col === last && own}
                                </span>
                              </p>
                            ),
                        )}
                        {last === undefined && !has(main) && own}
                      </div>
                    </li>
                  );
                })}
              </ol>
            </LiftedCites>
          </section>
        );
      })}
    </div>
  );
}

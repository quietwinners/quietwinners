import { CellText } from "./CellText.js";
import { Cites, RichText } from "./Citations.js";
import { reportText } from "./lib/copy.js";
import { emptyCell, groupCites, groupRows } from "./model.js";
import { ItemCites, LiftedCites, useLiftedCites } from "./Panel.js";
import { useChartEnv } from "./ReportContext.js";
import type { CheckResult, Table } from "./types.js";
import { CHECK_COPY } from "./vocab.js";

// Signs before the words, so that results are not told apart by color alone
const CHECK_SIGNS: Record<CheckResult, string> = { match: "✓", mismatch: "✗", untested: "?" };

export function CheckMark({ result }: { result: CheckResult }) {
  const { locale } = useChartEnv();
  return (
    <span className="rq-check" data-result={result}>
      <span aria-hidden="true">{CHECK_SIGNS[result]}</span>
      {CHECK_COPY[result][locale]}
    </span>
  );
}

/** The title of step `n` without the number it may start with, which stands beside it already. */
function stepTitle(cell: string, n: number): string {
  const number = /^\s*(\d+)[.)]\s+/.exec(cell);
  return number && Number(number[1]) === n ? cell.slice(number[0].length) : cell;
}

/**
 * Table with rows in order, drawn as numbered steps: the first cell names the step and the other
 * filled cells follow, one per line, after their column names.
 */
export function StepsList({ figure }: { figure: Table }) {
  const { locale } = useChartEnv();
  const colon = reportText(locale)("punct.colon");
  return (
    <ol className="rq-steps">
      {figure.rows.map((row, r) => {
        const filled = row
          .map((cell, col) => ({ cell, col }))
          .filter(({ cell, col }) => col > 0 && !emptyCell(cell));
        const check = figure.checks?.[r];
        return (
          <li key={r} className="rq-step">
            <span className="rq-step-n" aria-hidden="true">
              {r + 1}
            </span>
            <div className="rq-step-body">
              <p className="rq-step-title">
                <b>
                  <RichText markdown={stepTitle(row[0] ?? "", r + 1)} inline />
                </b>
                {check && <CheckMark result={check} />}
                {!filled.length && <ItemCites refs={figure.row_sources[r] ?? []} />}
              </p>
              {filled.map(({ col }, k) => (
                <p key={col} className="rq-step-line">
                  <span className="rq-step-label">
                    {figure.columns[col]}
                    {colon}
                  </span>
                  <span>
                    <CellText figure={figure} row={r} col={col} />
                    {k === filled.length - 1 && <ItemCites refs={figure.row_sources[r] ?? []} />}
                  </span>
                </p>
              ))}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * Table with `row_groups`, drawn as a list per group, in the order the groups first appear. The
 * first cell names a row, the next filled one is its text, and the rest follow in small print.
 */
export function GroupedRows({ figure }: { figure: Table }) {
  const { locale, numbers } = useChartEnv();
  const lifted = useLiftedCites();
  const colon = reportText(locale)("punct.colon");
  const rowCites = (r: number) => figure.row_sources[r] ?? [];
  return (
    <div className="rq-groups">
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
                  const filled = row
                    .map((cell, col) => ({ cell, col }))
                    .filter(({ cell, col }) => col > 0 && !emptyCell(cell));
                  const [main, ...rest] = filled;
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
                        {main && (
                          <p>
                            <CellText figure={figure} row={r} col={main.col} />
                            {!rest.length && <ItemCites refs={figure.row_sources[r] ?? []} />}
                          </p>
                        )}
                        {rest.map(({ col }, k) => (
                          <p key={col} className="rq-group-meta">
                            <span>
                              {figure.columns[col]}
                              {colon}
                            </span>
                            <CellText figure={figure} row={r} col={col} />
                            {k === rest.length - 1 && (
                              <ItemCites refs={figure.row_sources[r] ?? []} />
                            )}
                          </p>
                        ))}
                        {!main && <ItemCites refs={figure.row_sources[r] ?? []} />}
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

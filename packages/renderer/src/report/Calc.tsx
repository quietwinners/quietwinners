import { Fragment } from "react";

import { Cites } from "./Citations.js";
import { amountText, type FootnoteLayout, groupCites, joinAmount } from "./model.js";
import { ItemCites, LiftedCites, useLiftedCites } from "./Panel.js";
import { useChartEnv } from "./ReportContext.js";
import { FootMark } from "./StatusMark.js";
import type { Figure, FigureStatus } from "./types.js";
import { QUALIFIER_COPY, type ReportLocale } from "./vocab.js";

type Calc = Extract<Figure, { type: "calc" }>;
type CalcRow = Calc["rows"][number];

const OP_GLYPHS: Readonly<Record<CalcRow["ops"][number], string>> = {
  "+": "+",
  "-": "−",
  "*": "×",
  "/": "÷",
};

/** A number as printed in a calculation, such as "about $20/month". */
function amount(
  value: Pick<CalcRow["result"], "value" | "unit" | "per" | "currency" | "qualifier">,
  locale: ReportLocale,
): string {
  const text = joinAmount(
    amountText(
      { value: value.value, unit: value.unit, per: value.per, currency: value.currency },
      locale,
      "card",
    ),
  );
  const word = QUALIFIER_COPY[value.qualifier][locale];
  return word ? `${word} ${text}` : text;
}

/**
 * Calculations, one per row: the inputs with operators between them, worked out strictly from left
 * to right, then the result. A single row can leave its name to the title of the figure.
 */
export function CalcRows({ figure, foot }: { figure: Calc; foot: FootnoteLayout<FigureStatus> }) {
  const { locale, numbers } = useChartEnv();
  const lifted = useLiftedCites();
  return (
    <ol className="rq-calc">
      {figure.rows.map((row, r) => {
        // Constants, such as 12 months a year, have no sources. They are left out here, or no
        // source would count as shared by all.
        const cites = groupCites(
          row.terms.filter((term) => term.source.length > 0).map((term) => term.source),
          lifted,
          numbers,
        );
        return (
          <li key={r} className="rq-calc-row">
            {(row.name || cites.length > 0) && (
              <p className="rq-calc-name">
                {row.name}
                <Cites refs={cites} />
              </p>
            )}
            <LiftedCites ids={cites}>
              <div className="rq-calc-eq">
                {row.terms.map((term, i) => {
                  const op = i > 0 ? row.ops[i - 1] : undefined;
                  return (
                    <Fragment key={i}>
                      {op && <span className="rq-calc-op">{OP_GLYPHS[op]}</span>}
                      <span className="rq-calc-term">
                        <b>{amount(term, locale)}</b>
                        <span>
                          {term.label}
                          <FootMark layout={foot} status={term.status} locale={locale} />
                          <ItemCites refs={term.source} />
                        </span>
                      </span>
                    </Fragment>
                  );
                })}
                <span className="rq-calc-op">=</span>
                <span className="rq-calc-term" data-result="">
                  <b>{amount(row.result, locale)}</b>
                  <span>{row.result.label}</span>
                </span>
              </div>
            </LiftedCites>
          </li>
        );
      })}
    </ol>
  );
}

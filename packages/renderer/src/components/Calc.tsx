// Visual calculation strip (operand op operand = result) for CalcFigure.

import { Fragment } from "react";

import { useRenderer } from "../i18n.js";
import { amountText } from "../model.js";
import type { CalcFigure } from "../types.js";
import { CiteChips, FigureText } from "./CiteChips.js";

function displayOp(op?: string): string {
  switch (op) {
    case "*":
    case "x":
      return "\u00D7";
    case "/":
      return "\u00F7";
    case "+":
      return "+";
    case "-":
      return "\u2212";
    default:
      return op || "\u00D7";
  }
}

export function CalcView({ figure }: { figure: CalcFigure }) {
  const { locale } = useRenderer();
  return (
    <div className="rq-calc">
      {figure.formula ? (
        <div className="rq-calc-formula">
          <code>{figure.formula}</code>
        </div>
      ) : null}
      <div className="rq-calc-strip">
        {figure.inputs.map((inp, idx) => (
          <Fragment key={idx}>
            {idx > 0 ? (
              <span className="rq-calc-op" aria-hidden="true">
                {displayOp(figure.ops?.[idx - 1])}
              </span>
            ) : null}
            <div className="rq-calc-card">
              <div className="rq-calc-label">{inp.label}</div>
              <div className="rq-calc-val">{amountText(inp, locale, true)}</div>
              {inp.note || inp.refs?.length ? (
                <div className="rq-calc-note">
                  {inp.note ? <FigureText text={inp.note} /> : null}
                  <CiteChips ids={inp.refs} />
                </div>
              ) : null}
            </div>
          </Fragment>
        ))}

        <span className="rq-calc-op rq-calc-op--eq" aria-hidden="true">
          =
        </span>

        <div className="rq-calc-card rq-calc-card--result">
          <div className="rq-calc-label">{figure.result.label}</div>
          <div className="rq-calc-val">{amountText(figure.result, locale, true)}</div>
          {figure.result.note || figure.result.refs?.length ? (
            <div className="rq-calc-note">
              {figure.result.note ? <FigureText text={figure.result.note} /> : null}
              <CiteChips ids={figure.result.refs} />
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

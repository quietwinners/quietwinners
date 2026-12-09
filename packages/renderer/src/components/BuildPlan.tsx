// Phased build plan timeline / Gantt bar view for BuildPlanFigure.

import { useRenderer } from "../i18n.js";
import { amountText, planBars } from "../model.js";
import type { BuildPlanFigure } from "../types.js";
import { CiteChips, FigureText } from "./CiteChips.js";

export function BuildPlan({ figure }: { figure: BuildPlanFigure }) {
  const { locale, t } = useRenderer();
  if (!figure.phases || figure.phases.length === 0) {
    return <p className="rq-empty">{t("figure.noData")}</p>;
  }

  const unit = figure.unit ?? "weeks";
  const { bars, totalSpan } = planBars(figure.phases);
  const totalText = figure.total
    ? amountText(
        {
          value: figure.total.value,
          low: figure.total.low,
          high: figure.total.high,
          unit: figure.total.unit ?? unit,
        },
        locale,
        false,
      )
    : amountText({ value: Math.round(totalSpan * 10) / 10, unit }, locale, false);

  return (
    <div className="rq-plan">
      <div className="rq-plan-head">
        <span className="rq-plan-total-label">{t("figure.total")}</span>
        <strong className="rq-plan-total-val">{totalText}</strong>
      </div>

      <ol className="rq-plan-list">
        {bars.map((phase, idx) => {
          const leftPct = (phase.startNorm / totalSpan) * 100;
          const widthPct = Math.max(6, (phase.durNorm / totalSpan) * 100);
          const spanText = amountText(
            {
              value: phase.duration,
              low: phase.low,
              high: phase.high,
              unit: phase.unit ?? unit,
            },
            locale,
            false,
          );
          return (
            <li key={idx} className="rq-plan-row">
              <div className="rq-plan-meta">
                <div className="rq-plan-label-row">
                  <span className="rq-plan-step">{idx + 1}</span>
                  <span className="rq-plan-name">{phase.label}</span>
                  {phase.owner ? <span className="rq-plan-owner">{phase.owner}</span> : null}
                  <span className="rq-plan-dur">{spanText}</span>
                </div>
                {phase.deliverable || phase.note || phase.refs?.length ? (
                  <p className="rq-plan-desc">
                    {phase.deliverable ? <FigureText text={phase.deliverable} /> : null}
                    {phase.deliverable && phase.note ? " \u2014 " : null}
                    {phase.note ? <FigureText text={phase.note} /> : null}
                    <CiteChips ids={phase.refs} />
                  </p>
                ) : null}
              </div>

              <div className="rq-plan-track" aria-hidden="true">
                <div
                  className="rq-plan-bar"
                  style={{
                    left: `${Math.min(94, leftPct)}%`,
                    width: `${Math.min(100 - leftPct, widthPct)}%`,
                  }}
                />
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

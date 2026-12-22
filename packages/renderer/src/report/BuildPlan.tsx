import { RichText } from "./Citations.js";
import { reportText } from "./lib/copy.js";
import {
  listText,
  type PlanBar,
  planBars,
  planSpanText,
  planTotal,
  planTotalPartial,
} from "./model.js";
import { ItemCites } from "./Panel.js";
import { useChartEnv } from "./ReportContext.js";
import type { BuildPlan, PlanRow } from "./types.js";
import type { ReportLocale } from "./vocab.js";

/**
 * What stands at the right of a step: how long it takes, how long to wait for others, or the
 * condition it waits for. `soft` marks the last two, which are printed in grey. Steps saved without
 * a time or a condition get an empty text, or just "Wait".
 */
export function rowWhen(row: PlanRow, locale: ReportLocale): { text: string; soft: boolean } {
  const t = reportText(locale);
  if (row.kind === "gate") return { text: row.condition ?? "", soft: true };
  const time = row.time ? planSpanText(row.time, locale) : "";
  if (row.kind === "wait") return { text: time ? t("Wait {time}", { time }) : t("Wait"), soft: true };
  return { text: time, soft: false };
}

/**
 * Bar of a step, solid up to the lower bound and lighter up to the upper one. One far longer than
 * the others (`over`) fills the scale and fades out at its end.
 */
function Bar({ bar }: { bar: Exclude<PlanBar, null> }) {
  if ("over" in bar)
    return (
      <span className="rq-plan-bar" data-over aria-hidden="true">
        <i />
      </span>
    );
  return (
    <span className="rq-plan-bar" aria-hidden="true">
      <i data-part="low" style={{ width: `${bar.low}%` }} />
      {bar.high > bar.low && (
        <i data-part="high" style={{ left: `${bar.low}%`, width: `${bar.high - bar.low}%` }} />
      )}
    </span>
  );
}

/**
 * Build plan: the steps from starting work to the first payment, in order. Steps of work have a bar
 * on a shared scale; waits and conditions are only words. The total adds up the steps with a time,
 * and says so when some have none.
 */
export function BuildPlanBody({ figure }: { figure: BuildPlan }) {
  const { locale } = useChartEnv();
  const t = reportText(locale);
  const bars = planBars(figure.rows);
  const total = planTotal(figure.rows);
  return (
    <div className="rq-plan">
      <div>
        <ol className="rq-plan-rows">
          {figure.rows.map((row, i) => {
            const when = rowWhen(row, locale);
            const bar = bars[i];
            return (
              <li key={i}>
                <span className="rq-plan-n" aria-hidden="true">
                  {i + 1}
                </span>
                <p>
                  <RichText markdown={row.text} inline />
                  <ItemCites refs={row.source} />
                </p>
                {/* Left out when empty: narrow containers put it on a line of its own */}
                {(bar || when.text) && (
                  <span className="rq-plan-when" data-soft={when.soft || undefined}>
                    {bar && <Bar bar={bar} />}
                    <span className="rq-plan-time">
                      <RichText markdown={when.text} inline />
                    </span>
                  </span>
                )}
              </li>
            );
          })}
        </ol>
        {total && (
          <div className="rq-plan-total">
            <span className="rq-plan-n" aria-hidden="true" />
            <p>{planTotalPartial(figure.rows) ? t("Total of the timed steps") : t("Total")}</p>
            <span className="rq-plan-when">
              <span className="rq-plan-time">{planSpanText(total, locale)}</span>
            </span>
          </div>
        )}
      </div>

      {figure.not_in_first.length > 0 && (
        <p className="rq-plan-skip">
          {t("Not in the first version: {list}", { list: listText(figure.not_in_first, locale) })}
        </p>
      )}
    </div>
  );
}

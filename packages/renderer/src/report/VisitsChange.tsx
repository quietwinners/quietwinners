import type { ReactNode } from "react";

import { visitsChangeAmount } from "./coverModel.js";
import { reportParts, reportText } from "./lib/copy.js";
import type { CoverVisitsChange } from "./lib/visitsTrend.js";
import { useChartEnv } from "./ReportContext.js";

/**
 * Growth of the visits, as in "↑ 48% vs prior 3 months". With only three to five months measured it
 * compares the last month with the first. Word order, spacing, and the arrow of a flat trend differ
 * by language, so they are left to the `visits.change*` messages.
 */
export function VisitsChange({ change }: { change: CoverVisitsChange }) {
  const { locale } = useChartEnv();
  const t = reportText(locale);
  const { dir, amount } = visitsChangeAmount(change.ratio, locale);
  const basis =
    change.basis === "span" ? t("in {n} months", { n: change.months }) : t("vs prior 3 months");
  const arrow = dir === "up" ? "↑" : dir === "down" ? "↓" : "→";
  // Flat has a message of its own: Chinese joins both parts there, but sets a number apart
  const line = reportParts<ReactNode>(locale)(
    amount ? "visits.changeLine" : "visits.changeLineFlat",
    {
      change: (
        <b key="change">
          {amount ? t("visits.changeAmount", { arrow, amount }) : t("visits.changeFlat")}
        </b>
      ),
      basis: (
        <span key="basis" className="rq-fact-change-basis">
          {basis}
        </span>
      ),
    },
  );
  return (
    <p className="rq-fact-change" data-dir={dir}>
      {line}
    </p>
  );
}

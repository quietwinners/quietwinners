import type { CSSProperties } from "react";

import { shortDate, sparkLine } from "./coverModel.js";
import type { CoverVisitsTrend } from "./lib/visitsTrend.js";
import type { ReportLocale } from "./vocab.js";

/**
 * Small line of monthly visits on a scale from 0. The drawing is stretched to its container, so the
 * dot on the last month is an element of its own and stays round. `axis` writes the first and the
 * last month below the line.
 */
export function SparkPlot({
  trend,
  locale,
  axis = true,
  lead = 0,
}: {
  trend: Pick<CoverVisitsTrend, "from" | "to" | "shape">;
  locale: ReportLocale;
  axis?: boolean;
  /** Months at the start without a reading, drawn as a flat grey line. */
  lead?: number;
}) {
  const { line, base, startX } = sparkLine(trend.shape, lead);
  return (
    <>
      <span className="rq-spark-plot">
        <svg viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true">
          <path className="rq-spark-area" d={`${line}L100 30L${startX} 30Z`} />
          {base && <path className="rq-spark-base" d={base} vectorEffect="non-scaling-stroke" />}
          <path className="rq-spark-line" d={line} vectorEffect="non-scaling-stroke" />
        </svg>
        <i
          className="rq-spark-dot"
          style={{ "--rq-spark-y": 1 - (trend.shape.at(-1) ?? 0) } as CSSProperties}
        />
      </span>
      {axis && (
        <span className="rq-spark-ax" aria-hidden="true">
          <span>{shortDate(trend.from, locale)}</span>
          <span>{shortDate(trend.to, locale)}</span>
        </span>
      )}
    </>
  );
}

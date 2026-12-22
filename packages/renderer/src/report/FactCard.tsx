import type { ReactNode } from "react";

import { coverFacts, type Fact, markable } from "./factModel.js";
import { reportText } from "./lib/copy.js";
import { useReport, type VisitsTrend } from "./ReportContext.js";
import { FactMark } from "./StatusMark.js";
import { VisitsChange } from "./VisitsChange.js";

/** Parts of the card that can be clicked. Whoever draws the card supplies them. */
export interface FactSlots {
  /** Source numbers after the label. */
  cites: (refs: readonly string[]) => ReactNode;
  /** The value. `body` is its text with the footnote mark. */
  value: (fact: Fact, body: ReactNode, className: string, inline: boolean) => ReactNode;
  /** The small line beside the monthly visits. */
  spark: (trend: VisitsTrend) => ReactNode;
}

/**
 * The key facts: a row of numbers, and below it a few facts in words. factModel.ts decides what
 * they say. Popovers and Markdown only come in through `slots`, so that a page can draw the card
 * without loading either.
 */
export function FactCard({ slots }: { slots: FactSlots }) {
  const { report, locale, visitsTrend } = useReport();
  const t = reportText(locale);
  const facts = coverFacts(report, locale);
  if (!facts) return null;
  const { row, lines, layout, foot, visits, sizing } = facts;
  const trend = visits ? visitsTrend : null;
  // Values that are self-reported, estimated, or inferred carry a footnote mark
  const body = (fact: Fact) => {
    const status = markable(fact);
    return (
      <>
        {fact.value}
        {status && <FactMark layout={layout} status={status} locale={locale} />}
      </>
    );
  };
  const head = (fact: Fact) => (
    <div className="rq-fact-head">
      <span className="rq-fact-label">{fact.label}</span>
      {slots.cites(fact.refs)}
    </div>
  );

  return (
    <section className="rq-facts" aria-label={t("Key facts")}>
      <div className="rq-facts-card">
        {row.length > 0 && (
          <div className="rq-facts-row" style={sizing}>
            {row.map((fact, index) => (
              <div
                key={fact.key}
                className="rq-fact"
                data-fact={fact.key}
                data-span-narrow={row.length % 2 === 1 && index === row.length - 1 ? "" : undefined}
              >
                {head(fact)}
                <div
                  className="rq-fact-main"
                  data-trend={fact === visits && trend ? "" : undefined}
                >
                  {slots.value(fact, body(fact), "rq-fact-value", false)}
                  {fact === visits && trend && slots.spark(trend)}
                </div>
                {fact === visits && trend?.change && <VisitsChange change={trend.change} />}
                {fact.note && <p className="rq-fact-note">{fact.note}</p>}
              </div>
            ))}
          </div>
        )}
        {lines.length > 0 && (
          <div className="rq-facts-lines">
            {lines.map((fact) => (
              <div key={fact.key} className="rq-fact-line" data-fact={fact.key}>
                {head(fact)}
                <div className="rq-fact-text">
                  {slots.value(fact, body(fact), "rq-fact-answer", true)}
                  {fact.note && <p className="rq-fact-note">{fact.note}</p>}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      {foot && <p className="rq-facts-foot">{foot}</p>}
    </section>
  );
}

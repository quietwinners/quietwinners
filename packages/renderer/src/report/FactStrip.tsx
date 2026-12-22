import type { ReactNode } from "react";

import { Cites, RichText } from "./Citations.js";
import { FactCard, type FactSlots } from "./FactCard.js";
import type { Fact } from "./factModel.js";
import { reportText } from "./lib/copy.js";
import { formatDate, TRAFFIC_BLOCK_ID } from "./model.js";
import { PopoverButton } from "./Popover.js";
import { useReport, type VisitsTrend } from "./ReportContext.js";
import { SparkPlot } from "./SparkPlot.js";
import { StatusMark } from "./StatusMark.js";
import { Link } from "./ui.js";
import { STATUS_COPY } from "./vocab.js";

/** In the report, source numbers, values, and the visits line of the key facts can be clicked. */
const REPORT_SLOTS: FactSlots = {
  cites: (refs) => <Cites refs={refs} />,
  value: (fact, body, className, inline) => (
    <FactValue fact={fact} className={className} inline={inline}>
      {body}
    </FactValue>
  ),
  spark: (trend) => <VisitsSpark trend={trend} />,
};

export function FactStrip() {
  return <FactCard slots={REPORT_SLOTS} />;
}

/** A value; a button for its popover if there is a basis to show, plain text otherwise. */
function FactValue({
  fact,
  className,
  inline,
  children,
}: {
  fact: Fact;
  className: string;
  inline: boolean;
  children: ReactNode;
}) {
  const muted = fact.muted ? "" : undefined;
  if (!fact.basis || !fact.status)
    return (
      <span className={className} data-muted={muted}>
        {children}
      </span>
    );
  return (
    <PopoverButton
      className={className}
      inline={inline}
      trigger={{ "data-muted": muted }}
      content={() => <FactBasis fact={fact} />}
    >
      {children}
    </PopoverButton>
  );
}

/** Where a value comes from: its status, the reasoning with its sources, and its date. */
function FactBasis({ fact }: { fact: Fact }) {
  const { locale } = useReport();
  const t = reportText(locale);
  if (!fact.status) return null;
  const help = STATUS_COPY[fact.status].help;
  return (
    <>
      <div className="rq-pop-head">
        <StatusMark status={fact.status} locale={locale} />
      </div>
      {help && <p className="rq-pop-meta">{help[locale]}</p>}
      {fact.extra && (
        <p className="rq-pop-extra">
          <span>{fact.extra.label}</span>
          {fact.extra.text}
        </p>
      )}
      <div className="rq-pop-body">
        <RichText markdown={fact.basis ?? ""} inline />
        <Cites refs={fact.basisRefs ?? fact.refs} />
      </div>
      {fact.asOf && (
        <p className="rq-pop-meta">
          {t("Figure as of {date}", { date: formatDate(fact.asOf, locale) })}
        </p>
      )}
    </>
  );
}

/** Small line of the months up to the one shown as monthly visits. Opens the full chart. */
function VisitsSpark({ trend }: { trend: VisitsTrend }) {
  const { locale, hrefFor } = useReport();
  const t = reportText(locale);
  return (
    <Link
      className="rq-spark"
      to={hrefFor(trend.chapter ?? "growth", `fig-${TRAFFIC_BLOCK_ID}`)}
      aria-label={t("Monthly visits from {from} to {to}; opens the full chart", {
        from: formatDate(trend.from, locale),
        to: formatDate(trend.to, locale),
      })}
    >
      <SparkPlot trend={trend} locale={locale} lead={trend.lead} />
    </Link>
  );
}

import {
  CircleDollarSign,
  Globe,
  type LucideIcon,
  Newspaper,
  Package,
  TrendingUp,
} from "lucide-react";
import type { CSSProperties, ReactNode } from "react";

import { Cites, RichText } from "./Citations.js";
import { reportText } from "./lib/copy.js";
import { citedIds, formatDate, shortDate } from "./model.js";
import { useReport } from "./ReportContext.js";
import type { ReportDocument } from "./types.js";
import { type ReportLocale, TIMELINE_KIND_COPY } from "./vocab.js";

export type MomentKind = ReportDocument["timeline"][number]["kind"];

// Icon and color of each kind of event, the same in every report
export const KIND_ICON: Record<MomentKind, LucideIcon> = {
  identity: Globe,
  product: Package,
  deal: CircleDollarSign,
  growth: TrendingUp,
  public: Newspaper,
};

export const KIND_COLOR: Record<MomentKind, string> = {
  product: "var(--rq-cat-1)",
  deal: "var(--rq-cat-2)",
  growth: "var(--rq-cat-3)",
  public: "var(--rq-cat-4)",
  identity: "var(--rq-cat-5)",
};

/** One event of the timeline. */
export interface Moment {
  kind: MomentKind;
  /** `YYYY-MM-DD`, `YYYY-MM`, or `YYYY`. Without a date the timing note is written in its place. */
  date: string | null;
  timingNote: string | null;
  /** What happened, with its source numbers. */
  body: ReactNode;
}

type Row =
  | { type: "year"; year: string; lead: boolean }
  | { type: "asof" }
  | { type: "event"; moment: Moment; index: number; future: boolean };

/**
 * A vertical timeline grouped by year. Events after `asOf`, the research date, have hollow nodes
 * and follow a line that gives this date. Events are drawn in the order given, so one without a
 * date stays with the event before it.
 */
export function MomentsTimeline({
  label,
  moments,
  asOf,
  locale,
}: {
  label: string;
  moments: readonly Moment[];
  asOf: string | null;
  locale: ReportLocale;
}) {
  const t = reportText(locale);
  if (!moments.length) return null;
  const kindLabel = (kind: MomentKind) => TIMELINE_KIND_COPY[kind][locale];
  const kinds = [...new Set(moments.map((moment) => moment.kind))];
  const rows: Row[] = [];
  let year: string | null = null;
  let asOfShown = false;
  moments.forEach((moment, index) => {
    const at = moment.date ? moment.date.slice(0, 4) : null;
    const future = !!moment.date && !!asOf && moment.date > asOf;
    if (at && at !== year) {
      year = at;
      rows.push({ type: "year", year: at, lead: !rows.some((row) => row.type === "event") });
    }
    if (future && !asOfShown) {
      asOfShown = true;
      rows.push({ type: "asof" });
    }
    rows.push({ type: "event", moment, index, future });
  });
  const events = rows.filter((row) => row.type === "event");
  const first = events[0];
  const last = events.at(-1);
  return (
    <section className="rq-timeline" aria-label={label}>
      <div className="rq-timeline-head">
        <h3 className="rq-label">{label}</h3>
        <ul className="rq-timeline-legend">
          {kinds.map((kind) => {
            const Icon = KIND_ICON[kind];
            return (
              <li key={kind} style={{ "--kind": KIND_COLOR[kind] } as CSSProperties}>
                <Icon aria-hidden="true" strokeWidth={1.8} />
                {kindLabel(kind)}
              </li>
            );
          })}
        </ul>
      </div>
      <ol className="rq-timeline-list">
        {rows.map((row) => {
          if (row.type === "year")
            return (
              <li
                key={`y-${row.year}`}
                className="rq-timeline-year"
                data-lead={row.lead || undefined}
              >
                <span className="rq-timeline-date">{row.year}</span>
                <span className="rq-timeline-rail" aria-hidden="true" />
              </li>
            );
          if (row.type === "asof")
            return (
              <li key="asof" className="rq-timeline-asof">
                <span />
                <span className="rq-timeline-rail" aria-hidden="true" />
                <span>{t("Data as of {date}", { date: formatDate(asOf, locale) })}</span>
              </li>
            );
          const { moment, future } = row;
          const Icon = KIND_ICON[moment.kind];
          const date = moment.date ? shortDate(moment.date, locale) : moment.timingNote;
          return (
            <li
              key={`e-${row.index}`}
              className="rq-timeline-item"
              style={{ "--kind": KIND_COLOR[moment.kind] } as CSSProperties}
              data-future={future || undefined}
              data-first={row === first || undefined}
              data-last={row === last || undefined}
            >
              {date ? <time className="rq-timeline-date">{date}</time> : <span />}
              <span className="rq-timeline-rail" aria-hidden="true">
                <span className="rq-timeline-node">
                  <Icon strokeWidth={1.8} />
                </span>
              </span>
              <div className="rq-timeline-body">
                <p className="rq-timeline-event">
                  <span className="sr-only">{kindLabel(moment.kind)}: </span>
                  {moment.body}
                </p>
                {moment.date && moment.timingNote && (
                  <p className="rq-timeline-note">{moment.timingNote}</p>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** The events of the report, with their sources. */
export function KeyMoments() {
  const { report, locale } = useReport();
  const t = reportText(locale);
  return (
    <MomentsTimeline
      label={t("Key moments")}
      locale={locale}
      asOf={report.run_date}
      moments={report.timeline.map((event) => ({
        kind: event.kind,
        date: event.date || null,
        timingNote: event.timing_note || null,
        body: (
          <>
            <RichText markdown={event.event} inline />
            <Cites refs={event.sources.filter((id) => !citedIds(event.event).includes(id))} />
          </>
        ),
      }))}
    />
  );
}

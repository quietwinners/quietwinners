import {
  CircleDollarSign,
  Globe,
  type LucideIcon,
  Newspaper,
  Package,
  TrendingUp,
} from "lucide-react";
import { type CSSProperties, type ReactNode, useId, useRef } from "react";

import { Cites, RichText } from "./Citations.js";
import { glideRows } from "./glideRows.js";
import { reportText } from "./lib/copy.js";
import { citedIds, formatDate, shortDate } from "./model.js";
import { type MomentKind, momentKinds, momentRows } from "./momentModel.js";
import { useReport } from "./ReportContext.js";
import { SmoothScrollContainer, type SmoothScrollContainerRef } from "./ui.js";
import { type ReportLocale, TIMELINE_KIND_COPY } from "./vocab.js";

export type { MomentKind };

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

const kindStyle = (kind: MomentKind) => ({ "--kind": KIND_COLOR[kind] }) as CSSProperties;

/**
 * Buttons for one kind of event each, and one for all of them. They tell readers what the icons
 * mean as well: an icon has its color while its events are shown. The current kind can be pressed
 * again to go back to all.
 */
function KindFilter({
  kinds,
  kind,
  onKind,
  controls,
  locale,
}: {
  kinds: readonly MomentKind[];
  kind: MomentKind | null;
  onKind: (kind: MomentKind | null) => void;
  /** Id of the list of events. */
  controls: string;
  locale: ReportLocale;
}) {
  const t = reportText(locale);
  const scroller = useRef<SmoothScrollContainerRef>(null);
  // On phones the buttons are one row that scrolls sideways; one that was pressed at its edge moves
  // to the middle
  const center = (button: HTMLElement) => {
    const box = scroller.current?.container;
    if (!box || box.scrollWidth <= box.clientWidth) return;
    const outer = box.getBoundingClientRect();
    const inner = button.getBoundingClientRect();
    const by = inner.left + inner.width / 2 - (outer.left + outer.width / 2);
    const left = Math.min(Math.max(box.scrollLeft + by, 0), box.scrollWidth - box.clientWidth);
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const lenis = scroller.current?.lenis;
    if (lenis) lenis.scrollTo(left, { immediate: still });
    else box.scrollTo({ left, behavior: still ? "auto" : "smooth" });
  };
  return (
    <SmoothScrollContainer
      ref={scroller}
      direction="horizontal"
      edgeFade
      className="rq-timeline-kinds"
      contentClassName="w-fit"
      lenisOptions={{ gestureOrientation: "horizontal" }}
    >
      <div className="rq-timeline-filter" role="group" aria-label={t("Filter by type")}>
        {[null, ...kinds].map((option) => {
          const Icon = option && KIND_ICON[option];
          return (
            <button
              key={option ?? "all"}
              type="button"
              aria-pressed={kind === option}
              aria-controls={controls}
              data-on={kind === null || kind === option || undefined}
              style={option ? kindStyle(option) : undefined}
              onClick={(event) => {
                onKind(kind === option ? null : option);
                center(event.currentTarget);
              }}
            >
              {Icon && <Icon aria-hidden="true" strokeWidth={1.8} />}
              {option ? TIMELINE_KIND_COPY[option][locale] : t("timelineKind.all")}
            </button>
          );
        })}
      </div>
    </SmoothScrollContainer>
  );
}

/**
 * A vertical timeline grouped by year. Events after `asOf`, the research date, have hollow nodes
 * and follow a line that gives this date. Events are drawn in the order given, so one without a
 * date stays with the event before it.
 *
 * With `onKind` readers can pick a kind of event. The rows of the others stay in the list without
 * any height: the column of dates keeps its width, and the rest closes up in one movement.
 */
export function MomentsTimeline({
  label,
  moments,
  asOf,
  locale,
  kind = null,
  onKind,
}: {
  label: string;
  moments: readonly Moment[];
  asOf: string | null;
  locale: ReportLocale;
  /** The only kind of event shown, or null for all of them. */
  kind?: MomentKind | null;
  /** Called when a reader picks a kind. Without it the kinds are only named. */
  onKind?: (kind: MomentKind | null) => void;
}) {
  const t = reportText(locale);
  const id = useId();
  const list = useRef<HTMLOListElement>(null);
  if (!moments.length) return null;
  const kinds = momentKinds(moments);
  return (
    <section className="rq-timeline" aria-label={label}>
      <div className="rq-timeline-head">
        <h3 className="rq-timeline-title">{label}</h3>
        {onKind && kinds.length > 1 ? (
          <KindFilter
            kinds={kinds}
            kind={kind}
            onKind={(next) => glideRows(list.current, () => onKind(next))}
            controls={id}
            locale={locale}
          />
        ) : (
          <ul className="rq-timeline-legend">
            {kinds.map((item) => {
              const Icon = KIND_ICON[item];
              return (
                <li key={item} style={kindStyle(item)}>
                  <Icon aria-hidden="true" strokeWidth={1.8} />
                  {TIMELINE_KIND_COPY[item][locale]}
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <ol id={id} ref={list} className="rq-timeline-list">
        {momentRows(moments, asOf, kind).map((row, place) => {
          const off = row.off || undefined;
          if (row.type === "year")
            return (
              <li
                key={`y-${place}`}
                className="rq-timeline-year"
                data-off={off}
                data-lead={row.lead || undefined}
              >
                <span className="rq-timeline-date">{row.year}</span>
                <span className="rq-timeline-rail" aria-hidden="true" />
              </li>
            );
          if (row.type === "asof")
            return (
              <li
                key="asof"
                className="rq-timeline-asof"
                data-off={off}
                data-lead={row.lead || undefined}
              >
                <span />
                <span className="rq-timeline-rail" aria-hidden="true" />
                <span>{t("Data as of {date}", { date: formatDate(asOf, locale) })}</span>
              </li>
            );
          const moment = moments[row.index] as Moment;
          const Icon = KIND_ICON[moment.kind];
          const date = moment.date ? shortDate(moment.date, locale) : moment.timingNote;
          return (
            <li
              key={`e-${row.index}`}
              className="rq-timeline-item"
              style={kindStyle(moment.kind)}
              data-undated={!date || undefined}
              data-off={off}
              data-future={row.future || undefined}
              data-first={row.first || undefined}
              data-last={row.last || undefined}
            >
              {date ? <time className="rq-timeline-date">{date}</time> : <span />}
              <span className="rq-timeline-rail" aria-hidden="true">
                <span className="rq-timeline-node">
                  <Icon strokeWidth={1.8} />
                </span>
              </span>
              <div className="rq-timeline-body">
                <p className="rq-timeline-event">
                  <span className="sr-only">{TIMELINE_KIND_COPY[moment.kind][locale]}: </span>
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

/** The events of the report, with their sources. `kind` and `onKind` as above. */
export function KeyMoments({
  kind,
  onKind,
}: {
  kind?: MomentKind | null;
  onKind?: (kind: MomentKind | null) => void;
}) {
  const { report, locale } = useReport();
  const t = reportText(locale);
  return (
    <MomentsTimeline
      label={t("Key moments")}
      locale={locale}
      asOf={report.run_date}
      kind={kind}
      onKind={onKind}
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

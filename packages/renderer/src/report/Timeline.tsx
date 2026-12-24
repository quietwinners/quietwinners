import type { CSSProperties } from "react";

import { CellText } from "./CellText.js";
import { eventColumn } from "./dated.js";
import { reportText } from "./lib/copy.js";
import {
  formatDate,
  labelWidth,
  monthAxis,
  monthPosition,
  stripCitations,
  timelineDate,
  type TimelineEvent,
  timelineEvents,
} from "./model.js";
import { ItemCites } from "./Panel.js";
import { useChartEnv } from "./ReportContext.js";
import type { Table } from "./types.js";

const f = (n: number) => Math.round(n * 10) / 10;

interface StripGeometry {
  w: number;
  /** Fewest months between two ticks. */
  minStep: number;
}

const WIDE: StripGeometry = { w: 640, minStep: 3 };
const NARROW: StripGeometry = { w: 360, minStep: 6 };

// Left and right edge of the line, and its height, that of the bottom, and that of the whole strip
const ML = 14;
const MR = 16;
const TOP = 30;
const LINE = TOP + 8;
const BOTTOM = LINE + 14;
const HEIGHT = BOTTOM + 26;

// Right after a date, a number at the start of an event would read as a part of it
const NUMBER_FIRST_RE = /^\P{L}*\d/u;

/** The place of an event in the list gives its color, so that close dots can be told apart there. */
const dotColor = (index: number) => `var(--rq-cat-${(index % 5) + 1})`;

/**
 * All events on one line, a dot each. The dots have no labels of their own, since the list below
 * names them in the same colors. What comes after the research date lies on grey, as hollow dots.
 */
function StripVariant({
  events,
  asOf,
  asOfLabel,
  geometry,
  variant,
}: {
  events: readonly TimelineEvent[];
  asOf: number | null;
  asOfLabel: string;
  geometry: StripGeometry;
  variant: "wide" | "narrow";
}) {
  const { locale } = useChartEnv();
  const { w, minStep } = geometry;
  const at = events.map((event) => event.at ?? 0);
  let start = Math.min(...at) - 0.6;
  let end = Math.max(...at, asOf ?? -Infinity) + 0.6;
  if (end - start < 6) {
    const pad = (6 - (end - start)) / 2;
    start -= pad;
    end += pad;
  }
  const X = (position: number) => ML + ((w - ML - MR) * (position - start)) / (end - start);
  const ticks = monthAxis(start, end, {
    minStep,
    pxPerMonth: (w - ML - MR) / (end - start),
    locale,
  });
  const asOfX = asOf === null ? null : X(asOf);
  const asOfRight = asOfX !== null && asOfX + labelWidth(asOfLabel) + 10 > w - MR;
  return (
    <div className="rq-tls" data-variant={variant}>
      <svg viewBox={`0 0 ${w} ${HEIGHT}`} role="img" aria-label={asOfLabel}>
        {asOfX !== null && asOfX < w - MR && (
          <rect
            className="rq-tls-zone"
            x={f(asOfX)}
            y={TOP - 12}
            width={f(w - MR - asOfX)}
            height={BOTTOM - TOP + 12}
          />
        )}
        <line className="rq-tls-row" x1={ML} x2={w - MR} y1={LINE} y2={LINE} />
        {ticks.map((tick) => (
          <g key={tick.at}>
            <line
              className="rq-tls-base"
              x1={f(X(tick.at))}
              x2={f(X(tick.at))}
              y1={BOTTOM}
              y2={BOTTOM + 4}
            />
            <text className="rq-tls-tick" x={f(X(tick.at))} y={BOTTOM + 18} textAnchor="middle">
              {tick.label}
            </text>
          </g>
        ))}
        {asOfX !== null && (
          <g>
            <line className="rq-tls-asof" x1={f(asOfX)} x2={f(asOfX)} y1={TOP - 16} y2={BOTTOM} />
            <text
              className="rq-tls-asof-label"
              x={f(asOfRight ? asOfX - 5 : asOfX + 5)}
              y={TOP - 6}
              textAnchor={asOfRight ? "end" : "start"}
            >
              {asOfLabel}
            </text>
          </g>
        )}
        {events.map((event, i) => (
          <circle
            key={event.row}
            className="rq-tls-dot"
            data-future={event.future || undefined}
            style={{ "--kind": dotColor(i) } as CSSProperties}
            cx={f(X(event.at ?? start))}
            cy={LINE}
            r={5}
          />
        ))}
      </svg>
    </div>
  );
}

/**
 * Table with a date and one thing that happened in each row, drawn as a strip and a list below it.
 * The name of the column is left out: the title says what the events are. The strip and the split at
 * the research date need a position for every date; otherwise both are left out.
 */
export function TableTimeline({ figure }: { figure: Table }) {
  const { locale, runDate } = useChartEnv();
  const t = reportText(locale);
  const events = timelineEvents(figure.rows, runDate ?? "");
  const column = eventColumn(figure) ?? 1;
  const positioned = events.length > 0 && events.every((event) => event.at !== null);
  // Without a research date there is no line and no split into before and after
  const asOf = runDate ? monthPosition(runDate) : null;
  const asOfLabel = runDate ? t("Data as of {date}", { date: formatDate(runDate, locale) }) : "";
  const rows = positioned ? events : events.map((event) => ({ ...event, future: false }));
  const asOfAt = rows.findIndex((event) => event.future);
  return (
    <div className="rq-tl">
      {positioned && (
        <>
          <StripVariant
            events={events}
            asOf={asOf}
            asOfLabel={asOfLabel}
            geometry={WIDE}
            variant="wide"
          />
          <StripVariant
            events={events}
            asOf={asOf}
            asOfLabel={asOfLabel}
            geometry={NARROW}
            variant="narrow"
          />
        </>
      )}
      <ol className="rq-timeline-list">
        {rows.flatMap((event, i) => {
          const row = figure.rows[event.row] ?? [];
          const item = (
            <li
              key={event.row}
              className="rq-timeline-item"
              style={{ "--kind": dotColor(i) } as CSSProperties}
              data-future={event.future || undefined}
              data-first={i === 0 || undefined}
              data-last={i === rows.length - 1 || undefined}
              data-number={NUMBER_FIRST_RE.test(stripCitations(row[column] ?? "")) || undefined}
            >
              <time className="rq-timeline-date">{timelineDate(row[0] ?? "", locale)}</time>
              <span className="rq-timeline-rail" aria-hidden="true">
                <span className="rq-timeline-node rq-tl-dot" />
              </span>
              <div className="rq-timeline-body">
                <p className="rq-timeline-event">
                  <CellText figure={figure} row={event.row} col={column} />
                  <ItemCites refs={figure.row_sources[event.row] ?? []} />
                </p>
              </div>
            </li>
          );
          return i === asOfAt && asOfAt > 0
            ? [
                <li key="asof" className="rq-timeline-asof">
                  <span />
                  <span className="rq-timeline-rail" aria-hidden="true" />
                  <span>{asOfLabel}</span>
                </li>,
                item,
              ]
            : [item];
        })}
      </ol>
    </div>
  );
}

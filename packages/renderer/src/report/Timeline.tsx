import type { CSSProperties } from "react";

import { CellText } from "./CellText.js";
import { reportText } from "./lib/copy.js";
import {
  emptyCell,
  fitLabel,
  formatDate,
  labelWidth,
  leadsWithNumber,
  monthAxis,
  monthPosition,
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
  /** Names of the lanes stand left of their lines instead of above them. */
  labelsLeft: boolean;
  /** Longest name of a lane that stays inside the figure, in the units of `labelWidth`. */
  nameWidth: number;
  /** Fewest months between two ticks. */
  minStep: number;
}

const WIDE: StripGeometry = { w: 640, labelsLeft: true, nameWidth: 191, minStep: 3 };
const NARROW: StripGeometry = { w: 360, labelsLeft: false, nameWidth: 350, minStep: 6 };

/**
 * All events on one strip: a line per lane, a dot per event. The dots have no labels of their own,
 * since the list below names them in the same colors. It also has the full names of the lanes, which
 * are cut to fit here. What comes after the research date lies on grey, as hollow dots.
 */
function StripVariant({
  events,
  lanes,
  laneNames,
  asOf,
  asOfLabel,
  color,
  geometry,
  variant,
}: {
  events: readonly TimelineEvent[];
  lanes: readonly number[];
  laneNames: readonly string[];
  asOf: number | null;
  asOfLabel: string;
  /** Color of a dot; `index` is the place of its event in the list below. */
  color: (index: number, event: TimelineEvent) => string;
  geometry: StripGeometry;
  variant: "wide" | "narrow";
}) {
  const { locale } = useChartEnv();
  const { w, labelsLeft, nameWidth, minStep } = geometry;
  const named = lanes.length > 1;
  const ml = named && labelsLeft ? Math.min(Math.max(...laneNames.map(labelWidth)) + 18, 180) : 14;
  const mr = 16;
  const top = 30;
  const laneGap = labelsLeft ? 34 : 40;
  const firstLane = labelsLeft || !named ? top + 8 : top + 22;
  const laneY = (lane: number) => firstLane + lanes.indexOf(lane) * laneGap;
  const bottom = firstLane + (lanes.length - 1) * laneGap + 14;
  const h = bottom + 26;
  const at = events.map((event) => event.at ?? 0);
  let start = Math.min(...at) - 0.6;
  let end = Math.max(...at, asOf ?? -Infinity) + 0.6;
  if (end - start < 6) {
    const pad = (6 - (end - start)) / 2;
    start -= pad;
    end += pad;
  }
  const X = (position: number) => ml + ((w - ml - mr) * (position - start)) / (end - start);
  const ticks = monthAxis(start, end, {
    minStep,
    pxPerMonth: (w - ml - mr) / (end - start),
    locale,
  });
  const asOfX = asOf === null ? null : X(asOf);
  const asOfRight = asOfX !== null && asOfX + labelWidth(asOfLabel) + 10 > w - mr;
  return (
    <div className="rq-tls" data-variant={variant}>
      <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label={asOfLabel}>
        {asOfX !== null && asOfX < w - mr && (
          <rect
            className="rq-tls-zone"
            x={f(asOfX)}
            y={top - 12}
            width={f(w - mr - asOfX)}
            height={f(bottom - top + 12)}
          />
        )}
        {lanes.map((lane, i) => (
          <g key={lane}>
            <line className="rq-tls-row" x1={ml} x2={w - mr} y1={laneY(lane)} y2={laneY(lane)} />
            {named && (
              <text
                className="rq-tls-lane"
                x={labelsLeft ? ml - 12 : ml}
                y={labelsLeft ? laneY(lane) + 4 : laneY(lane) - 10}
                textAnchor={labelsLeft ? "end" : "start"}
              >
                {fitLabel(laneNames[i] ?? "", nameWidth)}
              </text>
            )}
          </g>
        ))}
        {ticks.map((tick) => (
          <g key={tick.at}>
            <line
              className="rq-tls-base"
              x1={f(X(tick.at))}
              x2={f(X(tick.at))}
              y1={bottom}
              y2={bottom + 4}
            />
            <text className="rq-tls-tick" x={f(X(tick.at))} y={bottom + 18} textAnchor="middle">
              {tick.label}
            </text>
          </g>
        ))}
        {asOfX !== null && (
          <g>
            <line className="rq-tls-asof" x1={f(asOfX)} x2={f(asOfX)} y1={top - 16} y2={bottom} />
            <text
              className="rq-tls-asof-label"
              x={f(asOfRight ? asOfX - 5 : asOfX + 5)}
              y={top - 6}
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
            style={{ "--kind": color(i, event) } as CSSProperties}
            cx={f(X(event.at ?? start))}
            cy={laneY(event.lane)}
            r={5}
          />
        ))}
      </svg>
    </div>
  );
}

/**
 * Table whose first column holds dates, drawn as a strip and a list below it. The first filled cell
 * after the date is the event; other filled cells follow in small print after their column names.
 *
 * Events in different columns make lanes, each with a color and with its name before the event. In
 * a single lane the five colors take turns instead, so that dots close together can be matched with
 * the list. There a number has the name of its column in front on phones, where it comes right
 * after the date and would read as a part of it ("Mar 2026 6"). The strip and the split at the
 * research date need a position for every date; otherwise both are left out.
 */
export function TableTimeline({ figure }: { figure: Table }) {
  const { locale, runDate } = useChartEnv();
  const t = reportText(locale);
  const colon = t("punct.colon");
  const { events, lanes } = timelineEvents(figure.rows, runDate ?? "");
  const positioned = events.length > 0 && events.every((event) => event.at !== null);
  const named = lanes.length > 1;
  const laneNames = lanes.map((lane) => figure.columns[lane] ?? "");
  // Without a research date there is no line and no split into before and after
  const asOf = runDate ? monthPosition(runDate) : null;
  const asOfLabel = runDate ? t("Data as of {date}", { date: formatDate(runDate, locale) }) : "";
  const rows = positioned ? events : events.map((event) => ({ ...event, future: false }));
  const asOfAt = rows.findIndex((event) => event.future);
  const dotColor = (index: number, event: TimelineEvent) =>
    `var(--rq-cat-${((named ? lanes.indexOf(event.lane) : index) % 5) + 1})`;
  return (
    <div className="rq-tl">
      {positioned && (
        <>
          <StripVariant
            events={events}
            lanes={lanes}
            laneNames={laneNames}
            asOf={asOf}
            asOfLabel={asOfLabel}
            color={dotColor}
            geometry={WIDE}
            variant="wide"
          />
          <StripVariant
            events={events}
            lanes={lanes}
            laneNames={laneNames}
            asOf={asOf}
            asOfLabel={asOfLabel}
            color={dotColor}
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
              style={{ "--kind": dotColor(i, event) } as CSSProperties}
              data-future={event.future || undefined}
              data-first={i === 0 || undefined}
              data-last={i === rows.length - 1 || undefined}
            >
              <time className="rq-timeline-date">{timelineDate(row[0] ?? "", locale)}</time>
              <span className="rq-timeline-rail" aria-hidden="true">
                <span className="rq-timeline-node rq-tl-dot" />
              </span>
              <div className="rq-timeline-body">
                <p className="rq-timeline-event">
                  {named && <span className="rq-tl-lane">{figure.columns[event.lane]}</span>}
                  {!named && leadsWithNumber(row[event.lane] ?? "") && (
                    <span className="rq-tl-name">
                      {figure.columns[event.lane]}
                      {colon}
                    </span>
                  )}
                  <CellText figure={figure} row={event.row} col={event.lane} />
                  <ItemCites refs={figure.row_sources[event.row] ?? []} />
                </p>
                {row.map((cell, col) =>
                  col > 0 && col !== event.lane && !emptyCell(cell) ? (
                    <p key={col} className="rq-tl-meta">
                      <span>
                        {figure.columns[col]}
                        {colon}
                      </span>
                      <CellText figure={figure} row={event.row} col={col} />
                    </p>
                  ) : null,
                )}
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

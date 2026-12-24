import type { CSSProperties } from "react";

import { CellText } from "./CellText.js";
import {
  axisLabel,
  axisTicks,
  Columns,
  type Geometry,
  MID,
  NARROW,
  WIDE,
  yScale,
} from "./Charts.js";
import { RichText } from "./Citations.js";
import { type DatedSeries, type NumberColumn, seriesSources } from "./dated.js";
import { reportText } from "./lib/copy.js";
import { type Quantity, sharedNote } from "./lib/quantity.js";
import {
  axisTickIndexes,
  compactNumber,
  emptyCell,
  formatDate,
  shortDate,
  textPx,
} from "./model.js";
import { ItemCites, subLine, useLiftedCites } from "./Panel.js";
import { useChartEnv } from "./ReportContext.js";
import { type LabelledDot, type PlacedLabel, placeLabels } from "./seriesLabels.js";
import type { Table } from "./types.js";
import type { ReportLocale } from "./vocab.js";

const NBSP = "\u00a0";
const f = (n: number) => Math.round(n * 10) / 10;

/** Name of a column of numbers and what they count, written once above its chart. */
function SeriesHead({ column }: { column: NumberColumn }) {
  const { locale } = useChartEnv();
  const t = reportText(locale);
  const parts = [
    column.name && <b key="name">{column.name}</b>,
    column.lead,
    column.note,
    column.unit && t("Unit: {unit}", { unit: column.unit }),
  ].filter(Boolean);
  return parts.length ? <p className="rq-series-head">{subLine(parts)}</p> : null;
}

// ---- Bars ----

// Notes up to this width stand below the date of their bar, and words in place of one; longer ones
// go into the list
const BAR_NOTE_MAX = 130;
const fitsBar = (text: string) => textPx(text, 12) <= BAR_NOTE_MAX;

// A number stays with its unit where these wrap, which is under every other bar on a phone
const barNote = (row: { note: string } | undefined, cell: Quantity | null | undefined) =>
  [row?.note, cell?.note]
    .filter(Boolean)
    .join(" · ")
    .replace(/(?<=\d) (?=\p{L})/gu, NBSP);

/** The notes below bars, for the width of a figure. */
export const seriesNotes = ({ rows, numbers }: DatedSeries): string[] =>
  numbers.flatMap(({ cells }) => cells.map((cell, i) => barNote(rows[i], cell)));

function SeriesBars({
  series,
  column,
  highlight,
}: {
  series: DatedSeries;
  column: NumberColumn;
  /** Row of the table to emphasize. */
  highlight?: number;
}) {
  const { locale } = useChartEnv();
  const top = Math.max(...column.cells.map((cell) => cell?.value ?? 0)) || 1;
  return (
    <Columns
      label={column.name || undefined}
      columns={series.rows.map((row, i) => {
        const cell = column.cells[i];
        const note = barNote(row, cell);
        const short = shortDate(row.date, locale);
        // The year goes below the first month and the first one of each year, out of the way of its
        // neighbors
        const year = row.date.slice(0, 4);
        const named = short && year !== series.rows[i - 1]?.date.slice(0, 4);
        return {
          key: row.date,
          value: cell ? cell.shown : fitsBar(column.words[i] ?? "") ? column.words[i] : "—",
          share: cell ? cell.value / top : null,
          label: (
            <>
              {short || formatDate(row.date, locale)}
              {named && <small>{formatDate(year, locale)}</small>}
            </>
          ),
          note: fitsBar(note) ? note : undefined,
          hl: row.row === highlight,
        };
      })}
    />
  );
}

// ---- Lines ----

// The number of the last dot stands behind it, which takes more room than phones have elsewhere
const LINES = { wide: WIDE, mid: MID, narrow: { ...NARROW, mr: 58 } } as const;
type LineVariant = keyof typeof LINES;

// A single chart, and one of two
const LINE_HEIGHT = { wide: 236, mid: 228, narrow: 220 };
const LINE_HEIGHT_OF_TWO = { wide: 176, mid: 172, narrow: 168 };
const TOP = 26;
const BOTTOM = 30;
// From the ends of the axis to the first and the last dot, whose numbers need the room
const INSET = 24;
const TICK_SIZE = 11.5;

function lineShape(variant: LineVariant, { numbers }: DatedSeries): Geometry {
  const heights = numbers.length > 1 ? LINE_HEIGHT_OF_TWO : LINE_HEIGHT;
  return { ...LINES[variant], h: heights[variant] };
}

/** A line in one geometry: its dots, their numbers, and the words where a number is missing. */
function lineLayout(
  { rows }: DatedSeries,
  column: NumberColumn,
  shape: Geometry,
  locale: ReportLocale,
) {
  const { w, h, ml, mr } = shape;
  const start = rows[0]?.at ?? 0;
  const span = (rows.at(-1)?.at ?? start) - start || 1;
  const xs = rows.map(({ at }) => ml + INSET + ((w - ml - mr - INSET) * (at - start)) / span);
  const { lo, hi, ticks } = yScale(column.cells.flatMap((cell) => (cell ? [cell.value] : [])));
  const bottom = h - BOTTOM;
  const Y = (value: number) => bottom - ((bottom - TOP) * (value - lo)) / (hi - lo);
  const axis = ticks.map((value) => ({
    y: Y(value),
    text: value === 0 ? "0" : compactNumber(value, locale),
  }));
  const dots: (LabelledDot & { row: number })[] = column.cells.flatMap((cell, row) =>
    cell
      ? [
          {
            row,
            x: xs[row] ?? ml,
            y: Y(cell.value),
            texts: cell.note ? [`${cell.shown} ${cell.note}`, cell.shown] : [cell.shown],
          },
        ]
      : [],
  );
  // The line stops where a number is missing
  const pieces = dots.flatMap(({ row }, i): [number, number][] =>
    dots[i + 1]?.row === row + 1 ? [[i, i + 1]] : [],
  );
  // Neighbors without a number that say the same share their words
  const gaps: { text: string; from: number; to: number }[] = [];
  column.words.forEach((text, i) => {
    const before = gaps.at(-1);
    if (before && before.text === text && before.to === i - 1) before.to = i;
    else if (text) gaps.push({ text, from: i, to: i });
  });
  const words = gaps.map(({ text, from, to }) => {
    const half = textPx(text, TICK_SIZE) / 2;
    const middle = ((xs[from] ?? ml) + (xs[to] ?? ml)) / 2;
    const x = Math.min(Math.max(middle, ml + half), w - half);
    const free =
      x - half > (dots.findLast(({ row }) => row < from)?.x ?? 0) + 8 &&
      x + half < (dots.find(({ row }) => row > to)?.x ?? Infinity) - 8;
    return { text, x, half, free };
  });
  const labels = placeLabels(dots, pieces, { x0: -10, y0: 2, x1: w + 4, y1: bottom - 1 }, [
    ...axis.map(({ y, text }) => ({
      x0: ml - 14 - textPx(text, TICK_SIZE),
      y0: y - 5,
      x1: ml - 14,
      y1: y + 5,
    })),
    ...words.map(({ x, half }) => ({ x0: x - half, y0: bottom - 19, x1: x + half, y1: bottom - 5 })),
  ]);
  const complete =
    words.every(({ free }) => free) &&
    labels.every((label, i) => label !== null && label.text === dots[i]?.texts[0]) &&
    rows.every(({ note }) => !note);
  return { axis, baseline: Y(Math.max(lo, 0)), xs, bottom, dots, pieces, labels, words, complete };
}

/**
 * Whether the list below a chart has to give its numbers again: at some width there is no room in
 * the chart for all of them, or for what they come with.
 */
export function numbersListed(series: DatedSeries, locale: ReportLocale): boolean {
  if (series.form === "bars")
    return [...seriesNotes(series), ...series.numbers.flatMap(({ words }) => words)].some(
      (text) => !fitsBar(text),
    );
  return series.numbers.some((column) =>
    (Object.keys(LINES) as LineVariant[]).some(
      (variant) => !lineLayout(series, column, lineShape(variant, series), locale).complete,
    ),
  );
}

/** The name of a chart and all it shows, for screen readers. */
const spokenSeries = ({ rows }: DatedSeries, { name, cells, words }: NumberColumn, locale: ReportLocale) =>
  [name, ...rows.map(({ date }, i) => `${formatDate(date, locale)} ${cells[i]?.shown ?? (words[i] || "—")}`)]
    .filter(Boolean)
    .join("; ");

function LineLabel({ label, shown }: { label: PlacedLabel; shown: string }) {
  const note = label.text.slice(shown.length);
  return (
    <text
      className="rq-lc-label rq-lc-label-above"
      x={f(label.x)}
      y={f(label.y)}
      textAnchor={label.anchor}
    >
      {shown}
      {note && <tspan className="rq-series-note">{note}</tspan>}
    </text>
  );
}

function SeriesLine({
  series,
  column,
  variant,
}: {
  series: DatedSeries;
  column: NumberColumn;
  variant: LineVariant;
}) {
  const { locale } = useChartEnv();
  const { rows } = series;
  const shape = lineShape(variant, series);
  const { w, h, ml, mr, maxLabels } = shape;
  const { axis, baseline, xs, bottom, dots, pieces, labels, words } = lineLayout(
    series,
    column,
    shape,
    locale,
  );
  const at = (i: number) => `${f(dots[i]?.x ?? ml)},${f(dots[i]?.y ?? baseline)}`;
  // Runs of dots without a gap, each with the area below it
  const runs: number[][] = [];
  dots.forEach((_, i) => {
    if (pieces.some(([, to]) => to === i)) runs.at(-1)?.push(i);
    else runs.push([i]);
  });
  return (
    <div className="rq-lc" data-variant={variant}>
      <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label={spokenSeries(series, column, locale)}>
        {axis.map(({ y, text }) => (
          <g key={text}>
            <line
              className={y === baseline ? "rq-lc-base" : "rq-lc-grid"}
              x1={ml}
              x2={w - mr}
              y1={f(y)}
              y2={f(y)}
            />
            <text className="rq-lc-tick" x={ml - 14} y={f(y + 4)} textAnchor="end">
              {text}
            </text>
          </g>
        ))}
        {axisTicks(
          axisTickIndexes(rows.length, maxLabels).map((i) => ({
            i,
            x: xs[i] ?? ml,
            date: rows[i]?.date ?? "",
          })),
          rows.length - 1,
          locale,
        ).map((tick) => (
          <text key={tick.i} className="rq-lc-tick" x={f(tick.x)} y={h - 8} textAnchor="middle">
            {tick.text}
          </text>
        ))}
        {runs
          .filter((run) => run.length > 1)
          .map((run) => {
            const path = run.map((i, k) => `${k ? "L" : "M"}${at(i)}`).join("");
            const [first = 0] = run;
            const last = run.at(-1) ?? first;
            return (
              <g key={first}>
                <path
                  className="rq-lc-area"
                  d={`${path}L${f(dots[last]?.x ?? ml)},${f(baseline)}L${f(dots[first]?.x ?? ml)},${f(baseline)}Z`}
                />
                <path className="rq-lc-line" d={path} />
              </g>
            );
          })}
        {dots.map((dot) => (
          <circle key={dot.row} className="rq-lc-dot" cx={f(dot.x)} cy={f(dot.y)} r={4.5} />
        ))}
        {words.map(({ text, x, free }) =>
          free ? (
            <text key={x} className="rq-lc-tick" x={f(x)} y={f(bottom - 8)} textAnchor="middle">
              {text}
            </text>
          ) : null,
        )}
        {labels.map((label, i) => {
          const cell = column.cells[dots[i]?.row ?? 0];
          return label && cell ? <LineLabel key={i} label={label} shown={cell.shown} /> : null;
        })}
      </svg>
    </div>
  );
}

// ---- The list below ----

/**
 * What happened on each date, below the chart. The names of the columns stand once, on top. The
 * numbers are repeated only where the chart has no room to write all of them.
 */
function SeriesRows({
  figure,
  series,
  listed,
}: {
  figure: Table;
  series: DatedSeries;
  /** Whether the numbers are in the list, too. */
  listed: boolean;
}) {
  const { locale } = useChartEnv();
  const lifted = useLiftedCites();
  const { rows, numbers, words } = series;
  const sources = seriesSources(figure, series);
  const text = (i: number) => (words === null ? "" : (figure.rows[rows[i]?.row ?? 0]?.[words] ?? ""));
  const shown = rows.map((_, i) => i).filter((i) => listed || !emptyCell(text(i)));
  if (!shown.length) return null;
  const plain = shown.every((i) => !figure.quoted?.some(([r, c]) => r === rows[i]?.row && c === words));
  const { note, texts } = sharedNote(plain ? shown.map(text) : []);
  const values = listed ? numbers : [];
  const [dates] = figure.columns;
  // Behind the last number they would seem to back that number alone
  const apart =
    words === null && shown.some((i) => sources.rows[i]?.some((id) => !lifted.has(id)));
  return (
    <table
      className="rq-series-rows"
      data-stack={(listed && words !== null) || undefined}
      data-numbers={words === null || undefined}
      style={{ "--rq-values": values.length } as CSSProperties}
    >
      {(words !== null || values.length > 1 || dates) && (
        <thead>
          <tr>
            {dates ? <th scope="col">{dates}</th> : <td />}
            {values.map(({ col, name }) => (
              <th key={col} scope="col" data-num="" aria-label={name || undefined}>
                {/* The only number is the one named above the chart */}
                {values.length > 1 && name}
              </th>
            ))}
            {words !== null && (
              <th scope="col">
                {figure.columns[words]}
                {note && <small>{note}</small>}
              </th>
            )}
            {apart && <td />}
          </tr>
        </thead>
      )}
      <tbody>
        {shown.map((i, k) => {
          const row = rows[i];
          if (!row) return null;
          const cites = sources.rows[i] ?? [];
          return (
            <tr key={row.date}>
              <th scope="row">
                <time dateTime={row.date}>
                  {axisLabel(row.date, rows[shown[k - 1] ?? -1]?.date, locale)}
                </time>
                {listed && row.note && <small>{row.note}</small>}
              </th>
              {values.map(({ col, cells, words: gaps }, n) => {
                const cell = cells[i];
                return (
                  <td key={col} data-num="">
                    <span>{cell ? cell.shown : gaps[i] || "—"}</span>
                    {cell?.note && <small>{cell.note}</small>}
                    <ItemCites refs={sources.numbers[i]?.[n] ?? []} />
                  </td>
                );
              })}
              {words !== null && (
                <td>
                  {note ? (
                    <RichText markdown={texts[k] ?? ""} inline />
                  ) : (
                    <CellText figure={figure} row={row.row} col={words} />
                  )}
                  <ItemCites refs={cites} />
                </td>
              )}
              {apart && (
                <td>
                  <ItemCites refs={cites} />
                </td>
              )}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** A column that says the same on every date, written once below the charts. */
function Remark({ figure, column }: { figure: Table; column: number }) {
  const name = figure.columns[column];
  return (
    <p className="rq-series-head">
      {subLine([
        name && <b key="name">{name}</b>,
        <CellText key="text" figure={figure} row={0} col={column} />,
      ])}
    </p>
  );
}

/** Table of numbers over time: a chart for each column of them, and below what happened when. */
export function DatedChart({
  figure,
  series,
  listed,
}: {
  figure: Table;
  series: DatedSeries;
  listed: boolean;
}) {
  const [dates] = figure.columns;
  return (
    <div className="rq-series">
      {series.numbers.map((column) => (
        <div key={column.col} className="rq-series-chart">
          <SeriesHead column={column} />
          {series.form === "bars" ? (
            <SeriesBars series={series} column={column} highlight={figure.highlight_row} />
          ) : (
            <>
              <SeriesLine series={series} column={column} variant="wide" />
              <SeriesLine series={series} column={column} variant="mid" />
              <SeriesLine series={series} column={column} variant="narrow" />
            </>
          )}
        </div>
      ))}
      {/* What the dates are, unless the list below has it */}
      {dates && series.words === null && !listed && <p className="rq-series-axis">{dates}</p>}
      {series.remark !== null && <Remark figure={figure} column={series.remark} />}
      <SeriesRows figure={figure} series={series} listed={listed} />
    </div>
  );
}

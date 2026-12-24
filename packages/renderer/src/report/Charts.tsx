import type { CSSProperties, ReactNode } from "react";

import { ChartTip, useActiveItem } from "./ChartTip.js";
import { Cites } from "./Citations.js";
import { reportText } from "./lib/copy.js";
import { writingScript } from "./lib/format.js";
import {
  amountText,
  axisTickIndexes,
  barCitesWidth,
  barOrder,
  barsAsColumns,
  barsShared,
  barValueReserve,
  citeGroups,
  compactNumber,
  figureById,
  type FootnoteLayout,
  formatDate,
  formatShare,
  joinAmount,
  labelWidth as markWidth,
  monthAxis,
  monthPosition,
  niceTicks,
  SERIES_LABEL_KEYS,
  shareForm,
  shortDate,
} from "./model.js";
import { ItemCites, useLiftedCites } from "./Panel.js";
import { useChartEnv, useReport } from "./ReportContext.js";
import { FootMark } from "./StatusMark.js";
import { TableScroll } from "./TableScroll.js";
import type { Bars, FigureStatus, Line } from "./types.js";
import { QUALIFIER_COPY, type ReportLocale } from "./vocab.js";

const NBSP = "\u00a0";
const f = (n: number) => Math.round(n * 10) / 10;

/** Date on the axis. The first label and the first one of each year carry the year. */
export function axisLabel(x: string, previous: string | undefined, locale: ReportLocale): string {
  if (!previous || previous.slice(0, 4) !== x.slice(0, 4)) return formatDate(x, locale);
  return shortDate(x.length === 10 ? x : x.slice(0, 7), locale) || x;
}

// Picks the width of a character by the script of the language: Latin, or square ones such as Han
const charPx = (locale: ReportLocale, latin: number, square: number) =>
  writingScript(locale) === "Latn" ? latin : square;

// Estimated on the wide side, so that labels never touch
function tickWidth(text: string, locale: ReportLocale): number {
  return text.length * charPx(locale, 6.5, 11);
}

/**
 * Labels that fit on the axis. A label that would touch its predecessor is left out, except for the
 * last one, which makes the others give way. Which labels have a year depends on those that remain.
 */
export function axisTicks(
  candidates: readonly { i: number; x: number; date: string }[],
  last: number,
  locale: ReportLocale,
): { i: number; x: number; text: string }[] {
  const kept: { i: number; x: number; date: string; text: string }[] = [];
  const label = (date: string) => axisLabel(date, kept.at(-1)?.date, locale);
  const overlaps = (a: { x: number; text: string }, b: { x: number; text: string }) =>
    a.x + tickWidth(a.text, locale) / 2 + 6 > b.x - tickWidth(b.text, locale) / 2;
  for (const candidate of candidates) {
    let tick = { ...candidate, text: label(candidate.date) };
    if (candidate.i === last) {
      let previous = kept.at(-1);
      while (previous && overlaps(previous, tick)) {
        kept.pop();
        tick = { ...candidate, text: label(candidate.date) };
        previous = kept.at(-1);
      }
    }
    const previous = kept.at(-1);
    if (previous && overlaps(previous, tick)) continue;
    kept.push(tick);
  }
  return kept.map(({ i, x, text }) => ({ i, x, text }));
}

/**
 * Months from `from` (`YYYY-MM`) up to but not including the position `until`, see `monthPosition`.
 * Empty when `from` is not earlier or cannot be read.
 */
function monthsUntil(from: string, until: number): string[] {
  const start = monthPosition(from);
  if (start === null) return [];
  return Array.from({ length: Math.max(0, Math.floor(until) - start) }, (_, i) => {
    const at = start + i;
    return `${Math.floor(at / 12)}-${String((at % 12) + 1).padStart(2, "0")}`;
  });
}

/** Range and round ticks of the vertical axis, which always includes 0. */
export function yScale(values: readonly number[]) {
  const hi = Math.max(...values, 0);
  const lo = Math.min(...values, 0);
  const base = niceTicks(hi - lo || 1);
  const step = (base[1] ?? 1) - (base[0] ?? 0) || 1;
  const start = Math.floor(lo / step) * step;
  const end = Math.max(Math.ceil(hi / step) * step, start + step);
  const ticks: number[] = [];
  for (let value = start; value <= end + step / 1e6; value += step)
    ticks.push(Number(value.toPrecision(12)));
  return { lo: start, hi: end, ticks };
}

export interface Geometry {
  w: number;
  h: number;
  ml: number;
  mr: number;
  maxLabels: number;
}

export const WIDE: Geometry = { w: 680, h: 260, ml: 56, mr: 64, maxLabels: 8 };
export const MID: Geometry = { w: 570, h: 244, ml: 54, mr: 58, maxLabels: 6 };
export const NARROW: Geometry = { w: 360, h: 236, ml: 44, mr: 44, maxLabels: 4 };

/** A value and its date, `YYYY-MM` or `YYYY-MM-DD`. */
export interface TimePoint {
  x: string;
  y: number;
}

export interface TimeSeries {
  points: readonly TimePoint[];
  /** Accessible name of the chart. */
  label: string;
  /** Writes a value for the tooltip. */
  format: (value: number) => string;
  /**
   * How many points at the start have no reading. They are a grey zone without a tooltip. The line
   * rises from 0 at the last of them, so that a site with a single reading still has a line.
   */
  zeroLead?: number;
  /** The last period is not over yet: the line to it is dashed and its dot hollow. */
  partialLast?: boolean;
  /** Public claims, as hollow dots numbered from 1 to match the list below the chart. */
  claims?: readonly TimePoint[];
  /**
   * Starts the axis at an earlier month, `YYYY-MM`. The stretch before the first point has no data:
   * it is grey, with `note` in its middle.
   */
  lead?: { from: string; note?: ReactNode };
}

/**
 * The line in one geometry. Points are placed by date, so monthly and daily ones use the same
 * scale. Only the highest and the last value are written out; the tooltip has the others.
 */
function TimeVariant({
  series,
  geometry,
  variant,
}: {
  series: TimeSeries;
  geometry: Geometry;
  variant: "wide" | "mid" | "narrow";
}) {
  const { locale } = useChartEnv();
  const { active: hover, bind } = useActiveItem();
  const active = hover?.index ?? null;
  const { points, label, format, zeroLead = 0, partialLast, claims = [], lead } = series;
  const { w, h, ml, mr, maxLabels } = geometry;
  const mt = 26;
  const mb = 30;
  const iw = w - ml - mr;
  const ih = h - mt - mb;
  const at = points.map((point) => monthPosition(point.x) ?? 0);
  const firstAt = at[0] ?? 0;
  const leadMonths = lead ? monthsUntil(lead.from, firstAt) : [];
  const start = firstAt - leadMonths.length;
  const span = (at.at(-1) ?? start) - start || 1;
  const X = (position: number) => ml + (iw * (position - start)) / span;
  const xs = at.map(X);
  // Dates on the axis: the months of the lead, if there is one, then the points. The grid starts at
  // `leadEnd`, where the lead ends.
  const axis = [...leadMonths, ...points.map((point) => point.x)];
  const leadEnd = leadMonths.length ? (xs[0] ?? ml) : ml;
  const { lo, hi, ticks } = yScale([
    ...points.map((point) => point.y),
    ...claims.map((claim) => claim.y),
  ]);
  const Y = (value: number) => mt + ih - (ih * (value - lo)) / (hi - lo);
  // The line starts at the last point without a reading, which is 0. Without any reading there is
  // no line.
  const from = zeroLead > 0 && zeroLead < points.length ? zeroLead - 1 : zeroLead;
  const drawn = points.map((point, i) => ({ i, x: xs[i] ?? ml, y: Y(point.y) })).slice(from);
  const path = (part: typeof drawn) =>
    part.map((p, k) => `${k ? "L" : "M"}${f(p.x)},${f(p.y)}`).join("");
  const solidEnd = partialLast && drawn.length > 1 ? drawn.length - 1 : drawn.length;
  const baseline = Y(Math.max(lo, 0));
  const first = drawn[0];
  const end = drawn.at(-1);
  let peak = -1;
  for (const p of drawn) if (peak < 0 || (points[p.i]?.y ?? 0) > (points[peak]?.y ?? 0)) peak = p.i;
  const last = points.length - 1;
  const marked = peak < 0 ? [] : [...new Set([peak, last])];
  const ticksX = axisTicks(
    axisTickIndexes(axis.length, maxLabels).map((i) => ({
      i,
      x: i < leadMonths.length ? X(start + i) : (xs[i - leadMonths.length] ?? ml),
      date: axis[i] ?? "",
    })),
    axis.length - 1,
    locale,
  );
  const slot = axis.length > 1 ? iw / (axis.length - 1) : iw;
  const zoneEnd =
    zeroLead <= 0
      ? leadEnd
      : zeroLead < points.length
        ? ((xs[zeroLead - 1] ?? ml) + (xs[zeroLead] ?? ml)) / 2
        : w - mr;
  const point = active === null ? undefined : points[active];
  const activeX = active === null ? 0 : (xs[active] ?? ml);

  return (
    <div className="rq-lc" data-variant={variant}>
      <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label}>
        {zoneEnd > ml && (
          <rect className="rq-lc-zero" x={ml} y={mt} width={f(zoneEnd - ml)} height={ih} />
        )}
        {ticks.map((value) => (
          <g key={value}>
            <line
              className={value === 0 ? "rq-lc-base" : "rq-lc-grid"}
              x1={f(leadEnd)}
              x2={w - mr}
              y1={f(Y(value))}
              y2={f(Y(value))}
            />
            <text className="rq-lc-tick" x={ml - 10} y={f(Y(value) + 4)} textAnchor="end">
              {value === 0 ? "0" : compactNumber(value, locale)}
            </text>
          </g>
        ))}
        {ticksX.map((tick) => (
          <text key={tick.i} className="rq-lc-tick" x={f(tick.x)} y={h - 8} textAnchor="middle">
            {tick.text}
          </text>
        ))}
        {first && end && (
          <path
            className="rq-lc-area"
            d={`${path(drawn)}L${f(end.x)},${f(baseline)}L${f(first.x)},${f(baseline)}Z`}
          />
        )}
        <path className="rq-lc-line" d={path(drawn.slice(0, solidEnd))} />
        {solidEnd < drawn.length && (
          <path className="rq-lc-line rq-lc-partial" d={path(drawn.slice(solidEnd - 1))} />
        )}
        {marked.map((i) => {
          const item = points[i];
          if (!item) return null;
          const right = i === last;
          // The highest value goes left of its point, or above it if a lead with a note is there
          const above = !right && leadMonths.length > 0;
          const x = xs[i] ?? ml;
          return (
            <g key={i}>
              <circle
                className={right && partialLast ? "rq-lc-dot rq-lc-dot-open" : "rq-lc-dot"}
                cx={f(x)}
                cy={f(Y(item.y))}
                r={4.5}
              />
              <text
                className={above ? "rq-lc-label rq-lc-label-above" : "rq-lc-label"}
                x={f(above ? x : x + (right ? 10 : -10))}
                y={f(Y(item.y) + (above ? -12 : 4))}
                textAnchor={above ? "middle" : right ? "start" : "end"}
              >
                {compactNumber(item.y, locale)}
              </text>
            </g>
          );
        })}
        {claims.map((claim, i) => {
          const x = X(monthPosition(claim.x) ?? start);
          const y = Y(claim.y);
          return (
            <g key={`claim-${i}`}>
              <circle className="rq-lc-claim" cx={f(x)} cy={f(y)} r={6} />
              <text className="rq-lc-claim-no" x={f(x + 9)} y={f(y - 8)}>
                {i + 1}
              </text>
            </g>
          );
        })}
        {point && (
          <>
            <line className="rq-lc-cross" x1={f(activeX)} x2={f(activeX)} y1={mt} y2={mt + ih} />
            <circle className="rq-lc-mark" cx={f(activeX)} cy={f(Y(point.y))} r={5} />
          </>
        )}
        {/* Points without a reading do not react to the pointer: there is nothing to read */}
        {points.map((item, i) =>
          i < zeroLead ? null : (
            <rect
              key={`hit-${item.x}-${i}`}
              className="rq-lc-hit"
              x={f((xs[i] ?? ml) - slot / 2)}
              y={mt}
              width={f(slot)}
              height={ih}
              {...bind(i, "mark")}
            />
          ),
        )}
      </svg>
      {leadMonths.length > 0 && lead?.note && (
        <div
          className="rq-lc-lead"
          style={{
            left: `${(ml / w) * 100}%`,
            width: `${((leadEnd - ml) / w) * 100}%`,
            top: `${(mt / h) * 100}%`,
            height: `${(ih / h) * 100}%`,
          }}
        >
          {lead.note}
        </div>
      )}
      {point && (
        <ChartTip
          head={formatDate(point.x, locale)}
          rows={[{ color: "var(--rq-accent)", value: format(point.y) }]}
          at={{ left: `${(activeX / w) * 100}%`, top: `${(Y(point.y) / h) * 100}%` }}
          side={activeX > w * 0.62 ? "left" : "right"}
        />
      )}
    </div>
  );
}

/**
 * A line over time. Several geometries are rendered and CSS shows the one that fits the container,
 * so that text is not scaled down on phones. `mid` adds one for containers of 520 to 640px, where
 * the text of the wide one gets too small.
 */
export function TimeChart({ series, mid = false }: { series: TimeSeries; mid?: boolean }) {
  return (
    <>
      <TimeVariant series={series} geometry={WIDE} variant="wide" />
      {mid && <TimeVariant series={series} geometry={MID} variant="mid" />}
      <TimeVariant series={series} geometry={NARROW} variant="narrow" />
    </>
  );
}

/** Writes values of a line with their unit. */
function lineFormat(figure: Line, locale: ReportLocale) {
  return (value: number) =>
    joinAmount(
      amountText({ value, unit: figure.unit, per: figure.per, currency: figure.currency }, locale),
    );
}

/** Line over time. Public claims marked on it are listed below the chart by number. */
export function LineChart({ figure }: { figure: Line }) {
  const { locale } = useChartEnv();
  const t = reportText(locale);
  const format = lineFormat(figure, locale);
  const claims = figure.claims ?? [];
  return (
    <>
      <TimeChart
        series={{
          points: figure.items,
          label: figure.title,
          format,
          partialLast: figure.partial_last,
          claims,
        }}
      />
      {claims.length > 0 && (
        <ol className="rq-claims" aria-label={t("Public claims on the chart")}>
          {claims.map((claim, i) => (
            <li key={`${claim.x}-${i}`} className="rq-claim">
              <span className="rq-claim-no" aria-hidden="true">
                {i + 1}
              </span>
              <span>
                {claim.label}
                <span className="rq-claim-meta">
                  {" · "}
                  {formatDate(claim.x, locale)}
                  {" · "}
                  {format(claim.y)}
                </span>
                <Cites refs={claim.source} />
              </span>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}

export function LineTable({ figure, headers }: { figure: Line; headers: [string, string] }) {
  const { locale } = useChartEnv();
  const format = lineFormat(figure, locale);
  return (
    <TableScroll>
      <thead>
        <tr>
          <th>{headers[0]}</th>
          <th data-num>{headers[1]}</th>
        </tr>
      </thead>
      <tbody>
        {figure.items.map((item, i) => (
          <tr key={`${item.x}-${i}`}>
            <td>{formatDate(item.x, locale)}</td>
            <td data-num>{format(item.y)}</td>
          </tr>
        ))}
      </tbody>
    </TableScroll>
  );
}

/** What goes for every bar and is written once, below the title: the unit and "about". */
export type BarsShared = ReturnType<typeof barsShared>;

/** Value of a bar as printed ("at least 1,200 users"), without what `shared` has already. */
export function barValueText(
  item: Bars["items"][number],
  figure: Pick<Bars, "unit" | "per" | "currency">,
  locale: ReportLocale,
  shared: BarsShared,
): string {
  // With the unit below the title only the number is left; amounts lose their currency sign too
  const quantity = shared.unit !== undefined ? { unit: "number" as const } : figure;
  const amount = joinAmount(
    amountText(
      { ...quantity, value: item.value, high: item.value_high },
      locale,
      "chart",
      item.estimate_ref ? "down" : false,
    ),
  );
  const qualifier = shared.about ? "" : QUALIFIER_COPY[item.qualifier][locale];
  return qualifier ? `${qualifier}${NBSP}${amount}` : amount;
}

/** Whether the bars of a figure stand upright, by their names and by their values as printed. */
export function uprightBars(figure: Bars, locale: ReportLocale): boolean {
  const shared = barsShared(figure.items, figure, locale);
  return barsAsColumns(
    figure.items.map((item) => item.label),
    figure.order,
    figure.items.map((item) => barValueText(item, figure, locale, shared)),
  );
}

/** A bar. `share`, and `high` for the upper end of a range, are fractions of the longest bar. */
export interface HBar {
  key: string;
  label: ReactNode;
  value: string;
  share: number;
  high?: number;
  /** Emphasized: once one bar is, all others turn grey. */
  hl?: boolean;
  /** Not directly comparable with the others: drawn in grey. */
  muted?: boolean;
  cites?: readonly string[];
}

/**
 * Horizontal bars, with names on the left and values at their ends. Room for the widest value and
 * its source numbers is set aside by estimate, and the bars are scaled to the rest. If the estimate
 * falls short, a bar shrinks rather than push its value out of the figure.
 */
export function HBars({ bars, label }: { bars: readonly HBar[]; label?: string }) {
  const { numbers } = useChartEnv();
  const lifted = useLiftedCites();
  const { active, bind } = useActiveItem();
  const citeText = (cites: readonly string[] = []) =>
    citeGroups(
      cites.filter((id) => !lifted.has(id)),
      numbers,
    )
      .map((group) => group.no)
      .join(", ");
  const reserve = Math.max(
    0,
    ...bars.map((bar) => barValueReserve([bar.value]) + barCitesWidth(citeText(bar.cites))),
  );
  return (
    <ul
      className="rq-bars"
      aria-label={label}
      data-hl-any={bars.some((bar) => bar.hl) || undefined}
      style={{ "--rq-bar-reserve": `${reserve}px` } as CSSProperties}
    >
      {bars.map((bar, i) => (
        <li
          key={bar.key}
          className="rq-bar"
          data-hl={bar.hl || undefined}
          data-muted={bar.muted || undefined}
          data-active={active?.index === i || undefined}
          {...bind(i, "mark")}
        >
          <span className="rq-bar-label">{bar.label}</span>
          <span className="rq-bar-track">
            <span
              className="rq-bar-fill"
              style={{ "--rq-p": bar.share } as CSSProperties}
              aria-hidden="true"
            />
            {bar.high !== undefined && bar.high > bar.share && (
              <span
                className="rq-bar-range"
                style={{ "--rq-p": bar.high - bar.share } as CSSProperties}
                aria-hidden="true"
              />
            )}
            <span className="rq-bar-value">
              {bar.value}
              {bar.cites && <ItemCites refs={bar.cites} />}
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}

/** An upright bar. `share` and `high` are as in `HBar`; without a share its place stays empty. */
export interface Column {
  key: string;
  /** The number on top. */
  value: ReactNode;
  share: number | null;
  high?: number;
  label: ReactNode;
  /** Below the label, in small print. */
  note?: ReactNode;
  hl?: boolean;
  muted?: boolean;
}

/** Upright bars that read from left to right, each with its number on top and its name below. */
export function Columns({ columns, label }: { columns: readonly Column[]; label?: string }) {
  const { active, bind } = useActiveItem();
  return (
    <ul className="rq-cols" aria-label={label}>
      {columns.map(({ key, value, share, high, label: name, note, hl, muted }, i) => (
        <li
          key={key}
          className="rq-col"
          data-caveat={muted ? "" : undefined}
          data-hl={hl || undefined}
          data-active={active?.index === i || undefined}
          {...bind(i, "mark")}
        >
          <span className="rq-col-track">
            <span className="rq-col-value" data-empty={share === null || undefined}>
              {value}
            </span>
            {share !== null && high !== undefined && high > share && (
              <span
                className="rq-col-range"
                style={{ "--rq-p": high - share } as CSSProperties}
              />
            )}
            {share !== null && (
              <span className="rq-col-fill" style={{ "--rq-p": share } as CSSProperties} />
            )}
          </span>
          <span className="rq-col-label">
            {name}
            {note && <small>{note}</small>}
          </span>
        </li>
      ))}
    </ul>
  );
}

/**
 * Bar figure. A few items in a given order with short labels, such as star ratings, are upright
 * columns that read from left to right (`uprightBars`); otherwise the bars lie flat. An item with a
 * caveat is not directly comparable: it is grey, and the caveat goes below its name.
 */
export function BarChart({
  figure,
  foot,
  shared,
  upright,
}: {
  figure: Bars;
  foot: FootnoteLayout<FigureStatus>;
  shared: BarsShared;
  upright: boolean;
}) {
  const { locale } = useChartEnv();
  const items = barOrder(
    figure.items.map((item) => item.value),
    figure.order,
  ).flatMap((i) => (figure.items[i] ? [figure.items[i]] : []));
  const max = Math.max(...items.map((item) => Math.abs(item.value_high ?? item.value)), 0) || 1;
  const share = (value: number) => Math.abs(value) / max;
  if (upright)
    return (
      <Columns
        columns={items.map((item, i) => ({
          key: `${item.label}-${i}`,
          value: barValueText(item, figure, locale, shared),
          share: share(item.value),
          high: item.value_high === undefined ? undefined : share(item.value_high),
          label: (
            <>
              {item.label}
              <FootMark layout={foot} status={item.status} locale={locale} />
            </>
          ),
          note: item.caveat,
          hl: item.highlight,
          muted: !!item.caveat,
        }))}
      />
    );
  return (
    <HBars
      label={figure.title}
      bars={items.map((item, i) => ({
        key: `${item.label}-${i}`,
        label: (
          <>
            {item.label}
            <FootMark layout={foot} status={item.status} locale={locale} />
            {item.caveat && <small>{item.caveat}</small>}
          </>
        ),
        value: barValueText(item, figure, locale, shared),
        share: share(item.value),
        high: item.value_high === undefined ? undefined : share(item.value_high),
        hl: item.highlight,
        muted: !!item.caveat,
        cites: item.source,
      }))}
    />
  );
}

// Level of each label above the line, from 0 up, so that those on one level do not overlap. Labels
// that would need more than `maxLevels` share the highest one.
function labelLevels(
  spans: readonly { x0: number; x1: number }[],
  gap = 8,
  maxLevels = 3,
): number[] {
  const ends: number[] = [];
  const order = spans.map((span, i) => ({ ...span, i })).sort((a, b) => a.x0 - b.x0);
  const levels = spans.map(() => 0);
  for (const span of order) {
    let level = ends.findIndex((end) => end <= span.x0 - gap);
    if (level === -1) {
      level = ends.length;
      ends.push(span.x1);
    } else ends[level] = span.x1;
    levels[span.i] = Math.min(level, maxLevels - 1);
  }
  return levels;
}

/**
 * A step line in one geometry: each value holds until the next point, the last one until the
 * research date (`end`). The wide one labels its points on staggered levels, the narrow one numbers
 * them for the list below the chart. `context` is another line on the same time axis, drawn
 * underneath, with dashed guides through both where the steps change.
 */
function StepVariant({
  figure,
  end,
  geometry,
  variant,
  context,
}: {
  figure: Line;
  end: number;
  geometry: Geometry;
  variant: "wide" | "narrow";
  context?: Line;
}) {
  const { locale } = useReport();
  const format = lineFormat(figure, locale);
  const labelled = variant === "wide";
  const { w, ml, mr } = geometry;
  const points = figure.items;
  const at = points.map((point) => monthPosition(point.x) ?? 0);
  const contextAt = (context?.items ?? []).map((point) => monthPosition(point.x) ?? 0);
  const start = Math.min(at[0] ?? 0, contextAt[0] ?? Number.POSITIVE_INFINITY) - 0.5;
  const stop = Math.max(at.at(-1) ?? 0, contextAt.at(-1) ?? Number.NEGATIVE_INFINITY, end) + 0.3;
  const X = (position: number) => ml + ((w - ml - mr) * (position - start)) / (stop - start);
  const xs = at.map(X);
  const texts = points.map((point) => ({
    date: formatDate(point.x, locale),
    label: point.label ?? format(point.y),
  }));
  const widths = texts.map(({ date, label }) => Math.max(markWidth(date) * 0.95, markWidth(label)));
  const anchors = xs.map((x, i) => (x + (widths[i] ?? 0) > w - mr ? "end" : "start"));
  const levels = labelLevels(
    xs.map((x, i) =>
      anchors[i] === "end"
        ? { x0: x - (widths[i] ?? 0) - 4, x1: x + 4 }
        : { x0: x - 4, x1: x + (widths[i] ?? 0) },
    ),
  );
  // Room for the labels at the top, 30px per level; the plot keeps its height
  const mt = labelled ? 48 + Math.max(0, ...levels) * 30 : 24;
  const mb = 30;
  const ih = context ? (labelled ? 150 : 140) : labelled ? 180 : 166;
  // The second plot: its gap to the first, and its height
  const gap = 28;
  const ch = labelled ? 110 : 96;
  const h = mt + ih + (context ? gap + ch : 0) + mb;
  const { lo, hi, ticks } = yScale(points.map((point) => point.y));
  const Y = (value: number) => mt + ih - (ih * (value - lo)) / (hi - lo);
  const baseline = Y(Math.max(lo, 0));
  let path = "";
  points.forEach((point, i) => {
    const x = xs[i] ?? ml;
    path += i === 0 ? `M${f(x)},${f(Y(point.y))}` : `H${f(x)}V${f(Y(point.y))}`;
  });
  path += `H${f(X(Math.max(at.at(-1) ?? 0, end)))}`;
  return (
    <div className="rq-lc rq-stair-chart" data-variant={variant}>
      <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label={figure.title}>
        {ticks.map((value) => (
          <g key={value}>
            <line
              className={value === 0 ? "rq-lc-base" : "rq-lc-grid"}
              x1={ml}
              x2={w - mr}
              y1={f(Y(value))}
              y2={f(Y(value))}
            />
            <text className="rq-lc-tick" x={ml - 10} y={f(Y(value) + 4)} textAnchor="end">
              {value === 0 ? "0" : compactNumber(value, locale)}
            </text>
          </g>
        ))}
        {monthAxis(start, stop, {
          minStep: labelled ? 3 : 6,
          pxPerMonth: (w - ml - mr) / (stop - start),
          locale,
        }).map((tick) => (
          <text
            key={tick.at}
            className="rq-lc-tick"
            x={f(X(tick.at))}
            y={h - 8}
            textAnchor="middle"
          >
            {tick.label}
          </text>
        ))}
        {context && (
          <ContextPanel
            line={context}
            xs={contextAt.map(X)}
            top={mt + ih + gap}
            height={ch}
            left={ml}
            right={w - mr}
          />
        )}
        {context &&
          xs
            .slice(1)
            .map((x, i) => (
              <line
                key={`guide-${i}`}
                className="rq-align-guide"
                x1={f(x)}
                x2={f(x)}
                y1={mt}
                y2={mt + ih + gap + ch}
              />
            ))}
        <path className="rq-lc-area" d={`${path}V${f(baseline)}H${f(xs[0] ?? ml)}Z`} />
        <path className="rq-stair" d={path} />
        {points.map((point, i) => {
          const x = xs[i] ?? ml;
          const y = Y(point.y);
          if (!labelled)
            return (
              <g key={i}>
                <circle className="rq-lc-dot" cx={f(x)} cy={f(y)} r={4.5} />
                <text className="rq-stair-no" x={f(x)} y={f(y - 10)} textAnchor="middle">
                  {i + 1}
                </text>
              </g>
            );
          const ty = y - 16 - (levels[i] ?? 0) * 30;
          const tx = anchors[i] === "end" ? x + 3 : x - 3;
          return (
            <g key={i}>
              <line className="rq-stair-lead" x1={f(x)} x2={f(x)} y1={f(y - 6)} y2={f(ty + 4)} />
              <text className="rq-stair-date" x={f(tx)} y={f(ty - 14)} textAnchor={anchors[i]}>
                {texts[i]?.date}
              </text>
              <text className="rq-stair-label" x={f(tx)} y={f(ty)} textAnchor={anchors[i]}>
                {texts[i]?.label}
              </text>
              <circle className="rq-lc-dot" cx={f(x)} cy={f(y)} r={5} />
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/** Grey plot below a step line, for comparison. Only its last value is written out. */
function ContextPanel({
  line,
  xs,
  top,
  height,
  left,
  right,
}: {
  line: Line;
  xs: readonly number[];
  top: number;
  height: number;
  left: number;
  right: number;
}) {
  const { locale } = useReport();
  const { lo, hi, ticks } = yScale(line.items.map((point) => point.y));
  const Y = (value: number) => top + height - (height * (value - lo)) / (hi - lo);
  const drawn = line.items.map((point, i) => ({ x: xs[i] ?? left, y: Y(point.y) }));
  const path = (part: typeof drawn) =>
    part.map((p, k) => `${k ? "L" : "M"}${f(p.x)},${f(p.y)}`).join("");
  const solidEnd = line.partial_last && drawn.length > 1 ? drawn.length - 1 : drawn.length;
  const baseline = Y(Math.max(lo, 0));
  const first = drawn[0];
  const last = drawn.at(-1);
  const lastPoint = line.items.at(-1);
  return (
    <g>
      {ticks.map((value) => (
        <g key={value}>
          <line
            className={value === 0 ? "rq-lc-base" : "rq-lc-grid"}
            x1={left}
            x2={right}
            y1={f(Y(value))}
            y2={f(Y(value))}
          />
          <text className="rq-lc-tick" x={left - 10} y={f(Y(value) + 4)} textAnchor="end">
            {value === 0 ? "0" : compactNumber(value, locale)}
          </text>
        </g>
      ))}
      {first && last && (
        <path
          className="rq-align-area"
          d={`${path(drawn)}L${f(last.x)},${f(baseline)}L${f(first.x)},${f(baseline)}Z`}
        />
      )}
      <path className="rq-align-line" d={path(drawn.slice(0, solidEnd))} />
      {solidEnd < drawn.length && (
        <path className="rq-align-line rq-lc-partial" d={path(drawn.slice(solidEnd - 1))} />
      )}
      {last && lastPoint && (
        <g>
          <circle
            className="rq-align-dot"
            data-open={line.partial_last || undefined}
            cx={f(last.x)}
            cy={f(last.y)}
            r={4}
          />
          <text className="rq-lc-label" x={f(last.x - 8)} y={f(last.y - 8)} textAnchor="end">
            {compactNumber(lastPoint.y, locale)}
          </text>
        </g>
      )}
    </g>
  );
}

/**
 * Step line. With `align_with` it is drawn above the line figure of that id, and a sentence below
 * the chart says which figure that is.
 */
export function StepChart({ figure }: { figure: Line }) {
  const { locale, report, figures } = useReport();
  const t = reportText(locale);
  const format = lineFormat(figure, locale);
  const end = monthPosition(report.run_date) ?? 0;
  const target = figure.align_with ? figureById(report, figure.align_with) : undefined;
  const context = target?.type === "line" && !target.step ? target : undefined;
  const at = context ? figures.get(context.fig_id) : undefined;
  return (
    <>
      <StepVariant figure={figure} end={end} geometry={WIDE} variant="wide" context={context} />
      <StepVariant figure={figure} end={end} geometry={NARROW} variant="narrow" context={context} />
      {context && (
        <p className="rq-align-note">
          {t("Below is {label} “{title}”; dashed lines mark each change", {
            label: at ? t(SERIES_LABEL_KEYS[at.series], { no: at.no }) : "",
            title: context.title,
          })}
        </p>
      )}
      <ol className="rq-stair-list">
        {figure.items.map((point, i) => (
          <li key={`${point.x}-${i}`}>
            <span className="rq-stair-list-no" aria-hidden="true">
              {i + 1}
            </span>
            <span>
              <b>{formatDate(point.x, locale)}</b>
              {" · "}
              {point.label ?? format(point.y)}
            </span>
          </li>
        ))}
      </ol>
    </>
  );
}

/** Part of a whole. `share` is in percent (0 to 100); `note` goes below the name. */
export interface SharePart {
  key: string;
  label: string;
  share: number;
  note?: string;
  source?: readonly string[];
  /** Everything else, lumped together: drawn in grey. */
  other?: boolean;
  /** Name in the legend when it needs markup; `label` by default. */
  name?: ReactNode;
  /** Share as printed, when the usual rounding does not fit ("<1%"); `formatShare` by default. */
  value?: string;
}

// There are five category colors. From the sixth part on, all are grey like "other".
const CATEGORY_COLORS = 5;

export function partColor(part: SharePart, index: number): string {
  return part.other || index >= CATEGORY_COLORS
    ? "var(--rq-cat-other)"
    : `var(--rq-cat-${index + 1})`;
}

type ShareHover = ReturnType<typeof useActiveItem<"mark" | "legend">>;

/**
 * Ring, clockwise from the top. The middle has the share of the part pointed at, here or in the
 * legend. Otherwise it is empty: a name does not fit there, and a number alone says nothing.
 */
function Donut({
  parts,
  label,
  hover,
}: {
  parts: readonly SharePart[];
  label: string;
  hover: ShareHover;
}) {
  const r = 48;
  const c = 2 * Math.PI * r;
  const gap = parts.length > 1 ? 2 : 0;
  const total = parts.reduce((sum, part) => sum + part.share, 0) || 1;
  const starts = parts.map((_, i) =>
    parts.slice(0, i).reduce((sum, part) => sum + (part.share / total) * c, 0),
  );
  const { locale } = useChartEnv();
  const { active, bind } = hover;
  const shown = active ? parts[active.index] : undefined;
  return (
    <svg className="rq-donut" viewBox="0 0 120 120" role="img" aria-label={label}>
      <g transform="rotate(-90 60 60)">
        {parts.map((part, i) => {
          const length = Math.max((part.share / total) * c - gap, 0.5);
          return (
            <circle
              key={part.key}
              className="rq-donut-seg"
              cx={60}
              cy={60}
              r={r}
              stroke={partColor(part, i)}
              strokeDasharray={`${f(length)} ${f(c - length)}`}
              strokeDashoffset={f(-(starts[i] ?? 0))}
              data-active={active?.index === i || undefined}
            />
          );
        })}
        {/* Invisible arcs take the pointer. They are wider than the ring and overlap by 0.5, so
            that the number in the middle does not flicker at the gaps. */}
        {parts.map((part, i) => {
          const length = Math.min((part.share / total) * c + 0.5, c);
          return (
            <circle
              key={part.key}
              className="rq-donut-hit"
              cx={60}
              cy={60}
              r={r}
              strokeDasharray={`${f(length)} ${f(c - length)}`}
              strokeDashoffset={f(-(starts[i] ?? 0))}
              {...bind(i, "mark")}
            />
          );
        })}
      </g>
      {shown && (
        <text className="rq-donut-value" x={60} y={64} textAnchor="middle">
          {formatShare(shown.share, locale)}
        </text>
      )}
    </svg>
  );
}

/**
 * Bar of 100%. Parts of 0 are not drawn but still count for the colors, which have to match the
 * legend. `hover` comes from outside, so that a part and its row in the legend light up together.
 */
export function StackBar({
  parts,
  label,
  hover,
}: {
  parts: readonly SharePart[];
  label: string;
  hover: ShareHover;
}) {
  const { active, bind } = hover;
  const total = parts.reduce((sum, part) => sum + part.share, 0) || 1;
  return (
    <div className="rq-stack-box" data-active={active ? "" : undefined}>
      <div className="rq-stack" role="img" aria-label={label}>
        {parts.map((part, i) =>
          part.share > 0 ? (
            <span
              key={part.key}
              style={{ flexGrow: part.share / total, background: partColor(part, i) }}
              data-active={active?.index === i || undefined}
              {...bind(i, "mark")}
            />
          ) : null,
        )}
      </div>
    </div>
  );
}

/**
 * Parts of a whole and their legend: a ring for two to seven parts, a bar otherwise (`shareForm`).
 * Colors go by the order given, not by size.
 */
export function ShareChart({
  parts,
  label,
  form: given,
}: {
  parts: readonly SharePart[];
  label: string;
  /** Overrides `shareForm`, for example when one part is nearly everything. */
  form?: "donut" | "bar";
}) {
  const { locale } = useChartEnv();
  const form = given ?? shareForm(parts.map((part) => part.share));
  const hover = useActiveItem<"mark" | "legend">();
  const { active, bind } = hover;
  return (
    <div className="rq-share" data-form={form} data-active={active ? "" : undefined}>
      {form === "donut" ? (
        <Donut parts={parts} label={label} hover={hover} />
      ) : (
        <StackBar parts={parts} label={label} hover={hover} />
      )}
      <ul className="rq-share-legend">
        {parts.map((part, i) => (
          <li
            key={part.key}
            className="rq-share-item"
            data-active={active?.index === i || undefined}
            {...bind(i, "legend")}
          >
            <span
              className="rq-swatch"
              style={{ background: partColor(part, i) }}
              aria-hidden="true"
            />
            <span className="rq-share-name">
              {part.name ?? part.label}
              {part.note && <small>{part.note}</small>}
            </span>
            <span className="rq-share-value">
              {part.value ?? formatShare(part.share, locale)}
              {part.source && <ItemCites refs={part.source} />}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

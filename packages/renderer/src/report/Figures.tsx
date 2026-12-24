import { Component, type CSSProperties, type ReactNode } from "react";

import { BuildPlanBody } from "./BuildPlan.js";
import { CalcRows } from "./Calc.js";
import { AdsFigure, ClusterFigure, SeoFigure } from "./ChannelPanels.js";
import {
  BarChart,
  type BarsShared,
  barValueText,
  LineChart,
  LineTable,
  ShareChart,
  StepChart,
  uprightBars,
} from "./Charts.js";
import { BreakableText, CellText } from "./CellText.js";
import { Cites, RichText } from "./Citations.js";
import { DatedChart, numbersListed, seriesNotes } from "./DatedChart.js";
import { reportText } from "./lib/copy.js";
import { ContrastIcon, type ContrastIconKind } from "./Marks.js";
import {
  ADS_BLOCK_ID,
  amountText,
  barCitesWidth,
  barsShared,
  barsWidth,
  barValueReserve,
  cardNamesWidth,
  changeWidth,
  type ChartedTable,
  citeGroups,
  citePx,
  CLUSTER_BLOCK_ID,
  columnsWidth,
  contrastRows,
  dateFirstTable,
  datedTableWidths,
  deltaText,
  displayUrl,
  emptyCell,
  figureCiteLayout,
  type FootnoteLayout,
  footnoteLayout,
  formatShare,
  groupCites,
  joinAmount,
  kpiRounding,
  kpiRows,
  longestDateLine,
  mostlyNumbers,
  numberColumns,
  numberListWidth,
  numberTableWidths,
  numericColumn,
  PRODUCT_BLOCK_ID,
  SEO_BLOCK_ID,
  shareForm,
  shareWidth,
  shortDates,
  shortFirstColumn,
  stripCitations,
  tableForm,
  tableSeries,
  tableWidth,
  textPx,
  TRAFFIC_BLOCK_ID,
  unitCaption,
  verdictOrder,
  writtenDates,
} from "./model.js";
import { NumberList, type NumberRow } from "./NumberList.js";
import { ItemCites, LiftedCites, Panel, subLine, useLiftedCites } from "./Panel.js";
import { ProductMedia } from "./ProductMedia.js";
import { QuoteCards } from "./QuoteCards.js";
import { RemovedMedia } from "./RemovedMedia.js";
import { useChartEnv, useReport } from "./ReportContext.js";
import { figureFoot, FootMark } from "./StatusMark.js";
import { ProductFigures } from "./StoreCards.js";
import { fitTable, splitWords, tightDates } from "./tableColumns.js";
import { GroupedRows, StepsList } from "./TableForms.js";
import { foldedRows, TableScroll } from "./TableScroll.js";
import { TallImage } from "./TallImage.js";
import { TableTimeline } from "./Timeline.js";
import { TrafficPanel } from "./Traffic.js";
import type {
  Bars,
  Change,
  ContrastRelation,
  Figure,
  FigureStatus,
  KpiItem,
  Kpis,
  Table,
  VerdictLevel,
} from "./types.js";
import { useMedia } from "./useMedia.js";
import { QUALIFIER_COPY, type ReportLocale, VERDICT_COPY } from "./vocab.js";

/**
 * Numbers that stand on their own, as a list, with the total and the note some figures have. When
 * the total is a revenue estimate, all amounts are rounded like revenue (`kpiRounding`), so that
 * the list does not mix two styles.
 */
function KpiCards({ figure, foot }: { figure: Kpis; foot: FootnoteLayout<FigureStatus> }) {
  const { locale } = useChartEnv();
  const row = (item: KpiItem, key: string): NumberRow => {
    const amount = amountText(
      { ...item, high: item.value_high },
      locale,
      "card",
      kpiRounding(item, figure),
    );
    return {
      key,
      value: amount.number,
      qualifier: QUALIFIER_COPY[item.qualifier][locale] || undefined,
      unit: amount.unit || undefined,
      label: (
        <>
          {item.label}
          <FootMark layout={foot} status={item.status} locale={locale} />
          <ItemCites refs={item.source} />
        </>
      ),
      meta: [
        item.delta && (
          <span className="rq-num-delta">{deltaText(item.delta, locale, item.currency)}</span>
        ),
      ],
    };
  };
  return (
    <>
      <NumberList
        rows={figure.items.map((item, i) => row(item, `${item.label}-${i}`))}
        total={figure.total && row(figure.total, "total")}
      />
      {figure.note && <p className="rq-fig-foot">{figure.note}</p>}
    </>
  );
}

/** One side of a comparison as printed: qualifier, number or range, and unit. */
function changeSide(
  value: number,
  high: number | undefined,
  qualifier: Change["items"][number]["before_qualifier"],
  item: Change["items"][number],
  locale: ReportLocale,
): string {
  const amount = joinAmount(
    amountText(
      { value, high, unit: item.unit, per: item.per, currency: item.currency },
      locale,
      "card",
    ),
  );
  const word = QUALIFIER_COPY[qualifier][locale];
  return word ? `${word} ${amount}` : amount;
}

/** Numbers before and after. The two bars of a row share a scale; different rows do not. */
function ChangeRows({ figure, foot }: { figure: Change; foot: FootnoteLayout<FigureStatus> }) {
  const { locale } = useChartEnv();
  return (
    <div className="rq-change" role="table" aria-label={figure.title}>
      <div className="rq-change-row rq-change-head" role="row">
        <span role="columnheader" />
        <span role="columnheader">{figure.before_label}</span>
        <span role="columnheader">{figure.after_label}</span>
      </div>
      {figure.items.map((item, i) => {
        const max =
          Math.max(
            Math.abs(item.before_high ?? item.before),
            Math.abs(item.after_high ?? item.after),
          ) || 1;
        const width = (value: number) => `${(Math.abs(value) / max) * 100}%`;
        return (
          <div key={`${item.label}-${i}`} className="rq-change-row" role="row">
            <span className="rq-change-label" role="rowheader">
              {item.label}
              <FootMark layout={foot} status={item.status} locale={locale} />
            </span>
            <span className="rq-change-cell" data-side="before" role="cell">
              <span className="rq-change-value">
                {changeSide(item.before, item.before_high, item.before_qualifier, item, locale)}
              </span>
              <span className="rq-change-bar">
                <span style={{ width: width(item.before) }} />
              </span>
            </span>
            <span className="rq-change-cell" data-side="after" role="cell">
              <span className="rq-change-value">
                {changeSide(item.after, item.after_high, item.after_qualifier, item, locale)}
                <ItemCites refs={item.source} />
              </span>
              <span className="rq-change-bar">
                <span style={{ width: width(item.after) }} />
              </span>
            </span>
          </div>
        );
      })}
    </div>
  );
}

// Filled dots out of three; more dots mean that it worked better. Null is for things that were
// stopped or never tried, which get a dashed frame instead.
const VERDICT_DOTS: Record<VerdictLevel, number | null> = {
  strong: 3,
  partial: 2,
  weak: 1,
  none: 0,
  stopped: null,
  not_tried: null,
};

function VerdictMark({ level }: { level: VerdictLevel }) {
  const { locale } = useChartEnv();
  const dots = VERDICT_DOTS[level];
  return dots === null ? (
    <span className="rq-verdict" data-off="">
      {VERDICT_COPY[level][locale]}
    </span>
  ) : (
    <span className="rq-verdict" data-level={dots}>
      <span className="rq-verdict-dots" aria-hidden="true">
        {[0, 1, 2].map((k) => (
          <i key={k} data-on={k < dots || undefined} />
        ))}
      </span>
      {VERDICT_COPY[level][locale]}
    </span>
  );
}

// The dots of a verdict and the gap behind them, or the dashed frame that is there instead
const VERDICT_DOTS_WIDTH = 31;
const VERDICT_FRAME_WIDTH = 14;

/** Width of the widest verdict of a table, which stays on one line. */
const verdictWidth = (levels: readonly VerdictLevel[], locale: ReportLocale): number =>
  Math.max(
    0,
    ...levels.map(
      (level) =>
        (VERDICT_DOTS[level] === null ? VERDICT_FRAME_WIDTH : VERDICT_DOTS_WIDTH) +
        textPx(VERDICT_COPY[level][locale], 12.5),
    ),
  );

// Up to this width of the screen rows can be cards. The container queries in figures.css decide it
// from the width of the figure.
const CARDS_MEDIA = "(max-width: 599.98px)";

/** The first cell of a row; a date in it is written out in tables that have one in every row. */
const rowName = (row: readonly string[], dated: boolean, locale: ReportLocale): string =>
  dated ? writtenDates(row[0] ?? "", locale) : (row[0] ?? "");

/**
 * Plain table. With verdicts, their column moves up to second place and the rows are sorted from
 * best to worst; a verdict is written above the text of its cell.
 *
 * On wide screens a table that would be cut off on the right is tightened until it fits
 * (`fitTable`), and scrolls beside its first column when its words alone are too wide.
 *
 * On phones it stays a table when it has two columns, which fit side by side, or mostly numbers,
 * which are there to be compared down a column. In other tables every row becomes a card. Rows
 * after the first few are folded away, except in tables of numbers, whose rows are low, and except
 * for the highlighted row.
 */
function TableBody({ figure }: { figure: Table }) {
  const { locale } = useChartEnv();
  const levels = figure.verdict_column !== undefined ? figure.verdict_levels : undefined;
  const verdictColumn = levels ? figure.verdict_column : undefined;
  const order = levels ? verdictOrder(levels) : figure.rows.map((_, i) => i);
  const columns = figure.columns.map((_, col) => col);
  const shown =
    verdictColumn !== undefined && verdictColumn > 0
      ? [0, verdictColumn, ...columns.filter((col) => col !== 0 && col !== verdictColumn)]
      : columns;
  const numeric = figure.columns.map(
    (_, col) =>
      col !== verdictColumn &&
      numericColumn(figure.rows.map((row) => stripCitations(row[col] ?? ""))),
  );
  // Dates are written for readers wherever a table has one in every row
  const dated = dateFirstTable(figure.rows);
  const names = figure.rows.map((row) => rowName(row, dated, locale));
  const numbers = mostlyNumbers(figure) ? numberColumns(figure) : null;
  const citeText = useCiteText(useLiftedCites());
  const last = shown.at(-1);
  const fit = dated
    ? undefined
    : fitTable(
        columns.map((col) => ({
          name: figure.columns[col] ?? "",
          cells: figure.rows.map((row) => row[col] ?? ""),
          numeric: numeric[col],
          mark: levels && col === verdictColumn ? verdictWidth(levels, locale) : undefined,
          cites:
            col === last
              ? figure.row_sources.map((refs) => citeText(refs).split(", ").filter(Boolean))
              : undefined,
        })),
        { shortNames: shortFirstColumn(names) },
      );
  const widths =
    numbers &&
    numberTableWidths(
      // On phones a date takes two lines among numbers
      dated
        ? { ...figure, rows: figure.rows.map(([, ...cells], r) => [longestDateLine(names[r] ?? ""), ...cells]) }
        : figure,
      numbers,
      (r, col) => (col === last ? citePx(citeText(figure.row_sources[r]), 14) : 0),
    );
  const namesOnLine = dated ? shortDates(names, columns.length) : shortFirstColumn(names);
  const dateWidths = dated ? datedTableWidths(figure, names) : null;
  const wordWidths = dateWidths ?? fit?.widths;
  const datesTight = dateWidths !== null && tightDates(dateWidths, namesOnLine ? names : []);
  const columnStyle = (col: number) =>
    widths || wordWidths
      ? ({
          ...(widths && { "--rq-col": `${widths[col]}px` }),
          ...(wordWidths && { "--rq-words": `${wordWidths[col]}px` }),
        } as CSSProperties)
      : undefined;
  const cards = !numbers && columns.length > 2;
  const rest = foldedRows(numbers ? [] : order, (r) => r === figure.highlight_row);
  const narrow = useMedia(CARDS_MEDIA);
  return (
    <TableScroll
      phone={numbers ? "numbers" : cards ? "cards" : undefined}
      namesWidth={cards ? cardNamesWidth(figure.columns) : undefined}
      folded={rest.size}
      nowrapFirst={namesOnLine}
      dated={dated}
      tight={fit?.tight ?? (datesTight ? "cells" : undefined)}
    >
      <thead>
        <tr>
          {shown.map((col) => (
            <th
              key={col}
              style={columnStyle(col)}
              data-num={numeric[col] || undefined}
              data-compared={numbers?.includes(col) || undefined}
            >
              {fit ? (
                <BreakableText parts={splitWords(fit, "head")(figure.columns[col] ?? "")} />
              ) : (
                figure.columns[col]
              )}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {order.map((r) => {
          const row = figure.rows[r] ?? [];
          const level = levels?.[r];
          const cites = figure.row_sources[r] ?? [];
          const empty = (col: number) =>
            emptyCell(row[col] ?? "") && (level === undefined || col !== verdictColumn);
          // Cards leave out empty cells, so there the sources go after the last one that is filled
          const filled = narrow && cards ? shown.findLast((col) => !empty(col)) : undefined;
          const cited = filled ?? last;
          return (
            <tr
              key={r}
              data-hl={r === figure.highlight_row || undefined}
              data-rest={rest.has(r) || undefined}
            >
              {shown.map((col) => {
                const cell = row[col] ?? "";
                const verdict = level !== undefined && col === verdictColumn;
                return (
                  <td
                    key={col}
                    data-num={numeric[col] || undefined}
                    data-compared={numbers?.includes(col) || undefined}
                    data-verdict={verdict || undefined}
                    data-label={figure.columns[col]}
                    data-empty={(empty(col) && !(col === cited && cites.length > 0)) || undefined}
                  >
                    {verdict && <VerdictMark level={level} />}
                    {verdict ? (
                      !emptyCell(cell) && (
                        <span className="rq-verdict-note">
                          <CellText figure={figure} row={r} col={col} split={fit && splitWords(fit, "cell")} />
                        </span>
                      )
                    ) : dated && col === 0 ? (
                      <RichText markdown={names[r] ?? ""} inline />
                    ) : (
                      <CellText
                        figure={figure}
                        row={r}
                        col={col}
                        split={fit && splitWords(fit, col === 0 ? "name" : "cell")}
                      />
                    )}
                    {col === cited && <ItemCites refs={cites} />}
                  </td>
                );
              })}
            </tr>
          );
        })}
      </tbody>
    </TableScroll>
  );
}

interface ContrastSide {
  icon: ContrastIconKind;
  tone: "paper" | "record";
}

/**
 * Looks of the two columns, `for` and `against`, by how they relate. Records and terms are tinted,
 * so that readers see at once which side is the evidence. Two options look alike: neither ranks
 * above the other.
 */
const CONTRAST_SIDES: Record<ContrastRelation, readonly [ContrastSide, ContrastSide]> = {
  claim_vs_record: [
    { icon: "say", tone: "paper" },
    { icon: "doc", tone: "record" },
  ],
  promise_vs_terms: [
    { icon: "say", tone: "paper" },
    { icon: "doc", tone: "record" },
  ],
  for_vs_against: [
    { icon: "plus", tone: "paper" },
    { icon: "minus", tone: "paper" },
  ],
  can_vs_cannot: [
    { icon: "plus", tone: "paper" },
    { icon: "minus", tone: "paper" },
  ],
  option_vs_option: [
    { icon: "dot", tone: "paper" },
    { icon: "dot", tone: "paper" },
  ],
};

/**
 * Comparison point by point: on the left a point, on the right those that answer it, with a line in
 * between. On phones the sides are one below the other, each with the icon that its name has on top.
 * Points on the right without a partner come last, as "Others".
 */
function ContrastPairs({
  figure,
  sides,
}: {
  figure: Extract<Figure, { type: "bull_bear" }>;
  sides: readonly [ContrastSide, ContrastSide];
}) {
  const { locale } = useChartEnv();
  const t = reportText(locale);
  const [left, right] = sides;
  return (
    <div className="rq-pairs" data-relation={figure.relation}>
      <div className="rq-pairs-head" aria-hidden="true">
        <span>
          <ContrastIcon kind={left.icon} />
          {figure.for_label}
        </span>
        <span>
          <ContrastIcon kind={right.icon} />
          {figure.against_label}
        </span>
      </div>
      <ol className="rq-pairs-list">
        {contrastRows(figure).map((row, i) => (
          <li key={i} className="rq-pair" data-rest={row.left === null || undefined}>
            <div className="rq-pair-side" data-tone={left.tone}>
              {row.left === null ? (
                <span className="rq-pair-label">{t("Others")}</span>
              ) : (
                <>
                  <span className="sr-only">{figure.for_label}</span>
                  <ContrastIcon kind={left.icon} />
                  <p>
                    {figure.for[row.left]?.point}
                    <ItemCites refs={figure.for[row.left]?.source ?? []} />
                  </p>
                </>
              )}
            </div>
            <div
              className="rq-pair-side"
              data-tone={right.tone}
              data-empty={!row.right.length || undefined}
            >
              <span className="sr-only">{figure.against_label}</span>
              <ContrastIcon kind={right.icon} />
              {row.right.map((j) => (
                <p key={j}>
                  {figure.against[j]?.point}
                  <ItemCites refs={figure.against[j]?.source ?? []} />
                </p>
              ))}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Column of a comparison. Sources that all its points share go after the heading. */
function ContrastColumn({
  label,
  items,
  side,
}: {
  label: string;
  items: Extract<Figure, { type: "bull_bear" }>["for"];
  side: ContrastSide;
}) {
  const { numbers } = useChartEnv();
  const lifted = useLiftedCites();
  const cites = groupCites(
    items.map((item) => item.source),
    lifted,
    numbers,
  );
  return (
    <section className="rq-contrast-col" data-tone={side.tone}>
      <h4>
        <ContrastIcon kind={side.icon} />
        {label}
        <Cites refs={cites} />
      </h4>
      <LiftedCites ids={cites}>
        <ul>
          {items.map((item, j) => (
            <li key={j}>
              {item.point}
              <ItemCites refs={item.source} />
            </li>
          ))}
        </ul>
      </LiftedCites>
    </section>
  );
}

// ---- Widths ----

// How wide each chart needs to be, estimated from its data. An estimate follows the layout of its
// chart, so the two have to change together.

/** Source numbers of an item as printed ("1, 28"), without those after the title. */
type CiteText = (refs: readonly string[] | undefined) => string;

function useCiteText(lifted: ReadonlySet<string>): CiteText {
  const { numbers } = useChartEnv();
  return (refs) =>
    citeGroups(
      (refs ?? []).filter((id) => !lifted.has(id)),
      numbers,
    )
      .map((group) => group.no)
      .join(", ");
}

// Rough width of a footnote mark after a name
const FOOT_MARK_WIDTH = 8;

function kpisWidth(
  figure: Kpis,
  foot: FootnoteLayout<FigureStatus>,
  cites: CiteText,
  locale: ReportLocale,
): number {
  return numberListWidth(
    kpiRows(figure).map((item) => {
      const amount = amountText(
        { ...item, high: item.value_high },
        locale,
        "card",
        kpiRounding(item, figure),
      );
      return {
        label: item.label,
        tail: (foot.marks.has(item.status) ? FOOT_MARK_WIDTH : 0) + citePx(cites(item.source), 15),
        notes: item.delta ? [deltaText(item.delta, locale, item.currency)] : [],
        qualifier: QUALIFIER_COPY[item.qualifier][locale] || undefined,
        value: amount.number,
        unit: amount.unit || undefined,
      };
    }),
  );
}

function barsFigureWidth(
  figure: Bars,
  shared: BarsShared,
  upright: boolean,
  cites: CiteText,
  locale: ReportLocale,
): number {
  if (upright)
    return columnsWidth(
      figure.items.length,
      figure.items.flatMap((item) => (item.caveat ? [item.caveat] : [])),
    );
  // Room for the values at the ends of the bars, worked out as in `HBars`
  const reserve = Math.max(
    0,
    ...figure.items.map(
      (item) =>
        barValueReserve([barValueText(item, figure, locale, shared)]) +
        barCitesWidth(cites(item.source)),
    ),
  );
  return barsWidth(
    figure.items.map((item) => ({ text: item.label, note: item.caveat })),
    reserve,
  );
}

function changeFigureWidth(
  figure: Change,
  foot: FootnoteLayout<FigureStatus>,
  cites: CiteText,
  locale: ReportLocale,
): number {
  return changeWidth(
    figure.items.map((item) => item.label + (foot.marks.has(item.status) ? "*" : "")),
    figure.items.map((item) =>
      changeSide(item.before, item.before_high, item.before_qualifier, item, locale),
    ),
    figure.items.map(
      (item) =>
        textPx(changeSide(item.after, item.after_high, item.after_qualifier, item, locale), 14) +
        citePx(cites(item.source), 14),
    ),
  );
}

// Smallest text and verdict columns: 8em and 9em at 14px, as in figures.css
const TABLE_TEXT_MIN = 112;
const TABLE_VERDICT_MIN = 126;

function tableFigureWidth(figure: Table, cites: CiteText, locale: ReportLocale): number {
  const levels = figure.verdict_column !== undefined ? figure.verdict_levels : undefined;
  const verdictColumn = levels ? figure.verdict_column : undefined;
  const numeric = figure.columns.map(
    (_, col) =>
      col !== verdictColumn &&
      numericColumn(figure.rows.map((row) => stripCitations(row[col] ?? ""))),
  );
  // Source numbers go into the last column shown, which can change when the verdicts move up
  const shown = figure.columns.map((_, col) => col);
  const last =
    verdictColumn !== undefined && verdictColumn > 0
      ? (shown.filter((col) => col !== 0 && col !== verdictColumn).at(-1) ?? verdictColumn)
      : shown.at(-1);
  const dated = dateFirstTable(figure.rows);
  return tableWidth(
    figure.columns.map((head, col) => ({
      head,
      min: col === verdictColumn ? TABLE_VERDICT_MIN : numeric[col] ? 0 : TABLE_TEXT_MIN,
      cells: figure.rows.map((row, r) => {
        const text = stripCitations(col === 0 ? rowName(row, dated, locale) : (row[col] ?? ""));
        const level = levels?.[r];
        const cite = col === last ? citePx(cites(figure.row_sources[r] ?? []), 14) : 0;
        if (col === verdictColumn && level !== undefined) {
          const mark = verdictWidth([level], locale);
          return Math.max(mark, emptyCell(text) ? 0 : textPx(text, 13)) + cite;
        }
        return textPx(text, 14) + cite;
      }),
    })),
  );
}

/** Bars with nothing below them take the width of upright bars; other charts fill the column. */
const chartFigureWidth = ({ series, listed }: ChartedTable): number | undefined =>
  series.form === "bars" && series.words === null && series.remark === null && !listed
    ? columnsWidth(series.rows.length, seriesNotes(series))
    : undefined;

/** A line below a figure. */
function Takeaway({ text }: { text: string | undefined }) {
  if (!text?.trim()) return null;
  return (
    <p className="rq-fig-takeaway">
      <RichText markdown={text} inline />
    </p>
  );
}

/** Leaves out a figure whose data cannot be drawn, so the rest of the page still shows. */
class FigureGuard extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override render() {
    return this.state.failed ? null : this.props.children;
  }
}

/** Draws a figure in its frame, by its type. */
export function FigureBody({ figure }: { figure: Figure }) {
  const { locale, mediaUrl, mediaRemoved, numbers } = useChartEnv();
  const t = reportText(locale);
  const series = figure.type === "table" ? tableSeries(figure, locale) : null;
  const chart = series ? { series, listed: numbersListed(series, locale) } : undefined;
  const upright = figure.type === "bars" && uprightBars(figure, locale);
  const { title: cites, lifted } = figureCiteLayout(figure, numbers, chart, upright);
  const frame = {
    id: figure.fig_id,
    title: figure.title,
    cites,
    liftedCites: lifted,
    caption: <Takeaway text={figure.takeaway} />,
  };
  const citeText = useCiteText(lifted);
  switch (figure.type) {
    case "screenshot": {
      // The day of the capture is left out: figures do not show when their data was read
      const removed = mediaRemoved(figure.asset.path);
      const src = removed ? "" : mediaUrl(figure.asset.path);
      return (
        <Panel {...frame} sub={t("Captured from {page}", { page: displayUrl(figure.asset.url) })}>
          {removed ? (
            <RemovedMedia kind="image" />
          ) : (
            src && (
              <TallImage
                src={src}
                width={figure.asset.width}
                height={figure.asset.height}
                alt={figure.asset.alt}
              />
            )
          )}
          {figure.asset.caption && <p className="rq-fig-caption">{figure.asset.caption}</p>}
        </Panel>
      );
    }
    case "media":
      return (
        <Panel {...frame}>
          <ProductMedia asset={figure.asset} />
          {figure.asset.caption && figure.asset.caption !== figure.title && (
            <p className="rq-fig-caption">{figure.asset.caption}</p>
          )}
        </Panel>
      );
    case "kpis": {
      const foot = footnoteLayout(kpiRows(figure).map((item) => item.status));
      return (
        <Panel
          {...frame}
          foot={figureFoot(foot, locale)}
          width={kpisWidth(figure, foot, citeText, locale)}
        >
          <KpiCards figure={figure} foot={foot} />
        </Panel>
      );
    }
    case "bars": {
      // The unit, and "about" when it goes for every bar, are written once below the title
      const foot = footnoteLayout(figure.items.map((item) => item.status));
      const shared = barsShared(figure.items, figure, locale);
      return (
        <Panel
          {...frame}
          sub={subLine([
            shared.about && t("All approximate"),
            shared.unit && t("Unit: {unit}", { unit: shared.unit }),
          ])}
          foot={figureFoot(foot, locale)}
          width={barsFigureWidth(figure, shared, upright, citeText, locale)}
        >
          <BarChart figure={figure} foot={foot} shared={shared} upright={upright} />
        </Panel>
      );
    }
    case "line":
      return (
        <Panel
          {...frame}
          sub={subLine([
            unitCaption(figure, locale),
            figure.partial_last && t("The last period is not over yet"),
          ])}
          foot={figureFoot(footnoteLayout([figure.status]), locale)}
          table={
            <LineTable
              figure={figure}
              headers={[t("Period"), unitCaption(figure, locale) ?? t("Value")]}
            />
          }
        >
          {figure.step ? <StepChart figure={figure} /> : <LineChart figure={figure} />}
        </Panel>
      );
    case "share": {
      return (
        <Panel
          {...frame}
          foot={figureFoot(footnoteLayout([figure.status]), locale)}
          width={shareWidth(
            shareForm(figure.items.map((item) => item.share)) === "donut" ? "donut" : "bar",
            figure.items.map((item) => ({
              label: item.label,
              values: [formatShare(item.share, locale)],
              tail: citePx(citeText(item.source), 14),
            })),
          )}
        >
          <ShareChart
            label={figure.title}
            parts={figure.items.map((item, i) => ({
              key: `${item.label}-${i}`,
              label: item.label,
              share: item.share,
              source: item.source,
            }))}
          />
        </Panel>
      );
    }
    case "calc": {
      const foot = footnoteLayout(
        figure.rows.flatMap((row) => row.terms.map((term) => term.status)),
      );
      return (
        <Panel {...frame} foot={figureFoot(foot, locale)}>
          <CalcRows figure={figure} foot={foot} />
        </Panel>
      );
    }
    case "change": {
      const foot = footnoteLayout(figure.items.map((item) => item.status));
      return (
        <Panel
          {...frame}
          foot={figureFoot(foot, locale)}
          width={changeFigureWidth(figure, foot, citeText, locale)}
        >
          <ChangeRows figure={figure} foot={foot} />
        </Panel>
      );
    }
    case "table": {
      // Steps, groups, and rows of dates have forms of their own; the plain table is a switch away
      const form = tableForm(figure, locale);
      return (
        <Panel
          {...frame}
          icon={form}
          table={form === "table" ? undefined : <TableBody figure={figure} />}
          width={
            form === "table"
              ? tableFigureWidth(figure, citeText, locale)
              : chart
                ? chartFigureWidth(chart)
                : undefined
          }
        >
          {form === "steps" ? (
            <StepsList figure={figure} />
          ) : form === "groups" ? (
            <GroupedRows figure={figure} />
          ) : form === "timeline" ? (
            <TableTimeline figure={figure} />
          ) : chart ? (
            <DatedChart figure={figure} {...chart} />
          ) : (
            <TableBody figure={figure} />
          )}
        </Panel>
      );
    }
    case "quotes":
      return (
        <Panel {...frame}>
          <QuoteCards figure={figure} />
        </Panel>
      );
    case "probe_log":
      return (
        <Panel {...frame}>
          <ul className="rq-probes">
            {figure.items.map((item, i) => (
              <li key={i} className="rq-probe">
                <span className="rq-probe-q">
                  {item.query}
                  <small>{item.platform}</small>
                </span>
                <span>
                  {item.result}
                  <ItemCites refs={item.source} />
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      );
    case "build_plan":
      // No table view: the plan is a list already
      return (
        <Panel {...frame} icon="plan">
          <BuildPlanBody figure={figure} />
        </Panel>
      );
    case "bull_bear": {
      const sides = CONTRAST_SIDES[figure.relation];
      if (figure.pairs)
        return (
          <Panel {...frame}>
            <ContrastPairs figure={figure} sides={sides} />
          </Panel>
        );
      return (
        <Panel {...frame}>
          <div className="rq-contrast" data-relation={figure.relation}>
            {[
              { label: figure.for_label, items: figure.for, side: sides[0] },
              { label: figure.against_label, items: figure.against, side: sides[1] },
            ].map(({ label, items, side }, i) => (
              <ContrastColumn key={i} label={label} items={items} side={side} />
            ))}
          </div>
        </Panel>
      );
    }
  }
}

/**
 * Draws a figure by its id, or the data block with that id. Blocks hold no data themselves: it is
 * in `stats`, `channel_panel`, or `product_panel` of the report.
 */
export function FigureById({ id }: { id: string }) {
  return (
    <FigureGuard key={id}>
      <FoundFigure id={id} />
    </FigureGuard>
  );
}

function FoundFigure({ id }: { id: string }) {
  const { report } = useReport();
  for (const part of report.parts)
    for (const section of part.sections)
      for (const figure of section.figures)
        if (figure.fig_id === id) return <FigureBody figure={figure} />;
  const block = report.data_blocks[id];
  if (!block) return null;
  const { seo, clusters, ads } = report.channel_panel;
  const { refs, title } = block;
  const caption = <Takeaway text={block.takeaway} />;
  switch (id) {
    case TRAFFIC_BLOCK_ID:
      return <TrafficPanel id={id} caption={caption} />;
    case SEO_BLOCK_ID:
      return seo ? (
        <SeoFigure id={id} seo={seo} title={title} refs={refs} caption={caption} />
      ) : null;
    case CLUSTER_BLOCK_ID:
      return clusters?.length ? (
        <ClusterFigure id={id} clusters={clusters} title={title} refs={refs} caption={caption} />
      ) : null;
    case ADS_BLOCK_ID:
      return <AdsFigure id={id} ads={ads ?? {}} title={title} refs={refs} caption={caption} />;
    case PRODUCT_BLOCK_ID:
      return (
        <ProductFigures id={id} panel={report.product_panel} title={title} caption={caption} />
      );
  }
  return null;
}

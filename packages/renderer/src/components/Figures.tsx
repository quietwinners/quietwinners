// Unified FigureBody dispatcher supporting all 14 native Figure contract kinds + chart/table toggle.

import type { ReactNode } from "react";

import { useRenderer } from "../i18n.js";
import { amountText, barsAsColumns, deltaText, formatNumber, formatShare } from "../model.js";
import type { Figure, TableFigure } from "../types.js";
import { BuildPlan } from "./BuildPlan.js";
import { CalcView } from "./Calc.js";
import { ChangeChart, HBars, KpiGrid, ShareChart, TimeChart, VBars } from "./Charts.js";
import { Panel } from "./Panel.js";
import { ProductMedia, ScreenshotView } from "./ProductMedia.js";
import { QuoteCards } from "./QuoteCards.js";
import { BullBearView, ContrastView, DataTable, ProbeLogView } from "./TableForms.js";

function chartAsTable(figure: Figure, locale: string, t: (k: string) => string): ReactNode {
  if (figure.kind === "bars") {
    const tableFig: TableFigure = {
      id: `${figure.id}-tbl`,
      kind: "table",
      title: figure.title,
      columns: [t("figure.label"), t("figure.value")],
      rows: figure.items.map((it) => ({
        label: it.label,
        values: [
          amountText({ ...it, unit: it.unit ?? figure.unit, per: it.per ?? figure.per }, locale, true),
        ],
        note: it.note ?? undefined,
        refs: it.refs,
      })),
    };
    return <DataTable figure={tableFig} />;
  }

  if (figure.kind === "line") {
    const xs: string[] = [];
    for (const s of figure.series) {
      for (const p of s.points) {
        if (!xs.includes(p.x)) xs.push(p.x);
      }
    }
    const tableFig: TableFigure = {
      id: `${figure.id}-tbl`,
      kind: "table",
      title: figure.title,
      columns: [t("figure.date"), ...figure.series.map((s) => s.name)],
      rows: xs.map((x) => ({
        label: x,
        values: figure.series.map((s) => {
          const pt = s.points.find((p) => p.x === x);
          return pt && typeof pt.y === "number"
            ? formatNumber(pt.y, s.unit ?? figure.unit, s.per ?? figure.per, locale, true)
            : "\u2014";
        }),
      })),
    };
    return <DataTable figure={tableFig} />;
  }

  if (figure.kind === "share") {
    const total =
      figure.total && figure.total > 0
        ? figure.total
        : figure.slices.reduce((acc, s) => acc + s.value, 0) || 1;
    const tableFig: TableFigure = {
      id: `${figure.id}-tbl`,
      kind: "table",
      title: figure.title,
      columns: [t("figure.label"), t("figure.share")],
      rows: figure.slices.map((s) => ({
        label: s.label,
        values: [formatShare((s.value / total) * 100, locale)],
        note: s.note,
        refs: s.refs,
      })),
    };
    return <DataTable figure={tableFig} />;
  }

  if (figure.kind === "change") {
    const tableFig: TableFigure = {
      id: `${figure.id}-tbl`,
      kind: "table",
      title: figure.title,
      columns: [
        t("figure.label"),
        figure.beforeLabel || t("figure.before"),
        figure.afterLabel || t("figure.after"),
        t("figure.delta"),
      ],
      rows: figure.items.map((it) => ({
        label: it.label,
        values: [
          formatNumber(it.before, it.unit ?? figure.unit, it.per ?? figure.per, locale, true),
          formatNumber(it.after, it.unit ?? figure.unit, it.per ?? figure.per, locale, true),
          deltaText(it.before, it.after, locale).text,
        ],
        note: it.note,
        refs: it.refs,
      })),
    };
    return <DataTable figure={tableFig} />;
  }

  return null;
}

export interface FigureBodyProps {
  figure: Figure;
  figureNo?: string | null;
  caption?: ReactNode;
  frameless?: boolean;
}

export function FigureBody({
  figure,
  figureNo,
  caption,
  frameless = false,
}: FigureBodyProps) {
  const { locale, t } = useRenderer();

  let content: ReactNode = null;
  switch (figure.kind) {
    case "kpis":
      content = <KpiGrid figure={figure} />;
      break;
    case "bars":
      content = barsAsColumns(figure) ? <VBars figure={figure} /> : <HBars figure={figure} />;
      break;
    case "line":
      content = <TimeChart figure={figure} />;
      break;
    case "share":
      content = <ShareChart figure={figure} />;
      break;
    case "change":
      content = <ChangeChart figure={figure} />;
      break;
    case "calc":
      content = <CalcView figure={figure} />;
      break;
    case "bull_bear":
      content = <BullBearView figure={figure} />;
      break;
    case "table":
      content = <DataTable figure={figure} />;
      break;
    case "probe_log":
      content = <ProbeLogView figure={figure} />;
      break;
    case "contrast":
      content = <ContrastView figure={figure} />;
      break;
    case "quotes":
      content = <QuoteCards figure={figure} />;
      break;
    case "build_plan":
      content = <BuildPlan figure={figure} />;
      break;
    case "screenshot":
      content = <ScreenshotView figure={figure} />;
      break;
    case "media":
      content = <ProductMedia figure={figure} />;
      break;
    default:
      content = <p className="rq-empty">{t("figure.noData")}</p>;
  }

  if (frameless) return <>{content}</>;

  const fallback = chartAsTable(figure, locale, t);

  return (
    <Panel
      id={figure.id}
      figureNo={figureNo}
      title={figure.title}
      caption={caption ?? figure.caption}
      refs={figure.refs}
      tableFallback={fallback}
      className={`rq-panel--${figure.kind}`}
    >
      {content}
    </Panel>
  );
}

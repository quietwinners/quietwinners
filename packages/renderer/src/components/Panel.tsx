// Standard figure Panel container and horizontal TableScroll wrapper.

import { useState, type ReactNode } from "react";
import { BarChart3, Table2 } from "lucide-react";

import { useChartEnv } from "../ChartEnv.js";
import { useRenderer } from "../i18n.js";
import { CiteChips, FigureText } from "./CiteChips.js";

export interface TableScrollProps {
  children: ReactNode;
  className?: string;
  label?: string;
}

export function TableScroll({ children, className = "", label }: TableScrollProps) {
  const { ScrollContainer } = useRenderer();
  return (
    <ScrollContainer
      axis="x"
      className={`rq-tscroll ${className}`.trim()}
      role="region"
      aria-label={label}
      tabIndex={0}
    >
      {children}
    </ScrollContainer>
  );
}

export interface PanelProps {
  id?: string;
  figureNo?: string | null;
  title?: string | null;
  subtitle?: string | null;
  meta?: ReactNode;
  caption?: ReactNode;
  refs?: readonly string[];
  tableFallback?: ReactNode;
  defaultView?: "chart" | "table";
  className?: string;
  children: ReactNode;
}

export function Panel({
  id,
  figureNo,
  title,
  subtitle,
  meta,
  caption,
  refs,
  tableFallback,
  defaultView = "chart",
  className = "",
  children,
}: PanelProps) {
  const { numbers } = useChartEnv();
  const { t } = useRenderer();
  const [view, setView] = useState<"chart" | "table">(defaultView);
  const resolvedNo = figureNo ?? (id ? numbers.get(id) : undefined);
  const hasSwitch = Boolean(tableFallback);

  return (
    <figure
      id={id ? `fig-${id}` : undefined}
      className={`rq-panel ${className}`.trim()}
      data-qw-panel={hasSwitch ? "switchable" : undefined}
      data-qw-view={hasSwitch ? view : undefined}
    >
      {resolvedNo || title || meta || hasSwitch ? (
        <header className="rq-panel-head">
          <div className="rq-panel-titles">
            {resolvedNo ? <span className="rq-panel-no">{resolvedNo}</span> : null}
            {title ? <h4 className="rq-panel-title">{title}</h4> : null}
            {subtitle ? <p className="rq-panel-sub">{subtitle}</p> : null}
          </div>
          <div className="rq-panel-actions">
            {meta ? <span className="rq-panel-meta">{meta}</span> : null}
            {hasSwitch ? (
              <div
                className="rq-view-switch"
                role="group"
                aria-label={t("common.toggleView")}
              >
                <button
                  type="button"
                  className={`rq-view-btn${view === "chart" ? " is-active" : ""}`}
                  aria-pressed={view === "chart"}
                  data-qw-view-btn="chart"
                  onClick={() => setView("chart")}
                >
                  <BarChart3 size={13} aria-hidden="true" />
                  <span>{t("common.chart")}</span>
                </button>
                <button
                  type="button"
                  className={`rq-view-btn${view === "table" ? " is-active" : ""}`}
                  aria-pressed={view === "table"}
                  data-qw-view-btn="table"
                  onClick={() => setView("table")}
                >
                  <Table2 size={13} aria-hidden="true" />
                  <span>{t("common.table")}</span>
                </button>
              </div>
            ) : null}
          </div>
        </header>
      ) : null}

      <div className="rq-panel-body">
        <div
          className="rq-panel-chart-slot"
          data-qw-slot="chart"
          hidden={hasSwitch && view === "table"}
        >
          {children}
        </div>
        {hasSwitch ? (
          <div
            className="rq-panel-table-slot"
            data-qw-slot="table"
            hidden={view !== "table"}
          >
            {tableFallback}
          </div>
        ) : null}
      </div>

      {caption || (refs && refs.length > 0) ? (
        <figcaption className="rq-panel-foot">
          {typeof caption === "string" ? (
            <span className="rq-panel-cap">
              <FigureText text={caption} />
            </span>
          ) : caption ? (
            <span className="rq-panel-cap">{caption}</span>
          ) : null}
          <CiteChips ids={refs} />
        </figcaption>
      ) : null}
    </figure>
  );
}

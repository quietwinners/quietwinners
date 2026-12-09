// Cover key-fact cards, sparkline plot, visits-change badge, key moments, and number lists.

import { TrendingDown, TrendingUp } from "lucide-react";

import { useRenderer } from "../i18n.js";
import { shortDate, sparkLine, type KeyFactTile } from "../model.js";
import { CiteChips, FigureText } from "./CiteChips.js";
import { StatusMark } from "./Marks.js";

export interface SparkPlotProps {
  values: readonly (number | null | undefined)[];
  width?: number;
  height?: number;
  className?: string;
}

export function SparkPlot({ values, width = 104, height = 24, className = "" }: SparkPlotProps) {
  const geom = sparkLine(values, width, height, 2);
  if (!geom) return null;
  return (
    <svg
      className={`rq-spark ${className}`.trim()}
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden="true"
      focusable="false"
    >
      <path d={geom.area} className="rq-spark-area" />
      <path d={geom.line} className="rq-spark-line" />
      <circle cx={geom.lastX} cy={geom.lastY} r={2.2} className="rq-spark-dot" />
    </svg>
  );
}

export interface VisitsChangeProps {
  change?: number | null;
  className?: string;
}

export function VisitsChange({ change, className = "" }: VisitsChangeProps) {
  const { format } = useRenderer();
  if (typeof change !== "number" || !Number.isFinite(change)) return null;
  const pct = Math.abs(change) <= 1 ? change * 100 : change;
  const dir = pct > 0.5 ? "up" : pct < -0.5 ? "down" : "flat";
  const sign = pct > 0 ? "+" : "";
  const formatted = `${sign}${format.percent(pct, { maximumFractionDigits: Math.abs(pct) < 10 ? 1 : 0 })}`;

  return (
    <span className={`rq-delta rq-delta--${dir} ${className}`.trim()}>
      {dir === "up" ? (
        <TrendingUp size={12} aria-hidden="true" />
      ) : dir === "down" ? (
        <TrendingDown size={12} aria-hidden="true" />
      ) : null}
      <span>{formatted}</span>
    </span>
  );
}

export interface FactCardProps {
  label: string;
  value: string;
  status?: KeyFactTile["status"];
  delta?: number | null;
  spark?: readonly (number | null)[] | null;
  note?: string | null;
  asOf?: string | null;
  refs?: readonly string[];
  className?: string;
}

export function FactCard({
  label,
  value,
  status,
  delta,
  spark,
  note,
  asOf,
  refs,
  className = "",
}: FactCardProps) {
  const { locale, t } = useRenderer();
  return (
    <div className={`rq-fact ${className}`.trim()}>
      <div className="rq-fact-top">
        <span className="rq-fact-label">{label}</span>
        {status ? <StatusMark status={status} compact /> : null}
      </div>
      <div className="rq-fact-val-row">
        <span className="rq-fact-val">{value}</span>
        <VisitsChange change={delta} />
      </div>
      {spark && spark.length >= 2 ? (
        <div className="rq-fact-spark">
          <SparkPlot values={spark} />
        </div>
      ) : null}
      {note || asOf || (refs && refs.length > 0) ? (
        <div className="rq-fact-foot">
          {note ? (
            <span className="rq-fact-note">
              <FigureText text={note} />
            </span>
          ) : null}
          {asOf ? (
            <span className="rq-fact-date">
              {t("common.asOf", { date: shortDate(asOf, locale) })}
            </span>
          ) : null}
          <CiteChips ids={refs} />
        </div>
      ) : null}
    </div>
  );
}

export interface FactStripProps {
  tiles: readonly KeyFactTile[];
  className?: string;
}

export function FactStrip({ tiles, className = "" }: FactStripProps) {
  const { t } = useRenderer();
  if (!tiles || tiles.length === 0) return null;
  return (
    <div className={`rq-facts ${className}`.trim()}>
      {tiles.map((tile) => (
        <FactCard
          key={tile.key}
          label={t(tile.labelKey)}
          value={tile.value}
          status={tile.status}
          delta={tile.delta}
          spark={tile.spark}
          note={tile.note}
          asOf={tile.asOf}
          refs={tile.refs}
        />
      ))}
    </div>
  );
}

export interface KeyMoment {
  date: string;
  title: string;
  detail?: string | null;
  refs?: readonly string[];
}

export function KeyMoments({
  items,
  className = "",
}: {
  items: readonly KeyMoment[];
  className?: string;
}) {
  const { locale } = useRenderer();
  if (!items || items.length === 0) return null;
  return (
    <ol className={`rq-timeline ${className}`.trim()}>
      {items.map((item, idx) => (
        <li key={idx} className="rq-timeline-item">
          <span className="rq-timeline-node" aria-hidden="true" />
          <div className="rq-timeline-content">
            <div className="rq-timeline-head">
              <span className="rq-timeline-date">{shortDate(item.date, locale)}</span>
              <strong className="rq-timeline-title">
                <FigureText text={item.title} />
              </strong>
              <CiteChips ids={item.refs} />
            </div>
            {item.detail ? (
              <p className="rq-timeline-detail">
                <FigureText text={item.detail} />
              </p>
            ) : null}
          </div>
        </li>
      ))}
    </ol>
  );
}

export interface NumberListItem {
  label: string;
  value: string;
  note?: string | null;
  refs?: readonly string[];
}

export function NumberList({
  items,
  className = "",
}: {
  items: readonly NumberListItem[];
  className?: string;
}) {
  if (!items || items.length === 0) return null;
  return (
    <dl className={`rq-numlist ${className}`.trim()}>
      {items.map((item, idx) => (
        <div key={idx} className="rq-numlist-row">
          <dt className="rq-numlist-label">
            <span>{item.label}</span>
            {item.note ? <span className="rq-numlist-note">{item.note}</span> : null}
          </dt>
          <dd className="rq-numlist-val">
            <span>{item.value}</span>
            <CiteChips ids={item.refs} />
          </dd>
        </div>
      ))}
    </dl>
  );
}

// Pure SVG + semantic HTML chart components: KpiGrid, HBars, VBars, TimeChart, ShareChart, ChangeChart.

import { useRenderer } from "../i18n.js";
import {
  amountText,
  axisTickIndexes,
  barOrder,
  deltaText,
  formatNumber,
  formatShare,
  niceTicks,
  shareForm,
  shortDate,
} from "../model.js";
import type {
  BarsFigure,
  ChangeFigure,
  KpisFigure,
  LineFigure,
  ShareFigure,
} from "../types.js";
import { CiteChips, FigureText } from "./CiteChips.js";
import { StatusMark } from "./Marks.js";

const SERIES_COLORS = [
  "var(--rq-series-1, #0f766e)",
  "var(--rq-series-2, #2563eb)",
  "var(--rq-series-3, #d97706)",
  "var(--rq-series-4, #7c3aed)",
  "var(--rq-series-5, #db2777)",
  "var(--rq-series-6, #475569)",
];

export function KpiGrid({ figure }: { figure: KpisFigure }) {
  const { locale, t } = useRenderer();
  if (!figure.items || figure.items.length === 0) {
    return <p className="rq-empty">{t("figure.noData")}</p>;
  }
  return (
    <div className="rq-kpis">
      {figure.items.map((item, idx) => (
        <div key={idx} className="rq-kpi">
          <div className="rq-kpi-top">
            <span className="rq-kpi-label">{item.label}</span>
            {item.status ? <StatusMark status={item.status} compact /> : null}
          </div>
          <div className="rq-kpi-val">{amountText(item, locale, true)}</div>
          {item.deltaText || typeof item.delta === "number" ? (
            <div className="rq-kpi-delta">
              {item.deltaText ??
                `${item.delta! > 0 ? "+" : ""}${formatShare(item.delta, locale)}`}
            </div>
          ) : null}
          {item.note || item.asOf || item.refs?.length ? (
            <div className="rq-kpi-foot">
              {item.note ? (
                <span className="rq-kpi-note">
                  <FigureText text={item.note} />
                </span>
              ) : null}
              {item.asOf ? (
                <span className="rq-kpi-date">
                  {t("common.asOf", { date: shortDate(item.asOf, locale) })}
                </span>
              ) : null}
              <CiteChips ids={item.refs} />
            </div>
          ) : null}
        </div>
      ))}
    </div>
  );
}

export function HBars({ figure }: { figure: BarsFigure }) {
  const { locale, t } = useRenderer();
  const items = barOrder(figure.items);
  if (items.length === 0) return <p className="rq-empty">{t("figure.noData")}</p>;

  const nums = items
    .map((it) => it.value ?? it.high ?? it.low ?? 0)
    .filter((n) => Number.isFinite(n));
  const max = Math.max(1e-9, ...nums.map((n) => Math.abs(n)));

  return (
    <div className="rq-hbars">
      {items.map((item, idx) => {
        const val = item.value ?? item.high ?? item.low ?? 0;
        const pct = Math.max(0, Math.min(100, (Math.abs(val) / max) * 100));
        const text = amountText(
          { ...item, unit: item.unit ?? figure.unit, per: item.per ?? figure.per },
          locale,
          true,
        );
        return (
          <div key={idx} className={`rq-hbar-row${item.highlight ? " is-hi" : ""}`}>
            <div className="rq-hbar-head">
              <span className="rq-hbar-label">
                {item.label}
                <CiteChips ids={item.refs} />
              </span>
              <span className="rq-hbar-val">{text}</span>
            </div>
            <div className="rq-hbar-track" aria-hidden="true">
              <div className="rq-hbar-fill" style={{ width: `${pct}%` }} />
            </div>
            {item.note ? (
              <p className="rq-hbar-note">
                <FigureText text={item.note} />
              </p>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

export function VBars({ figure }: { figure: BarsFigure }) {
  const { locale, t } = useRenderer();
  const items = barOrder(figure.items);
  if (items.length === 0) return <p className="rq-empty">{t("figure.noData")}</p>;

  const values = items.map((it) => it.value ?? it.high ?? it.low ?? 0);
  const maxVal = Math.max(0, ...values);
  const ticks = niceTicks(0, maxVal || 1, 4);
  const yMax = ticks[ticks.length - 1] || 1;

  const width = 560;
  const height = 220;
  const padL = 52;
  const padR = 16;
  const padT = 22;
  const padB = 42;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;
  const slotW = plotW / items.length;
  const barW = Math.min(44, Math.max(16, slotW * 0.56));

  return (
    <div className="rq-vbars">
      <svg
        className="rq-chart-svg"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={figure.title}
        focusable="false"
      >
        {ticks.map((tick, idx) => {
          const y = padT + plotH - (tick / yMax) * plotH;
          return (
            <g key={idx}>
              <line x1={padL} y1={y} x2={width - padR} y2={y} className="rq-grid-line" />
              <text x={padL - 8} y={y} textAnchor="end" dominantBaseline="middle" className="rq-axis-tick">
                {formatNumber(tick, figure.unit, null, locale, true)}
              </text>
            </g>
          );
        })}

        {items.map((item, idx) => {
          const val = Math.max(0, item.value ?? item.high ?? item.low ?? 0);
          const barH = (val / yMax) * plotH;
          const x = padL + idx * slotW + (slotW - barW) / 2;
          const y = padT + plotH - barH;
          const valLabel = amountText(
            { ...item, unit: item.unit ?? figure.unit, per: item.per ?? figure.per },
            locale,
            true,
          );
          return (
            <g key={idx}>
              <rect
                x={x}
                y={y}
                width={barW}
                height={Math.max(1, barH)}
                rx={4}
                className={item.highlight ? "rq-bar rq-bar--hi" : "rq-bar"}
              />
              <text
                x={x + barW / 2}
                y={y - 6}
                textAnchor="middle"
                className="rq-bar-val-lbl"
              >
                {valLabel}
              </text>
              <text
                x={x + barW / 2}
                y={padT + plotH + 18}
                textAnchor="middle"
                className="rq-axis-tick"
              >
                {item.label.length > 14 ? `${item.label.slice(0, 12)}...` : item.label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function TimeChart({ figure }: { figure: LineFigure }) {
  const { locale, t } = useRenderer();
  const series = figure.series.filter((s) => s.points.length > 0);
  if (series.length === 0) return <p className="rq-empty">{t("figure.noData")}</p>;

  const xs: string[] = [];
  for (const s of series) {
    for (const pt of s.points) {
      if (!xs.includes(pt.x)) xs.push(pt.x);
    }
  }
  const allY = series.flatMap((s) =>
    s.points.map((p) => p.y).filter((y): y is number => typeof y === "number" && Number.isFinite(y)),
  );
  if (allY.length === 0 || xs.length === 0) return <p className="rq-empty">{t("figure.noData")}</p>;

  const minRaw = Math.min(0, ...allY);
  const maxRaw = Math.max(...allY);
  const ticks = niceTicks(minRaw, maxRaw || 1, 4);
  const yMin = ticks[0] ?? 0;
  const yMax = ticks[ticks.length - 1] ?? 1;
  const ySpan = yMax - yMin || 1;

  const width = 580;
  const height = 228;
  const padL = 56;
  const padR = 20;
  const padT = 18;
  const padB = 38;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const xPos = (x: string) => {
    const idx = xs.indexOf(x);
    if (xs.length <= 1) return padL + plotW / 2;
    return padL + (idx / (xs.length - 1)) * plotW;
  };
  const yPos = (y: number) => padT + plotH - ((y - yMin) / ySpan) * plotH;
  const xTickIdxs = axisTickIndexes(xs.length, 6);

  return (
    <div className="rq-line-wrap">
      {series.length > 1 ? (
        <div className="rq-legend">
          {series.map((s, si) => (
            <span key={s.name} className="rq-legend-item">
              <span
                className="rq-legend-swatch"
                style={{ backgroundColor: SERIES_COLORS[si % SERIES_COLORS.length] }}
                aria-hidden="true"
              />
              <span>{s.name}</span>
            </span>
          ))}
        </div>
      ) : null}

      <svg
        className="rq-chart-svg"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={figure.title}
        focusable="false"
      >
        {ticks.map((tick, idx) => {
          const y = yPos(tick);
          return (
            <g key={idx}>
              <line x1={padL} y1={y} x2={width - padR} y2={y} className="rq-grid-line" />
              <text x={padL - 8} y={y} textAnchor="end" dominantBaseline="middle" className="rq-axis-tick">
                {formatNumber(tick, figure.unit, null, locale, true)}
              </text>
            </g>
          );
        })}

        {xTickIdxs.map((idx) => {
          const label = xs[idx]!;
          const x = xPos(label);
          return (
            <text
              key={idx}
              x={x}
              y={padT + plotH + 20}
              textAnchor={idx === 0 ? "start" : idx === xs.length - 1 ? "end" : "middle"}
              className="rq-axis-tick"
            >
              {label}
            </text>
          );
        })}

        {series.map((s, si) => {
          const color = SERIES_COLORS[si % SERIES_COLORS.length]!;
          const valid = s.points.filter((p): p is { x: string; y: number } => typeof p.y === "number" && Number.isFinite(p.y));
          if (valid.length === 0) return null;
          const linePath = valid
            .map((p, idx) => `${idx === 0 ? "M" : "L"}${xPos(p.x).toFixed(1)} ${yPos(p.y).toFixed(1)}`)
            .join(" ");
          const first = valid[0]!;
          const last = valid[valid.length - 1]!;
          const areaPath =
            series.length === 1 && valid.length >= 2
              ? `${linePath} L${xPos(last.x).toFixed(1)} ${(padT + plotH).toFixed(1)} L${xPos(first.x).toFixed(1)} ${(padT + plotH).toFixed(1)} Z`
              : null;

          return (
            <g key={s.name}>
              {areaPath ? <path d={areaPath} fill={color} fillOpacity={0.12} /> : null}
              <path d={linePath} fill="none" stroke={color} strokeWidth={2.2} strokeLinejoin="round" strokeLinecap="round" />
              {valid.map((p, pi) => (
                <circle
                  key={pi}
                  cx={xPos(p.x)}
                  cy={yPos(p.y)}
                  r={valid.length <= 16 ? 3.2 : 2.2}
                  fill={color}
                  className="rq-line-dot"
                >
                  <title>{`${s.name} (${p.x}): ${formatNumber(p.y, s.unit ?? figure.unit, s.per ?? figure.per, locale, true)}`}</title>
                </circle>
              ))}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function ShareChart({ figure }: { figure: ShareFigure }) {
  const { locale, t } = useRenderer();
  const slices = figure.slices.filter((s) => Number.isFinite(s.value) && s.value > 0);
  if (slices.length === 0) return <p className="rq-empty">{t("figure.noData")}</p>;

  const total = figure.total && figure.total > 0 ? figure.total : slices.reduce((a, b) => a + b.value, 0);
  const mode = shareForm(figure);

  if (mode === "stack") {
    return (
      <div className="rq-share-stack">
        <div className="rq-stack-bar" role="img" aria-label={figure.title}>
          {slices.map((slice, idx) => {
            const pct = (slice.value / total) * 100;
            return (
              <div
                key={idx}
                className="rq-stack-seg"
                style={{
                  width: `${pct}%`,
                  backgroundColor: SERIES_COLORS[idx % SERIES_COLORS.length],
                }}
                title={`${slice.label}: ${formatShare(pct, locale)}`}
              />
            );
          })}
        </div>

        <ul className="rq-share-legend">
          {slices.map((slice, idx) => {
            const pct = (slice.value / total) * 100;
            return (
              <li key={idx} className="rq-share-row">
                <span className="rq-share-name">
                  <span
                    className="rq-legend-swatch"
                    style={{ backgroundColor: SERIES_COLORS[idx % SERIES_COLORS.length] }}
                    aria-hidden="true"
                  />
                  <span>{slice.label}</span>
                  <CiteChips ids={slice.refs} />
                </span>
                <span className="rq-share-val">
                  {figure.unit === "pct" || !figure.unit
                    ? formatShare(pct, locale)
                    : `${formatNumber(slice.value, figure.unit, null, locale, true)} (${formatShare(pct, locale)})`}
                </span>
              </li>
            );
          })}
        </ul>
      </div>
    );
  }

  // Donut mode for 6+ slices
  const r = 64;
  const cx = 86;
  const cy = 86;
  const circumference = 2 * Math.PI * r;
  let offset = 0;

  return (
    <div className="rq-share-donut">
      <svg
        width={172}
        height={172}
        viewBox="0 0 172 172"
        className="rq-donut-svg"
        role="img"
        aria-label={figure.title}
        focusable="false"
      >
        <g transform={`rotate(-90 ${cx} ${cy})`}>
          {slices.map((slice, idx) => {
            const frac = slice.value / total;
            const dash = frac * circumference;
            const segOffset = offset;
            offset += dash;
            return (
              <circle
                key={idx}
                cx={cx}
                cy={cy}
                r={r}
                fill="none"
                stroke={SERIES_COLORS[idx % SERIES_COLORS.length]}
                strokeWidth={22}
                strokeDasharray={`${Math.max(0, dash - 1)} ${circumference}`}
                strokeDashoffset={-segOffset}
              />
            );
          })}
        </g>
      </svg>

      <ul className="rq-share-legend">
        {slices.map((slice, idx) => {
          const pct = (slice.value / total) * 100;
          return (
            <li key={idx} className="rq-share-row">
              <span className="rq-share-name">
                <span
                  className="rq-legend-swatch"
                  style={{ backgroundColor: SERIES_COLORS[idx % SERIES_COLORS.length] }}
                  aria-hidden="true"
                />
                <span>{slice.label}</span>
                <CiteChips ids={slice.refs} />
              </span>
              <span className="rq-share-val">{formatShare(pct, locale)}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function ChangeChart({ figure }: { figure: ChangeFigure }) {
  const { locale, t } = useRenderer();
  if (!figure.items || figure.items.length === 0) {
    return <p className="rq-empty">{t("figure.noData")}</p>;
  }

  const max = Math.max(
    1e-9,
    ...figure.items.flatMap((it) => [Math.abs(it.before), Math.abs(it.after)]),
  );

  return (
    <div className="rq-change">
      <div className="rq-change-legend">
        <span className="rq-legend-item">
          <span className="rq-change-dot rq-change-dot--before" aria-hidden="true" />
          <span>{figure.beforeLabel || t("figure.before")}</span>
        </span>
        <span className="rq-legend-item">
          <span className="rq-change-dot rq-change-dot--after" aria-hidden="true" />
          <span>{figure.afterLabel || t("figure.after")}</span>
        </span>
      </div>

      <div className="rq-change-rows">
        {figure.items.map((item, idx) => {
          const d = deltaText(item.before, item.after, locale);
          const beforePct = (Math.abs(item.before) / max) * 100;
          const afterPct = (Math.abs(item.after) / max) * 100;
          const left = Math.min(beforePct, afterPct);
          const span = Math.abs(afterPct - beforePct);
          const unit = item.unit ?? figure.unit;
          const per = item.per ?? figure.per;
          return (
            <div key={idx} className="rq-change-row">
              <div className="rq-change-head">
                <span className="rq-change-label">
                  {item.label}
                  <CiteChips ids={item.refs} />
                </span>
                <span className="rq-change-nums">
                  <span className="rq-change-before">
                    {formatNumber(item.before, unit, per, locale, true)}
                  </span>
                  <span className="rq-change-arrow" aria-hidden="true">
                    {"\u2192"}
                  </span>
                  <strong className="rq-change-after">
                    {formatNumber(item.after, unit, per, locale, true)}
                  </strong>
                  <span className={`rq-delta rq-delta--${d.dir}`}>{d.text}</span>
                </span>
              </div>

              <div className="rq-change-track" aria-hidden="true">
                <div
                  className={`rq-change-span rq-change-span--${d.dir}`}
                  style={{ left: `${left}%`, width: `${Math.max(1, span)}%` }}
                />
                <span className="rq-change-pin rq-change-pin--before" style={{ left: `${beforePct}%` }} />
                <span className="rq-change-pin rq-change-pin--after" style={{ left: `${afterPct}%` }} />
              </div>

              {item.note ? (
                <p className="rq-change-note">
                  <FigureText text={item.note} />
                </p>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}

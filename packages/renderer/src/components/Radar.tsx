// 5-dimension Scorecard Radar Chart with SVG polygon, rings, labels, and accessible breakdown.

import { useRenderer } from "../i18n.js";
import { radarShape, type NormalizedScorecard } from "../model.js";
import { SCORE_KEYS } from "../refs.js";
import { CiteChips, FigureText } from "./CiteChips.js";

export interface RadarChartProps {
  scorecard: NormalizedScorecard;
  className?: string;
}

export function RadarChart({ scorecard, className = "" }: RadarChartProps) {
  const { t, format } = useRenderer();
  const geom = radarShape(scorecard.scores, 160, 134, 82, 22);

  return (
    <div className={`rq-radar-wrap ${className}`.trim()}>
      <div className="rq-radar-visual">
        <svg
          className="rq-radar-svg"
          viewBox="0 0 320 268"
          role="img"
          aria-label={t("score.title")}
          focusable="false"
        >
          {geom.rings.map((points, idx) => (
            <polygon
              key={idx}
              points={points}
              className={`rq-radar-ring${idx === geom.rings.length - 1 ? " rq-radar-ring--outer" : ""}`}
            />
          ))}

          {geom.spokes.map((s, idx) => (
            <line
              key={idx}
              x1={s.x1}
              y1={s.y1}
              x2={s.x2}
              y2={s.y2}
              className="rq-radar-spoke"
            />
          ))}

          <polygon points={geom.polygon} className="rq-radar-shape" />

          {geom.vertices.map((v) =>
            v.score !== null ? (
              <circle key={v.key} cx={v.x} cy={v.y} r={3.5} className="rq-radar-dot" />
            ) : null,
          )}

          {geom.vertices.map((v) => (
            <g key={v.key}>
              <text
                x={v.labelX}
                y={v.labelY}
                textAnchor={v.anchor}
                dominantBaseline="middle"
                className="rq-radar-label"
              >
                {t(`score.${v.key}`)}
              </text>
              <text
                x={v.labelX}
                y={v.labelY + 13}
                textAnchor={v.anchor}
                dominantBaseline="middle"
                className="rq-radar-val"
              >
                {v.score !== null ? format.decimal(v.score, { maximumFractionDigits: 1 }) : "\u2014"}
              </text>
            </g>
          ))}
        </svg>

        {scorecard.composite !== null ? (
          <div className="rq-radar-composite">
            <span className="rq-radar-composite-label">{t("score.composite")}</span>
            <strong className="rq-radar-composite-num">
              {format.decimal(scorecard.composite, { maximumFractionDigits: 1 })}
              <span className="rq-radar-composite-max">/10</span>
            </strong>
          </div>
        ) : null}
      </div>

      <div className="rq-radar-list-col">
        <dl className="rq-radar-list">
          {SCORE_KEYS.map((key) => {
            const raw = scorecard.scores[key];
            const num = typeof raw === "number" && Number.isFinite(raw) ? raw : null;
            const note = scorecard.notes[key];
            const pct = num !== null ? Math.max(0, Math.min(100, (num / 10) * 100)) : 0;
            return (
              <div key={key} className="rq-radar-row">
                <div className="rq-radar-row-head">
                  <dt className="rq-radar-row-name">{t(`score.${key}`)}</dt>
                  <dd className="rq-radar-row-score">
                    {num !== null ? (
                      t("score.outOf", { score: format.decimal(num, { maximumFractionDigits: 1 }) })
                    ) : (
                      <span className="rq-muted">{t("score.notFound")}</span>
                    )}
                  </dd>
                </div>
                <div className="rq-radar-bar-track" aria-hidden="true">
                  <div className="rq-radar-bar-fill" style={{ width: `${pct}%` }} />
                </div>
                {note ? (
                  <p className="rq-radar-row-note">
                    <FigureText text={note} />
                  </p>
                ) : null}
              </div>
            );
          })}
        </dl>

        {scorecard.summary ? (
          <p className="rq-radar-summary">
            <FigureText text={scorecard.summary} />
            <CiteChips ids={scorecard.refs} />
          </p>
        ) : null}
      </div>
    </div>
  );
}

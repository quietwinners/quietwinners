import {
  radarShape,
  scoredDimensions,
  scoreForChapter,
  scoreNumber,
  scoreValue,
} from "./coverModel.js";
import { reportText } from "./lib/copy.js";
import { compositeScore } from "./lib/scores.js";
import { STAR_PATH, StarCut, useStarId } from "./Marks.js";
import { useReport } from "./ReportContext.js";
import { starCuts } from "./stars.js";
import type { ReportDocument, Score } from "./types.js";
import {
  type ReportLocale,
  SCORE_COPY,
  SCORE_COUNT,
  type ScoreKey,
  SENTINEL_COPY,
} from "./vocab.js";

// Distance of the labels from the outer ring, a tenth of its diameter, then their font size and line
// height. The view box is fitted around the estimated width of the labels, so that none is cut off
// at any size.
const LABEL_GAP = 0.1;
const FONT = 13;
const LINE = 16;
// Radius of the dots. Hollow ones are drawn smaller by half of their 1.5 stroke, which makes both
// look the same size.
const DOT = 4;
// Width of a star under a label, and the step from one star to the next. The path of a star starts
// at (2, 2) and is 20 wide.
const STAR = 10;
const STAR_STEP = 11.4;
const STARS_WIDTH = 4 * STAR_STEP + STAR;
const STAR_SCALE = STAR / 20;
const WIDE = /[\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef]/;
const textWidth = (text: string) =>
  [...text].reduce((width, char) => width + (WIDE.test(char) ? FONT : FONT * 0.56), 0);
const polar = (r: number, deg: number): [number, number] => [
  r * Math.cos((deg * Math.PI) / 180),
  r * Math.sin((deg * Math.PI) / 180),
];
const f = (n: number) => Math.round(n * 10) / 10;

/**
 * Splits a long name at the space nearest its middle. On one line it would widen the view box, and
 * the text would come out too small in a narrow column.
 */
function nameLines(name: string): string[] {
  if ([...name].length <= 10 || !name.includes(" ")) return [name];
  const mid = name.length / 2;
  let split = -1;
  for (let i = 0; i < name.length; i++)
    if (name[i] === " " && (split < 0 || Math.abs(i - mid) < Math.abs(split - mid))) split = i;
  return [name.slice(0, split), name.slice(split + 1)];
}

/**
 * One axis. `value` is the mean of the scoring rounds, from 1 to 5. When it is null, `sentinel`
 * says whether the score is undetermined or does not apply.
 */
export interface RadarScore {
  key: ScoreKey;
  value: number | null;
  sentinel: Score["sentinel"];
}

/**
 * Radar with rings from 1 to 5 and a row of stars under each name. An axis without a score must not
 * look like a scored one: it gets a hollow dot halfway out, dashed lines to its neighbors, no share
 * in the fill, and a note below the chart. `current` marks the dimension of the chapter being read.
 */
export function RadarChart({
  scores,
  locale,
  size = 168,
  current,
}: {
  scores: readonly RadarScore[];
  locale: ReportLocale;
  size?: number;
  current?: ScoreKey;
}) {
  const t = reportText(locale);
  const starId = useStarId();
  const n = scores.length;
  if (n < 3) return null;
  const R = size / 2;
  const ang = (i: number) => -90 + (360 / n) * i;
  const values = scores.map(({ value }) =>
    value !== null && Number.isFinite(value) && value >= 1 && value <= 5 ? value : null,
  );
  const { points, edges, area } = radarShape(values);
  const at = (i: number, v: number) => polar((R * v) / 5, ang(i));
  const xy = (i: number) => at(i, points[i]?.value ?? 0).map(f);

  // Each label has the name on one or two lines, then the stars, or a dash without a score. The
  // angle of its axis decides on the alignment. The box around all labels becomes the view box.
  let [minX, maxX, minY, maxY] = [-R, R, -R, R];
  const labels = scores.map(({ key, sentinel }, i) => {
    const [x, y] = polar(R + size * LABEL_GAP, ang(i));
    const cos = Math.cos((ang(i) * Math.PI) / 180);
    const sin = Math.sin((ang(i) * Math.PI) / 180);
    const anchor: "start" | "end" | "middle" = cos > 0.3 ? "start" : cos < -0.3 ? "end" : "middle";
    const value = values[i] ?? null;
    const lines = [...nameLines(SCORE_COPY[key].short[locale]), ...(value === null ? ["–"] : [])];
    const rows = lines.length + (value === null ? 0 : 1);
    // Baseline of the first line. Labels at the top stand above their corner and those at the
    // bottom below it; at the sides they are centered on it.
    const top =
      sin < -0.5 ? y - 5 - (rows - 1) * LINE : sin > 0.5 ? y + 14 : y - 4 - ((rows - 2) * LINE) / 2;
    const width = Math.max(...lines.map(textWidth), value === null ? 0 : STARS_WIDTH);
    const left = anchor === "start" ? x : anchor === "end" ? x - width : x - width / 2;
    minX = Math.min(minX, left);
    maxX = Math.max(maxX, left + width);
    minY = Math.min(minY, top - FONT);
    maxY = Math.max(maxY, top + (rows - 1) * LINE + 4);
    // Left end of the stars, aligned like the text, and their middle at the height of the last line
    const starsLeft =
      anchor === "start" ? x : anchor === "end" ? x - STARS_WIDTH : x - STARS_WIDTH / 2;
    const starsMid = top + (rows - 1) * LINE - 4.6;
    return {
      key,
      x,
      y: top,
      anchor,
      value,
      lines,
      starsLeft,
      starsMid,
      missingText: SENTINEL_COPY[sentinel ?? "undetermined"][locale],
    };
  });
  const viewBox = [minX - 4, minY - 4, maxX - minX + 8, maxY - minY + 8].map(f).join(" ");

  const joiner = t("punct.semicolon");
  const missingNotes = labels
    .filter((label) => label.value === null)
    .map((label) =>
      t("radar.missing", {
        dimension: SCORE_COPY[label.key].short[locale],
        status: label.missingText,
      }),
    );
  const summary = labels
    .map(
      (label) =>
        `${SCORE_COPY[label.key].name[locale]} ${label.value === null ? label.missingText : `${scoreNumber(label.value, locale)}/5`}`,
    )
    .join(joiner);

  return (
    <figure className="rq-radar-figure">
      <svg
        className="rq-radar"
        viewBox={viewBox}
        role="img"
        aria-label={`${t("Five scores")}: ${summary}`}
      >
        {[1, 2, 3, 4, 5].map((v) => (
          <circle
            key={v}
            className="rq-radar-ring"
            data-outer={v === 5 || undefined}
            cx={0}
            cy={0}
            r={f((R * v) / 5)}
          />
        ))}
        {scores.map(({ key }, i) => {
          const [x, y] = at(i, 5);
          return <line key={key} className="rq-radar-spoke" x1={0} y1={0} x2={f(x)} y2={f(y)} />;
        })}
        {area.length > 0 && (
          <polygon className="rq-radar-area" points={area.map((i) => xy(i).join(",")).join(" ")} />
        )}
        {edges.map(({ from, to, missing }) => {
          const [x1, y1] = xy(from);
          const [x2, y2] = xy(to);
          return (
            <line
              key={`${from}-${to}`}
              className="rq-radar-edge"
              data-missing={missing || undefined}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
            />
          );
        })}
        {points.map(({ missing }, i) => {
          const [cx, cy] = xy(i);
          const key = scores[i]?.key ?? i;
          return (
            <g key={key}>
              {scores[i]?.key === current && (
                <circle className="rq-radar-here" cx={cx} cy={cy} r={DOT + 3.5} />
              )}
              {missing ? (
                <circle className="rq-radar-hollow" cx={cx} cy={cy} r={DOT - 0.75} />
              ) : (
                <circle className="rq-radar-dot" cx={cx} cy={cy} r={DOT} />
              )}
            </g>
          );
        })}
        {labels.map((label) => (
          <g key={label.key} aria-hidden="true">
            <text
              className="rq-radar-label"
              data-missing={label.value === null || undefined}
              data-current={label.key === current || undefined}
              x={f(label.x)}
              y={f(label.y)}
              textAnchor={label.anchor}
            >
              {label.lines.map((line, index) => (
                <tspan
                  key={index}
                  className={
                    label.value === null && index === label.lines.length - 1
                      ? "rq-radar-rank"
                      : "rq-radar-name"
                  }
                  x={f(label.x)}
                  dy={index === 0 ? 0 : LINE}
                >
                  {line}
                </tspan>
              ))}
            </text>
            {label.value !== null &&
              starCuts(label.value).map((cut, j) => {
                // Inline, so that the gradient wins over the fills of `.rq-radar-star`, also in
                // high contrast
                const partial = cut > 0 && cut < 1;
                const id = `${starId}-${label.key}`;
                return (
                  <g key={j}>
                    {partial && <StarCut id={id} cut={cut} />}
                    <path
                      className="rq-radar-star"
                      data-on={cut === 1 || undefined}
                      style={partial ? { fill: `url(#${id})` } : undefined}
                      d={STAR_PATH}
                      transform={`translate(${f(label.starsLeft + j * STAR_STEP - 2 * STAR_SCALE)} ${f(label.starsMid - STAR / 2 - 2 * STAR_SCALE)}) scale(${STAR_SCALE})`}
                    />
                  </g>
                );
              })}
          </g>
        ))}
      </svg>
      {missingNotes.length > 0 && (
        <figcaption className="rq-radar-cap">{missingNotes.join(joiner)}</figcaption>
      )}
    </figure>
  );
}

/** A radar needs three axes; reports that scored fewer dimensions go without it. */
export function hasRadar(report: ReportDocument): boolean {
  return scoredDimensions(report).length >= 3;
}

/** Radar of the report, axes in chapter order. In a scored chapter its dimension is marked. */
export function Radar({ size }: { size?: number }) {
  const { report, locale, page } = useReport();
  const scores = scoredDimensions(report).map(({ key, score }) => ({
    key,
    value: scoreValue(score),
    sentinel: score.sentinel,
  }));
  const current =
    page === "cover" || page === "appendix" ? undefined : scoreForChapter(report, page)?.key;
  return <RadarChart scores={scores} locale={locale} size={size} current={current} />;
}

/**
 * Line above the radar: a title and, when enough dimensions have a score, the Indie score. The
 * space before the number is for screen readers and copying; the gap on screen is set in CSS.
 */
export function RadarHead() {
  const { report, locale } = useReport();
  const t = reportText(locale);
  const score = compositeScore(report.verdict.scorecard);
  const complete = scoredDimensions(report).length === SCORE_COUNT;
  return (
    <p className="rq-radar-title">
      <span aria-hidden="true">{complete ? t("Five scores") : t("Scorecard")}</span>
      {score !== null && (
        <span className="rq-radar-score" title={t("score.hint")}>
          {t("Indie score")} <span className="rq-radar-score-num">{score}</span>
        </span>
      )}
    </p>
  );
}

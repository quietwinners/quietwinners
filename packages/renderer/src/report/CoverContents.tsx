import {
  rankOf,
  scoredDimensions,
  scoreForChapter,
  scoreNumber,
  scoreValue,
} from "./coverModel.js";
import { reportText } from "./lib/copy.js";
import { LockIcon, ScoreStars } from "./Marks.js";
import { useReport } from "./ReportContext.js";
import type { Score } from "./types.js";
import { Link } from "./ui.js";
import { pageCopy, SCORE_COPY, type ScoreKey, SENTINEL_COPY } from "./vocab.js";

/** Stars and the name of the level; without a score only what stands in for it. */
function ScoreLevel({ found: { key, score } }: { found: { key: ScoreKey; score: Score } }) {
  const { locale } = useReport();
  const t = reportText(locale);
  const rank = rankOf(score);
  const value = scoreValue(score);
  return (
    <>
      {value !== null && (
        <ScoreStars
          value={value}
          label={t("{rank} out of 5", { rank: scoreNumber(value, locale) })}
        />
      )}
      <span>
        {rank === null
          ? SENTINEL_COPY[score.sentinel ?? "undetermined"][locale]
          : SCORE_COPY[key].levels[rank][locale]}
      </span>
    </>
  );
}

/**
 * Contents on the overview: the chapters with their questions and scores. A locked report shows
 * both as well.
 */
export function CoverContents() {
  const { report, locale, access, hrefFor } = useReport();
  const t = reportText(locale);
  const locked = access.state === "locked";
  const appendix = pageCopy(report, "appendix", locale);
  return (
    <>
      <h2 className="rq-h2">{t("Contents")}</h2>
      <div className="rq-chapters">
        {/* Without chapters to carry the scores, they are listed on their own */}
        {!report.parts.length &&
          scoredDimensions(report).map((found, index) => (
            <div key={found.key} className="rq-chapter-row">
              <span className="rq-chapter-no" aria-hidden="true">
                {index + 1}
              </span>
              <span className="rq-chapter-name">{SCORE_COPY[found.key].name[locale]}</span>
              <span className="rq-chapter-score">
                <ScoreLevel found={found} />
              </span>
            </div>
          ))}
        {report.parts.map((part, index) => {
          const found = scoreForChapter(report, part.id);
          const { name, question } = pageCopy(report, part.id, locale);
          return (
            <Link key={part.id} to={hrefFor(part.id)} className="rq-chapter-row">
              <span className="rq-chapter-no" aria-hidden="true">
                {index + 1}
              </span>
              <span className="rq-chapter-name">{name}</span>
              {/* Left out when empty: on phones it is a row of its own and would leave a gap */}
              {(found || locked) && (
                <span className="rq-chapter-score">
                  {found && <ScoreLevel found={found} />}
                  {locked && (
                    <span className="rq-locked-tag">
                      <LockIcon />
                      {t("Locked")}
                    </span>
                  )}
                </span>
              )}
              {question && <span className="rq-chapter-q">{question}</span>}
            </Link>
          );
        })}
      </div>
      <Link to={hrefFor("appendix")} className="rq-appendix-row">
        <b>{appendix.name}</b>
        <span>
          {appendix.question}
          {report.gaps && ` · ${t("Not covered this time")}`}
        </span>
        {locked && <LockIcon label={t("Locked")} />}
      </Link>
    </>
  );
}

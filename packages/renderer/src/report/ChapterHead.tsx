import { Cites, RichText } from "./Citations.js";
import { reportText } from "./lib/copy.js";
import { ScoreStars } from "./Marks.js";
import {
  citedIds,
  rankOf,
  scoreForChapter,
  scoreNumber,
  scoreValue,
  sectionHeading,
} from "./model.js";
import { useReport } from "./ReportContext.js";
import { SiteHead } from "./SiteHead.js";
import type { ChapterKey, Section } from "./types.js";
import { pageCopy, SCORE_COPY, SENTINEL_COPY } from "./vocab.js";

/**
 * Heading of a section. One with a role has a fixed title, and its own headline goes below as a
 * subtitle unless the two say the same.
 */
export function SectionTitle({ section }: { section: Pick<Section, "headline" | "role"> }) {
  const { locale } = useReport();
  const heading = sectionHeading(section, locale);
  if (heading.subtitle === null) return <span>{heading.title}</span>;
  return (
    <span className="rq-section-t">
      <span>{heading.title}</span>
      <span className="rq-section-sub">{heading.subtitle}</span>
    </span>
  );
}

/** In the card, in place of a title and of text that are still on their way. */
const GHOST_TITLE = (
  <div className="rq-scorecard-title rq-ghost-title" aria-hidden="true">
    &nbsp;
  </div>
);
const GHOST_TEXT = (
  <div className="rq-ghosts" aria-hidden="true">
    <div className="rq-ghost-line" />
    <div className="rq-ghost-line" data-short />
  </div>
);

/**
 * Top of a chapter: number, name, the question it answers, and a card with the score and what it
 * rests on. Without a score the card has the title of the chapter and, in the opening chapter, the
 * storyline. While access is pending, gray lines stand in for a title, reasoning, or storyline that
 * a host does not have yet, so that the card keeps about its height when they arrive.
 */
export function ChapterHead({ chapter, no }: { chapter: ChapterKey; no: number }) {
  const { report, locale, access } = useReport();
  const t = reportText(locale);
  const part = report.parts.find((item) => item.id === chapter);
  const found = scoreForChapter(report, chapter);
  const rank = found ? rankOf(found.score) : null;
  const value = found ? scoreValue(found.score) : null;
  const { name, question } = pageCopy(report, chapter, locale);
  // The chapter without a score opens with the storyline of the whole report
  const story = chapter === "overview" ? report.opening_hook : "";
  const pending = access.state === "pending";
  const ghost = pending ? GHOST_TEXT : null;
  const title = part?.title ? (
    <h2 className="rq-scorecard-title">{part.title}</h2>
  ) : (
    pending && GHOST_TITLE
  );
  return (
    <header>
      <SiteHead />
      <div className="rq-ch-kicker">
        <span className="rq-ch-no" aria-hidden="true">
          {no}
        </span>
        <h1 className="rq-ch-name">{name}</h1>
      </div>
      {question && <p className="rq-ch-q">{question}</p>}
      {found ? (
        <section className="rq-scorecard" aria-label={SCORE_COPY[found.key].name[locale]}>
          <div className="rq-scorecard-l">
            <span className="rq-scorecard-dim">{SCORE_COPY[found.key].name[locale]}</span>
            {value !== null && (
              <ScoreStars
                value={value}
                size="lg"
                label={t("{rank} out of 5", { rank: scoreNumber(value, locale) })}
              />
            )}
            <span className="rq-scorecard-level" data-null={rank === null || undefined}>
              {rank === null
                ? SENTINEL_COPY[found.score.sentinel ?? "undetermined"][locale]
                : SCORE_COPY[found.key].levels[rank][locale]}
            </span>
          </div>
          <div className="rq-scorecard-r">
            {title}
            {found.score.basis || found.score.refs.length > 0 ? (
              <div className="rq-scorecard-basis">
                <RichText markdown={found.score.basis} inline />
                {/* A basis that cites its own sources needs no list after it */}
                {!citedIds(found.score.basis).length && <Cites refs={found.score.refs} />}
              </div>
            ) : (
              ghost
            )}
          </div>
        </section>
      ) : title || story ? (
        <section className="rq-scorecard" data-kind="story">
          <div className="rq-scorecard-r">
            {chapter === "overview" && (
              <span className="rq-scorecard-dim">{t("The storyline")}</span>
            )}
            {title}
            {story ? (
              <div className="rq-scorecard-basis">
                <RichText markdown={story} />
              </div>
            ) : (
              chapter === "overview" && ghost
            )}
          </div>
        </section>
      ) : null}
    </header>
  );
}

import { ArrowRight, Lightbulb } from "lucide-react";
import { useState } from "react";
import { ChapterHead, SectionTitle } from "./ChapterHead.js";
import { Cites, MarginBlock, RichText, SectionMain, SourceList } from "./Citations.js";
import { CiteScope } from "./CiteScope.js";
import { FigureById } from "./Figures.js";
import { KeyMoments } from "./KeyMoments.js";
import { reportText } from "./lib/copy.js";
import { asUiLocale } from "./lib/langs.js";
import { ScoreStars } from "./Marks.js";
import type { MomentKind } from "./momentModel.js";
import {
  blockCitations,
  citedIds,
  endingRows,
  figureContent,
  nextPage,
  outlineSections,
  riskCitations,
  scoreForChapter,
  scoreNumber,
  scoreValue,
  sectionCitations,
  timelineCitations,
} from "./model.js";
import { useReport } from "./ReportContext.js";
import { ReportEnding } from "./ReportEnding.js";
import { ChapterSections, SectionPill } from "./SectionNav.js";
import type { ChapterKey, Section } from "./types.js";
import { Link } from "./ui.js";
import { useSectionBlocks } from "./useSectionBlocks.js";
import { pageCopy, SCORE_COUNT } from "./vocab.js";

/** A section: heading, text with figures where it points at them, and takeaway. */
function SectionView({
  chapter,
  section,
  number,
}: {
  chapter: ChapterKey;
  section: Section;
  number: string;
}) {
  const { report, locale, numbers } = useReport();
  const t = reportText(locale);
  const blocks = useSectionBlocks(chapter, section);
  const titled = outlineSections({ sections: [section] }).length > 0;
  return (
    <CiteScope className="rq-sec" aria-labelledby={titled ? `sec-${section.id}` : undefined}>
      <SectionMain>
        {titled && (
          <h2 className="rq-section-h" id={`sec-${section.id}`}>
            <span className="rq-section-no">{number}</span>
            <SectionTitle section={section} />
          </h2>
        )}
        {blocks.map((block, i) =>
          block.kind === "text" ? (
            <div key={i} className="rq-prose">
              <RichText markdown={block.markdown} notes />
            </div>
          ) : (
            <MarginBlock
              key={block.id}
              ids={blockCitations(report, { figure: figureContent(report, block.id) })}
            >
              <FigureById id={block.id} />
            </MarginBlock>
          ),
        )}
        {section.takeaway.trim() && (
          <MarginBlock ids={blockCitations(report, { takeaway: section.takeaway })}>
            <aside className="rq-takeaway">
              <Lightbulb className="rq-takeaway-icon" aria-hidden="true" />
              <div className="rq-takeaway-body">
                <b className="rq-takeaway-label">{t("In short")}</b>
                <span className="rq-takeaway-text">
                  <RichText markdown={section.takeaway} inline />
                </span>
              </div>
            </aside>
          </MarginBlock>
        )}
      </SectionMain>
      <SideNotes ids={sectionCitations(report, chapter, section, numbers)} />
    </CiteScope>
  );
}

/**
 * The key moments, placed before the first section so that the story comes before its details. They
 * have margin sources of their own, which follow the kind of event a reader picks.
 */
function Moments() {
  const { report, locale, numbers, flat } = useReport();
  const t = reportText(locale);
  const [picked, setPicked] = useState<MomentKind | null>(null);
  // Another version of the report may have no such events
  const kind = report.timeline.some((event) => event.kind === picked) ? picked : null;
  const timeline = report.timeline.filter((event) => kind === null || event.kind === kind);
  return (
    <CiteScope className="rq-sec rq-moments" id="key-moments" aria-label={t("Key moments")}>
      <SectionMain>
        <MarginBlock ids={blockCitations(report, { timeline })}>
          <KeyMoments kind={kind} onKind={flat ? undefined : setPicked} />
        </MarginBlock>
      </SectionMain>
      <SideNotes ids={timelineCitations(report, numbers, timeline)} />
    </CiteScope>
  );
}

/** The risks that belong to this chapter. */
function Risks({ chapter }: { chapter: ChapterKey }) {
  const { report, locale, numbers } = useReport();
  const t = reportText(locale);
  const risks = report.risks.filter((risk) => risk.part === chapter);
  if (!risks.length) return null;
  return (
    <CiteScope className="rq-sec rq-risks" id="watch-out" aria-labelledby="watch-out-h">
      <SectionMain>
        <h2 className="rq-label" id="watch-out-h">
          {t("Watch out")}
        </h2>
        {risks.map((risk, i) => (
          <MarginBlock key={i} ids={blockCitations(report, { risk })}>
            <div className="rq-risk">
              <span className="rq-risk-mark" aria-hidden="true">
                !
              </span>
              <div className="rq-risk-body">
                <b>{risk.label}</b>
                {t("punct.sentenceEnd")}
                <RichText markdown={risk.body} inline />
                <Cites refs={risk.sources.filter((id) => !citedIds(risk.body).includes(id))} />
              </div>
            </div>
          </MarginBlock>
        ))}
      </SectionMain>
      <SideNotes ids={riskCitations(report, chapter, numbers)} />
    </CiteScope>
  );
}

/**
 * Source list at the end of a section. From 1280px up chapter.css hides it, as the sources are then
 * beside the text.
 */
function SideNotes({ ids }: { ids: readonly string[] }) {
  const { locale, sources } = useReport();
  const t = reportText(locale);
  if (!ids.some((id) => sources.has(id))) return null;
  return (
    <aside className="rq-notes" aria-label={t("Sources for this section")}>
      <p className="rq-notes-h" aria-hidden="true">
        {t("Sources")}
      </p>
      <SourceList ids={ids} variant="notes" />
    </aside>
  );
}

/**
 * Link to the next page. The one on the overview says "Start reading" and only shows on narrow
 * screens, as the overview ends with the contents on wide ones (`data-start` in mobile.css).
 */
export function NextChapter() {
  const { report, locale, page, hrefFor, flat } = useReport();
  const t = reportText(locale);
  const next = nextPage(report, page);
  // On a flat page the next chapter follows right below
  if (!next || next === "cover" || flat) return null;
  const index = report.parts.findIndex((part) => part.id === next);
  const found = next === "appendix" ? null : scoreForChapter(report, next);
  const value = found ? scoreValue(found.score) : null;
  const start = page === "cover";
  const { name, question } = pageCopy(report, next, locale);
  return (
    <Link className="rq-next" to={hrefFor(next)} data-start={start || undefined}>
      <span className="rq-next-no" aria-hidden="true">
        {index >= 0 ? index + 1 : ""}
      </span>
      <span className="rq-next-label">
        {next === "appendix" ? t("Appendix") : start ? t("Start reading") : t("Next chapter")}
      </span>
      <ArrowRight className="rq-next-arrow" aria-hidden="true" strokeWidth={1.6} />
      <span className="rq-next-name">{name}</span>
      <span className="rq-next-q">
        {question}
        {value !== null && (
          <ScoreStars
            value={value}
            label={t("{rank} out of 5", { rank: scoreNumber(value, locale) })}
          />
        )}
      </span>
    </Link>
  );
}

/**
 * Stands in for the text while access or the text itself is loading. It is a skeleton rather than a
 * lock, so that readers with access never see a locked page first. When loading fails, it offers to
 * try again.
 */
export function PendingBody() {
  const { locale, access } = useReport();
  const t = reportText(locale);
  if (access.state !== "pending") return null;
  if (access.onRetry)
    return (
      <section className="rq-pending">
        <div className="rq-pending-note" role="alert">
          <span>{t("This part of the report didn't load.")}</span>
          <button type="button" className="rq-btn" onClick={access.onRetry}>
            {t("Try again")}
          </button>
        </div>
      </section>
    );
  return <PendingSkeleton locale={locale} />;
}

/** Gray lines in place of text that is loading. Works outside a report too. */
export function PendingSkeleton({ locale }: { locale: string }) {
  const t = reportText(asUiLocale(locale));
  return (
    <section className="rq-pending" aria-busy="true">
      <span className="sr-only" role="status">
        {t("Loading the report")}
      </span>
      <div className="rq-ghosts" aria-hidden="true">
        <div className="rq-ghost-line" />
        <div className="rq-ghost-line" />
        <div className="rq-ghost-line" data-short />
        <div className="rq-ghost-block" />
        <div className="rq-ghost-line" />
        <div className="rq-ghost-line" data-short />
      </div>
    </section>
  );
}

/**
 * A chapter: its head, the sections, the risks, and the link to the next page. With full access the
 * last chapter ends with the closing panel instead.
 */
export function ChapterPage({ chapter }: { chapter: ChapterKey }) {
  const { report, access, slots } = useReport();
  const no = report.parts.findIndex((part) => part.id === chapter) + 1;
  const part = report.parts[no - 1];
  // The closing panel answers all five questions, so a report that scored fewer goes without it.
  const ending =
    access.state === "full" &&
    part !== undefined &&
    nextPage(report, chapter) === "appendix" &&
    endingRows(report).length === SCORE_COUNT;
  return (
    <div className="rq-chap">
      <ChapterHead chapter={chapter} no={no} />
      <ChapterSections no={no} />
      {access.state === "pending" ? (
        <PendingBody />
      ) : access.state === "locked" ? (
        slots.lockedBody?.(chapter, no)
      ) : !part ? null : (
        <article className="rq-chap-body">
          {report.timeline.length > 0 &&
            part.sections.some((section) => section.id === report.history_section) && <Moments />}
          {part.sections.map((section, i) => (
            <SectionView
              key={section.id}
              chapter={chapter}
              section={section}
              number={`${no}.${i + 1}`}
            />
          ))}
          <Risks chapter={chapter} />
        </article>
      )}
      {ending ? <ReportEnding /> : <NextChapter />}
      {part && <SectionPill no={no} />}
    </div>
  );
}

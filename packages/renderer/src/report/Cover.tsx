import { NextChapter } from "./ChapterPage.js";
import { CoverSources, RichText } from "./Citations.js";
import { CiteScope } from "./CiteScope.js";
import { CoverContents } from "./CoverContents.js";
import { CoverHead, CoverRadar } from "./CoverHead.js";
import { FactStrip } from "./FactStrip.js";
import type { ReportMessage } from "./lib/copy.js";
import { reportText } from "./lib/copy.js";
import { briefCitations } from "./model.js";
import { useReport } from "./ReportContext.js";
import type { OnePager } from "./types.js";

const SUMMARY_ROWS: readonly [Exclude<keyof OnePager, "headline">, ReportMessage][] = [
  ["what_it_does", "What it does"],
  ["why_it_grew", "Why it grew"],
  ["channels", "Channels"],
  ["revenue", "Revenue"],
  ["time_to_build", "Time to build"],
  ["main_risk", "Main risk"],
];

/**
 * The overview. Narrow screens (up to 1023px) put the numbers first, so there the radar and the
 * contents come before the text. Both are rendered in both places, and `data-at` hides one copy
 * (mobile.css): moving them with styles would leave focus and screen readers in the other order.
 */
export function Cover() {
  const { report, locale, access, numbers, slots } = useReport();
  const t = reportText(locale);
  const cited = briefCitations(report, numbers);
  const brief = report.product_brief.narrative_md;
  // Without a product brief the one-page summary takes its place
  const summary = SUMMARY_ROWS.flatMap(([key, label]) => {
    const text = report.one_pager?.[key]?.trim();
    return text ? [{ key, label: t(label), text }] : [];
  });
  // The headline opens the summary, unless the top of the page says it already
  const headline = report.one_pager?.headline.trim() ?? "";
  const lead = [report.title, report.tagline].includes(headline) ? "" : headline;
  const contents = (at: "wide" | "narrow") => (
    <div className="rq-cover-toc" data-at={at}>
      <CoverContents />
    </div>
  );
  return (
    <>
      <CoverHead />
      <FactStrip />
      {slots.afterFacts}
      <CoverRadar at="narrow" />
      {contents("narrow")}
      {(brief || lead || summary.length > 0) && (
        <CiteScope as="div" className="rq-two">
          <section>
            <h2 className="rq-label">{brief ? t("What it does") : t("One-page summary")}</h2>
            {brief ? (
              <div className="rq-prose">
                <RichText markdown={brief} />
              </div>
            ) : (
              <>
                {lead && <p className="rq-prose rq-summary-lead">{lead}</p>}
                <dl className="rq-summary">
                  {summary.map(({ key, label, text }) => (
                    <div key={key}>
                      <dt>{label}</dt>
                      <dd className="rq-prose">
                        <RichText markdown={text} />
                      </dd>
                    </div>
                  ))}
                </dl>
              </>
            )}
          </section>
          <CoverSources ids={cited} />
        </CiteScope>
      )}
      {contents("wide")}
      {slots.overviewEnd}
      {access.state === "locked" ? slots.lockedOverview : <NextChapter />}
    </>
  );
}

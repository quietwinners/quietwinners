import { NextChapter, PendingBody } from "./ChapterPage.js";
import { CoverSources, RichText } from "./Citations.js";
import { CiteScope } from "./CiteScope.js";
import { CoverContents } from "./CoverContents.js";
import { CoverHead, CoverRadar } from "./CoverHead.js";
import { FactStrip } from "./FactStrip.js";
import type { ReportMessage } from "./lib/copy.js";
import { reportText } from "./lib/copy.js";
import { briefCitations } from "./model.js";
import { useReport } from "./ReportContext.js";
import type { OnePager, ReportDocument } from "./types.js";

const SUMMARY_ROWS: readonly [Exclude<keyof OnePager, "headline">, ReportMessage][] = [
  ["what_it_does", "What it does"],
  ["why_it_grew", "Why it grew"],
  ["channels", "Channels"],
  ["revenue", "Revenue"],
  ["time_to_build", "Time to build"],
  ["main_risk", "Main risk"],
];

/**
 * What the one-page summary prints: its headline, unless the top of the page says it already, and
 * the answers. Null when there is nothing to print.
 */
function summaryOf({ one_pager: page, title, tagline }: ReportDocument) {
  const headline = page?.headline.trim() ?? "";
  const lead = [title, tagline].includes(headline) ? "" : headline;
  const rows = SUMMARY_ROWS.flatMap(([key, label]) => {
    const text = page?.[key]?.trim();
    return text ? [{ key, label, text }] : [];
  });
  return lead || rows.length ? { lead, rows } : null;
}

/** The one-page summary. Nothing for reports without one. */
export function OnePageSummary() {
  const { report, locale } = useReport();
  const t = reportText(locale);
  const summary = summaryOf(report);
  if (!summary) return null;
  return (
    <section>
      <h2 className="rq-label">{t("One-page summary")}</h2>
      {summary.lead && <p className="rq-prose rq-summary-lead">{summary.lead}</p>}
      <dl className="rq-summary">
        {summary.rows.map(({ key, label, text }) => (
          <div key={key}>
            <dt>{t(label)}</dt>
            <dd className="rq-prose">
              <RichText markdown={text} />
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** What the product does, or the one-page summary when there is no product brief, with sources. */
function CoverText() {
  const { report, locale, numbers } = useReport();
  const t = reportText(locale);
  const brief = report.product_brief.narrative_md;
  if (!brief && !summaryOf(report)) return null;
  return (
    <CiteScope as="div" className="rq-two">
      {brief ? (
        <section>
          <h2 className="rq-label">{t("What it does")}</h2>
          <div className="rq-prose">
            <RichText markdown={brief} />
          </div>
        </section>
      ) : (
        <OnePageSummary />
      )}
      <CoverSources ids={briefCitations(report, numbers)} />
    </CiteScope>
  );
}

/**
 * The overview. Narrow screens (up to 1023px) put the numbers first, so there the radar and the
 * contents come before the text. Both are rendered in both places, and `data-at` hides one copy
 * (mobile.css): moving them with styles would leave focus and screen readers in the other order.
 * While access is pending the text is a skeleton: a host may have no more than the numbers by then.
 */
export function Cover() {
  const { access, slots } = useReport();
  const contents = (at: "wide" | "narrow") => (
    <div className="rq-cover-toc" data-at={at}>
      <CoverContents />
    </div>
  );
  return (
    <>
      <CoverHead />
      <FactStrip />
      <CoverRadar at="narrow" />
      {contents("narrow")}
      {access.state === "pending" ? <PendingBody /> : <CoverText />}
      {contents("wide")}
      {slots.overviewEnd}
      {access.state === "locked" ? slots.lockedOverview : <NextChapter />}
    </>
  );
}

import { Fragment } from "react";

import { RichText } from "./Citations.js";
import { CiteScope } from "./CiteScope.js";
import { coverTitle, formatDate } from "./coverModel.js";
import { reportText } from "./lib/copy.js";
import { formatDecimal, writingScript } from "./lib/format.js";
import { useReport } from "./ReportContext.js";
import { SiteHead } from "./SiteHead.js";
import type { SavedDetails } from "./types.js";
import type { ReportLocale } from "./vocab.js";

/** When the report was saved, and how many of the planned questions its research answered. */
function savedLine({ date, answered, total }: SavedDetails, locale: ReportLocale): string {
  const t = reportText(locale);
  return [
    t("Saved {date}", { date: formatDate(date, locale) }),
    total > 0
      ? t("{answered} of {total} questions answered", {
          count: total,
          answered: formatDecimal(answered, locale),
          total: formatDecimal(total, locale),
        })
      : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

/** Top of the overview: title, tagline, what the site is, and how recent the data is. */
export function CoverHead() {
  const { report, locale } = useReport();
  const t = reportText(locale);
  // A title in Han characters or kana can break anywhere, even inside a Latin name, so coverTitle
  // picks the places. The title itself is tested too, as it can be in English whatever the locale.
  const script = writingScript(locale);
  const useCjkRuns =
    script !== "Latn" &&
    script !== "Kore" &&
    /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(report.title);
  const title = useCjkRuns ? coverTitle(report.title) : null;
  const text = title
    ? title.runs.map((run, i) => (
        <Fragment key={i}>
          {i > 0 && <wbr />}
          {run}
        </Fragment>
      ))
    : report.title;
  return (
    <header>
      <SiteHead />
      <h1 className="rq-title" data-keep-from={title?.keepFrom ?? undefined}>
        {text}
      </h1>
      {report.tagline && <p className="rq-standfirst">{report.tagline}</p>}
      {report.one_pager?.intro && (
        <CiteScope as="div" className="rq-standfirst">
          <RichText markdown={report.one_pager.intro} />
        </CiteScope>
      )}
      <p className="rq-byline">
        {report.saved
          ? savedLine(report.saved, locale)
          : t("Data as of {date}", { date: formatDate(report.run_date, locale) })}
      </p>
    </header>
  );
}

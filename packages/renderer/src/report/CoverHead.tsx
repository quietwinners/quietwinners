import { Fragment, useId, useState } from "react";

import { RichText } from "./Citations.js";
import { CiteScope } from "./CiteScope.js";
import { coverTitle, formatDate } from "./coverModel.js";
import { reportText } from "./lib/copy.js";
import { formatList, writingScript } from "./lib/format.js";
import { useReport } from "./ReportContext.js";
import { SiteHead } from "./SiteHead.js";
import type { ReportGaps } from "./types.js";

// Names that stay when a long list folds. One more is not worth a button.
const SHOWN_GAPS = 4;

/**
 * What the report lacks, by name; the appendix says why. An answer that was out of date when the
 * report was saved is still in it, so only the appendix lists those.
 */
function CoverGaps({ gaps: { missing, failed, untested } }: { gaps: ReportGaps }) {
  const { locale, flat } = useReport();
  const t = reportText(locale);
  const id = useId();
  const [open, setOpen] = useState(false);
  const names = [...new Set([...missing, ...failed])];
  const foldable = !flat && names.length > SHOWN_GAPS + 1;
  const items =
    foldable && !open
      ? `${formatList(names.slice(0, SHOWN_GAPS), locale, "plain")}…`
      : formatList(names, locale, "plain");
  return (
    <>
      {names.length > 0 && (
        <p className="rq-byline">
          <span id={id}>{t("{count} items not covered: {items}", { count: names.length, items })}</span>
          {foldable && (
            <button
              type="button"
              className="rq-byline-more"
              aria-expanded={open}
              aria-controls={id}
              onClick={() => setOpen(!open)}
            >
              {open ? t("Show less") : t("Show all")}
            </button>
          )}
        </p>
      )}
      {untested && (
        <p className="rq-byline">{t("Hands-on testing was skipped because your AI had no browser.")}</p>
      )}
    </>
  );
}

/**
 * Top of the overview: title, what the site is, how recent the data is, and what the report lacks. A
 * report without an introduction has its tagline in that place: both together say the same twice.
 */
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
      {report.one_pager?.intro ? (
        <CiteScope as="div" className="rq-standfirst">
          <RichText markdown={report.one_pager.intro} />
        </CiteScope>
      ) : (
        report.tagline && <p className="rq-standfirst">{report.tagline}</p>
      )}
      <p className="rq-byline">
        {report.saved
          ? t("Saved {date}", { date: formatDate(report.saved.date, locale) })
          : t("Data as of {date}", { date: formatDate(report.run_date, locale) })}
      </p>
      {report.gaps && <CoverGaps gaps={report.gaps} />}
    </header>
  );
}

import { Fragment } from "react";

import { PendingBody } from "./ChapterPage.js";
import { reportText } from "./lib/copy.js";
import { uiLocaleOf } from "./lib/langs.js";
import { formatDate } from "./model.js";
import { useReport } from "./ReportContext.js";
import { SourceLedger } from "./SourceLedger.js";
import type { ReportGaps } from "./types.js";
import { Link } from "./ui.js";
import { pageCopy } from "./vocab.js";

/** Research items left open, and whether the product was tried out. */
function Gaps({ gaps: { missing, failed, expired, untested } }: { gaps: ReportGaps }) {
  const { locale } = useReport();
  const t = reportText(locale);
  const lists = [
    { note: t("Research items your AI didn't cover before saving."), questions: missing },
    { note: t("Research items whose data couldn't be retrieved."), questions: failed },
    { note: t("Research items whose data was outdated when saved."), questions: expired },
  ].filter(({ questions }) => questions.length > 0);
  return (
    <section className="rq-gaps">
      <h2 className="rq-h2">{t("Not covered this time")}</h2>
      {lists.map(({ note, questions }) => (
        <Fragment key={note}>
          <p>{note}</p>
          <ul>
            {questions.map((question) => (
              <li key={question}>{question}</li>
            ))}
          </ul>
        </Fragment>
      ))}
      {untested && <p>{t("Hands-on testing was skipped because your AI had no browser.")}</p>}
    </section>
  );
}

/** The page with all numbered sources, the questions left open, and the revision history. */
export function Appendix() {
  const { report, locale, access, hrefFor, revisions, slots, flat } = useReport();
  const t = reportText(locale);
  const { name, question } = pageCopy(report, "appendix", locale);
  return (
    <div className="rq-chap">
      <div>
        <header>
          <div className="rq-ch-kicker">
            <h1 className="rq-ch-name">{name}</h1>
          </div>
          <p className="rq-ch-q">{question}</p>
        </header>
        {access.state === "pending" ? (
          <PendingBody />
        ) : access.state === "locked" ? (
          slots.lockedBody?.("appendix", 0)
        ) : (
          <>
            <SourceLedger />
            {report.gaps && <Gaps gaps={report.gaps} />}
            {revisions.length > 0 && (
              <>
                <h2 className="rq-h2">{t("Revision history")}</h2>
                <ol className="rq-revisions">
                  {revisions.map((revision) => (
                    <li key={revision.id}>
                      <time dateTime={revision.at}>
                        {formatDate(revision.at.slice(0, 10), locale)}
                      </time>
                      {/* A note can be in another language than the report */}
                      <p lang={uiLocaleOf(revision.note_lang)}>{revision.note}</p>
                    </li>
                  ))}
                </ol>
              </>
            )}
          </>
        )}
        {!flat && (
          <Link className="rq-next" data-kind="back" to={hrefFor("cover")}>
            <span className="rq-next-label">{t("Back to")}</span>
            <span className="rq-next-name">{t("Overview")}</span>
            <span className="rq-next-q">{report.title}</span>
          </Link>
        )}
      </div>
      <div />
    </div>
  );
}

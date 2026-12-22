import { Check, Copy, FileText } from "lucide-react";
import { useEffect, useState } from "react";

import { reportText } from "./lib/copy.js";
import { writingScript } from "./lib/format.js";
import { compositeScore } from "./lib/scores.js";
import { ScoreStars } from "./Marks.js";
import { endingPrompt, endingRows, rankOf, scoreNumber, scoreValue } from "./model.js";
import { useReport } from "./ReportContext.js";
import { Link } from "./ui.js";
import { pageCopy, SCORE_COPY, SENTINEL_COPY } from "./vocab.js";

// How long the button says "Copied"
const COPIED_MS = 1500;

/**
 * Closing panel of the last chapter: the answer and score of each chapter, the Indie score, and
 * where to go next. The starter prompt can be copied right here when its chapter is the one on the
 * page; otherwise a link leads to it. ending.css reads `data-script`: chapter names are longer in
 * Latin script, so their four columns need more width.
 */
export function ReportEnding() {
  const { report, locale, page, hrefFor, ledgerTotal, slots, onAction, flat } = useReport();
  const t = reportText(locale);
  const rows = endingRows(report);
  const composite = compositeScore(report.verdict.scorecard);
  // Seen from any other page the prompt is a link to its card, which needs no script
  const action = endingPrompt(report, flat ? "cover" : page);
  const prompt = action?.kind === "copy" ? action.text : null;
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied]);
  // Without access to the clipboard, leads to the prompt card, whose copy button selects the text
  const toPromptCard = () => {
    const card = document.getElementById("starter-prompt");
    card?.scrollIntoView({ block: "start" });
    card?.querySelector<HTMLButtonElement>(".rq-prompt-copy")?.focus({ preventScroll: true });
  };
  const copy = () => {
    if (prompt === null) return;
    onAction("ending_prompt_copy");
    if (!navigator.clipboard) {
      toPromptCard();
      return;
    }
    navigator.clipboard.writeText(prompt).then(() => setCopied(true), toPromptCard);
  };
  return (
    <div className="rq-end-slot" data-script={writingScript(locale)}>
      <section className="rq-end" aria-labelledby="rq-end-title">
        <header className="rq-end-head">
          <div>
            <p className="rq-end-eyebrow">{t("End of report")}</p>
            <h2 className="rq-end-title" id="rq-end-title">
              {t("Five questions, answered")}
            </h2>
          </div>
          {composite !== null && (
            <p className="rq-end-score" title={t("score.hint")}>
              <span className="rq-end-score-label">{t("Indie score")}</span>
              <span className="rq-end-score-num">{composite}</span>
            </p>
          )}
        </header>
        <ol className="rq-end-rows">
          {rows.map(({ chapter, title, key, score }) => {
            const rank = rankOf(score);
            const value = scoreValue(score);
            const { name, question } = pageCopy(report, chapter, locale);
            return (
              <li key={chapter}>
                <Link
                  className="rq-end-row"
                  to={hrefFor(chapter)}
                  title={question ?? undefined}
                >
                  <span className="rq-end-ch">{name}</span>
                  <span className="rq-end-ans">{title}</span>
                  <span className="rq-end-grade">
                    {value !== null && (
                      <ScoreStars
                        value={value}
                        label={t("{rank} out of 5", { rank: scoreNumber(value, locale) })}
                      />
                    )}
                    <span className="rq-end-level" data-null={rank === null || undefined}>
                      {rank === null
                        ? SENTINEL_COPY[score.sentinel ?? "undetermined"][locale]
                        : SCORE_COPY[key].levels[rank][locale]}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ol>
        <div className="rq-end-foot">
          {prompt !== null && (
            <button type="button" className="rq-end-copy" onClick={copy}>
              {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
              <span aria-live="polite">{copied ? t("Copied") : t("Copy the starter prompt")}</span>
            </button>
          )}
          {action?.kind === "link" && (
            <Link
              className="rq-end-copy"
              to={hrefFor(action.page, action.hash)}
              onClick={() => onAction("ending_prompt_view")}
            >
              <FileText aria-hidden="true" />
              <span>{t("See the starter prompt")}</span>
            </Link>
          )}
          {slots.endingLink}
          <Link
            className="rq-end-sources"
            to={hrefFor("appendix")}
            onClick={() => onAction("ending_sources")}
          >
            {ledgerTotal > 0
              ? t("All {count} sources", { count: ledgerTotal })
              : pageCopy(report, "appendix", locale).name}
          </Link>
        </div>
      </section>
    </div>
  );
}

// Social, review, and founder quote cards for QuotesFigure.

import { ExternalLink, Heart, MessageCircle, Repeat2, Eye } from "lucide-react";

import { useRenderer } from "../i18n.js";
import { displayUrl, safeHttpUrl, shortDate } from "../model.js";
import type { QuotesFigure } from "../types.js";
import { CiteChips, FigureText } from "./CiteChips.js";
import { ScoreStars } from "./Marks.js";
import { SiteIcon } from "./SiteMark.js";

export function QuoteCards({ figure }: { figure: QuotesFigure }) {
  const { locale, format, t } = useRenderer();
  if (!figure.quotes || figure.quotes.length === 0) {
    return <p className="rq-empty">{t("figure.noData")}</p>;
  }

  return (
    <div className="rq-quotes">
      {figure.quotes.map((q, idx) => {
        const href = safeHttpUrl(q.url);
        const hasStats =
          typeof q.likes === "number" ||
          typeof q.replies === "number" ||
          typeof q.reposts === "number" ||
          typeof q.views === "number";

        return (
          <blockquote key={idx} className="rq-quote">
            <div className="rq-quote-head">
              <div className="rq-quote-who">
                {q.url ? <SiteIcon urlOrHost={q.url} size={14} /> : null}
                {q.author ? <span className="rq-quote-author">{q.author}</span> : null}
                {q.role ? <span className="rq-quote-role">{q.role}</span> : null}
              </div>
              {typeof q.rating === "number" ? (
                <ScoreStars rating={q.rating} size={13} showValue />
              ) : null}
            </div>

            <p className="rq-quote-text">
              <FigureText text={q.text} />
            </p>

            <footer className="rq-quote-foot">
              <div className="rq-quote-meta">
                {q.source ? <span className="rq-quote-src">{q.source}</span> : null}
                {q.date ? <span className="rq-quote-date">{shortDate(q.date, locale)}</span> : null}
                {href ? (
                  <a
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rq-quote-link"
                    title={displayUrl(href)}
                  >
                    <ExternalLink size={12} aria-hidden="true" />
                    <span>{displayUrl(href)}</span>
                  </a>
                ) : null}
                <CiteChips ids={q.refs} />
              </div>

              {hasStats ? (
                <div className="rq-quote-stats">
                  {typeof q.likes === "number" ? (
                    <span className="rq-quote-stat">
                      <Heart size={12} aria-hidden="true" />
                      {format.compact(q.likes)}
                    </span>
                  ) : null}
                  {typeof q.replies === "number" ? (
                    <span className="rq-quote-stat">
                      <MessageCircle size={12} aria-hidden="true" />
                      {format.compact(q.replies)}
                    </span>
                  ) : null}
                  {typeof q.reposts === "number" ? (
                    <span className="rq-quote-stat">
                      <Repeat2 size={12} aria-hidden="true" />
                      {format.compact(q.reposts)}
                    </span>
                  ) : null}
                  {typeof q.views === "number" ? (
                    <span className="rq-quote-stat">
                      <Eye size={12} aria-hidden="true" />
                      {format.compact(q.views)}
                    </span>
                  ) : null}
                </div>
              ) : null}
            </footer>
          </blockquote>
        );
      })}
    </div>
  );
}

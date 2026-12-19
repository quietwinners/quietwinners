// Pure props TeardownView report component (decoupled from router, auth, and network fetch).

import { useMemo, type ReactNode } from "react";
import { AlertCircle, ExternalLink } from "lucide-react";

import { ChartEnvProvider, type MediaUrlResolver } from "../ChartEnv.js";
import { useRenderer } from "../i18n.js";
import {
  displayUrl,
  figureHomes,
  layoutBody,
  normalizeTeardownInput,
  safeHttpUrl,
  shortDate,
  teardownFigureIndex,
  teardownKeyFacts,
  teardownScorecard,
  teardownSources,
} from "../model.js";
import { byEvidenceNumber } from "../refs.js";
import type { TeardownData, TeardownEvidence, TeardownFigure } from "../types.js";
import { FactStrip } from "./FactCard.js";
import { StatusMark } from "./Marks.js";
import { RadarChart } from "./Radar.js";
import { SiteIcon, SiteMark } from "./SiteMark.js";
import { TeardownFigureView } from "./TeardownFigure.js";
import { TeardownText } from "./TeardownText.js";

export interface TeardownViewProps {
  teardown: TeardownData;
  mediaUrl?: MediaUrlResolver;
  mediaRemoved?: ReadonlySet<string>;
  headerActions?: ReactNode;
  className?: string;
}

const ONE_PAGER_ROWS: readonly { key: keyof NonNullable<TeardownData["one_pager"]>; labelKey: string }[] = [
  { key: "why_it_grew", labelKey: "teardown.whyItGrew" },
  { key: "channels", labelKey: "teardown.channels" },
  { key: "revenue", labelKey: "teardown.revenue" },
  { key: "time_to_build", labelKey: "teardown.timeToBuild" },
  { key: "main_risk", labelKey: "teardown.mainRisk" },
];

export function TeardownView({
  teardown: rawTeardown,
  mediaUrl,
  mediaRemoved,
  headerActions,
  className = "",
}: TeardownViewProps) {
  const { locale, t } = useRenderer();

  const teardown = useMemo(() => normalizeTeardownInput(rawTeardown), [rawTeardown]);
  const figIndex = useMemo(() => teardownFigureIndex(teardown), [teardown]);
  const sources = useMemo(() => teardownSources(teardown), [teardown]);
  const homes = useMemo(() => figureHomes(teardown), [teardown]);
  const keyFacts = useMemo(() => teardownKeyFacts(teardown, t, locale), [teardown, t, locale]);
  const scorecard = useMemo(() => teardownScorecard(teardown.scorecard), [teardown.scorecard]);

  const figureById = useMemo(() => {
    const map = new Map<string, TeardownFigure>();
    for (const fig of teardown.figures ?? []) map.set(fig.id, fig);
    return map;
  }, [teardown.figures]);

  const sortedEvidence = useMemo<TeardownEvidence[]>(
    () => [...(teardown.evidence ?? [])].sort((a, b) => byEvidenceNumber(a.id, b.id)),
    [teardown.evidence],
  );

  const siteHref = safeHttpUrl(
    /^https?:\/\//i.test(teardown.site) ? teardown.site : `https://${teardown.host || teardown.site}`,
  );
  const gaps = teardown.coverage?.gaps ?? [];
  const missing = teardown.coverage?.missing ?? [];
  const hasGaps = gaps.length > 0 || missing.length > 0;

  return (
    <ChartEnvProvider
      locale={locale}
      numbers={figIndex.numbers}
      figures={figIndex.locations}
      sources={sources}
      titles={figIndex.titles}
      mediaUrl={mediaUrl}
      mediaRemoved={mediaRemoved}
      runDate={teardown.created_at ?? null}
      domain={teardown.host ?? teardown.site}
    >
      <article className={`rq-scope mt-doc ${className}`.trim()}>
        <header className="mt-head">
          <div className="mt-head-top">
            <div className="mt-head-brand">
              <SiteMark site={teardown.host || teardown.site} size="lg" />
              <div className="mt-head-titles">
                <span className="mt-eyebrow">{t("teardown.eyebrow")}</span>
                <h1 className="mt-title">{teardown.title || teardown.host || teardown.site}</h1>
                <div className="mt-head-sub">
                  {siteHref ? (
                    <a
                      href={siteHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-site-link"
                    >
                      <span>{teardown.host || teardown.site}</span>
                      <ExternalLink size={12} aria-hidden="true" />
                    </a>
                  ) : (
                    <span>{teardown.host || teardown.site}</span>
                  )}
                  {teardown.created_at ? (
                    <span className="mt-meta-sep">
                      {t("teardown.createdOn", { date: shortDate(teardown.created_at, locale) })}
                    </span>
                  ) : null}
                  {teardown.coverage ? (
                    <span className="mt-meta-sep">
                      {t("teardown.coverageRatio", {
                        answered: teardown.coverage.answered,
                        total: teardown.coverage.total,
                      })}
                    </span>
                  ) : null}
                </div>
              </div>
            </div>

            {headerActions ? <div className="mt-head-actions">{headerActions}</div> : null}
          </div>

          {teardown.tagline ? <p className="mt-tagline">{teardown.tagline}</p> : null}
        </header>

        {teardown.one_pager ? (
          <section className="mt-pager" aria-labelledby="mt-pager-heading">
            <div className="mt-pager-head">
              <span className="mt-eyebrow" id="mt-pager-heading">
                {t("teardown.onePager")}
              </span>
              <h2 className="mt-pager-headline">
                <TeardownText text={teardown.one_pager.headline} inline />
              </h2>
            </div>
            <dl className="mt-pager-grid">
              {ONE_PAGER_ROWS.map(({ key, labelKey }) => {
                const value = teardown.one_pager?.[key];
                if (!value) return null;
                return (
                  <div key={key} className={`mt-pager-item mt-pager-item--${key}`}>
                    <dt>{t(labelKey)}</dt>
                    <dd>
                      <TeardownText text={value} inline />
                    </dd>
                  </div>
                );
              })}
            </dl>
          </section>
        ) : null}

        {keyFacts.length > 0 ? (
          <section className="mt-facts" aria-label={t("facts.sectionAria")}>
            <FactStrip tiles={keyFacts} />
          </section>
        ) : null}

        {scorecard ? (
          <section className="mt-scorecard" aria-labelledby="mt-scorecard-heading">
            <h2 className="mt-section-title" id="mt-scorecard-heading">
              {t("score.title")}
            </h2>
            <RadarChart scorecard={scorecard} />
          </section>
        ) : null}

        <div className="mt-chapters">
          {teardown.chapters.map((chapter, cIdx) => {
            const trailingIds = homes.chapterTrailing.get(chapter.key) ?? [];
            return (
              <section
                key={`${chapter.key}-${cIdx}`}
                id={`chapter-${chapter.key}`}
                className="mt-chapter"
              >
                <header className="mt-chapter-head">
                  <span className="mt-chapter-num">{String(cIdx + 1).padStart(2, "0")}</span>
                  <div>
                    <h2 className="mt-chapter-title">{chapter.title}</h2>
                    {chapter.subtitle ? (
                      <p className="mt-chapter-sub">{chapter.subtitle}</p>
                    ) : null}
                  </div>
                </header>

                <div className="mt-chapter-body">
                  {chapter.sections.map((section, sIdx) => {
                    const blocks = layoutBody(section.body);
                    return (
                      <div key={sIdx} className="mt-section">
                        {section.heading ? (
                          <h3 className="mt-section-heading">{section.heading}</h3>
                        ) : null}

                        {blocks.map((blk, bIdx) => {
                          if (blk.kind === "prose" && blk.text) {
                            return <TeardownText key={bIdx} text={blk.text} />;
                          }
                          if (blk.kind === "figures" && blk.figureIds) {
                            return (
                              <div key={bIdx} className="mt-inline-figs">
                                {blk.figureIds.map((fid) => {
                                  const fig = figureById.get(fid);
                                  if (!fig) return null;
                                  return (
                                    <TeardownFigureView
                                      key={fid}
                                      figure={fig}
                                      dataBlocks={teardown.data_blocks}
                                    />
                                  );
                                })}
                              </div>
                            );
                          }
                          return null;
                        })}

                        {section.takeaway ? (
                          <aside className="mt-takeaway">
                            <span className="mt-takeaway-label">{t("teardown.takeaway")}</span>
                            <div className="mt-takeaway-text">
                              <TeardownText text={section.takeaway} inline />
                            </div>
                          </aside>
                        ) : null}
                      </div>
                    );
                  })}

                  {trailingIds.length > 0 ? (
                    <div className="mt-chapter-figs">
                      {trailingIds.map((fid) => {
                        const fig = figureById.get(fid);
                        if (!fig) return null;
                        return (
                          <TeardownFigureView
                            key={fid}
                            figure={fig}
                            dataBlocks={teardown.data_blocks}
                          />
                        );
                      })}
                    </div>
                  ) : null}
                </div>
              </section>
            );
          })}

          {homes.unassigned.length > 0 ? (
            <section className="mt-chapter mt-chapter--extra">
              <div className="mt-chapter-figs">
                {homes.unassigned.map((fid) => {
                  const fig = figureById.get(fid);
                  if (!fig) return null;
                  return (
                    <TeardownFigureView
                      key={fid}
                      figure={fig}
                      dataBlocks={teardown.data_blocks}
                    />
                  );
                })}
              </div>
            </section>
          ) : null}
        </div>

        {hasGaps ? (
          <section className="mt-gaps" aria-labelledby="mt-gaps-heading">
            <header className="mt-gaps-head">
              <AlertCircle size={16} aria-hidden="true" />
              <h2 id="mt-gaps-heading">{t("teardown.gaps")}</h2>
            </header>
            <ul className="mt-gaps-list">
              {gaps.map((g, idx) => (
                <li key={idx}>
                  <strong>{g.title || g.question}</strong>
                  {g.reason ? <span>: {g.reason}</span> : null}
                </li>
              ))}
              {missing.map((q) => (
                <li key={q}>{q}</li>
              ))}
            </ul>
          </section>
        ) : null}

        <section className="mt-sources" id="mt-sources" aria-labelledby="mt-sources-heading">
          <h2 className="mt-section-title" id="mt-sources-heading">
            {t("teardown.evidenceTitle")}
          </h2>
          {sortedEvidence.length === 0 ? (
            <p className="rq-empty">{t("teardown.evidenceEmpty")}</p>
          ) : (
            <ol className="mt-src-list">
              {sortedEvidence.map((ev) => {
                const href = safeHttpUrl(ev.url);
                const archiveHref = safeHttpUrl(ev.archive_url);
                const label = ev.title || ev.source || displayUrl(ev.url) || ev.id;
                const dateStr = ev.date ?? ev.as_of;
                const quote = ev.quote ?? ev.excerpt;

                return (
                  <li key={ev.id} id={`src-${ev.id}`} className="mt-src">
                    <span className="mt-src-id">{ev.id}</span>
                    <div className="mt-src-body">
                      <div className="mt-src-head">
                        {href ? <SiteIcon urlOrHost={href} size={13} /> : null}
                        {href ? (
                          <a
                            href={href}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mt-src-title"
                          >
                            <span>{label}</span>
                            <ExternalLink size={11} aria-hidden="true" />
                          </a>
                        ) : (
                          <span className="mt-src-title">{label}</span>
                        )}
                        {ev.claim_type ? <StatusMark status={ev.claim_type} compact /> : null}
                      </div>

                      <div className="mt-src-meta">
                        {ev.source && ev.source !== label ? <span>{ev.source}</span> : null}
                        {href ? <span className="mt-src-url">{displayUrl(href)}</span> : null}
                        {dateStr ? <span>{shortDate(dateStr, locale)}</span> : null}
                        {archiveHref ? (
                          <a
                            href={archiveHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mt-src-archive"
                          >
                            {t("common.archived", {
                              date: ev.archive_date ? shortDate(ev.archive_date, locale) : "",
                            })}
                          </a>
                        ) : null}
                      </div>

                      {quote ? <p className="mt-src-quote">{quote}</p> : null}
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </section>
      </article>
    </ChartEnvProvider>
  );
}

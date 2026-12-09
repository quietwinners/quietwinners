// Channel data block renderers: SeoFigure, ClusterFigure, AdsFigure.

import { CheckCircle2, ExternalLink, HelpCircle, MinusCircle } from "lucide-react";

import { useRenderer } from "../i18n.js";
import {
  clusterSlices,
  formatShare,
  safeHttpUrl,
  seoBrandShare,
  seoKeywordBars,
  seoMarkets,
  shortDate,
  shownAds,
} from "../model.js";
import type { AdsPanel, ClusterPanel, SeoPanel } from "../types.js";
import { CiteChips, FigureText } from "./CiteChips.js";
import { Panel, TableScroll } from "./Panel.js";

export interface SeoFigureProps {
  panel: SeoPanel;
  id?: string;
  figureNo?: string | null;
  title?: string | null;
  caption?: string | null;
  refs?: readonly string[];
}

export function SeoFigure({
  panel,
  id = "seo-panel",
  figureNo,
  title,
  caption,
  refs,
}: SeoFigureProps) {
  const { locale, format, t } = useRenderer();
  const brand = seoBrandShare(panel);
  const terms = seoKeywordBars(panel);
  const markets = seoMarkets(panel);
  const maxTermVal = Math.max(
    1e-9,
    ...terms.map((item) => item.share ?? item.volume ?? 0),
  );

  return (
    <Panel
      id={id}
      figureNo={figureNo}
      title={title || t("block.seo")}
      meta={panel.asOf ? t("common.asOf", { date: shortDate(panel.asOf, locale) }) : undefined}
      caption={caption ?? panel.summary}
      refs={refs ?? panel.refs}
      className="rq-panel--seo"
    >
      <div className="rq-seo">
        <div className="rq-seo-kpis">
          {typeof panel.organicTraffic === "number" ? (
            <div className="rq-mini-kpi">
              <span>{t("seo.organicTraffic")}</span>
              <strong>{format.compact(panel.organicTraffic)}</strong>
            </div>
          ) : null}
          {typeof panel.organicKeywords === "number" ? (
            <div className="rq-mini-kpi">
              <span>{t("seo.organicKeywords")}</span>
              <strong>{format.compact(panel.organicKeywords)}</strong>
            </div>
          ) : null}
          {typeof panel.domainRating === "number" ? (
            <div className="rq-mini-kpi">
              <span>{t("seo.domainRating")}</span>
              <strong>{format.decimal(panel.domainRating, { maximumFractionDigits: 0 })}</strong>
            </div>
          ) : null}
          {typeof panel.referringDomains === "number" ? (
            <div className="rq-mini-kpi">
              <span>{t("seo.referringDomains")}</span>
              <strong>{format.compact(panel.referringDomains)}</strong>
            </div>
          ) : null}
          {typeof panel.backlinks === "number" ? (
            <div className="rq-mini-kpi">
              <span>{t("seo.backlinks")}</span>
              <strong>{format.compact(panel.backlinks)}</strong>
            </div>
          ) : null}
        </div>

        {brand ? (
          <div className="rq-seo-brand">
            <div className="rq-seo-brand-head">
              <span>
                {t("seo.branded")}: <strong>{formatShare(brand.branded, locale)}</strong>
              </span>
              <span>
                {t("seo.nonBranded")}: <strong>{formatShare(brand.nonBranded, locale)}</strong>
              </span>
            </div>
            <div className="rq-stack-bar" aria-hidden="true">
              <div
                className="rq-stack-seg"
                style={{ width: `${brand.branded}%`, backgroundColor: "var(--rq-series-1, #0f766e)" }}
              />
              <div
                className="rq-stack-seg"
                style={{ width: `${brand.nonBranded}%`, backgroundColor: "var(--rq-series-2, #2563eb)" }}
              />
            </div>
          </div>
        ) : null}

        {terms.length > 0 ? (
          <div className="rq-seo-terms">
            <h5 className="rq-subhead">
              {panel.terms?.length ? t("seo.topTerms") : t("seo.topKeywords")}
            </h5>
            <div className="rq-hbars">
              {terms.map((item, idx) => {
                const raw = item.share ?? item.volume ?? 0;
                const pct = Math.max(2, Math.min(100, (raw / maxTermVal) * 100));
                const valueLabel =
                  typeof item.share === "number"
                    ? formatShare(item.share, locale)
                    : typeof item.volume === "number"
                      ? format.compact(item.volume)
                      : "\u2014";
                return (
                  <div key={idx} className="rq-hbar-row">
                    <div className="rq-hbar-head">
                      <span className="rq-hbar-label">
                        <span>{item.term}</span>
                        {item.branded ? (
                          <span className="rq-pill rq-pill--brand">{t("seo.branded")}</span>
                        ) : null}
                        {typeof item.position === "number" ? (
                          <span className="rq-pill">#{item.position}</span>
                        ) : null}
                        <CiteChips ids={item.refs} />
                      </span>
                      <span className="rq-hbar-val">{valueLabel}</span>
                    </div>
                    <div className="rq-hbar-track" aria-hidden="true">
                      <div className="rq-hbar-fill" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}

        {markets.length > 0 ? (
          <div className="rq-seo-markets">
            <h5 className="rq-subhead">{t("seo.markets")}</h5>
            <div className="rq-chip-grid">
              {markets.map((m, idx) => (
                <div key={idx} className="rq-market-chip">
                  <span className="rq-market-name">
                    {m.code ? format.regionName(m.code) : m.country}
                  </span>
                  <strong className="rq-market-val">
                    {typeof m.share === "number"
                      ? formatShare(m.share, locale)
                      : typeof m.traffic === "number"
                        ? format.compact(m.traffic)
                        : "\u2014"}
                  </strong>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </Panel>
  );
}

export interface ClusterFigureProps {
  panel: ClusterPanel;
  id?: string;
  figureNo?: string | null;
  title?: string | null;
  caption?: string | null;
  refs?: readonly string[];
}

export function ClusterFigure({
  panel,
  id = "cluster-panel",
  figureNo,
  title,
  caption,
  refs,
}: ClusterFigureProps) {
  const { locale, format, t } = useRenderer();
  const clusters = clusterSlices(panel);

  return (
    <Panel
      id={id}
      figureNo={figureNo}
      title={title || t("block.clusters")}
      meta={panel.asOf ? t("common.asOf", { date: shortDate(panel.asOf, locale) }) : undefined}
      caption={caption ?? panel.summary}
      refs={refs ?? panel.refs}
      className="rq-panel--clusters"
    >
      <div className="rq-clusters">
        {clusters.map((c, idx) => {
          const href = safeHttpUrl(c.exampleUrl);
          return (
            <article key={idx} className="rq-cluster-card">
              <header className="rq-cluster-head">
                <h5 className="rq-cluster-name">{c.name}</h5>
                {typeof c.share === "number" ? (
                  <span className="rq-cluster-share">{formatShare(c.share, locale)}</span>
                ) : null}
              </header>
              <div className="rq-cluster-stats">
                {typeof c.traffic === "number" ? (
                  <span>{t("cluster.traffic", { count: format.compact(c.traffic) })}</span>
                ) : null}
                {typeof c.keywords === "number" ? (
                  <span>{t("cluster.keywords", { count: format.compact(c.keywords) })}</span>
                ) : null}
                {typeof c.pages === "number" ? (
                  <span>{t("cluster.pages", { count: format.compact(c.pages) })}</span>
                ) : null}
                {c.intent ? <span className="rq-pill">{c.intent}</span> : null}
              </div>
              {c.sampleTerms && c.sampleTerms.length > 0 ? (
                <div className="rq-cluster-terms">
                  {c.sampleTerms.slice(0, 6).map((term) => (
                    <code key={term} className="rq-term-chip">
                      {term}
                    </code>
                  ))}
                </div>
              ) : null}
              {c.example || href ? (
                <div className="rq-cluster-ex">
                  {href ? (
                    <a href={href} target="_blank" rel="noopener noreferrer">
                      <span>{c.example || href}</span>
                      <ExternalLink size={11} aria-hidden="true" />
                    </a>
                  ) : (
                    <span>{c.example}</span>
                  )}
                  <CiteChips ids={c.refs} />
                </div>
              ) : c.refs?.length ? (
                <CiteChips ids={c.refs} />
              ) : null}
            </article>
          );
        })}
      </div>
    </Panel>
  );
}

export interface AdsFigureProps {
  panel: AdsPanel;
  id?: string;
  figureNo?: string | null;
  title?: string | null;
  caption?: string | null;
  refs?: readonly string[];
}

export function AdsFigure({
  panel,
  id = "ads-panel",
  figureNo,
  title,
  caption,
  refs,
}: AdsFigureProps) {
  const { locale, t } = useRenderer();
  const rows = shownAds(panel);

  return (
    <Panel
      id={id}
      figureNo={figureNo}
      title={title || t("block.ads")}
      meta={panel.asOf ? t("common.asOf", { date: shortDate(panel.asOf, locale) }) : undefined}
      caption={caption ?? panel.summary}
      refs={refs ?? panel.refs}
      className="rq-panel--ads"
    >
      <TableScroll label={title || t("block.ads")}>
        <table className="rq-table rq-table--ads">
          <thead>
            <tr>
              <th>Network</th>
              <th>Status</th>
              <th>{t("common.details")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((net, idx) => {
              const netKey = `ads.network.${net.network}`;
              const netLabel = t(netKey) === netKey ? net.network : t(netKey);
              const count = net.activeCount ?? net.count;
              const href = safeHttpUrl(net.url);
              return (
                <tr key={idx}>
                  <th scope="row" className="rq-td-label">
                    {href ? (
                      <a href={href} target="_blank" rel="noopener noreferrer" className="rq-ads-link">
                        <span>{netLabel}</span>
                        <ExternalLink size={12} aria-hidden="true" />
                      </a>
                    ) : (
                      netLabel
                    )}
                    <CiteChips ids={net.refs} />
                  </th>
                  <td>
                    {net.active === true ? (
                      <span className="rq-ads-state rq-ads-state--active">
                        <CheckCircle2 size={13} aria-hidden="true" />
                        <span>
                          {typeof count === "number"
                            ? t("ads.count", { count })
                            : t("ads.active")}
                        </span>
                      </span>
                    ) : net.active === false ? (
                      <span className="rq-ads-state rq-ads-state--inactive">
                        <MinusCircle size={13} aria-hidden="true" />
                        <span>{t("ads.inactive")}</span>
                      </span>
                    ) : (
                      <span className="rq-ads-state rq-ads-state--unknown">
                        <HelpCircle size={13} aria-hidden="true" />
                        <span>{t("ads.unknown")}</span>
                      </span>
                    )}
                  </td>
                  <td>
                    <div className="rq-ads-meta">
                      {net.since ? (
                        <span>{t("ads.since", { date: shortDate(net.since, locale) })}</span>
                      ) : null}
                      {net.formats && net.formats.length > 0 ? (
                        <span>
                          {t("ads.formats")}: {net.formats.join(", ")}
                        </span>
                      ) : null}
                      {net.regions && net.regions.length > 0 ? (
                        <span>
                          {t("ads.regions")}: {net.regions.join(", ")}
                        </span>
                      ) : null}
                      {net.note ? (
                        <span>
                          <FigureText text={net.note} />
                        </span>
                      ) : null}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </TableScroll>
    </Panel>
  );
}

import { type ReactNode, useState } from "react";

import { HBars, partColor, ShareChart, type SharePart, StackBar } from "./Charts.js";
import { useActiveItem } from "./ChartTip.js";
import { reportText } from "./lib/copy.js";
import {
  formatDate as writeDate,
  formatDecimal,
  formatList,
  languageName,
  regionName,
} from "./lib/format.js";
import { joinUnit } from "./lib/units.js";
import {
  ADS_BLOCK_ID,
  type AdsNetworkKey,
  barsWidth,
  barValueReserve,
  brandSpans,
  cardNamesWidth,
  CLUSTER_BLOCK_ID,
  type ClusterSlice,
  clusterSlices,
  dataBlockTitle,
  formatDate,
  formatNumber,
  formatShare,
  numberListWidth,
  SEO_BLOCK_ID,
  seoBrandShare,
  seoBrandTile,
  seoKeywordBars,
  seoMarkets,
  seoOtherTermCount,
  seoTermsDominant,
  seoTermsRest,
  shareWidth,
  type ShownAds,
  shownAds,
  termCountriesText,
  termShareText,
  textPx,
} from "./model.js";
import { NumberList } from "./NumberList.js";
import { ItemCites, Panel } from "./Panel.js";
import { RemovedMedia } from "./RemovedMedia.js";
import { useChartEnv } from "./ReportContext.js";
import { wholeFoot } from "./StatusMark.js";
import { foldedRows, TableScroll } from "./TableScroll.js";
import type { AdCreative, AdsNetwork, ClusterCard, SeoPanel, SeoTerm } from "./types.js";
import { QUALIFIER_COPY, type ReportLocale } from "./vocab.js";
import { YouTubeVideo } from "./YouTubeVideo.js";

type Translate = ReturnType<typeof reportText>;

/** Row of a table view. `sub` marks part of the row above it, such as a channel's paid visits. */
export interface DataRow {
  key: string;
  cells: readonly ReactNode[];
  sub?: boolean;
}

/**
 * A table in the table view of a data block. The columns in `numeric` are aligned to the right. On
 * phones rows become cards, but not with two columns or when at least half of the columns after the
 * first are numbers, as for the tables of figures.
 */
export function DataTable({
  caption,
  columns,
  rows,
  numeric = [],
}: {
  caption?: string;
  columns: readonly string[];
  rows: readonly DataRow[];
  numeric?: readonly number[];
}) {
  if (!rows.length) return null;
  const wide = columns.length > 2;
  const cards = wide && numeric.length * 2 < columns.length - 1;
  const rest = foldedRows(cards ? rows : []);
  return (
    <section className="rq-block-table">
      {caption && <h4>{caption}</h4>}
      <TableScroll
        phone={cards ? "cards" : wide ? "numbers" : undefined}
        namesWidth={cards ? cardNamesWidth(columns) : undefined}
        folded={rest.size}
      >
        <thead>
          <tr>
            {columns.map((column, i) => (
              <th
                key={i}
                data-num={numeric.includes(i) || undefined}
                data-compared={numeric.includes(i) || undefined}
              >
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={row.key}
              data-sub={row.sub || undefined}
              data-rest={rest.has(row) || undefined}
            >
              {row.cells.map((cell, i) => (
                <td
                  key={i}
                  data-num={numeric.includes(i) || undefined}
                  data-compared={numeric.includes(i) || undefined}
                  data-label={columns[i]}
                  data-empty={cell === "" || undefined}
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </TableScroll>
    </section>
  );
}

/** Several lines of text in one cell. */
export function CellLines({ lines }: { lines: readonly string[] }) {
  return (
    <>
      {lines.map((line, i) => (
        <span key={i} className="rq-cell-line">
          {line}
        </span>
      ))}
    </>
  );
}

// Numbers in tables are written in full: rounded, with one decimal below ten
function fullNumber(value: number | null | undefined, locale: ReportLocale): string {
  if (value === null || value === undefined) return "";
  return formatDecimal(value >= 10 ? Math.round(value) : Math.round(value * 10) / 10, locale, 1);
}

// Sources of a whole block go after its title, except those that one of its items already shows
function blockCites(refs: readonly string[] | undefined, own: ReadonlySet<string> = new Set()) {
  return (refs ?? []).filter((ref) => !own.has(ref));
}

interface Tile {
  key: string;
  label: string;
  qualifier?: string;
  value: string;
  unit?: string;
  notes: readonly string[];
}

/** Numbers of a data block, in the same list that number figures use. */
function Tiles({ tiles }: { tiles: readonly Tile[] }) {
  return (
    <NumberList
      rows={tiles.map((tile) => ({
        key: tile.key,
        value: tile.value,
        qualifier: tile.qualifier,
        unit: tile.unit,
        label: tile.label,
        notes: tile.notes,
      }))}
    />
  );
}

function tilesWidth(tiles: readonly Tile[]): number {
  return numberListWidth(
    tiles.map((tile) => ({
      label: tile.label,
      notes: tile.notes,
      qualifier: tile.qualifier,
      value: tile.value,
      unit: tile.unit,
    })),
  );
}

// Estimated visits, rounded as in tables but compact from a million on
function visits(value: number, locale: ReportLocale): string {
  return formatNumber(
    value >= 10 ? Math.round(value) : Math.round(value * 10) / 10,
    locale,
    undefined,
    "card",
  );
}

// A market is a country and a search language, such as Hindi in India
function marketName(
  market: { country: string; language: string },
  locale: ReportLocale,
  t: Translate,
): string {
  return t("{country} · {language}", {
    country: regionName(market.country, locale),
    language: languageName(market.language, locale),
  });
}

/** Table view of search data without shares per term. Markets need data on several countries. */
function SeoTables({ seo }: { seo: SeoPanel }) {
  const { locale } = useChartEnv();
  const t = reportText(locale);
  const share = seoBrandShare(seo);
  const backlinks = seo.backlinks;
  const overview: DataRow[] = [
    ...(seo.organic_keywords !== null
      ? [
          {
            key: "keywords",
            cells: [t("Ranking keywords"), fullNumber(seo.organic_keywords, locale)],
          },
        ]
      : []),
    ...(seo.organic_etv !== null
      ? [
          {
            key: "visits",
            cells: [t("Est. monthly organic visits"), fullNumber(seo.organic_etv, locale)],
          },
        ]
      : []),
    ...(share
      ? [
          {
            key: "brand",
            cells: [
              t("Brand terms' share"),
              `${share.lowerBound ? `${QUALIFIER_COPY.at_least[locale]} ` : ""}${formatShare(share.percent, locale)}`,
            ],
          },
        ]
      : []),
    ...(backlinks && backlinks.backlinks !== null
      ? [
          {
            key: "backlinks",
            cells: [
              t("Backlinks"),
              backlinks.referring_domains !== null
                ? t("{backlinks} from {domains} sites", {
                    backlinks: fullNumber(backlinks.backlinks, locale),
                    domains: fullNumber(backlinks.referring_domains, locale),
                    count: backlinks.referring_domains,
                  })
                : fullNumber(backlinks.backlinks, locale),
            ],
          },
        ]
      : []),
  ];
  const keywords = seo.top_keywords.slice(0, 10);
  const markets = seo.markets ? seoMarkets(seo.markets) : null;
  // With several markets, each keyword names the one it ranks in
  const keywordMarket = (keyword: SeoPanel["top_keywords"][number]) =>
    keyword.country && keyword.language
      ? marketName({ country: keyword.country, language: keyword.language }, locale, t)
      : "";
  return (
    <div className="rq-channel">
      <DataTable columns={[t("Metric"), t("Value")]} numeric={[1]} rows={overview} />
      {markets && (
        <DataTable
          caption={t("Top {count} markets by estimated monthly visits", { count: markets.length })}
          columns={[t("Market"), t("Ranking keywords"), t("Est. monthly organic visits")]}
          numeric={[1, 2]}
          rows={markets.map((market) => ({
            key: `${market.country}-${market.language}`,
            cells: [
              marketName(market, locale, t),
              fullNumber(market.keywords, locale),
              fullNumber(market.etv, locale),
            ],
          }))}
        />
      )}
      <DataTable
        caption={t("Top {count} keywords by estimated monthly visits", { count: keywords.length })}
        columns={[
          t("Keyword"),
          ...(markets ? [t("Market")] : []),
          t("Monthly searches"),
          t("Rank"),
          t("Est. monthly visits"),
          t("Type"),
        ]}
        numeric={markets ? [2, 3, 4] : [1, 2, 3]}
        rows={keywords.map((keyword, i) => ({
          key: `${keyword.keyword}-${i}`,
          cells: [
            keyword.keyword,
            ...(markets ? [keywordMarket(keyword)] : []),
            fullNumber(keyword.search_volume, locale),
            fullNumber(keyword.rank, locale),
            fullNumber(keyword.etv, locale),
            keyword.brand ? t("Brand term") : t("Non-brand term"),
          ],
        }))}
      />
      <DataTable
        caption={
          seo.serp_market
            ? t("Exact ranks on Google ({country})", {
                country: regionName(seo.serp_market.country, locale),
              })
            : t("Exact ranks on Google")
        }
        columns={[t("Search term"), t("Type"), t("This site"), t("Top 3 results")]}
        rows={seo.serp.map((check, i) => ({
          key: `${check.term}-${i}`,
          cells: [
            check.term,
            check.kind === "brand" ? t("Brand term") : t("Category term"),
            check.rank !== null ? t("#{rank}", { rank: check.rank }) : t("Not in the top 20"),
            formatList(check.top_domains, locale, "plain"),
          ],
        }))}
      />
    </div>
  );
}

/** Organic search, by share per search term when the report has them, else by estimated visits. */
export function SeoFigure({
  id,
  seo,
  title,
  refs,
  caption,
}: {
  id: string;
  seo: SeoPanel;
  title?: string;
  refs?: readonly string[];
  caption?: ReactNode;
}) {
  if (seo.terms !== undefined)
    return (
      <SeoTermsFigure
        id={id}
        seo={seo}
        terms={seo.terms}
        title={title}
        refs={refs}
        caption={caption}
      />
    );
  return <SeoKeywordsFigure id={id} seo={seo} title={title} refs={refs} caption={caption} />;
}

/**
 * Organic search by estimated visits: up to three numbers, and the ten keywords that bring the
 * most, with brand terms in color. Markets, exact ranks, and backlinks are only in the table view,
 * which is all there is when there is nothing else to draw.
 */
function SeoKeywordsFigure({
  id,
  seo,
  title: titleProp,
  refs,
  caption,
}: {
  id: string;
  seo: SeoPanel;
  title?: string;
  refs?: readonly string[];
  caption?: ReactNode;
}) {
  const { locale } = useChartEnv();
  const t = reportText(locale);
  const title = titleProp ?? dataBlockTitle(SEO_BLOCK_ID, undefined, locale);
  const foot = wholeFoot(
    seo.markets
      ? t("Google search estimates across countries")
      : t("Estimates for US English Google search"),
  );
  const cites = blockCites(refs);
  const table = <SeoTables seo={seo} />;
  const share = seoBrandShare(seo);
  const bars = seoKeywordBars(seo.top_keywords).map((bar) => ({
    ...bar,
    countryName: bar.country ? regionName(bar.country, locale) : "",
  }));
  const tiles: Tile[] = [
    ...(seo.organic_keywords !== null
      ? [
          {
            key: "keywords",
            label: t("Ranking keywords"),
            value: formatNumber(seo.organic_keywords, locale, undefined, "card"),
            notes: [],
          },
        ]
      : []),
    ...(seo.organic_etv !== null
      ? [
          {
            key: "visits",
            label: t("Est. monthly organic visits"),
            value: formatNumber(Math.round(seo.organic_etv), locale, undefined, "card"),
            notes: [],
          },
        ]
      : []),
    ...(share
      ? [
          {
            key: "brand",
            label: t("Brand terms' share"),
            qualifier: share.lowerBound ? QUALIFIER_COPY.at_least[locale] : undefined,
            value: formatShare(share.percent, locale),
            notes: [t("of estimated organic visits")],
          },
        ]
      : []),
  ];
  if (!tiles.length && !bars.length)
    return (
      <Panel id={id} title={title} foot={foot} cites={cites} caption={caption}>
        {table}
      </Panel>
    );
  const max = Math.max(...bars.map((bar) => bar.etv)) || 1;
  const barsTitle = t("Top {count} keywords by estimated monthly visits", { count: bars.length });
  // The widest of the numbers, the bars with their labels, and the heading above the bars
  const width = Math.max(
    tiles.length ? tilesWidth(tiles) : 0,
    bars.length
      ? barsWidth(
          bars.map((bar) => ({
            text: bar.countryName ? `${bar.keyword} ${bar.countryName}` : bar.keyword,
          })),
          barValueReserve(bars.map((bar) => visits(bar.etv, locale))),
        )
      : 0,
    bars.length ? textPx(barsTitle, 13.5) + 46 : 0,
  );
  return (
    <Panel
      id={id}
      title={title}
      width={width}
      foot={foot}
      table={table}
      cites={cites}
      caption={caption}
    >
      <div className="rq-channel">
        {tiles.length > 0 && <Tiles tiles={tiles} />}
        {bars.length > 0 && (
          <section>
            <h4>{barsTitle}</h4>
            <HBars
              bars={bars.map((bar, i) => ({
                key: `${bar.keyword}-${i}`,
                label: bar.countryName ? (
                  <>
                    {bar.keyword} <span className="rq-bar-market">{bar.countryName}</span>
                  </>
                ) : (
                  bar.keyword
                ),
                value: visits(bar.etv, locale),
                share: bar.etv / max,
                hl: bar.brand,
              }))}
            />
            {bars.some((bar) => bar.brand) && (
              <p className="rq-bars-note">{t("Green: brand terms")}</p>
            )}
          </section>
        )}
      </div>
    </Panel>
  );
}

/** A search term and its countries. In searches for the site itself, the site's name is bold. */
function TermName({ term, countries }: { term: SeoTerm; countries: string }) {
  const { domain } = useChartEnv();
  return (
    <>
      {brandSpans(term.keyword, term.brand, domain).map((part, i) =>
        part.bold ? (
          <b key={i} className="rq-term-brand">
            {part.text}
          </b>
        ) : (
          <span key={i}>{part.text}</span>
        ),
      )}
      {countries && (
        <>
          {" "}
          <span className="rq-bar-market">{countries}</span>
        </>
      )}
    </>
  );
}

/** Countries to note after a term. Empty when the data covers a single market. */
function termCountries(seo: SeoPanel, term: SeoTerm, locale: ReportLocale): string {
  return seo.markets !== undefined ? termCountriesText(term.countries, locale) : "";
}

// Which month and which Google searches the estimates are for
function termsFoot(seo: SeoPanel, locale: ReportLocale, t: Translate) {
  const month = seo.terms_month ? writeDate(seo.terms_month, locale, { month: "long" }) : "";
  return wholeFoot(
    seo.markets !== undefined
      ? t("Estimates for Google search across countries, {month}", { month })
      : t("Estimates for US English Google search, {month}", { month }),
  );
}

/**
 * Which search terms bring the clicks. Only shares are drawn: how many visits search brings is in
 * the traffic block, and ranks and search volumes are in the table view. When nearly all clicks
 * come from one term (`seoTermsDominant`), a single bar with a legend replaces the numbers and
 * bars, which would say the same thing twice.
 */
function SeoTermsFigure({
  id,
  seo,
  terms,
  title: titleProp,
  refs,
  caption,
}: {
  id: string;
  seo: SeoPanel;
  terms: readonly SeoTerm[];
  title?: string;
  refs?: readonly string[];
  caption?: ReactNode;
}) {
  const { locale } = useChartEnv();
  const t = reportText(locale);
  const title = titleProp ?? dataBlockTitle(SEO_BLOCK_ID, undefined, locale);
  const foot = termsFoot(seo, locale, t);
  const cites = blockCites(refs);
  const table = <SeoTermsTables seo={seo} terms={terms} />;
  const rest = seoTermsRest(terms);
  const others = terms.length > 1 || rest > 0;
  const heading = t("Where search clicks come from");
  const named = terms.map((term) => ({ term, countries: termCountries(seo, term, locale) }));
  if (seoTermsDominant(terms)) {
    const count = seoOtherTermCount(seo);
    const restLabel =
      count !== null ? t("The other {count} keywords", { count }) : t("All other keywords");
    const parts: SharePart[] = [
      ...named.map(({ term, countries }, i) => ({
        key: `term-${i}`,
        label: countries ? `${term.keyword} ${countries}` : term.keyword,
        name: <TermName term={term} countries={countries} />,
        note: term.brand ? t("Searches for this site's name") : undefined,
        share: term.share,
        value: termShareText(term.share, locale, others),
      })),
      ...(rest > 0
        ? [
            {
              key: "rest",
              label: restLabel,
              share: rest,
              other: true,
              value: termShareText(rest, locale, true),
            },
          ]
        : []),
    ];
    const width = Math.max(
      shareWidth(
        "bar",
        parts.map((part) => ({
          label: part.label,
          notes: part.note ? [part.note] : [],
          values: [part.value ?? ""],
        })),
      ),
      textPx(heading, 13.5) + 46,
    );
    return (
      <Panel
        id={id}
        title={title}
        width={width}
        foot={foot}
        table={table}
        cites={cites}
        caption={caption}
      >
        <div className="rq-channel">
          <section>
            <h4>{heading}</h4>
            <ShareChart parts={parts} label={heading} form="bar" />
          </section>
        </div>
      </Panel>
    );
  }
  const brand = seoBrandTile(seo, locale);
  const tiles: Tile[] = [
    ...(brand
      ? [
          {
            key: "brand",
            label: t("Clicks from searches for this site's name"),
            qualifier: brand.atLeast ? QUALIFIER_COPY.at_least[locale] : undefined,
            value: brand.value,
            notes: [],
          },
        ]
      : []),
    ...(seo.organic_keywords !== null
      ? [
          {
            key: "keywords",
            label: t("Ranked keywords"),
            value: formatNumber(seo.organic_keywords, locale, undefined, "card"),
            notes: [],
          },
        ]
      : []),
  ];
  const max = Math.max(...terms.map((term) => term.share)) || 1;
  const values = terms.map((term) => termShareText(term.share, locale, others));
  const width = Math.max(
    tiles.length ? tilesWidth(tiles) : 0,
    barsWidth(
      named.map(({ term, countries }) => ({
        text: countries ? `${term.keyword} ${countries}` : term.keyword,
      })),
      barValueReserve(values),
    ),
    textPx(heading, 13.5) + 46,
  );
  return (
    <Panel
      id={id}
      title={title}
      width={width}
      foot={foot}
      table={table}
      cites={cites}
      caption={caption}
    >
      <div className="rq-channel">
        {tiles.length > 0 && <Tiles tiles={tiles} />}
        <section>
          <h4>{heading}</h4>
          <HBars
            label={heading}
            bars={named.map(({ term, countries }, i) => ({
              key: `${term.keyword}-${i}`,
              label: <TermName term={term} countries={countries} />,
              value: values[i] ?? "",
              share: term.share / max,
            }))}
          />
          {rest > 0 && (
            <p className="rq-bars-other">
              {t("All other keywords, combined")}
              <b>{termShareText(rest, locale, true)}</b>
            </p>
          )}
        </section>
      </div>
    </Panel>
  );
}

/** Table view of search data with shares per term. */
function SeoTermsTables({ seo, terms }: { seo: SeoPanel; terms: readonly SeoTerm[] }) {
  const { locale } = useChartEnv();
  const t = reportText(locale);
  const brand = seoBrandTile(seo, locale);
  const byMarket = seo.markets !== undefined;
  const rest = seoTermsRest(terms);
  const others = terms.length > 1 || rest > 0;
  const month = seo.terms_month ? writeDate(seo.terms_month, locale, { month: "long" }) : "";
  const backlinks = seo.backlinks;
  const overview: DataRow[] = [
    ...(brand
      ? [
          {
            key: "brand",
            cells: [
              t("Clicks from searches for this site's name"),
              `${brand.atLeast ? `${QUALIFIER_COPY.at_least[locale]} ` : ""}${brand.value}`,
            ],
          },
        ]
      : []),
    ...(seo.organic_keywords !== null
      ? [
          {
            key: "keywords",
            cells: [t("Ranked keywords"), fullNumber(seo.organic_keywords, locale)],
          },
        ]
      : []),
    ...(backlinks && backlinks.backlinks !== null
      ? [
          {
            key: "backlinks",
            cells: [
              t("Backlinks"),
              backlinks.referring_domains !== null
                ? t("{backlinks} from {domains} sites", {
                    backlinks: fullNumber(backlinks.backlinks, locale),
                    domains: fullNumber(backlinks.referring_domains, locale),
                    count: backlinks.referring_domains,
                  })
                : fullNumber(backlinks.backlinks, locale),
            ],
          },
        ]
      : []),
  ];
  const markets = seo.markets ? seoMarkets(seo.markets) : null;
  const keywords = seo.top_keywords.slice(0, 10);
  return (
    <div className="rq-channel">
      <DataTable columns={[t("Metric"), t("Value")]} numeric={[1]} rows={overview} />
      <DataTable
        caption={t("Where search clicks come from")}
        columns={[t("Keyword"), ...(byMarket ? [t("Countries")] : []), t("Share of search clicks")]}
        numeric={byMarket ? [2] : [1]}
        rows={[
          ...terms.map((term, i) => ({
            key: `${term.keyword}-${i}`,
            cells: [
              term.keyword,
              ...(byMarket
                ? [
                    formatList(
                      term.countries.map((c) => regionName(c, locale)),
                      locale,
                      "plain",
                    ),
                  ]
                : []),
              termShareText(term.share, locale, others),
            ],
          })),
          ...(rest > 0
            ? [
                {
                  key: "rest",
                  cells: [
                    t("All other keywords, combined"),
                    ...(byMarket ? [""] : []),
                    termShareText(rest, locale, true),
                  ],
                },
              ]
            : []),
        ]}
      />
      {markets && (
        <DataTable
          caption={t("Markets with rankings")}
          columns={[t("Market"), t("Ranked keywords")]}
          numeric={[1]}
          rows={markets.map((market) => ({
            key: `${market.country}-${market.language}`,
            cells: [marketName(market, locale, t), fullNumber(market.keywords, locale)],
          }))}
        />
      )}
      <DataTable
        caption={t("Keyword rankings")}
        columns={[
          t("Keyword"),
          ...(byMarket ? [t("Market")] : []),
          t("Rank"),
          t("Searches in {month}", { month }),
        ]}
        numeric={byMarket ? [2, 3] : [1, 2]}
        rows={keywords.map((keyword, i) => ({
          key: `${keyword.keyword}-${i}`,
          cells: [
            keyword.keyword,
            ...(byMarket
              ? [
                  keyword.country && keyword.language
                    ? marketName(
                        { country: keyword.country, language: keyword.language },
                        locale,
                        t,
                      )
                    : "",
                ]
              : []),
            fullNumber(keyword.rank, locale),
            keyword.search_volume === null ? "—" : fullNumber(keyword.search_volume, locale),
          ],
        }))}
      />
      <DataTable
        caption={
          seo.serp_market
            ? t("Exact ranks on Google ({country})", {
                country: regionName(seo.serp_market.country, locale),
              })
            : t("Exact ranks on Google")
        }
        columns={[t("Search term"), t("Type"), t("This site"), t("Top 3 results")]}
        rows={seo.serp.map((check, i) => ({
          key: `${check.term}-${i}`,
          cells: [
            check.term,
            check.kind === "brand" ? t("Brand term") : t("Category term"),
            check.rank !== null ? t("#{rank}", { rank: check.rank }) : t("Not in the top 20"),
            formatList(check.top_domains, locale, "plain"),
          ],
        }))}
      />
    </div>
  );
}

// Pages and visits of a cluster in the legend. "At least" marks a lower bound: the sitemap was not
// read to its end, or only the visits of the top keywords were added up.
function clusterValues(slice: ClusterSlice, locale: ReportLocale, t: Translate): string[] {
  const pages = formatNumber(slice.pages, locale);
  const etv = slice.etv !== null ? visits(slice.etv, locale) : null;
  return [
    slice.pagesLowerBound
      ? t("at least {value} pages", { count: slice.pages, value: pages })
      : t("{value} pages", { count: slice.pages, value: pages }),
    ...(etv === null
      ? []
      : [
          slice.etvKeywords !== null
            ? t("at least {value} visits/mo", { value: etv })
            : t("{value} visits/mo", { value: etv }),
        ]),
  ];
}

// First and last update of the pages in a cluster, or the only date there is
function clusterUpdated(card: ClusterCard, locale: ReportLocale, t: Translate): string {
  const from = card.lastmod_min;
  const to = card.lastmod_max;
  if (from && to && from !== to)
    return t("{start} – {end}", { start: formatDate(from, locale), end: formatDate(to, locale) });
  return formatDate(from || to, locale);
}

/** Page clusters as a table, one row per URL pattern. */
function ClusterTable({ clusters }: { clusters: readonly ClusterCard[] }) {
  const { locale } = useChartEnv();
  const t = reportText(locale);
  const atLeast = (value: string, lower: boolean) =>
    value && lower ? t("at least {value}", { value }) : value;
  return (
    <DataTable
      columns={[
        t("URL pattern"),
        t("Pages"),
        t("Last updated"),
        t("Page similarity"),
        t("Noindex"),
        t("Title pattern"),
        t("Ranking keywords"),
        t("Est. monthly visits"),
      ]}
      numeric={[1, 3, 6, 7]}
      rows={clusters.map((card, i) => ({
        key: `${i}:${card.template}`,
        cells: [
          card.template,
          atLeast(fullNumber(card.pages, locale), card.pages_lower_bound),
          clusterUpdated(card, locale, t),
          card.sample_similarity === null
            ? ""
            : formatDecimal(card.sample_similarity, locale, 2, 2),
          card.noindex === null ? "" : card.noindex ? t("Yes") : t("No"),
          card.title_pattern,
          fullNumber(card.ranked_keywords, locale),
          atLeast(
            fullNumber(card.etv, locale),
            card.etv_keywords !== null &&
              card.ranked_keywords !== null &&
              card.etv_keywords < card.ranked_keywords,
          ),
        ],
      }))}
    />
  );
}

/**
 * Page clusters as two stacked bars, one for pages and one for visits, to show whether the patterns
 * with the most pages also get the most visits. Pointing at a piece or at a line of the legend
 * highlights that cluster in all three, so that nobody has to match colors. There is no tooltip,
 * because the legend has all the numbers.
 */
export function ClusterFigure({
  id,
  clusters,
  title: titleProp,
  refs,
  caption,
}: {
  id: string;
  clusters: readonly ClusterCard[];
  title?: string;
  refs?: readonly string[];
  caption?: ReactNode;
}) {
  const { locale } = useChartEnv();
  const t = reportText(locale);
  const hover = useActiveItem<"mark" | "legend">();
  const { active, bind } = hover;
  const { slices, pages, etv } = clusterSlices(clusters);
  const title = titleProp ?? dataBlockTitle(CLUSTER_BLOCK_ID, undefined, locale);
  const foot = wholeFoot(t("Visits are estimates"));
  const cites = blockCites(refs);
  const table = <ClusterTable clusters={clusters} />;
  if (!pages && !etv)
    return (
      <Panel id={id} title={title} foot={foot} cites={cites} caption={caption}>
        {table}
      </Panel>
    );
  const name = (slice: ClusterSlice) =>
    slice.other ? t("{count} other patterns", { count: slice.other }) : slice.template;
  // Pieces of one bar, in percent of its total. The numbers themselves are in the legend.
  const parts = (value: (slice: ClusterSlice) => number): SharePart[] => {
    const total = slices.reduce((sum, slice) => sum + value(slice), 0) || 1;
    return slices.map((slice) => ({
      key: slice.key,
      label: name(slice),
      share: (value(slice) / total) * 100,
      other: slice.other > 0,
    }));
  };
  const notes = (slice: ClusterSlice) =>
    slice.pattern ? [t("Titles: {pattern}", { pattern: slice.pattern })] : [];
  return (
    <Panel
      id={id}
      title={title}
      width={shareWidth(
        "bar",
        slices.map((slice) => ({
          label: name(slice),
          notes: notes(slice),
          values: clusterValues(slice, locale, t),
        })),
      )}
      foot={foot}
      table={table}
      cites={cites}
      caption={caption}
    >
      <div className="rq-channel rq-cluster" data-active={active ? "" : undefined}>
        <div className="rq-cluster-bars">
          {pages && (
            <div className="rq-cluster-bar">
              <span>
                {pages.lowerBound
                  ? t("Pages: at least {total}", { total: formatNumber(pages.total, locale) })
                  : t("Pages: {total}", { total: formatNumber(pages.total, locale) })}
              </span>
              <StackBar
                parts={parts((slice) => slice.pages)}
                label={t("Page count by URL pattern")}
                hover={hover}
              />
            </div>
          )}
          {etv && (
            <div className="rq-cluster-bar">
              <span>
                {etv.partial
                  ? t("Est. monthly visits: at least {total}", {
                      total: visits(etv.total, locale),
                    })
                  : t("Est. monthly visits: {total}", { total: visits(etv.total, locale) })}
              </span>
              <StackBar
                parts={parts((slice) => slice.etv ?? 0)}
                label={t("Est. monthly visits by URL pattern")}
                hover={hover}
              />
            </div>
          )}
        </div>
        <ul className="rq-share-legend">
          {slices.map((slice, i) => (
            <li
              key={slice.key}
              className="rq-share-item"
              data-active={active?.index === i || undefined}
              {...bind(i, "legend")}
            >
              <span
                className="rq-swatch"
                style={{
                  background: partColor(
                    { key: slice.key, label: "", share: 0, other: slice.other > 0 },
                    i,
                  ),
                }}
                aria-hidden="true"
              />
              <span className="rq-share-name">
                {name(slice)}
                {notes(slice).map((note) => (
                  <small key={note}>{note}</small>
                ))}
              </span>
              <span className="rq-share-value rq-cluster-value">
                {clusterValues(slice, locale, t).map((line) => (
                  <span key={line}>{line}</span>
                ))}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </Panel>
  );
}

const NETWORK_LABELS: Record<AdsNetworkKey, string> = {
  meta: "Meta",
  google: "Google",
  tiktok: "TikTok",
};

// From the first to the last date in the sample, or the only date there is
function adsSpan(entry: AdsNetwork, locale: ReportLocale, t: Translate): string | null {
  const from = entry.first_seen;
  const to = entry.last_seen;
  if (!from && !to) return null;
  return from && to && from !== to
    ? t("between {from} and {to}", {
        from: formatDate(from, locale),
        to: formatDate(to, locale),
      })
    : t("on {date}", { date: formatDate(from || to, locale) });
}

// For Meta the dates say when the ads now running were started, for other libraries when the listed
// ads ran. The text also says whether that is all of them or only the latest.
function adsSpanLine(
  network: AdsNetworkKey,
  entry: AdsNetwork,
  locale: ReportLocale,
  t: Translate,
): string | null {
  const span = adsSpan(entry, locale, t);
  if (!span) return null;
  if (network === "meta")
    return entry.sample_complete
      ? t("All {count} running ads started {span}", { count: entry.sample_active, span })
      : t("The latest {count} running ads started {span}", {
          count: entry.sample_active,
          span,
        });
  return entry.sample_complete
    ? t("All {count} ads ran {span}", { count: entry.listed, span })
    : t("The latest {count} ads ran {span}", { count: entry.listed, span });
}

/** What is said about one ad library, in its tile and in the table. */
interface AdsFacts {
  value: string;
  unit: string;
  volume: string | null;
  span: string | null;
}

// "N+" means that the count hit the limit of the request. Where only some of the ads were listed,
// the line with the dates says so.
function adsFacts(
  { network, entry, reading }: ShownAds,
  locale: ReportLocale,
  t: Translate,
): AdsFacts {
  const count = (n: number) => formatNumber(n, locale, undefined, "card");
  if (reading.kind === "none")
    return { value: "0", unit: t("ads", { count: 0 }), volume: null, span: null };
  const span = adsSpanLine(network, entry, locale, t);
  if (reading.kind === "running")
    return {
      value: count(reading.active),
      unit: t("ads", { count: reading.active }),
      volume: null,
      span,
    };
  return {
    value: `${count(reading.total)}${reading.capped ? "+" : ""}`,
    unit: t("ads", { count: reading.total }),
    volume:
      reading.active !== null && reading.inactive !== null
        ? t("{active} running, about {inactive} stopped", {
            active: count(reading.active),
            inactive: count(reading.inactive),
          })
        : null,
    span,
  };
}

/** Tile of an ad library: how many ads, with advertiser, running and stopped ones, and dates. */
function adsTile(item: ShownAds, locale: ReportLocale, t: Translate): Tile {
  const { value, unit, volume, span } = adsFacts(item, locale, t);
  const advertiser =
    item.reading.kind !== "none" && item.entry.advertiser
      ? [t("Advertiser: {name}", { name: item.entry.advertiser })]
      : [];
  return {
    key: item.network,
    label: NETWORK_LABELS[item.network],
    value,
    unit,
    notes: [...advertiser, ...(volume ? [volume] : []), ...(span ? [span] : [])],
  };
}

// Type of a stored video, by extension. Without one, the browser goes by the response header.
const VIDEO_TYPES: Record<string, string> = {
  mp4: "video/mp4",
  m4v: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
};

/**
 * One ad: its media, a line with kind, state, and start date, and its text. A stored video plays in
 * place, one on YouTube loads the player on a click, and anything else shows its image. A video
 * that fails or was removed falls back to its image, and a removed image to a placeholder.
 */
function CreativeCard({ creative, network }: { creative: AdCreative; network: string }) {
  const { locale, mediaUrl, mediaRemoved } = useChartEnv();
  const t = reportText(locale);
  const [failed, setFailed] = useState(false);
  const usable = (path: string) => (path && !mediaRemoved(path) ? mediaUrl(path) : "");
  const preview = usable(creative.preview_path);
  const video = failed ? "" : usable(creative.video_path);
  const youtube = !video && preview ? creative.youtube_id : "";
  const label = t("{network} ad creative", { network });
  const meta = [
    creative.media_kind === "video"
      ? t("Video ad")
      : creative.media_kind === "image"
        ? t("Image ad")
        : t("Text ad"),
    creative.media_kind === "video" && !usable(creative.video_path) && !creative.youtube_id
      ? t("Cover only")
      : "",
    youtube ? t("Plays from YouTube") : "",
    creative.active === true ? t("Running") : creative.active === false ? t("Stopped") : "",
    creative.start_date
      ? t("Started {date}", { date: formatDate(creative.start_date, locale) })
      : "",
  ].filter(Boolean);
  const type = VIDEO_TYPES[creative.video_path.split(".").pop() ?? ""];
  // Line breaks stay as in the ad, but empty lines go, as they would only stretch the card
  const copy = creative.text
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{2,}/g, "\n")
    .trim();
  const media = video ? (
    <video
      controls
      playsInline
      preload="none"
      poster={preview || undefined}
      aria-label={label}
      onError={() => setFailed(true)}
    >
      <source src={video} type={type} onError={() => setFailed(true)} />
    </video>
  ) : youtube ? (
    <YouTubeVideo
      id={youtube}
      poster={preview}
      label={label}
      playLabel={t("Play {name}", { name: label })}
    />
  ) : preview ? (
    <img src={preview} alt={label} loading="lazy" />
  ) : creative.media_kind ? (
    <RemovedMedia kind="image" />
  ) : null;
  return (
    <li className="rq-ad">
      {media && <div className="rq-ad-media">{media}</div>}
      <p className="rq-ad-meta">{meta.join(" · ")}</p>
      {copy && (
        <p className="rq-ad-copy">
          {copy}
          <ItemCites refs={creative.evidence_ref ? [creative.evidence_ref] : []} />
        </p>
      )}
    </li>
  );
}

/** Ad libraries as a table, one row each. */
function AdsTable({ shown }: { shown: readonly ShownAds[] }) {
  const { locale } = useChartEnv();
  const t = reportText(locale);
  return (
    <DataTable
      columns={[t("Platform"), t("Advertiser"), t("Ads"), t("Running dates")]}
      rows={shown.map((item) => {
        const { value, unit, volume, span } = adsFacts(item, locale, t);
        const count = joinUnit(value, unit);
        return {
          key: item.network,
          cells: [
            NETWORK_LABELS[item.network],
            item.entry.advertiser,
            <CellLines key="count" lines={volume ? [count, volume] : [count]} />,
            span ?? "",
          ],
        };
      })}
    />
  );
}

/**
 * Ads by library. Only libraries with a definite count are drawn (`shownAds`). The sample ads below
 * the numbers stay when the reader switches to the table.
 */
export function AdsFigure({
  id,
  ads,
  title: titleProp,
  refs,
  caption,
}: {
  id: string;
  ads: Partial<Record<AdsNetworkKey, AdsNetwork>>;
  title?: string;
  refs?: readonly string[];
  caption?: ReactNode;
}) {
  const { locale } = useChartEnv();
  const t = reportText(locale);
  const shown = shownAds(ads);
  if (!shown.length) return null;
  const title = titleProp ?? dataBlockTitle(ADS_BLOCK_ID, undefined, locale);
  const tiles = shown.map((item) => adsTile(item, locale, t));
  const sampled = shown.flatMap(({ network, entry }) => {
    const creatives = entry.creatives;
    return creatives.length ? [{ network, label: NETWORK_LABELS[network], creatives }] : [];
  });
  // Sample ads show their own sources, so these are left out of the title
  const own = new Set(
    sampled.flatMap(({ creatives }) => creatives.map((creative) => creative.evidence_ref)),
  );
  const cards = sampled.length > 0 && (
    <div className="rq-ads-samples">
      {sampled.map(({ network, label, creatives }) => (
        <section key={network}>
          <h4>
            {t("{network} ad samples ({count})", {
              network: label,
              count: creatives.length,
            })}
          </h4>
          <ul className="rq-ads">
            {creatives.map((creative, i) => (
              <CreativeCard key={i} creative={creative} network={label} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
  return (
    <Panel
      id={id}
      title={title}
      width={cards ? undefined : tilesWidth(tiles)}
      table={
        <div className="rq-channel">
          <AdsTable shown={shown} />
          {cards}
        </div>
      }
      cites={blockCites(refs, own)}
      caption={caption}
    >
      <div className="rq-channel">
        <Tiles tiles={tiles} />
        {cards}
      </div>
    </Panel>
  );
}

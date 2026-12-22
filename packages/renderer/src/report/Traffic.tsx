import type { ReactNode } from "react";

import { DataTable } from "./ChannelPanels.js";
import { HBars, ShareChart, type SharePart, TimeChart } from "./Charts.js";
import { reportText } from "./lib/copy.js";
import { formatDecimal, formatList, regionName } from "./lib/format.js";
import {
  channelSlices,
  channelTree,
  compactNumber,
  dataBlockTitle,
  formatDate,
  formatShare,
  geoRows,
  leadingZeros,
  trafficTableMonths,
} from "./model.js";
import { Panel } from "./Panel.js";
import { useReport } from "./ReportContext.js";
import { wholeFoot } from "./StatusMark.js";
import type { ReportDocument } from "./types.js";
import { channelName, FOOTNOTE_COPY, type ReportLocale } from "./vocab.js";

/**
 * Name of a country or region, or else its code. Server and browser may spell one differently
 * (Turkey, Türkiye), so the browser reuses what the server wrote. It cannot when the inline script
 * with those names is blocked, so elements that show one also set `suppressHydrationWarning`.
 */
export function countryName(code: string, locale: ReportLocale): string {
  return regionName(code, locale);
}

const pct = (share: number) => share * 100;

/**
 * Parts of the channel mix. Small channels are combined into "Other"; its note lists them, as the
 * note of a channel lists its organic and paid shares.
 */
export function channelParts(
  channels: readonly { channel: string; share: number }[],
  locale: ReportLocale,
): SharePart[] {
  const t = reportText(locale);
  const list = (items: readonly { key: string; share: number }[]) =>
    formatList(
      items.map(
        (item) => `${channelName(item.key, locale)} ${formatShare(pct(item.share), locale)}`,
      ),
      locale,
      "plain",
    );
  const { slices, other } = channelSlices(channels);
  return [
    ...slices.map((slice) => ({
      key: slice.key,
      label: channelName(slice.key, locale),
      share: pct(slice.share),
      note: slice.parts.length ? t("Includes {names}", { names: list(slice.parts) }) : undefined,
    })),
    ...(other
      ? [
          {
            key: "other",
            label: t("Other"),
            share: pct(other.share),
            note: t("Includes {names}", { names: list(other.channels) }),
            other: true,
          },
        ]
      : []),
  ];
}

/**
 * Table view: visits by month, every channel, and countries. Visits are written in full, and months
 * at the start without a reading are left out.
 */
function TrafficTables({ stats }: { stats: ReportDocument["stats"] }) {
  const { locale } = useReport();
  const t = reportText(locale);
  const months = trafficTableMonths(stats.traffic_trend ?? []);
  const countries = geoRows(stats.geo ?? []);
  return (
    <div className="rq-channel">
      <DataTable
        columns={[t("Month"), t("Visits")]}
        numeric={[1]}
        rows={months.map((month) => ({
          key: month.month,
          cells: [formatDate(month.month, locale), formatDecimal(Math.round(month.visits), locale)],
        }))}
      />
      <DataTable
        columns={[t("Channel"), t("Share")]}
        numeric={[1]}
        rows={channelTree(stats.traffic_channels ?? []).flatMap((slice) => [
          {
            key: slice.key,
            cells: [channelName(slice.key, locale), formatShare(pct(slice.share), locale)],
          },
          ...slice.parts.map((part) => ({
            key: part.key,
            sub: true,
            cells: [channelName(part.key, locale), formatShare(pct(part.share), locale)],
          })),
        ])}
      />
      <DataTable
        columns={[t("Country or region"), t("Share")]}
        numeric={[1]}
        rows={[
          ...countries.rows.map((row) => ({
            key: row.country,
            cells: [
              <span key="name" suppressHydrationWarning>
                {countryName(row.country, locale)}
              </span>,
              formatShare(pct(row.share), locale),
            ],
          })),
          ...(countries.other > 0
            ? [
                {
                  key: "other",
                  cells: [
                    t("Other countries and regions, combined"),
                    formatShare(pct(countries.other), locale),
                  ],
                },
              ]
            : []),
        ]}
      />
    </div>
  );
}

/**
 * Traffic block: monthly visits as a line, then the channel mix and the top countries. Zeros at the
 * start mean that the site was too small to measure or not live yet, so those months are a grey
 * zone. Everything here is an estimate, which the footnote says once.
 */
export function TrafficPanel({ id, caption }: { id: string; caption?: ReactNode }) {
  const { report, locale } = useReport();
  const t = reportText(locale);
  const title =
    report.data_blocks[id]?.title ?? dataBlockTitle(id, report.product_panel, locale);
  const { traffic_trend: trend = [], traffic_channels: channels, geo = [] } = report.stats;
  const latest = trend.at(-1);
  const zeroLead = leadingZeros(trend.map((month) => month.visits));
  const countries = geoRows(geo);
  // The scale ends at the largest country listed. The others together get a number without a bar,
  // which could be several times as long as the first.
  const topShare = Math.max(...countries.rows.map((row) => row.share), 0.0001);
  const parts = channels?.length ? channelParts(channels, locale) : [];
  const chart = (
    <div className="rq-traffic">
      {latest && (
        <section>
          <p className="rq-traffic-head">
            <span>{t("Visits in {month}", { month: formatDate(latest.month, locale) })}</span>
            <span className="rq-traffic-num">{compactNumber(latest.visits, locale)}</span>
          </p>
          <TimeChart
            series={{
              points: trend.map((month) => ({ x: month.month, y: month.visits })),
              label: title,
              format: (value) => compactNumber(value, locale),
              zeroLead,
            }}
          />
        </section>
      )}
      {(parts.length > 0 || countries.rows.length > 0) && (
        <div className="rq-traffic-split">
          {parts.length > 0 && (
            <section>
              <h4>{t("Channel mix")}</h4>
              <ShareChart parts={parts} label={t("Channel mix")} />
            </section>
          )}
          {countries.rows.length > 0 && (
            <section>
              <h4>{t("Top countries")}</h4>
              <HBars
                label={t("Top countries")}
                bars={countries.rows.map((row) => ({
                  key: row.country,
                  label: <span suppressHydrationWarning>{countryName(row.country, locale)}</span>,
                  value: formatShare(pct(row.share), locale),
                  share: row.share / topShare,
                }))}
              />
              {countries.other > 0 && (
                <p className="rq-bars-other">
                  {t("Other countries and regions, combined")}
                  <b>{formatShare(pct(countries.other), locale)}</b>
                </p>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
  return (
    <Panel
      id={id}
      title={title}
      foot={wholeFoot(FOOTNOTE_COPY.estimated.whole[locale])}
      table={<TrafficTables stats={report.stats} />}
      cites={report.data_blocks[id]?.refs ?? []}
      caption={caption}
    >
      {chart}
    </Panel>
  );
}

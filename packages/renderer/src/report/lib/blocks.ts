// Data blocks: figures a report draws from collected data. A report only lists the blocks that have
// something to draw; the checks here decide that, wherever the report was put together.

import type { AdsNetwork, DataBlockId, ReportDocument } from "../types.js";

export const DATA_BLOCK_IDS = [
  "traffic-block",
  "seo-panel",
  "cluster-panel",
  "ads-panel",
  "product-panel",
] as const satisfies readonly DataBlockId[];

export function isDataBlockId(value: string): value is DataBlockId {
  return (DATA_BLOCK_IDS as readonly string[]).includes(value);
}

/** Ad libraries, in the order they are drawn. */
export type AdNetwork = "meta" | "google" | "tiktok";
export const AD_NETWORKS = ["meta", "google", "tiktok"] as const satisfies readonly AdNetwork[];

/**
 * Whether an ad library gave a count worth printing: the advertiser was found, or the library lists
 * every advertiser and has none. TikTok is only searched by name, so nothing found there does not
 * mean there are no ads.
 */
export function adsDefinite(network: AdNetwork, entry: Pick<AdsNetwork, "status">): boolean {
  return entry.status === "ok" || (entry.status === "empty" && network !== "tiktok");
}

/** Store listings that are drawn: a card when found, a sentence when there is none. */
export const SHOWN_STORE_STATUSES: ReadonlySet<string> = new Set(["ok", "not_found"]);

/** Monthly visits, channels, or countries: any of them is enough. */
export function trafficDrawable(stats: ReportDocument["stats"]): boolean {
  return !!(stats.traffic_trend?.length || stats.traffic_channels?.length || stats.geo?.length);
}

/**
 * Reports with a list of search terms are judged by that list alone: an empty one means search
 * brings too little of the traffic to be worth a figure. Others need any reading at all.
 */
export function seoDrawable(seo: ReportDocument["channel_panel"]["seo"]): boolean {
  if (!seo) return false;
  if (seo.terms !== undefined) return seo.terms.length > 0;
  return (
    seo.organic_keywords !== null ||
    seo.organic_etv !== null ||
    seo.top_keywords.length > 0 ||
    seo.serp.length > 0 ||
    seo.backlinks !== null
  );
}

export function clustersDrawable(clusters: ReportDocument["channel_panel"]["clusters"]): boolean {
  return (clusters?.length ?? 0) > 0;
}

/**
 * At least one ad library with ads in it. Beside one, a library without any is drawn for contrast;
 * a figure of nothing but zeros is left out, because a sentence says it better.
 */
export function adsDrawable(ads: ReportDocument["channel_panel"]["ads"]): boolean {
  return AD_NETWORKS.some((network) => {
    const entry = ads?.[network];
    return (
      entry?.status === "ok" &&
      (entry.total > 0 || (entry.active_total ?? 0) > 0 || entry.creatives?.length > 0)
    );
  });
}

/** Screenshots of the site or a store listing. Notes on what was not found are no figure alone. */
export function productDrawable(panel: ReportDocument["product_panel"]): boolean {
  return (
    (panel.site_screenshots?.length ?? 0) > 0 ||
    (panel.apps ?? []).some((app) => app.status === "ok")
  );
}

/** Whether a data block has anything to draw. */
export function blockDrawable(
  id: DataBlockId,
  report: Pick<ReportDocument, "stats" | "channel_panel" | "product_panel">,
): boolean {
  switch (id) {
    case "traffic-block":
      return trafficDrawable(report.stats);
    case "seo-panel":
      return seoDrawable(report.channel_panel.seo);
    case "cluster-panel":
      return clustersDrawable(report.channel_panel.clusters);
    case "ads-panel":
      return adsDrawable(report.channel_panel.ads);
    case "product-panel":
      return productDrawable(report.product_panel);
  }
}

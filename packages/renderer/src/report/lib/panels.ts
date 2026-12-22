// Reads the data a teardown keeps for its data blocks into the panels a report draws them from.

import type {
  AdsNetwork,
  ChannelPanel,
  ClusterCard,
  DataBlockId,
  ProductPanel,
  ReportDocument,
  SeoPanel,
  TrafficStats,
} from "../types.js";
import { AD_NETWORKS, adsDefinite, blockDrawable, isDataBlockId } from "./blocks.js";
import { fieldsOf, listOf } from "./fields.js";

export type Panels = Pick<ReportDocument, "stats" | "channel_panel" | "product_panel">;

/** Panels from block data by block id. Blocks without data leave their panel empty. */
export function panelsOf(blocks: Readonly<Record<string, unknown>>): Panels {
  const traffic = fieldsOf(blocks["traffic-block"]);
  const seo = fieldsOf(blocks["seo-panel"]);
  const ads = fieldsOf(blocks["ads-panel"]);
  const product = fieldsOf(blocks["product-panel"]);
  const stats: TrafficStats = traffic
    ? {
        ...(typeof traffic.month === "string" ? { as_of: traffic.month } : {}),
        traffic_trend: listOf(traffic.trend),
        traffic_channels: listOf(traffic.channels),
        geo: listOf(traffic.countries),
      }
    : {};
  const channel_panel: ChannelPanel = {
    ...(seo
      ? {
          // Readings that were not taken may be missing altogether
          seo: {
            ...seo,
            organic_keywords: seo.organic_keywords ?? null,
            organic_etv: seo.organic_etv ?? null,
            backlinks: seo.backlinks ?? null,
            top_keywords: listOf(seo.top_keywords),
            serp: listOf(seo.serp),
          } as unknown as SeoPanel,
        }
      : {}),
    clusters: listOf<ClusterCard>(blocks["cluster-panel"]),
    ...(ads ? { ads: ads as Record<string, AdsNetwork> } : {}),
  };
  return { stats, channel_panel, product_panel: (product ?? {}) as ProductPanel };
}

const AD_NETWORK_NAMES = { meta: "Meta", google: "Google", tiktok: "TikTok" } as const;
const STORE_NAMES: Readonly<Record<string, string>> = { appstore: "App Store", play: "Google Play" };

const amount = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** Nothing for none, so that a summary only names what is drawn. */
const counted = (n: number | undefined, one: string, many?: string) =>
  n ? [amount(n, one, many)] : [];

function drawnParts(
  block: DataBlockId,
  { stats, channel_panel: channels, product_panel: product }: Panels,
): string[] {
  switch (block) {
    case "traffic-block":
      return [
        ...counted(stats.traffic_trend?.length, "month of visits", "months of visits"),
        ...counted(stats.traffic_channels?.length, "channel"),
        ...counted(stats.geo?.length, "country", "countries"),
      ];
    case "seo-panel": {
      const { seo } = channels;
      if (!seo) return [];
      return [
        ...counted(seo.terms?.length, "search term"),
        ...(seo.organic_keywords === null ? [] : [amount(seo.organic_keywords, "ranking keyword")]),
        ...(seo.organic_etv === null ? [] : ["estimated visits from search"]),
        ...counted(seo.top_keywords.length, "top keyword"),
        ...counted(seo.serp.length, "rank check"),
        ...(seo.backlinks ? ["backlinks"] : []),
      ];
    }
    case "cluster-panel":
      return counted(channels.clusters?.length, "group of pages", "groups of pages");
    case "ads-panel":
      return AD_NETWORKS.flatMap((network) => {
        const entry = channels.ads?.[network];
        if (!entry || !adsDefinite(network, entry)) return [];
        const ads = entry.total || entry.active_total || entry.creatives?.length || 0;
        return [`${AD_NETWORK_NAMES[network]} ${amount(ads, "ad")}`];
      });
    case "product-panel":
      return [
        ...counted(product.site_screenshots?.length, "screenshot"),
        ...(product.apps ?? []).flatMap(({ status, store }) =>
          status === "ok" ? [`${STORE_NAMES[store] ?? store} listing`] : [],
        ),
      ];
  }
}

/**
 * What the data kept for a block would draw, in a few words for whoever plans the report. Null when
 * there is nothing to draw, or the data is in another shape: only blocks with a summary are taken.
 */
export function savedBlockSummary(block: string, data: unknown): string | null {
  if (!isDataBlockId(block)) return null;
  try {
    const panels = panelsOf({ [block]: data });
    return blockDrawable(block, panels) ? drawnParts(block, panels).join(", ") : null;
  } catch {
    return null;
  }
}

/** Whether the data kept for a block has anything to draw. */
export const savedBlockDrawable = (block: string, data: unknown): boolean =>
  savedBlockSummary(block, data) !== null;

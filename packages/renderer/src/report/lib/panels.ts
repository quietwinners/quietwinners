// Reads the data a teardown keeps for its data blocks into the panels a report draws them from.

import type {
  AdsNetwork,
  ChannelPanel,
  ClusterCard,
  ProductPanel,
  ReportDocument,
  SeoPanel,
  TrafficStats,
} from "../types.js";
import { blockDrawable, isDataBlockId } from "./blocks.js";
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

/** Whether the data kept for a block has anything to draw. Data in another shape has nothing. */
export function savedBlockDrawable(block: string, data: unknown): boolean {
  if (!isDataBlockId(block)) return false;
  try {
    return blockDrawable(block, panelsOf({ [block]: data }));
  } catch {
    return false;
  }
}

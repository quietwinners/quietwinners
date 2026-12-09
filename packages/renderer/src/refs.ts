// Pure reference, citation, score, and data-block drawability helpers.

import type {
  AdsPanel,
  ClusterPanel,
  DataBlockEnvelope,
  DataBlockId,
  ProductPanel,
  Score,
  ScoreKey,
  SeoPanel,
  TeardownChapter,
  TeardownFigure,
  TrafficData,
} from "./types.js";

export const PRODUCT_BLOCK_ID: DataBlockId = "product-panel";
export const PRODUCT_STORES_ID = "product-stores";

export const DATA_BLOCK_IDS: readonly DataBlockId[] = [
  "traffic-block",
  "seo-panel",
  "cluster-panel",
  "ads-panel",
  "product-panel",
] as const;

export const AD_NETWORKS = ["meta", "google", "tiktok", "linkedin", "reddit", "x"] as const;

export const SHOWN_STORE_STATUSES: ReadonlySet<string> = new Set([
  "found",
  "active",
  "delisted",
]);

export const SCORE_KEYS: readonly ScoreKey[] = [
  "replication",
  "traffic",
  "monetization",
  "defensibility",
  "market",
] as const;

export const COMPOSITE_MIN_DIMENSIONS = 3;

const CITE_RE = /\[(e[1-9][0-9]*(?:\s*,\s*e[1-9][0-9]*)*)\]/g;
const FIG_RE = /\[fig:([a-z][a-z0-9-]*)\]/g;
const FIG_ANY_RE = /\[fig:([^\]]*)\]/g;
const FIGURE_ONLY_RE = /^(?:\s*\[fig:[a-z][a-z0-9-]*\]\s*)+$/;

export function citedEvidence(text: string): string[] {
  const out: string[] = [];
  if (!text) return out;
  for (const match of text.matchAll(CITE_RE)) {
    const group = match[1];
    if (!group) continue;
    for (const part of group.split(/\s*,\s*/)) {
      if (part && !out.includes(part)) out.push(part);
    }
  }
  return out;
}

export function figurePointers(text: string): string[] {
  const out: string[] = [];
  if (!text) return out;
  for (const match of text.matchAll(FIG_ANY_RE)) {
    const id = match[1]?.trim();
    if (id && !out.includes(id)) out.push(id);
  }
  return out;
}

export function validFigurePointers(text: string): string[] {
  const out: string[] = [];
  if (!text) return out;
  for (const match of text.matchAll(FIG_RE)) {
    const id = match[1]?.trim();
    if (id && !out.includes(id)) out.push(id);
  }
  return out;
}

export function isFigureOnly(paragraph: string): boolean {
  return FIGURE_ONLY_RE.test(paragraph.trim());
}

export function byEvidenceNumber(a: string, b: string): number {
  const na = Number.parseInt(a.replace(/^e/i, ""), 10);
  const nb = Number.parseInt(b.replace(/^e/i, ""), 10);
  if (Number.isFinite(na) && Number.isFinite(nb) && na !== nb) return na - nb;
  return a.localeCompare(b);
}

export function sourcePageKey(url: string | null | undefined): string {
  if (!url) return "";
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./, "").toLowerCase();
    const path = parsed.pathname.replace(/\/+$/, "") || "/";
    return `${host}${path}`;
  } catch {
    return url.trim().toLowerCase();
  }
}

export function sectionFigureOrder(
  chapters: readonly TeardownChapter[],
  figures: readonly TeardownFigure[],
): string[] {
  const known = new Set(figures.map((f) => f.id));
  const ordered: string[] = [];
  const add = (id: string) => {
    if (known.has(id) && !ordered.includes(id)) ordered.push(id);
  };
  for (const chapter of chapters) {
    for (const section of chapter.sections) {
      for (const id of figurePointers(section.body)) add(id);
    }
    for (const fig of figures) {
      if (fig.chapter === chapter.key) add(fig.id);
    }
  }
  for (const fig of figures) add(fig.id);
  return ordered;
}

export function figureSeries(
  chapters: readonly TeardownChapter[],
  figures: readonly TeardownFigure[],
): Map<string, string> {
  const order = sectionFigureOrder(chapters, figures);
  const map = new Map<string, string>();
  const byId = new Map(figures.map((f) => [f.id, f]));
  order.forEach((id, idx) => {
    const existing = byId.get(id)?.figure_no;
    map.set(id, existing || `Fig ${idx + 1}`);
  });
  return map;
}

export function scoreMean(scores: readonly (Score | null | undefined)[]): number | null {
  const nums = scores.filter((v): v is number => typeof v === "number" && Number.isFinite(v));
  if (nums.length === 0) return null;
  const mean = nums.reduce((acc, n) => acc + n, 0) / nums.length;
  return Math.round(mean * 10) / 10;
}

export function compositeScore(
  scores: Partial<Record<ScoreKey, Score | { score: Score } | null | undefined>>,
): number | null {
  const values: number[] = [];
  for (const key of SCORE_KEYS) {
    const entry = scores[key];
    const raw =
      entry && typeof entry === "object" && "score" in entry
        ? entry.score
        : entry;
    if (typeof raw === "number" && Number.isFinite(raw)) {
      values.push(raw);
    }
  }
  if (values.length < COMPOSITE_MIN_DIMENSIONS) return null;
  const mean = values.reduce((acc, n) => acc + n, 0) / values.length;
  return Math.round(mean * 10) / 10;
}

function unwrapBlock<T>(block: T | DataBlockEnvelope<T> | null | undefined): T | null {
  if (!block || typeof block !== "object") return null;
  if ("data" in block && ("status" in block || "fetchedAt" in block)) {
    const env = block as DataBlockEnvelope<T>;
    if (env.status && env.status !== "ok") return null;
    return env.data ?? null;
  }
  return block as T;
}

export function trafficDrawable(raw: TrafficData | DataBlockEnvelope<TrafficData> | null | undefined): boolean {
  const data = unwrapBlock(raw);
  if (!data) return false;
  const hasMonthly = Array.isArray(data.monthly) && data.monthly.some((m) => typeof m.visits === "number");
  const hasVisits = typeof data.monthlyVisits === "number" && Number.isFinite(data.monthlyVisits);
  const hasChannels =
    !!data.channels &&
    Object.values(data.channels).some((v) => typeof v === "number" && v > 0);
  const hasCountries =
    Array.isArray(data.countries) && data.countries.some((c) => typeof c.share === "number" && c.share > 0);
  return hasMonthly || hasVisits || hasChannels || hasCountries;
}

export function seoDrawable(raw: SeoPanel | DataBlockEnvelope<SeoPanel> | null | undefined): boolean {
  const data = unwrapBlock(raw);
  if (!data) return false;
  const hasTerms = Array.isArray(data.terms) && data.terms.length > 0;
  const hasKeywords = Array.isArray(data.keywords) && data.keywords.length > 0;
  const hasMarkets = Array.isArray(data.markets) && data.markets.length > 0;
  const hasMetrics =
    typeof data.organicTraffic === "number" ||
    typeof data.organicKeywords === "number" ||
    typeof data.brandShare === "number" ||
    typeof data.domainRating === "number";
  return hasTerms || hasKeywords || hasMarkets || hasMetrics;
}

export function clustersDrawable(raw: ClusterPanel | DataBlockEnvelope<ClusterPanel> | null | undefined): boolean {
  const data = unwrapBlock(raw);
  if (!data) return false;
  return Array.isArray(data.clusters) && data.clusters.length > 0;
}

export function adsDefinite(raw: AdsPanel | DataBlockEnvelope<AdsPanel> | null | undefined): boolean {
  const data = unwrapBlock(raw);
  if (!data || !Array.isArray(data.networks)) return false;
  return data.networks.some((n) => n.active === true || n.active === false);
}

export function adsDrawable(raw: AdsPanel | DataBlockEnvelope<AdsPanel> | null | undefined): boolean {
  const data = unwrapBlock(raw);
  if (!data || !Array.isArray(data.networks)) return false;
  return data.networks.length > 0;
}

export function hasStoreFigure(raw: ProductPanel | DataBlockEnvelope<ProductPanel> | null | undefined): boolean {
  const data = unwrapBlock(raw);
  if (!data || !Array.isArray(data.stores)) return false;
  return data.stores.some((app) => !app.status || SHOWN_STORE_STATUSES.has(app.status));
}

export function productDrawable(raw: ProductPanel | DataBlockEnvelope<ProductPanel> | null | undefined): boolean {
  const data = unwrapBlock(raw);
  if (!data) return false;
  const hasMedia = Array.isArray(data.media) && data.media.length > 0;
  const hasStores = hasStoreFigure(data);
  const hasHighlights = Array.isArray(data.highlights) && data.highlights.length > 0;
  return hasMedia || hasStores || hasHighlights || Boolean(data.summary);
}

export function blockDrawable(blockId: string, raw: unknown): boolean {
  switch (blockId) {
    case "traffic-block":
      return trafficDrawable(raw as TrafficData | DataBlockEnvelope<TrafficData> | null);
    case "seo-panel":
      return seoDrawable(raw as SeoPanel | DataBlockEnvelope<SeoPanel> | null);
    case "cluster-panel":
      return clustersDrawable(raw as ClusterPanel | DataBlockEnvelope<ClusterPanel> | null);
    case "ads-panel":
      return adsDrawable(raw as AdsPanel | DataBlockEnvelope<AdsPanel> | null);
    case "product-panel":
      return productDrawable(raw as ProductPanel | DataBlockEnvelope<ProductPanel> | null);
    default:
      return false;
  }
}

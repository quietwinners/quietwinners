// Pure layout, chart math, URL safety, data-block prep, and teardown normalization helpers.

import { formatCompact, formatDate, formatDecimal, formatMoney, formatPercent, formatRevenue } from "./format.js";
import {
  byEvidenceNumber,
  compositeScore,
  figurePointers,
  figureSeries,
  isFigureOnly,
  PRODUCT_BLOCK_ID,
  PRODUCT_STORES_ID,
  SCORE_KEYS,
  SHOWN_STORE_STATUSES,
} from "./refs.js";
import type {
  AdsNetwork,
  AdsPanel,
  BarItem,
  BarsFigure,
  BuildPlanFigure,
  BuildPlanPhase,
  BullBearFigure,
  CalcFigure,
  ChangeFigure,
  ChangeItem,
  CheckResult,
  ClusterCard,
  ClusterPanel,
  ContrastFigure,
  ContrastRelation,
  DataBlockEnvelope,
  Figure,
  FigureStatus,
  KpiItem,
  KpisFigure,
  LineFigure,
  MediaFigure,
  ProbeLogFigure,
  ProductPanel,
  Qualifier,
  QuotesFigure,
  Score,
  ScoreKey,
  ScreenshotFigure,
  SeoMarketEntry,
  SeoPanel,
  SeoTermItem,
  ShareFigure,
  ShareSlice,
  Source,
  StoreApp,
  TableFigure,
  TableRow,
  TeardownData,
  TeardownFigure,
  TeardownKeyFacts,
  TeardownScorecard,
  TrafficData,
  VerdictLevel,
} from "./types.js";
import { calcScale, isUnitCode, joinUnit, unitCurrency, unitFormat } from "./units.js";

export const WORD_JOINER = "\u2060";
export const FIGURE_SWITCH_MIN = 3;

export const STORE_NAMES: Readonly<Record<string, string>> = {
  ios: "Apple App Store",
  android: "Google Play",
  chrome: "Chrome Web Store",
  shopify: "Shopify App Store",
  mac: "Mac App Store",
  windows: "Microsoft Store",
  steam: "Steam",
};

// ---------------------------------------------------------------------------
// Security & URL Helpers
// ---------------------------------------------------------------------------

/**
 * Returns a sanitized http(s) URL string, or null for any unsafe or invalid scheme
 * (including javascript:, data:, vbscript:, file:).
 */
export function safeHttpUrl(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== "string") return null;
  if (/[\u0000-\u001f\u007f]/.test(raw)) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return parsed.href;
  } catch {
    return null;
  }
}

export function displayUrl(raw: string | null | undefined): string {
  const safe = safeHttpUrl(raw);
  if (!safe) return "";
  try {
    const parsed = new URL(safe);
    const host = parsed.hostname.replace(/^www\./, "");
    const path = parsed.pathname === "/" ? "" : parsed.pathname.replace(/\/+$/, "");
    const combined = `${host}${path}`;
    return combined.length > 56 ? `${combined.slice(0, 53)}...` : combined;
  } catch {
    return safe;
  }
}

export function iconHost(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const parsed = new URL(candidate);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return parsed.hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return null;
  }
}

export function pagePath(raw: string | null | undefined): string {
  const safe = safeHttpUrl(raw);
  if (!safe) return "";
  try {
    const parsed = new URL(safe);
    return parsed.pathname + (parsed.search ? parsed.search : "");
  } catch {
    return "";
  }
}

export function storeOfUrl(raw: string | null | undefined): string | null {
  const host = iconHost(raw);
  if (!host) return null;
  if (host.includes("apps.apple.com")) return "ios";
  if (host.includes("play.google.com")) return "android";
  if (host.includes("chromewebstore.google.com") || host.includes("chrome.google.com")) return "chrome";
  if (host.includes("apps.shopify.com")) return "shopify";
  if (host.includes("store.steampowered.com")) return "steam";
  if (host.includes("apps.microsoft.com")) return "windows";
  return null;
}

export function parseYouTubeId(raw: string | null | undefined): string | null {
  const safe = safeHttpUrl(raw);
  if (!safe) return null;
  try {
    const url = new URL(safe);
    const host = url.hostname.replace(/^www\./, "").toLowerCase();
    if (host === "youtu.be") {
      const id = url.pathname.replace(/^\/+/, "").split("/")[0];
      return id && /^[A-Za-z0-9_-]{6,20}$/.test(id) ? id : null;
    }
    if (host === "youtube.com" || host === "m.youtube.com") {
      const v = url.searchParams.get("v");
      if (v && /^[A-Za-z0-9_-]{6,20}$/.test(v)) return v;
      const parts = url.pathname.split("/").filter(Boolean);
      if ((parts[0] === "embed" || parts[0] === "shorts") && parts[1] && /^[A-Za-z0-9_-]{6,20}$/.test(parts[1])) {
        return parts[1];
      }
    }
    return null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Text, Citation, and Formatting Helpers
// ---------------------------------------------------------------------------

const CITE_TOKEN_RE = /\[(e[1-9][0-9]*(?:\s*,\s*e[1-9][0-9]*)*)\]/g;

export function citedIds(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(CITE_TOKEN_RE)) {
    const body = m[1];
    if (!body) continue;
    for (const part of body.split(/\s*,\s*/)) {
      if (part && !out.includes(part)) out.push(part);
    }
  }
  return out;
}

export function stripCitations(text: string): string {
  return text.replace(CITE_TOKEN_RE, "").replace(/\s{2,}/g, " ").trim();
}

export interface TextSegment {
  kind: "text" | "cite" | "fig";
  value: string;
  ids?: string[];
}

const TOKEN_SPLIT_RE = /(\[e[1-9][0-9]*(?:\s*,\s*e[1-9][0-9]*)*\]|\[fig:[a-z][a-z0-9-]*\])/g;

export function splitRefs(text: string): TextSegment[] {
  if (!text) return [];
  const out: TextSegment[] = [];
  let cursor = 0;
  for (const match of text.matchAll(TOKEN_SPLIT_RE)) {
    const idx = match.index ?? 0;
    if (idx > cursor) {
      out.push({ kind: "text", value: text.slice(cursor, idx) });
    }
    const token = match[0];
    if (token.startsWith("[fig:")) {
      out.push({ kind: "fig", value: token.slice(5, -1) });
    } else {
      const ids = token
        .slice(1, -1)
        .split(/\s*,\s*/)
        .map((s) => s.trim())
        .filter(Boolean);
      out.push({ kind: "cite", value: token, ids });
    }
    cursor = idx + token.length;
  }
  if (cursor < text.length) {
    out.push({ kind: "text", value: text.slice(cursor) });
  }
  return out;
}

export function qualifierPrefix(qualifier?: Qualifier | null): string {
  switch (qualifier) {
    case "approx":
      return "~";
    case "lt":
      return "<";
    case "gt":
      return ">";
    case "lte":
      return "\u2264";
    case "gte":
      return "\u2265";
    default:
      return "";
  }
}

export function qualifierSuffix(qualifier?: Qualifier | null): string {
  return qualifier === "plus" ? "+" : "";
}

export function formatNumber(
  value: number | null | undefined,
  unit?: string | null,
  per?: string | null,
  locale = "en",
  compact = false,
): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "";
  const kind = unitFormat(unit);
  const currency = unitCurrency(unit);
  let base: string;
  if (kind === "currency" && currency) {
    base = compact && Math.abs(value) >= 1_000
      ? formatRevenue(value, currency, locale)
      : formatMoney(value, currency, locale);
  } else if (kind === "percent") {
    base = formatPercent(value, locale);
  } else if (compact && Math.abs(value) >= 1_000) {
    base = formatCompact(value, locale);
  } else {
    base = formatDecimal(value, locale);
  }
  return joinUnit(base, unit, per, value);
}

export function amountText(
  item: {
    value?: number | null;
    low?: number | null;
    high?: number | null;
    text?: string | null;
    unit?: string | null;
    per?: string | null;
    qualifier?: Qualifier | null;
  },
  locale = "en",
  compact = true,
): string {
  if (item.text && item.text.trim()) return item.text.trim();
  const pre = qualifierPrefix(item.qualifier);
  const suf = qualifierSuffix(item.qualifier);
  if (typeof item.low === "number" && typeof item.high === "number") {
    const lowText = formatNumber(item.low, item.unit, null, locale, compact);
    const highText = formatNumber(item.high, item.unit, item.per, locale, compact);
    return `${pre}${lowText}\u2013${highText}${suf}`;
  }
  if (typeof item.value === "number" && Number.isFinite(item.value)) {
    return `${pre}${formatNumber(item.value, item.unit, item.per, locale, compact)}${suf}`;
  }
  return "\u2014";
}

export function formatShare(value: number | null | undefined, locale = "en"): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "\u2014";
  const pct = value > 0 && value <= 1 ? value * 100 : value;
  return formatPercent(pct, locale);
}

export function formatBytes(bytes: number | null | undefined, locale = "en"): string {
  if (typeof bytes !== "number" || !Number.isFinite(bytes) || bytes < 0) return "";
  if (bytes >= 1_073_741_824) return `${formatDecimal(bytes / 1_073_741_824, locale, { maximumFractionDigits: 1 })} GB`;
  if (bytes >= 1_048_576) return `${formatDecimal(bytes / 1_048_576, locale, { maximumFractionDigits: 1 })} MB`;
  if (bytes >= 1_024) return `${formatDecimal(bytes / 1_024, locale, { maximumFractionDigits: 0 })} KB`;
  return `${Math.round(bytes)} B`;
}

export function formatDuration(seconds: number | null | undefined): string {
  if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds < 0) return "\u2014";
  const total = Math.round(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  if (mins === 0) return `${secs}s`;
  return `${mins}m ${String(secs).padStart(2, "0")}s`;
}

export function deltaText(before: number, after: number, locale = "en"): { text: string; dir: "up" | "down" | "flat" } {
  if (!Number.isFinite(before) || !Number.isFinite(after)) {
    return { text: "\u2014", dir: "flat" };
  }
  if (before === 0) {
    if (after === 0) return { text: "0%", dir: "flat" };
    return { text: after > 0 ? "+100%" : "-100%", dir: after > 0 ? "up" : "down" };
  }
  const pct = ((after - before) / Math.abs(before)) * 100;
  if (Math.abs(pct) < 0.5) return { text: "0%", dir: "flat" };
  const sign = pct > 0 ? "+" : "";
  return {
    text: `${sign}${formatPercent(pct, locale, { maximumFractionDigits: Math.abs(pct) < 10 ? 1 : 0 })}`,
    dir: pct > 0 ? "up" : "down",
  };
}

export function initialsOf(name: string): string {
  const clean = name.replace(/^www\./, "").trim();
  if (!clean) return "?";
  const parts = clean.split(/[\s._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

export function shortDate(raw: string | null | undefined, locale = "en"): string {
  if (!raw) return "";
  return formatDate(raw, locale);
}

// ---------------------------------------------------------------------------
// Chart & Geometry Helpers
// ---------------------------------------------------------------------------

export function niceTicks(min: number, max: number, count = 4): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [0];
  if (min === max) {
    if (min === 0) return [0, 1];
    const pad = Math.abs(min) * 0.2;
    return [min - pad, min, min + pad];
  }
  const span = max - min;
  const rawStep = span / Math.max(1, count - 1);
  const mag = 10 ** Math.floor(Math.log10(rawStep));
  const norm = rawStep / mag;
  const niceNorm = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10;
  const step = niceNorm * mag;
  const start = Math.floor(min / step) * step;
  const end = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let v = start; v <= end + step * 0.5; v += step) {
    ticks.push(Math.round(v * 1e6) / 1e6);
    if (ticks.length > 10) break;
  }
  return ticks;
}

export function axisTickIndexes(length: number, maxTicks = 6): number[] {
  if (length <= 0) return [];
  if (length <= maxTicks) return Array.from({ length }, (_, i) => i);
  const step = Math.ceil((length - 1) / (maxTicks - 1));
  const out: number[] = [];
  for (let i = 0; i < length; i += step) out.push(i);
  if (out[out.length - 1] !== length - 1) out.push(length - 1);
  return out;
}

export function sparkLine(
  values: readonly (number | null | undefined)[],
  width = 120,
  height = 28,
  pad = 2,
): { line: string; area: string; lastX: number; lastY: number } | null {
  const pts: { i: number; v: number }[] = [];
  values.forEach((v, i) => {
    if (typeof v === "number" && Number.isFinite(v)) pts.push({ i, v });
  });
  if (pts.length < 2) return null;
  const min = Math.min(...pts.map((p) => p.v));
  const max = Math.max(...pts.map((p) => p.v));
  const span = max - min || 1;
  const maxIdx = Math.max(1, values.length - 1);
  const coords = pts.map((p) => {
    const x = pad + (p.i / maxIdx) * (width - pad * 2);
    const y = pad + (1 - (p.v - min) / span) * (height - pad * 2);
    return [Math.round(x * 10) / 10, Math.round(y * 10) / 10] as const;
  });
  const line = coords.map(([x, y], idx) => `${idx === 0 ? "M" : "L"}${x} ${y}`).join(" ");
  const first = coords[0]!;
  const last = coords[coords.length - 1]!;
  const area = `${line} L${last[0]} ${height - pad} L${first[0]} ${height - pad} Z`;
  return { line, area, lastX: last[0], lastY: last[1] };
}

export interface RadarVertex {
  key: ScoreKey;
  score: number | null;
  angle: number;
  x: number;
  y: number;
  outerX: number;
  outerY: number;
  labelX: number;
  labelY: number;
  anchor: "start" | "middle" | "end";
}

export function radarShape(
  scores: Partial<Record<ScoreKey, Score | null | undefined>>,
  cx = 150,
  cy = 132,
  radius = 84,
  labelOffset = 22,
): { vertices: RadarVertex[]; polygon: string; rings: string[]; spokes: { x1: number; y1: number; x2: number; y2: number }[] } {
  const count = SCORE_KEYS.length;
  const vertices: RadarVertex[] = SCORE_KEYS.map((key, idx) => {
    const angle = -Math.PI / 2 + (idx * 2 * Math.PI) / count;
    const raw = scores[key];
    const num = typeof raw === "number" && Number.isFinite(raw) ? Math.max(0, Math.min(10, raw)) : null;
    const ratio = num !== null ? num / 10 : 0;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const x = cx + cos * radius * ratio;
    const y = cy + sin * radius * ratio;
    const outerX = cx + cos * radius;
    const outerY = cy + sin * radius;
    const labelX = cx + cos * (radius + labelOffset);
    const labelY = cy + sin * (radius + labelOffset);
    const anchor: "start" | "middle" | "end" =
      Math.abs(cos) < 0.2 ? "middle" : cos > 0 ? "start" : "end";
    return { key, score: num, angle, x, y, outerX, outerY, labelX, labelY, anchor };
  });

  const rings = [0.25, 0.5, 0.75, 1].map((scale) =>
    vertices
      .map((v) => `${(cx + Math.cos(v.angle) * radius * scale).toFixed(1)},${(cy + Math.sin(v.angle) * radius * scale).toFixed(1)}`)
      .join(" "),
  );

  const spokes = vertices.map((v) => ({
    x1: cx,
    y1: cy,
    x2: v.outerX,
    y2: v.outerY,
  }));

  const polygon = vertices.map((v) => `${v.x.toFixed(1)},${v.y.toFixed(1)}`).join(" ");
  return { vertices, polygon, rings, spokes };
}

export function barOrder<T extends { value?: number | null }>(items: readonly T[]): T[] {
  return [...items];
}

export function barsAsColumns(fig: BarsFigure): boolean {
  if (fig.orientation === "vertical") return true;
  if (fig.orientation === "horizontal") return false;
  return fig.items.length >= 3 && fig.items.length <= 7 && fig.items.every((it) => it.label.length <= 14);
}

export function shareForm(fig: ShareFigure): "donut" | "stack" {
  return fig.slices.length <= 5 ? "stack" : "donut";
}

export function tableForm(fig: TableFigure): "verdict" | "steps" | "grouped" | "timeline" | "plain" {
  if (fig.rows.some((r) => Boolean(r.verdict))) return "verdict";
  if (fig.rows.some((r) => Boolean(r.step))) return "steps";
  if (fig.rows.some((r) => Boolean(r.group))) return "grouped";
  if (
    fig.rows.length >= 2 &&
    fig.rows.every((r) => /^\d{4}(?:-\d{2}(?:-\d{2})?)?$/.test(r.label.trim()))
  ) {
    return "timeline";
  }
  return "plain";
}

export function planBars(phases: readonly BuildPlanPhase[]): {
  bars: Array<BuildPlanPhase & { startNorm: number; durNorm: number }>;
  totalSpan: number;
} {
  let cursor = 0;
  const bars = phases.map((p) => {
    const startNorm = typeof p.start === "number" ? p.start : cursor;
    const durNorm =
      typeof p.duration === "number"
        ? p.duration
        : typeof p.high === "number" && typeof p.low === "number"
          ? (p.low + p.high) / 2
          : typeof p.high === "number"
            ? p.high
            : typeof p.low === "number"
              ? p.low
              : 1;
    cursor = Math.max(cursor, startNorm + durNorm);
    return { ...p, startNorm, durNorm: Math.max(0.5, durNorm) };
  });
  return { bars, totalSpan: Math.max(1, cursor) };
}

// ---------------------------------------------------------------------------
// Data Block Prep Helpers
// ---------------------------------------------------------------------------

export function unwrapTeardownBlock<T>(
  raw: T | DataBlockEnvelope<T> | null | undefined,
): { data: T | null; fetchedAt: string | null; refs: readonly string[] } {
  if (!raw || typeof raw !== "object") {
    return { data: null, fetchedAt: null, refs: [] };
  }
  if ("block" in raw && !Array.isArray(raw)) {
    const wrapped = raw as { block?: T | null; asOf?: string | null; refs?: readonly string[] };
    return {
      data: wrapped.block ?? null,
      fetchedAt: wrapped.asOf ?? null,
      refs: wrapped.refs ?? [],
    };
  }
  if ("data" in raw && ("status" in raw || "fetchedAt" in raw)) {
    const env = raw as DataBlockEnvelope<T>;
    if (env.status && env.status !== "ok") {
      return { data: null, fetchedAt: env.fetchedAt ?? null, refs: env.refs ?? [] };
    }
    return {
      data: env.data ?? null,
      fetchedAt: env.fetchedAt ?? null,
      refs: env.refs ?? [],
    };
  }
  const direct = raw as T & { asOf?: string | null; refs?: readonly string[] };
  return {
    data: direct,
    fetchedAt: direct.asOf ?? null,
    refs: direct.refs ?? [],
  };
}

export function channelSlices(channels: TrafficData["channels"]): ShareSlice[] {
  if (!channels) return [];
  const entries: [string, number | null | undefined][] = [
    ["search", channels.search],
    ["direct", channels.direct],
    ["social", channels.social],
    ["referrals", channels.referrals],
    ["paid", channels.paid],
    ["mail", channels.mail],
    ["display", channels.display],
  ];
  return entries
    .filter((entry): entry is [string, number] => typeof entry[1] === "number" && Number.isFinite(entry[1]) && entry[1] > 0)
    .map(([key, value]) => ({
      label: key,
      value: value <= 1 ? Math.round(value * 1000) / 10 : value,
    }))
    .sort((a, b) => b.value - a.value);
}

export function seoBrandShare(panel: SeoPanel): { branded: number; nonBranded: number } | null {
  if (typeof panel.brandShare === "number" && Number.isFinite(panel.brandShare)) {
    const b = panel.brandShare <= 1 ? panel.brandShare * 100 : panel.brandShare;
    const nb =
      typeof panel.nonBrandShare === "number" && Number.isFinite(panel.nonBrandShare)
        ? panel.nonBrandShare <= 1
          ? panel.nonBrandShare * 100
          : panel.nonBrandShare
        : Math.max(0, 100 - b);
    return { branded: Math.round(b * 10) / 10, nonBranded: Math.round(nb * 10) / 10 };
  }
  return null;
}

export function seoKeywordBars(panel: SeoPanel): SeoTermItem[] {
  const raw = panel.terms?.length ? panel.terms : panel.keywords ?? [];
  return [...raw].slice(0, 10);
}

export function seoMarkets(panel: SeoPanel): SeoMarketEntry[] {
  return [...(panel.markets ?? [])].slice(0, 6);
}

export function clusterSlices(panel: ClusterPanel): ClusterCard[] {
  return [...panel.clusters].sort((a, b) => (b.share ?? b.traffic ?? 0) - (a.share ?? a.traffic ?? 0));
}

export function shownAds(panel: AdsPanel): AdsNetwork[] {
  return [...panel.networks].sort((a, b) => {
    const score = (n: AdsNetwork) => (n.active === true ? 2 : n.active === false ? 1 : 0);
    return score(b) - score(a);
  });
}

export function shownStoreApps(panel: ProductPanel): StoreApp[] {
  return (panel.stores ?? []).filter(
    (app) => !app.status || SHOWN_STORE_STATUSES.has(app.status),
  );
}

export function storePrice(app: StoreApp, freeLabel = "Free", locale = "en"): string {
  if (app.price === null || app.price === undefined || app.price === "" || app.price === 0 || app.price === "0") {
    return freeLabel;
  }
  if (typeof app.price === "number") {
    return formatMoney(app.price, app.currency || "USD", locale);
  }
  return String(app.price);
}

export function purchaseRange(app: StoreApp, locale = "en"): string | null {
  const items = app.inAppPurchases ?? [];
  if (items.length === 0) return null;
  const nums = items
    .map((p) => (typeof p.price === "number" ? p.price : Number.parseFloat(String(p.price).replace(/[^0-9.]/g, ""))))
    .filter((n) => Number.isFinite(n));
  if (nums.length === 0) {
    return String(items[0]!.price);
  }
  const min = Math.min(...nums);
  const max = Math.max(...nums);
  const cur = app.currency || "USD";
  if (min === max) return formatMoney(min, cur, locale);
  return `${formatMoney(min, cur, locale)}\u2013${formatMoney(max, cur, locale)}`;
}

// ---------------------------------------------------------------------------
// Teardown Layout, Figure Materialization, and Normalization
// ---------------------------------------------------------------------------

export interface BodyBlock {
  kind: "prose" | "figures";
  text?: string;
  figureIds?: string[];
}

export function layoutBody(body: string, allowedFigures?: ReadonlySet<string>): BodyBlock[] {
  if (!body || !body.trim()) return [];
  const paragraphs = body.split(/\n{2,}/);
  const blocks: BodyBlock[] = [];
  for (const raw of paragraphs) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    if (isFigureOnly(trimmed)) {
      const ids = figurePointers(trimmed).filter((id) => !allowedFigures || allowedFigures.has(id));
      if (ids.length > 0) {
        blocks.push({ kind: "figures", figureIds: ids });
      }
      continue;
    }
    blocks.push({ kind: "prose", text: trimmed });
  }
  return blocks;
}

/**
 * Computes where each figure should render: either inline at its first `[fig:id]` pointer,
 * or appended at the end of its assigned chapter if not explicitly pointed to in prose.
 */
export function figureHomes(teardown: TeardownData): {
  placedInBody: Set<string>;
  chapterTrailing: Map<string, string[]>;
  unassigned: string[];
} {
  const figures = teardown.figures ?? [];
  const byId = new Map(figures.map((f) => [f.id, f]));
  const placedInBody = new Set<string>();
  const chapterKeys = new Set(teardown.chapters.map((c) => c.key));

  for (const chapter of teardown.chapters) {
    for (const section of chapter.sections) {
      for (const raw of section.body.split(/\n{2,}/)) {
        if (!isFigureOnly(raw)) continue;
        for (const id of figurePointers(raw)) {
          if (byId.has(id)) placedInBody.add(id);
        }
      }
    }
  }

  const chapterTrailing = new Map<string, string[]>();
  const unassigned: string[] = [];
  for (const fig of figures) {
    if (placedInBody.has(fig.id)) continue;
    if (chapterKeys.has(fig.chapter)) {
      const list = chapterTrailing.get(fig.chapter) ?? [];
      list.push(fig.id);
      chapterTrailing.set(fig.chapter, list);
    } else {
      unassigned.push(fig.id);
    }
  }

  return { placedInBody, chapterTrailing, unassigned };
}

export function calcOperand(raw: unknown, unit?: string | null): number | null {
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return raw * calcScale(unit);
  }
  if (typeof raw === "string") {
    const cleaned = raw.replace(/[$,%\s,]/g, "");
    const num = Number.parseFloat(cleaned);
    if (Number.isFinite(num)) {
      return raw.includes("%") ? num * 0.01 : num * calcScale(unit);
    }
  }
  return null;
}

export function calcValue(operands: readonly number[], ops: readonly string[]): number | null {
  if (operands.length === 0) return null;
  let acc = operands[0]!;
  for (let i = 1; i < operands.length; i += 1) {
    const op = ops[i - 1] ?? "*";
    const rhs = operands[i]!;
    if (op === "*" || op === "x" || op === "\u00D7") acc *= rhs;
    else if (op === "/" || op === "\u00F7") {
      if (rhs === 0) return null;
      acc /= rhs;
    } else if (op === "+") acc += rhs;
    else if (op === "-") acc -= rhs;
    else acc *= rhs;
  }
  return Number.isFinite(acc) ? acc : null;
}

export function calcCurrency(fig: TeardownFigure): string | null {
  if (fig.result?.unit && isUnitCode(fig.result.unit)) {
    return unitCurrency(fig.result.unit);
  }
  return null;
}

function cellDisplay(
  fig: TeardownFigure,
  rowIdx: number,
  cellIdx: number,
): { text: string; num: number | null; ref?: string } {
  const row = fig.rows?.[rowIdx];
  const cell = row?.cells?.[cellIdx];
  const resolved = fig.resolved?.cells?.[rowIdx]?.[cellIdx];
  if (resolved) {
    const num = typeof resolved.value === "number" && Number.isFinite(resolved.value) ? resolved.value : null;
    return { text: resolved.display || (num !== null ? String(num) : ""), num, ref: resolved.ref };
  }
  if (!cell) return { text: "", num: null };
  if (typeof cell.value === "number" && Number.isFinite(cell.value)) {
    return { text: cell.text ?? String(cell.value), num: cell.value, ref: cell.ref };
  }
  const text = cell.text ?? "";
  const parsed = Number.parseFloat(text.replace(/[^0-9.-]/g, ""));
  return { text, num: Number.isFinite(parsed) && /^[\s~$€£¥+\-0-9.,%]+$/.test(text) ? parsed : null, ref: cell.ref };
}

/**
 * Materializes a TeardownFigure into a native Figure contract object so FigureBody can render
 * all 12+ figure kinds seamlessly whether the source came from a draft table or native payload.
 */
export function drawnFigure(fig: TeardownFigure): Figure | null {
  if (fig.figure) return fig.figure;
  const base = {
    id: fig.id,
    title: fig.title,
    caption: fig.caption ?? fig.takeaway ?? null,
    refs: fig.refs,
  };

  const kind = fig.kind;

  if (kind === "screenshot") {
    const path = fig.path ?? "";
    const alt = fig.alt ?? fig.title;
    if (!path) return null;
    const out: ScreenshotFigure = {
      ...base,
      kind: "screenshot",
      path,
      alt,
      capturedAt: fig.capturedAt,
      url: fig.url,
    };
    return out;
  }

  if (kind === "media") {
    const items = Array.isArray(fig.items) ? (fig.items as MediaFigure["items"]) : [];
    if (items.length === 0) return null;
    return { ...base, kind: "media", items };
  }

  if (kind === "quotes") {
    if (Array.isArray(fig.quotes) && fig.quotes.length > 0) {
      return { ...base, kind: "quotes", quotes: fig.quotes as QuotesFigure["quotes"] };
    }
    const rows = fig.rows ?? [];
    if (rows.length === 0) return null;
    const quotes = rows.map((r, ri) => {
      const c0 = cellDisplay(fig, ri, 0);
      const c1 = cellDisplay(fig, ri, 1);
      const c2 = cellDisplay(fig, ri, 2);
      return {
        text: c0.text || r.label,
        author: c0.text ? r.label : undefined,
        source: c1.text || undefined,
        date: c2.text || undefined,
        refs: c0.ref ? [c0.ref] : undefined,
      };
    });
    return { ...base, kind: "quotes", quotes };
  }

  if (kind === "kpis") {
    if (Array.isArray(fig.items) && fig.items.length > 0) {
      return { ...base, kind: "kpis", items: fig.items as KpiItem[] };
    }
    const rows = fig.rows ?? [];
    if (rows.length === 0) return null;
    const items: KpiItem[] = rows.map((r, ri) => {
      const c0 = cellDisplay(fig, ri, 0);
      const c1 = cellDisplay(fig, ri, 1);
      const resolved = fig.resolved?.cells?.[ri]?.[0];
      return {
        label: r.label,
        value: c0.num,
        text: c0.text || undefined,
        unit: fig.unit ?? undefined,
        per: fig.per ?? undefined,
        note: c1.text || r.note || undefined,
        status: (resolved?.claim_type as FigureStatus | undefined) ?? undefined,
        refs: c0.ref ? [c0.ref] : undefined,
      };
    });
    const out: KpisFigure = { ...base, kind: "kpis", items };
    return out;
  }

  if (kind === "bars") {
    if (Array.isArray(fig.items) && fig.items.length > 0) {
      return {
        ...base,
        kind: "bars",
        unit: fig.unit,
        per: fig.per,
        orientation: fig.orientation,
        items: fig.items as BarItem[],
      };
    }
    const rows = fig.rows ?? [];
    if (rows.length === 0) return null;
    const items: BarItem[] = rows.map((r, ri) => {
      const c0 = cellDisplay(fig, ri, 0);
      const c1 = cellDisplay(fig, ri, 1);
      return {
        label: r.label,
        value: c0.num,
        text: c0.text || undefined,
        note: c1.text || r.note || undefined,
        refs: c0.ref ? [c0.ref] : undefined,
      };
    });
    const out: BarsFigure = {
      ...base,
      kind: "bars",
      unit: fig.unit,
      per: fig.per,
      orientation: fig.orientation,
      items,
    };
    return out;
  }

  if (kind === "line") {
    if (Array.isArray(fig.series) && fig.series.length > 0) {
      return {
        ...base,
        kind: "line",
        unit: fig.unit,
        per: fig.per,
        series: fig.series as LineFigure["series"],
      };
    }
    const rows = fig.rows ?? [];
    if (rows.length === 0) return null;
    const cols = fig.columns && fig.columns.length > 1 ? fig.columns.slice(1) : [fig.title];
    const series = cols.map((name, ci) => ({
      name,
      points: rows.map((r, ri) => {
        const c = cellDisplay(fig, ri, ci);
        return { x: r.label, y: c.num, refs: c.ref ? [c.ref] : undefined };
      }),
    }));
    return { ...base, kind: "line", unit: fig.unit, per: fig.per, series };
  }

  if (kind === "share") {
    if (Array.isArray(fig.slices) && fig.slices.length > 0) {
      return {
        ...base,
        kind: "share",
        unit: fig.unit,
        total: typeof fig.total === "number" ? fig.total : null,
        slices: fig.slices as ShareSlice[],
      };
    }
    const rows = fig.rows ?? [];
    if (rows.length === 0) return null;
    const slices: ShareSlice[] = rows
      .map((r, ri) => {
        const c0 = cellDisplay(fig, ri, 0);
        const c1 = cellDisplay(fig, ri, 1);
        return {
          label: r.label,
          value: c0.num ?? 0,
          note: c1.text || r.note || undefined,
          refs: c0.ref ? [c0.ref] : undefined,
        };
      })
      .filter((s) => Number.isFinite(s.value) && s.value > 0);
    if (slices.length === 0) return null;
    const out: ShareFigure = { ...base, kind: "share", unit: fig.unit ?? "pct", slices };
    return out;
  }

  if (kind === "change") {
    if (Array.isArray(fig.items) && fig.items.length > 0) {
      return {
        ...base,
        kind: "change",
        unit: fig.unit,
        per: fig.per,
        beforeLabel: fig.beforeLabel,
        afterLabel: fig.afterLabel,
        items: fig.items as ChangeItem[],
      };
    }
    const rows = fig.rows ?? [];
    if (rows.length === 0) return null;
    const items: ChangeItem[] = rows
      .map((r, ri) => {
        const c0 = cellDisplay(fig, ri, 0);
        const c1 = cellDisplay(fig, ri, 1);
        const c2 = cellDisplay(fig, ri, 2);
        return {
          label: r.label,
          before: c0.num ?? 0,
          after: c1.num ?? 0,
          note: c2.text || r.note || undefined,
          refs: [c0.ref, c1.ref].filter((x): x is string => Boolean(x)),
        };
      });
    const out: ChangeFigure = {
      ...base,
      kind: "change",
      unit: fig.unit,
      per: fig.per,
      beforeLabel: fig.beforeLabel ?? fig.columns?.[1],
      afterLabel: fig.afterLabel ?? fig.columns?.[2],
      items,
    };
    return out;
  }

  if (kind === "calc") {
    if (Array.isArray(fig.inputs) && fig.inputs.length > 0 && fig.result) {
      return {
        ...base,
        kind: "calc",
        formula: fig.formula,
        inputs: fig.inputs as CalcFigure["inputs"],
        ops: fig.ops,
        result: fig.result,
      };
    }
    const rows = fig.rows ?? [];
    if (rows.length === 0 && !fig.resolved?.refs?.length) return null;
    const inputs: CalcFigure["inputs"] =
      rows.length > 0
        ? rows.map((r, ri) => {
            const c0 = cellDisplay(fig, ri, 0);
            const c1 = cellDisplay(fig, ri, 1);
            return {
              label: r.label,
              value: c0.num,
              text: c0.text || undefined,
              note: c1.text || r.note || undefined,
              refs: c0.ref ? [c0.ref] : undefined,
            };
          })
        : (fig.resolved?.refs ?? []).map((rv) => ({
            label: rv.source || rv.ref,
            value: typeof rv.value === "number" ? rv.value : null,
            text: rv.display,
            refs: [rv.ref],
          }));
    const nums = inputs.map((inp) => calcOperand(inp.value ?? inp.text)).filter((n): n is number => n !== null);
    const computed =
      fig.result?.value !== undefined && fig.result?.value !== null
        ? fig.result.value
        : nums.length === inputs.length && nums.length > 0
          ? calcValue(nums, fig.ops ?? [])
          : null;
    return {
      ...base,
      kind: "calc",
      formula: fig.formula,
      inputs,
      ops: fig.ops,
      result: {
        label: fig.result?.label ?? "Result",
        value: computed,
        text: fig.result?.text ?? null,
        unit: fig.result?.unit ?? fig.unit ?? null,
      },
    };
  }

  if (kind === "bull_bear") {
    if (Array.isArray(fig.bull) || Array.isArray(fig.bear) || Array.isArray(fig.pairs)) {
      return {
        ...base,
        kind: "bull_bear",
        bullTitle: fig.bullTitle,
        bearTitle: fig.bearTitle,
        bull: (fig.bull ?? []) as BullBearFigure["bull"],
        bear: (fig.bear ?? []) as BullBearFigure["bear"],
        pairs: fig.pairs as BullBearFigure["pairs"],
      };
    }
    const rows = fig.rows ?? [];
    if (rows.length === 0) return null;
    const pairs = rows.map((r, ri) => ({
      topic: r.label,
      bull: cellDisplay(fig, ri, 0).text,
      bear: cellDisplay(fig, ri, 1).text,
    }));
    return {
      ...base,
      kind: "bull_bear",
      bullTitle: fig.bullTitle ?? fig.columns?.[1],
      bearTitle: fig.bearTitle ?? fig.columns?.[2],
      bull: [],
      bear: [],
      pairs,
    };
  }

  if (kind === "contrast") {
    if (Array.isArray(fig.pairs) && fig.pairs.length > 0) {
      return {
        ...base,
        kind: "contrast",
        leftLabel: fig.leftLabel,
        rightLabel: fig.rightLabel,
        pairs: fig.pairs as ContrastFigure["pairs"],
      };
    }
    const rows = fig.rows ?? [];
    if (rows.length === 0) return null;
    const pairs = rows.map((r, ri) => ({
      topic: r.label,
      left: cellDisplay(fig, ri, 0).text,
      right: cellDisplay(fig, ri, 1).text,
      relation: (fig.relation as ContrastRelation | undefined) ?? undefined,
    }));
    return {
      ...base,
      kind: "contrast",
      leftLabel: fig.leftLabel ?? fig.columns?.[1],
      rightLabel: fig.rightLabel ?? fig.columns?.[2],
      pairs,
    };
  }

  if (kind === "probe_log") {
    if (Array.isArray(fig.checks) && fig.checks.length > 0) {
      return { ...base, kind: "probe_log", checks: fig.checks as ProbeLogFigure["checks"] };
    }
    const rows = fig.rows ?? [];
    if (rows.length === 0) return null;
    const checks = rows.map((r, ri) => {
      const c0 = cellDisplay(fig, ri, 0);
      const c1 = cellDisplay(fig, ri, 1);
      const rawRes = (r.result || c0.text || "ok").toLowerCase();
      const result: CheckResult =
        rawRes === "fail" || rawRes === "block" || rawRes === "timeout" ? rawRes : "ok";
      return {
        label: r.label,
        target: c0.text || undefined,
        result,
        note: c1.text || r.note || undefined,
      };
    });
    return { ...base, kind: "probe_log", checks };
  }

  if (kind === "build_plan") {
    if (Array.isArray(fig.phases) && fig.phases.length > 0) {
      return {
        ...base,
        kind: "build_plan",
        unit: (fig.unit as BuildPlanFigure["unit"]) ?? "weeks",
        total: (fig.total as BuildPlanFigure["total"]) ?? undefined,
        phases: fig.phases as BuildPlanPhase[],
      };
    }
    const rows = fig.rows ?? [];
    if (rows.length === 0) return null;
    const phases: BuildPlanPhase[] = rows.map((r, ri) => {
      const c0 = cellDisplay(fig, ri, 0);
      const c1 = cellDisplay(fig, ri, 1);
      const c2 = cellDisplay(fig, ri, 2);
      return {
        label: r.label,
        duration: c0.num ?? 1,
        deliverable: c1.text || undefined,
        owner: c2.text || undefined,
        note: r.note || undefined,
      };
    });
    return { ...base, kind: "build_plan", unit: "weeks", phases };
  }

  if (kind === "table") {
    const columns = fig.columns ?? [];
    const rows: TableRow[] = (fig.rows ?? []).map((r, ri) => ({
      label: r.label,
      values: r.cells.map((_, ci) => cellDisplay(fig, ri, ci).text),
      verdict: r.verdict as VerdictLevel | undefined,
      step: r.step,
      group: r.group,
      note: r.note,
      refs: r.cells.map((c) => c.ref).filter((x): x is string => Boolean(x)),
    }));
    if (rows.length === 0) return null;
    const out: TableFigure = {
      ...base,
      kind: "table",
      columns,
      rows,
      summary: fig.summary ?? null,
    };
    return out;
  }

  return null;
}

export function productStoresFigureId(): string {
  return PRODUCT_STORES_ID;
}

export function teardownFigureIndex(teardown: TeardownData): {
  numbers: Map<string, string>;
  locations: Map<string, { id: string; number: string; title: string }>;
  titles: Map<string, string>;
} {
  const figures = teardown.figures ?? [];
  const numbers = figureSeries(teardown.chapters, figures);
  const locations = new Map<string, { id: string; number: string; title: string }>();
  const titles = new Map<string, string>();
  for (const fig of figures) {
    const num = numbers.get(fig.id) ?? fig.figure_no ?? "";
    locations.set(fig.id, { id: fig.id, number: num, title: fig.title });
    titles.set(fig.id, fig.title);
  }
  return { numbers, locations, titles };
}

export function teardownSources(teardown: TeardownData): Map<string, Source> {
  const map = new Map<string, Source>();
  const list = [...(teardown.evidence ?? [])].sort((a, b) => byEvidenceNumber(a.id, b.id));
  for (const ev of list) {
    map.set(ev.id, {
      id: ev.id,
      title: ev.title || ev.source || displayUrl(ev.url) || ev.id,
      url: safeHttpUrl(ev.url),
      type: ev.type || ev.claim_type || "web",
      date: ev.date ?? ev.as_of ?? null,
      quote: ev.quote ?? ev.excerpt ?? null,
      archiveUrl: safeHttpUrl(ev.archive_url),
      archiveDate: ev.archive_date ?? null,
      source: ev.source ?? null,
    });
  }
  return map;
}

export interface KeyFactTile {
  key: string;
  labelKey: string;
  value: string;
  delta?: number | null;
  spark?: readonly (number | null)[] | null;
  status?: FigureStatus | null;
  note?: string | null;
  asOf?: string | null;
  refs?: readonly string[];
}

export function teardownKeyFacts(
  teardown: TeardownData,
  t: (key: string) => string,
  locale = "en",
): KeyFactTile[] {
  const kf: TeardownKeyFacts | null | undefined = teardown.key_facts;
  if (!kf) return [];
  const tiles: KeyFactTile[] = [];

  if (kf.revenue) {
    const r = kf.revenue;
    const val =
      r.status === "not_found"
        ? t("common.notFound")
        : amountText(
            {
              value: r.value,
              low: r.low,
              high: r.high,
              text: r.text,
              unit: r.unit ?? "usd",
              per: r.per ?? "month",
            },
            locale,
            true,
          );
    tiles.push({
      key: "revenue",
      labelKey: "facts.revenue",
      value: val,
      status: (r.status === "found" ? "verified" : r.status) as FigureStatus | null,
      asOf: r.as_of,
      refs: r.refs,
    });
  }

  if (kf.visits) {
    const v = kf.visits;
    const val =
      typeof v.value === "number" && Number.isFinite(v.value)
        ? formatCompact(v.value, locale)
        : t("common.notFound");
    tiles.push({
      key: "visits",
      labelKey: "facts.visits",
      value: val,
      delta: v.change ?? null,
      spark: v.spark ?? null,
      asOf: v.as_of,
      refs: v.refs,
    });
  }

  if (kf.time_to_traction) {
    const tr = kf.time_to_traction;
    const val = tr.text
      ? tr.text
      : typeof tr.value === "number"
        ? formatNumber(tr.value, tr.unit ?? "months", null, locale, false)
        : t("common.notFound");
    tiles.push({
      key: "traction",
      labelKey: "facts.traction",
      value: val,
      note: tr.note,
      refs: tr.refs,
    });
  }

  if (kf.engine) {
    const eng = kf.engine;
    const patternKey = eng.primary ? `pattern.${eng.primary}` : null;
    const translated = patternKey ? t(patternKey) : "";
    const val =
      eng.label ||
      (patternKey && translated !== patternKey ? translated : eng.primary) ||
      t("common.notFound");
    tiles.push({
      key: "engine",
      labelKey: "facts.engine",
      value: val,
      note: eng.note,
      refs: eng.refs,
    });
  }

  if (kf.dependency) {
    const dep = kf.dependency;
    const val = dep.text
      ? dep.text
      : typeof dep.value === "number"
        ? formatShare(dep.value, locale)
        : t("common.notFound");
    tiles.push({
      key: "dependency",
      labelKey: "facts.dependency",
      value: val,
      note: dep.channel ? `${dep.channel}${dep.note ? ` \u00B7 ${dep.note}` : ""}` : dep.note,
      refs: dep.refs,
    });
  }

  if (kf.build_time) {
    const bt = kf.build_time;
    const val = bt.text
      ? bt.text
      : amountText(
          {
            value: bt.value,
            low: bt.low,
            high: bt.high,
            unit: bt.unit ?? "weeks",
          },
          locale,
          false,
        );
    tiles.push({
      key: "build_time",
      labelKey: "facts.buildTime",
      value: val,
      note: bt.note,
      refs: bt.refs,
    });
  }

  return tiles;
}

export interface NormalizedScorecard {
  composite: number | null;
  scores: Record<ScoreKey, Score | null>;
  notes: Partial<Record<ScoreKey, string>>;
  summary: string | null;
  refs: readonly string[];
}

export function teardownScorecard(
  raw: TeardownScorecard | null | undefined,
): NormalizedScorecard | null {
  if (!raw || !raw.scores) return null;
  const scores: Record<ScoreKey, Score | null> = {
    replication: null,
    traffic: null,
    monetization: null,
    defensibility: null,
    market: null,
  };
  const notes: Partial<Record<ScoreKey, string>> = { ...(raw.notes ?? {}) };
  let hasAny = false;
  for (const key of SCORE_KEYS) {
    const entry = raw.scores[key];
    if (entry === undefined || entry === null) continue;
    if (typeof entry === "object" && "score" in entry) {
      scores[key] = entry.score;
      if (entry.note && !notes[key]) notes[key] = entry.note;
      if (typeof entry.score === "number") hasAny = true;
    } else {
      scores[key] = entry;
      if (typeof entry === "number") hasAny = true;
    }
  }
  if (!hasAny) return null;
  const comp =
    typeof raw.composite === "number" && Number.isFinite(raw.composite)
      ? Math.round(raw.composite * 10) / 10
      : compositeScore(scores);
  return {
    composite: comp,
    scores,
    notes,
    summary: raw.summary ?? null,
    refs: raw.refs ?? [],
  };
}

export function teardownBlockRefs(teardown: TeardownData, blockId: string): readonly string[] {
  const raw = teardown.data_blocks?.[blockId];
  return unwrapTeardownBlock(raw).refs;
}

export function teardownSeoPanel(teardown: TeardownData): SeoPanel | null {
  return unwrapTeardownBlock<SeoPanel>(teardown.data_blocks?.["seo-panel"] ?? null).data;
}

export function teardownProductPanel(teardown: TeardownData): ProductPanel | null {
  return unwrapTeardownBlock<ProductPanel>(teardown.data_blocks?.[PRODUCT_BLOCK_ID] ?? null).data;
}

/**
 * Normalizes a TeardownData payload (from website API or local SQLite/JSON storage)
 * so every downstream component can rely on consistent defaults and figure numbers.
 */
export function normalizeTeardownInput(input: TeardownData): TeardownData {
  const chapters = Array.isArray(input.chapters) ? input.chapters : [];
  const figures = Array.isArray(input.figures) ? input.figures : [];
  const series = figureSeries(chapters, figures);
  const normalizedFigures = figures.map((fig) => ({
    ...fig,
    figure_no: fig.figure_no || series.get(fig.id) || undefined,
  }));
  const host = input.host || iconHost(input.site) || input.site;
  return {
    ...input,
    host,
    language: input.language || "en",
    chapters,
    figures: normalizedFigures,
    evidence: Array.isArray(input.evidence) ? input.evidence : [],
    data_blocks: input.data_blocks ?? null,
  };
}

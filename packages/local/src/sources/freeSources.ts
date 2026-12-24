// Free public zero-key data sources: homepage, sitemap, RDAP, web archive, Hacker News and app stores.
// Paid data questions are answered by keyed providers through the routing layer instead.
import {
  APP_REVIEWS_QUESTION,
  appReviewsAnswer,
  type ArchiveReader,
  archiveReader,
  bannerAppUrl,
  type CanonicalParams,
  clip,
  type CollectedSourceItem,
  type DataFetcherPort,
  EXCERPT_TOTAL_MAX_CHARS,
  HACKER_NEWS_MAX,
  hackerNewsSearchUrl,
  hasHost,
  type NewEvidenceInput,
  type NormalizedSite,
  type OnDemandQueryResult,
  PAGE_HISTORY_QUESTION,
  type PageExcerpt,
  pageHistoryAnswer,
  pageKey,
  parseHackerNews,
  type PostRecord,
  PRICING_SEGMENTS,
  type ReviewedApp,
  type SiteVisit,
  sortSitePages,
  type StoreApp,
  trackedPageName,
  type TrackedPageName,
  trackPage,
} from "@quietwinners/core";
import type { ClusterCard } from "@quietwinners/renderer/report/types";

import {
  decodeHtmlEntities,
  extractHtmlTitle,
  extractStructuredPageText,
  extractVisibleText,
  normalizeText,
} from "../html/pageText.js";
import {
  extractFirstElementText,
  findClosingTagAsciiCI,
  indexOfOpenTagAsciiCI,
  parseTagAttributes,
} from "../html/scan.js";
import {
  safeFetch,
  SafeFetchError,
  type SafeFetchOptions,
  type SafeFetchResponse,
} from "../net/safeFetch.js";
import { appleReviews } from "./storeReviews.js";

const ALT_USER_AGENT = "QuietWinnersLocalCheck/0.1 (+https://quietwinners.com)";

interface HomepageSnapshot {
  ok: boolean;
  url: string;
  finalHost: string;
  status: number;
  headers: Headers;
  html: string;
  title: string | null;
  description: string | null;
  ogSiteName: string | null;
  canonicalUrl: string | null;
  jsonLd: Record<string, unknown>[];
  links: string[];
  error?: string;
}

/** A public source answered with an HTTP error. */
class HttpStatusError extends Error {
  constructor(readonly status: number) {
    super(`HTTP ${status}`);
    this.name = "HttpStatusError";
  }
}

function requireSuccess(res: SafeFetchResponse): SafeFetchResponse {
  if (res.status < 200 || res.status >= 300) throw new HttpStatusError(res.status);
  return res;
}

/** Why a public source gave no answer, for the agent: a failed lookup is not a finding that nothing exists. */
function lookupFailure(source: string, error: unknown): string {
  if (error instanceof HttpStatusError)
    return error.status === 429
      ? `${source} is limiting requests from this machine; try again in a few minutes.`
      : `${source} answered with an error (HTTP ${error.status}); try again later.`;
  if (error instanceof SafeFetchError && error.code === "TIMEOUT")
    return `${source} took too long to answer; try again later.`;
  if (error instanceof SafeFetchError && error.code === "BODY_TOO_LARGE")
    return `${source} sent a reply too large to read, so trying again will not help.`;
  if (error instanceof SafeFetchError) return `${source} could not be reached from this machine; try again later.`;
  return `${source} sent a reply that could not be read; try again later.`;
}

interface RdapBootstrap {
  services?: Array<[string[], string[]]>;
}

let rdapBootstrapCache: Map<string, string> | null = null;

export function extractAllMeta(html: string, nameOrProp: string): string[] {
  const target = nameOrProp.toLowerCase();
  const out: string[] = [];
  let pos = 0;
  while (pos < html.length) {
    const open = indexOfOpenTagAsciiCI(html, "meta", pos);
    if (open < 0) break;
    const gt = html.indexOf(">", open + 5);
    if (gt < 0) break;
    const attrs = parseTagAttributes(html.slice(open + 5, gt));
    const key = (attrs.get("name") ?? attrs.get("property") ?? "").trim().toLowerCase();
    if (key === target) {
      const content = attrs.get("content");
      if (content) {
        const cleaned = normalizeText(decodeHtmlEntities(content));
        if (cleaned) out.push(cleaned);
      }
    }
    pos = gt + 1;
  }
  return out;
}

export function extractMeta(html: string, nameOrProp: string): string | null {
  return extractAllMeta(html, nameOrProp)[0] ?? null;
}

export function extractCanonical(html: string): string | null {
  let pos = 0;
  while (pos < html.length) {
    const open = indexOfOpenTagAsciiCI(html, "link", pos);
    if (open < 0) break;
    const gt = html.indexOf(">", open + 5);
    if (gt < 0) break;
    const attrs = parseTagAttributes(html.slice(open + 5, gt));
    const rel = (attrs.get("rel") ?? "").trim().toLowerCase();
    if (rel && rel.split(/\s+/).includes("canonical")) {
      const href = attrs.get("href")?.trim();
      if (href) return href;
    }
    pos = gt + 1;
  }
  return null;
}

export function extractJsonLd(html: string): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  let pos = 0;
  while (pos < html.length) {
    const open = indexOfOpenTagAsciiCI(html, "script", pos);
    if (open < 0) break;
    const gt = html.indexOf(">", open + 7);
    if (gt < 0) break;
    if (gt > open + 1 && html.charCodeAt(gt - 1) === 47) {
      pos = gt + 1;
      continue;
    }
    const close = findClosingTagAsciiCI(html, "script", gt + 1);
    if (close < 0) {
      // Unclosed <script> consumes until EOF in linear time.
      break;
    }
    const closeGt = html.indexOf(">", close + 8);
    const nextPos = closeGt < 0 ? html.length : closeGt + 1;

    const attrs = parseTagAttributes(html.slice(open + 7, gt));
    const type = (attrs.get("type") ?? "").trim().toLowerCase().split(";")[0]?.trim();
    if (type === "application/ld+json") {
      try {
        const parsed = JSON.parse(html.slice(gt + 1, close).trim()) as unknown;
        if (Array.isArray(parsed)) {
          for (const item of parsed) {
            if (item && typeof item === "object" && !Array.isArray(item)) {
              out.push(item as Record<string, unknown>);
            }
          }
        } else if (parsed && typeof parsed === "object") {
          const obj = parsed as Record<string, unknown>;
          if (Array.isArray(obj["@graph"])) {
            for (const g of obj["@graph"]) {
              if (g && typeof g === "object" && !Array.isArray(g)) {
                out.push(g as Record<string, unknown>);
              }
            }
          }
          out.push(obj);
        }
      } catch {
        // Ignore malformed JSON-LD blocks on third-party websites.
      }
    }
    pos = nextPos;
  }
  return out;
}

export function extractHrefLinks(html: string, baseUrl: string): string[] {
  const seen = new Set<string>();
  let pos = 0;
  while (pos < html.length && seen.size < 400) {
    const open = indexOfOpenTagAsciiCI(html, "a", pos);
    if (open < 0) break;
    const gt = html.indexOf(">", open + 2);
    if (gt < 0) break;
    const attrs = parseTagAttributes(html.slice(open + 2, gt));
    const rawHref = attrs.get("href")?.trim();
    if (rawHref) {
      const hashIdx = rawHref.indexOf("#");
      const raw = (hashIdx >= 0 ? rawHref.slice(0, hashIdx) : rawHref).trim();
      const lowerRaw = raw.toLowerCase();
      if (
        raw &&
        !lowerRaw.startsWith("mailto:") &&
        !lowerRaw.startsWith("tel:") &&
        !lowerRaw.startsWith("javascript:")
      ) {
        try {
          const resolved = new URL(raw, baseUrl).href;
          seen.add(resolved);
        } catch {
          // Ignore malformed URLs.
        }
      }
    }
    pos = gt + 1;
  }
  return [...seen];
}

// Day, month, or year at the start of a sitemap's lastmod; anything else there is no date
const SITEMAP_DAY_RE = /^\d{4}(?:-\d{2}(?:-\d{2})?)?(?!\d)/;

function makeObservation(
  url: string | null,
  sourceName: string,
  steps: string[],
  asOf: string,
): NewEvidenceInput {
  return {
    kind: "observation",
    url,
    source: "local",
    line: {
      kind: "observation",
      url,
      source_name: sourceName,
      steps,
      observed_at: asOf,
      visibility: "public",
    },
  };
}

export interface LlmsTxtSummary {
  url: string;
  title: string | null;
  summary: string | null;
  links: string[];
}

const PAYMENT_PROCESSOR_SIGNATURES: ReadonlyArray<{ name: string; markers: readonly string[] }> = [
  {
    name: "Stripe",
    markers: ["js.stripe.com", "checkout.stripe.com", "buy.stripe.com", "billing.stripe.com"],
  },
  {
    name: "Paddle",
    markers: [
      "cdn.paddle.com",
      "paddle.js",
      "checkout.paddle.com",
      "buy.paddle.com",
      "paddle.initialize",
    ],
  },
  {
    name: "Lemon Squeezy",
    markers: ["lemonsqueezy.com", "assets.lemonsqueezy.com/lemon.js", "createlemonsqueezy"],
  },
  {
    name: "PayPal",
    markers: ["paypal.com/sdk/js", "paypalobjects.com"],
  },
  {
    name: "Braintree",
    markers: ["js.braintreegateway.com"],
  },
  {
    name: "Gumroad",
    markers: ["gumroad.com/js/gumroad.js", "gumroad.com/l/"],
  },
  {
    name: "Chargebee",
    markers: ["js.chargebee.com"],
  },
  {
    name: "Polar",
    markers: ["polar.sh/checkout", "api.polar.sh"],
  },
  {
    name: "FastSpring",
    markers: ["sbl.onfastspring.com"],
  },
];

/** Extracts lightweight payment-processor fingerprint hints from public page HTML. */
export function detectPaymentProcessors(html: string): string[] {
  const lower = html.toLowerCase();
  const matched: string[] = [];
  for (const sig of PAYMENT_PROCESSOR_SIGNATURES) {
    if (sig.markers.some((marker) => lower.includes(marker))) {
      matched.push(sig.name);
    }
  }
  return matched;
}

/** Parses a public /llms.txt document (linear scan, rejects HTML error pages). */
export function parseLlmsTxt(raw: string, url: string): LlmsTxtSummary | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const head = trimmed.slice(0, 256).toLowerCase();
  if (head.startsWith("<!doctype html") || head.startsWith("<html") || head.includes("<body")) {
    return null;
  }

  let title: string | null = null;
  let summary: string | null = null;
  const links: string[] = [];
  const seenLinks = new Set<string>();

  for (const rawLine of trimmed.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    if (!title && line.startsWith("# ")) {
      const candidate = normalizeText(line.slice(2));
      if (candidate) title = candidate;
      continue;
    }
    if (!summary && line.startsWith("> ")) {
      const candidate = normalizeText(line.slice(2));
      if (candidate) summary = candidate;
      continue;
    }
    // Extract markdown links: [label](https://...)
    let cursor = 0;
    while (cursor < line.length && links.length < 25) {
      const openParen = line.indexOf("](", cursor);
      if (openParen < 0) break;
      const closeParen = line.indexOf(")", openParen + 2);
      if (closeParen < 0) break;
      const href = line.slice(openParen + 2, closeParen).trim().split(/\s+/)[0] ?? "";
      if (href.startsWith("http://") || href.startsWith("https://")) {
        if (!seenLinks.has(href)) {
          seenLinks.add(href);
          links.push(href);
        }
      }
      cursor = closeParen + 1;
    }
  }

  if (!title && !summary && links.length === 0) {
    summary = normalizeText(clip(trimmed, 240)) || null;
  }

  return { url, title, summary, links };
}

export function detectStack(headers: Headers, html: string): Array<{ category: string; name: string }> {
  const found = new Map<string, { category: string; name: string }>();
  const add = (category: string, name: string) => {
    found.set(`${category}:${name}`, { category, name });
  };

  const server = (headers.get("server") ?? "").toLowerCase();
  const poweredBy = (headers.get("x-powered-by") ?? "").toLowerCase();
  const via = (headers.get("via") ?? "").toLowerCase();
  const generatorMeta = extractAllMeta(html, "generator").join(" ").toLowerCase();

  if (headers.get("cf-ray") || server.includes("cloudflare")) add("cdn", "Cloudflare");
  if (headers.get("x-vercel-id") || server.includes("vercel")) add("hosting", "Vercel");
  if (headers.get("x-nf-request-id") || server.includes("netlify")) add("hosting", "Netlify");
  if (headers.get("fly-request-id") || server.includes("fly")) add("hosting", "Fly.io");
  if (headers.get("x-amz-cf-id") || via.includes("cloudfront")) add("cdn", "CloudFront");
  if (headers.get("x-served-by")?.includes("cache-") || via.includes("varnish")) add("cdn", "Fastly");
  if (headers.get("x-shopify-stage") || html.includes("Shopify.theme") || html.includes("cdn.shopify.com")) {
    add("cms", "Shopify");
  }
  if (poweredBy.includes("next.js") || html.includes("__NEXT_DATA__") || html.includes("/_next/static/")) {
    add("framework", "Next.js");
  }
  if (html.includes("__NUXT__") || html.includes("/_nuxt/")) add("framework", "Nuxt");
  if (html.includes("data-sveltekit") || html.includes("__sveltekit")) add("framework", "SvelteKit");
  if (html.includes("astro-island") || generatorMeta.includes("astro")) add("framework", "Astro");
  if (html.includes("wp-content/") || generatorMeta.includes("wordpress")) add("cms", "WordPress");
  if (html.includes("w-webflow") || generatorMeta.includes("webflow")) add("cms", "Webflow");
  if (html.includes("framerusercontent.com") || generatorMeta.includes("framer")) {
    add("cms", "Framer");
  }
  if (html.includes("ghost-portal") || generatorMeta.includes("ghost")) add("cms", "Ghost");
  for (const processor of detectPaymentProcessors(html)) {
    add("payments", processor);
  }
  if (html.includes("googletagmanager.com/gtag") || html.includes("google-analytics.com")) {
    add("analytics", "Google Analytics");
  }
  if (html.includes("googletagmanager.com/gtm.js")) add("analytics", "Google Tag Manager");
  if (html.includes("plausible.io/js/")) add("analytics", "Plausible");
  if (html.includes("posthog.com") || html.includes("us.i.posthog.com")) add("analytics", "PostHog");
  if (html.includes("cdn.segment.com")) add("analytics", "Segment");
  if (html.includes("static.hotjar.com")) add("analytics", "Hotjar");
  if (html.includes("connect.facebook.net") && html.includes("fbevents.js")) {
    add("ads", "Meta Pixel");
  }
  if (html.includes("widget.intercom.io")) add("support", "Intercom");
  if (html.includes("client.crisp.chat")) add("support", "Crisp");
  if (html.includes("clerk.") || html.includes("clerk-js")) add("auth", "Clerk");
  if (html.includes("supabase.co")) add("backend", "Supabase");

  return [...found.values()];
}

const SOCIAL_PATTERNS: Array<{ platform: string; pattern: RegExp }> = [
  { platform: "x", pattern: /^https?:\/\/(?:www\.)?(?:x\.com|twitter\.com)\/([A-Za-z0-9_]{1,30})\/?$/i },
  { platform: "github", pattern: /^https?:\/\/(?:www\.)?github\.com\/([A-Za-z0-9_.-]+)\/?$/i },
  { platform: "linkedin", pattern: /^https?:\/\/(?:www\.)?linkedin\.com\/company\/([A-Za-z0-9_.-]+)\/?$/i },
  { platform: "youtube", pattern: /^https?:\/\/(?:www\.)?youtube\.com\/(?:@|channel\/|c\/)([A-Za-z0-9_.-]+)\/?$/i },
  { platform: "discord", pattern: /^https?:\/\/(?:www\.)?(?:discord\.gg|discord\.com\/invite)\/([A-Za-z0-9-]+)\/?$/i },
  { platform: "instagram", pattern: /^https?:\/\/(?:www\.)?instagram\.com\/([A-Za-z0-9_.]+)\/?$/i },
  { platform: "tiktok", pattern: /^https?:\/\/(?:www\.)?tiktok\.com\/@([A-Za-z0-9_.]+)\/?$/i },
  { platform: "bluesky", pattern: /^https?:\/\/bsky\.app\/profile\/([A-Za-z0-9_.-]+)\/?$/i },
];

const IGNORED_SOCIAL_HANDLES = new Set([
  "share",
  "intent",
  "home",
  "search",
  "explore",
  "login",
  "signup",
  "privacy",
  "terms",
]);

/** One account per platform. The homepage does not say how many followers they have, so no count is given. */
function extractSocialAccounts(
  links: readonly string[],
  jsonLd: readonly Record<string, unknown>[],
): Array<{ platform: string; url: string }> {
  const candidates = new Set<string>(links);
  for (const item of jsonLd) {
    const sameAs = item.sameAs;
    if (typeof sameAs === "string") candidates.add(sameAs);
    if (Array.isArray(sameAs)) {
      for (const entry of sameAs) {
        if (typeof entry === "string") candidates.add(entry);
      }
    }
  }

  const byPlatform = new Map<string, { platform: string; url: string }>();
  for (const rawUrl of candidates) {
    const clean = rawUrl.split("?")[0]!.split("#")[0]!;
    for (const { platform, pattern } of SOCIAL_PATTERNS) {
      const m = clean.match(pattern);
      if (!m?.[1]) continue;
      if (IGNORED_SOCIAL_HANDLES.has(m[1].toLowerCase())) continue;
      if (!byPlatform.has(platform)) {
        byPlatform.set(platform, { platform, url: clean });
      }
    }
  }
  return [...byPlatform.values()];
}

function extractAppStoreLinks(links: readonly string[]): {
  appleIds: string[];
  googlePlayIds: string[];
} {
  const apple = new Set<string>();
  const google = new Set<string>();
  for (const link of links) {
    let parsed: URL;
    try {
      parsed = new URL(link);
    } catch {
      continue;
    }
    const host = parsed.hostname.toLowerCase();
    if (host === "apps.apple.com") {
      const appleMatch = /\/id(\d+)/i.exec(parsed.pathname);
      if (appleMatch?.[1]) apple.add(appleMatch[1]);
    } else if (host === "play.google.com" && parsed.pathname.startsWith("/store/apps/details")) {
      const playId = parsed.searchParams.get("id")?.trim();
      if (playId && /^[A-Za-z0-9._]+$/.test(playId)) google.add(playId);
    }
  }
  return { appleIds: [...apple], googlePlayIds: [...google] };
}

/** The pricing page the homepage links to: a same-site link whose last path segment names it. */
export function findPricingLink(links: readonly string[], homeUrl: string): string | null {
  const bare = (host: string) => host.toLowerCase().replace(/^www\./, "");
  const home = new URL(homeUrl);
  for (const link of links) {
    let url: URL;
    try {
      url = new URL(link);
    } catch {
      continue;
    }
    const last = url.pathname.toLowerCase().split("/").filter(Boolean).at(-1) ?? "";
    if (bare(url.hostname) === bare(home.hostname) && PRICING_SEGMENTS.has(last))
      return `${url.origin}${url.pathname}`;
  }
  return null;
}

/** How long the archived copies of one site may take before the check stops with what it has. */
const PAGE_HISTORY_BUDGET_MS = 75_000;

function toClusterTemplate(urlStr: string): string | null {
  let u: URL;
  try {
    u = new URL(urlStr);
  } catch {
    return null;
  }
  const parts = u.pathname.split("/").filter(Boolean);
  if (parts.length === 0) return "/";
  if (parts.length === 1) return `/${parts[0]}`;
  return `/${parts[0]}/*`;
}

export function parseSitemapUrls(xml: string): {
  childSitemaps: string[];
  entries: Array<{ loc: string; lastmod: string }>;
} {
  const childSitemaps: string[] = [];
  const entries: Array<{ loc: string; lastmod: string }> = [];

  if (indexOfOpenTagAsciiCI(xml, "sitemapindex", 0) >= 0) {
    let pos = 0;
    while (pos < xml.length) {
      const open = indexOfOpenTagAsciiCI(xml, "sitemap", pos);
      if (open < 0) break;
      const gt = xml.indexOf(">", open + 8);
      if (gt < 0) break;
      if (gt > open + 1 && xml.charCodeAt(gt - 1) === 47) {
        pos = gt + 1;
        continue;
      }
      const close = findClosingTagAsciiCI(xml, "sitemap", gt + 1);
      if (close < 0) break;
      const closeGt = xml.indexOf(">", close + 9);
      const block = xml.slice(gt + 1, close);
      const loc = extractFirstElementText(block, "loc")?.trim();
      if (loc) childSitemaps.push(decodeHtmlEntities(loc));
      pos = closeGt < 0 ? xml.length : closeGt + 1;
    }
  }

  let pos = 0;
  while (pos < xml.length) {
    const open = indexOfOpenTagAsciiCI(xml, "url", pos);
    if (open < 0) break;
    const gt = xml.indexOf(">", open + 4);
    if (gt < 0) break;
    if (gt > open + 1 && xml.charCodeAt(gt - 1) === 47) {
      pos = gt + 1;
      continue;
    }
    const close = findClosingTagAsciiCI(xml, "url", gt + 1);
    if (close < 0) break;
    const closeGt = xml.indexOf(">", close + 5);
    const block = xml.slice(gt + 1, close);
    const loc = extractFirstElementText(block, "loc")?.trim();
    const lastmod = extractFirstElementText(block, "lastmod")?.trim() ?? "";
    if (loc) {
      entries.push({
        loc: decodeHtmlEntities(loc),
        lastmod: lastmod.slice(0, 10),
      });
    }
    pos = closeGt < 0 ? xml.length : closeGt + 1;
  }

  return { childSitemaps, entries };
}

export interface LocalDataFetcherOptions {
  fetchOptions?: SafeFetchOptions;
  /** Disable external public API lookups (RDAP/Wayback/HN/crt.sh/iTunes) in offline tests. */
  disableExternalApis?: boolean;
  /** Optional base URL override for target site fetches during local tests. */
  siteBaseUrl?: (host: string) => string;
  /** The wait before a request is tried again; tests pass one that returns at once. */
  sleep?: (ms: number) => Promise<void>;
}

export class LocalDataFetcher implements DataFetcherPort {
  private readonly fetchOptions: SafeFetchOptions;
  private readonly disableExternalApis: boolean;
  private readonly siteBaseUrl: (host: string) => string;
  private readonly sleep: ((ms: number) => Promise<void>) | undefined;

  constructor(options: LocalDataFetcherOptions = {}) {
    this.sleep = options.sleep;
    this.fetchOptions = options.fetchOptions ?? {};
    this.disableExternalApis = options.disableExternalApis ?? false;
    this.siteBaseUrl = options.siteBaseUrl ?? ((host) => `https://${host}`);
  }

  private async fetchHomepage(host: string, headers?: Record<string, string>): Promise<HomepageSnapshot> {
    const primary = `${this.siteBaseUrl(host).replace(/\/+$/, "")}/`;
    const candidates = primary.startsWith("https://")
      ? [primary, `http://${host}/`]
      : [primary];

    let lastError = "Unable to reach site";
    for (const candidate of candidates) {
      try {
        const res = await safeFetch(candidate, {
          timeoutMs: 10_000,
          maxBytes: 1.5 * 1024 * 1024,
          headers,
          ...this.fetchOptions,
        });
        const finalHost = new URL(res.url).hostname.toLowerCase().replace(/^www\./, "");
        const title = extractHtmlTitle(res.text) ?? null;
        const description =
          extractMeta(res.text, "description") ?? extractMeta(res.text, "og:description");
        const ogSiteName = extractMeta(res.text, "og:site_name");
        const canonicalUrl = extractCanonical(res.text);
        const jsonLd = extractJsonLd(res.text);
        // The app a site announces in its banner tag is its own, so it goes before the ones it links to
        const links = [bannerAppUrl(res.text) ?? [], extractHrefLinks(res.text, res.url)].flat();
        return {
          ok: res.status > 0 && res.status < 500,
          url: res.url,
          finalHost,
          status: res.status,
          headers: res.headers,
          html: res.text,
          title,
          description,
          ogSiteName,
          canonicalUrl,
          jsonLd,
          links,
        };
      } catch (error) {
        lastError = error instanceof Error ? error.message : String(error);
      }
    }

    return {
      ok: false,
      url: primary,
      finalHost: host,
      status: 0,
      headers: new Headers(),
      html: "",
      title: null,
      description: null,
      ogSiteName: null,
      canonicalUrl: null,
      jsonLd: [],
      links: [],
      error: lastError,
    };
  }

  async fetchLlmsTxt(host: string): Promise<LlmsTxtSummary | null> {
    const base = this.siteBaseUrl(host).replace(/\/+$/, "");
    const targetUrl = `${base}/llms.txt`;
    try {
      const res = await safeFetch(targetUrl, {
        timeoutMs: 5_000,
        maxBytes: 128 * 1024,
        headers: { accept: "text/plain, text/markdown;q=0.9, */*;q=0.1" },
        ...this.fetchOptions,
      });
      if (res.status < 200 || res.status >= 300) return null;
      return parseLlmsTxt(res.text, res.url);
    } catch {
      return null;
    }
  }

  /**
   * What every research card starts from: the text of the home, pricing and about pages, the site's own
   * links by purpose, and the names it goes by. Pages that do not answer are left out.
   */
  private async visitSite(site: NormalizedSite, home: HomepageSnapshot, asOf: string): Promise<SiteVisit> {
    // A site that redirects links to pages on the host it lands on.
    const hosts = [site.host, new URL(home.url).hostname].map((host) => host.toLowerCase().replace(/^www\./, ""));
    const pages = sortSitePages(home.links, (host) => hosts.some((own) => host === own || host.endsWith(`.${own}`)));
    const read = async (page: "pricing" | "about"): Promise<PageExcerpt | null> => {
      const url = pages[page]?.[0];
      if (!url) return null;
      try {
        const res = await safeFetch(url, {
          timeoutMs: 8_000,
          maxBytes: 2 * 1024 * 1024,
          headers: { accept: "text/html,application/xhtml+xml" },
          ...this.fetchOptions,
        });
        if (res.status >= 400) return null;
        const { text } = extractStructuredPageText(res.text, res.headers.get("content-type"));
        return text ? { page, url: res.url, text: clip(text, EXCERPT_TOTAL_MAX_CHARS) } : null;
      } catch {
        return null;
      }
    };
    const [pricing, about] = await Promise.all([read("pricing"), read("about")]);
    const organizations = home.jsonLd.filter((item) => /Organization|Corporation/.test(String(item["@type"])));
    const named = (key: string) =>
      organizations.flatMap((item) => (typeof item[key] === "string" ? [String(item[key])] : []));
    const homeText = extractStructuredPageText(home.html, home.headers.get("content-type")).text;
    return {
      as_of: asOf,
      brand: home.ogSiteName ?? named("name")[0] ?? null,
      search_as: named("name"),
      check_only: named("legalName"),
      pages,
      excerpts: [
        ...(homeText ? [{ page: "home", url: home.url, text: clip(homeText, EXCERPT_TOTAL_MAX_CHARS) }] : []),
        ...(pricing ? [pricing] : []),
        ...(about ? [about] : []),
      ],
    };
  }

  async precheck(site: NormalizedSite): Promise<{ verdict: "pass" | "unreachable" | "restricted" }> {
    const first = await this.fetchHomepage(site.host);
    if (first.ok) return { verdict: "pass" };
    const second = await this.fetchHomepage(site.host);
    if (second.ok) return { verdict: "pass" };
    return { verdict: "unreachable" };
  }

  async collectAuto(
    site: NormalizedSite,
    questions: readonly string[],
  ): Promise<{ items: CollectedSourceItem[]; admissionRejected?: string }> {
    const qSet = new Set(questions);
    const asOf = new Date().toISOString().slice(0, 10);
    const items: CollectedSourceItem[] = [];

    let home = await this.fetchHomepage(site.host);
    if (!home.ok) {
      home = await this.fetchHomepage(site.host);
    }

    if (qSet.has("admission.alive")) {
      if (!home.ok) {
        items.push({
          question: "admission.alive",
          status: "ok",
          value: "unreachable",
          statement: `${site.host} was unreachable on two consecutive checks (${home.error ?? "network failure"}).`,
          asOf,
        });
        return {
          items,
          admissionRejected: `${site.host} could not be reached on two consecutive checks.`,
        };
      }
      items.push({
        question: "admission.alive",
        status: "ok",
        value: "reachable",
        statement: `${site.host} responded with HTTP ${home.status} at ${home.url}.`,
        asOf,
        evidence: [
          makeObservation(
            home.url,
            "Homepage HTTP check",
            [`Fetched ${home.url} and received HTTP ${home.status}.`],
            asOf,
          ),
        ],
      });
    }

    if (qSet.has("admission.restricted")) {
      items.push({
        question: "admission.restricted",
        status: "ok",
        value: "in_scope",
        statement: `${site.host} is a publicly reachable website in scope for local teardown.`,
        asOf,
      });
    }

    if (qSet.has("admission.identity")) {
      const llms = home.ok ? await this.fetchLlmsTxt(site.host) : null;
      const parts = [
        `Canonical host: ${home.finalHost}`,
        home.ogSiteName ? `Brand: ${home.ogSiteName}` : null,
        home.title ? `Title: ${home.title}` : null,
        home.description ? `Summary: ${home.description}` : null,
        llms
          ? `llms.txt: ${llms.summary ?? llms.title ?? "present"} (${llms.links.length} links)`
          : null,
      ].filter(Boolean);
      const summary = parts.join(" | ") || `Public website at ${home.url}`;
      const evidence: NewEvidenceInput[] = [
        makeObservation(
          home.url,
          "Homepage metadata",
          [`Read <title>, meta description, and OpenGraph tags from ${home.url}.`],
          asOf,
        ),
      ];
      if (llms) {
        evidence.push(
          makeObservation(
            llms.url,
            "Public llms.txt",
            [
              `Fetched ${llms.url}${llms.title ? ` (heading: "${llms.title}")` : ""} with ${llms.links.length} documented link(s).`,
            ],
            asOf,
          ),
        );
      }
      items.push({
        question: "admission.identity",
        status: "ok",
        value: summary,
        statement: summary,
        asOf,
        evidence,
        ...(home.ok ? { visit: await this.visitSite(site, home, asOf) } : {}),
      });
    }

    if (qSet.has("admission.cloak")) {
      let cloaked: "not_cloaked" | "cloaked" = "not_cloaked";
      let note = "Homepage title and HTTP status matched across standard and minimal user-agents.";
      if (home.ok) {
        const alt = await this.fetchHomepage(site.host, { "user-agent": ALT_USER_AGENT });
        if (
          alt.ok &&
          home.title &&
          alt.title &&
          home.title.toLowerCase() !== alt.title.toLowerCase() &&
          Math.abs(home.html.length - alt.html.length) > Math.max(4000, home.html.length * 0.5)
        ) {
          cloaked = "cloaked";
          note = `Minimal client response title ("${alt.title}") differed substantially from default response ("${home.title}").`;
        }
      }
      items.push({
        question: "admission.cloak",
        status: "ok",
        value: cloaked,
        statement: note,
        asOf,
      });
    }

    // Run independent public collectors concurrently.
    const tasks: Array<Promise<CollectedSourceItem | CollectedSourceItem[] | null>> = [];

    if (qSet.has("stack.fingerprint")) {
      const stack = detectStack(home.headers, home.html);
      items.push({
        question: "stack.fingerprint",
        status: stack.length ? "ok" : "not_found",
        value: stack,
        statement: stack.length
          ? `Detected ${stack.length} web technologies from HTTP headers and HTML: ${stack.map((s) => s.name).join(", ")}.`
          : "No common front-end framework, CMS, CDN, or analytics fingerprints were detected in homepage HTML or headers.",
        asOf,
        evidence: stack.length
          ? [
              makeObservation(
                home.url,
                "HTTP headers and HTML inspection",
                [`Inspected response headers and HTML markup of ${home.url}.`],
                asOf,
              ),
            ]
          : undefined,
      });
    }

    if (qSet.has("social.company_accounts")) {
      const accounts = extractSocialAccounts(home.links, home.jsonLd);
      items.push({
        question: "social.company_accounts",
        status: accounts.length ? "ok" : "not_found",
        value: accounts,
        statement: accounts.length
          ? `Found ${accounts.length} official social link(s) on the homepage: ${accounts.map((a) => `${a.platform} (${a.url})`).join(", ")}.`
          : "No official social profile links were found in homepage links or JSON-LD sameAs metadata.",
        asOf,
        evidence: accounts.length
          ? [
              makeObservation(
                home.url,
                "Homepage links and JSON-LD",
                [`Extracted official social links from ${home.url}.`],
                asOf,
              ),
            ]
          : undefined,
      });
    }

    if (qSet.has("search.clusters")) {
      tasks.push(this.collectSitemapClusters(site, asOf));
    }

    if (qSet.has("timeline_data.registered")) {
      tasks.push(this.collectRdapRegistration(site, asOf));
    }

    if (qSet.has("timeline_data.first_seen")) {
      tasks.push(this.collectFirstSeen(site, asOf));
    }

    if (qSet.has("timeline_data.first_mentions")) {
      tasks.push(this.collectFirstMentions(site, asOf));
    }

    if (qSet.has(PAGE_HISTORY_QUESTION)) {
      tasks.push(this.collectPageChanges(site, home, asOf));
    }

    if (
      qSet.has("store.metrics") ||
      qSet.has("store.pricing") ||
      qSet.has("store.versions")
    ) {
      tasks.push(this.collectAppStores(home, qSet, asOf));
    }

    if (qSet.has(APP_REVIEWS_QUESTION)) {
      tasks.push(
        home.ok && home.status < 400
          ? this.collectAppReviews(home.links, asOf)
          : Promise.resolve({
              question: APP_REVIEWS_QUESTION,
              status: "failed" as const,
              error: "The site's homepage could not be read to find its app store links.",
            }),
      );
    }

    if (qSet.has("peers.similar")) {
      items.push({
        question: "peers.similar",
        status: "not_found",
        statement: "No automatic peer similarity index is bundled locally; host research can identify direct competitors.",
        asOf,
      });
    }

    const settled = await Promise.all(tasks);
    for (const entry of settled) {
      if (!entry) continue;
      if (Array.isArray(entry)) items.push(...entry);
      else items.push(entry);
    }

    return { items };
  }

  private async collectSitemapClusters(
    site: NormalizedSite,
    asOf: string,
  ): Promise<CollectedSourceItem> {
    const base = this.siteBaseUrl(site.host).replace(/\/+$/, "");
    const sitemapUrls = new Set<string>();

    // Check robots.txt for declared Sitemap URLs.
    try {
      const robots = await safeFetch(`${base}/robots.txt`, {
        timeoutMs: 6_000,
        maxBytes: 256 * 1024,
        ...this.fetchOptions,
      });
      if (robots.status >= 200 && robots.status < 300) {
        for (const line of robots.text.split(/\r?\n/)) {
          const m = line.match(/^\s*sitemap:\s*(\S+)/i);
          if (m?.[1]) sitemapUrls.add(m[1].trim());
        }
      }
    } catch {
      // Fall back to /sitemap.xml.
    }
    if (!sitemapUrls.size) {
      sitemapUrls.add(`${base}/sitemap.xml`);
    }

    // A site can name one sitemap under several addresses, and one page in several sitemaps
    const pages = new Map<string, { loc: string; lastmod: string }>();
    const visited = new Set<string>();
    const read = new Set<string>();
    const queue = [...sitemapUrls].slice(0, 3);
    let truncated = false;
    let firstSitemapUrl: string | null = null;

    while (queue.length && visited.size < 6 && pages.size < 5_000) {
      const target = queue.shift()!;
      if (visited.has(target) || read.has(pageKey(target))) continue;
      visited.add(target);
      try {
        const res = await safeFetch(target, {
          timeoutMs: 8_000,
          maxBytes: 2 * 1024 * 1024,
          ...this.fetchOptions,
        });
        if (res.status < 200 || res.status >= 300) continue;
        const isKnown = read.has(pageKey(res.url));
        read.add(pageKey(target)).add(pageKey(res.url));
        if (isKnown) continue;
        if (!firstSitemapUrl) firstSitemapUrl = res.url;
        const parsed = parseSitemapUrls(res.text);
        if (parsed.childSitemaps.length > 5) truncated = true;
        for (const child of parsed.childSitemaps.slice(0, 5)) {
          if (!visited.has(child)) queue.push(child);
        }
        for (const entry of parsed.entries) {
          const key = pageKey(entry.loc);
          if (!pages.has(key)) pages.set(key, entry);
          if (pages.size >= 5_000) {
            truncated = true;
            break;
          }
        }
      } catch {
        // Skip unreachable sitemap files.
      }
    }
    const allEntries = [...pages.values()];

    if (!allEntries.length) {
      return {
        question: "search.clusters",
        status: "not_found",
        statement: `No public XML sitemap entries were found for ${site.host}.`,
        asOf,
      };
    }

    const groups = new Map<
      string,
      { pages: number; sampleUrl: string; lastmodMin: string; lastmodMax: string }
    >();
    for (const entry of allEntries) {
      const pattern = toClusterTemplate(entry.loc);
      if (!pattern) continue;
      const lastmod = SITEMAP_DAY_RE.exec(entry.lastmod)?.[0] ?? "";
      const prev = groups.get(pattern);
      if (!prev) {
        groups.set(pattern, {
          pages: 1,
          sampleUrl: entry.loc,
          lastmodMin: lastmod,
          lastmodMax: lastmod,
        });
      } else {
        prev.pages += 1;
        if (lastmod) {
          if (!prev.lastmodMin || lastmod < prev.lastmodMin) prev.lastmodMin = lastmod;
          if (!prev.lastmodMax || lastmod > prev.lastmodMax) prev.lastmodMax = lastmod;
        }
      }
    }

    const sorted = [...groups.entries()]
      .sort((a, b) => b[1].pages - a[1].pages)
      .slice(0, 20);

    const value = sorted.map(([pattern, info]) => ({
      pattern,
      pages: info.pages,
      sample_url: info.sampleUrl,
    }));

    // The sitemap gives page counts and dates; what the pages rank for takes a search data source
    const clusterCards = sorted.map(
      ([template, info]): ClusterCard => ({
        template,
        pages: info.pages,
        pages_lower_bound: truncated,
        title_pattern: "",
        ranked_keywords: null,
        etv_keywords: null,
        etv: null,
        lastmod_min: info.lastmodMin,
        lastmod_max: info.lastmodMax,
        sample_similarity: null,
        noindex: null,
      }),
    );

    return {
      question: "search.clusters",
      status: "ok",
      value,
      statement: `Parsed ${allEntries.length}${truncated ? "+" : ""} sitemap URLs into ${sorted.length} path clusters (largest: ${sorted[0]![0]} with ${sorted[0]![1].pages} pages).`,
      asOf,
      evidence: [
        makeObservation(
          firstSitemapUrl ?? `${base}/sitemap.xml`,
          "Public XML sitemap",
          [`Fetched sitemap(s) from ${site.host} and grouped ${allEntries.length} URLs by path template.`],
          asOf,
        ),
      ],
      panel: { block: "cluster-panel", data: clusterCards },
    };
  }

  private async resolveRdapBase(tld: string): Promise<string | null> {
    if (!rdapBootstrapCache) {
      const res = await safeFetch("https://data.iana.org/rdap/dns.json", {
        timeoutMs: 6_000,
        maxBytes: 1024 * 1024,
        ...this.fetchOptions,
      });
      if (res.status < 200 || res.status >= 300) return null;
      const parsed = JSON.parse(res.text) as RdapBootstrap;
      const map = new Map<string, string>();
      for (const [tlds, urls] of parsed.services ?? []) {
        const endpoint = urls.find((u) => u.startsWith("https://")) ?? urls[0];
        if (!endpoint) continue;
        for (const entry of tlds) {
          map.set(entry.toLowerCase(), endpoint.replace(/\/+$/, ""));
        }
      }
      rdapBootstrapCache = map;
    }
    return rdapBootstrapCache.get(tld.toLowerCase()) ?? null;
  }

  private async collectRdapRegistration(
    site: NormalizedSite,
    asOf: string,
  ): Promise<CollectedSourceItem> {
    if (this.disableExternalApis) {
      return {
        question: "timeline_data.registered",
        status: "not_found",
        statement: "Public RDAP lookup skipped in offline test mode.",
        asOf,
      };
    }
    const domain = site.domain;
    const tld = domain.split(".").pop() ?? "";
    try {
      const base = await this.resolveRdapBase(tld);
      if (!base) {
        return {
          question: "timeline_data.registered",
          status: "not_found",
          statement: `No public IANA RDAP server is listed for .${tld}.`,
          asOf,
        };
      }
      const url = `${base}/domain/${encodeURIComponent(domain)}`;
      const res = await safeFetch(url, {
        timeoutMs: 8_000,
        maxBytes: 512 * 1024,
        ...this.fetchOptions,
      });
      if (res.status === 404) {
        return {
          question: "timeline_data.registered",
          status: "not_found",
          statement: `The public registry has no record of ${domain}.`,
          asOf,
        };
      }
      const data = JSON.parse(requireSuccess(res).text) as {
        events?: Array<{ eventAction?: string; eventDate?: string }>;
      };
      const regEvent = (data.events ?? []).find(
        (e) => e.eventAction?.toLowerCase() === "registration" && typeof e.eventDate === "string",
      );
      if (!regEvent?.eventDate) {
        return {
          question: "timeline_data.registered",
          status: "not_found",
          statement: `RDAP record for ${domain} did not include a registration date.`,
          asOf,
        };
      }
      const dateStr = regEvent.eventDate.slice(0, 10);
      return {
        question: "timeline_data.registered",
        status: "ok",
        value: dateStr,
        statement: `Domain ${domain} was registered on ${dateStr} according to its public RDAP registry record.`,
        asOf,
        evidence: [
          makeObservation(
            url,
            "Public RDAP registry",
            [`Queried public RDAP record for ${domain}; registration event date: ${dateStr}.`],
            asOf,
          ),
        ],
      };
    } catch (error) {
      return {
        question: "timeline_data.registered",
        status: "failed",
        error: lookupFailure("The public domain registry", error),
      };
    }
  }

  private async collectFirstSeen(
    site: NormalizedSite,
    asOf: string,
  ): Promise<CollectedSourceItem> {
    if (this.disableExternalApis) {
      return {
        question: "timeline_data.first_seen",
        status: "not_found",
        statement: "Public archive lookup skipped in offline test mode.",
        asOf,
      };
    }
    const cdxUrl = `https://web.archive.org/cdx/search/cdx?url=${encodeURIComponent(site.host)}&output=json&limit=1&fl=timestamp,original,statuscode&filter=statuscode:200`;
    let earliest: string | null = null;
    const steps: string[] = [];
    let evidenceUrl: string | null = null;
    const failures: string[] = [];

    try {
      const res = await safeFetch(cdxUrl, {
        timeoutMs: 8_000,
        maxBytes: 256 * 1024,
        ...this.fetchOptions,
      });
      const rows = JSON.parse(requireSuccess(res).text) as unknown;
      if (Array.isArray(rows) && rows.length >= 2 && Array.isArray(rows[1])) {
        const ts = String(rows[1][0] ?? "");
        if (/^\d{8}/.test(ts)) {
          const formatted = `${ts.slice(0, 4)}-${ts.slice(4, 6)}-${ts.slice(6, 8)}`;
          earliest = formatted;
          evidenceUrl = `https://web.archive.org/web/${ts}/${site.host}`;
          steps.push(`Wayback Machine earliest HTTP 200 capture: ${formatted}.`);
        }
      }
    } catch (error) {
      // The certificate log may still have a date.
      failures.push(lookupFailure("The public web archive", error));
    }

    try {
      const crtUrl = `https://crt.sh/?q=${encodeURIComponent(site.domain)}&output=json`;
      const res = await safeFetch(crtUrl, {
        timeoutMs: 8_000,
        maxBytes: 1024 * 1024,
        ...this.fetchOptions,
      });
      const certs = JSON.parse(requireSuccess(res).text) as Array<{ not_before?: string }>;
      if (Array.isArray(certs) && certs.length) {
        const dates = certs
          .map((c) => (typeof c.not_before === "string" ? c.not_before.slice(0, 10) : ""))
          .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
          .sort();
        if (dates[0]) {
          steps.push(`Earliest public TLS certificate (crt.sh): ${dates[0]}.`);
          if (!earliest || dates[0] < earliest) {
            earliest = dates[0];
            evidenceUrl = evidenceUrl ?? crtUrl;
          }
        }
      }
    } catch (error) {
      failures.push(lookupFailure("The public certificate log", error));
    }

    if (!earliest && failures.length) {
      return { question: "timeline_data.first_seen", status: "failed", error: failures.join(" ") };
    }
    if (!earliest) {
      return {
        question: "timeline_data.first_seen",
        status: "not_found",
        statement: `No earliest archive snapshot or TLS certificate date was found for ${site.host}.`,
        asOf,
      };
    }

    return {
      question: "timeline_data.first_seen",
      status: "ok",
      value: earliest,
      statement: `Earliest public archive or TLS certificate sighting for ${site.host} is ${earliest}.`,
      asOf,
      evidence: [makeObservation(evidenceUrl, "Public web archive and CT logs", steps, asOf)],
    };
  }

  private async collectFirstMentions(
    site: NormalizedSite,
    asOf: string,
  ): Promise<CollectedSourceItem> {
    if (this.disableExternalApis) {
      return {
        question: "timeline_data.first_mentions",
        status: "not_found",
        statement: "Public mention lookup skipped in offline test mode.",
        asOf,
      };
    }
    try {
      const res = await safeFetch(hackerNewsSearchUrl(site.domain, { limit: HACKER_NEWS_MAX }), {
        timeoutMs: 8_000,
        maxBytes: 8 * 1024 * 1024,
        ...this.fetchOptions,
      });
      const found = parseHackerNews(JSON.parse(requireSuccess(res).text));
      if (!found) throw new Error("not a search reply");
      // A search also brings in posts that only have similar words; a mention gives the address itself
      const mentions = found
        .filter(({ date, text, link }) => date && hasHost([text, link].filter(Boolean).join("\n"), site.domain))
        .map(({ date, url }) => ({ platform: "hacker_news" as const, date: String(date), url: String(url) }))
        .sort((a, b) => a.date.localeCompare(b.date))
        .slice(0, 5);

      if (!mentions.length) {
        return {
          question: "timeline_data.first_mentions",
          status: "not_found",
          statement: `No Hacker News post or comment that gives ${site.domain} was found.`,
          asOf,
        };
      }

      return {
        question: "timeline_data.first_mentions",
        status: "ok",
        value: mentions,
        statement: `Earliest Hacker News post or comment that gives ${site.domain}: ${mentions[0]!.date}.`,
        asOf,
        evidence: [
          makeObservation(
            mentions[0]!.url,
            "Hacker News public search",
            [`Searched Hacker News for ${site.domain}; the earliest post or comment that gives it is from ${mentions[0]!.date}.`],
            asOf,
          ),
        ],
      };
    } catch (error) {
      return {
        question: "timeline_data.first_mentions",
        status: "failed",
        error: lookupFailure("Hacker News search", error),
      };
    }
  }

  private async collectPageChanges(
    site: NormalizedSite,
    home: HomepageSnapshot,
    asOf: string,
  ): Promise<CollectedSourceItem> {
    const linked = home.ok ? findPricingLink(home.links, home.url) : null;
    return this.trackPages(site, asOf, [
      { name: "home", url: `https://${site.host}/` },
      linked
        ? { name: "pricing", url: linked }
        : { name: "pricing", url: `https://${site.host}/pricing`, guessed: true },
    ]);
  }

  /** One reader for all the pages of a call, so that together they keep to the archive's pace. */
  private pageReader(): ArchiveReader {
    const started = Date.now();
    return archiveReader(
      async (url) => {
        const res = await safeFetch(url, {
          timeoutMs: 20_000,
          maxBytes: 2 * 1024 * 1024,
          ...this.fetchOptions,
        });
        return { status: res.status, body: res.text };
      },
      {
        keepGoing: () => Date.now() - started < PAGE_HISTORY_BUDGET_MS,
        ...(this.sleep ? { sleep: this.sleep } : {}),
      },
    );
  }

  /** Compares archived copies of pages. A guessed address without copies is left out. */
  private async trackPages(
    site: NormalizedSite,
    asOf: string,
    wanted: ReadonlyArray<{ name: TrackedPageName; url: string; guessed?: boolean }>,
    read: ArchiveReader = this.pageReader(),
  ): Promise<CollectedSourceItem> {
    const question = PAGE_HISTORY_QUESTION;
    if (this.disableExternalApis) {
      return {
        question,
        status: "not_found",
        statement: "Archived page lookup skipped in offline test mode.",
        asOf,
      };
    }
    const results = await Promise.all(wanted.map(({ name, url }) => trackPage(name, url, read)));
    const answer = pageHistoryAnswer(
      site.host,
      results.filter(
        (page, i) => !wanted[i]!.guessed || ("captures" in page ? page.captures.length > 0 : !page.final),
      ),
      { observedOn: asOf },
    );
    if (answer.status === "unread") return { question, status: "failed", error: answer.statement, asOf };
    return {
      question,
      status: answer.status,
      value: answer.value,
      statement: answer.statement,
      asOf,
      // The day it was looked up. The day of the copy is in the text and in its address.
      evidence: answer.evidence.map(({ url, text }) =>
        makeObservation(url, "Public web archive", [text], asOf),
      ),
    };
  }

  /** The latest reviews of the app in each store linked from `links`. Only the App Store publishes them. */
  private async collectAppReviews(
    links: readonly string[],
    asOf: string,
  ): Promise<CollectedSourceItem> {
    const question = APP_REVIEWS_QUESTION;
    const { appleIds, googlePlayIds } = extractAppStoreLinks(links);
    if (!appleIds.length && !googlePlayIds.length) {
      return {
        question,
        status: "not_applicable",
        statement: "No App Store or Google Play links were found on the site homepage.",
        asOf,
      };
    }
    if (this.disableExternalApis) {
      return {
        question,
        status: "not_found",
        statement: "App store review lookup skipped in offline test mode.",
        asOf,
      };
    }
    const apps: ReviewedApp[] = [];
    if (appleIds[0]) {
      apps.push({
        store: "app_store",
        url: `https://apps.apple.com/us/app/id${appleIds[0]}`,
        reviews: await appleReviews(appleIds[0], this.fetchOptions, this.sleep),
      });
    }
    if (googlePlayIds[0]) {
      apps.push({
        store: "google_play",
        url: `https://play.google.com/store/apps/details?id=${googlePlayIds[0]}`,
        reviews: null,
        unread: "are not read by this server",
      });
    }
    const answer = appReviewsAnswer(apps, { observedOn: asOf });
    if (answer.status === "unread") return { question, status: "failed", error: answer.statement, asOf };
    return {
      question,
      status: answer.status,
      value: answer.value,
      statement: answer.statement,
      asOf,
      evidence: answer.evidence.map(({ url, source, text }) => makeObservation(url, source, [text], asOf)),
      records: answer.records,
    };
  }

  private async collectAppStores(
    home: HomepageSnapshot,
    qSet: Set<string>,
    asOf: string,
  ): Promise<CollectedSourceItem[]> {
    const out: CollectedSourceItem[] = [];
    const { appleIds, googlePlayIds } = extractAppStoreLinks(home.links);

    if (!appleIds.length && !googlePlayIds.length) {
      for (const q of ["store.metrics", "store.pricing", "store.versions"]) {
        if (qSet.has(q)) {
          out.push({
            question: q,
            status: "not_applicable",
            statement: "No App Store or Google Play links were found on the site homepage.",
            asOf,
          });
        }
      }
      return out;
    }

    const metrics: Array<{ store: "app_store" | "google_play"; rating: number; ratings: number; downloads: string }> = [];
    const pricing: Array<{ store: "app_store" | "google_play"; name: string; price: number; currency: string }> = [];
    const versions: Array<{ store: "app_store" | "google_play"; version: string; date: string }> = [];
    const evidence: NewEvidenceInput[] = [];
    // The names and ids that show a post is about this app
    const apps = new Map<string, StoreApp>([
      ...appleIds.map((id) => [id, { store: "app_store", id, name: "", seller: "" }] as const),
      ...googlePlayIds.map((id) => [id, { store: "google_play", id, name: "", seller: "" }] as const),
    ]);
    let failure: string | null = null;

    if (!this.disableExternalApis && appleIds.length) {
      const lookupUrl = `https://itunes.apple.com/lookup?id=${encodeURIComponent(appleIds.slice(0, 3).join(","))}`;
      try {
        const res = await safeFetch(lookupUrl, {
          timeoutMs: 8_000,
          maxBytes: 512 * 1024,
          ...this.fetchOptions,
        });
        const parsed = JSON.parse(requireSuccess(res).text) as {
          results?: Array<{
            trackId?: number;
            trackName?: string;
            sellerName?: string;
            averageUserRating?: number;
            userRatingCount?: number;
            price?: number;
            currency?: string;
            version?: string;
            currentVersionReleaseDate?: string;
            trackViewUrl?: string;
          }>;
        };
        for (const app of parsed.results ?? []) {
          const listed = apps.get(String(app.trackId ?? ""));
          if (listed) {
            listed.name = app.trackName ?? "";
            listed.seller = app.sellerName ?? "";
          }
          if (typeof app.averageUserRating === "number") {
            metrics.push({
              store: "app_store",
              rating: Math.round(app.averageUserRating * 100) / 100,
              ratings: Math.round(app.userRatingCount ?? 0),
              downloads: "not disclosed",
            });
          }
          if (typeof app.price === "number") {
            pricing.push({
              store: "app_store",
              name: app.trackName ?? "App Store listing",
              price: app.price,
              currency: app.currency ?? "USD",
            });
          }
          if (typeof app.version === "string" && typeof app.currentVersionReleaseDate === "string") {
            versions.push({
              store: "app_store",
              version: app.version,
              date: app.currentVersionReleaseDate.slice(0, 10),
            });
          }
          evidence.push(
            makeObservation(
              app.trackViewUrl ?? lookupUrl,
              "Apple App Store public lookup",
              [`Read public App Store metadata for ${app.trackName ?? appleIds[0]}.`],
              asOf,
            ),
          );
        }
      } catch (error) {
        failure = lookupFailure("The App Store", error);
      }
    }

    const add = (question: string, value: unknown[], found: () => string, missing: string) => {
      if (!qSet.has(question)) return;
      const listings = question === "store.metrics" ? { apps: [...apps.values()] } : {};
      if (!value.length && failure) {
        out.push({ question, status: "failed", error: failure, ...listings });
        return;
      }
      out.push({
        question,
        status: value.length ? "ok" : "not_found",
        value,
        statement: value.length ? found() : missing,
        asOf,
        evidence: evidence.length ? evidence : undefined,
        ...listings,
      });
    };
    add(
      "store.metrics",
      metrics,
      () => `Found public App Store rating ${metrics[0]!.rating} across ${metrics[0]!.ratings} ratings.`,
      "Linked mobile app listing(s) found, but public store ratings could not be retrieved locally.",
    );
    add(
      "store.pricing",
      pricing,
      () => `App Store base listing price: ${pricing[0]!.price} ${pricing[0]!.currency}.`,
      "Linked mobile app listing(s) found, but public store pricing could not be retrieved locally.",
    );
    add(
      "store.versions",
      versions,
      () => `Latest public App Store release: v${versions[0]!.version} (${versions[0]!.date}).`,
      "Linked mobile app listing(s) found, but public version history could not be retrieved locally.",
    );
    return out;
  }

  async queryOnDemand(
    site: NormalizedSite,
    question: string,
    items: ReadonlyArray<CanonicalParams>,
  ): Promise<OnDemandQueryResult[]> {
    if (question === PAGE_HISTORY_QUESTION || question === APP_REVIEWS_QUESTION) {
      const asOf = new Date().toISOString().slice(0, 10);
      const read = this.pageReader();
      return Promise.all(
        items.map(async (params): Promise<OnDemandQueryResult> => {
          const url = String(params.url ?? "");
          if (question === APP_REVIEWS_QUESTION) {
            const { appleIds, googlePlayIds } = extractAppStoreLinks([url]);
            if (!appleIds.length && !googlePlayIds.length)
              return {
                params,
                status: "rejected",
                errorCode: "INVALID_ARGUMENTS",
                summary: "Only the App Store or Google Play page of one app can be read for reviews.",
                records: [],
              };
          }
          const item =
            question === APP_REVIEWS_QUESTION
              ? await this.collectAppReviews([url], asOf)
              : await this.trackPages(site, asOf, [{ name: trackedPageName(url), url }], read);
          return {
            params,
            status: item.status === "failed" ? "failed" : item.status,
            errorCode: item.status === "failed" ? "SOURCE_UNAVAILABLE" : null,
            summary: item.statement ?? item.error ?? "",
            records: item.records ?? (item.value as unknown[] | undefined) ?? [],
            value: item.value,
            evidence: item.evidence,
          };
        }),
      );
    }

    if (question === "social.mentions") {
      return Promise.all(
        items.map(async (params) => {
          const query = (params.query ?? "").trim();
          const platform = typeof params.platform === "string" ? params.platform.toLowerCase() : "";
          if (params.url !== undefined) {
            return {
              params,
              status: "failed",
              errorCode: "SOURCE_UNAVAILABLE",
              summary: "The free public mention search covers Hacker News only and cannot open a post by its link.",
              records: [],
            };
          }
          if (!query) {
            return {
              params,
              status: "rejected",
              errorCode: "INVALID_ARGUMENTS",
              summary: "A query parameter is required for social.mentions.",
              records: [],
            };
          }
          // The free public source is Hacker News search; other platforms need a keyed provider.
          if (platform && platform !== "hacker_news") {
            return {
              params,
              status: "failed",
              errorCode: "SOURCE_UNAVAILABLE",
              summary: `The free public mention search covers Hacker News only; platform "${platform}" needs a provider key (or research it yourself).`,
              records: [],
            };
          }
          if (this.disableExternalApis) {
            return {
              params,
              status: "not_found",
              errorCode: null,
              summary: `Public Hacker News mention search skipped in offline test mode for "${query}".`,
              records: [],
            };
          }
          return this.queryPublicMentions(params, query);
        }),
      );
    }

    return items.map((params) => ({
      params,
      status: "failed",
      errorCode: "SOURCE_UNAVAILABLE",
      summary: `On-demand source "${question}" has no free public source; it needs a provider key (or research it yourself).`,
      records: [],
    }));
  }

  private async queryPublicMentions(
    params: CanonicalParams,
    keyword: string,
  ): Promise<OnDemandQueryResult> {
    let records: PostRecord[];

    try {
      const res = await safeFetch(hackerNewsSearchUrl(keyword, { since: params.since }), {
        timeoutMs: 8_000,
        maxBytes: 512 * 1024,
        ...this.fetchOptions,
      });
      const found = parseHackerNews(JSON.parse(requireSuccess(res).text));
      if (!found) throw new Error("not a search reply");
      records = found;
    } catch (error) {
      return {
        params,
        status: "failed",
        errorCode: "SOURCE_UNAVAILABLE",
        summary: lookupFailure("Hacker News search", error),
        records: [],
      };
    }

    if (!records.length) {
      return {
        params,
        status: "not_found",
        errorCode: null,
        summary: `No public Hacker News mentions found for "${keyword}".`,
        records: [],
      };
    }

    return {
      params,
      status: "ok",
      errorCode: null,
      summary: `Found ${records.length} public Hacker News mention(s) for "${keyword}".`,
      records: [...records],
    };
  }
}

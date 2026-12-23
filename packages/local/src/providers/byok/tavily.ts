// Optional user-supplied BYOK adapter for the official Tavily Search API.
// Official API docs: https://docs.tavily.com/ (captured 2026-12-11)
import {
  type DataSourceProvider,
  hasHost,
  type ProviderFetchOutcome,
  type ProviderFetchRequest,
  type ProviderQuestionResult,
} from "@quietwinners/core";

import {
  makeByokError,
  OFFICIAL_BYOK_BASE_URLS,
  OFFICIAL_BYOK_SUPPORTED_QUESTIONS,
  parseByokJsonObject,
  performByokHttpRequest,
  redactSecretText,
  validateByokBaseUrl,
  validatePublicHost,
  type ByokAdapterOptions,
  type ByokRequestContext,
} from "../httpHelpers.js";

const DEFAULT_BASE_URL = OFFICIAL_BYOK_BASE_URLS.tavily;
const SUPPORTED_QUESTIONS = OFFICIAL_BYOK_SUPPORTED_QUESTIONS.tavily;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function formatDateFromPublished(raw: unknown, fallback: string): string {
  if (typeof raw !== "string" || !raw.trim()) return fallback;
  const isoMatch = /^(\d{4}-\d{2}-\d{2})/.exec(raw.trim());
  if (isoMatch?.[1]) return isoMatch[1];
  const parsedMs = Date.parse(raw);
  if (Number.isFinite(parsedMs)) {
    return new Date(parsedMs).toISOString().slice(0, 10);
  }
  return fallback;
}

/** The sites each platform is searched on. */
const PLATFORM_SITES: Readonly<Record<string, readonly string[]>> = {
  reddit: ["reddit.com"],
  x: ["x.com", "twitter.com"],
  youtube: ["youtube.com"],
  tiktok: ["tiktok.com"],
  hacker_news: ["news.ycombinator.com"],
};

function buildQueryForQuestion(
  host: string,
  question: string,
  params?: Readonly<Record<string, string>>,
): string {
  const customQuery = params?.query?.trim();
  const platform = params?.platform?.trim().toLowerCase();
  if (question === "social.mentions") {
    const base = customQuery || `"${host}"`;
    const sites = PLATFORM_SITES[platform ?? ""]?.map((site) => `site:${site}`) ?? [];
    return [sites.length > 1 ? `(${sites.join(" OR ")})` : sites.join(""), base].filter(Boolean).join(" ");
  }
  if (question === "timeline_data.first_mentions") {
    return customQuery || `"${host}" launch OR "Show HN" OR "Product Hunt"`;
  }
  if (question === "peers.similar") {
    return customQuery || `"${host}" alternatives OR competitors`;
  }
  if (question === "reviews_data.ratings") {
    return customQuery || `"${host}" reviews rating`;
  }
  if (question === "founder.identity") {
    return customQuery || `"${host}" founder OR "built by" OR "made by"`;
  }
  return customQuery || host;
}

function detectPlatform(url: string, fallbackPlatform?: string): string {
  try {
    const hostname = new URL(url).hostname.toLowerCase();
    for (const [platform, sites] of Object.entries(PLATFORM_SITES)) {
      if (sites.some((site) => hostname === site || hostname.endsWith(`.${site}`))) return platform;
    }
  } catch {
    // Ignore malformed URLs.
  }
  return fallbackPlatform && fallbackPlatform in PLATFORM_SITES ? fallbackPlatform : "web";
}

export class TavilyProvider implements DataSourceProvider {
  readonly id = "tavily" as const;
  readonly tier = "byok" as const;
  readonly displayName = "Tavily";
  readonly keyEnvVar = "TAVILY_API_KEY";

  private readonly apiKey: string | null;
  private readonly enabled: boolean;
  private readonly baseUrl: string;
  private readonly baseUrlError: string | null;
  private readonly ctx: ByokRequestContext;

  constructor(options: ByokAdapterOptions = {}) {
    this.apiKey = options.apiKey?.trim() || null;
    this.enabled = options.enabled ?? true;
    const rawBaseUrl = options.baseUrl?.trim() ? options.baseUrl.trim() : DEFAULT_BASE_URL;
    const baseCheck = validateByokBaseUrl(this.id, rawBaseUrl, {
      allowLoopback: options.allowLoopbackBaseUrl === true,
    });
    this.baseUrl = baseCheck.ok ? baseCheck.url : DEFAULT_BASE_URL;
    this.baseUrlError = baseCheck.ok ? null : baseCheck.error;
    this.ctx = {
      providerId: this.id,
      displayName: this.displayName,
      envVarName: "TAVILY_API_KEY",
      keysFile: options.keysFile,
      apiKey: this.apiKey,
      fetchImpl: options.fetchImpl ?? fetch,
      timeoutMs: options.timeoutMs ?? 15_000,
      now: options.now ?? (() => new Date()),
    };
  }

  supportsQuestion(question: string): boolean {
    return SUPPORTED_QUESTIONS.has(question);
  }

  /** It searches for posts; it cannot read the thread behind a link. */
  takesParams(question: string, params: Readonly<Record<string, string>>): boolean {
    return question !== "social.mentions" || params.url === undefined;
  }

  isConfigured(): boolean {
    return this.enabled && Boolean(this.apiKey);
  }

  private async runQuery(
    query: string,
  ): Promise<
    | {
        ok: true;
        answer: string | null;
        results: Array<{
          title: string;
          url: string;
          content: string;
          score: number | null;
          publishedDate: string | null;
        }>;
      }
    | { ok: false; outcome: Extract<ProviderFetchOutcome, { status: "error" }> }
  > {
    const httpRes = await performByokHttpRequest(this.ctx, `${this.baseUrl}/search`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json",
        authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        query,
        search_depth: "basic",
        include_answer: false,
        max_results: 8,
      }),
    });
    if (!httpRes.ok) return httpRes;

    const parsed = parseByokJsonObject(this.id, this.displayName, httpRes.text);
    if (!parsed.ok) return parsed;

    if (typeof parsed.data.error === "string" && parsed.data.error.trim()) {
      return {
        ok: false,
        outcome: makeByokError(
          this.id,
          "UPSTREAM_ERROR",
          false,
          `${this.displayName}: ${redactSecretText(parsed.data.error.trim(), this.apiKey)}`,
        ),
      };
    }

    if (!Array.isArray(parsed.data.results)) {
      return {
        ok: false,
        outcome: makeByokError(
          this.id,
          "MALFORMED_RESPONSE",
          false,
          `${this.displayName} search response is missing the expected results array.`,
        ),
      };
    }

    const out: Array<{
      title: string;
      url: string;
      content: string;
      score: number | null;
      publishedDate: string | null;
    }> = [];

    for (const raw of parsed.data.results) {
      if (!isRecord(raw)) continue;
      if (typeof raw.url !== "string" || !raw.url.trim()) continue;
      const title = typeof raw.title === "string" ? raw.title.trim() : "";
      const content = typeof raw.content === "string" ? raw.content.trim() : "";
      const score = typeof raw.score === "number" && Number.isFinite(raw.score) ? raw.score : null;
      const publishedDate = typeof raw.published_date === "string" ? raw.published_date : null;
      out.push({ title, url: raw.url.trim(), content, score, publishedDate });
    }

    return {
      ok: true,
      answer: typeof parsed.data.answer === "string" ? parsed.data.answer : null,
      results: out,
    };
  }

  async fetch(request: ProviderFetchRequest): Promise<ProviderFetchOutcome> {
    if (!this.isConfigured()) {
      return {
        status: "unconfigured",
        providerId: this.id,
        tier: this.tier,
        reason: "Tavily BYOK adapter is not configured. Set TAVILY_API_KEY or add it to ~/.quietwinners/providers.json.",
      };
    }

    if (this.baseUrlError) {
      return makeByokError(this.id, "INVALID_ARGUMENTS", false, this.baseUrlError);
    }

    const domain = validatePublicHost(request.host);
    if (!domain) {
      return makeByokError(
        this.id,
        "INVALID_ARGUMENTS",
        false,
        `${this.displayName} requires a valid public website host.`,
      );
    }
    const snapshotDate = this.ctx.now().toISOString().slice(0, 10);
    const requestedPlatform = request.params?.platform?.trim().toLowerCase();
    const results: ProviderQuestionResult[] = [];

    for (const question of request.questions) {
      const query = buildQueryForQuestion(domain, question, request.params);
      const res = await this.runQuery(query);
      if (!res.ok) return res.outcome;

      // A search also brings in pages that only have similar words; a mention gives the address itself
      const found =
        question === "timeline_data.first_mentions"
          ? res.results.filter(({ title, content }) => hasHost(`${title}\n${content}`, domain))
          : res.results;
      if (found.length === 0) {
        results.push({
          question,
          status: "not_found",
          chargedCredits: 0,
          asOf: snapshotDate,
          summary: res.results.length
            ? `None of the search results for "${query}" gives ${domain}.`
            : `Tavily returned no search results for "${query}".`,
          records: [],
        });
        continue;
      }

      const pages = found.map((item) => ({
        title: item.title,
        url: item.url,
        content: item.content,
        date: formatDateFromPublished(item.publishedDate, snapshotDate),
        ...(item.score !== null ? { score: item.score } : {}),
        platform: detectPlatform(item.url, requestedPlatform),
      }));

      let records: Array<Record<string, unknown>> = pages;
      let value: unknown = pages;
      if (question === "social.mentions") {
        // Posts carry their words in `text`, whichever source found them; these are search excerpts
        records = pages.map(({ content, ...page }) => ({
          ...page,
          text: content || page.title,
          search_excerpt: true,
        }));
        value = records.map(({ platform, url, date, text }) => ({ platform, url, date, text }));
      }

      results.push({
        question,
        status: "ok",
        chargedCredits: 0,
        asOf: snapshotDate,
        value,
        summary: `Found ${records.length} web evidence result(s) for "${query}" (Tavily BYOK).`,
        records,
      });
    }

    return {
      status: "done",
      providerId: this.id,
      tier: this.tier,
      results,
      chargedCredits: 0,
    };
  }
}

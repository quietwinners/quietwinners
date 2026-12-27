// SSRF-safe source page fetcher for playbook verification with short-TTL caching,
// in-flight deduplication, bounded concurrency (>8 URLs), and slow-fetch `fetching` responses.
import {
  normalizeSourceFetchUrl,
  type FetchedSourcePage,
  type SourcePageFetchStatus,
  type SourcePagesFetchOutcome,
} from "@quietwinners/core";

import { detectUnreadableHtmlPage, extractStructuredPageText } from "../html/pageText.js";
import { safeFetch, SafeFetchError, type SafeFetchOptions } from "../net/safeFetch.js";

export type SourcePageFallbackFetcher = (
  url: string,
  directReason: SourcePageFetchStatus,
) => Promise<FetchedSourcePage | null>;

export interface LocalSourcePageFetcherOptions {
  fetchOptions?: SafeFetchOptions;
  /** Maximum time to wait synchronously before returning `{ status: "fetching" }`. Defaults to 8,000 ms. */
  waitBudgetMs?: number;
  /** Short-TTL cache duration for fetched URLs. Defaults to 15 minutes. */
  cacheTtlMs?: number;
  /** Maximum distinct URLs accepted per batch (supports >8 URLs). Defaults to 40. */
  maxUrls?: number;
  /** Maximum concurrent outbound fetches. Defaults to 6. */
  concurrency?: number;
  /** Maximum bytes read per page. Defaults to 2 MiB. */
  maxBytes?: number;
  /** Per-URL HTTP timeout in ms. Defaults to 12,000 ms. */
  timeoutMs?: number;
  /** Optional clock for deterministic TTL testing. */
  now?: () => Date;
  /** Optional fallback reader invoked only when direct fetch fails (off by default locally). */
  fallbackFetcher?: SourcePageFallbackFetcher;
}

interface CacheEntry {
  page: FetchedSourcePage;
  expiresAtMs: number;
}

const DEFAULT_WAIT_BUDGET_MS = 8_000;
const DEFAULT_CACHE_TTL_MS = 15 * 60 * 1000;
const FAILURE_CACHE_MAX_TTL_MS = 2 * 60 * 1000;
const DEFAULT_MAX_URLS = 40;
const DEFAULT_CONCURRENCY = 6;
const DEFAULT_MAX_BYTES = 2 * 1024 * 1024;
const DEFAULT_TIMEOUT_MS = 12_000;

const TEXT_CONTENT_TYPE_RE =
  /^(?:text\/|application\/(?:xhtml\+xml|xml|json|ld\+json|rss\+xml|atom\+xml))/i;
const BINARY_URL_EXT_RE = /\.(?:pdf|png|jpe?g|gif|webp|avif|svg|mp4|mov|mp3|wav|zip|tar|gz|docx?|xlsx?|pptx?)(?:\?|#|$)/i;

const FALLBACK_ELIGIBLE_STATUSES: ReadonlySet<SourcePageFetchStatus> = new Set([
  "blocked",
  "empty_shell",
  "timeout",
  "unreachable",
]);

export class LocalSourcePageFetcher {
  private readonly fetchOptions: SafeFetchOptions;
  private readonly waitBudgetMs: number;
  private readonly cacheTtlMs: number;
  private readonly maxUrls: number;
  private readonly concurrency: number;
  private readonly maxBytes: number;
  private readonly timeoutMs: number;
  private readonly nowFn: () => Date;
  private readonly fallbackFetcher?: SourcePageFallbackFetcher;
  private readonly cache = new Map<string, CacheEntry>();
  private readonly inFlight = new Map<string, Promise<FetchedSourcePage>>();
  private activeFetches = 0;
  private readonly waitQueue: Array<() => void> = [];

  constructor(options: LocalSourcePageFetcherOptions = {}) {
    this.fetchOptions = options.fetchOptions ?? {};
    this.waitBudgetMs = Math.max(0, options.waitBudgetMs ?? DEFAULT_WAIT_BUDGET_MS);
    this.cacheTtlMs = Math.max(0, options.cacheTtlMs ?? DEFAULT_CACHE_TTL_MS);
    this.maxUrls = Math.max(1, options.maxUrls ?? DEFAULT_MAX_URLS);
    this.concurrency = Math.max(1, options.concurrency ?? DEFAULT_CONCURRENCY);
    this.maxBytes = Math.max(64 * 1024, options.maxBytes ?? DEFAULT_MAX_BYTES);
    this.timeoutMs = Math.max(500, options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
    this.nowFn = options.now ?? (() => new Date());
    this.fallbackFetcher = options.fallbackFetcher;
  }

  private acquireSlot(): Promise<void> {
    if (this.activeFetches < this.concurrency) {
      this.activeFetches += 1;
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      this.waitQueue.push(() => {
        this.activeFetches += 1;
        resolve();
      });
    });
  }

  private releaseSlot(): void {
    this.activeFetches = Math.max(0, this.activeFetches - 1);
    const next = this.waitQueue.shift();
    if (next) next();
  }

  private getCached(normalizedUrl: string): FetchedSourcePage | null {
    const entry = this.cache.get(normalizedUrl);
    if (!entry) return null;
    if (this.nowFn().getTime() >= entry.expiresAtMs) {
      this.cache.delete(normalizedUrl);
      return null;
    }
    return entry.page;
  }

  private setCached(page: FetchedSourcePage): void {
    if (this.cacheTtlMs <= 0) return;
    const ttl =
      page.status === "ok"
        ? this.cacheTtlMs
        : Math.min(this.cacheTtlMs, FAILURE_CACHE_MAX_TTL_MS);
    this.cache.set(page.normalizedUrl, {
      page,
      expiresAtMs: this.nowFn().getTime() + ttl,
    });
    // Keep cache bounded in long-lived local MCP processes.
    if (this.cache.size > 256) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey !== undefined) this.cache.delete(oldestKey);
    }
  }

  private async fetchSingleDirect(rawUrl: string, normalizedUrl: string): Promise<FetchedSourcePage> {
    const fetchedAt = this.nowFn().toISOString();
    const makeResult = (
      status: SourcePageFetchStatus,
      detail: string | null,
      extra?: Partial<Pick<FetchedSourcePage, "finalUrl" | "title" | "text" | "unreadChars">>,
    ): FetchedSourcePage => ({
      url: rawUrl,
      normalizedUrl,
      finalUrl: extra?.finalUrl ?? null,
      status,
      title: extra?.title ?? null,
      text: extra?.text ?? null,
      ...(extra?.unreadChars === undefined ? {} : { unreadChars: extra.unreadChars }),
      detail,
      fetchedAt,
    });

    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      return makeResult("bad_url", "Invalid source URL syntax.");
    }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return makeResult("bad_url", `Unsupported URL protocol: ${parsed.protocol}`);
    }

    await this.acquireSlot();
    try {
      const res = await safeFetch(rawUrl, {
        timeoutMs: this.timeoutMs,
        maxBytes: this.maxBytes,
        ...this.fetchOptions,
      });

      const contentType = res.headers.get("content-type")?.trim() ?? null;
      const mimeOnly = contentType ? contentType.split(";")[0]!.trim().toLowerCase() : "";

      if (res.status === 401) {
        return makeResult("login_wall", "Source page returned HTTP 401 (login required).", {
          finalUrl: res.url,
        });
      }
      if (res.status === 403 || res.status === 429 || res.status === 451) {
        return makeResult("blocked", `Source page returned HTTP ${res.status}.`, {
          finalUrl: res.url,
        });
      }
      if (res.status < 200 || res.status >= 300) {
        return makeResult("unreachable", `Source page returned HTTP ${res.status}.`, {
          finalUrl: res.url,
        });
      }

      if (mimeOnly && !TEXT_CONTENT_TYPE_RE.test(mimeOnly)) {
        return makeResult(
          "not_text",
          `Source returned non-text content type (${mimeOnly}).`,
          { finalUrl: res.url },
        );
      }
      if (!mimeOnly && BINARY_URL_EXT_RE.test(res.url)) {
        return makeResult("not_text", "Source points to a non-HTML binary document.", {
          finalUrl: res.url,
        });
      }

      const extracted = extractStructuredPageText(res.text, contentType);
      if (extracted.isHtml) {
        const unreadable = detectUnreadableHtmlPage(res.text, extracted.text, res.url);
        if (unreadable) {
          return makeResult(unreadable.status, unreadable.detail, {
            finalUrl: res.url,
            title: extracted.title,
          });
        }
      }

      if (!extracted.text.trim()) {
        return makeResult("empty_shell", "Source page returned no readable text.", {
          finalUrl: res.url,
          title: extracted.title,
        });
      }

      return makeResult("ok", null, {
        finalUrl: res.url,
        title: extracted.title,
        text: extracted.text,
        ...(res.truncated ? { unreadChars: null } : {}),
      });
    } catch (error) {
      if (error instanceof SafeFetchError) {
        if (error.code === "INVALID_URL") {
          return makeResult("bad_url", error.message);
        }
        if (error.code === "BLOCKED_HOST") {
          if (error.reason === "literal_private_host") {
            return makeResult("bad_url", error.message);
          }
          return makeResult(
            "unreachable",
            `${error.message}. If a local proxy maps public domains to reserved IP addresses, enable public DNS (QUIETWINNERS_PUBLIC_DNS=1 or --public-dns).`,
          );
        }
        if (error.code === "TIMEOUT") {
          return makeResult("timeout", error.message);
        }
        if (
          error.code === "NETWORK_ERROR" &&
          (error.reason === "dns_lookup_failed" ||
            /ENOTFOUND|EAI_NONAME|DNS lookup failed/i.test(error.message))
        ) {
          return makeResult("dns_failed", error.message);
        }
        return makeResult("unreachable", error.message);
      }
      return makeResult("unreachable", error instanceof Error ? error.message : String(error));
    } finally {
      this.releaseSlot();
    }
  }

  private startOrReuseFetch(rawUrl: string, normalizedUrl: string): Promise<FetchedSourcePage> {
    const existing = this.inFlight.get(normalizedUrl);
    if (existing) return existing;

    const promise = (async () => {
      let result = await this.fetchSingleDirect(rawUrl, normalizedUrl);
      if (
        result.status !== "ok" &&
        this.fallbackFetcher &&
        FALLBACK_ELIGIBLE_STATUSES.has(result.status)
      ) {
        try {
          const fallback = await this.fallbackFetcher(rawUrl, result.status);
          if (fallback) {
            result = { ...fallback, url: rawUrl, normalizedUrl };
          }
        } catch {
          // Keep direct failure classification if optional fallback throws.
        }
      }
      this.setCached(result);
      return result;
    })();

    this.inFlight.set(normalizedUrl, promise);
    void promise.finally(() => {
      if (this.inFlight.get(normalizedUrl) === promise) {
        this.inFlight.delete(normalizedUrl);
      }
    });
    return promise;
  }

  /**
   * Fetches all distinct URLs (supporting >8 URLs), reusing short-TTL cached entries and in-flight
   * requests. When fetches exceed `waitBudgetMs`, returns `{ status: "fetching" }` while letting
   * the in-flight fetches finish for the next poll.
   */
  async fetchSourcePages(urls: readonly string[]): Promise<SourcePagesFetchOutcome> {
    const unique: Array<{ rawUrl: string; normalizedUrl: string }> = [];
    const seen = new Set<string>();
    for (const raw of urls) {
      const trimmed = raw.trim();
      if (!trimmed) continue;
      const normalizedUrl = normalizeSourceFetchUrl(trimmed);
      if (!normalizedUrl || seen.has(normalizedUrl)) continue;
      seen.add(normalizedUrl);
      unique.push({ rawUrl: trimmed, normalizedUrl });
      if (unique.length >= this.maxUrls) break;
    }

    if (unique.length === 0) {
      return { status: "ready", pages: new Map() };
    }

    const readyPages = new Map<string, FetchedSourcePage>();
    const pendingEntries: Array<{
      rawUrl: string;
      normalizedUrl: string;
      promise: Promise<FetchedSourcePage>;
    }> = [];

    for (const item of unique) {
      const cached = this.getCached(item.normalizedUrl);
      if (cached) {
        readyPages.set(item.normalizedUrl, cached);
        continue;
      }
      const promise = this.startOrReuseFetch(item.rawUrl, item.normalizedUrl);
      pendingEntries.push({ ...item, promise });
    }

    if (pendingEntries.length === 0) {
      return { status: "ready", pages: readyPages };
    }

    const settledFlags = new Map<string, FetchedSourcePage>();
    const tracked = pendingEntries.map((entry) =>
      entry.promise.then((page) => {
        settledFlags.set(entry.normalizedUrl, page);
      }),
    );

    const allDone = Promise.all(tracked).then(() => "done" as const);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timedOut = new Promise<"timeout">((resolve) => {
      timer = setTimeout(() => resolve("timeout"), this.waitBudgetMs);
      if (typeof timer.unref === "function") timer.unref();
    });

    const raceOutcome = await Promise.race([allDone, timedOut]);
    if (timer !== undefined) clearTimeout(timer);

    for (const [normUrl, page] of settledFlags) {
      readyPages.set(normUrl, page);
    }

    if (raceOutcome === "done" || readyPages.size === unique.length) {
      return { status: "ready", pages: readyPages };
    }

    const fetchedUrls: string[] = [];
    const pendingUrls: string[] = [];
    for (const item of unique) {
      if (readyPages.has(item.normalizedUrl)) fetchedUrls.push(item.rawUrl);
      else pendingUrls.push(item.rawUrl);
    }

    return {
      status: "fetching",
      retryAfterSeconds: Math.max(2, Math.min(10, Math.ceil(Math.max(this.waitBudgetMs, 2000) / 2000))),
      fetchedUrls,
      pendingUrls,
      totalUrls: unique.length,
    };
  }
}

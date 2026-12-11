// Optional user-supplied BYOK adapter for the official Firecrawl API v1 (JS-rendered page scraping).
// Official API docs: https://docs.firecrawl.dev/ (captured 2026-12-11)
import type {
  DataSourceProvider,
  ProviderFetchOutcome,
  ProviderFetchRequest,
  ProviderQuestionResult,
} from "@quietwinners/core";

import {
  makeByokError,
  parseByokJsonObject,
  performByokHttpRequest,
  redactSecretText,
  validatePublicHost,
  validatePublicUrl,
  type ByokAdapterOptions,
  type ByokRequestContext,
} from "../httpHelpers.js";

const DEFAULT_BASE_URL = "https://api.firecrawl.dev";

const SUPPORTED_QUESTIONS: ReadonlySet<string> = new Set([
  "admission.identity",
  "pricing.plans",
  "pricing.free_boundary",
  "pricing.visibility",
  "pricing.terms",
  "product.core_job",
  "product.first_mile",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function resolveTargetUrl(host: string, question: string, rawParamUrl?: string): string | null {
  if (rawParamUrl !== undefined) {
    return validatePublicUrl(rawParamUrl);
  }
  const cleanHost = validatePublicHost(host);
  if (!cleanHost) return null;
  if (question.startsWith("pricing.")) {
    return `https://${cleanHost}/pricing`;
  }
  return `https://${cleanHost}/`;
}

export class FirecrawlProvider implements DataSourceProvider {
  readonly id = "firecrawl" as const;
  readonly tier = "byok" as const;
  readonly displayName = "Firecrawl (BYOK)";

  private readonly apiKey: string | null;
  private readonly enabled: boolean;
  private readonly baseUrl: string;
  private readonly ctx: ByokRequestContext;

  constructor(options: ByokAdapterOptions = {}) {
    this.apiKey = options.apiKey?.trim() || null;
    this.enabled = options.enabled ?? true;
    this.baseUrl = (options.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, "");
    this.ctx = {
      providerId: this.id,
      displayName: this.displayName,
      envVarName: "FIRECRAWL_API_KEY",
      apiKey: this.apiKey,
      fetchImpl: options.fetchImpl ?? fetch,
      timeoutMs: options.timeoutMs ?? 25_000,
      now: options.now ?? (() => new Date()),
    };
  }

  supportsQuestion(question: string): boolean {
    return SUPPORTED_QUESTIONS.has(question);
  }

  isConfigured(): boolean {
    return this.enabled && Boolean(this.apiKey);
  }

  private async scrapeTargetUrl(
    targetUrl: string,
  ): Promise<
    | {
        ok: true;
        markdown: string;
        metadata: {
          title: string | null;
          description: string | null;
          language: string | null;
          sourceURL: string;
          statusCode: number | null;
        };
      }
    | { ok: false; outcome: Extract<ProviderFetchOutcome, { status: "error" }> }
  > {
    const httpRes = await performByokHttpRequest(this.ctx, `${this.baseUrl}/v1/scrape`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json",
        authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        url: targetUrl,
        formats: ["markdown"],
      }),
    });
    if (!httpRes.ok) return httpRes;

    const parsed = parseByokJsonObject(this.id, this.displayName, httpRes.text);
    if (!parsed.ok) return parsed;

    if (parsed.data.success === false) {
      const rawErrMsg =
        typeof parsed.data.error === "string" && parsed.data.error.trim()
          ? parsed.data.error.trim()
          : "Firecrawl scrape failed.";
      return {
        ok: false,
        outcome: makeByokError(
          this.id,
          "UPSTREAM_ERROR",
          false,
          `${this.displayName}: ${redactSecretText(rawErrMsg, this.apiKey)}`,
        ),
      };
    }

    if (parsed.data.success !== true || !isRecord(parsed.data.data)) {
      return {
        ok: false,
        outcome: makeByokError(
          this.id,
          "MALFORMED_RESPONSE",
          false,
          `${this.displayName} scrape response is missing expected success and data fields.`,
        ),
      };
    }

    const dataObj = parsed.data.data;
    if (typeof dataObj.markdown !== "string") {
      return {
        ok: false,
        outcome: makeByokError(
          this.id,
          "MALFORMED_RESPONSE",
          false,
          `${this.displayName} scrape response is missing the data.markdown string.`,
        ),
      };
    }

    const rawMeta = isRecord(dataObj.metadata) ? dataObj.metadata : {};
    return {
      ok: true,
      markdown: dataObj.markdown,
      metadata: {
        title: typeof rawMeta.title === "string" ? rawMeta.title : null,
        description: typeof rawMeta.description === "string" ? rawMeta.description : null,
        language: typeof rawMeta.language === "string" ? rawMeta.language : null,
        sourceURL:
          typeof rawMeta.sourceURL === "string" && rawMeta.sourceURL.trim()
            ? rawMeta.sourceURL.trim()
            : targetUrl,
        statusCode: typeof rawMeta.statusCode === "number" ? rawMeta.statusCode : null,
      },
    };
  }

  async fetch(request: ProviderFetchRequest): Promise<ProviderFetchOutcome> {
    if (!this.isConfigured()) {
      return {
        status: "unconfigured",
        providerId: this.id,
        tier: this.tier,
        reason: "Firecrawl BYOK adapter is not configured. Set FIRECRAWL_API_KEY or add it to ~/.quietwinners/providers.json.",
      };
    }

    const validatedHost = validatePublicHost(request.host);
    if (!validatedHost) {
      return makeByokError(
        this.id,
        "INVALID_ARGUMENTS",
        false,
        `${this.displayName} requires a valid public website host.`,
      );
    }

    const snapshotDate = this.ctx.now().toISOString().slice(0, 10);
    const results: ProviderQuestionResult[] = [];
    const scrapeCache = new Map<
      string,
      {
        markdown: string;
        metadata: {
          title: string | null;
          description: string | null;
          language: string | null;
          sourceURL: string;
          statusCode: number | null;
        };
      }
    >();

    for (const question of request.questions) {
      const targetUrl = resolveTargetUrl(validatedHost, question, request.params?.url);
      if (!targetUrl) {
        return makeByokError(
          this.id,
          "INVALID_ARGUMENTS",
          false,
          `${this.displayName} requires a valid public http or https URL.`,
        );
      }

      let scraped = scrapeCache.get(targetUrl);
      if (!scraped) {
        const res = await this.scrapeTargetUrl(targetUrl);
        if (!res.ok) return res.outcome;
        scraped = { markdown: res.markdown, metadata: res.metadata };
        scrapeCache.set(targetUrl, scraped);
      }

      const trimmedMarkdown = scraped.markdown.trim();
      if (!trimmedMarkdown) {
        results.push({
          question,
          status: "not_found",
          chargedCredits: 0,
          asOf: snapshotDate,
          summary: `Firecrawl scraped ${scraped.metadata.sourceURL} but extracted empty markdown content.`,
          records: [],
        });
        continue;
      }

      results.push({
        question,
        status: "ok",
        chargedCredits: 0,
        asOf: snapshotDate,
        value: {
          url: scraped.metadata.sourceURL,
          title: scraped.metadata.title,
          description: scraped.metadata.description,
          markdown: trimmedMarkdown,
          status_code: scraped.metadata.statusCode,
        },
        summary: `Scraped ${scraped.metadata.sourceURL}${scraped.metadata.title ? ` ("${scraped.metadata.title}")` : ""} into ${trimmedMarkdown.length} chars of markdown (Firecrawl BYOK).`,
        records: [
          {
            url: scraped.metadata.sourceURL,
            title: scraped.metadata.title,
            description: scraped.metadata.description,
            language: scraped.metadata.language,
            status_code: scraped.metadata.statusCode,
            markdown: trimmedMarkdown,
          },
        ],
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

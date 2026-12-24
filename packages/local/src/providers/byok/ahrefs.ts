// Optional user-supplied BYOK adapter for the official Ahrefs API v3.
// Official API docs: https://docs.ahrefs.com/ (captured 2026-12-11)
import type {
  DataSourceProvider,
  ProviderFetchOutcome,
  ProviderFetchRequest,
  ProviderQuestionResult,
} from "@quietwinners/core";

import {
  isBrandedKeyword,
  makeByokError,
  normalizeDomainParam,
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

const DEFAULT_BASE_URL = OFFICIAL_BYOK_BASE_URLS.ahrefs;
const SUPPORTED_QUESTIONS = OFFICIAL_BYOK_SUPPORTED_QUESTIONS.ahrefs;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export class AhrefsProvider implements DataSourceProvider {
  readonly id = "ahrefs" as const;
  readonly tier = "byok" as const;
  readonly displayName = "Ahrefs";
  readonly keyEnvVar = "AHREFS_API_KEY";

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
      envVarName: "AHREFS_API_KEY",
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

  isConfigured(): boolean {
    return this.enabled && Boolean(this.apiKey);
  }

  private async requestJson(
    path: string,
    query: Record<string, string>,
  ): Promise<
    { ok: true; data: Record<string, unknown> } | { ok: false; outcome: Extract<ProviderFetchOutcome, { status: "error" }> }
  > {
    const params = new URLSearchParams(query);
    const url = `${this.baseUrl}${path}?${params.toString()}`;
    const httpRes = await performByokHttpRequest(this.ctx, url, {
      method: "GET",
      headers: {
        accept: "application/json",
        authorization: `Bearer ${this.apiKey}`,
      },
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

    return parsed;
  }

  private async fetchSearchOverview(
    domain: string,
    snapshotDate: string,
  ): Promise<
    { ok: true; item: ProviderQuestionResult } | { ok: false; outcome: Extract<ProviderFetchOutcome, { status: "error" }> }
  > {
    const metricsRes = await this.requestJson("/v3/site-explorer/metrics", {
      target: domain,
      mode: "subdomains",
      date: snapshotDate,
    });
    if (!metricsRes.ok) return metricsRes;
    if (!isRecord(metricsRes.data.metrics)) {
      return {
        ok: false,
        outcome: makeByokError(
          this.id,
          "MALFORMED_RESPONSE",
          false,
          `${this.displayName} metrics response is missing the expected metrics object.`,
        ),
      };
    }

    const keywordsRes = await this.requestJson("/v3/site-explorer/organic-keywords", {
      target: domain,
      mode: "subdomains",
      date: snapshotDate,
      select: "keyword,position,volume,traffic,url",
      limit: "20",
    });
    if (!keywordsRes.ok) return keywordsRes;
    if (!Array.isArray(keywordsRes.data.organic_keywords)) {
      return {
        ok: false,
        outcome: makeByokError(
          this.id,
          "MALFORMED_RESPONSE",
          false,
          `${this.displayName} organic-keywords response is missing the expected organic_keywords array.`,
        ),
      };
    }

    const metrics = metricsRes.data.metrics;
    const orgTraffic = typeof metrics.org_traffic === "number" ? Math.round(metrics.org_traffic) : null;
    const orgKeywords = typeof metrics.org_keywords === "number" ? Math.round(metrics.org_keywords) : null;

    const value: Array<{ keyword: string; branded: boolean; position: number; url: string }> = [];
    const records: Array<Record<string, unknown>> = [];

    for (const row of keywordsRes.data.organic_keywords) {
      if (!isRecord(row)) continue;
      if (typeof row.keyword !== "string" || typeof row.position !== "number") continue;
      const url = typeof row.url === "string" && row.url.trim() ? row.url.trim() : `https://${domain}/`;
      value.push({
        keyword: row.keyword,
        branded: isBrandedKeyword(row.keyword, domain),
        position: Math.max(1, Math.round(row.position)),
        url,
      });
      records.push({
        keyword: row.keyword,
        position: Math.max(1, Math.round(row.position)),
        ...(typeof row.volume === "number" ? { volume: row.volume } : {}),
        ...(typeof row.traffic === "number" ? { traffic: row.traffic } : {}),
        url,
      });
    }

    if (value.length === 0 && orgKeywords === 0) {
      return {
        ok: true,
        item: {
          question: "search.overview",
          status: "not_found",
          chargedCredits: 0,
          asOf: snapshotDate,
          summary: `Ahrefs returned no organic keywords for ${domain}.`,
          records: [],
        },
      };
    }

    const summaryParts = [
      orgTraffic !== null ? `${orgTraffic.toLocaleString("en-US")} est. monthly organic visits` : null,
      orgKeywords !== null ? `${orgKeywords.toLocaleString("en-US")} organic keywords` : null,
      `${value.length} top keyword rows returned`,
    ].filter(Boolean);

    return {
      ok: true,
      item: {
        question: "search.overview",
        status: "ok",
        chargedCredits: 0,
        asOf: snapshotDate,
        value,
        summary: `${domain}: ${summaryParts.join(", ")} (Ahrefs BYOK).`,
        records,
      },
    };
  }

  private async fetchBacklinks(
    domain: string,
    snapshotDate: string,
  ): Promise<
    { ok: true; item: ProviderQuestionResult } | { ok: false; outcome: Extract<ProviderFetchOutcome, { status: "error" }> }
  > {
    const res = await this.requestJson("/v3/site-explorer/refdomains", {
      target: domain,
      select: "domain,domain_rating,links_to_target,traffic_domain",
      limit: "20",
      history: "live",
    });
    if (!res.ok) return res;
    if (!Array.isArray(res.data.refdomains)) {
      return {
        ok: false,
        outcome: makeByokError(
          this.id,
          "MALFORMED_RESPONSE",
          false,
          `${this.displayName} refdomains response is missing the expected refdomains array.`,
        ),
      };
    }

    const value: Array<{ source: string; url: string }> = [];
    const records: Array<Record<string, unknown>> = [];

    for (const row of res.data.refdomains) {
      if (!isRecord(row) || typeof row.domain !== "string" || !row.domain.trim()) continue;
      const source = normalizeDomainParam(row.domain);
      const url = `https://${source}/`;
      value.push({ source, url });
      records.push({
        domain: source,
        ...(typeof row.domain_rating === "number" ? { domain_rating: row.domain_rating } : {}),
        ...(typeof row.links_to_target === "number" ? { links_to_target: row.links_to_target } : {}),
        ...(typeof row.traffic_domain === "number" ? { traffic_domain: row.traffic_domain } : {}),
      });
    }

    if (!value.length) {
      return {
        ok: true,
        item: {
          question: "search.backlinks",
          status: "not_found",
          chargedCredits: 0,
          asOf: snapshotDate,
          summary: `Ahrefs returned no live referring domains for ${domain}.`,
          records: [],
        },
      };
    }

    return {
      ok: true,
      item: {
        question: "search.backlinks",
        status: "ok",
        chargedCredits: 0,
        asOf: snapshotDate,
        value,
        summary: `Found ${value.length} referring domain(s) for ${domain}, including ${value[0]!.source} (Ahrefs BYOK).`,
        records,
      },
    };
  }

  private async fetchRankings(
    domain: string,
    snapshotDate: string,
    params?: Readonly<Record<string, string>>,
  ): Promise<
    { ok: true; item: ProviderQuestionResult } | { ok: false; outcome: Extract<ProviderFetchOutcome, { status: "error" }> }
  > {
    const country = params?.country?.trim().toLowerCase() || "us";
    const language = params?.language?.trim().toLowerCase() || "en";
    const keywordFilter = params?.keyword?.trim().toLowerCase() || null;

    const res = await this.requestJson("/v3/site-explorer/organic-keywords", {
      target: domain,
      mode: "subdomains",
      date: snapshotDate,
      country,
      select: "keyword,position,volume,traffic,url",
      limit: "25",
    });
    if (!res.ok) return res;
    if (!Array.isArray(res.data.organic_keywords)) {
      return {
        ok: false,
        outcome: makeByokError(
          this.id,
          "MALFORMED_RESPONSE",
          false,
          `${this.displayName} organic-keywords response is missing the expected organic_keywords array.`,
        ),
      };
    }

    const value: Array<{
      keyword: string;
      country: string;
      language: string;
      position: number;
      url: string;
    }> = [];
    const records: Array<Record<string, unknown>> = [];

    for (const row of res.data.organic_keywords) {
      if (!isRecord(row) || typeof row.keyword !== "string" || typeof row.position !== "number") {
        continue;
      }
      if (keywordFilter && !row.keyword.toLowerCase().includes(keywordFilter)) {
        continue;
      }
      const url = typeof row.url === "string" && row.url.trim() ? row.url.trim() : `https://${domain}/`;
      value.push({
        keyword: row.keyword,
        country: country.toUpperCase(),
        language,
        position: Math.max(1, Math.round(row.position)),
        url,
      });
      records.push({
        keyword: row.keyword,
        country: country.toUpperCase(),
        language,
        position: Math.max(1, Math.round(row.position)),
        ...(typeof row.volume === "number" ? { volume: row.volume } : {}),
        url,
      });
    }

    if (!value.length) {
      return {
        ok: true,
        item: {
          question: "search.rankings",
          status: "not_found",
          chargedCredits: 0,
          asOf: snapshotDate,
          summary: keywordFilter
            ? `No Ahrefs organic ranking found matching "${keywordFilter}" for ${domain}.`
            : `No Ahrefs organic rankings returned for ${domain}.`,
          records: [],
        },
      };
    }

    return {
      ok: true,
      item: {
        question: "search.rankings",
        status: "ok",
        chargedCredits: 0,
        asOf: snapshotDate,
        value,
        summary: `Found ${value.length} organic keyword ranking(s) for ${domain} in ${country.toUpperCase()} (Ahrefs BYOK).`,
        records,
      },
    };
  }

  async fetch(request: ProviderFetchRequest): Promise<ProviderFetchOutcome> {
    if (!this.isConfigured()) {
      return {
        status: "unconfigured",
        providerId: this.id,
        tier: this.tier,
        reason: "Ahrefs BYOK adapter is not configured. Set AHREFS_API_KEY or add it to ~/.quietwinners/providers.json.",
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
    const results: ProviderQuestionResult[] = [];

    for (const question of request.questions) {
      if (question === "search.overview") {
        const res = await this.fetchSearchOverview(domain, snapshotDate);
        if (!res.ok) return res.outcome;
        results.push(res.item);
      } else if (question === "search.backlinks") {
        const res = await this.fetchBacklinks(domain, snapshotDate);
        if (!res.ok) return res.outcome;
        results.push(res.item);
      } else if (question === "search.rankings") {
        const res = await this.fetchRankings(domain, snapshotDate, request.params);
        if (!res.ok) return res.outcome;
        results.push(res.item);
      } else {
        results.push({
          question,
          status: "not_applicable",
          chargedCredits: 0,
          summary: `${this.displayName} does not support research item "${question}".`,
        });
      }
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

// Optional user-supplied BYOK adapter for the official Similarweb API.
// Official API docs: https://docs.similarweb.com/ (captured 2026-12-11)
import type {
  DataSourceProvider,
  ProviderFetchOutcome,
  ProviderFetchRequest,
  ProviderQuestionResult,
} from "@quietwinners/core";

import {
  makeByokError,
  OFFICIAL_BYOK_BASE_URLS,
  OFFICIAL_BYOK_SUPPORTED_QUESTIONS,
  parseByokJsonObject,
  performByokHttpRequest,
  recentCompletedMonthRange,
  redactSecretText,
  validateByokBaseUrl,
  validatePublicHost,
  type ByokAdapterOptions,
  type ByokRequestContext,
} from "../httpHelpers.js";

const DEFAULT_BASE_URL = OFFICIAL_BYOK_BASE_URLS.similarweb;
const SUPPORTED_QUESTIONS = OFFICIAL_BYOK_SUPPORTED_QUESTIONS.similarweb;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asIsoDate(raw: unknown, fallback: string): string {
  if (typeof raw === "string" && /^\d{4}-\d{2}-\d{2}/.test(raw)) {
    return raw.slice(0, 10);
  }
  return fallback;
}

export class SimilarwebProvider implements DataSourceProvider {
  readonly id = "similarweb" as const;
  readonly tier = "byok" as const;
  readonly displayName = "Similarweb";
  readonly keyEnvVar = "SIMILARWEB_API_KEY";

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
      envVarName: "SIMILARWEB_API_KEY",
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

  private async requestEndpoint(
    path: string,
    query: Record<string, string>,
  ): Promise<
    { ok: true; data: Record<string, unknown> } | { ok: false; outcome: Extract<ProviderFetchOutcome, { status: "error" }> }
  > {
    const params = new URLSearchParams({
      ...query,
      api_key: this.apiKey!,
    });
    const url = `${this.baseUrl}${path}?${params.toString()}`;
    const httpRes = await performByokHttpRequest(this.ctx, url, {
      method: "GET",
      headers: { accept: "application/json" },
    });
    if (!httpRes.ok) return httpRes;

    const parsed = parseByokJsonObject(this.id, this.displayName, httpRes.text);
    if (!parsed.ok) return parsed;

    const meta = isRecord(parsed.data.meta) ? parsed.data.meta : null;
    if (meta && typeof meta.status === "string" && meta.status.toLowerCase() === "error") {
      const rawMsg =
        typeof meta.error_message === "string" && meta.error_message.trim()
          ? meta.error_message.trim()
          : "Similarweb API returned an error status.";
      return {
        ok: false,
        outcome: makeByokError(
          this.id,
          "UPSTREAM_ERROR",
          false,
          `${this.displayName}: ${redactSecretText(rawMsg, this.apiKey)}`,
        ),
      };
    }

    return parsed;
  }

  private async fetchVisits(
    domain: string,
    question: "traffic.visits" | "traffic.rivals",
    country: string,
    range: { startMonth: string; endMonth: string; snapshotDate: string },
  ): Promise<
    { ok: true; item: ProviderQuestionResult } | { ok: false; outcome: Extract<ProviderFetchOutcome, { status: "error" }> }
  > {
    const res = await this.requestEndpoint(
      `/v1/website/${encodeURIComponent(domain)}/total-traffic-and-engagement/visits`,
      {
        start_date: range.startMonth,
        end_date: range.endMonth,
        country,
        granularity: "monthly",
        main_domain_only: "false",
        format: "json",
      },
    );
    if (!res.ok) return res;

    if (!Array.isArray(res.data.visits)) {
      return {
        ok: false,
        outcome: makeByokError(
          this.id,
          "MALFORMED_RESPONSE",
          false,
          `${this.displayName} visits response is missing the expected visits array.`,
        ),
      };
    }

    const meta = isRecord(res.data.meta) ? res.data.meta : null;
    const asOf = asIsoDate(meta?.last_updated, range.snapshotDate);
    const records: Array<{ month: string; visits: number }> = [];
    for (const entry of res.data.visits) {
      if (!isRecord(entry)) continue;
      if (typeof entry.date === "string" && typeof entry.visits === "number" && Number.isFinite(entry.visits)) {
        records.push({
          month: entry.date.slice(0, 7),
          visits: Math.round(entry.visits),
        });
      }
    }

    if (!records.length) {
      return {
        ok: true,
        item: {
          question,
          status: "not_found",
          chargedCredits: 0,
          asOf,
          summary: `Similarweb returned no monthly visit records for ${domain}.`,
          records: [],
        },
      };
    }

    const latest = records[records.length - 1]!;
    return {
      ok: true,
      item: {
        question,
        status: "ok",
        chargedCredits: 0,
        asOf,
        value: {
          low: latest.visits,
          high: null,
          unit: "visits_per_month",
          qualifier: "about",
          as_of: latest.month,
        },
        summary: `About ${latest.visits.toLocaleString("en-US")} monthly visits for ${domain} in ${latest.month} (Similarweb BYOK).`,
        records,
      },
    };
  }

  private async fetchChannels(
    domain: string,
    country: string,
    range: { startMonth: string; endMonth: string; snapshotDate: string },
  ): Promise<
    { ok: true; item: ProviderQuestionResult } | { ok: false; outcome: Extract<ProviderFetchOutcome, { status: "error" }> }
  > {
    const res = await this.requestEndpoint(
      `/v1/website/${encodeURIComponent(domain)}/traffic-sources/overview-share`,
      {
        start_date: range.endMonth,
        end_date: range.endMonth,
        country,
        granularity: "monthly",
        main_domain_only: "false",
        format: "json",
      },
    );
    if (!res.ok) return res;

    if (!Array.isArray(res.data.overview)) {
      return {
        ok: false,
        outcome: makeByokError(
          this.id,
          "MALFORMED_RESPONSE",
          false,
          `${this.displayName} traffic sources response is missing the expected overview array.`,
        ),
      };
    }

    const meta = isRecord(res.data.meta) ? res.data.meta : null;
    const asOf = asIsoDate(meta?.last_updated, range.snapshotDate);
    const channels: Array<{ channel: string; share: number }> = [];
    const records: Array<Record<string, unknown>> = [];

    for (const entry of res.data.overview) {
      if (!isRecord(entry)) continue;
      if (typeof entry.source_type === "string" && typeof entry.share === "number" && Number.isFinite(entry.share)) {
        const share = Math.round(entry.share * 10000) / 10000;
        channels.push({ channel: entry.source_type, share });
        records.push({
          source_type: entry.source_type,
          share,
          ...(typeof entry.visits === "number" ? { visits: Math.round(entry.visits) } : {}),
        });
      }
    }

    if (!channels.length) {
      return {
        ok: true,
        item: {
          question: "traffic.channels",
          status: "not_found",
          chargedCredits: 0,
          asOf,
          summary: `Similarweb returned no traffic channel share records for ${domain}.`,
          records: [],
        },
      };
    }

    const sorted = [...channels].sort((a, b) => b.share - a.share);
    const top = sorted[0]!;
    return {
      ok: true,
      item: {
        question: "traffic.channels",
        status: "ok",
        chargedCredits: 0,
        asOf,
        value: sorted,
        summary: `Top channel for ${domain}: ${top.channel} (${(top.share * 100).toFixed(1)}%) across ${sorted.length} channels (Similarweb BYOK).`,
        records,
      },
    };
  }

  private async fetchGeo(
    domain: string,
    range: { startMonth: string; endMonth: string; snapshotDate: string },
  ): Promise<
    { ok: true; item: ProviderQuestionResult } | { ok: false; outcome: Extract<ProviderFetchOutcome, { status: "error" }> }
  > {
    const res = await this.requestEndpoint(
      `/v4/website/${encodeURIComponent(domain)}/geo/traffic-by-country`,
      {
        start_date: range.startMonth,
        end_date: range.endMonth,
        main_domain_only: "false",
        format: "json",
      },
    );
    if (!res.ok) return res;

    if (!Array.isArray(res.data.records)) {
      return {
        ok: false,
        outcome: makeByokError(
          this.id,
          "MALFORMED_RESPONSE",
          false,
          `${this.displayName} geography response is missing the expected records array.`,
        ),
      };
    }

    const meta = isRecord(res.data.meta) ? res.data.meta : null;
    const asOf = asIsoDate(meta?.last_updated, range.snapshotDate);
    const items: Array<{ kind: "country"; name: string; share: number }> = [];
    const records: Array<Record<string, unknown>> = [];

    for (const entry of res.data.records) {
      if (!isRecord(entry)) continue;
      const rawShare = typeof entry.traffic_share === "number" ? entry.traffic_share : entry.share;
      const name =
        typeof entry.country_name === "string" && entry.country_name.trim()
          ? entry.country_name.trim()
          : typeof entry.country_code === "string"
            ? entry.country_code.toUpperCase()
            : null;
      if (name && typeof rawShare === "number" && Number.isFinite(rawShare)) {
        const share = Math.round(rawShare * 10000) / 10000;
        items.push({ kind: "country", name, share });
        records.push({
          country_code: typeof entry.country_code === "string" ? entry.country_code : null,
          country_name: name,
          share,
          ...(typeof entry.visits === "number" ? { visits: Math.round(entry.visits) } : {}),
        });
      }
    }

    if (!items.length) {
      return {
        ok: true,
        item: {
          question: "traffic.geo_device",
          status: "not_found",
          chargedCredits: 0,
          asOf,
          summary: `Similarweb returned no country traffic records for ${domain}.`,
          records: [],
        },
      };
    }

    const sorted = [...items].sort((a, b) => b.share - a.share).slice(0, 10);
    const top = sorted[0]!;
    return {
      ok: true,
      item: {
        question: "traffic.geo_device",
        status: "ok",
        chargedCredits: 0,
        asOf,
        value: sorted,
        summary: `Top country for ${domain}: ${top.name} (${(top.share * 100).toFixed(1)}%) across ${sorted.length} countries (Similarweb BYOK).`,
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
        reason: "Similarweb BYOK adapter is not configured. Set SIMILARWEB_API_KEY or add it to ~/.quietwinners/providers.json.",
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
    const country = request.params?.country?.trim().toLowerCase() || "world";
    const range = recentCompletedMonthRange(this.ctx.now());
    const results: ProviderQuestionResult[] = [];

    for (const question of request.questions) {
      if (question === "traffic.visits") {
        const res = await this.fetchVisits(domain, "traffic.visits", country, range);
        if (!res.ok) return res.outcome;
        results.push(res.item);
      } else if (question === "traffic.rivals") {
        const rawRival = request.params?.rival_site;
        const rivalDomain = rawRival !== undefined ? validatePublicHost(rawRival) : domain;
        if (!rivalDomain) {
          return makeByokError(
            this.id,
            "INVALID_ARGUMENTS",
            false,
            `${this.displayName} requires a valid public website host in params.rival_site.`,
          );
        }
        const res = await this.fetchVisits(rivalDomain, "traffic.rivals", country, range);
        if (!res.ok) return res.outcome;
        results.push(res.item);
      } else if (question === "traffic.channels") {
        const res = await this.fetchChannels(domain, country, range);
        if (!res.ok) return res.outcome;
        results.push(res.item);
      } else if (question === "traffic.geo_device") {
        const res = await this.fetchGeo(domain, range);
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

// Optional user-supplied BYOK adapter for the official Semrush Analytics API.
// Official API docs: https://developer.semrush.com/ (captured 2026-12-11)
import type {
  DataSourceProvider,
  ProviderFetchOutcome,
  ProviderFetchRequest,
  ProviderQuestionResult,
} from "@quietwinners/core";

import {
  isBrandedKeyword,
  makeByokError,
  OFFICIAL_BYOK_BASE_URLS,
  OFFICIAL_BYOK_SUPPORTED_QUESTIONS,
  performByokHttpRequest,
  redactSecretText,
  validateByokBaseUrl,
  validatePublicHost,
  type ByokAdapterOptions,
  type ByokRequestContext,
} from "../httpHelpers.js";

const DEFAULT_BASE_URL = OFFICIAL_BYOK_BASE_URLS.semrush;
const SUPPORTED_QUESTIONS = OFFICIAL_BYOK_SUPPORTED_QUESTIONS.semrush;

function parseSemicolonCsv(raw: string): { headers: string[]; rows: Array<Record<string, string>> } | null {
  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length === 0) return null;
  const headerLine = lines[0]!;
  if (!headerLine.includes(";")) return null;
  const headers = headerLine.split(";").map((h) => h.trim());
  if (headers.length < 2 || headers.some((h) => h.length === 0)) return null;

  const rows: Array<Record<string, string>> = [];
  for (let i = 1; i < lines.length; i += 1) {
    const cols = lines[i]!.split(";");
    if (cols.length < headers.length) return null;
    const record: Record<string, string> = {};
    for (let c = 0; c < headers.length; c += 1) {
      record[headers[c]!] = (cols[c] ?? "").trim();
    }
    rows.push(record);
  }
  return { headers, rows };
}

function pickCol(row: Record<string, string>, candidates: readonly string[]): string | undefined {
  for (const key of candidates) {
    if (row[key] !== undefined && row[key] !== "") return row[key];
  }
  const lowerMap = new Map(Object.entries(row).map(([k, v]) => [k.toLowerCase(), v]));
  for (const key of candidates) {
    const found = lowerMap.get(key.toLowerCase());
    if (found !== undefined && found !== "") return found;
  }
  return undefined;
}

export class SemrushProvider implements DataSourceProvider {
  readonly id = "semrush" as const;
  readonly tier = "byok" as const;
  readonly displayName = "Semrush";
  readonly keyEnvVar = "SEMRUSH_API_KEY";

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
      envVarName: "SEMRUSH_API_KEY",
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

  private async requestCsv(
    query: Record<string, string>,
  ): Promise<
    | { ok: true; notFound: true }
    | { ok: true; notFound: false; rows: Array<Record<string, string>> }
    | { ok: false; outcome: Extract<ProviderFetchOutcome, { status: "error" }> }
  > {
    const params = new URLSearchParams({
      ...query,
      key: this.apiKey!,
    });
    const url = `${this.baseUrl}/?${params.toString()}`;
    const httpRes = await performByokHttpRequest(this.ctx, url, {
      method: "GET",
      headers: { accept: "text/plain, text/csv;q=0.9, */*;q=0.1" },
    });
    if (!httpRes.ok) return httpRes;

    const trimmed = httpRes.text.trim();
    const safeTrimmed = redactSecretText(trimmed, this.apiKey);
    if (/^ERROR\s+50\b/i.test(trimmed)) {
      return { ok: true, notFound: true };
    }
    if (/^ERROR\s+(120|130)\b/i.test(trimmed) || /WRONG KEY/i.test(trimmed)) {
      return {
        ok: false,
        outcome: makeByokError(
          this.id,
          "AUTH_INVALID",
          false,
          `${this.displayName} rejected your API key (${safeTrimmed.slice(0, 120)}). Check SEMRUSH_API_KEY or ~/.quietwinners/providers.json.`,
        ),
      };
    }
    if (/^ERROR\s+132\b/i.test(trimmed) || /UNITS BALANCE/i.test(trimmed)) {
      return {
        ok: false,
        outcome: makeByokError(
          this.id,
          "INSUFFICIENT_CREDITS",
          false,
          `${this.displayName} API unit balance exhausted (${safeTrimmed.slice(0, 120)}). No other paid provider was called automatically.`,
        ),
      };
    }
    if (/^ERROR\s+\d+/i.test(trimmed)) {
      return {
        ok: false,
        outcome: makeByokError(
          this.id,
          "UPSTREAM_ERROR",
          false,
          `${this.displayName} returned an API error: ${safeTrimmed.slice(0, 160)}`,
        ),
      };
    }

    const parsed = parseSemicolonCsv(trimmed);
    if (!parsed) {
      return {
        ok: false,
        outcome: makeByokError(
          this.id,
          "MALFORMED_RESPONSE",
          false,
          `${this.displayName} returned an unreadable response that is not semicolon-delimited CSV.`,
        ),
      };
    }

    return { ok: true, notFound: false, rows: parsed.rows };
  }

  private async fetchDomainOverview(
    domain: string,
    database: string,
    snapshotDate: string,
  ): Promise<
    { ok: true; item: ProviderQuestionResult } | { ok: false; outcome: Extract<ProviderFetchOutcome, { status: "error" }> }
  > {
    const rankRes = await this.requestCsv({
      type: "domain_rank",
      domain,
      database,
      export_columns: "Db,Dn,Rk,Or,Ot,Oc,Ad,At,Ac",
    });
    if (!rankRes.ok) return rankRes;

    const organicRes = await this.requestCsv({
      type: "domain_organic",
      domain,
      database,
      display_limit: "20",
      export_columns: "Ph,Po,Nq,Ur",
    });
    if (!organicRes.ok) return organicRes;

    if (rankRes.notFound && organicRes.notFound) {
      return {
        ok: true,
        item: {
          question: "search.overview",
          status: "not_found",
          chargedCredits: 0,
          asOf: snapshotDate,
          summary: `Semrush returned no organic search overview for ${domain} (${database}).`,
          records: [],
        },
      };
    }

    const overviewRow = !rankRes.notFound ? rankRes.rows[0] : undefined;
    const rankNum = overviewRow ? Number(pickCol(overviewRow, ["Rank", "Rk"])) : NaN;
    const orgKw = overviewRow ? Number(pickCol(overviewRow, ["Organic Keywords", "Or"])) : NaN;
    const orgTraffic = overviewRow ? Number(pickCol(overviewRow, ["Organic Traffic", "Ot"])) : NaN;

    const value: Array<{ keyword: string; branded: boolean; position: number; url: string }> = [];
    const records: Array<Record<string, unknown>> = [];

    if (!organicRes.notFound) {
      for (const row of organicRes.rows) {
        const keyword = pickCol(row, ["Ph", "Keyword", "Phrase"]);
        const posNum = Number(pickCol(row, ["Po", "Position"]));
        const volNum = Number(pickCol(row, ["Nq", "Search Volume"]));
        const url = pickCol(row, ["Ur", "Url"]) ?? `https://${domain}/`;
        if (!keyword || !Number.isFinite(posNum)) continue;
        value.push({
          keyword,
          branded: isBrandedKeyword(keyword, domain),
          position: Math.max(1, Math.round(posNum)),
          url,
        });
        records.push({
          keyword,
          position: Math.max(1, Math.round(posNum)),
          ...(Number.isFinite(volNum) ? { search_volume: Math.round(volNum) } : {}),
          url,
        });
      }
    }

    const summaryParts = [
      Number.isFinite(orgTraffic) ? `${Math.round(orgTraffic).toLocaleString("en-US")} est. monthly organic visits` : null,
      Number.isFinite(orgKw) ? `${Math.round(orgKw).toLocaleString("en-US")} organic keywords` : null,
      Number.isFinite(rankNum) ? `Semrush rank #${Math.round(rankNum)}` : null,
    ].filter(Boolean);

    return {
      ok: true,
      item: {
        question: "search.overview",
        status: "ok",
        chargedCredits: 0,
        asOf: snapshotDate,
        value,
        summary: `${domain} (${database}): ${summaryParts.join(", ") || `${value.length} organic keyword(s)`} (Semrush BYOK).`,
        records,
      },
    };
  }

  private async fetchRankings(
    domain: string,
    database: string,
    language: string,
    snapshotDate: string,
    keywordFilter: string | null,
  ): Promise<
    { ok: true; item: ProviderQuestionResult } | { ok: false; outcome: Extract<ProviderFetchOutcome, { status: "error" }> }
  > {
    const res = await this.requestCsv({
      type: "domain_organic",
      domain,
      database,
      display_limit: "25",
      export_columns: "Ph,Po,Nq,Ur",
    });
    if (!res.ok) return res;
    if (res.notFound) {
      return {
        ok: true,
        item: {
          question: "search.rankings",
          status: "not_found",
          chargedCredits: 0,
          asOf: snapshotDate,
          summary: `Semrush returned no organic keyword rankings for ${domain} (${database}).`,
          records: [],
        },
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

    for (const row of res.rows) {
      const keyword = pickCol(row, ["Ph", "Keyword", "Phrase"]);
      const posNum = Number(pickCol(row, ["Po", "Position"]));
      const volNum = Number(pickCol(row, ["Nq", "Search Volume"]));
      const url = pickCol(row, ["Ur", "Url"]) ?? `https://${domain}/`;
      if (!keyword || !Number.isFinite(posNum)) continue;
      if (keywordFilter && !keyword.toLowerCase().includes(keywordFilter)) continue;
      value.push({
        keyword,
        country: database.toUpperCase(),
        language,
        position: Math.max(1, Math.round(posNum)),
        url,
      });
      records.push({
        keyword,
        position: Math.max(1, Math.round(posNum)),
        ...(Number.isFinite(volNum) ? { search_volume: Math.round(volNum) } : {}),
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
          summary: `No matching Semrush rankings found for ${domain}.`,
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
        summary: `Found ${value.length} organic keyword ranking(s) for ${domain} in ${database.toUpperCase()} (Semrush BYOK).`,
        records,
      },
    };
  }

  private async fetchDemandVolume(
    domain: string,
    database: string,
    language: string,
    snapshotDate: string,
    keyword: string | null,
  ): Promise<
    { ok: true; item: ProviderQuestionResult } | { ok: false; outcome: Extract<ProviderFetchOutcome, { status: "error" }> }
  > {
    const phrase = keyword ?? domain.split(".")[0] ?? domain;
    const res = await this.requestCsv({
      type: "phrase_this",
      phrase,
      database,
      export_columns: "Ph,Nq,Cp,Co,Nr",
    });
    if (!res.ok) return res;
    if (res.notFound || res.rows.length === 0) {
      return {
        ok: true,
        item: {
          question: "demand_terms.volume",
          status: "not_found",
          chargedCredits: 0,
          asOf: snapshotDate,
          summary: `Semrush returned no search volume for "${phrase}" (${database}).`,
          records: [],
        },
      };
    }

    const value: Array<{
      keyword: string;
      country: string;
      language: string;
      volume: number;
      trend: "growing" | "stable" | "declining";
    }> = [];
    const records: Array<Record<string, unknown>> = [];

    for (const row of res.rows) {
      const kw = pickCol(row, ["Ph", "Keyword", "Phrase"]);
      const vol = Number(pickCol(row, ["Nq", "Search Volume"]));
      if (!kw || !Number.isFinite(vol)) continue;
      value.push({
        keyword: kw,
        country: database.toUpperCase(),
        language,
        volume: Math.max(0, Math.round(vol)),
        trend: "stable",
      });
      records.push({
        keyword: kw,
        volume: Math.max(0, Math.round(vol)),
        database,
      });
    }

    return {
      ok: true,
      item: {
        question: "demand_terms.volume",
        status: value.length ? "ok" : "not_found",
        chargedCredits: 0,
        asOf: snapshotDate,
        value,
        summary: value.length
          ? `Search volume for "${value[0]!.keyword}" in ${database.toUpperCase()}: ${value[0]!.volume.toLocaleString("en-US")}/mo (Semrush BYOK).`
          : `No parseable search volume returned for "${phrase}".`,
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
        reason: "Semrush BYOK adapter is not configured. Set SEMRUSH_API_KEY or add it to ~/.quietwinners/providers.json.",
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
    const database = request.params?.country?.trim().toLowerCase() || "us";
    const language = request.params?.language?.trim().toLowerCase() || "en";
    const keyword = request.params?.keyword?.trim() || null;
    const snapshotDate = this.ctx.now().toISOString().slice(0, 10);
    const results: ProviderQuestionResult[] = [];

    for (const question of request.questions) {
      if (question === "search.overview") {
        const res = await this.fetchDomainOverview(domain, database, snapshotDate);
        if (!res.ok) return res.outcome;
        results.push(res.item);
      } else if (question === "search.rankings") {
        const res = await this.fetchRankings(
          domain,
          database,
          language,
          snapshotDate,
          keyword ? keyword.toLowerCase() : null,
        );
        if (!res.ok) return res.outcome;
        results.push(res.item);
      } else if (question === "demand_terms.volume") {
        const res = await this.fetchDemandVolume(domain, database, language, snapshotDate, keyword);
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

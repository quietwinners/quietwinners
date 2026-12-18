// Shared HTTP transport, Retry-After handling, host/URL validation, and secret redaction for keyed providers.
import {
  DEFAULT_KEYS_FILE,
  normalizeHost,
  type OfficialByokProviderId,
  type ProviderFetchOutcome,
} from "@quietwinners/core";

import {
  isLoopbackEndpointHost,
  parseRetryAfterSeconds,
  validateEndpointUrl,
} from "../net/endpoints.js";

import {
  DEFAULT_QUIETWINNERS_DATA_URL,
  QUIETWINNERS_DATA_HOST,
  quietWinnersDataQuestions,
} from "./quietwinners.js";

export { isLoopbackEndpointHost, validateEndpointUrl };

export type ProviderErrorOutcome = Extract<ProviderFetchOutcome, { status: "error" }>;

export const OFFICIAL_BYOK_BASE_URLS: Readonly<Record<OfficialByokProviderId, string>> = {
  similarweb: "https://api.similarweb.com",
  ahrefs: "https://api.ahrefs.com",
  semrush: "https://api.semrush.com",
  firecrawl: "https://api.firecrawl.dev",
  tavily: "https://api.tavily.com",
  quietwinners: DEFAULT_QUIETWINNERS_DATA_URL,
};

export const OFFICIAL_BYOK_HOSTNAMES: Readonly<Record<OfficialByokProviderId, string>> = {
  similarweb: "api.similarweb.com",
  ahrefs: "api.ahrefs.com",
  semrush: "api.semrush.com",
  firecrawl: "api.firecrawl.dev",
  tavily: "api.tavily.com",
  quietwinners: QUIETWINNERS_DATA_HOST,
};

export const OFFICIAL_BYOK_SUPPORTED_QUESTIONS: Readonly<
  Record<OfficialByokProviderId, ReadonlySet<string>>
> = {
  similarweb: new Set([
    "traffic.visits",
    "traffic.channels",
    "traffic.geo_device",
    "traffic.rivals",
  ]),
  ahrefs: new Set(["search.overview", "search.backlinks", "search.rankings"]),
  semrush: new Set(["search.overview", "search.rankings", "demand_terms.volume"]),
  firecrawl: new Set([
    "admission.identity",
    "pricing.plans",
    "pricing.free_boundary",
    "pricing.visibility",
    "pricing.terms",
    "product.core_job",
    "product.first_mile",
  ]),
  tavily: new Set([
    "social.mentions",
    "timeline_data.first_mentions",
    "peers.similar",
    "reviews_data.ratings",
    "founder.identity",
  ]),
  quietwinners: quietWinnersDataQuestions(),
};

export interface ByokAdapterOptions {
  apiKey?: string | null;
  enabled?: boolean;
  baseUrl?: string;
  /** Explicitly allows loopback baseUrl overrides (127.0.0.1, localhost, [::1]) for local testing. */
  allowLoopbackBaseUrl?: boolean;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  now?: () => Date;
  /** Where this server keeps provider keys, as messages show it. */
  keysFile?: string;
}

export interface ByokRequestContext {
  providerId: OfficialByokProviderId;
  displayName: string;
  envVarName: string;
  keysFile?: string;
  apiKey?: string | null;
  fetchImpl: typeof fetch;
  timeoutMs: number;
  now: () => Date;
}

export type ByokHttpResult =
  | { ok: true; status: number; text: string; headers: Headers }
  | { ok: false; outcome: ProviderErrorOutcome };

/**
 * Redacts query-parameter secrets and any literal or URL-encoded occurrences of `secret`
 * so credentials never leak through upstream error responses or transport errors.
 */
export function redactSecretText(text: string, secret?: string | null): string {
  let out = text.replace(/([?&](?:api_key|apikey|key|token)=)[^&\s"'<>]+/gi, "$1[REDACTED]");
  const trimmed = secret?.trim();
  if (trimmed) {
    out = out.split(trimmed).join("[REDACTED]");
    const encoded = encodeURIComponent(trimmed);
    if (encoded && encoded !== trimmed) {
      out = out.split(encoded).join("[REDACTED]");
    }
  }
  return out;
}

/**
 * Validates and normalizes a public website hostname using `@quietwinners/core`'s `normalizeHost`.
 * Rejects path traversal (`..`, `.`), query/fragment/userinfo characters, localhost, `.local`,
 * `.internal`, and raw IPv4/IPv6 literals.
 */
export function validatePublicHost(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || /\s/.test(trimmed)) return null;
  if (/[?#@\\]/.test(trimmed) || trimmed.includes("..")) return null;
  const hasScheme = /^https?:\/\//i.test(trimmed);
  if (!hasScheme && trimmed.includes("/")) return null;
  const normalized = normalizeHost(trimmed);
  if (!normalized) return null;
  if (normalized === "internal" || normalized.endsWith(".internal")) return null;
  return normalized;
}

/**
 * Validates a BYOK adapter `baseUrl` against the adapter's official API hostname.
 * Rejects arbitrary third-party hosts; permits loopback only when `allowLoopback` is explicitly true.
 */
export function validateByokBaseUrl(
  providerId: OfficialByokProviderId,
  rawBaseUrl: string,
  options: { allowLoopback?: boolean } = {},
): { ok: true; url: string; isOfficialHost: boolean } | { ok: false; error: string } {
  const checked = validateEndpointUrl(rawBaseUrl);
  if (!checked.ok) return checked;
  const officialHost = OFFICIAL_BYOK_HOSTNAMES[providerId];
  if (checked.hostname === officialHost) {
    return { ok: true, url: checked.url, isOfficialHost: true };
  }
  if (checked.isLoopback && options.allowLoopback === true) {
    return { ok: true, url: checked.url, isOfficialHost: false };
  }
  return {
    ok: false,
    error: `Custom baseUrl for ${providerId} must target official host ${officialHost} over https://.`,
  };
}

/**
 * Validates an http(s) URL for external scraping, requiring a valid public hostname via
 * `normalizeHost` and rejecting private/loopback/IP targets and embedded credentials.
 */
export function validatePublicUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed || /\s/.test(trimmed)) return null;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
  if (parsed.username || parsed.password) return null;
  const normalizedHost = normalizeHost(parsed.hostname);
  if (!normalizedHost) return null;
  if (normalizedHost === "internal" || normalizedHost.endsWith(".internal")) return null;
  return parsed.href;
}

/**
 * Validates a public scrape URL and ensures its host matches `targetHost` or a subdomain of it.
 */
export function validateSameSitePublicUrl(rawUrl: string, targetHost: string): string | null {
  const cleanTarget = validatePublicHost(targetHost);
  if (!cleanTarget) return null;
  const validUrl = validatePublicUrl(rawUrl);
  if (!validUrl) return null;
  const urlHost = normalizeHost(new URL(validUrl).hostname);
  if (!urlHost) return null;
  if (urlHost !== cleanTarget && !urlHost.endsWith(`.${cleanTarget}`)) {
    return null;
  }
  return validUrl;
}

export function makeByokError(
  providerId: OfficialByokProviderId,
  code: string,
  retryable: boolean,
  message: string,
  retryAfterSeconds?: number,
): ProviderErrorOutcome {
  return {
    status: "error",
    providerId,
    tier: "byok",
    code,
    retryable,
    message,
    ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
  };
}

export async function performByokHttpRequest(
  ctx: ByokRequestContext,
  url: string,
  init: RequestInit = {},
): Promise<ByokHttpResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ctx.timeoutMs);
  try {
    const res = await ctx.fetchImpl(url, {
      ...init,
      signal: controller.signal,
    });
    const text = await res.text();

    if (res.status === 401) {
      return {
        ok: false,
        outcome: makeByokError(
          ctx.providerId,
          "AUTH_INVALID",
          false,
          `${ctx.displayName} rejected your API key (HTTP 401). Check ${ctx.envVarName} or ${ctx.keysFile ?? DEFAULT_KEYS_FILE}.`,
        ),
      };
    }

    if (res.status === 403) {
      return {
        ok: false,
        outcome: makeByokError(
          ctx.providerId,
          "AUTH_FORBIDDEN",
          false,
          `${ctx.displayName} denied access to this endpoint (HTTP 403). Verify your ${ctx.displayName} plan permissions or remove the per-question override in ${ctx.keysFile ?? DEFAULT_KEYS_FILE}.`,
        ),
      };
    }

    if (res.status === 429) {
      const retryAfterSeconds = parseRetryAfterSeconds(res.headers.get("retry-after"), ctx.now());
      const waitNote =
        retryAfterSeconds !== null
          ? `Retry after ${retryAfterSeconds} second${retryAfterSeconds === 1 ? "" : "s"}.`
          : "Wait before retrying.";
      return {
        ok: false,
        outcome: makeByokError(
          ctx.providerId,
          "RATE_LIMITED",
          true,
          `${ctx.displayName} rate limit exceeded (HTTP 429). ${waitNote} No other paid provider was called automatically.`,
          retryAfterSeconds ?? undefined,
        ),
      };
    }

    if (res.status >= 500 && res.status <= 599) {
      return {
        ok: false,
        outcome: makeByokError(
          ctx.providerId,
          "UPSTREAM_ERROR",
          true,
          `${ctx.displayName} returned HTTP ${res.status}. Try again later or switch providers explicitly in ${ctx.keysFile ?? DEFAULT_KEYS_FILE}.`,
        ),
      };
    }

    if (res.status < 200 || res.status >= 300) {
      return {
        ok: false,
        outcome: makeByokError(
          ctx.providerId,
          "UPSTREAM_ERROR",
          false,
          `${ctx.displayName} returned HTTP ${res.status}. Check request parameters or provider settings.`,
        ),
      };
    }

    return { ok: true, status: res.status, text, headers: res.headers };
  } catch (error) {
    const isTimeout = error instanceof Error && error.name === "AbortError";
    const rawMsg = error instanceof Error ? error.message : String(error);
    const safeMsg = redactSecretText(rawMsg, ctx.apiKey);
    return {
      ok: false,
      outcome: makeByokError(
        ctx.providerId,
        isTimeout ? "TIMEOUT" : "NETWORK_ERROR",
        true,
        `${ctx.displayName} request failed: ${safeMsg}`,
      ),
    };
  } finally {
    clearTimeout(timer);
  }
}

export function parseByokJsonObject(
  providerId: OfficialByokProviderId,
  displayName: string,
  text: string,
): { ok: true; data: Record<string, unknown> } | { ok: false; outcome: ProviderErrorOutcome } {
  try {
    const parsed = JSON.parse(text) as unknown;
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return {
        ok: false,
        outcome: makeByokError(
          providerId,
          "MALFORMED_RESPONSE",
          false,
          `${displayName} returned a JSON value that is not an object.`,
        ),
      };
    }
    return { ok: true, data: parsed as Record<string, unknown> };
  } catch {
    return {
      ok: false,
      outcome: makeByokError(
        providerId,
        "MALFORMED_RESPONSE",
        false,
        `${displayName} returned a non-JSON response body.`,
      ),
    };
  }
}

export function normalizeDomainParam(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "")
    .replace(/^www\./, "");
}

export function isBrandedKeyword(keyword: string, host: string): boolean {
  const brand = normalizeDomainParam(host).split(".")[0] ?? "";
  if (brand.length < 3) return false;
  return keyword.toLowerCase().includes(brand);
}

/** Returns YYYY-MM range covering the last 3 completed calendar months for deterministic API queries. */
export function recentCompletedMonthRange(now: Date): {
  startMonth: string;
  endMonth: string;
  snapshotDate: string;
} {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth(); // 0-indexed
  const endDate = new Date(Date.UTC(year, month - 1, 1));
  const startDate = new Date(Date.UTC(year, month - 3, 1));
  const fmtMonth = (d: Date) =>
    `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  return {
    startMonth: fmtMonth(startDate),
    endMonth: fmtMonth(endDate),
    snapshotDate: now.toISOString().slice(0, 10),
  };
}

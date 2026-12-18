// Endpoint URL validation and Retry-After parsing shared by the keyed data providers.

export const MAX_RETRY_AFTER_SECONDS = 300;

const LOOPBACK_ENDPOINT_HOSTS = new Set(["127.0.0.1", "localhost", "::1"]);

export function isLoopbackEndpointHost(hostname: string): boolean {
  const clean = hostname.trim().toLowerCase().replace(/^\[|\]$/g, "");
  return LOOPBACK_ENDPOINT_HOSTS.has(clean);
}

/**
 * Validates a provider API endpoint URL.
 * Requires `https://` for non-loopback hosts; permits `http://` only for loopback
 * (`127.0.0.1`, `localhost`, `[::1]`). Rejects credentials, query strings, fragments, and backslashes.
 */
export function validateEndpointUrl(
  raw: string,
): { ok: true; url: string; hostname: string; isLoopback: boolean } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (!trimmed || /[\s\u0000-\u001f\u007f]/.test(trimmed) || trimmed.includes("\\")) {
    return { ok: false, error: "Endpoint URL must be a valid https:// URL." };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: "Endpoint URL is malformed." };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: "Endpoint URL must not include embedded credentials." };
  }
  if (parsed.search || parsed.hash) {
    return { ok: false, error: "Endpoint URL must not include a query string or fragment." };
  }
  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!hostname) {
    return { ok: false, error: "Endpoint URL must include a valid hostname." };
  }
  const loopback = isLoopbackEndpointHost(hostname);
  if (parsed.protocol === "https:") {
    return { ok: true, url: trimmed.replace(/\/+$/, ""), hostname, isLoopback: loopback };
  }
  if (parsed.protocol === "http:") {
    if (!loopback) {
      return {
        ok: false,
        error:
          "Non-loopback endpoint URLs must use https:// (http:// is allowed only for loopback hosts 127.0.0.1, localhost, or [::1]).",
      };
    }
    return { ok: true, url: trimmed.replace(/\/+$/, ""), hostname, isLoopback: true };
  }
  return { ok: false, error: "Endpoint URL must use https:// (or http:// for loopback only)." };
}

/**
 * Parses a Retry-After header value (delta-seconds or HTTP-date) into whole seconds without an
 * upper bound. Returns null when absent, negative, or malformed.
 */
export function parseRawRetryAfterSeconds(
  headerValue: string | null | undefined,
  now: Date = new Date(),
): number | null {
  if (!headerValue) return null;
  const trimmed = headerValue.trim();
  if (!trimmed) return null;

  // Handle delta-seconds explicitly and reject negative/scientific/pure numeric strings before Date.parse.
  if (/^[+-]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(trimmed)) {
    if (trimmed.startsWith("-") || /[eE]/.test(trimmed)) return null;
    const num = Number(trimmed);
    if (!Number.isFinite(num) || num < 0) return null;
    return Math.min(Number.MAX_SAFE_INTEGER, Math.max(1, Math.ceil(num)));
  }
  if (trimmed.startsWith("-")) return null;

  const parsedDateMs = Date.parse(trimmed);
  if (Number.isFinite(parsedDateMs)) {
    const diffSeconds = Math.ceil((parsedDateMs - now.getTime()) / 1000);
    return Math.min(Number.MAX_SAFE_INTEGER, Math.max(1, diffSeconds));
  }

  return null;
}

/**
 * Parses an HTTP Retry-After header value (delta-seconds or HTTP-date) into whole seconds
 * bounded to [1, maxSeconds] (default 300). Returns null if absent, negative, or malformed.
 */
export function parseRetryAfterSeconds(
  headerValue: string | null | undefined,
  now: Date = new Date(),
  maxSeconds = MAX_RETRY_AFTER_SECONDS,
): number | null {
  const raw = parseRawRetryAfterSeconds(headerValue, now);
  if (raw === null) return null;
  const safeMax = Math.max(1, Math.floor(maxSeconds));
  return Math.min(safeMax, raw);
}

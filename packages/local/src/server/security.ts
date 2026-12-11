// Security helpers for loopback and hardened non-loopback HTTP viewer, web APIs, and MCP endpoint.
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { IncomingMessage } from "node:http";

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);
const LOOPBACK_REMOTE_ADDRS = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);

export const MIN_AUTH_TOKEN_LENGTH = 32;
export const SESSION_COOKIE_NAME = "quietwinners_session";
export const DEFAULT_SESSION_TTL_SECONDS = 12 * 60 * 60;
export const DEFAULT_LOGIN_RATE_LIMIT_MAX = 5;
export const DEFAULT_LOGIN_RATE_LIMIT_WINDOW_MS = 60_000;
export const DEFAULT_LOGIN_RATE_LIMIT_MAX_ENTRIES = 10_000;

export interface ParsedPublicOrigin {
  origin: string;
  protocol: "http:" | "https:";
  hostname: string;
  port: number;
  isDefaultPort: boolean;
  isHttps: boolean;
}

export interface ServerSecurityPolicy {
  mode: "loopback" | "remote";
  bindHost: string;
  boundPort: number;
  authToken: string | null;
  publicOrigin: ParsedPublicOrigin | null;
}

export function constantTimeStringEqual(a: string, b: string): boolean {
  if (!a || !b) return false;
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export function verifyBearerToken(
  authHeader: string | undefined,
  expectedToken: string,
): boolean {
  if (!authHeader || !expectedToken) return false;
  const match = authHeader.match(/^Bearer\s+(\S+)$/i);
  if (!match?.[1]) return false;
  return constantTimeStringEqual(match[1], expectedToken);
}

export function isLoopbackBindHost(host: string): boolean {
  const clean = host.trim().toLowerCase();
  return LOOPBACK_HOSTS.has(clean);
}

export function isLoopbackRemoteAddress(remoteAddress: string | undefined): boolean {
  if (!remoteAddress) return false;
  return LOOPBACK_REMOTE_ADDRS.has(remoteAddress.trim().toLowerCase());
}

/**
 * Validates QUIETWINNERS_AUTH_TOKEN for non-loopback exposure (>= 32 printable non-whitespace chars).
 */
export function validateAuthToken(raw: string | undefined): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (trimmed.length < MIN_AUTH_TOKEN_LENGTH) return null;
  if (/[\s\u0000-\u001f\u007f]/.test(trimmed)) return null;
  return trimmed;
}

/**
 * Strictly validates QUIETWINNERS_PUBLIC_URL as an http:// or https:// origin with no trailing
 * slash, path, userinfo, query string, fragment, or backslash ambiguity.
 */
export function parsePublicOriginUrl(raw: string | undefined): ParsedPublicOrigin | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || /[\s\u0000-\u001f\u007f]/.test(trimmed)) return null;
  if (!/^https?:\/\//i.test(trimmed)) return null;
  if (/[?#@\\]/.test(trimmed)) return null;
  const schemeSep = trimmed.indexOf("://");
  const afterScheme = trimmed.slice(schemeSep + 3);
  if (!afterScheme || afterScheme.includes("/")) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
  if (parsed.username || parsed.password) return null;
  if (parsed.search || parsed.hash) return null;
  if (parsed.pathname !== "/" && parsed.pathname !== "") return null;
  if (!parsed.hostname) return null;

  const isHttps = parsed.protocol === "https:";
  const defaultPort = isHttps ? 443 : 80;
  const port = parsed.port ? Number(parsed.port) : defaultPort;
  if (!Number.isInteger(port) || port < 1 || port > 65535) return null;
  const isDefaultPort = port === defaultPort;
  const hostname = parsed.hostname.toLowerCase();
  const formattedHost = hostname.includes(":") && !hostname.startsWith("[") ? `[${hostname}]` : hostname;
  const origin = `${parsed.protocol}//${formattedHost}${isDefaultPort ? "" : `:${port}`}`;

  return {
    origin,
    protocol: parsed.protocol,
    hostname,
    port,
    isDefaultPort,
    isHttps,
  };
}

function parseHostHeaderParts(hostHeader: string | undefined): {
  hostname: string;
  port: number | null;
} | null {
  if (!hostHeader) return null;
  const trimmed = hostHeader.trim().toLowerCase();
  if (!trimmed || /[\s\u0000-\u001f\u007f]/.test(trimmed)) return null;
  let hostname: string;
  let portStr: string | null = null;
  if (trimmed.startsWith("[")) {
    const closeIdx = trimmed.indexOf("]");
    if (closeIdx < 0) return null;
    hostname = trimmed.slice(0, closeIdx + 1);
    const rest = trimmed.slice(closeIdx + 1);
    if (rest.startsWith(":")) portStr = rest.slice(1);
    else if (rest.length > 0) return null;
  } else {
    const colon = trimmed.indexOf(":");
    if (colon >= 0) {
      if (trimmed.indexOf(":", colon + 1) >= 0) return null;
      hostname = trimmed.slice(0, colon);
      portStr = trimmed.slice(colon + 1);
    } else {
      hostname = trimmed;
    }
  }
  if (!hostname) return null;
  if (portStr !== null) {
    if (!/^\d+$/.test(portStr)) return null;
    const port = Number(portStr);
    if (!Number.isInteger(port) || port < 1 || port > 65535) return null;
    return { hostname, port };
  }
  return { hostname, port: null };
}

/** Rejects requests whose Host header points outside loopback (DNS rebinding protection). */
export function isAllowedLocalHostHeader(
  hostHeader: string | undefined,
  expectedPort: number,
): boolean {
  const parts = parseHostHeaderParts(hostHeader);
  if (!parts) return false;
  if (!LOOPBACK_HOSTS.has(parts.hostname)) return false;
  if (parts.port !== null && parts.port !== expectedPort) return false;
  return true;
}

/** Rejects cross-origin browser requests to localhost (CSRF protection for /mcp and viewer). */
export function isAllowedLocalOriginHeader(
  originHeader: string | undefined,
  expectedPort: number,
): boolean {
  if (!originHeader) return true; // Non-browser clients (curl, CLI, desktop MCP clients) omit Origin.
  return isExactMatchingLocalOrigin(originHeader, expectedPort);
}

/** Requires a present plain-HTTP Origin header that strictly matches the local loopback port. */
export function isExactMatchingLocalOrigin(
  originHeader: string | undefined,
  expectedPort: number,
): boolean {
  if (typeof originHeader !== "string") return false;
  const trimmed = originHeader.trim();
  if (!trimmed || /[\s\u0000-\u001f\u007f]/.test(trimmed)) return false;
  if (!/^http:\/\//i.test(trimmed)) return false;
  if (/[?#@\\]/.test(trimmed)) return false;
  const afterScheme = trimmed.slice("http://".length);
  if (!afterScheme || afterScheme.includes("/")) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:") return false;
    if (parsed.username || parsed.password) return false;
    if (parsed.pathname !== "/" || parsed.search || parsed.hash) return false;
    const host = parsed.hostname.toLowerCase();
    if (!LOOPBACK_HOSTS.has(host) && !LOOPBACK_HOSTS.has(`[${host}]`)) return false;
    const port = parsed.port ? Number(parsed.port) : 80;
    return port === expectedPort;
  } catch {
    return false;
  }
}

/** Strictly matches Host header against QUIETWINNERS_PUBLIC_URL host and port. */
export function isAllowedPublicHostHeader(
  hostHeader: string | undefined,
  publicOrigin: ParsedPublicOrigin,
): boolean {
  const parts = parseHostHeaderParts(hostHeader);
  if (!parts) return false;
  const cleanHost = parts.hostname.replace(/^\[|\]$/g, "");
  const expectedHost = publicOrigin.hostname.replace(/^\[|\]$/g, "");
  if (cleanHost !== expectedHost) return false;
  if (parts.port === null) {
    return publicOrigin.isDefaultPort;
  }
  return parts.port === publicOrigin.port;
}

/** Strictly matches Origin header against QUIETWINNERS_PUBLIC_URL exact origin. */
export function isExactMatchingPublicOrigin(
  originHeader: string | undefined,
  publicOrigin: ParsedPublicOrigin,
): boolean {
  if (!originHeader) return false;
  const parsed = parsePublicOriginUrl(originHeader);
  if (!parsed) return false;
  return parsed.origin === publicOrigin.origin;
}

export function checkLocalRequestSecurity(
  req: IncomingMessage,
  expectedPort: number,
): { ok: true } | { ok: false; reason: string } {
  const hostHeader = typeof req.headers.host === "string" ? req.headers.host : undefined;
  if (!isAllowedLocalHostHeader(hostHeader, expectedPort)) {
    return { ok: false, reason: "Rejected request with non-loopback Host header" };
  }
  const originHeader = typeof req.headers.origin === "string" ? req.headers.origin : undefined;
  if (!isAllowedLocalOriginHeader(originHeader, expectedPort)) {
    return { ok: false, reason: "Rejected cross-origin request to local server" };
  }
  return { ok: true };
}

export function checkRequestSecurity(
  req: IncomingMessage,
  policy: ServerSecurityPolicy,
  options: { allowLoopbackHealthProbe?: boolean } = {},
): { ok: true } | { ok: false; reason: string } {
  if (policy.mode === "loopback") {
    return checkLocalRequestSecurity(req, policy.boundPort);
  }
  const publicOrigin = policy.publicOrigin;
  if (!publicOrigin) {
    return { ok: false, reason: "Server public origin is not configured" };
  }

  const hostHeader = typeof req.headers.host === "string" ? req.headers.host : undefined;
  const hostMatchesPublic = isAllowedPublicHostHeader(hostHeader, publicOrigin);
  if (!hostMatchesPublic) {
    const allowHealthProbe =
      options.allowLoopbackHealthProbe === true &&
      isLoopbackRemoteAddress(req.socket.remoteAddress) &&
      isAllowedLocalHostHeader(hostHeader, policy.boundPort);
    if (!allowHealthProbe) {
      return { ok: false, reason: "Rejected request with mismatched Host header" };
    }
  }

  const originHeader = typeof req.headers.origin === "string" ? req.headers.origin : undefined;
  if (originHeader !== undefined && !isExactMatchingPublicOrigin(originHeader, publicOrigin)) {
    return { ok: false, reason: "Rejected request with mismatched Origin header" };
  }

  return { ok: true };
}

/**
 * Requires a present, matching Origin header for state-mutating, query-running,
 * or credential-writing endpoints in both loopback and non-loopback modes.
 */
export function checkMutationOrigin(
  req: IncomingMessage,
  policy: ServerSecurityPolicy,
): { ok: true } | { ok: false; reason: string } {
  const originHeader = typeof req.headers.origin === "string" ? req.headers.origin : undefined;
  if (!originHeader) {
    return { ok: false, reason: "Missing required Origin header for state-changing request" };
  }
  if (policy.mode === "loopback") {
    if (!isExactMatchingLocalOrigin(originHeader, policy.boundPort)) {
      return { ok: false, reason: "Rejected cross-origin state-changing request" };
    }
    return { ok: true };
  }
  if (!policy.publicOrigin || !isExactMatchingPublicOrigin(originHeader, policy.publicOrigin)) {
    return { ok: false, reason: "Rejected state-changing request with mismatched Origin header" };
  }
  return { ok: true };
}

// ---- Signed session cookie helpers ----

function deriveSessionSigningKey(serverSecret: string, authToken: string): Buffer {
  return createHmac("sha256", serverSecret)
    .update(`quietwinners-session-v1:${authToken}`)
    .digest();
}

export function createSessionCookieValue(
  serverSecret: string,
  authToken: string,
  nowMs = Date.now(),
  ttlSeconds = DEFAULT_SESSION_TTL_SECONDS,
): string {
  const expiresAtSec = Math.floor(nowMs / 1000) + ttlSeconds;
  const nonce = randomBytes(16).toString("hex");
  const payload = `${expiresAtSec}.${nonce}`;
  const sig = createHmac("sha256", deriveSessionSigningKey(serverSecret, authToken))
    .update(payload)
    .digest("hex");
  return `${payload}.${sig}`;
}

export function verifySessionCookieValue(
  rawCookieValue: string | undefined,
  serverSecret: string,
  authToken: string,
  nowMs = Date.now(),
): boolean {
  if (!rawCookieValue || !serverSecret || !authToken) return false;
  const parts = rawCookieValue.split(".");
  if (parts.length !== 3) return false;
  const [expStr, nonce, sig] = parts as [string, string, string];
  if (!/^\d+$/.test(expStr) || !/^[a-f0-9]{32}$/.test(nonce) || !/^[a-f0-9]{64}$/.test(sig)) {
    return false;
  }
  const expiresAtSec = Number(expStr);
  if (!Number.isFinite(expiresAtSec) || expiresAtSec <= Math.floor(nowMs / 1000)) {
    return false;
  }
  const expectedSig = createHmac("sha256", deriveSessionSigningKey(serverSecret, authToken))
    .update(`${expStr}.${nonce}`)
    .digest("hex");
  return constantTimeStringEqual(sig, expectedSig);
}

export function parseCookieHeader(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(";")) {
    const eq = part.indexOf("=");
    if (eq <= 0) continue;
    const name = part.slice(0, eq).trim();
    const val = part.slice(eq + 1).trim();
    if (name) out[name] = val;
  }
  return out;
}

export function formatSessionSetCookieHeader(
  value: string,
  options: { isHttps: boolean; maxAgeSeconds: number },
): string {
  const parts = [
    `${SESSION_COOKIE_NAME}=${value}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${Math.max(0, Math.floor(options.maxAgeSeconds))}`,
  ];
  if (options.isHttps) {
    parts.push("Secure");
  }
  return parts.join("; ");
}

// ---- Per-IP sliding-window login rate limiter ----

export class IpRateLimiter {
  private readonly maxAttempts: number;
  private readonly windowMs: number;
  private readonly maxEntries: number;
  private readonly hits = new Map<string, number[]>();
  private lastPruneMs = 0;

  constructor(
    maxAttempts = DEFAULT_LOGIN_RATE_LIMIT_MAX,
    windowMs = DEFAULT_LOGIN_RATE_LIMIT_WINDOW_MS,
    maxEntries = DEFAULT_LOGIN_RATE_LIMIT_MAX_ENTRIES,
  ) {
    this.maxAttempts = Math.max(1, Math.floor(maxAttempts));
    this.windowMs = Math.max(1000, Math.floor(windowMs));
    this.maxEntries = Math.max(1, Math.floor(maxEntries));
  }

  get size(): number {
    return this.hits.size;
  }

  private pruneStaleEntries(cutoff: number, nowMs: number): void {
    const minSweepInterval = Math.max(500, Math.floor(this.windowMs / 2));
    if (nowMs - this.lastPruneMs < minSweepInterval) return;
    this.lastPruneMs = nowMs;
    for (const [ip, timestamps] of this.hits.entries()) {
      const fresh = timestamps.filter((ts) => ts > cutoff);
      if (fresh.length === 0) this.hits.delete(ip);
      else this.hits.set(ip, fresh);
    }
  }

  checkAndConsume(
    clientIp: string,
    nowMs = Date.now(),
  ): { allowed: true } | { allowed: false; retryAfterSeconds: number } {
    const key = clientIp.trim().toLowerCase() || "unknown";
    const cutoff = nowMs - this.windowMs;
    const existing = this.hits.get(key);
    const prev = existing ? existing.filter((ts) => ts > cutoff) : [];

    if (prev.length >= this.maxAttempts) {
      // Refresh LRU position so active throttled IPs are not prematurely evicted.
      this.hits.delete(key);
      this.hits.set(key, prev);
      const oldest = prev[0]!;
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + this.windowMs - nowMs) / 1000));
      return { allowed: false, retryAfterSeconds };
    }

    if (!this.hits.has(key) && this.hits.size >= this.maxEntries) {
      this.pruneStaleEntries(cutoff, nowMs);
      while (this.hits.size >= this.maxEntries) {
        const oldestKey = this.hits.keys().next().value;
        if (oldestKey === undefined) break;
        this.hits.delete(oldestKey);
      }
    } else if (this.hits.size > Math.floor(this.maxEntries / 2)) {
      this.pruneStaleEntries(cutoff, nowMs);
    }

    prev.push(nowMs);
    this.hits.delete(key);
    this.hits.set(key, prev);

    return { allowed: true };
  }
}

export function sanitizeExportFilename(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80) || "teardown";
}

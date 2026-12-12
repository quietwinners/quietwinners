// Security helpers for loopback and hardened non-loopback HTTP viewer, web APIs, and MCP endpoint.
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { IncomingMessage } from "node:http";
import { isIP } from "node:net";

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);
const LOOPBACK_REMOTE_ADDRS = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);

export const MIN_AUTH_TOKEN_LENGTH = 32;
export const MIN_AUTH_TOKEN_UNIQUE_CHARS = 8;
export const MIN_AUTH_TOKEN_SHANNON_BITS_PER_CHAR = 3.0;
export const MIN_AUTH_TOKEN_TOTAL_ENTROPY_BITS = 96;
export const SESSION_COOKIE_NAME = "quietwinners_session";
export const DEFAULT_SESSION_TTL_SECONDS = 12 * 60 * 60;
export const DEFAULT_LOGIN_RATE_LIMIT_MAX = 5;
export const DEFAULT_LOGIN_RATE_LIMIT_WINDOW_MS = 60_000;
export const DEFAULT_LOGIN_RATE_LIMIT_MAX_ENTRIES = 10_000;

export interface TrustedProxyConfig {
  /** Normalized lowercase header name (e.g. "x-forwarded-for", "x-real-ip", "cf-connecting-ip"). */
  headerName: string;
  /** Optional explicit allowlist of normalized proxy peer IPs; when null, trusts loopback and private network peers. */
  trustedIps: ReadonlySet<string> | null;
}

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

function hasRepeatingPeriod(value: string): boolean {
  const len = value.length;
  const maxPeriod = Math.floor(len / 2);
  for (let period = 1; period <= maxPeriod; period += 1) {
    const unit = value.slice(0, period);
    const repeated = unit.repeat(Math.ceil(len / period)).slice(0, len);
    if (repeated === value) return true;
  }
  return false;
}

function shannonBitsPerChar(value: string): { uniqueChars: number; bitsPerChar: number; totalBits: number } {
  const counts = new Map<string, number>();
  for (const ch of value) {
    counts.set(ch, (counts.get(ch) ?? 0) + 1);
  }
  let bits = 0;
  const len = value.length;
  for (const count of counts.values()) {
    const p = count / len;
    bits -= p * Math.log2(p);
  }
  return {
    uniqueChars: counts.size,
    bitsPerChar: bits,
    totalBits: bits * len,
  };
}

/**
 * Validates QUIETWINNERS_AUTH_TOKEN for non-loopback exposure:
 * - at least 32 printable non-whitespace characters
 * - not a simple repeated pattern (such as 32x "a" or repeated short substrings)
 * - sufficient character diversity and Shannon entropy (>= 8 unique chars, >= 3.0 bits/char, >= 96 bits total)
 */
export function validateAuthToken(raw: string | undefined): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (trimmed.length < MIN_AUTH_TOKEN_LENGTH) return null;
  if (/[\s\u0000-\u001f\u007f]/.test(trimmed)) return null;
  if (hasRepeatingPeriod(trimmed)) return null;
  const entropy = shannonBitsPerChar(trimmed);
  if (
    entropy.uniqueChars < MIN_AUTH_TOKEN_UNIQUE_CHARS ||
    entropy.bitsPerChar < MIN_AUTH_TOKEN_SHANNON_BITS_PER_CHAR ||
    entropy.totalBits < MIN_AUTH_TOKEN_TOTAL_ENTROPY_BITS
  ) {
    return null;
  }
  return trimmed;
}

export function normalizeIpAddress(raw: string | undefined): string | null {
  if (typeof raw !== "string") return null;
  let cleaned = raw.trim().toLowerCase();
  if (!cleaned) return null;
  // Strip IPv6 brackets and optional port (e.g. "[2001:db8::1]:1234").
  if (cleaned.startsWith("[")) {
    const end = cleaned.indexOf("]");
    if (end > 1) cleaned = cleaned.slice(1, end);
  }
  if (cleaned.startsWith("::ffff:")) {
    const mapped = cleaned.slice("::ffff:".length);
    if (isIP(mapped) === 4) cleaned = mapped;
  }
  const zoneIdx = cleaned.indexOf("%");
  if (zoneIdx > 0) cleaned = cleaned.slice(0, zoneIdx);
  return isIP(cleaned) !== 0 ? cleaned : null;
}

export function isPrivateOrLoopbackIp(ip: string): boolean {
  const normalized = normalizeIpAddress(ip);
  if (!normalized) return false;
  if (normalized === "::1" || normalized === "127.0.0.1") return true;
  if (isIP(normalized) === 4) {
    const parts = normalized.split(".").map(Number);
    if (parts.length !== 4) return false;
    const [a, b] = parts as [number, number, number, number];
    if (a === 127 || a === 10) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 169 && b === 254) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  // IPv6 loopback, link-local (fe80::/10), or unique local (fc00::/7)
  if (normalized.startsWith("fc") || normalized.startsWith("fd")) return true;
  if (/^fe[89ab]/.test(normalized)) return true;
  return false;
}

export function parseTrustedProxyConfig(
  options: {
    trustedProxyHeader?: string;
    trustedProxyIps?: readonly string[];
  } = {},
  env: NodeJS.ProcessEnv = process.env,
): TrustedProxyConfig | null {
  const rawHeader = (
    options.trustedProxyHeader ??
    env.QUIETWINNERS_TRUSTED_PROXY_HEADER ??
    ""
  )
    .trim()
    .toLowerCase();
  if (!rawHeader || !/^[a-z0-9-]+$/.test(rawHeader)) {
    return null;
  }

  let rawIps: string[] | null = null;
  if (options.trustedProxyIps && options.trustedProxyIps.length > 0) {
    rawIps = [...options.trustedProxyIps];
  } else if (env.QUIETWINNERS_TRUSTED_PROXY_IPS?.trim()) {
    rawIps = env.QUIETWINNERS_TRUSTED_PROXY_IPS.split(",");
  }

  let trustedIps: Set<string> | null = null;
  if (rawIps) {
    trustedIps = new Set<string>();
    for (const entry of rawIps) {
      const trimmed = entry.trim();
      if (!trimmed) continue;
      if (trimmed === "*") {
        trustedIps.add("*");
        continue;
      }
      const norm = normalizeIpAddress(trimmed);
      if (norm) trustedIps.add(norm);
    }
    // Fail closed: if an explicit allowlist was configured with zero valid entries, keep an empty set
    // so no proxy peer is trusted rather than falling back to trusting all private/loopback peers.
  }

  return { headerName: rawHeader, trustedIps };
}

function isTrustedProxyPeer(peerIp: string, config: TrustedProxyConfig): boolean {
  if (config.trustedIps) {
    return config.trustedIps.has("*") || config.trustedIps.has(peerIp);
  }
  return isPrivateOrLoopbackIp(peerIp);
}

function isStrippableForwardedHop(candidateIp: string, config: TrustedProxyConfig): boolean {
  if (!config.trustedIps) {
    return isPrivateOrLoopbackIp(candidateIp);
  }
  if (config.trustedIps.has("*")) {
    return config.trustedIps.has(candidateIp) || isPrivateOrLoopbackIp(candidateIp);
  }
  return config.trustedIps.has(candidateIp);
}

/**
 * Resolves the effective client IP for auth rate limiting.
 * Never trusts forwarded headers unless `trustedProxy` is explicitly configured AND the TCP peer
 * is a trusted proxy. For comma-separated headers such as X-Forwarded-For, walks right-to-left
 * skipping trusted proxy hops so clients cannot spoof leftmost entries.
 */
export function resolveClientIp(
  req: Pick<IncomingMessage, "headers" | "socket">,
  trustedProxy: TrustedProxyConfig | null = null,
): string {
  const peerRaw = req.socket?.remoteAddress;
  const peerIp = normalizeIpAddress(peerRaw) ?? (peerRaw?.trim().toLowerCase() || "unknown");
  if (!trustedProxy || !isTrustedProxyPeer(peerIp, trustedProxy)) {
    return peerIp;
  }

  const headerVal = req.headers[trustedProxy.headerName];
  const rawText = Array.isArray(headerVal)
    ? headerVal.join(",")
    : typeof headerVal === "string"
      ? headerVal
      : "";
  if (!rawText.trim()) return peerIp;

  const hops = rawText
    .split(",")
    .map((part) => normalizeIpAddress(part))
    .filter((ip): ip is string => ip !== null);
  if (hops.length === 0) return peerIp;

  for (let i = hops.length - 1; i >= 0; i -= 1) {
    const candidate = hops[i]!;
    if (!isStrippableForwardedHop(candidate, trustedProxy)) {
      return candidate;
    }
  }
  return hops[0]!;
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

  check(
    clientIp: string,
    nowMs = Date.now(),
  ): { allowed: true } | { allowed: false; retryAfterSeconds: number } {
    const key = clientIp.trim().toLowerCase() || "unknown";
    const cutoff = nowMs - this.windowMs;
    const existing = this.hits.get(key);
    if (!existing) return { allowed: true };
    const prev = existing.filter((ts) => ts > cutoff);
    if (prev.length === 0) {
      this.hits.delete(key);
      return { allowed: true };
    }
    if (prev.length >= this.maxAttempts) {
      this.hits.delete(key);
      this.hits.set(key, prev);
      const oldest = prev[0]!;
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + this.windowMs - nowMs) / 1000));
      return { allowed: false, retryAfterSeconds };
    }
    this.hits.set(key, prev);
    return { allowed: true };
  }

  recordFailure(
    clientIp: string,
    nowMs = Date.now(),
  ): { allowed: true } | { allowed: false; retryAfterSeconds: number } {
    return this.checkAndConsume(clientIp, nowMs);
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

// SSRF-safe HTTP fetcher using net.BlockList, IP-pinned sockets (anti-DNS-rebinding), and full-lifecycle timeouts.
import { lookup } from "node:dns/promises";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { BlockList, isIP } from "node:net";
import { brotliDecompressSync, constants, gunzipSync, inflateSync } from "node:zlib";

export const DEFAULT_USER_AGENT =
  "Mozilla/5.0 (compatible; QuietWinnersLocal/0.1; +https://quietwinners.com)";

export type SafeFetchErrorReason =
  | "literal_private_host"
  | "resolved_private_ip"
  | "dns_lookup_failed";

export class SafeFetchError extends Error {
  readonly code:
    | "INVALID_URL"
    | "BLOCKED_HOST"
    | "TOO_MANY_REDIRECTS"
    | "TIMEOUT"
    | "BODY_TOO_LARGE"
    | "NETWORK_ERROR";
  readonly reason?: SafeFetchErrorReason;

  constructor(code: SafeFetchError["code"], message: string, reason?: SafeFetchErrorReason) {
    super(message);
    this.name = "SafeFetchError";
    this.code = code;
    this.reason = reason;
  }
}

export interface SafeFetchOptions {
  timeoutMs?: number;
  maxRedirects?: number;
  maxBytes?: number;
  headers?: Record<string, string>;
  method?: "GET" | "HEAD";
  /** Testing escape hatch only; defaults to false so private/loopback targets are blocked. */
  allowPrivateHosts?: boolean;
  /**
   * Resolve hostnames using public DNS over HTTPS (`1.1.1.1` / `8.8.8.8`, or a custom `https://`
   * DoH JSON endpoint) instead of the OS resolver. Useful behind local fake-IP proxies while
   * keeping full private/reserved IP SSRF blocking intact.
   */
  publicDns?: boolean | string;
  /** Optional custom DNS resolver for unit tests. */
  dnsLookup?: (hostname: string) => Promise<Array<{ address: string; family: number }>>;
  /** Optional custom fetch implementation for unit tests. */
  fetchImpl?: typeof fetch;
}

export interface SafeFetchResponse {
  status: number;
  url: string;
  headers: Headers;
  text: string;
  /** The body was longer than `maxBytes`, and `text` is only its beginning. */
  truncated: boolean;
  redirectChain: string[];
}

function buildBlockedList(): BlockList {
  const bl = new BlockList();
  // Non-public IPv4 ranges
  bl.addSubnet("0.0.0.0", 8, "ipv4"); // "this" network
  bl.addSubnet("10.0.0.0", 8, "ipv4"); // RFC1918
  bl.addSubnet("100.64.0.0", 10, "ipv4"); // CGNAT
  bl.addSubnet("127.0.0.0", 8, "ipv4"); // loopback
  bl.addSubnet("169.254.0.0", 16, "ipv4"); // link-local & cloud metadata
  bl.addSubnet("172.16.0.0", 12, "ipv4"); // RFC1918
  bl.addSubnet("192.0.0.0", 24, "ipv4"); // IETF protocol
  bl.addSubnet("192.0.2.0", 24, "ipv4"); // TEST-NET-1
  bl.addSubnet("192.88.99.0", 24, "ipv4"); // 6to4 relay anycast
  bl.addSubnet("192.168.0.0", 16, "ipv4"); // RFC1918
  bl.addSubnet("198.18.0.0", 15, "ipv4"); // benchmarking
  bl.addSubnet("198.51.100.0", 24, "ipv4"); // TEST-NET-2
  bl.addSubnet("203.0.113.0", 24, "ipv4"); // TEST-NET-3
  bl.addSubnet("224.0.0.0", 4, "ipv4"); // multicast
  bl.addSubnet("240.0.0.0", 4, "ipv4"); // reserved / broadcast

  // Non-public IPv6 ranges (IPv4-mapped ::ffff:0:0/96 and NAT64 well-known 64:ff9b::/96 are checked
  // via embedded IPv4 extraction below so public IPv4 addresses remain reachable over NAT64).
  bl.addAddress("::", "ipv6");
  bl.addAddress("::1", "ipv6");
  bl.addSubnet("::", 96, "ipv6"); // IPv4-compatible IPv6 (e.g. ::7f00:1)
  bl.addSubnet("::ffff:0:0:0", 96, "ipv6"); // IPv4-translated (SIIT)
  bl.addSubnet("64:ff9b:1::", 48, "ipv6"); // NAT64 local-use prefix (RFC 8215)
  bl.addSubnet("100::", 64, "ipv6"); // discard-only
  bl.addSubnet("2001::", 23, "ipv6"); // IETF protocol / Teredo
  bl.addSubnet("2001:db8::", 32, "ipv6"); // documentation
  bl.addSubnet("2002::", 16, "ipv6"); // 6to4
  bl.addSubnet("fc00::", 7, "ipv6"); // unique local (ULA)
  bl.addSubnet("fe80::", 10, "ipv6"); // link-local
  bl.addSubnet("fec0::", 10, "ipv6"); // deprecated site-local
  bl.addSubnet("ff00::", 8, "ipv6"); // multicast
  return bl;
}

const BLOCKED_IPS = buildBlockedList();

/** Expands an IPv6 address into 8 16-bit groups for extracting embedded IPv4 addresses. */
function expandIpv6(ip: string): number[] | null {
  let addr = ip.toLowerCase();
  // Convert trailing dotted-quad IPv4 to two hex groups if present.
  const lastColon = addr.lastIndexOf(":");
  if (lastColon >= 0 && addr.includes(".")) {
    const v4Part = addr.slice(lastColon + 1);
    const octets = v4Part.split(".").map(Number);
    if (octets.length !== 4 || octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
      return null;
    }
    const hi = ((octets[0]! << 8) | octets[1]!).toString(16);
    const lo = ((octets[2]! << 8) | octets[3]!).toString(16);
    addr = `${addr.slice(0, lastColon)}:${hi}:${lo}`;
  }
  const halves = addr.split("::");
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(":") : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const missing = 8 - (left.length + right.length);
  if ((halves.length === 1 && missing !== 0) || missing < 0) return null;
  const groups = [...left, ...Array<string>(missing).fill("0"), ...right];
  if (groups.length !== 8) return null;
  const nums = groups.map((g) => Number.parseInt(g, 16));
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 0xffff)) return null;
  return nums;
}

export function isPrivateOrReservedIp(ip: string): boolean {
  const trimmed = ip.trim().toLowerCase().replace(/^\[|\]$/g, "");
  const zoneIdx = trimmed.indexOf("%");
  const clean = zoneIdx >= 0 ? trimmed.slice(0, zoneIdx) : trimmed;
  if (!clean) return true;

  const family = isIP(clean);
  if (family === 4) {
    return BLOCKED_IPS.check(clean, "ipv4");
  }
  if (family === 6) {
    // Allow public IPv4-mapped (::ffff:0:0/96) and NAT64 well-known (64:ff9b::/96) IPv6 addresses
    // only if the embedded IPv4 is itself public; block all non-public embedded IPv4 targets.
    const groups = expandIpv6(clean);
    if (groups) {
      const isIpv4Mapped =
        groups[0] === 0 &&
        groups[1] === 0 &&
        groups[2] === 0 &&
        groups[3] === 0 &&
        groups[4] === 0 &&
        groups[5] === 0xffff;
      const isNat64WellKnown =
        groups[0] === 0x0064 &&
        groups[1] === 0xff9b &&
        groups[2] === 0 &&
        groups[3] === 0 &&
        groups[4] === 0 &&
        groups[5] === 0;
      if (isIpv4Mapped || isNat64WellKnown) {
        const v4 = `${groups[6]! >> 8}.${groups[6]! & 0xff}.${groups[7]! >> 8}.${groups[7]! & 0xff}`;
        return BLOCKED_IPS.check(v4, "ipv4");
      }
    }
    return BLOCKED_IPS.check(clean, "ipv6");
  }
  // Unrecognized IP syntax: fail closed.
  return true;
}

interface ResolvedTarget {
  address: string;
  family: 4 | 6;
}

const DEFAULT_PUBLIC_DOH_ENDPOINTS = [
  "https://1.1.1.1/dns-query",
  "https://8.8.8.8/resolve",
] as const;
const DOH_CACHE_TTL_MS = 60_000;
const dohCache = new Map<string, { addresses: Array<{ address: string; family: number }>; expiresAtMs: number }>();

function resolvePublicDohEndpoints(publicDns: boolean | string | undefined): readonly string[] | null {
  if (!publicDns) return null;
  if (publicDns === true) return DEFAULT_PUBLIC_DOH_ENDPOINTS;
  const trimmed = publicDns.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  if (lower === "1" || lower === "true" || lower === "yes") return DEFAULT_PUBLIC_DOH_ENDPOINTS;
  if (lower === "0" || lower === "false" || lower === "no") return null;
  if (trimmed.startsWith("https://")) return [trimmed];
  return DEFAULT_PUBLIC_DOH_ENDPOINTS;
}

function queryDohJson(
  endpoint: string,
  hostname: string,
  rrType: "A" | "AAAA",
  timeoutMs: number,
): Promise<{ status: number; answers: Array<{ address: string; family: number }> }> {
  return new Promise((resolve, reject) => {
    let url: URL;
    try {
      url = new URL(endpoint);
      url.searchParams.set("name", hostname);
      url.searchParams.set("type", rrType);
    } catch {
      reject(new Error(`Invalid public DNS endpoint: ${endpoint}`));
      return;
    }

    let settled = false;
    const finishErr = (err: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      req.destroy();
      reject(err);
    };

    const req = httpsRequest(
      {
        protocol: url.protocol,
        hostname: url.hostname.replace(/^\[|\]$/g, ""),
        port: url.port ? Number(url.port) : 443,
        path: `${url.pathname}${url.search}`,
        method: "GET",
        headers: {
          accept: "application/dns-json",
          "user-agent": DEFAULT_USER_AGENT,
        },
      },
      (res) => {
        const statusCode = res.statusCode ?? 0;
        if (statusCode < 200 || statusCode >= 300) {
          res.resume();
          finishErr(new Error(`Public DNS returned HTTP ${statusCode}`));
          return;
        }
        const chunks: Buffer[] = [];
        let total = 0;
        res.on("data", (chunk: Buffer) => {
          total += chunk.byteLength;
          if (total > 64 * 1024) {
            finishErr(new Error("Public DNS response too large"));
            return;
          }
          chunks.push(chunk);
        });
        res.on("end", () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          try {
            const parsed = JSON.parse(Buffer.concat(chunks).toString("utf8")) as {
              Status?: number;
              Answer?: Array<{ type?: number; data?: string }>;
            };
            const expectedType = rrType === "A" ? 1 : 28;
            const expectedFamily = rrType === "A" ? 4 : 6;
            const answers: Array<{ address: string; family: number }> = [];
            for (const ans of parsed.Answer ?? []) {
              if (ans.type !== expectedType || typeof ans.data !== "string") continue;
              const clean = ans.data.trim();
              if (isIP(clean) === expectedFamily) {
                answers.push({ address: clean, family: expectedFamily });
              }
            }
            resolve({ status: typeof parsed.Status === "number" ? parsed.Status : 0, answers });
          } catch (err) {
            reject(err instanceof Error ? err : new Error(String(err)));
          }
        });
        res.on("error", (err) => finishErr(err));
      },
    );

    const timer = setTimeout(() => {
      finishErr(new Error(`Public DNS request timed out for ${hostname}`));
    }, Math.max(500, timeoutMs));

    req.on("error", (err) => finishErr(err));
    req.end();
  });
}

async function resolveHostnameViaPublicDns(
  hostname: string,
  endpoints: readonly string[],
  timeoutMs: number,
): Promise<Array<{ address: string; family: number }>> {
  const cacheKey = `${endpoints.join(",")}|${hostname}`;
  const cached = dohCache.get(cacheKey);
  if (cached && Date.now() < cached.expiresAtMs) {
    return cached.addresses;
  }

  let lastError: unknown = null;
  for (const endpoint of endpoints) {
    try {
      const aRes = await queryDohJson(endpoint, hostname, "A", Math.min(4_000, timeoutMs));
      if (aRes.status === 3) {
        throw new SafeFetchError(
          "NETWORK_ERROR",
          `DNS lookup failed for ${hostname}: NXDOMAIN`,
          "dns_lookup_failed",
        );
      }
      if (aRes.answers.length > 0) {
        dohCache.set(cacheKey, { addresses: aRes.answers, expiresAtMs: Date.now() + DOH_CACHE_TTL_MS });
        if (dohCache.size > 512) {
          const oldest = dohCache.keys().next().value;
          if (oldest !== undefined) dohCache.delete(oldest);
        }
        return aRes.answers;
      }
      const aaaaRes = await queryDohJson(endpoint, hostname, "AAAA", Math.min(4_000, timeoutMs));
      if (aaaaRes.answers.length > 0) {
        dohCache.set(cacheKey, { addresses: aaaaRes.answers, expiresAtMs: Date.now() + DOH_CACHE_TTL_MS });
        return aaaaRes.answers;
      }
    } catch (error) {
      if (error instanceof SafeFetchError) throw error;
      lastError = error;
    }
  }
  throw new SafeFetchError(
    "NETWORK_ERROR",
    `DNS lookup failed for ${hostname}: ${lastError instanceof Error ? lastError.message : "No public DNS records returned"}`,
    "dns_lookup_failed",
  );
}

async function resolveAndValidateTarget(
  url: URL,
  allowPrivateHosts: boolean,
  options: {
    publicDns?: boolean | string;
    dnsLookup?: (hostname: string) => Promise<Array<{ address: string; family: number }>>;
    remainingMs: number;
    isRedirectHop: boolean;
  },
): Promise<ResolvedTarget | null> {
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new SafeFetchError("INVALID_URL", `Unsupported URL protocol: ${url.protocol}`);
  }
  const hostname = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!hostname) {
    throw new SafeFetchError("INVALID_URL", "Missing URL hostname");
  }

  if (!allowPrivateHosts) {
    if (
      hostname === "localhost" ||
      hostname.endsWith(".localhost") ||
      hostname.endsWith(".local") ||
      hostname.endsWith(".internal")
    ) {
      throw new SafeFetchError(
        "BLOCKED_HOST",
        `Blocked private hostname: ${hostname}`,
        options.isRedirectHop ? "resolved_private_ip" : "literal_private_host",
      );
    }
  }

  const literalFamily = isIP(hostname);
  if (literalFamily === 4 || literalFamily === 6) {
    if (!allowPrivateHosts && isPrivateOrReservedIp(hostname)) {
      throw new SafeFetchError(
        "BLOCKED_HOST",
        `Blocked private IP address: ${hostname}`,
        options.isRedirectHop ? "resolved_private_ip" : "literal_private_host",
      );
    }
    return { address: hostname, family: literalFamily };
  }

  let addresses: Array<{ address: string; family: number }>;
  try {
    if (options.dnsLookup) {
      addresses = await options.dnsLookup(hostname);
    } else {
      const dohEndpoints = resolvePublicDohEndpoints(options.publicDns);
      if (dohEndpoints) {
        addresses = await resolveHostnameViaPublicDns(hostname, dohEndpoints, options.remainingMs);
      } else {
        addresses = await lookup(hostname, { all: true });
      }
    }
  } catch (error) {
    if (error instanceof SafeFetchError) throw error;
    throw new SafeFetchError(
      "NETWORK_ERROR",
      `DNS lookup failed for ${hostname}: ${error instanceof Error ? error.message : String(error)}`,
      "dns_lookup_failed",
    );
  }
  if (!addresses.length) {
    throw new SafeFetchError("NETWORK_ERROR", `No DNS records found for ${hostname}`, "dns_lookup_failed");
  }
  if (!allowPrivateHosts) {
    for (const addr of addresses) {
      if (isPrivateOrReservedIp(addr.address)) {
        throw new SafeFetchError(
          "BLOCKED_HOST",
          `Hostname ${hostname} resolved to blocked address ${addr.address}`,
          "resolved_private_ip",
        );
      }
    }
  }
  const chosen = addresses[0]!;
  return {
    address: chosen.address,
    family: chosen.family === 6 ? 6 : 4,
  };
}

async function readBoundedWebResponse(
  res: Response,
  maxBytes: number,
  deadline: number,
  urlHref: string,
): Promise<{ text: string; truncated: boolean }> {
  if (!res.body) return { text: "", truncated: false };
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  let truncated = false;
  try {
    while (true) {
      const remaining = deadline - Date.now();
      if (remaining <= 0) {
        await reader.cancel();
        throw new SafeFetchError("TIMEOUT", `Request timed out while reading ${urlHref}`);
      }
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > maxBytes) {
          await reader.cancel();
          const keep = maxBytes - (total - value.byteLength);
          if (keep > 0) chunks.push(value.subarray(0, keep));
          truncated = true;
          break;
        }
        chunks.push(value);
      }
    }
  } catch (error) {
    if (error instanceof SafeFetchError) throw error;
    if (error instanceof Error && error.name === "AbortError") {
      throw new SafeFetchError("TIMEOUT", `Request timed out for ${urlHref}`);
    }
    throw new SafeFetchError(
      "NETWORK_ERROR",
      `Network error while reading ${urlHref}: ${error instanceof Error ? error.message : String(error)}`,
    );
  } finally {
    reader.releaseLock();
  }
  return { text: Buffer.concat(chunks).toString("utf8"), truncated };
}

/** How many times `maxBytes` a compressed body may unpack to; only its first `maxBytes` are kept. */
const UNPACK_FACTOR = 4;

/** The text of a page in the character set its headers or its first lines name; UTF-8 when they do not. */
function decoded(body: Buffer, contentType: string | null): string {
  const named = /charset\s*=\s*["']?([\w-]+)/i.exec(contentType ?? "")?.[1];
  const inPage = /<meta[^>]{0,200}charset\s*=\s*["']?([\w-]+)/i.exec(
    body.subarray(0, 2_048).toString("latin1"),
  )?.[1];
  // A page whose first lines read as single bytes is not in UTF-16, whatever they say
  const charset = named ?? (/^utf-?16/i.test(inPage ?? "") ? undefined : inPage);
  if (!charset || /^utf-?8$/i.test(charset)) return body.toString("utf8");
  try {
    return new TextDecoder(charset).decode(body);
  } catch {
    // Not a character set anyone knows
    return body.toString("utf8");
  }
}

/**
 * The body as served, unpacked, however long. Some servers compress it without being asked, and archived
 * copies keep the compression they were saved with. A body cut at `maxBytes` still yields its beginning.
 */
function unpacked(body: Buffer, encoding: string | null, maxBytes: number, urlHref: string): Buffer {
  const name = (encoding ?? "").trim().toLowerCase();
  if (!body.byteLength || !name || name === "identity") return body;
  const limits = { maxOutputLength: maxBytes * UNPACK_FACTOR };
  try {
    if (name === "gzip" || name === "x-gzip" || name === "deflate") {
      const inflate = name === "deflate" ? inflateSync : gunzipSync;
      return inflate(body, { ...limits, finishFlush: constants.Z_SYNC_FLUSH });
    }
    if (name === "br") {
      return brotliDecompressSync(body, { ...limits, finishFlush: constants.BROTLI_OPERATION_FLUSH });
    }
  } catch (error) {
    const tooLarge = (error as NodeJS.ErrnoException).code === "ERR_BUFFER_TOO_LARGE";
    throw new SafeFetchError(
      tooLarge ? "BODY_TOO_LARGE" : "NETWORK_ERROR",
      `Could not decompress the ${name} body of ${urlHref}`,
    );
  }
  throw new SafeFetchError("NETWORK_ERROR", `Unsupported ${name} body from ${urlHref}`);
}

function pinnedNodeRequest(
  url: URL,
  pinned: ResolvedTarget,
  options: {
    method: "GET" | "HEAD";
    headers: Record<string, string>;
    deadline: number;
    maxBytes: number;
  },
): Promise<Pick<SafeFetchResponse, "status" | "headers" | "text" | "truncated">> {
  return new Promise((resolve, reject) => {
    const remainingMs = options.deadline - Date.now();
    if (remainingMs <= 0) {
      reject(new SafeFetchError("TIMEOUT", `Request timed out for ${url.href}`));
      return;
    }

    const isHttps = url.protocol === "https:";
    const requestFn = isHttps ? httpsRequest : httpRequest;
    const hostnameClean = url.hostname.replace(/^\[|\]$/g, "");
    let settled = false;

    const fail = (err: SafeFetchError) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      req.destroy();
      reject(err);
    };

    const req = requestFn(
      {
        protocol: url.protocol,
        hostname: hostnameClean,
        port: url.port ? Number(url.port) : isHttps ? 443 : 80,
        path: `${url.pathname}${url.search}`,
        method: options.method,
        headers: options.headers,
        ...(isHttps && isIP(hostnameClean) === 0 ? { servername: hostnameClean } : {}),
        // Pin socket connection strictly to the already-validated IP (prevents DNS rebinding TOCTOU).
        lookup: ((_host: string, opts: unknown, cb: unknown) => {
          const callback = (typeof opts === "function" ? opts : cb) as (
            err: NodeJS.ErrnoException | null,
            address: string | Array<{ address: string; family: number }>,
            family?: number,
          ) => void;
          const wantsAll =
            typeof opts === "object" && opts !== null && (opts as { all?: boolean }).all === true;
          if (wantsAll) {
            callback(null, [{ address: pinned.address, family: pinned.family }]);
          } else {
            callback(null, pinned.address, pinned.family);
          }
        }) as never,
      },
      (res) => {
        const status = res.statusCode ?? 0;
        const headers = new Headers();
        for (const [k, v] of Object.entries(res.headers)) {
          if (Array.isArray(v)) {
            for (const item of v) headers.append(k, item);
          } else if (typeof v === "string") {
            headers.set(k, v);
          }
        }

        if (options.method === "HEAD" || (status >= 300 && status < 400 && headers.get("location"))) {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            res.on("error", () => {});
            res.destroy();
            req.destroy();
            resolve({ status, headers, text: "", truncated: false });
          }
          return;
        }

        const chunks: Buffer[] = [];
        let total = 0;
        let truncated = false;
        const finish = () => {
          if (settled) return;
          try {
            const encoding = headers.get("content-encoding");
            const body = unpacked(Buffer.concat(chunks), encoding, options.maxBytes, url.href);
            const text = decoded(body.subarray(0, options.maxBytes), headers.get("content-type"));
            settled = true;
            clearTimeout(timer);
            resolve({ status, headers, text, truncated: truncated || body.byteLength > options.maxBytes });
          } catch (error) {
            fail(error as SafeFetchError);
          }
        };

        res.on("data", (chunk: Buffer) => {
          if (settled || truncated) return;
          total += chunk.byteLength;
          if (total > options.maxBytes) {
            const keep = options.maxBytes - (total - chunk.byteLength);
            if (keep > 0) chunks.push(chunk.subarray(0, keep));
            truncated = true;
            res.destroy();
            finish();
            return;
          }
          chunks.push(chunk);
        });

        res.on("end", finish);

        res.on("error", (err) => {
          if (truncated) return;
          fail(new SafeFetchError("NETWORK_ERROR", `Response stream failed for ${url.href}: ${err.message}`));
        });
      },
    );

    const timer = setTimeout(() => {
      fail(new SafeFetchError("TIMEOUT", `Request timed out for ${url.href}`));
    }, remainingMs);

    req.on("error", (err) => {
      fail(new SafeFetchError("NETWORK_ERROR", `Network request failed for ${url.href}: ${err.message}`));
    });

    req.end();
  });
}

export async function safeFetch(
  rawUrl: string,
  options: SafeFetchOptions = {},
): Promise<SafeFetchResponse> {
  const timeoutMs = options.timeoutMs ?? 10_000;
  const maxRedirects = options.maxRedirects ?? 5;
  const maxBytes = options.maxBytes ?? 2 * 1024 * 1024;
  const allowPrivateHosts = options.allowPrivateHosts ?? false;
  const method = options.method ?? "GET";

  let currentUrl: URL;
  try {
    currentUrl = new URL(rawUrl);
  } catch {
    throw new SafeFetchError("INVALID_URL", `Invalid URL: ${rawUrl}`);
  }

  const redirectChain: string[] = [];
  const deadline = Date.now() + timeoutMs;
  const baseHeaders: Record<string, string> = {
    "user-agent": DEFAULT_USER_AGENT,
    accept: "text/html,application/xhtml+xml,application/json,application/xml;q=0.9,*/*;q=0.8",
    ...(options.headers ?? {}),
  };

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const resolved = await resolveAndValidateTarget(currentUrl, allowPrivateHosts, {
      publicDns: options.publicDns,
      dnsLookup: options.dnsLookup,
      remainingMs: Math.max(500, deadline - Date.now()),
      isRedirectHop: hop > 0,
    });
    const remainingMs = deadline - Date.now();
    if (remainingMs <= 0) {
      throw new SafeFetchError("TIMEOUT", `Request timed out for ${currentUrl.href}`);
    }

    let status: number;
    let headers: Headers;
    let text: string;
    let truncated = false;

    if (options.fetchImpl) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), remainingMs);
      try {
        const response = await options.fetchImpl(currentUrl.href, {
          method,
          redirect: "manual",
          signal: controller.signal,
          headers: baseHeaders,
        });
        status = response.status;
        headers = response.headers;
        const isRedirect = status >= 300 && status < 400 && Boolean(headers.get("location"));
        if (method === "HEAD" || isRedirect) {
          void response.body?.cancel().catch(() => {});
          text = "";
        } else {
          ({ text, truncated } = await readBoundedWebResponse(response, maxBytes, deadline, currentUrl.href));
        }
      } catch (error) {
        if (error instanceof SafeFetchError) throw error;
        if (error instanceof Error && error.name === "AbortError") {
          throw new SafeFetchError("TIMEOUT", `Request timed out for ${currentUrl.href}`);
        }
        throw new SafeFetchError(
          "NETWORK_ERROR",
          `Network request failed for ${currentUrl.href}: ${error instanceof Error ? error.message : String(error)}`,
        );
      } finally {
        clearTimeout(timer);
      }
    } else {
      const res = await pinnedNodeRequest(currentUrl, resolved!, {
        method,
        headers: baseHeaders,
        deadline,
        maxBytes,
      });
      ({ status, headers, text, truncated } = res);
    }

    if (status >= 300 && status < 400) {
      const location = headers.get("location");
      if (location) {
        if (hop === maxRedirects) {
          throw new SafeFetchError(
            "TOO_MANY_REDIRECTS",
            `Exceeded maximum redirect hops (${maxRedirects})`,
          );
        }
        redirectChain.push(currentUrl.href);
        try {
          currentUrl = new URL(location, currentUrl);
        } catch {
          throw new SafeFetchError("INVALID_URL", `Invalid redirect location: ${location}`);
        }
        continue;
      }
    }

    return {
      status,
      url: currentUrl.href,
      headers,
      text,
      truncated,
      redirectChain,
    };
  }

  throw new SafeFetchError("TOO_MANY_REDIRECTS", `Exceeded maximum redirect hops (${maxRedirects})`);
}

// Security helpers for the local loopback viewer and optional local Streamable HTTP MCP endpoint.
import { timingSafeEqual } from "node:crypto";
import type { IncomingMessage } from "node:http";

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);

export function verifyBearerToken(
  authHeader: string | undefined,
  expectedToken: string,
): boolean {
  if (!authHeader || !expectedToken) return false;
  const match = authHeader.match(/^Bearer\s+(\S+)$/i);
  if (!match?.[1]) return false;
  const a = Buffer.from(match[1], "utf8");
  const b = Buffer.from(expectedToken, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function isLoopbackBindHost(host: string): boolean {
  const clean = host.trim().toLowerCase();
  return LOOPBACK_HOSTS.has(clean);
}

/** Rejects requests whose Host header points outside loopback (DNS rebinding protection). */
export function isAllowedLocalHostHeader(hostHeader: string | undefined, expectedPort: number): boolean {
  if (!hostHeader) return false;
  const trimmed = hostHeader.trim().toLowerCase();
  // Parse hostname and optional port cleanly (handles [::1]:3478 and 127.0.0.1:3478).
  let hostname: string;
  let portStr: string | null = null;
  if (trimmed.startsWith("[")) {
    const closeIdx = trimmed.indexOf("]");
    if (closeIdx < 0) return false;
    hostname = trimmed.slice(0, closeIdx + 1);
    const rest = trimmed.slice(closeIdx + 1);
    if (rest.startsWith(":")) portStr = rest.slice(1);
    else if (rest.length > 0) return false;
  } else {
    const colon = trimmed.indexOf(":");
    if (colon >= 0) {
      hostname = trimmed.slice(0, colon);
      portStr = trimmed.slice(colon + 1);
    } else {
      hostname = trimmed;
    }
  }
  if (!LOOPBACK_HOSTS.has(hostname)) return false;
  if (portStr !== null && Number(portStr) !== expectedPort) return false;
  return true;
}

/** Rejects cross-origin browser requests to localhost (CSRF protection for /mcp and viewer). */
export function isAllowedLocalOriginHeader(originHeader: string | undefined, expectedPort: number): boolean {
  if (!originHeader) return true; // Non-browser clients (curl, CLI, desktop MCP clients) omit Origin.
  try {
    const parsed = new URL(originHeader);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    if (!LOOPBACK_HOSTS.has(host) && !LOOPBACK_HOSTS.has(`[${host}]`)) return false;
    const port = parsed.port ? Number(parsed.port) : parsed.protocol === "https:" ? 443 : 80;
    return port === expectedPort;
  } catch {
    return false;
  }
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

export function sanitizeExportFilename(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80) || "teardown";
}

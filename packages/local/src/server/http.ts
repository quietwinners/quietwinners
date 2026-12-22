// Hardened local/self-hosted HTTP dashboard, JSON API, report viewer, and Streamable HTTP MCP server.
import { randomBytes } from "node:crypto";
import { existsSync, lstatSync, readFileSync, realpathSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { dirname, extname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import {
  errorOutcome,
  EVIDENCE_UPLOAD_PATH,
  handleMcpMessage,
  MCP_CONTRACT,
  McpToolError,
  normalizeHost,
  SELF_HOSTED_TOOL_NAMES,
  validateToolArguments,
  type McpHeaderReader,
  type McpToolName,
  type McpToolOutcome,
} from "@quietwinners/core";
import {
  getLocaleMessages,
  matchSupportedLocale,
  resolveLocale,
  resolveLocaleFromAcceptLanguage,
  type SupportedLocale,
} from "@quietwinners/renderer/locales";
import {
  DOCUMENT_SCRIPT_CSP_HASH,
  escapeHtml,
  exportTeardownHtml,
  renderDashboardHtml,
  renderSiteResearchHtml,
} from "@quietwinners/renderer/ssr";

import { DEFAULT_VIEWER_HOST, DEFAULT_VIEWER_PORT } from "../config.js";
import { ProvidersConfigError } from "../providers/configStore.js";
import type { LocalRuntime } from "../runtime.js";
import {
  embeddedImages,
  imagePathsOf,
  toDashboardData,
  toSavedTeardown,
  toSiteResearchData,
} from "../viewer/adapt.js";
import {
  applyByokProviderUpdate,
  applySiteDiffArchive,
  buildBootstrapPayload,
  buildPlaybookDetailPayload,
  buildPlaybooksListPayload,
  buildSettingsPayload,
  buildSiteDetailPayload,
  exportLocalPlaybookPayload,
  isValidPlaybookPathId,
  updateUiPreferences,
  validateMutationSiteParam,
} from "./dashboardApi.js";
import {
  checkMutationOrigin,
  checkRequestSecurity,
  constantTimeStringEqual,
  createSessionCookieValue,
  DEFAULT_LOGIN_RATE_LIMIT_MAX,
  DEFAULT_LOGIN_RATE_LIMIT_WINDOW_MS,
  DEFAULT_SESSION_TTL_SECONDS,
  formatSessionSetCookieHeader,
  IpRateLimiter,
  isLoopbackBindHost,
  parseCookieHeader,
  parsePublicOriginUrl,
  parseTrustedProxyConfig,
  resolveClientIp,
  sanitizeExportFilename,
  SESSION_COOKIE_NAME,
  validateAuthToken,
  verifyBearerToken,
  verifySessionCookieValue,
  type ParsedPublicOrigin,
  type ServerSecurityPolicy,
} from "./security.js";
import { answerEvidenceUpload } from "./uploads.js";

const MAX_MCP_BODY_BYTES = 4 * 1024 * 1024;
const MAX_API_BODY_BYTES = 512 * 1024;

const VIEWER_CSP =
  `default-src 'none'; style-src 'unsafe-inline'; script-src ${DOCUMENT_SCRIPT_CSP_HASH}; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`;

const SPA_CSP =
  `default-src 'none'; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; img-src 'self' data:; font-src 'self' data:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`;

const STATIC_MIME_TYPES: Readonly<Record<string, string>> = {
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".txt": "text/plain; charset=utf-8",
};

const SPA_ROOT_ROUTES = new Set([
  "/",
  "/matrix",
  "/brief",
  "/sites",
  "/library",
  "/playbooks",
  "/settings",
]);

const GET_API_PATHS = new Set(["/api/bootstrap", "/api/sites", "/api/playbooks", "/api/settings"]);

const POST_ONLY_API_PATHS = new Set([
  "/api/auth/login",
  "/api/auth/logout",
  "/api/preferences",
  "/api/site-diffs/archive",
  "/api/settings/providers",
]);

export interface LocalHttpServerOptions {
  host?: string;
  port?: number;
  enableMcp?: boolean;
  /** Optional bearer token for /mcp; randomly generated on startup in loopback mode when omitted. */
  mcpToken?: string;
  /** Required (>= 32 chars) when binding to non-loopback; falls back to QUIETWINNERS_AUTH_TOKEN. */
  authToken?: string;
  /** Required (valid http:// or https:// origin) when binding to non-loopback; falls back to QUIETWINNERS_PUBLIC_URL. */
  publicUrl?: string;
  /** Optional environment variable source (defaults to process.env). */
  env?: NodeJS.ProcessEnv;
  /** Optional override for built web SPA directory; pass null to disable SPA and use SSR fallback. */
  webDistDir?: string | null;
  /** Optional auth failure per-IP rate limit maximum attempts across login, /api, and /mcp (defaults to 5). */
  loginRateLimitMax?: number;
  /** Optional auth failure per-IP rate limit window in ms (defaults to 60000). */
  loginRateLimitWindowMs?: number;
  /** Optional trusted reverse-proxy client IP header name (e.g. "x-forwarded-for"); falls back to QUIETWINNERS_TRUSTED_PROXY_HEADER. */
  trustedProxyHeader?: string;
  /** Optional allowlist of trusted reverse-proxy peer IPs; falls back to QUIETWINNERS_TRUSTED_PROXY_IPS. */
  trustedProxyIps?: readonly string[];
}

export interface StartedLocalHttpServer {
  server: Server;
  host: string;
  port: number;
  url: string;
  mcpUrl: string | null;
  mcpToken: string | null;
  mode: "loopback" | "remote";
  close(): Promise<void>;
}

const LOCALE_COOKIE_NAME = "qw_locale";

function resolveRequestLocale(req: IncomingMessage, parsedUrl: URL): SupportedLocale {
  const fromQuery = matchSupportedLocale(parsedUrl.searchParams.get("lang"));
  if (fromQuery) return fromQuery;
  const cookies = parseCookieHeader(req.headers.cookie);
  const fromCookie = matchSupportedLocale(cookies[LOCALE_COOKIE_NAME]);
  if (fromCookie) return fromCookie;
  const acceptHeader = req.headers["accept-language"];
  const headerValue = Array.isArray(acceptHeader) ? acceptHeader[0] : acceptHeader;
  return resolveLocaleFromAcceptLanguage(headerValue);
}

function defaultWebDistDir(): string | null {
  const here = dirname(fileURLToPath(import.meta.url));
  const candidates = [
    resolve(here, "..", "..", "web-dist"),
    resolve(here, "..", "..", "..", "web", "dist"),
  ];
  for (const dir of candidates) {
    if (existsSync(join(dir, "index.html"))) {
      return dir;
    }
  }
  return null;
}

function escapeJsonForScriptTag(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

function sendHtml(res: ServerResponse, status: number, html: string, csp = VIEWER_CSP): void {
  res.writeHead(status, {
    "content-type": "text/html; charset=utf-8",
    "content-security-policy": csp,
    "x-content-type-options": "nosniff",
    "x-frame-options": "DENY",
    "referrer-policy": "no-referrer",
    "cache-control": "no-store",
  });
  res.end(html);
}

function sendJson(
  res: ServerResponse,
  status: number,
  body: unknown,
  extraHeaders: Record<string, string | string[]> = {},
): void {
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "x-content-type-options": "nosniff",
    "cache-control": "no-store",
    ...extraHeaders,
  });
  res.end(body === null ? "" : JSON.stringify(body));
}

function sendMethodNotAllowed(res: ServerResponse, allowed: string): void {
  sendJson(
    res,
    405,
    { error: `Method not allowed. Use ${allowed}.` },
    { allow: allowed },
  );
}

function readRequestBody(req: IncomingMessage, maxBytes: number): Promise<string> {
  return new Promise((resolveBody, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on("data", (chunk: Buffer) => {
      total += chunk.byteLength;
      if (total > maxBytes) {
        reject(new Error("BODY_TOO_LARGE"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolveBody(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

async function readJsonBody(
  req: IncomingMessage,
  maxBytes = MAX_API_BODY_BYTES,
): Promise<{ ok: true; data: Record<string, unknown> } | { ok: false; status: number; error: string }> {
  let raw: string;
  try {
    raw = await readRequestBody(req, maxBytes);
  } catch (err) {
    if (err instanceof Error && err.message === "BODY_TOO_LARGE") {
      return { ok: false, status: 413, error: "Request body exceeds size limit." };
    }
    return { ok: false, status: 400, error: "Could not read request body." };
  }
  if (!raw.trim()) return { ok: true, data: {} };
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return { ok: false, status: 400, error: "Request body must be a JSON object." };
    }
    return { ok: true, data: parsed as Record<string, unknown> };
  } catch {
    return { ok: false, status: 400, error: "Malformed JSON request body." };
  }
}

function headerReader(req: IncomingMessage): McpHeaderReader {
  return {
    get(name: string): string | null {
      const value = req.headers[name.toLowerCase()];
      if (Array.isArray(value)) return value.join(", ");
      return typeof value === "string" ? value : null;
    },
  };
}

function safeDecodeUriComponent(raw: string): string | null {
  try {
    return decodeURIComponent(raw);
  } catch {
    return null;
  }
}

async function dispatchHttpTool(
  runtime: LocalRuntime,
  name: McpToolName,
  args: Record<string, unknown>,
): Promise<McpToolOutcome> {
  const problems = validateToolArguments(name, args);
  if (problems) {
    return errorOutcome(
      "INVALID_ARGUMENTS",
      { fields: problems },
      undefined,
      problems.map((p) => (p.path ? `${p.path}: ${p.problem}` : p.problem)).join("; "),
    );
  }
  try {
    return await runtime.dispatch(name, args);
  } catch (err) {
    if (err instanceof McpToolError) {
      return err.toOutcome();
    }
    throw err;
  }
}

function sendToolOutcomeAsHttpJson(res: ServerResponse, outcome: McpToolOutcome): void {
  if (outcome.type === "ok") {
    sendJson(res, 200, outcome.value);
    return;
  }
  const status =
    outcome.code === "INVALID_ARGUMENTS" || outcome.code === "WATCH_LOCAL_PROJECT_NOT_ALLOWED"
      ? 400
      : outcome.code === "PROJECT_NOT_FOUND" || outcome.code === "PLAYBOOK_NOT_FOUND"
        ? 404
        : outcome.code === "PROJECT_VERSION_CONFLICT"
          ? 409
          : outcome.code === "RATE_LIMITED"
            ? 429
            : outcome.code === "INSUFFICIENT_SCOPE" || outcome.code === "PROJECT_FROZEN"
              ? 403
              : 422;
  sendJson(res, status, {
    error: outcome.message ?? outcome.code,
    code: outcome.code,
    ...(outcome.data ? { data: outcome.data } : {}),
  });
}

function serveStaticAsset(
  res: ServerResponse,
  webDistDir: string,
  pathname: string,
): boolean {
  if (!pathname.startsWith("/assets/")) return false;
  const assetsDir = join(webDistDir, "assets");
  if (!existsSync(assetsDir)) return false;

  const relName = pathname.slice("/assets/".length);
  if (!relName || relName.includes("..") || relName.includes("\\") || relName.includes("\0")) {
    return false;
  }
  const candidate = join(assetsDir, relName);
  try {
    const rootReal = realpathSync(assetsDir);
    const fileReal = realpathSync(candidate);
    const rel = relative(rootReal, fileReal);
    if (!rel || rel.startsWith("..") || isAbsolute(rel)) return false;
    const stat = lstatSync(fileReal);
    if (!stat.isFile()) return false;
    const ext = extname(fileReal).toLowerCase();
    const contentType = STATIC_MIME_TYPES[ext] ?? "application/octet-stream";
    const bytes = readFileSync(fileReal);
    res.writeHead(200, {
      "content-type": contentType,
      "x-content-type-options": "nosniff",
      "cache-control": "public, max-age=31536000, immutable",
    });
    res.end(bytes);
    return true;
  } catch {
    return false;
  }
}

export async function startLocalHttpServer(
  runtime: LocalRuntime,
  options: LocalHttpServerOptions = {},
): Promise<StartedLocalHttpServer> {
  const env = options.env ?? process.env;
  const host = options.host ?? DEFAULT_VIEWER_HOST;
  const requestedPort = options.port ?? DEFAULT_VIEWER_PORT;
  const enableMcp = options.enableMcp === true;
  const loopback = isLoopbackBindHost(host);

  let authToken: string | null = null;
  let publicOrigin: ParsedPublicOrigin | null = null;

  if (!loopback) {
    const rawAuthToken = options.authToken ?? env.QUIETWINNERS_AUTH_TOKEN;
    const rawPublicUrl = options.publicUrl ?? env.QUIETWINNERS_PUBLIC_URL;
    authToken = validateAuthToken(rawAuthToken);
    publicOrigin = parsePublicOriginUrl(rawPublicUrl);

    const missing: string[] = [];
    if (!authToken) {
      missing.push(
        "QUIETWINNERS_AUTH_TOKEN (high-entropy secret with at least 32 non-whitespace characters)",
      );
    }
    if (!publicOrigin) {
      missing.push(
        "QUIETWINNERS_PUBLIC_URL (valid http:// or https:// origin with no path, query, or fragment)",
      );
    }
    if (missing.length > 0) {
      throw new Error(
        `Refusing to bind local viewer to non-loopback address "${host}": non-loopback mode requires ${missing.join(" and ")}.`,
      );
    }
  }

  const mcpToken = enableMcp
    ? loopback
      ? (options.mcpToken?.trim() || randomBytes(32).toString("hex"))
      : (options.mcpToken?.trim() || authToken!)
    : null;

  const sessionSecret = runtime.siteResearch.getOrCreateSecret("http_session_hmac_secret");
  const authRateLimiter = new IpRateLimiter(
    options.loginRateLimitMax ?? DEFAULT_LOGIN_RATE_LIMIT_MAX,
    options.loginRateLimitWindowMs ?? DEFAULT_LOGIN_RATE_LIMIT_WINDOW_MS,
  );
  const trustedProxy = parseTrustedProxyConfig(
    {
      trustedProxyHeader: options.trustedProxyHeader,
      trustedProxyIps: options.trustedProxyIps,
    },
    env,
  );

  const resolvedWebDistDir =
    options.webDistDir === undefined ? defaultWebDistDir() : options.webDistDir;
  const spaTemplate =
    resolvedWebDistDir && existsSync(join(resolvedWebDistDir, "index.html"))
      ? readFileSync(join(resolvedWebDistDir, "index.html"), "utf8")
      : null;

  let boundPort = requestedPort;

  const currentPolicy = (): ServerSecurityPolicy => ({
    mode: loopback ? "loopback" : "remote",
    bindHost: host,
    boundPort,
    authToken,
    publicOrigin,
  });

  const clientIpOf = (req: IncomingMessage): string => resolveClientIp(req, trustedProxy);

  const sendRateLimited = (res: ServerResponse, retryAfterSeconds: number): void => {
    sendJson(
      res,
      429,
      { error: "Too many failed authentication attempts. Try again later." },
      { "retry-after": String(retryAfterSeconds) },
    );
  };

  const hasAuthCredentials = (req: IncomingMessage): boolean => {
    if (typeof req.headers.authorization === "string" && req.headers.authorization.trim()) {
      return true;
    }
    const cookies = parseCookieHeader(
      typeof req.headers.cookie === "string" ? req.headers.cookie : undefined,
    );
    return Boolean(cookies[SESSION_COOKIE_NAME]);
  };

  const verifyRemoteCredentials = (req: IncomingMessage): boolean => {
    if (loopback) return true;
    if (!authToken) return false;
    const authHeader =
      typeof req.headers.authorization === "string" ? req.headers.authorization : undefined;
    if (verifyBearerToken(authHeader, authToken)) return true;
    const cookies = parseCookieHeader(
      typeof req.headers.cookie === "string" ? req.headers.cookie : undefined,
    );
    return verifySessionCookieValue(cookies[SESSION_COOKIE_NAME], sessionSecret, authToken);
  };

  /**
   * Enforces authentication and unified failure rate limiting on protected endpoints (/api/*, /teardowns/*).
   * Returns true if authenticated, or writes 429/401 and returns false.
   */
  const requireAuthenticated = (req: IncomingMessage, res: ServerResponse): boolean => {
    if (loopback) return true;
    const clientIp = clientIpOf(req);
    const rate = authRateLimiter.check(clientIp);
    if (!rate.allowed) {
      sendRateLimited(res, rate.retryAfterSeconds);
      return false;
    }
    if (verifyRemoteCredentials(req)) {
      return true;
    }
    authRateLimiter.recordFailure(clientIp);
    sendJson(res, 401, { error: "Authentication required." });
    return false;
  };

  /**
   * Checks authentication for non-401 endpoints (/api/auth/status, SPA shell).
   * Rate-limits and records failures whenever credentials (Bearer or session cookie) are presented.
   */
  const inspectOptionalAuth = (
    req: IncomingMessage,
    res: ServerResponse,
  ): { ok: true; authenticated: boolean } | { ok: false } => {
    if (loopback) return { ok: true, authenticated: true };
    if (!hasAuthCredentials(req)) {
      return { ok: true, authenticated: false };
    }
    const clientIp = clientIpOf(req);
    const rate = authRateLimiter.check(clientIp);
    if (!rate.allowed) {
      sendRateLimited(res, rate.retryAfterSeconds);
      return { ok: false };
    }
    if (verifyRemoteCredentials(req)) {
      return { ok: true, authenticated: true };
    }
    authRateLimiter.recordFailure(clientIp);
    return { ok: true, authenticated: false };
  };

  const renderSpaShell = (
    req: IncomingMessage,
    parsedUrl: URL,
    res: ServerResponse,
    status: number,
    authenticated: boolean,
  ): void => {
    if (!spaTemplate) {
      if (!authenticated) {
        sendJson(res, 401, { error: "Authentication required." });
        return;
      }
      const locale = resolveRequestLocale(req, parsedUrl);
      const messages = getLocaleMessages(locale);
      sendHtml(
        res,
        status,
        renderDashboardHtml(
          toDashboardData({
            sites: runtime.siteResearch.listSites(),
            teardowns: runtime.siteResearch.listTeardowns(),
          }),
          { locale, messages },
        ),
        VIEWER_CSP,
      );
      return;
    }

    const initialState = authenticated
      ? {
          authRequired: !loopback,
          authenticated: true,
          sites: runtime.siteResearch.listSites().map((s) => s.host),
        }
      : {
          authRequired: true,
          authenticated: false,
        };
    const scriptTag = `<script id="qw-initial-state" type="application/json">${escapeJsonForScriptTag(initialState)}</script>`;
    const html = spaTemplate.includes("</body>")
      ? spaTemplate.replace("</body>", `${scriptTag}</body>`)
      : `${spaTemplate}${scriptTag}`;
    sendHtml(res, status, html, SPA_CSP);
  };

  const server = createServer(async (req, res) => {
    try {
      const policy = currentPolicy();
      const method = (req.method ?? "GET").toUpperCase();
      const baseOrigin = publicOrigin ? publicOrigin.origin : `http://127.0.0.1:${boundPort}`;
      const rawReqUrl = req.url ?? "/";
      let parsedUrl: URL;
      try {
        if (rawReqUrl.startsWith("//")) {
          throw new Error("Protocol-relative request target is not allowed.");
        }
        parsedUrl = new URL(rawReqUrl, baseOrigin);
        if (parsedUrl.origin !== baseOrigin) {
          throw new Error("Cross-origin request target is not allowed.");
        }
      } catch {
        sendJson(res, 400, { error: "Malformed request URL." });
        return;
      }
      const pathname = parsedUrl.pathname;

      const sec = checkRequestSecurity(req, policy, {
        allowLoopbackHealthProbe: method === "GET" && pathname === "/health",
      });
      if (!sec.ok) {
        sendJson(res, 403, { error: sec.reason });
        return;
      }
      // 1. Minimal health check: strictly { "ok": true } with zero host/version/config leakage.
      if (pathname === "/health") {
        if (method !== "GET") {
          sendMethodNotAllowed(res, "GET");
          return;
        }
        sendJson(res, 200, { ok: true });
        return;
      }

      // 2. Public static assets needed for the web app and its login screen.
      if (method === "GET" && resolvedWebDistDir && pathname.startsWith("/assets/")) {
        if (serveStaticAsset(res, resolvedWebDistDir, pathname)) {
          return;
        }
        sendJson(res, 404, { error: "Asset not found" });
        return;
      }

      // 3. Streamable HTTP MCP endpoint: POST only, constant-time Bearer token required.
      if (pathname === "/mcp") {
        if (!enableMcp || !mcpToken) {
          sendJson(res, 404, {
            error: "Local HTTP MCP endpoint is disabled; pass --mcp to enable it.",
          });
          return;
        }
        if (method !== "POST") {
          sendMethodNotAllowed(res, "POST");
          return;
        }
        const clientIp = clientIpOf(req);
        const mcpRate = authRateLimiter.check(clientIp);
        if (!mcpRate.allowed) {
          sendRateLimited(res, mcpRate.retryAfterSeconds);
          return;
        }
        const authHeader =
          typeof req.headers.authorization === "string" ? req.headers.authorization : undefined;
        if (!verifyBearerToken(authHeader, mcpToken)) {
          authRateLimiter.recordFailure(clientIp);
          res.writeHead(401, {
            "content-type": "application/json; charset=utf-8",
            "www-authenticate": 'Bearer realm="quietwinners-local-mcp"',
            "cache-control": "no-store",
          });
          res.end(
            JSON.stringify({
              error: "Unauthorized: pass a valid Authorization: Bearer <token> header.",
            }),
          );
          return;
        }
        let body: string;
        try {
          body = await readRequestBody(req, MAX_MCP_BODY_BYTES);
        } catch (err) {
          if (err instanceof Error && err.message === "BODY_TOO_LARGE") {
            sendJson(res, 413, { error: "Request body exceeds 4 MiB limit." });
            return;
          }
          throw err;
        }
        // A self-hosted server lists only its own tools, with instructions written for them.
        const reply = await handleMcpMessage(body, runtime.dispatch, {
          headers: headerReader(req),
          instructions: MCP_CONTRACT.localInstructions,
          tools: SELF_HOSTED_TOOL_NAMES,
          selfHosted: true,
        });
        if (reply.body === null) {
          res.writeHead(reply.status);
          res.end();
        } else {
          sendJson(res, reply.status, reply.body);
        }
        return;
      }

      // 4. Auth status & session login/logout API endpoints.
      if (pathname === "/api/auth/status") {
        if (method !== "GET") {
          sendMethodNotAllowed(res, "GET");
          return;
        }
        const authCheck = inspectOptionalAuth(req, res);
        if (!authCheck.ok) return;
        sendJson(res, 200, {
          authRequired: !loopback,
          authenticated: authCheck.authenticated,
          mode: policy.mode,
        });
        return;
      }

      if (pathname === "/api/auth/login") {
        if (method !== "POST") {
          sendMethodNotAllowed(res, "POST");
          return;
        }
        const originCheck = checkMutationOrigin(req, policy);
        if (!originCheck.ok) {
          sendJson(res, 403, { error: originCheck.reason });
          return;
        }
        const clientIp = clientIpOf(req);
        const rate = authRateLimiter.check(clientIp);
        if (!rate.allowed) {
          sendRateLimited(res, rate.retryAfterSeconds);
          return;
        }
        if (loopback || !authToken) {
          sendJson(res, 200, { ok: true, mode: "loopback" });
          return;
        }
        const parsed = await readJsonBody(req, 16 * 1024);
        if (!parsed.ok) {
          sendJson(res, parsed.status, { error: parsed.error });
          return;
        }
        const submitted = typeof parsed.data.token === "string" ? parsed.data.token.trim() : "";
        if (!constantTimeStringEqual(submitted, authToken)) {
          authRateLimiter.recordFailure(clientIp);
          sendJson(res, 401, { error: "Invalid access token." });
          return;
        }
        const cookieVal = createSessionCookieValue(sessionSecret, authToken);
        const setCookie = formatSessionSetCookieHeader(cookieVal, {
          isHttps: Boolean(publicOrigin?.isHttps),
          maxAgeSeconds: DEFAULT_SESSION_TTL_SECONDS,
        });
        sendJson(res, 200, { ok: true }, { "set-cookie": setCookie });
        return;
      }

      if (pathname === "/api/auth/logout") {
        if (method !== "POST") {
          sendMethodNotAllowed(res, "POST");
          return;
        }
        const originCheck = checkMutationOrigin(req, policy);
        if (!originCheck.ok) {
          sendJson(res, 403, { error: originCheck.reason });
          return;
        }
        const clearCookie = formatSessionSetCookieHeader("", {
          isHttps: Boolean(publicOrigin?.isHttps),
          maxAgeSeconds: 0,
        });
        sendJson(res, 200, { ok: true }, { "set-cookie": clearCookie });
        return;
      }

      // 5. One-time links that take screenshots from the user's own agent. The token in the address is
      // the credential, and it cannot be guessed.
      if (pathname.startsWith(EVIDENCE_UPLOAD_PATH)) {
        await answerEvidenceUpload(req, res, runtime.evidenceImages);
        return;
      }

      // 6. Protected JSON API routes backing the local web dashboard.
      if (pathname.startsWith("/api/")) {
        // Enforce POST-only BEFORE auth/origin checks so non-POST on mutation routes always yields 405.
        const isPostOnlyRoute =
          POST_ONLY_API_PATHS.has(pathname) ||
          /^\/api\/projects\/[^/]+\/(update|dispositions|logs)$/.test(pathname) ||
          /^\/api\/sites\/[^/]+\/(query|compare)$/.test(pathname);
        if (isPostOnlyRoute && method !== "POST") {
          sendMethodNotAllowed(res, "POST");
          return;
        }

        const isDualMethodRoute = pathname === "/api/projects";
        if (isDualMethodRoute && method !== "GET" && method !== "POST") {
          sendMethodNotAllowed(res, "GET, POST");
          return;
        }

        // Unknown /api paths are 404 for every method, so a removed route never looks like a wrong method.
        const isGetRoute =
          GET_API_PATHS.has(pathname) ||
          /^\/api\/sites\/[^/]+$/.test(pathname) ||
          /^\/api\/teardowns\/[^/]+(\/media\/[^/]+)?$/.test(pathname) ||
          /^\/api\/playbooks\/[^/]+(\/export)?$/.test(pathname);
        if (!isPostOnlyRoute && !isDualMethodRoute && !isGetRoute) {
          sendJson(res, 404, { error: "API route not found." });
          return;
        }

        if (!isPostOnlyRoute && !isDualMethodRoute && method !== "GET") {
          sendMethodNotAllowed(res, "GET");
          return;
        }

        if (method === "POST") {
          const originCheck = checkMutationOrigin(req, policy);
          if (!originCheck.ok) {
            sendJson(res, 403, { error: originCheck.reason });
            return;
          }
        }

        if (!requireAuthenticated(req, res)) {
          return;
        }

        // ---- GET routes ----
        if (method === "GET" && pathname === "/api/bootstrap") {
          const data = await buildBootstrapPayload(runtime, !loopback);
          sendJson(res, 200, data);
          return;
        }

        if (method === "GET" && pathname === "/api/projects") {
          const out = await dispatchHttpTool(runtime, "get_my_projects", {
            include_matrix: true,
            logs_limit: 50,
          });
          sendToolOutcomeAsHttpJson(res, out);
          return;
        }

        if (method === "GET" && pathname === "/api/sites") {
          const bootstrap = await buildBootstrapPayload(runtime, !loopback);
          sendJson(res, 200, {
            sites: bootstrap.sites,
            teardowns: bootstrap.teardowns,
            referencesByHost: bootstrap.referencesByHost,
          });
          return;
        }

        const apiSiteMatch = pathname.match(/^\/api\/sites\/([^/]+)$/);
        if (method === "GET" && apiSiteMatch?.[1]) {
          let hostParam: string;
          try {
            hostParam = decodeURIComponent(apiSiteMatch[1]);
          } catch {
            sendJson(res, 400, { error: "Invalid site hostname" });
            return;
          }
          const detail = await buildSiteDetailPayload(runtime, hostParam);
          if (!detail) {
            sendJson(res, 404, { error: "No local records found for this site." });
            return;
          }
          sendJson(res, 200, detail);
          return;
        }

        const apiTeardownMatch = pathname.match(/^\/api\/teardowns\/([^/]+)$/);
        if (method === "GET" && apiTeardownMatch?.[1]) {
          const id = safeDecodeUriComponent(apiTeardownMatch[1]);
          const teardown = id === null ? null : runtime.siteResearch.getTeardownById(id);
          if (!teardown) {
            sendJson(res, 404, { error: "Teardown not found." });
            return;
          }
          const evidence = await runtime.siteResearch.getEvidence(teardown.host);
          sendJson(res, 200, { teardown: toSavedTeardown(teardown, evidence) });
          return;
        }

        // An image is served with the report that shows it, never by its name alone.
        const apiMediaMatch = pathname.match(/^\/api\/teardowns\/([^/]+)\/(media\/[^/]+)$/);
        if (method === "GET" && apiMediaMatch?.[1] && apiMediaMatch[2]) {
          const id = safeDecodeUriComponent(apiMediaMatch[1]);
          const teardown = id === null ? null : runtime.siteResearch.getTeardownById(id);
          const image =
            teardown && imagePathsOf(teardown).includes(apiMediaMatch[2])
              ? await runtime.evidenceImages.read(apiMediaMatch[2])
              : null;
          if (!image) {
            sendJson(res, 404, { error: "Image not found." });
            return;
          }
          res.writeHead(200, {
            "content-type": image.contentType,
            "content-security-policy": "default-src 'none'; sandbox",
            "x-content-type-options": "nosniff",
            "cache-control": "private, no-store",
          });
          res.end(image.bytes);
          return;
        }

        if (method === "GET" && pathname === "/api/playbooks") {
          sendJson(res, 200, await buildPlaybooksListPayload(runtime));
          return;
        }

        const apiPlaybookExportMatch = pathname.match(/^\/api\/playbooks\/([^/]+)\/export$/);
        if (method === "GET" && apiPlaybookExportMatch?.[1]) {
          const pbId = safeDecodeUriComponent(apiPlaybookExportMatch[1]);
          if (pbId === null || !isValidPlaybookPathId(pbId)) {
            sendJson(res, 400, { error: "Invalid playbook ID." });
            return;
          }
          const rawFormat = (parsedUrl.searchParams.get("format") ?? "yaml").trim().toLowerCase();
          if (rawFormat !== "yaml" && rawFormat !== "md") {
            sendJson(res, 400, {
              error: "Unsupported export format. Use format=yaml or format=md.",
            });
            return;
          }
          const exported = await exportLocalPlaybookPayload(runtime, pbId, rawFormat);
          if (!exported) {
            sendJson(res, 404, { error: "Local playbook not found." });
            return;
          }
          const ext = rawFormat === "md" ? ".md" : ".yaml";
          const stem = exported.fileName.replace(/\.(?:ya?ml|md)$/i, "");
          const safeStem = sanitizeExportFilename(stem);
          const finalStem =
            safeStem === "teardown" && stem.toLowerCase() !== "teardown" ? "playbook" : safeStem;
          res.writeHead(200, {
            "content-type":
              rawFormat === "md"
                ? "text/markdown; charset=utf-8"
                : "application/yaml; charset=utf-8",
            "content-disposition": `attachment; filename="${finalStem}${ext}"`,
            "content-security-policy": "default-src 'none'; sandbox",
            "x-content-type-options": "nosniff",
            "cache-control": "no-store",
          });
          res.end(exported.content);
          return;
        }

        const apiPlaybookMatch = pathname.match(/^\/api\/playbooks\/([^/]+)$/);
        if (method === "GET" && apiPlaybookMatch?.[1]) {
          const pbId = safeDecodeUriComponent(apiPlaybookMatch[1]);
          if (pbId === null || !isValidPlaybookPathId(pbId)) {
            sendJson(res, 400, { error: "Invalid playbook ID." });
            return;
          }
          const detail = await buildPlaybookDetailPayload(runtime, pbId);
          if (!detail) {
            sendJson(res, 404, { error: "Local playbook not found." });
            return;
          }
          sendJson(res, 200, detail);
          return;
        }

        if (method === "GET" && pathname === "/api/settings") {
          try {
            const payload = await buildSettingsPayload(runtime, env);
            sendJson(res, 200, payload);
          } catch (err) {
            // A providers.json that fails validation is the user's to fix: say what is wrong.
            if (err instanceof ProvidersConfigError) {
              sendJson(res, 400, { error: err.message });
              return;
            }
            throw err;
          }
          return;
        }

        // ---- POST mutation / query / settings routes ----
        if (method === "POST") {
          const parsed = await readJsonBody(req);
          if (!parsed.ok) {
            sendJson(res, parsed.status, { error: parsed.error });
            return;
          }
          const body = parsed.data;

          if (pathname === "/api/preferences") {
            const nextPrefs = updateUiPreferences(runtime, body);
            sendJson(res, 200, nextPrefs);
            return;
          }

          if (pathname === "/api/projects") {
            const { color, ...projectArgs } = body;
            const out = await dispatchHttpTool(runtime, "save_my_project", {
              ...projectArgs,
              updated_via: "user_ui",
            });
            if (
              out.type === "ok" &&
              typeof color === "string" &&
              /^#[0-9a-fA-F]{6}$/.test(color) &&
              typeof out.value.project_id === "string"
            ) {
              const currentPrefs = updateUiPreferences(runtime, {});
              updateUiPreferences(runtime, {
                activeProjectId: out.value.project_id,
                projectColors: {
                  ...currentPrefs.projectColors,
                  [out.value.project_id]: color,
                },
              });
            }
            sendToolOutcomeAsHttpJson(res, out);
            return;
          }

          const projUpdateMatch = pathname.match(/^\/api\/projects\/([^/]+)\/update$/);
          if (projUpdateMatch?.[1]) {
            const projectId = safeDecodeUriComponent(projUpdateMatch[1]);
            if (projectId === null) {
              sendJson(res, 400, { error: "Invalid project ID path parameter." });
              return;
            }
            const out = await dispatchHttpTool(runtime, "save_my_project", {
              ...body,
              project_id: projectId,
              updated_via: "user_ui",
            });
            sendToolOutcomeAsHttpJson(res, out);
            return;
          }

          const projDispMatch = pathname.match(/^\/api\/projects\/([^/]+)\/dispositions$/);
          if (projDispMatch?.[1]) {
            const projectId = safeDecodeUriComponent(projDispMatch[1]);
            if (projectId === null) {
              sendJson(res, 400, { error: "Invalid project ID path parameter." });
              return;
            }
            const site = validateMutationSiteParam(body.site);
            if (!site) {
              sendJson(res, 400, { error: "Provide a valid public website domain." });
              return;
            }
            const status = typeof body.status === "string" ? body.status : "core_rival";
            const out = await dispatchHttpTool(runtime, "save_my_project", {
              project_id: projectId,
              dispositions: [
                {
                  site,
                  status,
                  ...(typeof body.reason === "string" && body.reason.trim()
                    ? { reason: body.reason.trim() }
                    : {}),
                },
              ],
              updated_via: "user_ui",
            });
            sendToolOutcomeAsHttpJson(res, out);
            return;
          }

          const projLogMatch = pathname.match(/^\/api\/projects\/([^/]+)\/logs$/);
          if (projLogMatch?.[1]) {
            const projectId = safeDecodeUriComponent(projLogMatch[1]);
            if (projectId === null) {
              sendJson(res, 400, { error: "Invalid project ID path parameter." });
              return;
            }
            const out = await dispatchHttpTool(runtime, "save_my_project", {
              project_id: projectId,
              append_logs: [body],
              updated_via: "user_ui",
            });
            sendToolOutcomeAsHttpJson(res, out);
            return;
          }

          const siteQueryMatch = pathname.match(/^\/api\/sites\/([^/]+)\/query$/);
          if (siteQueryMatch?.[1]) {
            const hostParam = safeDecodeUriComponent(siteQueryMatch[1]);
            if (hostParam === null) {
              sendJson(res, 400, { error: "Invalid site hostname path parameter." });
              return;
            }
            const out = await dispatchHttpTool(runtime, "query_site_data", {
              host: hostParam,
              questions: Array.isArray(body.questions) ? body.questions : [],
              ...(typeof body.params === "object" && body.params !== null
                ? { params: body.params }
                : {}),
              ...(typeof body.max_credits === "number" ? { max_credits: body.max_credits } : {}),
            });
            sendToolOutcomeAsHttpJson(res, out);
            return;
          }

          const siteCompareMatch = pathname.match(/^\/api\/sites\/([^/]+)\/compare$/);
          if (siteCompareMatch?.[1]) {
            const hostParam = safeDecodeUriComponent(siteCompareMatch[1]);
            if (hostParam === null) {
              sendJson(res, 400, { error: "Invalid site hostname path parameter." });
              return;
            }
            const diffs = runtime.siteResearch.recordLocalComparisonDiffs(hostParam);
            sendJson(res, 200, { recordedDiffs: diffs.length, diffs });
            return;
          }

          if (pathname === "/api/site-diffs/archive") {
            const archived = applySiteDiffArchive(runtime, body);
            if (!archived.ok) {
              sendJson(res, archived.status, { error: archived.error });
              return;
            }
            sendJson(res, 200, archived.result);
            return;
          }

          if (pathname === "/api/settings/providers") {
            const updated = await applyByokProviderUpdate(runtime, body, env);
            if (!updated.ok) {
              sendJson(res, updated.status, { error: updated.error });
              return;
            }
            sendJson(res, 200, updated.settings);
            return;
          }
        }

        sendJson(res, 404, { error: "API route not found." });
        return;
      }

      // 7. Teardown reports: a page of the web app, and the whole report as one HTML document to
      // download (/export), to print (/print), or to read when there is no web app.
      const teardownMatch = pathname.match(/^\/teardowns\/([^/]+?)(?:\/(export|print))?\/?$/);
      if (method === "GET" && teardownMatch?.[1]) {
        const document = teardownMatch[2];
        if (spaTemplate && !document) {
          const authCheck = inspectOptionalAuth(req, res);
          if (!authCheck.ok) return;
          if (!authCheck.authenticated) {
            renderSpaShell(req, parsedUrl, res, 200, false);
            return;
          }
        } else if (!requireAuthenticated(req, res)) {
          return;
        }
        const id = safeDecodeUriComponent(teardownMatch[1]);
        const teardown = id === null ? null : runtime.siteResearch.getTeardownById(id);
        if (!teardown) {
          sendHtml(
            res,
            id === null ? 400 : 404,
            `<!doctype html><html><body><h1>Teardown not found</h1><p><a href="/">Back to dashboard</a></p></body></html>`,
          );
          return;
        }
        if (spaTemplate && !document) {
          renderSpaShell(req, parsedUrl, res, 200, true);
          return;
        }
        const evidence = await runtime.siteResearch.getEvidence(teardown.host);
        const language = resolveLocale(parsedUrl.searchParams.get("lang") ?? teardown.language);
        const messages = getLocaleMessages(language);
        const html = exportTeardownHtml(toSavedTeardown(teardown, evidence), {
          language,
          messages,
          images: await embeddedImages(teardown, runtime.evidenceImages),
          ...(document
            ? {}
            : { back: { href: "/", label: messages["viewer.dashboardTitle"] ?? "" } }),
        });
        if (document === "export") {
          const filename = `${sanitizeExportFilename(teardown.host)}-${sanitizeExportFilename(teardown.id.slice(0, 8))}.html`;
          res.writeHead(200, {
            "content-type": "text/html; charset=utf-8",
            "content-disposition": `attachment; filename="${filename}"`,
            "content-security-policy": VIEWER_CSP,
            "x-content-type-options": "nosniff",
            "cache-control": "no-store",
          });
          res.end(html);
          return;
        }
        sendHtml(res, 200, html);
        return;
      }

      // 8. Site detail route: keep strict 404 escaping for unknown/malformed hosts, serve SPA for known sites.
      const siteMatch = pathname.match(/^\/sites\/([^/]+)\/?$/);
      if (method === "GET" && siteMatch?.[1]) {
        const authCheck = inspectOptionalAuth(req, res);
        if (!authCheck.ok) return;
        if (!authCheck.authenticated) {
          renderSpaShell(req, parsedUrl, res, 200, false);
          return;
        }
        const rawHost = safeDecodeUriComponent(siteMatch[1]);
        if (rawHost === null) {
          sendHtml(
            res,
            400,
            `<!doctype html><html><body><h1>Invalid site path</h1><p><a href="/">Back to dashboard</a></p></body></html>`,
          );
          return;
        }
        const normalizedHost = normalizeHost(rawHost) ?? rawHost.trim().toLowerCase();
        const canonicalHost = runtime.siteResearch.resolveCanonicalHost(normalizedHost);
        const [findings, evidence] = await Promise.all([
          runtime.siteResearch.getFindings(canonicalHost),
          runtime.siteResearch.getEvidence(canonicalHost),
        ]);
        const plans = runtime.siteResearch.listPlans(canonicalHost);
        const teardowns = runtime.siteResearch.listTeardowns(canonicalHost);
        const diffs = runtime.siteResearch.listSiteDiffs({
          host: canonicalHost,
          includeArchived: true,
          limit: 1,
        });
        const hasDisposition = runtime.siteResearch
          .listAllProjectDispositions()
          .some((d) => d.host === canonicalHost);
        if (
          !findings.length &&
          !evidence.length &&
          !plans.length &&
          !teardowns.length &&
          !diffs.length &&
          !hasDisposition
        ) {
          sendHtml(
            res,
            404,
            `<!doctype html><html><body><h1>Site not found</h1><p>No local site research records found for ${escapeHtml(rawHost.toLowerCase())}.</p><p><a href="/">Back to dashboard</a></p></body></html>`,
          );
          return;
        }
        if (spaTemplate) {
          renderSpaShell(req, parsedUrl, res, 200, true);
          return;
        }
        const locale = resolveRequestLocale(req, parsedUrl);
        const messages = getLocaleMessages(locale);
        const html = renderSiteResearchHtml(
          toSiteResearchData({
            host: canonicalHost,
            registry: runtime.registry,
            findings,
            evidence,
            plans,
            teardowns,
          }),
          { locale, messages },
        );
        sendHtml(res, 200, html);
        return;
      }

      // 9. SPA routes (/, /matrix, /brief, /sites, /library, /playbooks[/id], /settings).
      const cleanPath = pathname.replace(/\/+$/, "") || "/";
      if (
        method === "GET" &&
        (SPA_ROOT_ROUTES.has(cleanPath) || /^\/playbooks\/[^/]+$/.test(cleanPath))
      ) {
        const authCheck = inspectOptionalAuth(req, res);
        if (!authCheck.ok) return;
        renderSpaShell(req, parsedUrl, res, 200, authCheck.authenticated);
        return;
      }

      sendHtml(
        res,
        404,
        `<!doctype html><html><body><h1>Not found</h1><p><a href="/">Back to dashboard</a></p></body></html>`,
      );
    } catch (error) {
      if (!res.headersSent) {
        sendJson(res, 500, {
          error: error instanceof Error ? error.message : "Internal server error",
        });
      } else if (!res.writableEnded) {
        res.end();
      }
    }
  });

  await new Promise<void>((resolveListen, reject) => {
    server.once("error", reject);
    server.listen(requestedPort, host, () => {
      server.off("error", reject);
      const addr = server.address();
      if (addr && typeof addr === "object") {
        boundPort = addr.port;
      }
      resolveListen();
    });
  });

  const displayHost = host.includes(":") && !host.startsWith("[") ? `[${host}]` : host;
  const url = publicOrigin ? publicOrigin.origin : `http://${displayHost}:${boundPort}`;
  runtime.serveViewer(url);

  return {
    server,
    host,
    port: boundPort,
    url,
    mcpUrl: enableMcp ? `${url}/mcp` : null,
    mcpToken,
    mode: loopback ? "loopback" : "remote",
    close() {
      return new Promise((resolveClose, reject) => {
        server.close((err) => (err ? reject(err) : resolveClose()));
      });
    },
  };
}

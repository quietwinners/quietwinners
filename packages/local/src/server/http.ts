// Localhost-only web viewer and optional local Streamable HTTP MCP server.
import { randomBytes } from "node:crypto";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";

import { handleMcpMessage, type McpHeaderReader } from "@quietwinners/core";
import type { ConnectionStatus } from "@quietwinners/renderer";
import {
  escapeHtml,
  exportTeardownHtml,
  getRendererCss,
  renderDashboardHtml,
  renderSiteResearchHtml,
  STANDALONE_SCRIPT_CSP_HASH,
} from "@quietwinners/renderer/ssr";

import { DEFAULT_VIEWER_HOST, DEFAULT_VIEWER_PORT } from "../config.js";
import type { LocalRuntime } from "../runtime.js";
import { toDashboardData, toRendererTeardown, toSiteResearchData } from "../viewer/adapt.js";
import {
  checkLocalRequestSecurity,
  isLoopbackBindHost,
  sanitizeExportFilename,
  verifyBearerToken,
} from "./security.js";

const MAX_MCP_BODY_BYTES = 4 * 1024 * 1024;
const VIEWER_CSP =
  `default-src 'none'; style-src 'unsafe-inline'; script-src ${STANDALONE_SCRIPT_CSP_HASH}; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`;

export interface LocalHttpServerOptions {
  host?: string;
  port?: number;
  enableMcp?: boolean;
  /** Optional bearer token for /mcp; randomly generated on startup when omitted. */
  mcpToken?: string;
}

export interface StartedLocalHttpServer {
  server: Server;
  host: string;
  port: number;
  url: string;
  mcpUrl: string | null;
  mcpToken: string | null;
  close(): Promise<void>;
}

function sendHtml(res: ServerResponse, status: number, html: string): void {
  res.writeHead(status, {
    "content-type": "text/html; charset=utf-8",
    "content-security-policy": VIEWER_CSP,
    "x-content-type-options": "nosniff",
    "x-frame-options": "DENY",
    "referrer-policy": "no-referrer",
  });
  res.end(html);
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "x-content-type-options": "nosniff",
    "cache-control": "no-store",
  });
  res.end(body === null ? "" : JSON.stringify(body));
}

function readRequestBody(req: IncomingMessage, maxBytes: number): Promise<string> {
  return new Promise((resolve, reject) => {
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
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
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

function connectionStatusOf(runtime: LocalRuntime): ConnectionStatus {
  const connected = runtime.remote.isConnected();
  return {
    connected,
    label: connected ? "Quiet Winners connected" : "Offline local mode",
    serverUrl: connected ? runtime.config.apiUrl : null,
  };
}

export async function startLocalHttpServer(
  runtime: LocalRuntime,
  options: LocalHttpServerOptions = {},
): Promise<StartedLocalHttpServer> {
  const host = options.host ?? DEFAULT_VIEWER_HOST;
  const requestedPort = options.port ?? DEFAULT_VIEWER_PORT;
  const enableMcp = options.enableMcp === true;
  const mcpToken = enableMcp
    ? (options.mcpToken?.trim() || randomBytes(32).toString("hex"))
    : null;

  if (!isLoopbackBindHost(host)) {
    throw new Error(
      `Refusing to bind local viewer to non-loopback address "${host}". Use 127.0.0.1, localhost, or ::1.`,
    );
  }

  let boundPort = requestedPort;

  const server = createServer(async (req, res) => {
    const sec = checkLocalRequestSecurity(req, boundPort);
    if (!sec.ok) {
      sendJson(res, 403, { error: sec.reason });
      return;
    }

    const method = (req.method ?? "GET").toUpperCase();
    const parsedUrl = new URL(req.url ?? "/", `http://127.0.0.1:${boundPort}`);
    const pathname = parsedUrl.pathname;

    try {
      if (method === "GET" && pathname === "/health") {
        sendJson(res, 200, { ok: true, mcp: enableMcp });
        return;
      }

      if (method === "GET" && pathname === "/styles.css") {
        res.writeHead(200, {
          "content-type": "text/css; charset=utf-8",
          "x-content-type-options": "nosniff",
        });
        res.end(getRendererCss());
        return;
      }

      if (pathname === "/mcp") {
        if (!enableMcp || !mcpToken) {
          sendJson(res, 404, {
            error: "Local HTTP MCP endpoint is disabled; pass --mcp to enable it.",
          });
          return;
        }
        if (method !== "POST") {
          sendJson(res, 405, {
            error: "Method not allowed; send POST JSON-RPC requests to /mcp.",
          });
          return;
        }
        const authHeader =
          typeof req.headers.authorization === "string" ? req.headers.authorization : undefined;
        if (!verifyBearerToken(authHeader, mcpToken)) {
          res.writeHead(401, {
            "content-type": "application/json; charset=utf-8",
            "www-authenticate": 'Bearer realm="quietwinners-local-mcp"',
            "cache-control": "no-store",
          });
          res.end(
            JSON.stringify({
              error: "Unauthorized: pass Authorization: Bearer <token> printed at startup.",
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
        const reply = await handleMcpMessage(body, runtime.dispatch, {
          headers: headerReader(req),
        });
        if (reply.body === null) {
          res.writeHead(reply.status);
          res.end();
        } else {
          sendJson(res, reply.status, reply.body);
        }
        return;
      }

      if (method === "GET" && pathname === "/") {
        const html = renderDashboardHtml(
          toDashboardData({
            sites: runtime.siteResearch.listSites(),
            teardowns: runtime.siteResearch.listTeardowns(),
            connection: connectionStatusOf(runtime),
          }),
        );
        sendHtml(res, 200, html);
        return;
      }

      const siteMatch = pathname.match(/^\/sites\/([^/]+)\/?$/);
      if (method === "GET" && siteMatch?.[1]) {
        let hostParam: string;
        try {
          hostParam = decodeURIComponent(siteMatch[1]).toLowerCase();
        } catch {
          sendHtml(
            res,
            400,
            `<!doctype html><html><body><h1>Invalid site path</h1><p><a href="/">Back to dashboard</a></p></body></html>`,
          );
          return;
        }
        const [findings, evidence] = await Promise.all([
          runtime.siteResearch.getFindings(hostParam),
          runtime.siteResearch.getEvidence(hostParam),
        ]);
        const plans = runtime.siteResearch.listPlans(hostParam);
        const teardowns = runtime.siteResearch.listTeardowns(hostParam);
        if (!findings.length && !evidence.length && !plans.length && !teardowns.length) {
          sendHtml(
            res,
            404,
            `<!doctype html><html><body><h1>Site not found</h1><p>No local site research records found for ${escapeHtml(hostParam)}.</p><p><a href="/">Back to dashboard</a></p></body></html>`,
          );
          return;
        }
        const html = renderSiteResearchHtml(
          toSiteResearchData({
            host: hostParam,
            registry: runtime.registry,
            findings,
            evidence,
            plans,
            teardowns,
            connection: connectionStatusOf(runtime),
          }),
        );
        sendHtml(res, 200, html);
        return;
      }

      const exportMatch = pathname.match(/^\/teardowns\/([^/]+)\/export\/?$/);
      if (method === "GET" && exportMatch?.[1]) {
        let id: string;
        try {
          id = decodeURIComponent(exportMatch[1]);
        } catch {
          sendJson(res, 400, { error: "Invalid teardown ID" });
          return;
        }
        const teardown = runtime.siteResearch.getTeardownById(id);
        if (!teardown) {
          sendJson(res, 404, { error: "Teardown not found" });
          return;
        }
        const evidence = await runtime.siteResearch.getEvidence(teardown.host);
        const html = exportTeardownHtml(toRendererTeardown(teardown, evidence));
        const filename = `${sanitizeExportFilename(teardown.host)}-${sanitizeExportFilename(teardown.id.slice(0, 8))}.html`;
        res.writeHead(200, {
          "content-type": "text/html; charset=utf-8",
          "content-disposition": `attachment; filename="${filename}"`,
          "content-security-policy": VIEWER_CSP,
          "x-content-type-options": "nosniff",
        });
        res.end(html);
        return;
      }

      const teardownMatch = pathname.match(/^\/teardowns\/([^/]+)\/?$/);
      if (method === "GET" && teardownMatch?.[1]) {
        let id: string;
        try {
          id = decodeURIComponent(teardownMatch[1]);
        } catch {
          sendHtml(
            res,
            400,
            `<!doctype html><html><body><h1>Invalid teardown ID</h1><p><a href="/">Back to dashboard</a></p></body></html>`,
          );
          return;
        }
        const teardown = runtime.siteResearch.getTeardownById(id);
        if (!teardown) {
          sendHtml(
            res,
            404,
            `<!doctype html><html><body><h1>Teardown not found</h1><p><a href="/">Back to dashboard</a></p></body></html>`,
          );
          return;
        }
        const evidence = await runtime.siteResearch.getEvidence(teardown.host);
        const html = exportTeardownHtml(toRendererTeardown(teardown, evidence), {
          backHref: "/",
          backLabel: "Dashboard",
          siteResearchHref: `/sites/${encodeURIComponent(teardown.host)}`,
          exportHref: `/teardowns/${encodeURIComponent(teardown.id)}/export`,
        });
        sendHtml(res, 200, html);
        return;
      }

      sendHtml(
        res,
        404,
        `<!doctype html><html><body><h1>Not found</h1><p><a href="/">Back to dashboard</a></p></body></html>`,
      );
    } catch (error) {
      sendJson(res, 500, {
        error: error instanceof Error ? error.message : "Internal server error",
      });
    }
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(requestedPort, host, () => {
      server.off("error", reject);
      const addr = server.address();
      if (addr && typeof addr === "object") {
        boundPort = addr.port;
      }
      resolve();
    });
  });

  const displayHost = host.includes(":") && !host.startsWith("[") ? `[${host}]` : host;
  const url = `http://${displayHost}:${boundPort}`;
  runtime.siteResearch.setViewerOrigin(url);

  return {
    server,
    host,
    port: boundPort,
    url,
    mcpUrl: enableMcp ? `${url}/mcp` : null,
    mcpToken,
    close() {
      return new Promise((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
    },
  };
}

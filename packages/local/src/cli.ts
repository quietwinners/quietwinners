#!/usr/bin/env node
// Quiet Winners local CLI: stdio MCP server, loopback web viewer, HTML export, and account login.
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createInterface } from "node:readline/promises";

import { exportTeardownHtml } from "@quietwinners/renderer/ssr";

import {
  clearStoredToken,
  DEFAULT_REMOTE_API_URL,
  DEFAULT_VIEWER_HOST,
  DEFAULT_VIEWER_PORT,
  loadLocalConfig,
  writeStoredConfig,
} from "./config.js";
import { ProvidersConfigError } from "./providers/configStore.js";
import { RemoteMcpClient, validateEndpointUrl } from "./remote/client.js";
import { createLocalRuntime } from "./runtime.js";
import { startLocalHttpServer } from "./server/http.js";
import { sanitizeExportFilename } from "./server/security.js";
import { startStdioMcpServer } from "./server/stdio.js";
import { formatLocalStatus } from "./status.js";
import { toRendererTeardown } from "./viewer/adapt.js";

const VERSION = "0.1.0";

const HELP_TEXT = `Quiet Winners local CLI (v${VERSION})

Usage:
  quietwinners [mcp] [--db <path>]
      Start the local MCP server over stdio (default).

  quietwinners serve [--port ${DEFAULT_VIEWER_PORT}] [--host ${DEFAULT_VIEWER_HOST}] [--mcp] [--db <path>]
      Start the local loopback web viewer (add --mcp for Streamable HTTP at /mcp).

  quietwinners export <teardown-id-or-host> [--out <file.html>] [--db <path>]
      Export a saved teardown report as a standalone offline HTML file.

  quietwinners list [host] [--db <path>]
      List sites and saved teardowns in the local SQLite database.

  quietwinners login [--token <pat>] [--api-url <url>]
      Connect an optional Quiet Winners account for hosted data and leaderboards.

  quietwinners status [--db <path>]
      Show local SQLite path, record counts, and Quiet Winners connection status.

  quietwinners logout
      Remove the locally stored Quiet Winners account token.
`;

function parseFlags(argv: readonly string[]): {
  flags: Record<string, string | boolean>;
  positionals: string[];
} {
  const flags: Record<string, string | boolean> = {};
  const positionals: string[] = [];
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!;
    if (arg === "--help" || arg === "-h") {
      flags.help = true;
    } else if (arg === "--version" || arg === "-v") {
      flags.version = true;
    } else if (arg === "--mcp") {
      flags.mcp = true;
    } else if (arg.startsWith("--") && arg.includes("=")) {
      const eq = arg.indexOf("=");
      flags[arg.slice(2, eq)] = arg.slice(eq + 1);
    } else if (arg.startsWith("--") && i + 1 < argv.length) {
      const key = arg.slice(2);
      flags[key] = argv[i + 1]!;
      i += 1;
    } else {
      positionals.push(arg);
    }
  }
  return { flags, positionals };
}

function stringFlag(flags: Record<string, string | boolean>, name: string): string | undefined {
  const val = flags[name];
  return typeof val === "string" ? val : undefined;
}

async function runCli(argv: readonly string[]): Promise<number> {
  const first = argv[0];
  const knownCommands = new Set(["mcp", "serve", "export", "list", "login", "status", "logout"]);
  const hasCommand = first !== undefined && knownCommands.has(first);
  const command = hasCommand ? first : "mcp";
  const rest = hasCommand ? argv.slice(1) : argv;
  const { flags, positionals } = parseFlags(rest);

  if (flags.help) {
    process.stdout.write(HELP_TEXT);
    return 0;
  }
  if (flags.version) {
    process.stdout.write(`${VERSION}\n`);
    return 0;
  }

  const dbPath = stringFlag(flags, "db");
  const writeUpdateNotice = (n: { message: string | null }) => {
    if (n.message) {
      process.stderr.write(`[quietwinners] ${n.message}\n`);
    }
  };

  if (command === "mcp") {
    const runtime = createLocalRuntime({ dbPath, onUpdateNotice: writeUpdateNotice });
    try {
      await startStdioMcpServer(runtime.dispatch);
      return 0;
    } finally {
      runtime.close();
    }
  }

  if (command === "serve") {
    const host = stringFlag(flags, "host") ?? process.env.QUIETWINNERS_HOST?.trim() ?? DEFAULT_VIEWER_HOST;
    const portStr = stringFlag(flags, "port") ?? process.env.QUIETWINNERS_PORT?.trim();
    const port = portStr !== undefined ? Number.parseInt(portStr, 10) : DEFAULT_VIEWER_PORT;
    if (!Number.isInteger(port) || port < 0 || port > 65535) {
      process.stderr.write(`Invalid --port value: ${String(portStr)}\n`);
      return 1;
    }
    const enableMcp =
      flags.mcp === true ||
      process.env.QUIETWINNERS_ENABLE_MCP?.trim().toLowerCase() === "true" ||
      process.env.QUIETWINNERS_ENABLE_MCP?.trim() === "1";
    const runtime = createLocalRuntime({ dbPath, onUpdateNotice: writeUpdateNotice });
    const started = await startLocalHttpServer(runtime, { host, port, enableMcp });
    process.stdout.write(`Quiet Winners local viewer running at ${started.url} (${started.mode} mode)\n`);
    if (started.mcpUrl && started.mcpToken) {
      process.stdout.write(`Local Streamable HTTP MCP endpoint enabled at ${started.mcpUrl}\n`);
      if (started.mode === "loopback") {
        process.stdout.write(`MCP Authorization header: Bearer ${started.mcpToken}\n`);
      } else {
        process.stdout.write(
          "MCP endpoint requires Authorization: Bearer <QUIETWINNERS_AUTH_TOKEN>.\n",
        );
      }
    }
    process.stdout.write(`SQLite database: ${runtime.config.dbPath}\n`);

    const shutdown = async () => {
      await started.close();
      runtime.close();
      process.exit(0);
    };
    process.once("SIGINT", () => void shutdown());
    process.once("SIGTERM", () => void shutdown());
    await new Promise(() => {
      // Keep running until interrupted.
    });
    return 0;
  }

  if (command === "export") {
    const target = positionals[0];
    if (!target) {
      process.stderr.write("Usage: quietwinners export <teardown-id-or-host> [--out <file.html>]\n");
      return 1;
    }
    const runtime = createLocalRuntime({ dbPath });
    try {
      const teardown = runtime.siteResearch.resolveTeardown(target);
      if (!teardown) {
        process.stderr.write(`No saved teardown found matching "${target}".\n`);
        return 1;
      }
      const evidence = await runtime.siteResearch.getEvidence(teardown.host);
      const html = exportTeardownHtml(toRendererTeardown(teardown, evidence));
      const outPath = resolve(
        stringFlag(flags, "out") ??
          `${sanitizeExportFilename(teardown.host)}-${sanitizeExportFilename(teardown.id.slice(0, 8))}.html`,
      );
      writeFileSync(outPath, html, "utf8");
      process.stdout.write(`Exported standalone HTML report to ${outPath}\n`);
      return 0;
    } finally {
      runtime.close();
    }
  }

  if (command === "list") {
    const hostFilter = positionals[0]?.toLowerCase();
    const runtime = createLocalRuntime({ dbPath });
    try {
      const sites = runtime.siteResearch.listSites();
      const teardowns = runtime.siteResearch.listTeardowns(hostFilter);
      if (!hostFilter) {
        process.stdout.write(`Sites (${sites.length}):\n`);
        for (const s of sites) {
          process.stdout.write(
            `  - ${s.host}  findings=${s.findingsCount}  evidence=${s.evidenceCount}  teardowns=${s.teardownsCount}\n`,
          );
        }
      }
      process.stdout.write(`Saved teardowns (${teardowns.length}):\n`);
      for (const t of teardowns) {
        process.stdout.write(
          `  - ${t.id}  ${t.host}  [${t.mode ?? "custom"}]  ${t.createdAt.slice(0, 10)}  ${t.headline}\n`,
        );
      }
      return 0;
    } finally {
      runtime.close();
    }
  }

  if (command === "login") {
    let token = stringFlag(flags, "token");
    const rawApiUrl = stringFlag(flags, "api-url") ?? DEFAULT_REMOTE_API_URL;
    const urlCheck = validateEndpointUrl(rawApiUrl);
    if (!urlCheck.ok) {
      process.stderr.write(`Invalid --api-url: ${urlCheck.error}\n`);
      return 1;
    }
    const apiUrl = urlCheck.url;
    if (token) {
      process.stderr.write(
        "Warning: passing --token on the command line can record credentials in shell history. Prefer interactive prompt or QUIETWINNERS_TOKEN.\n",
      );
    } else if (process.env.QUIETWINNERS_TOKEN?.trim()) {
      token = process.env.QUIETWINNERS_TOKEN.trim();
    } else {
      const rl = createInterface({ input: process.stdin, output: process.stdout });
      try {
        token = (await rl.question("Enter your Quiet Winners personal access token: ")).trim();
      } finally {
        rl.close();
      }
    }
    if (!token) {
      process.stderr.write("No token provided.\n");
      return 1;
    }
    const client = new RemoteMcpClient({ apiUrl, token });
    const check = await client.verifyConnection();
    if (!check.ok) {
      process.stderr.write(`Token verification failed: ${check.message}\n`);
      return 1;
    }
    const cfg = loadLocalConfig();
    writeStoredConfig({ token, apiUrl }, cfg.configPath);
    process.stdout.write(`Connected to Quiet Winners (${apiUrl}). Saved token to ${cfg.configPath}\n`);
    return 0;
  }

  if (command === "logout") {
    const cfg = loadLocalConfig();
    const removed = clearStoredToken(cfg.configPath);
    process.stdout.write(
      removed
        ? `Removed stored token from ${cfg.configPath}\n`
        : "No stored Quiet Winners token was found.\n",
    );
    return 0;
  }

  if (command === "status") {
    const runtime = createLocalRuntime({ dbPath, onUpdateNotice: writeUpdateNotice });
    try {
      const sites = runtime.siteResearch.listSites();
      const teardowns = runtime.siteResearch.listTeardowns();
      let providersConfig;
      try {
        providersConfig = await runtime.providersConfigStore.read();
      } catch (error) {
        if (error instanceof ProvidersConfigError) {
          process.stderr.write(`${error.message}\n`);
          return 1;
        }
        throw error;
      }
      const providers = await runtime.listProviders();
      const report = formatLocalStatus({
        config: runtime.config,
        schemaVersion: runtime.siteResearch.getSchemaVersion(),
        sitesCount: sites.length,
        teardownsCount: teardowns.length,
        cloudConnected: runtime.remote.isConnected(),
        providersConfig,
        providers,
      });
      process.stdout.write(report);
      return 0;
    } finally {
      runtime.close();
    }
  }

  process.stderr.write(`Unknown command: ${command}\n\n${HELP_TEXT}`);
  return 1;
}

runCli(process.argv.slice(2))
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error: unknown) => {
    process.stderr.write(
      `[quietwinners] fatal: ${error instanceof Error ? error.message : String(error)}\n`,
    );
    process.exitCode = 1;
  });

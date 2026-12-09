// Optional bridge to a hosted Quiet Winners account and offline-honest judgment runner.
import { randomUUID } from "node:crypto";

import type {
  JudgmentFindingOut,
  JudgmentRunnerPort,
  JudgmentRunRequest,
  JudgmentRunResult,
  McpErrorCode,
  McpToolName,
  McpToolOutcome,
  RemoteToolsPort,
} from "@quietwinners/core";
import { errorOutcome, MCP_ERROR_CODES, okOutcome } from "@quietwinners/core";

export interface RemoteClientOptions {
  apiUrl: string;
  token: string | null;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

const KNOWN_ERROR_CODES = new Set<string>(MCP_ERROR_CODES);

function parseKnownErrorCode(raw: unknown): McpErrorCode {
  if (typeof raw === "string" && KNOWN_ERROR_CODES.has(raw)) {
    return raw as McpErrorCode;
  }
  return "SERVICE_UNAVAILABLE";
}

function parseErrorFromContent(result: Record<string, unknown>): McpToolOutcome | null {
  const content = result.content;
  if (!Array.isArray(content)) return null;
  for (const block of content) {
    if (!block || typeof block !== "object") continue;
    const text = (block as { text?: unknown }).text;
    if (typeof text !== "string" || !text.trim()) continue;
    try {
      const parsed = JSON.parse(text) as Record<string, unknown>;
      const errObj =
        parsed.error && typeof parsed.error === "object"
          ? (parsed.error as Record<string, unknown>)
          : parsed;
      if (typeof errObj.code === "string") {
        return errorOutcome(
          parseKnownErrorCode(errObj.code),
          errObj.data && typeof errObj.data === "object" && !Array.isArray(errObj.data)
            ? (errObj.data as Record<string, unknown>)
            : undefined,
          undefined,
          typeof errObj.message === "string" ? errObj.message : undefined,
        );
      }
    } catch {
      // Plain text error block without JSON structure.
      return errorOutcome("SERVICE_UNAVAILABLE", undefined, undefined, text.slice(0, 500));
    }
  }
  return null;
}

export class RemoteMcpClient implements RemoteToolsPort {
  readonly apiUrl: string;
  private readonly token: string | null;
  private readonly fetchFn: typeof fetch;
  private readonly timeoutMs: number;

  constructor(options: RemoteClientOptions) {
    this.apiUrl = options.apiUrl;
    this.token = options.token;
    this.fetchFn = options.fetchImpl ?? fetch;
    this.timeoutMs = options.timeoutMs ?? 20_000;
  }

  isConnected(): boolean {
    return Boolean(this.token && this.token.trim().length > 0);
  }

  async callTool(name: McpToolName, args: Record<string, unknown>): Promise<McpToolOutcome> {
    if (!this.isConnected()) {
      return errorOutcome(
        "SERVICE_UNAVAILABLE",
        undefined,
        undefined,
        "No Quiet Winners account token is configured. Run `quietwinners login` or set QUIETWINNERS_TOKEN.",
      );
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const res = await this.fetchFn(this.apiUrl, {
        method: "POST",
        signal: controller.signal,
        headers: {
          "content-type": "application/json",
          accept: "application/json",
          authorization: `Bearer ${this.token}`,
          "mcp-protocol-version": "2025-11-25",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: randomUUID(),
          method: "tools/call",
          params: {
            name,
            arguments: args,
          },
        }),
      });

      if (res.status === 401 || res.status === 403) {
        return errorOutcome(
          "SERVICE_UNAVAILABLE",
          undefined,
          undefined,
          "Remote Quiet Winners authentication failed. Run `quietwinners login` with a valid token.",
        );
      }

      if (res.status === 429) {
        return errorOutcome(
          "RATE_LIMITED",
          undefined,
          undefined,
          "Remote Quiet Winners rate limit exceeded. Wait a moment and try again.",
        );
      }

      const body = (await res.json()) as Record<string, unknown>;
      if (body.error && typeof body.error === "object") {
        const err = body.error as { message?: string };
        return errorOutcome(
          "SERVICE_UNAVAILABLE",
          undefined,
          undefined,
          err.message ?? `Remote MCP returned HTTP ${res.status}`,
        );
      }

      const result = body.result as Record<string, unknown> | undefined;
      if (!result || typeof result !== "object") {
        return errorOutcome(
          "SERVICE_UNAVAILABLE",
          undefined,
          undefined,
          "Unexpected response format from remote Quiet Winners server",
        );
      }

      const structured =
        typeof result.structuredContent === "object" && result.structuredContent !== null
          ? (result.structuredContent as Record<string, unknown>)
          : null;

      if (result.isError === true) {
        if (structured) {
          const errObj =
            structured.error && typeof structured.error === "object"
              ? (structured.error as Record<string, unknown>)
              : structured;
          if (typeof errObj.code === "string") {
            return errorOutcome(
              parseKnownErrorCode(errObj.code),
              errObj.data && typeof errObj.data === "object" && !Array.isArray(errObj.data)
                ? (errObj.data as Record<string, unknown>)
                : undefined,
              undefined,
              typeof errObj.message === "string" ? errObj.message : undefined,
            );
          }
        }
        const fromContent = parseErrorFromContent(result);
        if (fromContent) return fromContent;
        return errorOutcome("SERVICE_UNAVAILABLE", undefined, undefined, "Remote tool call failed");
      }

      if (structured) {
        if (structured.ok === false || typeof structured.code === "string") {
          return errorOutcome(
            parseKnownErrorCode(structured.code),
            typeof structured.data === "object" && structured.data !== null
              ? (structured.data as Record<string, unknown>)
              : undefined,
            undefined,
            typeof structured.message === "string" ? structured.message : "Remote tool call failed",
          );
        }
        const value =
          typeof structured.value === "object" && structured.value !== null
            ? (structured.value as Record<string, unknown>)
            : structured;
        return okOutcome(value);
      }

      // Fall back to parsing JSON text content when structuredContent is absent.
      if (Array.isArray(result.content)) {
        for (const block of result.content) {
          if (!block || typeof block !== "object") continue;
          const text = (block as { text?: unknown }).text;
          if (typeof text !== "string") continue;
          try {
            const parsed = JSON.parse(text) as Record<string, unknown>;
            if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
              return okOutcome(parsed);
            }
          } catch {
            // Continue searching content blocks.
          }
        }
      }

      return errorOutcome(
        "SERVICE_UNAVAILABLE",
        undefined,
        undefined,
        "Unexpected response format from remote Quiet Winners server",
      );
    } catch (error) {
      return errorOutcome(
        "SERVICE_UNAVAILABLE",
        undefined,
        undefined,
        `Could not reach remote Quiet Winners server: ${error instanceof Error ? error.message : String(error)}`,
      );
    } finally {
      clearTimeout(timer);
    }
  }

  async verifyConnection(): Promise<
    { ok: true; account: Record<string, unknown> } | { ok: false; message: string }
  > {
    const outcome = await this.callTool("get_account_credits", {});
    if (outcome.type === "ok") {
      return { ok: true, account: outcome.value };
    }
    return {
      ok: false,
      message: outcome.message ?? `Connection failed (${outcome.code})`,
    };
  }
}

const JUDGMENT_QUESTIONS: Record<"revenue" | "engine", readonly string[]> = {
  revenue: ["revenue.estimate", "revenue.fact"],
  engine: ["engine.primary", "engine.site_type"],
};

export class LocalJudgmentRunner implements JudgmentRunnerPort {
  private readonly remote: RemoteToolsPort | null;

  constructor(remote: RemoteToolsPort | null = null) {
    this.remote = remote;
  }

  async runJudgment(request: JudgmentRunRequest): Promise<JudgmentRunResult> {
    const reason = this.remote?.isConnected()
      ? "Hosted server-side judgment requires a hosted teardown plan on Quiet Winners. Recorded as unjudged in local mode."
      : "Server-side judgment requires a connected Quiet Winners account (run `quietwinners login`). Recorded as unjudged in offline local mode.";

    const questions = JUDGMENT_QUESTIONS[request.judgment] ?? [];
    const findings: JudgmentFindingOut[] = questions.map((question) => ({
      question,
      param: null,
      level: request.level,
      status: "uncertain",
      claimType: null,
      value: null,
      statement: reason,
      evidenceNos: [],
      extra: { unjudged: true, mode: "local" },
    }));

    return {
      status: "unjudged",
      reason,
      findings,
    };
  }
}

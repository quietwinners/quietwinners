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

import type { RemoteTaskStore } from "../storage/sqlite.js";
import { extractRemoteContractVersion } from "../versionCheck.js";

export const AUTH_EXPIRED_MESSAGE =
  "Your token has expired or is no longer valid. Run quietwinners login or create a new token.";

export const AUTH_FORBIDDEN_MESSAGE =
  "Access denied by Quiet Winners Cloud (HTTP 403). Check your token permissions or create a token with the required scope.";

export const DEFAULT_POLL_RETRY_AFTER_SECONDS = 15;
export const MAX_RETRY_AFTER_SECONDS = 300;
export const MAX_SLEEP_MS = MAX_RETRY_AFTER_SECONDS * 1000;
export const DEFAULT_MAX_POLL_DURATION_MS = 120_000;
export const MAX_POLL_DURATION_MS = 600_000;
export const DEFAULT_RESUME_WINDOW_HOURS = 24;

export interface RemoteClientOptions {
  apiUrl: string;
  token: string | null;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  taskStore?: RemoteTaskStore | null;
  sleep?: (ms: number) => Promise<void>;
  now?: () => Date;
  /** Maximum transient retry attempts on idempotent get_task_result polling (default 3). */
  maxPollRetries?: number;
  /** Base exponential backoff delay in ms for transient poll failures (default 500). */
  baseRetryDelayMs?: number;
  /** Maximum total wait time in ms when polling a slow remote task (default 120000, max 600000). */
  maxPollDurationMs?: number;
  /** Optional non-blocking hook invoked when a remote `/mcp` response advertises a contract version. */
  onRemoteContractVersion?: (version: string) => void;
}

export interface SlowToolCallOptions {
  host?: string;
  questions?: readonly string[];
  params?: Readonly<Record<string, string>> | null;
  taskStore?: RemoteTaskStore | null;
  maxWaitMs?: number;
  waitForCompletion?: boolean;
  resumeWindowHours?: number;
}

export interface ResumeTaskOptions {
  taskStore?: RemoteTaskStore | null;
  maxWaitMs?: number;
  resumeWindowHours?: number;
}

const KNOWN_ERROR_CODES = new Set<string>(MCP_ERROR_CODES);
const LOOPBACK_ENDPOINT_HOSTS = new Set(["127.0.0.1", "localhost", "::1"]);

export function isLoopbackEndpointHost(hostname: string): boolean {
  const clean = hostname.trim().toLowerCase().replace(/^\[|\]$/g, "");
  return LOOPBACK_ENDPOINT_HOSTS.has(clean);
}

/**
 * Validates an API endpoint URL (Cloud MCP endpoint or BYOK baseUrl).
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

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseKnownErrorCode(raw: unknown): McpErrorCode {
  if (typeof raw === "string" && KNOWN_ERROR_CODES.has(raw)) {
    return raw as McpErrorCode;
  }
  return "SERVICE_UNAVAILABLE";
}

function clampMaxWaitMs(raw: number | undefined, fallback = DEFAULT_MAX_POLL_DURATION_MS): number {
  if (typeof raw !== "number" || !Number.isFinite(raw)) return fallback;
  return Math.min(MAX_POLL_DURATION_MS, Math.max(0, Math.floor(raw)));
}

function parsePositiveSeconds(
  raw: unknown,
  fallback: number,
  maxSeconds = MAX_RETRY_AFTER_SECONDS,
): number {
  const safeMax = Math.max(1, Math.floor(maxSeconds));
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) {
    return Math.min(safeMax, Math.max(1, Math.ceil(raw)));
  }
  return Math.min(safeMax, Math.max(1, Math.ceil(fallback)));
}

function parseRawRetryAfterSeconds(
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

function extractStringParams(raw: unknown): Record<string, string> {
  if (!isObjectRecord(raw)) return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === "string") out[k] = v;
  }
  return out;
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

async function tryReadJson(res: Response): Promise<Record<string, unknown> | null> {
  try {
    const parsed = (await res.json()) as unknown;
    return isObjectRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function isTransientOutcome(outcome: McpToolOutcome): boolean {
  if (outcome.type !== "error") return false;
  if (outcome.data?.auth_error === "AUTH_EXPIRED" || outcome.data?.auth_error === "AUTH_FORBIDDEN") {
    return false;
  }
  if (outcome.code === "RATE_LIMITED") return true;
  if (outcome.data?.transient === true) return true;
  return false;
}

export class RemoteMcpClient implements RemoteToolsPort {
  apiUrl: string;
  private token: string | null;
  private readonly fetchFn: typeof fetch;
  private readonly timeoutMs: number;
  private readonly taskStore: RemoteTaskStore | null;
  private readonly sleepFn: (ms: number) => Promise<void>;
  private readonly nowFn: () => Date;
  private readonly maxPollRetries: number;
  private readonly baseRetryDelayMs: number;
  private readonly maxPollDurationMs: number;
  private readonly onRemoteContractVersion?: (version: string) => void;
  private lastObservedContractVersion: string | null = null;

  constructor(options: RemoteClientOptions) {
    this.apiUrl = options.apiUrl;
    this.token = options.token;
    this.fetchFn = options.fetchImpl ?? fetch;
    this.timeoutMs = options.timeoutMs ?? 20_000;
    this.taskStore = options.taskStore ?? null;
    this.sleepFn = options.sleep ?? defaultSleep;
    this.nowFn = options.now ?? (() => new Date());
    this.maxPollRetries = Math.min(10, Math.max(0, Math.floor(options.maxPollRetries ?? 3)));
    this.baseRetryDelayMs = Math.min(
      MAX_SLEEP_MS,
      Math.max(0, Math.floor(options.baseRetryDelayMs ?? 500)),
    );
    this.maxPollDurationMs = clampMaxWaitMs(options.maxPollDurationMs);
    this.onRemoteContractVersion = options.onRemoteContractVersion;
  }

  private notifyRemoteContractVersion(
    headers: { get(name: string): string | null } | null,
    body: Record<string, unknown> | null,
  ): void {
    try {
      const version = extractRemoteContractVersion({ headers, body });
      if (version) {
        this.lastObservedContractVersion = version;
        this.onRemoteContractVersion?.(version);
      }
    } catch {
      // Version observation is strictly non-blocking.
    }
  }

  getKnownContractVersion(): string | null {
    return this.lastObservedContractVersion;
  }

  isConnected(): boolean {
    return Boolean(this.token && this.token.trim().length > 0);
  }

  updateCredentials(token: string | null, apiUrl?: string): void {
    this.token = token && token.trim() ? token.trim() : null;
    if (apiUrl && apiUrl.trim()) {
      this.apiUrl = apiUrl.trim().replace(/\/+$/, "");
    }
    this.lastObservedContractVersion = null;
  }

  private async executeSingleToolCall(
    name: McpToolName,
    args: Record<string, unknown>,
  ): Promise<McpToolOutcome> {
    if (!this.isConnected()) {
      return errorOutcome(
        "SERVICE_UNAVAILABLE",
        undefined,
        undefined,
        "No Quiet Winners account token is configured. Run `quietwinners login` or set QUIETWINNERS_TOKEN.",
      );
    }

    const endpointCheck = validateEndpointUrl(this.apiUrl);
    if (!endpointCheck.ok) {
      return errorOutcome(
        "INVALID_ARGUMENTS",
        { fields: [{ path: "apiUrl", problem: endpointCheck.error }] },
        undefined,
        `Refusing to send credentials to unsafe Quiet Winners Cloud endpoint URL: ${endpointCheck.error}`,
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

      if (res.status === 401) {
        this.notifyRemoteContractVersion(res.headers, null);
        return errorOutcome(
          "SERVICE_UNAVAILABLE",
          { auth_error: "AUTH_EXPIRED", http_status: 401, transient: false },
          undefined,
          AUTH_EXPIRED_MESSAGE,
        );
      }

      if (res.status === 403) {
        const body = await tryReadJson(res);
        this.notifyRemoteContractVersion(res.headers, body);
        const bodyErr = body && isObjectRecord(body.error) ? body.error : null;
        const explicitCode =
          bodyErr && typeof bodyErr.code === "string" && KNOWN_ERROR_CODES.has(bodyErr.code)
            ? (bodyErr.code as McpErrorCode)
            : "INSUFFICIENT_SCOPE";
        const message =
          bodyErr && typeof bodyErr.message === "string" && bodyErr.message.trim()
            ? bodyErr.message
            : AUTH_FORBIDDEN_MESSAGE;
        return errorOutcome(
          explicitCode,
          { auth_error: "AUTH_FORBIDDEN", http_status: 403, transient: false },
          undefined,
          message,
        );
      }

      if (res.status === 429) {
        this.notifyRemoteContractVersion(res.headers, null);
        const rawRetryAfter = parseRawRetryAfterSeconds(
          res.headers.get("retry-after"),
          this.nowFn(),
        );
        const retryAfterSeconds =
          rawRetryAfter !== null ? Math.min(MAX_RETRY_AFTER_SECONDS, rawRetryAfter) : null;
        const exceedsCeiling = rawRetryAfter !== null && rawRetryAfter > MAX_RETRY_AFTER_SECONDS;
        const data: Record<string, unknown> = {
          http_status: 429,
          transient: true,
          ...(retryAfterSeconds !== null ? { retry_after_seconds: retryAfterSeconds } : {}),
          ...(exceedsCeiling ? { retry_after_exceeds_ceiling: true } : {}),
        };
        const waitHint =
          retryAfterSeconds !== null
            ? `Retry after ${retryAfterSeconds} second${retryAfterSeconds === 1 ? "" : "s"}.`
            : "Wait a moment and try again.";
        return errorOutcome(
          "RATE_LIMITED",
          data,
          undefined,
          `Remote Quiet Winners rate limit exceeded (HTTP 429). ${waitHint}`,
        );
      }

      if (res.status >= 500 && res.status <= 599) {
        this.notifyRemoteContractVersion(res.headers, null);
        return errorOutcome(
          "SERVICE_UNAVAILABLE",
          { http_status: res.status, transient: true },
          undefined,
          `Remote Quiet Winners server returned HTTP ${res.status}.`,
        );
      }

      const body = await tryReadJson(res);
      this.notifyRemoteContractVersion(res.headers, body);
      if (!body) {
        return errorOutcome(
          "SERVICE_UNAVAILABLE",
          { http_status: res.status, transient: res.status >= 500 },
          undefined,
          `Unexpected non-JSON response from remote Quiet Winners server (HTTP ${res.status})`,
        );
      }

      if (body.error && typeof body.error === "object") {
        const err = body.error as { message?: string; code?: unknown };
        const knownCode =
          typeof err.code === "string" && KNOWN_ERROR_CODES.has(err.code)
            ? (err.code as McpErrorCode)
            : "SERVICE_UNAVAILABLE";
        return errorOutcome(
          knownCode,
          { http_status: res.status, transient: false },
          undefined,
          err.message ?? `Remote MCP returned HTTP ${res.status}`,
        );
      }

      const result = body.result as Record<string, unknown> | undefined;
      if (!result || typeof result !== "object") {
        return errorOutcome(
          "SERVICE_UNAVAILABLE",
          { http_status: res.status, transient: false },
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
        { transient: true, network_error: true },
        undefined,
        `Could not reach remote Quiet Winners server: ${error instanceof Error ? error.message : String(error)}`,
      );
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Calls an idempotent get_task_result poll with exponential backoff on transient 5xx/network
   * failures and Retry-After handling on 429. Never used for non-idempotent credit-spending calls.
   */
  private async pollTaskResultWithTransientRetry(
    taskId: string,
    budget: { waitedMs: number; maxWaitMs: number },
  ): Promise<McpToolOutcome> {
    let lastOutcome: McpToolOutcome | null = null;
    for (let attempt = 0; attempt <= this.maxPollRetries; attempt += 1) {
      const outcome = await this.executeSingleToolCall("get_task_result", { task_id: taskId });
      if (outcome.type === "ok" || !isTransientOutcome(outcome)) {
        return outcome;
      }
      lastOutcome = outcome;
      if (attempt === this.maxPollRetries) break;

      if (outcome.code === "RATE_LIMITED" && outcome.data?.retry_after_exceeds_ceiling === true) {
        return outcome;
      }

      const retryAfterSec =
        typeof outcome.data?.retry_after_seconds === "number"
          ? outcome.data.retry_after_seconds
          : null;
      const delayMs =
        retryAfterSec !== null
          ? retryAfterSec * 1000
          : Math.min(MAX_SLEEP_MS, this.baseRetryDelayMs * 2 ** attempt);
      if (delayMs > MAX_SLEEP_MS || budget.waitedMs + delayMs > budget.maxWaitMs) {
        return lastOutcome;
      }
      await this.sleepFn(delayMs);
      budget.waitedMs += delayMs;
    }
    return (
      lastOutcome ??
      errorOutcome("SERVICE_UNAVAILABLE", { transient: true }, undefined, "Task polling failed.")
    );
  }

  /**
   * Calls a remote MCP tool. Only idempotent `get_task_result` calls perform transient retries;
   * credit-spending tools execute once without blind retries.
   */
  async callTool(name: McpToolName, args: Record<string, unknown>): Promise<McpToolOutcome> {
    if (name === "get_task_result" && typeof args.task_id === "string") {
      return this.pollTaskResultWithTransientRetry(args.task_id, {
        waitedMs: 0,
        maxWaitMs: this.maxPollDurationMs,
      });
    }
    return this.executeSingleToolCall(name, args);
  }

  private async pollRemoteTaskLoop(
    taskId: string,
    initialRetryAfterSeconds: number,
    options: {
      taskStore: RemoteTaskStore | null;
      maxWaitMs: number;
      pollImmediately: boolean;
      initialEtaSeconds?: number | null;
    },
  ): Promise<McpToolOutcome> {
    const budget = { waitedMs: 0, maxWaitMs: clampMaxWaitMs(options.maxWaitMs) };
    let retryAfterSeconds = parsePositiveSeconds(
      initialRetryAfterSeconds,
      DEFAULT_POLL_RETRY_AFTER_SECONDS,
    );
    let etaSeconds = options.initialEtaSeconds ?? null;
    let firstPass = true;

    while (true) {
      if (!(firstPass && options.pollImmediately)) {
        const waitMs = retryAfterSeconds * 1000;
        if (waitMs > MAX_SLEEP_MS || budget.waitedMs + waitMs > budget.maxWaitMs) {
          return okOutcome({
            status: "pending",
            task_id: taskId,
            retry_after_seconds: retryAfterSeconds,
            ...(etaSeconds !== null ? { eta_seconds: etaSeconds } : {}),
          });
        }
        await this.sleepFn(waitMs);
        budget.waitedMs += waitMs;
      }
      firstPass = false;

      const polled = await this.pollTaskResultWithTransientRetry(taskId, budget);
      const nowIso = this.nowFn().toISOString();

      if (polled.type === "error") {
        if (polled.code === "TASK_NOT_FOUND") {
          options.taskStore?.updateRemoteTask(taskId, {
            status: "expired",
            updatedAt: nowIso,
          });
        }
        return polled;
      }

      const val = polled.value;
      if (val.status === "pending") {
        retryAfterSeconds = parsePositiveSeconds(val.retry_after_seconds, retryAfterSeconds);
        etaSeconds = typeof val.eta_seconds === "number" ? val.eta_seconds : etaSeconds;
        options.taskStore?.updateRemoteTask(taskId, {
          status: "pending",
          retryAfterSeconds,
          updatedAt: nowIso,
        });
        continue;
      }

      if (val.status === "done") {
        const resultBody = isObjectRecord(val.result) ? val.result : val;
        options.taskStore?.updateRemoteTask(taskId, {
          status: "done",
          result: resultBody,
          updatedAt: nowIso,
        });
        return okOutcome(resultBody);
      }

      if (val.status === "failed") {
        const errObj = isObjectRecord(val.error) ? val.error : {};
        const code = parseKnownErrorCode(errObj.code);
        const message =
          typeof errObj.message === "string" && errObj.message.trim()
            ? errObj.message
            : "Remote background task failed.";
        const data = isObjectRecord(errObj.data) ? errObj.data : undefined;
        options.taskStore?.updateRemoteTask(taskId, {
          status: "failed",
          result: errObj,
          updatedAt: nowIso,
        });
        return errorOutcome(code, data, undefined, message);
      }

      return errorOutcome(
        "SERVICE_UNAVAILABLE",
        undefined,
        undefined,
        "Unexpected get_task_result status returned by remote Quiet Winners server.",
      );
    }
  }

  /**
   * Executes a slow remote tool with persisted task_id support and automatic polling via
   * get_task_result. If a matching pending task exists in local SQLite within the resume window
   * (default 24 hours), resumes polling it instead of re-sending the credit-spending request.
   */
  async callSlowToolWithPolling(
    name: McpToolName,
    args: Record<string, unknown>,
    options: SlowToolCallOptions = {},
  ): Promise<McpToolOutcome> {
    const taskStore = options.taskStore !== undefined ? options.taskStore : this.taskStore;
    const maxWaitMs = clampMaxWaitMs(options.maxWaitMs, this.maxPollDurationMs);
    const waitForCompletion = options.waitForCompletion ?? true;
    const resumeWindowHours = options.resumeWindowHours ?? DEFAULT_RESUME_WINDOW_HOURS;
    const nowIso = this.nowFn().toISOString();
    const normalizedParams = extractStringParams(
      options.params !== undefined ? options.params : args.params,
    );

    if (taskStore && options.host && options.questions?.length) {
      const existing = taskStore.findResumableRemoteTask(
        name,
        options.host,
        options.questions,
        normalizedParams,
        nowIso,
        resumeWindowHours,
      );
      if (existing) {
        if (!waitForCompletion) {
          return okOutcome({
            status: "pending",
            task_id: existing.taskId,
            retry_after_seconds: existing.retryAfterSeconds ?? DEFAULT_POLL_RETRY_AFTER_SECONDS,
          });
        }
        return this.pollRemoteTaskLoop(
          existing.taskId,
          existing.retryAfterSeconds ?? DEFAULT_POLL_RETRY_AFTER_SECONDS,
          {
            taskStore,
            maxWaitMs,
            pollImmediately: true,
          },
        );
      }
    }

    const initial = await this.executeSingleToolCall(name, args);
    if (initial.type === "error") return initial;

    if (initial.value.status === "pending" && typeof initial.value.task_id === "string") {
      const taskId = initial.value.task_id;
      const retryAfterSeconds = parsePositiveSeconds(
        initial.value.retry_after_seconds,
        DEFAULT_POLL_RETRY_AFTER_SECONDS,
      );
      const etaSeconds =
        typeof initial.value.eta_seconds === "number" ? initial.value.eta_seconds : null;

      taskStore?.saveRemoteTask({
        taskId,
        toolName: name,
        host: options.host ?? String(args.host ?? args.site ?? ""),
        questions: [...(options.questions ?? [])],
        params: normalizedParams,
        status: "pending",
        retryAfterSeconds,
        result: null,
        createdAt: nowIso,
        updatedAt: nowIso,
      });

      if (!waitForCompletion) {
        return okOutcome({
          status: "pending",
          task_id: taskId,
          retry_after_seconds: retryAfterSeconds,
          ...(etaSeconds !== null ? { eta_seconds: etaSeconds } : {}),
        });
      }

      return this.pollRemoteTaskLoop(taskId, retryAfterSeconds, {
        taskStore,
        maxWaitMs,
        pollImmediately: false,
        initialEtaSeconds: etaSeconds,
      });
    }

    return initial;
  }

  /**
   * Resumes a previously persisted remote task_id within the 24-hour window after a restart.
   */
  async resumeRemoteTask(
    taskId: string,
    options: ResumeTaskOptions = {},
  ): Promise<McpToolOutcome> {
    const taskStore = options.taskStore !== undefined ? options.taskStore : this.taskStore;
    const maxWaitMs = clampMaxWaitMs(options.maxWaitMs, this.maxPollDurationMs);
    const resumeWindowHours = options.resumeWindowHours ?? DEFAULT_RESUME_WINDOW_HOURS;
    const now = this.nowFn();
    const nowIso = now.toISOString();

    const stored = taskStore?.getRemoteTask(taskId) ?? null;
    if (stored) {
      if (stored.status === "done" && stored.result) {
        return okOutcome(stored.result);
      }
      if (stored.status === "failed") {
        const errObj = stored.result ?? {};
        return errorOutcome(
          parseKnownErrorCode(errObj.code),
          isObjectRecord(errObj.data) ? errObj.data : undefined,
          undefined,
          typeof errObj.message === "string" && errObj.message.trim()
            ? errObj.message
            : "Remote background task failed.",
        );
      }
      if (stored.status === "expired") {
        return errorOutcome(
          "TASK_NOT_FOUND",
          undefined,
          undefined,
          "Remote task expired after 24 hours. Start a fresh query.",
        );
      }
      const createdMs = Date.parse(stored.createdAt);
      const maxAgeMs = Math.max(1, resumeWindowHours) * 60 * 60 * 1000;
      if (Number.isFinite(createdMs) && now.getTime() - createdMs > maxAgeMs) {
        taskStore?.updateRemoteTask(taskId, { status: "expired", updatedAt: nowIso });
        return errorOutcome(
          "TASK_NOT_FOUND",
          undefined,
          undefined,
          "Remote task expired after 24 hours. Start a fresh query.",
        );
      }
    }

    return this.pollRemoteTaskLoop(
      taskId,
      stored?.retryAfterSeconds ?? DEFAULT_POLL_RETRY_AFTER_SECONDS,
      {
        taskStore,
        maxWaitMs,
        pollImmediately: true,
      },
    );
  }

  /**
   * Performs a lightweight, non-blocking `initialize` handshake against the configured remote
   * `/mcp` endpoint to read its advertised contract version (sends zero user data or domains).
   */
  async probeRemoteContractVersion(timeoutMs = 3_000): Promise<string | null> {
    if (!this.isConnected()) return null;
    const endpointCheck = validateEndpointUrl(this.apiUrl);
    if (!endpointCheck.ok) return null;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.max(100, Math.min(10_000, timeoutMs)));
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
          method: "initialize",
          params: {
            protocolVersion: "2025-11-25",
            capabilities: {},
            clientInfo: { name: "quietwinners-local", version: "0.1.0" },
          },
        }),
      });
      const body = await tryReadJson(res);
      const version = extractRemoteContractVersion({ headers: res.headers, body });
      if (version) {
        this.notifyRemoteContractVersion(res.headers, body);
      }
      return version;
    } catch {
      return null;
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

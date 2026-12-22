// Quiet Winners data as one keyed provider among the others: answers paid data questions
// through the hosted `query_site_data` tool with a user-supplied data key, never spending more
// Quiet Winners credits than the `max_credits` the caller passes (0 unless the user approved more).
import { randomUUID } from "node:crypto";

import {
  defaultRegistry,
  errorOutcome,
  isTaskFailure,
  MCP_ERROR_CODES,
  okOutcome,
  type DataSourceProvider,
  type McpErrorCode,
  type McpToolOutcome,
  type ProviderFetchOutcome,
  type ProviderFetchRequest,
  type ProviderQuestionResult,
  type Registry,
} from "@quietwinners/core";

import {
  MAX_RETRY_AFTER_SECONDS,
  parseRawRetryAfterSeconds,
  validateEndpointUrl,
} from "../net/endpoints.js";
import type { RemoteTaskStore } from "../storage/sqlite.js";
import { extractRemoteContractVersion } from "../versionCheck.js";

import { normalizeRemoteQuestionResult } from "./persist.js";

export const DEFAULT_QUIETWINNERS_DATA_URL = "https://mcp.quietwinners.com/mcp";
export const QUIETWINNERS_DATA_HOST = "mcp.quietwinners.com";

export const DEFAULT_POLL_RETRY_AFTER_SECONDS = 15;
export const MAX_SLEEP_MS = MAX_RETRY_AFTER_SECONDS * 1000;
export const DEFAULT_MAX_POLL_DURATION_MS = 120_000;
export const MAX_POLL_DURATION_MS = 600_000;
export const DEFAULT_RESUME_WINDOW_HOURS = 24;

export const DATA_KEY_REJECTED_MESSAGE =
  "The Quiet Winners data key was rejected (expired or revoked). Create a new data key on quietwinners.com and update providers.json or QUIETWINNERS_API_KEY.";

export const DATA_KEY_FORBIDDEN_MESSAGE =
  "The Quiet Winners data key is not allowed to make this request. Create a data key on quietwinners.com.";

/** The only hosted tools a data key ever calls. */
type DataToolName = "query_site_data" | "get_task_result";

/**
 * Data questions Quiet Winners data answers: paid data questions fetched directly or on demand.
 * Free questions and derived questions are not sold separately.
 */
export function quietWinnersDataQuestions(reg: Registry = defaultRegistry()): ReadonlySet<string> {
  const out = new Set<string>();
  for (const [id, q] of reg.questions) {
    if (q.kind !== "data" || q.cost !== "paid-data") continue;
    if (q.fetchMode === "auto_on_confirm" || q.fetchMode === "on_demand") out.add(id);
  }
  return out;
}

export interface QuietWinnersDataClientOptions {
  apiUrl: string;
  apiKey: string | null;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  taskStore?: RemoteTaskStore | null;
  sleep?: (ms: number) => Promise<void>;
  now?: () => Date;
  /** Maximum transient retry attempts on idempotent get_task_result polling (default 3). */
  maxPollRetries?: number;
  /** Base exponential backoff delay in ms for transient poll failures (default 500). */
  baseRetryDelayMs?: number;
  /** Maximum total wait time in ms when polling a slow request (default 120000, max 600000). */
  maxPollDurationMs?: number;
  /** Optional non-blocking hook invoked when a hosted response advertises a contract version. */
  onRemoteContractVersion?: (version: string) => void;
}

export interface QuerySiteDataCallOptions {
  host: string;
  questions: readonly string[];
  params?: Readonly<Record<string, string>> | null;
  maxCredits: number;
  taskStore?: RemoteTaskStore | null;
  maxWaitMs?: number;
  waitForCompletion?: boolean;
  resumeWindowHours?: number;
}

const KNOWN_ERROR_CODES = new Set<string>(MCP_ERROR_CODES);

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

function parsePositiveSeconds(raw: unknown, fallback: number): number {
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) {
    return Math.min(MAX_RETRY_AFTER_SECONDS, Math.max(1, Math.ceil(raw)));
  }
  return Math.min(MAX_RETRY_AFTER_SECONDS, Math.max(1, Math.ceil(fallback)));
}

function extractStringParams(raw: unknown): Record<string, string> {
  if (!isObjectRecord(raw)) return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === "string") out[k] = v;
  }
  return out;
}

function errorFromObject(errObj: Record<string, unknown>): McpToolOutcome {
  return {
    type: "error",
    code: parseKnownErrorCode(errObj.code),
    ...(isObjectRecord(errObj.data) ? { data: errObj.data } : {}),
    ...(typeof errObj.message === "string" && errObj.message.trim() ? { message: errObj.message } : {}),
    ...(typeof errObj.retryable === "boolean" ? { retryable: errObj.retryable } : {}),
  };
}

/** An error as it is kept with a slow request. */
export function errorBody(outcome: Extract<McpToolOutcome, { type: "error" }>): Record<string, unknown> {
  const { code, message, data, retryable } = outcome;
  return {
    code,
    ...(retryable === undefined ? {} : { retryable }),
    ...(message ? { message } : {}),
    ...(data ? { data } : {}),
  };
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
      const errObj = isObjectRecord(parsed.error) ? parsed.error : parsed;
      if (typeof errObj.code === "string") return errorFromObject(errObj);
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

/**
 * Minimal MCP client for Quiet Winners data: calls only `query_site_data` and `get_task_result`
 * with the data key, persists slow requests so a restart resumes them instead of re-sending, and
 * never retries a request that can spend credits.
 */
export class QuietWinnersDataClient {
  readonly apiUrl: string;
  private readonly apiKey: string | null;
  private readonly fetchFn: typeof fetch;
  private readonly timeoutMs: number;
  private readonly taskStore: RemoteTaskStore | null;
  private readonly sleepFn: (ms: number) => Promise<void>;
  private readonly nowFn: () => Date;
  private readonly maxPollRetries: number;
  private readonly baseRetryDelayMs: number;
  private readonly maxPollDurationMs: number;
  private readonly onRemoteContractVersion?: (version: string) => void;

  constructor(options: QuietWinnersDataClientOptions) {
    this.apiUrl = options.apiUrl.trim().replace(/\/+$/, "");
    this.apiKey = options.apiKey && options.apiKey.trim() ? options.apiKey.trim() : null;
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

  hasKey(): boolean {
    return this.apiKey !== null;
  }

  private notifyRemoteContractVersion(
    headers: { get(name: string): string | null } | null,
    body: Record<string, unknown> | null,
  ): void {
    try {
      const version = extractRemoteContractVersion({ headers, body });
      if (version) this.onRemoteContractVersion?.(version);
    } catch {
      // Version observation is strictly non-blocking.
    }
  }

  private async call(name: DataToolName, args: Record<string, unknown>): Promise<McpToolOutcome> {
    if (!this.apiKey) {
      return errorOutcome(
        "SERVICE_UNAVAILABLE",
        undefined,
        undefined,
        "No Quiet Winners data key is configured. Add one to providers.json or set QUIETWINNERS_API_KEY.",
      );
    }

    const endpointCheck = validateEndpointUrl(this.apiUrl);
    if (!endpointCheck.ok) {
      return errorOutcome(
        "INVALID_ARGUMENTS",
        { fields: [{ path: "baseUrl", problem: endpointCheck.error }] },
        undefined,
        `Refusing to send the data key to an unsafe endpoint URL: ${endpointCheck.error}`,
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
          authorization: `Bearer ${this.apiKey}`,
          "mcp-protocol-version": "2025-11-25",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: randomUUID(),
          method: "tools/call",
          params: { name, arguments: args },
        }),
      });

      if (res.status === 401) {
        this.notifyRemoteContractVersion(res.headers, null);
        return errorOutcome(
          "SERVICE_UNAVAILABLE",
          { auth_error: "AUTH_EXPIRED", http_status: 401, transient: false },
          undefined,
          DATA_KEY_REJECTED_MESSAGE,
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
            : DATA_KEY_FORBIDDEN_MESSAGE;
        return errorOutcome(
          explicitCode,
          { auth_error: "AUTH_FORBIDDEN", http_status: 403, transient: false },
          undefined,
          message,
        );
      }

      if (res.status === 429) {
        this.notifyRemoteContractVersion(res.headers, null);
        const rawRetryAfter = parseRawRetryAfterSeconds(res.headers.get("retry-after"), this.nowFn());
        const retryAfterSeconds =
          rawRetryAfter !== null ? Math.min(MAX_RETRY_AFTER_SECONDS, rawRetryAfter) : null;
        const exceedsCeiling = rawRetryAfter !== null && rawRetryAfter > MAX_RETRY_AFTER_SECONDS;
        const waitHint =
          retryAfterSeconds !== null
            ? `Retry after ${retryAfterSeconds} second${retryAfterSeconds === 1 ? "" : "s"}.`
            : "Wait a moment and try again.";
        return errorOutcome(
          "RATE_LIMITED",
          {
            http_status: 429,
            transient: true,
            ...(retryAfterSeconds !== null ? { retry_after_seconds: retryAfterSeconds } : {}),
            ...(exceedsCeiling ? { retry_after_exceeds_ceiling: true } : {}),
          },
          undefined,
          `Quiet Winners data rate limit reached (HTTP 429). ${waitHint}`,
        );
      }

      if (res.status >= 500 && res.status <= 599) {
        this.notifyRemoteContractVersion(res.headers, null);
        return errorOutcome(
          "SERVICE_UNAVAILABLE",
          { http_status: res.status, transient: true },
          undefined,
          `Quiet Winners data returned HTTP ${res.status}.`,
        );
      }

      const body = await tryReadJson(res);
      this.notifyRemoteContractVersion(res.headers, body);
      if (!body) {
        return errorOutcome(
          "SERVICE_UNAVAILABLE",
          { http_status: res.status, transient: res.status >= 500 },
          undefined,
          `Unexpected non-JSON response from Quiet Winners data (HTTP ${res.status}).`,
        );
      }

      if (isObjectRecord(body.error)) {
        const err = body.error;
        return errorOutcome(
          parseKnownErrorCode(err.code),
          { http_status: res.status, transient: false },
          undefined,
          typeof err.message === "string" ? err.message : `Quiet Winners data returned HTTP ${res.status}.`,
        );
      }

      const result = isObjectRecord(body.result) ? body.result : null;
      if (!result) {
        return errorOutcome(
          "SERVICE_UNAVAILABLE",
          { http_status: res.status, transient: false },
          undefined,
          "Unexpected response format from Quiet Winners data.",
        );
      }

      const structured = isObjectRecord(result.structuredContent) ? result.structuredContent : null;

      if (result.isError === true) {
        if (structured) {
          const errObj = isObjectRecord(structured.error) ? structured.error : structured;
          if (typeof errObj.code === "string") return errorFromObject(errObj);
        }
        return (
          parseErrorFromContent(result) ??
          errorOutcome("SERVICE_UNAVAILABLE", undefined, undefined, "Quiet Winners data request failed.")
        );
      }

      if (structured) {
        if (structured.ok === false || typeof structured.code === "string") {
          return errorFromObject(structured);
        }
        const value = isObjectRecord(structured.value) ? structured.value : structured;
        return okOutcome(value);
      }

      // Fall back to parsing JSON text content when structuredContent is absent.
      if (Array.isArray(result.content)) {
        for (const block of result.content) {
          if (!block || typeof block !== "object") continue;
          const text = (block as { text?: unknown }).text;
          if (typeof text !== "string") continue;
          try {
            const parsed = JSON.parse(text) as unknown;
            if (isObjectRecord(parsed)) return okOutcome(parsed);
          } catch {
            // Continue searching content blocks.
          }
        }
      }

      return errorOutcome(
        "SERVICE_UNAVAILABLE",
        undefined,
        undefined,
        "Unexpected response format from Quiet Winners data.",
      );
    } catch (error) {
      return errorOutcome(
        "SERVICE_UNAVAILABLE",
        { transient: true, network_error: true },
        undefined,
        `Could not reach Quiet Winners data: ${error instanceof Error ? error.message : String(error)}`,
      );
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Polls `get_task_result` with exponential backoff on transient failures and Retry-After on 429.
   * Polling is idempotent; the request that can spend credits is never retried.
   */
  private async pollWithTransientRetry(
    taskId: string,
    budget: { waitedMs: number; maxWaitMs: number },
  ): Promise<McpToolOutcome> {
    let lastOutcome: McpToolOutcome | null = null;
    for (let attempt = 0; attempt <= this.maxPollRetries; attempt += 1) {
      const outcome = await this.call("get_task_result", { task_id: taskId });
      // The request itself failed for good: reading it again gives the same answer
      if (outcome.type === "ok" || isTaskFailure(outcome, taskId) || !isTransientOutcome(outcome)) {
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

  /** Reads a slow request's result once (with transient retries), as `get_task_result` returns it. */
  async getTaskResult(taskId: string): Promise<McpToolOutcome> {
    return this.pollWithTransientRetry(taskId, { waitedMs: 0, maxWaitMs: this.maxPollDurationMs });
  }

  private async pollLoop(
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
    let retryAfterSeconds = parsePositiveSeconds(initialRetryAfterSeconds, DEFAULT_POLL_RETRY_AFTER_SECONDS);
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

      const polled = await this.pollWithTransientRetry(taskId, budget);
      const nowIso = this.nowFn().toISOString();

      if (polled.type === "error") {
        if (isTaskFailure(polled, taskId)) {
          options.taskStore?.updateRemoteTask(taskId, {
            status: "failed",
            result: errorBody(polled),
            updatedAt: nowIso,
          });
        } else if (polled.code === "TASK_NOT_FOUND") {
          options.taskStore?.updateRemoteTask(taskId, { status: "expired", updatedAt: nowIso });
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

      return errorOutcome(
        "SERVICE_UNAVAILABLE",
        undefined,
        undefined,
        "Unexpected get_task_result status returned by Quiet Winners data.",
      );
    }
  }

  /**
   * Sends one `query_site_data` request capped at `max_credits` and polls it to completion. A
   * pending request for the same host, questions, params and cap within the resume window is
   * resumed instead of being sent again.
   */
  async querySiteData(options: QuerySiteDataCallOptions): Promise<McpToolOutcome> {
    const taskStore = options.taskStore !== undefined ? options.taskStore : this.taskStore;
    const maxWaitMs = clampMaxWaitMs(options.maxWaitMs, this.maxPollDurationMs);
    const waitForCompletion = options.waitForCompletion ?? true;
    const resumeWindowHours = options.resumeWindowHours ?? DEFAULT_RESUME_WINDOW_HOURS;
    const nowIso = this.nowFn().toISOString();
    const params = extractStringParams(options.params ?? {});
    const maxCredits = Math.max(0, options.maxCredits);

    if (taskStore && options.host && options.questions.length) {
      const existing = taskStore.findResumableRemoteTask(
        "query_site_data",
        options.host,
        options.questions,
        params,
        nowIso,
        resumeWindowHours,
        maxCredits,
      );
      if (existing) {
        if (!waitForCompletion) {
          return okOutcome({
            status: "pending",
            task_id: existing.taskId,
            retry_after_seconds: existing.retryAfterSeconds ?? DEFAULT_POLL_RETRY_AFTER_SECONDS,
          });
        }
        return this.pollLoop(
          existing.taskId,
          existing.retryAfterSeconds ?? DEFAULT_POLL_RETRY_AFTER_SECONDS,
          { taskStore, maxWaitMs, pollImmediately: true },
        );
      }
    }

    const initial = await this.call("query_site_data", {
      host: options.host,
      questions: [...options.questions],
      ...(Object.keys(params).length > 0 ? { params } : {}),
      max_credits: maxCredits,
    });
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
        toolName: "query_site_data",
        host: options.host,
        questions: [...options.questions],
        params,
        maxCredits,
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

      return this.pollLoop(taskId, retryAfterSeconds, {
        taskStore,
        maxWaitMs,
        pollImmediately: false,
        initialEtaSeconds: etaSeconds,
      });
    }

    return initial;
  }
}

export interface QuietWinnersDataProviderOptions {
  apiKey?: string | null;
  enabled?: boolean;
  /** Overrides the hosted endpoint; only the official host, or loopback when explicitly allowed. */
  baseUrl?: string;
  allowLoopbackBaseUrl?: boolean;
  fetchImpl?: typeof fetch;
  registry?: Registry;
  taskStore?: RemoteTaskStore | null;
  sleep?: (ms: number) => Promise<void>;
  now?: () => Date;
  maxPollDurationMs?: number;
  waitForCompletion?: boolean;
  onRemoteContractVersion?: (version: string) => void;
}

/**
 * Resolves the endpoint a data key may be sent to: the official host over https, or a loopback
 * URL when explicitly allowed for local testing. Returns null for anything else.
 */
export function resolveQuietWinnersDataUrl(
  baseUrl: string | undefined,
  allowLoopback: boolean,
): string | null {
  const raw = baseUrl?.trim() ? baseUrl.trim() : DEFAULT_QUIETWINNERS_DATA_URL;
  const checked = validateEndpointUrl(raw);
  if (!checked.ok) return null;
  if (checked.hostname === QUIETWINNERS_DATA_HOST && raw.toLowerCase().startsWith("https://")) {
    return checked.url;
  }
  if (checked.isLoopback && allowLoopback) return checked.url;
  return null;
}

function quoteChangedMessage(
  { questions, params }: Pick<ProviderFetchRequest, "questions" | "params">,
  data: Record<string, unknown> | undefined,
): string {
  const needed = typeof data?.new_credits === "number" ? data.new_credits : null;
  const allowed = typeof data?.quoted_credits === "number" ? data.quoted_credits : null;
  const what = questions.join(", ");
  if (needed === null) {
    return `Quiet Winners data needs more credits than allowed for ${what}. Nothing was charged.`;
  }
  return `Quiet Winners data can answer ${what} for ${needed} credits (allowed: ${allowed ?? 0}). Nothing was charged. Ask the user; if they agree, call query_site_data with ${params ? "the same question and params," : "these questions"} and max_credits ${needed}.`;
}

export class QuietWinnersDataProvider implements DataSourceProvider {
  readonly id = "quietwinners" as const;
  readonly tier = "byok" as const;
  readonly displayName = "Quiet Winners data";
  readonly keyEnvVar = "QUIETWINNERS_API_KEY";

  private readonly apiKey: string | null;
  private readonly enabled: boolean;
  private readonly endpoint: string;
  private readonly baseUrlError: string | null;
  private readonly supported: ReadonlySet<string>;
  private readonly waitForCompletion: boolean;
  private readonly maxPollDurationMs: number | undefined;
  private readonly client: QuietWinnersDataClient;

  constructor(options: QuietWinnersDataProviderOptions = {}) {
    this.apiKey = options.apiKey && options.apiKey.trim() ? options.apiKey.trim() : null;
    this.enabled = options.enabled ?? true;
    // Like the other keyed providers, a baseUrl that is not allowed is reported on every request
    // and nothing is sent, so the key never leaves for another host.
    const allowed = resolveQuietWinnersDataUrl(options.baseUrl, options.allowLoopbackBaseUrl === true);
    this.endpoint = allowed ?? DEFAULT_QUIETWINNERS_DATA_URL;
    this.baseUrlError = allowed
      ? null
      : `Custom baseUrl for quietwinners must target official host ${QUIETWINNERS_DATA_HOST} over https:// (or a loopback address when allowed for testing).`;
    this.supported = quietWinnersDataQuestions(options.registry ?? defaultRegistry());
    this.waitForCompletion = options.waitForCompletion ?? true;
    this.maxPollDurationMs = options.maxPollDurationMs;
    this.client = new QuietWinnersDataClient({
      apiUrl: this.endpoint,
      apiKey: this.apiKey,
      fetchImpl: options.fetchImpl,
      taskStore: options.taskStore ?? null,
      sleep: options.sleep,
      now: options.now,
      maxPollDurationMs: options.maxPollDurationMs,
      onRemoteContractVersion: options.onRemoteContractVersion,
    });
  }

  supportsQuestion(question: string): boolean {
    return this.supported.has(question);
  }

  isConfigured(): boolean {
    return this.enabled && this.apiKey !== null;
  }

  /** The client behind this provider, for polling slow requests by task id. */
  dataClient(): QuietWinnersDataClient {
    return this.client;
  }

  async fetch(request: ProviderFetchRequest): Promise<ProviderFetchOutcome> {
    if (!this.isConfigured()) {
      return {
        status: "unconfigured",
        providerId: this.id,
        tier: this.tier,
        reason: "No Quiet Winners data key is configured. Add one to providers.json or set QUIETWINNERS_API_KEY.",
      };
    }

    if (this.baseUrlError) {
      return {
        status: "error",
        providerId: this.id,
        tier: this.tier,
        code: "INVALID_ARGUMENTS",
        retryable: false,
        message: this.baseUrlError,
      };
    }

    const maxCredits =
      typeof request.maxCredits === "number" && Number.isFinite(request.maxCredits)
        ? Math.max(0, request.maxCredits)
        : 0;
    const outcome = await this.client.querySiteData({
      host: request.host,
      questions: request.questions,
      params: request.params ?? null,
      maxCredits,
      waitForCompletion: this.waitForCompletion,
      ...(this.maxPollDurationMs !== undefined ? { maxWaitMs: this.maxPollDurationMs } : {}),
    });

    if (outcome.type === "error") {
      const isAuthExpired = outcome.data?.auth_error === "AUTH_EXPIRED";
      const code = isAuthExpired ? "AUTH_EXPIRED" : outcome.code;
      const retryAfterSeconds =
        typeof outcome.data?.retry_after_seconds === "number"
          ? outcome.data.retry_after_seconds
          : undefined;
      const retryable =
        !isAuthExpired &&
        outcome.data?.auth_error !== "AUTH_FORBIDDEN" &&
        (outcome.code === "RATE_LIMITED" || outcome.data?.transient === true);
      const message =
        outcome.code === "QUOTE_CHANGED"
          ? quoteChangedMessage(request, outcome.data)
          : (outcome.message ?? `Quiet Winners data returned ${code}.`);
      return {
        status: "error",
        providerId: this.id,
        tier: this.tier,
        code,
        retryable,
        message,
        ...(outcome.data ? { details: outcome.data } : {}),
        ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
      };
    }

    const val = outcome.value;
    if (val.status === "pending" && typeof val.task_id === "string") {
      return {
        status: "pending",
        providerId: this.id,
        tier: this.tier,
        taskId: val.task_id,
        retryAfterSeconds: parsePositiveSeconds(val.retry_after_seconds, DEFAULT_POLL_RETRY_AFTER_SECONDS),
        etaSeconds: typeof val.eta_seconds === "number" ? val.eta_seconds : null,
      };
    }

    if (!Array.isArray(val.results)) {
      return {
        status: "error",
        providerId: this.id,
        tier: this.tier,
        code: "MALFORMED_RESPONSE",
        retryable: false,
        message: "Quiet Winners data returned a query_site_data payload without results.",
      };
    }

    const results: ProviderQuestionResult[] = [];
    for (const rawItem of val.results) {
      const parsed = normalizeRemoteQuestionResult(rawItem);
      if (parsed) results.push(parsed);
    }
    const chargedCredits =
      typeof val.charged_credits === "number" && Number.isFinite(val.charged_credits)
        ? val.charged_credits
        : results.reduce((sum, r) => sum + (r.chargedCredits ?? 0), 0);

    return {
      status: "done",
      providerId: this.id,
      tier: this.tier,
      results,
      chargedCredits,
    };
  }
}

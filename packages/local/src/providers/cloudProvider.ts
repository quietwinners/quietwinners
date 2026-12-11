// Tier 2 (cloud, primary recommended paid path): Quiet Winners Cloud provider via /mcp query_site_data.
import {
  defaultRegistry,
  type DataSourceProvider,
  type ProviderFetchOutcome,
  type ProviderFetchRequest,
  type ProviderQuestionResult,
  type Registry,
} from "@quietwinners/core";

import {
  AUTH_EXPIRED_MESSAGE,
  DEFAULT_MAX_POLL_DURATION_MS,
  DEFAULT_POLL_RETRY_AFTER_SECONDS,
  type RemoteMcpClient,
} from "../remote/client.js";
import type { RemoteTaskStore, SqliteSiteResearchStore } from "../storage/sqlite.js";

import {
  normalizeCloudQuestionResult,
  persistProviderResultsToSiteResearch,
} from "./persist.js";

export interface QuietWinnersCloudProviderOptions {
  remote: RemoteMcpClient;
  enabled?: boolean;
  registry?: Registry;
  siteResearch?: SqliteSiteResearchStore | null;
  taskStore?: RemoteTaskStore | null;
  maxPollDurationMs?: number;
  waitForCompletion?: boolean;
  now?: () => Date;
}

function buildErrorGuidance(code: string, message: string): string {
  if (code === "AUTH_EXPIRED") {
    return AUTH_EXPIRED_MESSAGE;
  }
  if (code === "INSUFFICIENT_CREDITS") {
    return `${message} Add credits in your Quiet Winners account or explicitly configure an optional BYOK provider override in ~/.quietwinners/providers.json.`;
  }
  if (code === "MEMBERSHIP_REQUIRED") {
    return `${message} Upgrade your Quiet Winners plan or explicitly configure an optional BYOK provider override in ~/.quietwinners/providers.json.`;
  }
  if (code === "RATE_LIMITED") {
    return `${message} No other paid provider was called automatically.`;
  }
  return message;
}

export class QuietWinnersCloudProvider implements DataSourceProvider {
  readonly id = "quietwinners_cloud" as const;
  readonly tier = "cloud" as const;
  readonly displayName = "Quiet Winners Cloud";

  private readonly remote: RemoteMcpClient;
  private readonly enabled: boolean;
  private readonly registry: Registry;
  private readonly siteResearch: SqliteSiteResearchStore | null;
  private readonly taskStore: RemoteTaskStore | null;
  private readonly maxPollDurationMs: number;
  private readonly waitForCompletion: boolean;
  private readonly nowFn: () => Date;

  constructor(options: QuietWinnersCloudProviderOptions) {
    this.remote = options.remote;
    this.enabled = options.enabled ?? true;
    this.registry = options.registry ?? defaultRegistry();
    this.siteResearch = options.siteResearch ?? null;
    this.taskStore = options.taskStore ?? options.siteResearch ?? null;
    this.maxPollDurationMs = options.maxPollDurationMs ?? DEFAULT_MAX_POLL_DURATION_MS;
    this.waitForCompletion = options.waitForCompletion ?? true;
    this.nowFn = options.now ?? (() => new Date());
  }

  supportsQuestion(question: string): boolean {
    const def = this.registry.questions.get(question);
    if (!def) return false;
    return def.fetchMode === "auto_on_confirm" || def.fetchMode === "on_demand";
  }

  isConfigured(): boolean {
    return this.enabled && this.remote.isConnected();
  }

  async fetch(request: ProviderFetchRequest): Promise<ProviderFetchOutcome> {
    if (!this.isConfigured()) {
      return {
        status: "unconfigured",
        providerId: this.id,
        tier: this.tier,
        reason:
          "Quiet Winners Cloud is not configured. Run `quietwinners login` or set QUIETWINNERS_TOKEN.",
      };
    }

    const args: Record<string, unknown> = {
      host: request.host,
      questions: [...request.questions],
      ...(request.params && Object.keys(request.params).length > 0
        ? { params: { ...request.params } }
        : {}),
      ...(request.maxCredits !== undefined ? { max_credits: request.maxCredits } : {}),
    };

    const outcome = await this.remote.callSlowToolWithPolling("query_site_data", args, {
      host: request.host,
      questions: request.questions,
      params: request.params,
      taskStore: this.taskStore,
      maxWaitMs: this.maxPollDurationMs,
      waitForCompletion: this.waitForCompletion,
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
        (outcome.code === "RATE_LIMITED" ||
          outcome.data?.transient === true ||
          outcome.code === "SERVICE_UNAVAILABLE");
      const rawMessage = outcome.message ?? `Quiet Winners Cloud returned ${code}.`;
      return {
        status: "error",
        providerId: this.id,
        tier: this.tier,
        code,
        retryable,
        message: buildErrorGuidance(code, rawMessage),
        ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
      };
    }

    const val = outcome.value;
    if (val.status === "pending" && typeof val.task_id === "string") {
      const retryAfterSeconds =
        typeof val.retry_after_seconds === "number" && val.retry_after_seconds >= 1
          ? Math.ceil(val.retry_after_seconds)
          : DEFAULT_POLL_RETRY_AFTER_SECONDS;
      const etaSeconds = typeof val.eta_seconds === "number" ? val.eta_seconds : null;
      return {
        status: "pending",
        providerId: this.id,
        tier: this.tier,
        taskId: val.task_id,
        retryAfterSeconds,
        etaSeconds,
      };
    }

    if (!Array.isArray(val.results)) {
      return {
        status: "error",
        providerId: this.id,
        tier: this.tier,
        code: "MALFORMED_RESPONSE",
        retryable: false,
        message: "Quiet Winners Cloud returned an unexpected query_site_data payload without results.",
      };
    }

    const results: ProviderQuestionResult[] = [];
    for (const rawItem of val.results) {
      const parsed = normalizeCloudQuestionResult(rawItem);
      if (parsed) results.push(parsed);
    }

    const chargedCredits =
      typeof val.charged_credits === "number" && Number.isFinite(val.charged_credits)
        ? val.charged_credits
        : results.reduce((sum, r) => sum + (r.chargedCredits ?? 0), 0);

    if (this.siteResearch) {
      await persistProviderResultsToSiteResearch({
        siteResearch: this.siteResearch,
        registry: this.registry,
        host: request.host,
        providerId: this.id,
        sourceName: this.displayName,
        findingSource: "data_service",
        results,
        params: request.params,
        now: this.nowFn(),
      });
    }

    return {
      status: "done",
      providerId: this.id,
      tier: this.tier,
      results,
      chargedCredits,
    };
  }
}

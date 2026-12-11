// Wires all six @quietwinners/core ports and 4-tier data providers into a self-contained local runtime.
import {
  checkAnalyzableHost,
  createToolDispatcher,
  defaultRegistry,
  errorOutcome,
  MCP_ERROR_CODES,
  nextStep,
  notice,
  okOutcome,
  type CorePorts,
  type DataSourceProvider,
  type McpErrorCode,
  type McpToolName,
  type McpToolOutcome,
  type ProviderConfigStore,
  type ProviderQuestionResult,
  type Registry,
  type StoredProvidersConfig,
  type ToolDispatcher,
} from "@quietwinners/core";

import { LocalBillingPort } from "./billing/localBilling.js";
import { loadLocalConfig, type LocalRuntimeConfig } from "./config.js";
import type { SafeFetchOptions } from "./net/safeFetch.js";
import {
  buildProviderChain,
  FileProviderConfigStore,
  normalizeCloudQuestionResult,
  persistProviderResultsToSiteResearch,
  ProvidersConfigError,
  routeQuestionsAcrossProviders,
} from "./providers/index.js";
import {
  DEFAULT_RESUME_WINDOW_HOURS,
  LocalJudgmentRunner,
  RemoteMcpClient,
} from "./remote/client.js";
import { LocalDataFetcher, type LocalDataFetcherOptions } from "./sources/freeSources.js";
import { LocalPlaybookStore } from "./storage/localPlaybooks.js";
import { SqliteSiteResearchStore } from "./storage/sqlite.js";
import { LocalQuoteVerifier } from "./verify/quoteVerifier.js";

export interface LocalRuntimeOptions {
  dbPath?: string;
  playbooksDir?: string;
  configPath?: string;
  providersConfigPath?: string;
  providersConfigStore?: ProviderConfigStore;
  token?: string | null;
  apiUrl?: string;
  viewerOrigin?: string | null;
  registry?: Registry;
  now?: () => Date;
  env?: NodeJS.ProcessEnv;
  fetchOptions?: SafeFetchOptions;
  dataFetcherOptions?: Omit<LocalDataFetcherOptions, "remote">;
  remoteFetchImpl?: typeof fetch;
  remoteSleep?: (ms: number) => Promise<void>;
  remoteMaxPollRetries?: number;
  remoteBaseRetryDelayMs?: number;
  remoteMaxPollDurationMs?: number;
  remoteWaitForCompletion?: boolean;
  byokFetchImpl?: typeof fetch;
  customProviders?: readonly DataSourceProvider[];
}

export interface LocalRuntime {
  config: LocalRuntimeConfig;
  registry: Registry;
  siteResearch: SqliteSiteResearchStore;
  remote: RemoteMcpClient;
  providersConfigStore: ProviderConfigStore;
  registerProvider(provider: DataSourceProvider): void;
  listProviders(): Promise<DataSourceProvider[]>;
  ports: CorePorts;
  dispatch: ToolDispatcher;
  close(): void;
}

const KNOWN_MCP_ERROR_CODES = new Set<string>(MCP_ERROR_CODES);
const ALLOWED_ITEM_ERROR_CODES = new Set<string>([
  "INVALID_ARGUMENTS",
  "SITE_RESTRICTED",
  "SOURCE_UNAVAILABLE",
  "INTERNAL_ERROR",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function mapProviderErrorToMcpOutcome(outcome: {
  providerId: string;
  code: string;
  message: string;
  retryAfterSeconds?: number;
}): McpToolOutcome {
  if (outcome.code === "AUTH_EXPIRED" || outcome.code === "AUTH_INVALID") {
    return errorOutcome(
      "SERVICE_UNAVAILABLE",
      { auth_error: outcome.code, provider: outcome.providerId },
      [nextStep("CONNECT_ACCOUNT")],
      outcome.message,
    );
  }
  if (outcome.code === "AUTH_FORBIDDEN") {
    return errorOutcome(
      "INSUFFICIENT_SCOPE",
      { auth_error: "AUTH_FORBIDDEN", provider: outcome.providerId },
      undefined,
      outcome.message,
    );
  }
  if (outcome.code === "RATE_LIMITED") {
    return errorOutcome(
      "RATE_LIMITED",
      {
        provider: outcome.providerId,
        ...(outcome.retryAfterSeconds !== undefined
          ? { retry_after_seconds: outcome.retryAfterSeconds }
          : {}),
      },
      undefined,
      outcome.message,
    );
  }
  if (KNOWN_MCP_ERROR_CODES.has(outcome.code)) {
    const next =
      outcome.code === "INSUFFICIENT_CREDITS"
        ? [nextStep("ADD_CREDITS")]
        : outcome.code === "SERVICE_UNAVAILABLE"
          ? [nextStep("CONNECT_ACCOUNT")]
          : undefined;
    return errorOutcome(
      outcome.code as McpErrorCode,
      { provider: outcome.providerId },
      next,
      outcome.message,
    );
  }
  return errorOutcome(
    "SOURCE_UNAVAILABLE",
    { provider: outcome.providerId, provider_error: outcome.code },
    undefined,
    outcome.message,
  );
}

function normalizeIsoDate(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null;
  return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : null;
}

function formatContractQuestionResult(item: ProviderQuestionResult): Record<string, unknown> {
  const errorCode =
    item.errorCode && ALLOWED_ITEM_ERROR_CODES.has(item.errorCode) ? item.errorCode : null;
  const records = Array.isArray(item.records)
    ? item.records.filter((r): r is Record<string, unknown> => isRecord(r))
    : undefined;
  return {
    question: item.question,
    status: item.status,
    charged_credits:
      typeof item.chargedCredits === "number" && Number.isFinite(item.chargedCredits)
        ? Math.max(0, item.chargedCredits)
        : 0,
    as_of: normalizeIsoDate(item.asOf),
    ...(item.value !== undefined ? { value: item.value } : {}),
    summary: item.summary ?? null,
    ...(records ? { records } : {}),
    error_code: errorCode,
  };
}

function normalizeFailedTaskErrorBody(raw: Record<string, unknown> | null): Record<string, unknown> {
  const obj = raw ?? {};
  const code =
    typeof obj.code === "string" && KNOWN_MCP_ERROR_CODES.has(obj.code)
      ? obj.code
      : "SERVICE_UNAVAILABLE";
  const retryable = typeof obj.retryable === "boolean" ? obj.retryable : false;
  const message =
    typeof obj.message === "string" && obj.message.trim()
      ? obj.message
      : "Remote background task failed.";
  return {
    code,
    retryable,
    message,
    ...(isRecord(obj.data) ? { data: obj.data } : {}),
  };
}

export function createLocalRuntime(options: LocalRuntimeOptions = {}): LocalRuntime {
  const env = options.env ?? process.env;
  const nowFn = options.now ?? (() => new Date());

  const config = loadLocalConfig(
    {
      dbPath: options.dbPath,
      playbooksDir: options.playbooksDir,
      configPath: options.configPath,
      providersConfigPath: options.providersConfigPath,
      token: options.token,
      apiUrl: options.apiUrl,
      viewerOrigin: options.viewerOrigin,
    },
    env,
  );

  const registry = options.registry ?? defaultRegistry();
  const siteResearch = new SqliteSiteResearchStore({
    dbPath: config.dbPath,
    viewerOrigin: config.viewerOrigin,
  });

  const providersConfigStore: ProviderConfigStore =
    options.providersConfigStore ?? new FileProviderConfigStore(config.providersConfigPath);

  const billingSecret = siteResearch.getOrCreateSecret("billing_hmac_secret");
  const billing = new LocalBillingPort(billingSecret);
  const remote = new RemoteMcpClient({
    apiUrl: config.apiUrl,
    token: config.token,
    fetchImpl: options.remoteFetchImpl,
    taskStore: siteResearch,
    sleep: options.remoteSleep,
    now: nowFn,
    maxPollRetries: options.remoteMaxPollRetries,
    baseRetryDelayMs: options.remoteBaseRetryDelayMs,
    maxPollDurationMs: options.remoteMaxPollDurationMs,
  });

  const quoteVerifier = new LocalQuoteVerifier(options.fetchOptions);
  const dataFetcher = new LocalDataFetcher({
    fetchOptions: options.fetchOptions,
    ...options.dataFetcherOptions,
    remote,
  });
  const judgmentRunner = new LocalJudgmentRunner(remote);
  const clock = { now: nowFn };
  const playbooks = new LocalPlaybookStore(config.playbooksDir);

  const customProviders: DataSourceProvider[] = options.customProviders
    ? [...options.customProviders]
    : [];

  function registerProvider(provider: DataSourceProvider): void {
    const idx = customProviders.findIndex((p) => p.id === provider.id);
    if (idx >= 0) customProviders[idx] = provider;
    else customProviders.push(provider);
  }

  async function resolveProviders(
    storedConfig?: StoredProvidersConfig,
  ): Promise<{ config: StoredProvidersConfig; providers: DataSourceProvider[] }> {
    const providerCfg = storedConfig ?? (await providersConfigStore.read());
    const providers = buildProviderChain({
      dataFetcher,
      remote,
      registry,
      siteResearch,
      taskStore: siteResearch,
      config: providerCfg,
      env,
      byokFetchImpl: options.byokFetchImpl,
      now: nowFn,
      maxPollDurationMs: options.remoteMaxPollDurationMs,
      waitForCompletion: options.remoteWaitForCompletion,
      customProviders,
    });
    return { config: providerCfg, providers };
  }

  const ports: CorePorts = {
    registry,
    siteResearch,
    quoteVerifier,
    dataFetcher,
    judgmentRunner,
    billing,
    clock,
    remote,
    projects: siteResearch,
    playbooks,
  };

  const baseDispatch = createToolDispatcher(ports);

  const dispatch: ToolDispatcher = async (
    name: McpToolName,
    args: Record<string, unknown>,
  ): Promise<McpToolOutcome> => {
    if (name === "query_site_data") {
      const checked = checkAnalyzableHost(String(args.host ?? ""));
      if (!checked.ok) {
        return errorOutcome("INVALID_ARGUMENTS", {
          fields: [
            {
              path: "host",
              problem:
                checked.problem === "shared_host"
                  ? "sites on shared hosting subdomains are not supported"
                  : "not a public website host name",
            },
          ],
        });
      }

      const rawQuestions = Array.isArray(args.questions) ? args.questions.map(String) : [];
      const unknownProblems = rawQuestions
        .map((q, idx) =>
          registry.questions.has(q)
            ? null
            : { path: `questions[${idx}]`, problem: `unknown question id "${q}"` },
        )
        .filter((p): p is { path: string; problem: string } => p !== null);
      if (unknownProblems.length > 0 || rawQuestions.length === 0) {
        return errorOutcome("INVALID_ARGUMENTS", {
          fields:
            unknownProblems.length > 0
              ? unknownProblems
              : [{ path: "questions", problem: "at least one question is required" }],
        });
      }

      const params = isRecord(args.params)
        ? Object.fromEntries(
            Object.entries(args.params)
              .filter(([, v]) => typeof v === "string")
              .map(([k, v]) => [k, String(v)]),
          )
        : undefined;
      const maxCredits =
        typeof args.max_credits === "number" && Number.isFinite(args.max_credits)
          ? args.max_credits
          : undefined;

      let resolved: { config: StoredProvidersConfig; providers: DataSourceProvider[] };
      try {
        resolved = await resolveProviders();
      } catch (error) {
        if (error instanceof ProvidersConfigError) {
          return errorOutcome(
            "INVALID_ARGUMENTS",
            {
              fields: [{ path: "providers.json", problem: error.message }],
            },
            undefined,
            error.message,
          );
        }
        throw error;
      }

      const routed = await routeQuestionsAcrossProviders(
        {
          host: checked.site.host,
          questions: rawQuestions,
          ...(params && Object.keys(params).length > 0 ? { params } : {}),
          ...(maxCredits !== undefined ? { maxCredits } : {}),
        },
        resolved.providers,
        resolved.config,
      );

      if (routed.status === "unconfigured") {
        return errorOutcome(
          "SERVICE_UNAVAILABLE",
          { provider: routed.providerId },
          [nextStep("CONNECT_ACCOUNT")],
          `${routed.reason} Run \`quietwinners login\`, set QUIETWINNERS_TOKEN, or configure an optional BYOK adapter key in ~/.quietwinners/providers.json.`,
        );
      }

      if (routed.status === "error") {
        return mapProviderErrorToMcpOutcome(routed);
      }

      if (routed.status === "pending") {
        return okOutcome(
          {
            status: "pending",
            task_id: routed.taskId,
            retry_after_seconds: routed.retryAfterSeconds,
            ...(routed.etaSeconds !== null && routed.etaSeconds !== undefined
              ? { eta_seconds: routed.etaSeconds }
              : {}),
          },
          { next: [nextStep("CHECK_TASK", { task_id: routed.taskId })] },
        );
      }

      // Persist each non-cloud item with its exact per-question provider provenance
      // (QuietWinnersCloudProvider already persists its own results with source_name "Quiet Winners Cloud").
      const now = nowFn();
      for (const item of routed.results) {
        const itemProviderId =
          routed.providerByQuestion[item.question] ?? routed.providerIds[0] ?? "local";
        if (itemProviderId === "quietwinners_cloud") continue;
        await persistProviderResultsToSiteResearch({
          siteResearch,
          registry,
          host: checked.site.host,
          providerId: itemProviderId,
          sourceName: itemProviderId,
          findingSource: "local",
          results: [item],
          params,
          now,
        });
      }

      const formattedResults = routed.results.map(formatContractQuestionResult);
      const hasFailed = routed.results.some((r) => r.status === "failed");
      return okOutcome(
        {
          status: "done",
          host: checked.site.host,
          provider: routed.providerIds.join(","),
          results: formattedResults,
          charged_credits: routed.chargedCredits,
          balance_credits: null,
        },
        hasFailed ? { notices: [notice("PARTIAL_FAILURE")] } : {},
      );
    }

    if (name === "get_task_result" && typeof args.task_id === "string") {
      const localTask = await siteResearch.getTask(args.task_id);
      if (!localTask) {
        const remoteTask = siteResearch.getRemoteTask(args.task_id);
        if (remoteTask) {
          const now = nowFn();
          const nowIso = now.toISOString();

          if (remoteTask.status === "done" && remoteTask.result) {
            return okOutcome({
              status: "done",
              task_id: remoteTask.taskId,
              tool: remoteTask.toolName,
              result: remoteTask.result,
            });
          }
          if (remoteTask.status === "failed") {
            return okOutcome({
              status: "failed",
              task_id: remoteTask.taskId,
              tool: remoteTask.toolName,
              error: normalizeFailedTaskErrorBody(remoteTask.result),
            });
          }
          if (remoteTask.status === "expired") {
            return errorOutcome(
              "TASK_NOT_FOUND",
              undefined,
              undefined,
              "Remote task expired after 24 hours. Start a fresh query.",
            );
          }

          // Enforce the 24-hour expiry window before contacting the remote server.
          const createdMs = Date.parse(remoteTask.createdAt);
          const maxAgeMs = DEFAULT_RESUME_WINDOW_HOURS * 60 * 60 * 1000;
          if (!Number.isFinite(createdMs) || now.getTime() - createdMs > maxAgeMs) {
            siteResearch.updateRemoteTask(remoteTask.taskId, {
              status: "expired",
              updatedAt: nowIso,
            });
            return errorOutcome(
              "TASK_NOT_FOUND",
              undefined,
              undefined,
              "Remote task expired after 24 hours. Start a fresh query.",
            );
          }

          if (remote.isConnected()) {
            const polled = await remote.callTool("get_task_result", args);
            const updatedAt = nowFn().toISOString();
            if (polled.type === "error") {
              if (polled.code === "TASK_NOT_FOUND") {
                siteResearch.updateRemoteTask(remoteTask.taskId, {
                  status: "expired",
                  updatedAt,
                });
              }
              return polled;
            }
            if (polled.value.status === "done") {
              const resultObj = isRecord(polled.value.result) ? polled.value.result : polled.value;
              siteResearch.updateRemoteTask(remoteTask.taskId, {
                status: "done",
                result: resultObj,
                updatedAt,
              });
              if (remoteTask.toolName === "query_site_data" && Array.isArray(resultObj.results)) {
                const normalizedItems: ProviderQuestionResult[] = [];
                for (const rawItem of resultObj.results) {
                  const parsed = normalizeCloudQuestionResult(rawItem);
                  if (parsed) normalizedItems.push(parsed);
                }
                const targetHost =
                  typeof resultObj.host === "string" && resultObj.host.trim()
                    ? resultObj.host.trim()
                    : remoteTask.host;
                if (targetHost && normalizedItems.length > 0) {
                  await persistProviderResultsToSiteResearch({
                    siteResearch,
                    registry,
                    host: targetHost,
                    providerId: "quietwinners_cloud",
                    sourceName: "Quiet Winners Cloud",
                    findingSource: "data_service",
                    results: normalizedItems,
                    params: remoteTask.params,
                    now: nowFn(),
                  });
                }
              }
            } else if (polled.value.status === "failed") {
              const errObj = isRecord(polled.value.error) ? polled.value.error : {};
              siteResearch.updateRemoteTask(remoteTask.taskId, {
                status: "failed",
                result: errObj,
                updatedAt,
              });
            } else if (polled.value.status === "pending") {
              const nextRetry =
                typeof polled.value.retry_after_seconds === "number"
                  ? Math.max(1, Math.ceil(polled.value.retry_after_seconds))
                  : remoteTask.retryAfterSeconds;
              siteResearch.updateRemoteTask(remoteTask.taskId, {
                status: "pending",
                retryAfterSeconds: nextRetry,
                updatedAt,
              });
            }
            return polled;
          }
        }
      }
    }

    return baseDispatch(name, args);
  };

  return {
    config,
    registry,
    siteResearch,
    remote,
    providersConfigStore,
    registerProvider,
    async listProviders() {
      const { providers } = await resolveProviders();
      return providers;
    },
    ports,
    dispatch,
    close() {
      siteResearch.close();
    },
  };
}

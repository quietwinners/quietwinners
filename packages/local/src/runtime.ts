// Wires all six @quietwinners/core ports and 4-tier data providers into a self-contained local runtime.
import {
  checkAnalyzableHost,
  createToolDispatcher,
  decodeWatchCursor,
  defaultRegistry,
  encodeWatchCursor,
  errorOutcome,
  filterVisibleWatchUpdates,
  isLocalProjectId,
  MCP_ERROR_CODES,
  monthlyRunsForFrequency,
  nextStep,
  normalizeHost,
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
  type WatchDiffSource,
  type WatchFeedbackTargetType,
  type WatchFeedbackVerdict,
  type WatchFrequency,
  type WatchItemKind,
  type WatchMuteRule,
} from "@quietwinners/core";

import { LocalBillingPort } from "./billing/localBilling.js";
import { loadLocalConfig, type LocalRuntimeConfig } from "./config.js";
import type { SafeFetchOptions } from "./net/safeFetch.js";
import {
  buildProviderChain,
  FileProviderConfigStore,
  normalizeCloudQuestionResult,
  OFFICIAL_BYOK_ENV_VARS,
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
import {
  canonicalParamsJson,
  SqliteSiteResearchStore,
  type LocalWatchItemMutationInput,
  type StoredLocalMuteRule,
  type StoredLocalWatch,
  type StoredSiteDiff,
} from "./storage/sqlite.js";
import { LocalQuoteVerifier } from "./verify/quoteVerifier.js";
import {
  ContractVersionNotifier,
  type ReleaseVersionProvider,
  type VersionCheckResult,
} from "./versionCheck.js";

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
  allowLoopbackByokBaseUrl?: boolean;
  customProviders?: readonly DataSourceProvider[];
  /** Optional callback invoked once per session when a newer contract version is observed. */
  onUpdateNotice?: (notice: VersionCheckResult) => void;
  /** Optional custom release version provider for pure local mode version checks. */
  releaseVersionProvider?: ReleaseVersionProvider | null;
  /** Optional pre-configured version notifier instance. */
  versionNotifier?: ContractVersionNotifier;
}

export interface LocalRuntime {
  config: LocalRuntimeConfig;
  registry: Registry;
  siteResearch: SqliteSiteResearchStore;
  remote: RemoteMcpClient;
  providersConfigStore: ProviderConfigStore;
  versionNotifier: ContractVersionNotifier;
  registerProvider(provider: DataSourceProvider): void;
  listProviders(): Promise<DataSourceProvider[]>;
  updateCloudCredentials(token: string | null, apiUrl?: string): void;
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

const LOCAL_DIFF_OFFLINE_NOTE =
  "Local site_diffs are recorded only when local teardown or site research comparisons are re-run (no local background daemon). Connect Quiet Winners Cloud with `quietwinners login` for scheduled monitoring.";

const LOCAL_WATCHLIST_OFFLINE_NOTE =
  "Local watchlist is stored in SQLite with zero billing and no background polling daemon. Connect Quiet Winners Cloud with `quietwinners login` for scheduled monitoring.";

function findLocalProjectIdInArgs(args: Record<string, unknown>): string | null {
  if (typeof args.project_id === "string") {
    const trimmed = args.project_id.trim();
    if (isLocalProjectId(trimmed)) return trimmed;
  }
  for (const key of ["link_project_ids", "unlink_project_ids"] as const) {
    const list = args[key];
    if (!Array.isArray(list)) continue;
    for (const id of list) {
      if (typeof id === "string") {
        const trimmed = id.trim();
        if (isLocalProjectId(trimmed)) return trimmed;
      }
    }
  }
  return null;
}

function toCoreMuteRules(rules: readonly StoredLocalMuteRule[]): WatchMuteRule[] {
  return rules.map((r) => ({
    scope: r.scope,
    projectId: r.projectId,
    match: {
      ...(r.scopeJson.host ? { host: r.scopeJson.host } : {}),
      ...(r.scopeJson.diff_type ? { diffType: r.scopeJson.diff_type } : {}),
      ...(r.scopeJson.question ? { question: r.scopeJson.question } : {}),
      ...(r.scopeJson.min_impact_score !== undefined
        ? { minImpactScore: r.scopeJson.min_impact_score }
        : {}),
    },
  }));
}

interface ContractWatchUpdateItem {
  id: string;
  diff_source: WatchDiffSource;
  diff_type: string;
  host: string | null;
  project_ids: string[];
  account_level: boolean;
  data_month: string | null;
  summary: string;
  variant_kind: "suspected_ab_test" | "regional_or_variant_pricing" | null;
  question: string | null;
  insight: Record<string, unknown> | null;
  detail: Record<string, unknown> | null;
  archived: boolean;
  created_at: string;
}

function formatLocalDiffAsUpdateItem(
  siteResearch: SqliteSiteResearchStore,
  diff: StoredSiteDiff,
): ContractWatchUpdateItem {
  const linkInfo = siteResearch.getLinkedProjectIdsForHost(diff.host);
  return {
    id: diff.id,
    diff_source: "site_diffs",
    diff_type: diff.diffType,
    host: diff.host,
    project_ids: linkInfo.projectIds,
    account_level: linkInfo.hasWatch ? linkInfo.accountPinned : true,
    data_month: diff.dataMonth,
    summary: diff.summary,
    variant_kind: diff.variantKind,
    question: diff.question,
    insight: {
      note: LOCAL_DIFF_OFFLINE_NOTE,
    },
    detail: diff.detail,
    archived: diff.archivedAt !== null,
    created_at: diff.createdAt,
  };
}

function formatLocalWatchForContract(watch: StoredLocalWatch): Record<string, unknown> {
  return {
    watch_id: watch.watchId,
    target_type: watch.targetType,
    target_key: watch.targetKey,
    account_pinned: watch.accountPinned,
    project_ids: watch.projectIds,
    status: watch.status,
    stopped_at: watch.stoppedAt,
    cooldown_until: null,
    created_at: watch.createdAt,
    updated_at: watch.updatedAt,
  };
}

function formatLocalWatchItemsForContract(watch: StoredLocalWatch): Array<Record<string, unknown>> {
  return watch.items.map((item) => ({
    watch_item_id: item.watchItemId,
    watch_id: watch.watchId,
    site: watch.targetKey,
    item_kind: item.itemKind,
    question: item.question,
    params_json: item.paramsJson,
    frequency: item.frequency,
    account_pinned: item.accountPinned,
    project_ids: watch.projectIds,
    monthly_credit_cap: item.monthlyCreditCap,
    estimated_monthly_credits: 0,
    status: item.status,
    paused_reason: item.pausedReason,
    next_run_at: item.nextRunAt,
    last_run_at: item.lastRunAt,
  }));
}

function extractStringRecord(raw: unknown): Record<string, string> | null {
  if (!isRecord(raw)) return null;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === "string") out[k] = v;
  }
  return Object.keys(out).length > 0 ? out : null;
}

function isBeforeCursor(
  item: { id: string; created_at: string },
  cursor: { lastId: string; createdAt?: string },
): boolean {
  if (cursor.createdAt) {
    if (item.created_at < cursor.createdAt) return true;
    if (item.created_at > cursor.createdAt) return false;
  }
  return item.id < cursor.lastId;
}

interface MergedWatchUpdatesCursor {
  m: 1;
  c?: string;
  cs?: number;
  cl?: number;
  cd?: 1;
  lt?: string;
  li?: string;
}

function encodeMergedWatchCursor(cursor: MergedWatchUpdatesCursor): string {
  return Buffer.from(JSON.stringify(cursor), "utf8").toString("base64url");
}

function decodeMergedWatchCursor(raw: string): MergedWatchUpdatesCursor | null {
  if (typeof raw !== "string" || !raw.length || raw.length > 512) return null;
  if (!/^[A-Za-z0-9_-]+$/.test(raw)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(raw, "base64url").toString("utf8")) as Record<
      string,
      unknown
    >;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed) || parsed.m !== 1) {
      return null;
    }
    const out: MergedWatchUpdatesCursor = { m: 1 };
    if (parsed.c !== undefined) {
      if (typeof parsed.c !== "string" || !parsed.c.trim() || parsed.c.length > 400) return null;
      out.c = parsed.c;
    }
    if (parsed.cs !== undefined) {
      if (
        typeof parsed.cs !== "number" ||
        !Number.isInteger(parsed.cs) ||
        parsed.cs < 0 ||
        parsed.cs > 500
      ) {
        return null;
      }
      out.cs = parsed.cs;
    }
    if (parsed.cl !== undefined) {
      if (
        typeof parsed.cl !== "number" ||
        !Number.isInteger(parsed.cl) ||
        parsed.cl < 1 ||
        parsed.cl > 50
      ) {
        return null;
      }
      out.cl = parsed.cl;
    }
    if (parsed.cd !== undefined) {
      if (parsed.cd !== 1) return null;
      out.cd = 1;
    }
    if (parsed.lt !== undefined) {
      if (typeof parsed.lt !== "string" || !parsed.lt.trim() || parsed.lt.length > 64) return null;
      out.lt = parsed.lt;
    }
    if (parsed.li !== undefined) {
      if (typeof parsed.li !== "string" || !parsed.li.trim() || parsed.li.length > 128) return null;
      out.li = parsed.li;
    }
    return out;
  } catch {
    return null;
  }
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

  const versionNotifier =
    options.versionNotifier ??
    new ContractVersionNotifier({
      env,
      onNotice: options.onUpdateNotice,
      provider: options.releaseVersionProvider ?? null,
    });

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
    onRemoteContractVersion: (remoteVersion) => {
      versionNotifier.observeRemoteVersion(remoteVersion);
    },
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
      allowLoopbackByokBaseUrl: options.allowLoopbackByokBaseUrl,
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
    privatePlaybooks: playbooks,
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

      const now = nowFn();
      const routed = await routeQuestionsAcrossProviders(
        {
          host: checked.site.host,
          questions: rawQuestions,
          ...(params && Object.keys(params).length > 0 ? { params } : {}),
          ...(maxCredits !== undefined ? { maxCredits } : {}),
        },
        resolved.providers,
        resolved.config,
        {
          onGroupDone: async (groupEvent) => {
            // Persist every succeeded non-cloud group immediately so BYOK/free results are never
            // lost if another group fails or returns pending.
            // (QuietWinnersCloudProvider already persists its own results with source_name "Quiet Winners Cloud".)
            if (groupEvent.providerId === "quietwinners_cloud") return;
            await persistProviderResultsToSiteResearch({
              siteResearch,
              registry,
              host: checked.site.host,
              providerId: groupEvent.providerId,
              sourceName: groupEvent.providerId,
              findingSource: "local",
              results: groupEvent.results,
              params,
              now,
            });
          },
        },
      );

      if (routed.status === "unconfigured") {
        const envVarHint =
          routed.providerId in OFFICIAL_BYOK_ENV_VARS
            ? ` Set ${OFFICIAL_BYOK_ENV_VARS[routed.providerId as keyof typeof OFFICIAL_BYOK_ENV_VARS]} or add it to ~/.quietwinners/providers.json, or remove the per-question override.`
            : " Run `quietwinners login`, set QUIETWINNERS_TOKEN, or configure an optional BYOK adapter key in ~/.quietwinners/providers.json.";
        return errorOutcome(
          "SERVICE_UNAVAILABLE",
          { provider: routed.providerId },
          [nextStep("CONNECT_ACCOUNT")],
          `${routed.reason}${envVarHint}`,
        );
      }

      if (routed.status === "error") {
        return mapProviderErrorToMcpOutcome(routed);
      }

      if (routed.status === "pending") {
        const completedCount = routed.completedResults?.length ?? 0;
        const partialFailures = routed.partialFailures ?? [];
        const hasPartialFailures = partialFailures.length > 0;
        const msgParts: string[] = [];
        if (completedCount > 0 || hasPartialFailures) {
          msgParts.push("Poll task_id for remaining cloud results.");
        }
        if (completedCount > 0) {
          msgParts.push(
            `${completedCount} completed question(s) have already been saved to local site research.`,
          );
        }
        if (hasPartialFailures) {
          const failureSummary = partialFailures
            .map((f) => `${f.questions.join(", ")} (${f.providerId}: ${f.code} - ${f.message})`)
            .join("; ");
          msgParts.push(`Other provider group(s) failed: ${failureSummary}`);
        }
        const checkMsg = msgParts.length > 0 ? msgParts.join(" ") : undefined;
        const nextSteps = [nextStep("CHECK_TASK", { task_id: routed.taskId }, checkMsg)];
        if (partialFailures.some((f) => f.code === "INSUFFICIENT_CREDITS")) {
          nextSteps.push(nextStep("ADD_CREDITS"));
        }
        if (
          partialFailures.some(
            (f) => f.code === "AUTH_EXPIRED" || f.code === "AUTH_INVALID" || f.code === "UNCONFIGURED",
          )
        ) {
          nextSteps.push(nextStep("CONNECT_ACCOUNT"));
        }
        return okOutcome(
          {
            status: "pending",
            task_id: routed.taskId,
            retry_after_seconds: routed.retryAfterSeconds,
            ...(routed.etaSeconds !== null && routed.etaSeconds !== undefined
              ? { eta_seconds: routed.etaSeconds }
              : {}),
            ...(completedCount > 0
              ? { progress: { done: completedCount, total: rawQuestions.length } }
              : {}),
          },
          {
            ...(hasPartialFailures ? { notices: [notice("PARTIAL_FAILURE")] } : {}),
            next: nextSteps,
          },
        );
      }

      const formattedResults = routed.results.map(formatContractQuestionResult);
      const hasFailed =
        routed.results.some((r) => r.status === "failed") ||
        Boolean(routed.partialFailures && routed.partialFailures.length > 0);
      const extraNext = [];
      if (routed.partialFailures?.some((f) => f.code === "INSUFFICIENT_CREDITS")) {
        extraNext.push(nextStep("ADD_CREDITS"));
      }
      if (
        routed.partialFailures?.some(
          (f) => f.code === "AUTH_EXPIRED" || f.code === "AUTH_INVALID" || f.code === "UNCONFIGURED",
        )
      ) {
        extraNext.push(nextStep("CONNECT_ACCOUNT"));
      }
      return okOutcome(
        {
          status: "done",
          host: checked.site.host,
          provider: routed.providerIds.join(","),
          results: formattedResults,
          charged_credits: routed.chargedCredits,
          balance_credits: null,
        },
        {
          ...(hasFailed ? { notices: [notice("PARTIAL_FAILURE")] } : {}),
          ...(extraNext.length > 0 ? { next: extraNext } : {}),
        },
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
                  remoteTask.host.trim() ||
                  (typeof resultObj.host === "string" && resultObj.host.trim()
                    ? resultObj.host.trim()
                    : "");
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

    if (name === "get_watch_updates") {
      const projectId = typeof args.project_id === "string" ? args.project_id.trim() : "";
      let hostFilter: string | null = null;
      if (args.host !== undefined) {
        const normalized = normalizeHost(String(args.host));
        if (!normalized) {
          return errorOutcome("INVALID_ARGUMENTS", {
            fields: [{ path: "host", problem: "not a public website host name" }],
          });
        }
        hostFilter = siteResearch.resolveCanonicalHost(normalized);
      }
      const limit =
        typeof args.limit === "number" && Number.isInteger(args.limit)
          ? Math.max(1, Math.min(50, args.limit))
          : 20;
      const includeArchived = args.include_archived === true;
      const rawCursor = typeof args.cursor === "string" ? args.cursor : null;
      const decodedMergedCursor = rawCursor ? decodeMergedWatchCursor(rawCursor) : null;
      const decodedSingleCursor =
        rawCursor && !decodedMergedCursor ? decodeWatchCursor(rawCursor) : null;

      // Cloud UUID project_id routes directly to hosted cloud with its own opaque cursor format.
      if (remote.isConnected() && projectId && !isLocalProjectId(projectId)) {
        return remote.callTool("get_watch_updates", args);
      }

      const isMergedAccountQuery = remote.isConnected() && !projectId;
      if (rawCursor && !decodedSingleCursor && !(isMergedAccountQuery && decodedMergedCursor)) {
        return errorOutcome("INVALID_ARGUMENTS", {
          fields: [{ path: "cursor", problem: "invalid watch updates cursor" }],
        });
      }

      const loadLocalUpdateItems = async (
        filterProjectId: string | null,
        localWatermark: { lastId: string; createdAt?: string } | null,
      ) => {
        if (filterProjectId) {
          const localProj = await siteResearch.getProjectById(filterProjectId);
          if (!localProj) {
            return {
              error: errorOutcome("PROJECT_NOT_FOUND", { project_id: filterProjectId }),
            };
          }
        }
        const diffs = siteResearch.listSiteDiffs({ includeArchived, limit: 500 });
        const muteRules = toCoreMuteRules(siteResearch.listLocalMuteRules(filterProjectId ?? undefined));
        const mapped = diffs.map((d) => formatLocalDiffAsUpdateItem(siteResearch, d));
        const projectFiltered = filterProjectId
          ? mapped.filter((item) => item.project_ids.includes(filterProjectId))
          : mapped;
        const hostFiltered = hostFilter
          ? projectFiltered.filter(
              (item) =>
                item.host !== null && siteResearch.resolveCanonicalHost(item.host) === hostFilter,
            )
          : projectFiltered;
        const visible = filterVisibleWatchUpdates(
          hostFiltered.map((item) => ({
            ...item,
            diffType: item.diff_type,
            projectIds: item.project_ids,
            accountLevel: item.account_level,
          })),
          muteRules,
          { projectId: filterProjectId },
        ).map(
          ({
            diffType: _dt,
            projectIds: _pids,
            accountLevel: _al,
            ...rest
          }): ContractWatchUpdateItem => rest,
        );
        const cursorFiltered = localWatermark
          ? visible.filter((item) => isBeforeCursor(item, localWatermark))
          : visible;
        return { items: cursorFiltered };
      };

      if (remote.isConnected()) {
        // Strict ID prefix routing: local proj_ IDs never leave this machine.
        if (projectId && isLocalProjectId(projectId)) {
          const localOnly = await loadLocalUpdateItems(projectId, decodedSingleCursor);
          if ("error" in localOnly && localOnly.error) return localOnly.error;
          const allLocal = localOnly.items;
          const page = allLocal.slice(0, limit);
          const hasMore = allLocal.length > limit;
          const tail = page[page.length - 1];
          return okOutcome(
            {
              storage: "local",
              items: page,
              next_cursor:
                hasMore && tail
                  ? encodeWatchCursor({
                      lastId: tail.id,
                      createdAt: tail.created_at,
                      source: tail.diff_source,
                    })
                  : null,
            },
            {
              next: [nextStep("INSPECT_WATCHLIST")],
            },
          );
        }

        // Account-wide summary: merge paginated hosted cloud updates and local site_diffs
        // using a composite cursor that tracks each stream's exact position without dropping items.
        const initialCloudCursor: string | null = decodedMergedCursor
          ? (decodedMergedCursor.c ?? null)
          : decodedSingleCursor
            ? rawCursor
            : null;
        const initialCloudSkip = decodedMergedCursor?.cs ?? 0;
        const initialCloudLimit = decodedMergedCursor?.cl ?? limit;
        const initialCloudDone = decodedMergedCursor?.cd === 1;
        const initialLocalWatermark: { lastId: string; createdAt?: string } | null =
          decodedMergedCursor?.li
            ? {
                lastId: decodedMergedCursor.li,
                ...(decodedMergedCursor.lt ? { createdAt: decodedMergedCursor.lt } : {}),
              }
            : decodedSingleCursor;

        interface CloudBatchRecord {
          requestCursor: string | null;
          requestLimit: number;
          rawCount: number;
          startSkip: number;
          nextCursor: string | null;
        }
        const cloudBatches: CloudBatchRecord[] = [];
        const cloudPool: ContractWatchUpdateItem[] = [];
        let cloudHasMoreAfterBatches = false;

        if (!initialCloudDone) {
          let curCloudCursor = initialCloudCursor;
          let curSkip = initialCloudSkip;
          let curLimit = Math.min(50, Math.max(limit, curSkip > 0 ? initialCloudLimit : limit));

          while (cloudPool.length < limit && cloudBatches.length < 4) {
            const cloudArgs: Record<string, unknown> = {
              limit: curLimit,
              include_archived: includeArchived,
              ...(hostFilter ? { host: hostFilter } : {}),
              ...(curCloudCursor ? { cursor: curCloudCursor } : {}),
            };
            const hostedRes = await remote.callTool("get_watch_updates", cloudArgs);
            if (hostedRes.type === "error") return hostedRes;
            const rawHosted = Array.isArray(hostedRes.value.items)
              ? (hostedRes.value.items as ContractWatchUpdateItem[])
              : [];
            const nextHostedCursor =
              typeof hostedRes.value.next_cursor === "string" && hostedRes.value.next_cursor.trim()
                ? hostedRes.value.next_cursor
                : null;

            cloudBatches.push({
              requestCursor: curCloudCursor,
              requestLimit: curLimit,
              rawCount: rawHosted.length,
              startSkip: curSkip,
              nextCursor: nextHostedCursor,
            });

            const available = rawHosted.slice(curSkip);
            for (const item of available) {
              cloudPool.push(item);
            }

            const canAdvance =
              nextHostedCursor !== null &&
              rawHosted.length > 0 &&
              nextHostedCursor !== curCloudCursor;
            cloudHasMoreAfterBatches = canAdvance;
            if (!canAdvance) break;

            curCloudCursor = nextHostedCursor;
            curSkip = 0;
            curLimit = limit;
          }
        }

        const localLoaded = await loadLocalUpdateItems(null, initialLocalWatermark);
        const localItems =
          "items" in localLoaded && Array.isArray(localLoaded.items) ? localLoaded.items : [];

        const seen = new Set<string>();
        const mergedEntries: Array<{
          item: ContractWatchUpdateItem;
          origin: "cloud" | "local";
        }> = [];
        let uniqueLocalCount = 0;

        for (const item of cloudPool) {
          if (!item || typeof item.id !== "string" || seen.has(item.id)) continue;
          seen.add(item.id);
          mergedEntries.push({ item, origin: "cloud" });
        }
        for (const item of localItems) {
          if (!item || typeof item.id !== "string" || seen.has(item.id)) continue;
          seen.add(item.id);
          uniqueLocalCount += 1;
          mergedEntries.push({ item, origin: "local" });
        }

        mergedEntries.sort((a, b) => {
          const aTime = String(a.item.created_at ?? "");
          const bTime = String(b.item.created_at ?? "");
          if (bTime !== aTime) return bTime < aTime ? -1 : 1;
          const aId = String(a.item.id);
          const bId = String(b.item.id);
          return bId === aId ? 0 : bId < aId ? -1 : 1;
        });

        const pageEntries = mergedEntries.slice(0, limit);
        const page = pageEntries.map((e) => e.item);

        // Advance cloud stream position accurately across fetched batches.
        let emittedCloudCount = 0;
        let emittedLocalCount = 0;
        for (const entry of pageEntries) {
          if (entry.origin === "cloud") {
            emittedCloudCount += 1;
          } else {
            emittedLocalCount += 1;
          }
        }

        let nextCloudDone = initialCloudDone;
        let nextCloudCursor: string | null = null;
        let nextCloudSkip = 0;
        let nextCloudLimit = limit;

        if (!initialCloudDone) {
          let remaining = emittedCloudCount;
          let foundUnexhausted = false;
          for (const batch of cloudBatches) {
            const avail = Math.max(0, batch.rawCount - batch.startSkip);
            if (remaining < avail) {
              nextCloudCursor = batch.requestCursor;
              nextCloudSkip = batch.startSkip + remaining;
              nextCloudLimit = batch.requestLimit;
              nextCloudDone = false;
              foundUnexhausted = true;
              break;
            }
            remaining -= avail;
          }
          if (!foundUnexhausted) {
            if (cloudHasMoreAfterBatches && cloudBatches.length > 0) {
              nextCloudCursor = cloudBatches[cloudBatches.length - 1]!.nextCursor;
              nextCloudSkip = 0;
              nextCloudDone = false;
            } else {
              nextCloudDone = true;
            }
          }
        }

        const pageTail = pageEntries.length > 0 ? pageEntries[pageEntries.length - 1]!.item : null;
        let nextLocalWatermark = initialLocalWatermark;
        if (pageTail) {
          const tailWm = { createdAt: pageTail.created_at, lastId: pageTail.id };
          if (
            !nextLocalWatermark ||
            isBeforeCursor({ created_at: tailWm.createdAt, id: tailWm.lastId }, nextLocalWatermark)
          ) {
            nextLocalWatermark = tailWm;
          }
        }
        const hasMoreLocal = uniqueLocalCount > emittedLocalCount;
        const hasMore = !nextCloudDone || hasMoreLocal;

        let nextCursor: string | null = null;
        if (hasMore) {
          const payload: MergedWatchUpdatesCursor = {
            m: 1,
            ...(nextCloudDone
              ? { cd: 1 as const }
              : {
                  ...(nextCloudCursor ? { c: nextCloudCursor } : {}),
                  ...(nextCloudSkip > 0 ? { cs: nextCloudSkip, cl: nextCloudLimit } : {}),
                }),
            ...(nextLocalWatermark
              ? {
                  ...(nextLocalWatermark.createdAt ? { lt: nextLocalWatermark.createdAt } : {}),
                  li: nextLocalWatermark.lastId,
                }
              : {}),
          };
          nextCursor = encodeMergedWatchCursor(payload);
        }

        return okOutcome({
          storage: "hosted",
          items: page,
          next_cursor: nextCursor,
        });
      }

      // Offline local mode: read local site_diffs only and surface clear cloud monitoring hint.
      const localRes = await loadLocalUpdateItems(projectId || null, decodedSingleCursor);
      if ("error" in localRes && localRes.error) return localRes.error;
      const page = localRes.items.slice(0, limit);
      const hasMore = localRes.items.length > limit;
      const tail = page[page.length - 1];
      return okOutcome(
        {
          storage: "local",
          items: page,
          next_cursor:
            hasMore && tail
              ? encodeWatchCursor({
                  lastId: tail.id,
                  createdAt: tail.created_at,
                  source: tail.diff_source,
                })
              : null,
        },
        {
          next: [nextStep("CONNECT_ACCOUNT", undefined, LOCAL_DIFF_OFFLINE_NOTE)],
        },
      );
    }

    if (name === "get_watchlist") {
      if (remote.isConnected()) {
        const localProjectId = findLocalProjectIdInArgs(args);
        if (localProjectId) {
          return errorOutcome("WATCH_LOCAL_PROJECT_NOT_ALLOWED", {
            project_id: localProjectId,
          });
        }
        return remote.callTool("get_watchlist", args);
      }

      const projectId = typeof args.project_id === "string" ? args.project_id.trim() : "";
      if (projectId) {
        const proj = await siteResearch.getProjectById(projectId);
        if (!proj) {
          return errorOutcome("PROJECT_NOT_FOUND", { project_id: projectId });
        }
      }
      const includeStopped = args.include_stopped === true;
      const watches = siteResearch.listLocalWatches({
        projectId: projectId || undefined,
        includeStopped,
      });
      const allActive = siteResearch.listLocalWatches({ includeStopped: false });
      const muteRules = siteResearch.listLocalMuteRules(projectId || undefined);

      let previewCost: Record<string, unknown> | null = null;
      if (isRecord(args.preview_cost)) {
        const rawItems = Array.isArray(args.preview_cost.items) ? args.preview_cost.items : [];
        const hasOperatorItem = rawItems.some(
          (item) =>
            isRecord(item) &&
            (item.item_kind === "operator_free_monitor" ||
              item.item_kind === "operator_reverse_lookup" ||
              item.frequency === "event_driven"),
        );
        if (args.preview_cost.target_type === "operator" || hasOperatorItem) {
          return errorOutcome(
            "WATCHES_NOT_AVAILABLE",
            undefined,
            [nextStep("CONNECT_ACCOUNT")],
            "Operator monitoring requires a connected Quiet Winners account. Run `quietwinners login` or set QUIETWINNERS_TOKEN.",
          );
        }
        const checked = checkAnalyzableHost(String(args.preview_cost.site ?? ""));
        if (!checked.ok) {
          return errorOutcome("INVALID_ARGUMENTS", {
            fields: [{ path: "preview_cost.site", problem: "not a public website host name" }],
          });
        }
        const canonical = siteResearch.resolveCanonicalHost(checked.site.host);
        const existingWatch = siteResearch.getLocalWatchByHost(canonical);
        const previewItems = rawItems
          .filter((item): item is Record<string, unknown> => isRecord(item))
          .map((item) => {
            const itemKind = String(item.item_kind) as WatchItemKind;
            const question = String(item.question);
            const frequency = String(item.frequency) as WatchFrequency;
            const paramsKey = canonicalParamsJson(extractStringRecord(item.params_json));
            const alreadyShared = Boolean(
              existingWatch &&
                existingWatch.status === "active" &&
                existingWatch.items.some(
                  (ex) =>
                    ex.status === "active" &&
                    ex.itemKind === itemKind &&
                    ex.question === question &&
                    canonicalParamsJson(ex.paramsJson) === paramsKey,
                ),
            );
            return {
              item_kind: itemKind,
              question,
              frequency,
              runs_per_month: monthlyRunsForFrequency(frequency),
              estimated_monthly_credits: 0,
              already_shared: alreadyShared,
            };
          });
        previewCost = {
          site: canonical,
          estimated_monthly_credits: 0,
          balance_credits: 0,
          enough_balance: true,
          items: previewItems,
          confirm_token: null,
          confirm_token_expires_at: null,
        };
      }

      return okOutcome(
        {
          storage: "local",
          limits: {
            max_sites: 0,
            active_sites: allActive.length,
            cooldown_sites: 0,
            cooldown_days: 0,
            next_slot_available_at: null,
          },
          watches: watches.map(formatLocalWatchForContract),
          watch_items: watches.flatMap(formatLocalWatchItemsForContract),
          mute_rules: muteRules.map((r) => ({
            rule_id: r.ruleId,
            scope: r.scope,
            project_id: r.projectId,
            scope_json: r.scopeJson,
            created_at: r.createdAt,
          })),
          monthly_usage: {
            estimated_monthly_credits: 0,
            spent_this_month_credits: 0,
          },
          preview_cost: previewCost,
        },
        {
          next: [nextStep("CONNECT_ACCOUNT", undefined, LOCAL_WATCHLIST_OFFLINE_NOTE)],
        },
      );
    }

    if (name === "update_watchlist") {
      if (remote.isConnected()) {
        const localProjectId = findLocalProjectIdInArgs(args);
        if (localProjectId) {
          return errorOutcome("WATCH_LOCAL_PROJECT_NOT_ALLOWED", {
            project_id: localProjectId,
          });
        }
        return remote.callTool("update_watchlist", args);
      }

      const rawItems = Array.isArray(args.items) ? args.items : [];
      const hasOperatorItem = rawItems.some(
        (item) =>
          isRecord(item) &&
          (item.item_kind === "operator_free_monitor" ||
            item.item_kind === "operator_reverse_lookup" ||
            item.frequency === "event_driven"),
      );
      if (args.target_type === "operator" || hasOperatorItem) {
        return errorOutcome(
          "WATCHES_NOT_AVAILABLE",
          undefined,
          [nextStep("CONNECT_ACCOUNT")],
          "Operator monitoring requires a connected Quiet Winners account. Run `quietwinners login` or set QUIETWINNERS_TOKEN.",
        );
      }

      const checked = checkAnalyzableHost(String(args.site ?? ""));
      if (!checked.ok) {
        return errorOutcome("INVALID_ARGUMENTS", {
          fields: [
            {
              path: "site",
              problem:
                checked.problem === "shared_host"
                  ? "sites on shared hosting subdomains are not supported"
                  : "not a public website host name",
            },
          ],
        });
      }

      const action = (
        typeof args.action === "string" ? args.action : "upsert"
      ) as "upsert" | "stop" | "resume";
      const linkProjectIds = Array.isArray(args.link_project_ids)
        ? args.link_project_ids.map(String)
        : undefined;
      const unlinkProjectIds = Array.isArray(args.unlink_project_ids)
        ? args.unlink_project_ids.map(String)
        : undefined;
      const onLastUnlink =
        args.on_last_unlink === "stop" || args.on_last_unlink === "keep_account_level"
          ? args.on_last_unlink
          : undefined;

      const parsedItems: LocalWatchItemMutationInput[] = [];
      if (Array.isArray(args.items)) {
        const itemProblems: Array<{ path: string; problem: string }> = [];
        args.items.forEach((raw, idx) => {
          if (!isRecord(raw)) {
            itemProblems.push({ path: `items[${idx}]`, problem: "must be an object" });
            return;
          }
          const itemKind = String(raw.item_kind) as WatchItemKind;
          const question = String(raw.question ?? "").trim();
          if (itemKind === "question" && !registry.questions.has(question)) {
            itemProblems.push({
              path: `items[${idx}].question`,
              problem: `unknown question id "${question}"`,
            });
            return;
          }
          if (!question) {
            itemProblems.push({
              path: `items[${idx}].question`,
              problem: "must not be empty",
            });
            return;
          }
          parsedItems.push({
            itemKind,
            question,
            paramsJson: extractStringRecord(raw.params_json),
            frequency: typeof raw.frequency === "string" ? (raw.frequency as WatchFrequency) : undefined,
            accountPinned:
              typeof raw.account_pinned === "boolean" ? raw.account_pinned : undefined,
            monthlyCreditCap:
              typeof raw.monthly_credit_cap === "number" ? raw.monthly_credit_cap : undefined,
            stop: raw.stop === true,
          });
        });
        if (itemProblems.length > 0) {
          return errorOutcome("INVALID_ARGUMENTS", { fields: itemProblems });
        }
      }

      const res = siteResearch.upsertLocalWatch({
        action,
        targetType: "site",
        site: checked.site.host,
        watchId: typeof args.watch_id === "string" ? args.watch_id : undefined,
        accountPinned:
          typeof args.account_pinned === "boolean" ? args.account_pinned : undefined,
        linkProjectIds,
        unlinkProjectIds,
        onLastUnlink,
        items: parsedItems.length > 0 ? parsedItems : undefined,
        nowIso: nowFn().toISOString(),
      });

      if (!res.ok) {
        if (res.code === "PROJECT_NOT_FOUND") {
          return errorOutcome("PROJECT_NOT_FOUND", { project_id: res.projectId });
        }
        if (res.code === "PROJECT_FROZEN") {
          return errorOutcome("PROJECT_FROZEN", { project_id: res.projectId });
        }
        return errorOutcome("WATCH_LAST_UNLINK_ACTION_REQUIRED", {
          watch_id: res.watchId,
          site: res.site,
        });
      }

      const w = res.watch;
      return okOutcome(
        {
          storage: "local",
          watch_id: w.watchId,
          target_type: w.targetType,
          site: w.targetKey,
          watch_status: w.status,
          account_pinned: w.accountPinned,
          project_ids: w.projectIds,
          watch_items: w.items.map((item) => ({
            watch_item_id: item.watchItemId,
            item_kind: item.itemKind,
            question: item.question,
            frequency: item.frequency,
            account_pinned: item.accountPinned,
            project_ids: w.projectIds,
            monthly_credit_cap: item.monthlyCreditCap,
            status: item.status,
          })),
          estimated_monthly_credits: 0,
          cooldown_until: null,
        },
        {
          ...(res.partialItemsStopped && w.status !== "stopped"
            ? { notices: [notice("PARTIAL_ITEMS_STOPPED")] }
            : {}),
          next: [nextStep("CONNECT_ACCOUNT", undefined, LOCAL_WATCHLIST_OFFLINE_NOTE)],
        },
      );
    }

    if (name === "record_watch_feedback") {
      if (remote.isConnected()) {
        const localProjectId = findLocalProjectIdInArgs(args);
        if (localProjectId) {
          return errorOutcome("WATCH_LOCAL_PROJECT_NOT_ALLOWED", {
            project_id: localProjectId,
          });
        }
        return remote.callTool("record_watch_feedback", args);
      }

      const action = String(args.action ?? "") as "archive" | "mute" | "unmute" | "feedback";
      const nowIso = nowFn().toISOString();

      if (action === "archive") {
        const diffId = typeof args.diff_id === "string" ? args.diff_id.trim() : "";
        if (!diffId) {
          return errorOutcome("INVALID_ARGUMENTS", {
            fields: [{ path: "diff_id", problem: "required when action is archive" }],
          });
        }
        const archived = args.archived !== false;
        siteResearch.archiveSiteDiff(diffId, archived, nowIso);
        return okOutcome({
          storage: "local",
          action: "archive",
          recorded: true,
          rule_id: null,
          feedback_id: null,
        });
      }

      if (action === "mute") {
        const scope = args.scope === "account" || args.scope === "project" ? args.scope : null;
        if (!scope) {
          return errorOutcome("INVALID_ARGUMENTS", {
            fields: [{ path: "scope", problem: "must be account or project when action is mute" }],
          });
        }
        const projectId = typeof args.project_id === "string" ? args.project_id.trim() : null;
        if (scope === "account" && projectId) {
          return errorOutcome("INVALID_ARGUMENTS", {
            fields: [{ path: "project_id", problem: "omit project_id when scope is account" }],
          });
        }
        if (scope === "project") {
          if (!projectId) {
            return errorOutcome("INVALID_ARGUMENTS", {
              fields: [{ path: "project_id", problem: "required when scope is project" }],
            });
          }
          const proj = await siteResearch.getProjectById(projectId);
          if (!proj) {
            return errorOutcome("PROJECT_NOT_FOUND", { project_id: projectId });
          }
          if (proj.status === "frozen") {
            return errorOutcome("PROJECT_FROZEN", { project_id: projectId });
          }
        }
        if (!isRecord(args.scope_json) || Object.keys(args.scope_json).length === 0) {
          return errorOutcome("INVALID_ARGUMENTS", {
            fields: [{ path: "scope_json", problem: "provide at least one mute match field" }],
          });
        }
        const scopeJson = args.scope_json;
        const rule = siteResearch.addLocalMuteRule({
          scope,
          projectId: scope === "project" ? projectId : null,
          scopeJson: {
            ...(typeof scopeJson.host === "string" && scopeJson.host.trim()
              ? { host: scopeJson.host.trim() }
              : {}),
            ...(typeof scopeJson.diff_type === "string" && scopeJson.diff_type.trim()
              ? { diff_type: scopeJson.diff_type.trim() }
              : {}),
            ...(typeof scopeJson.question === "string" && scopeJson.question.trim()
              ? { question: scopeJson.question.trim() }
              : {}),
            ...(typeof scopeJson.min_impact_score === "number" &&
            Number.isFinite(scopeJson.min_impact_score)
              ? { min_impact_score: scopeJson.min_impact_score }
              : {}),
          },
          nowIso,
        });
        return okOutcome({
          storage: "local",
          action: "mute",
          recorded: true,
          rule_id: rule.ruleId,
          feedback_id: null,
        });
      }

      if (action === "unmute") {
        const ruleId = typeof args.rule_id === "string" ? args.rule_id.trim() : "";
        if (!ruleId) {
          return errorOutcome("INVALID_ARGUMENTS", {
            fields: [{ path: "rule_id", problem: "required when action is unmute" }],
          });
        }
        siteResearch.removeLocalMuteRule(ruleId);
        return okOutcome({
          storage: "local",
          action: "unmute",
          recorded: true,
          rule_id: ruleId,
          feedback_id: null,
        });
      }

      if (action === "feedback") {
        const verdict =
          args.verdict === "wrong_fact" ||
          args.verdict === "useful" ||
          args.verdict === "irrelevant"
            ? (args.verdict as WatchFeedbackVerdict)
            : null;
        const targetType =
          typeof args.target_type === "string"
            ? (args.target_type as WatchFeedbackTargetType)
            : null;
        const targetId = typeof args.target_id === "string" ? args.target_id.trim() : "";
        const projectId = typeof args.project_id === "string" ? args.project_id.trim() : null;
        const problems: Array<{ path: string; problem: string }> = [];
        if (!verdict) problems.push({ path: "verdict", problem: "required when action is feedback" });
        if (!targetType) {
          problems.push({ path: "target_type", problem: "required when action is feedback" });
        }
        if (!targetId) {
          problems.push({ path: "target_id", problem: "required when action is feedback" });
        }
        if (verdict === "wrong_fact" && projectId) {
          problems.push({
            path: "project_id",
            problem: "omit project_id when verdict is wrong_fact",
          });
        }
        if ((verdict === "useful" || verdict === "irrelevant") && !projectId) {
          problems.push({
            path: "project_id",
            problem: "required when verdict is useful or irrelevant",
          });
        }
        if (problems.length > 0) {
          return errorOutcome("INVALID_ARGUMENTS", { fields: problems });
        }
        if (projectId) {
          const proj = await siteResearch.getProjectById(projectId);
          if (!proj) {
            return errorOutcome("PROJECT_NOT_FOUND", { project_id: projectId });
          }
          if (proj.status === "frozen") {
            return errorOutcome("PROJECT_FROZEN", { project_id: projectId });
          }
        }
        const fb = siteResearch.addLocalFeedback({
          verdict: verdict!,
          projectId: verdict === "wrong_fact" ? null : projectId,
          targetType: targetType!,
          targetId,
          note: typeof args.note === "string" ? args.note : null,
          nowIso,
        });
        return okOutcome({
          storage: "local",
          action: "feedback",
          recorded: true,
          rule_id: null,
          feedback_id: fb.feedbackId,
        });
      }

      return errorOutcome("INVALID_ARGUMENTS", {
        fields: [{ path: "action", problem: "unsupported feedback action" }],
      });
    }

    const baseOutcome = await baseDispatch(name, args);
    if (
      name === "save_teardown_report" &&
      args.dry_run === false &&
      baseOutcome.type === "ok" &&
      baseOutcome.value.status === "saved" &&
      baseOutcome.value.replayed !== true &&
      typeof baseOutcome.value.teardown_id === "string"
    ) {
      const savedTeardown = siteResearch.getTeardownById(baseOutcome.value.teardown_id);
      if (savedTeardown) {
        siteResearch.recordLocalComparisonDiffs(savedTeardown.host, { now: nowFn() });
      }
    }
    return baseOutcome;
  };

  return {
    config,
    registry,
    siteResearch,
    remote,
    providersConfigStore,
    versionNotifier,
    registerProvider,
    async listProviders() {
      const { providers } = await resolveProviders();
      return providers;
    },
    updateCloudCredentials(token: string | null, apiUrl?: string) {
      const cleanToken = token && token.trim() ? token.trim() : null;
      config.token = cleanToken;
      if (apiUrl && apiUrl.trim()) {
        config.apiUrl = apiUrl.trim().replace(/\/+$/, "");
      }
      remote.updateCredentials(cleanToken, config.apiUrl);
    },
    ports,
    dispatch,
    close() {
      siteResearch.close();
    },
  };
}

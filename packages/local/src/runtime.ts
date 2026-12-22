// Wires the @quietwinners/core ports and the data providers into a self-contained local runtime.
// Nothing here signs in to a Quiet Winners account: paid data comes from the keys in providers.json.
import {
  checkAnalyzableHost,
  createToolDispatcher,
  defaultRegistry,
  errorOutcome,
  isTaskFailure,
  MCP_ERROR_CODES,
  nextStep,
  notice,
  okOutcome,
  hasTextRecords,
  taskFailedOutcome,
  withOwnNumbers,
  type CorePorts,
  type DataSourceProvider,
  type KeyPlaces,
  type McpErrorCode,
  McpToolError,
  type McpToolName,
  type McpToolOutcome,
  type PostRecord,
  type ProviderConfigStore,
  type ProviderQuestionResult,
  type Registry,
  type StoredProvidersConfig,
  type ToolDispatcher,
} from "@quietwinners/core";
import { finishFigure } from "@quietwinners/renderer/report/finishFigure";
import { savedBlockSummary } from "@quietwinners/renderer/report/lib/panels";
import { homedir } from "node:os";
import { sep } from "node:path";

import { LocalBillingPort } from "./billing/localBilling.js";
import { loadLocalConfig, type LocalRuntimeConfig } from "./config.js";
import { LocalJudgmentRunner } from "./judgments.js";
import type { SafeFetchOptions } from "./net/safeFetch.js";
import {
  buildProviderChain,
  deriveProviderFindingIdentity,
  FileProviderConfigStore,
  normalizeRemoteQuestionResult,
  persistProviderResultsToSiteResearch,
  ProvidersConfigError,
  QuietWinnersDataProvider,
  routeQuestionsAcrossProviders,
  type ProviderGroupFailure,
} from "./providers/index.js";
import { DEFAULT_RESUME_WINDOW_HOURS, errorBody } from "./providers/quietwinners.js";
import { startUploadListener, type UploadListener } from "./server/uploads.js";
import { LocalDataFetcher, type LocalDataFetcherOptions } from "./sources/freeSources.js";
import { RoutedDataFetcher } from "./sources/routedFetcher.js";
import { LocalEvidenceImages } from "./storage/localEvidenceImages.js";
import { LocalPlaybookNotesStore } from "./storage/localPlaybookNotes.js";
import { LocalPlaybookStore } from "./storage/localPlaybooks.js";
import { LocalPlaybookVerificationPort } from "./storage/localPlaybookVerification.js";
import { SqliteSiteResearchStore } from "./storage/sqlite.js";
import { LocalQuoteVerifier } from "./verify/quoteVerifier.js";
import {
  LocalSourcePageFetcher,
  type SourcePageFallbackFetcher,
} from "./verify/sourcePageFetcher.js";
import {
  ContractVersionNotifier,
  type ReleaseVersionProvider,
  type VersionCheckResult,
} from "./versionCheck.js";

export interface LocalRuntimeOptions {
  dbPath?: string;
  playbooksDir?: string;
  /** Where uploaded screenshots are stored. Defaults to `media` in the data directory. */
  mediaDir?: string;
  providersConfigPath?: string;
  providersConfigStore?: ProviderConfigStore;
  viewerOrigin?: string | null;
  registry?: Registry;
  now?: () => Date;
  env?: NodeJS.ProcessEnv;
  /** Resolve public hostnames via DNS over HTTPS (`1.1.1.1`/`8.8.8.8` or custom `https://` URL). */
  publicDns?: boolean | string;
  fetchOptions?: SafeFetchOptions;
  /** Synchronous wait budget (ms) for `verify_my_playbook` source fetching before returning `fetching`. */
  sourcePageFetchWaitMs?: number;
  /** Short-TTL cache duration (ms) for fetched playbook source pages. */
  sourcePageCacheTtlMs?: number;
  /** Optional fallback reader for unreachable playbook source pages (off by default locally). */
  sourcePageFallbackFetcher?: SourcePageFallbackFetcher;
  dataFetcherOptions?: LocalDataFetcherOptions;
  /** fetch used by every keyed provider, including Quiet Winners data (tests pass a fake). */
  byokFetchImpl?: typeof fetch;
  allowLoopbackByokBaseUrl?: boolean;
  /** Sleep used while polling slow provider requests (tests pass a no-op). */
  providerSleep?: (ms: number) => Promise<void>;
  /** Longest wait for a slow provider request before answering `pending`. */
  providerMaxPollDurationMs?: number;
  /** When false, slow provider requests answer `pending` at once instead of polling. */
  providerWaitForCompletion?: boolean;
  customProviders?: readonly DataSourceProvider[];
  /** Optional callback invoked once per session when a newer contract version is observed. */
  onUpdateNotice?: (notice: VersionCheckResult) => void;
  /** Optional custom release version provider for version checks. */
  releaseVersionProvider?: ReleaseVersionProvider | null;
  /** Optional pre-configured version notifier instance. */
  versionNotifier?: ContractVersionNotifier;
  /**
   * Command that starts the local viewer on this server's data, given with a saved report's link
   * while this server does not run the viewer itself. Defaults to `quietwinners serve`.
   */
  viewerCommand?: string;
}

export interface LocalRuntime {
  config: LocalRuntimeConfig;
  registry: Registry;
  siteResearch: SqliteSiteResearchStore;
  providersConfigStore: ProviderConfigStore;
  versionNotifier: ContractVersionNotifier;
  /** Screenshots uploaded by the user's own agent. */
  evidenceImages: LocalEvidenceImages;
  registerProvider(provider: DataSourceProvider): void;
  listProviders(): Promise<DataSourceProvider[]>;
  ports: CorePorts;
  dispatch: ToolDispatcher;
  /** Called by the web server once it serves the viewer at `origin`: saved report links point there. */
  serveViewer(origin: string): void;
  close(): void;
}

/** A path as messages show it: under the home directory it starts with `~`. */
function displayPath(path: string, home: string | undefined): string {
  if (!home) return path;
  const base = home.endsWith(sep) ? home.slice(0, -1) : home;
  if (path === base) return "~";
  return path.startsWith(base + sep) ? `~${path.slice(base.length)}` : path;
}

const KNOWN_MCP_ERROR_CODES = new Set<string>(MCP_ERROR_CODES);
const ALLOWED_ITEM_ERROR_CODES = new Set<string>([
  "INVALID_ARGUMENTS",
  "SITE_RESTRICTED",
  "SOURCE_UNAVAILABLE",
  "INTERNAL_ERROR",
]);

const QUIETWINNERS_DATA_NAME = "Quiet Winners data";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function mapProviderErrorToMcpOutcome(outcome: {
  providerId: string;
  code: string;
  message: string;
  retryAfterSeconds?: number;
  details?: Record<string, unknown>;
}): McpToolOutcome {
  if (outcome.code === "QUOTE_CHANGED") {
    const quoted = outcome.details?.quoted_credits;
    const needed = outcome.details?.new_credits;
    return errorOutcome(
      "QUOTE_CHANGED",
      {
        ...(typeof quoted === "number" ? { quoted_credits: quoted } : {}),
        ...(typeof needed === "number" ? { new_credits: needed } : {}),
      },
      undefined,
      outcome.message,
    );
  }
  if (outcome.code === "AUTH_EXPIRED" || outcome.code === "AUTH_INVALID") {
    return errorOutcome(
      "SERVICE_UNAVAILABLE",
      { auth_error: outcome.code, provider: outcome.providerId },
      undefined,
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
    return errorOutcome(
      outcome.code as McpErrorCode,
      {
        provider: outcome.providerId,
        // Which arguments the hosted tool refused, by the same names as here
        ...(outcome.code === "INVALID_ARGUMENTS" && Array.isArray(outcome.details?.fields)
          ? { fields: outcome.details.fields }
          : {}),
      },
      outcome.code === "INSUFFICIENT_CREDITS" ? [nextStep("ADD_CREDITS")] : undefined,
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

function normalizeFailedTaskErrorBody(raw: Record<string, unknown> | null): {
  code: string;
  retryable: boolean;
  message: string;
  data?: Record<string, unknown>;
} {
  const obj = raw ?? {};
  const code =
    typeof obj.code === "string" && KNOWN_MCP_ERROR_CODES.has(obj.code)
      ? obj.code
      : "SERVICE_UNAVAILABLE";
  const retryable = typeof obj.retryable === "boolean" ? obj.retryable : false;
  const message =
    typeof obj.message === "string" && obj.message.trim()
      ? obj.message
      : "The Quiet Winners data request failed.";
  return {
    code,
    retryable,
    message,
    ...(isRecord(obj.data) ? { data: obj.data } : {}),
  };
}

/** Next steps for provider groups that failed inside an otherwise answered batch. */
function nextStepsForFailures(failures: readonly ProviderGroupFailure[]) {
  return failures.some((f) => f.code === "INSUFFICIENT_CREDITS") ? [nextStep("ADD_CREDITS")] : [];
}

export function createLocalRuntime(options: LocalRuntimeOptions = {}): LocalRuntime {
  const env = options.env ?? process.env;
  const nowFn = options.now ?? (() => new Date());

  const config = loadLocalConfig(
    {
      dbPath: options.dbPath,
      playbooksDir: options.playbooksDir,
      mediaDir: options.mediaDir,
      providersConfigPath: options.providersConfigPath,
      viewerOrigin: options.viewerOrigin,
      publicDns: options.publicDns,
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
  // Messages about keys name the file this server actually reads.
  const keysFile = displayPath(config.providersConfigPath, env.HOME?.trim() || homedir());
  const viewerCommand = options.viewerCommand ?? "quietwinners serve";
  /** Origin of the web server this runtime is behind, when there is one. It serves the viewer. */
  let servedOrigin: string | null = null;
  // Where a user adds a key: the file this server reads, or the Settings page of a viewer on the same data.
  const keyPlaces = (): KeyPlaces => ({
    keysFile,
    settingsPage: servedOrigin
      ? "the Settings page of the local viewer this server runs"
      : `the Settings page of the local viewer (start it with \`${viewerCommand}\`)`,
  });

  const versionNotifier =
    options.versionNotifier ??
    new ContractVersionNotifier({
      env,
      onNotice: options.onUpdateNotice,
      provider: options.releaseVersionProvider ?? null,
    });

  const effectiveFetchOptions: SafeFetchOptions | undefined =
    options.fetchOptions || config.publicDns
      ? {
          ...(config.publicDns ? { publicDns: config.publicDns } : {}),
          ...(options.fetchOptions ?? {}),
        }
      : undefined;

  const billingSecret = siteResearch.getOrCreateSecret("billing_hmac_secret");
  const billing = new LocalBillingPort(billingSecret);
  const quoteVerifier = new LocalQuoteVerifier(effectiveFetchOptions);
  const freeFetcher = new LocalDataFetcher({
    fetchOptions: effectiveFetchOptions,
    ...options.dataFetcherOptions,
  });
  const judgmentRunner = new LocalJudgmentRunner();
  const clock = { now: nowFn };
  let uploadListener: Promise<UploadListener> | null = null;
  const evidenceImages = new LocalEvidenceImages({
    mediaDir: config.mediaDir,
    siteResearch,
    now: nowFn,
    async uploadOrigin() {
      if (servedOrigin) return servedOrigin;
      uploadListener ??= startUploadListener(evidenceImages);
      try {
        return (await uploadListener).origin;
      } catch {
        uploadListener = null;
        throw new McpToolError(
          "SERVICE_UNAVAILABLE",
          undefined,
          undefined,
          "This server could not open a local address for uploads. Continue with the written steps.",
        );
      }
    },
  });
  const playbooks = new LocalPlaybookStore(config.playbooksDir, { viewerOrigin: config.viewerOrigin });
  const playbookNotes = new LocalPlaybookNotesStore(siteResearch);
  const sourcePageFetcher = new LocalSourcePageFetcher({
    fetchOptions: effectiveFetchOptions,
    waitBudgetMs: options.sourcePageFetchWaitMs,
    cacheTtlMs: options.sourcePageCacheTtlMs,
    now: nowFn,
    fallbackFetcher: options.sourcePageFallbackFetcher,
  });
  const playbookVerification = new LocalPlaybookVerificationPort(siteResearch, sourcePageFetcher);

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
      dataFetcher: freeFetcher,
      registry,
      siteResearch,
      taskStore: siteResearch,
      config: providerCfg,
      env,
      byokFetchImpl: options.byokFetchImpl,
      allowLoopbackByokBaseUrl: options.allowLoopbackByokBaseUrl,
      now: nowFn,
      sleep: options.providerSleep,
      maxPollDurationMs: options.providerMaxPollDurationMs,
      waitForCompletion: options.providerWaitForCompletion,
      onRemoteContractVersion: (remoteVersion) => {
        versionNotifier.observeRemoteVersion(remoteVersion);
      },
      customProviders,
      keysFile,
    });
    return { config: providerCfg, providers };
  }

  const dataFetcher = new RoutedDataFetcher({
    free: freeFetcher,
    registry,
    resolveProviders: () => resolveProviders(),
    now: nowFn,
    keyPlaces,
  });

  const ports: CorePorts = {
    registry,
    siteResearch,
    quoteVerifier,
    dataFetcher,
    judgmentRunner,
    billing,
    clock,
    figures: { finish: finishFigure, blockSummary: savedBlockSummary },
    projects: siteResearch,
    playbooks,
    privatePlaybooks: playbooks,
    playbookNotes,
    playbookVerification,
    evidenceUploads: evidenceImages,
  };

  const baseDispatch = createToolDispatcher(ports);

  async function querySiteData(args: Record<string, unknown>): Promise<McpToolOutcome> {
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
    // Without max_credits a Quiet Winners data key spends nothing: it answers with a quote.
    const maxCredits =
      typeof args.max_credits === "number" && Number.isFinite(args.max_credits)
        ? Math.max(0, args.max_credits)
        : 0;

    let resolved: { config: StoredProvidersConfig; providers: DataSourceProvider[] };
    try {
      resolved = await resolveProviders();
    } catch (error) {
      if (error instanceof ProvidersConfigError) {
        return errorOutcome(
          "INVALID_ARGUMENTS",
          { fields: [{ path: "providers.json", problem: error.message }] },
          undefined,
          error.message,
        );
      }
      throw error;
    }
    const displayNames = new Map(resolved.providers.map((p) => [p.id, p.displayName]));

    const now = nowFn();
    const saved = new Map<string, ProviderQuestionResult>();
    const routed = await routeQuestionsAcrossProviders(
      {
        host: checked.site.host,
        questions: rawQuestions,
        ...(params && Object.keys(params).length > 0 ? { params } : {}),
        maxCredits,
      },
      resolved.providers,
      resolved.config,
      {
        keyPlaces: keyPlaces(),
        // Persist every answered group at once so results are kept even if another group fails.
        onGroupDone: async (groupEvent) => {
          const results = await persistProviderResultsToSiteResearch({
            siteResearch,
            registry,
            host: checked.site.host,
            providerId: groupEvent.providerId,
            sourceName: displayNames.get(groupEvent.providerId) ?? groupEvent.providerId,
            findingSource: groupEvent.providerId === "quietwinners" ? "data_service" : "local",
            results: groupEvent.results,
            params,
            now,
          });
          for (const result of results) saved.set(result.question, result);
        },
      },
    );

    if (routed.status === "unconfigured") {
      // The reason already names the keys that would answer and where a key goes.
      return errorOutcome("SERVICE_UNAVAILABLE", { provider: routed.providerId }, undefined, routed.reason);
    }

    if (routed.status === "error") {
      return mapProviderErrorToMcpOutcome(routed);
    }

    if (routed.status === "pending") {
      const completedCount = routed.completedResults?.length ?? 0;
      const partialFailures = routed.partialFailures ?? [];
      const check = nextStep("CHECK_TASK", { task_id: routed.taskId });
      const msgParts: string[] = [check.message];
      if (completedCount > 0) {
        msgParts.push(`${completedCount} answered question(s) are already saved to local site research.`);
      }
      if (partialFailures.length > 0) {
        const failureSummary = partialFailures
          .map((f) => `${f.questions.join(", ")} (${f.providerId}: ${f.code} - ${f.message})`)
          .join("; ");
        msgParts.push(`Other provider group(s) failed: ${failureSummary}`);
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
          ...(partialFailures.length > 0 ? { notices: [notice("PARTIAL_FAILURE")] } : {}),
          next: [
            { ...check, message: msgParts.join(" ") },
            ...nextStepsForFailures(partialFailures),
          ],
        },
      );
    }

    const hasFailed =
      routed.results.some((r) => r.status === "failed") ||
      Boolean(routed.partialFailures && routed.partialFailures.length > 0);
    const extraNext = nextStepsForFailures(routed.partialFailures ?? []);
    return okOutcome(
      {
        status: "done",
        site: checked.site.host,
        provider: routed.providerIds.join(","),
        results: routed.results.map((r) => formatContractQuestionResult(saved.get(r.question) ?? r)),
        charged_credits: routed.chargedCredits,
        balance_credits: null,
      },
      {
        ...(hasFailed ? { notices: [notice("PARTIAL_FAILURE")] } : {}),
        ...(extraNext.length > 0 ? { next: extraNext } : {}),
      },
    );
  }

  /** The result of a direct query with its texts under this server's own numbers instead of the cloud's. */
  async function withLocalPosts(
    host: string,
    params: Readonly<Record<string, string>> | null | undefined,
    result: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    if (!Array.isArray(result.results)) return result;
    const findings = await siteResearch.getFindings(host);
    // Every answer to the same query: it may have been asked again since and brought other texts, or none
    const own = (question: string): PostRecord[] => {
      const { findingId } = deriveProviderFindingIdentity(question, params);
      return findings
        .filter((f) => f.findingId === findingId)
        .flatMap((f) => (Array.isArray(f.extra?.records) ? (f.extra.records as PostRecord[]) : []));
    };
    return {
      ...result,
      results: result.results.map((raw: unknown) =>
        isRecord(raw) &&
        typeof raw.question === "string" &&
        hasTextRecords(raw.question) &&
        Array.isArray(raw.records)
          ? { ...raw, records: withOwnNumbers(raw.records, own(raw.question)) }
          : raw,
      ),
    };
  }

  /** Reads a slow Quiet Winners data request saved by this server, polling it with the data key. */
  async function remoteTaskResult(taskId: string): Promise<McpToolOutcome | null> {
    const remoteTask = siteResearch.getRemoteTask(taskId);
    if (!remoteTask) return null;
    const now = nowFn();
    const nowIso = now.toISOString();

    if (remoteTask.status === "done" && remoteTask.result) {
      return okOutcome({
        status: "done",
        task_id: remoteTask.taskId,
        tool: remoteTask.toolName,
        result: await withLocalPosts(remoteTask.host, remoteTask.params, remoteTask.result),
      });
    }
    if (remoteTask.status === "failed") {
      return taskFailedOutcome({
        id: remoteTask.taskId,
        tool: remoteTask.toolName,
        error: normalizeFailedTaskErrorBody(remoteTask.result),
      });
    }
    const expired = errorOutcome(
      "TASK_NOT_FOUND",
      undefined,
      undefined,
      "This Quiet Winners data request expired after 24 hours. Start a fresh query.",
    );
    if (remoteTask.status === "expired") return expired;

    const createdMs = Date.parse(remoteTask.createdAt);
    const maxAgeMs = DEFAULT_RESUME_WINDOW_HOURS * 60 * 60 * 1000;
    if (!Number.isFinite(createdMs) || now.getTime() - createdMs > maxAgeMs) {
      siteResearch.updateRemoteTask(remoteTask.taskId, { status: "expired", updatedAt: nowIso });
      return expired;
    }

    let provider: QuietWinnersDataProvider | null = null;
    try {
      const { providers } = await resolveProviders();
      const found = providers.find((p) => p.id === "quietwinners");
      provider = found instanceof QuietWinnersDataProvider && found.isConfigured() ? found : null;
    } catch {
      provider = null;
    }
    if (!provider) {
      return errorOutcome(
        "SERVICE_UNAVAILABLE",
        { provider: "quietwinners" },
        undefined,
        "This request was sent with a Quiet Winners data key that is no longer configured. Add the key back to read its result.",
      );
    }

    const polled = await provider.dataClient().getTaskResult(remoteTask.taskId);
    const updatedAt = nowFn().toISOString();
    if (polled.type === "error") {
      if (isTaskFailure(polled, remoteTask.taskId)) {
        siteResearch.updateRemoteTask(remoteTask.taskId, {
          status: "failed",
          result: errorBody(polled),
          updatedAt,
        });
      } else if (polled.code === "TASK_NOT_FOUND") {
        siteResearch.updateRemoteTask(remoteTask.taskId, { status: "expired", updatedAt });
      }
      return polled;
    }
    if (polled.value.status === "done") {
      const nested = isRecord(polled.value.result);
      let resultObj = isRecord(polled.value.result) ? polled.value.result : polled.value;
      siteResearch.updateRemoteTask(remoteTask.taskId, {
        status: "done",
        result: resultObj,
        updatedAt,
      });
      if (remoteTask.toolName === "query_site_data" && Array.isArray(resultObj.results)) {
        const normalizedItems: ProviderQuestionResult[] = [];
        for (const rawItem of resultObj.results) {
          const parsed = normalizeRemoteQuestionResult(rawItem);
          if (parsed) normalizedItems.push(parsed);
        }
        const targetHost =
          remoteTask.host.trim() ||
          (typeof resultObj.site === "string" && resultObj.site.trim() ? resultObj.site.trim() : "");
        if (targetHost && normalizedItems.length > 0) {
          await persistProviderResultsToSiteResearch({
            siteResearch,
            registry,
            host: targetHost,
            providerId: "quietwinners",
            sourceName: QUIETWINNERS_DATA_NAME,
            findingSource: "data_service",
            results: normalizedItems,
            params: remoteTask.params,
            now: nowFn(),
          });
          resultObj = await withLocalPosts(targetHost, remoteTask.params, resultObj);
        }
      }
      return { ...polled, value: nested ? { ...polled.value, result: resultObj } : resultObj };
    }
    if (polled.value.status === "pending") {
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

  const dispatch: ToolDispatcher = async (name, args, origin) => {
    if (name === "query_site_data") {
      return querySiteData(args);
    }

    if (name === "get_task_result" && typeof args.task_id === "string") {
      const localTask = await siteResearch.getTask(args.task_id);
      if (!localTask) {
        const remote = await remoteTaskResult(args.task_id);
        if (remote) return remote;
      }
    }

    const baseOutcome = await baseDispatch(name, args, origin);
    if (
      name === "save_teardown_report" &&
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
    return withViewerHelp(baseOutcome);
  };

  /** A saved report's link says how it opens on this server: in the viewer it runs, or with the command that starts one. */
  function withViewerHelp(outcome: McpToolOutcome): McpToolOutcome {
    if (outcome.type !== "ok" || !outcome.next?.some((step) => step.hint === "SHARE_LINK")) return outcome;
    const message = servedOrigin
      ? "Share the returned `url` with the user; it opens in the local viewer this server already runs."
      : `Share the returned \`url\` with the user. It opens while the local viewer runs on this machine; if it is not running, tell the user to start it with \`${viewerCommand}\`, which reads the same data as this server.`;
    return {
      ...outcome,
      next: outcome.next.map((step) => (step.hint === "SHARE_LINK" ? { ...step, message } : step)),
    };
  }

  return {
    config,
    registry,
    siteResearch,
    providersConfigStore,
    versionNotifier,
    evidenceImages,
    registerProvider,
    async listProviders() {
      const { providers } = await resolveProviders();
      return providers;
    },
    ports,
    dispatch,
    serveViewer(origin: string) {
      siteResearch.setViewerOrigin(origin);
      playbooks.setViewerOrigin(origin);
      servedOrigin = origin;
    },
    close() {
      void uploadListener?.then(
        (listener) => listener.close(),
        () => undefined,
      );
      siteResearch.close();
    },
  };
}

// DataSourceProvider assembly (free public sources, keyed providers, custom adapters) and multi-question routing.
import {
  resolveProviderCandidates,
  routeProviderFetch,
  type DataSourceProvider,
  type KeyPlaces,
  type ProviderFetchOutcome,
  type ProviderFetchRequest,
  type ProviderQuestionResult,
  type ProviderTier,
  type Registry,
  type StoredProvidersConfig,
} from "@quietwinners/core";

import type { LocalDataFetcher } from "../sources/freeSources.js";
import type { RemoteTaskStore, SqliteSiteResearchStore } from "../storage/sqlite.js";

import { AhrefsProvider } from "./byok/ahrefs.js";
import { FirecrawlProvider } from "./byok/firecrawl.js";
import { SemrushProvider } from "./byok/semrush.js";
import { SimilarwebProvider } from "./byok/similarweb.js";
import { TavilyProvider } from "./byok/tavily.js";
import { resolveByokCredentials } from "./configStore.js";
import { FreePublicProvider } from "./freePublicProvider.js";
import { QuietWinnersDataProvider } from "./quietwinners.js";

export * from "./byok/ahrefs.js";
export * from "./byok/firecrawl.js";
export * from "./byok/semrush.js";
export * from "./byok/similarweb.js";
export * from "./byok/tavily.js";
export * from "./configStore.js";
export * from "./freePublicProvider.js";
export * from "./httpHelpers.js";
export * from "./persist.js";
export * from "./quietwinners.js";

export interface BuildProvidersOptions {
  dataFetcher: LocalDataFetcher;
  registry: Registry;
  siteResearch?: SqliteSiteResearchStore | null;
  taskStore?: RemoteTaskStore | null;
  config: StoredProvidersConfig;
  env?: NodeJS.ProcessEnv;
  byokFetchImpl?: typeof fetch;
  allowLoopbackByokBaseUrl?: boolean;
  now?: () => Date;
  sleep?: (ms: number) => Promise<void>;
  maxPollDurationMs?: number;
  waitForCompletion?: boolean;
  onRemoteContractVersion?: (version: string) => void;
  customProviders?: readonly DataSourceProvider[];
  /** Where this server keeps provider keys, as messages show it. */
  keysFile?: string;
}

export function buildProviderChain(options: BuildProvidersOptions): DataSourceProvider[] {
  const env = options.env ?? process.env;
  const now = options.now;

  const freeProvider = new FreePublicProvider(options.dataFetcher);

  const swCreds = resolveByokCredentials("similarweb", options.config, env);
  const ahrefsCreds = resolveByokCredentials("ahrefs", options.config, env);
  const semrushCreds = resolveByokCredentials("semrush", options.config, env);
  const firecrawlCreds = resolveByokCredentials("firecrawl", options.config, env);
  const tavilyCreds = resolveByokCredentials("tavily", options.config, env);
  const quietWinnersCreds = resolveByokCredentials("quietwinners", options.config, env);

  const allowLoopbackBaseUrl =
    options.allowLoopbackByokBaseUrl ?? env.QUIETWINNERS_ALLOW_LOOPBACK_BYOK === "1";

  const byokProviders: DataSourceProvider[] = [
    new SimilarwebProvider({
      apiKey: swCreds.apiKey,
      enabled: swCreds.enabled,
      baseUrl: swCreds.baseUrl,
      allowLoopbackBaseUrl,
      fetchImpl: options.byokFetchImpl,
      now,
      keysFile: options.keysFile,
    }),
    new AhrefsProvider({
      apiKey: ahrefsCreds.apiKey,
      enabled: ahrefsCreds.enabled,
      baseUrl: ahrefsCreds.baseUrl,
      allowLoopbackBaseUrl,
      fetchImpl: options.byokFetchImpl,
      now,
      keysFile: options.keysFile,
    }),
    new SemrushProvider({
      apiKey: semrushCreds.apiKey,
      enabled: semrushCreds.enabled,
      baseUrl: semrushCreds.baseUrl,
      allowLoopbackBaseUrl,
      fetchImpl: options.byokFetchImpl,
      now,
      keysFile: options.keysFile,
    }),
    new FirecrawlProvider({
      apiKey: firecrawlCreds.apiKey,
      enabled: firecrawlCreds.enabled,
      baseUrl: firecrawlCreds.baseUrl,
      allowLoopbackBaseUrl,
      fetchImpl: options.byokFetchImpl,
      now,
      keysFile: options.keysFile,
    }),
    new TavilyProvider({
      apiKey: tavilyCreds.apiKey,
      enabled: tavilyCreds.enabled,
      baseUrl: tavilyCreds.baseUrl,
      allowLoopbackBaseUrl,
      fetchImpl: options.byokFetchImpl,
      now,
      keysFile: options.keysFile,
    }),
    // Last among the keyed providers: the user's own third-party keys answer first by default.
    new QuietWinnersDataProvider({
      apiKey: quietWinnersCreds.apiKey,
      enabled: quietWinnersCreds.enabled,
      baseUrl: quietWinnersCreds.baseUrl,
      allowLoopbackBaseUrl,
      fetchImpl: options.byokFetchImpl,
      registry: options.registry,
      taskStore: options.taskStore ?? options.siteResearch ?? null,
      sleep: options.sleep,
      now,
      maxPollDurationMs: options.maxPollDurationMs,
      waitForCompletion: options.waitForCompletion,
      onRemoteContractVersion: options.onRemoteContractVersion,
    }),
  ];

  const customProviders = options.customProviders ? [...options.customProviders] : [];
  return [freeProvider, ...byokProviders, ...customProviders];
}

export interface ProviderGroupFailure {
  questions: string[];
  providerId: string;
  tier: ProviderTier;
  kind: "error" | "unconfigured";
  code: string;
  message: string;
  retryable: boolean;
  retryAfterSeconds?: number;
}

export interface RouteQuestionsOptions {
  /** Where a user adds a key on this server, as messages name it. */
  keyPlaces?: KeyPlaces;
  /** Invoked immediately as soon as any independent provider group completes so callers can persist results without waiting for other groups. */
  onGroupDone?: (event: {
    providerId: string;
    tier: ProviderTier;
    questions: readonly string[];
    results: readonly ProviderQuestionResult[];
    chargedCredits: number;
  }) => void | Promise<void>;
}

export type MultiProviderFetchOutcome =
  | {
      status: "done";
      providerIds: string[];
      providerByQuestion: Record<string, string>;
      results: ProviderQuestionResult[];
      chargedCredits: number;
      partialFailures?: ProviderGroupFailure[];
    }
  | (Extract<ProviderFetchOutcome, { status: "pending" }> & {
      completedResults?: ProviderQuestionResult[];
      completedProviderIds?: string[];
      providerByQuestion?: Record<string, string>;
      chargedCredits?: number;
      partialFailures?: ProviderGroupFailure[];
    })
  | Extract<ProviderFetchOutcome, { status: "unconfigured" | "error" }>;

function mapGroupFailureToItemErrorCode(code: string): string {
  if (code === "INVALID_ARGUMENTS") return "INVALID_ARGUMENTS";
  if (code === "SITE_RESTRICTED") return "SITE_RESTRICTED";
  if (code === "INTERNAL_ERROR") return "INTERNAL_ERROR";
  return "SOURCE_UNAVAILABLE";
}

/**
 * Routes a multi-question request through `@quietwinners/core`'s `routeProviderFetch`.
 * - Questions with explicit `questionOverrides` are grouped strictly by their override target so
 *   unconfigured, unknown, or unsupported overrides never silently fall through to another provider.
 * - Independent provider groups all run to completion without dropping succeeded BYOK/free results
 *   if another group fails or returns `pending`. `options.onGroupDone` fires immediately per group.
 */
export async function routeQuestionsAcrossProviders(
  request: ProviderFetchRequest,
  providers: readonly DataSourceProvider[],
  config: Pick<StoredProvidersConfig, "tierOrder" | "questionOverrides"> = {},
  options: RouteQuestionsOptions = {},
): Promise<MultiProviderFetchOutcome> {
  if (request.questions.length === 0) {
    return {
      status: "error",
      providerId: "free_public",
      tier: "free",
      code: "INVALID_ARGUMENTS",
      retryable: false,
      message: "At least one research item is required to fetch site data.",
    };
  }

  // Group questions by explicit override (strict) or top resolved configured provider so batches
  // spanning several providers (e.g. free + a third-party key + Quiet Winners data) run independently.
  const groups = new Map<string, string[]>();
  const overrides = config.questionOverrides ?? {};

  for (const question of request.questions) {
    const rawOverride = overrides[question];
    const overrideKey =
      typeof rawOverride === "string" && rawOverride.trim() ? rawOverride.trim() : "";
    let groupKey: string;
    if (overrideKey) {
      groupKey = `override::${overrideKey}`;
    } else {
      const candidates = resolveProviderCandidates(question, providers, config, request.params);
      const chosen = candidates.find((p) => p.isConfigured()) ?? candidates[0] ?? null;
      groupKey = `tier::${chosen ? chosen.id : "__none__"}`;
    }
    const list = groups.get(groupKey);
    if (list) list.push(question);
    else groups.set(groupKey, [question]);
  }

  const byQuestion = new Map<string, ProviderQuestionResult>();
  const providerByQuestion: Record<string, string> = {};
  const providerIds: string[] = [];
  let totalChargedCredits = 0;
  let succeededGroupCount = 0;
  const pendingOutcomes: Array<Extract<ProviderFetchOutcome, { status: "pending" }>> = [];
  const failedGroups: ProviderGroupFailure[] = [];
  let firstErrorOutcome: Extract<ProviderFetchOutcome, { status: "error" }> | null = null;
  let firstUnconfiguredOutcome: Extract<ProviderFetchOutcome, { status: "unconfigured" }> | null =
    null;

  for (const groupQuestions of groups.values()) {
    const outcome = await routeProviderFetch(
      {
        ...request,
        questions: groupQuestions,
      },
      providers,
      config,
      options.keyPlaces ?? {},
    );

    if (outcome.status === "done") {
      succeededGroupCount += 1;
      if (!providerIds.includes(outcome.providerId)) {
        providerIds.push(outcome.providerId);
      }
      const groupCredits = outcome.chargedCredits ?? 0;
      totalChargedCredits += groupCredits;
      for (const q of groupQuestions) {
        providerByQuestion[q] = outcome.providerId;
      }
      for (const item of outcome.results) {
        byQuestion.set(item.question, item);
        providerByQuestion[item.question] = outcome.providerId;
      }
      await options.onGroupDone?.({
        providerId: outcome.providerId,
        tier: outcome.tier,
        questions: groupQuestions,
        results: outcome.results,
        chargedCredits: groupCredits,
      });
      continue;
    }

    if (outcome.status === "pending") {
      pendingOutcomes.push(outcome);
      continue;
    }

    if (outcome.status === "error") {
      if (!firstErrorOutcome) firstErrorOutcome = outcome;
      failedGroups.push({
        questions: [...groupQuestions],
        providerId: outcome.providerId,
        tier: outcome.tier,
        kind: "error",
        code: outcome.code,
        message: outcome.message,
        retryable: outcome.retryable,
        ...(outcome.retryAfterSeconds !== undefined
          ? { retryAfterSeconds: outcome.retryAfterSeconds }
          : {}),
      });
      for (const q of groupQuestions) {
        providerByQuestion[q] = outcome.providerId;
        byQuestion.set(q, {
          question: q,
          status: "failed",
          chargedCredits: 0,
          asOf: null,
          summary: `[${outcome.code}] ${outcome.message}`,
          errorCode: mapGroupFailureToItemErrorCode(outcome.code),
          errorMessage: outcome.message,
        });
      }
      continue;
    }

    // outcome.status === "unconfigured"
    if (!firstUnconfiguredOutcome) firstUnconfiguredOutcome = outcome;
    failedGroups.push({
      questions: [...groupQuestions],
      providerId: outcome.providerId,
      tier: outcome.tier,
      kind: "unconfigured",
      code: "UNCONFIGURED",
      message: outcome.reason,
      retryable: false,
    });
    for (const q of groupQuestions) {
      providerByQuestion[q] = outcome.providerId;
      byQuestion.set(q, {
        question: q,
        status: "failed",
        chargedCredits: 0,
        asOf: null,
        summary: `[UNCONFIGURED] ${outcome.reason}`,
        errorCode: "SOURCE_UNAVAILABLE",
        errorMessage: outcome.reason,
      });
    }
  }

  // If any group returned pending, preserve completed results (already persisted via onGroupDone)
  // and return the pending task so the caller can poll for the remaining remote questions.
  if (pendingOutcomes.length > 0) {
    const firstPending = pendingOutcomes[0]!;
    if (succeededGroupCount === 0 && failedGroups.length === 0) {
      return firstPending;
    }
    const completedResults = request.questions
      .map((q) => byQuestion.get(q))
      .filter((item): item is ProviderQuestionResult => Boolean(item && item.status !== "failed"));
    return {
      ...firstPending,
      completedResults,
      completedProviderIds: providerIds,
      providerByQuestion,
      chargedCredits: Math.round(totalChargedCredits * 100) / 100,
      ...(failedGroups.length > 0 ? { partialFailures: failedGroups } : {}),
    };
  }

  // If zero groups succeeded, preserve single-error / unconfigured semantics directly.
  if (succeededGroupCount === 0) {
    if (firstErrorOutcome) return firstErrorOutcome;
    if (firstUnconfiguredOutcome) return firstUnconfiguredOutcome;
  }

  // At least one group succeeded (possibly with partial failures in another independent group).
  for (const failure of failedGroups) {
    if (!providerIds.includes(failure.providerId)) {
      providerIds.push(failure.providerId);
    }
  }

  const orderedResults: ProviderQuestionResult[] = request.questions.map((q) => {
    const found = byQuestion.get(q);
    if (found) return found;
    return {
      question: q,
      status: "not_found",
      chargedCredits: 0,
      summary: `No data returned for ${q}.`,
    };
  });

  return {
    status: "done",
    providerIds,
    providerByQuestion,
    results: orderedResults,
    chargedCredits: Math.round(totalChargedCredits * 100) / 100,
    ...(failedGroups.length > 0 ? { partialFailures: failedGroups } : {}),
  };
}

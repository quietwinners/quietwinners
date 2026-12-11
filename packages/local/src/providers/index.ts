// 4-tier DataSourceProvider assembly, registry, and multi-question routing helper.
import {
  resolveProviderCandidates,
  routeProviderFetch,
  type DataSourceProvider,
  type ProviderFetchOutcome,
  type ProviderFetchRequest,
  type ProviderQuestionResult,
  type Registry,
  type StoredProvidersConfig,
} from "@quietwinners/core";

import type { RemoteMcpClient } from "../remote/client.js";
import type { LocalDataFetcher } from "../sources/freeSources.js";
import type { RemoteTaskStore, SqliteSiteResearchStore } from "../storage/sqlite.js";

import { AhrefsProvider } from "./byok/ahrefs.js";
import { FirecrawlProvider } from "./byok/firecrawl.js";
import { SemrushProvider } from "./byok/semrush.js";
import { SimilarwebProvider } from "./byok/similarweb.js";
import { TavilyProvider } from "./byok/tavily.js";
import { QuietWinnersCloudProvider } from "./cloudProvider.js";
import { resolveByokCredentials } from "./configStore.js";
import { FreePublicProvider } from "./freePublicProvider.js";

export * from "./byok/ahrefs.js";
export * from "./byok/firecrawl.js";
export * from "./byok/semrush.js";
export * from "./byok/similarweb.js";
export * from "./byok/tavily.js";
export * from "./cloudProvider.js";
export * from "./configStore.js";
export * from "./freePublicProvider.js";
export * from "./httpHelpers.js";
export * from "./persist.js";

export interface BuildProvidersOptions {
  dataFetcher: LocalDataFetcher;
  remote: RemoteMcpClient;
  registry: Registry;
  siteResearch?: SqliteSiteResearchStore | null;
  taskStore?: RemoteTaskStore | null;
  config: StoredProvidersConfig;
  env?: NodeJS.ProcessEnv;
  byokFetchImpl?: typeof fetch;
  now?: () => Date;
  maxPollDurationMs?: number;
  waitForCompletion?: boolean;
  customProviders?: readonly DataSourceProvider[];
}

export function buildProviderChain(options: BuildProvidersOptions): DataSourceProvider[] {
  const env = options.env ?? process.env;
  const now = options.now;

  const freeProvider = new FreePublicProvider(options.dataFetcher);
  const cloudProvider = new QuietWinnersCloudProvider({
    remote: options.remote,
    enabled: options.config.cloud?.enabled ?? true,
    registry: options.registry,
    siteResearch: options.siteResearch,
    taskStore: options.taskStore ?? options.siteResearch,
    maxPollDurationMs: options.maxPollDurationMs,
    waitForCompletion: options.waitForCompletion,
    now,
  });

  const swCreds = resolveByokCredentials("similarweb", options.config, env);
  const ahrefsCreds = resolveByokCredentials("ahrefs", options.config, env);
  const semrushCreds = resolveByokCredentials("semrush", options.config, env);
  const firecrawlCreds = resolveByokCredentials("firecrawl", options.config, env);
  const tavilyCreds = resolveByokCredentials("tavily", options.config, env);

  const byokProviders: DataSourceProvider[] = [
    new SimilarwebProvider({
      apiKey: swCreds.apiKey,
      enabled: swCreds.enabled,
      baseUrl: swCreds.baseUrl,
      fetchImpl: options.byokFetchImpl,
      now,
    }),
    new AhrefsProvider({
      apiKey: ahrefsCreds.apiKey,
      enabled: ahrefsCreds.enabled,
      baseUrl: ahrefsCreds.baseUrl,
      fetchImpl: options.byokFetchImpl,
      now,
    }),
    new SemrushProvider({
      apiKey: semrushCreds.apiKey,
      enabled: semrushCreds.enabled,
      baseUrl: semrushCreds.baseUrl,
      fetchImpl: options.byokFetchImpl,
      now,
    }),
    new FirecrawlProvider({
      apiKey: firecrawlCreds.apiKey,
      enabled: firecrawlCreds.enabled,
      baseUrl: firecrawlCreds.baseUrl,
      fetchImpl: options.byokFetchImpl,
      now,
    }),
    new TavilyProvider({
      apiKey: tavilyCreds.apiKey,
      enabled: tavilyCreds.enabled,
      baseUrl: tavilyCreds.baseUrl,
      fetchImpl: options.byokFetchImpl,
      now,
    }),
  ];

  const customProviders = options.customProviders ? [...options.customProviders] : [];
  return [freeProvider, cloudProvider, ...byokProviders, ...customProviders];
}

export type MultiProviderFetchOutcome =
  | {
      status: "done";
      providerIds: string[];
      providerByQuestion: Record<string, string>;
      results: ProviderQuestionResult[];
      chargedCredits: number;
    }
  | Extract<ProviderFetchOutcome, { status: "pending" | "unconfigured" | "error" }>;

/**
 * Routes a multi-question request through `@quietwinners/core`'s `routeProviderFetch`.
 * Preserves strict failure semantics: only unconfigured providers fall through to the next tier;
 * any configured provider failure returns immediately without falling through to another tier.
 */
export async function routeQuestionsAcrossProviders(
  request: ProviderFetchRequest,
  providers: readonly DataSourceProvider[],
  config: Pick<StoredProvidersConfig, "tierOrder" | "questionOverrides"> = {},
): Promise<MultiProviderFetchOutcome> {
  if (request.questions.length === 0) {
    return {
      status: "error",
      providerId: "free_public",
      tier: "free",
      code: "INVALID_ARGUMENTS",
      retryable: false,
      message: "At least one question is required to fetch site data.",
    };
  }

  // Group questions by their top resolved configured provider (and override key) so batches
  // spanning multiple tiers (e.g. free + cloud) or per-question overrides route cleanly.
  const groups = new Map<string, string[]>();
  const overrides = config.questionOverrides ?? {};

  for (const question of request.questions) {
    const candidates = resolveProviderCandidates(question, providers, config);
    const chosen = candidates.find((p) => p.isConfigured()) ?? candidates[0] ?? null;
    const rawOverride = overrides[question];
    const overrideKey = typeof rawOverride === "string" && rawOverride.trim() ? rawOverride.trim() : "";
    const groupKey = `${overrideKey}::${chosen ? chosen.id : "__none__"}`;
    const list = groups.get(groupKey);
    if (list) list.push(question);
    else groups.set(groupKey, [question]);
  }

  const byQuestion = new Map<string, ProviderQuestionResult>();
  const providerByQuestion: Record<string, string> = {};
  const providerIds: string[] = [];
  let totalChargedCredits = 0;

  for (const groupQuestions of groups.values()) {
    const outcome = await routeProviderFetch(
      {
        ...request,
        questions: groupQuestions,
      },
      providers,
      config,
    );

    if (outcome.status !== "done") {
      return outcome;
    }

    if (!providerIds.includes(outcome.providerId)) {
      providerIds.push(outcome.providerId);
    }
    totalChargedCredits += outcome.chargedCredits ?? 0;
    for (const q of groupQuestions) {
      providerByQuestion[q] = outcome.providerId;
    }
    for (const item of outcome.results) {
      byQuestion.set(item.question, item);
      providerByQuestion[item.question] = outcome.providerId;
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
  };
}

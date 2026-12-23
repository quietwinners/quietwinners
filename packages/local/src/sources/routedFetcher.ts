// Teardown data collection for the self-hosted server: free public sources answer what they can,
// every other question goes through the same provider routing as query_site_data. A Quiet Winners
// data key is only ever asked with max_credits 0 here: it returns free data or a quote, and teardown
// collection never spends Quiet Winners credits.
import {
  APP_REVIEWS_QUESTION,
  askedFor,
  collectSiteMentions,
  hasTextRecords,
  type KeyPlaces,
  missingKeyReason,
  type NameCheck,
  PAGE_HISTORY_QUESTION,
  POSTS_QUESTION,
  providerAnswers,
  routeProviderFetch,
  SITE_MENTIONS_QUESTION,
  siteMentionsSince,
  siteSubjectOf,
  type CanonicalParams,
  type CollectedSourceItem,
  type DataFetcherPort,
  type DataSourceProvider,
  type FindingSource,
  type NewEvidenceInput,
  type NormalizedSite,
  type OnDemandQueryResult,
  type ProviderFetchOutcome,
  type ProviderQuestionResult,
  type Registry,
  type StoredProvidersConfig,
} from "@quietwinners/core";

import { FREE_PUBLIC_QUESTIONS } from "../providers/freePublicProvider.js";

import type { LocalDataFetcher } from "./freeSources.js";

/** Questions the free collectors answer from public pages; they never need a key. */
const FREE_COLLECTOR_QUESTIONS: ReadonlySet<string> = new Set([
  ...FREE_PUBLIC_QUESTIONS,
  "social.company_accounts",
]);

/**
 * Questions the free collectors can only note as unavailable. A configured provider answers them
 * first; without one, the free note is kept.
 */
const FREE_FALLBACK_QUESTIONS: ReadonlySet<string> = new Set(["peers.similar"]);

/** Questions the free Hacker News search answers in part, whatever keys there are. */
const POSTS_QUESTIONS: ReadonlySet<string> = new Set([POSTS_QUESTION, SITE_MENTIONS_QUESTION]);

const ITEM_ERROR_CODES = new Set<string>([
  "INVALID_ARGUMENTS",
  "SITE_RESTRICTED",
  "SOURCE_UNAVAILABLE",
  "INTERNAL_ERROR",
]);

export interface ResolvedProviders {
  config: StoredProvidersConfig;
  providers: DataSourceProvider[];
}

export interface RoutedDataFetcherOptions {
  free: LocalDataFetcher;
  registry: Registry;
  /** Reads providers.json and builds the provider chain on every call, so edits apply at once. */
  resolveProviders: () => Promise<ResolvedProviders>;
  now?: () => Date;
  /** Where a user adds a key on this server (its providers.json and Settings page), read at each message. */
  keyPlaces?: () => KeyPlaces;
}

type Route =
  | { kind: "free" }
  | { kind: "provider"; key: string }
  | { kind: "failed"; error: string; missingKey?: true };

/** Added to a missing-key note on automatic data, which a plan collects only when it is confirmed. */
const REPLAN_AFTER_KEY = " Then plan the site again to collect it.";

function today(now: () => Date): string {
  return now().toISOString().slice(0, 10);
}

function overrideFor(config: StoredProvidersConfig, question: string): string | null {
  const raw = config.questionOverrides?.[question];
  return typeof raw === "string" && raw.trim() ? raw.trim() : null;
}

function findingSourceOf(providerId: string): FindingSource {
  return providerId === "quietwinners" ? "data_service" : "local";
}

function providerEvidence(
  host: string,
  provider: { id: string; displayName: string },
  summary: string,
  asOf: string,
): NewEvidenceInput {
  const url = `https://${host}`;
  return {
    kind: "observation",
    url,
    source: findingSourceOf(provider.id),
    line: {
      kind: "observation",
      url,
      source_name: provider.displayName,
      steps: [summary],
      observed_at: asOf,
      visibility: "public",
    },
  };
}

function stringParams(params: CanonicalParams): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(params)) {
    if (typeof v === "string") out[k] = v;
    else if (typeof v === "number" || typeof v === "boolean") out[k] = String(v);
  }
  return out;
}

/** One line explaining why a provider group produced no data, naming the provider. */
function failureText(
  outcome: Exclude<ProviderFetchOutcome, { status: "done" }>,
  displayName: string,
): string {
  if (outcome.status === "pending") {
    return `${displayName} is still working on this (task ${outcome.taskId}); check it later with get_task_result.`;
  }
  if (outcome.status === "unconfigured") return outcome.reason;
  if (outcome.code === "QUOTE_CHANGED") return outcome.message;
  return `${displayName} failed (${outcome.code}): ${outcome.message}`;
}

export class RoutedDataFetcher implements DataFetcherPort {
  private readonly free: LocalDataFetcher;
  private readonly registry: Registry;
  private readonly resolveProviders: () => Promise<ResolvedProviders>;
  private readonly nowFn: () => Date;
  private readonly keyPlaces: () => KeyPlaces;

  constructor(options: RoutedDataFetcherOptions) {
    this.free = options.free;
    this.registry = options.registry;
    this.resolveProviders = options.resolveProviders;
    this.nowFn = options.now ?? (() => new Date());
    this.keyPlaces = options.keyPlaces ?? (() => ({}));
  }

  precheck(site: NormalizedSite) {
    return this.free.precheck(site);
  }

  private async providersOrError(): Promise<ResolvedProviders | string> {
    try {
      return await this.resolveProviders();
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    }
  }

  private derivedNote(question: string): string | null {
    const info = this.registry.questions.get(question);
    if (info?.fetchMode !== "derived") return null;
    return `This self-hosted server does not estimate ${question} (${info.title.charAt(0).toLowerCase()}${info.title.slice(1)}), so it stays a gap.`;
  }

  /** Picks where one question is answered: the free collectors, one provider, or nowhere. */
  private route(question: string, resolved: ResolvedProviders): Route {
    const override = overrideFor(resolved.config, question);
    if (override) {
      if (
        override === "free_public" &&
        (FREE_COLLECTOR_QUESTIONS.has(question) || FREE_FALLBACK_QUESTIONS.has(question))
      ) {
        return { kind: "free" };
      }
      // routeProviderFetch enforces the override strictly: unknown, unsupported or unconfigured fails.
      return { kind: "provider", key: `override::${override}` };
    }
    if (FREE_COLLECTOR_QUESTIONS.has(question)) return { kind: "free" };

    const keyed = resolved.providers.filter(
      (p) => p.id !== "free_public" && p.supportsQuestion(question),
    );
    const chosen = keyed.find((p) => p.isConfigured());
    if (chosen) return { kind: "provider", key: `provider::${chosen.id}` };
    if (FREE_FALLBACK_QUESTIONS.has(question)) return { kind: "free" };

    const derived = this.derivedNote(question);
    if (derived) return { kind: "failed", error: derived };
    if (keyed.length === 0) {
      return { kind: "failed", error: `No data provider on this server answers ${question}.` };
    }
    return { kind: "failed", error: missingKeyReason([question], keyed, this.keyPlaces()), missingKey: true };
  }

  /**
   * The questions a new plan could collect or query now: free collectors, a configured provider
   * (or an override that points to one), and the free Hacker News search behind both posts questions.
   */
  async availableQuestions(questions: readonly string[]): Promise<ReadonlySet<string>> {
    const resolved = await this.providersOrError();
    const out = new Set<string>();
    for (const question of questions) {
      const free = FREE_COLLECTOR_QUESTIONS.has(question) || FREE_FALLBACK_QUESTIONS.has(question);
      if (typeof resolved === "string") {
        if (free || POSTS_QUESTIONS.has(question)) out.add(question);
        continue;
      }
      const override = overrideFor(resolved.config, question);
      if (POSTS_QUESTIONS.has(question) && (!override || override === "free_public")) {
        out.add(question);
        continue;
      }
      const route = this.route(question, resolved);
      if (route.kind === "free") out.add(question);
      if (route.kind !== "provider") continue;
      const id = route.key.slice(route.key.indexOf("::") + 2);
      const provider = resolved.providers.find((p) => p.id === id);
      if (provider?.isConfigured() && provider.supportsQuestion(question)) out.add(question);
    }
    return out;
  }

  /** The posts about the site itself, searched once here so that no card has to: each platform its keys reach. */
  private async searchForSite(
    site: NormalizedSite,
    collected: readonly CollectedSourceItem[],
  ): Promise<CollectedSourceItem> {
    const of = (question: string) => collected.find((item) => item.question === question);
    const found = await collectSiteMentions(
      siteSubjectOf(site, of("admission.identity")?.visit ?? null),
      {
        apps: Promise.resolve(of("store.metrics")?.apps ?? []),
        search: async (searches) => {
          const items = searches.map(({ platform, query, since }) => ({ platform, query, since }));
          const results = await this.queryOnDemand(site, POSTS_QUESTION, items, "");
          return results.map(({ status, records, summary }) =>
            status === "ok" || status === "cached"
              ? { status: "ok", records }
              : status === "not_found"
                ? { status, records: [] }
                : { status: "failed", records: [], reason: summary },
          );
        },
        checkName: (name) => this.checkName(site, name),
      },
      { since: siteMentionsSince(this.nowFn()), inTurn: true },
    );
    const answer = { question: SITE_MENTIONS_QUESTION, statement: found.statement, asOf: today(this.nowFn) };
    if (found.status === "failed") return { ...answer, status: "failed", error: found.statement };
    const note = found.missing ? { note: found.missing } : {};
    return found.status === "ok"
      ? { ...answer, status: "ok", value: found.value, claimType: "verified", records: found.records, ...note }
      : { ...answer, status: "not_found", ...note };
  }

  /** Whether the site ranks first for its name. A provider without data for so rare a word cannot say. */
  private async checkName(site: NormalizedSite, name: string): Promise<NameCheck> {
    const keyword = name.toLowerCase();
    const [answer] = await this.queryOnDemand(
      site,
      "search.rankings",
      [{ keyword, country: "US", language: "en" }],
      "",
    );
    const ranks = Array.isArray(answer?.value) ? (answer.value as Array<{ keyword?: unknown; position?: unknown } | null>) : [];
    const position = ranks.find((rank) => String(rank?.keyword ?? "").toLowerCase() === keyword)?.position;
    // Without the other results there is no telling what a lower rank means
    return { isSite: position === 1 ? true : null, first: null };
  }

  async collectAuto(
    site: NormalizedSite,
    questions: readonly string[],
  ): Promise<{ items: CollectedSourceItem[]; admissionRejected?: string }> {
    const resolved = await this.providersOrError();
    const freeQuestions: string[] = [];
    const groups = new Map<string, string[]>();
    const items: CollectedSourceItem[] = [];
    const asOf = today(this.nowFn);

    const searchesPosts = questions.includes(SITE_MENTIONS_QUESTION);
    for (const question of questions) {
      if (question === SITE_MENTIONS_QUESTION) continue;
      if (typeof resolved === "string") {
        if (FREE_COLLECTOR_QUESTIONS.has(question) || FREE_FALLBACK_QUESTIONS.has(question)) {
          freeQuestions.push(question);
        } else {
          items.push({ question, status: "failed", error: resolved, asOf });
        }
        continue;
      }
      const route = this.route(question, resolved);
      if (route.kind === "free") {
        freeQuestions.push(question);
      } else if (route.kind === "failed") {
        const error = route.missingKey ? `${route.error}${REPLAN_AFTER_KEY}` : route.error;
        items.push({ question, status: "failed", error, asOf });
      } else {
        const list = groups.get(route.key);
        if (list) list.push(question);
        else groups.set(route.key, [question]);
      }
    }

    // Free sources run first: an unreachable site stops the plan before any key is used. Reading old
    // copies of pages can take over a minute, so nothing else waits for it.
    const slow: string[] =
      groups.size || searchesPosts ? freeQuestions.filter((question) => question === PAGE_HISTORY_QUESTION) : [];
    const first = freeQuestions.filter((question) => !slow.includes(question));
    if (first.length > 0) {
      const freeBatch = await this.free.collectAuto(site, first);
      items.push(...freeBatch.items);
      if (freeBatch.admissionRejected) {
        return { items, admissionRejected: freeBatch.admissionRejected };
      }
    }
    const failedItem = (question: string) => (error: unknown): CollectedSourceItem => ({
      question,
      status: "failed",
      error: error instanceof Error ? error.message : String(error),
      asOf,
    });
    const posts = searchesPosts
      ? this.searchForSite(site, [...items]).catch(failedItem(SITE_MENTIONS_QUESTION))
      : null;
    const history = slow.length
      ? this.free
          .collectAuto(site, slow)
          .catch((error: unknown) => ({ items: slow.map((question) => failedItem(question)(error)) }))
      : null;
    if (typeof resolved !== "string") {
      const byId = new Map(resolved.providers.map((p) => [p.id, p]));
      const groupItems = await Promise.all(
        [...groups.values()].map(async (groupQuestions) => {
          const outcome = await routeProviderFetch(
            { host: site.host, questions: groupQuestions, maxCredits: 0 },
            resolved.providers,
            resolved.config,
            this.keyPlaces(),
          );
          const provider = byId.get(outcome.providerId) ?? {
            id: String(outcome.providerId),
            displayName: String(outcome.providerId),
          };
          return this.toCollectedItems(site.host, groupQuestions, outcome, provider, asOf);
        }),
      );
      for (const list of groupItems) items.push(...list);
    }
    if (history) items.push(...(await history).items);
    if (posts) items.push(await posts);
    return { items };
  }

  private toCollectedItems(
    host: string,
    questions: readonly string[],
    outcome: ProviderFetchOutcome,
    provider: { id: string; displayName: string },
    asOf: string,
  ): CollectedSourceItem[] {
    if (outcome.status !== "done") {
      const error = failureText(outcome, provider.displayName);
      return questions.map((question) => ({ question, status: "failed", error, asOf }));
    }
    const byQuestion = new Map(outcome.results.map((r) => [r.question, r]));
    return questions.map((question): CollectedSourceItem => {
      const result = byQuestion.get(question);
      if (!result) {
        return {
          question,
          status: "failed",
          error: `${provider.displayName} returned no data for ${question}.`,
          asOf,
        };
      }
      return this.toCollectedItem(host, result, provider, asOf);
    });
  }

  private toCollectedItem(
    host: string,
    result: ProviderQuestionResult,
    provider: { id: string; displayName: string },
    fallbackAsOf: string,
  ): CollectedSourceItem {
    const asOf =
      result.asOf && /^\d{4}-\d{2}-\d{2}$/.test(result.asOf) ? result.asOf : fallbackAsOf;
    const summary =
      result.summary?.trim() ||
      `${provider.displayName} returned ${result.status} for ${result.question}.`;
    if (result.status === "failed" || result.status === "rejected") {
      return {
        question: result.question,
        status: "failed",
        error: `${provider.displayName}: ${result.errorMessage?.trim() || summary}`,
        asOf,
      };
    }
    const evidence = [providerEvidence(host, provider, summary, asOf)];
    if (result.status === "not_found" || result.status === "not_applicable") {
      return { question: result.question, status: result.status, statement: summary, asOf, evidence };
    }
    return {
      question: result.question,
      status: "ok",
      value: result.value ?? null,
      claimType: "estimated",
      statement: summary,
      asOf,
      evidence,
      // What people wrote is read, quoted and cited from here later
      ...(hasTextRecords(result.question) && result.records?.length ? { records: result.records } : {}),
    };
  }

  async queryOnDemand(
    site: NormalizedSite,
    question: string,
    items: ReadonlyArray<CanonicalParams>,
    _planId: string,
  ): Promise<OnDemandQueryResult[]> {
    const resolved = await this.providersOrError();
    const override = typeof resolved === "string" ? null : overrideFor(resolved.config, question);
    const freeAnswers = (params: CanonicalParams) => {
      if (question === PAGE_HISTORY_QUESTION || question === APP_REVIEWS_QUESTION)
        return !override || override === "free_public";
      if (question !== POSTS_QUESTION) return false;
      if (override) return override === "free_public";
      // The thread behind a link takes a provider that can open it; the free search only finds posts
      if (params.url !== undefined) return false;
      const platform = typeof params.platform === "string" ? params.platform.toLowerCase() : "";
      return !platform || platform === "hacker_news";
    };

    const out: OnDemandQueryResult[] = new Array(items.length);
    const freeIdx: number[] = [];
    const providerIdx: number[] = [];
    items.forEach((params, idx) => {
      if (freeAnswers(params)) freeIdx.push(idx);
      else providerIdx.push(idx);
    });

    if (freeIdx.length > 0) {
      const freeResults = await this.free.queryOnDemand(
        site,
        question,
        freeIdx.map((i) => items[i]!),
      );
      freeIdx.forEach((itemIdx, k) => {
        out[itemIdx] = freeResults[k]!;
      });
    }
    if (providerIdx.length === 0) return out;

    if (typeof resolved === "string") {
      for (const idx of providerIdx) {
        out[idx] = {
          params: items[idx]!,
          status: "failed",
          errorCode: "SOURCE_UNAVAILABLE",
          summary: resolved,
          records: [],
        };
      }
      return out;
    }

    // Without an override, an on-demand item is answered by the first configured provider that takes it.
    const missingKey = (params: Record<string, string>): string | null => {
      if (override) return null;
      const keyed = resolved.providers.filter(
        (p) => p.id !== "free_public" && providerAnswers(p, question, params),
      );
      if (keyed.some((p) => p.isConfigured())) return null;
      const what = askedFor(question, params);
      return keyed.length > 0
        ? missingKeyReason([what], keyed, this.keyPlaces())
        : `No data provider on this server answers ${what}.`;
    };

    const byId = new Map(resolved.providers.map((p) => [p.id, p]));
    const asOf = today(this.nowFn);
    await Promise.all(
      providerIdx.map(async (idx) => {
        const params = items[idx]!;
        const strParams = stringParams(params);
        const reason = missingKey(strParams);
        if (reason) {
          out[idx] = { params, status: "failed", errorCode: "SOURCE_UNAVAILABLE", summary: reason, records: [] };
          return;
        }
        const outcome = await routeProviderFetch(
          {
            host: site.host,
            questions: [question],
            ...(Object.keys(strParams).length > 0 ? { params: strParams } : {}),
            maxCredits: 0,
          },
          resolved.providers,
          resolved.config,
          this.keyPlaces(),
        );
        const provider = byId.get(outcome.providerId) ?? {
          id: String(outcome.providerId),
          displayName: String(outcome.providerId),
        };
        out[idx] = this.toOnDemandResult(site.host, question, params, outcome, provider, asOf);
      }),
    );
    return out;
  }

  private toOnDemandResult(
    host: string,
    question: string,
    params: CanonicalParams,
    outcome: ProviderFetchOutcome,
    provider: { id: string; displayName: string },
    fallbackAsOf: string,
  ): OnDemandQueryResult {
    if (outcome.status !== "done") {
      return {
        params,
        status: "failed",
        errorCode:
          outcome.status === "error" && outcome.code === "INVALID_ARGUMENTS"
            ? "INVALID_ARGUMENTS"
            : "SOURCE_UNAVAILABLE",
        summary: failureText(outcome, provider.displayName),
        records: [],
      };
    }
    const result = outcome.results.find((r) => r.question === question);
    if (!result) {
      return {
        params,
        status: "failed",
        errorCode: "SOURCE_UNAVAILABLE",
        summary: `${provider.displayName} returned no data for ${question}.`,
        records: [],
      };
    }
    const asOf =
      result.asOf && /^\d{4}-\d{2}-\d{2}$/.test(result.asOf) ? result.asOf : fallbackAsOf;
    const summary =
      result.summary?.trim() || `${provider.displayName} returned ${result.status} for ${question}.`;
    const records = Array.isArray(result.records)
      ? result.records.filter((r): r is Record<string, unknown> => typeof r === "object" && r !== null)
      : [];
    if (result.status === "failed" || result.status === "rejected") {
      const code = result.errorCode && ITEM_ERROR_CODES.has(result.errorCode) ? result.errorCode : "SOURCE_UNAVAILABLE";
      return {
        params,
        status: result.status,
        errorCode: code as OnDemandQueryResult["errorCode"],
        summary: `${provider.displayName}: ${result.errorMessage?.trim() || summary}`,
        records: [],
      };
    }
    return {
      params,
      status: result.status,
      errorCode: null,
      summary,
      records,
      ...(result.value !== undefined ? { value: result.value } : {}),
      ...(result.status === "ok" || result.status === "cached" ? { claimType: "estimated" as const } : {}),
      evidence: [providerEvidence(host, provider, summary, asOf)],
      chargedUnits: 0,
    };
  }
}

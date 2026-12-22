// Tier 1 (free): zero-key public website collectors wrapping LocalDataFetcher.
import {
  checkAnalyzableHost,
  type DataSourceProvider,
  type ProviderFetchOutcome,
  type ProviderFetchRequest,
  type ProviderQuestionResult,
} from "@quietwinners/core";

import type { LocalDataFetcher } from "../sources/freeSources.js";

export const FREE_PUBLIC_QUESTIONS: ReadonlySet<string> = new Set([
  "admission.alive",
  "admission.restricted",
  "admission.identity",
  "admission.cloak",
  "stack.fingerprint",
  "search.clusters",
  "timeline_data.registered",
  "timeline_data.first_seen",
  "timeline_data.first_mentions",
  "timeline_data.page_changes",
  "store.metrics",
  "store.pricing",
  "store.versions",
  "store.reviews",
]);

export class FreePublicProvider implements DataSourceProvider {
  readonly id = "free_public" as const;
  readonly tier = "free" as const;
  readonly displayName = "Free Public Sources";

  private readonly dataFetcher: LocalDataFetcher;

  constructor(dataFetcher: LocalDataFetcher) {
    this.dataFetcher = dataFetcher;
  }

  supportsQuestion(question: string): boolean {
    return FREE_PUBLIC_QUESTIONS.has(question);
  }

  isConfigured(): boolean {
    return true;
  }

  async fetch(request: ProviderFetchRequest): Promise<ProviderFetchOutcome> {
    const checked = checkAnalyzableHost(request.host);
    if (!checked.ok) {
      return {
        status: "error",
        providerId: this.id,
        tier: this.tier,
        code: "INVALID_ARGUMENTS",
        retryable: false,
        message: `Invalid public website host: ${request.host}`,
      };
    }

    const { items } = await this.dataFetcher.collectAuto(checked.site, request.questions);
    const byQuestion = new Map(items.map((item) => [item.question, item]));
    const results: ProviderQuestionResult[] = request.questions.map((question) => {
      const item = byQuestion.get(question);
      if (!item) {
        return {
          question,
          status: "not_found",
          chargedCredits: 0,
          asOf: new Date().toISOString().slice(0, 10),
          summary: `No public data returned for ${question}.`,
        };
      }
      return {
        question,
        status: item.status,
        chargedCredits: 0,
        asOf: item.asOf ?? null,
        ...(item.value !== undefined ? { value: item.value } : {}),
        summary: item.statement ?? item.error ?? null,
        ...(item.error ? { errorCode: "SOURCE_UNAVAILABLE", errorMessage: item.error } : {}),
      };
    });

    return {
      status: "done",
      providerId: this.id,
      tier: this.tier,
      results,
      chargedCredits: 0,
    };
  }
}

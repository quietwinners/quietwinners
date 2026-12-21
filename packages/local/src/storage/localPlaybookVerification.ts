// Local PlaybookVerificationPort combining SQLite state persistence and SSRF-safe page fetching.
import type {
  PlaybookVerificationPort,
  PlaybookVerificationStateRecord,
  SourcePagesFetchOutcome,
} from "@quietwinners/core";

import type { LocalSourcePageFetcher } from "../verify/sourcePageFetcher.js";
import type { SqliteSiteResearchStore } from "./sqlite.js";

export class LocalPlaybookVerificationPort implements PlaybookVerificationPort {
  private readonly store: SqliteSiteResearchStore;
  private readonly fetcher: LocalSourcePageFetcher;

  constructor(store: SqliteSiteResearchStore, fetcher: LocalSourcePageFetcher) {
    this.store = store;
    this.fetcher = fetcher;
  }

  async getVerificationState(
    privatePlaybookId: string,
  ): Promise<PlaybookVerificationStateRecord | null> {
    return this.store.getPlaybookVerification(privatePlaybookId);
  }

  async getVerificationStates(
    privatePlaybookIds: readonly string[],
  ): Promise<ReadonlyMap<string, PlaybookVerificationStateRecord>> {
    return this.store.getPlaybookVerifications(privatePlaybookIds);
  }

  async listUnverifiedStates(): Promise<PlaybookVerificationStateRecord[]> {
    return this.store.listUnverifiedPlaybookVerifications();
  }

  async setVerificationState(record: PlaybookVerificationStateRecord): Promise<void> {
    this.store.setPlaybookVerification(record);
  }

  async fetchSourcePages(urls: readonly string[]): Promise<SourcePagesFetchOutcome> {
    return this.fetcher.fetchSourcePages(urls);
  }
}

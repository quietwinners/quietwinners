// SQLite-backed store for per-project personal playbook notes (`my_notes`).
// Kept inside the local SQLite database (outside playbook YAML/Markdown files) so user product
// details stay isolated from shareable playbook bodies with ACID transactions, locking, and 0600 permissions.
import type {
  PlaybookNotesStorePort,
  StoredPlaybookMyNotes,
  UpsertPlaybookMyNotesInput,
} from "@quietwinners/core";

import type { SqliteSiteResearchStore } from "./sqlite.js";

export class LocalPlaybookNotesStore implements PlaybookNotesStorePort {
  private readonly dbStore: SqliteSiteResearchStore;

  constructor(dbStore: SqliteSiteResearchStore) {
    this.dbStore = dbStore;
  }

  async getPlaybookNotes(
    playbookId: string,
    options?: { projectId?: string | null },
  ): Promise<StoredPlaybookMyNotes[]> {
    return this.dbStore.getPlaybookNotes(playbookId, options);
  }

  async upsertPlaybookNotes(
    input: UpsertPlaybookMyNotesInput,
  ): Promise<StoredPlaybookMyNotes | null> {
    return this.dbStore.upsertPlaybookNotes(input);
  }

  async copyPlaybookNotes(
    fromPlaybookId: string,
    toPlaybookId: string,
    toScope: "private" | "official",
    nowIso: string,
  ): Promise<void> {
    this.dbStore.copyPlaybookNotes(fromPlaybookId, toPlaybookId, toScope, nowIso);
  }

  async deleteAllPlaybookNotes(): Promise<number> {
    return this.dbStore.deleteAllPlaybookNotes();
  }
}

// SQLite-backed store for per-project personal playbook notes (`my_notes`), scoped by playbooks_dir.
// Kept inside the local SQLite database (outside playbook YAML/Markdown files) so user product
// details stay isolated from shareable playbook bodies with ACID transactions, locking, and 0600 permissions.
import { existsSync, realpathSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";

import type {
  PlaybookNotesStorePort,
  StoredPlaybookMyNotes,
  UpsertPlaybookMyNotesInput,
} from "@quietwinners/core";

import type { SqliteSiteResearchStore } from "./sqlite.js";

/**
 * Resolves a playbooks directory path canonically even before the folder is created on disk
 * (for example resolving symlinked macOS temp paths like /var/folders -> /private/var/folders).
 */
export function canonicalizePlaybooksDir(dirPath: string): string {
  const abs = resolve(dirPath);
  const trailing: string[] = [];
  let cursor = abs;
  while (!existsSync(cursor)) {
    const parent = dirname(cursor);
    if (parent === cursor) return abs;
    trailing.unshift(basename(cursor));
    cursor = parent;
  }
  const realBase = realpathSync(cursor);
  return trailing.length > 0 ? join(realBase, ...trailing) : realBase;
}

export class LocalPlaybookNotesStore implements PlaybookNotesStorePort {
  readonly playbooksDir: string;
  private readonly dbStore: SqliteSiteResearchStore;

  constructor(dbStore: SqliteSiteResearchStore, playbooksDir: string) {
    this.dbStore = dbStore;
    this.playbooksDir = canonicalizePlaybooksDir(playbooksDir);
  }

  async getPlaybookNotes(
    playbookId: string,
    options?: { projectId?: string | null },
  ): Promise<StoredPlaybookMyNotes[]> {
    return this.dbStore.getPlaybookNotesForDir(this.playbooksDir, playbookId, options);
  }

  async upsertPlaybookNotes(
    input: UpsertPlaybookMyNotesInput,
  ): Promise<StoredPlaybookMyNotes | null> {
    return this.dbStore.upsertPlaybookNotesForDir(this.playbooksDir, input);
  }

  async detachProjectFromNotes(projectId: string, nowIso: string): Promise<number> {
    return this.dbStore.detachProjectFromNotesForDir(this.playbooksDir, projectId, nowIso);
  }

  async copyPlaybookNotes(
    fromPlaybookId: string,
    toPlaybookId: string,
    toScope: "private" | "official",
    nowIso: string,
  ): Promise<void> {
    this.dbStore.copyPlaybookNotesForDir(this.playbooksDir, fromPlaybookId, toPlaybookId, toScope, nowIso);
  }

  async deleteAllPlaybookNotes(): Promise<number> {
    return this.dbStore.deleteAllPlaybookNotesForDir(this.playbooksDir);
  }
}

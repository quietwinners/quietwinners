// Separate local JSON store for per-project personal playbook notes (`my_notes`).
// Stored outside playbook YAML/Markdown files so user product details stay isolated from shareable playbook bodies.
import { randomBytes } from "node:crypto";
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";

import type {
  PlaybookFirstTest,
  PlaybookNotesStorePort,
  PlaybookPersonalRun,
  PlaybookStepNote,
  StoredPlaybookMyNotes,
  UpsertPlaybookMyNotesInput,
} from "@quietwinners/core";

const MAX_NOTES_FILE_BYTES = 16 * 1024 * 1024;

interface PlaybookNotesDiskFile {
  version: 1;
  entries: StoredPlaybookMyNotes[];
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function cloneStepNotes(items: readonly PlaybookStepNote[]): StoredPlaybookMyNotes["step_notes"] {
  return items.map((item) => ({
    step_id: item.step_id ?? null,
    ...(item.note !== undefined ? { note: item.note } : {}),
    ...(item.examples ? { examples: item.examples.map((ex) => ({ ...ex })) } : {}),
  }));
}

function cloneFirstTest(ft: PlaybookFirstTest | null | undefined): PlaybookFirstTest | null {
  if (!ft) return null;
  return {
    experiment: ft.experiment,
    ...(ft.pass_signal !== undefined ? { pass_signal: ft.pass_signal } : {}),
    kill_criteria: ft.kill_criteria,
  };
}

function cloneRuns(items: readonly PlaybookPersonalRun[]): PlaybookPersonalRun[] {
  return items.map((r) => ({
    date: r.date,
    outcome: r.outcome,
    summary: r.summary,
    ...(r.source_note !== undefined ? { source_note: r.source_note } : {}),
  }));
}

function cloneEntry(entry: StoredPlaybookMyNotes): StoredPlaybookMyNotes {
  return {
    playbook_id: entry.playbook_id,
    playbook_scope: entry.playbook_scope,
    project_id: entry.project_id ?? null,
    step_notes: cloneStepNotes(entry.step_notes),
    first_test: cloneFirstTest(entry.first_test),
    runs: cloneRuns(entry.runs),
    updated_at: entry.updated_at,
  };
}

function isValidStoredEntry(raw: unknown): raw is StoredPlaybookMyNotes {
  const rec = asRecord(raw);
  if (!rec) return false;
  if (typeof rec.playbook_id !== "string" || !rec.playbook_id.trim()) return false;
  if (rec.playbook_scope !== "private" && rec.playbook_scope !== "official") return false;
  if (rec.project_id !== null && rec.project_id !== undefined && typeof rec.project_id !== "string") {
    return false;
  }
  if (!Array.isArray(rec.step_notes) || !Array.isArray(rec.runs)) return false;
  if (typeof rec.updated_at !== "string" || !rec.updated_at.trim()) return false;
  return true;
}

function atomicWriteJson(targetPath: string, payload: PlaybookNotesDiskFile): void {
  const dir = dirname(targetPath);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (existsSync(targetPath)) {
    const lstat = lstatSync(targetPath);
    if (lstat.isSymbolicLink() || !lstat.isFile()) {
      throw new Error("Refusing to write playbook notes over a symlink or non-file target.");
    }
  }
  const tmpPath = join(dir, `.tmp-notes-${randomBytes(8).toString("hex")}`);
  const serialized = `${JSON.stringify(payload, null, 2)}\n`;
  try {
    writeFileSync(tmpPath, serialized, { encoding: "utf8", mode: 0o600 });
    try {
      chmodSync(tmpPath, 0o600);
    } catch {
      // Ignore permission adjustments on platforms that do not enforce POSIX modes.
    }
    renameSync(tmpPath, targetPath);
  } catch (error) {
    try {
      if (existsSync(tmpPath)) unlinkSync(tmpPath);
    } catch {
      // Ignore cleanup errors.
    }
    throw error;
  }
}

export class LocalPlaybookNotesStore implements PlaybookNotesStorePort {
  readonly filePath: string;

  constructor(filePath: string) {
    this.filePath = resolve(filePath);
  }

  private readAll(): StoredPlaybookMyNotes[] {
    if (!existsSync(this.filePath)) return [];
    try {
      const lstat = lstatSync(this.filePath);
      if (lstat.isSymbolicLink() || !lstat.isFile() || lstat.size > MAX_NOTES_FILE_BYTES) {
        return [];
      }
      const parsed = JSON.parse(readFileSync(this.filePath, "utf8")) as unknown;
      const rec = asRecord(parsed);
      if (!rec || !Array.isArray(rec.entries)) return [];
      return rec.entries.filter(isValidStoredEntry).map(cloneEntry);
    } catch {
      return [];
    }
  }

  private writeAll(entries: readonly StoredPlaybookMyNotes[]): void {
    atomicWriteJson(this.filePath, {
      version: 1,
      entries: entries.map(cloneEntry),
    });
  }

  async getPlaybookNotes(
    playbookId: string,
    options?: { projectId?: string | null },
  ): Promise<StoredPlaybookMyNotes[]> {
    const trimmedId = playbookId.trim();
    if (!trimmedId) return [];
    const all = this.readAll().filter((entry) => entry.playbook_id === trimmedId);

    const projectFilter = options?.projectId;
    const filtered =
      projectFilter === undefined
        ? all
        : projectFilter === null
          ? all.filter((entry) => entry.project_id === null)
          : all.filter((entry) => entry.project_id === projectFilter || entry.project_id === null);

    filtered.sort((a, b) => {
      if (typeof projectFilter === "string") {
        const aExact = a.project_id === projectFilter ? 0 : 1;
        const bExact = b.project_id === projectFilter ? 0 : 1;
        if (aExact !== bExact) return aExact - bExact;
      }
      const aNull = a.project_id === null ? 1 : 0;
      const bNull = b.project_id === null ? 1 : 0;
      if (aNull !== bNull) return aNull - bNull;
      return b.updated_at.localeCompare(a.updated_at);
    });

    return filtered.map(cloneEntry);
  }

  async upsertPlaybookNotes(
    input: UpsertPlaybookMyNotesInput,
  ): Promise<StoredPlaybookMyNotes | null> {
    const playbookId = input.playbookId.trim();
    const projectId =
      typeof input.notes.project_id === "string" && input.notes.project_id.trim()
        ? input.notes.project_id.trim()
        : null;

    const entries = this.readAll();
    const existingIdx = entries.findIndex(
      (entry) => entry.playbook_id === playbookId && (entry.project_id ?? null) === projectId,
    );
    const existing = existingIdx >= 0 ? entries[existingIdx]! : null;

    const nextStepNotes =
      input.notes.step_notes !== undefined
        ? cloneStepNotes(input.notes.step_notes)
        : existing
          ? cloneStepNotes(existing.step_notes)
          : [];

    const nextFirstTest =
      input.notes.first_test !== undefined
        ? cloneFirstTest(input.notes.first_test)
        : existing
          ? cloneFirstTest(existing.first_test)
          : null;

    let nextRuns: PlaybookPersonalRun[];
    if (input.notes.runs !== undefined) {
      nextRuns = cloneRuns(input.notes.runs);
    } else if (input.notes.append_runs !== undefined) {
      nextRuns = [
        ...(existing ? cloneRuns(existing.runs) : []),
        ...cloneRuns(input.notes.append_runs),
      ];
    } else {
      nextRuns = existing ? cloneRuns(existing.runs) : [];
    }

    const isEmpty = nextStepNotes.length === 0 && nextFirstTest === null && nextRuns.length === 0;
    if (isEmpty) {
      if (existingIdx >= 0) {
        entries.splice(existingIdx, 1);
        this.writeAll(entries);
      }
      return null;
    }

    const nextEntry: StoredPlaybookMyNotes = {
      playbook_id: playbookId,
      playbook_scope: input.playbookScope,
      project_id: projectId,
      step_notes: nextStepNotes,
      first_test: nextFirstTest,
      runs: nextRuns,
      updated_at: input.nowIso,
    };

    if (existingIdx >= 0) {
      entries[existingIdx] = nextEntry;
    } else {
      entries.push(nextEntry);
    }
    this.writeAll(entries);
    return cloneEntry(nextEntry);
  }

  async detachProjectFromNotes(projectId: string, nowIso: string): Promise<number> {
    const trimmed = projectId.trim();
    if (!trimmed) return 0;

    const entries = this.readAll();
    let detachedCount = 0;
    const nextEntries: StoredPlaybookMyNotes[] = [];
    const byPlaybookNull = new Map<string, StoredPlaybookMyNotes>();

    for (const entry of entries) {
      if (entry.project_id === null) {
        byPlaybookNull.set(entry.playbook_id, cloneEntry(entry));
      }
    }

    const detachedEntries: StoredPlaybookMyNotes[] = [];
    for (const entry of entries) {
      if (entry.project_id === trimmed) {
        detachedCount += 1;
        detachedEntries.push(entry);
      } else if (entry.project_id !== null) {
        nextEntries.push(entry);
      }
    }

    if (detachedCount === 0) return 0;

    for (const detached of detachedEntries) {
      const existingNull = byPlaybookNull.get(detached.playbook_id);
      if (!existingNull) {
        byPlaybookNull.set(detached.playbook_id, {
          ...cloneEntry(detached),
          project_id: null,
          updated_at: nowIso,
        });
      } else {
        const seenStepKeys = new Set(existingNull.step_notes.map((sn) => JSON.stringify(sn)));
        for (const sn of detached.step_notes) {
          const key = JSON.stringify(sn);
          if (!seenStepKeys.has(key)) {
            seenStepKeys.add(key);
            existingNull.step_notes.push(...cloneStepNotes([sn]));
          }
        }
        if (!existingNull.first_test && detached.first_test) {
          existingNull.first_test = cloneFirstTest(detached.first_test);
        }
        const seenRunKeys = new Set(existingNull.runs.map((r) => JSON.stringify(r)));
        for (const run of detached.runs) {
          const key = JSON.stringify(run);
          if (!seenRunKeys.has(key)) {
            seenRunKeys.add(key);
            existingNull.runs.push(...cloneRuns([run]));
          }
        }
        existingNull.updated_at = nowIso;
      }
    }

    for (const nullEntry of byPlaybookNull.values()) {
      nextEntries.push(nullEntry);
    }

    this.writeAll(nextEntries);
    return detachedCount;
  }

  async copyPlaybookNotes(
    fromPlaybookId: string,
    toPlaybookId: string,
    toScope: "private" | "official",
    nowIso: string,
  ): Promise<void> {
    const srcId = fromPlaybookId.trim();
    const dstId = toPlaybookId.trim();
    if (!srcId || !dstId || srcId === dstId) return;

    const entries = this.readAll();
    const sourceEntries = entries.filter((entry) => entry.playbook_id === srcId);
    if (sourceEntries.length === 0) return;

    let changed = false;
    for (const src of sourceEntries) {
      const existsAtTarget = entries.some(
        (entry) =>
          entry.playbook_id === dstId && (entry.project_id ?? null) === (src.project_id ?? null),
      );
      if (existsAtTarget) continue;
      entries.push({
        ...cloneEntry(src),
        playbook_id: dstId,
        playbook_scope: toScope,
        updated_at: nowIso,
      });
      changed = true;
    }

    if (changed) {
      this.writeAll(entries);
    }
  }
}

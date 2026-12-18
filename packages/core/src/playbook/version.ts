// Pure, browser-safe playbook version labels ("major.minor", such as 2.1). The integer version keeps
// counting every write; the label moves only when the meaning changes and is stored when a version is
// written, never recomputed from history (private playbooks keep only their last few revisions).
import type { PlaybookChangeType } from "./types.js";

export interface PlaybookVersionLabelParts {
  major: number;
  minor: number;
}

export const PLAYBOOK_CHANGE_TYPES: readonly PlaybookChangeType[] = ["wording", "addition", "correction", "scope"];
export const FIRST_PLAYBOOK_VERSION_LABEL = "1.0";

const VERSION_LABEL_RE = /^(\d+)\.(\d+)$/;

/** True for one of the four change types. */
export function isPlaybookChangeType(value: unknown): value is PlaybookChangeType {
  return typeof value === "string" && (PLAYBOOK_CHANGE_TYPES as readonly string[]).includes(value);
}

/** Reads a label such as "2.1"; anything other than two dot-separated whole numbers gives null. */
export function parsePlaybookVersionLabel(label: string): PlaybookVersionLabelParts | null {
  if (typeof label !== "string") return null;
  const match = VERSION_LABEL_RE.exec(label);
  if (!match) return null;
  const major = Number(match[1]);
  const minor = Number(match[2]);
  if (!Number.isSafeInteger(major) || !Number.isSafeInteger(minor)) return null;
  return { major, minor };
}

/** Writes a label such as "2.1"; throws on parts that are not whole numbers of zero or more. */
export function formatPlaybookVersionLabel(parts: PlaybookVersionLabelParts): string {
  const { major, minor } = parts;
  if (!Number.isSafeInteger(major) || major < 0 || !Number.isSafeInteger(minor) || minor < 0) {
    throw new RangeError(`Invalid playbook version label parts: ${JSON.stringify(parts)}`);
  }
  return `${major}.${minor}`;
}

/**
 * The label of the next version. A first version (no previous label) is 1.0. `correction` and `scope`
 * raise the major number and reset the minor one (2.1 -> 3.0), `addition` raises the minor number
 * (2.1 -> 2.2), and `wording` or no content change (null) keeps the label.
 */
export function nextPlaybookVersionLabel(previous: string | null, change: PlaybookChangeType | null): string {
  if (previous === null) return FIRST_PLAYBOOK_VERSION_LABEL;
  const parts = parsePlaybookVersionLabel(previous);
  if (!parts) throw new RangeError(`Invalid playbook version label: ${JSON.stringify(previous)}`);
  if (change === null || change === "wording") return formatPlaybookVersionLabel(parts);
  if (change === "addition") return formatPlaybookVersionLabel({ major: parts.major, minor: parts.minor + 1 });
  if (change === "correction" || change === "scope") return formatPlaybookVersionLabel({ major: parts.major + 1, minor: 0 });
  throw new RangeError(`Unknown playbook change type: ${JSON.stringify(change)}`);
}

/**
 * The change type of a rollback, which counts as a new change and never moves the label backwards:
 * `addition` (a minor step, 2.4 back to 2.1 gives 2.5) when the version it returns to has the same
 * major number as the current one, otherwise `correction` (a major step, 3.2 back to 2.1 gives 4.0).
 */
export function rollbackChangeType(targetLabel: string, currentLabel: string): "correction" | "addition" {
  const target = parsePlaybookVersionLabel(targetLabel);
  const current = parsePlaybookVersionLabel(currentLabel);
  if (!target || !current) {
    throw new RangeError(`Invalid playbook version label: ${JSON.stringify(target ? currentLabel : targetLabel)}`);
  }
  return target.major === current.major ? "addition" : "correction";
}

/**
 * The label of a version written before labels were stored: the first content version is 1.0 and each
 * later content write counts as an addition, so the n-th is 1.(n-1).
 */
export function legacyPlaybookVersionLabel(contentWriteCount: number): string {
  const count = Number.isSafeInteger(contentWriteCount) && contentWriteCount > 1 ? contentWriteCount : 1;
  return formatPlaybookVersionLabel({ major: 1, minor: count - 1 });
}

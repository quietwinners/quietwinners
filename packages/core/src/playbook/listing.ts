// What a list of playbooks leaves out for a project, which tags it runs over, and how much of it fits in one answer.
import type { BudgetTier } from "../projects.js";
import type { PlaybookBudgetCondition, PlaybookConditions, PlaybookTagTally } from "./types.js";

const TOO_DEAR: Readonly<Record<BudgetTier, readonly PlaybookBudgetCondition[]>> = {
  bootstrapped: ["low_budget", "high_budget"],
  low: ["high_budget"],
  medium: [],
  high: [],
};

/** A playbook that does not say what it costs stays in. */
export function withinBudget(conditions: Pick<PlaybookConditions, "budget">, tier: BudgetTier | null): boolean {
  return !tier || !conditions.budget || !TOO_DEAR[tier].includes(conditions.budget);
}

/** Tells whether a playbook is about nothing but channels the user has ruled out, however those are spelled. */
export function ruledOut(channels: readonly string[]): (tags: readonly string[]) => boolean {
  const out = new Set(channels.map((channel) => channel.trim().toLowerCase().replace(/[\s-]+/g, "_")).filter(Boolean));
  return (tags) => out.size > 0 && tags.length > 0 && tags.every((tag) => out.has(tag.toLowerCase()));
}

/** How many of these playbooks carry each tag, the most common first, then in the order the tags stand in the catalog. */
export function tallyTags(
  playbooks: ReadonlyArray<{ tags: readonly string[] }>,
  describe: (tag: string) => { name: string; at: number },
): PlaybookTagTally[] {
  const counts = new Map<string, number>();
  for (const { tags } of playbooks) for (const tag of new Set(tags)) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  return [...counts]
    .map(([tag, count]) => ({ tag, count, ...describe(tag) }))
    .sort((a, b) => b.count - a.count || a.at - b.at || (a.tag < b.tag ? -1 : 1))
    .map(({ tag, name, count }) => ({ tag, name, count }));
}

/** The first hits of a search, and the most tags named, that say where the matches sit. */
export const MATCHED_TAGS_FROM = 50;
export const MATCHED_TAGS_MOST = 8;

/**
 * Most characters one answer about playbooks runs to. Some clients write anything longer to a file instead of the
 * conversation, where an agent often never opens it.
 */
export const PLAYBOOK_ANSWER_CHARS = 45_000;

/**
 * How many rows, from the first one on, fit in this many characters. One always goes, or paging would never end; pass 0 as
 * `least` for rows that have a place only when there is room.
 */
export function rowsThatFit(rows: readonly unknown[], chars: number, least = 1): number {
  let left = chars;
  for (let at = 0; at < rows.length; at += 1) {
    // Each row goes on a line of its own
    left -= JSON.stringify(rows[at]).length + 4;
    if (left < 0) return Math.max(least, at);
  }
  return rows.length;
}

// The order of a library nobody has searched or sorted: one playbook from every tag first, then the rest in proportion.
import type { PlaybookKnowledgeStatus } from "./types.js";

/** What decides where a playbook stands. */
export interface PlaybookMixFacts {
  id: string;
  /** Its first tag. A subtag is a group of its own; playbooks without a tag share one. */
  tag: string | null;
  /** Rising sites on record doing it. */
  risingSites: number;
  status: PlaybookKnowledgeStatus;
  /** ISO time of its last change. */
  updatedAt: string;
}

/** Where a tag stands: its top-level group, then its place in the catalog. */
export interface PlaybookTagPlace {
  group: number;
  at: number;
}

const STATUS_ORDER: Readonly<Record<PlaybookKnowledgeStatus, number>> = { proven: 0, has_cases: 1, idea: 2, superseded: 3 };

/** The best proven first; one that has been replaced comes last. */
export function comparePlaybookStatus(a: PlaybookKnowledgeStatus, b: PlaybookKnowledgeStatus): number {
  return STATUS_ORDER[a] - STATUS_ORDER[b];
}

const LAST_PLACE: PlaybookTagPlace = { group: Number.MAX_SAFE_INTEGER, at: Number.MAX_SAFE_INTEGER };
const byText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Orders playbooks so that no tag crowds the others out, whichever was worked on last:
 * - within a tag, the ones with rising sites, then the best proven, then the newest;
 * - the first of every tag comes before any second one, taking the top-level groups in turn;
 * - after that a tag takes as many places as its share of the list, spread evenly.
 * Pass what is left after filtering: the shares are counted from it.
 */
export function mixPlaybooks<T>(
  items: readonly T[],
  factsOf: (item: T) => PlaybookMixFacts,
  placeOf: (tag: string) => PlaybookTagPlace | null,
): T[] {
  interface Entry {
    item: T;
    facts: PlaybookMixFacts;
  }
  const byTag = new Map<string, Entry[]>();
  for (const item of items) {
    const facts = factsOf(item);
    const tag = facts.tag ?? "";
    const group = byTag.get(tag);
    if (group) group.push({ item, facts });
    else byTag.set(tag, [{ item, facts }]);
  }

  const compareSites = (a: Entry, b: Entry) => b.facts.risingSites - a.facts.risingSites;
  const compareStatus = (a: Entry, b: Entry) => comparePlaybookStatus(a.facts.status, b.facts.status);
  const tags = [...byTag]
    .map(([tag, entries]) => ({
      tag,
      place: (tag && placeOf(tag)) || LAST_PLACE,
      entries: entries.sort(
        (a, b) =>
          compareSites(a, b) ||
          compareStatus(a, b) ||
          byText(b.facts.updatedAt, a.facts.updatedAt) ||
          byText(a.facts.id, b.facts.id),
      ),
    }))
    .sort((a, b) => a.place.group - b.place.group || a.place.at - b.place.at || byText(a.tag, b.tag))
    .map((tag, order) => ({ ...tag, order }));

  // The first of every tag: equals in sites and proof take the groups in turn
  const firsts = tags
    .map((tag) => ({ tag, entry: tag.entries[0]! }))
    .sort((a, b) => compareSites(a.entry, b.entry) || compareStatus(a.entry, b.entry) || a.tag.order - b.tag.order);
  const ordered: T[] = [];
  for (let from = 0; from < firsts.length; ) {
    let to = from + 1;
    while (
      to < firsts.length &&
      compareSites(firsts[from]!.entry, firsts[to]!.entry) === 0 &&
      compareStatus(firsts[from]!.entry, firsts[to]!.entry) === 0
    ) {
      to += 1;
    }
    const turns = new Map<number, number>();
    const taken = firsts.slice(from, to).map((first) => {
      const turn = turns.get(first.tag.place.group) ?? 0;
      turns.set(first.tag.place.group, turn + 1);
      return { first, turn };
    });
    taken.sort((a, b) => a.turn - b.turn || a.first.tag.order - b.first.tag.order);
    ordered.push(...taken.map(({ first }) => first.entry.item));
    from = to;
  }

  const rest = tags.flatMap(({ entries, order }) =>
    entries.slice(1).map((entry, at) => ({ item: entry.item, position: (at + 1) / entries.length, order })),
  );
  rest.sort((a, b) => a.position - b.position || a.order - b.order);
  return [...ordered, ...rest.map(({ item }) => item)];
}

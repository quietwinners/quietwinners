// The titles under a few tags: every playbook of a tag, in groups, and how much of that one answer gives.
import { comparePlaybookStatus } from "./mixedOrder.js";
import type { PlaybookKnowledgeStatus } from "./types.js";

/** Most tags one answer opens, and most titles it lists. */
export const INDEX_TAGS_MOST = 4;
export const INDEX_TITLES_MOST = 200;
/** How many of each group are named when there are too many to list. */
const TITLES_NAMED = 3;
const STATUSES: readonly string[] = ["proven", "has_cases", "idea"];

/** What decides which group a playbook goes in, and where it stands there. */
export interface PlaybookIndexFacts {
  id: string;
  tags: readonly string[];
  status: PlaybookKnowledgeStatus;
  /** ISO time of its last change. */
  updatedAt: string;
}

export interface PlaybookIndexGroup<T> {
  /** A tag under this one, how far proven, or whatever is in none of the groups. */
  kind: "subcategory" | "status" | "rest";
  /** What a call asks for the group by. */
  key: string;
  name: string | null;
  note: string | null;
  playbooks: T[];
}

/** What a tag is divided by: the tags under it, in the order of the catalog. */
export interface PlaybookIndexShape {
  children: ReadonlyArray<{ tag: string; name: string }>;
}

/** Every key a call can ask for groups of a tag by. */
export function indexGroupKeys({ children }: PlaybookIndexShape): string[] {
  return children.length ? [...children.map((child) => child.tag), "rest"] : ["rest", ...STATUSES];
}

/**
 * Every playbook once, the best proven and then the newest first in each group. One that carries several of the tags
 * under this one goes with the first of them it names. A tag with none under it is one list, or three by how far the
 * playbooks are proven when it is too long for one answer. With `keys`, only those groups.
 */
export function groupPlaybooks<T>(
  playbooks: readonly T[],
  factsOf: (playbook: T) => PlaybookIndexFacts,
  { children }: PlaybookIndexShape,
  keys?: readonly string[],
): PlaybookIndexGroup<T>[] {
  const sorted = playbooks
    .map((playbook) => ({ playbook, facts: factsOf(playbook) }))
    .sort(
      ({ facts: a }, { facts: b }) =>
        comparePlaybookStatus(a.status, b.status) ||
        (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : a.id < b.id ? -1 : 1),
    );
  const under = new Set(children.map((child) => child.tag));
  const byStatus = keys ? keys.some((key) => STATUSES.includes(key)) : sorted.length > INDEX_TITLES_MOST;
  const byKey = new Map<string, T[]>();
  for (const { playbook, facts } of sorted) {
    const key = (under.size ? facts.tags.find((tag) => under.has(tag)) : byStatus ? facts.status : null) ?? "rest";
    const group = byKey.get(key);
    if (group) group.push(playbook);
    else byKey.set(key, [playbook]);
  }
  const groups: Array<Omit<PlaybookIndexGroup<T>, "playbooks">> = [
    ...children.map((child) => ({ kind: "subcategory" as const, key: child.tag, name: child.name, note: null })),
    ...(under.size ? [] : STATUSES.map((key) => ({ kind: "status" as const, key, name: null, note: null }))),
    { kind: "rest", key: "rest", name: null, note: null },
  ];
  return groups.flatMap((group) => {
    const found = byKey.get(group.key);
    return found && (!keys || keys.includes(group.key)) ? [{ ...group, playbooks: found }] : [];
  });
}

/** One tag of an answer. */
export interface PlaybookIndexTag<T> {
  tag: string;
  name: string;
  /** How many playbooks carry it, also when only some of its groups are asked for. */
  total: number;
  groups: PlaybookIndexGroup<T>[];
}

/** How a host writes a playbook, and how long what it wrote is. */
export interface PlaybookIndexWriter<T> {
  id: (playbook: T) => string;
  row: (playbook: T) => { playbook_id: string; [field: string]: unknown };
  /** Leaves out the ones this reader cannot open. The counts keep them. */
  listed?: (playbook: T) => boolean;
  /** Characters a value takes up in the answer. */
  sizeOf: (value: unknown) => number;
}

export interface WrittenIndexGroup extends Omit<PlaybookIndexGroup<never>, "playbooks"> {
  total: number;
  /** Fewer than `total` when the group was cut. Left out when only the groups were asked for. */
  playbooks?: Array<{ playbook_id: string; [field: string]: unknown }>;
}

export interface WrittenIndexTag {
  tag: string;
  name: string;
  total: number;
  groups: WrittenIndexGroup[];
}

const listedIn = <T>(playbooks: T[], { listed }: PlaybookIndexWriter<T>): T[] => (listed ? playbooks.filter(listed) : playbooks);

/** Every title, or with `most` the first ones of each group. */
function writeTags<T>(
  tags: ReadonlyArray<PlaybookIndexTag<T>>,
  writer: PlaybookIndexWriter<T>,
  most: number | null,
): WrittenIndexTag[] {
  const written = new Set<string>();
  // One under two of the tags is written out under the first, and named by its id alone under the other
  const rowOnce = (playbook: T) => {
    const id = writer.id(playbook);
    if (written.has(id)) return { playbook_id: id };
    written.add(id);
    return writer.row(playbook);
  };
  const rowsOf = (playbooks: T[]) =>
    most === null ? playbooks.map(rowOnce) : playbooks.slice(0, most).map(writer.row);
  return tags.map(({ groups, ...tag }) => ({
    ...tag,
    groups: groups.map(({ playbooks, ...group }) => ({
      ...group,
      total: playbooks.length,
      ...(most === 0 ? {} : { playbooks: rowsOf(listedIn(playbooks, writer)) }),
    })),
  }));
}

/**
 * The index of these tags in `chars` characters. Every title, when they fit; else each group with its count and first
 * titles, and `complete` is false: the caller asks for the groups it needs. Without `titles`, the groups and counts alone.
 */
export function writePlaybookIndex<T>(
  tags: ReadonlyArray<PlaybookIndexTag<T>>,
  writer: PlaybookIndexWriter<T>,
  { chars, titles }: { chars: number; titles: boolean },
): { index: WrittenIndexTag[]; complete: boolean } {
  if (!titles) return { index: writeTags(tags, writer, 0), complete: true };
  const count = tags.flatMap((tag) => tag.groups).reduce((sum, group) => sum + listedIn(group.playbooks, writer).length, 0);
  if (count <= INDEX_TITLES_MOST) {
    const index = writeTags(tags, writer, null);
    if (writer.sizeOf(index) <= chars) return { index, complete: true };
  }
  for (let named = TITLES_NAMED; ; named -= 1) {
    const index = writeTags(tags, writer, named);
    if (named === 0 || writer.sizeOf(index) <= chars) return { index, complete: false };
  }
}

/** Where a page of titles stopped: the group and playbook it ended on, and how many came up to there. */
export interface PlaybookIndexPlace {
  group: string;
  after: string;
  at: number;
}

/** One page of the titles in these groups of a tag, and where the next one starts. */
export function pagePlaybookIndex<T>(
  tag: PlaybookIndexTag<T>,
  writer: PlaybookIndexWriter<T>,
  { chars, from }: { chars: number; from: PlaybookIndexPlace | null },
): { index: WrittenIndexTag[]; next: PlaybookIndexPlace | null } {
  const all = tag.groups.flatMap((group) => group.playbooks.map((playbook) => ({ group: group.key, playbook })));
  // The library may have changed since the last page: go on after its last title, or from the count when that is gone
  const last = from
    ? all.findIndex((entry) => entry.group === from.group && writer.id(entry.playbook) === from.after)
    : -1;
  const start = last >= 0 ? last + 1 : (from?.at ?? 0);
  const [outline] = writeTags([tag], writer, 0);
  const upTo = (end: number): WrittenIndexTag[] => {
    const page = all.slice(start, end);
    const groups = outline!.groups.flatMap((group) => {
      const rows = page.filter((entry) => entry.group === group.key).map((entry) => writer.row(entry.playbook));
      return rows.length ? [{ ...group, playbooks: rows }] : [];
    });
    return [{ ...outline!, groups }];
  };
  let end = Math.min(all.length, start + INDEX_TITLES_MOST);
  let index = upTo(end);
  for (let size = writer.sizeOf(index); size > chars && end > start + 1; size = writer.sizeOf(index)) {
    // By the share it is over, and at least by one
    end = Math.max(start + 1, Math.min(end - 1, start + Math.floor(((end - start) * chars) / size)));
    index = upTo(end);
  }
  const ended = all[end - 1];
  return {
    index,
    next: ended && end < all.length ? { group: ended.group, after: writer.id(ended.playbook), at: end } : null,
  };
}

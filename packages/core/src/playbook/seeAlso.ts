// The playbooks one links to: what each is to it, in the order to read them, and by title next to a listed one.
// Also which links a write brings in, and what to say about one that leads nowhere.
import { shorten } from "../text.js";
import type { PlaybookContent, PlaybookEvolutionPatch, PlaybookLinkRelation, PlaybookValidationIssue } from "./types.js";
import { PLAYBOOK_LINK_RELATIONS } from "./vocab.js";

/** Another playbook, and what it is to the one that links to it. */
export interface PlaybookLink {
  id: string;
  relation?: PlaybookLinkRelation;
}

export interface PlaybookSeeAlso extends PlaybookLink {
  title: string;
}

/** A list stays short: one row names no more than this. */
const NAMED = 3;
const TITLE_CHARS = 120;

export function isPlaybookLinkRelation(value: unknown): value is PlaybookLinkRelation {
  return (PLAYBOOK_LINK_RELATIONS as readonly unknown[]).includes(value);
}

/** The links that say what they are, in the order of the relations, then the rest as they were added. */
export function inReadingOrder<T extends { relation?: unknown }>(links: readonly T[]): T[] {
  const place = (link: T) => {
    const at = (PLAYBOOK_LINK_RELATIONS as readonly unknown[]).indexOf(link?.relation);
    return at < 0 ? PLAYBOOK_LINK_RELATIONS.length : at;
  };
  return [...links].sort((a, b) => place(a) - place(b));
}

export function playbookLinks(content: Pick<PlaybookContent, "related"> | null | undefined): PlaybookLink[] {
  const links = new Map<string, PlaybookLink>();
  for (const item of Array.isArray(content?.related) ? content.related : []) {
    const id = typeof item?.id === "string" ? item.id.trim() : "";
    if (!id || links.has(id)) continue;
    links.set(id, { id, ...(isPlaybookLinkRelation(item.relation) ? { relation: item.relation } : {}) });
  }
  return inReadingOrder([...links.values()]);
}

/** A link as it was written, and where in the call it stands. */
export interface WrittenPlaybookLink {
  id: string;
  path: string;
}

/**
 * The links a call brings in, from the content or the patch it sends. Those the entry already had are left out:
 * what they led to may be gone since, and that is no reason to refuse the next edit.
 */
export function newPlaybookLinks(
  written: { content?: unknown; patch?: PlaybookEvolutionPatch },
  had: Pick<PlaybookContent, "related"> | null | undefined,
): WrittenPlaybookLink[] {
  const already = new Set(playbookLinks(had).map((link) => link.id));
  const content = written.content as { related?: unknown } | null | undefined;
  const lists: Array<[path: string, links: unknown]> = [
    ["content.related", content?.related],
    ["patch.set_related", written.patch?.set_related],
    ["patch.append_related", written.patch?.append_related],
  ];
  return lists.flatMap(([path, links]) =>
    (Array.isArray(links) ? links : []).flatMap((link: { id?: unknown } | null, at) => {
      const id = typeof link?.id === "string" ? link.id.trim() : "";
      return id && !already.has(id) ? [{ id, path: `${path}[${at}].id` }] : [];
    }),
  );
}

/** What to say about links that lead to no playbook the user has or can look up. */
export function unknownLinkIssues(links: readonly WrittenPlaybookLink[]): PlaybookValidationIssue[] {
  return links.map(({ id, path }) => ({
    severity: "error",
    code: "UNKNOWN_LINK",
    path,
    message: `There is no playbook "${id}" to link to. Copy its id again from get_my_playbooks or search_playbooks, or leave the link out.`,
  }));
}

/** `titles` holds the playbooks a reader can open; links to any other are left out. */
export function playbookSeeAlso(links: readonly PlaybookLink[], titles: ReadonlyMap<string, string>): PlaybookSeeAlso[] {
  return links
    .flatMap((link) => (titles.has(link.id) ? [{ ...link, title: shorten(titles.get(link.id)!, TITLE_CHARS) }] : []))
    .slice(0, NAMED);
}

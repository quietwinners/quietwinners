// The playbooks one links to: what each is to it, in the order to read them, and by title next to a listed one.
import { shorten } from "../text.js";
import type { PlaybookContent, PlaybookLinkRelation } from "./types.js";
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

/** What has to come before a playbook, other ways to do its job, what comes after it, then the rest as they were added. */
const READING_ORDER: readonly PlaybookLinkRelation[] = ["prerequisite", "alternative", "next_step"];

export function inReadingOrder<T extends { relation?: unknown }>(links: readonly T[]): T[] {
  const place = (link: T) => {
    const at = (READING_ORDER as readonly unknown[]).indexOf(link?.relation);
    return at < 0 ? READING_ORDER.length : at;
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

/** `titles` holds the playbooks a reader can open; links to any other are left out. */
export function playbookSeeAlso(links: readonly PlaybookLink[], titles: ReadonlyMap<string, string>): PlaybookSeeAlso[] {
  return links
    .flatMap((link) => (titles.has(link.id) ? [{ ...link, title: shorten(titles.get(link.id)!, TITLE_CHARS) }] : []))
    .slice(0, NAMED);
}

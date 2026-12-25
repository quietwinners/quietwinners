// The playbooks a listed one links to, by title: enough to see that there is another side to it.
import { shorten } from "../text.js";

export interface PlaybookSeeAlso {
  id: string;
  title: string;
}

/** A list stays short: one row names no more than this. */
const NAMED = 3;
const TITLE_CHARS = 120;

/** `titles` holds the playbooks a reader can open; links to any other are left out. */
export function playbookSeeAlso(relatedIds: readonly string[], titles: ReadonlyMap<string, string>): PlaybookSeeAlso[] {
  return relatedIds
    .flatMap((id) => (titles.has(id) ? [{ id, title: shorten(titles.get(id)!, TITLE_CHARS) }] : []))
    .slice(0, NAMED);
}

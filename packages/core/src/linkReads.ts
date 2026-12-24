// Links that were read for a site: threads and videos with their comments, and what an account posted.
// Every read of a link is paid for, and several cards of a teardown want the same ones. So whoever
// starts a card or lists posts is told what has been read, and the number that brings it back for free.
import { isFresh } from "./freshness.js";
import { isReadAlong, postKeyOf, type PostRecord, type ReadNote } from "./posts.js";

/** One read of a link, as the server that stores it tells it. */
export interface LinkRead {
  url: string;
  /** The first half of the numbers its texts carry, 24 for s24-1 and s24-2; null when it brought none, or is still being read. */
  lookup: number | null;
  /** Posts it brought: one for a thread or a video, many for an account. */
  posts: number;
  /** Comments that came with them. */
  comments: number;
  /** Whether it is still being read. */
  pending: boolean;
  /** The day it was read. */
  readOn: string;
}

/** How long a read of a link stands in for reading it again. Threads and accounts go on after that. */
export const LINK_READ_DAYS = 7;

const lookupOf = (record: PostRecord | undefined): number | null => {
  const match = /^s([1-9]\d*)-/.exec(String(record?.ref ?? ""));
  return match ? Number(match[1]) : null;
};

/** What a finished lookup of `url` brought. */
export function linkRead(url: string, records: readonly PostRecord[], readOn: string): LinkRead {
  const posts = records.filter((record) => !record.on).length;
  const comments = records.filter((record) => record.on && record.kind !== "transcript").length;
  return { url, lookup: lookupOf(records[0]), posts, comments, pending: false, readOn };
}

/** The accounts whose posts the server collected by itself, from the answer of `social.company_posts` and its records. */
export function collectedAccounts(value: unknown, records: readonly PostRecord[], readOn: string): LinkRead[] {
  return (Array.isArray(value) ? value : []).flatMap((account: { url?: unknown; posts?: unknown } | null) =>
    typeof account?.url === "string"
      ? [{ url: account.url, lookup: lookupOf(records[0]), posts: Number(account.posts) || 0, comments: 0, pending: false, readOn }]
      : [],
  );
}

/** What makes two links lead to the same thread, video or account. */
function linkKey(url: string): string {
  const post = postKeyOf(url);
  if (post) return `${post.site}:${post.thread}`;
  try {
    const { hostname, pathname } = new URL(url.trim());
    return `${hostname.replace(/^(?:www|m|mobile)\./, "")}${pathname.replace(/\/+$/, "")}`.toLowerCase();
  } catch {
    return url.trim();
  }
}

/** The reads that still count, one per link: the finished one that brought most. */
export function readLinks(reads: readonly LinkRead[], now: Date): LinkRead[] {
  const best = new Map<string, LinkRead>();
  const worth = (read: LinkRead) => (read.pending ? -1 : read.posts + read.comments);
  for (const read of reads) {
    if (!isFresh(read.readOn, LINK_READ_DAYS, now)) continue;
    const key = linkKey(read.url);
    const held = best.get(key);
    if (!held || worth(read) >= worth(held)) best.set(key, read);
  }
  return [...best.values()].sort((a, b) => (a.lookup ?? Infinity) - (b.lookup ?? Infinity));
}

/** The link as short as it still opens: what follows the number of a thread only repeats its title. */
const shortLink = (url: string): string => url.replace(/(\/comments\/[a-z0-9]+)\/.*$/i, "$1").replace(/\/+$/, "");

const counted = (n: number, one: string): string => `${n} ${n === 1 ? one : `${one}s`}`;

/** What one read brought, in a few words. */
function brought({ url, posts, comments }: LinkRead): string {
  if (!postKeyOf(url)) return posts ? counted(posts, "post") : "nothing found";
  if (!posts && !comments) return "nothing found";
  return comments ? `with ${counted(comments, "comment")}` : "without comments";
}

/**
 * One line per link: the number that brings back all it gave, the link and what that was. A link that
 * another card is reading at this moment is listed too, without a number yet.
 */
export function alreadyReadLines(links: readonly LinkRead[], now: Date): string[] {
  const today = now.toISOString().slice(0, 10);
  return links.map((link) => {
    const where = link.pending ? "being read now" : link.lookup === null ? "read" : `s${link.lookup}`;
    const older = link.readOn === today ? "" : `, on ${link.readOn}`;
    return `${where}: ${shortLink(link.url)}${link.pending ? "" : `, ${brought(link)}${older}`}`;
  });
}

/** Notes on the posts of a list whose thread was read by its link, with what came with it. */
export function readNotes(links: readonly LinkRead[]): ReadNote {
  const byKey = new Map(links.filter((link) => postKeyOf(link.url)).map((link) => [linkKey(link.url), link]));
  return (record) => {
    const url = String(record.url ?? "");
    const link = isReadAlong(record) || !postKeyOf(url) ? undefined : byKey.get(linkKey(url));
    // The post as that read brought it shows its comments beside it
    if (!link || (link.lookup !== null && link.lookup === lookupOf(record))) return null;
    return link.pending ? "being read by another card now" : `already read ${brought(link)}`;
  };
}

/** Tells whoever asks about an account itself that its posts were read, and by which number; null when they were not. */
export function postsOfAccount(links: readonly LinkRead[], url: string): string | null {
  const link = links.find((read) => !postKeyOf(read.url) && linkKey(read.url) === linkKey(url));
  if (!link) return null;
  if (link.pending) return "What this account posted is being read by another card now.";
  return link.lookup === null
    ? null
    : `What this account posted was read already (${brought(link)}): \`refs\` ["s${link.lookup}"] lists it, free.`;
}

/** The links that lead to none of `records`, for a list whose own lines tell of the others. */
export function linksBeside(links: readonly LinkRead[], records: readonly PostRecord[]): LinkRead[] {
  const listed = new Set(records.filter((record) => !isReadAlong(record)).map((record) => linkKey(String(record.url ?? ""))));
  return links.filter((link) => !listed.has(linkKey(link.url)));
}

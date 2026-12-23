// Hacker News posts and comments, from the free search anyone can use. Fetching is left to the caller.
import { decodeEntities } from "./htmlText.js";
import type { PostRecord } from "./posts.js";

/** Posts and comments one search returns. */
export const HACKER_NEWS_LIMIT = 25;
/** The most one search can return, to find the oldest: results come by relevance, never by age. */
export const HACKER_NEWS_MAX = 1000;

const pageOf = (id: unknown): string => `https://news.ycombinator.com/item?id=${String(id)}`;

/**
 * The search for posts and comments with these exact words, from `since` (YYYY-MM-DD) on. Typo
 * tolerance is off: with it, a search for one name brings in others that look like it.
 */
export function hackerNewsSearchUrl(
  query: string,
  options: { since?: string; limit?: number } = {},
): string {
  const from = Date.parse(`${options.since ?? ""}T00:00:00Z`);
  const params = new URLSearchParams({
    query,
    tags: "(story,comment)",
    typoTolerance: "false",
    hitsPerPage: String(options.limit ?? HACKER_NEWS_LIMIT),
    ...(Number.isFinite(from) ? { numericFilters: `created_at_i>=${from / 1000}` } : {}),
  });
  return `https://hn.algolia.com/api/v1/search?${params}`;
}

/** The text of a post or comment: a bit of HTML with a paragraph per <p>. */
function plainText(html: unknown): string {
  if (typeof html !== "string") return "";
  return decodeEntities(html.replace(/<p>/gi, "\n\n").replace(/<[^>]*>/g, "")).trim();
}

/** The day it was posted, YYYY-MM-DD. */
function dayOf(hit: Record<string, unknown>): string {
  if (typeof hit.created_at === "string") return hit.created_at.slice(0, 10);
  const seconds = Number(hit.created_at_i);
  return seconds > 0 ? new Date(seconds * 1000).toISOString().slice(0, 10) : "";
}

const count = (value: unknown): number | null => (typeof value === "number" ? value : null);

/** Reads a reply of the search; null when it is not one. Deleted entries are left out. */
export function parseHackerNews(reply: unknown): PostRecord[] | null {
  const hits = (reply as { hits?: unknown } | null)?.hits;
  if (!Array.isArray(hits)) return null;
  return hits.flatMap((hit: Record<string, unknown> | null): PostRecord[] => {
    if (!hit?.objectID) return [];
    const isComment = typeof hit.comment_text === "string";
    const title = plainText(hit.title ?? hit.story_title);
    const body = plainText(isComment ? hit.comment_text : hit.story_text);
    // A comment is quoted by its own words; the title belongs to the post it is on
    const text = isComment ? body : [title, body].filter(Boolean).join("\n\n");
    if (!text || /^\[(?:dead|flagged|deleted)\]$/i.test(text)) return [];
    const common = {
      platform: "hacker_news",
      url: pageOf(hit.objectID),
      date: dayOf(hit),
      text,
      author: typeof hit.author === "string" ? hit.author : "",
    };
    if (isComment) {
      return [{ kind: "comment", ...common, on: { url: pageOf(hit.story_id ?? hit.objectID), title } }];
    }
    const link = typeof hit.url === "string" && /^https?:\/\//.test(hit.url) ? hit.url : "";
    return [
      {
        kind: "post",
        ...common,
        title,
        points: count(hit.points),
        comments: count(hit.num_comments),
        ...(link ? { link } : {}),
      },
    ];
  });
}

// Posts and comments that `social.mentions` returns: the short number each one carries, where a
// quote from one is found, and the evidence a cited one becomes. Records stay with the query that
// returned them; only the ones a finding cites are stored as evidence.
import { findQuote } from "./quote/match.js";

/** The data question whose records are posts. */
export const POSTS_QUESTION = "social.mentions";

/** Characters of a post kept with its query. */
export const POST_TEXT_MAX_CHARS = 10_000;

/** Characters of a post shown in a reply, and quoted when a whole post is cited. */
export const POST_PREVIEW_CHARS = 300;

const POST_REF_RE = /^s([1-9]\d*)-([1-9]\d*)$/;

export type PostRecord = Readonly<Record<string, unknown>>;

const text = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

/** Whether an evidence reference is the short number of a post, such as s3-7. */
export function isPostRef(ref: string): boolean {
  return POST_REF_RE.test(ref);
}

/**
 * Numbers the records of one query: s3-7 is the seventh record of the third query about this site.
 * Pages and repeated queries hand out the same numbers, because they are stored with the records.
 */
export function numberPosts(records: readonly unknown[], queryNo: number): PostRecord[] {
  return records.flatMap((record, index) => {
    if (!record || typeof record !== "object" || Array.isArray(record)) return [];
    const { ref: _ref, ...fields } = record as Record<string, unknown>;
    const body = text(fields.text);
    return [
      {
        ref: `s${queryNo}-${index + 1}`,
        ...fields,
        ...(body ? { text: body.slice(0, POST_TEXT_MAX_CHARS) } : {}),
      },
    ];
  });
}

/** The highest query number among numbered records, 0 when there is none. */
export function lastPostQueryNo(records: Iterable<PostRecord>): number {
  let last = 0;
  for (const record of records) {
    const match = POST_REF_RE.exec(text(record.ref));
    if (match) last = Math.max(last, Number(match[1]));
  }
  return last;
}

/** A record as a reply shows it, with a long text cut to a preview. */
export function previewPost(record: PostRecord): PostRecord {
  const body = text(record.text);
  if (body.length <= POST_PREVIEW_CHARS) return record;
  return { ...record, text: `${body.slice(0, POST_PREVIEW_CHARS - 1)}…` };
}

/** Where a post link leads: the thread, and the post or comment in it. */
export interface PostKey {
  site: "reddit" | "x" | "hacker_news";
  thread: string;
  item: string;
}

/** Reads a link to a post or comment, however the address is spelled; null for any other page. */
export function postKeyOf(url: string): PostKey | null {
  let parsed: URL;
  try {
    parsed = new URL(url.trim());
  } catch {
    return null;
  }
  const host = parsed.hostname.toLowerCase();
  const parts = parsed.pathname.split("/").filter(Boolean);
  if (host === "redd.it") {
    return parts[0] ? { site: "reddit", thread: parts[0], item: parts[0] } : null;
  }
  if (host === "reddit.com" || host.endsWith(".reddit.com")) {
    const at = parts.findIndex((part) => part === "comments" || part === "gallery");
    const thread = at < 0 ? undefined : parts[at + 1];
    if (!thread) return null;
    // /comments/<post>/<slug>/<comment>
    return { site: "reddit", thread, item: parts[at + 3] ?? thread };
  }
  if (/^(?:www\.|mobile\.)?(?:x|twitter)\.com$/.test(host)) {
    const id = parts[parts.indexOf("status") + 1];
    return parts.includes("status") && id && /^\d+$/.test(id)
      ? { site: "x", thread: id, item: id }
      : null;
  }
  if (host === "news.ycombinator.com") {
    const id = parsed.searchParams.get("id");
    return id && /^\d+$/.test(id) ? { site: "hacker_news", thread: id, item: id } : null;
  }
  return null;
}

/**
 * Whether a link leads to a post or comment on Reddit, which answers servers with a sign-in check
 * instead of the page. Such a thread is read with a query for its link.
 */
export function isRedditPost(url: string): boolean {
  return postKeyOf(url)?.site === "reddit";
}

/** Whether a record holds what a web search showed of a page: the words may be cut or joined from several places. */
export function isSearchExcerpt(record: PostRecord): boolean {
  return record.search_excerpt === true;
}

/**
 * The record that has `quote` word for word, among those on the page `url` leads to. A thread's
 * page shows the post and its comments, so any of them counts; the one the link names goes first.
 */
export function findPostQuote(
  records: readonly PostRecord[],
  url: string,
  quote: string,
): { record: PostRecord; quote: string } | null {
  const wanted = postKeyOf(url);
  if (!wanted) return null;
  const onPage = records.flatMap((record) => {
    const key = postKeyOf(text(record.url));
    return key && key.site === wanted.site && key.thread === wanted.thread ? [{ record, key }] : [];
  });
  onPage.sort((a, b) => Number(b.key.item === wanted.item) - Number(a.key.item === wanted.item));
  for (const { record } of onPage) {
    const found = findQuote(text(record.text), quote);
    if (found) return { record, quote: found.text };
  }
  return null;
}

const SITE_NAMES: Readonly<Record<string, string>> = {
  reddit: "reddit.com",
  x: "x.com",
  hacker_news: "news.ycombinator.com",
};

/** What a whole post is quoted as: its text, or as many whole words of it as the preview holds. */
export function postExcerpt(record: PostRecord): string {
  const whole = text(record.text) || text(record.title);
  // A text that came already cut ends in an ellipsis the post does not have
  const body = whole.endsWith("…") ? whole.slice(0, -1).trimEnd() : whole;
  if (body.length <= POST_PREVIEW_CHARS) return body;
  const cut = body.slice(0, POST_PREVIEW_CHARS);
  const lastBreak = Math.max(cut.lastIndexOf(" "), cut.lastIndexOf("\n"));
  return (lastBreak > 0 ? cut.slice(0, lastBreak) : cut).trimEnd();
}

/** The evidence line a cited record becomes: `quote` as found in it, or an excerpt of the post. */
export function postEvidenceLine(
  record: PostRecord,
  options: { observedOn: string; quote?: string },
): Record<string, unknown> {
  const optional = (key: string, value: string) => (value ? { [key]: value } : {});
  return {
    kind: "quote",
    quote: options.quote ?? postExcerpt(record),
    verbatim: !isSearchExcerpt(record),
    ...optional("quote_lang", text(record.lang)),
    ...optional("title", text(record.title)),
    ...optional("author", text(record.author)),
    source_name: SITE_NAMES[text(record.platform)] ?? (text(record.platform) || "web"),
    url: text(record.url),
    visibility: "public",
    ...optional("published_at", text(record.date)),
    observed_at: options.observedOn,
  };
}

/** The posts as the answer to `social.mentions`: address, day and an excerpt of each. */
export function postAnswer(records: readonly PostRecord[], limit = 50): Record<string, unknown>[] {
  const optional = (key: string, value: string) => (value ? { [key]: value } : {});
  return records.slice(0, limit).map((record) => ({
    ...optional("platform", text(record.platform)),
    ...optional("url", text(record.url)),
    ...optional("date", text(record.date)),
    ...optional("text", postExcerpt(record)),
  }));
}

/**
 * The value of a finding as site research lists it. A search of posts gives only how many it found:
 * the posts are long, the ones a conclusion cites are evidence, and repeating the search reads the
 * rest again at no cost.
 */
export function listedValue(question: string, value: unknown): unknown {
  return question === POSTS_QUESTION && Array.isArray(value) ? { posts: value.length } : (value ?? null);
}

// What people wrote or said, as data sources return it: posts and comments, video transcripts and
// reviews. The short number each one carries, how a reply shows it, and the evidence a cited one
// becomes. Records stay with the query that returned them; only the ones a finding cites are stored
// as evidence.
import { APP_REVIEWS_QUESTION } from "./appReviews.js";
import { closestPassage, passageOf, quotablePage } from "./quote/index.js";
import { clip, shorten, storable } from "./text.js";

/** The data question that searches communities for posts. */
export const POSTS_QUESTION = "social.mentions";

/** The data question that holds the posts about the site itself, searched once a plan is confirmed. */
export const SITE_MENTIONS_QUESTION = "social.site_mentions";

/** The data question for the site's own accounts, and the one that holds what they posted. */
export const COMPANY_ACCOUNTS_QUESTION = "social.company_accounts";
export const COMPANY_POSTS_QUESTION = "social.company_posts";

/** Posts the server collects by itself once a plan is confirmed: an agent reads them and sends no items. */
const COLLECTED_POSTS: ReadonlySet<string> = new Set([SITE_MENTIONS_QUESTION, COMPANY_POSTS_QUESTION]);
export const isCollectedPosts = (question: string): boolean => COLLECTED_POSTS.has(question);

/**
 * Data questions whose records are texts people wrote. Each record of theirs has a short number, comes
 * back whole, can be read again by its number and is cited by it. A record holds `kind`, `platform`,
 * `url`, `date`, `text`, `author`, the platform's own counts and, when it belongs under another record
 * (a comment, a transcript), `on` with the address of that one.
 */
const TEXT_QUESTIONS: ReadonlySet<string> = new Set([
  POSTS_QUESTION,
  SITE_MENTIONS_QUESTION,
  COMPANY_POSTS_QUESTION,
  APP_REVIEWS_QUESTION,
  "reviews_data.ratings",
]);

export const textQuestions = (): string[] => [...TEXT_QUESTIONS];
export const hasTextRecords = (question: string): boolean => TEXT_QUESTIONS.has(question);

/** Characters of a post kept with its query. */
export const POST_TEXT_MAX_CHARS = 10_000;

/**
 * Characters shown of a long post that is cited without saying which words of it count. The evidence keeps
 * all of it. Comments and reviews are shown whole.
 */
export const POST_QUOTE_CHARS = 1_000;

/** Characters of each post in the answer to a search, whose posts are kept in full beside it. */
const POST_ANSWER_CHARS = 300;

/** Characters of posts one reply carries. A page size: the rest is on the next page or read by ref. */
export const POSTS_PAGE_CHARS = 30_000;
const POSTS_PAGE_ENTRIES = 100;

const POST_REF_RE = /^s([1-9]\d*)-([1-9]\d*)$/;
/** The number of a whole query, such as s3 for the posts s3-1, s3-2 and so on. */
const QUERY_REF_RE = /^s[1-9]\d*$/;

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
    const body = storable(text(fields.text));
    return [
      {
        ref: `s${queryNo}-${index + 1}`,
        ...fields,
        ...(body ? { text: shorten(body, POST_TEXT_MAX_CHARS) } : {}),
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

// ---- How a reply shows them ----

/** What `matched_by` says of a post found by a search for the site when nothing in it ties it to the site. */
export const MATCHED_BY_NOTHING = "nothing";

/** Whether a record is shown under another one: a comment under its post, a transcript under its video. */
const isComment = (record: PostRecord) => !!record.on;
/** A comment that came with its post rather than as a result of its own. */
export const isReadAlong = (record: PostRecord): boolean => isComment(record) && record.platform !== "hacker_news";
const isTranscript = (record: PostRecord) => record.kind === "transcript";
/** Reviews are short and many: read in order, without an index or the address they share. */
const isReview = (record: PostRecord) => record.kind === "review";
const threadOf = (url: string) => {
  const key = postKeyOf(url);
  return key ? `${key.site}:${key.thread}` : url;
};
const threadOfRecord = (record: PostRecord) =>
  threadOf(isComment(record) ? text((record.on as { url?: unknown }).url) : text(record.url));

/** The thread a post or comment is shown in: its post, and how many of its comments were read. */
interface Thread {
  post: PostRecord | null;
  read: number;
  tied: boolean;
}

/**
 * Whether a thread is one to read about the site: its post or a comment on it says what ties it to the
 * site. Only posts found by searching for the site carry such a label, so all others pass.
 */
const isTied = (post: PostRecord, comments: readonly PostRecord[] = []): boolean => {
  const labels = [post, ...comments].map((record) => text(record.matched_by));
  return !labels[0] || labels.some((label) => label && label !== MATCHED_BY_NOTHING);
};

/** What a list says of a post whose thread was read by its link before, such as "already read with 17 comments". */
export type ReadNote = (record: PostRecord) => string | null;

/** One post or comment, short number first so a saved reply can be searched by it. */
function shownPost(record: PostRecord, thread: Thread, readBefore: string | null): PostRecord {
  const { ref, kind, on, title, text: body, platform, url, comments, ...rest } = record;
  const facts = {
    ...(kind && kind !== "post" && kind !== "comment" ? { kind } : {}),
    ...Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== null && v !== "")),
  };
  if (isTranscript(record)) {
    // Who speaks, and when it was posted, is on the video
    return { ref, ...(thread.post ? { transcript_of: thread.post.ref } : { url }), at: record.at, text: body };
  }
  if (isComment(record)) {
    const under = text((on as { title?: unknown }).title);
    const where = thread.post ? { reply_to: thread.post.ref } : { platform, url, ...(under ? { on: under } : {}) };
    return { ref, ...where, ...facts, text: body };
  }
  if (isReview(record)) {
    const { kind: _kind, helpful, ...known } = facts as Record<string, unknown>;
    const app = postKeyOf(text(url));
    // Which app, for reviews of several apps read together
    const of = app && app.site !== "trustpilot" ? { app: app.thread } : {};
    return { ref, platform, ...of, ...known, ...(helpful ? { helpful } : {}), text: body };
  }
  const unread = typeof comments === "number" ? Math.max(0, comments - thread.read) : 0;
  return {
    ref,
    platform,
    ...facts,
    url,
    ...(typeof comments === "number" ? { comments } : {}),
    // Reading the link once more would bring the same comments, not the ones left out
    ...(readBefore ? { thread: readBefore } : unread ? { comments_unread: unread } : {}),
    // The text of a post starts with its title.
    ...(text(title) && !text(body).startsWith(text(title)) ? { title } : {}),
    text: body,
  };
}

const HEAT: ReadonlyArray<[string, string]> = [
  ["rating", "stars"],
  ["score", "points"],
  ["points", "points"],
  ["likes", "likes"],
  ["views", "views"],
  ["shares", "shares"],
  ["comments", "comments"],
];
const INDEX_TITLE_CHARS = 90;

/** One line about a post: where it is, what it is about, how it was received, when, how long. */
function indexLine(record: PostRecord, read: number, readBefore: string | null): string {
  const title = (text(record.title) || text(record.text)).replace(/\s+/g, " ");
  const heat = HEAT.flatMap(([key, unit]) => (typeof record[key] === "number" ? [`${record[key]} ${unit}`] : []));
  return [
    text(record.ref),
    [text(record.platform), text(record.community)].filter(Boolean).join(" "),
    shorten(title, INDEX_TITLE_CHARS),
    [...heat, ...(read ? [`${read} read`] : [])].join(", "),
    // A platform that only says "3 weeks ago" gives a rougher date than its own words
    text(record.posted) || text(record.date),
    `${text(record.text).length} characters`,
    text(record.matched_by) ? `matched by ${text(record.matched_by)}` : "",
    readBefore ?? "",
  ]
    .filter(Boolean)
    .join(" | ");
}

/** Posts in the order they came, each followed by the comments read with it. */
function threaded(records: readonly PostRecord[]): Array<{ record: PostRecord; thread: Thread }> {
  const posts = new Map<string, PostRecord>();
  for (const r of records) {
    const key = threadOfRecord(r);
    if (!isComment(r) && !posts.has(key)) posts.set(key, r);
  }
  const comments = new Map<string, PostRecord[]>();
  for (const r of records) {
    const key = threadOfRecord(r);
    if (isComment(r) && posts.has(key)) comments.set(key, [...(comments.get(key) ?? []), r]);
  }
  return records.flatMap((record): Array<{ record: PostRecord; thread: Thread }> => {
    const key = threadOfRecord(record);
    const post = posts.get(key) ?? null;
    if (isComment(record)) return post ? [] : [{ record, thread: { post: null, read: 0, tied: isTied(record) } }];
    if (record !== post) return [{ record, thread: { post: record, read: 0, tied: isTied(record) } }];
    const replies = comments.get(key) ?? [];
    const thread = {
      post,
      read: replies.filter((reply) => !isTranscript(reply)).length,
      tied: isTied(record, replies),
    };
    return [record, ...replies].map((r) => ({ record: r, thread }));
  });
}

export interface PostPage {
  /** One line per post of the whole query; on the first page only, and never for reviews. */
  index?: string[];
  records: PostRecord[];
  total: number;
  /** Where the next page starts, or null on the last one. */
  next: number | null;
  /** Posts whose text is not on this page or an earlier one. Reviews are read in order instead. */
  notShown: string[];
  /** Posts nothing ties to the site that this page leaves to the next one. */
  untied?: number;
}

/** Whether a post has a line of its own in an index: comments go with their post, reviews have no index. */
const isListed = ({ record, thread }: { record: PostRecord; thread: Thread }): boolean =>
  !isReview(record) && !(isComment(record) && thread.post);

/**
 * One page of posts in full: best first as the source ranked them, comments under their post, cut by
 * number and by characters but never inside a post.
 */
export function postPage(
  records: readonly PostRecord[],
  options: { from?: number; limit?: number; index?: boolean; maxChars?: number; readBefore?: ReadNote } = {},
): PostPage {
  const from = options.from ?? 0;
  const limit = options.limit ?? POSTS_PAGE_ENTRIES;
  const readBefore = options.readBefore ?? (() => null);
  const list = threaded(records);
  const shown: PostRecord[] = [];
  let left = options.maxChars ?? POSTS_PAGE_CHARS;
  for (const { record, thread } of list.slice(from, from + limit)) {
    const entry = shownPost(record, thread, readBefore(record));
    const size = JSON.stringify(entry).length;
    // A full page always moves on by one; a smaller share may leave its posts to the index
    if (size > left && (shown.length || (options.index && options.maxChars !== undefined))) break;
    shown.push(entry);
    left -= size;
  }
  const end = from + shown.length;
  const rest = list.slice(end);
  const index = options.index && from === 0 && (list.length > 1 || !shown.length) ? list.filter(isListed) : [];
  return {
    ...(index.length
      ? { index: index.map(({ record, thread }) => indexLine(record, thread.read, readBefore(record))) }
      : {}),
    records: shown,
    total: list.length,
    next: rest.length ? end : null,
    notShown: rest.filter(isListed).map(({ record }) => text(record.ref)),
  };
}

/** Posts that fit in this many characters together come whole; more of them come as their index. */
const POSTS_WHOLE_CHARS = 6_000;

/**
 * A page of everything a question has fetched. Many posts come as their index alone: whoever asks needs
 * a few of them, and the texts of all would stay in the context to the end. `from` then counts lines of
 * the index. Posts that nothing ties to the site come last, and the first page, which is asked for
 * without `from`, ends before them. Reviews have no index and are read in order.
 */
export function listPosts(
  records: readonly PostRecord[],
  options: { from?: number; limit?: number; readBefore?: ReadNote } = {},
): PostPage {
  const entries = threaded(records);
  const tied = entries.filter(({ thread }) => thread.tied);
  const posts = [...tied, ...entries.filter(({ thread }) => !thread.tied)].filter(isListed);
  // With nothing to pick from, the texts are read in order
  if (posts.length < 2) return postPage(records, { ...options, index: true });

  const own = tied.filter(isListed).length;
  const upTo = (end: number) => ({
    total: entries.length,
    next: end < posts.length ? end : null,
    ...(end === own && end < posts.length ? { untied: posts.length - own } : {}),
  });
  if (options.from === undefined) {
    const whole = (list: readonly PostRecord[], end: number): PostPage | null => {
      const page = postPage(list, { limit: options.limit, index: true, readBefore: options.readBefore });
      const isShort = end < 2 || JSON.stringify(page.records).length <= POSTS_WHOLE_CHARS;
      return page.next === null && isShort ? { ...page, ...upTo(end) } : null;
    };
    const page = whole(records, posts.length) ?? whole(tied.map(({ record }) => record), own);
    if (page) return page;
  }
  const from = options.from ?? 0;
  const index: string[] = [];
  let left = POSTS_PAGE_CHARS;
  for (const { record, thread } of posts.slice(from, from < own ? own : posts.length)) {
    const line = indexLine(record, thread.read, options.readBefore?.(record) ?? null);
    if (line.length > left) break;
    index.push(line);
    left -= line.length;
  }
  return { index, records: [], notShown: [], ...upTo(from + index.length) };
}

/**
 * What makes a text the same one when it is read again: the address of the post or comment itself,
 * and where several texts share an address, the words too.
 */
export function postTextKey(record: PostRecord): string {
  const page = postKeyOf(text(record.url));
  const on = isComment(record) ? postKeyOf(text((record.on as { url?: unknown }).url)) : null;
  // A comment without an address of its own carries the address of its thread, and reviews of one app
  // or company can all carry the address of its page
  if (page && page.item !== on?.item && !isReview(record)) return `${page.site}:${page.thread}:${page.item}`;
  const words = text(record.text);
  return words ? [text(record.url), text(record.author), words].join("\n") : text(record.ref);
}

/**
 * Texts another server numbered, with the numbers this one gave the same texts in `own` (oldest first)
 * instead. One that was not saved here goes without: the number it came with leads to another text
 * here, or to none.
 */
export function withOwnNumbers(records: readonly unknown[], own: readonly PostRecord[]): PostRecord[] {
  const numbers = new Map<string, unknown>();
  for (const record of own) {
    const key = postTextKey(record);
    if (!isSearchExcerpt(record) && !numbers.has(key)) numbers.set(key, record.ref);
  }
  // Numbered here only so that each text is cleaned the way a saved one is
  return numberPosts(records, 1).map(({ ref: _ref, ...fields }) => {
    const ref = numbers.get(postTextKey(fields));
    return ref === undefined ? fields : { ref, ...fields };
  });
}

/** Whether `a` is the copy of a text to show rather than `b`: the one asked for, else the one that says more. */
function betterCopy(a: PostRecord, b: PostRecord, asked: ReadonlySet<string>): boolean {
  const wanted = (record: PostRecord) => asked.has(text(record.ref));
  if (wanted(a) !== wanted(b)) return wanted(a);
  if (isSearchExcerpt(a) !== isSearchExcerpt(b)) return isSearchExcerpt(b);
  return text(a.text).length > text(b.text).length;
}

/** Whether a number stands for everything one query brought, such as s3. */
export const isQueryRef = (ref: string): boolean => QUERY_REF_RE.test(ref);

/**
 * The posts with these short numbers, or all of them, each with every comment read on it so far,
 * whichever query read them. The number of a whole query stands for all its posts. `unknown` lists
 * numbers no query of this site gave out.
 */
export function postsByRef(
  records: readonly PostRecord[],
  refs: readonly string[] | null,
): { records: PostRecord[]; unknown: string[] } {
  const byRef = new Map(records.map((r) => [text(r.ref), r]));
  const wanted = refs?.flatMap((ref) => {
    const own = isQueryRef(ref) ? [...byRef.keys()].filter((known) => known.startsWith(`${ref}-`)) : [];
    return own.length ? own : [ref];
  });
  const asked = new Set(wanted ?? []);
  const copies = new Map<string, PostRecord>();
  for (const record of records) {
    const key = postTextKey(record);
    const held = copies.get(key);
    if (!held || betterCopy(record, held, asked)) copies.set(key, record);
  }
  const out: PostRecord[] = [];
  const seen = new Set<string>();
  const add = (record: PostRecord) => {
    const key = postTextKey(record);
    if (seen.has(key)) return;
    seen.add(key);
    out.push(copies.get(key)!);
  };
  const unknown: string[] = [];
  for (const ref of wanted ?? byRef.keys()) {
    const record = byRef.get(ref);
    if (!record) {
      unknown.push(ref);
      continue;
    }
    add(record);
    if (isComment(record) || isReview(record)) continue;
    const thread = threadOfRecord(record);
    for (const reply of records) if (isComment(reply) && threadOfRecord(reply) === thread) add(reply);
  }
  return { records: out, unknown };
}

const PLATFORM_NAMES: Readonly<Record<string, string>> = {
  reddit: "Reddit",
  x: "X",
  youtube: "YouTube",
  tiktok: "TikTok",
  hacker_news: "Hacker News",
};

const orList = (names: readonly string[]): string =>
  names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} or ${names.at(-1)}`;

/** What one search of `social.mentions` did not look at, so an empty or thin result is not read as proof. */
export function mentionsNotCovered(item: Readonly<Record<string, unknown>>, total: number): string | null {
  if (typeof item.query !== "string") return null;
  const platform = text(item.platform);
  const others = Object.keys(PLATFORM_NAMES).flatMap((p) => (p === platform ? [] : [PLATFORM_NAMES[p]!]));
  return [
    platform ? `Only ${PLATFORM_NAMES[platform] ?? platform} was searched, not ${orList(others)}` : "Not every platform was searched",
    item.since ? `from ${text(item.since)} on` : "for about the past year",
    total ? "and posts further down the results were not read" : "with these exact words",
  ].join(", ").concat(".");
}

/** What makes two addresses the same post, comment or review. */
const addressKey = (url: string): string => {
  const key = postKeyOf(url);
  return key ? `${key.site}:${key.thread}:${key.item}` : url.trim();
};

/**
 * How many of the posts a search found were here before it, in one sentence; null when all are new.
 * `known` holds the addresses of what earlier searches for the site brought.
 */
export function seenBefore(found: readonly PostRecord[], known: Iterable<string>): string | null {
  const before = new Set([...known].map(addressKey));
  const posts = found.filter((record) => !isReadAlong(record));
  const seen = posts.filter((record) => before.has(addressKey(text(record.url)))).length;
  if (!seen) return null;
  if (seen < posts.length) {
    return `${seen} of these ${posts.length} posts ${seen === 1 ? "was" : "were"} here already, from earlier searches for this site.`;
  }
  const all = seen === 1 ? "The one post found was" : `All ${seen} posts were`;
  return `${all} here already, from earlier searches for this site. Search from another angle, or stop.`;
}

/** Where a link to something people wrote leads: the thread, and the post, comment or review in it. */
export interface PostKey {
  site: "reddit" | "x" | "hacker_news" | "youtube" | "tiktok" | "app_store" | "google_play" | "trustpilot";
  /** The post or video; for reviews, the app or the review site. */
  thread: string;
  item: string;
}

/** The video a YouTube link opens, however it is spelled; null when it opens something else. */
export function youtubeVideoId(url: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url.trim());
  } catch {
    return null;
  }
  const host = parsed.hostname.toLowerCase();
  const [first = "", second = ""] = parsed.pathname.split("/").filter(Boolean);
  const id =
    host === "youtu.be"
      ? first
      : !/(?:^|\.)youtube\.com$/.test(host)
        ? ""
        : first === "watch"
          ? (parsed.searchParams.get("v") ?? "")
          : ["shorts", "live", "embed"].includes(first)
            ? second
            : "";
  // /embed/videoseries plays a whole list
  return /^[A-Za-z0-9_-]{11}$/.test(id) && id !== "videoseries" ? id : null;
}

/** Reads a link to a post, comment, video or review, however it is spelled; null for any other page. */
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
  const video = youtubeVideoId(url);
  if (video) {
    // lc names a comment, t a moment in the video
    const at = parsed.searchParams.get("t");
    return { site: "youtube", thread: video, item: parsed.searchParams.get("lc") ?? (at ? `t=${at}` : video) };
  }
  if (/(?:^|\.)tiktok\.com$/.test(host)) {
    // /@name/video/<id>, or /photo/ for a set of pictures
    const id = parts[parts.findIndex((part) => part === "video" || part === "photo") + 1];
    return parts.some((part) => part === "video" || part === "photo") && id && /^\d+$/.test(id)
      ? { site: "tiktok", thread: id, item: id }
      : null;
  }
  if (host === "apps.apple.com" || host === "itunes.apple.com") {
    const id = /\/id(\d+)/.exec(parsed.pathname)?.[1];
    return id ? { site: "app_store", thread: id, item: id } : null;
  }
  if (host === "play.google.com") {
    const id = parsed.pathname === "/store/apps/details" ? parsed.searchParams.get("id") : null;
    return id ? { site: "google_play", thread: id, item: parsed.searchParams.get("reviewId") ?? id } : null;
  }
  if (/(?:^|\.)trustpilot\.com$/.test(host)) {
    // /review/<site> lists what /reviews/<id> shows one at a time
    return /^reviews?$/.test(parts[0] ?? "") && parts[1]
      ? { site: "trustpilot", thread: "reviews", item: parts[1] }
      : null;
  }
  return null;
}

/** Whether a record holds what a web search showed of a page: the words may be cut or joined from several places. */
export function isSearchExcerpt(record: PostRecord): boolean {
  return record.search_excerpt === true;
}

const SITE_NAMES: Readonly<Record<string, string>> = {
  reddit: "reddit.com",
  x: "x.com",
  hacker_news: "news.ycombinator.com",
  youtube: "youtube.com",
  tiktok: "tiktok.com",
  instagram: "instagram.com",
  app_store: "apps.apple.com",
  google_play: "play.google.com",
  trustpilot: "trustpilot.com",
};

/** The start of a post in the post's own words, and whether the post goes on after it. */
export interface PostExcerpt {
  text: string;
  cut: boolean;
}

/** All there is of a post. One that came already cut ends in an ellipsis. */
const wholeText = (record: PostRecord): string => text(record.text) || text(record.title);

/** The text of a post, or as many whole words of it as `max` characters hold. */
export function postExcerpt(record: PostRecord, max = Infinity): PostExcerpt {
  const whole = wholeText(record);
  // A text that came already cut ends in an ellipsis the post does not have
  const cameCut = whole.endsWith("…");
  const body = cameCut ? whole.slice(0, -1).trimEnd() : whole;
  if (body.length <= max) return { text: body, cut: cameCut };
  const head = clip(body, max);
  const lastBreak = Math.max(head.lastIndexOf(" "), head.lastIndexOf("\n"));
  return { text: (lastBreak > 0 ? head.slice(0, lastBreak) : head).trimEnd(), cut: true };
}

/** The words of a post an evidence line shows, and the fields that say what it leaves out. */
interface ShownWords {
  quote: string;
  /** The post goes on before the quote. */
  quote_cut_before?: true;
  /** The post goes on after it. */
  quote_cut?: true;
  /** The quote is what a finding names of the post, and not just its beginning. */
  passage?: true;
  /** All of the post, where the quote is only a part. */
  whole_text?: string;
}

/**
 * What a text is shown as when it is cited without saying which words of it count. They can stand anywhere
 * in it, so a comment or a review is quoted whole; only a long post, or a stretch of a transcript, stops
 * early. What a web search showed of a page is a part of it, wherever it ends.
 */
function startOf(record: PostRecord): ShownWords {
  const whole = postExcerpt(record);
  const isShort = isReview(record) || (isComment(record) && !isTranscript(record));
  const { text: quote, cut } = isShort ? whole : postExcerpt(record, POST_QUOTE_CHARS);
  return {
    quote,
    ...(cut || isSearchExcerpt(record) ? { quote_cut: true } : {}),
    ...(quote.length < whole.text.length ? { whole_text: wholeText(record) } : {}),
  };
}

/** The words a finding quotes from a post, as the post has them; null when it does not have them. */
function passageShown(record: PostRecord, words: string): ShownWords | null {
  const passage = passageOf(wholeText(record), words);
  if (!passage) return null;
  if (!passage.before && !passage.after) return startOf(record);
  return {
    quote: passage.text,
    ...(passage.before ? { quote_cut_before: true } : {}),
    ...(passage.after ? { quote_cut: true } : {}),
    passage: true,
    whole_text: wholeText(record),
  };
}

/**
 * The evidence line a cited record becomes. The quote keeps to the words of the post: whoever shows it adds
 * an ellipsis where the post goes on.
 */
export function postEvidenceLine(
  record: PostRecord,
  { observedOn }: { observedOn: string },
): Record<string, unknown> {
  return evidenceLine(record, startOf(record), observedOn);
}

function evidenceLine(record: PostRecord, shown: ShownWords, observedOn: string): Record<string, unknown> {
  const optional = (key: string, value: string) => (value ? { [key]: value } : {});
  // A comment has no title of its own: its page is that of the post or video it is on
  const page = isComment(record) ? text((record.on as { title?: unknown }).title) : "";
  return {
    kind: "quote",
    ...shown,
    verbatim: !isSearchExcerpt(record),
    ...optional("quote_lang", text(record.lang)),
    ...optional("title", text(record.title) || page),
    ...optional("author", text(record.author)),
    source_name: SITE_NAMES[text(record.platform)] ?? (text(record.platform) || "web"),
    url: text(record.url),
    visibility: "public",
    ...optional("published_at", text(record.date)),
    observed_at: observedOn,
  };
}

/** A quote an agent hands in: the ref it gave it, the address it is from, and the words. */
export interface HandedQuote {
  ref: string;
  url: string;
  quote: string;
}

/** Whether a quote can be from a post that was read for the site: it goes by the number or the address of one. */
export const mayQuotePost = ({ ref, url }: Pick<HandedQuote, "ref" | "url">): boolean =>
  isPostRef(ref) || postKeyOf(url) !== null;

/**
 * The post a quote is from, among those read for the site, and the evidence line of its words there; null
 * when it is from none of them, so that it stands as it was sent. A quote that goes by the number of a post
 * has to be in that post, or in what was read along with it: `problem` says when it is not.
 */
export function quotedPostLine<P extends PostRecord>(
  given: HandedQuote,
  posts: readonly P[],
  { observedOn }: { observedOn: string },
): { post: P; line: Record<string, unknown> } | { problem: string } | null {
  const thread = threadOf(given.url);
  // What a web search showed of a page is no text to look words up in
  const read = posts.filter((post) => !isSearchExcerpt(post) && threadOfRecord(post) === thread);
  const named = read.find((post) => post.ref === given.ref);
  const address = addressKey(given.url);
  const first = (post: P) => (post === named ? 0 : addressKey(text(post.url)) === address ? 1 : 2);
  for (const post of [...read].sort((a, b) => first(a) - first(b))) {
    const shown = passageShown(post, given.quote);
    if (shown) return { post, line: evidenceLine(post, shown, observedOn) };
  }
  // A text that came cut may have the words further on
  if (!named || wholeText(named).endsWith("\u2026")) return null;
  const closest = closestPassage(quotablePage(wholeText(named)), given.quote);
  return {
    problem: `${given.ref} does not have these words. ${closest ? `It says: "${closest.text}". Copy the quote from there` : "Copy the quote from its text, which `query_data_source` gives whole by `refs`"}`,
  };
}

/** The posts as the answer to `social.mentions`: address, day and an excerpt of each. */
export function postAnswer(records: readonly PostRecord[], limit = 50): Record<string, unknown>[] {
  const optional = (key: string, value: string) => (value ? { [key]: value } : {});
  return records.slice(0, limit).map((record) => ({
    ...optional("platform", text(record.platform)),
    ...optional("url", text(record.url)),
    ...optional("date", text(record.date)),
    ...optional("text", postExcerpt(record, POST_ANSWER_CHARS).text),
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

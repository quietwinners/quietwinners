// What a page said over time, read from web archive captures: which captures to open, what each one
// shows, and what changed between them. Everything here compares text for equality; what a change
// means is for the reader. Fetching is left to the caller.

import { decodeEntities } from "./htmlText.js";

/** The data question whose answer lists these changes. */
export const PAGE_HISTORY_QUESTION = "timeline_data.page_changes";

/** Captures opened for one page. A page with more is sampled, then narrowed where samples differ. */
export const PAGE_HISTORY_MAX_OPENED = 40;
/** Captures opened first, spread over time, when a page has more than PAGE_HISTORY_MAX_OPENED. */
const FIRST_SAMPLES = 16;
/** Share of the first samples that go to the last year, where most of what matters happened. */
const RECENT_SAMPLES = 8;
const RECENT_DAYS = 365;

const TEXT_MAX_CHARS = 300;
const NAVIGATION_MAX_PATHS = 150;
/** A page showing more distinct amounts than this is a catalog or a ticker, not a price list. */
const PRICES_MAX = 20;
/** Below this much visible text a capture is a shell that scripts fill in later. */
const RENDERED_MIN_CHARS = 200;
const VISIBLE_TEXT_MAX_CHARS = 200_000;
/** An HTML page names one of its first elements within this many characters. */
const HTML_SNIFF_CHARS = 20_000;
/**
 * A field that differs between this many neighbouring captures, and this share of them, changed often
 * or rotates, such as a puzzle of the day. Captures taken a few days apart tell which: a price list
 * is the same in most of those pairs, rotating content is not.
 */
const OFTEN_MIN_CHANGES = 6;
const OFTEN_MIN_SHARE = 0.4;
/** Long enough for content that is new every day to have changed. */
const CLOSE_PAIR_MIN_MS = 20 * 3_600_000;
const CLOSE_PAIR_MAX_MS = 7 * 86_400_000;
/** Close pairs opened for a page that is sampled. */
const CLOSE_PAIRS = 4;
/** Without two close pairs to go by, only text that is new in nearly every capture rotates. */
const ALWAYS_MIN_CHANGES = 10;
const ALWAYS_MIN_SHARE = 0.9;
/** Changes listed for one page, the latest ones. Up to PRICE_CHANGES_FIRST price changes go first. */
const CHANGES_LISTED_MAX = 25;
const PRICE_CHANGES_FIRST = 15;

/** One capture in the archive's list: the 14-digit time it was taken. */
export interface PageCapture {
  timestamp: string;
}

/** What one capture shows. `null` means the capture does not say, which is not the same as none. */
export interface PageVersion {
  timestamp: string;
  title: string | null;
  heading: string | null;
  description: string | null;
  canonical: string | null;
  /** Same-site paths linked from the page's navigation and header. */
  navigation: string[] | null;
  /** Currency amounts in the visible text, in order of appearance; null when too many to compare. */
  prices: string[] | null;
  /** How many different amounts there are when they are too many to compare. */
  priceCount: number | null;
}

export type PageField =
  | "title"
  | "heading"
  | "description"
  | "canonical"
  | "navigation_added"
  | "navigation_removed"
  | "prices";

export interface PageChange {
  field: PageField;
  /** What the last capture with the old content shows; null for paths that were added. */
  before: string | null;
  /** What the first capture with the new content shows; null for paths that were removed. */
  after: string | null;
  /** The last opened capture that still had the old content. */
  from: string;
  /** The first opened capture with the new content. */
  to: string;
}

// ---- the archive's list of captures ----

/** How strictly captures are folded: every change of content, then one a day, then one a month. */
export const CAPTURE_FOLDS = ["digest", "timestamp:8", "timestamp:6"] as const;
export type CaptureFold = (typeof CAPTURE_FOLDS)[number];
/** Rows asked for at once. A list this long has a new fingerprint on every visit: fold it further. */
export const CAPTURE_LIST_LIMIT = 3_000;

export function captureListUrl(pageUrl: string, fold: CaptureFold): string {
  const params = new URLSearchParams({
    url: pageUrl.replace(/^https?:\/\//i, ""),
    output: "json",
    fl: "timestamp,digest",
    filter: "statuscode:200",
    collapse: fold,
    limit: String(CAPTURE_LIST_LIMIT),
  });
  return `https://web.archive.org/cdx/search/cdx?${params}`;
}

/** Reads a capture list; null when the reply is not one. Repeats of the same content are dropped. */
export function parseCaptureList(body: string): { captures: PageCapture[]; full: boolean } | null {
  let rows: unknown;
  try {
    rows = JSON.parse(body.trim() || "[]");
  } catch {
    return null;
  }
  if (!Array.isArray(rows)) return null;
  if (!rows.length) return { captures: [], full: false };
  const header = rows[0] as unknown[];
  const time = Array.isArray(header) ? header.indexOf("timestamp") : -1;
  const digest = Array.isArray(header) ? header.indexOf("digest") : -1;
  if (time < 0 || digest < 0) return null;
  const captures: PageCapture[] = [];
  let previous = "";
  for (const row of rows.slice(1) as unknown[][]) {
    const timestamp = String(row?.[time] ?? "");
    const content = String(row?.[digest] ?? "");
    if (!/^\d{14}$/.test(timestamp) || (content && content === previous)) continue;
    captures.push({ timestamp });
    previous = content;
  }
  captures.sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  return { captures, full: rows.length - 1 >= CAPTURE_LIST_LIMIT };
}

/** The capture as the site served it, without the archive's toolbar and rewritten links. */
export function rawCaptureUrl(pageUrl: string, timestamp: string): string {
  return `https://web.archive.org/web/${timestamp}id_/${pageUrl}`;
}

/** The capture as a reader opens it. */
export function captureUrl(pageUrl: string, timestamp: string): string {
  return `https://web.archive.org/web/${timestamp}/${pageUrl}`;
}

export function captureDay(timestamp: string): string {
  return `${timestamp.slice(0, 4)}-${timestamp.slice(4, 6)}-${timestamp.slice(6, 8)}`;
}

function captureTime(timestamp: string): number {
  const part = (from: number, to: number) => Number(timestamp.slice(from, to));
  return Date.UTC(part(0, 4), part(4, 6) - 1, part(6, 8), part(8, 10), part(10, 12), part(12, 14));
}

// ---- reading one capture ----

/** Titles that anti-bot services and hosts put on a page of their own instead of the site's. */
const INTERSTITIAL_TITLES: ReadonlySet<string> = new Set([
  "just a moment...",
  "attention required! | cloudflare",
  "please wait... | cloudflare",
  "ddos-guard",
  "vercel security checkpoint",
  "access denied",
  "403 forbidden",
  "404 not found",
  "502 bad gateway",
  "503 service temporarily unavailable",
]);

/** Elements whose content is not text a visitor sees. */
const HIDDEN_ELEMENTS: ReadonlySet<string> = new Set([
  "script",
  "style",
  "template",
  "noscript",
  "svg",
  "textarea",
  "iframe",
]);
const NAME_RE = /[a-z][a-z0-9:-]*/iy;
const ATTRIBUTE_RE = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
const TAG_MAX_CHARS = 20_000;

const squeeze = (value: string): string => decodeEntities(value).replace(/\s+/g, " ").trim();
const clip = (value: string): string =>
  value.length <= TEXT_MAX_CHARS ? value : `${value.slice(0, TEXT_MAX_CHARS - 1)}\u2026`;

function attributesOf(tag: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const [, name, double, single, bare] of tag.matchAll(ATTRIBUTE_RE)) {
    const key = name!.toLowerCase();
    if (!out.has(key)) out.set(key, decodeEntities(double ?? single ?? bare ?? ""));
  }
  return out;
}

/** Where a tag that starts at `open` ends: the `>` outside quotes, or the first one when quotes do not close. */
function tagEnd(html: string, open: number): number {
  const limit = Math.min(html.length, open + TAG_MAX_CHARS);
  let quote = "";
  let last = "";
  for (let i = open; i < limit; i += 1) {
    const ch = html[i]!;
    if (quote) {
      if (ch === quote) quote = "";
    } else if (ch === ">") {
      return i;
    } else if ((ch === '"' || ch === "'") && last === "=") {
      quote = ch;
    }
    if (ch.trim()) last = ch;
  }
  return html.indexOf(">", open);
}

/** End of the element's content: the next closing tag with this name, or the end of the page. */
function closingTag(html: string, name: string, from: number): number {
  const wanted = `</${name}`;
  for (let at = html.indexOf("</", from); at >= 0; at = html.indexOf("</", at + 2)) {
    if (html.slice(at, at + wanted.length).toLowerCase() === wanted) return at;
  }
  return html.length;
}

const bareHost = (host: string): string => host.toLowerCase().replace(/^www\./, "");

/** A same-site link as a path, or null for other sites, fragments and non-pages. */
function samePagePath(href: string, base: URL): string | null {
  const text = href.trim();
  if (!text || text.startsWith("#")) return null;
  let url: URL;
  try {
    url = new URL(text, base);
  } catch {
    return null;
  }
  if (!/^https?:$/.test(url.protocol) || bareHost(url.hostname) !== bareHost(base.hostname)) return null;
  const path = url.pathname.replace(/\/+$/, "") || "/";
  return path === "/" ? null : path;
}

/** Two spellings of one address: scheme, www, default port and a closing slash do not count. */
function sameAddress(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/:(?:80|443)(?=\/|$)/, "")
    .replace(/\/+$/, "");
}

/** Two spellings of one text: letter case, spacing and punctuation do not count. */
function sameWords(value: string): string {
  const words = value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  return words || value.trim();
}

/** Between the text of two elements: "5" and "199 \u20ac" in neighbouring cells are not 5,199. */
const EDGE = "\u001f";
/** What may stand between a number and its currency or decimals: a space, or the edge of an element. */
const GAP = `[ ${EDGE}]?`;
/**
 * A number as pages write it: groups of three digits (1,299 or 1.299 or 1\u2019299) with at most two
 * decimals, or plain digits with up to twelve, for prices by the call or the token. A decimal point has
 * its digits right behind it, so "$29. 7-day trial" is $29; "$29 .99" is one amount in two elements.
 */
const numberPattern = (separators: string) =>
  `(?:\\d{1,3}(?:[${separators}]\\d{3}){1,4}(?!\\d)(?:${GAP}[.,]\\d{1,2}(?!\\d))?|\\d+(?:${GAP}[.,]\\d{1,12}(?!\\d))?)`;
const NUMBER = numberPattern(".,'\u2019");
/** Before its currency a number may also group with spaces: "1 299 \u20ac". */
const SPACED_NUMBER = numberPattern(".,'\u2019 ");
/**
 * Often in an element of its own, next to a number that counts up. Not a letter or digit next, so
 * "$49 B2B" and "$20 K-12" are not billions and thousands.
 */
const LARGE_SUFFIX = `(?:${GAP}(?:[kmb]|bn|million|billion)(?![a-z\\d]|-\\d))?`;
const CURRENCY_SIGNS = "\u20ac\u00a3\u00a5\u20b9\u20a9\u20bd\u20ba\u20ab\u0e3f";
const SIGNED_AMOUNT = new RegExp(
  `(?:(?:US|CA|AU|NZ|HK|SG|A|C|R)?\\$|[${CURRENCY_SIGNS}])${GAP}${NUMBER}${LARGE_SUFFIX}`,
  "giu",
);
const CURRENCY_CODES = "(?:usd|eur|gbp|cad|aud|inr)";
const NAMED_AMOUNT = new RegExp(
  // "29€99" is 29.99, the way French shops write it
  `(?<![\\d.,$${CURRENCY_SIGNS}])\\d{1,4}\u20ac\\d{2}(?!\\d)|(?<![\\d.,$${CURRENCY_SIGNS}])${SPACED_NUMBER}${GAP}(?:[\u20ac\u00a3](?!\\d)|z\u0142|kr(?![a-z])|${CURRENCY_CODES}(?![a-z]))` +
    `|(?<![a-z])${CURRENCY_CODES}${GAP}${NUMBER}`,
  "giu",
);

/** An amount in thousands or millions is a claim, such as revenue, not a price. */
const LARGE_AMOUNT = /\d[\s\u001f]*(?:[kmb]|bn|million|billion)$/iu;

/** Distinct prices in the text, as written, in order of appearance. */
export function currencyAmounts(text: string): string[] {
  const plain = text.replace(/\s+/g, " ").replace(/ ?(?:\u001f ?)+/g, EDGE);
  const found = [...plain.matchAll(SIGNED_AMOUNT), ...plain.matchAll(NAMED_AMOUNT)]
    .map((match) => ({ at: match.index, end: match.index + match[0].length, raw: match[0] }))
    .sort((a, b) => a.at - b.at || b.end - a.end);
  const out: string[] = [];
  let end = -1;
  for (const { at, end: stop, raw } of found) {
    if (at < end) continue;
    end = stop;
    if (LARGE_AMOUNT.test(raw)) continue;
    const amount = raw
      .replace(/[\s\u001f]+/g, "")
      .replace(/^(\d+)\u20ac(\d{2})$/, "$1,$2\u20ac")
      .replace(/[.,]+$/, "")
      .replace(/\.00$/, "");
    if (!out.includes(amount)) out.push(amount);
  }
  return out;
}

/** The number in an amount: "$1,428" and "1.428\u20ac" are both 1428, "$0.002" is a fraction. */
function amountNumber(amount: string): number {
  const digits = amount.replace(/[^\d.,]/g, "");
  const whole = /^0+[.,]/.test(digits) ? digits : digits.replace(/[.,](?=\d{3}(?!\d))/g, "");
  return Number(whole.replace(",", "."));
}

const CURRENCY_NAMES: Readonly<Record<string, string>> = {
  us$: "$",
  usd: "$",
  eur: "\u20ac",
  gbp: "\u00a3",
  inr: "\u20b9",
  ca$: "cad",
  c$: "cad",
  au$: "aud",
  a$: "aud",
};

/** The currency most of the amounts are in. */
function mainCurrency(amounts: readonly string[]): string {
  const times = new Map<string, number>();
  for (const amount of amounts) {
    const sign = amount.replace(/[\d.,'\u2019\s]/g, "").toLowerCase();
    const currency = CURRENCY_NAMES[sign] ?? sign;
    times.set(currency, (times.get(currency) ?? 0) + 1);
  }
  return [...times].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
}

/** Text of neighbouring elements as separate words, unless each letter has an element of its own. */
function joinedHeading(parts: readonly string[]): string | null {
  const spaced = squeeze(parts.join(" "));
  const words = spaced.split(" ");
  const letters = words.filter((word) => word.length === 1).length;
  return (letters > words.length / 2 && words.length > 4 ? squeeze(parts.join("")) : spaced) || null;
}

/**
 * Reads the parts of a page that are compared over time. Returns null for what is not the site's own
 * page: a check for bots, an error saved as if it were content, or a body that is not HTML at all.
 */
export function readPageVersion(html: string, pageUrl: string, timestamp: string): PageVersion | null {
  if (!/<(?:!doctype|html|head|title|meta|body)[\s>]/i.test(html.slice(0, HTML_SNIFF_CHARS))) return null;
  const base = new URL(pageUrl);
  let title: string | null = null;
  let heading: string | null = null;
  let description: string | null = null;
  let canonical: string | null = null;
  const navigation = new Set<string>();
  let menus = 0;
  /** The heading being read: its pieces of text, one per element. */
  let headingParts: string[] | null = null;
  const visible: string[] = [];
  let visibleChars = 0;

  const addText = (raw: string) => {
    if (!raw) return;
    headingParts?.push(raw);
    if (visibleChars < VISIBLE_TEXT_MAX_CHARS) {
      visible.push(raw);
      visibleChars += raw.length;
    }
  };

  let pos = 0;
  while (pos < html.length) {
    const open = html.indexOf("<", pos);
    if (open < 0) {
      addText(html.slice(pos));
      break;
    }
    addText(html.slice(pos, open));
    if (html.startsWith("<!--", open)) {
      const end = html.indexOf("-->", open + 4);
      pos = end < 0 ? html.length : end + 3;
      continue;
    }
    const closing = html[open + 1] === "/";
    NAME_RE.lastIndex = open + (closing ? 2 : 1);
    const name = NAME_RE.exec(html)?.[0].toLowerCase();
    if (!name) {
      // "<!doctype", "<?xml", or a bare "<" in the text
      const end = /[!?]/.test(html[open + 1] ?? "") ? html.indexOf(">", open) : open;
      pos = end < 0 ? html.length : end + 1;
      continue;
    }
    const end = tagEnd(html, open);
    if (end < 0) break;
    pos = end + 1;
    // Words in neighbouring elements are separate words
    if (visibleChars < VISIBLE_TEXT_MAX_CHARS) visible.push(EDGE);

    if (closing) {
      if ((name === "nav" || name === "header") && menus > 0) menus -= 1;
      if (name === "h1" && headingParts) {
        heading = joinedHeading(headingParts);
        headingParts = null;
      }
      continue;
    }
    if (name === "title") {
      const stop = closingTag(html, "title", pos);
      title ??= squeeze(html.slice(pos, stop)) || null;
      pos = stop;
      continue;
    }
    if (HIDDEN_ELEMENTS.has(name) && html[end - 1] !== "/") {
      pos = closingTag(html, name, pos);
      continue;
    }
    if (name === "nav" || name === "header") menus += 1;
    else if (name === "h1" && heading === null) {
      heading = squeeze(attributesOf(html.slice(open + 3, end)).get("aria-label") ?? "") || null;
      if (heading === null) headingParts = [];
    }
    else if (name === "a" && menus > 0 && navigation.size < NAVIGATION_MAX_PATHS) {
      const path = samePagePath(attributesOf(html.slice(open + 2, end)).get("href") ?? "", base);
      if (path) navigation.add(path);
    } else if (name === "meta" && description === null) {
      const attributes = attributesOf(html.slice(open + 5, end));
      if (attributes.get("name")?.toLowerCase() === "description")
        description = squeeze(attributes.get("content") ?? "") || null;
    } else if (name === "link" && canonical === null) {
      const attributes = attributesOf(html.slice(open + 5, end));
      if (attributes.get("rel")?.toLowerCase().split(/\s+/).includes("canonical"))
        canonical = attributes.get("href")?.trim() || null;
    }
  }

  if (title && INTERSTITIAL_TITLES.has(title.toLowerCase())) return null;
  const text = decodeEntities(visible.join(""));
  const rendered = squeeze(text.replaceAll(EDGE, " ")).length >= RENDERED_MIN_CHARS;
  const prices = rendered ? currencyAmounts(text) : [];
  return {
    timestamp,
    title: title && clip(title),
    heading: heading && clip(heading),
    description: description && clip(description),
    canonical: canonical && clip(canonical),
    navigation: rendered && navigation.size ? [...navigation].sort() : null,
    prices: rendered && prices.length <= PRICES_MAX ? prices : null,
    priceCount: prices.length > PRICES_MAX ? prices.length : null,
  };
}

// ---- comparing captures ----

const COMPARED = ["title", "heading", "description", "canonical", "navigation", "prices"] as const;
type Compared = (typeof COMPARED)[number];
type FieldChange = Pick<PageChange, "field" | "before" | "after">;

/** How one field differs between two captures that both show it. */
function fieldChanges(field: Compared, a: PageVersion, b: PageVersion): FieldChange[] {
  if (field === "navigation") {
    const [had, has] = [new Set(a.navigation), new Set(b.navigation)];
    // A menu cut off at the limit may still link to what seems to be missing from it
    const added = had.size < NAVIGATION_MAX_PATHS ? b.navigation!.filter((path) => !had.has(path)) : [];
    const removed = has.size < NAVIGATION_MAX_PATHS ? a.navigation!.filter((path) => !has.has(path)) : [];
    return [
      ...(added.length
        ? [{ field: "navigation_added" as const, before: null, after: clip(added.join(" ")) }]
        : []),
      ...(removed.length
        ? [{ field: "navigation_removed" as const, before: clip(removed.join(" ")), after: null }]
        : []),
    ];
  }
  if (field === "prices") {
    const [before, after] = [a.prices!, b.prices!];
    // Amounts that disappear may only have moved into a script, so an empty list is no news
    if (!after.length) return [];
    // The archive visits from several countries: another currency is another view, not a new price
    if (before.length && mainCurrency(before) !== mainCurrency(after)) return [];
    const [had, has] = [new Set(before.map(amountNumber)), new Set(after.map(amountNumber))];
    if (had.size === has.size && [...has].every((amount) => had.has(amount))) return [];
    return [
      { field, before: before.length ? clip(before.join(" ")) : null, after: clip(after.join(" ")) },
    ];
  }
  const [before, after] = [a[field]!, b[field]!];
  const spelled = field === "canonical" ? sameAddress : sameWords;
  return spelled(before) === spelled(after) ? [] : [{ field, before, after }];
}

function differs(a: PageVersion, b: PageVersion, ignored: ReadonlySet<Compared>): boolean {
  return COMPARED.some(
    (field) =>
      !ignored.has(field) &&
      a[field] !== null &&
      b[field] !== null &&
      fieldChanges(field, a, b).length > 0,
  );
}

/** How often one field differs between neighbours that both show it. */
function differences(field: Compared, pairs: ReadonlyArray<readonly [PageVersion, PageVersion]>) {
  let compared = 0;
  let different = 0;
  for (const [a, b] of pairs) {
    if (a[field] === null || b[field] === null) continue;
    compared += 1;
    // Here amounts that come and go count as well
    const gone = field === "prices" && a.prices!.length > 0 && !b.prices!.length;
    if (gone || fieldChanges(field, a, b).length) different += 1;
  }
  return { compared, different, share: compared ? different / compared : 0 };
}

const neighbours = <T,>(list: readonly T[]): Array<[T, T]> =>
  list.slice(1).map((item, index) => [list[index]!, item]);

/** `versions` is in order. */
const shareOf = (field: Compared, versions: readonly PageVersion[]) =>
  differences(field, neighbours(versions.filter((version) => version[field] !== null)));

/** Fields that differ too often to say, from the captures alone, whether they changed or rotate. */
function oftenDifferent(versions: readonly PageVersion[]): Compared[] {
  return COMPARED.filter((field) => {
    const { different, share } = shareOf(field, versions);
    return different >= OFTEN_MIN_CHANGES && share >= OFTEN_MIN_SHARE;
  });
}

/** Of the fields that differ often, those that are new from one visit to the next by themselves. */
function rotatingFields(
  versions: readonly PageVersion[],
  close: ReadonlyArray<readonly [PageVersion, PageVersion]>,
): Set<Compared> {
  return new Set(
    oftenDifferent(versions).filter((field) => {
      const { compared, share } = differences(field, close);
      if (compared >= 2) return share >= 0.5;
      const all = shareOf(field, versions);
      return (
        field !== "prices" && all.different >= ALWAYS_MIN_CHANGES && all.share >= ALWAYS_MIN_SHARE
      );
    }),
  );
}

export interface PageHistory {
  /** Opened captures that show the site's own page, oldest first. */
  versions: PageVersion[];
  /** What changed, oldest first. */
  changes: PageChange[];
  /** Changes left out because there were too many to list. */
  unlisted: number;
  /** Fields whose content is new from visit to visit, so their changes are not listed. */
  rotating: Compared[];
}

const lastItems = <T,>(list: readonly T[], count: number): T[] => (count > 0 ? list.slice(-count) : []);

/**
 * What changed from one opened capture to the next. A capture that does not show a field is skipped
 * for that field, so a page saved half-loaded does not look like a change and a change back. Amounts
 * are compared with the last capture in the same currency.
 */
export function pageHistory(
  opened: Iterable<PageVersion>,
  rotating: ReadonlySet<Compared> = new Set(),
): PageHistory {
  const versions = [...opened].sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  /** The last capture that showed each field. */
  const known = new Map<Compared, PageVersion>();
  /** The last capture with amounts in each currency; "" for one without any, until some appear. */
  const priced = new Map<string, PageVersion>();
  const found: PageChange[] = [];
  for (const version of versions) {
    for (const field of COMPARED) {
      if (rotating.has(field) || version[field] === null) continue;
      let previous = known.get(field);
      if (field === "prices") {
        const currency = mainCurrency(version.prices!);
        if (!currency && [...priced.keys()].some(Boolean)) continue;
        previous = priced.get(currency) ?? priced.get("");
        if (currency) priced.delete("");
        priced.set(currency, version);
      } else {
        known.set(field, version);
      }
      if (previous)
        for (const change of fieldChanges(field, previous, version))
          found.push({ ...change, from: previous.timestamp, to: version.timestamp });
    }
  }
  const prices = lastItems(found.filter((change) => change.field === "prices"), PRICE_CHANGES_FIRST);
  const others = found.filter((change) => !prices.includes(change));
  const listed = new Set([...prices, ...lastItems(others, CHANGES_LISTED_MAX - prices.length)]);
  return {
    versions,
    changes: found.filter((change) => listed.has(change)),
    unlisted: found.length - listed.size,
    rotating: [...rotating],
  };
}

// ---- choosing captures to open ----

/** Indexes of `wanted` captures spread evenly over the time between two of them. */
function spread(captures: readonly PageCapture[], from: number, to: number, wanted: number): number[] {
  const timeAt = (index: number) => captureTime(captures[index]!.timestamp);
  const [start, end] = [timeAt(from), timeAt(to)];
  const out: number[] = [];
  let at = from;
  for (let step = 0; step < wanted; step += 1) {
    const target = start + ((end - start) * step) / Math.max(1, wanted - 1);
    while (at < to && Math.abs(timeAt(at + 1) - target) <= Math.abs(timeAt(at) - target)) at += 1;
    out.push(at);
  }
  return out;
}

/** The captures to open first: a sample over time, denser in the last year. */
export function firstCaptures(captures: readonly PageCapture[], maxOpened = PAGE_HISTORY_MAX_OPENED): number[] {
  const last = captures.length - 1;
  const samples = Math.min(FIRST_SAMPLES, maxOpened);
  if (captures.length <= samples) return captures.map((_, index) => index);
  const recentFrom = captureTime(captures[last]!.timestamp) - RECENT_DAYS * 86_400_000;
  const firstRecent = captures.findIndex((c) => captureTime(c.timestamp) >= recentFrom);
  const recent = firstRecent > 0 ? Math.min(RECENT_SAMPLES, Math.floor(samples / 2)) : samples;
  const picked = [
    ...(recent < samples ? spread(captures, 0, firstRecent, samples - recent) : []),
    ...spread(captures, Math.max(0, firstRecent), last, recent),
  ];
  return [...new Set(picked)].sort((a, b) => a - b);
}

/**
 * Pairs of captures a few days apart, chosen without looking at what they show. When every capture
 * is opened anyway, all such pairs; otherwise a few that start at one of the first samples.
 */
function closePairs(captures: readonly PageCapture[], maxOpened: number): Array<[number, number]> {
  const all = captures.length <= maxOpened;
  const starts = all ? captures.map((_, index) => index) : firstCaptures(captures, maxOpened);
  const timeAt = (index: number) => captureTime(captures[index]!.timestamp);
  const pairs = starts.flatMap((start): Array<[number, number]> => {
    let other = start + 1;
    while (other < captures.length && timeAt(other) - timeAt(start) < CLOSE_PAIR_MIN_MS) other += 1;
    return other < captures.length && timeAt(other) - timeAt(start) <= CLOSE_PAIR_MAX_MS
      ? [[start, other]]
      : [];
  });
  if (all || pairs.length <= CLOSE_PAIRS) return pairs;
  return Array.from(
    { length: CLOSE_PAIRS },
    (_, step) => pairs[Math.round((step * (pairs.length - 1)) / (CLOSE_PAIRS - 1))]!,
  );
}

type Tried = ReadonlyMap<number, PageVersion | null>;

const readVersions = (tried: Tried): Array<{ index: number; version: PageVersion }> =>
  [...tried]
    .flatMap(([index, version]) => (version ? [{ index, version }] : []))
    .sort((a, b) => a.index - b.index);

/** Fields that rotate, going by what has been opened so far. */
function rotatingSoFar(
  captures: readonly PageCapture[],
  tried: Tried,
  maxOpened: number,
): Set<Compared> {
  const close = closePairs(captures, maxOpened).flatMap(([from, to]) => {
    const [a, b] = [tried.get(from), tried.get(to)];
    return a && b ? [[a, b] as const] : [];
  });
  return rotatingFields(
    readVersions(tried).map(({ version }) => version),
    close,
  );
}

/**
 * The next captures to open. When all of them fit the limit, the rest; otherwise the middle of
 * every gap whose two ends differ, longest gap first. A field that differs often is first checked
 * on a few close pairs, and only followed up when it turns out not to rotate. `tried` maps an index
 * to what it showed, null when it could not be read.
 */
export function nextCaptures(
  captures: readonly PageCapture[],
  tried: Tried,
  maxOpened = PAGE_HISTORY_MAX_OPENED,
): number[] {
  if (captures.length <= maxOpened)
    return captures.flatMap((_, index) => (tried.has(index) ? [] : [index]));
  const read = readVersions(tried);
  const often = oftenDifferent(read.map(({ version }) => version));
  const unsure = often.length
    ? [...new Set(closePairs(captures, maxOpened).flat())].filter((index) => !tried.has(index))
    : [];
  const ignored = unsure.length ? new Set(often) : rotatingSoFar(captures, tried, maxOpened);
  const gaps: Array<{ index: number; length: number }> = [];
  for (let i = 1; i < read.length; i += 1) {
    const [left, right] = [read[i - 1]!, read[i]!];
    if (!differs(left.version, right.version, ignored)) continue;
    const middle = (left.index + right.index) / 2;
    let best = -1;
    for (let index = left.index + 1; index < right.index; index += 1) {
      if (tried.has(index) || unsure.includes(index)) continue;
      if (best < 0 || Math.abs(index - middle) < Math.abs(best - middle)) best = index;
    }
    if (best < 0) continue;
    gaps.push({
      index: best,
      length:
        captureTime(captures[right.index]!.timestamp) - captureTime(captures[left.index]!.timestamp),
    });
  }
  const middles = gaps.sort((a, b) => b.length - a.length).map((gap) => gap.index);
  return [...unsure, ...middles].slice(0, Math.max(0, maxOpened - tried.size));
}

/**
 * Opens captures until every change is pinned between two neighbours or the limit is reached.
 * `open` resolves to null for a capture that shows something else than the page, to "failed" for one
 * the archive did not hand over, and to undefined to stop there.
 */
export async function openCaptures(
  captures: readonly PageCapture[],
  open: (capture: PageCapture) => Promise<PageVersion | null | "failed" | undefined>,
  maxOpened = PAGE_HISTORY_MAX_OPENED,
): Promise<{
  versions: PageVersion[];
  rotating: Set<Compared>;
  unread: number;
  failed: number;
  stopped: boolean;
}> {
  const tried = new Map<number, PageVersion | null>();
  let failed = 0;
  let stopped = false;
  let batch = firstCaptures(captures, maxOpened);
  while (batch.length && !stopped) {
    const results = await Promise.all(batch.map((index) => open(captures[index]!)));
    batch.forEach((index, i) => {
      const version = results[i];
      if (version === undefined) stopped = true;
      else tried.set(index, version === "failed" ? null : version);
      if (version === "failed") failed += 1;
    });
    batch = nextCaptures(captures, tried, maxOpened);
  }
  const versions = [...tried.values()].flatMap((version) => version ?? []);
  return {
    versions,
    rotating: rotatingSoFar(captures, tried, maxOpened),
    unread: tried.size - versions.length - failed,
    failed,
    stopped,
  };
}

// ---- asking the archive ----

/** The archive is a shared public service: a few requests at a time, spaced out. */
const ARCHIVE_CONCURRENCY = 6;
const ARCHIVE_GAP_MS = 250;
const ARCHIVE_RETRY_MS = 2_000;

export interface ArchiveReply {
  status: number;
  body: string;
}

/** A reply, null when there was none, or undefined when no more should be asked. */
export type ArchiveReader = (url: string) => Promise<ArchiveReply | null | undefined>;

/**
 * Paces requests to the archive, tries a server error once more, and stops for good once the
 * archive answers 429 (too many requests) or `keepGoing` says so. Use one reader per site.
 */
export function archiveReader(
  fetchPage: (url: string) => Promise<ArchiveReply>,
  options: {
    keepGoing: () => boolean;
    now?: () => number;
    sleep?: (ms: number) => Promise<void>;
  },
): ArchiveReader {
  const now = options.now ?? (() => Date.now());
  const sleep = options.sleep ?? ((ms: number) => new Promise((done) => setTimeout(done, ms)));
  const waiting: Array<() => void> = [];
  let active = 0;
  let nextAt = 0;
  let refused = false;
  const stopped = () => refused || !options.keepGoing();
  const once = async (url: string): Promise<ArchiveReply | null | undefined> => {
    const at = Math.max(now(), nextAt);
    nextAt = at + ARCHIVE_GAP_MS;
    if (at > now()) await sleep(at - now());
    if (stopped()) return undefined;
    const reply = await fetchPage(url).catch(() => null);
    if (reply?.status === 429) {
      refused = true;
      return undefined;
    }
    return reply;
  };
  return async (url) => {
    if (stopped()) return undefined;
    if (active >= ARCHIVE_CONCURRENCY) await new Promise<void>((go) => waiting.push(go));
    active += 1;
    try {
      const reply = await once(url);
      if (reply === undefined || (reply && reply.status < 500)) return reply;
      await sleep(ARCHIVE_RETRY_MS);
      return await once(url);
    } finally {
      active -= 1;
      waiting.shift()?.();
    }
  };
}

export type TrackedPageName = "home" | "pricing" | "other";

/** Path segments that name a pricing page. */
export const PRICING_SEGMENTS: ReadonlySet<string> = new Set(["pricing", "plans", "prices", "price"]);

/** What to call a page in the answer, from its address. */
export function trackedPageName(url: string): TrackedPageName {
  const segments = new URL(url).pathname.toLowerCase().split("/").filter(Boolean);
  if (!segments.length) return "home";
  return PRICING_SEGMENTS.has(segments.at(-1)!) ? "pricing" : "other";
}

/** A page whose copies could not be listed. */
export interface UntrackedPage {
  page: TrackedPageName;
  url: string;
  error: string;
  /** The archive refuses this page to everyone, so asking again gives the same answer. */
  final: boolean;
}

/** Lists a page's captures and opens enough of them to see what changed. */
export async function trackPage(
  page: TrackedPageName,
  url: string,
  read: ArchiveReader,
  maxOpened = PAGE_HISTORY_MAX_OPENED,
): Promise<TrackedPage | UntrackedPage> {
  const failed = (error: string, final = false): UntrackedPage => ({ page, url, error, final });
  let list: ReturnType<typeof parseCaptureList> = null;
  for (const fold of CAPTURE_FOLDS) {
    const reply = await read(captureListUrl(url, fold));
    if (reply === undefined) return failed("the web archive asked to slow down, or time ran out");
    if (!reply) return failed("the web archive could not be reached");
    if (reply.status === 403) return failed("the web archive does not offer copies of it", true);
    if (reply.status >= 400) return failed(`the web archive answered HTTP ${reply.status}`);
    list = parseCaptureList(reply.body);
    if (!list) return failed("the web archive's list of copies could not be read");
    if (!list.full) break;
  }
  const captures = list!.captures;
  const opened = await openCaptures(
    captures,
    async ({ timestamp }) => {
      const reply = await read(rawCaptureUrl(url, timestamp));
      if (reply === undefined) return undefined;
      if (!reply || reply.status >= 500) return "failed";
      return reply.status === 200 ? readPageVersion(reply.body, url, timestamp) : null;
    },
    maxOpened,
  );
  return {
    page,
    url,
    captures,
    history: pageHistory(opened.versions, opened.rotating),
    unread: opened.unread,
    failed: opened.failed,
    stopped: opened.stopped,
  };
}

// ---- the answer ----

/** One page after its captures were opened. */
export interface TrackedPage {
  page: TrackedPageName;
  url: string;
  /** Captures in the archive's list. */
  captures: readonly PageCapture[];
  history: PageHistory;
  /** Captures that were opened but show something else than the page, or nothing. */
  unread: number;
  /** Captures the archive did not hand over this time; asking again may get them. */
  failed: number;
  /** Opening stopped early, so changes may be missing or their dates wide apart. */
  stopped: boolean;
}

export interface PageHistoryEvidence {
  url: string;
  text: string;
  observedAt: string;
}

export interface PageHistoryAnswer {
  /** `unread`: the archive could not be asked, or no copy opened shows the page; nothing is known. */
  status: "ok" | "not_found" | "unread";
  value: Record<string, unknown>[];
  statement: string;
  evidence: PageHistoryEvidence[];
  /** Every opened capture with what it shows. */
  records: Record<string, unknown>[];
}

const PAGE_LABELS: Readonly<Record<Exclude<TrackedPageName, "other">, string>> = {
  home: "Home page",
  pricing: "Pricing page",
};

/** What to call a page: by its address when it is another page of the site, or a page of another site. */
function pageLabel({ page, url }: { page: TrackedPageName; url: string }, site: string): string {
  const [host, own] = [bareHost(new URL(url).hostname), bareHost(site)];
  return page !== "other" && (host === own || host.endsWith(`.${own}`)) ? PAGE_LABELS[page] : `Page ${short(url, 120)}`;
}

const FIELD_LABELS: Readonly<Record<PageField | Compared, string>> = {
  title: "title",
  heading: "main heading",
  description: "meta description",
  canonical: "canonical address",
  navigation: "navigation",
  navigation_added: "navigation gained",
  navigation_removed: "navigation lost",
  prices: "amounts shown",
};

const plural = (n: number, noun: string): string => `${n} ${noun}${n === 1 ? "" : "s"}`;
const short = (value: string, max: number): string =>
  value.length <= max ? value : `${value.slice(0, max - 1)}\u2026`;

/** Amounts before and after, or only the ones that came and went when there are many. */
function pricesText(before: string, after: string): string {
  if (before.length + after.length <= 60) return `from ${before} to ${after}`;
  const [had, has] = [before.split(" "), after.split(" ")];
  const numbers = (amounts: string[]) => new Set(amounts.map(amountNumber));
  const missingFrom = (list: string[], other: Set<number>) =>
    list.filter((amount) => !other.has(amountNumber(amount))).join(" ");
  const [came, went] = [missingFrom(has, numbers(had)), missingFrom(had, numbers(has))];
  return [came && `gained ${short(came, 90)}`, went && `lost ${short(went, 90)}`]
    .filter(Boolean)
    .join(", ");
}

function changeText({ field, before, after }: PageChange): string {
  const label = FIELD_LABELS[field];
  if (field === "navigation_added") return `${label} ${short(after!, 90)}`;
  if (field === "navigation_removed") return `${label} ${short(before!, 90)}`;
  if (field === "prices")
    return `${label} ${before === null ? `${short(after!, 160)} (none in the source before)` : pricesText(before, after!)}`;
  const quoted = (value: string) => `"${short(value, 70)}"`;
  return before === null
    ? `${label} ${quoted(after!)} (none before)`
    : `${label} from ${quoted(before)} to ${quoted(after!)}`;
}

/** What changed between two captures as one line of evidence, cut to `max` characters at a whole change. */
function captureText(label: string, changes: readonly PageChange[], max: number): string {
  const { from, to } = changes[0]!;
  let text = `${label} as archived on ${captureDay(to)}, compared with ${captureDay(from)}: `;
  const parts = changes.map(changeText);
  let used = 0;
  for (const part of parts) {
    const next = `${used ? "; " : ""}${part}`;
    if (used && text.length + next.length > max - 14) break;
    text += next;
    used += 1;
  }
  return used < parts.length ? `${text}; and ${parts.length - used} more.` : `${text}.`;
}

/** Which amounts were not compared, and why: no price change found says nothing about those. */
function priceNotes({ page, history: { versions, rotating } }: TrackedPage): string[] {
  if (versions.length < 2 || rotating.includes("prices")) return [];
  const many = versions.filter((version) => version.priceCount !== null).length;
  const priced = versions.filter((version) => version.prices?.length);
  const currencies = [...new Set(priced.map((version) => mainCurrency(version.prices!)))].map((currency) =>
    /^[a-z]{3}$/.test(currency) ? currency.toUpperCase() : currency,
  );
  // Only a pricing page is expected to name amounts
  const without = page === "pricing" ? versions.slice(versions.lastIndexOf(priced.at(-1)!) + 1) : [];
  const silent = without.length > 0 && without.every((version) => version.priceCount === null);
  return [
    ...(many ? [`${many} of them ${many === 1 ? "lists" : "list"} more than ${PRICES_MAX} different amounts, which were not compared`] : []),
    ...(currencies.length > 1
      ? [`amounts are in ${currencies.join(" and ")}, compared only within one currency`]
      : []),
    ...(silent
      ? [
          `no amounts in the source of ${priced.length ? `the ones since ${captureDay(without[0]!.timestamp)}` : "any of them"}, so a price change ${priced.length ? "after that " : ""}would not show`,
        ]
      : []),
  ];
}

function pageStatement(page: TrackedPage, label: string): string {
  const { captures, history } = page;
  const [first, last] = [captures[0]!, captures.at(-1)!];
  const days = [captureDay(first.timestamp), captureDay(last.timestamp)];
  const range = days[0] === days[1] ? `on ${days[0]}` : `from ${days[0]} to ${days[1]}`;
  const read = `${label}: ${plural(captures.length, "archived version")} ${range}, ${history.versions.length} read`;
  const total = history.changes.length + history.unlisted;
  const latest = history.changes.at(-1);
  const rotating = history.rotating.map((field) => FIELD_LABELS[field]).join(", ");
  const listed = history.unlisted ? `, ${history.changes.length} of them listed` : "";
  const cut = [
    ...(page.failed ? [`${page.failed} could not be opened`] : []),
    ...(page.stopped ? ["the check stopped early"] : []),
  ].join(" and ");
  return [
    latest
      ? `${read}, ${plural(total, "change")} found${listed}, the latest by ${captureDay(latest.to)}`
      : `${read}, ${history.versions.length > 1 ? "no change found" : "so there is nothing to compare"}`,
    ...(rotating ? [`new from one visit to the next, so not listed: ${rotating}`] : []),
    ...priceNotes(page),
    ...(cut ? [`${cut}, so changes may be missing`] : []),
  ].join("; ");
}

/**
 * The answer to `timeline_data.page_changes`. Dates are when a capture was taken: a change was live
 * by `date` and not yet at `unchanged_until`.
 */
export function pageHistoryAnswer(
  site: string,
  results: ReadonlyArray<TrackedPage | UntrackedPage>,
  options: { observedOn: string; evidenceTextMax?: number },
): PageHistoryAnswer {
  const max = options.evidenceTextMax ?? TEXT_MAX_CHARS;
  const optional = (key: string, text: string | null) => (text ? { [key]: text } : {});
  const pages = results.filter((page): page is TrackedPage => "captures" in page);
  const untracked = results.filter((page): page is UntrackedPage => "error" in page);
  const archived = pages.filter((page) => page.captures.length > 0);
  const value: Record<string, unknown>[] = [];
  const evidence: PageHistoryEvidence[] = [];
  const records: Record<string, unknown>[] = [];
  for (const page of archived) {
    const label = pageLabel(page, site);
    const byPair = new Map<string, PageChange[]>();
    for (const change of page.history.changes) {
      const pair = `${change.from}-${change.to}`;
      byPair.set(pair, [...(byPair.get(pair) ?? []), change]);
      value.push({
        page: page.page,
        field: change.field,
        ...optional("before", change.before),
        ...optional("after", change.after),
        unchanged_until: captureDay(change.from),
        date: captureDay(change.to),
        url: captureUrl(page.url, change.to),
      });
    }
    for (const changes of byPair.values())
      evidence.push({
        url: captureUrl(page.url, changes[0]!.to),
        text: captureText(label, changes, max),
        observedAt: captureDay(changes[0]!.to),
      });
    const newest = page.history.versions.at(-1);
    if (!page.history.changes.length && newest)
      evidence.push({
        url: captureUrl(page.url, newest.timestamp),
        text: short(`${pageStatement(page, label)}.`, max),
        observedAt: captureDay(newest.timestamp),
      });
    for (const version of page.history.versions) {
      const { timestamp, priceCount, ...shown } = version;
      records.push({
        page: page.page,
        date: captureDay(timestamp),
        url: captureUrl(page.url, timestamp),
        ...Object.fromEntries(Object.entries(shown).filter(([, field]) => field !== null)),
        ...(priceCount === null ? {} : { price_count: priceCount }),
      });
    }
  }
  const missing = pages.filter((page) => !page.captures.length).map((page) => page.url);
  const gaps = [
    ...(missing.length ? [`The web archive has no copy of ${missing.join(" or ")}.`] : []),
    ...untracked.map((page) => `${pageLabel(page, site)} not checked: ${page.error}.`),
  ];
  if (!records.length) {
    const unread = archived.length > 0 || untracked.some((page) => !page.final);
    return {
      status: unread ? "unread" : "not_found",
      value: [],
      statement: [
        ...(archived.length
          ? [
              `The web archive lists copies of ${site}, but ${archived.some((page) => page.unread) ? "none of the ones opened shows its page" : "none could be opened this time"}.`,
            ]
          : []),
        ...gaps,
      ].join(" "),
      evidence: unread
        ? []
        : results.map(({ url }) => ({
            url: `https://web.archive.org/web/*/${url}`,
            text: `Looked up archived copies of ${url} on ${options.observedOn}: none to compare.`,
            observedAt: options.observedOn,
          })),
      records: [],
    };
  }
  return {
    status: "ok",
    value,
    statement: [
      ...archived.map((page) => `${pageStatement(page, pageLabel(page, site))}.`),
      ...gaps,
    ].join(" "),
    evidence,
    records,
  };
}

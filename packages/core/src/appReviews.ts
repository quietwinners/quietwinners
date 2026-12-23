// Reviews people wrote in the app stores: how Apple publishes them, what one looks like in the
// records, and the answer to `store.reviews`. Fetching is left to the caller.

/** The data question whose records are app store reviews. */
export const APP_REVIEWS_QUESTION = "store.reviews";

/** Reviews read from one store, the latest ones. */
export const APP_REVIEWS_LIMIT = 100;

/** Reviews on one page of Apple's feed. A shorter page is the last one. */
export const APPLE_REVIEWS_PAGE = 50;

export type AppStoreName = "app_store" | "google_play";

export interface AppReview {
  review_id: string;
  title: string;
  text: string;
  /** One to five stars; null when the store does not say. */
  rating: number | null;
  /** YYYY-MM-DD, or empty. */
  date: string;
  author: string;
  /** App version the review is about. */
  version: string;
  /** People who found it helpful. */
  helpful: number;
  /** What the developer answered. */
  reply: string;
}

/** One app and what was read about it. */
export interface ReviewedApp {
  store: AppStoreName;
  /** The app's page in the store. */
  url: string;
  /** Newest first; null when they were not read. */
  reviews: readonly AppReview[] | null;
  /** Why they were not read, as the end of a sentence that starts with the store's name. */
  unread?: string;
}

export interface AppReviewsAnswer {
  /** `unread`: no store could be read, so nothing is known. */
  status: "ok" | "not_found" | "unread";
  value: Record<string, unknown>[];
  statement: string;
  evidence: Array<{ url: string; source: string; text: string }>;
  /** Every review, with its text. */
  records: Record<string, unknown>[];
}

const STORES: Readonly<Record<AppStoreName, { name: string; site: string }>> = {
  app_store: { name: "the US App Store", site: "apps.apple.com" },
  google_play: { name: "Google Play (US)", site: "play.google.com" },
};

/**
 * The App Store page of the app a site announces with Apple's own tag, which shows a banner for it in
 * Safari: <meta name="apple-itunes-app" content="app-id=...">. Null when the page has none.
 */
export function bannerAppUrl(html: string): string | null {
  for (const [tag] of html.matchAll(/<meta\b[^>]{0,500}>/gi)) {
    if (!/\bname\s*=\s*["']?apple-itunes-app\b/i.test(tag)) continue;
    const id = /\bapp-id\s*=\s*(\d{5,12})(?!\d)/i.exec(tag)?.[1];
    if (id) return `https://apps.apple.com/us/app/id${id}`;
  }
  return null;
}

// ---- Apple's public review feed ----

/** One page of the feed, newest reviews first. Apple serves pages 1 to 10. */
export function appleReviewsUrl(appId: string, page: number, country = "us"): string {
  return `https://itunes.apple.com/${country}/rss/customerreviews/id=${appId}/sortBy=mostRecent/page=${page}/json`;
}

const fields = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
const text = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

/** Reads one page of the feed; null when the reply is not one. A page past the last is empty. */
export function parseAppleReviews(reply: unknown): AppReview[] | null {
  const feed = fields(reply).feed;
  if (feed === null || typeof feed !== "object") return null;
  const entries = fields(feed).entry;
  // A feed with a single review has it in place of the list
  const list = Array.isArray(entries) ? entries : entries ? [entries] : [];
  return list.map((entry) => {
    const label = (key: string): string => text(fields(fields(entry)[key]).label);
    const stars = Number(label("im:rating"));
    const votes = Number(label("im:voteCount"));
    return {
      review_id: label("id"),
      title: label("title"),
      text: label("content"),
      rating: Number.isInteger(stars) && stars >= 1 && stars <= 5 ? stars : null,
      date: /^\d{4}-\d{2}-\d{2}/.exec(label("updated"))?.[0] ?? "",
      author: text(fields(fields(fields(entry).author).name).label),
      version: label("im:version"),
      helpful: Number.isInteger(votes) && votes > 0 ? votes : 0,
      reply: "",
    };
  });
}

/** The latest reviews that say something, each once: feeds repeat some on the next page. */
export function keepReviews<T extends AppReview>(rows: readonly T[], limit = APP_REVIEWS_LIMIT): T[] {
  const seen = new Set<string>();
  return rows
    .filter((row) => {
      if ((!row.text && !row.title) || (row.review_id && seen.has(row.review_id))) return false;
      seen.add(row.review_id);
      return true;
    })
    .slice(0, limit);
}

// ---- the answer ----

/** Where a review is read: its own address on Google Play, the app's review page on the App Store. */
function reviewUrl(app: ReviewedApp, review: AppReview): string {
  if (app.store === "app_store") return `${app.url}?see-all=reviews`;
  return review.review_id ? `${app.url}&reviewId=${encodeURIComponent(review.review_id)}` : app.url;
}

function reviewRecord(app: ReviewedApp, review: AppReview): Record<string, unknown> {
  return {
    kind: "review",
    platform: app.store,
    url: reviewUrl(app, review),
    date: review.date,
    title: review.title,
    text: [review.title, review.text].filter(Boolean).join("\n\n"),
    author: review.author,
    rating: review.rating,
    version: review.version,
    helpful: review.helpful,
    ...(review.reply ? { reply: review.reply } : {}),
  };
}

/**
 * The answer to `store.reviews`. The value says how many were read, from when to when, and the
 * average of those; the reviews themselves are the records.
 */
export function appReviewsAnswer(
  apps: readonly ReviewedApp[],
  options: { observedOn: string },
): AppReviewsAnswer {
  const day = options.observedOn;
  const gaps = apps
    .filter((app) => app.reviews === null)
    .map((app) => `Reviews on ${STORES[app.store].name} ${app.unread ?? "could not be read this time"}.`);
  const read = apps.filter((app) => app.reviews !== null);
  const written = read.filter((app) => app.reviews!.length > 0);
  if (!written.length)
    return {
      status: read.length ? "not_found" : "unread",
      value: [],
      statement: [
        ...(read.length
          ? [`No written reviews were found on ${read.map((app) => STORES[app.store].name).join(" or ")}.`]
          : []),
        ...gaps,
      ].join(" "),
      evidence: read.map((app) => ({
        url: app.url,
        source: STORES[app.store].site,
        text: `Looked for written reviews on ${STORES[app.store].name} on ${day}: none found.`,
      })),
      records: [],
    };
  const summaries = written.map((app) => {
    const reviews = app.reviews!;
    const dates = reviews.map((review) => review.date).filter(Boolean).sort();
    const stars = reviews.flatMap((review) => (review.rating === null ? [] : [review.rating]));
    const rating = stars.length
      ? Math.round((stars.reduce((sum, n) => sum + n, 0) / stars.length) * 100) / 100
      : null;
    const [from, to] = [dates[0], dates.at(-1)];
    const said = [
      `${reviews.length} review${reviews.length === 1 ? "" : "s"} on ${STORES[app.store].name}`,
      ...(from && to ? [from === to ? `from ${from}` : `from ${from} to ${to}`] : []),
      ...(rating === null ? [] : [`averaging ${rating} of 5 stars`]),
    ].join(", ");
    return { app, reviews, rating, from, to, said };
  });
  return {
    status: "ok",
    value: summaries.map(({ app, reviews, rating, from, to }) => ({
      store: app.store,
      reviews: reviews.length,
      ...(rating === null ? {} : { rating }),
      ...(from && to ? { from, to } : {}),
      url: app.url,
    })),
    statement: [...summaries.map(({ said }) => `Read the latest ${said}.`), ...gaps].join(" "),
    evidence: summaries.map(({ app, said }) => ({
      url: app.url,
      source: STORES[app.store].site,
      text: `Read the latest ${said} on ${day}.`,
    })),
    records: summaries.flatMap(({ app, reviews }) => reviews.map((review) => reviewRecord(app, review))),
  };
}

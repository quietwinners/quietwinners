// The latest App Store reviews of one app, from the feed Apple publishes for everyone.
import {
  APP_REVIEWS_LIMIT,
  APPLE_REVIEWS_PAGE,
  appleReviewsUrl,
  type AppReview,
  keepReviews,
  parseAppleReviews,
} from "@quietwinners/core";

import { safeFetch, type SafeFetchOptions } from "../net/safeFetch.js";

const RETRY_AFTER_MS = 1_000;

/**
 * Newest first; null when the feed could not be read. A later page that fails keeps the ones before.
 * The feed now and then answers without any reviews for an app that has them, so an empty first page
 * is asked for once more, as is a page that failed.
 */
export async function appleReviews(
  appId: string,
  fetchOptions: SafeFetchOptions,
  sleep: (ms: number) => Promise<void> = (ms) => new Promise((done) => setTimeout(done, ms)),
): Promise<AppReview[] | null> {
  const readPage = async (page: number): Promise<AppReview[] | null> => {
    try {
      const res = await safeFetch(appleReviewsUrl(appId, page), {
        timeoutMs: 10_000,
        maxBytes: 1024 * 1024,
        ...fetchOptions,
      });
      return res.status >= 200 && res.status < 300 ? parseAppleReviews(JSON.parse(res.text)) : null;
    } catch {
      // Not reachable, or not the feed.
      return null;
    }
  };
  const found: AppReview[] = [];
  for (let page = 1; page <= Math.ceil(APP_REVIEWS_LIMIT / APPLE_REVIEWS_PAGE); page += 1) {
    let reviews = await readPage(page);
    if (reviews === null || (page === 1 && !reviews.length)) {
      await sleep(RETRY_AFTER_MS);
      reviews = (await readPage(page)) ?? reviews;
    }
    if (reviews === null) return page === 1 ? null : keepReviews(found);
    found.push(...reviews);
    if (reviews.length < APPLE_REVIEWS_PAGE) break;
  }
  return keepReviews(found);
}

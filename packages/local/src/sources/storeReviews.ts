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

/** Newest first; null when the feed could not be read. A later page that fails keeps the ones before. */
export async function appleReviews(
  appId: string,
  fetchOptions: SafeFetchOptions,
): Promise<AppReview[] | null> {
  const found: AppReview[] = [];
  for (let page = 1; page <= Math.ceil(APP_REVIEWS_LIMIT / APPLE_REVIEWS_PAGE); page += 1) {
    let reviews: AppReview[] | null = null;
    try {
      const res = await safeFetch(appleReviewsUrl(appId, page), {
        timeoutMs: 10_000,
        maxBytes: 1024 * 1024,
        ...fetchOptions,
      });
      if (res.status >= 200 && res.status < 300) reviews = parseAppleReviews(JSON.parse(res.text));
    } catch {
      // Not reachable, or not the feed.
    }
    if (reviews === null) return page === 1 ? null : keepReviews(found);
    found.push(...reviews);
    if (reviews.length < APPLE_REVIEWS_PAGE) break;
  }
  return keepReviews(found);
}

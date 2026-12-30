import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { appleReviewsUrl, appReviewsAnswer, bannerAppUrl, keepReviews, parseAppleReviews } from "../dist/index.js";

const APP = "https://apps.apple.com/us/app/meals/id1477376905";
const PLAY = "https://play.google.com/store/apps/details?id=example.meals";
const entry = (id, more = {}) => ({
  author: { uri: { label: "" }, name: { label: "sam" } },
  updated: { label: "2026-12-20T17:18:00-07:00" },
  "im:rating": { label: "2" },
  "im:version": { label: "1.9" },
  "im:voteCount": { label: "3" },
  id: { label: String(id) },
  title: { label: "Too many ads " },
  content: { label: "An ad after every recipe.", attributes: { type: "text" } },
  ...more,
});
const review = (more = {}) => ({ ...parseAppleReviews({ feed: { entry: entry(1) } })[0], ...more });

describe("the app a site announces", () => {
  it("is read from Apple's banner tag, however it is written", () => {
    for (const tag of [
      '<meta name="apple-itunes-app" content="app-id=570060128">',
      "<meta content='app-id=570060128, app-argument=https://acme.example/' name='apple-itunes-app' />",
      "<META NAME=apple-itunes-app CONTENT=app-id=570060128>",
    ])
      assert.equal(bannerAppUrl(`<head><meta charset="utf-8">${tag}</head>`), "https://apps.apple.com/us/app/id570060128", tag);
  });

  it("is nothing without the tag, or without a usable number in it", () => {
    for (const html of ["", "<p>apple-itunes-app app-id=570060128</p>", '<meta name="apple-itunes-app" content="app-id=">', '<meta name="description" content="app-id=570060128">', '<meta name="apple-itunes-app" content="app-id=1234567890123456">'])
      assert.equal(bannerAppUrl(html), null, html);
    // Stays fast on a page full of open tags
    const started = Date.now();
    assert.equal(bannerAppUrl("<meta ".repeat(200_000)), null);
    assert.ok(Date.now() - started < 1_000);
  });
});

describe("Apple's review feed", () => {
  it("asks for the newest reviews of one app, page by page", () => {
    assert.equal(
      appleReviewsUrl("1477376905", 2),
      "https://itunes.apple.com/us/rss/customerreviews/id=1477376905/sortBy=mostRecent/page=2/json",
    );
  });

  it("reads each review with its stars, day, author, version and votes", () => {
    assert.deepEqual(parseAppleReviews({ feed: { entry: [entry(7)] } }), [
      {
        review_id: "7",
        title: "Too many ads",
        text: "An ad after every recipe.",
        rating: 2,
        date: "2026-12-20",
        author: "sam",
        version: "1.9",
        helpful: 3,
        reply: "",
      },
    ]);
  });

  it("reads a feed with one review or none, and does not take another reply for an empty feed", () => {
    assert.equal(parseAppleReviews({ feed: { entry: entry(1) } }).length, 1);
    assert.deepEqual(parseAppleReviews({ feed: { updated: {} } }), []);
    for (const reply of [null, "", [], { error: "x" }, { feed: null }, { feed: "x" }])
      assert.equal(parseAppleReviews(reply), null);
  });

  it("does not make up stars, days or votes the feed leaves out", () => {
    const [bare] = parseAppleReviews({ feed: { entry: [{ content: { label: "ok" }, "im:rating": { label: "9" }, updated: 5 }] } });
    assert.deepEqual([bare.rating, bare.date, bare.helpful, bare.author], [null, "", 0, ""]);
  });

  it("keeps each review once, drops ones without words, and stops at the limit", () => {
    const rows = [review({ review_id: "1" }), review({ review_id: "1" }), review({ review_id: "2", title: "", text: "" }), review({ review_id: "3" }), review({ review_id: "" }), review({ review_id: "" })];
    assert.deepEqual(keepReviews(rows).map((r) => r.review_id), ["1", "3", "", ""]);
    assert.equal(keepReviews(rows, 2).length, 2);
  });
});

describe("the answer to store.reviews", () => {
  it("says how many were read, from when to when, and what they average, with the words in the records", () => {
    const answer = appReviewsAnswer(
      [
        { store: "app_store", url: APP, reviews: [review({ rating: 5, date: "2026-12-20" }), review({ rating: 2, date: "2026-11-02" }), review({ rating: null, date: "" })] },
        { store: "google_play", url: PLAY, reviews: [review({ review_id: "a/1", title: "", rating: 4, reply: "Fixed" })] },
      ],
      { observedOn: "2026-12-23" },
    );
    assert.equal(answer.status, "ok");
    assert.deepEqual(answer.value, [
      { store: "app_store", reviews: 3, rating: 3.5, from: "2026-11-02", to: "2026-12-20", url: APP },
      { store: "google_play", reviews: 1, rating: 4, from: "2026-12-20", to: "2026-12-20", url: PLAY },
    ]);
    assert.equal(
      answer.statement,
      "Read the latest 3 reviews on the US App Store, from 2026-11-02 to 2026-12-20, averaging 3.5 of 5 stars. " +
        "Read the latest 1 review on Google Play (US), from 2026-12-20, averaging 4 of 5 stars.",
    );
    assert.deepEqual(answer.evidence.map((e) => [e.url, e.source]), [[APP, "apps.apple.com"], [PLAY, "play.google.com"]]);
    assert.equal(answer.records.length, 4);
    assert.equal(answer.records[0].text, "Too many ads\n\nAn ad after every recipe.");
    assert.equal(answer.records[0].url, `${APP}?see-all=reviews`);
    assert.deepEqual([answer.records[3].url, answer.records[3].text, answer.records[3].reply], [`${PLAY}&reviewId=a%2F1`, "An ad after every recipe.", "Fixed"]);
  });

  it("tells a store that could not be read from one without reviews", () => {
    const at = { observedOn: "2026-12-23" };
    const half = appReviewsAnswer([{ store: "app_store", url: APP, reviews: [review()] }, { store: "google_play", url: PLAY, reviews: null }], at);
    assert.equal(half.status, "ok");
    assert.match(half.statement, /Reviews on Google Play \(US\) could not be read this time\.$/);

    const none = appReviewsAnswer([{ store: "app_store", url: APP, reviews: [] }], at);
    assert.deepEqual([none.status, none.value, none.records], ["not_found", [], []]);
    assert.equal(none.evidence[0].text, "Looked for written reviews on the US App Store on 2026-12-23: none found.");

    const unread = appReviewsAnswer([{ store: "google_play", url: PLAY, reviews: null, unread: "are not read by this server" }], at);
    assert.deepEqual([unread.status, unread.statement, unread.evidence], ["unread", "Reviews on Google Play (US) are not read by this server.", []]);
  });
});

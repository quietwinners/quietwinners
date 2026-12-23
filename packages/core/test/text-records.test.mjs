import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  appReviewsAnswer,
  canonicalParams,
  findPostQuote,
  hackerNewsSearchUrl,
  hasTextRecords,
  numberPosts,
  parseHackerNews,
  postEvidenceLine,
  postKeyOf,
  postPage,
  postsByRef,
  querySelectionProblems,
  textQuestions,
  unreadVideoHint,
  youtubeVideoId,
} from "../dist/index.js";

const VIDEO = "https://www.youtube.com/watch?v=DXXhDS9tc00";
const video = {
  kind: "post",
  platform: "youtube",
  url: VIDEO,
  date: "2026-11-02",
  title: "I tried Acme for a month",
  text: "I tried Acme for a month\n\nLinks below.",
  author: "Meal Lab",
  views: 12_300,
  likes: 400,
  comments: 57,
  captions: "automatic",
};
const said = (at, seconds, text) => ({
  kind: "transcript",
  platform: "youtube",
  url: `${VIDEO}&t=${seconds}s`,
  date: "2026-11-02",
  title: video.title,
  at,
  text,
  author: "Meal Lab",
  lang: "en",
  auto_captions: true,
  on: { url: VIDEO, title: video.title },
});
const comment = (id, text) => ({
  kind: "comment",
  platform: "youtube",
  url: `${VIDEO}&lc=${id}`,
  date: "2026-11-03",
  text,
  author: "viewer",
  likes: 9,
  on: { url: VIDEO, title: video.title },
});

describe("a video with what is said in it", () => {
  const read = numberPosts([video, said("0:00", 0, "Hi, this is Acme."), said("3:20", 200, "It costs ten dollars a week."), comment("UgxA", "Way too expensive")], 2);

  it("puts the transcript under the video, then the comments, and lists the video once", () => {
    const other = { ...video, url: "https://www.youtube.com/watch?v=EB_QAZbmRt4", title: "Another", text: "Another" };
    const page = postPage([...read, ...numberPosts([other], 3)], { index: true });
    assert.deepEqual(page.records.map((r) => r.ref), ["s2-1", "s2-2", "s2-3", "s2-4", "s3-1"]);
    assert.deepEqual(page.records[2], { ref: "s2-3", transcript_of: "s2-1", at: "3:20", text: "It costs ten dollars a week." });
    assert.equal(page.records[3].reply_to, "s2-1");
    // Stretches of the transcript are not comments
    assert.equal(page.records[0].comments_unread, 56);
    assert.equal(page.index.length, 2);
    assert.match(page.index[0], /^s2-1 \| youtube \| I tried Acme for a month \| 400 likes, 12300 views, 57 comments, 1 read \| 2026-11-02/);
    const rough = numberPosts([{ ...video, date: "2026", posted: "3 weeks before 2026-12-23" }, other], 4);
    const [line] = postPage(rough, { index: true }).index;
    assert.match(line, / \| 3 weeks before 2026-12-23 \| /);
    assert.equal(postPage(rough).records[0].posted, "3 weeks before 2026-12-23");
  });

  it("reads the whole video by its number, or one stretch by its own", () => {
    assert.deepEqual(postsByRef(read, ["s2-1"]).records.map((r) => r.ref), ["s2-1", "s2-2", "s2-3", "s2-4"]);
    const alone = postPage(postsByRef(read, ["s2-3"]).records).records;
    assert.deepEqual(alone, [{ ref: "s2-3", url: `${VIDEO}&t=200s`, at: "3:20", text: "It costs ten dollars a week." }]);
  });

  it("finds a quote in what is said, and cites the moment it is said", () => {
    const found = findPostQuote(read, "https://youtu.be/DXXhDS9tc00", "costs ten dollars a week");
    assert.equal(found.record.ref, "s2-3");
    const line = postEvidenceLine(found.record, { observedOn: "2026-12-23", quote: found.quote });
    assert.deepEqual([line.url, line.source_name, line.quote_lang, line.author], [`${VIDEO}&t=200s`, "youtube.com", "en", "Meal Lab"]);
  });

  it("names the video a comment is on in its evidence, and no page when that is not known", () => {
    const cite = (record) => postEvidenceLine(record, { observedOn: "2026-12-23" });
    const line = cite(read[3]);
    assert.deepEqual([line.title, line.author, line.url], [video.title, "viewer", `${VIDEO}&lc=UgxA`]);
    assert.equal(cite(read[0]).title, video.title);
    assert.ok(!("title" in cite({ ...read[3], on: { url: VIDEO } })));
  });

  it("says what a comment is on when its post is not there", () => {
    const [alone] = postPage([read[3]]).records;
    assert.deepEqual([alone.platform, alone.url, alone.on], ["youtube", `${VIDEO}&lc=UgxA`, video.title]);
  });
});

describe("links to what people wrote", () => {
  it("reads every spelling of a video link, and nothing else on the site", () => {
    for (const url of [VIDEO, `${VIDEO}&pp=x&list=y`, "https://youtu.be/DXXhDS9tc00?si=1", "https://m.youtube.com/watch?app=desktop&v=DXXhDS9tc00", "https://youtube.com/shorts/DXXhDS9tc00", "https://www.youtube.com/live/DXXhDS9tc00"])
      assert.equal(youtubeVideoId(url), "DXXhDS9tc00", url);
    for (const url of ["https://www.youtube.com/@acme", "https://www.youtube.com/embed/videoseries?list=PL1", "https://www.youtube.com/watch", "https://www.youtube.com/watch?v=short", "https://notyoutube.com/watch?v=DXXhDS9tc00", "x"])
      assert.equal(youtubeVideoId(url), null, url);
    assert.deepEqual(postKeyOf(`${VIDEO}&lc=UgxA`), { site: "youtube", thread: "DXXhDS9tc00", item: "UgxA" });
    assert.deepEqual(postKeyOf(`${VIDEO}&t=200s`), { site: "youtube", thread: "DXXhDS9tc00", item: "t=200s" });
  });

  it("counts every spelling of a video link as one query, and leaves other links as they are", () => {
    const asked = (url) => canonicalParams({ url }, { normalizeHost: (host) => host }).params.url;
    for (const url of [VIDEO, `${VIDEO}&t=30s`, "https://youtu.be/DXXhDS9tc00?si=1", "https://m.youtube.com/watch?app=desktop&v=DXXhDS9tc00#x"])
      assert.equal(asked(url), VIDEO, url);
    assert.equal(asked("https://www.youtube.com/@acme"), "https://www.youtube.com/@acme");
    assert.equal(asked("https://acme.example/pricing/#plans"), "https://acme.example/pricing");
  });

  it("reads links to TikTok videos, store pages and Trustpilot reviews", () => {
    const key = (url) => {
      const { site, thread, item } = postKeyOf(url) ?? {};
      return [site, thread, item].join(" ");
    };
    assert.equal(key("https://www.tiktok.com/@acme/video/7208694288929131818?lang=en"), "tiktok 7208694288929131818 7208694288929131818");
    assert.equal(key("https://www.tiktok.com/@acme/photo/7208694288929131818"), "tiktok 7208694288929131818 7208694288929131818");
    assert.equal(key("https://apps.apple.com/gb/app/meals/id1477376905?see-all=reviews"), "app_store 1477376905 1477376905");
    assert.equal(key("https://play.google.com/store/apps/details?id=example.meals&reviewId=a-1"), "google_play example.meals a-1");
    assert.equal(key("https://www.trustpilot.com/reviews/69b15dac"), "trustpilot reviews 69b15dac");
    assert.equal(key("https://uk.trustpilot.com/review/acme.example?page=2"), "trustpilot reviews acme.example");
    for (const url of ["https://www.tiktok.com/@acme", "https://apps.apple.com/us/developer/x", "https://play.google.com/store/apps/developer?id=x", "https://www.trustpilot.com/categories/food"])
      assert.equal(postKeyOf(url), null, url);
  });
});

describe("reviews", () => {
  const app = { store: "app_store", url: "https://apps.apple.com/us/app/id1477376905" };
  const row = (i) => ({ review_id: `${i}`, title: `Title ${i}`, text: `Words of review ${i}`, rating: (i % 5) + 1, date: "2026-12-20", author: `user${i}`, version: "1.2", helpful: i === 3 ? 4 : 0, reply: "" });
  const { records } = appReviewsAnswer([{ ...app, reviews: Array.from({ length: 60 }, (_, i) => row(i)) }], { observedOn: "2026-12-23" });
  const reviews = numberPosts(records, 1);

  it("are read in order without an index, each with its stars and without repeating the page address", () => {
    const page = postPage(reviews, { index: true, limit: 25 });
    assert.equal(page.index, undefined);
    assert.deepEqual([page.records.length, page.total, page.next, page.notShown], [25, 60, 25, []]);
    assert.deepEqual(page.records[3], { ref: "s1-4", platform: "app_store", app: "1477376905", date: "2026-12-20", author: "user3", rating: 4, version: "1.2", helpful: 4, text: "Title 3\n\nWords of review 3" });
    assert.ok(!("helpful" in page.records[4]) && !("url" in page.records[4]));
  });

  it("are read by number one by one, although they share one address", () => {
    assert.deepEqual(postsByRef(reviews, ["s1-2", "s1-9", "s1-2"]).records.map((r) => r.ref), ["s1-2", "s1-9"]);
    const found = findPostQuote(reviews, "https://apps.apple.com/us/app/meals/id1477376905", "words of review 41");
    assert.equal(found.record.ref, "s1-42");
    assert.equal(postEvidenceLine(found.record, { observedOn: "2026-12-23" }).source_name, "apps.apple.com");
  });
});

describe("asking for people's words", () => {
  it("knows which questions return them", () => {
    assert.deepEqual(textQuestions(), ["social.mentions", "store.reviews", "reviews_data.ratings"]);
    assert.ok(!hasTextRecords("traffic.rivals"));
  });

  it("takes items or refs, or neither to read what is already there", () => {
    const problems = (question, given) => querySelectionProblems(question, given).map((p) => p.path);
    assert.deepEqual(problems("store.reviews", {}), []);
    assert.deepEqual(problems("store.reviews", { refs: ["s1-1"] }), []);
    assert.deepEqual(problems("store.reviews", { items: [{}], refs: ["s1-1"] }), ["refs"]);
    assert.deepEqual(problems("traffic.rivals", {}), ["items"]);
    assert.deepEqual(problems("traffic.rivals", { refs: ["s1-1"] }), ["refs"]);
  });
});

describe("Hacker News", () => {
  it("searches for the exact words from a day on", () => {
    const url = new URL(hackerNewsSearchUrl("acme.example", { since: "2026-01-01" }));
    assert.deepEqual(
      [url.searchParams.get("query"), url.searchParams.get("typoTolerance"), url.searchParams.get("numericFilters"), url.searchParams.get("hitsPerPage")],
      ["acme.example", "false", "created_at_i>=1767225600", "25"],
    );
    assert.equal(new URL(hackerNewsSearchUrl("acme")).searchParams.get("numericFilters"), null);
  });

  it("reads posts and comments, and leaves out deleted ones", () => {
    const hits = [
      { objectID: "1", title: "Show HN: Acme &amp; friends", url: "https://acme.example", story_text: "I built it.<p>It&#x27;s <i>free</i>.", author: "sam", points: 12, num_comments: 3, created_at: "2026-11-02T10:00:00Z" },
      { objectID: "2", comment_text: "Works for me", story_id: 1, story_title: "Show HN: Acme", author: "kim", created_at_i: Date.UTC(2026, 10, 3, 10) / 1000 },
      { objectID: "3", title: "[dead]", created_at: "2026-11-03T10:00:00Z" },
      { title: "no id" },
      null,
    ];
    const found = parseHackerNews({ hits });
    assert.deepEqual(found, [
      { kind: "post", platform: "hacker_news", url: "https://news.ycombinator.com/item?id=1", date: "2026-11-02", text: "Show HN: Acme & friends\n\nI built it.\n\nIt's free.", author: "sam", title: "Show HN: Acme & friends", points: 12, comments: 3, link: "https://acme.example" },
      { kind: "comment", platform: "hacker_news", url: "https://news.ycombinator.com/item?id=2", date: "2026-11-03", text: "Works for me", author: "kim", on: { url: "https://news.ycombinator.com/item?id=1", title: "Show HN: Acme" } },
    ]);
    assert.deepEqual(postPage(numberPosts(found, 1)).records.map((r) => [r.ref, r.reply_to]), [["s1-1", undefined], ["s1-2", "s1-1"]]);
    assert.deepEqual(parseHackerNews({ hits: [] }), []);
    for (const reply of [null, {}, { hits: "x" }]) assert.equal(parseHackerNews(reply), null);
  });
});

describe("a quote that is not on a video's page", () => {
  it("says to read the video first, and nothing for other pages", () => {
    assert.match(unreadVideoHint("https://youtu.be/DXXhDS9tc00"), /query_data_source .*cite the ref/);
    for (const url of ["https://www.youtube.com/@acme", "https://acme.example/"]) assert.equal(unreadVideoHint(url), undefined);
  });
});

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  checkQueryItems,
  defaultRegistry,
  findPostQuote,
  isPostRef,
  lastPostQueryNo,
  numberPosts,
  postEvidenceLine,
  postExcerpt,
  postKeyOf,
  mentionsNotCovered,
  postPage,
  postsByRef,
  quotePlan,
  scopeRequirement,
} from "../dist/index.js";

const POST = "https://www.reddit.com/r/startups/comments/1abc2de/is_acme_worth_it/";
const posts = numberPosts(
  [
    {
      platform: "reddit",
      kind: "post",
      title: "Is Acme worth it?",
      text: "Is Acme worth it?\n\nI paid $49/month for Acme and cancelled after two weeks.",
      url: POST,
      author: "someone",
      date: "2026-11-02",
    },
    {
      platform: "reddit",
      kind: "comment",
      text: "Support never answered me \u2014 three emails, nothing.",
      url: `${POST}p49gp3m/`,
      author: "other",
      date: "2026-11-03",
    },
    { platform: "x", text: "acme just works", url: "https://x.com/fan/status/2135369220267610361" },
  ],
  3,
);

describe("numbers of posts", () => {
  it("numbers the records of a query and reads the last query number back", () => {
    assert.deepEqual(
      posts.map((post) => post.ref),
      ["s3-1", "s3-2", "s3-3"],
    );
    assert.equal(lastPostQueryNo(posts), 3);
    assert.equal(lastPostQueryNo([]), 0);
    // Numbering again replaces the old number instead of stacking a second one
    assert.equal(numberPosts(posts, 4)[0].ref, "s4-1");
    for (const ref of ["s1-1", "s12-250"]) assert.ok(isPostRef(ref), ref);
    for (const ref of ["s0-1", "s1-0", "s1", "e12", "q1", "s1-1a", "S1-1"]) {
      assert.ok(!isPostRef(ref), ref);
    }
  });

  it("keeps a long post whole and quotes a citation of it short", () => {
    const [long] = numberPosts([{ url: POST, text: `${"word ".repeat(3000)}` }], 1);
    assert.equal(long.text.length, 10_000);
    const excerpt = postExcerpt(long);
    assert.ok(excerpt.length <= 300 && excerpt.endsWith("word"), excerpt.slice(-20));
    assert.ok(long.text.startsWith(excerpt));
  });
});

describe("a page of posts", () => {
  const thread = (n, patch = {}) => ({
    kind: "post",
    platform: "reddit",
    community: "saas",
    url: `https://www.reddit.com/r/saas/comments/t${n}/a_title/`,
    title: `Post ${n}`,
    text: `Post ${n}\n\nBody ${n}.`,
    author: `poster${n}`,
    date: "2026-11-02",
    score: 40 + n,
    comments: 12,
    ...patch,
  });
  const reply = (n, id, words = `Reply ${id}.`) => ({
    kind: "comment",
    platform: "reddit",
    url: `https://www.reddit.com/r/saas/comments/t${n}/a_title/${id}/`,
    text: words,
    author: `replier-${id}`,
    date: "2026-11-03",
    score: 3,
    on: { url: thread(n).url, title: `Post ${n}` },
  });
  const search = numberPosts([thread(1), thread(2), thread(3), reply(1, "c1"), reply(1, "c2"), reply(3, "c3")], 1);

  it("gives whole posts with their comments under them, short number first, and one index line per post", () => {
    const page = postPage(search, { index: true });
    assert.deepEqual(page.records.map((r) => r.ref), ["s1-1", "s1-4", "s1-5", "s1-2", "s1-3", "s1-6"]);
    for (const record of page.records) assert.equal(Object.keys(record)[0], "ref");
    assert.equal(page.records[1].reply_to, "s1-1");
    assert.equal(page.records[0].comments_unread, 10);
    assert.equal(page.index.length, 3);
    assert.equal(page.index[0], "s1-1 | reddit saas | Post 1 | 41 points, 12 comments, 2 read | 2026-11-02 | 15 characters");
    assert.equal(page.next, null);
    assert.deepEqual(page.notShown, []);
  });

  it("cuts pages by size without cutting a post, and never repeats or drops one", () => {
    const long = numberPosts(
      Array.from({ length: 9 }, (_, i) => thread(i, { text: `Post ${i} ${"word ".repeat(1900)}`, comments: null })),
      2,
    );
    const seen = [];
    let from = 0;
    let pages = 0;
    while (from !== null) {
      const page = postPage(long, { from, index: true });
      assert.ok(JSON.stringify(page.records).length < 31_000);
      assert.equal(page.index !== undefined, from === 0);
      for (const r of page.records) assert.equal(r.text.length, long.find((x) => x.ref === r.ref).text.length);
      if (page.next !== null) assert.deepEqual(page.notShown, long.slice(page.next).map((r) => r.ref));
      seen.push(...page.records.map((r) => r.ref));
      from = page.next;
      pages += 1;
    }
    assert.deepEqual(seen, long.map((r) => r.ref));
    assert.ok(pages > 1);
    // One post larger than a page still comes whole; in a small share of a page the index stands in for it
    assert.equal(postPage(long, { maxChars: 10 }).records.length, 1);
    const alone = postPage(long.slice(0, 1), { maxChars: 10, index: true });
    assert.deepEqual([alone.records.length, alone.index.length, alone.next], [0, 1, 0]);
  });

  it("reads posts by number with every comment any query read, once each", () => {
    const reread = numberPosts([thread(1), reply(1, "c1"), reply(1, "c9", "Only in the thread.")], 2);
    const all = [...search, ...reread];
    const { records, unknown } = postsByRef(all, ["s1-1", "s2-1", "s1-6", "s9-9"]);
    assert.deepEqual(records.map((r) => r.ref), ["s1-1", "s1-4", "s1-5", "s2-3", "s1-6"]);
    assert.deepEqual(unknown, ["s9-9"]);
    // Asking for all of them: a thread two searches found counts once, with the comments of both
    assert.deepEqual(postsByRef(all, all.map((r) => r.ref)).records.map((r) => r.ref), ["s1-1", "s1-4", "s1-5", "s2-3", "s1-2", "s1-3", "s1-6"]);
    // A comment asked for alone keeps its own address, because its post is not on the page
    assert.match(postPage(postsByRef(all, ["s1-6"]).records).records[0].url, /c3/);
  });

  it("says what a search did not look at, and nothing about a thread read by its address", () => {
    assert.equal(
      mentionsNotCovered({ query: "acme", platform: "reddit", since: "2026-01-01" }, 25),
      "Only Reddit was searched, not X or Hacker News, from 2026-01-01 on, and posts further down the results were not read.",
    );
    assert.match(mentionsNotCovered({ query: "acme", platform: "x" }, 0), /with these exact words\.$/);
    assert.equal(mentionsNotCovered({ url: thread(1).url }, 9), null);
  });
});

describe("quotes from posts", () => {
  it("reads every spelling of a post link", () => {
    const same = { site: "reddit", thread: "1abc2de", item: "1abc2de" };
    for (const url of [
      POST,
      "https://old.reddit.com/r/startups/comments/1abc2de/is_acme_worth_it?utm_source=share",
      "https://reddit.com/comments/1abc2de",
      "https://www.reddit.com/gallery/1abc2de",
      "https://redd.it/1abc2de",
    ]) {
      assert.deepEqual(postKeyOf(url), same, url);
    }
    assert.deepEqual(postKeyOf(`${POST}p49gp3m/`), { ...same, item: "p49gp3m" });
    assert.deepEqual(postKeyOf("https://twitter.com/i/web/status/2135369220267610361"), {
      site: "x",
      thread: "2135369220267610361",
      item: "2135369220267610361",
    });
    assert.deepEqual(postKeyOf("https://news.ycombinator.com/item?id=42"), {
      site: "hacker_news",
      thread: "42",
      item: "42",
    });
    for (const url of ["https://www.reddit.com/r/startups/", "https://x.com/fan", "https://acme.example/comments/1", "not a link"]) {
      assert.equal(postKeyOf(url), null, url);
    }
  });

  it("finds a quote in the post or in a comment under it, and nowhere else", () => {
    const inPost = findPostQuote(posts, "https://old.reddit.com/comments/1abc2de", "cancelled after two weeks");
    assert.equal(inPost.record.ref, "s3-1");
    // The dash and the spacing are written differently from the comment
    const inComment = findPostQuote(posts, POST, "never answered me - three  emails");
    assert.equal(inComment.record.ref, "s3-2");
    assert.equal(inComment.quote, "never answered me \u2014 three emails");
    assert.equal(findPostQuote(posts, POST, "acme just works"), null);
    assert.equal(findPostQuote(posts, POST, "they refunded me at once"), null);
    assert.equal(findPostQuote(posts, "https://acme.example/", "acme just works"), null);
  });

  it("turns a cited record into an evidence line", () => {
    assert.deepEqual(postEvidenceLine(posts[1], { observedOn: "2026-12-23" }), {
      kind: "quote",
      quote: "Support never answered me \u2014 three emails, nothing.",
      verbatim: true,
      author: "other",
      source_name: "reddit.com",
      url: `${POST}p49gp3m/`,
      visibility: "public",
      published_at: "2026-11-03",
      observed_at: "2026-12-23",
    });
  });
});

describe("querying posts", () => {
  const reg = defaultRegistry();
  const problems = (item) => checkQueryItems(reg, "social.mentions", [item]).map((p) => p.path);

  it("takes a search or a single post link, not a mix", () => {
    assert.deepEqual(problems({ query: "acme", platform: "reddit", since: "2026-01-01" }), []);
    assert.deepEqual(problems({ url: POST }), []);
    assert.deepEqual(problems({ query: "acme", platform: "reddit" }), ["items[0].since"]);
    assert.deepEqual(problems({ url: POST, query: "acme" }), ["items[0].query"]);
    const [missing] = checkQueryItems(reg, "social.mentions", [{ query: "acme", platform: "x" }]);
    assert.match(missing.problem, /or url alone/);
    // Questions without an alternative read as before
    const [rival] = checkQueryItems(reg, "traffic.rivals", [{}]);
    assert.equal(rival.problem, "required by traffic.rivals");
  });

  it("quotes a full teardown for the searches it makes, and other modes for a few", () => {
    const prices = { version: "test", data: {}, judgments: {} };
    for (const q of reg.questions.values()) if (q.kind === "data") prices.data[q.id] = 5;
    for (const unit of ["revenue", "engine"]) prices.judgments[unit] = { quick: 0, deep: 0 };
    const quoted = (mode) => {
      const scope = scopeRequirement(reg, { mode, focus: [] }, { browser: true, subagents: true });
      const delta = { required: scope.required, background: new Map() };
      const quote = quotePlan(reg, scope, delta, prices, undefined, mode);
      return quote.onDemand.find((o) => o.question === "social.mentions")?.quoteItems;
    };
    assert.equal(quoted("full"), 36);
    assert.equal(quoted("find-a-direction"), 2);
  });
});

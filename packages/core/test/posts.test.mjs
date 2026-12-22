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
  previewPost,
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

  it("keeps a long post whole and shows a preview of it", () => {
    const [long] = numberPosts([{ url: POST, text: `${"word ".repeat(3000)}` }], 1);
    assert.equal(long.text.length, 10_000);
    assert.equal(previewPost(long).text.length, 300);
    assert.equal(previewPost(posts[0]), posts[0]);
    const excerpt = postExcerpt(long);
    assert.ok(excerpt.length <= 300 && excerpt.endsWith("word"), excerpt.slice(-20));
    assert.ok(long.text.startsWith(excerpt));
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

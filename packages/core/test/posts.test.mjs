import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  canonicalParams,
  checkFinding,
  checkQueryItems,
  defaultRegistry,
  evidenceInfo,
  isPostRef,
  lastPostQueryNo,
  numberPosts,
  postEvidenceLine,
  postExcerpt,
  postKeyOf,
  mentionsNotCovered,
  postPage,
  postsByRef,
  quotedPostLine,
  quotePlan,
  scopeRequirement,
  seenBefore,
  shownQuote,
  sourceQuote,
  withOwnNumbers,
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

  it("puts its own numbers on texts another server numbered, and none on a text it never saved", () => {
    const theirs = numberPosts(posts, 9).map((post) => ({ ...post }));
    const excerpt = { ...posts[0], ref: "s1-1", search_excerpt: true };
    const again = numberPosts(posts.slice(0, 2), 5);
    assert.deepEqual(
      withOwnNumbers(theirs, [excerpt, ...posts, ...again]).map(({ ref, text }) => [ref, text]),
      posts.map(({ ref, text }) => [ref, text]),
    );
    const [unknown] = withOwnNumbers([{ ref: "s3-1", platform: "x", text: "new", url: "https://x.com/fan/status/77" }], posts);
    assert.deepEqual(unknown, { platform: "x", text: "new", url: "https://x.com/fan/status/77" });
    // Comments that share the address of their thread are told apart by their words
    const thread = { on: { url: POST }, url: POST, platform: "reddit", kind: "comment" };
    const replies = numberPosts([{ ...thread, author: "a", text: "Yes." }, { ...thread, author: "b", text: "No." }], 6);
    assert.deepEqual(withOwnNumbers([{ ...thread, ref: "s1-9", author: "b", text: " No. " }], replies).map((r) => r.ref), ["s6-2"]);
  });

  it("cuts the text of a post at a word, and never inside an emoji", () => {
    const [long] = numberPosts([{ url: POST, text: `${"word ".repeat(3000)}` }], 1);
    assert.equal(long.text.length, 10_000);
    const start = postExcerpt(long, 300);
    assert.ok(start.text.length <= 300 && start.text.endsWith("word"), start.text.slice(-20));
    assert.ok(long.text.startsWith(start.text));
    assert.equal(start.cut, true);
    const startOf = (text) => postExcerpt(numberPosts([{ url: POST, text }], 1)[0], 300);
    assert.deepEqual(startOf(`${"a".repeat(299)}\u{1F923}${"z".repeat(40)}`), { text: "a".repeat(299), cut: true });
    assert.deepEqual(startOf(`x${"\u{1F923}".repeat(200)}`), { text: `x${"\u{1F923}".repeat(149)}`, cut: true });
    assert.deepEqual(startOf("\u{1F923}".repeat(150)), { text: "\u{1F923}".repeat(150), cut: false });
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

  it("cuts a long title in its index line without halving an emoji, and leaves other titles as they are", () => {
    const LAUGH = "\u{1F923}";
    const titleIn = (title) =>
      postPage(numberPosts([thread(1, { title, text: "Body." }), thread(2)], 1), { index: true }).index[0].split(" | ")[2];
    // The line keeps 89 characters of the title, and here the 89th is the first half of the emoji
    assert.equal(titleIn(`${"a".repeat(88)}${LAUGH}${"z".repeat(20)}`), `${"a".repeat(88)}\u2026`);
    assert.equal(titleIn(`${"a".repeat(87)}${LAUGH}${"z".repeat(20)}`), `${"a".repeat(87)}${LAUGH}\u2026`);
    assert.equal(titleIn(LAUGH.repeat(60)), `${LAUGH.repeat(44)}\u2026`);
    assert.equal(titleIn(LAUGH.repeat(45)), LAUGH.repeat(45));
    const plain = "How we got our first hundred customers without spending a cent on ads";
    assert.equal(titleIn(plain), plain);
    assert.equal(titleIn("c".repeat(90)), "c".repeat(90));
    assert.equal(titleIn("c".repeat(91)), `${"c".repeat(89)}\u2026`);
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
    assert.deepEqual(postsByRef(all, null), postsByRef(all, all.map((r) => r.ref)));
    // A comment asked for alone keeps its own address, because its post is not on the page
    assert.match(postPage(postsByRef(all, ["s1-6"]).records).records[0].url, /c3/);
  });

  it("counts a text read twice once, in the copy that says more", () => {
    const x = (id) => `https://x.com/fan/status/${id}`;
    const parent = { platform: "x", text: "acme?", url: x(1) };
    const reply = { platform: "x", text: "It works", url: x(2), on: { url: x(1) } };
    const bare = (words) => ({ platform: "reddit", text: words, url: POST, on: { url: POST } });
    const excerpt = { platform: "reddit", text: "Is Acme worth it? ... two weeks, and then some more words", url: POST, search_excerpt: true };
    const all = [
      ...numberPosts([parent, reply, excerpt], 1),
      ...numberPosts([parent, reply, posts[0], bare("First"), bare("Second")], 2),
      ...numberPosts([bare("First")], 3),
    ];
    assert.deepEqual(postsByRef(all, null).records.map((r) => r.ref), ["s1-1", "s1-2", "s2-3", "s2-4", "s2-5"]);
    // The copy asked for is the copy given
    assert.deepEqual(postsByRef(all, ["s1-3"]).records.map((r) => r.ref), ["s1-3", "s2-4", "s2-5"]);
    assert.deepEqual(postsByRef(all, ["s1-1", "s2-2"]).records.map((r) => r.ref), ["s1-1", "s2-2"]);
  });

  it("says what a search did not look at, and nothing about a thread read by its address", () => {
    assert.equal(
      mentionsNotCovered({ query: "acme", platform: "reddit", since: "2026-01-01" }, 25),
      "Only Reddit was searched, not X, YouTube, TikTok or Hacker News, from 2026-01-01 on, and posts further down the results were not read.",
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

  /** The quote and its mark, as a finding that cites this record stores them. */
  const cite = (record) => {
    const { quote, quote_cut } = postEvidenceLine(numberPosts([{ url: POST, ...record }], 1)[0], { observedOn: "2026-12-23" });
    return { quote, quote_cut };
  };
  const under = { on: { url: POST }, url: `${POST}p49gp3m/` };
  const sentences = (n) => Array.from({ length: n }, (_, i) => `Sentence number ${i + 1} of the text.`).join(" ");

  it("quotes comments, reviews and short posts whole, so the words a finding rests on are in there", () => {
    const long = sentences(60);
    assert.ok(long.length > 1_900);
    for (const record of [
      { ...under, kind: "comment", platform: "reddit" },
      { ...under, kind: "comment", platform: "hacker_news" },
      { kind: "review", platform: "app_store", url: "https://apps.apple.com/us/app/id1477376905" },
    ])
      assert.deepEqual(cite({ ...record, text: long }), { quote: long, quote_cut: undefined }, record.kind);
    const short = sentences(29);
    assert.ok(short.length > 900 && short.length <= 1_000);
    assert.deepEqual(cite({ kind: "post", platform: "reddit", text: short }), { quote: short, quote_cut: undefined });
  });

  it("marks a long post as cut, and leaves the quote itself in the words of the post", () => {
    const long = sentences(60);
    for (const record of [{ kind: "post", platform: "reddit" }, { ...under, kind: "transcript", platform: "youtube" }]) {
      const { quote, quote_cut } = cite({ ...record, text: long });
      assert.equal(quote_cut, true, record.kind);
      assert.ok(quote.length > 900 && quote.length <= 1_000, String(quote.length));
      assert.ok(long.startsWith(`${quote} `), quote.slice(-30));
    }
    // A text that reached the server already cut, and what a web search showed of a page, wherever it ends
    const part = { quote: "Is Acme worth it? Two weeks in, I", quote_cut: true };
    assert.deepEqual(cite({ platform: "reddit", text: `${part.quote}\u2026` }), part);
    assert.deepEqual(cite({ platform: "reddit", text: part.quote, search_excerpt: true }), part);
  });

  it("shows a cut quote with an ellipsis wherever a report or an agent reads it", () => {
    const line = { kind: "quote", quote: "I used to love it, but", url: POST };
    assert.equal(shownQuote({ ...line, quote_cut: true }), "I used to love it, but\u2026");
    assert.equal(evidenceInfo({ ...line, quote_cut: true }).quote, "I used to love it, but\u2026");
    assert.equal(evidenceInfo(line).quote, line.quote);
    assert.equal(shownQuote({ kind: "observation", steps: ["Opened it"] }), null);
  });

  it("keeps all of a long post beside the part it shows, and nothing twice of a short one", () => {
    const long = `${sentences(60)}\n\nMost people make one label and never come back.`;
    for (const record of [{ kind: "post", platform: "x" }, { ...under, kind: "transcript", platform: "youtube" }]) {
      const line = postEvidenceLine(numberPosts([{ url: POST, ...record, text: long }], 1)[0], { observedOn: "2026-12-23" });
      assert.equal(line.whole_text, long, record.kind);
      assert.ok(line.quote.length <= 1_000 && line.passage === undefined, record.kind);
      // Room for a part of it, and for all of it
      assert.equal(shownQuote(line), `${line.quote}\u2026`);
      assert.equal(sourceQuote(line), long);
    }
    for (const record of [{ kind: "post", platform: "x", text: sentences(29) }, { ...under, kind: "comment", platform: "reddit", text: long }]) {
      const line = postEvidenceLine(numberPosts([{ url: POST, ...record }], 1)[0], { observedOn: "2026-12-23" });
      assert.equal("whole_text" in line, false, record.kind);
      assert.equal(sourceQuote(line), record.text);
    }
    // A post too long to keep says that it goes on
    const [kept] = numberPosts([{ url: POST, platform: "reddit", text: "word ".repeat(3_000) }], 1);
    assert.equal(kept.text.length, 10_000);
    assert.ok(kept.text.endsWith("\u2026"));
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

describe("quoting one passage of a post", () => {
  const X = "https://x.com/acme/status/2135369220267610361";
  const UPDATE = `Acme update. MRR: $1,201.\n\n${"Nothing much happened this week. ".repeat(40)}\n\nWhat still doesn't work: most people make one label and never come back. That's the next problem.`;
  const read = numberPosts(
    [
      { platform: "x", kind: "post", text: UPDATE, url: X, author: "acme", date: "2026-10-14", title: "Acme on X" },
      { platform: "reddit", kind: "post", title: "Is Acme worth it?", text: "Is Acme worth it?", url: POST, author: "someone" },
      { platform: "reddit", kind: "comment", text: "They never refunded me, and I asked twice.", url: `${POST}p49gp3m/`, on: { url: POST, title: "Is Acme worth it?" }, author: "other" },
      { platform: "reddit", kind: "post", text: "I moved to Bravo because", search_excerpt: true, url: "https://www.reddit.com/r/startups/comments/9zz9/bravo/" },
      { platform: "x", kind: "post", text: "Acme is fine, but\u2026", url: "https://x.com/fan/status/7" },
    ],
    3,
  );
  const cite = (over) => quotedPostLine({ ref: "s3-1", url: X, quote: "most people make one label and never come back", ...over }, read, { observedOn: "2026-12-23" });

  it("shows the words quoted from far down a long post, with all of the post behind them", () => {
    assert.ok(UPDATE.indexOf("most people") > 1_000);
    const { post, line } = cite();
    assert.equal(post.ref, "s3-1");
    assert.deepEqual(line, {
      kind: "quote",
      quote: "most people make one label and never come back",
      quote_cut_before: true,
      quote_cut: true,
      passage: true,
      whole_text: UPDATE,
      verbatim: true,
      title: "Acme on X",
      author: "acme",
      source_name: "x.com",
      url: X,
      visibility: "public",
      published_at: "2026-10-14",
      observed_at: "2026-12-23",
    });
    const shown = "\u2026most people make one label and never come back\u2026";
    // Everywhere a reader or an agent meets it, it is these words
    assert.deepEqual([shownQuote(line), sourceQuote(line), evidenceInfo(line).quote], [shown, shown, shown]);
    assert.equal(evidenceInfo(line).source_text, UPDATE);
    // At either end of the post only one side goes on
    assert.equal(shownQuote(cite({ quote: "Acme update. MRR: $1,201." }).line), "Acme update. MRR: $1,201. \u2026");
    assert.equal(shownQuote(cite({ quote: "That's the next problem." }).line), "\u2026That's the next problem.");
  });

  it("knows the post by its address as well, whatever the quote is called and however the link is written", () => {
    for (const [ref, url] of [["q1", X], ["q1", "https://twitter.com/i/web/status/2135369220267610361?s=20"]]) {
      const { post, line } = cite({ ref, url });
      assert.deepEqual([post.ref, line.url, line.author], ["s3-1", X, "acme"], url);
    }
    // Words of a comment under the post, sent with the address of the post
    for (const ref of ["q1", "s3-2"]) {
      const { post, line } = cite({ ref, url: POST, quote: "They never refunded me" });
      assert.deepEqual([post.ref, line.url, line.author, line.title], ["s3-3", `${POST}p49gp3m/`, "other", "Is Acme worth it?"], ref);
    }
  });

  it("says that a post does not have the words, with what it does say", () => {
    const { problem } = cite({ quote: "most people make two labels and never come back" });
    assert.match(problem, /^s3-1 does not have these words\. It says: ".*most people make one label and never come back.*"\. Copy the quote from there$/);
    assert.match(cite({ quote: "Everybody pays for the yearly plan" }).problem, /^s3-1 does not have these words\. Copy the quote from its text, which `query_data_source` gives whole by `refs`$/);
  });

  it("leaves a quote as it was sent where no post that was read can say anything about it", () => {
    for (const [why, over] of [
      ["the post was opened on its own, and may show more than was fetched", { ref: "q1", quote: "A reply nobody fetched" }],
      ["a web page", { ref: "q1", url: "https://acme.example/pricing" }],
      ["a number the agent gave to something else", { ref: "s3-1", url: "https://acme.example/pricing", quote: "Pro is $19" }],
      ["a post nobody read", { ref: "q1", url: "https://x.com/fan/status/1" }],
      ["only what a web search showed of it", { ref: "s3-4", url: "https://www.reddit.com/r/startups/comments/9zz9/bravo/", quote: "Bravo exports to PDF" }],
      ["a text that came cut", { ref: "s3-5", url: "https://x.com/fan/status/7", quote: "but the export is slow" }],
    ])
      assert.equal(cite(over), null, why);
  });

  it("stores a post quoted whole like one cited by its number", () => {
    const whole = quotedPostLine({ ref: "q1", url: `${POST}p49gp3m/`, quote: "They never refunded me, and I asked twice." }, read, { observedOn: "2026-12-23" });
    assert.deepEqual(whole.line, postEvidenceLine(read[2], { observedOn: "2026-12-23" }));
  });
});

describe("answering what users say", () => {
  const reg = defaultRegistry();
  const question = reg.questions.get("usage.voices");
  const answer = (overrides = {}) => ({
    finding_id: "v1",
    question: "usage.voices",
    level: "deep",
    status: "not_found",
    statement: "No one writes about it.",
    search_scope: { source_types: [...question.sources] },
    sub_items: question.subItems.map((id) => ({ id, status: "not_found", answer: "Nothing found." })),
    ...overrides,
  });
  const check = (finding, context = {}) =>
    checkFinding(question, finding, {
      index: 0,
      evidence: () => ({ found: false }),
      candidateIds: null,
      postsSearched: true,
      ...context,
    });

  it("takes an answer before anyone searched for posts, and says to search for them", () => {
    const unsearched = check(answer(), { postsSearched: false });
    assert.equal(unsearched.accepted, true);
    assert.deepEqual(unsearched.reminders.map(({ code, path }) => [code, path]), [["POSTS_NOT_SEARCHED", "findings[0]"]]);
    assert.match(unsearched.reminders[0].problem, /Search `social\.mentions` with `query_data_source`/);
    // Nothing to say once they were searched, for a quick answer, or where the question does not apply
    assert.deepEqual(check(answer()), { accepted: true });
    const quick = answer({ level: "quick", sub_items: undefined });
    assert.deepEqual(check(quick, { postsSearched: false }), { accepted: true });
    const none = answer({ status: "not_applicable", reason: "The product is not out yet." });
    assert.deepEqual(check(none, { postsSearched: false }), { accepted: true });
    // The reminder never saves an answer that has something wrong with it
    assert.equal(check(answer({ search_scope: undefined }), { postsSearched: false }).accepted, false);
  });

  it("says a post number nobody gave is wrong in the finding, and counts it", () => {
    const wrong = check(answer({ status: "supported", claim_type: "verified", value: [], evidence: ["s9-1"] }));
    const [problem] = wrong.problems.filter((p) => p.path.endsWith("evidence[0]"));
    assert.match(problem.problem, /cite a ref that query_data_source gave/);
    assert.equal(wrong.counted, true);
  });
});

describe("querying posts", () => {
  const reg = defaultRegistry();
  const problems = (item) => checkQueryItems(reg, "social.mentions", [item]).map((p) => p.path);

  it("sends a search in the case it was written in: OR in small letters is just a word on X", () => {
    const sent = (item) => canonicalParams(item, { normalizeHost: (host) => host }).params;
    assert.equal(sent({ query: '  "Acme Labels"  (refund OR cancel)\n' }).query, '"Acme Labels" (refund OR cancel)');
    // What is looked up by name is the same in any case
    assert.deepEqual(sent({ keyword: "Label  Maker", name: "Acme Inc" }), { keyword: "label maker", name: "acme inc" });
  });

  it("says how many posts of a search were here before it", () => {
    const x = (id, more) => ({ platform: "x", kind: "post", text: "acme", url: `https://x.com/fan/status/${id}`, ...more });
    const reply = { platform: "reddit", kind: "comment", text: "Yes.", url: `${POST}c1/`, on: { url: POST } };
    const onHackerNews = { platform: "hacker_news", kind: "comment", text: "Yes.", url: "https://news.ycombinator.com/item?id=7", on: { url: "https://news.ycombinator.com/item?id=6" } };
    const known = ["https://twitter.com/i/web/status/1", "https://x.com/fan/status/2", `${POST}c1/`, POST, onHackerNews.url];
    assert.equal(seenBefore([x(8), x(9)], known), null);
    assert.equal(seenBefore([], known), null);
    assert.equal(seenBefore([x(1), x(2), x(9)], known), "2 of these 3 posts were here already, from earlier searches for this site.");
    assert.equal(seenBefore([x(1), x(2)], known), "All 2 posts were here already, from earlier searches for this site. Search from another angle, or stop.");
    assert.match(seenBefore([x(2)], known), /^The one post found was here already/);
    // Comments that came along with a post are not results of the search; on Hacker News they are
    assert.equal(seenBefore([x(9), reply], known), null);
    assert.match(seenBefore([x(9), onHackerNews], known), /^1 of these 2 posts was here already/);
  });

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

  it("quotes full and direction-finding teardowns for the searches they make, and other scopes for a few", () => {
    const prices = { version: "test", data: {}, judgments: {} };
    for (const q of reg.questions.values()) if (q.kind === "data") prices.data[q.id] = 5;
    for (const unit of ["revenue", "engine"]) prices.judgments[unit] = { quick: 0, deep: 0 };
    const quoted = (mode, focus = []) => {
      const scope = scopeRequirement(reg, { mode, focus }, { browser: true, subagents: true });
      const delta = { required: scope.required, background: new Map() };
      const quote = quotePlan(reg, scope, delta, prices, undefined, mode);
      return quote.onDemand.find((o) => o.question === "social.mentions")?.quoteItems;
    };
    assert.equal(quoted("full"), 36);
    assert.equal(quoted("find-a-direction"), 36);
    assert.equal(quoted(null, ["how-big-is-demand"]), 2);
  });
});

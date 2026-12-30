// What stays in an agent's context to the end is kept to what it needs: the index of posts, and the
// open questions of its own card.
import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  decodeCursor,
  defaultRegistry,
  foldNotes,
  listPosts,
  numberPosts,
  openForCard,
  planDelta,
  quotePlan,
  readPosts,
  scopeRequirement,
  zeroPriceList,
} from "../dist/index.js";

const post = (id, text) => ({
  platform: "reddit",
  kind: "post",
  title: `Post ${id}`,
  text,
  url: `https://www.reddit.com/r/startups/comments/${id}/title/`,
  date: "2026-12-01",
});

describe("everything a question fetched", () => {
  test("many posts come as their index alone, to pick numbers from", () => {
    const all = numberPosts(Array.from({ length: 40 }, (_, i) => post(`p${i}`, `Post p${i} ${"word ".repeat(80)}`)), 1);
    const page = listPosts(all);
    assert.equal(page.index.length, 40);
    assert.match(page.index[7], /^s1-8 \| reddit \| Post p7 /);
    assert.deepEqual([page.records, page.notShown, page.next, page.total], [[], [], null, 40]);
  });

  test("an index longer than a page goes on at the cursor, and names every post once", () => {
    const all = numberPosts(Array.from({ length: 700 }, (_, i) => post(`p${i}`, `Post p${i} ${"word ".repeat(80)}`)), 1);
    const lines = [];
    let from = 0;
    let pages = 0;
    while (from !== null) {
      const page = listPosts(all, { from });
      assert.ok(page.index.join("").length <= 30_000);
      lines.push(...page.index);
      from = page.next;
      pages += 1;
    }
    assert.ok(pages > 1);
    assert.deepEqual(lines.map((l) => l.split(" | ")[0]), all.map((p) => p.ref));
  });

  test("a few short posts come whole: asking for them by number would only take another turn", () => {
    const few = listPosts(numberPosts([post("a", "Post a works."), post("b", "Post b broke.")], 1));
    assert.deepEqual(few.records.map((r) => r.text), ["Post a works.", "Post b broke."]);
    assert.equal(few.index.length, 2);
    // One post has nothing to pick from, however long it is
    const one = listPosts(numberPosts([post("c", "long ".repeat(1900))], 1));
    assert.equal(one.records.length, 1);
    assert.equal(one.index, undefined);
  });

  test("reviews are read in order, page by page", () => {
    const review = (i) => ({ platform: "trustpilot", kind: "review", rating: 1, text: `${i} ${"bad ".repeat(150)}`, url: "https://www.trustpilot.com/review/a.example" });
    const page = listPosts(numberPosts(Array.from({ length: 80 }, (_, i) => review(i)), 1), { limit: 25 });
    assert.equal(page.index, undefined);
    assert.equal(page.records.length, 25);
    assert.equal(page.next, 25);
  });
});

describe("posts that searches for the site brought", () => {
  const found = (id, label, more = {}) => ({ ...post(id, `Post ${id} ${"word ".repeat(80)}`), matched_by: label, ...more });
  const many = (n, label) => Array.from({ length: n }, (_, i) => found(`${label[0]}${i}`, label));
  const refsIn = (page) => page.index.map((line) => line.split(" | ")[0]);
  const refsOf = (posts) => posts.map((p) => p.ref);
  /** Every page, following the cursor from the first one. */
  const pagesOf = (all) => {
    const pages = [listPosts(all)];
    while (pages.at(-1).next !== null) pages.push(listPosts(all, { from: pages.at(-1).next }));
    return pages;
  };

  test("the first page ends with those tied to the site and counts the rest, which the next one lists", () => {
    const all = numberPosts([...many(9, "address"), ...many(3, "maybe name Acme"), ...many(90, "nothing")], 1);
    const [first, rest, ...more] = pagesOf(all);
    assert.deepEqual(refsIn(first), refsOf(all.slice(0, 12)));
    assert.deepEqual([first.records, first.untied, first.total], [[], 90, 102]);
    assert.deepEqual(refsIn(rest), refsOf(all.slice(12)));
    assert.equal(rest.untied, undefined);
    assert.deepEqual(more, []);
  });

  test("no page mixes the two, and every post is listed once", () => {
    const all = numberPosts([...many(500, "name Acme"), ...many(400, "nothing")], 1);
    const pages = pagesOf(all);
    assert.ok(pages.length >= 4, String(pages.length));
    assert.deepEqual(pages.flatMap(refsIn), refsOf(all));
    for (const page of pages) assert.equal(new Set(page.index.map((line) => line.endsWith("matched by nothing"))).size, 1);
    assert.deepEqual(pages.map((page) => page.untied).filter(Boolean), [400]);
  });

  test("with nothing tied to the site the first page only says how many there are", () => {
    const all = numberPosts(many(40, "nothing"), 1);
    const [first, rest] = pagesOf(all);
    assert.deepEqual([first.index, first.records, first.untied, first.next], [undefined, [], 40, 0]);
    assert.deepEqual(refsIn(rest), refsOf(all));
  });

  test("what fits on a page comes whole: all of it, or those tied to the site", () => {
    const short = (id, label) => found(id, label, { text: `Post ${id}` });
    const few = listPosts(numberPosts([short("a", "address"), short("n", "nothing")], 1));
    assert.deepEqual([refsOf(few.records), few.next, few.untied], [["s1-1", "s1-2"], null, undefined]);
    const some = listPosts(numberPosts([short("a", "address"), short("b", "name Acme"), ...many(60, "nothing")], 1));
    assert.deepEqual([refsOf(some.records), some.next, some.untied], [["s1-1", "s1-2"], 2, 60]);
    // One post has nothing to pick from, however long it is
    const long = found("a", "address", { text: "long ".repeat(1900) });
    const alone = listPosts(numberPosts([long, ...many(60, "nothing")], 1));
    assert.deepEqual([refsOf(alone.records), alone.next, alone.untied], [["s1-1"], 1, 60]);
  });

  test("a limit that cuts off some of those tied to the site brings the index of them all", () => {
    const short = Array.from({ length: 8 }, (_, i) => found(`a${i}`, "address", { text: `Post a${i}` }));
    const page = listPosts(numberPosts([...short, ...many(60, "nothing")], 1), { limit: 5 });
    assert.deepEqual([page.index.length, page.records, page.next, page.untied], [8, [], 8, 60]);
  });

  test("a comment that names the site keeps its post with those tied to it", () => {
    const item = (id) => `https://news.ycombinator.com/item?id=${id}`;
    const thread = found("t", "nothing", { platform: "hacker_news", url: item(1) });
    const reply = found("r", "address", { platform: "hacker_news", kind: "comment", url: item(2), on: { url: item(1) } });
    const page = listPosts(numberPosts([...many(20, "address"), ...many(20, "nothing"), thread, reply], 1));
    assert.deepEqual(refsIn(page).slice(-1), ["s1-41"]);
    assert.equal(page.untied, 20);
  });

  test("the reply says where the rest is and what it is good for", () => {
    const asked = { question: "social.site_mentions", about: "41 posts." };
    const read = (all, page = {}) => readPosts(all, null, page, asked);
    const all = numberPosts([...many(20, "address"), ...many(21, "nothing")], 1);
    const first = read(all);
    // The 41 counted before include them
    assert.match(first.summary, /^41 posts\. Pick the ones .* by `refs`\. 21 of the posts have nothing that ties them to this site: `next_cursor` lists those\. Look there for rivals/);
    const rest = read(all, { from: decodeCursor(first.next_cursor) });
    assert.deepEqual([rest.index.length, rest.next_cursor], [21, null]);
    assert.doesNotMatch(rest.summary, /nothing that ties/);
    assert.match(read(all.slice(0, 21)).summary, /1 of the posts has nothing that ties it to this site: `next_cursor` lists it\./);
  });
});

describe("what a card's own recording still names as open", () => {
  const open = new Map([["pricing.plans", 2], ["pricing.terms", 2], ["usage.voices", 2]]);
  const cards = [
    { card: "pricing", questions: ["pricing.plans@deep", "pricing.terms@deep"] },
    { card: "usage", questions: ["usage.voices@deep"] },
    { card: "category", questions: ["category.why_now@deep"] },
  ];
  const opened = foldNotes([
    { type: "card_opened", card: "light-units", questions: ["usage.voices", "category.why_now"] },
    { type: "card_opened", card: "pricing", questions: ["pricing.terms"] },
  ]);
  const names = (card, notes = foldNotes([])) => [...openForCard(open, cards, notes, card).keys()];

  test("only its own questions, and none once they are answered", () => {
    assert.deepEqual(names("pricing"), ["pricing.plans", "pricing.terms"]);
    assert.deepEqual(names("category"), []);
  });

  test("a card the main agent put together is known by the questions it was fetched with", () => {
    assert.deepEqual(names("light-units", opened), ["usage.voices"]);
    assert.deepEqual(names("pricing", opened), ["pricing.terms"]);
  });

  test("every open question when no card is named, or one the plan does not know", () => {
    assert.deepEqual(names(null), [...open.keys()]);
    assert.deepEqual(names("price check"), [...open.keys()]);
  });
});

test("a lookup that takes many keywords at one price is quoted as one, and says what makes another", () => {
  const reg = defaultRegistry();
  const free = zeroPriceList(reg);
  const prices = { ...free, data: { ...free.data, "demand_terms.volume": 30 } };
  const scope = scopeRequirement(reg, { mode: "full", focus: [] }, { browser: true, subagents: true });
  const quote = (strategy) =>
    quotePlan(reg, scope, planDelta(reg, scope, () => 0), prices, strategy, "full").onDemand.find((o) => o.question === "demand_terms.volume");
  const batched = quote({ batchBy: (_prices, id) => (id === "demand_terms.volume" ? ["country", "language"] : undefined) });
  assert.deepEqual([batched.quoteItems, batched.unitsPerItem, batched.batchBy], [1, 30, ["country", "language"]]);
  assert.equal("batchBy" in quote(undefined), false);
});

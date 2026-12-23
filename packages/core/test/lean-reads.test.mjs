// What stays in an agent's context to the end is kept to what it needs: the index of posts, and the
// open questions of its own card.
import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  defaultRegistry,
  foldNotes,
  listPosts,
  numberPosts,
  openForCard,
  planDelta,
  quotePlan,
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

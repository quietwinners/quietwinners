import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { mixPlaybooks } from "../dist/index.js";

const PLACES = {
  seo: { group: 0, at: 1 },
  links: { group: 0, at: 2 },
  ads: { group: 0, at: 3 },
  pricing: { group: 1, at: 1 },
  churn: { group: 2, at: 1 },
};
const item = (id, tag, over = {}) => ({ id, tag, risingSites: 0, status: "proven", updatedAt: "2026-01-01T00:00:00.000Z", ...over });
const many = (tag, count, over) => Array.from({ length: count }, (_, n) => item(`${tag}-${String(n).padStart(2, "0")}`, tag, over));
const mix = (items) => mixPlaybooks(items, (it) => it, (tag) => PLACES[tag] ?? null).map((it) => it.id);
const tagOf = (id) => id.split("-")[0];

describe("the order of a list nobody has sorted", () => {
  test("every tag puts one forward before any puts a second, taking the groups in turn", () => {
    const order = mix([...many("seo", 6), ...many("links", 3), ...many("ads", 2), ...many("pricing", 2), ...many("churn", 1)]);
    assert.deepEqual(order.slice(0, 5).map(tagOf), ["seo", "pricing", "churn", "links", "ads"]);
  });

  test("among the first ones, rising sites come first, then the best proven", () => {
    const order = mix([
      item("seo-1", "seo", { status: "idea" }),
      item("links-1", "links", { status: "has_cases" }),
      item("pricing-1", "pricing", { status: "idea", risingSites: 3 }),
      item("churn-1", "churn"),
      item("ads-1", "ads", { status: "has_cases" }),
    ]);
    assert.deepEqual(order, ["pricing-1", "churn-1", "links-1", "ads-1", "seo-1"]);
  });

  test("within a tag: rising sites, then proof, then the newest, then the id", () => {
    const order = mix([
      item("d", "seo"),
      item("c", "seo"),
      item("new", "seo", { updatedAt: "2026-02-01T00:00:00.000Z" }),
      item("idea", "seo", { status: "idea", updatedAt: "2026-03-01T00:00:00.000Z" }),
      item("rising", "seo", { status: "idea", risingSites: 1 }),
      item("replaced", "seo", { status: "superseded" }),
    ]);
    assert.deepEqual(order, ["rising", "new", "c", "d", "idea", "replaced"]);
  });

  test("after the first ones a tag takes places by its share, spread evenly", () => {
    const order = mix([...many("seo", 60), ...many("links", 20), ...many("pricing", 20)]).map(tagOf);
    for (let from = 5; from + 10 <= order.length; from += 10) {
      const seo = order.slice(from, from + 10).filter((tag) => tag === "seo").length;
      assert.ok(seo >= 5 && seo <= 7, `rows ${from} to ${from + 9} have ${seo} of the largest tag`);
    }
  });

  test("it does not depend on the order the playbooks come in, and drops or repeats none", () => {
    const items = [...many("seo", 7), ...many("links", 4), ...many("unknown", 3), item("untagged", null)];
    const order = mix(items);
    assert.deepEqual(mix([...items].reverse()), order);
    assert.deepEqual([...order].sort(), items.map((it) => it.id).sort());
    const pages = [0, 5, 10, 15].flatMap((from) => mix(items).slice(from, from + 5));
    assert.deepEqual(pages, order);
  });

  test("a tag the catalog does not know, and no tag at all, come after the known ones", () => {
    const order = mix([item("x-1", "x"), item("none", null), item("churn-1", "churn")]);
    assert.equal(order[0], "churn-1");
    assert.equal(order.length, 3);
  });

  test("one tag left after filtering is its own order; none is no order", () => {
    assert.deepEqual(mix(many("seo", 4)), ["seo-00", "seo-01", "seo-02", "seo-03"]);
    assert.deepEqual(mix([]), []);
  });
});

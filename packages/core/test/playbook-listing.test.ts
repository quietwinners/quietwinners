import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { playbookTagWords, rowsThatFit, ruledOut, tallyTags, withinBudget } from "../dist/index.js";

describe("what a list of playbooks leaves out for a project", () => {
  test("tactics that cost more than the project has, and none that do not say what they cost", () => {
    const kept = (tier) => ["zero_budget", "low_budget", "high_budget", null].filter((budget) => withinBudget({ budget }, tier));
    assert.deepEqual(kept("bootstrapped"), ["zero_budget", null]);
    assert.deepEqual(kept("low"), ["zero_budget", "low_budget", null]);
    for (const tier of ["medium", "high", null]) assert.equal(kept(tier).length, 4, String(tier));
  });

  test("playbooks about nothing but channels the user has ruled out, however those are written", () => {
    for (const written of ["paid_ads", "Paid ads", " paid-ads "]) {
      const out = ruledOut([written]);
      assert.equal(out(["paid_ads"]), true, written);
      assert.equal(out(["paid_ads", "pricing"]), false, written);
    }
    // Nothing ruled out, or nothing to go by, leaves everything in
    assert.equal(ruledOut([])(["paid_ads"]), false);
    assert.equal(ruledOut([" "])([]), false);
    assert.equal(ruledOut(["paid_ads"])([]), false);
  });
});

describe("which tags a list runs over", () => {
  test("each playbook counts once for a tag; the most common come first, then the order of the catalog", () => {
    const at = { seo: 0, pricing: 1, churn: 2 };
    const tally = tallyTags(
      [{ tags: ["churn", "seo", "seo"] }, { tags: ["pricing"] }, { tags: ["churn"] }],
      (tag) => ({ name: tag.toUpperCase(), at: at[tag] }),
    );
    assert.deepEqual(tally, [
      { tag: "churn", name: "CHURN", count: 2 },
      { tag: "seo", name: "SEO", count: 1 },
      { tag: "pricing", name: "PRICING", count: 1 },
    ]);
    assert.deepEqual(tallyTags([], () => ({ name: "", at: 0 })), []);
  });

  test("a playbook is looked up by the names of its tags and of the ones above them", () => {
    const words = playbookTagWords([
      { id: "seo", parentId: null, names: ["SEO", "organic search"] },
      { id: "link_building", parentId: "seo", names: ["Link building"] },
    ]);
    assert.equal(words.textOf(["link_building"]), "Link building\nSEO\norganic search");
    // A tag the catalog does not list goes by its slug
    assert.equal(words.textOf(["my_own_tag"]), "my own tag");
    assert.equal(words.textOf([]), "");
  });
});

describe("how many rows go into one answer", () => {
  const row = (chars) => "x".repeat(chars);
  test("as many as fit, whole", () => {
    const rows = [row(100), row(100), row(100)];
    assert.equal(rowsThatFit(rows, 1000), 3);
    assert.equal(rowsThatFit(rows, 220), 2);
    assert.equal(rowsThatFit([], 0), 0);
  });

  test("exactly full still fits, one character over does not", () => {
    const one = JSON.stringify(row(100)).length + 4;
    assert.equal(rowsThatFit([row(100), row(100)], one * 2), 2);
    assert.equal(rowsThatFit([row(100), row(100)], one * 2 - 1), 1);
  });

  test("one always goes, so paging comes to an end", () => {
    assert.equal(rowsThatFit([row(500), row(1)], 10), 1);
  });
});

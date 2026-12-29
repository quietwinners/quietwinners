import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  cardInputs,
  checkQueryItems,
  COMPANY_ACCOUNTS_QUESTION,
  COMPANY_POSTS_QUESTION,
  hasTextRecords,
  normalizeScope,
  planDelta,
  presentAutoSource,
  quotePlan,
  readPosts,
  scopeRequirement,
  zeroPriceList,
} from "../dist/index.js";
import { registryOffering } from "./registry.mjs";

// The direction scope is switched off in the registry; what it plans is tested all the same.
const reg = registryOffering("find-a-direction");
const HOST = { browser: true, subagents: true };
const scopeOf = (input) => scopeRequirement(reg, normalizeScope(reg, input).scope, HOST);

describe("what the site's own accounts posted", () => {
  it("is collected with the accounts themselves in a full teardown, and in no other", () => {
    const has = (scope) => [COMPANY_ACCOUNTS_QUESTION, COMPANY_POSTS_QUESTION].map((id) => scope.required.has(id));
    assert.deepEqual(has(scopeOf({ mode: "full" })), [true, true]);
    for (const input of [{ mode: "quick" }, { mode: "find-a-direction" }, { focus: ["how-it-grew"] }]) {
      assert.deepEqual(has(scopeOf(input)), [false, false], JSON.stringify(input));
    }
  });

  it("is quoted for one account on each platform it can read, at the most", () => {
    const scope = scopeOf({ mode: "full" });
    const prices = { ...zeroPriceList(reg), data: { ...zeroPriceList(reg).data, [COMPANY_POSTS_QUESTION]: 20 } };
    const quoteWith = (required) => {
      const delta = planDelta(reg, scope, (id) => (required.has(id) ? 0 : 2));
      const found = quotePlan(reg, scope, delta, prices, undefined, "full").auto.find((a) => a.question === COMPANY_POSTS_QUESTION);
      return presentAutoSource(found, (units) => units / 10);
    };
    assert.deepEqual(quoteWith(new Set(scope.required.keys())), {
      question: COMPANY_POSTS_QUESTION,
      credits: 2,
      reused: false,
      max_items: reg.raw.questions[COMPANY_POSTS_QUESTION].format.item.platform.enum.length,
      credits_per_item: 0.5,
    });
    assert.deepEqual(quoteWith(new Set()), { question: COMPANY_POSTS_QUESTION, credits: 0, reused: true });
  });

  it("reaches the acquisition card with its inputs", () => {
    const inputs = cardInputs(reg, new Map([["acquisition.content", 2]]));
    assert.ok(inputs.has(COMPANY_ACCOUNTS_QUESTION) && inputs.has(COMPANY_POSTS_QUESTION));
  });

  it("takes no items, and says how to read an account it left out", () => {
    assert.ok(hasTextRecords(COMPANY_POSTS_QUESTION));
    const [problem] = checkQueryItems(reg, COMPANY_POSTS_QUESTION, [{ url: "https://x.com/acme" }]);
    assert.equal(problem.path, "items");
    assert.match(problem.problem, /leave items out .* by its url with social\.mentions/);
    assert.throws(
      () => readPosts([], null, { from: 0 }, { question: COMPANY_POSTS_QUESTION }),
      (error) => /this plan does not collect `social\.company_posts`: read an account by its `url` with `social\.mentions`/.test(error.data.fields[0].problem),
    );
  });

  it("is read with what the server found out about each account", () => {
    const post = { ref: "s2-1", kind: "post", platform: "tiktok", url: "https://www.tiktok.com/@acme/video/7000000000000000001", date: "2026-09-28", text: "#golf", views: 2800000 };
    const read = readPosts([post], null, { from: 0 }, { question: COMPANY_POSTS_QUESTION, about: "100 posts of TikTok @acme." });
    assert.match(read.summary, /^100 posts of TikTok @acme\./);
    assert.equal(read.records[0].views, 2800000);
    // Accounts that never posted are an answer too
    assert.equal(readPosts([], null, { from: 0 }, { question: COMPANY_POSTS_QUESTION, about: "No posts." }).summary, "No posts.");
  });
});

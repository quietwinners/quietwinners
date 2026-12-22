// Reviews that a provider with a key returns: kept with their words when a plan collects them and when
// they are asked for directly, so they can be read, numbered and cited afterwards.
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";

import { defaultRegistry } from "@quietwinners/core";

import { createLocalRuntime, RoutedDataFetcher } from "../dist/index.js";
import { persistProviderResultsToSiteResearch } from "../dist/providers/persist.js";

const RATINGS = "reviews_data.ratings";
const HISTORY = "timeline_data.page_changes";
const SITE = { host: "acme.example", domain: "acme.example" };
const review = (i) => ({
  kind: "review",
  platform: "trustpilot",
  url: `https://www.trustpilot.com/reviews/r${i}`,
  site: "acme.example",
  date: "2026-12-20",
  rating: 2,
  text: `Refund number ${i} never came.`,
});
const answer = (records) => ({
  question: RATINGS,
  status: "ok",
  value: [{ site: "trustpilot.com", reviews: 900, rating: 2.1 }],
  summary: "Trustpilot lists 2.1/5 across 900 review(s).",
  asOf: "2026-12-23",
  records,
});

/** A provider that answers what `results` says, `after` milliseconds later. */
const provider = (results, onFetch = () => undefined) => ({
  id: "stub",
  displayName: "Stub data",
  tier: "byok",
  supportsQuestion: (question) => results.some((r) => r.question === question),
  isConfigured: () => true,
  fetch: async () => {
    onFetch();
    return { status: "done", providerId: "stub", results, chargedCredits: 0 };
  },
});

function routed(free, keyed) {
  return new RoutedDataFetcher({
    free: { precheck: async () => ({ verdict: "pass" }), queryOnDemand: async () => [], ...free },
    registry: defaultRegistry(),
    resolveProviders: async () => ({ providers: [keyed], config: { version: 1 } }),
  });
}

describe("reviews from a provider with a key", () => {
  it("keeps the words of the reviews a plan collects", async () => {
    const fetcher = routed({ collectAuto: async () => ({ items: [] }) }, provider([answer([review(1), review(2)])]));
    const { items } = await fetcher.collectAuto(SITE, [RATINGS]);
    assert.deepEqual([items[0].status, items[0].records.map((r) => r.text)], ["ok", ["Refund number 1 never came.", "Refund number 2 never came."]]);
  });

  it("does not hold them up behind the archived pages, and reads those once the site is known to be up", async () => {
    const order = [];
    let release;
    const slow = new Promise((done) => (release = done));
    const free = {
      collectAuto: async (_site, questions) => {
        order.push(questions.join());
        if (questions.includes(HISTORY)) await slow;
        return { items: questions.map((question) => ({ question, status: "not_found", statement: "none", asOf: "2026-12-23" })) };
      },
    };
    const keyed = provider([answer([review(1)])], () => {
      order.push("keyed");
      release();
    });
    const { items } = await routed(free, keyed).collectAuto(SITE, ["admission.alive", HISTORY, RATINGS]);
    assert.deepEqual(order, ["admission.alive", HISTORY, "keyed"]);
    assert.deepEqual(items.map((item) => item.question).sort(), ["admission.alive", RATINGS, HISTORY].sort());

    // The archived pages failing outright costs only their own answer
    const broken = {
      collectAuto: async (_site, questions) => {
        if (questions.includes(HISTORY)) throw new Error("disk full");
        return { items: [] };
      },
    };
    const partly = await routed(broken, keyed).collectAuto(SITE, ["admission.alive", HISTORY, RATINGS]);
    assert.deepEqual(partly.items.map((item) => [item.question, item.status]), [[RATINGS, "ok"], [HISTORY, "failed"]]);

    // An unreachable site stops before either
    order.length = 0;
    const down = { collectAuto: async (_site, questions) => (order.push(questions.join()), { items: [], admissionRejected: "down" }) };
    assert.equal((await routed(down, keyed).collectAuto(SITE, ["admission.alive", HISTORY, RATINGS])).admissionRejected, "down");
    assert.deepEqual(order, ["admission.alive"]);
  });

  it("stores and numbers those of a direct query as well", async () => {
    const dir = await mkdtemp(join(tmpdir(), "qw-keyed-reviews-"));
    try {
      const { siteResearch } = createLocalRuntime({ dbPath: join(dir, "quietwinners.db"), env: { QUIETWINNERS_HOME: dir } });
      const [saved] = await persistProviderResultsToSiteResearch({
        siteResearch,
        registry: defaultRegistry(),
        host: SITE.host,
        providerId: "stub",
        sourceName: "Stub data",
        findingSource: "local",
        results: [answer([review(1), review(2)])],
      });
      assert.deepEqual(saved.records.map((r) => r.ref), ["s1-1", "s1-2"]);
      const [finding] = await siteResearch.getFindings(SITE.host);
      assert.deepEqual([finding.value, finding.extra.records.length], [answer([]).value, 2]);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

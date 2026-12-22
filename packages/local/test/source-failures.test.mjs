// A free public source that could not be reached is a failure with a reason, never a finding that
// nothing exists.
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { LocalDataFetcher } from "../dist/sources/freeSources.js";

const SITE = { host: "acme.example", domain: "acme.example" };

/** A fetcher whose lookups all fail the same way before any request leaves this machine. */
const failing = (fetchOptions) => new LocalDataFetcher({ fetchOptions });
const noDns = failing({
  dnsLookup: async () => {
    throw new Error("getaddrinfo ENOTFOUND");
  },
});
// The name resolves only after the time for the request is up.
const slow = failing({
  timeoutMs: 20,
  dnsLookup: () =>
    new Promise((resolve) => setTimeout(() => resolve([{ address: "93.184.216.34", family: 4 }]), 60)),
});

describe("failed lookups on a self-hosted server", () => {
  it("fail a mention search with the reason instead of reporting no mentions", async () => {
    const items = [{ query: "acme.example", platform: "hacker_news" }];
    const [unreachable] = await noDns.queryOnDemand(SITE, "social.mentions", items);
    assert.equal(unreachable.status, "failed");
    assert.equal(unreachable.errorCode, "SOURCE_UNAVAILABLE");
    assert.equal(unreachable.summary, "Hacker News search could not be reached from this machine; try again later.");

    const [late] = await slow.queryOnDemand(SITE, "social.mentions", items);
    assert.equal(late.status, "failed");
    assert.equal(late.summary, "Hacker News search took too long to answer; try again later.");
  });

  it("fail automatic sources with the reason", async () => {
    const questions = ["timeline_data.first_seen", "timeline_data.first_mentions"];
    const { items } = await noDns.collectAuto(SITE, questions);
    const byQuestion = new Map(items.map((item) => [item.question, item]));
    for (const question of questions) {
      assert.equal(byQuestion.get(question).status, "failed", question);
      assert.match(byQuestion.get(question).error, /could not be reached from this machine/, question);
    }
    assert.match(byQuestion.get("timeline_data.first_seen").error, /web archive.*certificate log/s);
  });
});

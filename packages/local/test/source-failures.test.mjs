// A free public source that could not be reached is a failure with a reason, never a finding that
// nothing exists.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { checkQueryItems, defaultRegistry, validateToolArguments } from "@quietwinners/core";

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

describe("the free mention search", () => {
  it("takes the example its tool description gives, and answers it", async () => {
    const text = readFileSync(new URL("../../../tools/text/query_data_source.md", import.meta.url), "utf8");
    const local = text.slice(text.indexOf("## Local description"), text.indexOf("## Parameters"));
    const example = JSON.parse(local.split("\n").find((line) => line.startsWith("{") && line.includes('"social.mentions"')));
    assert.equal(validateToolArguments("query_data_source", example), null);
    assert.deepEqual(checkQueryItems(defaultRegistry(), example.question, example.items), []);

    const asked = [];
    const fetcher = new LocalDataFetcher({
      fetchOptions: {
        dnsLookup: async () => [{ address: "93.184.216.34", family: 4 }],
        fetchImpl: async (url) => {
          asked.push(String(url));
          return new Response(
            JSON.stringify({ hits: [{ objectID: "41", title: "Show HN: Example", author: "someone", created_at: "2026-03-01T10:00:00Z", points: 12, num_comments: 3 }] }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        },
      },
    });
    const [found] = await fetcher.queryOnDemand(SITE, example.question, example.items);
    assert.equal(found.status, "ok");
    assert.equal(found.records[0].url, "https://news.ycombinator.com/item?id=41");
    assert.match(asked[0], /hn\.algolia\.com/);
  });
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

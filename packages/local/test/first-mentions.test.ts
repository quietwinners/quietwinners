// The earliest mention is one that gives the site's address. A search also brings in posts that only
// have similar words, and one of those is often the oldest.
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { TavilyProvider } from "../dist/providers/byok/tavily.js";
import { LocalDataFetcher } from "../dist/sources/freeSources.js";

const SITE = { host: "acme.example", domain: "acme.example" };
const QUESTION = "timeline_data.first_mentions";
const item = (id) => `https://news.ycombinator.com/item?id=${id}`;

/** What the free sources answer when Hacker News replies with these entries. */
async function firstMentions(hits) {
  const asked = [];
  const fetcher = new LocalDataFetcher({
    fetchOptions: {
      dnsLookup: async () => [{ address: "93.184.216.34", family: 4 }],
      fetchImpl: async (url) => {
        asked.push(new URL(String(url)));
        return new Response(JSON.stringify({ hits }), { status: 200, headers: { "content-type": "application/json" } });
      },
    },
  });
  const { items } = await fetcher.collectAuto(SITE, [QUESTION]);
  return {
    found: items.find(({ question }) => question === QUESTION),
    search: asked.find(({ hostname }) => hostname === "hn.algolia.com").searchParams,
  };
}

const NEAR = { objectID: "1", title: "The acme of example code", created_at: "2010-12-28T10:00:00Z" };
const LONGER = { objectID: "2", title: "A review of notacme.example", created_at: "2011-01-02T10:00:00Z" };

describe("the earliest mention on a self-hosted server", () => {
  it("is the oldest post or comment that gives the address, in its words or its link", async () => {
    const { found, search } = await firstMentions([
      { objectID: "5", title: "Acme.example is great", created_at: "2026-11-03T10:00:00Z" },
      NEAR,
      { objectID: "4", title: "A golf game", url: "https://play.acme.example/today", created_at: "2026-10-05T10:00:00Z" },
      LONGER,
      { objectID: "3", comment_text: "I made https:&#x2F;&#x2F;acme.example for this", story_id: 9, story_title: "Side projects", created_at: "2026-10-01T10:00:00Z" },
    ]);
    assert.equal(found.status, "ok");
    assert.deepEqual(found.value, [
      { platform: "hacker_news", date: "2026-10-01", url: item(3) },
      { platform: "hacker_news", date: "2026-10-05", url: item(4) },
      { platform: "hacker_news", date: "2026-11-03", url: item(5) },
    ]);
    assert.match(found.statement, /acme\.example: 2026-10-01\.$/);
    // Results come by relevance, so the oldest can be anywhere among them
    assert.deepEqual([search.get("hitsPerPage"), search.get("typoTolerance")], ["1000", "false"]);
  });

  it("is not found when no post gives the address", async () => {
    const { found } = await firstMentions([NEAR, LONGER]);
    assert.equal(found.status, "not_found");
    assert.equal(found.statement, "No Hacker News post or comment that gives acme.example was found.");
  });

  it("comes only from pages that give the address when a web search answers", async () => {
    const answer = async (results) => {
      const provider = new TavilyProvider({
        apiKey: "test-key",
        fetchImpl: async () => new Response(JSON.stringify({ results }), { status: 200 }),
      });
      return (await provider.fetch({ host: "acme.example", questions: [QUESTION] })).results[0];
    };
    const near = { title: "Acme examples", url: "https://blog.example/acme", content: "Examples of acme." };
    const own = { title: "Show HN: Acme", url: "https://news.example/1", content: "Try acme.example today." };
    assert.deepEqual((await answer([near, own])).records.map(({ url }) => url), [own.url]);
    const none = await answer([near]);
    assert.equal(none.status, "not_found");
    assert.match(none.summary, /gives acme\.example\.$/);
  });
});

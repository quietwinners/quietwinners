import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { TavilyProvider } from "../dist/index.js";

/** Asks for mentions on one platform and returns the search that was sent and the records it gave. */
async function mentions(platform, urls) {
  let query;
  const provider = new TavilyProvider({
    apiKey: "test-key",
    fetchImpl: async (_url, init) => {
      query = JSON.parse(init.body).query;
      return Response.json({ results: urls.map((url) => ({ url, title: "Acme", content: "Acme works" })) });
    },
  });
  const outcome = await provider.fetch({
    host: "acme.example",
    questions: ["social.mentions"],
    params: { query: "acme", ...(platform ? { platform } : {}) },
  });
  assert.equal(outcome.status, "done", JSON.stringify(outcome));
  return { query, platforms: (outcome.results[0].records ?? []).map((record) => record.platform) };
}

describe("mentions through a web search key", () => {
  it("searches the site of the platform it is asked for", async () => {
    const queries = [];
    for (const platform of ["reddit", "x", "youtube", "tiktok", "hacker_news", undefined])
      queries.push((await mentions(platform, ["https://acme.example/"])).query);
    assert.deepEqual(queries, [
      "site:reddit.com acme",
      "(site:x.com OR site:twitter.com) acme",
      "site:youtube.com acme",
      "site:tiktok.com acme",
      "site:news.ycombinator.com acme",
      "acme",
    ]);
  });

  it("names the platform each result is on", async () => {
    const { platforms } = await mentions(undefined, [
      "https://www.youtube.com/watch?v=DXXhDS9tc00",
      "https://www.tiktok.com/@acme/video/7208694288929131818",
      "https://old.reddit.com/r/a/comments/1/x/",
      "https://notx.com/a",
    ]);
    assert.deepEqual(platforms, ["youtube", "tiktok", "reddit", "web"]);
  });
});

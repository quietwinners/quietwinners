import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { LocalDataFetcher } from "../dist/index.js";

const REVIEWS = "store.reviews";
const APPLE = "https://apps.apple.com/us/app/meals/id1477376905";
const GOOGLE = "https://play.google.com/store/apps/details?id=example.meals";
const SITE = { host: "acme.example", domain: "acme.example" };

const entry = (id, stars = 5) => ({
  author: { name: { label: `user${id}` } },
  updated: { label: "2026-12-20T17:18:00-07:00" },
  "im:rating": { label: String(stars) },
  id: { label: String(id) },
  title: { label: "Works" },
  content: { label: `Review number ${id}` },
});
const feedOf = (from, count) => ({ feed: { entry: Array.from({ length: count }, (_, i) => entry(from + i)) } });

/** A stand-in for the site and Apple's feed. `feed` answers one page. */
function world({ links = [APPLE], head = "", home = 200, feed = () => Response.json(feedOf(1, 3)) }) {
  const asked = [];
  const fetchImpl = async (input) => {
    const url = new URL(String(input));
    if (url.hostname !== "itunes.apple.com")
      return new Response(`<html><title>Acme</title>${head}${links.map((href) => `<a href="${href}">app</a>`).join("")}</html>`, {
        status: home,
        headers: { "content-type": "text/html" },
      });
    asked.push(url.pathname);
    return feed(Number(/page=(\d+)/.exec(url.pathname)[1]));
  };
  const fetcher = new LocalDataFetcher({
    fetchOptions: { fetchImpl, dnsLookup: async () => [{ address: "93.184.216.34", family: 4 }] },
    sleep: async () => undefined,
  });
  return {
    asked,
    collect: async () => (await fetcher.collectAuto(SITE, [REVIEWS])).items.find((item) => item.question === REVIEWS),
    query: async (url) => (await fetcher.queryOnDemand(SITE, REVIEWS, [{ url }]))[0],
  };
}

describe("app store reviews on a self-hosted server", () => {
  it("reads the latest 100 from Apple's feed for the app the site links to", async () => {
    const { collect, asked } = world({ feed: (page) => Response.json(feedOf(page * 1000, 50)) });
    const item = await collect();
    assert.equal(item.status, "ok");
    assert.deepEqual([item.value.length, item.value[0].store, item.value[0].reviews, item.value[0].rating], [1, "app_store", 100, 5]);
    assert.equal(item.records.length, 100);
    assert.equal(item.records[0].text, "Works\n\nReview number 1000");
    assert.equal(item.evidence[0].url, "https://apps.apple.com/us/app/id1477376905");
    assert.equal(asked.length, 2);
  });

  it("takes the app the site announces in its banner tag before the ones it links to", async () => {
    const head = '<meta name="apple-itunes-app" content="app-id=570060128">';
    for (const links of [[], [APPLE]]) {
      const item = await world({ head, links }).collect();
      assert.equal(item.value[0].url, "https://apps.apple.com/us/app/id570060128");
    }
  });

  it("stops at a short page, and keeps the first page when the second fails", async () => {
    const short = world({});
    assert.equal((await short.collect()).records.length, 3);
    assert.equal(short.asked.length, 1);
    const broken = world({ feed: (page) => (page === 1 ? Response.json(feedOf(1, 50)) : new Response("busy", { status: 503 })) });
    assert.equal((await broken.collect()).records.length, 50);
  });

  it("asks once more when the feed answers without reviews or fails, before saying there are none", async () => {
    for (const first of [() => Response.json({ feed: {} }), () => new Response("busy", { status: 503 })]) {
      let calls = 0;
      const { collect } = world({ feed: () => ((calls += 1) === 1 ? first() : Response.json(feedOf(1, 3))) });
      assert.equal((await collect()).records.length, 3);
      assert.equal(calls, 2);
    }
    const none = await world({ feed: () => Response.json({ feed: {} }) }).collect();
    assert.equal(none.statement, "No written reviews were found on the US App Store.");
  });

  it("says that it does not read Google Play, instead of finding nothing there", async () => {
    const both = await world({ links: [APPLE, GOOGLE] }).collect();
    assert.equal(both.status, "ok");
    assert.match(both.statement, /Reviews on Google Play \(US\) are not read by this server\.$/);
    const only = await world({ links: [GOOGLE] }).collect();
    assert.deepEqual([only.status, only.error], ["failed", "Reviews on Google Play (US) are not read by this server."]);
  });

  it("tells a site without an app, a homepage or feed it cannot read, and an app without reviews apart", async () => {
    assert.equal((await world({ links: [] }).collect()).status, "not_applicable");
    for (const home of [403, 503]) assert.equal((await world({ home }).collect()).status, "failed");
    for (const reply of [() => new Response("busy", { status: 503 }), () => new Response("<html>", { status: 200 }), () => Response.json({ error: 1 })])
      assert.equal((await world({ feed: reply }).collect()).status, "failed");
    assert.equal((await world({ feed: () => Response.json({ feed: {} }) }).collect()).status, "not_found");
  });

  it("reads another app when it is given the address, without opening the site", async () => {
    const { query } = world({ links: [] });
    const found = await query("https://apps.apple.com/gb/app/other/id999");
    assert.deepEqual([found.status, found.records.length, found.value[0].url], ["ok", 3, "https://apps.apple.com/us/app/id999"]);
    const wrong = await query("https://acme.example/app");
    assert.deepEqual([wrong.status, wrong.errorCode], ["rejected", "INVALID_ARGUMENTS"]);
  });
});

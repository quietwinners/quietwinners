// Counting the pages of a site from its sitemaps: each page once, whatever addresses lead to it.
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { LocalDataFetcher } from "../dist/sources/freeSources.js";

const SITE = { host: "acme.example", domain: "acme.example" };
const urlset = (...urls) => `<urlset>${urls.map((url) => `<url><loc>${url}</loc></url>`).join("")}</urlset>`;
const index = (...urls) => `<sitemapindex>${urls.map((url) => `<sitemap><loc>${url}</loc></sitemap>`).join("")}</sitemapindex>`;

/** Reads the sitemaps of a site whose files are `files`; a value starting with http is a redirect. */
async function clusters(files) {
  const asked = [];
  const fetcher = new LocalDataFetcher({
    fetchOptions: {
      dnsLookup: async () => [{ address: "93.184.216.34", family: 4 }],
      fetchImpl: async (input) => {
        const url = String(input?.url ?? input);
        asked.push(url);
        const body = files[url];
        if (body === undefined) return new Response("", { status: 404 });
        if (body.startsWith("http")) return new Response("", { status: 301, headers: { location: body } });
        return new Response(body, { status: 200, headers: { "content-type": "application/xml" } });
      },
    },
  });
  const { items } = await fetcher.collectAuto(SITE, ["search.clusters"]);
  const [item] = items;
  return { asked, item, pages: Object.fromEntries((item.value ?? []).map((c) => [c.pattern, c.pages])) };
}

const PAGES = ["https://www.acme.example/", "https://www.acme.example/pricing", "https://www.acme.example/labels/bakery", "https://www.acme.example/labels/cafe"];

describe("the pages of a site", () => {
  it("are counted once when robots.txt names one sitemap with and without www", async () => {
    const { item, pages } = await clusters({
      "https://acme.example/robots.txt": "Sitemap: https://www.acme.example/sitemap.xml\nSitemap: https://acme.example/sitemap.xml\n",
      "https://www.acme.example/sitemap.xml": urlset(...PAGES),
      "https://acme.example/sitemap.xml": "https://www.acme.example/sitemap.xml",
    });
    assert.match(item.statement, /^Parsed 4 sitemap URLs/);
    assert.deepEqual(pages, { "/": 1, "/pricing": 1, "/labels/*": 2 });
  });

  it("are counted once when an address elsewhere leads to a sitemap that was read", async () => {
    const { item } = await clusters({
      "https://acme.example/robots.txt": "Sitemap: https://acme.example/map.xml\nSitemap: https://acme.example/sitemap.xml\n",
      "https://acme.example/map.xml": "https://www.acme.example/sitemap.xml",
      "https://acme.example/sitemap.xml": "https://www.acme.example/sitemap.xml",
      "https://www.acme.example/sitemap.xml": urlset(...PAGES),
    });
    assert.match(item.statement, /^Parsed 4 sitemap URLs/);
  });

  it("are counted once when two sitemaps list them in different spellings", async () => {
    const { item, pages } = await clusters({
      "https://acme.example/robots.txt": "Sitemap: https://acme.example/index.xml\n",
      "https://acme.example/index.xml": index("https://acme.example/a.xml", "https://acme.example/b.xml"),
      "https://acme.example/a.xml": urlset("https://www.acme.example/pricing", "https://www.acme.example/labels/bakery"),
      "https://acme.example/b.xml": urlset("http://acme.example/pricing/", "https://acme.example/labels/bakery/", "https://acme.example/labels/cafe"),
    });
    assert.match(item.statement, /^Parsed 3 sitemap URLs/);
    assert.deepEqual(pages, { "/pricing": 1, "/labels/*": 2 });
  });

  it("are still found under the other address when the first one does not open", async () => {
    const { asked, item } = await clusters({
      "https://acme.example/robots.txt": "Sitemap: https://www.acme.example/sitemap.xml\nSitemap: https://acme.example/sitemap.xml\n",
      "https://acme.example/sitemap.xml": urlset(...PAGES),
    });
    assert.ok(asked.includes("https://acme.example/sitemap.xml"));
    assert.match(item.statement, /^Parsed 4 sitemap URLs/);
  });
});

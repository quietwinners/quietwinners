import assert from "node:assert/strict";
import { createServer } from "node:http";
import { describe, it } from "node:test";
import { brotliCompressSync, deflateSync, gzipSync } from "node:zlib";

import { findPricingLink, LocalDataFetcher, safeFetch } from "../dist/index.js";

const PAGE_CHANGES = "timeline_data.page_changes";
const FILLER = "<p>Plan meals for the whole week, share the list with your family and shop once.</p>".repeat(4);

async function withServer(handler, run) {
  const server = createServer(handler);
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  try {
    return await run(`http://127.0.0.1:${server.address().port}`);
  } finally {
    server.closeAllConnections();
    await new Promise((done) => server.close(done));
  }
}

describe("compressed bodies", () => {
  const body = `<html><title>Acme</title>${FILLER}</html>`;
  const open = (url, more = {}) => safeFetch(url, { allowPrivateHosts: true, timeoutMs: 3000, ...more });

  it("reads a body the server compressed without being asked", async () => {
    const kinds = { gzip: gzipSync(body), br: brotliCompressSync(body), deflate: deflateSync(body), identity: body };
    await withServer(
      (req, res) => {
        const kind = req.url.slice(1);
        res.writeHead(200, { "content-encoding": kind });
        res.end(kinds[kind]);
      },
      async (base) => {
        for (const kind of Object.keys(kinds)) assert.equal((await open(`${base}/${kind}`)).text, body, kind);
      },
    );
  });

  it("refuses a body that unpacks past the limit, is damaged, or uses an unknown compression", async () => {
    const huge = gzipSync("a".repeat(5_000_000));
    await withServer(
      (req, res) => {
        const [name, bytes] = {
          "/huge": ["gzip", huge],
          "/damaged": ["gzip", Buffer.from("not gzip at all")],
          "/unknown": ["compress", Buffer.from("x")],
        }[req.url];
        res.writeHead(200, { "content-encoding": name });
        res.end(bytes);
      },
      async (base) => {
        await assert.rejects(open(`${base}/huge`, { maxBytes: 100_000 }), { code: "BODY_TOO_LARGE" });
        await assert.rejects(open(`${base}/damaged`), { code: "NETWORK_ERROR" });
        await assert.rejects(open(`${base}/unknown`), { code: "NETWORK_ERROR" });
      },
    );
  });

  it("keeps the beginning of a compressed body that is cut at the limit", async () => {
    const long = gzipSync(Array.from({ length: 20_000 }, (_, i) => `line ${i * 7919}`).join("\n"));
    await withServer(
      (_req, res) => {
        res.writeHead(200, { "content-encoding": "gzip" });
        res.end(long);
      },
      async (base) => {
        const res = await open(base, { maxBytes: long.byteLength - 2_000 }).catch((error) => error);
        // Either the beginning, or a refusal because it unpacks past the limit: never garbage
        assert.ok(res.code === "BODY_TOO_LARGE" || res.text.startsWith("line 0\n"));
      },
    );
  });
});

describe("the pricing page a homepage links to", () => {
  it("takes a same-site link named after prices, not a post about them", () => {
    const home = "https://www.acme.example/";
    const pick = (...links) => findPricingLink(links, home);
    assert.equal(pick("https://acme.example/blog/pricing-tips", "https://acme.example/en/pricing?ref=nav"), "https://acme.example/en/pricing");
    assert.equal(pick("https://acme.example/plans/"), "https://acme.example/plans/");
    assert.equal(pick("https://other.example/pricing", "not a url", "mailto:a@acme.example"), null);
  });
});

describe("page changes on a self-hosted server", () => {
  const page = ({ title, price = "" }) =>
    `<html><head><title>${title}</title></head><body><nav><a href="/blog">b</a></nav><h1>Meals</h1>${FILLER}${price}</body></html>`;

  /** A stand-in for the site and the archive. `archive` maps a page to its copies. */
  function world({ home = page({ title: "Acme" }), archive = {}, status = {} }) {
    const asked = [];
    const fetchImpl = async (input) => {
      const url = new URL(String(input));
      if (url.hostname !== "web.archive.org")
        return new Response(home, { status: 200, headers: { "content-type": "text/html" } });
      asked.push(url.href);
      if (url.pathname.startsWith("/cdx/")) {
        if (status.list) return new Response("busy", { status: status.list });
        const copies = archive[url.searchParams.get("url")] ?? {};
        const rows = Object.keys(copies).map((day, i) => [`${day.replaceAll("-", "")}120000`, `D${i}`]);
        return Response.json(rows.length ? [["timestamp", "digest"], ...rows] : []);
      }
      if (status.copy) return new Response("", { status: status.copy });
      const [, time, address] = /\/web\/(\d{14})id_\/https:\/\/(.+)$/.exec(url.href);
      const day = `${time.slice(0, 4)}-${time.slice(4, 6)}-${time.slice(6, 8)}`;
      return new Response(archive[address][day], { status: 200 });
    };
    const fetcher = new LocalDataFetcher({
      fetchOptions: { fetchImpl, dnsLookup: async () => [{ address: "93.184.216.34", family: 4 }] },
    });
    return { asked, collect: () => fetcher.collectAuto({ host: "acme.example", domain: "acme.example" }, [PAGE_CHANGES]) };
  }

  it("answers from archived copies of the home page and the linked pricing page", async () => {
    const { collect, asked } = world({
      home: page({ title: "Acme" }).replace("/blog", "/plans"),
      archive: {
        "acme.example/": { "2026-01-01": page({ title: "Acme" }), "2026-03-01": page({ title: "Acme for teams" }) },
        "acme.example/plans": { "2026-01-05": page({ title: "Plans", price: "$9" }), "2026-04-05": page({ title: "Plans", price: "$12" }) },
      },
    });
    const { items } = await collect();
    assert.equal(items.length, 1);
    const [item] = items;
    assert.equal(item.status, "ok");
    assert.deepEqual(
      item.value.map((v) => [v.page, v.field, v.before, v.after, v.unchanged_until, v.date]),
      [
        ["home", "title", "Acme", "Acme for teams", "2026-01-01", "2026-03-01"],
        ["pricing", "prices", "$9", "$12", "2026-01-05", "2026-04-05"],
      ],
    );
    assert.equal(item.evidence.length, 2);
    assert.equal(item.evidence[1].url, "https://web.archive.org/web/20260405120000/https://acme.example/plans");
    assert.equal(item.evidence[1].line.observed_at, "2026-04-05");
    assert.ok(asked.length <= 6, `${asked.length} requests`);
  });

  it("does not mention a pricing page nobody links to and the archive never saw", async () => {
    const { items } = await world({ archive: { "acme.example/": { "2026-01-01": page({ title: "Acme" }) } } }).collect();
    assert.equal(items[0].status, "ok");
    assert.deepEqual(items[0].value, []);
    assert.doesNotMatch(items[0].statement, /pricing/i);
  });

  it("reports a check that could not be made as failed, not as nothing found", async () => {
    const copies = { "acme.example/": { "2026-01-01": page({ title: "Acme" }) } };
    for (const status of [{ list: 429 }, { list: 400 }, { copy: 429 }]) {
      const { items } = await world({ archive: copies, status }).collect();
      assert.equal(items[0].status, "failed", JSON.stringify(status));
      assert.ok(items[0].error);
    }
    for (const none of [{}, { archive: copies, status: { list: 403 } }]) {
      const { items } = await world(none).collect();
      assert.equal(items[0].status, "not_found", JSON.stringify(none));
    }
  });
});

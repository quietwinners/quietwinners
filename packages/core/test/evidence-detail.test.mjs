// How get_site_research lists evidence for whoever writes the report.
import assert from "node:assert/strict";
import test from "node:test";

import { evidenceDetail } from "../dist/index.js";

const SHA = "0123456789abcdef".repeat(4);

test("evidence lists what a writer needs to quote and cite, and leaves out what is not known", () => {
  const post = {
    kind: "quote",
    quote: "I use it every single day",
    quote_lang: "en",
    author: "u/someone",
    source_name: "Reddit",
    title: null,
    url: "https://www.reddit.com/r/games/comments/1/",
    published_at: "2026-12-03",
    observed_at: "2026-12-22",
    visibility: "public",
    dimensions: ["growth"],
    media_sha256: [],
  };
  assert.deepEqual(evidenceDetail("e16", post), {
    id: "e16",
    kind: "quote",
    source_name: "Reddit",
    quote: "I use it every single day",
    quote_lang: "en",
    author: "u/someone",
    url: "https://www.reddit.com/r/games/comments/1/",
    published_at: "2026-12-03",
  });
  assert.equal(evidenceDetail("e17", { ...post, media_sha256: [SHA] }).has_media, true);

  const long = evidenceDetail("e18", { ...post, quote: `${"\u{1F40B} deep ".repeat(200)}` }).quote;
  assert.equal([...long].length, 1001);
  assert.ok(long.endsWith("\u2026"));
  assert.ok(!long.includes("\uFFFD"), "characters are never cut in half");
});

test("a quote is listed as long as a cited post can be, and says when the post goes on", () => {
  const quoteOf = (line) => evidenceDetail("e1", { kind: "quote", url: "https://x.com/fan/status/1", ...line }).quote;
  const words = "word ".repeat(199).trim();
  assert.equal(quoteOf({ quote: words }), words);
  assert.equal(quoteOf({ quote: words, quote_cut: true }), `${words}\u2026`);
  const steps = evidenceDetail("e2", { kind: "observation", steps: ["step ".repeat(90)], url: "https://acme.example/" }).quote;
  assert.equal([...steps].length, 300);
});

test("an observation reads as its steps, and collected data only by the kind of source", () => {
  assert.deepEqual(
    evidenceDetail("e90", {
      kind: "observation",
      steps: ["Opened the home page", "No sign-up asked for"],
      url: "https://acme.example/",
      visibility: "public",
    }),
    {
      id: "e90",
      kind: "observation",
      quote: "Opened the home page\nNo sign-up asked for",
      url: "https://acme.example/",
    },
  );
  assert.deepEqual(
    evidenceDetail("e8", {
      kind: "observation",
      quote: "raw figures",
      title: "Panel export",
      author: "vendor",
      source_name: "Traffic estimates",
      url: "https://panel.example/export",
      visibility: "desk",
      media_sha256: [SHA],
    }),
    { id: "e8", kind: "observation", source_name: "Traffic estimates" },
  );
});

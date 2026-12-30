// Addresses in the text of a report: an asterisk in one is a wildcard, and no markup.
import assert from "node:assert/strict";
import test from "node:test";

import { exportTeardownHtml } from "../dist/ssr.js";

/** A report whose only section has this body, as HTML. */
const page = (body) =>
  exportTeardownHtml(
    {
      id: "td-1",
      site: "acme-tools.example",
      language: "en",
      created_at: "2026-11-20T08:00:00.000Z",
      coverage: { questionsTotal: 1, questionsAnswered: 1, handsOn: "included", missing: [], expired: [] },
      one_pager: { headline: "Labels for home bakers." },
      key_facts: {},
      scorecard: null,
      chapters: [{ key: "growth", title: "Growth", sections: [{ heading: "Test", body: `Start. ${body} End.` }] }],
      figures: [],
      data_blocks: {},
      evidence: [],
    },
    { language: "en" },
  );

/** The body of a section as printed, with `_` where italics start and end and `**` for bold. */
function printed(body) {
  const text = /<p[^>]*>(Start\..*? End\.)<\/p>/s.exec(page(body))[1];
  return {
    text: text
      .replace(/<\/?em>/g, "_")
      .replace(/<\/?strong>/g, "**")
      .replace(/<\/?code>/g, "`")
      .replace(/<[^>]+>/g, "")
      .slice("Start. ".length, -" End.".length),
    links: [...text.matchAll(/<a href="([^"]+)"/g)].map(([, href]) => href),
  };
}
const same = (body) => assert.equal(printed(body).text, body, body);

test("two paths with a wildcard keep their asterisks, and the words between them stay upright", () => {
  // From a real report, with full-width brackets and commas right behind the asterisks
  same("60 days of courses\uff08/courses/*\uff09\u300113 guides\uff08/guides/*\uff0csince October\uff09 and\uff08/obstacles/*\uff0c12 pages\uff09");
  same("(/courses/*), 13 guides (/guides/*, since October) and /obstacles/*.");
  same("/courses/*\u7b49\u9875\u3001/guides/*\uff0c");
  same("/*, /en/*/pricing, /a/*/b/* and guides/*.");
  same("*.acme.example\u3001*.acme-tools.example\uff0c");
  same("/blog-*, /docs-*,");
  same("/best-*, /*-vs-*, /*-review\uff0c/*-card-*\uff0c");
});

test("so do full addresses, which still are links", () => {
  for (const body of [
    "https://acme.example/courses/*\uff0chttps://acme.example/guides/*\uff0c",
    "(https://acme.example/courses/*) and (https://acme.example/guides/*).",
    "https://acme.example/courses/*, https://acme.example/guides/*,",
  ]) {
    same(body);
    assert.deepEqual(printed(body).links, ["https://acme.example/courses/", "https://acme.example/guides/"], body);
  }
  const middle = "https://acme.example/*/pricing\uff0chttps://acme.example/*/about\uff0c";
  same(middle);
  assert.deepEqual(printed(middle).links, ["https://acme.example/*/pricing", "https://acme.example/*/about"]);
});

test("asterisks that are markup still are, around addresses and right after a slash too", () => {
  const cases = {
    "*all* of it, **most** of it": "_all_ of it, **most** of it",
    "*/courses/* and */guides/* only": "_/courses/_ and _/guides/_ only",
    "**/courses/** and **see /guides/**, both": "**/courses/** and **see /guides/**, both",
    "free/*paid* and he/*she*": "free/_paid_ and he/_she_",
    "non-*trivial* and A/B-*test*": "non-_trivial_ and A/B-_test_",
    "*the prefix un-*, then": "_the prefix un-_, then",
    "/plans/*Pro* and acme.example/*2026*": "/plans/_Pro_ and acme.example/_2026_",
    "\u4ed6/*\u5979*": "\u4ed6/_\u5979_",
    "*see https://acme.example/a/b*, then": "_see https://acme.example/a/b_, then",
    "2 * 3 * 4": "2 * 3 * 4",
    "`/courses/*` and `/guides/*`": "`/courses/*` and `/guides/*`",
  };
  for (const [body, text] of Object.entries(cases)) assert.equal(printed(body).text, text, body);
});

test("code set off by four columns stays as it is, in a list too, where a paragraph can start there", () => {
  const html = page(
    "\n\n    GET /courses/*\n\tGET /guides/*,\n\n- a\n\n      GET /blog/*, /docs/*\n\n1. b\n\n    See /tags/*, /team/*, too\n\n",
  );
  for (const line of ["GET /courses/*", "GET /guides/*,", "GET /blog/*, /docs/*", "See /tags/*, /team/*, too"])
    assert.ok(html.includes(`>${line}<`), line);
});

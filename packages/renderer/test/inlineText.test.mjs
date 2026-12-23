// Short texts that start as a list would in Markdown: they stay words, as a list has no place in a
// title or a paragraph, and would lose its number in a cell.
import assert from "node:assert/strict";
import test from "node:test";

import { exportTeardownHtml } from "../dist/ssr.js";
import { printed, table } from "./printed.mjs";

const VOID = new Set(["br", "col", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);
const BLOCKS = new Set(
  "address article aside blockquote dd details dialog div dl dt fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 header hr li main menu nav ol p pre search section summary table ul".split(" "),
);
const BOUNDS = new Set(["button", "caption", "foreignObject", "object", "td", "template", "th"]);

/** Elements a browser takes out of the paragraph they are in, as it ends the paragraph before them. */
function misplaced(html) {
  const open = [];
  const found = [];
  for (const [, end, tag, , self] of html.matchAll(/<(\/?)([a-z][a-z0-9]*)\b([^>]*?)(\/?)>/gi)) {
    if (end) {
      open.splice(open.lastIndexOf(tag));
      continue;
    }
    const inside = open.slice(open.findLastIndex((name) => BOUNDS.has(name)) + 1);
    if (BLOCKS.has(tag) && inside.includes("p")) found.push(tag);
    if (!self && !VOID.has(tag)) open.push(tag);
  }
  return found;
}

const words = (html) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ");

const STARTS = ["1. Sell first", "2) Then build", "- Weekly", "+ 3 people", "# 1 in its class", "> 90% of visits", "---"];

test("the check for misplaced elements sees a list in a paragraph, and none in a cell or beside it", () => {
  assert.deepEqual(misplaced("<p><b><ol><li>One</li></ol></b></p>"), ["ol", "li"]);
  assert.deepEqual(misplaced("<p>One<br>two</p><ol><li>One</li></ol><p><img src='a'/><b>x</b></p>"), []);
  assert.deepEqual(misplaced("<table><td><ol><li>One</li></ol></td></table>"), []);
});

test("a step says its number once, and a title with another number keeps that", () => {
  const titles = (...rows) => {
    const html = printed(table(["Step", "What to do"], rows.map((title) => [title, "Write to ten of them"]), { steps: true }));
    assert.deepEqual(misplaced(html), []);
    return [...html.matchAll(/rq-step-n[^>]*>(\d+)<.*?<b>(.*?)<\/b>/gs)].map(([, n, title]) => `${n} | ${title}`);
  };
  assert.deepEqual(titles("1. Find users", "2) Sell first", "Build"), ["1 | Find users", "2 | Sell first", "3 | Build"]);
  assert.deepEqual(titles("0. Prepare", "1. Sell first", "2026. A year"), ["1 | 0. Prepare", "2 | 1. Sell first", "3 | 2026. A year"]);
  assert.deepEqual(titles("1. **Find** users", "- Sell first", "3."), ["1 | <strong>Find</strong> users", "2 | - Sell first", "3 | 3."]);
});

test("texts that start as a list would stay words in every figure", () => {
  const post = { platform: "reddit", name: "someone", community: "r/acme" };
  const figures = {
    table: (text) => table(["Layer", "Service", "Task"], [[text, text, "Prints"], ["Mail", "Acme", text]], { takeaway: text }),
    steps: (text) => table(["Step", "What to do"], [["Start", text], ["Go on", text]], { steps: true }),
    groups: (text) => table(["Item", "Task", "Note"], [[text, text, text], ["Mail", text, text]], { row_groups: ["Now", "Later"] }),
    dates: (text) => table(["Month", "What happened", "Note"], [["2026-01", text, text], ["2026-02", text, text], ["2026-03", text, text]]),
    plan: (text) => ({ type: "build_plan", fig_id: "plans", title: "Plan", rows: [{ text, kind: "work", source: [] }], not_in_first: [], source: [] }),
    quotes: (text) => ({ type: "quotes", fig_id: "plans", title: "Quotes", items: [{ text, attribution: "someone", source: ["e1"], post }], source: ["e1"] }),
  };
  for (const [name, figure] of Object.entries(figures))
    for (const text of STARTS) {
      const html = printed(figure(text));
      assert.deepEqual(misplaced(html), [], `${name}: ${text}`);
      assert.ok(words(html).includes(text), `${name}: ${text}`);
    }
});

test("so do events of the timeline and what a section comes to; markup in a line still works", () => {
  const html = exportTeardownHtml(
    {
      id: "td-1",
      site: "acme-tools.example",
      language: "en",
      created_at: "2026-11-20T08:00:00.000Z",
      coverage: { questionsTotal: 1, questionsAnswered: 1, handsOn: "included", missing: [], expired: [] },
      one_pager: { headline: "Labels for home bakers." },
      key_facts: {},
      scorecard: null,
      chapters: [
        {
          key: "overview",
          title: "Overview",
          sections: [{ heading: "Start", body: "1. A list\n2. in the body", takeaway: "1. Sell **first**" }],
        },
      ],
      timeline: [{ date: "2026-05-09", timing_note: null, kind: "product", event: "3. The third version", refs: [] }],
      figures: [],
      data_blocks: {},
      evidence: [],
    },
    { language: "en" },
  );
  const page = html.slice(html.indexOf("<body"));
  assert.deepEqual(misplaced(page.replace(/<(script|style)\b.*?<\/\1>/gs, "")), []);
  assert.ok(words(page).includes("3. The third version"));
  assert.match(page, /1\. Sell <strong>first<\/strong>/);
  assert.match(page, /<ol>\s*<li>A list<\/li>/);
});

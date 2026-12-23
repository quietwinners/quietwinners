// What people typed stays as they typed it: tags and comments are words of a text, and a quote in a
// cell is printed letter by letter.
import assert from "node:assert/strict";
import test from "node:test";

import { finishFigure } from "../dist/report/finishFigure.js";
import { exportTeardownHtml } from "../dist/ssr.js";
import { printed, table } from "./printed.mjs";

const ENTITIES = { lt: "<", gt: ">", quot: '"', "#x27": "'", "#39": "'", amp: "&" };

/** The text of some markup as readers see it. */
const seen = (html) =>
  html
    .replace(/<[^>]+>/g, "")
    .replace(/&(lt|gt|quot|#x27|#39|amp);/g, (_, name) => ENTITIES[name]);

const TYPED = [
  "More from <artist> on the page",
  "<artist> comes first",
  "</p> and <br> are tags, <!-- so is this -->",
  'a page at /players/<name>/ with <meta name="robots">',
  "I <3 it, a < b > c && d",
  `"Double", 'single' & more`,
];

test("tags and comments are words in every figure", () => {
  const post = { platform: "reddit", name: "someone", community: "r/acme" };
  const figures = {
    table: (text) => table(["Layer", "Service", "Task"], [[text, text, "Prints"], ["Mail", "Acme", text]], { takeaway: text }),
    verdicts: (text) => table(["Tactic", "Result"], [["Posts", text]], { verdict_column: 1, verdict_levels: ["strong"] }),
    steps: (text) => table(["Step", "What to do"], [[text, text]], { steps: true }),
    groups: (text) => table(["Item", "Task", "Note"], [[text, text, text]], { row_groups: ["Now"] }),
    dates: (text) => table(["Month", "What happened", "Note"], [["2026-01", text, text], ["2026-02", text, text]]),
    contrast: (text) => ({
      type: "bull_bear", fig_id: "plans", title: "Both", relation: "for_vs_against", for_label: "For", against_label: "Against",
      for: [{ point: text, source: [] }], against: [{ point: text, source: [] }], pairs: [{ for: 0, against: [0] }],
    }),
    plan: (text) => ({ type: "build_plan", fig_id: "plans", title: "Plan", rows: [{ text, kind: "work", source: [] }], not_in_first: [], source: [] }),
    reddit: (text) => ({ type: "quotes", fig_id: "plans", title: "Quotes", items: [{ text, source: ["e1"], post }], source: ["e1"] }),
    web: (text) => ({ type: "quotes", fig_id: "plans", title: "Quotes", items: [{ text, source: ["e1"] }], source: ["e1"] }),
  };
  for (const [name, figure] of Object.entries(figures))
    for (const text of TYPED) assert.ok(seen(printed(figure(text))).includes(text), `${name}: ${text}`);
});

const EVIDENCE = {
  id: "e1", kind: "quote", quote: "One each", quote_lang: "en", source_name: "acme", url: "https://acme-tools.example/1",
  title: "Page", visibility: "public", published_at: null, observed_at: "2026-11-20",
};
const EMPTY = {
  id: "td-1",
  site: "acme-tools.example",
  language: "en",
  created_at: "2026-11-20T08:00:00.000Z",
  coverage: { questionsTotal: 1, questionsAnswered: 1, handsOn: "included", missing: [], expired: [] },
  one_pager: { headline: "Labels for home bakers." },
  key_facts: {},
  scorecard: null,
  chapters: [],
  figures: [],
  data_blocks: {},
  evidence: [],
};

test("so they are in prose, where the rest of the paragraph keeps its markup", () => {
  const body = "<country> pages say **all** about it [e1].\n\n<div>\n\nSee <https://acme-tools.example/a> and `<code>`.";
  const html = exportTeardownHtml(
    {
      ...EMPTY,
      chapters: [{ key: "overview", title: "Overview", sections: [{ heading: "Start", body, takeaway: "One page per <name>" }] }],
      timeline: [{ date: "2026-05-09", timing_note: null, kind: "product", event: "Opened /<city>/ pages", refs: [] }],
      evidence: [EVIDENCE],
    },
    { language: "en" },
  );
  const page = html.slice(html.indexOf("<body"));
  assert.match(page, /&lt;country&gt; pages say <strong>all<\/strong> about it/);
  assert.ok(!page.includes("[e1]"), "the source is a link, not text");
  assert.match(page, /<p[^>]*>&lt;div&gt;<\/p>/);
  assert.match(page, /href="https:\/\/acme-tools\.example\/a"/);
  assert.match(page, /<code>&lt;code&gt;<\/code>/);
  assert.match(page, /One page per &lt;name&gt;/);
  assert.match(page, /Opened \/&lt;city&gt;\/ pages/);
});

test("an address inside a tag or quotation marks is linked without what follows it", () => {
  const typed = 'Paste <a href="https://acme-tools.example/x">this</a> or "https://acme-tools.example/y"s twin into www.acme-tools.example>b';
  const html = printed(table(["Step", "What to do"], [["Link", typed]]));
  assert.ok(seen(html).includes(typed));
  assert.deepEqual(
    [...html.matchAll(/href="([^"]*)"/g)].map(([, href]) => href),
    ["https://acme-tools.example/x", "https://acme-tools.example/y", "http://www.acme-tools.example"],
  );
});

// Markup and escapes that Markdown would read, next to what it takes for a tag
const QUOTED = [
  ...TYPED,
  "AT&amp;T, &lt;b&gt; and &copy; as typed",
  "5*3*2 = 30, _init_ and ~~old~~ stay",
  "\\[Hiring\\] a `writer` \\*",
  "[a page](https://acme-tools.example/) and [e2]",
  "1. First\n2. Second",
];

/**
 * The figure of a saved report whose rows show `quote`, from the page at `url`, wherever a cell is null.
 * With `ref` it is the answer of a finding instead, and as an `observation` somebody's own notes.
 */
function shown(kind, rows, columns, { quote, url, ref = "e1", as = "quote", ...extra }) {
  const words = { ref, display: quote, value: null, claim_type: null, source: "e1" };
  const draft = {
    id: "plans",
    chapter: "growth",
    kind,
    title: "Plans",
    columns,
    rows: rows.map(([label, ...cells]) => ({
      label,
      cells: cells.map((text) => (text === null ? { ref } : { text })),
      ...extra,
    })),
    resolved: { cells: rows.map(([, ...cells]) => cells.map((text) => (text === null ? words : null))), refs: [] },
  };
  const info = { kind: as, quote, author: null, published_at: null, observed_at: null, title: null, source_name: null, url, media_sha256: [] };
  const { figure, problems } = finishFigure(draft, 0, { language: "en", evidence: new Map([["e1", info]]) });
  assert.deepEqual(problems, []);
  const html = exportTeardownHtml(
    {
      ...EMPTY,
      chapters: [{ key: "growth", title: "Growth", sections: [{ heading: "Start", body: "[fig:plans]" }] }],
      figures: [{ ...draft, figure }],
      evidence: [{ ...EVIDENCE, kind: as, quote, url }],
    },
    { language: "en" },
  );
  // The words are in the list of sources as well
  return /<figure class="rq-fig" id="fig-plans".*?<\/figure>/s.exec(html)[0];
}

test("a quote in a cell is printed letter by letter, in every form a table takes", () => {
  const forms = {
    table: ["table", [["Plan", "Ours", null]], ["Said", "Seen"]],
    "two columns": ["table", [["Plan", null]], ["Said"]],
    verdicts: ["table", [["Posts", "Daily", null]], ["What", "Result"], { verdict: "strong" }],
    dates: ["table", [["2026-01", null, "Ours"], ["2026-02", "Ours", null]], ["Said", "Seen"]],
    steps: ["probe_log", [["Open the page", null, "It opens"]], ["Said", "Seen"], { result: "match" }],
  };
  for (const [name, [kind, rows, columns, extra]] of Object.entries(forms))
    for (const quote of QUOTED) {
      const html = shown(kind, rows, columns, { quote, url: "https://acme-tools.example/faq", ...extra });
      const cells = rows.flat().filter((cell) => cell === null).length;
      assert.equal(seen(html).split(quote).length - 1, cells, `${name}: ${quote}`);
    }
});

test("only the quotes: text beside them is Markdown, and so are notes, answers, and what was written on Reddit", () => {
  const quote = "**Name:** Acme by <artist> &amp; friends";
  const cells = (url, extra) =>
    [...shown("table", [["**Plan**", "**ours**", null]], ["Said", "Seen"], { quote, url, ...extra }).matchAll(/<td[^>]*>(.*?)<\/td>/gs)].map(([, cell]) => cell);
  const [label, text, page] = cells("https://acme-tools.example/faq");
  assert.match(label, /<strong>Plan<\/strong>/);
  assert.match(text, /<strong>ours<\/strong>/);
  assert.ok(seen(page).includes(quote));
  const markdown = [
    cells("https://www.reddit.com/r/acme/comments/1/x/"),
    cells("https://old.reddit.com/r/acme/comments/1/x/"),
    cells("https://acme-tools.example/faq", { as: "observation" }),
    cells("https://acme-tools.example/faq", { ref: "f:name" }),
  ];
  for (const [, , cell] of markdown) assert.match(cell, /<strong>Name:<\/strong> Acme by &lt;artist&gt; &amp; friends/);
  const [, , other] = cells("https://notreddit.com/r/acme/");
  assert.ok(seen(other).includes(quote));
});

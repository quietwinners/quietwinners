// What the overview prints of the one-page summary: the introduction under the title, then three
// paragraphs, each only when the report has it.
import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { Cover } from "../dist/report/Cover.js";
import "../dist/report/lib/allLocales.js";
import { reportText } from "../dist/report/lib/copy.js";
import { REPORT_LANGUAGES } from "../dist/report/lib/langs.js";
import { ReportProvider } from "../dist/report/ReportContext.js";
import { savedTeardownReport } from "../dist/report/savedTeardown.js";
import { exportTeardownHtml } from "../dist/ssr.js";

const quote = (n) => ({
  id: `e${n}`,
  kind: "quote",
  quote: `Words ${n}`,
  quote_lang: "en",
  source_name: null,
  url: `https://source-${n}.example/post`,
  title: `Source ${n}`,
  visibility: "public",
  published_at: null,
  observed_at: "2026-11-20",
});

const SUMMARY = {
  headline: "Labels for home bakers, found through search",
  intro: "Label Baker turns a recipe into a printable label [e1]. It costs $9 a month [e2].",
  how_it_grew: "One page per ingredient answers what bakers search for [e3].",
  what_it_earns: "The owner says $4,000 a month [e4].",
  build_your_own: "Two weeks for one person, on one search engine [e5].",
};

const saved = (one_pager) => ({
  id: "td-1",
  site: "labels.example",
  language: "en",
  created_at: "2026-11-20T08:00:00.000Z",
  coverage: { questionsTotal: 1, questionsAnswered: 1, handsOn: "included", missing: [], expired: [] },
  one_pager,
  key_facts: {
    "traffic.visits": [
      {
        value: { low: 40_000, high: null, unit: "visits_per_month" },
        status: "supported",
        claim_type: "estimated",
        as_of: "2026-11-20",
        evidence: ["e6"],
      },
    ],
  },
  scorecard: null,
  chapters: [{ key: "growth", title: "Growth", sections: [{ heading: "Search", body: "It leads [e3]." }] }],
  figures: [],
  data_blocks: {},
  evidence: [1, 2, 3, 4, 5, 6].map(quote),
});

/** The overview as readers get it. `report` changes what the page knows of the report. */
function overview(one_pager, { language = "en", ...report } = {}) {
  const teardown = savedTeardownReport(saved(one_pager), language);
  return renderToStaticMarkup(
    createElement(
      ReportProvider,
      {
        ...teardown,
        report: { ...teardown.report, ...report },
        locale: language,
        page: "cover",
        access: { state: "full" },
        mediaUrl: () => "",
        mediaRemoved: () => false,
        revisions: [],
        hrefFor: () => "#",
        loadEvidence: () => {},
      },
      createElement(Cover),
    ),
  );
}

const LABELS = ["How it grew", "What it earns", "If you build your own"];
const labelsIn = (html) => [...html.matchAll(/<dt>([^<]*)<\/dt>/g)].map(([, label]) => label);
/** Where each of `parts` stands in the page, all of them there and in this order. */
function inOrder(html, parts) {
  const at = parts.map((part) => html.indexOf(part));
  assert.ok(!at.includes(-1), `missing: ${parts[at.indexOf(-1)]}`);
  assert.deepEqual(at, [...at].sort((a, b) => a - b));
}

test("the introduction stands under the title without a heading, and three paragraphs follow", () => {
  const html = overview(SUMMARY);
  inOrder(html, [
    `${SUMMARY.headline}</h1>`,
    'class="rq-standfirst"',
    "Label Baker turns a recipe",
    'class="rq-byline"',
    "40K",
    "One-page summary</h2>",
    "One page per ingredient",
    "The owner says $4,000",
    "Two weeks for one person",
  ]);
  assert.deepEqual(labelsIn(html), LABELS);
  const [, head] = /<header>(.*?)<\/header>/s.exec(html);
  assert.equal(/<h2|<dt/.test(head), false, "no heading over the introduction");
  assert.equal(html.split("Label Baker turns a recipe").length, 2, "said once");
});

test("the list of sources beside the summary leaves out those of the introduction", () => {
  const html = overview(SUMMARY);
  const listed = html.slice(html.indexOf("One-page summary</h2>"));
  assert.deepEqual(
    ["Source 1", "Source 2", "Source 3", "Source 4", "Source 5"].filter((title) => listed.includes(title)),
    ["Source 3", "Source 4", "Source 5"],
  );
});

test("a paragraph a report does not have is left out with its label", () => {
  for (const [key, label] of [
    ["how_it_grew", "How it grew"],
    ["what_it_earns", "What it earns"],
    ["build_your_own", "If you build your own"],
  ]) {
    const { [key]: _gone, ...rest } = SUMMARY;
    for (const summary of [rest, { ...rest, [key]: " " }])
      assert.deepEqual(labelsIn(overview(summary)), LABELS.filter((other) => other !== label), key);
  }
  const { intro: _gone, ...rest } = SUMMARY;
  const html = overview(rest);
  assert.equal(html.includes("rq-standfirst"), false);
  assert.deepEqual(labelsIn(html), LABELS);
});

test("a report with none of these texts still opens, with its title, key facts and contents", () => {
  const before = {
    headline: SUMMARY.headline,
    why_it_grew: "An older text [e3].",
    channels: "An older text [e3].",
    revenue: "An older text [e4].",
    time_to_build: "An older text [e5].",
    main_risk: "An older text [e5].",
  };
  for (const summary of [before, { headline: SUMMARY.headline }, {}]) {
    const html = overview(summary);
    inOrder(html, ["</h1>", 'class="rq-byline"', "40K", "Growth"]);
    assert.equal(/One-page summary|rq-standfirst|older text/.test(html), false);
    assert.match(exportTeardownHtml(saved(summary), { language: "en" }), /40K/);
  }
});

test("one text stands under the title: the introduction, or the tagline of a report without one", () => {
  const { intro: _gone, ...rest } = SUMMARY;
  const texts = { title: "Label Baker", tagline: "Search pays the rent" };
  const [both, tagline] = [overview(SUMMARY, texts), overview(rest, texts)];
  inOrder(both, ["Label Baker</h1>", "Label Baker turns a recipe", 'class="rq-byline"']);
  assert.equal(both.includes("Search pays the rent"), false);
  inOrder(tagline, ["Label Baker</h1>", "Search pays the rent", 'class="rq-byline"']);
  for (const html of [both, tagline]) assert.equal(html.split('class="rq-standfirst"').length, 2);
});

test("the headline is over the summary unless the top of the page has it", () => {
  const { intro: _gone, ...rest } = SUMMARY;
  const over = (summary, report) => /rq-summary-lead/.test(overview(summary, report));
  assert.equal(over(SUMMARY, {}), false);
  assert.equal(over(SUMMARY, { title: "Label Baker" }), true);
  assert.equal(over(rest, { title: "Label Baker", tagline: SUMMARY.headline }), false);
  assert.equal(over(SUMMARY, { title: "Label Baker", tagline: SUMMARY.headline }), true);
});

test("an exported report has the same texts in the same order", () => {
  inOrder(exportTeardownHtml(saved(SUMMARY), { language: "en" }), [
    "</h1>",
    "Label Baker turns a recipe",
    "40K",
    "One page per ingredient",
    "The owner says $4,000",
    "Two weeks for one person",
  ]);
});

test("the three labels are there in every language, each its own", () => {
  const seen = new Map();
  for (const { code, ui_locale: locale } of REPORT_LANGUAGES) {
    const t = reportText(locale);
    const labels = labelsIn(overview(SUMMARY, { language: code }));
    assert.deepEqual(labels, LABELS.map((label) => t(label)), code);
    assert.equal(new Set(labels).size, 3, code);
    if (code !== "en") assert.deepEqual(labels.filter((label) => LABELS.includes(label)), [], code);
    seen.set(code, labels.join());
  }
  assert.equal(new Set(seen.values()).size, REPORT_LANGUAGES.length, "none left in another language");
});

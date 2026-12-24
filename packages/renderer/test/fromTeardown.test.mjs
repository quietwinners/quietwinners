import assert from "node:assert/strict";
import test from "node:test";

import { teardownReport } from "../dist/report/fromTeardown.js";
import "../dist/report/lib/allLocales.js";
import { coverFacts } from "../dist/report/factModel.js";
import { savedBlockSummary } from "../dist/report/lib/panels.js";
import { figureNumbering } from "../dist/report/lib/refs.js";
import { compositeScore } from "../dist/report/lib/scores.js";
import { briefCitations, shownAds } from "../dist/report/model.js";
import {
  teardownCoverage,
  teardownFacts,
  teardownScorecard,
} from "../dist/report/teardownAnswers.js";

const SHA = "0123456789abcdef".repeat(4);

const line = (id, extra) => ({
  id,
  kind: "quote",
  quote: "Pro starts at $19/mo",
  quote_lang: "en",
  source_name: null,
  url: `https://source-${id}.example/post`,
  title: null,
  visibility: "public",
  published_at: null,
  observed_at: "2026-11-20",
  ...extra,
});

const teardown = (extra) =>
  teardownReport({
    site: "acme-tools.example",
    language: "en",
    run_date: "2026-11-20",
    one_pager: { headline: "Converter pages bring most visits." },
    facts: {},
    scorecard: {},
    chapters: [],
    figures: [],
    data_blocks: {},
    evidence: [],
    ...extra,
  });

const chapter = (key, bodies, extra) => ({
  key,
  title: key,
  sections: bodies.map((body, i) => ({ heading: `${key} ${i + 1}`, body })),
  ...extra,
});

const bars = (id, chapterKey, extra) => ({
  id,
  chapter: chapterKey,
  title: `Figure ${id}`,
  figure: {
    type: "bars",
    fig_id: id,
    title: `Figure ${id}`,
    unit: "count",
    items: [{ label: "One", value: 1, source: [] }],
  },
  ...extra,
});

const placed = (report) =>
  Object.fromEntries(
    report.parts.flatMap((part) =>
      part.sections.flatMap((section) =>
        section.figures.length
          ? [[section.id, section.figures.map((figure) => figure.fig_id)]]
          : [],
      ),
    ),
  );

test("a figure goes to the first section of its chapter that points at it", () => {
  const { report } = teardown({
    chapters: [
      chapter("demand", ["Intro.", "See [fig:b].\n\n[fig:a]", "[fig:b]"]),
      chapter("growth", ["Nothing here, though [fig:g] is in the other chapter.", "[fig:c]"]),
    ],
    figures: [
      bars("a", "demand"),
      bars("b", "demand"),
      bars("c", "growth"),
      // Never pointed at: the last section of the chapter
      bars("d", "growth"),
      bars("g", "demand"),
    ],
  });
  assert.deepEqual(placed(report), {
    "demand-s2": ["a", "b"],
    "demand-s3": ["g"],
    "growth-s2": ["c", "d"],
  });
});

test("figures are numbered in reading order, data blocks among them", () => {
  const { report } = teardown({
    chapters: [chapter("growth", ["[fig:visits]\n\n[fig:channels]", "[fig:last]"])],
    figures: [
      bars("last", "growth"),
      bars("channels", "growth"),
      { id: "visits", chapter: "growth", title: "Visits by month", block: "traffic-block" },
    ],
    data_blocks: {
      "traffic-block": { month: "2026-10", trend: [{ month: "2026-10", visits: 900 }] },
      refs: { "traffic-block": ["e1"] },
    },
    evidence: [line("e1")],
  });
  const numbers = figureNumbering(report);
  assert.deepEqual(
    ["traffic-block", "channels", "last"].map((id) => numbers.get(id)?.no),
    [1, 2, 3],
  );
  assert.equal(report.parts[0].sections[0].narrative_md, "[fig:traffic-block]\n\n[fig:channels]");
  assert.deepEqual(report.block_placements, {
    "traffic-block": { part: "growth", section: "growth-s1" },
  });
  assert.deepEqual(report.data_blocks, {
    "traffic-block": { refs: ["e1"], title: "Visits by month" },
  });
  assert.equal(report.stats.as_of, "2026-10");
});

test("figures without a chapter share a page at the end", () => {
  const { report } = teardown({
    chapters: [chapter("growth", ["[fig:a]"]), chapter("build", [])],
    figures: [bars("a", "growth"), bars("b", "build"), bars("c", "entry")],
  });
  assert.deepEqual(
    report.parts.map(({ id }) => id),
    ["growth", "build", "figures"],
  );
  assert.deepEqual(placed(report), { "growth-s1": ["a"], "figures-s1": ["b", "c"] });
  assert.equal(report.parts[2].name, "Other figures");
  // Nothing left over, no page
  assert.equal(
    teardown({ chapters: [chapter("growth", ["[fig:a]"])], figures: [bars("a", "growth")] }).report
      .parts.length,
    1,
  );
});

test("figures with nothing to draw are left out", () => {
  const { report } = teardown({
    chapters: [chapter("growth", ["[fig:a] [fig:b] [fig:c] [fig:d] [fig:e] [fig:shot]"])],
    figures: [
      bars("a", "growth", { figure: undefined }),
      bars("b", "growth", { figure: { type: "unheard-of" } }),
      bars("c", "growth", { figure: { type: "screenshot", asset: {} } }),
      { id: "d", chapter: "growth", title: "Search", block: "seo-panel" },
      { id: "e", chapter: "growth", title: "Unknown", block: "weather-panel" },
      bars("shot", "growth", {
        figure: { type: "screenshot", asset: { path: `media/${SHA}.png` }, source: ["e1"] },
      }),
    ],
    // Terms were looked for and none is worth a figure
    data_blocks: { "seo-panel": { terms: [] } },
    evidence: [line("e1")],
  });
  assert.deepEqual(placed(report), { "growth-s1": ["shot"] });
  assert.deepEqual(report.data_blocks, {});
  assert.deepEqual([...figureNumbering(report).keys()], ["shot"]);
});

test("ads are a figure once a library has some, and zeros alone are not", () => {
  const library = (status, extra) => ({
    status,
    advertiser: "",
    total: 0,
    listed: 0,
    capped: false,
    active_total: null,
    inactive_total: null,
    sample_active: 0,
    first_seen: "",
    last_seen: "",
    sample_complete: true,
    creatives: [],
    ...extra,
  });
  const drawn = (ads) => {
    const { report } = teardown({
      chapters: [chapter("growth", ["Ads. [fig:ads]"])],
      figures: [{ id: "ads", chapter: "growth", title: "Ads", block: "ads-panel" }],
      data_blocks: { "ads-panel": ads },
    });
    const placed = Object.keys(report.data_blocks).length > 0;
    assert.equal(savedBlockSummary("ads-panel", ads) !== null, placed);
    return placed ? shownAds(report.channel_panel.ads).map(({ network }) => network) : [];
  };
  const none = library("empty");
  assert.deepEqual(drawn({ google: none, meta: library("unresolved"), tiktok: library("skipped") }), []);
  assert.deepEqual(drawn({ google: none, meta: none }), []);
  assert.deepEqual(drawn({ google: library("ok") }), [], "an advertiser without ads");
  assert.deepEqual(drawn({}), []);
  // The library without any stands beside the one that has some
  assert.deepEqual(drawn({ meta: library("ok", { total: 12 }), google: none }), ["meta", "google"]);
  assert.deepEqual(drawn({ meta: library("ok", { active_total: 3 }) }), ["meta"]);
  assert.deepEqual(drawn({ google: library("ok", { creatives: [{ text: "Try it" }] }) }), ["google"]);
});

test("a block says in a few words what it would draw, and nothing when it is left out", () => {
  const month = (visits) => ({ month: "2026-11", visits });
  const seo = { top_keywords: [{ keyword: "convert wav" }], serp: [], backlinks: null };
  const ads = { status: "ok", total: 12, active_total: 3, creatives: [] };
  for (const [block, data, summary] of [
    [
      "traffic-block",
      { trend: [month(1), month(2)], channels: [{ channel: "search", share: 1 }], countries: [] },
      "2 months of visits, 1 channel",
    ],
    [
      "seo-panel",
      { ...seo, organic_keywords: 358, organic_etv: 2_737_264 },
      "358 ranking keywords, estimated visits from search, 1 top keyword",
    ],
    ["seo-panel", { terms: [{ keyword: "convert wav", share: 40 }] }, "1 search term"],
    ["seo-panel", { terms: [] }, null],
    ["seo-panel", { organic_keywords: 0 }, "0 ranking keywords"],
    ["cluster-panel", [{ template: "/convert/*" }, { template: "/blog/*" }], "2 groups of pages"],
    ["cluster-panel", [], null],
    ["ads-panel", { google: { status: "empty", total: 0 }, meta: ads }, "Meta 12 ads, Google 0 ads"],
    ["ads-panel", { google: { status: "empty", total: 0 } }, null],
    [
      "product-panel",
      { site_screenshots: [{ page: "home" }], apps: [{ store: "play", status: "ok" }, { store: "appstore", status: "not_found" }] },
      "1 screenshot, Google Play listing",
    ],
    ["product-panel", { notes: [{ kind: "no_store_links" }] }, null],
    ["traffic-block", null, null],
    ["weather-panel", { trend: [month(1)] }, null],
  ]) {
    assert.equal(savedBlockSummary(block, data), summary, block);
  }
});

test("a partial search reading is filled in before it is judged", () => {
  const seo = (reading) =>
    teardown({
      chapters: [chapter("growth", [""])],
      figures: [{ id: "seo", chapter: "growth", title: "Search", block: "seo-panel" }],
      data_blocks: { "seo-panel": reading },
    }).report;
  assert.deepEqual(seo({}).data_blocks, {});
  assert.deepEqual(seo({ organic_keywords: null }).data_blocks, {});
  assert.deepEqual(seo({ organic_keywords: 42 }).channel_panel.seo, {
    organic_keywords: 42,
    organic_etv: null,
    backlinks: null,
    top_keywords: [],
    serp: [],
  });
  assert.deepEqual(Object.keys(seo({ organic_keywords: 42 }).data_blocks), ["seo-panel"]);
});

test("a figure that shares its id with a data block gets another one, and so do its marks", () => {
  const { report } = teardown({
    chapters: [chapter("growth", ["[fig:traffic-block]\n\nAlso [fig:t]."])],
    figures: [
      bars("traffic-block", "growth"),
      { id: "t", chapter: "growth", title: "Visits", block: "traffic-block" },
    ],
    data_blocks: { "traffic-block": { trend: [{ month: "2026-10", visits: 900 }] } },
  });
  assert.equal(
    report.parts[0].sections[0].narrative_md,
    "[fig:fig-traffic-block]\n\nAlso [fig:traffic-block].",
  );
  assert.deepEqual([...figureNumbering(report).keys()], ["fig-traffic-block", "traffic-block"]);
});

test("a one-row calculation named after its figure drops the repeated name", () => {
  const row = { name: "Rough monthly revenue", terms: [], ops: [], result: {} };
  const calc = (title, rows) =>
    bars("sum", "demand", { title, figure: { type: "calc", title, rows } });
  const rowsOf = (figure) =>
    teardown({ chapters: [chapter("demand", ["[fig:sum]"])], figures: [figure] }).report.parts[0]
      .sections[0].figures[0].rows;
  const drawn = calc("Rough monthly revenue", [row]);
  assert.equal(rowsOf(drawn)[0].name, "");
  assert.equal(drawn.figure.rows[0].name, "Rough monthly revenue", "the input is not changed");
  assert.equal(rowsOf(calc("Revenue", [row]))[0].name, "Rough monthly revenue");
  assert.equal(rowsOf(calc("Rough monthly revenue", [row, row]))[0].name, "Rough monthly revenue");
});

test("chapters keep to pages of their own and only say more than their usual name", () => {
  const { report } = teardown({
    chapters: [
      chapter("cover", ["One."], { title: "Cover story", subtitle: "How it began" }),
      chapter("appendix", ["Two."]),
      chapter("growth", ["Three."], { title: "Growth", subtitle: "Search did it" }),
      chapter("growth", ["Four."], { title: "Growth again" }),
      chapter("entry", ["Five."], { title: "Market and competition" }),
      chapter("demand", ["Six."], { title: "People pay for speed" }),
    ],
  });
  assert.deepEqual(
    report.parts.map(({ id, name, title }) => [id, name, title]),
    [
      ["ch-cover", "Cover story", "How it began"],
      ["ch-appendix", "appendix", ""],
      ["growth", undefined, "Search did it"],
      ["growth-2", "Growth again", ""],
      ["entry", undefined, ""],
      ["demand", undefined, "People pay for speed"],
    ],
  );
});

test("the first section of the build chapter with a code block holds the starter prompt", () => {
  const prompt = "Paste this.\n\n```text\nBuild a converter.\n```";
  const ids = (key, bodies) =>
    teardown({ chapters: [chapter(key, bodies)] }).report.parts[0].sections.map(({ id }) => id);
  assert.deepEqual(ids("build", ["Angle.", prompt, prompt]), [
    "build-s1",
    "starter-prompt",
    "build-s3",
  ]);
  assert.deepEqual(ids("growth", [prompt]), ["growth-s1"]);
  assert.deepEqual(ids("build", ["Angle."]), ["build-s1"]);
});

test("sources of one page share a number, and data under license has no address", () => {
  const { report, ledger, evidence } = teardown({
    chapters: [chapter("growth", ["First [e3]. Then [e12, e7]. Same page [e4]. [e8] [e9]"])],
    evidence: [
      line("e3", { url: "https://www.example.org/blog", title: "Our first year", collected: false }),
      line("e4", { url: "HTTPS://www.example.org/blog", title: "Our first year", collected: true }),
      line("e7", { visibility: "desk", source_name: "Traffic data", url: "https://example.net" }),
      line("e8", { url: "https://acme-tools.example/pricing" }),
      line("e9", { visibility: "archive", url: "https://web.archive.org/web/20250304050607/https://a.example/" }),
      line("e12", { url: "https://news.example/item?id=1", kind: "observation" }),
      line("e13", { url: "https://acme-tools.example/app", kind: "observation", visibility: "signed_in" }),
      line("e14", { url: "https://acme-tools.example/app", kind: "observation", visibility: null }),
    ],
  });
  assert.deepEqual(
    report.sources.map(({ id, visibility, name, url }) => [id, visibility, name, url]),
    [
      ["e3", "public", "example.org", "https://www.example.org/blog"],
      ["e4", "public", "example.org", "https://www.example.org/blog"],
      ["e7", "desk", "Traffic data", null],
      ["e8", "public", "acme-tools.example", "https://acme-tools.example/pricing"],
      ["e9", "archive", "web.archive.org", "https://web.archive.org/web/20250304050607/https://a.example/"],
      ["e12", "public", "news.example", "https://news.example/item?id=1"],
      ["e13", "signed_in", "acme-tools.example", "https://acme-tools.example/app"],
      ["e14", null, "acme-tools.example", "https://acme-tools.example/app"],
    ],
  );
  assert.equal(ledger.numbers.get("e3"), 1);
  assert.equal(ledger.numbers.get("e4"), 1);
  assert.equal(ledger.numbers.get("e12"), 2);
  // Only what is a title is listed as one
  assert.deepEqual(
    [...ledger.titles],
    [
      ["e3", "Our first year"],
      ["e4", "Our first year"],
    ],
  );
  assert.equal(evidence("e3").collected, false);
  assert.equal(evidence("e4").collected, true);
  assert.equal("collected" in evidence("e7"), false);
  assert.equal(evidence("e3").verbatim, true);
  assert.equal(evidence("e12").verbatim, false);
  assert.equal(evidence("e99"), undefined);
});

const finding = (value, extra) => ({
  value,
  status: "supported",
  claim_type: "estimated",
  as_of: "2026-12-01",
  by: "you",
  ...extra,
});
const factsOf = (findings) =>
  teardownFacts(findings, (pattern) =>
    pattern === "seo-led" ? "Search engine optimization" : null,
  );

test("key facts take the reader's own findings before the official ones", () => {
  const facts = factsOf({
    "revenue.fact": [
      finding(
        { low: 45000, high: null, currency: "USD", period: "month", as_of: "2025-11" },
        { claim_type: "self_reported", evidence: ["e2"] },
      ),
    ],
    "traffic.visits": [
      finding({ low: 100000, high: null }, { by: "official", as_of: "2026-10" }),
      finding({ low: 700000, high: null }, { status: "uncertain" }),
      finding({ low: 840000, high: 910000, qualifier: "about", as_of: "2026-11" }),
    ],
    "traction.time": [finding({ low: 6, high: 9, unit: "weeks", qualifier: "about" })],
    "team_data.headcount": [finding({ low: 10, high: null, qualifier: "over", unit: "people" })],
    "origin.launch": [finding("2024-03-02", { evidence: ["e5"] })],
    "engine.primary": [finding("seo-led: converter pages", { by: "official", claim_type: "verified" })],
  });
  assert.deepEqual(facts.revenue, {
    status: "self_reported",
    models: [],
    amount: {
      value: 45000,
      high: null,
      qualifier: undefined,
      currency: "USD",
      period: "month",
      as_of: "2025-11",
    },
    basis: "",
    refs: ["e2"],
  });
  assert.equal(facts.monthly_visits.visits, 840000);
  assert.equal(facts.monthly_visits.visits_high, 910000);
  assert.equal(facts.monthly_visits.as_of, "2026-11");
  assert.deepEqual(facts.traction.time, { value: 6, high: 9, qualifier: "about", unit: "weeks" });
  assert.deepEqual(facts.team_size.people, { min: 10, max: null, about: false });
  assert.deepEqual(facts.launch, { date: "2024-03-02", refs: ["e5"] });
  assert.equal(facts.pattern.growth_verified, "yes");
  assert.equal(facts.pattern.primary.key, "seo-led");
  assert.equal(facts.pattern.primary.definition, "Search engine optimization");
});

test("revenue is never put together from partial estimates", () => {
  const estimate = finding(
    { low: 500, high: null, currency: "USD", period: "month" },
    { param: "ads" },
  );
  const none = finding(null, { status: "not_applicable", claim_type: null, evidence: ["e1"] });
  assert.equal(
    factsOf({
      "revenue.fact": [finding(null, { status: "not_found" })],
      "revenue.estimate": [estimate],
    }).revenue,
    undefined,
  );
  assert.equal(factsOf({ "revenue.estimate": [estimate] }).revenue, undefined);
  // Not every stream is ruled out
  assert.equal(factsOf({ "revenue.fact": [none], "revenue.estimate": [estimate] }).revenue, undefined);
  const free = factsOf({ "revenue.fact": [none], "revenue.estimate": [none] }).revenue;
  assert.equal(free.status, "not_monetized");
  assert.deepEqual(free.refs, ["e1"]);
});

test("a sentence written for readers goes with its fact, sources listed apart", () => {
  const amount = { low: 45000, high: null, currency: "USD", period: "month" };
  const lines = finding([
    { model: "subscription", counted: true, reason: "Pro plan" },
    { model: "advertising", counted: false, reason: "None seen" },
    { model: "affiliate" },
    { model: "subscription", counted: true },
    { model: "barter", counted: true },
    null,
  ]);
  const { revenue, monthly_visits: visits } = factsOf({
    "revenue.fact": [
      finding(amount, { basis: "A dashboard screenshot shows $45K [e2, e3] .", evidence: ["e2", "e3"] }),
    ],
    "revenue_claims.lines": [lines],
    "traffic.visits": [finding({ low: 840000, high: null })],
  });
  assert.equal(revenue.basis, "A dashboard screenshot shows $45K.");
  assert.deepEqual(revenue.refs, ["e2", "e3"]);
  assert.deepEqual(revenue.models, ["subscription", "affiliate"]);
  assert.equal(visits.basis, "");

  const none = { status: "not_applicable", claim_type: null };
  const free = factsOf({
    "revenue.fact": [finding(null, { ...none, basis: "The site charges nothing.", evidence: ["e1"] })],
    "revenue_claims.lines": [
      finding([], { basis: "No plans, ads or shop on any page [e4].", evidence: ["e4", "e1"] }),
    ],
  }).revenue;
  assert.equal(free.status, "not_monetized");
  assert.equal(free.basis, "No plans, ads or shop on any page.");
  assert.deepEqual(free.refs, ["e4", "e1"]);
});

test("the sources of the introduction come first, as it stands above the key facts", () => {
  const { report, ledger } = teardown({
    one_pager: {
      headline: "Converter pages bring most visits.",
      how_it_grew: "Search traffic [e1].",
      intro: " Turns recordings into text [e2].",
    },
    facts: factsOf({ "traffic.visits": [finding({ low: 40_000, unit: "visits_per_month" }, { evidence: ["e3"] })] }),
    evidence: [line("e1"), line("e2"), line("e3")],
  });
  assert.equal(report.one_pager.intro, "Turns recordings into text [e2].");
  assert.deepEqual([...ledger.numbers], [["e2", 1], ["e3", 2], ["e1", 3]]);
  assert.deepEqual(briefCitations(report, ledger.numbers), ["e1"], "the list stands beside the summary");
});

test("research notes stay off the overview until there is a line for readers", () => {
  const findings = (lines = {}) => ({
    "engine.primary": [finding("seo-led: see notes", { line: lines.engine })],
    "top_dependency.fact": [
      finding("Google sends 78% [e4], see notes", { evidence: ["e4"], line: lines.dependency }),
    ],
    "team.funding": [finding("Seed, per a tweet", { evidence: ["e6"], line: lines.funding })],
  });
  const bare = factsOf(findings());
  assert.equal(bare.pattern.primary.definition, "Search engine optimization");
  assert.equal(bare.top_dependency, undefined);
  assert.equal(bare.funding, undefined);
  const written = factsOf(
    findings({
      engine: "Converter pages found through search",
      dependency: " Google Search ",
      funding: "$2M seed round",
    }),
  );
  assert.equal(written.pattern.primary.definition, "Converter pages found through search");
  assert.equal(written.pattern.growth_verified, "likely");
  assert.equal(written.top_dependency.target, "Google Search");
  assert.deepEqual(written.top_dependency.refs, ["e4"]);
  assert.equal(written.funding.text, "$2M seed round");
});

test("a line about the team stands in for the headcount of its company page", () => {
  const headcount = finding({ low: 30, high: null, unit: "people" }, { evidence: ["e7"] });
  const shape = (extra) =>
    finding("Solo founder; hires a designer now and then", {
      claim_type: "self_reported",
      evidence: ["e3"],
      ...extra,
    });
  const shown = (findings, language = "en") => {
    const { report } = teardown({ language, facts: factsOf(findings), evidence: [line("e3"), line("e7")] });
    const fact = coverFacts(report, language)?.row.find(({ key }) => key === "team_size");
    return fact && [fact.value, fact.status, fact.refs];
  };
  const both = { "team_data.headcount": [headcount], "team.shape": [shape({ line: " one founder " })] };
  assert.deepEqual(shown(both), ["One founder", "self_reported", ["e3"]]);
  assert.deepEqual(shown({ "team.shape": both["team.shape"] }), ["One founder", "self_reported", ["e3"]]);
  // Without a line, or without an answer behind it, the headcount stays
  const count = ["30\u00a0people", "estimated", ["e7"]];
  assert.deepEqual(shown({ ...both, "team.shape": [shape()] }), count);
  assert.deepEqual(
    shown({ ...both, "team.shape": [shape({ value: null, status: "not_found", line: "One founder" })] }),
    count,
  );
  assert.equal(shown({ "team.shape": [shape()] }), undefined);
});

test("values that cannot be read leave the fact out", () => {
  assert.deepEqual(factsOf({}), {});
  assert.deepEqual(
    factsOf({
      "revenue.fact": [finding({ low: 5, currency: "dollars", period: "month" })],
      "traffic.visits": [finding("about 40K"), finding({ low: -1 }), null, "x"],
      "traction.time": [finding({ low: 3, unit: "sprints" })],
      "origin.launch": [finding("spring 2024")],
      "team_data.headcount": "two",
    }),
    {},
  );
});

test("scores keep to the five dimensions, a number before a missing verdict", () => {
  const card = teardownScorecard([
    {
      question: "scores.build",
      value: 5,
      status: "supported",
      basis: " A weekend with off-the-shelf parts [e1]. ",
      evidence: ["e1"],
    },
    { question: "scores.playbook", value: "not_applicable", status: "not_applicable" },
    { question: "scores.entry", value: "undetermined", status: "uncertain" },
    { question: "scores.demand", value: "undetermined", status: "uncertain" },
    { question: "scores.demand", value: 4, status: "supported" },
    { question: "scores.growth", value: 3, status: "supported" },
    { question: "scores.unknown", value: 5, status: "supported" },
  ]);
  assert.deepEqual(
    Object.entries(card).map(([key, { rank, sentinel, part }]) => [key, rank, sentinel, part]),
    [
      ["demand_validation", 4, null, "demand"],
      ["growth_validation", 3, null, "growth"],
      ["entry_room", null, "undetermined", "entry"],
      ["playbook_learnability", null, "not_applicable", "playbook"],
      ["build_ease", 5, null, "build"],
    ],
  );
  assert.equal(card.build_ease.basis, "A weekend with off-the-shelf parts [e1].");
  assert.deepEqual(card.build_ease.refs, ["e1"]);
  assert.equal(card.demand_validation.basis, "");
  // (4 + 3 + 5) / 3 on a scale of 100
  assert.equal(compositeScore(card), 80);
  for (const scores of [
    null,
    [],
    { bad: true },
    [{ question: "scores.demand", value: 9, status: "supported" }],
    [{ question: "scores.demand", value: 4, status: "refuted" }],
  ])
    assert.deepEqual(teardownScorecard(scores), {});
});

test("gaps are named once, and a teardown without any has none", () => {
  const coverage = {
    questionsTotal: 96,
    questionsAnswered: 94,
    handsOn: "included",
    missing: ["traffic.visits@deep", "traffic.visits@quick", "scores.build@deep", "made.up_one@deep"],
    failed: ["traffic.channels@quick"],
    expired: ["pricing.plans@deep"],
  };
  assert.deepEqual(teardownCoverage(coverage, "2026-12-22T05:47:34.702Z", "en"), {
    saved: { date: "2026-12-22", answered: 94, total: 96 },
    gaps: {
      // A question newer than this package still reads as words
      missing: ["Monthly visits", "Ease of building", "made up one"],
      // Kept apart: the data did not come back, which is not the same as nobody asking
      failed: ["Traffic channels"],
      expired: ["Pricing & plans"],
      untested: false,
    },
  });
  const whole = { ...coverage, missing: [], failed: [], expired: [] };
  assert.equal("gaps" in teardownCoverage(whole, "2026-12-22", "en"), false);
  assert.deepEqual(
    teardownCoverage({ ...whole, handsOn: "skipped_no_browser" }, "2026-12-22", "en").gaps,
    { missing: [], failed: [], expired: [], untested: true },
  );
  // Data that did not come back is a gap by itself, and an older teardown names none
  assert.deepEqual(teardownCoverage({ ...whole, failed: ["traffic.channels@quick"] }, "2026-12-22", "en").gaps?.failed, [
    "Traffic channels",
  ]);
  const { failed: _failed, ...older } = coverage;
  assert.deepEqual(teardownCoverage(older, "2026-12-22", "en").gaps?.failed, []);
});

test("timeline attaches to the overview chapter and joins source numbering in reading order", () => {
  const { report, ledger } = teardown({
    chapters: [
      chapter("overview", ["Origin story [e2]."]),
      chapter("growth", ["Search grew [e3]."]),
    ],
    timeline: [
      { date: "2023-05-01", kind: "identity", event: "Domain registered.", refs: ["e1"] },
      { timing_note: "Late 2024", kind: "growth", event: "Traffic crossed 1M visits [e2]." },
    ],
    evidence: [line("e1"), line("e2"), line("e3")],
  });
  assert.equal(report.history_section, "overview-s1");
  assert.equal(report.timeline.length, 2);
  assert.deepEqual(report.timeline[0], {
    date: "2023-05-01",
    event: "Domain registered.",
    kind: "identity",
    phase: "",
    timing_note: "",
    sources: ["e1"],
  });
  assert.deepEqual(report.timeline[1], {
    date: "",
    event: "Traffic crossed 1M visits [e2].",
    kind: "growth",
    phase: "",
    timing_note: "Late 2024",
    sources: [],
  });
  // Timeline comes before overview prose in reading order, so e1 is numbered before e2 and e3.
  assert.equal(ledger.numbers.get("e1"), 1);
  assert.equal(ledger.numbers.get("e2"), 2);
  assert.equal(ledger.numbers.get("e3"), 3);

  // Without an overview chapter, timeline falls back to the first chapter.
  const noOverview = teardown({
    chapters: [chapter("growth", ["Search grew [e2]."])],
    timeline: [{ date: "2024-06", kind: "growth", event: "Search spike.", refs: ["e1"] }],
    evidence: [line("e1"), line("e2")],
  });
  assert.equal(noOverview.report.history_section, "growth-s1");
});

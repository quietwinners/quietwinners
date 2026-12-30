// What a saved teardown keeps apart from its prose: the values its figures show, its cover, its scores.
import assert from "node:assert/strict";
import test from "node:test";

import {
  citedNumbers,
  defaultRegistry,
  evidenceInfo,
  latestFindings,
  readerProblems,
  readerWarnings,
  resolveDraftFigures,
  savedKeyFacts,
  savedScorecard,
  shownEvidence,
} from "../dist/index.js";

const reg = defaultRegistry();
const now = new Date("2026-12-01T00:00:00Z");

const finding = (findingId, question, value, extra) => ({
  findingId,
  question,
  value,
  param: null,
  layer: "private",
  level: "deep",
  version: 1,
  status: "supported",
  claimType: "estimated",
  statement: `Statement of ${findingId}.`,
  asOf: "2026-11-20",
  numbers: ["e1"],
  ...extra,
});
const context = (findings, evidence = []) => ({
  reg,
  findings: new Map(findings.map((f) => [f.findingId, f])),
  latestByQuestion: latestFindings(reg, findings, now),
  evidence: new Map(evidence),
  numbersOf: (f) => f.numbers,
});
const answers = (findings) => ({ reg, findings, now, numbersOf: (f) => f.numbers });
const visits = { low: 40_000, high: null, unit: "visits_per_month" };

const table = (id, cells, extra) => ({
  id,
  chapter: "growth",
  kind: "table",
  title: id,
  columns: cells.map((_, i) => `Column ${i}`),
  rows: [{ label: "Row", cells }],
  ...extra,
});
const noBlocks = async () => null;

test("a reference shows a finding, the latest answer to a question, or a quote", async () => {
  const findings = [
    finding("old", "traffic.visits", { ...visits, low: 1000 }),
    finding("new", "traffic.visits", visits, { version: 2, numbers: ["e2"] }),
    finding("official", "traffic.visits", { ...visits, low: 9000 }, { layer: "official", version: 9 }),
    finding("stale", "pricing.plans", "Pro", { asOf: "2020-01-01" }),
  ];
  const quote = evidenceInfo({ kind: "quote", quote: "Pro is $19", url: "https://a.example/" });
  const cells = [{ ref: "f:old" }, { ref: "b:traffic.visits" }, { ref: "e3" }, { text: "Note" }];
  const { figures, shown, problems, sound } = await resolveDraftFigures(
    context(findings, [["e3", quote]]),
    [table("t", cells)],
    [],
    noBlocks,
  );
  assert.deepEqual(problems, []);
  assert.deepEqual(sound, [true]);
  assert.deepEqual(
    figures[0].resolved.cells[0].map((cell) => cell && [cell.value?.low ?? cell.display, cell.source]),
    // The reader's own newest finding answers a question before an official one
    [[1000, "e1"], [40_000, "e2"], ["Pro is $19", "e3"], null],
  );
  assert.deepEqual(shown[0].shows.map(({ label, source }) => [label, source]), [["Row \u00b7 Column 0", "e1"], ["Row \u00b7 Column 1", "e2"]]);

  const missing = [{ ref: "f:gone" }, { ref: "e9" }, { ref: "b:pricing.plans" }];
  const failed = await resolveDraftFigures(context(findings), [table("t", missing)], [], noBlocks);
  assert.deepEqual(
    failed.problems.map(({ code, path }) => [code, path]),
    missing.map((_, i) => ["UNRESOLVED_REF", `figures[0].rows[0].cells[${i}].ref`]),
  );
  assert.deepEqual(failed.sound, [false]);
});

test("a list in refs becomes rows named by what each item is called, however a store orders its fields", async () => {
  const terms = [{ trend: "growing", volume: 6600, country: "US", keyword: "daily word game" }];
  const { figures } = await resolveDraftFigures(
    context([finding("terms", "demand_terms.volume", terms)]),
    [table("t", [], { rows: undefined, columns: undefined, refs: ["f:terms"] })],
    [],
    noBlocks,
  );
  const [ref] = figures[0].resolved.refs;
  assert.deepEqual(
    ref.rows.map(({ label }) => label),
    ["daily word game"],
  );
  assert.deepEqual(Object.keys(ref.value[0]), ["keyword", "country", "volume", "trend"]);
});

// The first drafts of three real teardowns put one-item lists in cells: the search volume of a term,
// a store's rating, a review site's score. All of them came back with these cells refused.
test("a cell reads a list of one item at the number its row would be drawn at, under the label the draft gives", async () => {
  const one = [
    ["d1", "demand_terms.volume", [{ trend: "growing", volume: 40_500, country: "US", keyword: "audio transcriber" }], 40_500],
    ["d2", "demand_terms.volume", [{ language: "en", volume: 0, keyword: "krillion game", country: "US" }], 0],
    ["d3", "store.metrics", [{ ratings: 1200, store: "app_store", rating: 4.6, downloads: null }], 4.6],
    ["d4", "reviews_data.ratings", [{ site: "trustpilot", reviews: 87, rating: 2.1 }], 2.1],
  ];
  const { figures, shown, problems } = await resolveDraftFigures(
    context(one.map(([id, question, value]) => finding(id, question, value))),
    [
      {
        ...table("bars", []),
        kind: "bars",
        columns: undefined,
        rows: one.map(([id]) => ({ label: `Label of ${id}`, cells: [{ ref: `f:${id}` }] })),
      },
      ...one.map(([id]) => ({ ...table(id, []), rows: undefined, columns: undefined, refs: [`f:${id}`] })),
    ],
    [],
    noBlocks,
  );
  assert.deepEqual(problems, []);
  const [bars, ...lists] = figures;
  assert.deepEqual(
    bars.resolved.cells.map(([cell]) => cell.value),
    one.map(([, , , number]) => number),
  );
  assert.deepEqual(
    shown[0].shows.map(({ label, value, source }) => [label, value, source]),
    [
      ["Label of d1", "40,500", "e1"],
      ["Label of d2", "0", "e1"],
      ["Label of d3", "4.6", "e1"],
      ["Label of d4", "2.1", "e1"],
    ],
  );
  // The same number the list is drawn at when it expands into rows: the first in its defined order
  const drawnAt = ({ resolved }) =>
    Object.values(resolved.refs[0].value[0]).find((value) => typeof value === "number");
  assert.deepEqual(lists.map(drawnAt), one.map(([, , , number]) => number));

  const more = [
    finding("two", "demand_terms.volume", [{ keyword: "a", volume: 1 }, { keyword: "b", volume: 2 }]),
    finding("none", "demand_terms.volume", []),
    finding("words", "team.founders", [{ name: "Ada", role: "founder" }]),
  ];
  const cells = more.map((f) => ({ ref: `f:${f.findingId}` }));
  const refused = await resolveDraftFigures(context(more), [table("t", cells)], [], noBlocks);
  assert.equal(refused.problems.length, 3);
  for (const { problem } of refused.problems) assert.match(problem, /put it in the figure's refs/);
});

test("a data block takes a snapshot of collected data and the evidence behind it", async () => {
  const block = (name) => ({ id: name, chapter: "growth", kind: "data_block", block: name, title: name });
  const { dataBlocks, problems, sound } = await resolveDraftFigures(
    context([]),
    [block("cluster-panel"), block("seo-panel")],
    [],
    async (name) => (name === "cluster-panel" ? { data: [{ pages: 3 }], refs: ["e7"] } : null),
  );
  assert.deepEqual(dataBlocks, {
    "cluster-panel": [{ pages: 3 }],
    refs: { "cluster-panel": ["e7"] },
  });
  assert.deepEqual(
    problems.map(({ code, path }) => [code, path]),
    [["NO_BLOCK_DATA", "figures[1].block"]],
  );
  assert.deepEqual(sound, [true, false]);
});

test("a figure whose structure is wrong is not finished", async () => {
  const shape = [{ code: "FIELD_NOT_FOR_KIND", path: "figures[1].rows", problem: "" }];
  const figures = [table("a", [{ text: "x" }]), table("b", [{ text: "x" }])];
  const { sound } = await resolveDraftFigures(context([]), figures, shape, noBlocks);
  assert.deepEqual(sound, [true, false]);
});

test("the cover keeps fresh answers of both layers, with the line written for its readers", () => {
  const facts = savedKeyFacts(
    answers([
      finding("mine", "engine.primary", "seo-led: Search brings most visits"),
      finding("theirs", "engine.primary", "seo-led", { layer: "official" }),
      finding("stale", "traffic.visits", visits, { asOf: "2020-01-01" }),
      finding("other", "pricing.plans", []),
    ]),
    { growth_engine: "Converter pages that rank on Google" },
  );
  assert.deepEqual(Object.keys(facts), ["engine.primary"]);
  assert.deepEqual(facts["engine.primary"][0], {
    finding_id: "mine",
    param: null,
    value: "seo-led: Search brings most visits",
    status: "supported",
    claim_type: "estimated",
    as_of: "2026-11-20",
    by: "you",
    evidence: ["e1"],
    line: "Converter pages that rank on Google",
  });
  assert.equal(facts["engine.primary"][1].by, "official");
});

test("the size of the team is worded from what the research says about it", () => {
  const team = [
    finding("count", "team_data.headcount", { low: 30, unit: "people" }),
    finding("shape", "team.shape", "Solo founder, no employees"),
  ];
  const facts = savedKeyFacts(answers(team), { team_size: "One founder" });
  assert.deepEqual(
    Object.values(facts).map(([{ finding_id: id, line }]) => [id, line]),
    [
      ["count", undefined],
      ["shape", "One founder"],
    ],
  );
  const missed = (draft, findings) =>
    readerWarnings(draft, { reg, findings, now }).map(({ code, path }) => `${code} ${path}`);
  assert.deepEqual(missed({ one_pager: {} }, team), ["COVER_LINE_MISSING cover_lines.team_size"]);
  assert.deepEqual(missed({ one_pager: {} }, team.slice(0, 1)), []);
  assert.deepEqual(
    readerProblems({ cover_lines: { team_size: "One founder [e1]" } }, new Set(["e1"]), answers(team)).map(
      ({ code, path }) => `${code} ${path}`,
    ),
    ["COVER_LINE_MARKS cover_lines.team_size"],
  );
});

test("a score says why in words for readers, and what those words cite is shown with it", () => {
  const scores = savedScorecard(answers([finding("s", "scores.build", 4), finding("t", "traffic.visits", visits)]), {
    build: "Off-the-shelf parts cover it [e2].",
  });
  assert.deepEqual(
    scores.map(({ question, value, basis, evidence }) => [question, value, basis, evidence]),
    [["scores.build", 4, "Off-the-shelf parts cover it [e2].", ["e2", "e1"]]],
  );
  const cell = (source) => ({ ref: "f:x", display: "", value: 1, claim_type: null, source });
  const figures = [{ resolved: { cells: [[cell("e5"), null, cell("f:x")]], refs: [cell("e6")] } }];
  assert.deepEqual(shownEvidence(figures, {}, scores), ["e5", "e6", "e2", "e1"]);
});

test("words for readers carry no stray marks, and a code block is closed", () => {
  const section = (body) => ({ heading: "Prompt", body });
  const problems = readerProblems(
    {
      cover_lines: { growth_engine: "Search [e1]", top_dependency: "Google", funding: "[fig:a]" },
      score_basis: { demand: "Asked for often [e1].", build: "Easy [e9].", entry: "See [fig:a]." },
      chapters: [
        {
          key: "build",
          title: "Build",
          sections: [
            section("See [e1].\n\n```\nBuild it.\n```"),
            section("Copy this:\n\n```\nBuild it.\n\nThen ship."),
            section("~~~\nBuild it like [e1].\n~~~"),
          ],
        },
      ],
    },
    new Set(["e1"]),
    answers([]),
  );
  assert.deepEqual(
    problems.map(({ code, path }) => [code, path]),
    [
      ["COVER_LINE_MARKS", "cover_lines.growth_engine"],
      ["COVER_LINE_MARKS", "cover_lines.funding"],
      ["UNKNOWN_EVIDENCE", "score_basis.build"],
      ["FIGURE_IN_SCORE_BASIS", "score_basis.entry"],
      ["CODE_BLOCK_OPEN", "chapters[0].sections[1].body"],
      ["CODE_BLOCK_MARKS", "chapters[0].sections[2].body"],
    ],
  );
  assert.deepEqual(readerProblems({}, new Set(), answers([])), []);
});

const chapter = (key, ...bodies) => ({
  key,
  title: key,
  sections: bodies.map((body, i) => ({ heading: `${key} ${i + 1}`, body })),
});

test("a score needs its reason, and the starter prompt a block to copy", () => {
  const findings = [
    finding("demand", "scores.demand", 4),
    finding("build", "scores.build", "undetermined", { status: "uncertain" }),
    finding("growth", "scores.growth", null, { status: "not_found" }),
    finding("old", "scores.entry", 3, { asOf: "2020-01-01" }),
  ];
  const wrong = (draft) =>
    readerProblems(draft, new Set(["e1"]), answers(findings)).map(({ code, path }) => `${code} ${path}`);
  const prompt = "Paste this:\n\n```\nBuild me an editor.\n```";
  const draft = {
    one_pager: { headline: "" },
    include_scorecard: true,
    score_basis: { demand: "Asked for often [e1].", build: " " },
    chapters: [chapter("growth", "Search leads."), chapter("build", "The angle.", "Build me an editor.")],
  };
  // Growth has no score, and the one on entry is out of date, so neither is shown
  assert.deepEqual(wrong(draft), [
    "SCORE_BASIS_MISSING score_basis.build",
    "STARTER_PROMPT_NOT_FENCED chapters[1]",
  ]);
  const { chapters, one_pager: onePager, ...words } = draft;
  const basis = ["SCORE_BASIS_MISSING score_basis.build"];
  assert.deepEqual(wrong({ ...words, one_pager: onePager }), basis);
  assert.deepEqual(wrong({ ...words, chapters: [chapter("growth", "Search leads.")] }), basis);
  assert.deepEqual(wrong({ ...words, figures: [] }), [], "a check of figures alone asks for neither");
  assert.deepEqual(wrong({ ...draft, include_scorecard: false, chapters: [chapter("build", "", prompt)] }), []);
  assert.deepEqual(wrong({ chapters: [chapter("growth", "Search leads.")] }), []);
  // A block that is never closed is no block to copy
  assert.deepEqual(wrong({ chapters: [chapter("build", prompt.slice(0, -3))] }), [
    "STARTER_PROMPT_NOT_FENCED chapters[0]",
    "CODE_BLOCK_OPEN chapters[0].sections[0].body",
  ]);
  assert.deepEqual(
    wrong({ ...draft, score_basis: { ...draft.score_basis, build: "Parts exist [e1]." }, chapters: [chapter("build", prompt)] }),
    [],
  );
});

test("a draft is told what readers would miss, and only about answers there are", () => {
  const findings = [
    finding("engine", "engine.primary", "seo-led"),
    finding("dependency", "top_dependency.fact", "Google search"),
    finding("funding", "team.funding", null, { status: "not_found" }),
    finding("demand", "scores.demand", 4),
  ];
  const missed = (draft) =>
    readerWarnings(draft, { reg, findings, now }).map(({ code, path }) => `${code} ${path}`);
  const draft = {
    one_pager: { headline: "" },
    cover_lines: { growth_engine: "Pages that rank on Google" },
    include_scorecard: true,
    chapters: [chapter("growth", "Search leads.")],
  };
  assert.deepEqual(missed(draft), ["COVER_LINE_MISSING cover_lines.top_dependency"]);
  assert.deepEqual(
    missed({ ...draft, cover_lines: { ...draft.cover_lines, top_dependency: "Google" } }),
    [],
  );
  assert.deepEqual(missed({ figures: [] }), [], "a check of figures alone asks for nothing");
  assert.deepEqual(
    readerWarnings({ include_scorecard: true }, { reg, findings: findings.slice(0, 3), now }).map(
      ({ code }) => code,
    ),
    ["NO_SCORES"],
  );
});

test("timeline events check dates, marks, citations, and warn when overview omits them", () => {
  const problems = readerProblems(
    {
      timeline: [
        { date: "2024-03-01", kind: "identity", event: "Domain registered.", refs: ["e1"] },
        { timing_note: "Early 2025", kind: "product", event: "Launched public beta [e1]." },
        { kind: "growth", event: "Missing date and note." },
        { date: "2025-02-30", kind: "deal", event: "Impossible calendar date." },
        {
          date: "2025-06",
          timing_note: "Mid-year [e1]",
          kind: "public",
          event: "See [fig:a] and [e9].",
          refs: ["e8"],
        },
      ],
    },
    new Set(["e1"]),
    answers([]),
  );
  assert.deepEqual(
    problems.map(({ code, path }) => [code, path]),
    [
      ["TIMELINE_DATE_REQUIRED", "timeline[2]"],
      ["INVALID_TIMELINE_DATE", "timeline[3].date"],
      ["TIMELINE_NOTE_MARKS", "timeline[4].timing_note"],
      ["FIGURE_IN_TIMELINE", "timeline[4].event"],
      ["UNKNOWN_EVIDENCE", "timeline[4].event"],
      ["UNKNOWN_EVIDENCE", "timeline[4].refs"],
    ],
  );
  assert.deepEqual(
    citedNumbers({
      plan_id: "p1",
      idempotency_key: "key-12345678",
      timeline: [
        { date: "2024-03", kind: "product", event: "Launched [e2].", refs: ["e1", "e2"] },
      ],
    }),
    ["e2", "e1"],
  );

  const launchFindings = [finding("launch", "origin.launch", "2024-03-01")];
  const overviewChapter = {
    key: "overview",
    title: "Overview",
    sections: [{ heading: "Origin", body: "Built in 2024 [e1]." }],
  };
  assert.deepEqual(
    readerWarnings({ chapters: [overviewChapter] }, { reg, findings: launchFindings, now }).map(
      ({ code, path }) => [code, path],
    ),
    [["TIMELINE_MISSING", "timeline"]],
  );
  assert.deepEqual(
    readerWarnings(
      {
        chapters: [overviewChapter],
        timeline: [{ date: "2024-03-01", kind: "product", event: "Launched.", refs: ["e1"] }],
      },
      { reg, findings: launchFindings, now },
    ),
    [],
  );
});

// What a check of a draft says back: values the server looked up for the figures of the call, each
// mistake once and with the name of its place, and nothing the agent wrote itself.
import assert from "node:assert/strict";
import test from "node:test";

import {
  checkResult,
  defaultRegistry,
  evidenceInfo,
  namedPaths,
  readerProblems,
  replyToCall,
  resolveDraftFigures,
  sameMistakesOnce,
  textProblems,
} from "../dist/index.js";

const finding = (findingId, question, value) => ({
  findingId,
  question,
  value,
  status: "supported",
  claimType: "estimated",
  statement: `Statement of ${findingId}.`,
});
const FINDINGS = [
  finding("visits", "traffic.visits", { low: 40_000, unit: "visits_per_month" }),
  finding("terms", "demand_terms.volume", [
    { keyword: "word game", volume: 900 },
    { keyword: "daily puzzle", volume: 300 },
  ]),
  finding("review", "build_time.estimate", { low: 1, high: 2, unit: "weeks" }),
];
const context = {
  reg: defaultRegistry(),
  findings: new Map(FINDINGS.map((f) => [f.findingId, f])),
  latestByQuestion: new Map([["traffic.visits", FINDINGS[0]]]),
  evidence: new Map([["e3", evidenceInfo({ kind: "quote", quote: "Pro is $19", url: "https://a.example/" })]]),
  numbersOf: () => ["e1"],
};
const blockData = async () => ({ data: [{ pages: 3 }], refs: ["e7"] });
const figure = (id, kind, extra) => ({ id, chapter: "growth", kind, title: `Title of ${id}`, ...extra });
const shownOf = async (...figures) => {
  const { shown, problems } = await resolveDraftFigures(context, figures, [], blockData);
  assert.deepEqual(problems, []);
  // Its place and title are for an agent that takes the draft over, and stay out of the reply to a call
  assert.deepEqual(shown.map(({ chapter, title }) => [chapter, title]), figures.map(({ chapter, title }) => [chapter, title]));
  return shown.map(({ chapter, title, ...figure }) => figure);
};

test("a check gives the values the server looked up, and no word, constant or quote of the draft", async () => {
  const shown = await shownOf(
    figure("rivals", "table", {
      columns: ["Price", "Visits", "Weak spot"],
      rows: [{ label: "Acme", cells: [{ ref: "e3" }, { ref: "b:traffic.visits" }, { text: "No phone app" }] }],
    }),
    figure("terms", "bars", { refs: ["f:terms"] }),
    figure("yearly", "calc", {
      rows: [
        { label: "Visits a month", cells: [{ ref: "f:visits" }] },
        { label: "Months in a year", cells: [{ value: 12 }] },
      ],
      ops: ["*"],
      result: { label: "Visits a year", unit: "number" },
    }),
    figure("pairs", "bull_bear", {
      relation: "claim_vs_record",
      columns: ["Claim", "Record"],
      rows: [{ label: "Visits", cells: [{ ref: "e3" }, { ref: "f:visits" }] }],
    }),
    figure("steps", "build_plan", {
      rows: [
        { label: "Editor", cells: [{ text: "Upload and trim" }, { ref: "f:visits" }], step: "work", time: { low: 3, high: 5, unit: "days" } },
        { label: "App review", cells: [{ ref: "f:review" }], step: "wait" },
      ],
      not_in_first: ["Team accounts"],
    }),
  );
  assert.deepEqual(shown, [
    { id: "rivals", shows: [{ label: "Acme \u00b7 Visits", value: "40,000 visits per month", source: "e1" }] },
    {
      id: "terms",
      shows: [
        { label: "word game", value: "volume: 900", source: "e1" },
        { label: "daily puzzle", value: "volume: 300", source: "e1" },
      ],
    },
    { id: "yearly", shows: [{ label: "Visits a month", value: "40,000 visits per month", source: "e1" }] },
    // One side of a contrast reads a finding by its sentence, which the draft does not have
    { id: "pairs", shows: [{ label: "Visits \u00b7 Record", value: "Statement of visits.", source: "e1" }] },
    {
      id: "steps",
      shows: [
        { label: "Editor", value: "3\u20135 days", source: "e1" },
        { label: "App review", value: "7\u201314 days", source: "e1" },
      ],
    },
  ]);
});

test("a figure with nothing looked up comes back as its id", async () => {
  const shown = await shownOf(
    figure("notes", "table", { columns: ["Weak spot"], rows: [{ label: "Acme", cells: [{ text: "No phone app" }] }] }),
    figure("voices", "quotes", { refs: ["e3"] }),
    figure("visits", "data_block", { block: "traffic-block" }),
  );
  assert.deepEqual(shown, [{ id: "notes" }, { id: "voices" }, { id: "visits" }]);
});

test("a step of a build plan may rest on a list, because the page prints none of what it cites", async () => {
  const plan = figure("steps", "build_plan", {
    rows: [{ label: "Editor", cells: [{ text: "Upload" }, { ref: "f:terms" }], step: "work" }],
  });
  assert.deepEqual(await shownOf(plan), [{ id: "steps" }]);
  const { figures } = await resolveDraftFigures(context, [plan], [], blockData);
  assert.equal(figures[0].resolved.cells[0][1].source, "e1");

  // Anywhere else a list still needs its rows, and where a figure has none the advice is another
  const refused = async (kind, ref) => {
    const { problems } = await resolveDraftFigures(context, [figure("t", kind, { rows: [{ label: "Row", cells: [{ ref }] }] })], [], blockData);
    assert.deepEqual(problems.map(({ code, path }) => [code, path]), [["UNRESOLVED_REF", "figures[0].rows[0].cells[0].ref"]], kind);
    return problems[0].problem;
  };
  for (const kind of ["table", "probe_log", "kpis", "bars", "line", "share"])
    assert.match(await refused(kind, "f:terms"), /put it in the figure's refs/);
  for (const kind of ["change", "calc"]) {
    assert.equal(await refused(kind, "f:terms"), `a ${kind} takes one value here and this is a list; cite a finding that is one value`);
    assert.match(await refused(kind, "f:gone"), /^no valid finding has the ID gone/);
  }
});

const section = (body) => ({ heading: "Heading", body });
const DRAFT = {
  plan_id: "plan_1",
  idempotency_key: "key-12345",
  one_pager: { headline: "Acme sells a small tool." },
  chapters: [
    { key: "overview", title: "Overview", sections: [section("Text")] },
    { key: "growth", title: "Growth", sections: [section("Text")] },
  ],
  figures: [figure("rivals", "table"), figure("visits", "data_block"), figure("terms", "bars")],
};
const FOUND = {
  errors: [{ code: "UNKNOWN_EVIDENCE", path: "chapters[1].sections[0].body", problem: "e9 is not yours" }],
  warnings: [{ code: "PART_LEFT_OUT", path: "figures[1]", problem: "left out" }],
  lengths: [{ path: "chapters[1]", count: 1, unit: "words", soft_limit: 1100, hard_limit: 5500 }],
  shown: [
    { id: "rivals", chapter: "growth", title: "Rivals" },
    { id: "visits", chapter: "growth", title: "Visits" },
    { id: "terms", chapter: "growth", title: "Terms", shows: [{ label: "word game", value: "900", source: "e1" }] },
  ],
};

test("the result of a check has every figure of the draft; the reply to its call has the ones it sent, without their titles", () => {
  const result = checkResult(DRAFT, FOUND);
  assert.deepEqual(result.figures, FOUND.shown);
  const reply = replyToCall(result, DRAFT);
  assert.deepEqual(reply.figures, [{ id: "rivals" }, { id: "visits" }, { id: "terms", shows: FOUND.shown[2].shows }]);
  assert.deepEqual(Object.keys(reply), Object.keys(result));
  assert.deepEqual(replyToCall(result, { figures: [DRAFT.figures[2]] }).figures, [reply.figures[2]]);
  // Chapters alone, sentences alone, and a save bring no figure
  for (const call of [{ chapters: DRAFT.chapters }, { edits: [] }, { figures: [] }, {}]) {
    const { figures: _all, ...rest } = result;
    assert.deepEqual(replyToCall(result, call, FOUND.shown), rest);
  }
  // Nor does a call that is still running, or done saving
  for (const other of [{ status: "pending", task_id: "task_1" }, { status: "saved", url: "https://a.example/" }])
    assert.deepEqual(replyToCall(other, DRAFT, FOUND.shown), other);
});

test("a figure whose values changed since the last check comes back though the call did not send it", () => {
  const result = checkResult(DRAFT, FOUND);
  const before = (shows, id = "terms") => replyToCall(result, { edits: [] }, [{ id, ...(shows && { shows }) }]).figures;
  const [now] = FOUND.shown[2].shows;
  assert.deepEqual(before([{ ...now, value: "700" }]), [{ id: "terms", shows: [now] }]);
  assert.deepEqual(before([{ ...now, source: "e2" }]), [{ id: "terms", shows: [now] }]);
  // An answer that has come in since: the figure had nothing to show before
  assert.deepEqual(before(undefined), [{ id: "terms", shows: [now] }]);
  assert.equal(before([now]), undefined);
  // A label is the draft's own word, and a figure the last check did not have is nothing that changed
  assert.equal(before([{ ...now, label: "Word games" }]), undefined);
  assert.equal(before([{ ...now, value: "700" }], "other"), undefined);
  // Values that are gone are errors, which say so themselves
  assert.equal(replyToCall(result, { edits: [] }, [{ id: "rivals", shows: [now] }]).figures, undefined);
});

test("errors and lengths name their chapter or figure; warnings go out as they come", () => {
  const reply = checkResult(DRAFT, { ...FOUND, shown: [] });
  assert.deepEqual(Object.keys(reply), ["errors", "warnings", "lengths"]);
  assert.deepEqual(reply.errors, [{ ...FOUND.errors[0], path: "chapters[growth].sections[0].body" }]);
  // This one points into the call, where figure 1 may be another than in the draft
  assert.deepEqual(reply.warnings, FOUND.warnings);
  assert.deepEqual(reply.lengths, [{ ...FOUND.lengths[0], path: "chapters[growth]" }]);
  const { one_pager: _pager, chapters: _chapters, ...figuresOnly } = DRAFT;
  assert.equal("lengths" in checkResult(figuresOnly, FOUND), false);
});

test("only the chapter or figure a path starts with is named, and only when the draft has it", () => {
  const named = (...paths) => namedPaths(DRAFT, paths.map((path) => ({ path }))).map(({ path }) => path);
  assert.deepEqual(named("figures[2]", "figures[0].rows[1].cells[0].ref", "chapters[0].sections[1].heading"), [
    "figures[terms]",
    "figures[rivals].rows[1].cells[0].ref",
    "chapters[overview].sections[1].heading",
  ]);
  const others = ["figures", "figures[rivals].rows[0]", "figures[7].title", "timeline[1].date", "one_pager.headline", "plan_id"];
  assert.deepEqual(named(...others), others);
  assert.deepEqual(namedPaths({}, [{ path: "figures[0].id" }]), [{ path: "figures[0].id" }]);
});

test("one mistake in many rows and figures is one problem that says where they all are", () => {
  const at = (path, problem = "no such unit", code = "FIGURE_UNIT") => ({ code, path, problem });
  assert.deepEqual(
    sameMistakesOnce([
      ...[0, 1, 2, 3, 5].map((r) => at(`figures[terms].rows[${r}].cells[0].ref`)),
      at("figures[terms].rows[4].cells[0].ref", "has no value"),
      at("figures[rivals].rows[1].cells[0].ref"),
      at("figures[rivals].rows[1].cells[2].ref"),
      at("figures[rivals].rows[1].cells[2].ref"),
      at("figures[rivals].rows[2].cells[0].ref", "no such unit", "FIGURE_VALUE"),
    ]),
    [
      at(
        "figures[terms].rows[0-3,5].cells[0].ref",
        "no such unit (the same in figures[rivals].rows[1].cells[0].ref, figures[rivals].rows[1].cells[2].ref)",
      ),
      at("figures[terms].rows[4].cells[0].ref", "has no value"),
      at("figures[rivals].rows[2].cells[0].ref", "no such unit", "FIGURE_VALUE"),
    ],
  );
  // Rows are in the order of the figure, however they were found
  assert.deepEqual(sameMistakesOnce([at("figures[a].rows[10]"), at("figures[a].rows[2]"), at("figures[a].rows[9]")]), [at("figures[a].rows[2,9-10]")]);
  assert.deepEqual(sameMistakesOnce([]), []);
});

test("scores without their reasons are one problem", () => {
  const scored = ["demand", "growth"].map((key) => ({ ...finding(key, `scores.${key}`, 4), asOf: "2026-11-20", level: "deep" }));
  const draft = { ...DRAFT, include_scorecard: true };
  const answers = { reg: context.reg, findings: scored, now: new Date("2026-12-01T00:00:00Z") };
  const { errors } = checkResult(draft, { ...FOUND, errors: readerProblems(draft, new Set(), answers) });
  assert.deepEqual(errors.map(({ code, path }) => [code, path]), [["SCORE_BASIS_MISSING", "score_basis.demand"]]);
  assert.match(errors[0].problem, /\(the same in score_basis\.growth\)$/);
});

test("figures nobody placed are one problem, and those of a chapter still to come are none", () => {
  const chapters = [{ key: "growth", title: "Growth", sections: [section("Visits rise ([fig:visits]).")] }];
  const figures = [
    ...["visits", "terms", "rivals"].map((id) => figure(id, "table")),
    { ...figure("prices", "table"), chapter: "demand" },
  ];
  const draft = { ...DRAFT, one_pager: undefined, chapters, figures };
  const { errors } = checkResult(draft, { ...FOUND, errors: textProblems(draft, new Set()) });
  assert.deepEqual(errors.map(({ code, path }) => [code, path]), [["FIGURE_NOT_PLACED", "figures[visits]"]]);
  assert.match(errors[0].problem, /\(the same in figures\[terms\], figures\[rivals\]\)$/);
});

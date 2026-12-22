// What only a build plan takes: how long each step takes, and features left for a later version.
import assert from "node:assert/strict";
import test from "node:test";

import {
  defaultRegistry,
  figureShapeProblems,
  latestFindings,
  planTimeOf,
  resolveDraftFigures,
} from "../dist/index.js";

const days = (low, high) => ({ low, ...(high && { high }), unit: "days" });
const row = (label, cells, extra) => ({ label, cells, ...extra });
const basis = { ref: "f:plan" };
const plan = (rows, extra) => ({
  id: "plan",
  chapter: "build",
  kind: "build_plan",
  title: "Three weeks to a paid version",
  rows,
  ...extra,
});
const problems = (...figures) =>
  figureShapeProblems(figures).map(({ code, path }) => `${path} ${code}`);

test("a step keeps one text cell and a time that rests on something", () => {
  const good = plan(
    [
      row("Editor", [{ text: "Upload and trim" }, basis], { step: "work", time: days(3, 5) }),
      row("App review", [basis], { step: "wait", time: { low: 1, unit: "weeks" } }),
      row("Payments", [{ text: "After ten paying users" }], { step: "gate" }),
      row("Launch", [], { step: "work" }),
    ],
    { not_in_first: ["Team accounts"], columns: [] },
  );
  assert.deepEqual(problems(good), []);

  const bad = plan(
    [
      row("Editor", [{ text: "Upload" }, basis, { text: "3-5 days" }, { text: "You" }], { step: "work" }),
      row("App review", [basis], { step: "wait", time: days(5, 3) }),
      row("Launch", [basis], { step: "work", time: days(0) }),
      row("Payments", [], { step: "gate", time: days(1) }),
      row("Pages", [{ text: "Write them" }], { step: "work", time: days(2) }),
    ],
    { columns: ["Task", "Time", "Who"] },
  );
  assert.deepEqual(problems(good, bad), [
    "figures[1].id DUPLICATE_FIGURE",
    "figures[1].columns FIGURE_CONTRACT",
    "figures[1].rows[0].cells[2].text FIGURE_CONTRACT",
    "figures[1].rows[0].cells[3].text FIGURE_CONTRACT",
    "figures[1].rows[1].time.high FIGURE_VALUE",
    "figures[1].rows[2].time.low FIGURE_VALUE",
    "figures[1].rows[3].time FIGURE_CONTRACT",
    "figures[1].rows[4].cells FIGURE_CONTRACT",
  ]);
});

test("other figures take neither, whether or not they have rows", () => {
  const table = {
    id: "table",
    chapter: "growth",
    kind: "table",
    title: "Tactics",
    rows: [row("Search", [{ text: "Works" }], { time: days(1) })],
    columns: ["Verdict"],
    not_in_first: ["Team accounts"],
  };
  const block = {
    id: "traffic",
    chapter: "growth",
    kind: "data_block",
    block: "traffic-block",
    title: "Traffic",
    not_in_first: ["Team accounts"],
  };
  assert.deepEqual(problems(table, block), [
    "figures[0].not_in_first FIGURE_CONTRACT",
    "figures[0].rows[0].time FIGURE_CONTRACT",
    "figures[1].not_in_first FIGURE_CONTRACT",
  ]);
  assert.deepEqual(problems({ ...table, rows: [row("Search", [{ text: "Works" }])], not_in_first: [] }), []);
});

test("a check shows the times and the features left for later as readers will see them", async () => {
  const reg = defaultRegistry();
  const finding = (findingId, value) => ({
    findingId,
    question: "build_time.estimate",
    param: null,
    layer: "private",
    level: "deep",
    version: 1,
    status: "supported",
    claimType: "estimated",
    value,
    statement: "About three weeks.",
    asOf: "2026-11-20",
  });
  const found = [
    finding("plan", "Six steps, about three weeks, a few hundred dollars"),
    finding("review", { low: 1, high: 2, unit: "weeks" }),
  ];
  const { shown, problems: unresolved } = await resolveDraftFigures(
    {
      reg,
      findings: new Map(found.map((f) => [f.findingId, f])),
      latestByQuestion: latestFindings(reg, found, new Date("2026-12-01T00:00:00Z")),
      evidence: new Map(),
      numbersOf: () => ["e4"],
    },
    [
      plan(
        [
          row("Editor", [{ text: "Upload and trim" }, basis], { step: "work", time: days(3, 5) }),
          row("App review", [{ ref: "f:review" }], { step: "wait" }),
          row("Billing", [basis], { step: "work", time: { low: 1, high: 2, unit: "weeks" } }),
          row("Launch", [basis], { step: "work" }),
        ],
        { not_in_first: ["Team accounts", "Public API"] },
      ),
    ],
    [],
    async () => null,
  );
  assert.deepEqual(unresolved, []);
  assert.deepEqual(shown[0].shows, [
    { label: "Editor", value: "Upload and trim" },
    // What the time rests on is its source; the page prints none of its words
    { label: "Editor", value: "3\u20135 days", source: "e4" },
    // A wait runs through weekends, and work does not
    { label: "App review", value: "7\u201314 days", source: "e4" },
    { label: "Billing", value: "5\u201310 days", source: "e4" },
    { label: "not_in_first", value: "Team accounts; Public API" },
  ]);
  assert.deepEqual(planTimeOf({ low: 2, unit: "months" }, "work"), { low: 2, high: 2, unit: "months" });
});

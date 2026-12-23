// What a row of words rests on: named in the row, looked up like every other reference, kept as evidence.
import assert from "node:assert/strict";
import test from "node:test";

import {
  citedNumbers,
  defaultRegistry,
  evidenceInfo,
  figureShapeProblems,
  latestFindings,
  refsInFigure,
  resolveDraftFigures,
  shownEvidence,
} from "../dist/index.js";

const reg = defaultRegistry();
const now = new Date("2026-12-01T00:00:00Z");

const finding = (findingId, question, value, numbers) => ({
  findingId,
  question,
  value,
  param: null,
  layer: "private",
  level: "deep",
  version: 1,
  status: value === null ? "not_found" : "supported",
  claimType: "verified",
  statement: `Statement of ${findingId}.`,
  asOf: "2026-11-20",
  numbers,
});
const findings = [
  finding("visits", "traffic.visits", { low: 40_000, high: null, unit: "visits_per_month" }, ["e2"]),
  finding("plans", "pricing.plans", [{ plan: "Pro", price: 12 }, { plan: "Team", price: 30 }], ["e4", "e5"]),
  finding("terms", "pricing.terms", null, []),
  finding("no-ads", "ads.libraries", null, ["e7", "e8"]),
  finding("guess", "revenue.estimate", "Unknown", []),
];
const context = {
  reg,
  findings: new Map(findings.map((f) => [f.findingId, f])),
  latestByQuestion: latestFindings(reg, findings, now),
  evidence: new Map([3, 6].map((n) => [`e${n}`, evidenceInfo({ kind: "quote", quote: `Words ${n}`, url: "https://a.example/" })])),
  numbersOf: (f) => f.numbers,
};
const resolve = (...figures) => resolveDraftFigures(context, figures, figureShapeProblems(figures), async () => null);

const row = (label, cells, extra) => ({ label, cells, ...extra });
const figure = (kind, rows, extra) => ({ id: kind.replace("_", "-"), chapter: "demand", kind, title: kind, rows, ...extra });
const said = (...texts) => texts.map((text) => ({ text }));

test("a row names evidence, findings and answers, of which only the sources are kept", async () => {
  const prices = figure(
    "table",
    [
      row("Pro", said("$12 a month", "$9 a month"), { refs: ["e3", "f:plans", "b:traffic.visits", "e3"] }),
      row("Free", said("Three labels a day", "Two")),
      row("Team", [{ ref: "e6" }, { text: "$30 a month" }], { refs: ["f:plans"] }),
    ],
    { columns: ["Acme", "Rival"] },
  );
  const { figures, shown, problems, sound } = await resolve(prices);
  assert.deepEqual([problems, sound], [[], [true]]);
  const [{ resolved }] = figures;
  assert.deepEqual(resolved.row_refs, [["e3", "e4", "e2", "e3"], [], ["e4"]]);
  // The reply to a check gives values readers see, and none of these is one
  assert.deepEqual(shown, [{ id: "table", chapter: "demand", title: "table" }]);
  assert.deepEqual(citedNumbers({ figures: [prices] }), ["e3", "e6"]);
  assert.deepEqual(shownEvidence(figures, {}, null).sort(), ["e2", "e3", "e4", "e6"]);
  assert.deepEqual(refsInFigure({ refs: ["e1"], rows: [row("a", [{ ref: "e2" }, { text: "b" }], { refs: ["e3"] }), row("c", [{ ref: "f:x" }])] }), ["e1", "e2", "e3", "f:x"]);
});

test("figures whose rows name nothing are stored as before, and so are those that name what has no evidence", async () => {
  for (const refs of [[], ["f:guess"], ["f:terms"]]) {
    const { figures, problems } = await resolve(figure("table", [row("Pro", said("$12")), row("Free", said("Yes"), { refs })], { columns: ["Price"] }));
    assert.deepEqual(problems, []);
    assert.ok(!("row_refs" in figures[0].resolved), refs.join());
  }
});

test("a reference that leads nowhere is refused where it stands, as in a cell", async () => {
  const refs = ["e9", "f:gone", "b:team.funding", "b:nothing.here", "b:traffic.geo_device", "b:traffic.rivals"];
  const { problems, sound } = await resolve(
    figure("table", [row("Pro", said("$12"), { refs: ["e3"] }), row("Team", said("$30"), { refs })], { columns: ["Price"] }),
  );
  assert.deepEqual(
    problems.map(({ code, path, problem }) => [code, path, problem]),
    [
      ["UNRESOLVED_REF", "figures[0].rows[1].refs[0]", "e9 is not one of your evidence IDs for this site"],
      ["UNRESOLVED_REF", "figures[0].rows[1].refs[1]", "no valid finding has the ID gone in your site research for this site"],
      ["UNRESOLVED_REF", "figures[0].rows[1].refs[2]", "team.funding is not a data question"],
      ["UNRESOLVED_REF", "figures[0].rows[1].refs[3]", "nothing.here is not a data question"],
      ["UNRESOLVED_REF", "figures[0].rows[1].refs[4]", "traffic.geo_device has no fresh data in your site research for this site yet"],
      ["UNRESOLVED_REF", "figures[0].rows[1].refs[5]", "traffic.rivals has one finding per item; cite the one you mean with f:<finding_id>"],
    ],
  );
  assert.deepEqual(sound, [false]);
});

test("a finding that nothing was found is a source as good as any, though a cell has nothing to show of it", async () => {
  const none = (cell, refs) => figure("table", [row("Paid ads", [cell], { refs })], { columns: ["Now"] });
  for (const ref of ["f:no-ads", "b:ads.libraries"]) {
    const { figures, problems, sound } = await resolve(none({ text: "None running" }, [ref]));
    assert.deepEqual([problems, sound, figures[0].resolved.row_refs], [[], [true], [["e7"]]], ref);
    const cell = await resolve(none({ ref }));
    assert.deepEqual(cell.problems.map(({ path, problem }) => [path, problem]), [["figures[0].rows[0].cells[0].ref", `${ref} has no value (not_found)`]]);
  }
});

test("a side of a contrast reads a finding as its sentence and a data question as its value", async () => {
  const sides = figure("bull_bear", [row("Visits", [{ ref: "f:visits" }, { ref: "b:traffic.visits" }])], { columns: ["Then", "Now"], relation: "claim_vs_record" });
  const { figures, problems } = await resolve(sides);
  assert.deepEqual(problems, []);
  assert.deepEqual(figures[0].resolved.cells[0].map(({ display }) => display), ["Statement of visits.", "40,000 visits per month"]);
});

test("rows of words take refs, and rows of numbers bring their sources with their values", () => {
  const cited = { refs: ["e3"] };
  const two = { columns: ["Now", "Then"] };
  const words = [
    figure("table", [row("Pro", said("$12", "$9"), cited)], two),
    figure("bull_bear", [row("Pro", said("Free", "$9"), cited)], { ...two, relation: "claim_vs_record" }),
    figure("probe_log", [row("Open", said("Free", "$9"), { ...cited, result: "match" })], two),
  ];
  assert.deepEqual(figureShapeProblems(words), []);
  const value = [{ ref: "f:visits" }];
  const numbers = [
    ...["kpis", "bars", "line", "share"].map((kind) => figure(kind, [row("2026-01", value, cited)])),
    figure("change", [row("Visits", [...value, ...value], cited)], two),
    figure("calc", [row("Visits", value, cited)], { result: { label: "Visits", unit: "number" } }),
  ];
  assert.deepEqual(figureShapeProblems([figure("kpis", [row("Visits", value, { refs: [] })])]), []);
  assert.deepEqual(
    figureShapeProblems(numbers).map(({ code, path, problem }) => [code, path, problem.split(";")[0]]),
    ["kpis", "bars", "line", "share", "change", "calc"].map((kind, k) => [
      "FIELD_NOT_FOR_KIND",
      `figures[${k}].rows[0].refs`,
      `the value in a ${kind} row brings its own source`,
    ]),
  );
});

test("the time of a build step may rest on what its row names", async () => {
  const time = { low: 2, unit: "days" };
  const plan = (extra) => figure("build_plan", [row("Editor", said("Upload and trim"), { step: "work", time, ...extra })]);
  assert.deepEqual(figureShapeProblems([plan({ refs: ["f:visits"] })]), []);
  assert.deepEqual(
    figureShapeProblems([plan({ refs: [] })]).map(({ path }) => path),
    ["figures[0].rows[0].cells"],
  );
  // The reply names the source of the time, the one in a cell before those of the row
  const shows = async (cells, refs) => (await resolve(figure("build_plan", [row("Editor", cells, { step: "work", time, refs })]))).shown[0].shows;
  assert.deepEqual(await shows(said("Upload and trim"), ["f:visits", "e3"]), [{ label: "Editor", value: "2 days", source: "e2" }]);
  assert.deepEqual(await shows([{ ref: "f:plans" }], ["e3"]), [{ label: "Editor", value: "2 days", source: "e4" }]);
});

// The sources of a row that is written in words: its row names them, and the page draws them there.
import assert from "node:assert/strict";
import test from "node:test";

import { finishFigure } from "../dist/report/finishFigure.js";
import { printed } from "./printed.mjs";

const quote = (n) => ({
  kind: "quote", quote: `Words ${n}`, author: null, published_at: null, observed_at: null, title: null, source_name: null,
  url: `https://acme-tools.example/${n}`, media_sha256: [],
});
const context = { language: "en", evidence: new Map([1, 2].map((n) => [`e${n}`, quote(n)])) };
const looked = (ref) => ({ ref, display: `Words ${ref.slice(1)}`, value: null, claim_type: null, source: ref });

/** Rows as [label, [cells], [what the row rests on], more]: a cell that starts with "e" is a quote. */
function finish(kind, rows, extra) {
  const cited = rows.map(([, , refs]) => refs ?? []);
  const quoted = (cell) => /^e\d$/.test(cell);
  const { figure, problems } = finishFigure(
    {
      id: "plans", chapter: "growth", kind, title: "Plans",
      rows: rows.map(([label, cells, refs, more]) => ({
        label, cells: cells.map((cell) => (quoted(cell) ? { ref: cell } : { text: cell })),
        ...(refs && { refs }), ...more,
      })),
      ...extra,
      resolved: {
        cells: rows.map(([, cells]) => cells.map((cell) => (quoted(cell) ? looked(cell) : null))), refs: [],
        ...(cited.some((list) => list.length) && { row_refs: cited }),
      },
    },
    0,
    context,
  );
  assert.deepEqual(problems, []);
  return figure;
}

/** The source numbers in some markup, in order. */
const numbers = (html) => [...html.matchAll(/data-cite-no="(\d+)"/g)].map(([, no]) => Number(no));
const parts = (html, element) => [...html.matchAll(new RegExp(element, "gs"))].map(([part]) => numbers(part));

test("they come after those of the row's cells, each once; a row without any stays without", () => {
  const figure = finish("table", [
    ["Pro", ["$12", "$9"], ["e2", "e1", "e2"]],
    ["Team", ["$30", "e2"], ["e1", "e2"]],
    ["Free", ["Yes", "Yes"]],
  ], { columns: ["Now", "Then"] });
  assert.deepEqual(figure.row_sources, [["e2", "e1"], ["e2", "e1"], []]);
  assert.deepEqual(figure.source, ["e2", "e1"]);
  assert.deepEqual(parts(printed(figure), "<tr>.*?</tr>").slice(1), [[1, 2], [1, 2], []]);
});

test("the page draws them at the end of the row in every form a table takes, on a chart below it", () => {
  const rows = (first, more) => [[first[0], ["$12", "Up"], ["e1", "e2"], more], [first[1], ["$9", "Down"], undefined, more]];
  const two = { columns: ["Price", "Since"] };
  const forms = {
    table: [finish("table", rows(["Pro", "Free"]), two), "<tr>.*?</tr>", 1, "Up"],
    // The column with the verdict moves to the front
    verdicts: [finish("table", rows(["Pro", "Free"], { verdict: "strong" }), two), "<tr>.*?</tr>", 1, "$12"],
    dates: [finish("table", rows(["2026-01", "2026-02"]), two), "<tr>.*?</tr>", 1, "Up"],
    events: [
      finish("table", [["2026-01", ["Up"], ["e1", "e2"]], ["2026-02", ["Down"]]], { columns: ["What happened"] }),
      '<li class="rq-timeline-item".*?</li>', 0, "Up",
    ],
    chart: [
      finish("table", [["2026-01", ["$12", "Up"], ["e1", "e2"]], ["2026-02", ["$9", "Down"]], ["2026-03", ["$7", "Flat"]]], two),
      "<tr>.*?</tr>", 1, "Up",
    ],
    steps: [finish("probe_log", rows(["Open", "Pay"], { result: "match" }), two), '<li class="rq-step">.*?</li>', 0, "Up"],
  };
  for (const [name, [figure, element, head, last]] of Object.entries(forms)) {
    const html = printed(figure);
    assert.deepEqual(parts(html, element).slice(head, head + 2), [[1, 2], []], name);
    assert.ok(html.includes(`${last}<span class="rq-cite-run">`), `${name}: not behind ${last}`);
  }
});

test("in a contrast they stand by the side that names no source of its own", () => {
  const figure = finish("bull_bear", [
    ["Ads", ["e1", "Two banners stay on screen"], ["e2"]],
    ["Price", ["Free", "$9 a month"], ["e1", "e2"]],
    ["Users", ["e1", "e2"], ["e2"]],
    ["Team", ["One person", "e2"], ["e1"]],
    ["Data", ["Stays here", "Sold"]],
  ], { columns: ["It says", "We saw"], relation: "claim_vs_record" });
  assert.deepEqual(
    figure.for.map((side, i) => [side.source, figure.against[i].source]),
    [[["e1"], ["e2"]], [["e1", "e2"], ["e1", "e2"]], [["e1", "e2"], ["e2"]], [["e1"], ["e2"]], [[], []]],
  );
  assert.deepEqual(parts(printed(figure), '<div class="rq-pair-side".*?</div>'), [[1], [2], [1, 2], [1, 2], [1, 2], [2], [1], [2], [], []]);
});

test("a build step has them too, next to what its cells cite", () => {
  const figure = finish("build_plan", [
    ["Editor", ["Upload and trim"], ["e1"], { step: "work", time: { low: 2, unit: "days" } }],
    ["Review", ["Waits for the store", "e1"], ["e2"], { step: "wait" }],
    ["Launch", ["After ten users"], undefined, { step: "gate" }],
  ]);
  assert.deepEqual(figure.rows.map(({ source }) => source), [["e1"], ["e2", "e1"], []]);
});

test("data without words of its own is told to go where a row names its sources", () => {
  const observed = { ...quote(1), kind: "observation", quote: null };
  const { figure, problems } = finishFigure(
    {
      id: "plans", chapter: "growth", kind: "table", title: "Plans", columns: ["Visits"],
      rows: [{ label: "Acme", cells: [{ ref: "e1" }] }], resolved: { cells: [[looked("e1")]], refs: [] },
    },
    0,
    { language: "en", evidence: new Map([["e1", observed]]) },
  );
  assert.equal(figure, null);
  assert.match(problems[0].problem, /write the fact as text and put e1 in the row's refs/);
});

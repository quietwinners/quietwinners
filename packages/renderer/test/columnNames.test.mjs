// Tables drawn as steps or in groups, and contrasts: the names of their columns stand once, on top,
// and nothing beside the rows says how they compare.
import assert from "node:assert/strict";
import test from "node:test";

import { columnShares, tableForm } from "../dist/report/model.js";
import { printed, table } from "./printed.mjs";

const text = (html) =>
  html
    .replace(/<[^>]+>/g, "|")
    .replace(/&amp;/g, "&")
    .replace(/(?:\s*\|\s*)+/g, "|")
    .replace(/^\||\|$/g, "");
const count = (html, piece) => html.split(piece).length - 1;
/** What can be seen: without the names for screen readers. */
const seen = (html) => html.slice(html.indexOf('class="rq-fig-body"')).replace(/<span class="sr-only">.*?<\/span>/g, "");
const names = (html) => /<div class="rq-names".*?<\/div>/s.exec(html)?.[0] ?? "";
const steps = (html) => [...html.matchAll(/<li class="rq-step">.*?<\/li>/gs)].map(([step]) => step);
const marks = (html) => [...html.matchAll(/data-mark="(\d)"/g)].map(([, mark]) => Number(mark));
const numbers = (html) => [...html.matchAll(/data-cite-no="(\d+)"/g)].map(([, no]) => Number(no));

const run = (columns, rows, extra) => table(columns, rows, { steps: true, ...extra });

test("steps have the names of their columns once, on top", () => {
  const html = printed(
    run(["Step", "What you do", "What you get"], [
      ["Open the page", "Paste a recipe", "A label in a minute"],
      ["Export", "Press the button", "A box that asks for a plan"],
      ["Print", "", "Nothing before you pay"],
    ]),
  );
  const visible = seen(html);
  for (const name of ["What you do", "What you get"]) assert.equal(count(visible, name), 1, name);
  assert.equal(text(names(html)), "What you do|What you get");
  assert.deepEqual(steps(visible).map(text), [
    "1|Open the page|Paste a recipe|A label in a minute",
    "2|Export|Press the button|A box that asks for a plan",
    "3|Print|Nothing before you pay",
  ]);
  // Every line has the mark of its name, also after an empty cell, and the place of its column
  assert.deepEqual(marks(names(html)), [1, 2]);
  assert.deepEqual(steps(html).map(marks), [[1, 2], [1, 2], [2]]);
  assert.match(steps(html)[2], /class="rq-step-cell" style="--rq-col:3"/);
  // Screen readers get the name with each cell, and not the row of names
  assert.match(html, /<div class="rq-names" aria-hidden="true">/);
  assert.equal(count(html, '<span class="sr-only">What you get: </span>'), 3);
});

test("a single column needs no marks, and one without a name no row of names", () => {
  const one = [["Open the page", "It loads"], ["Export", "It asks for a plan"]];
  const named = printed(run(["Step", "What happened"], one));
  assert.equal(text(names(named)), "What happened");
  assert.deepEqual(marks(named), []);
  const bare = printed(run(["", ""], one));
  assert.equal(names(bare), "");
  assert.deepEqual(steps(bare).map(text), ["1|Open the page|It loads", "2|Export|It asks for a plan"]);
});

test("a first cell that only counts the steps is not written beside the number again", () => {
  const rows = [["1", "Pick one trade"], ["2.", "Ask ten of them"], ["3. Charge", "Take the first card"], ["3", "Again"]];
  assert.deepEqual(steps(printed(run(["", "What to do"], rows))).map((step) => text(seen(`class="rq-fig-body"${step}`)).replace(/^class="rq-fig-body"\|/, "")), [
    "1|Pick one trade",
    "2|Ask ten of them",
    "3|Charge|Take the first card",
    "4|3|Again",
  ]);
});

test("the sources of a step stand behind its last cell, or behind its title when it has none", () => {
  const html = printed(
    run(["Step", "Do", "Get"], [["Open", "A", "B"], ["Pay", "C", ""], ["Leave", "", ""]], {
      row_sources: [["e1"], ["e2"], ["e1", "e2"]],
      source: ["e1", "e2"],
    }),
  );
  const [open, pay, leave] = steps(html);
  assert.deepEqual([open, pay, leave].map(numbers), [[1], [2], [1, 2]]);
  assert.match(open, />B<span class="rq-cite-run">/);
  assert.match(pay, />C<span class="rq-cite-run">/);
  assert.match(leave, /<\/b><span class="rq-cite-run">/);
});

test("groups name the first text of a row nowhere and the small print once, on top", () => {
  const html = printed(
    table(["Task", "How", "Who", "Time", "Cost"], [
      ["Editor", "Write it yourself", "You", "2 days", "\u2014"],
      ["Mail", "Use a service", "", "1 day", "$10"],
      ["Labels", "", "You", "\u2014", "\u2014"],
    ], { row_groups: ["Build", "Launch", "Build"], row_sources: [["e1"], ["e2"], ["e1", "e2"]], source: ["e1", "e2"] }),
  );
  assert.equal(text(names(html)), "Who|Time|Cost");
  assert.deepEqual(marks(names(html)), [1, 2, 3]);
  const visible = seen(html);
  for (const name of ["Who", "Time", "Cost"]) assert.equal(count(visible, name), 1, name);
  const rows = [...visible.matchAll(/<li class="rq-group-row">.*?<\/li>/gs)].map(([row]) => row);
  assert.deepEqual(rows.map((row) => text(row).replace(/\|\d+(?=\||$)/g, "")), ["Editor|Write it yourself|You|2 days", "Labels|You", "Mail|Use a service|1 day|$10"]);
  // An empty cell leaves the marks of the others as they are
  assert.deepEqual(rows.map(marks), [[1, 2], [1], [2, 3]]);
  assert.match(rows[2], /\$10<span class="rq-cite-run">/);
  // Behind the last line that a row has, wherever the row stops
  assert.match(html, /You<span class="rq-cite-run">/);
  assert.deepEqual(rows.map(numbers), [[], [2], [2]]);
});

test("more columns than there are marks make a plain table", () => {
  const wide = (n, extra) => {
    const cells = Array.from({ length: n }, (_, i) => `Cell ${i}`);
    return tableForm(table(["", ...cells], [["A", ...cells], ["B", ...cells]], extra), "en");
  };
  assert.deepEqual([4, 5].map((n) => wide(n, { steps: true })), ["steps", "table"]);
  assert.deepEqual([5, 6].map((n) => wide(n, { row_groups: ["X", "Y"] })), ["groups", "table"]);
  // Columns that are empty all the way down do not count
  assert.equal(tableForm(table(["", "a", "b", "c", "d", "e"], [["A", "1", "2", "3", "4", ""], ["B", "1", "2", "3", "4", "\u2014"]], { steps: true }), "en"), "steps");
});

test("columns share the width by what they say, and none is squeezed", () => {
  const shares = (...cells) => columnShares({ rows: [["Step", ...cells], ["Step", ...cells.map(() => "")]] }, cells.map((_, i) => i + 1));
  assert.deepEqual(shares("ten letter", "ten letter"), [1, 1]);
  assert.deepEqual(shares("a".repeat(40), "ten letter"), [2, 1]);
  assert.deepEqual(shares("a".repeat(400), "x"), [2.4, 1]);
  // Chinese characters take twice the room
  assert.deepEqual(shares("\u5b57".repeat(10), "a".repeat(20)), [1, 1]);
});

test("a contrast sets its sides side by side, with their names once and no verdict in between", () => {
  const html = printed({
    type: "bull_bear", fig_id: "plans", title: "Two pages", relation: "claim_vs_record", for_label: "It says", against_label: "We saw",
    for: [{ point: "Free forever", source: ["e1"] }, { point: "No card", source: [] }],
    against: [{ point: "Free for a week", source: ["e2"] }, { point: "Mail is extra", source: [] }],
    pairs: [{ for: 0, against: [0], check: "mismatch" }],
  });
  const visible = seen(html);
  for (const name of ["It says", "We saw"]) assert.equal(count(visible, name), 1, name);
  assert.deepEqual(
    [...visible.matchAll(/<li class="rq-pair".*?<\/li>/gs)].map(([pair]) => text(pair)),
    ["Free forever|1|Free for a week|2", "No card", "Others|Mail is extra"],
  );
});

test("what an older report says about how its rows compare is not shown", () => {
  const rows = [["Open", "It loads"], ["Pay", "It asks for a card"]];
  const plain = run(["Step", "What happened"], rows);
  assert.equal(printed({ ...plain, checks: ["match", "untested"] }), printed(plain));
});

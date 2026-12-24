// Upright columns: how high each is drawn, where its value stands, and where their sources go.
import assert from "node:assert/strict";
import test from "node:test";

import { printed } from "./printed.mjs";

const bars = (items, extra) => ({
  type: "bars",
  fig_id: "plans",
  title: "Revenue",
  unit: "number",
  order: "given",
  items: items.map(([label, value, value_high]) => ({ label, value, value_high, qualifier: "about", source: [] })),
  ...extra,
});
/** Pieces of every column from top to bottom: its value, and the height of each part. */
const columns = (figure) =>
  printed(figure)
    .split('class="rq-col-track">')
    .slice(1)
    .map((column) =>
      [...column.matchAll(/<span class="rq-col-(value|range|fill)"(?: style="--rq-p:([\d.]+)")?>([^<]*)/g)].map(
        ([, part, share, text]) => (part === "value" ? text : `${part} ${Number(share).toFixed(3)}`),
      ),
    );

test("a range is drawn up to its upper end, with its value on top", () => {
  assert.deepEqual(columns(bars([["Plans", 2000, 20000], ["Ads", 500, 4000], ["Extras", 100]])), [
    ["2,000\u201320K", "range 0.900", "fill 0.100"],
    ["500\u20134,000", "range 0.175", "fill 0.025"],
    ["100", "fill 0.005"],
  ]);
});

test("single values are drawn as before, the largest over the full height", () => {
  assert.deepEqual(columns(bars([["5 stars", 40], ["4 stars", 10]])), [["40", "fill 1.000"], ["10", "fill 0.250"]]);
});

test("upright and flat bars show the same two parts of a range", () => {
  const long = "A name too long for a column";
  const flat = printed(bars([[long, 2000, 20000], ["Ads", 500, 4000]]));
  assert.doesNotMatch(flat, /rq-col-/);
  assert.deepEqual(
    [...flat.matchAll(/rq-bar-(fill|range)" style="--rq-p:([\d.]+)"/g)].map(([, part, share]) => `${part} ${Number(share).toFixed(3)}`),
    ["fill 0.100", "range 0.900", "fill 0.025", "range 0.175"],
  );
});

test("columns write their sources once, after the title, and flat bars each their own", () => {
  const cited = (labels) => ({
    ...bars(labels.map((label, i) => [label, 3 - i])),
    items: labels.map((label, i) => ({
      label,
      value: 3 - i,
      qualifier: "exact",
      status: "verified",
      source: [["e2"], ["e1", "e2"], []][i],
    })),
  });
  /** Source numbers in the title of a figure, and in the chart below it. */
  const numbers = (figure, options) =>
    printed(figure, options)
      .split("</figcaption>")
      .map((part) => [...part.matchAll(/class="rq-cite"[^>]*>(\d+)</g)].map(([, no]) => Number(no)));
  assert.deepEqual(numbers(cited(["Basic", "Plus", "Pro"])), [[1, 2], []]);
  assert.deepEqual(numbers(cited(["Basic", "Plus", "Pro"]), { flat: true }), [[1, 2], []]);
  assert.deepEqual(numbers(cited(["Basic", "Plus", "A plan with a long name"])), [[], [2, 1, 2]]);
  assert.deepEqual(numbers(bars([["Basic", 1], ["Plus", 2]])), [[], []]);
});

test("names and numbers that would touch on a narrow phone lay the bars flat", () => {
  const upright = (names, ...values) => printed(bars(names.map((name) => [name, ...values]))).includes('class="rq-cols"');
  // Two bars, five ratings, and six months have room for theirs, some of them on two lines
  assert.ok(upright(["Bakelabel", "Printnest"], 12));
  assert.ok(upright(["5 stars", "4 stars", "3 stars", "2 stars", "1 star"], 12));
  assert.ok(upright(["2026-05", "2026-06", "2026-07", "2026-08", "2026-09", "2026-10"], 12));
  // A name may be wider than its column when its neighbors are short
  assert.ok(upright(["Free", "Casual", "Standard", "Pro", "Studio"], 12));
  // Two long ones side by side touch, and so do long numbers
  assert.ok(!upright(["Tagwise", "Klip", "Printnest", "Labelbarn", "Stickr"], 12));
  assert.ok(!upright(["Plans", "Ads", "Extras", "Books"], 2000, 20000));
  assert.ok(!upright(Array.from({ length: 11 }, (_, i) => `T${i + 1}`), 12));
  assert.ok(!upright(["A name far too long to stand below a single bar", "Ads"], 12));
});

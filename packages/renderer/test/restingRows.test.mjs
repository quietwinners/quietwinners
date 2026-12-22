import assert from "node:assert/strict";
import { test } from "node:test";

import { fitRows, groupHeight, marginPiles, restingRows } from "../dist/index.js";

const sizes = { row: 35, gap: 6, fold: 34 };

/** Rows at rest for groups given as [where the block starts, number of sources]; the text ends at `text`. */
function rest(blocks, text) {
  const counts = blocks.map(([, count]) => count);
  const spots = {
    anchors: blocks.map(([top]) => top),
    reserves: counts.map((count) => (count > 1 ? 150 : 116)),
    gaps: counts.map((_, k) => (k ? 12 : 0)),
  };
  const rows = restingRows({ ...spots, counts, sizes, bottom: text - 12 });
  const contents = rows.map((shown, k) => groupHeight(shown, counts[k], sizes));
  const { tops } = marginPiles({ ...spots, contents });
  return { rows, end: (tops.at(-1) ?? 0) + (contents.at(-1) ?? 0) };
}

test("a long last group folds until the margin ends with the text", () => {
  // Twelve sources beside a tall table, sixteen beside the paragraph after it
  const { rows, end } = rest([[0, 12], [650, 16]], 902);
  assert.deepEqual(rows, [12, 5]);
  assert.ok(end <= 902 - 12);
});

test("nothing folds while the margin runs on by no more than a source", () => {
  assert.deepEqual(rest([[0, 6]], 212).rows, [6], "ends 40px below the text");
  assert.deepEqual(rest([[0, 8]], 230).rows, [4], "ends 104px below the text");
  assert.deepEqual(rest([[0, 34], [2000, 2]], 2200).rows, [34, 2], "there is room beside the text");
});

test("a long group that pushes the others down gives way, the rest stay whole", () => {
  const { rows, end } = rest(
    [[0, 5], [150, 1], [220, 34], [420, 1], [520, 9], [700, 9]],
    1300,
  );
  assert.equal(rows[2] < 34, true);
  assert.deepEqual(rows.filter((_, k) => k !== 2), [5, 1, 1, 9, 9]);
  assert.ok(end <= 1300 - 12);
  // The next group is only cut once the longest is down to three
  const several = rest([[0, 12], [100, 11], [200, 11], [300, 11]], 1100);
  assert.deepEqual(several.rows, [3, 11, 6, 3]);
  assert.ok(several.end <= 1100 - 12);
  // Of two equally long groups the one nearer the end gives way
  assert.deepEqual(rest([[0, 9], [200, 9]], 640).rows, [9, 5]);
});

test("a short last group is lifted back beside its block", () => {
  // Its two sources start 160px below the text because of the eight before them
  assert.deepEqual(rest([[0, 3], [170, 8], [340, 2]], 370).rows, [3, 3, 2]);
  assert.deepEqual(rest([[0, 8], [300, 2]], 480).rows, [8, 2], "pushed down by 34px only");
});

test("a group keeps three sources, and folding one alone is not worth a toggle", () => {
  assert.deepEqual(rest([[0, 16]], 30).rows, [3]);
  assert.deepEqual(rest([[0, 4], [40, 4], [80, 4]], 120).rows, [4, 4, 4]);
  // Groups with room to spare are not touched for a gap they do not cause
  assert.deepEqual(rest([[0, 9], [900, 12]], 1000).rows, [9, 3]);
  assert.deepEqual(rest([], 100).rows, []);
});

test("a folded group shows as many rows while one of them is current", () => {
  const fit = (index, height = 35) =>
    fitRows({ heights: Array(16).fill(35), ...sizes, area: 240, current: { index, height }, limit: 5 });
  assert.deepEqual(fit(2), { visible: [0, 1, 2, 3, 4], hidden: 11, budget: null });
  assert.deepEqual(fit(9), { visible: [0, 1, 2, 3, 9], hidden: 11, budget: null });
  // Room below the group is for an expanded row, not for more rows
  assert.deepEqual(
    fitRows({ heights: Array(16).fill(35), ...sizes, area: 900, current: { index: 9, height: 200 }, limit: 5 })
      .visible,
    [0, 1, 2, 3, 9],
  );
  assert.deepEqual(fit(9, 180).visible, [9]);
});

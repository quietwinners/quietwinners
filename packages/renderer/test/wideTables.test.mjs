// Tables with many columns on wide screens: they are tightened until they fit the text column, and
// scroll beside their first column when their words alone are too wide.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { linePx, unbroken } from "../dist/report/fitText.js";
import { printed, table } from "./printed.mjs";

// The narrowest text column of a wide screen, less the frame of a figure
const ROOM = 554;

/** How a table is tightened, the least width of every column, and where its cells may also break. */
function fitted(columns, rows, extra) {
  const html = printed(table(columns, rows, extra));
  const widths = [...html.matchAll(/<th style="[^"]*--rq-words:(\d+)px/g)].map(([, px]) => Number(px));
  return {
    tight: /data-tight="(\w+)"/.exec(html)?.[1] ?? null,
    widths,
    total: widths.reduce((sum, px) => sum + px, 1),
    breaks: [...html.matchAll(/([^<>]+)<wbr\/>(?=([^<>]+))/g)].map(([, before, after]) => [before, after]),
  };
}
const longest = (texts) => Math.max(...texts.flatMap(unbroken).map((word) => linePx(word, 14)));

const NAMES = ["Labelbarn", "Tagwise", "Printnest", "Stickerly Studio"];
const HEADS = ["", "Price per month", "Free plan", "Strong at", "Weak at", "Who it is for"];
const CELLS = [
  ["$12, or $9.50/month billed yearly", "Twenty labels, with a watermark", "Imports recipes and scales every amount", "No mobile app, and support only answers by email", "Home bakers who sell at markets"],
  ["$29", "None", "Shared folders and approval for teams", "Exports stop three days after a trial ends", "Bakeries with several shops"],
];
const rowsOf = (width) => NAMES.map((name, i) => [name, ...CELLS[i % 2].slice(0, width - 1)]);

test("five and six columns of sentences with sources fit the text column, with every word whole", () => {
  for (const [width, sources] of [[5, ["e1"]], [6, ["e1", "e2"]]]) {
    const rows = rowsOf(width);
    // A source of its own for one row, so that the numbers stand in the last column
    const { tight, widths, total } = fitted(HEADS.slice(0, width), rows, {
      row_sources: rows.map((_, r) => (r ? sources : [])),
    });
    assert.ok(tight, `${width} columns`);
    assert.equal(widths.length, width);
    assert.ok(total <= ROOM, `${width} columns take ${total}px`);
    widths.forEach((px, col) => assert.ok(px > longest(rows.map((row) => row[col])), `column ${col}: ${px}px`));
  }
  // Two or three columns are left as they are
  assert.equal(fitted(HEADS.slice(0, 3), rowsOf(3)).tight, null);
  assert.equal(fitted(HEADS.slice(0, 2), rowsOf(2)).tight, null);
});

test("long compounds break between their parts, and a table too wide even then keeps its words", () => {
  const address = "acme-tools.example/templates/wedding_favor_labels";
  const wide = fitted(HEADS, rowsOf(6).map((row, r) => (r ? row : [...row.slice(0, 5), address])));
  assert.ok(wide.total <= ROOM, `${wide.total}px`);
  assert.ok(wide.breaks.some(([before, after]) => before.endsWith("/") && after.startsWith("templates")));
  const words = ["Personalization", "Recommendations", "Collaboration", "Internationally", "Specifications", "Troubleshooting", "Subscriptions"];
  const many = fitted(words, [words, words]);
  assert.equal(many.tight, "most");
  assert.ok(many.total > ROOM);
  assert.ok(Math.min(...many.widths) > longest(["Collaboration"]));
});

test("the first column stays put at any width, on a background that hides what scrolls below it", () => {
  const css = readFileSync(new URL("../dist/report/styles/figures.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  // Rules outside all queries; nothing in them goes deeper than one level
  const rule = (selector) => new RegExp(`^${selector.replace(/[.>:()[\]="+]/g, "\\$&")} \\{([^}]*)\\}`, "m").exec(css)?.[1] ?? "";
  const first = rule(".rq-table tr > :first-child");
  for (const line of ["position: sticky;", "left: 0;", "background: var(--rq-cell);"]) assert.ok(first.includes(line), line);
  assert.match(rule('.rq-table-scroll[data-edge-fade="left"]'), /mask-image: none/);
});

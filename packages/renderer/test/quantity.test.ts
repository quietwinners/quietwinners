// Cells of a table read as quantities: which are, what they count, and which columns hold one kind.
import assert from "node:assert/strict";
import test from "node:test";

import "../dist/report/lib/allLocales.js";
import { quantityColumn, readQuantity, sharedNote, splitNote } from "../dist/report/lib/quantity.js";

/** Number, how it is printed, what it counts, and its note, with the words in front if there are any. */
const read = (cell, locale = "en") => {
  const quantity = readQuantity(cell, locale);
  if (!quantity) return null;
  const { value, shown, unit, note, lead } = quantity;
  return [value, shown, unit, note, ...(lead ? [lead] : [])];
};

test("a number keeps its signs and its scale, and gives up its unit and its note", () => {
  assert.deepEqual(read("1,640"), [1640, "1,640", "", ""]);
  assert.deepEqual(read("$15,300"), [15300, "$15,300", "", ""]);
  assert.deepEqual(read("US$19.50/mo"), [19.5, "US$19.50/mo", "", ""]);
  assert.deepEqual(read("40 \u20ac", "es"), [40, "40 \u20ac", "", ""]);
  assert.deepEqual(read("30 posts"), [30, "30", "posts", ""]);
  assert.deepEqual(read("Teams 300"), [300, "300", "", "", "Teams"]);
  assert.deepEqual(read("~250K views"), [250000, "~250K", "views", ""]);
  assert.deepEqual(read("10M+ (exactly 10,250,000)"), [1e7, "10M+", "", "exactly 10,250,000"]);
  assert.deepEqual(read("-4.5%"), [-4.5, "-4.5%", "", ""]);
  assert.deepEqual(read("At least 20"), [20, "At least 20", "", ""]);
  // "5 MB" is a size, not five million
  assert.deepEqual(read("5 MB"), [5, "5", "MB", ""]);
  // Chinese, Japanese, and Korean scales and units, with and without a space
  assert.deepEqual(read("\u7ea6 1.2 \u4e07\u6b21", "zh-CN"), [12000, "\u7ea6 1.2 \u4e07", "\u6b21", ""]);
  assert.deepEqual(read("4,000 \u7f8e\u5143\uff081 \u65e5\u81f3 20 \u65e5\uff09", "zh-CN"), [4000, "4,000", "\u7f8e\u5143", "1 \u65e5\u81f3 20 \u65e5"]);
  assert.deepEqual(read("\u5c11\u306a\u304f\u3068\u30823\u5104\u5186", "ja"), [3e8, "\u5c11\u306a\u304f\u3068\u30823\u5104", "\u5186", ""]);
  assert.deepEqual(read("\uc57d 2\ub9cc \uba85", "ko"), [20000, "\uc57d 2\ub9cc", "\uba85", ""]);
});

test("the language tells a separator of thousands from a decimal mark where both are possible", () => {
  for (const [cell, locale, value] of [
    ["15.342", "en", 15.342],
    ["15.342", "zh-CN", 15.342],
    ["15.342", "es", 15342],
    ["15.342", "pt-BR", 15342],
    ["15,342", "es", 15342],
    ["1.234.567", "en", 1234567],
    ["1.234,5", "es", 1234.5],
    ["1,234.5", "en", 1234.5],
    ["4,6", "pt-BR", 4.6],
    ["0.015", "es", 0.015],
    ["4\u00a0250", "es", 4250],
  ])
    assert.equal(readQuantity(cell, locale)?.value, value, `${cell} in ${locale}`);
});

test("versions, ranks, dates, times, and cells with more than one number are no quantities", () => {
  for (const cell of ["2.1.0", "v2", "#12", "No. 3", "\u7b2c 3", "8 \u6708", "2026-11-03", "12:43", "0 to 5", "$19 / $39", "100 \u6b21\uff0c5 \u4eba", "not published", ""])
    assert.equal(readQuantity(cell, "zh-CN"), null, cell);
});

test("a column holds quantities of one kind, with gaps where a cell says something else", () => {
  const column = (cells, locale = "en") => {
    const found = quantityColumn(cells, locale);
    return found && [found.unit, ...found.cells.map((cell) => cell && cell.value)];
  };
  assert.deepEqual(column(["about 500", "6,000", "14,500 (so far)", "not published", "\u2014"]), ["", 500, 6000, 14500, null, null]);
  assert.deepEqual(column(["9 ads", "1 ad", "0 ads"]), ["ads", 9, 1, 0]);
  // Different units, currencies, or periods
  assert.equal(column(["4 plans", "6 plans", "25 pages"]), null);
  assert.equal(column(["$40", "\u20ac50", "$60"]), null);
  assert.equal(column(["$40/mo", "$50/yr", "$60/mo"]), null);
  assert.equal(column(["12%", "30", "40"]), null);
  assert.deepEqual(column(["\u2014", "61", "340", "\u2014", "\u2014", "\u2014", "288"]), ["", null, 61, 340, null, null, null, 288]);
  // One number that does not fit in, fewer than three numbers, no change
  assert.equal(column(["100", "200", "$19 / $39"]), null);
  assert.equal(column(["100", "200"]), null);
  assert.equal(column(["10", "10", "10"]), null);
  assert.equal(column(["Teams 300", "Users 900", "Teams 2400"]), null);
  // Names, years, and versions look like numbers
  assert.equal(column(["Phase 1", "Phase 2", "Phase 3"]), null);
  assert.equal(column(["2019", "2021", "2024"]), null);
  assert.equal(column(["1.8", "1.9", "1.10"]), null);
  assert.deepEqual(column(["4.6", "4.5", "4.7"]), ["", 4.6, 4.5, 4.7]);
});

test("a note that every text ends with is told apart, and only then", () => {
  assert.deepEqual(splitNote("Opened (own count)"), { text: "Opened", note: "own count" });
  assert.deepEqual(splitNote("(own count)"), { text: "(own count)", note: "" });
  assert.deepEqual(sharedNote(["Opened (own count)", "Closed (own count)"]), { texts: ["Opened", "Closed"], note: "own count" });
  assert.deepEqual(sharedNote(["Opened (own count)", "Closed"]), { texts: ["Opened (own count)", "Closed"], note: "" });
  assert.deepEqual(sharedNote(["Opened (own count)"]), { texts: ["Opened (own count)"], note: "" });
});

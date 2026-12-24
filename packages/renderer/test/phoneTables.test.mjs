// Tables on phones: which stay tables, which rows fold away, and what a card leaves out. The markup
// is the same at every width; figures.css restyles it by these attributes.
import assert from "node:assert/strict";
import test from "node:test";

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import "../dist/report/lib/allLocales.js";
import { DataTable } from "../dist/report/ChannelPanels.js";
import { mostlyNumbers } from "../dist/report/model.js";
import { ChartEnvProvider } from "../dist/report/ReportContext.js";
import { printed, table } from "./printed.mjs";

const rowsOf = (count, cells = ["Cards for home bakers", "Printed at home"]) =>
  Array.from({ length: count }, (_, i) => [`Row ${"abcdefghijkl"[i]}`, ...cells]);

/** What a printed table is like: its form, its rows and their cells, and the button below it. */
function drawn(figure, options) {
  const html = printed(figure, options);
  const body = /<tbody>(.*)<\/tbody>/s.exec(html)[1];
  const rows = body.split("<tr").slice(1).map((row) => ({
    rest: /^[^>]*data-rest/.test(row),
    cells: row.split("<td").slice(1).map((cell) => ({
      empty: /^[^>]*data-empty/.test(cell),
      cited: cell.includes("rq-cite"),
      text: cell.replace(/^[^>]*>/, "").replace(/<[^>]+>/g, "").trim(),
    })),
  }));
  return {
    form: /data-phone="(\w+)"/.exec(html)?.[1] ?? null,
    folded: html.includes("data-folded"),
    rest: rows.filter((row) => row.rest).map((row) => row.cells[0].text),
    rows,
    more: /<button[^>]*class="rq-table-more"[^>]*>(.*?)<svg/s.exec(html)?.[1] ?? null,
  };
}

test("prices, ranks, amounts with a unit, and dates are numbers to compare; blanks do not count", () => {
  const numbers = (columns, rows, extra) => mostlyNumbers(table(columns, rows, extra));
  assert.equal(numbers(["Plan", "Price", "Hours"], [["Free", "$0", "30 hours"], ["Pro", "$8", "\u2014"]]), true);
  assert.equal(
    numbers(["Keyword", "Market", "Volume", "Rank"], [["labels", "India", "1,900", "#82"], ["tags", "Spain", "210", "#4"]]),
    true,
  );
  assert.equal(numbers(["Site", "Registered", "First seen"], [["a.example", "2026-01-02", "2026-02-03"]]), true);
  // Source numbers in a cell are no digits of its own
  assert.equal(numbers(["Tool", "Free", "Login"], [["A", "Yes [e1]", "No [e2, e3]"]]), false);
});

test("a table of words is not one of numbers, nor is one with a single column of them", () => {
  const numbers = (columns, rows, extra) => mostlyNumbers(table(columns, rows, extra));
  assert.equal(numbers(["Layer", "Service", "Task"], [["Front end", "Acme", "Serves pages"]]), false);
  assert.equal(numbers(["Section", "Articles", "Covers"], [["Guides", "40", "How to print"]]), false);
  assert.equal(numbers(["Plan", "Price", "Credits"], [["Pro", "$22 for the first month, then $50", "10"]]), false);
  assert.equal(numbers(["Plan", "Price", "Seats", "Support", "Extras", "Terms"], [["Pro", "$8", "5", "Email", "None", "Monthly"]]), false);
  // The verdict is neither
  assert.equal(
    numbers(["Move", "Cost", "Users", "Verdict"], [["Ads", "$90", "4", "Weak"]], { verdict_column: 3 }),
    true,
  );
});

test("on phones rows become cards, except in tables of two columns and in those of numbers", () => {
  assert.equal(drawn(table(["Layer", "Service", "Task"], rowsOf(3))).form, "cards");
  assert.equal(drawn(table(["Plan", "Price", "Seats"], [["Free", "$0", "1"], ["Pro", "$8", "5"]])).form, "numbers");
  assert.equal(drawn(table(["Item", "What the page says"], rowsOf(3, ["Printed at home"]))).form, null);
});

test("rows after the sixth fold away, unless that hides only one or they are numbers", () => {
  const words = (count, extra) => drawn(table(["Layer", "Service", "Task"], rowsOf(count), extra));
  assert.deepEqual([words(6).more, words(7).more, words(7).rest], [null, null, []]);
  assert.deepEqual([words(8).more, words(8).rest, words(8).folded], ["Show 2 more rows", ["Row g", "Row h"], true]);
  assert.equal(drawn(table(["Item", "Page"], rowsOf(9, ["Printed at home"]))).more, "Show 3 more rows");
  assert.equal(drawn(table(["Plan", "Price", "Seats"], rowsOf(12, ["$8", "5"]))).more, null);
});

test("the highlighted row stays when others fold, and nothing folds in a file read without scripts", () => {
  const rows = rowsOf(10);
  const last = drawn(table(["Layer", "Service", "Task"], rows, { highlight_row: 9 }));
  assert.deepEqual([last.more, last.rest], ["Show 3 more rows", ["Row g", "Row h", "Row i"]]);
  const flat = drawn(table(["Layer", "Service", "Task"], rows), { flat: true });
  assert.deepEqual([flat.more, flat.folded], [null, false]);
});

test("a card leaves out cells without content, but not the one that carries the sources", () => {
  const { rows } = drawn(
    table(["Layer", "Service", "Runs in"], [["Hosting", "\u2014", "Ohio"], ["Models", "Acme", "\u2014"], ["Mail", "Acme", "n/a"]], {
      row_sources: [["e1"], ["e2"], []],
    }),
  );
  assert.deepEqual(
    rows.map((row) => row.cells.map(({ empty, cited }) => (empty ? "-" : cited ? "c" : "x")).join("")),
    ["x-c", "xxc", "xx-"],
  );
});

test("tables of data blocks follow the same rules, with their number columns named", () => {
  const form = (columns, numeric, count = 3) => {
    const html = renderToStaticMarkup(
      createElement(
        ChartEnvProvider,
        { locale: "en" },
        createElement(DataTable, {
          columns,
          numeric,
          rows: Array.from({ length: count }, (_, i) => ({ key: `${i}`, cells: columns.map(() => "x") })),
        }),
      ),
    );
    return [/data-phone="(\w+)"/.exec(html)?.[1] ?? null, html.includes("rq-table-more")];
  };
  assert.deepEqual(form(["Month", "Visits"], [1], 24), [null, false]);
  assert.deepEqual(form(["Keyword", "Country", "Share"], [2], 24), ["numbers", false]);
  assert.deepEqual(form(["Item", "App Store", "Google Play"], [], 10), ["cards", true]);
});

test("in a timeline, an event that starts with a number leaves the line of its date on phones", () => {
  const apart = (cells) => {
    const html = printed(table(["Month", "What happened"], cells.map((cell, i) => [`2026-0${i + 1}`, cell])));
    assert.match(html, /class="rq-tl"/);
    assert.equal(html.includes("What happened"), false);
    return [...html.matchAll(/<li class="rq-timeline-item"([^>]*)>/g)].map(([, attributes]) => attributes.includes("data-number"));
  };
  assert.deepEqual(apart(["The site opens", "Version 2 is out", "3 of the 4 founders leave", "$8 a month from now on"]), [false, false, true, true]);
});

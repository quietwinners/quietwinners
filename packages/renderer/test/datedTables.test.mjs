// Tables with a date in every row: which are drawn as a chart, a timeline, or a plain table, and that
// a chart says all of the table with the names of its columns written once.
import assert from "node:assert/strict";
import test from "node:test";

import { savedTeardownReport } from "../dist/report/savedTeardown.js";
import { placeLabels } from "../dist/report/seriesLabels.js";
import { printed, table } from "./printed.mjs";

const text = (html) =>
  html
    .replace(/<[^>]+>/g, "|")
    .replace(/&amp;/g, "&")
    .replace(/[\u200b\u2060]/g, "")
    .replace(/[\u00a0 ]+/g, " ")
    .replace(/(?:\s*\|\s*)+/g, "|")
    .replace(/^\||\|$/g, "");
const count = (html, piece) => html.split(piece).length - 1;
const numbers = (html) => [...html.matchAll(/data-cite-no="(\d+)"/g)].map(([, no]) => Number(no));

/** What a table is drawn as: the kind of chart, a timeline, or a plain table. */
function form(figure, options) {
  const html = printed(figure, options);
  if (html.includes('class="rq-tl"')) return "timeline";
  if (!html.includes('class="rq-series"')) return html.includes('class="rq-table"') ? "table" : "nothing";
  return html.includes('class="rq-cols"') ? "bars" : "line";
}
/** The figure without its frame, and its list below the charts, row by row. */
const body = (html) => html.slice(html.indexOf('class="rq-fig-body"'));
const list = (html) =>
  [...(/<table class="rq-series-rows".*?<\/table>/s.exec(html)?.[0] ?? "").matchAll(/<tr>.*?<\/tr>/gs)].map(([row]) => row);
/** One width of the line charts, in the order they stand. */
const lines = (html, variant = "wide") =>
  [...html.matchAll(new RegExp(`<div class="rq-lc" data-variant="${variant}">(.*?)</svg>`, "gs"))].map(([, chart]) => chart);
const labels = (chart) => [...chart.matchAll(/<text class="rq-lc-label[^>]*>(.*?)<\/text>/g)].map(([, label]) => text(label).replace("|", " "));

const revenue = (extra) =>
  table(
    ["", "Revenue that month", "What happened"],
    [
      ["2026-07", "$40", "The first plan"],
      ["2026-08", "$320", "A team plan"],
      ["2026-09", "$1,600", "Invoices by email"],
      ["2026-10", "$4,000 (up to the 20th)", "A lower price"],
    ],
    extra,
  );

test("months of one number are bars with the number on top, and what happened below, by date", () => {
  const html = printed(revenue({ row_sources: [["e1"], ["e1", "e2"], ["e1"], ["e1", "e2"]], source: ["e1", "e2"] }));
  assert.equal(form(revenue()), "bars");
  const bars = [...html.matchAll(/<li class="rq-col".*?<\/li>/gs)].map(([bar]) => text(bar));
  assert.deepEqual(bars, ["$40|Jul|2026", "$320|Aug", "$1,600|Sep", "$4,000|Oct|up to the 20th"]);
  assert.deepEqual(
    [...html.matchAll(/class="rq-col-fill" style="--rq-p:([\d.]+)"/g)].map(([, share]) => Number(share).toFixed(3)),
    ["0.010", "0.080", "0.400", "1.000"],
  );
  // The names of both columns once, and none in front of a cell
  for (const name of ["Revenue that month", "What happened"]) assert.equal(count(text(body(html)), name), 1, name);
  assert.deepEqual(list(html).map(text), [
    "What happened",
    "Jul 2026|The first plan",
    "Aug|A team plan|2",
    "Sep|Invoices by email",
    "Oct|A lower price|2",
  ]);
});

test("sources stand behind what they back, never behind a number of the chart", () => {
  const cited = revenue({ row_sources: [["e1"], ["e1", "e2"], ["e1"], ["e1", "e2"]], source: ["e1", "e2"] });
  const html = printed(cited);
  const [title, rest] = html.split("</figcaption>");
  // The one all rows share goes to the title, the others behind the words of their row
  assert.deepEqual(numbers(title), [1]);
  assert.deepEqual(list(html).map(numbers), [[], [], [2], [], [2]]);
  assert.deepEqual(numbers(rest.split("<table")[0]), []);
  // A row without words has no place for its own: they go to the title
  const silent = revenue({ row_sources: [["e1"], ["e2"], ["e1"], ["e1"]], source: ["e1", "e2"] });
  silent.rows[1][2] = "";
  const quiet = printed(silent);
  assert.deepEqual(numbers(quiet.split("</figcaption>")[0]).sort(), [1, 2]);
  assert.deepEqual(numbers(quiet.split("</figcaption>")[1]), []);
  assert.equal(list(quiet).length, 4);
});

test("a source that a number cites itself goes with the number, not with the words beside it", () => {
  const teardown = (cells) => ({
    id: "td-1", site: "acme-tools.example", language: "en", created_at: "2026-11-20T08:00:00.000Z",
    coverage: { questionsTotal: 1, questionsAnswered: 1, handsOn: "included", missing: [], expired: [] },
    one_pager: { headline: "x" }, key_facts: {}, scorecard: null,
    chapters: [{ key: "growth", title: "Growth", sections: [{ heading: "Test", body: "See [e1, e2]." }] }],
    figures: [{
      id: "plans", chapter: "growth", title: "Plans", rows: [], resolved: { refs: [], cells },
      figure: { ...revenue({ row_sources: [["e1", "e2"], [], [], []], source: ["e1", "e2"] }) },
    }],
    data_blocks: {},
    evidence: [1, 2].map((n) => ({ id: `e${n}`, kind: "quote", quote: `Words ${n}`, url: `https://acme-tools.example/${n}`, title: null, visibility: "public" })),
  });
  const figureOf = (cells) => savedTeardownReport(teardown(cells), "en").report.parts[0].sections[0].figures[0];
  const cited = figureOf([[{ ref: "e1", source: "e1" }, null], [null, null], [null, null], [null, null]]);
  assert.deepEqual(cited.cell_sources, [[0, 1, ["e1"]]]);
  const html = printed(cited);
  assert.deepEqual(numbers(html.split("</figcaption>")[0]), [1]);
  assert.deepEqual(list(html).map(numbers), [[], [2], [], [], []]);
  // Where the list gives the numbers again, the source is behind its number
  const again = table(["", "Users", "Where from"], [["2026-07-01", "120", "A post"], ["2026-08-20 (so far)", "260", "Its page"], ["2026-09-01", "310", "A talk"]], {
    row_sources: [["e1", "e2"], [], []], source: ["e1", "e2"], cell_sources: [[0, 1, ["e1"]]],
  });
  const [, first] = list(printed(again));
  assert.deepEqual(first.split("</td>").map(numbers), [[1], [2], []]);
  // What a finding or a data question gave has no number of its own
  assert.deepEqual(figureOf([[{ ref: "f:abc", source: "f:abc" }, null]]).cell_sources, []);
});

test("dates at uneven steps make a line with a dot and a number for each", () => {
  const signups = table(["", "Sign-ups that day"], [["2026-03-05", "150"], ["2026-04-22", "1,300"], ["2026-05-27", "7,000"], ["2026-06-16", "9,500"]]);
  const html = printed(signups);
  assert.equal(form(signups), "line");
  for (const variant of ["wide", "mid", "narrow"]) {
    const [chart] = lines(html, variant);
    assert.deepEqual(labels(chart), ["150", "1,300", "7,000", "9,500"], variant);
    assert.equal(count(chart, "rq-lc-dot"), 4);
  }
  // A dot stands where its date is: 48 of the 103 days have passed at the second one
  const x = [...lines(html)[0].matchAll(/<circle class="rq-lc-dot" cx="([\d.]+)"/g)].map(([, at]) => Number(at));
  assert.ok(Math.abs((x[1] - x[0]) / (x[3] - x[0]) - 48 / 103) < 0.01, x.join());
  assert.equal(list(html).length, 0);
  // Ten months are too many bars for a phone, and so are numbers that would run into each other
  const months = (values) => table(["", "Visits"], values.map((value, i) => [`2026-${String(i + 1).padStart(2, "0")}`, value]));
  assert.equal(form(months(["1", "3", "2", "5", "8", "9", "2", "4"])), "bars");
  assert.equal(form(months(["1", "3", "2", "5", "8", "9", "2", "4", "6"])), "line");
  assert.equal(form(months(["$12,000", "$13,400", "$15,800", "$18,600", "$22,300", "$25,700", "$28,100", "$30,500"])), "line");
  // Bars cannot go below zero, and weeks are as even as months
  assert.equal(form(months(["+120", "-45", "-80", "+30"])), "line");
  assert.equal(form(table(["", "Visits"], [["2026-08-03", "1"], ["2026-08-10", "4"], ["2026-08-17", "2"]])), "bars");
  assert.equal(form(table(["", "Visits"], [["2026-08-03", "1"], ["2026-08-10", "4"], ["2026-08-18", "2"]])), "line");
});

test("two numbers get a chart each with its own name, on the same dates", () => {
  const wave = table(
    ["", "New accounts (own count)", "New followers"],
    [
      ["2026-03-02", "about 500", "15"],
      ["2026-03-08", "6,000", "120"],
      ["2026-03-12", "14,500 (day not over)", "160"],
      ["2026-03-24", "not published", "30"],
      ["2026-04-16", "not published", "12"],
    ],
    { row_sources: [["e1", "e2"], ["e1", "e2"], ["e1", "e2"], ["e2"], ["e2"]], source: ["e1", "e2"] },
  );
  const html = printed(wave);
  assert.equal(form(wave), "line");
  for (const variant of ["wide", "mid", "narrow"]) {
    const [accounts, followers] = lines(html, variant);
    assert.deepEqual(labels(accounts), ["about 500", "6,000", "14,500 day not over"], variant);
    assert.deepEqual(labels(followers), ["15", "120", "160", "30", "12"], variant);
    // Words in place of numbers stand once for dates in a row that share them
    assert.equal(count(text(accounts), "not published"), 1, variant);
  }
  const named = text(body(html));
  for (const name of ["New accounts (own count)", "New followers"]) assert.equal(count(named, name), 1, name);
  // Both charts say it all, so nothing is listed again; without words every source is in the title
  assert.equal(list(html).length, 0);
  assert.deepEqual(numbers(html.split("</figcaption>")[0]).sort(), [1, 2]);
  const monthly = table(["", "Users", "Revenue"], [["2026-07", "12", "$240"], ["2026-08", "31", "$610"], ["2026-09", "58", "$1,150"]]);
  assert.equal(form(monthly), "bars");
  assert.equal(count(printed(monthly), 'class="rq-cols"'), 2);
});

test("numbers that the chart has no room for are in the list below, and the notes with them", () => {
  const rows = [
    ["2026-03-05", "$110", "Said in a talk"],
    ["2026-05-27", "$7,000", "Said in a letter"],
    ["2026-06-28", "$5,200", "Listed"],
    ["2026-06-29", "$5,100", "Listed again"],
    ["2026-06-30", "$4,900", "On its page"],
  ];
  const crowded = table(["", "Monthly recurring revenue", "Where from"], rows, { row_sources: rows.map((_, i) => (i ? ["e2"] : ["e1"])), source: ["e1", "e2"] });
  const html = printed(crowded);
  assert.ok(labels(lines(html)[0]).length < rows.length);
  assert.deepEqual(list(html).map(text), [
    "Where from",
    "Mar 5, 2026|$110|Said in a talk|1",
    "May 27|$7,000|Said in a letter|2",
    "Jun 28|$5,200|Listed|2",
    "Jun 29|$5,100|Listed again|2",
    "Jun 30|$4,900|On its page|2",
  ]);
  const long = "without trial accounts, refunds, and seats that teams have paid for but not used yet";
  const noted = printed(table(["", "Users"], [["2026-07", "120"], ["2026-08", `260 (${long})`], ["2026-09", "310"]]));
  assert.equal(count(text(body(noted)), long), 1);
  assert.deepEqual(list(noted).map(text), ["Jul 2026|120", `Aug|260|${long}`, "Sep|310"]);
  // A line has no place for a note on a date
  const dated = printed(table(["", "Users"], [["2026-07-01", "120"], ["2026-08-20 (so far)", "260"], ["2026-09-01", "310"]]));
  assert.deepEqual(list(dated).map(text), ["Jul 1, 2026|120", "Aug 20|so far|260", "Sep 1|310"]);
  // Words in place of a number too, when they are too long to stand under a bar
  const said = "nothing said about it that month, on the site or elsewhere";
  const words = printed(table(["", "Users"], [["2026-07", "120"], ["2026-08", said], ["2026-09", "310"], ["2026-10", "340"]]));
  assert.equal(count(text(body(words)), said), 1);
  assert.equal(text(list(words)[1]), `Aug|${said}`);
});

test("the numbers on a line stay clear of each other, of the line, and of what is there already", () => {
  const frame = { x0: 0, y0: 0, x1: 300, y1: 200 };
  const dot = (x, y, ...texts) => ({ x, y, texts });
  const width = (label) => label.text.length * 7.3;
  const box = (label) => {
    const x0 = label.anchor === "middle" ? label.x - width(label) / 2 : label.anchor === "end" ? label.x - width(label) : label.x;
    return [x0, label.y - 10, x0 + width(label), label.y + 3];
  };
  const apart = (a, b) => a[2] <= b[0] || b[2] <= a[0] || a[3] <= b[1] || b[3] <= a[1];
  const placed = placeLabels([dot(60, 150, "100"), dot(100, 60, "9,000"), dot(140, 140, "2,000"), dot(200, 100, "5,000")], [[0, 1], [1, 2], [2, 3]], frame);
  assert.deepEqual(placed.map((label) => label.text), ["100", "9,000", "2,000", "5,000"]);
  const boxes = placed.map(box);
  boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => assert.ok(apart(a, b), `${a} and ${b}`)));
  // The last of a cluster has its number, those right beside it none
  assert.deepEqual(placeLabels([dot(60, 100, "1"), dot(190, 100, "5,200"), dot(195, 104, "5,100"), dot(200, 105, "4,900")], [], frame).map((label) => label?.text), ["1", undefined, undefined, "4,900"]);
  // A shorter text goes where the longer has no room, and nothing where neither has
  assert.equal(placeLabels([dot(150, 100, "a note that is far too long to stand anywhere in here", "42")], [], frame)[0].text, "42");
  const full = [{ x0: 0, y0: 0, x1: 300, y1: 200 }];
  assert.deepEqual(placeLabels([dot(150, 100, "42")], [], frame, full), [null]);
  const above = placeLabels([dot(150, 100, "42"), dot(290, 150, "7")], [], frame)[0];
  const [x0, y0, x1, y1] = box(above);
  const moved = placeLabels([dot(150, 100, "42"), dot(290, 150, "7")], [], frame, [{ x0, y0, x1, y1 }])[0];
  assert.ok(apart(box(moved), [x0, y0, x1, y1]));
});

test("everything in a table is still there when it is drawn as a chart, also in a file", () => {
  const every = [
    revenue(),
    table(["Month of launch", "Ads", "Pages"], [["2026-07", "12", "2"], ["2026-08", "31", "not counted"], ["2026-09", "58", "5"], ["2026-10", "60", "9"]]),
    table(["Month of launch", "Ads", "Where"], [["2026-07", "12", "Spain"], ["2026-08", "31", "Italy"], ["2026-09", "58", "France"]]),
    table(["", "Users", "Revenue", "Move"], [["2026-07", "12", "$240", "Launch"], ["2026-08", "n/a", "$610", "Team plan"], ["2026-09", "58", "$1,150", ""], ["2026-10", "64", "$900", "Price raised"]]),
    table(["", "Visits", "Counted"], Array.from({ length: 12 }, (_, i) => [`2026-${String(i + 1).padStart(2, "0")}`, `${100 + ((i * 37) % 90)}K`, `The ${"abcdefghijkl"[i]} way`])),
  ];
  for (const flat of [false, true])
    for (const figure of every) {
      const shown = text(body(printed(figure, { flat }))).replace(/\|/g, " ");
      for (const cell of [...figure.columns, ...figure.rows.flatMap((row) => row.slice(1))])
        for (const piece of cell.split(/ ?[()]/))
          if (piece && piece !== "n/a") assert.ok(shown.includes(piece), `${piece} in ${shown}`);
    }
});

test("one thing per date is a timeline, which leaves the name of the column out", () => {
  const events = table(["Date", "What happened"], [["2021-03", "The first shops open"], ["2023", "A rival starts"], ["2026-05-09", "3 of them close"]]);
  const html = printed(events);
  assert.equal(form(events), "timeline");
  assert.equal(count(html, "What happened"), 0);
  assert.equal(count(html, 'class="rq-tls-dot"'), 6);
  // A column that is empty all the way down does not count
  assert.equal(form(table(["Date", "Event", "Note"], [["2021-03", "Opened", "\u2014"], ["2023-04", "Closed", ""]])), "timeline");
});

test("a table of dates with more to say stays a table, whose header has the names", () => {
  const rows = (...cells) => ["2026-03-01", "2026-05-20", "2026-08-02"].map((date, i) => [date, ...cells.map((cell) => (Array.isArray(cell) ? cell[i] : `${cell} ${"abc"[i]}`))]);
  const headed = (...cells) => table(["", ...cells.map((_, i) => `Column ${i + 1}`)], rows(...cells));
  assert.equal(form(headed("Event", "Effect")), "table");
  // Three numbers, or a number beside two columns of words
  assert.equal(form(headed(["1", "2", "3"], ["4", "5", "9"], ["7", "8", "1"])), "table");
  assert.equal(form(headed(["1", "2", "3"], "Event", "Effect")), "table");
  // Different units, and numbers for a few dates only
  assert.equal(form(headed(["4 plans", "6 plans", "25 pages"], "Event")), "table");
  const some = (users, more = []) => form(table(["", "Users", ...more.map(() => "Revenue"), "Event"], users.map((cell, i) => [`2026-0${i + 1}-15`, cell, ...more.map((cells) => cells[i]), `Event ${"abcdefg"[i]}`])));
  const sparse = ["\u2014", "61", "340", "\u2014", "\u2014", "\u2014", "288"];
  assert.equal(some(sparse), "table");
  // They are drawn beside another number that is known for the others
  assert.equal(some(sparse, [["$121", "$980", "$5,310", "$8,900", "$9,650", "$4,700", "$4,512"]]), "line");
  // A number in a name counts nothing
  assert.equal(form(headed(["Phase 1", "Phase 2", "Phase 3"], "Event")), "table");
  assert.equal(form(headed(["Teams 300", "Teams 900", "Teams 2400"], "Event")), "line");
  // Numbers that make no chart would say nothing without the name of their column
  assert.equal(form(headed(["2.1.0", "2.4.0", "2.10.0"])), "table");
  // Verdicts are only drawn in a table
  assert.equal(form(table(["", "Users", "Verdict"], rows(["1", "2", "4"], ["Up", "Up", "Down"]), { verdict_column: 2, verdict_levels: ["strong", "strong", "weak"] })), "table");
  const html = printed(headed("Event", "Effect"));
  assert.equal(count(html, "rq-view"), 0);
  assert.deepEqual(
    [...html.matchAll(/<tr>(<td.*?)<\/tr>/gs)].map(([, row]) => text(row)),
    ["Mar 1, 2026|Event a|Effect a", "May 20, 2026|Event b|Effect b", "Aug 2, 2026|Event c|Effect c"],
  );
});

test("two rows are no course of anything: numbers stay a table, events a timeline", () => {
  assert.equal(form(table(["", "Revenue", "Event"], [["2026-07", "$40", "Opened"], ["2026-08", "$320", "Raised"]])), "table");
  assert.equal(form(table(["", "Revenue"], [["2026-07", "$40"], ["2026-08", "$320"]])), "table");
  assert.equal(form(table(["", "Event"], [["2026-07", "Opened"], ["2026-08", "Raised"]])), "timeline");
});

test("only a single date in every row gives a number its place", () => {
  const chart = (dates) => form(table(["", "Users", "Event"], dates.map((date, i) => [date, String(10 * (i + 1)), `Event ${"abcd"[i]}`])));
  assert.equal(chart(["2026-07", "2026-08", "2026-09 (up to the 7th)"]), "bars");
  assert.equal(chart(["2022", "2023", "2024"]), "bars");
  assert.equal(chart(["2026-07", "2026-08", "2026-09 to 11"]), "table");
  assert.equal(chart(["2026-07-01", "2026-08-01", "2026-08-01"]), "table");
  assert.equal(chart(["2026-07", "2026-08", "2026-09 update"]), "table");
  // Rows need not be in order
  const [, ...rows] = list(printed(table(["", "Users", "Event"], [["2026-09", "30", "Last"], ["2026-07", "10", "First"], ["2026-08", "20", "Second"]])));
  assert.deepEqual(rows.map(text), ["Jul 2026|First", "Aug|Second", "Sep|Last"]);
});

test("dates are written in the language of the report, however the table has them", () => {
  const months = {
    en: ["2025-11", "Dec 2025", "January 2026"],
    es: ["2025-11", "2025-12", "2026-01"],
    "pt-BR": ["2025-11", "2025-12", "2026-01"],
    ja: ["2025-11", "2025\u5e7412\u6708", "2026\u5e741\u6708"],
    ko: ["2025-11", "2025\ub144 12\uc6d4", "2026-01"],
    "zh-Hans": ["2025-11", "2025 \u5e74 12 \u6708", "2026\u5e741\u6708"],
    "zh-Hant": ["2025-11", "2025 \u5e74 12 \u6708", "2026-01"],
  };
  const written = {
    en: ["Nov|2025", "Dec", "Jan|2026"],
    es: ["nov|2025", "dic", "ene|2026"],
    "pt-BR": ["nov.|2025", "dez.", "jan.|2026"],
    ja: ["11\u6708|2025\u5e74", "12\u6708", "1\u6708|2026\u5e74"],
    ko: ["11\uc6d4|2025\ub144", "12\uc6d4", "1\uc6d4|2026\ub144"],
    "zh-Hans": ["11 \u6708|2025 \u5e74", "12 \u6708", "1 \u6708|2026 \u5e74"],
    "zh-Hant": ["11 \u6708|2025 \u5e74", "12 \u6708", "1 \u6708|2026 \u5e74"],
  };
  for (const [language, dates] of Object.entries(months)) {
    if (language === "ko") dates[1] = "2025-12";
    const amounts = language === "es" || language === "pt-BR" ? ["1.240", "2.310", "9.050"] : ["1,240", "2,310", "9,050"];
    const html = printed(table(["", "Users"], dates.map((date, i) => [date, amounts[i]])), { language });
    assert.deepEqual([...html.matchAll(/class="rq-col-label">(.*?)<\/li>/gs)].map(([, label]) => text(label)), written[language], language);
    const shares = [...html.matchAll(/class="rq-col-fill" style="--rq-p:([\d.]+)"/g)].map(([, share]) => Number(share).toFixed(3));
    assert.deepEqual(shares, ["0.137", "0.255", "1.000"], language);
  }
});

test("what every row repeats is written once", () => {
  const repeated = printed(
    table(["", "Revenue", "Phase"], [["2026-07", "$40", "Launch (checked at the bank)"], ["2026-08", "$320", "First users (checked at the bank)"], ["2026-09", "$900", "Second plan (checked at the bank)"]]),
  );
  assert.equal(count(repeated, "checked at the bank"), 1);
  assert.deepEqual(list(repeated).map(text), ["Phase|checked at the bank", "Jul 2026|Launch", "Aug|First users", "Sep|Second plan"]);
  const unit = printed(table(["", "Templates"], [["2026-07", "4 pages (own count)"], ["2026-08", "7 pages (own count)"], ["2026-09", "20 pages (own count)"]]));
  assert.equal(count(text(body(unit)), "own count"), 1);
  assert.match(text(body(unit)), /\|Templates\|\u00b7 own count\|\u00b7 Unit: pages\|4\|Jul/);
  const same = printed(table(["", "Users", "Basis"], [["2026-07", "4", "Paying teams"], ["2026-08", "7", "Paying teams"], ["2026-09", "20", "Paying teams"]]));
  assert.equal(count(same, "Paying teams"), 1);
  assert.equal(list(same).length, 0);
});

test("a result that all pairs of a contrast share is seen once, and otherwise beside each", () => {
  const contrast = (checks) => ({
    type: "bull_bear", fig_id: "plans", title: "Two pages", relation: "claim_vs_record", for_label: "It says", against_label: "We saw",
    for: checks.map((_, i) => ({ point: `Claim ${i}`, source: [] })),
    against: checks.map((_, i) => ({ point: `Record ${i}`, source: [] })),
    pairs: checks.map((check, i) => ({ for: i, against: [i], ...(check && { check }) })),
  });
  const marks = (checks) => {
    const [head, pairs] = printed(contrast(checks)).split('<ol class="rq-pairs-list">');
    const hidden = (pairs.match(/class="sr-only"><span class="rq-check"/g) ?? []).length;
    return [count(head, "rq-check"), count(pairs, 'class="rq-check"') - hidden, hidden];
  };
  assert.deepEqual(marks(["mismatch", "mismatch", "mismatch"]), [1, 0, 3]);
  assert.deepEqual(marks(["mismatch", "match", "mismatch"]), [0, 3, 0]);
  assert.deepEqual(marks(["mismatch", undefined]), [0, 1, 0]);
  assert.deepEqual(marks(["mismatch"]), [0, 1, 0]);
  assert.deepEqual(marks([undefined, undefined]), [0, 0, 0]);
});

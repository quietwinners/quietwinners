import assert from "node:assert/strict";
import test from "node:test";

import { finishFigure } from "../dist/report/finishFigure.js";

const SHA = "0123456789abcdef".repeat(4);

const evidence = new Map([
  [
    "e3",
    {
      kind: "quote",
      quote: "Pro starts at $19 a month.",
      author: "Jamie Chen",
      published_at: "2026-06-02",
      url: "https://www.acme.example/pricing",
    },
  ],
  [
    "e4",
    {
      kind: "observation",
      quote: "Opened the pricing page",
      author: null,
      published_at: null,
      observed_at: "2026-11-20",
      url: "https://acme.example/",
      media_sha256: [SHA],
    },
  ],
]);
const file = (extra) =>
  new Map([
    [
      SHA,
      {
        sha256: SHA,
        path: `media/${SHA}.png`,
        content_type: "image/png",
        bytes: 2048,
        width: 1280,
        height: 720,
        url: null,
        title: "Pricing page",
        ...extra,
      },
    ],
  ]);

/** A value a cell or reference resolved to. */
const value = (of, extra) => ({
  ref: "f:x",
  display: typeof of === "object" ? "" : String(of),
  value: of,
  claim_type: "estimated",
  source: "e3",
  ...extra,
});
/** Rows written as [label, [cells], more]: a string cell is text, anything else a resolved value. */
const draft = (kind, rows, extra) => ({
  id: "fig",
  chapter: "growth",
  kind,
  title: "Title",
  ...(rows && {
    rows: rows.map(([label, cells, more]) => ({
      label,
      cells: cells.map((cell) => (typeof cell === "string" ? { text: cell } : { ref: cell.ref })),
      ...more,
    })),
  }),
  ...extra,
  resolved: {
    cells: (rows ?? []).map(([, cells]) => cells.map((c) => (typeof c === "string" ? null : c))),
    refs: extra?.resolvedRefs ?? [],
  },
});
const finish = (figure, context) => finishFigure(figure, 0, { language: "en", evidence, ...context });
const done = (figure, context) => {
  const { figure: finished, problems } = finish(figure, context);
  assert.deepEqual(problems, []);
  const { fig_id, title, ...rest } = finished;
  assert.deepEqual([fig_id, title], ["fig", "Title"]);
  return rest;
};
const refused = (figure, context) => {
  const { figure: finished, problems } = finish(figure, context);
  assert.equal(finished, null);
  return problems.map(({ path, code }) => `${path} ${code}`);
};

const visits = (low, extra) => value({ low, high: null, unit: "visits_per_month" }, extra);

test("number cards carry the unit, range, currency, and how sure each number is", () => {
  const revenue = value({ low: 2000, high: 6000, currency: "USD", period: "month" });
  const { type, items } = done(
    draft("kpis", [
      ["Visits", [visits(40_000, { claim_type: "verified" })]],
      ["Revenue", [revenue]],
    ]),
  );
  assert.equal(type, "kpis");
  assert.deepEqual(items, [
    {
      label: "Visits",
      value: 40_000,
      unit: "visits_per_month",
      qualifier: "exact",
      status: "verified",
      source: ["e3"],
    },
    {
      label: "Revenue",
      value: 2000,
      value_high: 6000,
      unit: "currency_amount",
      per: "month",
      currency: "USD",
      qualifier: "about",
      status: "estimated",
      source: ["e3"],
    },
  ]);
  assert.deepEqual(refused(draft("kpis", [["Engine", [value("Organic search")]]])), [
    "figures[0].rows[0].cells[0].ref FIGURE_VALUE",
  ]);
});

test("bars share one unit, and a list in refs becomes a bar per item", () => {
  const items = [
    { platform: "X", followers: 1200 },
    { platform: "GitHub", followers: 800 },
  ];
  const accounts = {
    ...value(items),
    rows: items.map(({ platform, followers }) => ({ label: platform, display: String(followers) })),
  };
  const bars = done(draft("bars", null, { refs: ["b:x"], resolvedRefs: [accounts] }));
  assert.deepEqual(
    bars.items.map(({ label, value: drawn }) => [label, drawn]),
    [
      ["X", 1200],
      ["GitHub", 800],
    ],
  );
  const mixed = [
    ["Visits", [visits(40_000)]],
    ["Revenue", [value({ low: 2000, high: null, currency: "USD", period: "month" })]],
  ];
  assert.deepEqual(refused(draft("bars", mixed)), ["figures[0].rows[1].cells[0].ref FIGURE_UNIT"]);
  assert.deepEqual(refused(draft("bars", mixed.slice(0, 1))), ["figures[0].rows FIGURE_CONTRACT"]);
});

test("a line runs from early to late over real dates of one precision", () => {
  const line = (...dates) => draft("line", dates.map((date, i) => [date, [visits((i + 1) * 1000)]]));
  assert.deepEqual(
    done(line("2026-11", "2026-09", "2026-10")).items.map(({ x, y }) => [x, y]),
    [
      ["2026-09", 2000],
      ["2026-10", 3000],
      ["2026-11", 1000],
    ],
  );
  for (const dates of [
    ["2026-09", "last year", "2026-11"],
    ["2026-02-28", "2026-02-30", "2026-03-01"],
    ["2026-09", "2026-10-01", "2026-11"],
    ["2026-09", "2026-09", "2026-11"],
    ["2026-09", "2026-10"],
  ])
    assert.notDeepEqual(refused(line(...dates)), [], dates.join(", "));
});

test("shares add up to a whole, written as percentages", () => {
  const share = (...parts) =>
    draft("share", parts.map((part, i) => [`Part ${i}`, [value(part, { claim_type: "verified" })]]));
  assert.deepEqual(
    done(share(0.75, 0.25)).items.map((item) => item.share),
    [75, 25],
  );
  assert.deepEqual(refused(share(0.75, 0.75)), ["figures[0].rows FIGURE_CONTRACT"]);
  assert.notDeepEqual(refused(share(1.2, -0.2)), [], "no part is negative or above the whole");
});

test("before and after share a unit, and a calculation works its result out left to right", () => {
  const change = done(draft("change", [["Visits", [visits(1000), visits(4000)]]], { columns: ["Then", "Now"] }));
  assert.deepEqual(
    change.items.map(({ before, after }) => [before, after]),
    [[1000, 4000]],
  );

  const calc = draft(
    "calc",
    [
      ["Visitors", [visits(40_000)]],
      ["Share who pay", [value({ low: 2, unit: "percent" })]],
      ["Price", [value({ low: 19, currency: "USD", period: "month" })]],
    ],
    { ops: ["*", "*"], result: { label: "Monthly revenue", unit: "currency_amount", per: "month" } },
  );
  const [row] = done(calc).rows;
  assert.deepEqual([row.result.value, row.result.currency], [15_200, "USD"]);
  assert.deepEqual(refused({ ...calc, refs: ["b:x"] }), ["figures[0].refs FIGURE_CONTRACT"]);
});

test("quote cards take quotes only", () => {
  // What a card says is what the reference shows, which can be a part of a long quote
  const quotes = (ref, shown = "\u2026starts at $19\u2026") =>
    draft("quotes", null, { refs: [ref], resolvedRefs: [value(shown, { ref, source: ref })] });
  assert.deepEqual(done(quotes("e3")).items, [
    {
      text: "\u2026starts at $19\u2026",
      source: ["e3"],
      speaker: "Jamie Chen",
      date: "2026-06-02",
      site: "acme.example",
    },
  ]);
  assert.deepEqual(refused(quotes("e4")), ["figures[0].refs[0] FIGURE_VALUE"]);
});

test("tables keep row names in a first column, and verdicts grade every row or none", () => {
  const cited = value("Pro starts at $19 a month.", { ref: "e3" });
  const rows = [
    ["Pro", [cited, "Monthly"], { verdict: "good" }],
    ["Team", ["$49", "Yearly"], { verdict: "weak" }],
  ];
  const table = done(draft("table", rows, { columns: ["Price", "Billing"] }));
  assert.deepEqual(table.columns, ["", "Price", "Billing"]);
  assert.deepEqual(table.rows[0], ["Pro", "Pro starts at $19 a month.", "Monthly"]);
  assert.deepEqual(table.row_sources, [["e3"], []]);
  assert.deepEqual([table.verdict_column, table.verdict_levels], [2, ["good", "weak"]]);

  const [first, [label, cells]] = rows;
  assert.deepEqual(refused(draft("table", [first, [label, cells]], { columns: ["Price", "Billing"] })), [
    "figures[0].rows[1].verdict FIGURE_CONTRACT",
  ]);
  assert.deepEqual(refused(draft("table", rows, { columns: ["Price"] })), [
    "figures[0].rows[0].cells FIGURE_CONTRACT",
    "figures[0].rows[1].cells FIGURE_CONTRACT",
  ]);
});

test("a header written for the row labels is one mistake of the figure, not one of every row", () => {
  const columns = ["Plan", "Price", "Billing"];
  const row = (label, ...cells) => [label, cells];
  const labelled = [row("Pro", "$19", "Monthly"), row("Team", "$49", "Yearly"), row("Free", "$0", "Never")];
  for (const kind of ["table", "probe_log"]) {
    const { problems } = finish(draft(kind, labelled, { columns }));
    assert.deepEqual(problems.map(({ path, code }) => `${path} ${code}`), ["figures[0].columns FIGURE_CONTRACT"], kind);
    assert.match(problems[0].problem, /the row label takes none/);
  }
  assert.deepEqual(refused(draft("table", labelled.slice(0, 1), { columns })), ["figures[0].columns FIGURE_CONTRACT"]);

  // Whatever else is wrong is said in the same check
  const empty = value("", { ref: "f:gone", display: " " });
  assert.deepEqual(refused(draft("table", [...labelled, row("Trial", empty, "Once")], { columns })), [
    "figures[0].columns FIGURE_CONTRACT",
    "figures[0].rows[3].cells[0].ref FIGURE_VALUE",
  ]);
  // One row that lost a cell is that row's own mistake, and so is a row without a header for each cell
  assert.deepEqual(refused(draft("table", [row("Pro", "$19", "Monthly", "Card"), row("Team", "$49", "Yearly")], { columns })), [
    "figures[0].rows[1].cells FIGURE_CONTRACT",
  ]);
  assert.deepEqual(refused(draft("table", labelled.slice(0, 1))), ["figures[0].rows[0].cells FIGURE_CONTRACT"]);
});

test("a test log is a table of steps, and a contrast pairs its two sides row by row", () => {
  const log = done(
    draft("probe_log", [["Sign up", ["No card needed"]], ["Export", ["Needs a card"]]], {
      columns: ["What happened"],
    }),
  );
  assert.deepEqual([log.type, log.steps], ["table", true]);
  assert.deepEqual(log.rows, [["Sign up", "No card needed"], ["Export", "Needs a card"]]);

  const contrast = done(
    draft("bull_bear", [["Price", ["Free forever", "Pro is $19"]]], {
      columns: ["Claim", "Record"],
      relation: "claim_vs_record",
    }),
  );
  assert.deepEqual([contrast.for[0].point, contrast.against[0].point], ["Free forever", "Pro is $19"]);
  assert.deepEqual(contrast.pairs, [{ for: 0, against: [0] }]);
});

test("a build plan times its work, and a gate waits for a condition instead", () => {
  const time = (low, unit = "days") => value({ low, high: null, unit });
  const plan = (...rows) => draft("build_plan", rows);
  const work = ["Editor", ["Upload and trim", time(3)], { step: "work" }];
  const wait = ["App review", [time(7)], { step: "wait" }];
  const gate = ["Payments", ["After ten paying users"], { step: "gate" }];
  assert.deepEqual(done(plan(work, wait, gate)).rows, [
    {
      text: "Editor: Upload and trim",
      kind: "work",
      time: { low: 3, high: 3, unit: "days" },
      source: ["e3"],
    },
    { text: "App review", kind: "wait", time: { low: 7, high: 7, unit: "days" }, source: ["e3"] },
    { text: "Payments", kind: "gate", condition: "After ten paying users", source: [] },
  ]);
  assert.equal(done(plan(work, wait, gate), { language: "zh-Hans" }).rows[0].text, "Editor\uff1aUpload and trim");
  for (const [row, code] of [
    [["Editor", [time(2, "years")], { step: "work" }], "FIGURE_UNIT"],
    [["Editor", [time(0)], { step: "work" }], "FIGURE_UNIT"],
    [["Editor", [time(1)]], "FIGURE_CONTRACT"],
    [["Payments", [time(1)], { step: "gate" }], "FIGURE_CONTRACT"],
  ])
    assert.match(refused(plan(work, wait, row)).join(), new RegExp(`rows\\[2\\].* ${code}$`));
  assert.deepEqual(refused(plan(wait, wait, gate)), ["figures[0].rows FIGURE_CONTRACT"]);
  // A step may rest on a list, which is no time and stays off the page
  const blockers = value([{ blocker: "Store review", kind: "access" }], { ref: "f:blockers", source: "e4" });
  assert.deepEqual(done(plan(["Editor", ["Upload", blockers], { step: "work" }], wait, gate)).rows[0], {
    text: "Editor: Upload",
    kind: "work",
    source: ["e4"],
  });
});

test("a build plan step states its time in the row, and features left for later are kept", () => {
  // What a time rests on: a finding in words, which is no time itself
  const estimate = value("Six steps, about three weeks", { ref: "f:plan", source: "e4" });
  const step = (label, cells, time, step = "work") => [label, cells, { step, ...(time && { time }) }];
  const plan = (rows, extra) => draft("build_plan", rows, extra);
  const rows = [
    // The text may come after the source
    step("Editor", [estimate, "Upload and trim"], { low: 12, high: 20, unit: "hours" }),
    step("App review", [estimate], { low: 1, high: 2, unit: "weeks" }, "wait"),
    step("Launch", [estimate], { low: 1, unit: "weeks" }),
  ];
  const { rows: drawn, not_in_first: later } = done(
    plan(rows, { not_in_first: ["Team accounts", " Public API ", " "] }),
  );
  assert.deepEqual(
    drawn.map(({ text, time, source }) => [text, time, source]),
    [
      ["Editor: Upload and trim", { low: 12, high: 20, unit: "hours" }, ["e4"]],
      ["App review", { low: 7, high: 14, unit: "days" }, ["e4"]],
      // A week of work is five days
      ["Launch", { low: 5, high: 5, unit: "days" }, ["e4"]],
    ],
  );
  assert.deepEqual(later, ["Team accounts", "Public API"]);
  assert.deepEqual(done(plan(rows)).not_in_first, []);

  const timed = value({ low: 2, high: null, unit: "weeks" });
  assert.deepEqual(done(plan([...rows.slice(1), step("Billing", [timed])])).rows[2].time, {
    low: 10,
    high: 10,
    unit: "days",
  });
  assert.deepEqual(
    refused(plan([...rows.slice(1), step("Billing", [timed], { low: 3, unit: "days" })])),
    ["figures[0].rows[2].time FIGURE_CONTRACT"],
  );
});

test("images and files come from what the server saved with the evidence", () => {
  const shown = (kind) => draft(kind, null, { refs: ["e4"] });
  const { asset, asset_id: id } = done(shown("screenshot"), { media: file() });
  assert.deepEqual([id, asset.path, asset.width], [SHA, `media/${SHA}.png`, 1280]);
  assert.equal(done(shown("media"), { media: file({ content_type: "video/mp4" }) }).asset.kind, "video");
  // Nothing saved, a type that cannot be drawn, or an unknown size
  assert.deepEqual(refused(shown("screenshot")), ["figures[0].refs[0] FIGURE_VALUE"]);
  assert.deepEqual(refused(shown("media"), { media: file({ content_type: "text/html" }) }), [
    "figures[0].refs[0] FIGURE_VALUE",
  ]);
  assert.deepEqual(refused(shown("screenshot"), { media: file({ width: null }) }), [
    "figures[0].refs[0] FIGURE_VALUE",
  ]);
});

test("data blocks draw collected data and have nothing to finish", () => {
  assert.deepEqual(finish(draft("data_block", null, { block: "cluster-panel" })), {
    figure: null,
    problems: [],
  });
});

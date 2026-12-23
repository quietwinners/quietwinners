// The key moments: which rows are left when readers pick a kind of event, and where they can.
import assert from "node:assert/strict";
import test from "node:test";

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import "../dist/report/lib/allLocales.js";
import { MomentsTimeline } from "../dist/report/KeyMoments.js";
import { timelineCitations } from "../dist/report/model.js";
import { momentKinds, momentRows } from "../dist/report/momentModel.js";
import { savedTeardownReport } from "../dist/report/savedTeardown.js";
import { exportTeardownHtml } from "../dist/ssr.js";

const at = (date, kind) => ({ date, kind });
const EVENTS = [
  at("2024-02-15", "identity"),
  at("2024-06", "product"),
  at("2025-01-09", "growth"),
  at(null, "product"),
  at("2026-03", "growth"),
  at("2027-01", "deal"),
];

/**
 * One word per row, without those that are off: the year, `asof`, or the place of the event. `^` leads,
 * `<` is the first event, `>` the last, and `~` is still to come.
 */
const line = (rows) =>
  rows
    .filter((row) => !row.off)
    .map((row) => {
      if (row.type !== "event") return `${row.year ?? "asof"}${row.lead ? "^" : ""}`;
      return `${row.index}${row.first ? "<" : ""}${row.last ? ">" : ""}${row.future ? "~" : ""}`;
    })
    .join(" ");

test("all events show at first, under their years, with those to come after the research date", () => {
  assert.equal(
    line(momentRows(EVENTS, "2026-12-01")),
    "2024^ 0< 1 2025 2 3 2026 4 asof 2027 5>~",
  );
  // Within its own year the research date goes below the heading
  assert.equal(line(momentRows(EVENTS, "2026-02-01")), "2024^ 0< 1 2025 2 3 2026 asof 4~ 2027 5>~");
  assert.equal(line(momentRows(EVENTS, "2023-12-31")), "asof^ 2024^ 0<~ 1~ 2025 2~ 3 2026 4~ 2027 5>~");
});

test("one kind keeps its events, and the years and the research date that still have one", () => {
  const shown = (kind) => line(momentRows(EVENTS, "2026-12-01", kind));
  // An event without a date counts for the year it stands in
  assert.equal(shown("product"), "2024^ 1< 2025 3>");
  assert.equal(shown("growth"), "2025^ 2< 2026 4>");
  assert.equal(shown("identity"), "2024^ 0<>");
  assert.equal(shown("deal"), "asof^ 2027^ 5<>~");
});

test("the rows of other kinds are marked off, not removed, so the page has the same ones", () => {
  const all = momentRows(EVENTS, "2026-12-01");
  for (const kind of momentKinds(EVENTS)) {
    const rows = momentRows(EVENTS, "2026-12-01", kind);
    assert.deepEqual(
      rows.map(({ type, year, index }) => [type, year, index]),
      all.map(({ type, year, index }) => [type, year, index]),
    );
    assert.ok(rows.every((row) => row.type !== "event" || row.off === (EVENTS[row.index].kind !== kind)));
  }
});

test("a year does not lead when an undated event stands before it", () => {
  const events = [at(null, "product"), at("2025", "growth"), at("2026", "product")];
  assert.equal(line(momentRows(events, null)), "0< 2025 1 2026 2>");
  assert.equal(line(momentRows(events, null, "growth")), "2025^ 1<>");
});

test("kinds come in the same order in every report", () => {
  assert.deepEqual(momentKinds(EVENTS), ["product", "growth", "identity", "deal"]);
  assert.deepEqual(momentKinds([...EVENTS].reverse()), ["product", "growth", "identity", "deal"]);
  assert.deepEqual(momentKinds([]), []);
});

const render = (props) =>
  renderToStaticMarkup(
    createElement(MomentsTimeline, {
      label: "Key moments",
      locale: "en",
      asOf: "2026-12-01",
      moments: EVENTS.map((event, i) => ({ ...event, timingNote: null, body: `Event ${i}` })),
      ...props,
    }),
  );
const buttons = (html) =>
  [...html.matchAll(/<button[^>]*aria-pressed="(true|false)"[^>]*>(?:<svg.*?<\/svg>)?([^<]*)/g)].map(
    ([tag, pressed, name]) => [name, pressed === "true", tag.includes("data-on")],
  );

test("the filter starts on all kinds, and the one picked is the only one in color", () => {
  assert.deepEqual(buttons(render({ onKind() {} })), [
    ["All", true, true],
    ["Product", false, true],
    ["Traffic and ads", false, true],
    ["Ownership and domain", false, true],
    ["Funding and deals", false, true],
  ]);
  const picked = render({ onKind() {}, kind: "growth" });
  assert.deepEqual(
    buttons(picked).filter(([, pressed, on]) => pressed || on),
    [["Traffic and ads", true, true]],
  );
  for (const i of EVENTS.keys()) assert.ok(picked.includes(`Event ${i}`), `event ${i}`);
});

test("an event with nothing to write for its date is marked, as a year alone is in its heading", () => {
  const moments = [
    { date: "2024", timingNote: "Between July and September", kind: "product", body: "A" },
    { date: "2024-08", timingNote: null, kind: "product", body: "B" },
    { date: null, timingNote: "Before the launch", kind: "product", body: "C" },
  ];
  const items = render({ moments }).split('class="rq-timeline-item"').slice(1);
  assert.deepEqual(items.map((item) => /^[^>]*data-undated/.test(item)), [true, false, false]);
});

test("without a choice to make, the kinds are only named", () => {
  assert.deepEqual(buttons(render({})), []);
  assert.match(render({}), /class="rq-timeline-legend"/);
  const same = EVENTS.map(({ date }, i) => ({ date, kind: "product", timingNote: null, body: `${i}` }));
  assert.deepEqual(buttons(render({ onKind() {}, moments: same })), []);
});

const source = (id) => ({
  id,
  kind: "quote",
  quote: `Words of ${id}`,
  quote_lang: "en",
  source_name: null,
  url: `https://source-${id}.example/post`,
  title: `Source ${id}`,
  visibility: "public",
  published_at: null,
  observed_at: "2026-11-20",
  collected: false,
});

const saved = {
  id: "td-1",
  site: "acme-tools.example",
  language: "en",
  created_at: "2026-11-20T08:00:00.000Z",
  coverage: { questionsTotal: 1, questionsAnswered: 1, handsOn: "included", missing: [], expired: [] },
  one_pager: { headline: "Labels for home bakers." },
  key_facts: {},
  scorecard: null,
  chapters: [
    { key: "overview", title: "Overview", sections: [{ heading: "Test", body: "It grew [e3]." }] },
  ],
  timeline: [
    { date: "2024-02-15", kind: "product", event: "Launched the converter.", refs: ["e1"] },
    { date: "2025-07", kind: "growth", event: "Visits passed 40K [e2].", refs: ["e1", "e2"] },
  ],
  figures: [],
  data_blocks: {},
  evidence: ["e1", "e2", "e3"].map(source),
};

test("the sources beside the timeline are those of the events it shows", () => {
  const { report, ledger } = savedTeardownReport(saved, "en");
  const cited = (...kinds) =>
    timelineCitations(
      report,
      ledger.numbers,
      report.timeline.filter(({ kind }) => kinds.includes(kind)),
    ).length;
  assert.equal(cited("product"), 1);
  assert.equal(cited("growth"), 2);
  assert.equal(cited("deal"), 0);
  assert.equal(timelineCitations(report, ledger.numbers).length, cited("product", "growth"));
});

test("a file that is read without scripts shows every event and offers no filter", () => {
  const html = exportTeardownHtml(saved, { language: "en" });
  const body = html.slice(html.indexOf("<body"));
  assert.match(body, /class="rq-timeline-legend"/);
  assert.equal(body.includes("rq-timeline-filter"), false);
  assert.equal(body.includes("data-off"), false);
  assert.ok(body.includes("Launched the converter.") && body.includes("Visits passed 40K"));
});

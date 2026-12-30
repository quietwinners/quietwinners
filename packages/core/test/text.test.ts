// Text cut to a length keeps its characters whole. Half an emoji is stored by no jsonb column, and
// a reply with one is refused by strict JSON readers.
import assert from "node:assert/strict";
import test from "node:test";

import {
  buildOverview,
  buildProjectContextPacket,
  clip,
  coverageOf,
  defaultRegistry,
  foldNotes,
  latestFindings,
  pageHistory,
  pageHistoryAnswer,
  paginateSourcePage,
  readPageVersion,
  resolveDraftFigures,
  shorten,
  storable,
  trimContextPackToBudget,
} from "../dist/index.js";

const LAUGH = "\u{1F923}";
/** A text whose character `at`, counted from 1, is the first half of an emoji. */
const emojiAt = (at) => `${"a".repeat(at - 1)}${LAUGH}${"z".repeat(600)}`;
/** JSON writes half of a character pair as an escape, and a whole emoji as it is. */
const assertWhole = (value) => assert.doesNotMatch(JSON.stringify(value), /\\ud[89a-f]/i);

const reg = defaultRegistry();
const now = new Date("2026-12-23T00:00:00Z");
const finding = (question, patch) => ({
  findingId: "f1",
  question,
  param: null,
  layer: "private",
  level: "deep",
  version: 1,
  status: "supported",
  claimType: "verified",
  value: null,
  statement: "Answered.",
  asOf: "2026-12-20",
  evidence: ["e1"],
  subItems: [],
  extra: null,
  assignmentId: null,
  ...patch,
});

test("a text is cut before an emoji that does not fit, and left alone when it fits", () => {
  for (const at of [1, 2, 9, 10, 11]) {
    const text = emojiAt(at);
    assert.equal(clip(text, 10), at === 10 ? "a".repeat(9) : text.slice(0, 10), `clip, emoji at ${at}`);
    assertWhole(clip(text, 10));
    assertWhole(shorten(text, 10));
    assert.ok(shorten(text, 10).length <= 10 && shorten(text, 10).endsWith("\u2026"));
  }
  assert.equal(shorten(emojiAt(9), 10), `${"a".repeat(8)}\u2026`);
  assert.equal(shorten(LAUGH.repeat(20), 10), `${LAUGH.repeat(4)}\u2026`);
  assert.equal(shorten(LAUGH, 1), "\u2026");
  assert.equal(shorten("two words", 5), "two\u2026");
  for (const text of ["", "short", LAUGH.repeat(5), "x".repeat(10)]) assert.equal(shorten(text, 10), text);
});

test("what an archived page said is cut at whole characters, in the record and in the evidence", () => {
  const page = (title, h1) =>
    readPageVersion(
      `<!doctype html><title>${title}</title><h1>${h1}</h1><p>${"Plan meals for the whole week. ".repeat(12)}</p>`,
      "https://acme.example/",
      "20260101120000",
    );
  const long = page(emojiAt(299), emojiAt(299));
  assert.equal(long.title, `${"a".repeat(298)}\u2026`);
  assertWhole(long);
  const versions = [
    { ...page("Acme", "Plan"), timestamp: "20260101120000" },
    // Evidence quotes at most 70 characters of each
    { ...page(emojiAt(69), emojiAt(69)), timestamp: "20260301120000" },
  ];
  const answer = pageHistoryAnswer(
    "acme.example",
    [
      {
        page: "home",
        url: "https://acme.example/",
        captures: versions.map(({ timestamp }) => ({ timestamp })),
        history: pageHistory(versions),
        unread: 0,
        stopped: false,
      },
    ],
    { observedOn: "2026-12-23" },
  );
  assert.match(answer.evidence[0].text, /to "a{68}\u2026"/);
  assertWhole(answer);
});

test("a sentence shown in the overview or in a figure is cut at whole characters", async () => {
  const row = (statement) =>
    buildOverview(reg, {
      cards: [],
      required: { "pricing.plans": "deep" },
      background: {},
      findings: [finding("pricing.plans", { statement })],
      evidenceOf: (f) => f.evidence,
      recordedAt: () => 0,
      coverage: coverageOf(reg, [], now),
      sources: [],
      notes: foldNotes([]),
      planId: "p1",
      collecting: false,
      only: null,
      since: null,
      now,
    }).answers[0].statement;
  assert.equal(row(emojiAt(319)), `${"a".repeat(318)}\u2026`);
  assert.equal(row("Plans start at $9."), "Plans start at $9.");

  const cited = finding("pricing.plans", { statement: emojiAt(500) });
  const { figures, problems } = await resolveDraftFigures(
    {
      reg,
      findings: new Map([["f1", cited]]),
      latestByQuestion: latestFindings(reg, [cited], now),
      evidence: new Map(),
      numbersOf: (f) => f.evidence,
    },
    [
      {
        id: "sides",
        chapter: "verdict",
        kind: "bull_bear",
        title: "Sides",
        columns: ["For", "Against"],
        rows: [{ label: "Price", cells: [{ ref: "f:f1" }, { text: "None" }] }],
      },
    ],
    [],
    async () => null,
  );
  assert.deepEqual(problems, []);
  assert.equal(figures[0].resolved.cells[0][0].display, "a".repeat(499));
});

test("a project packet and the source page of a playbook are cut at whole characters", () => {
  const project = {
    id: "p1",
    name: "Acme",
    myDomain: null,
    pitch: null,
    matrixColumns: [],
    status: "active",
    baseVersion: 1,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-10T00:00:00.000Z",
    updatedVia: "web",
  };
  const packet = buildProjectContextPacket(
    project,
    [{ projectId: "p1", host: "rival.example", status: "core_rival", reason: emojiAt(60), updatedAt: project.updatedAt }],
    [{ id: "l1", projectId: "p1", logType: "decision_note", host: null, note: emojiAt(140), source: "web", createdAt: project.updatedAt }],
    { maxTokens: 800, playbookStates: [{ playbookId: "pb-tools", status: "working", note: emojiAt(120) }] },
  );
  for (const cut of [59, 119, 139]) assert.match(packet.text, new RegExp(`(?<!a)a{${cut}}(?![a\u{1F923}])`, "u"));
  assertWhole(packet);
  for (const text of [LAUGH.repeat(900), `x${LAUGH.repeat(900)}`]) assertWhole(trimContextPackToBudget(text, 100));

  const source = { ref: "R1", url: "https://docs.example/pricing", title: "Pricing" };
  for (const pad of ["", "x"]) {
    // One paragraph with nothing but emoji, and a quote found in the middle of it
    const text = `${pad}${LAUGH.repeat(9000)}`;
    const digest = paginateSourcePage(
      source,
      { url: source.url, normalizedUrl: source.url, finalUrl: source.url, status: "ok", title: "Pricing", text, detail: null, fetchedAt: now.toISOString() },
      { page: 1, pageSize: 4000, mode: "digest", matchedOffsets: [9001] },
    );
    assert.ok(digest.content.includes(LAUGH));
    assertWhole(digest);
  }
});

test("cleaning a window of a text drops the halves at both of its ends", () => {
  assert.equal(storable(`${LAUGH}middle${LAUGH}`.slice(1, 9)), "middle");
});

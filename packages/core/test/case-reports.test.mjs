// Cases that rest on our own research: the report behind them, and what a playbook may leave out for it.
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  caseReportRequests,
  caseRestsOnReport,
  ownResearchRefs,
  pickCaseReport,
  renderPlaybookMarkdown,
  validatePlaybookContent,
} from "../dist/index.js";

const PAGE = {
  ref: "R1",
  title: "How one puzzle grew",
  author: "Sam Example",
  publisher: "Example Weekly",
  url: "https://weekly.example/puzzle",
  evidence_level: "L4",
  origin: "author_claim",
  published_at: "2026-11-03",
  verified_at: "2026-12-20",
};
const OURS = {
  ref: "R2",
  title: "puzzle.example hands-on test",
  author: "Quiet Winners hands-on test",
  publisher: "Quiet Winners Site Research",
  url: null,
  locator: "Signed-out browser test, evidence e12",
  evidence_level: "L3",
  origin: "observed_external",
  published_at: "2026-12-20",
  verified_at: "2026-12-20",
};
const CASE = {
  subject: "Example Puzzle",
  host: "puzzle.example",
  outcome: "reference",
  takeaway: "Example Puzzle lets a visitor finish the first round without an account.",
  verified_at: "2026-12-20",
  data_sources: ["site_research"],
};
const QUOTE = { ref: "R1", text: "Everyone gets the same round each day." };

const tactic = (over = {}) => ({
  entry_kind: "tactic",
  knowledge_status: "active",
  evidence_level: "L3",
  tags: ["onboarding"],
  conditions: { budget: "zero_budget", cadence: "one_off", team_size: "solo", time_to_results: "short_term" },
  at_a_glance: { best_for: "Products whose first use takes a minute" },
  why_it_works: [],
  proof: [CASE],
  how_to: { steps: [{ title: "Open the first round without an account" }] },
  sources: [],
  conflicts: [],
  related: [],
  history: [{ at: "2026-12-20", action: "NEW", summary: "Saved." }],
  ...over,
});
/** Problems with the evidence of a playbook, by code and place. */
const problems = (content, scope = "private") =>
  validatePlaybookContent(content, { title: "Play first, sign up later", summary: "One line.", scope })
    .issues.filter((issue) => ["MISSING_QUOTES", "NO_SOURCES", "INCOMPLETE_ACTIVE_PLAYBOOK", "REQUIRED_FIELD"].includes(issue.code))
    .map((issue) => `${issue.code} ${issue.path}`);

describe("the report a case rests on", () => {
  it("asks for a report on the site of each case that names our research", () => {
    const proof = [
      CASE,
      { ...CASE, data_sources: ["leaderboard"] },
      { ...CASE, host: undefined },
      { ...CASE, host: "other.example", verified_at: undefined, data_sources: ["official_report", "site_research"] },
      { subject: "No data", outcome: "mixed", takeaway: "Told in a talk." },
    ];
    assert.deepEqual(caseReportRequests({ proof }), [
      { proof: 0, data_source: "site_research", host: "puzzle.example", verified_at: "2026-12-20" },
      { proof: 3, data_source: "site_research", host: "other.example" },
      { proof: 3, data_source: "official_report", host: "other.example" },
    ]);
  });

  it("picks the report written from that research, and stays with it after a later teardown", () => {
    const saved = [
      { id: "third", createdAt: "2027-03-02T08:00:00.000Z" },
      { id: "first", createdAt: "2026-10-05T08:00:00.000Z" },
      { id: "second", createdAt: new Date("2026-12-23T19:16:21.137Z") },
    ];
    const pick = (day) => pickCaseReport(saved, day)?.id ?? null;
    // Checked on the day the report was saved, a day later by the reader's clock, or days before
    assert.deepEqual(["2026-12-23", "2026-12-24", "2026-12-19"].map(pick), ["second", "second", "second"]);
    assert.equal(pick("2026-10-05"), "first");
    assert.equal(pick("2027-03-01"), "third");
    // Checked after every report, or no day given: the newest there is
    assert.deepEqual([pick("2027-08-01"), pick(undefined), pick("")], ["third", "third", "third"]);
    assert.equal(pickCaseReport([], "2026-12-23"), null);
  });

  it("knows the sources written for our own research from everything else without a page", () => {
    const quotes = ["R1", "R2", "R3", "R4"].map((ref) => ({ ref, text: "Everyone gets the same round each day." }));
    const talk = { ...PAGE, ref: "R3", publisher: "Example Conf", url: null, locator: "Minute 12" };
    const ourPage = { ...OURS, ref: "R4", url: "https://quietwinners.com/blog/puzzles" };
    const sources = [PAGE, OURS, talk, ourPage];
    assert.deepEqual([...ownResearchRefs({ proof: [{ ...CASE, quotes }], sources })], ["R2"]);
    // A case that does not say it draws on our research keeps its source: nothing would stand in for it
    assert.deepEqual([...ownResearchRefs({ proof: [{ ...CASE, quotes, data_sources: ["leaderboard"] }], sources })], []);
  });
});

describe("what a case on a report may leave out", () => {
  it("needs no quote and no source in a private playbook", () => {
    assert.equal(caseRestsOnReport(CASE), true);
    assert.deepEqual(problems(tactic()), []);
    assert.deepEqual(problems(tactic({ proof: [{ ...CASE, data_sources: ["official_report"] }] })), []);
    const table = { columns: ["Day", "Players"], rows: [{ cells: ["Mon", "760"] }, { cells: ["Fri", "5,510"] }] };
    assert.deepEqual(problems(tactic({ comparison_table: table })), []);
  });

  it("still needs one when no report stands behind it, and says how to do either", () => {
    const bare = { ...CASE, data_sources: ["leaderboard"] };
    assert.deepEqual(problems(tactic({ proof: [bare] })), [
      "NO_SOURCES content.sources",
      "MISSING_QUOTES content.proof[0].quotes",
      "INCOMPLETE_ACTIVE_PLAYBOOK content.proof",
    ]);
    // One case of two
    assert.deepEqual(problems(tactic({ proof: [{ ...CASE, quotes: [QUOTE] }, bare], sources: [PAGE] })), ["MISSING_QUOTES content.proof[1].quotes"]);
    const { issues } = validatePlaybookContent(tactic({ proof: [bare] }), { title: "T", summary: "S", scope: "private" });
    assert.match(issues.find((issue) => issue.code === "MISSING_QUOTES").message, /verbatim quote in quotes, or site_research or official_report in data_sources/);
  });

  it("asks readers of an official playbook to take no one's own research on trust", () => {
    assert.equal(caseRestsOnReport(CASE, "public"), false);
    const official = { ...CASE, data_sources: ["official_report"] };
    const quoted = { ...CASE, quotes: [QUOTE] };
    assert.deepEqual(problems(tactic({ proof: [quoted, CASE], sources: [PAGE] }), "public"), ["MISSING_QUOTES content.proof[1].quotes"]);
    assert.deepEqual(problems(tactic({ proof: [quoted, official], sources: [PAGE] }), "public"), []);
    // A report alone does not make an official playbook
    assert.deepEqual(problems(tactic({ proof: [official], sources: [PAGE] }), "public"), [
      "INCOMPLETE_ACTIVE_PLAYBOOK content.proof",
      "MISSING_QUOTES content.sources[0]",
    ]);
  });

  it("lets a corrected belief rest on a report too", () => {
    const claim = (over) =>
      tactic({
        entry_kind: "claim_check",
        conditions: undefined,
        how_to: { steps: [] },
        claim_verdict: { statement: "Visitors must sign up first", verdict: "contradicted", reasoning: "Example Puzzle opens the first round to all." },
        ...over,
      });
    assert.deepEqual(problems(claim({})), []);
    assert.deepEqual(problems(claim({ evidence_level: "L4" })), ["INCOMPLETE_ACTIVE_PLAYBOOK content.sources"]);
    assert.deepEqual(problems(claim({ proof: [{ ...CASE, data_sources: undefined, quotes: [QUOTE] }], sources: [PAGE] })), [
      "INCOMPLETE_ACTIVE_PLAYBOOK content.sources",
    ]);
  });
});

describe("the text version", () => {
  it("does not print what kind of source each one is", () => {
    for (const origin of ["official_doc", "controlled_test", "first_party_internal", "observed_external", "author_claim", "synthesis"]) {
      const text = renderPlaybookMarkdown("T", "S", tactic({ proof: [{ ...CASE, quotes: [QUOTE] }], sources: [{ ...PAGE, origin }] }));
      assert.match(text, /- \*\*\[R1\]\*\* How one puzzle grew - Sam Example \(Example Weekly, L4, published 2026-11-03, verified 2026-12-20\) \| https:/);
      assert.ok(!text.includes(origin), origin);
    }
  });
});

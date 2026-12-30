// Changing a stored draft: parts by key or id, sentences by their exact words, and nothing at all when
// a change does not fit.
import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { applyDraftChanges, saveCallOf, saveCallProblems } from "../dist/index.js";

const draft = () => ({
  plan_id: "p1",
  idempotency_key: "labels-v1",
  language: "en",
  one_pager: {
    headline: "Labels for bakeries.",
    intro: "It prints labels for home bakers [e1].",
    how_it_grew: "Search brings 40% of visits [e4].",
    what_it_earns: "Unknown [e9].",
    build_your_own: "Three weeks [e10]. It hangs on search [e5].",
  },
  cover_lines: { growth_engine: "Search pages", funding: "None found" },
  score_basis: { demand: "Repeat use [e2]." },
  timeline: [{ date: "2026-01", kind: "product", event: "First version [e1].", refs: ["e1"] }],
  chapters: [
    { key: "overview", title: "Overview", sections: [{ heading: "What it is", body: "A label maker [e1].\n\n[fig:plans]" }] },
    { key: "growth", title: "Growth", sections: [{ heading: "Search", body: "Search brings visits [e4]. Search is steady [e4].", takeaway: "Search first." }] },
  ],
  figures: [
    { id: "plans", chapter: "overview", kind: "table", title: "Plans", columns: ["Plan", "Price"], rows: [{ label: "Pro", cells: [{ ref: "f:plans" }, { text: "per month" }] }] },
    { id: "visits", chapter: "growth", kind: "data_block", block: "traffic-block", title: "Visits" },
  ],
});

const changed = (changes) => {
  const out = applyDraftChanges(draft(), changes);
  assert.deepEqual([out.problems, out.changed], [[], true]);
  return out.draft;
};
const problems = (changes) => {
  const out = applyDraftChanges(draft(), changes);
  assert.deepEqual([out.draft, out.changed], [draft(), false]);
  return out.problems;
};

describe("changes to a stored draft", () => {
  test("replaces a chapter by key and a figure by id, in place, and adds new ones at the end", () => {
    const growth = { key: "growth", title: "How it grew", sections: [{ heading: "Ads", body: "None [e5]." }] };
    const entry = { key: "entry", title: "Entry", sections: [{ heading: "Rivals", body: "Two [e6]." }] };
    const visits = { id: "visits", chapter: "growth", kind: "data_block", block: "traffic-block", title: "Monthly visits" };
    const out = changed({ chapters: [growth, entry], figures: [visits] });
    assert.deepEqual(out.chapters.map((c) => c.title), ["Overview", "How it grew", "Entry"]);
    assert.deepEqual(out.figures.map((f) => f.title), ["Plans", "Monthly visits"]);
    assert.deepEqual(out.one_pager, draft().one_pager);
  });

  test("adds cover lines and score reasons one by one, and replaces the other parts whole", () => {
    const out = changed({ cover_lines: { funding: "Self-funded" }, score_basis: { growth: "Steady [e4]." }, timeline: [] });
    assert.deepEqual(out.cover_lines, { growth_engine: "Search pages", funding: "Self-funded" });
    assert.deepEqual(out.score_basis, { demand: "Repeat use [e2].", growth: "Steady [e4]." });
    assert.deepEqual(out.timeline, []);
  });

  test("builds a report up from its figures", () => {
    const figuresOnly = { plan_id: "p1", idempotency_key: "k", figures: draft().figures };
    const out = applyDraftChanges(figuresOnly, { one_pager: draft().one_pager, chapters: draft().chapters });
    assert.equal(out.changed, true);
    assert.equal(out.draft.figures.length, 2);
    assert.equal(out.draft.chapters.length, 2);
  });

  test("edits what a build plan leaves for later, like any other words in a figure", () => {
    const plan = { id: "plan", chapter: "build", kind: "build_plan", title: "First version", rows: [], not_in_first: ["Team accounts", "Public API"] };
    const out = changed({ figures: [plan], edits: [{ find: "Team accounts", replace: "Shared folders" }] });
    assert.deepEqual(out.figures.at(-1).not_in_first, ["Shared folders", "Public API"]);
  });

  test("edits a passage wherever readers see it, and only there", () => {
    const out = changed({
      edits: [
        { find: "40% of visits", replace: "34% of visits" },
        { find: "Search is steady [e4].", replace: "" },
        { find: "per month", replace: "a month" },
        { find: "First version", replace: "First paid version" },
        { find: "Repeat use", replace: "Repeated use" },
      ],
    });
    assert.equal(out.one_pager.how_it_grew, "Search brings 34% of visits [e4].");
    assert.equal(out.chapters[1].sections[0].body, "Search brings visits [e4]. ");
    assert.equal(out.figures[0].rows[0].cells[1].text, "a month");
    assert.equal(out.timeline[0].event, "First paid version [e1].");
    assert.equal(out.score_basis.demand, "Repeated use [e2].");
    // Ids and references are not text.
    assert.match(problems({ edits: [{ find: "traffic-block", replace: "x" }] })[0].problem, /not in the draft/);
    assert.match(problems({ edits: [{ find: "f:plans", replace: "f:x" }] })[0].problem, /not in the draft/);
  });

  test("an edit sees the changes before it, in the same call too", () => {
    const growth = { key: "growth", title: "Growth", sections: [{ heading: "Ads", body: "No ads run [e5]." }] };
    const out = changed({ chapters: [growth], edits: [{ find: "No ads run", replace: "Two ads ran" }, { find: "Two ads", replace: "Three ads" }] });
    assert.equal(out.chapters[1].sections[0].body, "Three ads ran [e5].");
  });

  test("words that are not there, or there twice, are skipped, and the other changes are made", () => {
    const lost = [{ find: "no such words", replace: "x" }, { find: "Search brings", replace: "x" }];
    const [missing, twice] = problems({ edits: lost });
    assert.deepEqual([missing.path, twice.path], ["edits[0].find", "edits[1].find"]);
    assert.match(twice.problem, /occurs 2 times/);
    const some = applyDraftChanges(draft(), { cover_lines: { funding: "Self-funded" }, edits: [...lost, { find: "per month", replace: "a month" }], remove_figures: ["ads"] });
    assert.deepEqual([some.changed, some.problems.map(({ path }) => path)], [true, ["remove_figures[0]", "edits[0].find", "edits[1].find"]]);
    assert.deepEqual([some.draft.cover_lines.funding, some.draft.figures[0].rows[0].cells[1].text], ["Self-funded", "a month"]);
    const base = draft();
    applyDraftChanges(base, { edits: [{ find: "Plans", replace: "Prices" }] });
    assert.deepEqual(base, draft(), "the stored draft is never changed in place");
  });

  test("special characters in a replacement are taken as they are", () => {
    assert.equal(changed({ edits: [{ find: "Unknown", replace: "$& and $1 a month" }] }).one_pager.what_it_earns, "$& and $1 a month [e9].");
  });

  test("removes a figure, and says when there is none by that id", () => {
    assert.deepEqual(changed({ remove_figures: ["visits"] }).figures.map((f) => f.id), ["plans"]);
    assert.match(problems({ remove_figures: ["ads"] })[0].problem, /no figure "ads"/);
  });
});

describe("what a call asks for", () => {
  const ids = { plan_id: "p", idempotency_key: "k" };
  test("a draft is checked, changes are checked, and only a draft_id alone saves", () => {
    assert.equal(saveCallOf({ ...ids, figures: [] }), "check");
    assert.equal(saveCallOf({ ...ids, draft_id: "d", chapters: [] }), "change");
    assert.equal(saveCallOf({ ...ids, draft_id: "d", edits: [] }), "change");
    assert.equal(saveCallOf({ ...ids, draft_id: "d", remove_figures: ["a"] }), "change");
    assert.equal(saveCallOf({ ...ids, draft_id: "d" }), "save");
  });

  test("changes need a draft, and an empty call is told what it can send", () => {
    assert.deepEqual(saveCallProblems({ ...ids, draft_id: "d" }), []);
    assert.deepEqual(saveCallProblems({ ...ids, edits: [], figures: [] }).map((p) => p.path), ["edits"]);
    assert.match(saveCallProblems(ids)[0].problem, /send a draft to check it/);
  });
});

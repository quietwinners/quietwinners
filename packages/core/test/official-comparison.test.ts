// What the server fills in on a source, how a private copy is set beside the official playbook it builds on,
// and the one reminder a new project gets.
import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  compareWithOfficial,
  completeProjectProfileSteps,
  officialComparisonNotices,
  validatePlaybookContent,
} from "../dist/browser.js";

const source = (ref, over = {}) => ({
  ref,
  title: `Post ${ref}`,
  author: "Ann Author",
  publisher: "Example Blog",
  url: `https://www.blog.example/${ref}`,
  origin: "author_claim",
  published_at: "2021-05-01",
  verified_at: "2026-12-01",
  ...over,
});
const step = (n, over = {}) => ({ id: `s${n}`, title: `Do thing ${n}`, ...over });
const entry = (over = {}) => ({
  entry_kind: "tactic",
  knowledge_status: "has_cases",
  tags: ["paywall"],
  basis: "Example Ski tried it in 2021.",
  at_a_glance: { best_for: "Subscription apps" },
  why_it_works: [],
  proof: [
    {
      subject: "Example Ski",
      product: "ski tracking app",
      outcome: "positive",
      takeaway: "It moved its paywall.",
      quotes: [{ ref: "R1", text: "We moved the paywall." }],
    },
  ],
  how_to: { steps: [step(1), step(2, { caution: "Stores ask for the full price." }), step(3), step(4), step(5)] },
  sources: [source("R1")],
  related: [],
  history: [{ at: "2026-12-01", action: "NEW", summary: "Created." }],
  ...over,
});
const check = (content, scope = "private") => validatePlaybookContent(content, { scope, todayIso: "2026-12-31T23:00:00Z" });
const errors = (result) => result.issues.filter((i) => i.severity === "error").map((i) => `${i.code} ${i.path}`);

describe("a source without its publisher or the day it was read", () => {
  const { publisher: _p, verified_at: _v, ...bare } = source("R1");

  test("is saved with the domain and today, and the reply says so", () => {
    const result = check(entry({ sources: [bare] }));
    assert.deepEqual(errors(result), []);
    assert.equal(result.content.sources[0].publisher, "blog.example");
    assert.equal(result.content.sources[0].verified_at, "2026-12-31");
    assert.deepEqual(result.normalizations.filter((n) => n.field.startsWith("content.sources")), [
      { field: "content.sources[0].publisher", from: "", to: "blog.example" },
      { field: "content.sources[0].verified_at", from: "", to: "2026-12-31" },
    ]);
  });

  test("keeps what was given, and a wrong date is still refused", () => {
    const kept = check(entry());
    assert.equal(kept.content.sources[0].publisher, "Example Blog");
    assert.equal(kept.content.sources[0].verified_at, "2026-12-01");
    assert.deepEqual(kept.normalizations, []);
    assert.deepEqual(errors(check(entry({ sources: [source("R1", { verified_at: "yesterday" })] }))), [
      "INVALID_DATE content.sources[0].verified_at",
    ]);
  });

  test("without an address there is no domain to name, and a public playbook has to say both", () => {
    const offline = { ...bare, url: null, locator: "Printed handbook, page 4" };
    assert.deepEqual(errors(check(entry({ sources: [offline] }))), ["REQUIRED_FIELD content.sources[0].publisher"]);
    assert.deepEqual(
      errors(check(entry({ sources: [bare] }), "public")).filter((e) => e.includes("content.sources[0]")),
      ["REQUIRED_FIELD content.sources[0].publisher", "INVALID_DATE content.sources[0].verified_at"],
    );
  });
});

describe("a private copy beside its official playbook", () => {
  const official = entry();

  test("a copy cut down to three steps is thinner and adds nothing", () => {
    const copy = entry({ how_to: { steps: [step(1), step(2), step(3)] } });
    assert.deepEqual(compareWithOfficial(official, copy), {
      official: { steps: 5, cautions: 1, examples: 0, cases: 1 },
      copy: { steps: 3, cautions: 0, examples: 0, cases: 1 },
      new_sources: 0,
    });
    assert.deepEqual(officialComparisonNotices(official, copy), ["COPY_THINNER_THAN_OFFICIAL", "COPY_ADDS_NOTHING"]);
  });

  test("a translation, or the same page under another spelling of its address, adds nothing", () => {
    const copy = entry({
      how_to: { steps: official.how_to.steps.map((s) => ({ ...s, title: `Paso ${s.id}` })) },
      sources: [source("R1", { url: "http://blog.example/R1/?utm_source=x" })],
    });
    assert.deepEqual(officialComparisonNotices(official, copy), ["COPY_ADDS_NOTHING"]);
  });

  test("a new page, case, step, caution, example or section is an addition", () => {
    const steps = official.how_to.steps;
    const additions = {
      page: { sources: [source("R1"), source("R2")] },
      case: { proof: [...official.proof, { ...official.proof[0], subject: "Example Golf" }] },
      step: { how_to: { steps: [...steps, step(6)] } },
      caution: { how_to: { steps: steps.map((s, i) => (i === 0 ? { ...s, caution: "Ask first." } : s)) } },
      example: { how_to: { steps: steps.map((s, i) => (i === 0 ? { ...s, examples: [{ snippet: "Hi" }] } : s)) } },
      section: { objections: [{ by: "Ben Cole", says: "It does not.", quotes: [] }] },
    };
    for (const [what, over] of Object.entries(additions))
      assert.deepEqual(officialComparisonNotices(official, entry(over)), [], what);
    assert.deepEqual(officialComparisonNotices(official, entry(), { hasOwnRuns: true }), []);
  });

  test("a copy that adds a page but loses a step is still thinner", () => {
    const copy = entry({ how_to: { steps: official.how_to.steps.slice(0, 4) }, sources: [source("R1"), source("R2")] });
    assert.deepEqual(officialComparisonNotices(official, copy), ["COPY_THINNER_THAN_OFFICIAL"]);
  });
});

describe("a new project", () => {
  const project = (over = {}) => ({ id: "p1", baseVersion: 1, myDomain: "example.com", pitch: "Labels for bakeries.", ...over });

  test("is reminded once when its site address or pitch is missing, never when both are there", () => {
    assert.deepEqual(completeProjectProfileSteps(project()), []);
    for (const over of [{ myDomain: null }, { pitch: null }, { myDomain: null, pitch: null }, { pitch: " " }]) {
      const steps = completeProjectProfileSteps(project(over));
      assert.deepEqual(steps.map((s) => [s.hint, s.tool, s.args]), [
        ["COMPLETE_PROJECT_PROFILE", "save_my_project", { project_id: "p1", base_version: 1 }],
      ]);
      assert.match(steps[0].message, /only an idea or not online yet, leave it/);
    }
  });
});

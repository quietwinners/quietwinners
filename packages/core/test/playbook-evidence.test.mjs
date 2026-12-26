// Where a playbook's evidence comes from: the facts a program reads (packages/core/src/playbook/evidence.ts), the
// sentence its author writes, and what product a case is about and which option of a choice it went with.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";

import {
  applyPlaybookEvolutionPatch,
  extractPlaybookContentMeta,
  parsePlaybookYaml,
  playbookEvidence,
  projectPlaybookContentFields,
  renderPlaybookMarkdown,
  serializePlaybookYaml,
  storedCaseArgs,
  validatePlaybookContent,
  validateToolArguments,
} from "../dist/browser.js";

const source = (ref, over = {}) => ({
  ref,
  title: `Post ${ref}`,
  author: "Ann Author",
  publisher: "Example Blog",
  url: `https://blog.example/${ref}`,
  origin: "author_claim",
  published_at: "2021-05-01",
  verified_at: "2026-12-01",
  ...over,
});
const quote = (ref) => [{ ref, text: "Trial starts went up." }];
const aCase = (subject, over = {}) => ({
  subject,
  outcome: "positive",
  metric: "Trial starts +30%",
  takeaway: `${subject} changed its paywall.`,
  quotes: quote("R1"),
  ...over,
});
const ANALYSIS = {
  mechanism: "People pay once they expect the app to do what they came for.",
  assumptions: ["New users have a job for it already.", "The first use shows what it is worth.", "The price is in reach of someone who just arrived."],
};
const entry = (over = {}) => ({
  entry_kind: "tactic",
  knowledge_status: "proven",
  tags: ["paywall"],
  at_a_glance: { best_for: "Subscription apps" },
  why_it_works: [],
  // A claim check changes a belief and has no move to analyze
  ...(over.entry_kind === "claim_check" ? {} : { analysis: ANALYSIS }),
  proof: [aCase("Example Ski")],
  how_to: { steps: [{ id: "s1", title: "Show the paywall" }] },
  sources: [source("R1")],
  conflicts: [],
  related: [],
  history: [{ at: "2026-12-01", action: "NEW", summary: "Created." }],
  ...over,
});
const choice = (over = {}) =>
  entry({
    options: [
      { id: "before", label: "Ask before the first win" },
      { id: "after", label: "Ask after it" },
    ],
    proof: [
      aCase("Example Ski", { product: "ski tracking app", option: "before" }),
      aCase("Example Puzzle", { product: "daily word game", option: "after", quotes: quote("R2") }),
    ],
    sources: [source("R1", { origin: "controlled_test" }), source("R2", { published_at: "2019-02-10" })],
    ...over,
  });
const errors = (content, scope = "private") =>
  validatePlaybookContent(content, { title: "When to ask for payment", summary: "Two places to ask.", scope })
    .issues.filter((issue) => issue.severity === "error")
    .map((issue) => `${issue.code} ${issue.path}`);

describe("the facts behind a playbook's evidence", () => {
  const names = (facts) => (facts.cases ?? []).map((item) => item.subject);

  test("a proven one says who, on what product, how it was measured, and when", () => {
    const facts = playbookEvidence(
      entry({
        proof: [aCase("Example Ski", { product: "ski tracking app, subscription" })],
        sources: [source("R1", { origin: "controlled_test" })],
      }),
    );
    assert.deepEqual(facts, {
      level: "proven",
      cases: [
        {
          subject: "Example Ski",
          product: "ski tracking app, subscription",
          outcome: "positive",
          origin: "controlled_test",
          year: 2021,
          has_figure: true,
        },
      ],
      case_count: 1,
    });
  });

  test("a case that quotes several kinds of source goes by the one that measured it best", () => {
    // An author and a live page: it rests on what the author said
    const both = entry({
      proof: [aCase("Example Ski", { quotes: [...quote("R2"), ...quote("R1")] })],
      sources: [source("R1"), source("R2", { origin: "observed_external", published_at: "2024-01-01" })],
    });
    const [{ origin, year }] = playbookEvidence(both).cases;
    assert.deepEqual([origin, year], ["author_claim", 2021]);
  });

  test("dates a case by when it happened, then by its source", () => {
    const year = (over, sourceOver) =>
      playbookEvidence(entry({ proof: [aCase("Example Ski", over)], sources: [source("R1", sourceOver)] })).cases[0].year;
    assert.equal(year({ when: "2018-07" }), 2018);
    assert.equal(year({ when: "from late 2018 to March 2019" }), 2019);
    assert.equal(year({ when: "last spring" }), 2021);
    assert.equal(year({}, { published_at: null, date_note: "No date on the page." }), undefined);
    // The day we checked a case is not when it happened
    const [own] = playbookEvidence(entry({ proof: [aCase("Example Ski", { quotes: undefined, data_sources: ["site_research"], verified_at: "2026-11-02" })] })).cases;
    assert.deepEqual([own.origin, "year" in own], ["observed_external", false]);
  });

  test("lists the cases with a number of their own first, and counts how they differ", () => {
    const facts = playbookEvidence(
      entry({
        proof: [
          aCase("Example Photo", { outcome: "reference", metric: undefined }),
          aCase("Example Notes", { metric: undefined }),
          aCase("Example Ski"),
          aCase("Example Calc"),
          aCase("Example Shop", { outcome: "cautionary", metric: "Trial starts -5%" }),
          aCase("Example Mail"),
        ],
      }),
    );
    assert.equal(facts.case_count, 6);
    assert.deepEqual(facts.outcomes, { positive: 4, cautionary: 1, reference: 1 });
    // The first few, with one for every way it went
    assert.deepEqual(facts.cases.map((item) => [item.subject, item.has_figure]), [["Example Ski", true], ["Example Shop", true], ["Example Photo", undefined]]);
    // All ending the same way: nothing to count
    assert.equal(playbookEvidence(entry({ proof: [aCase("A"), aCase("B")] })).outcomes, undefined);
    // Without a number of its own on any case, the ones that report a result come first
    const unnumbered = entry({ proof: [aCase("Example Photo", { outcome: "reference", metric: undefined }), aCase("Example Notes", { metric: undefined })] });
    assert.deepEqual(names(playbookEvidence(unnumbered)), ["Example Notes", "Example Photo"]);
    // Only a proven one says which cases have a number: elsewhere a number may be the whole site's
    assert.equal("has_figure" in playbookEvidence(entry({ knowledge_status: "has_cases" })).cases[0], false);
  });

  test("takes two tests on one product that agree as one case, and keeps two that do not", () => {
    const two = (first, second) => playbookEvidence(entry({ proof: [aCase(...first), aCase(...second)] }));
    // One of them names the site, the other does not
    assert.equal(two(["Example Ski", { host: "ski.example" }], ["example ski", {}]).case_count, 1);
    assert.deepEqual(two(["Example Ski", {}], ["Example Ski", { outcome: "cautionary" }]).outcomes, { positive: 1, cautionary: 1 });
    // Two products of one company share its site
    assert.equal(two(["Example Ads", { host: "example.com" }], ["Example Play", { host: "example.com" }]).case_count, 2);
    // Of two that agree, the one with a number is the one listed
    assert.equal(two(["Example Ski", { metric: undefined }], ["Example Ski", {}]).cases[0].has_figure, true);
  });

  test("a case in a file written by hand goes by its site when it names nobody, and is skipped when it has neither", () => {
    const practice = (proof) => playbookEvidence(entry({ knowledge_status: "has_cases", proof }));
    const nameless = (over) => aCase(undefined, { takeaway: "It changed its paywall.", metric: undefined, ...over });
    assert.deepEqual(names(practice([nameless({ host: "www.ski.example", product: "ski app" })])), ["ski.example"]);
    assert.deepEqual(practice([nameless({ product: "ski app" })]), { level: "has_cases" });
    // Nor is what nobody can name told as the owner's own runs
    assert.deepEqual(playbookEvidence(entry({ proof: [nameless({ metric: "Trial starts +30%" })] })), { level: "proven" });
  });

  test("an idea says who put it forward, each voice once, and who disagrees", () => {
    const facts = playbookEvidence(
      entry({
        knowledge_status: "idea",
        conflicts: [{ side_a: "It helps.", side_b: "It does not.", side_a_quotes: quote("R1"), side_b_quotes: quote("R5"), open_question: "For whom?" }],
        sources: [
          source("R1", { author: "Ann", publisher: "Ann's Letter" }),
          source("R2", { author: "Ben", publisher: "Founder Review" }),
          // Another writer of the same publication, the same author elsewhere, and a rule cited for a caution
          source("R3", { author: "Cat", publisher: "Founder Review" }),
          source("R4", { author: "Ann", publisher: "Podcast Hour" }),
          source("R5", { author: "Carl", publisher: "Carl's Blog" }),
          source("R6", { author: "Example Store", publisher: "Example Store", origin: "official_doc" }),
        ],
      }),
    );
    assert.deepEqual(facts, {
      level: "idea",
      proposed_by: [
        { author: "Ann", publisher: "Ann's Letter" },
        { author: "Ben", publisher: "Founder Review" },
      ],
      proposed_count: 2,
      opposed_by: [{ author: "Carl", publisher: "Carl's Blog" }],
      opposed_count: 1,
    });
  });

  const publishers = (facts) => [facts.proposed_by, facts.opposed_by].map((voices) => (voices ?? []).map((voice) => voice.publisher));

  test("whoever tells of a case that went wrong is not against the idea", () => {
    // Often the very author who puts it forward: look at this page, it asks people things they cannot know
    for (const entry_kind of ["tactic", "claim_check"]) {
      const facts = playbookEvidence(
        entry({
          entry_kind,
          knowledge_status: "idea",
          proof: [aCase("Example Browser", { outcome: "cautionary", metric: undefined })],
          sources: [source("R1", { author: "Dan", publisher: "Dan's Teardowns" })],
        }),
      );
      assert.deepEqual(publishers(facts), [["Dan's Teardowns"], []], entry_kind);
    }
  });

  test("whoever argues against an idea is not said to put it forward, also when they tell of a case", () => {
    const facts = (over = {}, sources = []) =>
      playbookEvidence(
        entry({
          knowledge_status: "idea",
          proof: [aCase("Example Browser", { outcome: "cautionary", metric: undefined, quotes: quote("R2") })],
          conflicts: [{ side_a: "It helps.", side_b: "It does not.", side_a_quotes: quote("R1"), side_b_quotes: quote("R2"), open_question: "For whom?" }],
          sources: [source("R1", { author: "Ann", publisher: "Ann's Letter" }), source("R2", { author: "Ben", publisher: "Ben's Notes" }), ...sources],
          ...over,
        }),
      );
    const annAgainstBen = [["Ann's Letter"], ["Ben's Notes"]];
    assert.deepEqual(publishers(facts()), annAgainstBen);
    assert.deepEqual([facts().proposed_count, facts().opposed_count], [1, 1]);
    // The same writer telling of the case in another post
    const elsewhere = facts({ proof: [aCase("Example Browser", { outcome: "cautionary", quotes: quote("R3") })] }, [source("R3", { author: "Ben", publisher: "Podcast Hour" })]);
    assert.deepEqual(publishers(elsewhere), annAgainstBen);
    // An opponent who is also quoted on how it would work, and one who wrote for it before
    const explains = facts({ proof: [], why_it_works: ["It helps."], why_it_works_quotes: quote("R2") });
    assert.deepEqual(publishers(explains), annAgainstBen);
    const sides = [{ side_a: "It helps.", side_b: "It does not.", side_a_quotes: [...quote("R1"), ...quote("R3")], side_b_quotes: quote("R2"), open_question: "For whom?" }];
    const turned = facts({ proof: [], conflicts: sides }, [source("R3", { author: "Ben", publisher: "Podcast Hour" })]);
    assert.deepEqual(publishers(turned), annAgainstBen);
    // With nobody else to speak for it, both are told
    const alone = facts({ proof: [], conflicts: [{ ...sides[0], side_a_quotes: quote("R3") }], sources: [source("R2", { author: "Ben", publisher: "Ben's Notes" }), source("R3", { author: "Ben", publisher: "Podcast Hour" })] });
    assert.deepEqual(publishers(alone), [["Podcast Hour"], ["Ben's Notes"]]);
    // Quoted on both sides, a writer weighs it up and is not against it
    const weighs = facts({ proof: [], conflicts: [{ ...sides[0], side_a_quotes: quote("R1"), side_b_quotes: [...quote("R1"), ...quote("R2")] }] });
    assert.deepEqual(publishers(weighs), annAgainstBen);
    // Who puts it forward and names a drawback too is still the one who puts it forward
    const both = facts({
      proof: [],
      why_it_works: ["It helps."],
      why_it_works_quotes: quote("R1"),
      conflicts: [{ side_a: "It helps.", side_b: "It costs time.", side_b_quotes: quote("R1"), open_question: "How much?" }],
      sources: [source("R1", { author: "Ann", publisher: "Ann's Letter" })],
    });
    assert.deepEqual(publishers(both), [["Ann's Letter"], []]);
  });

  test("an idea counts people on one network apart, and never lists more than three", () => {
    const post = (n) => source(`R${n}`, { author: `@maker${n}`, publisher: "X", url: `https://x.com/maker${n}/status/${n}` });
    const facts = playbookEvidence(entry({ knowledge_status: "idea", proof: [], sources: [1, 2, 3, 4, 5].map(post) }));
    assert.equal(facts.proposed_count, 5);
    assert.deepEqual(facts.proposed_by.map((voice) => voice.author), ["@maker1", "@maker2", "@maker3"]);
  });

  test("says what is the owner's own, and nothing when nobody is named", () => {
    const idea = (over) => playbookEvidence(entry({ knowledge_status: "idea", proof: [], sources: [], ...over }));
    assert.deepEqual(idea({ notes: "Try a streak counter." }), { level: "idea", from_owner: true });
    assert.deepEqual(idea({ why_it_works: ["Streaks bring people back."] }), { level: "idea" });
    assert.deepEqual(idea({ sources: [source("R1", { origin: "synthesis", url: null })] }), { level: "idea" });
    assert.deepEqual(playbookEvidence(entry({ proof: [], sources: [] })), { level: "proven", from_owner: true });
  });

  test("lists a case for every option of a choice, whether or not it has a number", () => {
    const facts = playbookEvidence(choice());
    assert.deepEqual(facts.cases.map((item) => item.option), ["Ask before the first win", "Ask after it"]);
    const uneven = choice();
    delete uneven.proof[1].metric;
    const both = playbookEvidence(uneven);
    assert.deepEqual(both.cases.map((item) => [item.option, item.has_figure]), [["Ask before the first win", true], ["Ask after it", undefined]]);
    const many = choice({
      proof: [
        ...["A", "B", "C", "D"].map((name) => aCase(name, { option: "before" })),
        aCase("Example Puzzle", { option: "after" }),
        aCase("Example Mail", { outcome: "mixed" }),
      ],
    });
    assert.deepEqual(names(playbookEvidence(many)), ["A", "Example Puzzle", "Example Mail"]);
    assert.equal(playbookEvidence(many).case_count, 6);
  });

  test("an entry that rests on a table alone names who published it", () => {
    const table = { columns: ["Page", "Sign-ups"], rows: [{ cells: ["A", "94"] }, { cells: ["B", "96"] }], quotes: quote("R1") };
    const facts = playbookEvidence(entry({ entry_kind: "claim_check", proof: [], comparison_table: table }));
    assert.deepEqual(facts.cases, [{ subject: "Ann Author (Example Blog)", origin: "author_claim", year: 2021 }]);
  });

  test("a replaced entry gets the level its cases show", () => {
    const knowledge_status = "superseded";
    const level = (proof) => playbookEvidence(entry({ knowledge_status, proof })).level;
    assert.equal(level([aCase("A")]), "proven");
    assert.equal(level([aCase("A", { outcome: "reference" })]), "has_cases");
    assert.equal(level([]), "idea");
    const table = { columns: ["Page", "Sign-ups"], rows: [{ cells: ["A", "94"] }, { cells: ["B", "96"] }], quotes: quote("R1") };
    assert.equal(playbookEvidence(entry({ knowledge_status, proof: [], comparison_table: table })).level, "has_cases");
  });

  test("a disagreement on record leaves an entry with cases at its level", () => {
    const conflicts = [{ side_a: "It worked.", side_b: "It did not.", side_a_quotes: quote("R1"), side_b_quotes: quote("R1"), open_question: "Where?" }];
    for (const knowledge_status of ["has_cases", "proven"]) {
      assert.deepEqual(playbookEvidence(entry({ knowledge_status, conflicts })), playbookEvidence(entry({ knowledge_status })));
    }
  });

  test("reads entries stored before a field existed, and is part of an entry's metadata", () => {
    for (const knowledge_status of ["idea", "has_cases", "proven", "superseded"]) {
      assert.doesNotThrow(() => playbookEvidence({ entry_kind: "tactic", knowledge_status }));
    }
    assert.deepEqual(extractPlaybookContentMeta(choice()).evidence, playbookEvidence(choice()));
  });
});

describe("the sentence on where the evidence comes from", () => {
  const BASIS = "Example Ski, a ski tracking app, ran a controlled test in 2021.";
  const check = (content, over = {}) => validatePlaybookContent(content, { title: "When to ask for payment", summary: "Two places to ask.", scope: "private", ...over });
  const reminders = (res) => res.quality_report.warnings.map((issue) => issue.code).filter((code) => code.includes("BASIS"));

  test("is kept as one line, in files and in Markdown", () => {
    const res = check(entry({ basis: `  ${BASIS.replace(" ran", "\n  ran")} ` }));
    assert.equal(res.ok, true, JSON.stringify(res.issues));
    assert.equal(res.content.basis, BASIS);
    assert.deepEqual(reminders(res), []);
    const yaml = serializePlaybookYaml({ title: "When to ask", summary: "Two places.", content: res.content });
    assert.equal(parsePlaybookYaml(yaml).content.basis, BASIS);
    assert.match(renderPlaybookMarkdown("When to ask", "Two places.", res.content), /- \*\*Best for:\*\* Subscription apps\n- \*\*Evidence:\*\* Example Ski, a ski tracking app/);
    const claim = entry({ entry_kind: "claim_check", basis: "The store's own rules say so.", at_a_glance: undefined, how_to: { steps: [] }, claim_verdict: { statement: "Ask early.", verdict: "contradicted", reasoning: "It depends." } });
    assert.match(renderPlaybookMarkdown("Ask early", "It depends.", claim), /- \*\*Evidence:\*\* The store's own rules say so\./);
    assert.equal(extractPlaybookContentMeta(res.content).basis, BASIS);
    assert.equal(extractPlaybookContentMeta(entry()).basis, null);
  });

  test("stays with a trimmed read", () => {
    assert.equal(projectPlaybookContentFields(entry({ basis: BASIS }), ["proof"]).basis, BASIS);
    assert.equal("basis" in projectPlaybookContentFields(entry(), ["proof"]), false);
  });

  test("is checked for its form only: text, and one sentence long", () => {
    assert.deepEqual(errors(entry({ basis: "x".repeat(300) })), []);
    assert.deepEqual(errors(entry({ basis: "\u{1F3BF}".repeat(300) })), []);
    assert.deepEqual(errors(entry({ basis: "x".repeat(301) })), ["TOO_LONG content.basis"]);
    assert.deepEqual(errors(entry({ basis: 7 })), ["INVALID_TYPE content.basis"]);
    // Readers see it as it stands, so a source goes by its name
    assert.deepEqual(errors(entry({ basis: "Example Ski ran a test [R1]." })), ["DEPRECATED_INLINE_TAG content.basis"]);
  });

  test("is asked for, not demanded, on a private entry that has someone to name", () => {
    const res = check(entry());
    assert.deepEqual([res.ok, reminders(res)], [true, ["MISSING_BASIS"]]);
    // The user's own idea or own runs, and an entry that was replaced, have nobody to name
    const idea = entry({ knowledge_status: "idea", proof: [], sources: [], notes: "Try a streak counter." });
    assert.deepEqual(reminders(check(idea)), []);
    assert.deepEqual(reminders(check(entry({ proof: [], sources: [] }), { hasOwnRunEvidence: true })), []);
    const replaced = entry({ knowledge_status: "superseded", superseded: { at: "2026-12-20", reason: "A newer one covers it." } });
    assert.deepEqual(reminders(check(replaced)), []);
  });

  test("is needed in the public library, where one word on its own tells a reader little", () => {
    assert.deepEqual(errors(entry(), "public"), ["MISSING_BASIS content.basis"]);
    assert.deepEqual(errors(entry({ basis: BASIS }), "public"), []);
    // A replaced entry says so instead
    const replaced = entry({ knowledge_status: "superseded", superseded: { at: "2026-12-20", reason: "A newer one covers it." } });
    assert.deepEqual(errors(replaced, "public"), []);
  });

  test("can be changed or cleared in place", () => {
    const patched = (set_basis) => applyPlaybookEvolutionPatch(entry({ basis: BASIS }), { set_basis }, { action: "REFINE", changeReason: "Read the source again.", todayIso: "2026-12-26" });
    assert.equal(patched("Example Ski compared its own numbers in 2021.").content.basis, "Example Ski compared its own numbers in 2021.");
    assert.equal("basis" in patched(null).content, false);
    assert.deepEqual(patched(7).issues.map((issue) => `${issue.code} ${issue.path}`), ["INVALID_TYPE patch.set_basis"]);
  });

  test("an edit that changes what it tells gets a reminder, unless the sentence changed with it", () => {
    const before = choice({ basis: "Example Ski ran a test in 2021, and Example Puzzle reported its own numbers in 2019." });
    const after = (patch, content = before) => {
      const res = applyPlaybookEvolutionPatch(content, patch, { action: "REINFORCE", changeReason: "Added what a new source found.", todayIso: "2026-12-26" });
      assert.equal(res.ok, true, JSON.stringify(res.issues));
      return reminders(check(res.content, { previousContent: content }));
    };
    const STALE = ["BASIS_NOT_UPDATED"];
    assert.deepEqual(after({ append_proof: [aCase("Example Photo", { option: "after" })] }), STALE);
    assert.deepEqual(after({ update_proof: [{ index: 1, outcome: "cautionary" }] }), STALE);
    assert.deepEqual(after({ update_proof: [{ index: 0, product: "ski app" }] }), STALE);
    assert.deepEqual(after({ update_proof: [{ index: 0, option: "after" }] }), STALE);
    assert.deepEqual(after({ update_sources: [{ ref: "R1", origin: "author_claim" }] }), STALE);
    assert.deepEqual(after({ update_sources: [{ ref: "R1", published_at: "2022-01-05" }] }), STALE);
    assert.deepEqual(after({ knowledge_status: "has_cases" }), STALE);
    // The fourth case onwards counts as well, though a list names only the first few
    const many = entry({ basis: "Five apps did it.", proof: ["A", "B", "C", "D", "E"].map((name) => aCase(name)) });
    assert.deepEqual(after({ update_proof: [{ index: 4, product: "photo app" }] }, many), STALE);
    // On an idea it is who speaks for it and against it, and any case it lists
    const idea = entry({ knowledge_status: "idea", basis: "Ann suggested it on her blog.", proof: [], sources: [source("R1"), source("R2", { author: "Ben", publisher: "Ben's Notes" })] });
    const objection = { side_a: "It helps.", side_b: "It does not.", side_a_quotes: quote("R1"), side_b_quotes: quote("R2"), open_question: "For whom?" };
    assert.deepEqual(after({ add_conflicts: [objection] }, idea), STALE);
    assert.deepEqual(after({ append_proof: [aCase("Example Ski")] }, idea), STALE);

    // Changed together, or an edit to anything else
    assert.deepEqual(after({ append_proof: [aCase("Example Photo", { option: "after" })], set_basis: "Three apps tried it." }), []);
    assert.deepEqual(after({ update_proof: [{ index: 0, takeaway: "Example Ski moved its paywall to the first screen." }] }), []);
    assert.deepEqual(after({ update_steps: [{ id: "s1", title: "Show the paywall early" }], set_tags: ["paywall", "onboarding"] }), []);
    // Clearing it asks for a new one, once
    assert.deepEqual(after({ set_basis: null, append_proof: [aCase("Example Photo", { option: "after" })] }), ["MISSING_BASIS"]);
  });
});

describe("what product a case is about, and the options of a choice", () => {
  test("are optional: an entry without them is stored and rendered as before", () => {
    const res = validatePlaybookContent(entry(), { title: "Paywall", summary: "Show it.", scope: "private" });
    assert.equal(res.ok, true, JSON.stringify(res.issues));
    assert.equal("options" in res.content, false);
    assert.deepEqual(Object.keys(res.content.proof[0]), ["subject", "outcome", "metric", "takeaway", "quotes"]);
    assert.doesNotMatch(renderPlaybookMarkdown("Paywall", "Show it.", res.content), /Options/);
  });

  test("are kept in both libraries, in files and in Markdown", () => {
    const told = choice({ basis: "Example Ski ran a test in 2021, and Example Puzzle reported its own numbers in 2019." });
    for (const scope of ["private", "public"]) {
      const res = validatePlaybookContent(told, { title: "When to ask", summary: "Two places to ask.", scope });
      assert.deepEqual(res.issues.filter((issue) => issue.severity === "error"), [], scope);
      assert.deepEqual(res.content.options, choice().options);
      assert.deepEqual(res.content.proof.map((item) => [item.product, item.option]), [["ski tracking app", "before"], ["daily word game", "after"]]);
      const yaml = serializePlaybookYaml({ title: "When to ask", summary: "Two places.", content: res.content });
      assert.deepEqual(parsePlaybookYaml(yaml).content, JSON.parse(JSON.stringify(res.content)));
      const markdown = renderPlaybookMarkdown("When to ask", "Two places.", res.content);
      assert.match(markdown, /## Options\n\n- \*\*Ask before the first win\*\*: Example Ski \(positive\)\n- \*\*Ask after it\*\*: Example Puzzle \(positive\)/);
      assert.match(markdown, /\*\*Example Ski\*\* \(ski tracking app, positive/);
    }
  });

  test("option ids are matched without regard to case", () => {
    const res = validatePlaybookContent(
      choice({
        options: [{ id: " A ", label: "Before" }, { id: "B", label: "After" }],
        proof: [aCase("Example Ski", { option: "A" }), aCase("Example Puzzle", { option: "b", quotes: quote("R2") })],
      }),
      { title: "When to ask", scope: "private" },
    );
    assert.equal(res.ok, true, JSON.stringify(res.issues));
    assert.deepEqual(res.content.proof.map((item) => item.option), ["a", "b"]);
  });

  test("a choice takes two options or more, each with its own id and name", () => {
    const options = (list) => errors(choice({ options: list, proof: [aCase("Example Ski")], sources: [source("R1")] }));
    const named = (...ids) => ids.map((id) => ({ id, label: `Way ${id}` }));
    assert.deepEqual(options(named("a", "b", "c", "d", "e")), []);
    assert.deepEqual(options([]), []);
    assert.deepEqual(options(named("a")), ["TOO_FEW_ITEMS content.options"]);
    // A long list is saved, with a word on what it may hide
    const long = (...ids) =>
      validatePlaybookContent(choice({ options: named(...ids), proof: [aCase("Example Ski", { option: "a" })], sources: [source("R1")] }), { title: "When to ask", scope: "private" });
    assert.deepEqual([long(..."abcdef").ok, long(..."abcdef").content.options.length], [true, 6]);
    const reminded = (res) => res.quality_report.warnings.some((issue) => `${issue.code} ${issue.path}` === "TOO_MANY_ITEMS content.options");
    assert.deepEqual([reminded(long(..."abcdef")), reminded(long(..."abcde"))], [true, false]);
    const args = (count) => ({ action: "create", title: "When to ask", summary: "Many ways.", content: { ...choice({ options: named(..."abcdefghijkl".slice(0, count)), proof: [] }), knowledge_status: "idea" } });
    assert.equal(validateToolArguments("save_my_playbook", args(12)), null);
    assert.deepEqual(options([{ id: "a", label: "One" }, { id: "A", label: "Two" }]), ["DUPLICATE_ITEM content.options[1].id"]);
    assert.deepEqual(options([{ id: "a", label: "One" }, { id: "b", label: "one" }]), ["DUPLICATE_ITEM content.options[1].label"]);
    assert.deepEqual(options([{ id: "a", label: "One" }, { id: "not a key", label: "" }]), ["INVALID_VALUE content.options[1].id", "REQUIRED_FIELD content.options[1].label"]);
    assert.deepEqual(options("before or after"), ["INVALID_TYPE content.options"]);
    assert.deepEqual(options(["before", "after"]), ["INVALID_TYPE content.options[0]", "INVALID_TYPE content.options[1]"]);
  });

  test("a case names an option the entry lists, and is asked for one unless it found no difference", () => {
    assert.deepEqual(errors(choice({ proof: [aCase("Example Ski", { option: "later" })], sources: [source("R1")] })), ["UNKNOWN_OPTION content.proof[0].option"]);
    assert.deepEqual(errors(entry({ proof: [aCase("Example Ski", { option: "before" })] })), ["UNKNOWN_OPTION content.proof[0].option"]);
    const unmarked = validatePlaybookContent(
      choice({ proof: ["positive", "cautionary", "mixed", "reference"].map((outcome) => aCase(`Example ${outcome}`, { outcome })), sources: [source("R1")] }),
      { title: "When to ask", scope: "private" },
    );
    assert.equal(unmarked.ok, true);
    assert.deepEqual(unmarked.quality_report.warnings.map((issue) => `${issue.code} ${issue.path}`).filter((issue) => issue.startsWith("MISSING_OPTION")), [
      "MISSING_OPTION content.proof[0].option",
      "MISSING_OPTION content.proof[1].option",
      "MISSING_OPTION content.proof[3].option",
    ]);
    assert.deepEqual(errors(entry({ proof: [aCase("Example Ski", { product: 7 })] })), ["INVALID_TYPE content.proof[0].product"]);
  });

  test("a claim check has no choice to make", () => {
    const claim = {
      ...choice({ entry_kind: "claim_check", at_a_glance: undefined, how_to: { steps: [] } }),
      claim_verdict: { statement: "Ask early.", verdict: "contradicted", reasoning: "It depends on the product." },
    };
    assert.deepEqual(errors(claim), ["INVALID_FIELD content.options"]);
  });

  test("single fields of a case and the whole list of options can be changed in place", () => {
    const patched = (patch, content = choice()) =>
      applyPlaybookEvolutionPatch(content, patch, { action: "REFINE", changeReason: "Checked the products.", todayIso: "2026-12-26" });
    const added = patched({ update_proof: [{ index: 0, product: "ski app, paid yearly" }, { index: 1, product: null, option: null }] });
    assert.equal(added.ok, true, JSON.stringify(added.issues));
    assert.equal(added.content.proof[0].product, "ski app, paid yearly");
    assert.deepEqual(["product" in added.content.proof[1], "option" in added.content.proof[1]], [false, false]);

    const made = patched(
      { set_options: choice().options, update_proof: [{ index: 0, option: "after" }] },
      entry(),
    );
    assert.deepEqual([made.content.options.length, made.content.proof[0].option], [2, "after"]);
    assert.deepEqual(errors(made.content), []);

    // Without options a mark means nothing, so it goes with them
    const cleared = patched({ set_options: null });
    assert.equal("options" in cleared.content, false);
    assert.deepEqual(cleared.content.proof.map((item) => item.option), [undefined, undefined]);
    assert.deepEqual(errors(cleared.content), []);
    // Dropping one option that a case still names is caught when the entry is checked
    const renamed = patched({ set_options: [{ id: "early", label: "Early" }, { id: "after", label: "After" }] });
    assert.deepEqual(errors(renamed.content), ["UNKNOWN_OPTION content.proof[0].option"]);
    assert.equal(patched({ set_options: "before" }).ok, false);
  });

  test("the example the skill gives can be saved as it stands, and published", () => {
    const guide = new URL("../../../plugin/skills/quietwinners-playbook/references/choice-playbooks.md", import.meta.url);
    const [example, ...others] = [...readFileSync(guide, "utf8").matchAll(/```json\n([\s\S]*?)\n```/g)].map((match) => JSON.parse(match[1]));
    assert.equal(others.length, 0);
    const args = { action: "create", title: "Ask for payment before or after the first use", summary: "What each did.", content: example };
    assert.equal(validateToolArguments("save_my_playbook", args), null);
    const { content } = storedCaseArgs("save_my_playbook", args);
    for (const scope of ["private", "public"]) {
      const history = [{ at: "2026-12-01", action: "NEW", summary: "Created." }];
      const res = validatePlaybookContent({ ...content, history }, { title: args.title, summary: args.summary, scope });
      assert.deepEqual(res.issues, [], scope);
    }
  });

  test("the options stay with a trimmed read, since the cases name them", () => {
    assert.deepEqual(projectPlaybookContentFields(choice(), ["proof"]).options, choice().options);
    assert.equal("options" in projectPlaybookContentFields(entry(), ["proof"]), false);
  });
});

describe("what a move depends on, in the author's own reading", () => {
  const check = (content, scope = "private") => validatePlaybookContent(content, { title: "When to ask for payment", summary: "Two places to ask.", scope });
  const reminders = (content) => check(content).quality_report.warnings.filter((issue) => issue.code.includes("ANALYSIS")).map((issue) => `${issue.code} ${issue.path}`);

  test("is kept apart from the source's own reason, in files and in Markdown", () => {
    const res = check(entry({ why_it_works: ["The post says so."], why_it_works_quotes: quote("R1") }));
    assert.deepEqual(res.content.analysis, ANALYSIS);
    const yaml = serializePlaybookYaml({ title: "When to ask", summary: "Two places.", content: res.content });
    assert.deepEqual(parsePlaybookYaml(yaml).content.analysis, ANALYSIS);
    const markdown = renderPlaybookMarkdown("When to ask", "Two places.", res.content);
    assert.match(markdown, /## What it depends on\n\nAnalysis: .*\n\n- New users have a job for it already\.\n/);
    assert.match(markdown, /## Why it works\n\nThe post says so\.\n\n> .*\n\n\*\*Analysis:\*\* People pay once they expect/);
    // With nothing from the source, the section still says what makes it work
    assert.match(renderPlaybookMarkdown("When to ask", "Two places.", entry()), /## Why it works\n\n\*\*Analysis:\*\*/);
  });

  test("stays with a trimmed read", () => {
    assert.deepEqual(projectPlaybookContentFields(entry(), ["proof"]).analysis, ANALYSIS);
    assert.equal("analysis" in projectPlaybookContentFields(entry({ analysis: undefined }), ["proof"]), false);
  });

  test("is asked for on a private tactic and needed on a public one", () => {
    const none = entry({ analysis: undefined, basis: "Example Ski ran a test in 2021." });
    assert.deepEqual([check(none).ok, reminders(none)], [true, ["MISSING_ANALYSIS content.analysis"]]);
    assert.deepEqual(errors(none, "public"), ["MISSING_ANALYSIS content.analysis"]);
    assert.deepEqual(errors({ ...none, analysis: { mechanism: "It just works.", assumptions: [] } }, "public"), ["MISSING_ANALYSIS content.analysis"]);
    // Not on the user's quick idea, on an entry that was replaced, or on a belief
    assert.deepEqual(reminders(entry({ analysis: undefined, knowledge_status: "idea", proof: [], sources: [], notes: "Try a streak counter." })), []);
    const replaced = entry({ analysis: undefined, knowledge_status: "superseded", superseded: { at: "2026-12-20", reason: "A newer one covers it." } });
    assert.deepEqual([reminders(replaced), errors(replaced, "public")], [[], []]);
    const belief = entry({ entry_kind: "claim_check", how_to: { steps: [] }, claim_verdict: { statement: "Ask early.", verdict: "contradicted", reasoning: "It depends." } });
    assert.deepEqual(reminders(belief), []);
    assert.ok(errors({ ...belief, analysis: ANALYSIS }).includes("INVALID_FIELD content.analysis"));
  });

  test("is checked for its form only, and a form that is off gets a reminder", () => {
    assert.deepEqual(reminders(entry()), []);
    const form = (analysis, over = {}) => reminders(entry({ analysis, ...over }));
    const { mechanism, assumptions } = ANALYSIS;
    assert.deepEqual(form({ mechanism, assumptions: assumptions.slice(0, 2) }), ["ANALYSIS_REMINDER content.analysis.assumptions"]);
    assert.deepEqual(form({ mechanism, assumptions: [...assumptions, ...assumptions, "One more."] }), ["ANALYSIS_REMINDER content.analysis.assumptions"]);
    assert.deepEqual(form({ mechanism, assumptions: [...assumptions, "x".repeat(301)] }), ["ANALYSIS_REMINDER content.analysis.assumptions[3]"]);
    assert.deepEqual(form({ mechanism: "x".repeat(701), assumptions }), ["ANALYSIS_REMINDER content.analysis.mechanism"]);
    // The source's own reason stands in for the mechanism, and nothing else does
    assert.deepEqual(form({ assumptions }), ["ANALYSIS_REMINDER content.analysis.mechanism"]);
    assert.deepEqual(form({ assumptions }, { why_it_works: ["The post says so."], why_it_works_quotes: quote("R1") }), []);
    assert.deepEqual(errors(entry({ analysis: "Because." })), ["INVALID_TYPE content.analysis"]);
    assert.deepEqual(errors(entry({ analysis: { mechanism: 7, assumptions: "One." } })), ["INVALID_TYPE content.analysis.mechanism", "INVALID_TYPE content.analysis.assumptions"]);
  });

  test("can be changed or cleared in place", () => {
    const patched = (set_analysis) => applyPlaybookEvolutionPatch(entry(), { set_analysis }, { action: "REFINE", changeReason: "Thought it through again.", todayIso: "2026-12-26" });
    const next = { assumptions: ["They pay by the month."] };
    assert.deepEqual(patched(next).content.analysis, next);
    assert.equal("analysis" in patched(null).content, false);
    assert.deepEqual(patched("Because.").issues.map((issue) => `${issue.code} ${issue.path}`), ["INVALID_TYPE patch.set_analysis"]);
  });
});

describe("ideas in the public library", () => {
  const idea = (over = {}) =>
    entry({ knowledge_status: "idea", at_a_glance: undefined, basis: "Ann Author suggested it on Example Blog.", proof: [], how_to: { steps: [] }, why_it_works: ["Streaks bring people back."], ...over });

  test("pass with a source to check, a sentence on who suggested it and something in the body", () => {
    assert.deepEqual(errors(idea(), "public"), []);
    assert.deepEqual(errors(idea({ basis: undefined }), "public"), ["MISSING_BASIS content.basis"]);
  });

  test("need a source, a tag and a body", () => {
    assert.deepEqual(errors(idea({ sources: [] }), "public"), ["REQUIRED_FIELD content.sources"]);
    // A source nobody can open is no source to check, next to one that opens it may stay
    const offline = source("R1", { url: null, locator: "Interview notes" });
    assert.deepEqual(errors(idea({ sources: [offline] }), "public"), ["REQUIRED_FIELD content.sources"]);
    assert.deepEqual(errors(idea({ sources: [offline, source("R2")] }), "public"), []);
    assert.deepEqual(errors(idea({ sources: [offline] }), "private"), []);
    assert.deepEqual(errors(idea({ tags: [] }), "public"), ["REQUIRED_FIELD content.tags"]);
    // The owner's raw notes stay private, so they are no body for readers
    assert.deepEqual(errors(idea({ why_it_works: [], notes: "Try streaks." }), "public"), ["REQUIRED_FIELD content"]);
    assert.deepEqual(errors(idea({ why_it_works: [], notes: "Try streaks." }), "private"), []);
  });

  test("quote the source of every case, table and objection they hold, as any other entry does", () => {
    const bare = { proof: [aCase("Example Ski", { quotes: undefined })] };
    assert.deepEqual(errors(idea(bare), "public"), ["MISSING_QUOTES content.proof[0].quotes"]);
    assert.deepEqual(errors(idea({ proof: [aCase("Example Ski")] }), "public"), []);
    assert.deepEqual(errors(idea({ proof: [aCase("Example Ski", { quotes: undefined, data_sources: ["official_report"] })] }), "public"), []);
    assert.deepEqual(errors(idea({ proof: [aCase("Example Ski", { quotes: undefined, data_sources: ["site_research"] })] }), "public"), ["MISSING_QUOTES content.proof[0].quotes"]);
    const table = { columns: ["Page", "Sign-ups"], rows: [{ cells: ["A", "94"] }, { cells: ["B", "96"] }] };
    assert.deepEqual(errors(idea({ comparison_table: table }), "public"), ["MISSING_QUOTES content.comparison_table.quotes"]);
    const objection = { side_a: "It helps.", side_b: "It does not.", side_a_quotes: quote("R1"), open_question: "For whom?" };
    assert.deepEqual(errors(idea({ conflicts: [objection] }), "public"), ["MISSING_QUOTES content.conflicts[0].side_b_quotes"]);
    assert.deepEqual(errors(idea({ conflicts: [{ ...objection, side_b_quotes: quote("R1") }] }), "public"), []);
    for (const over of [bare, { comparison_table: table }, { conflicts: [objection] }]) assert.deepEqual(errors(idea(over), "private"), []);
    // Calling a case without a quote an idea does not get it in
    const practice = entry({ ...bare, knowledge_status: "has_cases" });
    assert.ok(errors(practice, "public").includes("MISSING_QUOTES content.proof[0].quotes"));
    assert.ok(errors({ ...practice, knowledge_status: "idea" }, "public").includes("MISSING_QUOTES content.proof[0].quotes"));
  });

  test("on a belief say what is true", () => {
    const belief = (over = {}) =>
      idea({ entry_kind: "claim_check", how_to: { steps: [] }, why_it_works: [], proof: [aCase("Example Ski")], ...over });
    assert.deepEqual(errors(belief(), "public"), ["INCOMPLETE_PLAYBOOK content.claim_verdict"]);
    assert.deepEqual(errors(belief(), "private"), []);
    const claim_verdict = { statement: "Ask early.", verdict: "contradicted", reasoning: "It depends on the product." };
    assert.deepEqual(errors(belief({ claim_verdict }), "public"), []);
  });
});

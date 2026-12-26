// Where a playbook's evidence comes from (packages/core/src/playbook/evidence.ts), and the fields it reads:
// what product a case is about, and which option of a choice it went with.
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
const entry = (over = {}) => ({
  entry_kind: "tactic",
  knowledge_status: "proven",
  tags: ["paywall"],
  at_a_glance: { best_for: "Subscription apps" },
  why_it_works: [],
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

describe("where the evidence of a playbook comes from", () => {
  test("a proven one says who, on what product, how it was measured, and when", () => {
    const facts = playbookEvidence(
      entry({
        proof: [aCase("Example Ski", { product: "ski tracking app, subscription" })],
        sources: [source("R1", { origin: "controlled_test" })],
      }),
    );
    assert.deepEqual(facts, {
      level: "proven",
      line: "Example Ski (ski tracking app, subscription), controlled test, 2021.",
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

  test("names how each kind of source measured it", () => {
    const line = (origin) => playbookEvidence(entry({ sources: [source("R1", { origin })] })).line;
    assert.equal(line("author_claim"), "Example Ski, reported by the author, 2021.");
    assert.equal(line("observed_external"), "Example Ski, seen from outside, 2021.");
    assert.equal(line("official_doc"), "Example Ski, official docs, 2021.");
    assert.equal(line("first_party_internal"), "Example Ski, the owner's own data, 2021.");
    // A case that quotes an author and a live page rests on what the author said
    const both = entry({
      proof: [aCase("Example Ski", { quotes: [...quote("R2"), ...quote("R1")] })],
      sources: [source("R1"), source("R2", { origin: "observed_external", published_at: "2024-01-01" })],
    });
    assert.equal(playbookEvidence(both).line, "Example Ski, reported by the author, 2021.");
  });

  test("dates a case by when it happened, then by its source", () => {
    const year = (over, sourceOver) =>
      playbookEvidence(entry({ proof: [aCase("Example Ski", over)], sources: [source("R1", sourceOver)] })).cases[0].year;
    assert.equal(year({ when: "2018-07" }), 2018);
    assert.equal(year({ when: "from late 2018 to March 2019" }), 2019);
    assert.equal(year({ when: "last spring" }), 2021);
    assert.equal(year({}, { published_at: null, date_note: "No date on the page." }), undefined);
    // The day we checked a case is not when it happened
    const own = entry({ proof: [aCase("Example Ski", { quotes: undefined, data_sources: ["site_research"], verified_at: "2026-11-02" })] });
    assert.equal(playbookEvidence(own).line, "Example Ski, seen from outside.");
    assert.equal("year" in playbookEvidence(own).cases[0], false);
  });

  test("tells the cases with a number of their own first, and counts how they differ", () => {
    const facts = playbookEvidence(
      entry({
        proof: [
          aCase("Example Ski"),
          aCase("Example Calc"),
          aCase("Example Shop", { outcome: "cautionary", metric: "Trial starts -5%" }),
          aCase("Example Mail"),
          aCase("Example Photo", { outcome: "reference", metric: undefined }),
          aCase("Example Notes", { metric: undefined }),
        ],
      }),
    );
    assert.equal(facts.case_count, 6);
    assert.deepEqual(facts.outcomes, { positive: 4, cautionary: 1, reference: 1 });
    assert.equal(
      facts.line,
      "4 cases (3 positive, 1 cautionary): Example Ski, positive, reported by the author, 2021; Example Calc, positive, reported by the author, 2021; Example Shop, cautionary, reported by the author, 2021; and 1 more. Other cases: Example Photo and Example Notes (1 positive, 1 with no result given).",
    );
    assert.deepEqual(facts.cases.map((item) => [item.subject, item.has_figure]), [["Example Ski", true], ["Example Shop", true], ["Example Photo", undefined]]);
    // All ending the same way: nothing to count
    assert.equal(playbookEvidence(entry({ proof: [aCase("A"), aCase("B")] })).outcomes, undefined);
    // Without a number of its own on any case, the ones that report a result stand in
    const unnumbered = entry({ proof: [aCase("Example Photo", { outcome: "reference", metric: undefined }), aCase("Example Notes", { metric: undefined })] });
    assert.equal(playbookEvidence(unnumbered).line, "Example Notes, reported by the author, 2021. Other cases: Example Photo.");
  });

  test("a result without a number is never left out behind one that has a number", () => {
    const facts = playbookEvidence(
      entry({ proof: [aCase("Example Motors", { outcome: "cautionary", metric: undefined }), aCase("Example Ski"), aCase("Example Mail", { metric: undefined })] }),
    );
    assert.equal(facts.line, "Example Ski, reported by the author, 2021. Other cases: Example Mail. Cautionary: Example Motors.");
    assert.deepEqual([facts.case_count, facts.outcomes], [3, { positive: 2, cautionary: 1 }]);
    assert.deepEqual(facts.cases.map((item) => [item.subject, item.outcome, item.has_figure]), [
      ["Example Ski", "positive", true],
      ["Example Motors", "cautionary", undefined],
      ["Example Mail", "positive", undefined],
    ]);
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
    // Of two that agree, the one with a number is the one told
    assert.equal(two(["Example Ski", { metric: undefined }], ["Example Ski", {}]).cases[0].has_figure, true);
  });

  test("a case in a file written by hand goes by its site when it names nobody, and is skipped when it has neither", () => {
    const practice = (proof) => playbookEvidence(entry({ knowledge_status: "has_cases", proof }));
    const nameless = (over) => aCase(undefined, { takeaway: "It changed its paywall.", metric: undefined, ...over });
    assert.equal(practice([nameless({ host: "www.ski.example", product: "ski app" })]).line, "Cases: ski.example (ski app).");
    assert.equal(practice([nameless({ host: "ski.example" })]).line, "Cases: ski.example.");
    assert.deepEqual(practice([nameless({ product: "ski app" })]), { level: "has_cases", line: null });
    // Nor is what nobody can name told as the owner's own runs
    assert.deepEqual(playbookEvidence(entry({ proof: [nameless({ metric: "Trial starts +30%" })] })), { level: "proven", line: null });
  });

  test("a product that only does it is never told as what proves it", () => {
    // The proof is elsewhere, as in the owner's own runs, which are kept apart from the entry
    const using = aCase("Example Mail", { outcome: "reference", metric: undefined });
    const facts = playbookEvidence(entry({ proof: [using] }));
    assert.equal(facts.line, "Cases: Example Mail.");
    assert.deepEqual(facts.cases, [{ subject: "Example Mail", outcome: "reference", origin: "author_claim", year: 2021 }]);
    const rule = aCase("Store rules", { outcome: "reference", metric: undefined, quotes: quote("R2") });
    const claim = playbookEvidence(entry({ entry_kind: "claim_check", proof: [rule], sources: [source("R1"), source("R2", { origin: "official_doc" })] }));
    assert.equal(claim.line, "Official docs: Store rules.");
    assert.equal(playbookEvidence(choice({ proof: [{ ...using, option: "before" }], sources: [source("R1")] })).line, "Ask before the first win: in use at Example Mail.");
  });

  test("a practice says who does it and how many", () => {
    const doing = (names, sources) =>
      playbookEvidence(
        entry({
          knowledge_status: "has_cases",
          proof: names.map((name) => aCase(name, { outcome: "reference", metric: undefined })),
          ...(sources ? { sources } : {}),
        }),
      );
    assert.equal(doing(["Example Puzzle"]).line, "Cases: Example Puzzle.");
    assert.equal(doing(["A", "B"]).line, "Cases: A and B.");
    assert.deepEqual([doing(["A", "B", "C", "D", "E"]).line, doing(["A", "B", "C", "D", "E"]).case_count], ["Cases: A, B, C and 2 more.", 5]);
    assert.equal(doing(["App store rules"], [source("R1", { origin: "official_doc" })]).line, "Official docs: App store rules.");
  });

  test("a case that went wrong is not told as one that did the move, whichever way it went", () => {
    const practice = (proof, over = {}) =>
      playbookEvidence(
        entry({ knowledge_status: "has_cases", proof, sources: [source("R1"), source("R2", { origin: "official_doc" })], ...over }),
      );
    const wrong = (name, over) => aCase(name, { outcome: "cautionary", metric: undefined, ...over });
    // One company priced its car last and it flopped: that speaks for pricing first
    const facts = practice([
      aCase("Example Pricing", { outcome: "reference", metric: undefined }),
      aCase("Example Mail"),
      wrong("Example Motors"),
      aCase("Example Store help", { outcome: "reference", metric: undefined, quotes: quote("R2") }),
    ]);
    assert.equal(facts.line, "Cases: Example Pricing and Example Mail (1 positive, 1 with no result given). Cautionary: Example Motors. Official docs: Example Store help.");
    assert.deepEqual([facts.case_count, facts.outcomes], [4, { positive: 1, cautionary: 1, reference: 2 }]);
    assert.equal(practice([wrong("Example Motors"), wrong("Example Cards")]).line, "Cautionary: Example Motors and Example Cards.");
    // With a number of its own it still says which way it points, also when it is the only one
    const one = playbookEvidence(entry({ proof: [aCase("Example Cards", { outcome: "cautionary", metric: "36 double charges" })] }));
    assert.equal(one.line, "Example Cards, cautionary, reported by the author, 2021.");
    // On a choice, one that went with none of the options is told apart from those that did
    const settled = choice({ knowledge_status: "has_cases" });
    settled.proof = [...settled.proof, wrong("Example Motors", { quotes: quote("R1") })];
    assert.match(playbookEvidence(settled).line, /Ask after it: Example Puzzle \(daily word game\), positive\. Cautionary: Example Motors\.$/);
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
      line: "Put forward by Ann (Ann's Letter) and Ben (Founder Review). Carl (Carl's Blog) argues against it.",
      proposed_by: [
        { author: "Ann", publisher: "Ann's Letter" },
        { author: "Ben", publisher: "Founder Review" },
      ],
      proposed_count: 2,
      opposed_by: [{ author: "Carl", publisher: "Carl's Blog" }],
      opposed_count: 1,
    });
  });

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
      assert.equal(facts.line, "Put forward by Dan (Dan's Teardowns).", entry_kind);
      assert.equal("opposed_by" in facts, false);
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
    const line = "Put forward by Ann (Ann's Letter). Ben (Ben's Notes) argues against it.";
    assert.equal(facts().line, line);
    assert.deepEqual([facts().proposed_count, facts().opposed_count], [1, 1]);
    // The same writer telling of the case in another post
    const elsewhere = facts({ proof: [aCase("Example Browser", { outcome: "cautionary", quotes: quote("R3") })] }, [source("R3", { author: "Ben", publisher: "Podcast Hour" })]);
    assert.equal(elsewhere.line, line);
    // An opponent who is also quoted on how it would work, and one who wrote for it before
    const ben = "Ben (Ben's Notes) argues against it.";
    const explains = facts({ proof: [], why_it_works: ["It helps."], why_it_works_quotes: quote("R2") });
    assert.equal(explains.line, `Put forward by Ann (Ann's Letter). ${ben}`);
    const sides = [{ side_a: "It helps.", side_b: "It does not.", side_a_quotes: [...quote("R1"), ...quote("R3")], side_b_quotes: quote("R2"), open_question: "For whom?" }];
    const turned = facts({ proof: [], conflicts: sides }, [source("R3", { author: "Ben", publisher: "Podcast Hour" })]);
    assert.equal(turned.line, `Put forward by Ann (Ann's Letter). ${ben}`);
    // With nobody else to speak for it, both are told
    const alone = facts({ proof: [], conflicts: [{ ...sides[0], side_a_quotes: quote("R3") }], sources: [source("R2", { author: "Ben", publisher: "Ben's Notes" }), source("R3", { author: "Ben", publisher: "Podcast Hour" })] });
    assert.equal(alone.line, `Put forward by Ben (Podcast Hour). ${ben}`);
    // Quoted on both sides, a writer weighs it up and is not against it
    const weighs = facts({ proof: [], conflicts: [{ ...sides[0], side_a_quotes: quote("R1"), side_b_quotes: [...quote("R1"), ...quote("R2")] }] });
    assert.equal(weighs.line, `Put forward by Ann (Ann's Letter). ${ben}`);
    // Who puts it forward and names a drawback too is still the one who puts it forward
    const both = facts({
      proof: [],
      why_it_works: ["It helps."],
      why_it_works_quotes: quote("R1"),
      conflicts: [{ side_a: "It helps.", side_b: "It costs time.", side_b_quotes: quote("R1"), open_question: "How much?" }],
      sources: [source("R1", { author: "Ann", publisher: "Ann's Letter" })],
    });
    assert.equal(both.line, "Put forward by Ann (Ann's Letter).");
  });

  test("an idea counts people on one network apart, and never lists more than three", () => {
    const post = (n) => source(`R${n}`, { author: `@maker${n}`, publisher: "X", url: `https://x.com/maker${n}/status/${n}` });
    const facts = playbookEvidence(entry({ knowledge_status: "idea", proof: [], sources: [1, 2, 3, 4, 5].map(post) }));
    assert.equal(facts.proposed_count, 5);
    assert.equal(facts.line, "Put forward by @maker1 (X), @maker2 (X), @maker3 (X) and 2 more.");
    assert.equal(facts.proposed_by.length, 3);
  });

  test("says what is the owner's own, and nothing when nobody is named", () => {
    const idea = (over) => playbookEvidence(entry({ knowledge_status: "idea", proof: [], sources: [], ...over }));
    assert.deepEqual(idea({ notes: "Try a streak counter." }), { level: "idea", line: "The owner's own idea.", from_owner: true });
    assert.deepEqual(idea({ why_it_works: ["Streaks bring people back."] }), { level: "idea", line: null });
    assert.equal(idea({ sources: [source("R1", { origin: "synthesis", url: null })] }).line, "Worked out from several sources.");
    assert.deepEqual(playbookEvidence(entry({ proof: [], sources: [] })), {
      level: "proven",
      line: "The owner's own runs.",
      from_owner: true,
    });
  });

  test("reads the results of a choice option by option, with every option that has a case", () => {
    const facts = playbookEvidence(choice());
    assert.equal(
      facts.line,
      "Ask before the first win: Example Ski (ski tracking app), positive, controlled test, 2021. Ask after it: Example Puzzle (daily word game), positive, reported by the author, 2019.",
    );
    assert.deepEqual(facts.cases.map((item) => item.option), ["Ask before the first win", "Ask after it"]);
    // One side has a number and the other does not: both are told, and only the first with how it was measured
    const uneven = choice();
    delete uneven.proof[1].metric;
    const both = playbookEvidence(uneven);
    assert.equal(both.line, "Ask before the first win: Example Ski (ski tracking app), positive, controlled test, 2021. Ask after it: Example Puzzle (daily word game), positive.");
    assert.deepEqual(both.cases.map((item) => [item.option, item.has_figure]), [["Ask before the first win", true], ["Ask after it", undefined]]);
    assert.equal(both.case_count, 2);
    const many = choice({
      proof: [
        ...["A", "B", "C", "D"].map((name) => aCase(name, { option: "before" })),
        aCase("Example Puzzle", { option: "after" }),
        aCase("Example Mail", { outcome: "mixed" }),
      ],
    });
    const listed = playbookEvidence(many);
    assert.deepEqual(listed.cases.map((item) => item.subject), ["A", "Example Puzzle", "Example Mail"]);
    assert.equal(
      listed.line,
      "Ask before the first win: A, positive, controlled test, 2021; B, positive, controlled test, 2021; C, positive, controlled test, 2021; and 1 more. Ask after it: Example Puzzle, positive, controlled test, 2021. No clear winner: Example Mail, controlled test, 2021.",
    );
  });

  test("a choice never says that a way in use came out ahead", () => {
    const using = (name, option) => aCase(name, { option, outcome: "reference", metric: undefined });
    const line = (proof, knowledge_status = "has_cases") => playbookEvidence(choice({ knowledge_status, proof, sources: [source("R1")] })).line;
    assert.equal(line([using("Example Ski", "before"), using("Example Mail", "before"), using("Example Puzzle", "after")]), "Ask before the first win: in use at Example Ski and Example Mail. Ask after it: in use at Example Puzzle.");
    // Next to one that went well and one that went badly, on the same option
    assert.equal(
      line([aCase("Example Ski", { option: "before" }), using("Example Mail", "before"), aCase("Example Photo", { option: "before", outcome: "cautionary", metric: undefined }), using("Example Puzzle", "after")], "proven"),
      "Ask before the first win: Example Ski, positive, reported by the author, 2021; Example Photo, cautionary; in use at Example Mail. Ask after it: in use at Example Puzzle.",
    );
    const many = line([..."ABCDE"].map((name) => using(name, "before")));
    assert.equal(many, "Ask before the first win: in use at A, B, C and 2 more.");
    // A platform's rule goes with no option
    const rule = playbookEvidence(choice({ knowledge_status: "has_cases", proof: [using("Example Ski", "before"), aCase("Store rules", { outcome: "reference", metric: undefined, quotes: quote("R2") })], sources: [source("R1"), source("R2", { origin: "official_doc" })] }));
    assert.equal(rule.line, "Ask before the first win: in use at Example Ski. Official docs: Store rules.");
  });

  test("a claim check says what speaks for and against the belief, and may rest on a table", () => {
    const claim = (over) => playbookEvidence(entry({ entry_kind: "claim_check", ...over }));
    assert.equal(
      claim({ knowledge_status: "has_cases", proof: [aCase("A"), aCase("B", { outcome: "cautionary" })] }).line,
      "Evidence from A and B (1 for the belief, 1 against the belief).",
    );
    const table = { columns: ["Page", "Sign-ups"], rows: [{ cells: ["A", "94"] }, { cells: ["B", "96"] }], quotes: quote("R1") };
    assert.equal(claim({ proof: [], comparison_table: table }).line, "Ann Author (Example Blog), reported by the author, 2021.");
    // A belief is settled by a rule as well as by a number, so neither is told as the lesser case
    const settled = claim({ proof: [aCase("Store rules", { outcome: "cautionary", metric: undefined, quotes: quote("R2") }), aCase("A")], sources: [source("R1"), source("R2", { origin: "official_doc" })] });
    assert.equal(settled.line, "2 cases (1 for the belief, 1 against the belief): Store rules, against the belief, official docs, 2021; A, for the belief, reported by the author, 2021.");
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

  test("states facts and never rates them", () => {
    const rating = /\b(only|just|merely|unverified|unproven|limited|weak|thin|anecdotal|may|might|not)\b/i;
    const lines = ["idea", "has_cases", "proven", "superseded"].flatMap((knowledge_status) =>
      [entry({ knowledge_status }), choice({ knowledge_status }), entry({ knowledge_status, proof: [] })].map((content) => playbookEvidence(content).line ?? ""),
    );
    for (const line of lines) assert.doesNotMatch(line, rating);
  });

  test("reads entries stored before a field existed, and is part of an entry's metadata", () => {
    for (const knowledge_status of ["idea", "has_cases", "proven", "superseded"]) {
      assert.doesNotThrow(() => playbookEvidence({ entry_kind: "tactic", knowledge_status }));
    }
    assert.deepEqual(extractPlaybookContentMeta(choice()).evidence, playbookEvidence(choice()));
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
    for (const scope of ["private", "public"]) {
      const res = validatePlaybookContent(choice(), { title: "When to ask", summary: "Two places to ask.", scope });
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
      assert.equal(
        playbookEvidence(res.content).line,
        "Before the first use: Example Ski (ski tracking app, subscription), positive, controlled test, 2026. After the first use: Example Puzzle (daily word game, subscription), positive, reported by the author, 2026.",
      );
    }
  });

  test("the options stay with a trimmed read, since the cases name them", () => {
    assert.deepEqual(projectPlaybookContentFields(choice(), ["proof"]).options, choice().options);
    assert.equal("options" in projectPlaybookContentFields(entry(), ["proof"]), false);
  });
});

describe("ideas in the public library", () => {
  const idea = (over = {}) =>
    entry({ knowledge_status: "idea", at_a_glance: undefined, proof: [], how_to: { steps: [] }, why_it_works: ["Streaks bring people back."], ...over });

  test("pass with a source to check and something in the body", () => {
    assert.deepEqual(errors(idea(), "public"), []);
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

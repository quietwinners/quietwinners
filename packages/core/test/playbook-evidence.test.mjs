// Where a playbook's evidence comes from (packages/core/src/playbook/evidence.ts), and the fields it reads:
// what product a case is about, and which option of a choice came out ahead.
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
      aCase("Example Ski", { product: "ski tracking app", supports_option: "before" }),
      aCase("Example Puzzle", { product: "daily word game", supports_option: "after", quotes: quote("R2") }),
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
    const own = entry({ proof: [aCase("Example Ski", { quotes: undefined, data_sources: ["site_research"], verified_at: "2026-11-02" })] });
    assert.deepEqual(playbookEvidence(own).cases, [
      { subject: "Example Ski", outcome: "positive", origin: "observed_external", year: 2026 },
    ]);
  });

  test("rests a proven one on the cases that carry a result, and counts how they differ", () => {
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
    assert.equal(facts.case_count, 4);
    assert.deepEqual(facts.outcomes, { positive: 3, cautionary: 1 });
    assert.equal(
      facts.line,
      "4 cases (3 positive, 1 cautionary): Example Ski, positive, reported by the author, 2021; Example Calc, positive, reported by the author, 2021; Example Shop, cautionary, reported by the author, 2021; and 1 more.",
    );
    // All ending the same way: nothing to count
    assert.equal(playbookEvidence(entry({ proof: [aCase("A"), aCase("B")] })).outcomes, undefined);
    // Without a number of its own on any case, the ones that report a result stand in
    const unnumbered = entry({ proof: [aCase("Example Photo", { outcome: "reference", metric: undefined }), aCase("Example Notes", { metric: undefined })] });
    assert.deepEqual(playbookEvidence(unnumbered).cases.map((item) => item.subject), ["Example Notes"]);
  });

  test("takes two tests on one product that agree as one case, and keeps two that do not", () => {
    const twice = (outcome) =>
      playbookEvidence(entry({ proof: [aCase("Example Ski", { host: "www.ski.example" }), aCase("Example Ski app", { host: "ski.example", outcome })] }));
    assert.equal(twice("positive").case_count, 1);
    assert.deepEqual(twice("cautionary").outcomes, { positive: 1, cautionary: 1 });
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
    // On a choice it is neither a win for an option nor a draw
    const settled = choice({ knowledge_status: "has_cases" });
    settled.proof = [...settled.proof, wrong("Example Motors", { quotes: quote("R1") })];
    assert.match(playbookEvidence(settled).line, /Ask after it: Example Puzzle \(daily word game\)\. Cautionary: Example Motors\.$/);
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
      "Ask before the first win: Example Ski (ski tracking app), controlled test, 2021. Ask after it: Example Puzzle (daily word game), reported by the author, 2019.",
    );
    assert.deepEqual(facts.cases.map((item) => item.option), ["Ask before the first win", "Ask after it"]);
    const many = choice({
      proof: [
        ...["A", "B", "C", "D"].map((name) => aCase(name, { supports_option: "before" })),
        aCase("Example Puzzle", { supports_option: "after" }),
        aCase("Example Mail", { outcome: "mixed" }),
      ],
    });
    const listed = playbookEvidence(many);
    assert.deepEqual(listed.cases.map((item) => item.subject), ["A", "Example Puzzle", "Example Mail"]);
    assert.match(listed.line, /No clear winner: Example Mail, controlled test, 2021\. 3 more on record\.$/);
  });

  test("a claim check says what speaks for and against the belief, and may rest on a table", () => {
    const claim = (over) => playbookEvidence(entry({ entry_kind: "claim_check", ...over }));
    assert.equal(
      claim({ knowledge_status: "has_cases", proof: [aCase("A"), aCase("B", { outcome: "cautionary" })] }).line,
      "Evidence from A and B (1 for the belief, 1 against the belief).",
    );
    const table = { columns: ["Page", "Sign-ups"], rows: [{ cells: ["A", "94"] }, { cells: ["B", "96"] }], quotes: quote("R1") };
    assert.equal(claim({ proof: [], comparison_table: table }).line, "Ann Author (Example Blog), reported by the author, 2021.");
  });

  test("a contested or replaced entry gets the level its cases show", () => {
    for (const knowledge_status of ["contested", "superseded"]) {
      const level = (proof) => playbookEvidence(entry({ knowledge_status, proof })).level;
      assert.equal(level([aCase("A")]), "proven");
      assert.equal(level([aCase("A", { outcome: "reference" })]), "has_cases");
      assert.equal(level([]), "idea");
    }
  });

  test("states facts and never rates them", () => {
    const rating = /\b(only|just|merely|unverified|unproven|limited|weak|thin|anecdotal|may|might|not)\b/i;
    const lines = ["idea", "has_cases", "proven", "contested"].flatMap((knowledge_status) =>
      [entry({ knowledge_status }), choice({ knowledge_status }), entry({ knowledge_status, proof: [] })].map((content) => playbookEvidence(content).line ?? ""),
    );
    for (const line of lines) assert.doesNotMatch(line, rating);
  });

  test("reads entries stored before a field existed, and is part of an entry's metadata", () => {
    for (const knowledge_status of ["idea", "has_cases", "proven", "contested", "superseded"]) {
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
      assert.deepEqual(res.content.proof.map((item) => [item.product, item.supports_option]), [["ski tracking app", "before"], ["daily word game", "after"]]);
      const yaml = serializePlaybookYaml({ title: "When to ask", summary: "Two places.", content: res.content });
      assert.deepEqual(parsePlaybookYaml(yaml).content, JSON.parse(JSON.stringify(res.content)));
      const markdown = renderPlaybookMarkdown("When to ask", "Two places.", res.content);
      assert.match(markdown, /## Options\n\n- \*\*Ask before the first win\*\*: came out ahead at Example Ski\n- \*\*Ask after it\*\*: came out ahead at Example Puzzle/);
      assert.match(markdown, /\*\*Example Ski\*\* \(ski tracking app, positive/);
    }
  });

  test("option ids are matched without regard to case", () => {
    const res = validatePlaybookContent(
      choice({
        options: [{ id: " A ", label: "Before" }, { id: "B", label: "After" }],
        proof: [aCase("Example Ski", { supports_option: "A" }), aCase("Example Puzzle", { supports_option: "b", quotes: quote("R2") })],
      }),
      { title: "When to ask", scope: "private" },
    );
    assert.equal(res.ok, true, JSON.stringify(res.issues));
    assert.deepEqual(res.content.proof.map((item) => item.supports_option), ["a", "b"]);
  });

  test("a choice takes two to five options, each with its own id and name", () => {
    const options = (list) => errors(choice({ options: list, proof: [aCase("Example Ski")], sources: [source("R1")] }));
    const named = (...ids) => ids.map((id) => ({ id, label: `Way ${id}` }));
    assert.deepEqual(options(named("a", "b", "c", "d", "e")), []);
    assert.deepEqual(options([]), []);
    assert.deepEqual(options(named("a")), ["TOO_FEW_ITEMS content.options"]);
    assert.deepEqual(options(named("a", "b", "c", "d", "e", "f")), ["TOO_MANY_ITEMS content.options"]);
    assert.deepEqual(options([{ id: "a", label: "One" }, { id: "A", label: "Two" }]), ["DUPLICATE_ITEM content.options[1].id"]);
    assert.deepEqual(options([{ id: "a", label: "One" }, { id: "b", label: "one" }]), ["DUPLICATE_ITEM content.options[1].label"]);
    assert.deepEqual(options([{ id: "a", label: "One" }, { id: "not a key", label: "" }]), ["INVALID_VALUE content.options[1].id", "REQUIRED_FIELD content.options[1].label"]);
    assert.deepEqual(options("before or after"), ["INVALID_TYPE content.options"]);
    assert.deepEqual(options(["before", "after"]), ["INVALID_TYPE content.options[0]", "INVALID_TYPE content.options[1]"]);
  });

  test("a case names an option the entry lists, and is asked for one when it reports a result", () => {
    assert.deepEqual(errors(choice({ proof: [aCase("Example Ski", { supports_option: "later" })], sources: [source("R1")] })), ["UNKNOWN_OPTION content.proof[0].supports_option"]);
    assert.deepEqual(errors(entry({ proof: [aCase("Example Ski", { supports_option: "before" })] })), ["UNKNOWN_OPTION content.proof[0].supports_option"]);
    const unmarked = validatePlaybookContent(
      choice({ proof: ["positive", "cautionary", "mixed", "reference"].map((outcome) => aCase(`Example ${outcome}`, { outcome })), sources: [source("R1")] }),
      { title: "When to ask", scope: "private" },
    );
    assert.equal(unmarked.ok, true);
    assert.deepEqual(unmarked.quality_report.warnings.map((issue) => `${issue.code} ${issue.path}`).filter((issue) => issue.startsWith("MISSING_OPTION")), [
      "MISSING_OPTION content.proof[0].supports_option",
      "MISSING_OPTION content.proof[1].supports_option",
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
    const added = patched({ update_proof: [{ index: 0, product: "ski app, paid yearly" }, { index: 1, product: null, supports_option: null }] });
    assert.equal(added.ok, true, JSON.stringify(added.issues));
    assert.equal(added.content.proof[0].product, "ski app, paid yearly");
    assert.deepEqual(["product" in added.content.proof[1], "supports_option" in added.content.proof[1]], [false, false]);

    const made = patched(
      { set_options: choice().options, update_proof: [{ index: 0, supports_option: "after" }] },
      entry(),
    );
    assert.deepEqual([made.content.options.length, made.content.proof[0].supports_option], [2, "after"]);
    assert.deepEqual(errors(made.content), []);

    // Without options a mark means nothing, so it goes with them
    const cleared = patched({ set_options: null });
    assert.equal("options" in cleared.content, false);
    assert.deepEqual(cleared.content.proof.map((item) => item.supports_option), [undefined, undefined]);
    assert.deepEqual(errors(cleared.content), []);
    // Dropping one option that a case still names is caught when the entry is checked
    const renamed = patched({ set_options: [{ id: "early", label: "Early" }, { id: "after", label: "After" }] });
    assert.deepEqual(errors(renamed.content), ["UNKNOWN_OPTION content.proof[0].supports_option"]);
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
        "Before the first use: Example Ski (ski tracking app, subscription), controlled test, 2026. After the first use: Example Puzzle (daily word game, subscription), reported by the author, 2026.",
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
    assert.deepEqual(errors(idea({ tags: [] }), "public"), ["REQUIRED_FIELD content.tags"]);
    // The owner's raw notes stay private, so they are no body for readers
    assert.deepEqual(errors(idea({ why_it_works: [], notes: "Try streaks." }), "public"), ["REQUIRED_FIELD content"]);
    assert.deepEqual(errors(idea({ why_it_works: [], notes: "Try streaks." }), "private"), []);
  });
});

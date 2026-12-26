// Where a playbook's evidence comes from, in the sentence its author writes (`basis`), what product a case is about
// and which option of a choice it went with, and who argues against the playbook.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";

import {
  applyPlaybookEvolutionPatch,
  extractPlaybookContentMeta,
  parsePlaybookYaml,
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
    // On an idea it is who suggested it, and any case it lists. Who argues against it has a place of its own
    const idea = entry({ knowledge_status: "idea", basis: "Ann suggested it on her blog.", proof: [] });
    const ben = source("R2", { author: "Ben", publisher: "Ben's Notes" });
    assert.deepEqual(after({ append_sources: [ben] }, idea), STALE);
    assert.deepEqual(after({ append_proof: [aCase("Example Ski")] }, idea), STALE);
    assert.deepEqual(after({ append_sources: [ben], append_objections: [{ by: "Ben", says: "It does not help.", quotes: quote("R2") }] }, idea), []);

    // Changed together, or an edit to anything else
    assert.deepEqual(after({ append_proof: [aCase("Example Photo", { option: "after" })], set_basis: "Three apps tried it." }), []);
    assert.deepEqual(after({ update_proof: [{ index: 0, takeaway: "Example Ski moved its paywall to the first screen." }] }), []);
    assert.deepEqual(after({ update_steps: [{ id: "s1", title: "Show the paywall early" }], set_tags: ["paywall", "onboarding"] }), []);
    // A page that no case quotes, such as a rule cited for a caution, is not what the sentence is about
    assert.deepEqual(after({ append_sources: [source("R3", { origin: "official_doc" })] }), []);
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
    const objection = { by: "Ben Cole", says: "It does not help." };
    assert.deepEqual(errors(idea({ objections: [objection] }), "public"), ["MISSING_QUOTES content.objections[0].quotes"]);
    assert.deepEqual(errors(idea({ objections: [{ ...objection, quotes: quote("R1") }] }), "public"), []);
    for (const over of [bare, { comparison_table: table }, { objections: [objection] }]) assert.deepEqual(errors(idea(over), "private"), []);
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

describe("who argues against a playbook", () => {
  const ben = source("R2", { author: "Ben Cole", publisher: "Ben's Notes" });
  const against = { by: "Ben Cole", says: "People buy when they need it, whatever the first screen shows.", quotes: quote("R2") };
  const disputed = (objection = against, over = {}) => entry({ sources: [source("R1"), ben], objections: [objection], ...over });
  const patched = (content, patch) =>
    applyPlaybookEvolutionPatch(content, patch, { action: "REFINE", changeReason: "Ben wrote against it.", todayIso: "2026-12-26" });

  test("is kept with their words, in files and in Markdown, and left out where nobody does", () => {
    const res = validatePlaybookContent(disputed({ ...against, by: " Ben \n Cole " }), { title: "Paywall", summary: "Show it.", scope: "private" });
    assert.deepEqual([res.ok, res.content.objections], [true, [against]], JSON.stringify(res.issues));
    const yaml = serializePlaybookYaml({ title: "Paywall", summary: "Show it.", content: res.content });
    assert.deepEqual(parsePlaybookYaml(yaml).content.objections, [against]);
    const page = renderPlaybookMarkdown("Paywall", "Show it.", res.content);
    assert.match(page, /## Who disagrees\n\n- \*\*Ben Cole:\*\* People buy when they need it.*\n {2}- Quote \(R2\): "Trial starts went up\."/);
    for (const objections of [undefined, null, []]) {
      const none = validatePlaybookContent(entry({ objections }), { title: "Paywall", summary: "Show it.", scope: "private" });
      assert.deepEqual([none.ok, "objections" in none.content], [true, false]);
    }
    assert.doesNotMatch(renderPlaybookMarkdown("Paywall", "Show it.", entry()), /disagrees/);
    assert.deepEqual(projectPlaybookContentFields(res.content, ["objections"]).objections, [against]);
    assert.equal("objections" in projectPlaybookContentFields(res.content, ["proof"]), false);
  });

  test("names who and what, and needs their words once a result is claimed or the playbook is public", () => {
    assert.deepEqual(errors(disputed({ by: "Ben Cole" })), ["REQUIRED_FIELD content.objections[0]"]);
    assert.deepEqual(errors(disputed({ says: "It does not." })), ["REQUIRED_FIELD content.objections[0]"]);
    assert.deepEqual(errors(disputed("Ben")), ["INVALID_TYPE content.objections[0]"]);
    assert.deepEqual(errors(entry({ objections: { ...against } })), ["INVALID_TYPE content.objections"]);
    assert.deepEqual(errors(disputed({ ...against, quotes: quote("R9") })), ["DANGLING_REFERENCE content.objections[0].quotes[0].ref"]);
    const unquoted = { by: "Ben Cole", says: "It does not." };
    assert.deepEqual(errors(disputed(unquoted)), ["MISSING_QUOTES content.objections[0].quotes"]);
    const idea = disputed(unquoted, { knowledge_status: "idea", basis: "Ann suggested it on her blog.", proof: [], why_it_works: ["It asks early."] });
    assert.deepEqual(errors(idea), []);
    assert.deepEqual(errors(idea, "public"), ["MISSING_QUOTES content.objections[0].quotes"]);
    // Their words are what the source is listed for
    const basis = "Example Ski ran a test in 2021.";
    assert.deepEqual(errors(disputed(against, { basis }), "public"), []);
  });

  test("can be added to, replaced or cleared, and changes nothing about the status", () => {
    const added = patched(entry(), { append_sources: [ben], append_objections: [against] });
    assert.deepEqual([added.content.objections, added.content.knowledge_status], [[against], "proven"]);
    const other = { by: "Cat Dow", says: "It costs trust." };
    assert.deepEqual(patched(disputed(), { append_objections: [other] }).content.objections, [against, other]);
    assert.deepEqual(patched(disputed(), { set_objections: [other] }).content.objections, [other]);
    assert.equal("objections" in patched(disputed(), { set_objections: null }).content, false);
    assert.deepEqual(patched(disputed(), { set_objections: [other], append_objections: [other] }).issues.map((issue) => issue.code), ["PATCH_CONFLICT"]);
    assert.deepEqual(patched(entry(), { append_objections: "no" }).issues.map((issue) => issue.path), ["patch.append_objections"]);
  });
});

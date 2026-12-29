// Where a playbook's evidence comes from, in the sentence its author writes (`basis`), what product a case is about
// and when it happened, and who argues against the playbook.
import assert from "node:assert/strict";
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
const twoCases = (over = {}) =>
  entry({
    proof: [
      aCase("Example Ski", { product: "ski tracking app" }),
      aCase("Example Puzzle", { product: "daily word game", when: "2018", quotes: quote("R2") }),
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

  test("is checked for its form only: a long one is kept, with a reminder", () => {
    for (const scope of ["private", "public"]) {
      for (const character of ["x", "\u{1F3BF}"]) {
        const saved = (length) => check(entry({ basis: character.repeat(length) }), { scope });
        assert.deepEqual([saved(300).ok, reminders(saved(300))], [true, []], scope);
        for (const length of [301, 600]) {
          const res = saved(length);
          assert.equal(res.ok, true, JSON.stringify(res.issues));
          assert.equal(res.content.basis, character.repeat(length));
          assert.deepEqual(reminders(res), ["LONG_BASIS"], scope);
          const { path, message } = res.quality_report.warnings.find((issue) => issue.code === "LONG_BASIS");
          assert.equal(path, "content.basis");
          assert.match(message, new RegExp(`^basis has ${length} characters, and 300 are usually enough.*who tried it`));
        }
      }
    }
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

  test("is asked for in the public library as well, and holds no entry back", () => {
    const res = check(entry(), { scope: "public" });
    assert.deepEqual([errors(entry(), "public"), reminders(res)], [[], ["MISSING_BASIS"]]);
    assert.deepEqual(reminders(check(entry({ basis: BASIS }), { scope: "public" })), []);
  });

  test("can be changed or cleared in place", () => {
    const patched = (set_basis) => applyPlaybookEvolutionPatch(entry({ basis: BASIS }), { set_basis }, { action: "REFINE", changeReason: "Read the source again.", todayIso: "2026-12-26" });
    assert.equal(patched("Example Ski compared its own numbers in 2021.").content.basis, "Example Ski compared its own numbers in 2021.");
    assert.equal("basis" in patched(null).content, false);
    assert.deepEqual(patched(7).issues.map((issue) => `${issue.code} ${issue.path}`), ["INVALID_TYPE patch.set_basis"]);
  });

  test("an edit that changes what it tells gets a reminder, unless the sentence changed with it", () => {
    const before = twoCases({ basis: "Example Ski ran a test in 2021, and Example Puzzle reported its own numbers in 2019." });
    const after = (patch, content = before) => {
      const res = applyPlaybookEvolutionPatch(content, patch, { action: "REINFORCE", changeReason: "Added what a new source found.", todayIso: "2026-12-26" });
      assert.equal(res.ok, true, JSON.stringify(res.issues));
      return reminders(check(res.content, { previousContent: content }));
    };
    const STALE = ["BASIS_NOT_UPDATED"];
    assert.deepEqual(after({ append_proof: [aCase("Example Photo")] }), STALE);
    assert.deepEqual(after({ update_proof: [{ index: 1, outcome: "cautionary" }] }), STALE);
    assert.deepEqual(after({ update_proof: [{ index: 0, product: "ski app" }] }), STALE);
    assert.deepEqual(after({ update_proof: [{ index: 0, when: "2020-11" }] }), STALE);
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
    assert.deepEqual(after({ append_proof: [aCase("Example Photo")], set_basis: "Three apps tried it." }), []);
    assert.deepEqual(after({ update_proof: [{ index: 0, takeaway: "Example Ski moved its paywall to the first screen." }] }), []);
    assert.deepEqual(after({ update_steps: [{ id: "s1", title: "Show the paywall early" }], set_tags: ["paywall", "onboarding"] }), []);
    // A page that no case quotes, such as a rule cited for a caution, is not what the sentence is about
    assert.deepEqual(after({ append_sources: [source("R3", { origin: "official_doc" })] }), []);
    // Clearing it asks for a new one, once
    assert.deepEqual(after({ set_basis: null, append_proof: [aCase("Example Photo")] }), ["MISSING_BASIS"]);
  });
});

describe("what product a case is about, and when it happened", () => {
  test("are optional: an entry without them is stored and rendered as before", () => {
    const res = validatePlaybookContent(entry(), { title: "Paywall", summary: "Show it.", scope: "private" });
    assert.equal(res.ok, true, JSON.stringify(res.issues));
    assert.deepEqual(Object.keys(res.content.proof[0]), ["subject", "outcome", "metric", "takeaway", "quotes"]);
  });

  test("are kept in both libraries, in files and in Markdown", () => {
    const told = twoCases({ basis: "Example Ski ran a test in 2021, and Example Puzzle reported its own numbers in 2019." });
    for (const scope of ["private", "public"]) {
      const res = validatePlaybookContent(told, { title: "When to ask", summary: "Two places to ask.", scope });
      assert.deepEqual(res.issues.filter((issue) => issue.severity === "error"), [], scope);
      assert.deepEqual(res.content.proof.map((item) => [item.product, item.when]), [["ski tracking app", undefined], ["daily word game", "2018"]]);
      const yaml = serializePlaybookYaml({ title: "When to ask", summary: "Two places.", content: res.content });
      assert.deepEqual(parsePlaybookYaml(yaml).content, JSON.parse(JSON.stringify(res.content)));
      // Without a word on when it happened there is no year: the source came out in 2021, and that is all it says
      const markdown = renderPlaybookMarkdown("When to ask", "Two places.", res.content);
      assert.match(markdown, /\*\*Example Ski\*\* \(ski tracking app, positive/);
      assert.match(markdown, /\*\*Example Puzzle\*\* \(daily word game, 2018, positive/);
    }
    assert.deepEqual(errors(entry({ proof: [aCase("Example Ski", { product: 7 })] })), ["INVALID_TYPE content.proof[0].product"]);
  });

  test("can be changed or cleared in place", () => {
    const patched = applyPlaybookEvolutionPatch(
      twoCases(),
      { update_proof: [{ index: 0, product: "ski app, paid yearly" }, { index: 1, product: null, when: null }] },
      { action: "REFINE", changeReason: "Checked the products.", todayIso: "2026-12-26" },
    );
    assert.equal(patched.ok, true, JSON.stringify(patched.issues));
    assert.equal(patched.content.proof[0].product, "ski app, paid yearly");
    assert.deepEqual(["product" in patched.content.proof[1], "when" in patched.content.proof[1]], [false, false]);
  });

  test("two ways that cannot be done at the same time are two playbooks: one has no list of options", () => {
    const args = (content) => ({ action: "create", title: "When to ask", summary: "Two ways.", content: { ...entry(), ...content } });
    assert.equal(validateToolArguments("save_my_playbook", args({})), null);
    for (const content of [{ options: [{ id: "a", label: "Before" }, { id: "b", label: "After" }] }, { proof: [aCase("Example Ski", { option: "a" })] }]) {
      assert.notEqual(validateToolArguments("save_my_playbook", args(content)), null);
    }
  });
});

describe("ideas in the public library", () => {
  const idea = (over = {}) =>
    entry({ knowledge_status: "idea", at_a_glance: undefined, basis: "Ann Author suggested it on Example Blog.", proof: [], how_to: { steps: [] }, why_it_works: ["Streaks bring people back."], ...over });

  test("pass with a source to check and something in the body", () => {
    assert.deepEqual(errors(idea(), "public"), []);
    assert.deepEqual(errors(idea({ basis: undefined }), "public"), []);
  });

  test("have no cases: whoever lists one hears that readers do not see it", () => {
    const listed = { proof: [aCase("Example Ski", { outcome: "reference", metric: undefined })] };
    const warned = (content, scope) =>
      validatePlaybookContent(content, { title: "Streaks", summary: "Count the days.", scope }).quality_report.warnings.map((issue) => issue.code).includes("IDEA_WITH_CASES");
    for (const scope of ["private", "public"]) {
      assert.deepEqual([warned(idea(), scope), warned(idea(listed), scope)], [false, true], scope);
      assert.equal(warned(entry({ ...listed, knowledge_status: "has_cases" }), scope), false);
    }
    assert.doesNotMatch(renderPlaybookMarkdown("Streaks", "Count the days.", idea(listed)), /Example Ski|Real examples/);
    // On a claim check they are the evidence, however little it proves yet
    const claim = entry({ ...listed, entry_kind: "claim_check", knowledge_status: "idea", at_a_glance: undefined, how_to: { steps: [] }, claim_verdict: { statement: "Ask early.", verdict: "insufficient_evidence", reasoning: "Nobody measured it." } });
    assert.equal(warned(claim, "private"), false);
    assert.match(renderPlaybookMarkdown("Ask early", "Nobody measured it.", claim), /## Evidence\n\n- \*\*Example Ski\*\*/);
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

describe("an official rule that a step follows", () => {
  const rules = (over = {}) => source("R2", { publisher: "Example Store", origin: "official_doc", ...over });
  const step = (caution) => ({ how_to: { steps: [{ id: "s1", title: "Build the paywall", caution }] } });
  const LINKED = step("Show the full price and how to cancel: [the store's subscription rules](R2) ask for both.");
  const checked = (content, scope) => validatePlaybookContent(content, { title: "When to ask for payment", summary: "Two places to ask.", scope });

  test("is linked there and needs no quote, in both libraries", () => {
    for (const status of ["has_cases", "proven"]) {
      for (const scope of ["private", "public"]) {
        const res = checked(entry({ ...LINKED, knowledge_status: status, sources: [source("R1"), rules()] }), scope);
        assert.deepEqual(res.issues.filter((issue) => issue.code !== "MISSING_BASIS" && issue.code !== "MISSING_CONDITIONS"), [], `${status} ${scope}`);
        assert.deepEqual(res.content.sources.map((item) => item.ref), ["R1", "R2"]);
      }
    }
    // Next to a real case it takes nothing away, and alone it leaves an idea
    assert.deepEqual(errors(entry({ ...LINKED, knowledge_status: "idea", proof: [], sources: [rules()] }), "public"), []);
    assert.equal(checked(entry({ ...LINKED, knowledge_status: "has_cases", proof: [], sources: [rules()] }), "private").content.knowledge_status, "idea");
  });

  test("needs none either as a report on how a rule stands now, where no quote can go", () => {
    const report = rules({ origin: "observed_external" });
    const places = {
      caution: LINKED,
      detail: { how_to: { steps: [{ id: "s1", title: "Build the paywall", detail: "Show the price as [the court asked](R2)." }] } },
      skip_if: { at_a_glance: { best_for: "Apps with a trial", skip_if: "Apps sold where [the store takes a fee](R2)" } },
    };
    for (const [place, over] of Object.entries(places)) {
      assert.deepEqual(errors(entry({ ...over, sources: [source("R1"), report] }), "public"), [], place);
    }
    const verdict = {
      entry_kind: "claim_check", knowledge_status: "has_cases", how_to: { steps: [] },
      claim_verdict: { statement: "The fee is gone.", verdict: "contradicted", reasoning: "It is not.", exceptions: "[A court paused it](R2) in one country." },
    };
    assert.deepEqual(errors(entry({ ...verdict, sources: [source("R1"), report] }), "public"), []);
  });

  test("still has to be quoted where a quote can go, or when nothing links to it", () => {
    const missing = "MISSING_QUOTES content.sources[1]";
    const report = rules({ origin: "author_claim" });
    const inCase = { proof: [aCase("Example Ski", { takeaway: "Its test won, as [another article](R2) says." })] };
    assert.deepEqual(errors(entry({ ...inCase, sources: [source("R1"), report] }), "public"), [missing]);
    assert.deepEqual(errors(entry({ sources: [source("R1"), rules()] }), "public"), [missing, "ORPHAN_SOURCE content.sources[1]"]);
    // Between backticks it is code, not a link
    assert.deepEqual(errors(entry({ ...step("Write `[the rules](R2)`."), sources: [source("R1"), rules()] }), "public"), [missing, "ORPHAN_SOURCE content.sources[1]"]);
    const said = checked(entry({ sources: [source("R1"), rules()] }), "public").issues.find((issue) => issue.code === "MISSING_QUOTES");
    assert.match(said.message, /A page that a step, a limit or the verdict rests on needs none: link it there, as in \[the store's rules\]\(R2\)\.$/);
  });

  test("settles a belief from among the cases, with its words", () => {
    const belief = (over = {}) => entry({
      entry_kind: "claim_check", how_to: { steps: [] },
      claim_verdict: { statement: "A price in small print is enough.", verdict: "contradicted", reasoning: "The store asks for it next to the button." },
      proof: [aCase("Example Store", { outcome: "cautionary", metric: undefined, takeaway: "Its rules ask for the full price next to the button.", quotes: quote("R2") })],
      sources: [rules()], ...over,
    });
    for (const scope of ["private", "public"]) assert.deepEqual(errors(belief(), scope), [], scope);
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
    assert.match(page, /## Opposing views\n\n- \*\*Ben Cole:\*\* People buy when they need it.*\n {2}- Quote \(R2\): "Trial starts went up\."/);
    for (const objections of [undefined, null, []]) {
      const none = validatePlaybookContent(entry({ objections }), { title: "Paywall", summary: "Show it.", scope: "private" });
      assert.deepEqual([none.ok, "objections" in none.content], [true, false]);
    }
    assert.doesNotMatch(renderPlaybookMarkdown("Paywall", "Show it.", entry()), /Opposing views/);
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

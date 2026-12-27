// A playbook written in English has no em dash in its own words. Saving or checking one that still has some brings
// back a reminder that names the fields, and never holds it back.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";

import { PLAYBOOK_REVIEW_CHECKLIST, validatePlaybookContent } from "../dist/browser.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const read = (path) => readFileSync(join(ROOT, path), "utf8");

const TITLE = "Let visitors play before they sign up";
const SUMMARY = "Drop the sign-up wall in front of the first round, and ask for an account when there is a score to keep.";
const entry = (over = {}) => ({
  entry_kind: "tactic",
  knowledge_status: "has_cases",
  tags: ["onboarding"],
  at_a_glance: { best_for: "Games whose first round takes a minute", skip_if: "Products with nothing to try" },
  basis: "Example Puzzle, a daily word game, reported its own numbers in 2026.",
  why_it_works: [],
  proof: [
    {
      subject: "Example Puzzle",
      product: "daily word game",
      outcome: "positive",
      takeaway: "Example Puzzle dropped its sign-up wall. Plays per visitor rose from 1.2 to 2.1.",
      quotes: [{ ref: "R1", text: "We dropped the wall \u2014 plays per visitor went from 1.2 to 2.1." }],
    },
  ],
  how_to: { steps: [{ title: "Open the first round to everyone", detail: "Keep the score in the browser." }] },
  sources: [
    {
      ref: "R1",
      title: "What we changed \u2014 and what we did not",
      author: "Ann Author \u2014 Example Puzzle",
      publisher: "Example Blog",
      url: "https://blog.example/wall",
      origin: "author_claim",
      published_at: "2026-05-01",
      verified_at: "2026-12-01",
      note: "Sells the game \u2014 mind the numbers.",
    },
  ],
  related: [],
  history: [],
  ...over,
});
const check = (content, over = {}) => validatePlaybookContent(content, { title: TITLE, summary: SUMMARY, scope: "private", ...over });
const dashes = (res) => res.quality_report.warnings.filter((issue) => issue.code === "EM_DASHES");
/** The fields the reminder names, in its own order. */
const named = (content, over) => {
  const [issue, ...more] = dashes(check(content, over));
  assert.equal(more.length, 0, "one reminder for the whole entry");
  return issue ? /own words: (.*?)\. Write none/.exec(issue.message)[1].split(", ") : [];
};

describe("em dashes in a playbook written in English", () => {
  test("are named by field, once for the whole entry, and hold nothing back", () => {
    const written = entry({
      at_a_glance: { best_for: "Games \u2014 the quick kind", skip_if: "Products with nothing to try \u2014 a tax form" },
      basis: "Example Puzzle \u2014 a daily word game \u2014 reported its own numbers in 2026.",
      proof: [{ ...entry().proof[0], takeaway: "It dropped its sign-up wall\u2014plays per visitor rose from 1.2 to 2.1\u2014but only 3\u20134% signed up.", caveat: "It cut its price that week \u2014 to $4.99." }],
      comparison_table: { columns: ["Week", "Plays"], rows: [{ cells: ["Before", "1.2"] }, { cells: ["After", "2.1 \u2014 a record"] }], quotes: entry().proof[0].quotes },
      how_to: {
        prerequisites: "A first round \u2014 however short",
        steps: [
          { title: "Open the first round to everyone \u2014 at once", detail: "Keep the score \u2014 in the browser.", caution: "Do not lose it \u2014 people leave.", examples: [{ kind: "compare", label: "Button", bad: "Sign up \u2014 it is free", good: "Save my score \u2014 free" }] },
        ],
      },
      objections: [{ by: "Ben", says: "It brings in people who never pay \u2014 at all.", quotes: entry().proof[0].quotes }],
      related: [{ id: "another", why: "Asks later \u2014 after a week." }],
    });
    for (const scope of ["private", "public"]) {
      const res = check(written, { scope, title: "Let visitors play \u2014 before they sign up", summary: `${SUMMARY} \u2014 always.` });
      assert.deepEqual(res.issues.filter((issue) => issue.severity === "error" && issue.code !== "REQUIRED_FIELD"), [], scope);
      assert.deepEqual(dashes(res).map((issue) => [issue.severity, issue.path]), [["warning", "title"]], scope);
    }
    assert.deepEqual(named(written, { title: "Let visitors play \u2014 before they sign up", summary: `${SUMMARY} \u2014 always.` }), [
      "title",
      "summary",
      "content.at_a_glance.best_for",
      "content.at_a_glance.skip_if",
      "content.basis (2)",
      "content.proof[0].takeaway (2)",
      "content.proof[0].caveat",
      "content.comparison_table.rows[1].cells[1]",
      "content.how_to.prerequisites",
      "content.how_to.steps[0].title",
      "content.how_to.steps[0].detail",
      "content.how_to.steps[0].caution",
      "content.how_to.steps[0].examples[0].bad",
      "content.how_to.steps[0].examples[0].good",
      "content.objections[0].says",
      "content.related[0].why",
    ]);
    const claim = { entry_kind: "claim_check", at_a_glance: { best_for: "Teams that report page views" }, how_to: { steps: [] }, claim_verdict: { statement: "Views mean growth \u2014 always", verdict: "contradicted", reasoning: "Sign-ups fell \u2014 views rose." } };
    assert.deepEqual(named(entry(claim)), ["content.claim_verdict.statement", "content.claim_verdict.reasoning"]);
  });

  test("do not count where the words are not the entry's own", () => {
    // The quote, the title and author of the source and the note for the AI all have one in `entry()`
    assert.deepEqual(named(entry()), []);
    const [aCase] = entry().proof;
    assert.deepEqual(named(entry({ proof: [{ ...aCase, subject: "Puzzle \u2014 The Daily Game" }] })), []);
    // Code, and the user's own words on a quick save
    assert.deepEqual(named(entry({ how_to: { steps: [{ title: "Print `a \u2014 b`", examples: [{ kind: "snippet", label: "Template", text: "title \u2014 site", style: "code" }] }] } })), []);
    assert.deepEqual(named(entry({ knowledge_status: "idea", proof: [], sources: [], basis: undefined, notes: "Try it \u2014 soon" })), []);
  });

  test("are not the short dash of a range, the hyphen of a word, or the lone dash of an empty cell", () => {
    const [aCase] = entry().proof;
    const ranges = entry({
      at_a_glance: { best_for: "Games priced at $4.99\u2013$7.99, for teams of 2-5" },
      proof: [{ ...aCase, takeaway: "Between 2025\u20132026 only 3\u20134% signed up, 1 \u2013 2 a day.", when: "2025-2026" }],
      comparison_table: { columns: ["Week", "Plays"], rows: [{ cells: ["Before", " \u2014 "] }, { cells: ["After", "2.1"] }], quotes: aCase.quotes },
    });
    assert.deepEqual(named(ranges), []);
  });

  test("are left alone in any other language", () => {
    const [aCase] = entry().proof;
    const told = (takeaway) => entry({ proof: [{ ...aCase, takeaway }] });
    const others = [
      ["Deja jugar antes de pedir una cuenta", "Quita el registro de la primera partida \u2014 y pide la cuenta al guardar.", "Quit\u00f3 el muro \u2014 y subieron las partidas."],
      ["Deixe jogar antes de pedir uma conta", "Tire o cadastro da primeira partida \u2014 e pe\u00e7a a conta depois.", "Tirou o cadastro \u2014 e as partidas subiram."],
      ["Erst spielen lassen, dann um ein Konto bitten", "Die erste Runde ist frei \u2014 das Konto kommt danach.", "Ohne Konto \u2014 in nur zwei Wochen."],
      // Chinese, with the name of an English product and an example in English
      ["\u5148\u8ba9\u4eba\u73a9 Example Puzzle\uff0c\u518d\u6ce8\u518c", "\u7b2c\u4e00\u5c40\u4e0d\u8981\u8d26\u53f7\u2014\u2014\u8981\u5b58\u5206\u6570\u65f6\u518d\u95ee\uff08Save and exit\uff09\u3002", "\u62ff\u6389\u6ce8\u518c\u5899 \u2014\u2014 \u6bcf\u4eba\u591a\u73a9\u4e00\u5c40\u3002"],
    ];
    for (const [title, summary, takeaway] of others) assert.deepEqual(named(told(takeaway), { title, summary }), [], title);
    // One letter of another script does not make an entry in English something else
    assert.deepEqual(named(told("Hire \u03c0-shaped people \u2014 early."), { title: "Hire \u03c0-shaped marketers with two deep skills" }), ["content.proof[0].takeaway"]);
  });

  test("are not worth a word on an entry that was replaced", () => {
    const replaced = { knowledge_status: "superseded", superseded: { at: "2026-12-20", reason: "Merged \u2014 a newer one covers it." } };
    assert.deepEqual(named(entry(replaced), { title: "Let visitors play \u2014 before they sign up" }), []);
  });

  test("come out the same way wherever the rule is written, and those places keep to it", () => {
    const skill = "plugin/skills/quietwinners-playbook";
    const rubric = read(`${skill}/references/playbook-rubric.md`);
    const brief = read(`${skill}/references/reviewer-brief.md`);
    const q8 = PLAYBOOK_REVIEW_CHECKLIST.questions.find((q) => q.question === "q8").prompt;
    const saving = read("tools/text/save_my_playbook.md");
    const editing = read("tools/text/update_my_playbook.md");
    for (const [name, text] of Object.entries({ rubric, brief, q8, saving, editing, agent: read("plugin/agents/playbook-reviewer.md") })) {
      assert.match(text, /em dash(?:es)?\b[\s\S]{0,260}?a comma, a colon, parentheses,? or two sentences/i, name);
      // What must not be touched is told in the same breath
      assert.match(text, /a comma, a colon, parentheses,? or two sentences[\s\S]{0,700}?quotes, [\s\S]{0,120}?names[\s\S]{0,160}?ranges/i, name);
    }
    for (const text of [rubric, q8]) assert.match(text, /whichever keeps the meaning[\s\S]*copy a case really used[\s\S]*a lone dash in a table cell/);
    assert.match(q8, /patch\.append_related/);
    // Taking them out is polish, which a reviewer skips unless told otherwise
    assert.match(brief, /skip optional polish, except em dashes in English \(`q8`\)/);
    assert.match(PLAYBOOK_REVIEW_CHECKLIST.method.join(" "), /do not add optional polish or bloat, except that em dashes in English all come out \(q8\)/);
    assert.match(read(`${skill}/SKILL.md`), /In English, what you write has no em dashes \(rubric \u00a74\)/);
    assert.match(read(`${skill}/references/editing-playbooks.md`), /`EM_DASHES` warning in `quality_report` names the fields/);
    // A cloud and a self-hosted description each, word for word the same
    for (const [text, rule] of [[saving, "No em dashes in English."], [editing, "In an English playbook nothing you write has an em dash"]]) assert.equal(text.split(rule).length - 1, 2, rule);
    // An agent writes the way its instructions are written: they have one only where they show what is meant
    const shown = /\(\u2014\)|`[^`\n]*\u2014[^`\n]*`|Wrong: Example Puzzle [^.]*?1\.2 to 2\.1\u2014[^.]*\./g;
    const files = ["SKILL.md", ...["playbook-rubric", "basis-and-fit", "batch-intake", "editing-playbooks", "library-tidy", "official-updates", "reviewer-brief", "teardown-handoff"].map((name) => `references/${name}.md`)];
    const texts = [...files.map((name) => [name, read(`${skill}/${name}`)]), ["checklist", JSON.stringify(PLAYBOOK_REVIEW_CHECKLIST)], ["save", saving], ["update", editing], ["verify", read("tools/text/verify_my_playbook.md")]];
    for (const [name, text] of texts) assert.doesNotMatch(text.replace(shown, ""), /\u2014/, name);
  });
});

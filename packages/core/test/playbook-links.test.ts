// What a linked playbook is to the one that links to it: kept, checked, changed on its own, and read in order.
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  applyPlaybookEvolutionPatch,
  extractPlaybookContentMeta,
  newPlaybookLinks,
  parsePlaybookYaml,
  playbookLinks,
  playbookSeeAlso,
  renderPlaybookMarkdown,
  serializePlaybookYaml,
  unknownLinkIssues,
  validatePlaybookContent,
} from "../dist/browser.js";

const link = (id, relation) => ({ id, why: `Why ${id}.`, ...(relation ? { relation } : {}) });
const entry = (related) => ({
  entry_kind: "tactic",
  knowledge_status: "idea",
  tags: ["onboarding"],
  notes: "Try it on one page first.",
  proof: [],
  sources: [],
  history: [{ at: "2026-12-01", action: "NEW", summary: "Created." }],
  ...(related ? { related } : {}),
});
const check = (related) => validatePlaybookContent(entry(related), { title: "Ask for a review", summary: "Ask a week later.", scope: "private" });
const wrong = (related) => check(related).issues.filter((issue) => issue.severity === "error").map((issue) => `${issue.code} ${issue.path}`);

describe("links between playbooks", () => {
  it("keeps what each one is, and takes a link without it as before", () => {
    const related = [link("a", "alternative"), link("b"), link("c", "prerequisite")];
    assert.deepEqual(check(related).content.related, related);
    assert.deepEqual(Object.keys(check([link("b")]).content.related[0]), ["id", "why"], "an old link gets no empty field");
    assert.deepEqual(check([{ ...link("b"), relation: null }]).content.related, [link("b")]);
    const yaml = serializePlaybookYaml({ title: "Ask", summary: "Ask later.", content: check(related).content });
    assert.deepEqual(parsePlaybookYaml(yaml).content.related, related);
  });

  it("says where a word it does not know stands", () => {
    for (const relation of ["before", "", 1, ["alternative"]]) {
      assert.deepEqual(wrong([link("a"), { ...link("b"), relation }]), ["INVALID_ENUM content.related[1].relation"], JSON.stringify(relation));
    }
  });

  it("reads the other side of the decision first, then other ways, what comes before and what follows, then the rest as they were added", () => {
    const related = [link("late"), link("next", "next_step"), link("plain"), link("first", "prerequisite"), link("other", "alternative"), link("instead", "either_or")];
    const ids = (links) => links.map((item) => item.id);
    assert.deepEqual(ids(playbookLinks({ related })), ["instead", "other", "first", "next", "late", "plain"]);
    assert.deepEqual(ids(related), ["late", "next", "plain", "first", "other", "instead"], "the entry itself stays as it is");
    const meta = extractPlaybookContentMeta(entry(related));
    assert.deepEqual([ids(meta.links), meta.related_ids], [["instead", "other", "first", "next", "late", "plain"], ids(related)]);
    // Only three fit next to a listed one, so the other side of the decision is never the one left out
    const titles = new Map(ids(related).map((id) => [id, `About ${id}`]));
    assert.deepEqual(playbookSeeAlso(meta.links, titles), [
      { id: "instead", relation: "either_or", title: "About instead" },
      { id: "other", relation: "alternative", title: "About other" },
      { id: "first", relation: "prerequisite", title: "About first" },
    ]);
  });

  it("reads an entry with no links, a broken one, or a word it does not know", () => {
    assert.deepEqual([playbookLinks(undefined), playbookLinks({}), playbookLinks({ related: "a" })], [[], [], []]);
    assert.deepEqual(playbookLinks({ related: [null, { why: "No id." }, { id: " a ", why: "Spaces." }, link("a", "next_step"), { ...link("b"), relation: "later" }] }), [
      { id: "a" },
      { id: "b" },
    ]);
  });

  const append = (before, ...links) =>
    applyPlaybookEvolutionPatch(before, { append_related: links }, { action: "REINFORCE", changeReason: "Linked the steps.", todayIso: "2026-12-26" });

  it("can be told later what a link is, with a reason to match, and takes new links after the ones it has", () => {
    const before = entry([link("a"), link("b"), link("d", "alternative")]);
    const res = append(before, { id: "b", why: "Another reason.", relation: "prerequisite" }, { id: "d", why: "One or the other.", relation: "either_or" }, link("c", "next_step"), link("e"));
    assert.equal(res.ok, true, JSON.stringify(res.issues));
    assert.deepEqual(res.content.related, [
      link("a"),
      { id: "b", why: "Another reason.", relation: "prerequisite" },
      { id: "d", why: "One or the other.", relation: "either_or" },
      link("c", "next_step"),
      link("e"),
    ]);
    assert.deepEqual(before.related, [link("a"), link("b"), link("d", "alternative")]);
    assert.deepEqual(wrong(res.content.related), []);
    for (const relation of ["later", ""]) {
      const unknown = append(before, { ...link("a"), relation });
      assert.deepEqual(wrong(unknown.content.related), ["INVALID_ENUM content.related[0].relation"], "caught when the entry is checked");
    }
  });

  it("gives a link a new reason on its own, and leaves what it is to this one alone", () => {
    const before = entry([link("a"), link("b", "prerequisite"), link("c")]);
    const res = append(before, { id: " a ", why: "Another reason." }, { id: "b", why: "It needs the list from there." });
    assert.equal(res.ok, true, JSON.stringify(res.issues));
    assert.deepEqual(res.content.related, [
      { id: "a", why: "Another reason." },
      { id: "b", why: "It needs the list from there.", relation: "prerequisite" },
      link("c"),
    ]);
    assert.deepEqual(Object.keys(res.content.related[0]), ["id", "why"], "a plain link stays one");
    assert.deepEqual(wrong(res.content.related), []);
  });

  it("never drops a reason without saying so: an empty one and a link named twice are sent back", () => {
    const before = entry([link("a"), link("b", "prerequisite")]);
    const problems = (...links) => {
      const res = append(before, ...links);
      assert.equal(res.ok, false, JSON.stringify(links));
      assert.deepEqual(before.related, [link("a"), link("b", "prerequisite")]);
      return res.issues.map((issue) => `${issue.code} ${issue.path}`);
    };
    for (const item of [{ id: "a" }, { id: "a", why: "" }, { id: "b", why: "  " }, { id: "b", why: "", relation: "next_step" }, { id: "a", relation: "alternative" }]) {
      assert.deepEqual(problems(item), ["REQUIRED_FIELD patch.append_related[0].why"], JSON.stringify(item));
    }
    assert.deepEqual(problems({ id: "a", why: "One." }, { id: "a", why: "Two." }), ["DUPLICATE_REF patch.append_related[1].id"]);
    assert.deepEqual(problems(link("c"), { ...link("c"), relation: "next_step" }), ["DUPLICATE_REF patch.append_related[1].id"]);
    // A new link with no reason is caught with the rest of the entry, as before
    assert.deepEqual(wrong(append(before, { id: "c", why: "" }).content.related), ["REQUIRED_FIELD content.related[2]"]);
  });

  it("takes no new link in a review, and names the ones there are", () => {
    const review = (before, ...links) =>
      applyPlaybookEvolutionPatch(before, { append_related: links }, { action: "REFINE", changeReason: "Checked.", todayIso: "2026-12-26", recordHistory: false });
    const before = entry([link("a"), link("b", "prerequisite")]);
    const res = review(before, { id: "a", why: "Another reason." }, link("bb"));
    assert.equal(res.ok, false);
    assert.deepEqual(res.issues.map((issue) => `${issue.code} ${issue.path}`), ["UNKNOWN_LINK patch.append_related[1].id"]);
    assert.match(res.issues[0].message, /no link to "bb".*\(a, b\)/);
    assert.match(review(entry(), link("a")).issues[0].message, /\(none\)/);
    assert.deepEqual(review(before, { id: "a", why: "Another reason." }).content.related, [{ id: "a", why: "Another reason." }, link("b", "prerequisite")]);
    assert.deepEqual(append(before, link("bb")).content.related.map((item) => item.id), ["a", "b", "bb"], "an edit still can");
  });

  it("picks out the links a call brings in, and says where one that leads nowhere stands", () => {
    const had = entry([link("a"), link("b")]);
    const patch = { set_related: [link("b"), link(" c ")], append_related: [link("a"), null, { why: "No id." }, link("d")] };
    const brought = newPlaybookLinks({ content: { related: [link("e"), link("a")] }, patch }, had);
    assert.deepEqual(brought, [
      { id: "e", path: "content.related[0].id" },
      { id: "c", path: "patch.set_related[1].id" },
      { id: "d", path: "patch.append_related[3].id" },
    ]);
    assert.deepEqual([newPlaybookLinks({}, had), newPlaybookLinks({ content: "a", patch: {} }, null), newPlaybookLinks({ content: { related: "a" } }, undefined)], [[], [], []]);
    const [issue] = unknownLinkIssues(brought.slice(2));
    assert.deepEqual([issue.severity, issue.code, issue.path], ["error", "UNKNOWN_LINK", "patch.append_related[3].id"]);
    assert.match(issue.message, /"d"/);
  });

  it("says it in the text of the page, and leaves the text of old links alone", () => {
    const lines = (related) => renderPlaybookMarkdown("Ask", "Ask later.", check(related).content).split("\n").filter((line) => line.startsWith("- `"));
    assert.deepEqual(lines([link("a"), link("b")]), ["- `a`: Why a.", "- `b`: Why b."]);
    assert.deepEqual(lines([link("a"), link("b", "next_step"), link("c", "prerequisite"), link("d", "alternative"), link("e", "either_or")]), [
      "- `e` (one or the other): Why e.",
      "- `d` (another way): Why d.",
      "- `c` (needed first): Why c.",
      "- `b` (can follow): Why b.",
      "- `a`: Why a.",
    ]);
  });
});

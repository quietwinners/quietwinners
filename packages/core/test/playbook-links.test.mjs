// What a linked playbook is to the one that links to it: kept, checked, changed on its own, and read in order.
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  applyPlaybookEvolutionPatch,
  extractPlaybookContentMeta,
  parsePlaybookYaml,
  playbookLinks,
  playbookSeeAlso,
  renderPlaybookMarkdown,
  serializePlaybookYaml,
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

  it("can be told later what a link is, with a reason to match, and stays as it is otherwise", () => {
    const before = entry([link("a"), link("b")]);
    const res = applyPlaybookEvolutionPatch(
      before,
      { append_related: [{ id: "b", why: "Another reason.", relation: "prerequisite" }, { id: "a", why: "Another reason." }, link("c", "next_step")] },
      { action: "REINFORCE", changeReason: "Linked the steps.", todayIso: "2026-12-26" },
    );
    assert.equal(res.ok, true, JSON.stringify(res.issues));
    assert.deepEqual(res.content.related, [link("a"), { id: "b", why: "Another reason.", relation: "prerequisite" }, link("c", "next_step")]);
    assert.deepEqual(before.related, [link("a"), link("b")]);
    assert.deepEqual(wrong(res.content.related), []);
    const unknown = applyPlaybookEvolutionPatch(before, { append_related: [{ ...link("a"), relation: "later" }] }, { action: "REINFORCE", changeReason: "Linked it.", todayIso: "2026-12-26" });
    assert.deepEqual(wrong(unknown.content.related), ["INVALID_ENUM content.related[0].relation"], "caught when the entry is checked");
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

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
  conflicts: [],
  history: [{ at: "2026-12-01", action: "NEW", summary: "Created." }],
  ...(related ? { related } : {}),
});
const check = (related) => validatePlaybookContent(entry(related), { title: "Ask for a review", summary: "Ask a week later.", scope: "private" });
const wrong = (related) => check(related).issues.filter((issue) => issue.severity === "error").map((issue) => `${issue.code} ${issue.path}`);

describe("links between playbooks", () => {
  it("keeps what each one is, and takes a link without it as before", () => {
    const related = [link("a", "see_also"), link("b"), link("c", "prerequisite")];
    assert.deepEqual(check(related).content.related, related);
    assert.deepEqual(Object.keys(check([link("b")]).content.related[0]), ["id", "why"], "an old link gets no empty field");
    assert.deepEqual(check([{ ...link("b"), relation: null }]).content.related, [link("b")]);
    const yaml = serializePlaybookYaml({ title: "Ask", summary: "Ask later.", content: check(related).content });
    assert.deepEqual(parsePlaybookYaml(yaml).content.related, related);
  });

  it("says where a word it does not know stands", () => {
    for (const relation of ["before", "", 1, ["see_also"]]) {
      assert.deepEqual(wrong([link("a"), { ...link("b"), relation }]), ["INVALID_ENUM content.related[1].relation"], JSON.stringify(relation));
    }
  });

  it("reads what comes first at the top, then what follows, then the rest as they were added", () => {
    const related = [link("late", "same_source"), link("next", "next_step"), link("plain"), link("first", "prerequisite"), link("also", "see_also")];
    const ids = (links) => links.map((item) => item.id);
    assert.deepEqual(ids(playbookLinks({ related })), ["first", "next", "late", "plain", "also"]);
    assert.deepEqual(ids(related), ["late", "next", "plain", "first", "also"], "the entry itself stays as it is");
    const meta = extractPlaybookContentMeta(entry(related));
    assert.deepEqual([ids(meta.links), meta.related_ids], [["first", "next", "late", "plain", "also"], ids(related)]);
    // Only three fit next to a listed one, so the ones to do first are never the ones left out
    const titles = new Map(ids(related).map((id) => [id, `About ${id}`]));
    assert.deepEqual(playbookSeeAlso(meta.links, titles), [
      { id: "first", relation: "prerequisite", title: "About first" },
      { id: "next", relation: "next_step", title: "About next" },
      { id: "late", relation: "same_source", title: "About late" },
    ]);
  });

  it("reads an entry with no links, a broken one, or a word it does not know", () => {
    assert.deepEqual([playbookLinks(undefined), playbookLinks({}), playbookLinks({ related: "a" })], [[], [], []]);
    assert.deepEqual(playbookLinks({ related: [null, { why: "No id." }, { id: " a ", why: "Spaces." }, link("a", "next_step"), { ...link("b"), relation: "later" }] }), [
      { id: "a" },
      { id: "b" },
    ]);
  });

  it("can be told later what a link is, without touching its reason", () => {
    const before = entry([link("a"), link("b")]);
    const res = applyPlaybookEvolutionPatch(
      before,
      { append_related: [{ id: "b", why: "Another reason.", relation: "prerequisite" }, { id: "a", why: "Another reason." }, link("c", "next_step")] },
      { action: "REINFORCE", changeReason: "Linked the steps.", todayIso: "2026-12-26" },
    );
    assert.equal(res.ok, true, JSON.stringify(res.issues));
    assert.deepEqual(res.content.related, [link("a"), link("b", "prerequisite"), link("c", "next_step")]);
    assert.deepEqual(before.related, [link("a"), link("b")]);
    assert.deepEqual(wrong(res.content.related), []);
    const unknown = applyPlaybookEvolutionPatch(before, { append_related: [{ ...link("a"), relation: "later" }] }, { action: "REINFORCE", changeReason: "Linked it.", todayIso: "2026-12-26" });
    assert.deepEqual(wrong(unknown.content.related), ["INVALID_ENUM content.related[0].relation"], "caught when the entry is checked");
  });

  it("says it in the text of the page, and leaves the text of old links alone", () => {
    const lines = (related) => renderPlaybookMarkdown("Ask", "Ask later.", check(related).content).split("\n").filter((line) => line.startsWith("- `"));
    assert.deepEqual(lines([link("a"), link("b")]), ["- `a`: Why a.", "- `b`: Why b."]);
    assert.deepEqual(lines([link("a"), link("b", "next_step"), link("c", "prerequisite"), link("d", "same_source"), link("e", "see_also")]), [
      "- `c` (do this first): Why c.",
      "- `b` (do this next): Why b.",
      "- `a`: Why a.",
      "- `d` (same source): Why d.",
      "- `e` (see also): Why e.",
    ]);
  });
});

// A playbook source without a title: saved as it is, never made up, and readable wherever the entry shows.
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  applyPlaybookEvolutionPatch,
  parsePlaybookYaml,
  renderPlaybookMarkdown,
  serializePlaybookYaml,
  validatePlaybookContent,
  validateToolArguments,
} from "../dist/browser.js";

const SOURCE = {
  ref: "R1",
  title: "How one game spread",
  author: "Sam Example",
  publisher: "Example Weekly",
  url: "https://weekly.example/game",
  evidence_level: "L4",
  origin: "author_claim",
  published_at: "2026-12-01",
  verified_at: "2026-12-20",
};
const { title: _title, ...UNTITLED } = SOURCE;

const content = (...sources) => ({
  entry_kind: "tactic",
  knowledge_status: "draft",
  evidence_level: "L4",
  tags: [],
  why_it_works: ["People paste their score into group chats."],
  sources,
});
const check = (source) =>
  validatePlaybookContent(content(source), { title: "Scores to paste", summary: "One line.", scope: "private" });
const errorsOf = (issues) => issues.filter(({ severity }) => severity === "error").map(({ code, path }) => `${code} ${path}`);

describe("a source without a title", () => {
  it("is saved without one, however the empty title was sent", () => {
    for (const source of [UNTITLED, ...[null, "", "   "].map((title) => ({ ...UNTITLED, title }))]) {
      const result = check(source);
      assert.deepEqual(errorsOf(result.issues), [], JSON.stringify(source));
      assert.equal("title" in result.content.sources[0], false, JSON.stringify(source));
      assert.equal(result.content.sources[0].publisher, "Example Weekly");
    }
    assert.equal(check(SOURCE).content.sources[0].title, SOURCE.title);
    assert.deepEqual(errorsOf(check({ ...UNTITLED, title: 7 }).issues), ["INVALID_TYPE content.sources[0].title"]);
  });

  it("is taken by the tools that save, change and check an entry", () => {
    const calls = [
      ["save_my_playbook", { action: "create", title: "Scores to paste", summary: "One line.", content: content(UNTITLED) }],
      [
        "update_my_playbook",
        {
          action: "evolve",
          private_playbook_id: "pb_1",
          base_version: 1,
          evolution_action: "REINFORCE",
          change_type: "addition",
          change_reason: "Another case",
          patch: { append_sources: [{ ...UNTITLED, ref: "R2" }], update_sources: [{ ref: "R1", title: null }] },
        },
      ],
      [
        "verify_my_playbook",
        {
          action: "submit",
          private_playbook_id: "pb_1",
          review_token: "token",
          checks: [],
          patch: { append_sources: [{ ...UNTITLED, title: null, ref: "R2" }], update_sources: [{ ref: "R1", title: null }] },
        },
      ],
    ];
    for (const [tool, args] of calls) {
      const problems = (validateToolArguments(tool, args) ?? []).filter(({ path }) => path.includes("sources"));
      assert.deepEqual(problems, [], tool);
    }
  });

  it("can lose a title that was made up, and get the real one later", () => {
    const options = { action: "REFINE", changeReason: "Fix the source", todayIso: "2026-12-20T00:00:00Z" };
    const saved = check(SOURCE).content;
    const cleared = applyPlaybookEvolutionPatch(saved, { update_sources: [{ ref: "R1", title: null }] }, options);
    assert.equal(cleared.ok, true, JSON.stringify(cleared));
    assert.equal("title" in cleared.content.sources[0], false);
    assert.deepEqual(errorsOf(check(cleared.content.sources[0]).issues), []);
    const named = applyPlaybookEvolutionPatch(cleared.content, { update_sources: [{ ref: "R1", title: "Real title" }] }, options);
    assert.equal(named.content.sources[0].title, "Real title");
  });

  it("reads well in Markdown, and leaves a titled source as it was", () => {
    const sourceLine = (source) =>
      renderPlaybookMarkdown("Scores to paste", "One line.", check(source).content)
        .split("\n")
        .find((line) => line.startsWith("- **[R1]**"));
    const rest = "Sam Example (Example Weekly, L4/author_claim, published 2026-12-01, verified 2026-12-20) | https://weekly.example/game";
    assert.equal(sourceLine(UNTITLED), `- **[R1]** ${rest}`);
    assert.equal(sourceLine(SOURCE), `- **[R1]** How one game spread - ${rest}`);
  });

  it("survives being written to a file and read back", () => {
    const doc = { title: "Scores to paste", summary: "One line.", content: check(UNTITLED).content };
    const back = parsePlaybookYaml(serializePlaybookYaml(doc));
    assert.deepEqual(back.content.sources, doc.content.sources);
  });
});

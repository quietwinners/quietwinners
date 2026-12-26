// Where a playbook's evidence comes from, as every tool that lists or opens a playbook says it: the sentence its
// author wrote, the facts behind it, and the fields those come from (what product a case is about, the options
// of a choice) kept in the user's own files.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";

import { validateToolArguments, validateToolResult } from "@quietwinners/core";

import { createLocalRuntime } from "../dist/index.js";

const source = {
  ref: "R1",
  title: "Where we ask for payment",
  author: "Example team",
  publisher: "Example Ski",
  url: "https://ski.example/paywall",
  origin: "controlled_test",
  published_at: "2021-03-02",
  verified_at: "2026-12-20",
};
const PLAIN = {
  entry_kind: "tactic",
  knowledge_status: "has_cases",
  tags: ["onboarding"],
  basis: "Example Puzzle, a daily word game, does this.",
  proof: [
    {
      subject: "Example Puzzle",
      outcome: "reference",
      takeaway: "Example Puzzle lets visitors finish a round before it asks for an account.",
      quotes: [{ ref: "R1", text: "Visitors can finish a round first." }],
    },
  ],
  sources: [source],
};
const CHOICE = {
  entry_kind: "tactic",
  knowledge_status: "has_cases",
  tags: ["paywall"],
  options: [
    { id: "before", label: "Ask before the first win" },
    { id: "after", label: "Ask after it" },
  ],
  proof: [
    {
      subject: "Example Ski",
      site: "ski.example",
      product: "ski tracking app, subscription",
      outcome: "positive",
      option: "before",
      takeaway: "Example Ski asked for payment before the first run and more people started a trial.",
      quotes: [{ ref: "R1", text: "More people started a trial." }],
    },
  ],
  sources: [source],
};

describe("where the evidence of a playbook comes from, over the tools", () => {
  const dir = mkdtempSync(join(tmpdir(), "qw-evidence-"));
  let rt;
  before(() => {
    rt = createLocalRuntime({
      dbPath: join(dir, "quietwinners.db"),
      playbooksDir: join(dir, "playbooks"),
      now: () => new Date("2026-12-26T08:00:00.000Z"),
    });
  });
  after(() => {
    rt.close();
    rmSync(dir, { recursive: true, force: true });
  });

  const call = async (tool, args) => {
    assert.equal(validateToolArguments(tool, args), null, `${tool}: ${JSON.stringify(validateToolArguments(tool, args))}`);
    const { value } = await rt.dispatch(tool, args);
    assert.equal(validateToolResult(tool, value), null, JSON.stringify(validateToolResult(tool, value)));
    return value;
  };
  const save = async (title, content) =>
    (await call("save_my_playbook", { action: "create", title, summary: `${title}.`, content })).private_playbook_id;
  const file = (id) => readFileSync(join(dir, "playbooks", `${id.replace(/^local_pb_/, "")}.yaml`), "utf8");

  it("comes with every list, search and read, the same each time", async () => {
    const id = await save("Let visitors play first", PLAIN);
    const evidence = {
      level: "has_cases",
      cases: [{ subject: "Example Puzzle", outcome: "reference", origin: "controlled_test", year: 2021 }],
      case_count: 1,
    };
    const mine = (value) => value.find((item) => item.private_playbook_id === id);
    const says = ({ basis, evidence: facts }) => ({ basis, evidence: facts });
    const expected = { basis: PLAIN.basis, evidence };
    const listed = await call("get_my_playbooks", {});
    assert.deepEqual(says(mine(listed.playbooks)), expected);
    const read = await call("get_my_playbooks", { private_playbook_id: id });
    assert.deepEqual([says(read.playbook), says(read.playbooks[0])], [expected, expected]);
    const found = await call("search_playbooks", { mode: "list", include_private: true });
    assert.deepEqual(says(mine(found.private_playbooks)), expected);
    const official = await call("search_playbooks", { mode: "list" });
    assert.deepEqual(says(official.playbooks[0]), expected);
    const opened = await call("get_playbook", { playbook_id: official.playbooks[0].playbook_id, fields: ["how_to"] });
    assert.deepEqual([opened.playbook.content.basis, opened.playbook.evidence], [PLAIN.basis, evidence], "a trimmed read still says it");
    const dedup = await call("get_my_playbooks", { mode: "dedup" });
    for (const key of ["basis", "evidence"]) assert.equal(key in mine(dedup.playbooks), false, "the short list for duplicates stays short");
  });

  it("says in every list and search which products a playbook suits and which not", async () => {
    const at_a_glance = { best_for: "Tools for businesses", skip_if: "Products in season, such as gifts: ads only cost more" };
    const id = await save("Keep ads on over the holidays", { ...PLAIN, at_a_glance });
    const mine = (value) => value.find((item) => item.private_playbook_id === id);
    const says = ({ best_for, skip_if }) => ({ best_for, skip_if });
    assert.deepEqual(says(mine((await call("get_my_playbooks", {})).playbooks)), at_a_glance);
    assert.deepEqual(says((await call("get_my_playbooks", { private_playbook_id: id })).playbook), at_a_glance);
    const search = (over) => call("search_playbooks", { mode: "list", query: "holidays", ...over });
    assert.deepEqual(says(mine((await search({ include_private: true })).private_playbooks)), at_a_glance);
    assert.deepEqual((await search()).playbooks.map(says), [at_a_glance]);
  });

  it("reminds whoever changes the cases that the sentence was left as it was, and saves all the same", async () => {
    const basisWarnings = (value) => value.quality_report.warnings.filter((issue) => issue.path === "content.basis").map((issue) => issue.code);
    const saved = await call("save_my_playbook", { action: "create", title: "Ask for an account late", summary: "Late.", content: PLAIN });
    assert.deepEqual(basisWarnings(saved), []);
    const id = saved.private_playbook_id;
    const added = { subject: "Example Forms", product: "form builder", outcome: "reference", takeaway: "Example Forms asks for an account when a form is published.", quotes: [{ ref: "R1", text: "You sign up when you publish." }] };
    const edit = async (patch) =>
      call("update_my_playbook", {
        action: "evolve",
        private_playbook_id: id,
        base_version: (await call("get_my_playbooks", { private_playbook_id: id })).playbook.base_version,
        evolution_action: "REINFORCE",
        change_type: "addition",
        change_reason: "Found another one.",
        patch,
      });
    assert.deepEqual(basisWarnings(await edit({ append_proof: [added] })), ["BASIS_NOT_UPDATED"]);
    const both = "Example Puzzle, a daily word game, and Example Forms, a form builder, both do this.";
    assert.deepEqual(basisWarnings(await edit({ set_basis: both })), []);
    assert.match(file(id), new RegExp(`basis: "?${both}`));
    assert.deepEqual(basisWarnings(await edit({ update_proof: [{ index: 1, takeaway: "Example Forms asks for an account at the end." }] })), []);

    const copy = await call("update_my_playbook", {
      action: "fork",
      source_playbook_id: id.replace(/^local_pb_/, ""),
      title: "Ask for an account last",
      change_type: "addition",
      change_reason: "One more case.",
      patch: { append_proof: [{ ...added, subject: "Example Mail", product: "newsletter tool" }] },
    });
    assert.deepEqual(basisWarnings(copy), ["BASIS_NOT_UPDATED"]);
  });

  it("keeps the product of a case and the options of a choice in the file, and changes them one by one", async () => {
    const id = await save("When to ask for payment", CHOICE);
    assert.match(file(id), /product: "?ski tracking app, subscription/);
    assert.match(file(id), /option: before/);
    const read = async () => (await call("get_my_playbooks", { private_playbook_id: id })).playbook;
    const first = await read();
    assert.deepEqual(first.content.options, CHOICE.options);
    assert.equal(first.content.proof[0].product, "ski tracking app, subscription");
    const told = ({ evidence }) => evidence.cases.map((item) => [item.subject, item.product, item.option]);
    assert.deepEqual(told(first), [["Example Ski", "ski tracking app, subscription", "Ask before the first win"]]);

    const edit = async (patch) =>
      call("update_my_playbook", {
        action: "evolve",
        private_playbook_id: id,
        base_version: (await read()).base_version,
        evolution_action: "REFINE",
        change_type: "correction",
        change_reason: "Read the post again.",
        patch,
      });
    await edit({ update_proof: [{ index: 0, product: "ski app", option: "after" }] });
    assert.deepEqual(told(await read()), [["Example Ski", "ski app", "Ask after it"]]);
    await assert.rejects(edit({ set_options: [{ id: "early", label: "Early" }, { id: "late", label: "Late" }] }), /UNKNOWN_OPTION/);
    await edit({ set_options: null });
    const plain = await read();
    assert.deepEqual([plain.content.options, plain.content.proof[0].option], [undefined, undefined]);
    assert.deepEqual(told(plain), [["Example Ski", "ski app", undefined]]);
  });

  it("a note without any structure is the owner's own idea", async () => {
    writeFileSync(join(dir, "playbooks", "streaks.md"), "---\ntitle: Try a streak counter\ntags: [retention]\n---\n\nPeople may come back so they do not lose a run.\n");
    const found = await call("search_playbooks", { mode: "list" });
    const row = found.playbooks.find((item) => item.playbook_id === "streaks");
    assert.deepEqual(row.evidence, { level: "idea", from_owner: true });
    rmSync(join(dir, "playbooks", "streaks.md"));
  });

  it("says who argues against an idea once that is on record, and keeps it an idea", async () => {
    const quotes = (ref, text) => [{ ref, text }];
    const id = await save("Add a streak counter", {
      entry_kind: "tactic",
      knowledge_status: "idea",
      tags: ["retention"],
      why_it_works: ["People come back so they do not lose a run they have built up."],
      why_it_works_quotes: quotes("R1", "Nobody wants to lose a streak."),
      sources: [{ ...source, author: "Ann", publisher: "Ann's Letter", origin: "author_claim" }],
    });
    const read = async () => (await call("get_my_playbooks", { private_playbook_id: id })).playbook;
    assert.deepEqual((await read()).evidence.proposed_by, [{ author: "Ann", publisher: "Ann's Letter" }]);
    await call("update_my_playbook", {
      action: "evolve",
      private_playbook_id: id,
      base_version: 1,
      evolution_action: "REINFORCE",
      change_type: "addition",
      change_reason: "Read a post that disagrees.",
      patch: {
        append_sources: [{ ...source, ref: "R2", author: "Ben", publisher: "Ben's Notes", url: "https://ben.example/streaks", origin: "author_claim" }],
        add_conflicts: [
          {
            side_a: "A streak brings people back.",
            side_b: "A broken streak drives them away.",
            side_a_quotes: quotes("R1", "Nobody wants to lose a streak."),
            side_b_quotes: quotes("R2", "The day the streak broke was the day I left."),
            open_question: "Do more people stay for the streak than leave when it breaks?",
          },
        ],
      },
    });
    const after = await read();
    assert.deepEqual([after.knowledge_status, after.evidence.proposed_by, after.evidence.opposed_by], ["idea", [{ author: "Ann", publisher: "Ann's Letter" }], [{ author: "Ben", publisher: "Ben's Notes" }]]);
    assert.deepEqual([after.evidence.proposed_count, after.evidence.opposed_count], [1, 1]);
  });

  it("brings the playbooks a playbook links to along with every read, unless told not to", async () => {
    const first = await save("Send the receipt right away", PLAIN);
    const second = await save("Ask for a review a week later", {
      ...PLAIN,
      related: [
        { id: first, why: "Its receipt is where the request goes." },
        { id: "local_pb_gone", why: "Not there any more." },
      ],
    });
    const linked = { id: first, storage: "local", title: "Send the receipt right away", summary: "Send the receipt right away.", tags: ["onboarding"], knowledge_status: "has_cases", why: "Its receipt is where the request goes." };
    const opened = second.replace(/^local_pb_/, "");
    assert.deepEqual((await call("get_my_playbooks", { private_playbook_id: second })).related_playbooks, [linked]);
    assert.deepEqual((await call("get_playbook", { playbook_id: opened })).related_playbooks, [linked]);
    assert.deepEqual((await call("get_playbook", { playbook_ids: [opened] })).playbooks[0].related_playbooks, [linked]);
    assert.deepEqual((await call("get_my_playbooks", { private_playbook_id: first })).related_playbooks, []);
    // A file written by hand without the field links to nothing
    writeFileSync(join(dir, "playbooks", "by-hand.yaml"), "title: By hand\nsummary: Written by hand.\ncontent:\n  entry_kind: tactic\n  knowledge_status: idea\n  notes: Try it.\n");
    assert.deepEqual((await call("get_playbook", { playbook_id: "by-hand" })).related_playbooks, []);
    for (const [tool, args] of [["get_my_playbooks", { private_playbook_id: second }], ["get_playbook", { playbook_id: opened }]]) {
      assert.equal("related_playbooks" in (await call(tool, { ...args, include_related: false })), false, tool);
    }
  });

  it("follows a link by file name too, and none to a playbook that was archived or replaced", async () => {
    const kept = await save("Offer a yearly plan", PLAIN);
    const archived = await save("Offer a weekly plan", PLAIN);
    const replaced = await save("Offer a lifetime plan", PLAIN);
    const id = await save("Show the plans side by side", {
      ...PLAIN,
      related: [
        { id: kept.replace(/^local_pb_/, ""), why: "One of the plans to show." },
        { id: archived, why: "Another one." },
        { id: replaced, why: "A third." },
      ],
    });
    const linked = async () => {
      const mine = await call("get_my_playbooks", { private_playbook_id: id });
      const opened = await call("get_playbook", { playbook_id: id.replace(/^local_pb_/, "") });
      assert.deepEqual(opened.related_playbooks, mine.related_playbooks);
      return mine.related_playbooks.map((item) => item.id);
    };
    assert.deepEqual(await linked(), [kept, archived, replaced]);
    await call("update_my_playbook", { action: "archive", private_playbook_id: archived, base_version: 1, archived: true, change_reason: "Tried it once." });
    await call("update_my_playbook", { action: "evolve", private_playbook_id: replaced, base_version: 1, evolution_action: "SUPERSEDE", change_type: "correction", change_reason: "The yearly plan took its place.", patch: {} });
    assert.deepEqual(await linked(), [kept]);
  });

  it("opens a linked playbook by the id the link gives", async () => {
    const id = await save("Ask for one word", PLAIN);
    writeFileSync(join(dir, "playbooks", "renamed.yaml"), "private_playbook_id: local_pb_named-in-the-file\ntitle: Named in the file\nsummary: Its file is called something else.\ncontent:\n  entry_kind: tactic\n  knowledge_status: idea\n  notes: Try it.\n");
    for (const [open, title] of [[id, "Ask for one word"], ["local_pb_named-in-the-file", "Named in the file"]]) {
      assert.equal((await call("get_playbook", { playbook_id: open })).playbook.title, title);
      assert.deepEqual((await call("get_playbook", { playbook_ids: [open] })).playbooks.map((item) => item.playbook.title), [title]);
    }
    await assert.rejects(call("get_playbook", { playbook_id: "local_pb_gone" }), /PLAYBOOK_NOT_FOUND|was found in/);
    assert.deepEqual((await call("get_playbook", { playbook_ids: [id, "local_pb_gone"] })).not_found_ids, ["local_pb_gone"]);
  });
});

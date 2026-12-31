// From the titles under a tag to a card: choosing a playbook without opening every one.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";

import { PLAYBOOK_ANSWER_CHARS, toolResultText, validateToolArguments, validateToolResult, writeIndexCursor } from "@quietwinners/core";

import { createLocalRuntime } from "../dist/index.js";

const fileOf = (id) => id.replace(/^local_pb_/, "");

describe("choosing among the user's own playbooks", () => {
  const dir = mkdtempSync(join(tmpdir(), "qw-playbook-index-"));
  const ids = {};
  let rt;
  let project;

  const call = async (tool, args) => {
    assert.equal(validateToolArguments(tool, args), null, `${tool}: ${JSON.stringify(validateToolArguments(tool, args))}`);
    const { value, next } = await rt.dispatch(tool, args);
    assert.equal(validateToolResult(tool, value), null, JSON.stringify(validateToolResult(tool, value)));
    assert.ok(toolResultText(undefined, value).length <= PLAYBOOK_ANSWER_CHARS);
    return { ...value, hints: (next ?? []).map((step) => step.hint) };
  };
  const save = async (title, content = {}, extra = {}) => {
    const { private_playbook_id: id } = await call("save_my_playbook", {
      action: "create",
      title,
      summary: `${title}.`,
      content: { entry_kind: "tactic", knowledge_status: "idea", tags: ["paywall"], notes: "Try it on one page first.", ...content },
      ...extra,
    });
    return id;
  };
  const refused = async (tool, args) => {
    const error = await rt.dispatch(tool, args).then(() => assert.fail(`${JSON.stringify(args)} went through`), (e) => e);
    assert.equal(error.code, "INVALID_ARGUMENTS");
    return error.data.fields.map((field) => field.path);
  };

  before(async () => {
    rt = createLocalRuntime({
      dbPath: join(dir, "quietwinners.db"),
      playbooksDir: join(dir, "playbooks"),
      now: () => new Date("2026-12-26T08:00:00.000Z"),
    });
    ids.late = await save("Ask for payment after the first win", { tags: ["onboarding", "paywall"] });
    ids.early = await save("Ask for payment before the first use", {
      knowledge_status: "has_cases",
      at_a_glance: { best_for: "Apps people come to with one job in mind.", skip_if: "Tools a team has to try together." },
      basis: "A photo app compared both in 2025 and kept this one.",
      conditions: { budget: "zero_budget", team_size: "solo" },
      proof: [{ subject: "A photo app", outcome: "positive", takeaway: "It kept the paywall in front." }],
      how_to: { prerequisites: "A price people have seen before.", steps: [{ title: "Put the offer first" }] },
      objections: [{ by: "A designer", says: "People leave before they see what it does." }],
      related: [{ id: ids.late, why: "Suits a product that has to prove itself first.", relation: "either_or" }],
    });
    ids.myth = await save("Hiding the close button does not raise revenue", {
      entry_kind: "claim_check",
      claim_verdict: { statement: "Hiding the close button raises revenue.", verdict: "insufficient_evidence", reasoning: "Nobody has shown it." },
    });
    ids.other = await save("Send the receipt right away", { tags: ["billing"] });
    project = (await call("save_my_project", { name: "Example" })).project_id;
    for (const [id, status] of [[ids.early, "testing"], [ids.late, "considering"], [ids.late, "dropped"]]) {
      await call("save_my_project", {
        project_id: project,
        append_logs: [{ log_type: "playbook_status", playbook_id: id, playbook_status: status, note: "Said so." }],
      });
    }
  });
  after(() => {
    rt.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it("lists every title under the tags, the best proven first, and one under both only once", async () => {
    const found = await call("search_playbooks", { mode: "index", tags: ["paywall", "onboarding"] });
    assert.deepEqual(found.index.map((tag) => [tag.tag, tag.total]), [["paywall", 3], ["onboarding", 1]]);
    assert.equal(found.total, 3);
    const [paywall, onboarding] = found.index.map((tag) => tag.groups[0].playbooks);
    assert.deepEqual(paywall[0], {
      playbook_id: fileOf(ids.early),
      title: "Ask for payment before the first use",
      knowledge_status: "has_cases",
    });
    assert.deepEqual(paywall.map((row) => row.entry_kind).filter(Boolean), ["claim_check"]);
    assert.deepEqual(onboarding, [{ playbook_id: fileOf(ids.late) }]);
    assert.deepEqual(found.playbooks, []);
    assert.deepEqual(found.hints, ["READ_CARDS"]);
  });

  it("gives no address to fill an id into: these playbooks have no page on the hosted site", async () => {
    const answers = [
      await call("search_playbooks", { mode: "index", tag: "paywall" }),
      await call("search_playbooks", { query: "payment" }),
      await call("get_playbook", { playbook_id: fileOf(ids.early) }),
      await call("get_playbook", { playbook_ids: [fileOf(ids.early)], detail: "card" }),
      await call("get_my_playbooks", {}),
    ];
    for (const answer of answers) {
      assert.equal(answer.storage, "local");
      assert.equal("url_format" in answer, false);
    }
  });

  it("marks where each stands on a project, dropped ones too", async () => {
    const { index } = await call("search_playbooks", { mode: "index", tag: "paywall", project_id: project });
    const standing = new Map(index[0].groups[0].playbooks.map((row) => [row.playbook_id, row.project_status]));
    assert.deepEqual([ids.early, ids.late, ids.myth].map((id) => standing.get(fileOf(id))), ["testing", "dropped", undefined]);
    await assert.rejects(rt.dispatch("search_playbooks", { mode: "index", tag: "paywall", project_id: "proj_gone" }), { code: "PROJECT_NOT_FOUND" });
  });

  it("takes a playbook logged by its id and by its file for one, and goes by the last log", async () => {
    const twice = (await call("save_my_project", { name: "Logged both ways" })).project_id;
    for (const [id, status] of [[fileOf(ids.early), "dropped"], [ids.early, "testing"]]) {
      await call("save_my_project", {
        project_id: twice,
        append_logs: [{ log_type: "playbook_status", playbook_id: id, playbook_status: status, note: "Said so." }],
      });
    }
    const { projects } = await call("get_my_projects", { project_id: twice });
    assert.deepEqual(projects[0].playbooks.map((item) => [item.private_playbook_id, item.status]), [[ids.early, "testing"]]);
    const { index } = await call("search_playbooks", { mode: "index", tag: "paywall", project_id: twice });
    assert.equal(index[0].groups[0].playbooks.find((row) => row.playbook_id === fileOf(ids.early)).project_status, "testing");
  });

  it("lists a project's playbooks with how each is going", async () => {
    const { projects } = await call("get_my_projects", { project_id: project });
    assert.deepEqual(
      projects[0].playbooks.map((item) => [item.private_playbook_id, item.title, item.status]).sort(),
      [
        [ids.late, "Ask for payment after the first win", "dropped"],
        [ids.early, "Ask for payment before the first use", "testing"],
      ].sort(),
    );
  });

  it("gives the groups alone, or one group in full, and nothing for a tag no playbook carries", async () => {
    const { index } = await call("search_playbooks", { mode: "index", tags: ["paywall", "nobody_uses_this"], depth: "steps" });
    assert.deepEqual(index, [
      { tag: "paywall", name: "paywall", total: 3, groups: [{ kind: "rest", key: "rest", name: null, note: null, total: 3 }] },
      { tag: "nobody_uses_this", name: "nobody uses this", total: 0, groups: [] },
    ]);
    const ideas = await call("search_playbooks", { mode: "index", tags: ["paywall"], groups: ["idea"] });
    assert.deepEqual(ideas.index[0].groups.map((group) => [group.key, group.playbooks.length]), [["idea", 2]]);
    const none = await call("search_playbooks", { mode: "index", tags: ["nobody_uses_this"] });
    assert.deepEqual([none.total, none.hints], [0, []]);
  });

  it("says what is wrong with a call that asks for something an index does not do", async () => {
    const wrong = [
      [{}, ["tags"]],
      [{ tags: ["a_1", "a_2", "a_3", "a_4", "a_5"] }, ["tags"]],
      [{ tags: ["paywall"], depth: "guide" }, ["depth"]],
      [{ tags: ["paywall", "onboarding"], groups: ["rest"] }, ["groups"]],
      [{ tags: ["paywall"], groups: ["steps_of_nothing"] }, ["groups"]],
      [{ tags: ["paywall"], groups: ["rest"], depth: "steps" }, ["depth"]],
      [{ tags: ["paywall"], query: "price", budget: "zero_budget" }, ["query", "budget"]],
      [{ tags: ["paywall"], area: "conversion", sort: "rising_sites", with_rising_sites: true }, ["area", "sort", "with_rising_sites"]],
      [{ tags: ["paywall"], cursor: "abc" }, ["cursor"]],
      [{ tags: ["paywall"], groups: ["rest"], cursor: "abc" }, ["cursor"]],
      [{ tags: ["paywall"], groups: ["idea"], cursor: writeIndexCursor({ group: "rest", after: "one", at: 1 }) }, ["cursor"]],
    ];
    for (const [args, paths] of wrong) assert.deepEqual(await refused("search_playbooks", { mode: "index", ...args }), paths, JSON.stringify(args));
    for (const [args, paths] of [
      [{ depth: "guide" }, ["depth"]],
      [{ groups: ["rest"], tags: ["paywall"] }, ["groups"]],
      [{ mode: "catalog", depth: "titles" }, ["depth"]],
    ]) {
      assert.deepEqual(await refused("search_playbooks", args), paths, JSON.stringify(args));
    }
    for (const depth of ["guide", "steps"]) {
      const catalog = await call("search_playbooks", { mode: "catalog", depth });
      assert.deepEqual([catalog.catalog, catalog.playbooks], [{ areas: [] }, []]);
    }
  });

  it("stops a list of long rows at the same length, and goes on from there", async () => {
    const words = "What they changed, on which page, and what came of it. ";
    const wordy = (n, tags) => {
      const at_a_glance = { best_for: words.repeat(3), skip_if: words.repeat(3) };
      return save(`Wordy one ${n}`, { tags, basis: words.repeat(5), at_a_glance }, { summary: words.repeat(15) });
    };
    for (let n = 0; n < 30; n += 1) await wordy(n, ["wordy"]);
    const seen = [];
    let cursor;
    let pages = 0;
    do {
      const page = await call("search_playbooks", { tags: ["wordy"], limit: 30, ...(cursor ? { cursor } : {}) });
      assert.equal(page.total, 30);
      seen.push(...page.playbooks.map((row) => row.playbook_id));
      cursor = page.next_cursor;
      pages += 1;
    } while (cursor);
    assert.ok(pages > 1);
    assert.deepEqual([seen.length, new Set(seen).size], [30, 30]);
    const mine = await call("search_playbooks", { tags: ["wordy"], limit: 30, include_private: true });
    assert.ok(mine.private_playbooks.length > 1 && mine.private_playbooks.length < 30);

    // With only a project to go by, the counts of every tag take their room too
    for (let n = 30; n < 120; n += 1) await wordy(n, [`a_tag_of_its_own_${n}`, `another_tag_of_its_own_${n}`]);
    const all = await call("search_playbooks", { context_override: { budget_tier: "high" }, limit: 30 });
    assert.ok(all.tag_counts.length > 180);
    assert.ok(all.playbooks.length > 0 && all.playbooks.length < 30);
    assert.ok(all.next_cursor);
  });

  it("puts what a choice turns on into a card", async () => {
    const { cards, hints } = await call("get_playbook", { playbook_id: fileOf(ids.early), detail: "card" });
    const [{ url: _url, ...card }] = cards;
    assert.deepEqual(card, {
      playbook_id: fileOf(ids.early),
      title: "Ask for payment before the first use",
      summary: "Ask for payment before the first use.",
      entry_kind: "tactic",
      knowledge_status: "has_cases",
      basis: "A photo app compared both in 2025 and kept this one.",
      best_for: "Apps people come to with one job in mind.",
      skip_if: "Tools a team has to try together.",
      conditions: { budget: "zero_budget", team_size: "solo" },
      prerequisites: "A price people have seen before.",
      related: [
        {
          id: ids.late,
          title: "Ask for payment after the first win",
          relation: "either_or",
          why: "Suits a product that has to prove itself first.",
        },
      ],
      has_objections: true,
    });
    assert.deepEqual(hints, ["READ_PLAYBOOK"]);
    // A card is the same whatever the project and whichever parts are asked for, so it says so
    const more = { version: 1, changes_since: 1, fields: ["how_to"], project_id: project, context_override: { pitch: "An app" } };
    assert.deepEqual(await refused("get_playbook", { playbook_id: ids.early, detail: "card", ...more }), Object.keys(more));
  });

  it("puts several side by side, names the ones it cannot find, and opens a linked one by its id", async () => {
    const found = await call("get_playbook", { playbook_ids: [fileOf(ids.myth), "gone", ids.late], detail: "card" });
    assert.deepEqual(found.cards.map((card) => [card.title, card.has_objections, card.related]), [
      ["Hiding the close button does not raise revenue", false, []],
      ["Ask for payment after the first win", false, []],
    ]);
    assert.deepEqual(found.not_found_ids, ["gone"]);
    await assert.rejects(rt.dispatch("get_playbook", { playbook_ids: ["gone"], detail: "card" }), { code: "PLAYBOOK_NOT_FOUND" });
  });

  it("takes 20 cards or 10 whole playbooks, and says which ones did not fit", async () => {
    const lots = Array.from({ length: 21 }, (_, n) => `pb-${n}`);
    assert.ok(validateToolArguments("get_playbook", { playbook_ids: lots, detail: "card" }));
    assert.equal(validateToolArguments("get_playbook", { playbook_ids: lots.slice(1), detail: "card" }), null);
    assert.deepEqual(await refused("get_playbook", { playbook_ids: lots.slice(10) }), ["playbook_ids"]);

    const wordy = [];
    for (let n = 0; n < 16; n += 1) {
      const how_to = { prerequisites: "People who come back every week. ".repeat(100), steps: [{ title: "Ask them" }] };
      wordy.push(fileOf(await save(`Long one ${n}`, { tags: ["billing"], how_to })));
    }
    const first = await call("get_playbook", { playbook_ids: wordy, detail: "card" });
    assert.ok(first.cards.length > 1 && first.cards.length < 16);
    assert.deepEqual([...first.cards.map((card) => card.playbook_id), ...first.left_out_ids], wordy);
    const rest = await call("get_playbook", { playbook_ids: first.left_out_ids, detail: "card" });
    assert.equal(rest.cards.length + (rest.left_out_ids?.length ?? 0), first.left_out_ids.length);

    // Whole playbooks stop at the same length
    const steps = Array.from({ length: 12 }, (_, n) => ({ title: `Step ${n}`, detail: "Ask them what they came for. ".repeat(20) }));
    const thick = [];
    for (let n = 0; n < 10; n += 1) thick.push(fileOf(await save(`Thick one ${n}`, { tags: ["billing"], how_to: { steps } })));
    const whole = await call("get_playbook", { playbook_ids: ["gone", ...thick.slice(1)] });
    assert.ok(whole.playbooks.length > 1 && whole.playbooks.length < 9);
    assert.deepEqual([...whole.playbooks.map((item) => item.playbook.playbook_id), ...whole.left_out_ids], thick.slice(1));
    assert.deepEqual(whole.not_found_ids, ["gone"]);
  });
});

// A list names the playbooks each row links to, so the other half of a pair is not missed.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";

import { validateToolArguments, validateToolResult } from "@quietwinners/core";

import { createLocalRuntime } from "../dist/index.js";

const PLAIN = { entry_kind: "tactic", knowledge_status: "idea", tags: ["onboarding"], notes: "Try it on one page first." };

describe("linked playbooks in a list", () => {
  const dir = mkdtempSync(join(tmpdir(), "qw-see-also-"));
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
  const save = async (title, extra = {}) =>
    (await call("save_my_playbook", { action: "create", title, summary: `${title}.`, content: { ...PLAIN, ...extra } })).private_playbook_id;
  /** Every list that names playbooks, as [where, its row for this playbook]. */
  const rows = async (id) => {
    const mine = (items) => items.find((item) => item.private_playbook_id === id);
    const both = await call("search_playbooks", { mode: "list", include_private: true });
    const plain = await call("search_playbooks", { mode: "list" });
    return [
      ["get_my_playbooks", mine((await call("get_my_playbooks", {})).playbooks)],
      ["search_playbooks private_playbooks", mine(both.private_playbooks)],
      ["search_playbooks playbooks", plain.playbooks.find((item) => item.playbook_id === id.replace(/^local_pb_/, ""))],
    ];
  };

  it("names the ones that can be opened, and leaves the field out when there are none", async () => {
    const before = await save("Ask before the first win");
    const after = await save("Ask after it", {
      related: [
        { id: before, why: "The other way to time it." },
        { id: "local_pb_gone", why: "Not there any more." },
      ],
    });
    for (const [where, row] of await rows(after)) {
      assert.deepEqual(row.see_also, [{ id: before, title: "Ask before the first win" }], where);
    }
    for (const [where, row] of await rows(before)) assert.equal("see_also" in row, false, where);
    const [{ id }] = (await rows(after))[0][1].see_also;
    assert.equal((await call("get_playbook", { playbook_id: id })).playbook.title, "Ask before the first win", "its id opens it");
  });

  it("names a playbook that the same search left out, and no archived one", async () => {
    const trial = await save("Offer a trial");
    const refund = await save("Offer a refund", { related: [{ id: trial, why: "Use one of the two." }] });
    const only = await call("get_my_playbooks", { query: "refund" });
    assert.deepEqual(only.playbooks.map((item) => [item.private_playbook_id, item.see_also]), [[refund, [{ id: trial, title: "Offer a trial" }]]]);
    const { base_version } = (await call("get_my_playbooks", { private_playbook_id: trial })).playbook;
    await call("update_my_playbook", { action: "archive", private_playbook_id: trial, base_version, archived: true, change_reason: "Tried it once." });
    for (const [where, row] of await rows(refund)) assert.equal("see_also" in row, false, where);
  });

  it("names a playbook linked by the name of its file, by the id every tool opens", async () => {
    const plan = await save("Offer a yearly plan");
    const page = await save("Show the plans side by side", { related: [{ id: plan.replace(/^local_pb_/, ""), why: "One of the plans." }] });
    for (const [where, row] of await rows(page)) assert.deepEqual(row.see_also, [{ id: plan, title: "Offer a yearly plan" }], where);
    const { related_playbooks } = await call("get_my_playbooks", { private_playbook_id: page });
    assert.deepEqual(related_playbooks.map((item) => item.id), [plan], "a single read names the same one");
  });

  it("keeps the short list for duplicates short, and lists a file written without links", async () => {
    writeFileSync(join(dir, "playbooks", "by-hand.yaml"), "title: By hand\nsummary: Written by hand.\ncontent:\n  entry_kind: tactic\n  knowledge_status: idea\n  notes: Try it.\n");
    for (const [where, row] of await rows("local_pb_by-hand")) {
      assert.ok(row, where);
      assert.equal("see_also" in row, false, where);
    }
    const dedup = await call("get_my_playbooks", { mode: "dedup" });
    assert.ok(dedup.playbooks.length >= 4);
    assert.equal(dedup.playbooks.some((item) => "see_also" in item), false);
  });
});

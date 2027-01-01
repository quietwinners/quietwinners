// A list names the playbooks each row links to, so the other half of a pair is not missed.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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
  /** Deletes the file of an entry, which leaves the links to it leading nowhere. */
  const remove = (id) => rmSync(join(dir, "playbooks", `${id.replace(/^local_pb_/, "")}.yaml`));
  /** Every list that names linked playbooks, as [where, its row for this playbook]. */
  const rows = async (id) => {
    const mine = (items) => items.find((item) => item.private_playbook_id === id);
    const both = await call("search_playbooks", { mode: "list", include_private: true });
    return [
      ["get_my_playbooks", mine((await call("get_my_playbooks", {})).playbooks)],
      ["search_playbooks private_playbooks", mine(both.private_playbooks)],
    ];
  };

  it("names the ones that can be opened, and leaves the field out when there are none", async () => {
    const before = await save("Ask before the first win");
    const gone = await save("Ask every day");
    const after = await save("Ask after it", {
      related: [
        { id: before, why: "The other way to time it." },
        { id: gone, why: "Not there any more." },
      ],
    });
    remove(gone);
    for (const [where, row] of await rows(after)) {
      assert.deepEqual(row.see_also, [{ id: before, title: "Ask before the first win" }], where);
    }
    for (const [where, row] of await rows(before)) assert.equal("see_also" in row, false, where);
    const [{ id }] = (await rows(after))[0][1].see_also;
    assert.equal((await call("get_playbook", { playbook_id: id })).playbook.title, "Ask before the first win", "its id opens it");
  });

  it("says what each one is, in the order readers meet them", async () => {
    const receipt = await save("Send the receipt right away");
    const thanks = await save("Say thanks in the app");
    const review = await save("Ask for a review a week later", {
      related: [
        { id: thanks, why: "Asks people while they are still in the app.", relation: "alternative" },
        { id: receipt, why: "Its receipt is where the request goes.", relation: "prerequisite" },
      ],
    });
    const seen = [[thanks, "alternative"], [receipt, "prerequisite"]];
    for (const [where, row] of await rows(review)) assert.deepEqual(row.see_also.map((item) => [item.id, item.relation]), seen, where);
    const opened = review.replace(/^local_pb_/, "");
    for (const [tool, args] of [["get_my_playbooks", { private_playbook_id: review }], ["get_playbook", { playbook_id: opened }]]) {
      assert.deepEqual((await call(tool, args)).related_playbooks.map((item) => [item.id, item.relation]), seen, tool);
    }
    assert.match(readFileSync(join(dir, "playbooks", `${opened}.yaml`), "utf8"), /relation: prerequisite/);

    // Told later what a link is, it takes the reason that goes with that
    const { playbook } = await call("get_my_playbooks", { private_playbook_id: review });
    await call("update_my_playbook", {
      action: "evolve",
      private_playbook_id: review,
      base_version: playbook.base_version,
      evolution_action: "REINFORCE",
      change_type: "wording",
      change_reason: "Said which one comes next.",
      patch: { append_related: [{ id: thanks, why: "Thank them once the review is in.", relation: "next_step" }] },
    });
    const after = (await call("get_my_playbooks", { private_playbook_id: review })).playbook.content.related;
    assert.deepEqual(after.map((item) => [item.id, item.why, item.relation]), [
      [thanks, "Thank them once the review is in.", "next_step"],
      [receipt, "Its receipt is where the request goes.", "prerequisite"],
    ]);
  });

  it("sends back a new link that leads nowhere, and says which one", async () => {
    const real = await save("Show the first result");
    const page = await save("Ask for the address after it", { related: [{ id: real, why: "It comes first." }] });
    const wrong = `${real}x`;
    const refused = async (tool, args) => {
      let said;
      await assert.rejects(() => call(tool, args), (error) => {
        said = error;
        return error.code === "PLAYBOOK_VALIDATION_FAILED";
      });
      return said.data.issues.map((issue) => `${issue.code} ${issue.path}`);
    };
    const edit = async (id, patch, more = {}) => ({
      action: "evolve",
      private_playbook_id: id,
      base_version: (await call("get_my_playbooks", { private_playbook_id: id })).playbook.base_version,
      evolution_action: "REFINE",
      change_type: "wording",
      change_reason: "Linked another one.",
      patch,
      ...more,
    });
    const links = async (id) => (await call("get_my_playbooks", { private_playbook_id: id })).playbook.content.related;
    const fresh = { action: "create", title: "Copied wrong", summary: "Copied wrong.", content: { ...PLAIN, related: [{ id: real, why: "Right." }, { id: wrong, why: "Copied wrong." }] } };
    for (const more of [{}, { validate_only: true }, { import_key: "wrong-link" }]) {
      assert.deepEqual(await refused("save_my_playbook", { ...fresh, ...more }), ["UNKNOWN_LINK content.related[1].id"], JSON.stringify(more));
    }
    const bad = { id: wrong, why: "Copied wrong." };
    assert.deepEqual(await refused("update_my_playbook", await edit(page, { append_related: [bad] })), ["UNKNOWN_LINK patch.append_related[0].id"]);
    assert.deepEqual(await refused("update_my_playbook", await edit(page, { set_related: [{ id: real, why: "Right." }, bad] })), ["UNKNOWN_LINK patch.set_related[1].id"]);
    const copy = { action: "fork", source_playbook_id: page.replace(/^local_pb_/, ""), title: "My way to ask", change_type: "addition", change_reason: "Mine.", allow_duplicate: true };
    assert.deepEqual(await refused("update_my_playbook", { ...copy, patch: { append_related: [bad] } }), ["UNKNOWN_LINK patch.append_related[0].id"]);
    assert.deepEqual(await links(page), [{ id: real, why: "It comes first." }]);

    // What a link led to can be deleted later. That entry can still be edited, saved again and copied, link and all
    const imported = { ...fresh, title: "Kept in a file", summary: "Kept in a file.", import_key: "kept", content: { ...PLAIN, related: [{ id: real, why: "Right." }] } };
    const { private_playbook_id: kept } = await call("save_my_playbook", imported);
    remove(real);
    const other = await save("Send it by email");
    await call("update_my_playbook", await edit(page, { append_related: [{ id: real, why: "It came first." }, { id: other, why: "Another way." }] }));
    assert.deepEqual(await links(page), [{ id: real, why: "It came first." }, { id: other, why: "Another way." }]);
    await call("update_my_playbook", await edit(page, { set_related: [{ id: real, why: "Still here." }] }));
    assert.deepEqual(await links(page), [{ id: real, why: "Still here." }]);
    assert.equal((await call("save_my_playbook", imported)).private_playbook_id, kept);
    const forked = await call("update_my_playbook", { ...copy, patch: { set_notes: "Mine." } });
    assert.ok((await links(forked.private_playbook_id)).some((link) => link.id === real));
  });

  it("reads a file whose link says a word it does not know", async () => {
    const receipt = "local_pb_send-the-receipt-right-away";
    writeFileSync(join(dir, "playbooks", "odd-link.yaml"), `title: Odd link\nsummary: Written by hand.\ncontent:\n  entry_kind: tactic\n  knowledge_status: idea\n  notes: Try it.\n  related:\n    - id: ${receipt}\n      why: It comes first.\n      relation: before\n`);
    for (const [where, row] of await rows("local_pb_odd-link")) {
      assert.deepEqual(row.see_also, [{ id: receipt, title: "Send the receipt right away" }], where);
    }
    const [linked] = (await call("get_playbook", { playbook_id: "odd-link" })).related_playbooks;
    assert.deepEqual([linked.id, linked.why, "relation" in linked], [receipt, "It comes first.", false]);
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

  it("leaves what is on the card out of the rows of a library list, and says what kind an entry is only when it is not a tactic", async () => {
    const first = await save("Write the email");
    const second = await save("Send the email", { related: [{ id: first, why: "It comes first." }] });
    const check = await save("Emails on Tuesday get opened more", { entry_kind: "claim_check" });
    const { playbooks } = await call("search_playbooks", { mode: "list" });
    const row = (id) => playbooks.find((item) => item.playbook_id === id.replace(/^local_pb_/, ""));
    for (const field of ["see_also", "conditions", "steps_count", "examples_count", "version_label", "updated_at", "requires_membership", "rising_sites_count", "entry_kind"]) {
      assert.equal(field in row(second), false, field);
    }
    assert.equal(row(check).entry_kind, "claim_check");
    const { cards } = await call("get_playbook", { playbook_ids: [row(second).playbook_id], detail: "card" });
    assert.ok(cards[0].conditions, "the card has the conditions");
    assert.deepEqual(cards[0].related.map((item) => item.id), [first], "and the linked ones");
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

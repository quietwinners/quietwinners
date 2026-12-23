// Saves, changes and exports a playbook on the self-hosted server while one of its sources has no title.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";

import { handleMcpMessage, validateToolResult } from "@quietwinners/core";
import { createLocalRuntime } from "../dist/index.js";
import { buildPlaybookDetailPayload, exportLocalPlaybookPayload } from "../dist/server/dashboardApi.js";

const SOURCE = {
  ref: "R1",
  author: "Sam Example",
  publisher: "Example Weekly",
  url: "https://weekly.example/game",
  evidence_level: "L4",
  origin: "author_claim",
  published_at: "2026-12-01",
  verified_at: "2026-12-20",
};

it("keeps a source without a title all the way from the save to the page and the export", async () => {
  const dir = mkdtempSync(join(tmpdir(), "qw-untitled-"));
  const runtime = createLocalRuntime({
    dbPath: ":memory:",
    playbooksDir: join(dir, "playbooks"),
    now: () => new Date("2026-12-20T09:00:00.000Z"),
  });
  const call = async (name, args) => {
    const message = { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } };
    const { result } = (await handleMcpMessage(JSON.stringify(message), runtime.dispatch)).body;
    assert.notEqual(result.isError, true, JSON.stringify(result));
    const value = result.structuredContent ?? JSON.parse(result.content[0].text);
    assert.equal(validateToolResult(name, value), null, name);
    return value;
  };
  const sourceOf = async (id) => (await call("get_my_playbooks", { private_playbook_id: id })).playbook.content.sources[0];
  try {
    const { private_playbook_id: id } = await call("save_my_playbook", {
      action: "create",
      title: "Scores to paste",
      summary: "One line people paste into their group chats.",
      content: {
        entry_kind: "tactic",
        knowledge_status: "draft",
        evidence_level: "L4",
        tags: [],
        why_it_works: ["People paste their score into group chats."],
        sources: [SOURCE],
      },
    });
    assert.equal("title" in (await sourceOf(id)), false);

    const page = await buildPlaybookDetailPayload(runtime, id);
    assert.doesNotMatch(JSON.stringify(page), /undefined/);
    for (const format of ["md", "yaml"]) {
      const { content } = await exportLocalPlaybookPayload(runtime, id, format);
      assert.match(content, /Example Weekly/, format);
      assert.doesNotMatch(content, /undefined/, format);
    }

    const change = (title, version) =>
      call("update_my_playbook", {
        action: "evolve",
        private_playbook_id: id,
        base_version: version,
        evolution_action: "REFINE",
        change_type: "wording",
        change_reason: "Name the source",
        patch: { update_sources: [{ ref: "R1", title }] },
      });
    const named = await change("How one game spread", 1);
    assert.equal((await sourceOf(id)).title, "How one game spread");
    await change(null, named.version ?? 2);
    assert.equal("title" in (await sourceOf(id)), false);
  } finally {
    runtime.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

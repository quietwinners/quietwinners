// A case that rests on this server's own research opens the teardown saved here, and only that.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";

import { handleMcpMessage, validateToolResult } from "@quietwinners/core";
import { createLocalRuntime } from "../dist/index.js";
import { buildPlaybookDetailPayload, exportLocalPlaybookPayload } from "../dist/server/dashboardApi.js";

const CASE = {
  subject: "Example Puzzle",
  site: "www.puzzle.example",
  outcome: "reference",
  takeaway: "Example Puzzle lets a visitor finish the first round without an account.",
  verified_at: "2026-12-20",
  data_sources: ["site_research"],
};

it("links each case to the teardown it was written from", async () => {
  const dir = mkdtempSync(join(tmpdir(), "qw-case-reports-"));
  const runtime = createLocalRuntime({
    dbPath: ":memory:",
    playbooksDir: join(dir, "playbooks"),
    now: () => new Date("2026-12-21T09:00:00.000Z"),
  });
  const save = async (title, content) => {
    const params = { name: "save_my_playbook", arguments: { action: "create", title, summary: "One line.", content } };
    const message = { jsonrpc: "2.0", id: 1, method: "tools/call", params };
    const { result } = (await handleMcpMessage(JSON.stringify(message), runtime.dispatch)).body;
    assert.notEqual(result.isError, true, JSON.stringify(result));
    const value = result.structuredContent ?? JSON.parse(result.content[0].text);
    assert.equal(validateToolResult("save_my_playbook", value), null);
    return value;
  };
  const teardown = (id, host, createdAt) =>
    runtime.siteResearch.saveTeardown({
      id,
      host,
      planId: `plan-${id}`,
      idempotencyKey: `key-${id}`,
      draftSha256: "0",
      language: "en",
      mode: "full",
      focus: [],
      onePager: { headline: "Puzzle players come back daily" },
      keyFacts: {},
      chapters: [],
      figures: [],
      dataBlocks: {},
      scorecard: null,
      coverage: {},
      evidenceNos: [],
      versions: {},
      createdAt,
    });
  const reportsOf = async (id) => (await buildPlaybookDetailPayload(runtime, id)).detail.caseReports;
  const draft = (proof) => ({ entry_kind: "tactic", knowledge_status: "draft", evidence_level: "L3", tags: [], proof, sources: [] });
  try {
    const { private_playbook_id: id } = await save(
      "Play first, sign up later",
      draft([CASE, { ...CASE, data_sources: ["site_diffs"] }, { ...CASE, site: "elsewhere.example" }]),
    );
    // Nothing saved yet: nothing to open
    assert.deepEqual(await reportsOf(id), []);

    await teardown("t-old", "puzzle.example", "2026-10-05T08:00:00.000Z");
    await teardown("t-of-the-day", "puzzle.example", "2026-12-20T19:16:21.000Z");
    await teardown("t-other-site", "harbor.example", "2026-12-20T20:00:00.000Z");
    const expected = [
      { proof: 0, data_source: "site_research", host: "puzzle.example", path: "/teardowns/t-of-the-day", date: "2026-12-20" },
    ];
    assert.deepEqual(await reportsOf(id), expected);
    // A teardown months later does not move the link
    await teardown("t-later", "puzzle.example", "2027-03-02T08:00:00.000Z");
    assert.deepEqual(await reportsOf(id), expected);

    // The file keeps saying where the data is from, without what kind of source it was
    const { content } = await exportLocalPlaybookPayload(runtime, id, "md");
    assert.match(content, /Data from Quiet Winners: Site research \(2026-12-20\)/);

    // A finished playbook may rest on the report alone
    const finished = await save("Let the first round open without an account", {
      ...draft([CASE]),
      knowledge_status: "active",
      tags: ["onboarding"],
      at_a_glance: { best_for: "Products whose first use takes a minute" },
      how_to: { steps: [{ title: "Open the first round without an account" }] },
    });
    assert.equal(finished.status, "pending_verification");
    assert.deepEqual((await reportsOf(finished.private_playbook_id)).map((report) => report.path), ["/teardowns/t-of-the-day"]);
  } finally {
    runtime.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

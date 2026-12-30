// A slow Quiet Winners data request read with a data key: a request that failed for good is kept as
// failed and not asked for again, and a call that did not get through is tried again.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";

import { handleMcpMessage } from "@quietwinners/core";

import { createLocalRuntime, QuietWinnersDataClient } from "../dist/index.js";

const TASK = "01950000-0000-7000-8000-0000000000aa";
const reply = (result, status = 200) =>
  new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result }), { status, headers: { "content-type": "application/json" } });
const failed = (code, data = {}) =>
  reply({
    isError: true,
    content: [{ type: "text", text: JSON.stringify({ error: { code, retryable: true, message: "The source did not answer.", data: { ...data, task_id: TASK, tool: "query_site_data" } } }) }],
  });
const pending = () => reply({ content: [], structuredContent: { status: "pending", task_id: TASK, retry_after_seconds: 1 } });

function client(answers) {
  const calls = [];
  const kept = [];
  return {
    calls,
    kept,
    client: new QuietWinnersDataClient({
      apiUrl: "https://mcp.quietwinners.com/mcp",
      apiKey: "fake-data-key-0001",
      sleep: async () => {},
      taskStore: {
        findResumableRemoteTask: () => null,
        saveRemoteTask: (task) => kept.push(["save", task.status]),
        updateRemoteTask: (_id, patch) => kept.push(["update", patch.status, patch.result]),
      },
      fetchImpl: async (_url, init) => {
        calls.push(JSON.parse(init.body).params.name);
        return answers[Math.min(calls.length - 1, answers.length - 1)]();
      },
    }),
  };
}

describe("reading a slow data request", () => {
  for (const code of ["SOURCE_UNAVAILABLE", "RATE_LIMITED", "SERVICE_UNAVAILABLE"]) {
    it(`takes a failure of the request itself as final (${code})`, async () => {
      const t = client([pending, () => failed(code, { transient: true })]);
      const out = await t.client.querySiteData({ host: "acme.example", questions: ["traffic.visits"], maxCredits: 5 });
      assert.equal(out.type, "error");
      assert.equal(out.code, code);
      assert.equal(out.message, "The source did not answer.");
      assert.deepEqual(t.calls, ["query_site_data", "get_task_result"], "asked once, not again");
      const [, status, kept] = t.kept.at(-1);
      assert.equal(status, "failed");
      assert.equal(kept.code, code);
      assert.equal(kept.data.tool, "query_site_data");
    });
  }

  it("tries again when only the call failed, and keeps the request open", async () => {
    const done = () => reply({ content: [], structuredContent: { status: "done", task_id: TASK, tool: "query_site_data", result: { status: "done", results: [] } } });
    const t = client([pending, () => reply(null, 503), done]);
    const out = await t.client.querySiteData({ host: "acme.example", questions: ["traffic.visits"], maxCredits: 5 });
    assert.equal(out.type, "ok");
    assert.deepEqual(t.calls, ["query_site_data", "get_task_result", "get_task_result"]);
    assert.ok(t.kept.every(([, status]) => status !== "failed"));
  });
});

describe("get_task_result on a self-hosted server", () => {
  let dir;
  before(() => {
    dir = mkdtempSync(join(tmpdir(), "qw-failed-tasks-"));
    writeFileSync(join(dir, "providers.json"), JSON.stringify({ version: 1, byok: { quietwinners: { enabled: true, apiKey: "fake-data-key-0001" } } }));
  });
  after(() => rmSync(dir, { recursive: true, force: true }));

  it("passes the failure on as an error, and answers from what it kept the second time", async () => {
    let asked = 0;
    const runtime = createLocalRuntime({
      dbPath: ":memory:",
      playbooksDir: join(dir, "playbooks"),
      providersConfigPath: join(dir, "providers.json"),
      env: {},
      byokFetchImpl: async () => {
        asked += 1;
        return failed("SOURCE_UNAVAILABLE");
      },
    });
    try {
      const now = new Date().toISOString();
      runtime.siteResearch.saveRemoteTask({ taskId: TASK, toolName: "query_site_data", host: "acme.example", questions: ["traffic.visits"], params: {}, maxCredits: 5, status: "pending", retryAfterSeconds: 1, result: null, createdAt: now, updatedAt: now });
      const read = async () => {
        const out = await handleMcpMessage(
          JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "get_task_result", arguments: { task_id: TASK } } }),
          runtime.dispatch,
          { selfHosted: true },
        );
        assert.equal(out.body.result.isError, true);
        return JSON.parse(out.body.result.content[0].text).error;
      };
      const first = await read();
      assert.equal(first.code, "SOURCE_UNAVAILABLE");
      assert.deepEqual(first.data, { task_id: TASK, tool: "query_site_data" });
      assert.equal(runtime.siteResearch.getRemoteTask(TASK).status, "failed");
      assert.deepEqual(await read(), first);
      assert.equal(asked, 1);
    } finally {
      runtime.close?.();
    }
  });
});

// What a tool call sends back around its result: versions, empty fields, and requests that failed later.
import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  errorOutcome,
  formatMcpToolOutcome,
  handleMcpMessage,
  isSkillOutdated,
  isTaskFailure,
  MCP_CONTRACT,
  okOutcome,
  parseToolResultText,
  taskFailedOutcome,
  toolResultText,
  validateToolResult,
  withoutEmptyFields,
} from "../dist/index.js";

const VERSIONS = {
  registry: MCP_CONTRACT.registryVersion,
  interface: MCP_CONTRACT.interfaceVersion,
  min_skill_version: MCP_CONTRACT.minSkillVersion,
};
const NO_ROWS = { issue: "2026-11", rows: [], facets: {}, next_cursor: null };
const bodyOf = (result) => JSON.parse(result.content[0].text);

/** One tools/call in either generation of the protocol. */
async function call(era, outcome) {
  const version = era === "modern" ? "2026-07-28" : "2025-06-18";
  const meta = { "io.modelcontextprotocol/protocolVersion": version, "io.modelcontextprotocol/clientInfo": { name: "test", version: "1" }, "io.modelcontextprotocol/clientCapabilities": {} };
  const params = { name: "search_leaderboard", arguments: {}, ...(era === "modern" ? { _meta: meta } : {}) };
  const headers = { get: (name) => (name.toLowerCase() === "mcp-protocol-version" ? version : null) };
  const reply = await handleMcpMessage(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params }), async () => outcome, { headers });
  assert.ok(reply.body.result, JSON.stringify(reply.body));
  return reply.body.result;
}

describe("the versions of the contract", () => {
  for (const era of ["modern", "legacy"]) {
    test(`come with every result and error in _meta, never in what the model reads (${era})`, async () => {
      for (const outcome of [okOutcome(NO_ROWS), errorOutcome("RATE_LIMITED", { retry_after_seconds: 5 })]) {
        const result = await call(era, outcome);
        assert.deepEqual(result._meta[MCP_CONTRACT.versionsMeta], VERSIONS);
        assert.ok(!("versions" in bodyOf(result)));
        assert.ok(!result.structuredContent || !("versions" in result.structuredContent));
      }
    });
  }

  test("say when an installed skill is behind, and nothing when its version cannot be read", () => {
    const [major, minor, patch] = MCP_CONTRACT.minSkillVersion.split(".").map(Number);
    assert.equal(isSkillOutdated(MCP_CONTRACT.minSkillVersion), false);
    assert.equal(isSkillOutdated(`${major}.${minor}.${patch + 1}`), false);
    assert.equal(isSkillOutdated(`${major + 1}.0.0`), false);
    assert.equal(isSkillOutdated("0.0.9"), true);
    for (const unread of [undefined, null, "", "latest"]) assert.equal(isSkillOutdated(unread), false);
  });
});

describe("a field without a value", () => {
  test("is left out of the result, in the text and in the structured copy", () => {
    const result = formatMcpToolOutcome("search_leaderboard", okOutcome({ ...NO_ROWS, rows: [{ rank: 1, locked: true, site: null, name: null }] }));
    assert.ok(!("next_cursor" in result.structuredContent));
    assert.deepEqual(result.structuredContent.rows, [{ rank: 1, locked: true }]);
    assert.deepEqual(bodyOf(result), result.structuredContent);
  });

  test("stays where the schema allows null and in data the schema does not spell out", () => {
    const schema = {
      type: "object",
      properties: {
        gone: { type: "string" },
        note: { type: ["string", "null"] },
        zero: { type: "integer" },
        raw: { type: "object" },
        list: { type: "array", items: { type: "object", properties: { a: { type: "string" }, b: { type: "string" } } } },
        either: { oneOf: [{ type: "object", properties: { x: { type: "string" } } }, { type: "string" }] },
      },
    };
    assert.deepEqual(
      withoutEmptyFields(schema, { gone: null, note: null, zero: 0, raw: { low: 1, high: null }, list: [{ a: null, b: "" }], either: { x: null }, unknown: null }),
      { note: null, zero: 0, raw: { low: 1, high: null }, list: [{ b: "" }], either: {}, unknown: null },
    );
  });

  test("does not stand in for one the result has to have", () => {
    const problems = validateToolResult("search_leaderboard", { rows: null, facets: {} });
    assert.ok(problems?.some((p) => /rows/.test(p.path + p.problem)), JSON.stringify(problems));
  });
});

describe("a reply with a long text in it", () => {
  const markdown = `# Growth\n\n${"Search brings most visits.\n".repeat(20)}\n\nchapter.markdown is quoted here: "like this".`;
  const value = { site: "example.com", chapter: { chapter: "growth", markdown, evidence: [{ no: 1, quote: "one" }, { no: 2, quote: "two" }] } };
  const text = toolResultText(["chapter.markdown"], value);

  test("gives the text as written, after the object, so a saved copy pages by line", () => {
    const [head] = text.split("\n\nchapter.markdown:\n\n");
    assert.equal(JSON.parse(head).chapter.markdown, "(its text follows this object)");
    assert.ok(text.endsWith(markdown));
    assert.ok(Math.max(...text.split("\n").map((line) => line.length)) < 200);
    assert.deepEqual(parseToolResultText(["chapter.markdown"], text), value);
  });

  test("keeps a short one, and a reply without one, a single JSON object", () => {
    for (const same of [{ chapter: { markdown: "Short." } }, { chapter: null }, { one_pager: "x" }]) {
      assert.deepEqual(JSON.parse(toolResultText(["chapter.markdown"], same)), same);
    }
  });
});

describe("a slow request that failed", () => {
  const task = { id: "task_1", tool: "query_site_data", error: { code: "SOURCE_UNAVAILABLE", retryable: true, message: "Upstream timed out.", data: { source: "x" } } };

  test("comes back as the error of the tool that started it, with the task and the tool", () => {
    const result = formatMcpToolOutcome("get_task_result", taskFailedOutcome(task));
    assert.equal(result.isError, true);
    assert.deepEqual(bodyOf(result).error, {
      code: "SOURCE_UNAVAILABLE",
      retryable: true,
      message: "Upstream timed out.",
      data: { source: "x", task_id: "task_1", tool: "query_site_data" },
    });
  });

  test("says so even when nothing was kept about why", () => {
    const { error } = bodyOf(formatMcpToolOutcome("get_task_result", taskFailedOutcome({ id: "task_2", tool: "record_findings", error: null })));
    assert.equal(error.code, "INTERNAL_ERROR");
    assert.ok(error.message.length > 10);
    assert.deepEqual(error.data, { task_id: "task_2", tool: "record_findings" });
  });

  test("is told apart from a call that could not read it", () => {
    assert.equal(isTaskFailure(taskFailedOutcome(task), "task_1"), true);
    assert.equal(isTaskFailure(taskFailedOutcome(task), "task_9"), false);
    assert.equal(isTaskFailure(errorOutcome("TASK_NOT_FOUND", { task_id: "task_1" }), "task_1"), false);
    assert.equal(isTaskFailure(errorOutcome("RATE_LIMITED"), "task_1"), false);
    assert.equal(isTaskFailure(okOutcome({ status: "pending", task_id: "task_1" }), "task_1"), false);
  });
});

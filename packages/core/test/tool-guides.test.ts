// The guides an agent without the skills reads, and the parameters that are listed shorter than they are checked.
import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  formatMcpToolOutcome,
  getToolGuide,
  guideAfterError,
  handleMcpMessage,
  MCP_CONTRACT,
  mcpToolDefinition,
  mcpToolTerms,
  parseToolResultText,
  PLAYBOOK_ANSWER_CHARS,
  selfHostedToolDefinition,
  TOOL_GUIDES,
  validateToolArguments,
} from "../dist/index.js";

const SHORT = ["save_my_playbook", "update_my_playbook", "verify_my_playbook"];
const listed = (name) => MCP_CONTRACT.tools.find((tool) => tool.name === name);

/** Every field of a schema as [path, node], at any depth. */
function fields(schema, path = "") {
  return Object.entries(schema.properties ?? {}).flatMap(([key, node]) => {
    const at = path ? `${path}.${key}` : key;
    let inner = node;
    let suffix = "";
    while (inner.items) {
      inner = inner.items;
      suffix += "[]";
    }
    return [[at, node], ...fields(inner, `${at}${suffix}`)];
  });
}
/** Fields that name nothing inside: some hosts refuse a tool for one of them. */
const emptyObjects = (schema) =>
  fields(schema)
    .map(([path, node]) => [path, node.items ?? node])
    .filter(([, node]) => [node.type].flat().includes("object") && !Object.keys(node.properties ?? {}).length)
    .map(([path]) => path);

describe("parameters listed shorter than they are checked", () => {
  for (const name of SHORT) {
    test(`${name}: same fields, types, values and required ones, no wording below the second level`, () => {
      const shown = fields(listed(name).inputSchema);
      const checked = fields(mcpToolDefinition(name).inputSchema);
      assert.deepEqual(shown.map(([path]) => path), checked.map(([path]) => path));
      for (const [i, [path, node]] of shown.entries()) {
        const full = checked[i][1];
        assert.deepEqual([node.type, node.enum, node.required, node.items?.type], [full.type, full.enum, full.required, full.items?.type], path);
        // The content of a fork is described where it is written, on save_my_playbook
        const elsewhere = name === "update_my_playbook" && path.startsWith("content.");
        assert.equal("description" in node, path.split(".").length <= 2 && !elsewhere, path);
      }
      assert.deepEqual(emptyObjects(listed(name).inputSchema), []);
      assert.ok(JSON.stringify(listed(name).inputSchema).length < JSON.stringify(mcpToolDefinition(name).inputSchema).length);
    });
  }

  test("a self-hosted server puts its own wording on the short form", () => {
    const local = selfHostedToolDefinition(listed("save_my_playbook")).inputSchema;
    assert.match(local.properties.content.properties.tags.description, /get_my_playbooks/);
    assert.equal("description" in local.properties.content.properties.proof.items.properties.site, false);
    assert.notEqual(listed("save_my_playbook").inputSchema.properties.content.properties.tags.description, local.properties.content.properties.tags.description);
  });

  test("no listed tool holds an object without fields", () => {
    for (const tool of MCP_CONTRACT.tools) assert.deepEqual(emptyObjects(tool.inputSchema), [], tool.name);
  });

  test("calls are still checked against the full schema, down to the field", () => {
    const quote = { ref: "R1", text: "Sign-ups rose." };
    const proof = { subject: "Example Calc", outcome: "positive", takeaway: "Sign-ups rose.", quotes: [quote] };
    const content = { entry_kind: "tactic", knowledge_status: "has_cases", tags: [], proof: [proof] };
    const problems = (args) => (validateToolArguments("save_my_playbook", { action: "create", title: "T", summary: "S", ...args }) ?? []).map((p) => p.path);
    assert.deepEqual(problems({ content }), []);
    assert.deepEqual(problems({ content: { ...content, proof: [{ ...proof, website: "example.com" }] } }), ["content.proof[0].website"]);
    assert.deepEqual(problems({ content: { ...content, proof: [{ ...proof, outcome: "great" }] } }), ["content.proof[0].outcome"]);
    assert.deepEqual(problems({ content: { ...content, proof: [{ ...proof, quotes: [{ ref: "R1", text: "" }] }] } }), ["content.proof[0].quotes[0].text"]);
    assert.deepEqual(problems({ content: { ...content, proof: [{ subject: "Example Calc" }] } }).slice(0, 1), ["content.proof[0].outcome"]);
    assert.deepEqual(problems({ content, custom_tags: Array.from({ length: 21 }, (_, i) => `t${i}`) }), ["custom_tags"]);
  });
});

describe("get_tool_guide", () => {
  test("has a guide for every tool it offers, in replies that stay in the conversation", () => {
    assert.deepEqual(Object.keys(TOOL_GUIDES), mcpToolDefinition("get_tool_guide").inputSchema.properties.tool.enum);
    for (const [tool, pages] of Object.entries(TOOL_GUIDES)) {
      for (let page = 1; page <= pages.length; page += 1) {
        const reply = formatMcpToolOutcome("get_tool_guide", getToolGuide({ tool, page }));
        const text = reply.content[0].text;
        assert.ok(text.length <= PLAYBOOK_ANSWER_CHARS, `${tool} page ${page}: ${text.length}`);
        const { guide, ...rest } = parseToolResultText(mcpToolTerms("get_tool_guide").text_after, text);
        assert.deepEqual(rest, { tool, page, pages: pages.length });
        assert.equal(guide.text, pages[page - 1]);
        assert.equal("structuredContent" in reply, false);
      }
    }
  });

  test("stands alone: it points to no file its reader does not have", () => {
    for (const [tool, pages] of Object.entries(TOOL_GUIDES)) for (const page of pages) assert.doesNotMatch(page, /\w\.md\b/, tool);
  });

  test("says what a reader without the skill used to find on the parameters, and points nowhere twice", () => {
    const [save] = TOOL_GUIDES.save_my_playbook;
    const [update] = TOOL_GUIDES.update_my_playbook;
    assert.match(update, /Before you add or rewrite a case, step, source, table, or objection.*`get_tool_guide` with `tool` `save_my_playbook`, §4 and §5/);
    assert.match(update, /a `note` or `examples` you send replaces the one on that step, so include existing text you want to keep/);
    for (const relation of ["disproves", "replaces", "duplicates", "kept_separate"]) assert.ok(update.includes(`\`${relation}\``), relation);
    assert.match(save, /`reference` rows \(a live example with no reported result\)/);
    for (const text of [save, update]) assert.doesNotMatch(text, /\bin in\b|\bper in\b|\(\)|the reviewer\b(?! subagent)/);
    assert.doesNotMatch(save, /in the guide of `save_my_playbook`/);
    for (const name of ["save_my_playbook", "update_my_playbook"]) {
      const notes = listed(name).inputSchema.properties.my_notes.properties.step_notes.description;
      assert.match(notes, /a `note` or `examples` you send replaces the one on that step/, name);
    }
  });

  test("names every field a playbook can hold", () => {
    const names = new Set(fields(mcpToolDefinition("save_my_playbook").inputSchema.properties.content).map(([path]) => path.split(".").at(-1).replace("[]", "")));
    const text = Object.values(TOOL_GUIDES).flat().join("\n");
    // What the server fills in, or what the parameters themselves explain
    const elsewhere = new Set(["upstream", "version", "official_relations", "history", "at", "action", "superseded", "reason", "notes", "caption", "playbook_id", "id"]);
    const missing = [...names].filter((name) => !elsewhere.has(name) && !new RegExp(`\\b${name}\\b`).test(text));
    assert.deepEqual(missing, []);
  });

  test("a page the guide does not have is an argument error", () => {
    assert.throws(() => getToolGuide({ tool: "plan_teardown", page: 2 }), (err) => err.code === "INVALID_ARGUMENTS" && /one page/.test(err.data.fields[0].problem));
  });

  test("is read-only and called like any other tool", async () => {
    assert.equal(listed("get_tool_guide").annotations.readOnlyHint, true);
    const reply = await handleMcpMessage(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "get_tool_guide", arguments: { tool: "playbooks" } } }), async () => assert.fail("not reached"));
    assert.match(reply.body.result.content[0].text, /INVALID_ARGUMENTS/);
  });

  test("a playbook turned down for its content points to the guide, and nothing else does", () => {
    for (const tool of ["save_my_playbook", "update_my_playbook"]) {
      const [step] = guideAfterError(tool, "PLAYBOOK_VALIDATION_FAILED");
      assert.deepEqual([step.hint, step.tool, step.args], ["READ_TOOL_GUIDE", "get_tool_guide", { tool: "save_my_playbook" }]);
      assert.equal(guideAfterError(tool, "PRIVATE_PLAYBOOK_VERSION_CONFLICT"), undefined);
    }
    // How notes merge is in the other guide
    assert.deepEqual(guideAfterError("save_my_playbook", "PLAYBOOK_VALIDATION_FAILED", { action: "note" })[0].args, { tool: "update_my_playbook" });
    assert.equal(guideAfterError("verify_my_playbook", "PLAYBOOK_VALIDATION_FAILED"), undefined);
  });
});

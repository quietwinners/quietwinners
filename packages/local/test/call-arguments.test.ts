// What the contract asks of a call, through a running self-hosted server: one name for a website,
// an `action` that is always said, pages by cursor, and questions picked from a list.
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";

import { handleMcpMessage, MCP_CONTRACT } from "@quietwinners/core";

import { createLocalRuntime } from "../dist/index.js";

let dir;
let runtime;
let site;
before(async () => {
  dir = mkdtempSync(join(tmpdir(), "qw-contract-"));
  site = createServer((_req, res) => {
    res.writeHead(200, { "content-type": "text/html" });
    res.end("<!doctype html><title>Acme</title><h1>Acme</h1>");
  });
  await new Promise((resolve) => site.listen(0, "127.0.0.1", resolve));
  runtime = createLocalRuntime({
    dbPath: ":memory:",
    playbooksDir: join(dir, "playbooks"),
    providersConfigPath: join(dir, "none.json"),
    env: {},
    fetchOptions: { allowPrivateHosts: true },
    dataFetcherOptions: { disableExternalApis: true, siteBaseUrl: () => `http://127.0.0.1:${site.address().port}` },
  });
});
after(async () => {
  runtime.close();
  await new Promise((resolve) => site.close(resolve));
  rmSync(dir, { recursive: true, force: true });
});

async function call(name, args) {
  const reply = await handleMcpMessage(
    JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
    runtime.dispatch,
    { selfHosted: true },
  );
  const body = JSON.parse(reply.body.result.content[0].text);
  return reply.body.result.isError ? { error: body.error } : { value: body };
}
const field = (out, path) => out.error?.data?.fields?.find((f) => f.path === path)?.problem;

const caseOf = (extra) => ({ subject: "Example Calc", outcome: "positive", takeaway: "Free calculators brought most visits.", quotes: [], ...extra });
const draft = (proof) => ({ entry_kind: "tactic", knowledge_status: "idea", tags: [], notes: "An early idea.", proof });

describe("a website has one name", () => {
  it("in the plan, in direct data and for a rival; the old names are unknown parameters", async () => {
    const plan = await call("plan_teardown", { site: "acme.example", mode: "quick", host_capabilities: { browser: false, subagents: false } });
    assert.equal(plan.value.site, "acme.example");
    assert.match(field(await call("plan_teardown", { site: "acme.example", host: { browser: false, subagents: false } }), "host"), /not a parameter here/);

    assert.equal((await call("query_site_data", { site: "acme.example", questions: ["search.clusters"] })).value.site, "acme.example");
    // No key here answers this one, which is only found out once the parameters are fine
    const rival = await call("query_site_data", { site: "acme.example", questions: ["traffic.rivals"], params: { rival_site: "rival.example" } });
    assert.notEqual(rival.error?.code, "INVALID_ARGUMENTS", JSON.stringify(rival));
    assert.match(field(await call("query_site_data", { host: "acme.example", questions: ["traffic.visits"] }), "host"), /did you mean|not a parameter here/);
    const old = await call("query_site_data", { site: "acme.example", questions: ["traffic.rivals"], params: { host: "rival.example" } });
    assert.match(field(old, "params.host"), /not a parameter here/);
  });

  it("in a playbook case, in and out, while the file keeps its own name for it", async () => {
    const saved = await call("save_my_playbook", { action: "create", title: "Free calculators", summary: "Small tools bring visits.", content: draft([caseOf({ site: "Example-Calc.com" })]) });
    assert.equal(saved.value?.status, "saved", JSON.stringify(saved));
    const id = saved.value.private_playbook_id;
    const read = async () => (await call("get_my_playbooks", { private_playbook_id: id })).value.playbook;
    const [first] = (await read()).content.proof;
    assert.equal(first.site, "example-calc.com");
    assert.ok(!("host" in first));
    const texts = readdirSync(join(dir, "playbooks"), { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => readFileSync(join(entry.parentPath, entry.name), "utf8"));
    assert.ok(texts.some((text) => /host"?: "?example-calc\.com/.test(text)), texts.join("\n---\n"));

    const changed = await call("update_my_playbook", {
      action: "evolve",
      private_playbook_id: id,
      base_version: (await read()).base_version,
      evolution_action: "REFINE",
      change_type: "correction",
      change_reason: "The case is about another site.",
      patch: { update_proof: [{ index: 0, site: "other-calc.com" }] },
    });
    assert.equal(changed.value?.status, "saved", JSON.stringify(changed));
    assert.equal((await read()).content.proof[0].site, "other-calc.com");

    assert.match(field(await call("save_my_playbook", { action: "create", title: "Old name", summary: "x", content: draft([caseOf({ host: "example.com" })]) }), "content.proof[0].host"), /not a parameter here/);
  });

  it("never changes what the author wrote, in the file or on the way back", async () => {
    const text = "Host the wall at https://socialproof.site and set proof.site in the config.";
    const content = { ...draft([caseOf({ site: "socialproof.site", takeaway: text })]), notes: text, how_to: { steps: [{ title: "Set it up", detail: text }] } };
    const saved = await call("save_my_playbook", { action: "create", title: "Wall of love", summary: text, content });
    assert.equal(saved.value?.status, "saved", JSON.stringify(saved));
    const file = readdirSync(join(dir, "playbooks"), { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => readFileSync(join(entry.parentPath, entry.name), "utf8"))
      .find((written) => written.includes("Wall of love"));
    assert.ok(file.includes("https://socialproof.site and set proof.site"), file);
    assert.ok(!file.includes("socialproof.host") && !file.includes("proof.host"), file);
    const { playbook } = (await call("get_my_playbooks", { private_playbook_id: saved.value.private_playbook_id })).value;
    assert.equal(playbook.content.how_to.steps[0].detail, text);
    assert.equal(playbook.content.proof[0].takeaway, text);
    assert.equal(playbook.summary, text);
  });

  it("is read from a file a person wrote under either name", async () => {
    const yaml = (name) => `title: Written by hand ${name}\nsummary: A file from an editor.\ncontent:\n  entry_kind: tactic\n  knowledge_status: idea\n  tags: []\n  proof:\n    - subject: Example\n      ${name}: hand.example.com\n      outcome: positive\n      takeaway: It worked.\n      quotes: []\n`;
    for (const name of ["site", "host"]) {
      writeFileSync(join(dir, "playbooks", `by-hand-${name}.yaml`), yaml(name));
      const { playbook } = (await call("get_my_playbooks", { private_playbook_id: `local_pb_by-hand-${name}` })).value;
      assert.equal(playbook.content.proof[0].site, "hand.example.com", name);
    }
    const audit = async () => JSON.stringify((await call("get_my_playbooks", { mode: "audit" })).value);
    assert.ok(!(await audit()).includes("UNKNOWN_FIELD"), await audit());
    // Both at once is a mistake to report, not one to settle by dropping either
    writeFileSync(join(dir, "playbooks", "by-hand-both.yaml"), yaml("site").replace("      outcome:", "      host: other.example.com\n      outcome:"));
    assert.match(await audit(), /UNKNOWN_FIELD/);
  });

  it("is what an error calls it, in its message as well as in the issues", async () => {
    writeFileSync(
      join(dir, "playbooks", "wrong-type.yaml"),
      "title: Wrong type\nsummary: x\ncontent:\n  entry_kind: tactic\n  knowledge_status: idea\n  tags: []\n  proof:\n    - subject: Example\n      site: [1, 2]\n      outcome: positive\n      takeaway: It worked.\n      quotes: []\n",
    );
    const refused = await call("update_my_playbook", {
      action: "evolve",
      private_playbook_id: "local_pb_wrong-type",
      base_version: 1,
      evolution_action: "REFINE",
      change_type: "wording",
      change_reason: "Shorter summary.",
      patch: { update_proof: [{ index: 0, takeaway: "It worked twice." }] },
    });
    assert.ok(refused.error, JSON.stringify(refused));
    assert.match(refused.error.message, /proof\[0\]\.site/);
    assert.ok(!JSON.stringify(refused.error).includes("proof[0].host"), JSON.stringify(refused.error));
  });

  it("leaves the whole hand-written text out when only some sections are asked for", async () => {
    writeFileSync(
      join(dir, "playbooks", "own-words.md"),
      "---\ntitle: Own words\nsummary: Notes in Markdown.\ncontent:\n  entry_kind: tactic\n  knowledge_status: idea\n  tags: []\n  proof: []\n---\n\nA paragraph only this file has.\n",
    );
    const read = async (fields) => (await call("get_my_playbooks", { private_playbook_id: "local_pb_own-words", ...(fields ? { fields } : {}) })).value.playbook;
    assert.match((await read()).body_markdown, /only this file has/);
    assert.ok(!("body_markdown" in (await read(["proof"]))));
    const official = async (fields) => (await call("get_playbook", { playbook_id: "own-words", ...(fields ? { fields } : {}) })).value.playbook;
    assert.match((await official()).body_markdown, /only this file has/);
    assert.ok(!("body_markdown" in (await official(["proof"]))));
  });
});

describe("a tool that does different things", () => {
  it("asks which one instead of guessing it from the other fields", async () => {
    const calls = {
      confirm_teardown_plan: [{ plan_token: "x" }, /"confirm".*"complete"/],
      save_my_playbook: [{ title: "T", summary: "S", content: draft([]) }, /"create", "note"/],
      update_my_playbook: [{ private_playbook_id: "local_pb_x", archived: true, base_version: 1 }, /"evolve", "fork", "rollback", "archive"/],
      verify_my_playbook: [{ private_playbook_id: "local_pb_x" }, /"inspect", "read_source", "submit"/],
    };
    for (const [tool, [args, choices]] of Object.entries(calls)) {
      const out = await call(tool, args);
      assert.equal(out.error?.code, "INVALID_ARGUMENTS", tool);
      assert.match(field(out, "action"), /required/, tool);
      assert.match(field(out, "action"), choices, tool);
    }
  });
});

describe("direct data", () => {
  it("names every question it takes when one is not on the list", async () => {
    const listed = MCP_CONTRACT.tools.find((t) => t.name === "query_site_data").inputSchema.properties.questions.items.enum;
    for (const id of ["traction.time", "admission.identity", "pricing.plans", "traffic.nope"]) {
      const problem = field(await call("query_site_data", { site: "acme.example", questions: [id] }), "questions[0]");
      for (const question of listed) assert.ok(problem.includes(`"${question}"`), `${id}: ${question} is not named in ${problem}`);
    }
  });
});

describe("a list of playbooks", () => {
  it("is read page by page with a cursor, and turns down one it never gave", async () => {
    for (const n of [1, 2, 3]) {
      const saved = await call("save_my_playbook", { action: "create", title: `Paged idea ${n}`, summary: "One of three.", content: draft([]) });
      assert.equal(saved.value?.status, "saved", JSON.stringify(saved));
    }
    const seen = [];
    let cursor;
    let total;
    do {
      const { value } = await call("search_playbooks", { mode: "list", query: "Paged idea", limit: 2, ...(cursor ? { cursor } : {}) });
      assert.ok(value.playbooks.length <= 2);
      for (const gone of ["page", "has_more", "limit"]) assert.ok(!(gone in value), gone);
      seen.push(...value.playbooks.map((p) => p.title));
      total ??= value.total;
      assert.equal(value.total, total);
      cursor = value.next_cursor;
    } while (cursor);
    assert.equal(seen.length, total);
    assert.equal(new Set(seen).size, seen.length, "a playbook came twice");
    for (const n of [1, 2, 3]) assert.ok(seen.includes(`Paged idea ${n}`));
    assert.match(field(await call("search_playbooks", { mode: "list", cursor: "bm9wZQ" }), "cursor"), /not a cursor/);
  });
});

describe("the skill an agent has", () => {
  const plan = (extra) => call("plan_teardown", { site: "acme.example", mode: "quick", host_capabilities: { browser: false, subagents: false }, ...extra });
  const codes = ({ value }) => (value.notices ?? []).map((n) => n.code);

  it("is asked for when none is named, and the short guide to go on without it is one call away", async () => {
    const out = await plan({});
    assert.ok(codes(out).includes("SKILL_NOT_INSTALLED"));
    assert.ok(!("quick_guide" in out.value));
    const step = out.value.next.find((s) => s.hint === "READ_TOOL_GUIDE");
    assert.equal(step.tool, "get_tool_guide");
    const guide = await runtime.dispatch(step.tool, step.args);
    assert.ok(guide.value.guide.text.includes(MCP_CONTRACT.skillGuide));
    assert.match(guide.value.guide.text, /`get_site_research`/);
  });

  it("is called out of date when it is older than the tools expect, and left alone otherwise", async () => {
    const old = await plan({ skill_version: "0.0.9" });
    assert.ok(codes(old).includes("SKILL_OUTDATED"));
    assert.ok(!(old.value.next ?? []).some((s) => s.hint === "READ_TOOL_GUIDE"));
    const current = await plan({ skill_version: MCP_CONTRACT.minSkillVersion });
    assert.deepEqual(codes(current).filter((code) => code.startsWith("SKILL_")), []);
  });
});

describe("a playbook turned down for what it says", () => {
  it("names the field, as before, and where to read how", async () => {
    const save = (args) => call("save_my_playbook", { action: "create", title: "Put a calculator first", summary: "Put a calculator first.", ...args });
    const out = await save({ content: { ...draft([]), knowledge_status: "proven", tags: ["free_tools"] } });
    assert.equal(out.error.code, "PLAYBOOK_VALIDATION_FAILED");
    assert.ok(out.error.data.issues.some((issue) => issue.path.startsWith("content.")));
    assert.deepEqual(out.error.next.map((s) => [s.tool, s.args]), [["get_tool_guide", { tool: "save_my_playbook" }]]);
    // An argument of the wrong shape is told by its field alone
    const shape = await save({ content: draft([{ subject: "Example Calc", outcome: "great", takeaway: "It grew." }]) });
    assert.match(field(shape, "content.proof[0].outcome"), /positive/);
    assert.equal(shape.error.next, undefined);
  });
});

describe("who edited a project", () => {
  it("is what the server knows, not what a call says", async () => {
    const out = await call("save_my_project", { name: "Mine", updated_via: "someone_else" });
    assert.match(field(out, "updated_via"), /not a parameter here/);
    assert.equal((await call("save_my_project", { name: "Mine" })).value.updated_via, "local_mcp");
    const web = await runtime.dispatch("save_my_project", { name: "From the page" }, { editor: "user_ui" });
    assert.equal(web.value.updated_via, "user_ui");
  });
});

describe("a new project", () => {
  const hints = (out) => (out.value.next ?? []).map((s) => s.hint);
  it("is saved with whatever is known, and only the reply that creates it brings up what is missing", async () => {
    const full = await call("save_my_project", { name: "Label Lab", my_domain: "https://www.labellab.example/", pitch: "Nutrition labels for small bakeries." });
    assert.equal(full.value.created, true);
    assert.deepEqual(hints(full), []);
    const bare = await call("save_my_project", { name: "Label Lab 2" });
    assert.equal(bare.value.created, true);
    assert.deepEqual(hints(bare), ["COMPLETE_PROJECT_PROFILE"]);
    const idea = await call("save_my_project", { name: "Shelf Lab", pitch: "An idea: photo lists for tenants." });
    assert.equal(idea.value.created, true);
    assert.deepEqual(hints(idea), ["COMPLETE_PROJECT_PROFILE"]);
    const later = await call("save_my_project", { project_id: bare.value.project_id, append_logs: [{ log_type: "decision_note", note: "Phone first." }] });
    assert.deepEqual(hints(later), []);
    const saved = await call("get_my_projects", { project_id: idea.value.project_id, language: "zh-Hans" });
    assert.equal(saved.value.projects[0].my_domain ?? null, null);
    assert.equal(saved.value.projects[0].pitch, "An idea: photo lists for tenants.");
  });
});

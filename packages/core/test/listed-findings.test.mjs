// Which findings a page of site research lists when a writer reads it view by view.
import assert from "node:assert/strict";
import test from "node:test";

import {
  handleMcpMessage,
  listedQuestions,
  mcpToolDefinition,
  normalizeScope,
  okOutcome,
  resultText,
  scopeRequirement,
  toolsListResult,
} from "../dist/index.js";
import { registryOffering } from "./registry.mjs";

// The direction scope is switched off in the registry; what it plans is tested all the same.
const reg = registryOffering("find-a-direction");

/** The 118 findings of one full teardown: questions with one finding each, by unit, and the rest. */
const SINGLE = {
  acquisition: "ai_channel clusters_read content direct_source failed paid_read search_read verified_at",
  admission: "alive cloak identity restricted",
  ads: "libraries",
  audience: "claimed_vs_actual job motive payer replaced",
  build: "backend blockers off_the_shelf scope",
  build_time: "estimate",
  category: "history numbers why_now",
  conversion: "above_fold intent_match path trust",
  deps: "key_person payment rule_changes upstream",
  directions: "candidates",
  engine: "primary site_type",
  hands_on: "barriers core_flow",
  origin: "cold_start launch migration pivots",
  peers: "similar",
  pricing: "free_boundary plans terms visibility vs_rivals",
  product: "cadence core diff pitch surfaces",
  revenue: "fact",
  revenue_claims: "lines points",
  reviews_data: "ratings",
  rivals: "list tradeoffs why_switch",
  scores: "build demand entry growth playbook",
  search: "clusters overview",
  social: "mentions",
  store: "metrics pricing versions",
  team: "channels founders funding hiring shape unfair_edge",
  team_data: "distribution headcount",
  timeline_data: "first_mentions first_seen registered",
  top_dependency: "fact",
  traction: "time",
  traffic: "channels geo_device",
  usage: "evidence persistence retention_mechanism retention_outcome voices",
};
const SEVERAL = {
  "demand_terms.volume": 10,
  "direction_verdict.verdict": 3,
  "directions.check": 3,
  "revenue.estimate": 3,
  "traffic.rivals": 5,
  "traffic.visits": 2,
};
const findings = [
  ...Object.entries(SINGLE).flatMap(([unit, names]) => names.split(" ").map((name) => `${unit}.${name}`)),
  ...Object.entries(SEVERAL).flatMap(([question, count]) => Array(count).fill(question)),
];
const CHAPTERS = ["overview", "demand", "growth", "entry", "playbook", "build"].map((id) => `chapter-${id}`);

/** How many findings each view lists, and the ones no view does. */
function readAll(views, mode) {
  const seen = new Set();
  const perView = views.map((view) => {
    const listed = listedQuestions(reg, [view], [], mode);
    findings.forEach((question, i) => listed.has(question) && seen.add(i));
    return findings.filter((question) => listed.has(question)).length;
  });
  return { perView, unread: findings.filter((_, i) => !seen.has(i)) };
}

test("a full report read view by view shows every finding, and few of them twice", () => {
  assert.equal(findings.length, 118);
  const { perView, unread } = readAll(["one-pager", ...CHAPTERS, "scorecard"], "full");
  // 300 when each view also listed the research behind its judgments, 102 of them in the scorecard
  assert.equal(perView.reduce((sum, count) => sum + count, 0), 180);
  assert.equal(perView.at(-1), 5);
  assert.deepEqual(unread, []);
});

test("a direction has no chapter on the team, so its writer gets that research with the chapter that builds on it", () => {
  const views = ["one-pager", ...CHAPTERS.filter((id) => id !== "chapter-overview"), "scorecard"];
  const { scope } = normalizeScope(reg, { mode: "find-a-direction" });
  const { required, background } = scopeRequirement(reg, scope, { browser: true, subagents: true });
  const listed = listedQuestions(reg, views, [], "find-a-direction");
  assert.deepEqual([...required.keys(), ...background.keys()].filter((id) => !listed.has(id)), []);

  const playbook = (mode) => listedQuestions(reg, ["chapter-playbook"], [], mode);
  for (const id of ["team.founders", "team.channels"]) {
    assert.ok(playbook("find-a-direction").has(id), id);
    // A full report writes them up in the chapter on the team
    assert.equal(playbook("full").has(id), false, id);
  }
  // Research another chapter of the report writes up still stays there
  assert.equal(playbook("find-a-direction").has("usage.voices"), false);
});

test("a view lists its own questions and the data behind them, and leaves other research to its chapter", () => {
  const demand = listedQuestions(reg, ["chapter-demand"], [], "full");
  for (const id of ["pricing.plans", "traffic.visits"]) assert.ok(demand.has(id), id);
  const playbook = listedQuestions(reg, ["chapter-playbook"], [], "full");
  assert.ok(playbook.has("directions.candidates"));
  // Data behind the direction verdicts; the research they weigh is written up in other chapters
  assert.ok(playbook.has("demand_terms.volume"));
  assert.equal(playbook.has("usage.voices"), false);
});

test("a view read on its own also lists the research its judgments build on", () => {
  const summary = (mode) => listedQuestions(reg, ["one-pager"], [], mode);
  for (const mode of ["quick", null]) {
    assert.ok(summary(mode).has("product.core"), String(mode));
    assert.ok(summary(mode).has("pricing.plans"), String(mode));
  }
  assert.equal(summary("find-a-direction").has("product.core"), false);
});

test("units list whole units with the data they can use, and no filter lists everything", () => {
  const pricing = listedQuestions(reg, [], ["pricing"], "full");
  assert.ok(pricing.has("pricing.plans"));
  assert.equal(pricing.has("product.core"), false);
  assert.ok(listedQuestions(reg, ["scorecard"], ["pricing"], "full").has("pricing.plans"));
  assert.equal(listedQuestions(reg, [], [], "full"), null);
});

test("the text of a result is one JSON document with a line for each item of a list", () => {
  const result = {
    site: "acme.example",
    coverage: { missing: ["pricing.plans@quick"], expired: [] },
    findings: [{ id: 1, note: "two\nlines" }, { id: 2, items: [{ a: 1 }, { a: 2 }] }, { id: 3 }],
    result: { records: [{ url: "a" }, { url: "b" }] },
    next_cursor: null,
    dropped: undefined,
  };
  const text = resultText(result);
  assert.deepEqual(JSON.parse(text), JSON.parse(JSON.stringify(result)));
  const lines = text.split("\n");
  assert.equal(lines.filter((line) => line.startsWith('{"id":')).length, 3);
  assert.equal(lines.filter((line) => line.startsWith('{"url":')).length, 2);
});

test("a tool with long replies answers in text alone, and its listing promises no structure", async () => {
  const listed = new Map(toolsListResult("legacy").tools.map((tool) => [tool.name, tool]));
  for (const name of ["get_site_research", "query_data_source", "get_task_result"]) {
    assert.equal("outputSchema" in listed.get(name), false, name);
    // The contract still says what the text holds, and servers check replies against it
    assert.ok(mcpToolDefinition(name).outputSchema, name);
  }
  assert.ok(listed.get("plan_teardown").outputSchema);

  const value = { status: "failed", task_id: "task_1", tool: "query_data_source", error: { code: "INTERNAL_ERROR" } };
  const call = async (name, args) => {
    const message = { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } };
    return (await handleMcpMessage(JSON.stringify(message), async () => okOutcome(value))).body.result;
  };
  const long = await call("get_task_result", { task_id: "task_1" });
  assert.equal(long.structuredContent, undefined);
  assert.deepEqual(JSON.parse(long.content[0].text).error, value.error);
  const short = await call("get_my_projects", {});
  assert.deepEqual(JSON.parse(short.content[0].text), short.structuredContent);
});

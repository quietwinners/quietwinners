// A source that failed when the plan was confirmed: fetched again on request, fetched again by the
// judgment that reads it, and named as a gap when it fails once more. Prices and charges are made up.
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";

import {
  canRetry,
  createToolDispatcher,
  defaultRegistry,
  JUDGED_WITHOUT,
  JUDGMENT_UNITS,
  judgmentInputs,
  McpToolError,
  mcpToolDefinition,
  validateToolArguments,
  validateToolResult,
} from "@quietwinners/core";

import { createLocalRuntime } from "../dist/index.js";
import { answerOpenQuestions, nextStepProblems } from "./helpers.mjs";

const SITE = "acme.example";
const OVERVIEW = "search.overview";
const TODAY = "2026-12-24";
const reg = defaultRegistry();
const folders = [];
after(() => Promise.all(folders.map((dir) => rm(dir, { recursive: true, force: true }))));

const down = (question) => ({ question, status: "failed", error: "The source did not answer" });
const found = (question) => ({
  question,
  status: "ok",
  value: question === "traffic.channels" ? [{ channel: "search", share: 0.6 }] : [],
  statement: `${question} is in.`,
  asOf: TODAY,
  evidence: [{ kind: "observation", url: `https://${SITE}`, source: "local", line: { kind: "observation", url: `https://${SITE}`, steps: ["Looked."], observed_at: TODAY } }],
});

/** What reading a thread by its link brings: the post and two comments. */
const thread = (url) => [
  { platform: "reddit", kind: "post", title: "Acme", text: "Acme is out", url, date: TODAY },
  ...["Nice", "Thanks"].map((text, i) => ({ platform: "reddit", kind: "comment", text, url: `${url}c${i}/`, date: TODAY, on: { url } })),
];

/**
 * A plan on a server whose sources in `fails` are down until a test takes them out, with prices, a
 * ledger of what was charged, and a judge that writes down what it was given.
 */
async function teardown({ fails = [OVERVIEW], mode = "full", focus, prices = { [OVERVIEW]: 100, "peers.similar": 0 }, answer = found } = {}) {
  const dir = await mkdtemp(join(tmpdir(), "qw-retry-"));
  folders.push(dir);
  const runtime = createLocalRuntime({ dbPath: join(dir, "qw.db"), env: { QUIETWINNERS_HOME: dir }, dataFetcherOptions: { disableExternalApis: true }, now: () => new Date(`${TODAY}T09:00:00Z`) });
  const state = { fails: new Set(fails), fetched: [], charged: [], judged: [], known: [] };
  const free = await runtime.ports.billing.priceList(reg);
  const dispatch = createToolDispatcher({
    ...runtime.ports,
    dataFetcher: {
      precheck: async () => ({ verdict: "pass" }),
      collectAuto: async (_site, questions, known) => {
        state.fetched.push([...questions]);
        state.known.push(known);
        await new Promise((resolve) => setTimeout(resolve, 5));
        return { items: questions.map((q) => (state.fails.has(q) ? down(q) : answer(q))) };
      },
      queryOnDemand: async (_site, _question, items) =>
        items.map((params) => ({ params, status: "ok", summary: "Read.", records: thread(params.url), evidence: [] })),
    },
    billing: Object.assign(Object.create(runtime.ports.billing), {
      priceList: async () => ({ ...free, data: { ...free.data, ...prices }, judgments: { ...free.judgments, engine: { quick: 50, deep: 150 } } }),
      balanceUnits: async () => 100_000,
      charge: async (_plan, units, key) => void state.charged.push([units, key]),
    }),
    judgmentRunner: {
      runJudgment: async ({ inputs, gaps, judgment, level }) => {
        state.judged.push({ inputs: inputs.map((f) => f.question), gaps });
        const say = (question, value) => ({ question, param: null, level, status: "supported", claimType: "estimated", value, statement: `${question} judged.`, evidenceNos: [] });
        return { status: "ok", chargedUnits: 150, findings: judgment === "engine" ? [say("engine.primary", "seo-led: x"), say("engine.site_type", "saas")] : [] };
      },
    },
  });
  const call = async (name, args) => {
    assert.equal(validateToolArguments(name, args), null, name);
    let out;
    try {
      out = await dispatch(name, args);
    } catch (error) {
      if (!(error instanceof McpToolError)) throw error;
      out = error.toOutcome();
    }
    if (out.type === "ok") assert.equal(validateToolResult(name, { ...out.value, ...(out.notices ? { notices: out.notices } : {}), ...(out.next ? { next: out.next } : {}) }), null, name);
    // A self-hosted server never reaches a cap, and its code for raising one is not made to be sent
    for (const step of out.next ?? []) if (step.hint !== "RAISE_CAP_AFTER_USER_AGREES") assert.deepEqual(nextStepProblems(step), [], step.hint);
    return out;
  };
  const quote = await call("plan_teardown", { site: SITE, ...(focus ? { focus } : { mode }), host_capabilities: { browser: false, subagents: true } });
  const { value } = await call("confirm_teardown_plan", { action: "confirm", plan_token: quote.value.plan_token });
  const planId = value.plan_id;
  const plan = () => runtime.siteResearch.findPlanById(planId);
  const retry = (question) => call("query_data_source", { plan_id: planId, question, retry: true });
  const research = (args = {}) => call("get_site_research", { site: SITE, plan_id: planId, ...args });
  const judge = (level = "deep") => call("run_site_judgment", { plan_id: planId, judgment: "engine", level });
  return { runtime, call, planId, taskId: value.task_id, plan, retry, research, judge, state };
}

describe("a source that failed when the plan was confirmed", () => {
  it("says how to have it fetched again, everywhere it is told about", async () => {
    const { call, taskId, research, planId } = await teardown();
    const how = /^The source did not answer\. To have it fetched again, call `query_data_source` with `question` `search\.overview` and `retry` true\.$/;
    const { value: task } = await call("get_task_result", { task_id: taskId });
    assert.match(task.result.collected.find((c) => c.question === OVERVIEW).note, how);
    const { value } = await research();
    assert.match(value.auto_data.find((d) => d.question === OVERVIEW).note, how);
    const { value: card } = await research({ detail: "card", card: "acquisition" });
    assert.match(card.card.baseline.unreachable.find((u) => u.source === OVERVIEW).reason, how);
    // Following it to the letter is a valid call
    assert.equal(validateToolArguments("query_data_source", { plan_id: planId, question: OVERVIEW, retry: true }), null);
  });

  it("is fetched again at its quoted price, and paid for only when it answers", async () => {
    const { retry, plan, state, research } = await teardown();
    const spent = (await plan()).spentUnits;
    const failed = await retry(OVERVIEW);
    const [result] = failed.value.results;
    assert.deepEqual([result.status, result.error_code, failed.value.charged_credits, failed.notices[0].code], ["failed", "SOURCE_UNAVAILABLE", 0, "PARTIAL_FAILURE"]);
    assert.match(result.summary, /`retry` true\.$/);
    assert.deepEqual([state.charged, (await plan()).spentUnits], [[], spent]);

    state.fails.clear();
    const ok = await retry(OVERVIEW);
    assert.deepEqual([ok.value.results[0].status, ok.value.results[0].summary, ok.value.charged_credits], ["ok", "search.overview is in.", 10]);
    assert.ok(ok.value.results[0].evidence_id);
    assert.equal((await plan()).spentUnits, spent + 100);
    const { value } = await research();
    assert.deepEqual(value.auto_data.find((d) => d.question === OVERVIEW), { question: OVERVIEW, status: "ok", as_of: TODAY });
    assert.ok(!value.coverage.failed.some((ref) => ref.startsWith(OVERVIEW)));

    // In by now: read back, not bought twice
    const again = await retry(OVERVIEW);
    assert.deepEqual([again.value.results[0].status, again.value.charged_credits, again.notices[0].code], ["cached", 0, "CACHED_RESULT"]);
    assert.equal(state.charged.length, 1);
    assert.equal(state.fetched.filter((qs) => qs.includes(OVERVIEW)).length, 3);
  });

  it("is fetched once when two ask for it at the same time", async () => {
    const { retry, state } = await teardown();
    state.fails.clear();
    const both = await Promise.all([retry(OVERVIEW), retry(OVERVIEW)]);
    assert.deepEqual(both.map((out) => out.value.results[0].status).sort(), ["cached", "ok"]);
    assert.deepEqual([state.charged.length, state.fetched.length], [1, 2]);
  });

  it("stays within the plan's cap", async () => {
    const { runtime, retry, planId, plan, state } = await teardown();
    state.fails.clear();
    await runtime.siteResearch.updatePlan(planId, { spentUnits: (await plan()).maxUnits - 99 });
    const out = await retry(OVERVIEW);
    assert.deepEqual([out.code, out.next[0].hint, state.charged, state.fetched.length], ["PLAN_CAP_REACHED", "RAISE_CAP_AFTER_USER_AGREES", [], 1]);
  });

  it("costs nothing when it turns out not to apply, and an empty answer is an answer", async () => {
    const { retry, state } = await teardown({ fails: [OVERVIEW], answer: (question) => ({ question, status: question === OVERVIEW ? "not_applicable" : "not_found", statement: `${question}: nothing.`, asOf: TODAY }) });
    state.fails.clear();
    const out = await retry(OVERVIEW);
    assert.deepEqual([out.value.results[0].status, out.value.charged_credits, state.charged], ["ok", 0, []]);
  });

  it("takes what was read on the site along when it is fetched without the others", async () => {
    const { runtime, retry, state } = await teardown({ fails: ["social.site_mentions"] });
    const visit = { as_of: TODAY, brand: "Acme", search_as: [], check_only: [], pages: {}, excerpts: [] };
    await runtime.siteResearch.savePanel(SITE, "site-visit", { data: visit, refs: [] });
    await retry("social.site_mentions");
    assert.deepEqual([state.fetched.at(-1), state.known.at(-1)], [["social.site_mentions"], { visit }]);
  });
});

describe("what `retry` is for", () => {
  it("is every source a plan collects by itself, except what decides whether the site is taken on", async () => {
    const enumOf = mcpToolDefinition("query_data_source").inputSchema.properties.question.enum;
    const automatic = [...reg.questions.values()].filter((q) => q.fetchMode === "auto_on_confirm" || q.fetchMode === "derived").map((q) => q.id);
    const retried = automatic.filter((id) => canRetry(reg, id));
    assert.deepEqual(automatic.filter((id) => !retried.includes(id)), ["admission.alive", "admission.restricted", "admission.cloak"]);
    // Backlinks are fetched outside plans only
    assert.deepEqual(retried.filter((id) => !enumOf.includes(id)), ["search.backlinks"]);
    for (const id of [OVERVIEW, "peers.similar", "traffic.visits", "traction.time", "reviews_data.ratings"]) assert.ok(retried.includes(id), id);
  });

  it("is said to whoever sends it for something else, or leaves it out", async () => {
    const { call, planId, state } = await teardown();
    const problem = async (args) => (await call("query_data_source", { plan_id: planId, ...args })).data.fields[0];
    assert.match((await problem({ question: "traffic.rivals", retry: true })).problem, /looked up item by item: send its `items` again/);
    assert.match((await problem({ question: OVERVIEW })).problem, /the answer is in `get_site_research`\. If the source failed, send `retry` true/);
    assert.match((await problem({ question: OVERVIEW, items: [{ keyword: "x" }] })).problem, /takes no lookups for it: if it failed, send `retry` true/);
    // Next to items it says nothing: they are looked up as always
    const lookup = await call("query_data_source", { plan_id: planId, question: "ads.libraries", items: [{ name: "Acme" }], retry: true }).catch((error) => error);
    assert.notEqual(lookup.code, "INVALID_ARGUMENTS");
    assert.equal(state.fetched.length, 1);
  });

  it("is what an empty list points to when the source failed", async () => {
    const { call, planId, runtime } = await teardown({ fails: ["reviews_data.ratings"] });
    const read = async (question) => (await call("query_data_source", { plan_id: planId, question })).data.fields[0].problem;
    assert.match(await read("reviews_data.ratings"), /^`reviews_data\.ratings` was fetched and failed\. The source did not answer\. .*`retry` true\. Or send `items` to look up$/);
    await runtime.siteResearch.updatePlanSource(planId, "reviews_data.ratings", { status: "fetching" });
    assert.match(await read("reviews_data.ratings"), /is still being collected: ask again in a minute/);
  });

  it("names the key to add, and says nothing of trying again where nothing can answer", async () => {
    const dir = await mkdtemp(join(tmpdir(), "qw-retry-keys-"));
    folders.push(dir);
    const site = createServer((_req, res) => res.end("<!doctype html><title>Acme</title><h1>Labels</h1>"));
    await new Promise((resolve) => site.listen(0, "127.0.0.1", resolve));
    after(() => new Promise((resolve) => site.close(resolve)));
    const runtime = createLocalRuntime({
      dbPath: join(dir, "qw.db"),
      env: { HOME: dir, QUIETWINNERS_HOME: dir },
      fetchOptions: { allowPrivateHosts: true },
      dataFetcherOptions: { disableExternalApis: true, siteBaseUrl: () => `http://127.0.0.1:${site.address().port}` },
    });
    const quote = await runtime.dispatch("plan_teardown", { site: SITE, mode: "full", host_capabilities: { browser: false, subagents: false } });
    const { value } = await runtime.dispatch("confirm_teardown_plan", { action: "confirm", plan_token: quote.value.plan_token });
    const { auto_data } = (await runtime.dispatch("get_site_research", { site: SITE, plan_id: value.plan_id })).value;
    const note = (question) => auto_data.find((d) => d.question === question).note;
    assert.match(note(OVERVIEW), /key.*To have it fetched again, call `query_data_source`/s);
    assert.match(note("traction.time"), /so it stays a gap\.$/);
  });
});

describe("a link one card has read", () => {
  it("is in the material of every card opened after that, with the number that brings it back for free", async () => {
    const { call, planId, research, state } = await teardown();
    const url = "https://www.reddit.com/r/apps/comments/abc123/acme/";
    const material = async () => (await research({ detail: "card", card: "rivals" })).value.card.already_read;
    assert.deepEqual(await material(), []);
    const read = await call("query_data_source", { plan_id: planId, question: "social.mentions", items: [{ url }] });
    assert.equal(read.value.results[0].status, "ok");
    const [line] = await material();
    assert.match(line, /^s1: https:\/\/www\.reddit\.com\/r\/apps\/comments\/abc123, with 2 comments$/);
    const charged = state.charged.length;
    const again = await call("query_data_source", { plan_id: planId, question: "social.mentions", refs: [line.split(":")[0]] });
    assert.deepEqual([again.value.results[0].total_records, again.value.charged_credits, state.charged.length], [3, 0, charged]);
  });
});

describe("a judgment whose source failed", () => {
  /** Every question the agent answers is in; only the server's own sources can be missing. */
  const ready = async (options) => {
    const t = await teardown(options);
    await answerOpenQuestions(t.runtime, t.planId);
    return t;
  };

  it("is offered, fetches the source itself, and reads it", async () => {
    const { research, judge, state, plan } = await ready();
    const { next, value } = await research({ detail: "overview" });
    assert.ok(value.overview.ready_judgments.includes("engine.primary@deep"));
    assert.ok(next.some((step) => step.hint === "RUN_JUDGMENT" && step.args.judgment === "engine"));
    const spent = (await plan()).spentUnits;
    state.fails.clear();
    const out = await judge();
    assert.equal(out.type, "ok");
    assert.deepEqual([state.judged[0].inputs.includes(OVERVIEW), state.judged[0].gaps], [true, []]);
    // The source at its price, then the judgment
    assert.deepEqual(state.charged.map(([units]) => units), [100, 150]);
    assert.equal((await plan()).spentUnits, spent + 250);
    assert.equal(out.value.findings[0].statement, "engine.primary judged.");
  });

  it("is made without it when it fails again, and says what that leaves open", async () => {
    const { judge, state, research } = await ready();
    const out = await judge();
    assert.equal(out.type, "ok");
    assert.deepEqual([state.judged[0].inputs.includes(OVERVIEW), state.judged[0].gaps], [false, [OVERVIEW]]);
    assert.deepEqual(state.charged.map(([units]) => units), [150]);
    const [primary, siteType] = out.value.findings;
    assert.equal(primary.statement, `engine.primary judged. ${JUDGED_WITHOUT[OVERVIEW]}`);
    // The site type does not rest on search data
    assert.equal(siteType.statement, "engine.site_type judged.");

    // Once the source is in, the judgment made without it is out of date and can be made again
    state.fails.clear();
    const again = await judge();
    assert.deepEqual([again.value.reused, state.judged.length, state.judged[1].gaps], [false, 2, []]);
    assert.deepEqual((await research({ detail: "overview" })).value.overview.outdated_judgments.filter((j) => j.question.startsWith("engine")), []);
  });

  it("still waits for what the agent has to answer, and names only that", async () => {
    const { judge, state } = await teardown();
    const out = await judge();
    assert.equal(out.code, "JUDGMENT_INPUTS_MISSING");
    assert.ok(out.data.missing.length);
    assert.ok(out.data.missing.every((ref) => ref.startsWith("acquisition.")), out.data.missing.join());
    // Nothing is fetched for a judgment that cannot be made yet
    assert.equal(state.fetched.length, 1);
  });

  it("stays open, free of charge, when there is nothing else to judge on", async () => {
    const { judge, state } = await ready({ mode: "quick", fails: ["traffic.visits", "traffic.channels", "traffic.geo_device"] });
    const out = await judge("quick");
    assert.equal(out.type, "ok");
    assert.deepEqual([state.judged, state.charged, out.value.charged_credits], [[], [], 0]);
    const [primary] = out.value.findings;
    assert.deepEqual([primary.status, primary.statement], ["uncertain", `Not enough data. ${JUDGED_WITHOUT["traffic.channels"]}`]);
  });

  it("has a sentence for every source of the server's own that a judgment reads", () => {
    const read = new Set(
      JUDGMENT_UNITS.flatMap((unit) => [1, 2].flatMap((level) => [...judgmentInputs(reg, unit, level).keys()])).filter((id) => canRetry(reg, id)),
    );
    assert.deepEqual([...read].filter((id) => !Object.hasOwn(JUDGED_WITHOUT, id)), []);
    assert.deepEqual(Object.keys(JUDGED_WITHOUT).filter((id) => !read.has(id)), []);
  });
});

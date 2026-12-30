import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";

import { createToolDispatcher, defaultRegistry, handleMcpMessage, validateToolResult } from "@quietwinners/core";

import { createLocalRuntime, RoutedDataFetcher } from "../dist/index.js";

const HOST = "acme.example";
const SITE = { host: HOST, domain: HOST };
const QUESTION = "social.site_mentions";
const ASKED = ["admission.identity", "store.metrics", QUESTION];
const visit = { as_of: "2026-12-23", brand: "Acme", search_as: [], check_only: [], pages: {}, excerpts: [] };

const hackerNews = (id, text) => ({ kind: "post", platform: "hacker_news", url: `https://news.ycombinator.com/item?id=${id}`, date: "2026-10-01", title: text, text, author: "pg" });
const tweet = (id, text) => ({ kind: "post", platform: "x", url: `https://x.com/fan/status/${id}`, date: "2026-10-01", text, author: "fan" });

const FOUND = { status: "ok", errorCode: null, summary: "Found.", records: [hackerNews(1, "acme.example is down"), hackerNews(2, "Ask HN: anything")] };

/** The free collectors, with what each search finds; `asked` gets every search they make. */
const freeSources = (asked, apps = [], answer = FOUND) => ({
  precheck: async () => ({ verdict: "pass" }),
  collectAuto: async (_site, questions) => ({
    items: questions.map((question) => ({
      question,
      status: "ok",
      value: "x",
      statement: "ok",
      ...(question === "admission.identity" ? { visit } : {}),
      ...(question === "store.metrics" ? { apps } : {}),
    })),
  }),
  queryOnDemand: async (_site, _question, items) =>
    items.map((params) => {
      asked.push(`${params.platform} ${params.query}`);
      return { params, ...answer };
    }),
});

/** A keyed provider that searches posts, and one that knows ranks. */
const provider = (id, questions, fetch) => ({
  id,
  tier: "byok",
  displayName: id,
  keyEnvVar: `${id.toUpperCase()}_API_KEY`,
  supportsQuestion: (question) => questions.includes(question),
  isConfigured: () => true,
  fetch,
});
const postSearch = (asked) =>
  provider("tavily", ["social.mentions"], async ({ params }) => {
    asked.push(`${params.platform} ${params.query}`);
    if (params.platform === "tiktok") return { status: "error", providerId: "tavily", tier: "byok", code: "UPSTREAM_ERROR", retryable: true, message: "timed out" };
    const records = params.platform === "x" ? [tweet(params.query === "Acme" ? 12 : 11, "Acme saved me")] : [];
    return { status: "done", providerId: "tavily", tier: "byok", results: [{ question: "social.mentions", status: records.length ? "ok" : "not_found", summary: "s", records }] };
  });
const ranks = (value) =>
  provider("ahrefs", ["search.rankings"], async () => ({
    status: "done",
    providerId: "ahrefs",
    tier: "byok",
    results: [{ question: "search.rankings", status: value.length ? "ok" : "not_found", summary: "s", value }],
  }));

const fetcherWith = (providers, free) =>
  new RoutedDataFetcher({
    free,
    registry: defaultRegistry(),
    resolveProviders: async () => ({ config: { version: 1 }, providers }),
    now: () => new Date("2026-12-23T12:00:00Z"),
  });
const mentionsOf = async (providers, asked, apps) =>
  (await fetcherWith(providers, freeSources(asked, apps)).collectAuto(SITE, ASKED)).items.find((item) => item.question === QUESTION);

describe("posts about the site on a self-hosted server", () => {
  it("come from Hacker News without a key, and say what the other platforms need", async () => {
    const asked = [];
    const item = await mentionsOf([], asked);
    assert.deepEqual(asked, [`hacker_news ${HOST}`]);
    assert.equal(item.status, "ok");
    assert.deepEqual(item.value, [{ platform: "hacker_news", by: "address", query: HOST, posts: 2, about_site: 1 }]);
    assert.deepEqual(item.records.map((r) => r.matched_by), ["address", "nothing"]);
    assert.match(item.note, /^Not searched: Reddit, X, YouTube and TikTok \(No data provider on this server answers social\.mentions\)\.$/);
    assert.match(item.statement, /Acme was not searched alone: no web search could show/);
  });

  it("use the keys there are, and the name once the site ranks first for it", async () => {
    const asked = [];
    const item = await mentionsOf([postSearch(asked), ranks([{ keyword: "acme tools", position: 4 }, { keyword: "acme", position: 1 }])], asked);
    assert.deepEqual([...asked].sort(), [
      'hacker_news "Acme"',
      `hacker_news ${HOST}`,
      `reddit "${HOST}"`,
      "reddit Acme",
      `tiktok "${HOST}"`,
      "x Acme",
      `x ${HOST}`,
      "youtube Acme",
      `youtube ${HOST}`,
    ]);
    // TikTok did not answer the first search, so its key is not used for a second one
    assert.match(item.note, /^Not searched: TikTok \(tavily failed \(UPSTREAM_ERROR\): timed out\)\.$/);
    assert.equal(item.records.filter((r) => r.matched_by === "name Acme").length, 2);
  });

  it("leave the name out when the site does not rank first for it, or when no rank is known", async () => {
    const says = /Acme was not searched alone: no web search could show/;
    for (const value of [[{ keyword: "acme", position: 3 }], []]) {
      const asked = [];
      const item = await mentionsOf([postSearch(asked), ranks(value)], asked);
      assert.ok(!asked.some((line) => / "?acme"?$/i.test(line)), String(asked));
      assert.match(item.statement, says);
    }
  });

  it("search the app's name with the rest", async () => {
    const asked = [];
    await mentionsOf([postSearch(asked), ranks([])], asked, [{ store: "app_store", id: "9990001111", name: "Acme: Label Maker", seller: "Jane Doe" }]);
    assert.ok(asked.includes("x Acme Label Maker"));
    assert.ok(asked.includes("reddit Jane Doe"));
  });

  it("are left out when the plan does not ask for them", async () => {
    const asked = [];
    const { items } = await fetcherWith([postSearch(asked)], freeSources(asked)).collectAuto(SITE, ["admission.identity"]);
    assert.deepEqual(items.map((item) => item.question), ["admission.identity"]);
    assert.deepEqual(asked, []);
    assert.ok((await fetcherWith([], freeSources([])).availableQuestions([QUESTION])).has(QUESTION));
  });
});

describe("posts about the site in a plan", () => {
  let dir;
  let runtime;
  let call;
  let planId;
  let taskId;

  before(async () => {
    dir = await mkdtemp(join(tmpdir(), "qw-site-posts-"));
    runtime = createLocalRuntime({ dbPath: join(dir, "quietwinners.db"), env: { QUIETWINNERS_HOME: dir }, dataFetcherOptions: { disableExternalApis: true } });
    const dispatch = createToolDispatcher({ ...runtime.ports, dataFetcher: fetcherWith([], freeSources([])) });
    call = async (name, args) => {
      const reply = await handleMcpMessage(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }), dispatch);
      const { isError, content } = reply.body.result;
      const result = reply.body.result.structuredContent ?? JSON.parse(content[0].text);
      if (isError) return { failed: content[0].text };
      assert.equal(validateToolResult(name, result), null, name);
      return result;
    };
    const plan = await call("plan_teardown", { site: HOST, mode: "full", host_capabilities: { browser: false, subagents: false } });
    assert.deepEqual(plan.auto_fetched_on_confirm.find((a) => a.question === QUESTION), { question: QUESTION, credits: 0, reused: false, max_items: 21, credits_per_item: 0 });
    const confirmed = await call("confirm_teardown_plan", { action: "confirm", plan_token: plan.plan_token });
    planId = confirmed.plan_id;
    taskId = confirmed.task_id;
  });

  after(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("report a platform that was not searched where the other sources are reported", async () => {
    const { result } = await call("get_task_result", { task_id: taskId });
    const collected = result.collected.find((c) => c.question === QUESTION);
    assert.equal(collected.status, "ok");
    assert.match(collected.note, /^Not searched: Reddit, X, YouTube and TikTok/);
    const { auto_data } = await call("get_site_research", { site: HOST, plan_id: planId });
    const listed = auto_data.find((a) => a.question === QUESTION);
    assert.equal(listed.status, "ok");
    assert.match(listed.note, /^Not searched: /);
  });

  it("are read without a search, matched ones first, and cited by number", async () => {
    const [found] = (await call("query_data_source", { plan_id: planId, question: QUESTION })).results;
    assert.deepEqual(found.records.map((r) => [r.ref, r.matched_by]), [["s1-1", "address"], ["s1-2", "nothing"]]);
    assert.match(found.summary, /^2 posts since 2025-12-23 for acme\.example on Hacker News\. 1 of them gives the site's address or app/);
    const recorded = await call("record_findings", {
      plan_id: planId,
      card: "usage",
      findings: [{ finding_id: "u1", question: "usage.evidence", level: "quick", status: "supported", claim_type: "verified", value: "People report outages.", statement: "People report outages.", evidence: ["s1-1"] }],
    });
    assert.equal(recorded.findings[0].result, "accepted", JSON.stringify(recorded.findings));
  });

  it("come with every card, with the names worth a search", async () => {
    const { card } = await call("get_site_research", { site: HOST, plan_id: planId, detail: "card", card: "pricing" });
    assert.deepEqual(card.baseline.posts.question, QUESTION);
    assert.match(card.baseline.posts.summary, /gives the site's address or app/);
    assert.deepEqual(card.baseline.posts.searched, [{ query: HOST, about_site: { hacker_news: "1 of 2" } }]);
    assert.deepEqual(card.baseline.names.search_as, [HOST]);
  });

  it("count as here already when a card's own search brings them again", async () => {
    const items = [{ query: "acme outage", platform: "hacker_news", since: "2026-01-01" }];
    const [again] = (await call("query_data_source", { plan_id: planId, question: "social.mentions", items })).results;
    assert.match(again.seen_before, /^All 2 posts were here already/);
  });

  it("are kept for the next plan of the site", async () => {
    await call("confirm_teardown_plan", { action: "cancel", plan_id: planId });
    const again = await call("plan_teardown", { site: HOST, mode: "full", host_capabilities: { browser: false, subagents: false } });
    assert.deepEqual(again.auto_fetched_on_confirm.find((a) => a.question === QUESTION), { question: QUESTION, credits: 0, reused: true });
  });
});

describe("a plan whose searches found no posts", () => {
  /** What the agent gets for these posts when the platforms answer like this. */
  const readWith = async (answer) => {
    const dir = await mkdtemp(join(tmpdir(), "qw-no-posts-"));
    try {
      const runtime = createLocalRuntime({ dbPath: join(dir, "quietwinners.db"), env: { QUIETWINNERS_HOME: dir }, dataFetcherOptions: { disableExternalApis: true } });
      const dispatch = createToolDispatcher({ ...runtime.ports, dataFetcher: fetcherWith([], freeSources([], [], answer)) });
      const call = async (name, args) => {
        const { result } = (await handleMcpMessage(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }), dispatch)).body;
        const body = JSON.parse(result.content[0].text);
        if (!result.isError) assert.equal(validateToolResult(name, body), null, name);
        return { isError: result.isError === true, body };
      };
      const plan = (await call("plan_teardown", { site: HOST, mode: "full", host_capabilities: { browser: false, subagents: false } })).body;
      const { plan_id } = (await call("confirm_teardown_plan", { action: "confirm", plan_token: plan.plan_token })).body;
      return await call("query_data_source", { plan_id, question: QUESTION });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  };

  it("reads as an answer when there are none", async () => {
    const { isError, body } = await readWith({ status: "not_found", errorCode: null, summary: "Nothing.", records: [] });
    assert.equal(isError, false, JSON.stringify(body));
    assert.deepEqual([body.results[0].records, body.results[0].total_records], [[], 0]);
    assert.match(body.results[0].summary, /^No posts were found since 2025-12-23 for acme\.example on Hacker News\. Not searched: Reddit/);
  });

  it("points to the search the agent can make when none got through", async () => {
    const { isError, body } = await readWith({ status: "failed", errorCode: "SOURCE_UNAVAILABLE", summary: "Hacker News is down.", records: [] });
    assert.equal(isError, true);
    const [{ problem }] = body.error.data.fields;
    assert.match(problem, /^`social\.site_mentions` was fetched and failed\. /);
    assert.match(problem, /`retry` true\. Or search with `social\.mentions`$/);
  });
});

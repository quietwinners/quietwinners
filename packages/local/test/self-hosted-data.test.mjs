// Self-hosted data routing with fake providers: teardowns use the keys in providers.json, a failing
// key never falls through to another provider, and Quiet Winners data spends only approved credits.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { coverFacts } from "@quietwinners/renderer/report/factModel";
import { savedTeardownReport } from "@quietwinners/renderer/report/savedTeardown";
import "@quietwinners/renderer/report/lib/allLocales";

import { createLocalRuntime } from "../dist/runtime.js";
import { viewerCommandFor } from "../dist/viewerCommand.js";
import { toSavedTeardown } from "../dist/viewer/adapt.js";
import { answerOpenQuestions } from "./helpers.mjs";

const SW_KEY = "sw-test-key-0001";
const DATA_KEY_VALUE = "fake-data-key-0001";

let site;

before(async () => {
  const server = createServer((req, res) => {
    if (req.url === "/" || req.url?.startsWith("/?")) {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(
        "<!doctype html><html><head><title>Example Tool</title>" +
          '<meta name="description" content="An example tool for testing.">' +
          "</head><body><h1>Example Tool</h1><p>Pricing from $9 a month.</p></body></html>",
      );
      return;
    }
    res.writeHead(404, { "content-type": "text/plain" });
    res.end("not found");
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  site = { server, baseUrl: `http://127.0.0.1:${server.address().port}` };
});

after(async () => {
  await new Promise((resolve) => site.server.close(resolve));
});

function jsonResponse(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

/**
 * Fake fetch for every keyed provider. `similarweb` and `quietwinners` are handler functions or
 * undefined (an unexpected call fails the test). Every request is recorded.
 */
function fakeProviders({ similarweb, quietwinners } = {}) {
  const calls = [];
  const fetchImpl = async (input, init = {}) => {
    const url = new URL(typeof input === "string" ? input : input.url);
    if (url.hostname === "api.similarweb.com") {
      calls.push({ provider: "similarweb", url });
      assert.ok(similarweb, `unexpected Similarweb call: ${url.pathname}`);
      return similarweb(url);
    }
    if (url.hostname === "mcp.quietwinners.com") {
      const body = JSON.parse(String(init.body ?? "{}"));
      const auth = new Headers(init.headers).get("authorization");
      const call = { provider: "quietwinners", url, auth, name: body.params?.name, args: body.params?.arguments ?? {} };
      calls.push(call);
      assert.ok(quietwinners, `unexpected Quiet Winners data call: ${call.name}`);
      return jsonResponse(200, { jsonrpc: "2.0", id: body.id, result: quietwinners(call) });
    }
    throw new Error(`unexpected request to ${url.href}`);
  };
  return { calls, fetchImpl };
}

function swVisitsOk(url) {
  if (url.pathname.endsWith("/total-traffic-and-engagement/visits")) {
    assert.equal(url.searchParams.get("api_key"), SW_KEY);
    return jsonResponse(200, {
      meta: { last_updated: "2026-11-30" },
      visits: [
        { date: "2026-10-01", visits: 41000 },
        { date: "2026-11-01", visits: 52000 },
      ],
    });
  }
  if (url.pathname.endsWith("/traffic-sources/overview-share")) {
    assert.equal(url.searchParams.get("api_key"), SW_KEY);
    return jsonResponse(200, {
      meta: { last_updated: "2026-11-30" },
      overview: [
        { source_type: "Search", share: 0.55 },
        { source_type: "Direct", share: 0.35 },
        { source_type: "Social", share: 0.1 },
      ],
    });
  }
  if (url.pathname.endsWith("/geo/traffic-by-country")) {
    assert.equal(url.searchParams.get("api_key"), SW_KEY);
    return jsonResponse(200, {
      meta: { last_updated: "2026-11-30" },
      records: [
        { country_code: "us", country_name: "United States", share: 0.6 },
        { country_code: "gb", country_name: "United Kingdom", share: 0.4 },
      ],
    });
  }
  return jsonResponse(404, { error: "unknown endpoint" });
}

/** Quiet Winners data that needs `needed` credits for any question and charges only within max_credits. */
function qwPriced(needed) {
  return (call) => {
    assert.equal(call.name, "query_site_data");
    assert.equal(call.auth, `Bearer ${DATA_KEY_VALUE}`);
    const cap = call.args.max_credits;
    if (typeof cap !== "number" || cap < needed) {
      return {
        isError: true,
        structuredContent: {
          error: {
            code: "QUOTE_CHANGED",
            retryable: false,
            message: `This query requires ${needed} credits, which exceeds your max_credits limit of ${cap}. No credits were charged.`,
            data: { quoted_credits: cap ?? 0, new_credits: needed },
          },
        },
      };
    }
    return {
      structuredContent: {
        status: "done",
        site: call.args.site,
        provider: "quietwinners",
        results: call.args.questions.map((question) => ({
          question,
          status: "ok",
          charged_credits: needed / call.args.questions.length,
          as_of: "2026-12-01",
          value: { note: `fake ${question}` },
          summary: `Fake ${question} for ${call.args.site}.`,
          error_code: null,
        })),
        charged_credits: needed,
        balance_credits: 100 - needed,
      },
    };
  };
}

function makeRuntime({ providers, fetchImpl, viewerCommand }) {
  const dir = mkdtempSync(join(tmpdir(), "qw-self-hosted-"));
  const providersConfigPath = join(dir, "providers.json");
  if (providers) writeFileSync(providersConfigPath, JSON.stringify(providers, null, 2));
  const runtime = createLocalRuntime({
    dbPath: join(dir, "qw.db"),
    playbooksDir: join(dir, "playbooks"),
    providersConfigPath,
    // A clean environment so keys from the machine running the tests never leak in.
    env: { HOME: dir, QUIETWINNERS_HOME: dir, QUIETWINNERS_NO_UPDATE_CHECK: "1" },
    fetchOptions: { allowPrivateHosts: true },
    dataFetcherOptions: { disableExternalApis: true, siteBaseUrl: () => site.baseUrl },
    byokFetchImpl: fetchImpl,
    providerSleep: async () => {},
    releaseVersionProvider: null,
    viewerCommand,
  });
  return {
    runtime,
    cleanup() {
      runtime.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

async function teardown(runtime) {
  const plan = await runtime.dispatch("plan_teardown", {
    site: "example.com",
    mode: "full",
    host_capabilities: { browser: true, subagents: true },
  });
  assert.equal(plan.type, "ok", JSON.stringify(plan));
  assert.equal(plan.value.quote.credits, 0, "a self-hosted plan quotes no credits");
  const confirmed = await runtime.dispatch("confirm_teardown_plan", {
    action: "confirm",
    plan_token: plan.value.plan_token,
  });
  assert.equal(confirmed.type, "ok", JSON.stringify(confirmed));
  const research = await runtime.dispatch("get_site_research", { site: "example.com" });
  assert.equal(research.type, "ok", JSON.stringify(research));
  return new Map(research.value.auto_data.map((item) => [item.question, item]));
}

describe("self-hosted data providers in teardowns", () => {
  it("without any key keeps the free data and names the keys that would answer the rest", async () => {
    const fake = fakeProviders();
    const { runtime, cleanup } = makeRuntime({ fetchImpl: fake.fetchImpl });
    try {
      const auto = await teardown(runtime);
      assert.equal(auto.get("admission.alive")?.status, "ok");
      assert.equal(auto.get("admission.identity")?.status, "ok");
      assert.equal(auto.get("stack.fingerprint")?.status, "empty", "the page shows no known tool");
      // HOME is the test folder, so the providers.json this server reads shows as ~/providers.json.
      // The Quiet Winners data key is named first, also in the example entry.
      const where = (vars, id) =>
        `in \`~/providers\\.json\` \\(for example \`\\{"version": 1, "byok": \\{"${id}": \\{"enabled": true, "apiKey": "\\.\\.\\."\\}\\}\\}\`\\) or on the Settings page of the local viewer \\(start it with \`quietwinners serve\`\\), which apply to the next call, or as an environment variable of this server \\(${vars}\\), which applies once the server restarts\\. To have it fetched again, call \`query_data_source\``;
      const expectations = {
        "traffic.visits": new RegExp(`Add a key for Quiet Winners data or Similarweb ${where("`QUIETWINNERS_API_KEY` or `SIMILARWEB_API_KEY`", "quietwinners")}`),
        "traffic.channels": new RegExp(`Add a key for Quiet Winners data or Similarweb ${where("`QUIETWINNERS_API_KEY` or `SIMILARWEB_API_KEY`", "quietwinners")}`),
        "search.overview": new RegExp(`Add a key for Quiet Winners data, Ahrefs or Semrush ${where("`QUIETWINNERS_API_KEY`, `AHREFS_API_KEY` or `SEMRUSH_API_KEY`", "quietwinners")}`),
        "ads.libraries": new RegExp(`Add a key for Quiet Winners data ${where("`QUIETWINNERS_API_KEY`", "quietwinners")}`),
        "reviews_data.ratings": new RegExp(`Add a key for Quiet Winners data or Tavily ${where("`QUIETWINNERS_API_KEY` or `TAVILY_API_KEY`", "quietwinners")}`),
        "traction.time": /^This self-hosted server does not estimate traction\.time \(time from launch to clear traction, .*\), so it stays a gap\.$/,
      };
      for (const [question, note] of Object.entries(expectations)) {
        const item = auto.get(question);
        assert.equal(item?.status, "failed", question);
        assert.match(item.note ?? "", note, question);
        assert.doesNotMatch(item.note ?? "", /login|account|research it yourself|work it out/i, question);
      }
      assert.deepEqual(fake.calls, [], "no provider is called without a key");
    } finally {
      cleanup();
    }
  });

  it("calls the configured third-party key first and asks Quiet Winners data only for a quote", async () => {
    const fake = fakeProviders({ similarweb: swVisitsOk, quietwinners: qwPriced(4) });
    const { runtime, cleanup } = makeRuntime({
      fetchImpl: fake.fetchImpl,
      providers: {
        version: 1,
        byok: {
          similarweb: { enabled: true, apiKey: SW_KEY },
          quietwinners: { enabled: true, apiKey: DATA_KEY_VALUE },
        },
      },
    });
    try {
      const auto = await teardown(runtime);
      assert.equal(auto.get("traffic.visits")?.status, "ok");
      assert.equal(auto.get("traffic.channels")?.status, "ok");
      const swCalls = fake.calls.filter((c) => c.provider === "similarweb");
      assert.ok(swCalls.some((c) => c.url.pathname.endsWith("/visits")), "Similarweb answered visits");
      assert.ok(swCalls.some((c) => c.url.pathname.endsWith("/overview-share")), "Similarweb answered channels");

      const qwCalls = fake.calls.filter((c) => c.provider === "quietwinners");
      assert.ok(qwCalls.length > 0, "Quiet Winners data was asked for the questions only it answers");
      for (const call of qwCalls) {
        assert.equal(call.args.max_credits, 0, "teardown collection never offers credits");
        assert.ok(!call.args.questions.includes("traffic.visits"), "traffic.visits stays with Similarweb");
        assert.ok(!call.args.questions.includes("traffic.channels"), "traffic.channels stays with Similarweb");
      }
      for (const question of ["search.overview", "ads.libraries", "reviews_data.ratings"]) {
        const item = auto.get(question);
        assert.equal(item?.status, "failed", question);
        assert.match(item.note ?? "", /for 4 credits/, question);
        assert.match(item.note ?? "", /Nothing was charged/, question);
        assert.match(item.note ?? "", /max_credits 4/, question);
      }

      const findings = await runtime.siteResearch.getFindings("example.com");
      const visits = findings.find((f) => f.question === "traffic.visits" && f.state === "valid");
      assert.equal(visits?.status, "supported");
      assert.equal(visits?.value?.low, 52000);
    } finally {
      cleanup();
    }
  });

  it("reports a failing third-party key and never tries Quiet Winners data instead", async () => {
    const fake = fakeProviders({
      similarweb: () => jsonResponse(401, { error: "invalid api key" }),
      quietwinners: qwPriced(4),
    });
    const { runtime, cleanup } = makeRuntime({
      fetchImpl: fake.fetchImpl,
      providers: {
        version: 1,
        byok: {
          similarweb: { enabled: true, apiKey: SW_KEY },
          quietwinners: { enabled: true, apiKey: DATA_KEY_VALUE },
        },
      },
    });
    try {
      const auto = await teardown(runtime);
      for (const question of ["traffic.visits", "traffic.channels"]) {
        const item = auto.get(question);
        assert.equal(item?.status, "failed", question);
        assert.match(item.note ?? "", /Similarweb failed \(AUTH_INVALID\)/, question);
      }
      const qwQuestions = fake.calls
        .filter((c) => c.provider === "quietwinners")
        .flatMap((c) => c.args.questions);
      assert.ok(!qwQuestions.includes("traffic.visits"));
      assert.ok(!qwQuestions.includes("traffic.channels"));

      // query_site_data behaves the same: the error comes back, nothing switches provider.
      const before = fake.calls.length;
      const direct = await runtime.dispatch("query_site_data", {
        site: "example.com",
        questions: ["traffic.visits"],
        max_credits: 10,
      });
      assert.equal(direct.type, "error");
      assert.equal(direct.data?.provider, "similarweb");
      assert.deepEqual(
        fake.calls.slice(before).map((c) => c.provider),
        ["similarweb"],
      );
    } finally {
      cleanup();
    }
  });
});

describe("Quiet Winners data credits", () => {
  it("spends only the approved max_credits and stops with QUOTE_CHANGED when more are needed", async () => {
    const fake = fakeProviders({ quietwinners: qwPriced(6) });
    const { runtime, cleanup } = makeRuntime({
      fetchImpl: fake.fetchImpl,
      providers: { version: 1, byok: { quietwinners: { enabled: true, apiKey: DATA_KEY_VALUE } } },
    });
    try {
      const quoteOnly = await runtime.dispatch("query_site_data", {
        site: "example.com",
        questions: ["ads.libraries"],
      });
      assert.equal(quoteOnly.type, "error");
      assert.equal(quoteOnly.code, "QUOTE_CHANGED");
      assert.deepEqual(quoteOnly.data, { quoted_credits: 0, new_credits: 6 });
      assert.match(quoteOnly.message ?? "", /for 6 credits/);

      const tooLow = await runtime.dispatch("query_site_data", {
        site: "example.com",
        questions: ["ads.libraries"],
        max_credits: 2,
      });
      assert.equal(tooLow.type, "error");
      assert.equal(tooLow.code, "QUOTE_CHANGED");
      assert.deepEqual(tooLow.data, { quoted_credits: 2, new_credits: 6 });

      let findings = await runtime.siteResearch.getFindings("example.com");
      assert.equal(
        findings.some((f) => f.question === "ads.libraries"),
        false,
        "nothing is stored while the cap is too low",
      );

      const approved = await runtime.dispatch("query_site_data", {
        site: "example.com",
        questions: ["ads.libraries"],
        max_credits: 6,
      });
      assert.equal(approved.type, "ok", JSON.stringify(approved));
      assert.equal(approved.value.status, "done");
      assert.equal(approved.value.charged_credits, 6);
      assert.equal(approved.value.results[0].status, "ok");

      assert.deepEqual(
        fake.calls.map((c) => c.args.max_credits),
        [0, 2, 6],
        "each request carried exactly the cap it was given",
      );
      findings = await runtime.siteResearch.getFindings("example.com");
      const stored = findings.find((f) => f.question === "ads.libraries");
      assert.equal(stored?.status, "supported");
      assert.equal(stored?.source, "data_service");
    } finally {
      cleanup();
    }
  });

  it("dates evidence by the day it was looked up, not the day its data is from", async () => {
    // All data of this provider is from 2026-12-01
    const fake = fakeProviders({ quietwinners: qwPriced(0) });
    const { runtime, cleanup } = makeRuntime({
      fetchImpl: fake.fetchImpl,
      providers: { version: 1, byok: { quietwinners: { enabled: true, apiKey: DATA_KEY_VALUE } } },
    });
    const evidence = async () =>
      (await runtime.siteResearch.getEvidence("example.com")).filter(({ source }) => source === "data_service");
    const call = async (tool, args) => {
      const before = (await evidence()).length;
      const out = await runtime.dispatch(tool, args);
      assert.equal(out.type, "ok", JSON.stringify(out));
      return (await evidence()).length - before;
    };
    try {
      await teardown(runtime);
      const collected = (await evidence()).length;
      assert.ok(collected > 0, "collected with the plan");
      const { id: plan_id } = await runtime.siteResearch.findOpenPlan("example.com");
      const items = [{ rival_site: "rival.example" }];
      assert.equal(await call("query_data_source", { plan_id, question: "traffic.rivals", items }), 1);
      const direct = { site: "example.com", questions: ["ads.libraries"], max_credits: 0 };
      assert.equal(await call("query_site_data", direct), 1);
      const today = new Date().toISOString().slice(0, 10);
      assert.deepEqual([...new Set((await evidence()).map(({ line }) => line.observed_at))], [today]);
    } finally {
      cleanup();
    }
  });

  it("follows a per-question override to Quiet Winners data even when a third-party key exists", async () => {
    const fake = fakeProviders({ similarweb: swVisitsOk, quietwinners: qwPriced(3) });
    const { runtime, cleanup } = makeRuntime({
      fetchImpl: fake.fetchImpl,
      providers: {
        version: 1,
        byok: {
          similarweb: { enabled: true, apiKey: SW_KEY },
          quietwinners: { enabled: true, apiKey: DATA_KEY_VALUE },
        },
        questionOverrides: { "traffic.visits": "quietwinners" },
      },
    });
    try {
      const out = await runtime.dispatch("query_site_data", {
        site: "example.com",
        questions: ["traffic.visits"],
        max_credits: 3,
      });
      assert.equal(out.type, "ok", JSON.stringify(out));
      assert.equal(out.value.provider, "quietwinners");
      assert.deepEqual(
        fake.calls.map((c) => c.provider),
        ["quietwinners"],
      );
    } finally {
      cleanup();
    }
  });

  it("never sends the data key anywhere but the official endpoint", async () => {
    const fake = fakeProviders({ quietwinners: qwPriced(1) });
    const { runtime, cleanup } = makeRuntime({
      fetchImpl: fake.fetchImpl,
      providers: {
        version: 1,
        byok: {
          quietwinners: { enabled: true, apiKey: DATA_KEY_VALUE, baseUrl: "https://data.example.net/mcp" },
        },
      },
    });
    try {
      const out = await runtime.dispatch("query_site_data", {
        site: "example.com",
        questions: ["ads.libraries"],
        max_credits: 1,
      });
      assert.equal(out.type, "error");
      assert.equal(out.code, "INVALID_ARGUMENTS");
      assert.match(out.message ?? "", /must target official host mcp\.quietwinners\.com/);
      assert.deepEqual(fake.calls, [], "the key is not sent anywhere");
    } finally {
      cleanup();
    }
  });
});

describe("CLI without an account", () => {
  const cli = join(dirname(fileURLToPath(import.meta.url)), "..", "dist", "cli.js");
  const run = (args) => {
    const home = mkdtempSync(join(tmpdir(), "qw-cli-"));
    try {
      return spawnSync(process.execPath, [cli, ...args], {
        env: { HOME: home, QUIETWINNERS_HOME: home, QUIETWINNERS_NO_UPDATE_CHECK: "1", PATH: process.env.PATH },
        input: "",
        encoding: "utf8",
        timeout: 15_000,
      });
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  };

  it("answers login and logout with the keys to use instead of starting a server", () => {
    for (const word of ["login", "logout"]) {
      const out = run([word]);
      assert.equal(out.status, 1, word);
      assert.match(out.stderr, /no sign-in/, word);
      assert.match(out.stderr, /QUIETWINNERS_API_KEY/, word);
      assert.equal(out.stdout, "", word);
    }
  });

  it("rejects an unknown command instead of starting the stdio server", () => {
    const out = run(["frobnicate"]);
    assert.equal(out.status, 1);
    assert.match(out.stderr, /Unknown command: frobnicate/);
  });
});

describe("a self-hosted teardown without keys has no dead ends", () => {
  it("lists why each source failed, records the judgments as unjudged, and offers a new plan only for gaps it could fill", async () => {
    const fake = fakeProviders();
    const { runtime, cleanup } = makeRuntime({ fetchImpl: fake.fetchImpl });
    try {
      const plan = await runtime.dispatch("plan_teardown", {
        site: "example.com",
        mode: "quick",
        host_capabilities: { browser: false, subagents: false },
      });
      assert.equal(plan.type, "ok", JSON.stringify(plan));
      assert.equal(plan.value.quote.credits, 0);
      const confirmed = await runtime.dispatch("confirm_teardown_plan", { action: "confirm", plan_token: plan.value.plan_token });
      assert.equal(confirmed.type, "ok", JSON.stringify(confirmed));
      const planId = confirmed.value.plan_id;

      // The finished collection task has the contract's shape and says why each source failed.
      const task = await runtime.dispatch("get_task_result", { task_id: confirmed.value.task_id });
      assert.equal(task.type, "ok", JSON.stringify(task));
      assert.equal(task.value.status, "done");
      const result = task.value.result;
      assert.deepEqual(Object.keys(result).sort(), [
        "admission",
        "charged_credits",
        "collected",
        "plan_id",
        "released_credits",
      ]);
      assert.deepEqual(result.admission, { accepted: true });
      assert.equal(result.charged_credits, 0);
      const collected = new Map(result.collected.map((c) => [c.question, c]));
      assert.equal(collected.get("admission.alive")?.status, "ok");
      assert.equal(collected.get("traffic.visits")?.status, "failed");
      assert.match(collected.get("traffic.visits").note, /`SIMILARWEB_API_KEY`/);
      assert.match(collected.get("traction.time")?.note ?? "", /does not estimate traction\.time .* stays a gap/);
      for (const c of result.collected) {
        assert.equal(c.charged_credits, 0, c.question);
        assert.equal(c.status === "failed", typeof c.note === "string" && c.note.length > 0, c.question);
      }

      // While research questions are open, the server does not suggest running the judgments yet.
      const early = await runtime.dispatch("get_site_research", { site: "example.com", plan_id: planId });
      assert.equal((early.next ?? []).some((n) => n.hint === "RUN_JUDGMENT"), false, JSON.stringify(early.next));

      // Without traffic data the revenue and growth-engine judgments still record, as unjudged.
      for (const judgment of ["revenue", "engine"]) {
        const judged = await runtime.dispatch("run_site_judgment", { plan_id: planId, judgment, level: "quick" });
        assert.equal(judged.type, "ok", JSON.stringify(judged));
        assert.equal(judged.value.status, "done");
        assert.ok(judged.value.findings.length > 0, judgment);
        for (const f of judged.value.findings) assert.match(f.statement, /^Not judged: /);
      }
      const open = await runtime.dispatch("get_site_research", { site: "example.com", plan_id: planId });
      const missing = new Set(open.value.coverage.missing.map((ref) => String(ref).split("@")[0]));
      for (const q of ["revenue.estimate", "engine.primary"]) assert.equal(missing.has(q), false, q);
      // No key supplies traffic: the server's gap, not one the agent left
      assert.equal(missing.has("traffic.visits"), false);
      assert.ok(open.value.coverage.failed.includes("traffic.visits@quick"), JSON.stringify(open.value.coverage.failed));
      assert.equal((open.next ?? []).some((n) => n.hint === "RUN_JUDGMENT"), false);

      // Once the plan is closed, a new plan is offered for gaps someone could fill, not for data no key covers.
      const cancelled = await runtime.dispatch("confirm_teardown_plan", { action: "cancel", plan_id: planId });
      assert.equal(cancelled.type, "ok", JSON.stringify(cancelled));
      const trafficOnly = await runtime.dispatch("get_site_research", {
        site: "example.com",
        plan_id: planId,
        units: ["traffic"],
      });
      assert.equal(trafficOnly.type, "ok", JSON.stringify(trafficOnly));
      assert.ok(trafficOnly.value.coverage.failed.length > 0);
      assert.equal((trafficOnly.next ?? []).some((n) => n.hint === "REPLAN"), false);
      const everything = await runtime.dispatch("get_site_research", { site: "example.com", plan_id: planId });
      assert.ok((everything.next ?? []).some((n) => n.hint === "REPLAN"), "open research questions can be filled");
      assert.deepEqual(fake.calls, []);
    } finally {
      cleanup();
    }
  });

  it("offers a new plan for a traffic gap when a configured key could answer it", async () => {
    const fake = fakeProviders({ similarweb: () => jsonResponse(503, { error: "busy" }) });
    const { runtime, cleanup } = makeRuntime({
      fetchImpl: fake.fetchImpl,
      providers: { version: 1, byok: { similarweb: { enabled: true, apiKey: SW_KEY } } },
    });
    try {
      const plan = await runtime.dispatch("plan_teardown", {
        site: "example.com",
        mode: "quick",
        host_capabilities: { browser: false, subagents: false },
      });
      const confirmed = await runtime.dispatch("confirm_teardown_plan", { action: "confirm", plan_token: plan.value.plan_token });
      assert.equal(confirmed.type, "ok", JSON.stringify(confirmed));
      const planId = confirmed.value.plan_id;
      await runtime.dispatch("confirm_teardown_plan", { action: "cancel", plan_id: planId });
      const trafficOnly = await runtime.dispatch("get_site_research", {
        site: "example.com",
        plan_id: planId,
        units: ["traffic"],
      });
      assert.ok(trafficOnly.value.coverage.failed.length > 0);
      assert.ok((trafficOnly.next ?? []).some((n) => n.hint === "REPLAN"), "the Similarweb key may answer next time");
    } finally {
      cleanup();
    }
  });
});

/** Checks a complete draft and saves it by the `draft_id` of that check, returning the save outcome. */
async function checkAndSave(runtime, draft) {
  await answerOpenQuestions(runtime, draft.plan_id);
  const checked = await runtime.dispatch("save_teardown_report", draft);
  assert.equal(checked.type, "ok", JSON.stringify(checked));
  assert.ok(checked.value.draft_id, JSON.stringify(checked.value));
  return runtime.dispatch("save_teardown_report", {
    plan_id: draft.plan_id,
    idempotency_key: draft.idempotency_key,
    draft_id: checked.value.draft_id,
  });
}

/** A quick plan of example.com saved with a one-page summary, returning the save outcome. */
async function saveQuickReport(runtime, key) {
  const plan = await runtime.dispatch("plan_teardown", {
    site: "example.com",
    mode: "quick",
    host_capabilities: { browser: false, subagents: false },
  });
  const confirmed = await runtime.dispatch("confirm_teardown_plan", { action: "confirm", plan_token: plan.value.plan_token });
  assert.equal(confirmed.type, "ok", JSON.stringify(confirmed));
  const research = await runtime.dispatch("get_site_research", {
    site: "example.com",
    plan_id: confirmed.value.plan_id,
    detail: "findings",
    limit: 50,
  });
  const evidence = research.value.findings.flatMap((f) => f.evidence ?? f.evidence_ids ?? []);
  assert.ok(evidence.length > 0, "automatic data left evidence to cite");
  const e = evidence[0];
  const saved = await checkAndSave(runtime, {
    plan_id: confirmed.value.plan_id,
    idempotency_key: key,
    language: "en",
    one_pager: {
      headline: "A small example tool.",
      intro: `It is one page that shows an example [${e}].`,
      how_it_grew: `It answers at its own address; traffic is unknown without a traffic key [${e}].`,
      what_it_earns: `Pricing is listed on the home page [${e}].`,
      build_your_own: `A single page takes a day, and it depends on that page [${e}].`,
    },
  });
  assert.equal(saved.type, "ok", JSON.stringify(saved));
  return { ...saved, planId: confirmed.value.plan_id };
}

/** The note a plan's failed traffic.visits source carries. */
async function visitsNote(runtime, planId) {
  const research = await runtime.dispatch("get_site_research", { site: "example.com", plan_id: planId });
  return research.value.auto_data.find((item) => item.question === "traffic.visits")?.note ?? "";
}

describe("saved report links say how they open", () => {
  it("names the viewer start command on a stdio server, and says it runs when this server serves it", async () => {
    const fake = fakeProviders();
    const command = "QUIETWINNERS_HOME=/data/qw node /opt/qw/dist/cli.js serve";
    const { runtime, cleanup } = makeRuntime({ fetchImpl: fake.fetchImpl, viewerCommand: command });
    try {
      const stdioSave = await saveQuickReport(runtime, "link-check-stdio");
      const stdioLink = stdioSave.next.find((n) => n.hint === "SHARE_LINK");
      assert.ok(stdioLink, JSON.stringify(stdioSave.next));
      assert.ok(stdioLink.message.includes(`start it with \`${command}\``), stdioLink.message);
      // The missing-key note sends the user to the Settings page of a viewer on this server's data.
      assert.ok(
        (await visitsNote(runtime, stdioSave.planId)).includes(`on the Settings page of the local viewer (start it with \`${command}\`)`),
      );

      runtime.serveViewer("http://127.0.0.1:45555");
      const servedSave = await saveQuickReport(runtime, "link-check-served");
      assert.ok(servedSave.value.url.startsWith("http://127.0.0.1:45555/teardowns/"), servedSave.value.url);
      const servedLink = servedSave.next.find((n) => n.hint === "SHARE_LINK");
      assert.match(servedLink.message, /opens in the local viewer this server already runs/);
      assert.doesNotMatch(servedLink.message, /start it with/);
      const servedNote = await visitsNote(runtime, servedSave.planId);
      assert.match(servedNote, /on the Settings page of the local viewer this server runs,/);
      assert.doesNotMatch(servedNote, /start it with/);
    } finally {
      cleanup();
    }
  });

  it("links a saved playbook to its page, and a save that was only checked to nothing", async () => {
    const fake = fakeProviders();
    const { runtime, cleanup } = makeRuntime({ fetchImpl: fake.fetchImpl });
    const draft = (title) => ({
      action: "create",
      title,
      summary: "Tell new users how many emails will come, so fewer of them leave.",
      content: { entry_kind: "tactic", knowledge_status: "idea", notes: `Try it on the first email: ${title}.` },
    });
    try {
      const checked = await runtime.dispatch("save_my_playbook", { ...draft("Say how many emails will come"), validate_only: true });
      assert.equal(checked.type, "ok", JSON.stringify(checked));
      assert.equal("url" in checked.value, false);

      const saved = await runtime.dispatch("save_my_playbook", draft("Say how many emails will come"));
      assert.equal(saved.type, "ok", JSON.stringify(saved));
      const id = saved.value.private_playbook_id;
      assert.equal(saved.value.url, `http://127.0.0.1:3478/playbooks/${encodeURIComponent(id)}`);
      assert.deepEqual(saved.next.map((n) => n.hint), ["SHARE_LINK"]);
      assert.equal(saved.next[0].args.url, saved.value.url);

      runtime.serveViewer("http://127.0.0.1:45555/");
      const served = await runtime.dispatch("save_my_playbook", draft("Send the welcome email an hour later"));
      assert.equal(served.type, "ok", JSON.stringify(served));
      assert.ok(served.value.url.startsWith("http://127.0.0.1:45555/playbooks/"), served.value.url);
      assert.match(served.next[0].message, /opens in the local viewer this server already runs/);
    } finally {
      cleanup();
    }
  });

  it("keeps a step that is only a title, and still refuses one without a title", async () => {
    const fake = fakeProviders();
    const { runtime, cleanup } = makeRuntime({ fetchImpl: fake.fetchImpl });
    const save = (steps) =>
      runtime.dispatch("save_my_playbook", {
        action: "create",
        title: "List a new tool in free directories",
        summary: "Submit the tool to free directories in its first week.",
        content: { entry_kind: "tactic", knowledge_status: "idea", how_to: { steps } },
      });
    try {
      await assert.rejects(save([{ detail: "Pick directories with real visitors." }]), (error) => {
        assert.equal(error.code, "PLAYBOOK_VALIDATION_FAILED");
        assert.match(error.message, /Each step requires a non-empty title/);
        return true;
      });

      const saved = await save([{ title: "Pick ten directories" }, { title: "Check the links", detail: "Open the page source." }]);
      assert.equal(saved.type, "ok", JSON.stringify(saved));
      const read = await runtime.dispatch("get_my_playbooks", { private_playbook_id: saved.value.private_playbook_id });
      assert.equal(read.type, "ok", JSON.stringify(read));
      const text = JSON.stringify(read.value);
      assert.match(text, /Pick ten directories/);
      assert.equal(text.includes("undefined"), false);
    } finally {
      cleanup();
    }
  });

  it("builds the start command from this script, QUIETWINNERS_HOME and --db, quoting what a shell would split", () => {
    assert.equal(viewerCommandFor({}), "quietwinners serve");
    assert.equal(viewerCommandFor({ script: "/opt/qw/dist/cli.js" }), "node /opt/qw/dist/cli.js serve");
    assert.equal(
      viewerCommandFor({ script: "/opt/qw/dist/cli.js", node: "/usr/local/n v/bin/node" }),
      "'/usr/local/n v/bin/node' /opt/qw/dist/cli.js serve",
    );
    assert.equal(
      viewerCommandFor({ script: "/opt/qw/dist/cli.js", home: "/data/qw", dbPath: "/data/qw/other.db" }),
      "QUIETWINNERS_HOME=/data/qw node /opt/qw/dist/cli.js serve --db /data/qw/other.db",
    );
    assert.equal(
      viewerCommandFor({ script: "/opt/my tools/cli.js", home: "/data/it's here" }),
      "QUIETWINNERS_HOME='/data/it'\\''s here' node '/opt/my tools/cli.js' serve",
    );
  });
});

describe("judgments this server does not run", () => {
  it("stay off the cover and are listed as open, without asking the agent for them", async () => {
    const fake = fakeProviders();
    const { runtime, cleanup } = makeRuntime({ fetchImpl: fake.fetchImpl });
    try {
      const plan = await runtime.dispatch("plan_teardown", {
        site: "example.com",
        mode: "quick",
        host_capabilities: { browser: false, subagents: false },
      });
      const confirmed = await runtime.dispatch("confirm_teardown_plan", { action: "confirm", plan_token: plan.value.plan_token });
      const planId = confirmed.value.plan_id;
      for (const judgment of ["revenue", "engine"]) {
        const judged = await runtime.dispatch("run_site_judgment", { plan_id: planId, judgment, level: "quick" });
        assert.equal(judged.type, "ok", JSON.stringify(judged));
      }
      const research = await runtime.dispatch("get_site_research", {
        site: "example.com",
        plan_id: planId,
        detail: "findings",
        limit: 50,
      });
      const e = research.value.findings.flatMap((f) => f.evidence ?? f.evidence_ids ?? [])[0];
      const draft = {
        plan_id: planId,
        idempotency_key: "not-judged-answers",
        language: "en",
        one_pager: {
          headline: "A small example tool.",
          intro: `It is one page that shows an example [${e}].`,
          how_it_grew: `It answers at its own address; traffic is unknown without a traffic key [${e}].`,
          what_it_earns: `Pricing is listed on the home page [${e}].`,
          build_your_own: `A single page takes a day, and it depends on that page [${e}].`,
        },
      };
      const checked = await runtime.dispatch("save_teardown_report", draft);
      const open = checked.value.warnings.find((w) => w.code === "QUESTIONS_UNANSWERED")?.problem ?? "";
      assert.doesNotMatch(open, /revenue\.|engine\./, "nothing the agent could still do about them");

      const saved = await checkAndSave(runtime, draft);
      assert.equal(saved.type, "ok", JSON.stringify(saved));
      const stored = runtime.siteResearch.getTeardownById(saved.value.teardown_id);
      const evidence = await runtime.siteResearch.getEvidence("example.com");
      const { report } = savedTeardownReport(toSavedTeardown(stored, evidence), "en");
      const facts = coverFacts(report, "en");
      const shown = facts ? [...facts.row, ...facts.lines].map((fact) => fact.key) : [];
      assert.deepEqual(shown.filter((key) => ["revenue", "engine"].includes(key)), []);
      for (const title of ["Revenue signals", "Growth engine"])
        assert.ok(report.gaps.failed.includes(title), `${title} in ${report.gaps.failed}`);
      const { questionsAnswered, missing, failed, expired, questionsTotal } = stored.coverage;
      assert.equal(questionsAnswered + missing.length + failed.length + expired.length, questionsTotal);
    } finally {
      cleanup();
    }
  });
});

describe("judgment hints follow the research", () => {
  it("suggests the judgments only once the plan's research and hands-on questions are recorded", async () => {
    const fake = fakeProviders();
    const { runtime, cleanup } = makeRuntime({ fetchImpl: fake.fetchImpl });
    try {
      const plan = await runtime.dispatch("plan_teardown", {
        site: "example.com",
        mode: "quick",
        host_capabilities: { browser: false, subagents: false },
      });
      const confirmed = await runtime.dispatch("confirm_teardown_plan", { action: "confirm", plan_token: plan.value.plan_token });
      const planId = confirmed.value.plan_id;
      const before = await runtime.dispatch("get_site_research", { site: "example.com", plan_id: planId });
      assert.equal((before.next ?? []).some((n) => n.hint === "RUN_JUDGMENT"), false);

      // Record every open research and hands-on question, as the researchers would.
      const today = new Date().toISOString().slice(0, 10);
      for (const ref of before.value.coverage.missing) {
        const [question, level] = String(ref).split("@");
        const kind = runtime.registry.questions.get(question)?.kind;
        if (kind !== "research" && kind !== "hands-on") continue;
        await runtime.siteResearch.writeFinding("example.com", {
          layer: "private",
          findingId: `test-${question}`,
          question,
          param: null,
          level,
          status: "not_found",
          state: "valid",
          claimType: null,
          value: null,
          statement: `${question}: nothing found.`,
          subItems: null,
          extra: null,
          evidenceNos: [],
          source: "local",
          planId,
          assignmentId: null,
          asOf: today,
          registryVersion: runtime.registry.version,
        });
      }
      const after = await runtime.dispatch("get_site_research", { site: "example.com", plan_id: planId });
      const suggested = (after.next ?? []).filter((n) => n.hint === "RUN_JUDGMENT").map((n) => n.args.judgment).sort();
      assert.deepEqual(suggested, ["engine", "revenue"], JSON.stringify(after.next));
    } finally {
      cleanup();
    }
  });
});

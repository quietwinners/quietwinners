// Asking for a teardown of a site whose last one is not finished, on a self-hosted server. Two
// conversations are two servers on the same data folder, the way two clients run them.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";

import { McpToolError, validateToolResult } from "@quietwinners/core";

import { createLocalRuntime } from "../dist/runtime.js";
import { answerOpenQuestions, nextStepProblems } from "./helpers.mjs";

const SITE = "example.com";
const HOST = { browser: false, subagents: true };
let site;

before(async () => {
  const server = createServer((_req, res) => {
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    res.end("<!doctype html><html><head><title>Label Maker</title></head><body><h1>Labels for bakeries</h1></body></html>");
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  site = { server, baseUrl: `http://127.0.0.1:${server.address().port}` };
});

after(async () => {
  await new Promise((resolve) => site.server.close(resolve));
});

/** One data folder, a clock the test moves, and as many conversations on it as the test opens. */
function folder() {
  const dir = mkdtempSync(join(tmpdir(), "qw-unfinished-"));
  const clock = { now: new Date("2026-12-23T11:35:00Z") };
  const runtimes = [];
  const conversation = () => {
    const runtime = createLocalRuntime({
      dbPath: join(dir, "qw.db"),
      playbooksDir: join(dir, "playbooks"),
      providersConfigPath: join(dir, "providers.json"),
      env: { HOME: dir, QUIETWINNERS_HOME: dir, QUIETWINNERS_NO_UPDATE_CHECK: "1" },
      fetchOptions: { allowPrivateHosts: true },
      dataFetcherOptions: { disableExternalApis: true, siteBaseUrl: () => site.baseUrl },
      releaseVersionProvider: null,
      now: () => clock.now,
    });
    runtimes.push(runtime);
    const call = async (name, args) => {
      let out;
      try {
        out = await runtime.dispatch(name, args);
      } catch (error) {
        if (!(error instanceof McpToolError)) throw error;
        out = error.toOutcome();
      }
      if (out.type === "ok") {
        const extra = { ...(out.notices ? { notices: out.notices } : {}), ...(out.next ? { next: out.next } : {}) };
        assert.equal(validateToolResult(name, { ...out.value, ...extra }), null);
        for (const step of out.next ?? []) assert.deepEqual(nextStepProblems(step), [], `${name}: ${step.hint}`);
      }
      return out;
    };
    const plan = (args = {}) => call("plan_teardown", { site: SITE, host_capabilities: HOST, skill_version: "0.1.0", ...args });
    const confirm = (quote) => call("confirm_teardown_plan", { action: "confirm", plan_token: quote.value.plan_token });
    return { runtime, call, plan, confirm };
  };
  const close = () => {
    for (const runtime of runtimes) runtime.close();
    rmSync(dir, { recursive: true, force: true });
  };
  const minutes = (n) => (clock.now = new Date(clock.now.getTime() + n * 60_000));
  return { conversation, close, minutes, clock };
}

const pitch = (patch = {}) => ({
  finding_id: "pitch-1",
  question: "product.pitch",
  level: "deep",
  status: "not_found",
  statement: "No one-line pitch on the site.",
  search_scope: { source_types: ["own_site"] },
  sub_items: [
    { id: "pitch", answer: "none", status: "not_found" },
    { id: "promise", answer: "none", status: "not_found" },
  ],
  ...patch,
});

const openPlans = (runtime) =>
  runtime.siteResearch.db.prepare("SELECT id FROM plans WHERE status IN ('collecting', 'active', 'awaiting_budget')").all();
const codes = (list) => (list ?? []).map((item) => item.hint ?? item.code);

describe("a teardown that was left half done", () => {
  it("is described in the quote, and its answers and leads go into the plan that is confirmed next", async () => {
    const { conversation, close, minutes } = folder();
    try {
      const first = conversation();
      const quote = await first.plan({ mode: "find-a-direction" });
      assert.equal("unfinished" in quote.value, false);
      assert.deepEqual(codes(quote.next), ["CONFIRM_FREE_PLAN"]);
      const { value: old } = await first.confirm(quote);
      minutes(4);
      const recorded = await first.call("record_findings", {
        plan_id: old.plan_id,
        card: "rivals",
        findings: [],
        wrap_up: { leads: [{ seen: "a forum thread", source: "https://forum.example.com/t/1", why: "names two rivals" }] },
      });
      assert.equal(recorded.type, "ok", JSON.stringify(recorded));
      const before = await first.call("get_site_research", { site: SITE, plan_id: old.plan_id });

      // Another conversation, three hours later, with nothing said about a scope
      minutes(180);
      const second = conversation();
      const again = await second.plan();
      const { unfinished } = again.value;
      assert.equal(again.value.scope.mode, "find-a-direction");
      assert.deepEqual([unfinished.mode, unfinished.started_minutes_ago, unfinished.last_active_minutes_ago], ["find-a-direction", 184, 180]);
      assert.deepEqual([unfinished.questions, unfinished.answered], [before.value.coverage.required, before.value.coverage.answered]);
      assert.equal(unfinished.start_over.credits, 0);
      // Nothing to pay is no reason to confirm unasked: confirming ends the other one
      assert.ok(codes(again.notices).includes("UNFINISHED_TEARDOWN"));
      assert.deepEqual(codes(again.next), ["ASK_ABOUT_UNFINISHED"]);
      assert.equal(JSON.stringify({ ...again.value, plan_token: "" }).includes(old.plan_id), false);

      const { value: now } = await second.confirm(again);
      assert.notEqual(now.plan_id, old.plan_id);
      assert.equal((await second.runtime.siteResearch.findPlanById(old.plan_id)).status, "replaced");
      assert.deepEqual(openPlans(second.runtime).map((p) => p.id), [now.plan_id]);
      const { overview } = (await second.call("get_site_research", { site: SITE, plan_id: now.plan_id, detail: "overview" })).value;
      assert.deepEqual(overview.open_leads.map((l) => l.seen), ["a forum thread"]);
      // The card that had handed in its notes is not held to be done, only its answered questions are
      assert.ok(now.cards.some((c) => c.card === "rivals"));
      assert.ok(!overview.cards_out.length);
    } finally {
      close();
    }
  });

  it("tells whoever still works on it to stop, whatever they call, and records nothing", async () => {
    const { conversation, close } = folder();
    try {
      const [first, second] = [conversation(), conversation()];
      const quote = await first.plan();
      const { value: old } = await first.confirm(quote);
      await second.confirm(await second.plan());
      const stored = () => first.runtime.siteResearch.db.prepare("SELECT COUNT(*) AS n FROM findings").get().n;
      const before = stored();
      const plan = { plan_id: old.plan_id };
      for (const [name, args] of [
        ["record_findings", { ...plan, findings: [pitch()] }],
        ["query_data_source", { ...plan, question: "social.mentions", items: [{ query: SITE, platform: "reddit", since: "2026-01-01" }] }],
        ["run_site_judgment", { ...plan, judgment: "revenue", level: "deep" }],
        ["prepare_evidence_upload", { ...plan, items: [{ ref: "q1", url: `https://${SITE}/`, content_type: "image/png", caption: "home" }] }],
        ["save_teardown_report", { ...plan, idempotency_key: "report-key-1", one_pager: { headline: "x" } }],
        ["get_site_research", { site: SITE, ...plan, detail: "overview" }],
        ["get_site_research", { site: SITE, ...plan, detail: "card", card: "pricing" }],
        ["confirm_teardown_plan", { action: "complete", ...plan }],
        ["confirm_teardown_plan", { action: "cancel", ...plan }],
        ["confirm_teardown_plan", { action: "confirm", plan_token: quote.value.plan_token }],
      ]) {
        const out = await first.call(name, args);
        assert.deepEqual([out.type, out.code, out.next], ["error", "PLAN_REPLACED", undefined], `${name} ${JSON.stringify(out)}`);
      }
      assert.equal(stored(), before);
      assert.equal(openPlans(first.runtime).length, 1);
    } finally {
      close();
    }
  });

  it("counts as active only through calls of its own agent", async () => {
    const { conversation, close, minutes } = folder();
    try {
      const [first, second] = [conversation(), conversation()];
      const { value: old } = await first.confirm(await first.plan());
      const lastActive = async () => (await second.plan()).value.unfinished.last_active_minutes_ago;
      minutes(5);
      assert.equal(await lastActive(), 5);
      // Reading what is known about the site is not work on the teardown
      const read = await second.call("get_site_research", { site: SITE, detail: "overview" });
      assert.equal(read.value.plan.plan_id, old.plan_id);
      assert.equal(read.next, undefined);
      assert.equal(await lastActive(), 5);
      // A read by the agent that works on it is
      await first.call("get_site_research", { site: SITE, plan_id: old.plan_id, detail: "overview" });
      assert.equal(await lastActive(), 0);
      minutes(2);
      assert.equal(await lastActive(), 2);
    } finally {
      close();
    }
  });

  it("keeps its cards for its own agent when another conversation looks at one", async () => {
    const { conversation, close } = folder();
    try {
      const [first, second] = [conversation(), conversation()];
      const { value: old } = await first.confirm(await first.plan());
      const overview = async () =>
        (await first.call("get_site_research", { site: SITE, plan_id: old.plan_id, detail: "overview" })).value.overview;
      const [card] = (await overview()).ready_cards;
      await second.call("get_site_research", { site: SITE, detail: "card", card });
      assert.ok((await overview()).ready_cards.includes(card));
      await first.call("get_site_research", { site: SITE, plan_id: old.plan_id, detail: "card", card });
      assert.deepEqual((await overview()).cards_out, [card]);
    } finally {
      close();
    }
  });
});

describe("starting over", () => {
  it("counts nothing from before, keeps the old answers on file, and can itself be gone on with", async () => {
    const { conversation, close, minutes } = folder();
    try {
      const first = conversation();
      const { value: old } = await first.confirm(await first.plan());
      await answerOpenQuestions(first.runtime, old.plan_id);
      const answers = async () => (await first.runtime.siteResearch.getFindings(SITE)).filter((f) => f.question === "product.pitch");
      assert.deepEqual((await answers()).map((f) => f.state), ["valid"]);

      const goOn = await first.plan();
      const over = await first.plan({ start_over: true });
      assert.equal(goOn.value.cards_preview.length, 0);
      assert.ok(over.value.scope.to_research > goOn.value.scope.to_research);
      assert.equal(over.value.scope.reused, 0);
      assert.deepEqual(codes(over.next), ["ASK_ABOUT_UNFINISHED"]);
      assert.equal(over.value.unfinished.answered, goOn.value.unfinished.answered);

      const { value: fresh } = await first.confirm(over);
      const research = (planId) => first.call("get_site_research", { site: SITE, plan_id: planId });
      assert.ok((await research(fresh.plan_id)).value.coverage.missing.includes("product.pitch@deep"));
      const recorded = await first.call("record_findings", { plan_id: fresh.plan_id, findings: [pitch()] });
      assert.equal(recorded.value.findings[0].result, "accepted", JSON.stringify(recorded.value.findings));
      assert.deepEqual((await answers()).map((f) => f.state), ["superseded", "valid"]);

      // Left half done in turn: going on looks up the rest again, and what it answered itself stands
      minutes(60);
      const rest = await first.plan();
      assert.equal(rest.value.unfinished.answered, (await research(fresh.plan_id)).value.coverage.answered);
      const { value: last } = await first.confirm(rest);
      const { missing } = (await research(last.plan_id)).value.coverage;
      assert.ok(!missing.includes("product.pitch@deep"));
      assert.ok(missing.includes("product.core@deep"));
    } finally {
      close();
    }
  });
});

describe("two conversations on one site", () => {
  it("leave one plan open when both confirm at once, and tell the other about it", async () => {
    const { conversation, close } = folder();
    try {
      const [first, second, third] = [conversation(), conversation(), conversation()];
      // Nothing open yet when both were quoted
      const quotes = [await first.plan(), await second.plan()];
      const both = await Promise.all([first.confirm(quotes[0]), second.confirm(quotes[1])]);
      assert.deepEqual(both.map((out) => out.type).sort(), ["error", "ok"]);
      const late = both.find((out) => out.type === "error");
      assert.deepEqual([late.code, late.data], ["TEARDOWN_ELSEWHERE", { state: "running" }]);
      assert.equal(openPlans(first.runtime).length, 1);

      // Both were told about the same unfinished one
      const again = [await second.plan(), await third.plan()];
      const next = await Promise.all([second.confirm(again[0]), third.confirm(again[1])]);
      assert.deepEqual(next.map((out) => out.code ?? "ok").sort(), ["TEARDOWN_ELSEWHERE", "ok"]);
      assert.equal(openPlans(first.runtime).length, 1);
    } finally {
      close();
    }
  });

  it("do not tear the site down a second time when one finished while the user was deciding", async () => {
    const { conversation, close, minutes } = folder();
    try {
      const [first, second] = [conversation(), conversation()];
      const { value: old } = await first.confirm(await first.plan({ mode: "quick" }));
      const [same, wider] = [await second.plan(), await second.plan({ mode: "full" })];
      minutes(10);
      await answerOpenQuestions(first.runtime, old.plan_id);
      const { value: evidence } = await first.call("record_findings", {
        plan_id: old.plan_id,
        evidence: [{ ref: "q1", kind: "quote", url: `https://${SITE}/`, quote: "Labels for bakeries" }],
      });
      const cited = `Labels for bakeries [${evidence.evidence[0].evidence_id}].`;
      const checked = await first.call("save_teardown_report", {
        plan_id: old.plan_id,
        idempotency_key: "report-key-1",
        language: "en",
        one_pager: {
          headline: "It sells labels to bakeries.",
          why_it_grew: cited,
          channels: cited,
          revenue: cited,
          time_to_build: cited,
          main_risk: cited,
        },
      });
      assert.equal(checked.value?.ok, true, JSON.stringify(checked));
      const saved = await first.call("save_teardown_report", {
        plan_id: old.plan_id,
        idempotency_key: "report-key-1",
        draft_id: checked.value.draft_id,
      });
      assert.equal(saved.value.status, "saved");

      const late = await second.confirm(same);
      assert.deepEqual([late.code, late.data], ["TEARDOWN_ELSEWHERE", { state: "finished", url: saved.value.url }]);
      assert.equal(openPlans(second.runtime).length, 0);
      // What the user asked for goes beyond the report that was saved
      assert.equal((await second.confirm(wider)).type, "ok");
    } finally {
      close();
    }
  });

  it("wait for data one server is bringing in already, instead of fetching it twice", async () => {
    const { conversation, close } = folder();
    try {
      const { runtime, plan, confirm } = conversation();
      const { dataFetcher } = runtime.ports;
      const collect = dataFetcher.collectAuto.bind(dataFetcher);
      const asked = [];
      let arrive;
      const arrived = new Promise((resolve) => (arrive = resolve));
      dataFetcher.collectAuto = async (at, questions) => {
        asked.push(questions);
        if (asked.length === 1) await arrived;
        return collect(at, questions);
      };
      const first = confirm(await plan());
      while (!asked.length) await new Promise((resolve) => setTimeout(resolve, 5));
      const second = confirm(await plan());
      await new Promise((resolve) => setTimeout(resolve, 20));
      assert.equal(asked.length, 1);
      arrive();
      const [old, now] = await Promise.all([first, second]);
      assert.deepEqual([old.type, now.type], ["ok", "ok"]);
      // The admission checks run for every plan; nothing else that came in is asked for again
      const came = new Set((await runtime.siteResearch.getPlanSources(old.value.plan_id)).filter((s) => s.status !== "failed").map((s) => s.question));
      const twice = asked[1].filter((q) => came.has(q) && !q.startsWith("admission."));
      assert.deepEqual(twice, []);
      assert.equal(openPlans(runtime).length, 1);
    } finally {
      close();
    }
  });

  it("drop what comes back to a server whose plan was replaced meanwhile", async () => {
    const { conversation, close } = folder();
    try {
      const [first, second] = [conversation(), conversation()];
      const { dataFetcher } = first.runtime.ports;
      const collect = dataFetcher.collectAuto.bind(dataFetcher);
      let arrive;
      const arrived = new Promise((resolve) => (arrive = resolve));
      let started;
      const waiting = new Promise((resolve) => (started = resolve));
      dataFetcher.collectAuto = async (...args) => {
        started();
        await arrived;
        return collect(...args);
      };
      const slow = first.confirm(await first.plan());
      await waiting;
      const { value: now } = await second.confirm(await second.plan());
      const findings = async () => (await second.runtime.siteResearch.getFindings(SITE)).map((f) => [f.findingId, f.version, f.planId]);
      const before = await findings();
      arrive();
      const old = await slow;
      assert.deepEqual([old.type, old.code], ["error", "PLAN_REPLACED"]);
      assert.deepEqual(await findings(), before);
      assert.deepEqual(openPlans(first.runtime).map((p) => p.id), [now.plan_id]);
      assert.ok(before.every(([, , planId]) => planId === now.plan_id));
    } finally {
      close();
    }
  });
});

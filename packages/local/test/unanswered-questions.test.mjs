// What becomes of required questions without an answer: the agent is reminded once of those it can
// still fill, the ones the server could not get are named apart, and neither stops a report.
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";

import { createToolDispatcher } from "@quietwinners/core";
import { savedTeardownReport } from "@quietwinners/renderer/report/savedTeardown";

import { createLocalRuntime } from "../dist/index.js";
import { toSavedTeardown } from "../dist/viewer/adapt.js";

import { answerOpenQuestions } from "./helpers.mjs";

const VISITS = { low: 40_000, high: null, unit: "visits_per_month" };

describe("required questions without an answer", () => {
  let dir;
  let runtime;
  let call;
  let today = "2026-12-01";
  /** Automatic sources that answer; every other one fails. */
  let answers = { "traffic.visits": VISITS };
  /** What the on-demand source of founder accounts answers next. */
  let founders = "failed";

  before(async () => {
    dir = await mkdtemp(join(tmpdir(), "qw-unanswered-"));
    runtime = createLocalRuntime({
      dbPath: join(dir, "quietwinners.db"),
      env: { QUIETWINNERS_HOME: dir },
      dataFetcherOptions: { disableExternalApis: true },
      now: () => new Date(`${today}T08:00:00.000Z`),
    });
    const dispatch = createToolDispatcher({
      ...runtime.ports,
      dataFetcher: {
        precheck: async () => ({ verdict: "pass" }),
        collectAuto: async (_site, questions) => ({
          items: questions.map((question) =>
            answers[question]
              ? { question, status: "ok", value: answers[question], statement: `${question} was read.`, asOf: today }
              : { question, status: "failed", error: "The source did not answer.", asOf: today },
          ),
        }),
        queryOnDemand: async (_site, question, items) =>
          items.map((params) => ({
            params,
            status: founders,
            errorCode: founders === "failed" ? "SOURCE_UNAVAILABLE" : null,
            summary: founders === "failed" ? "The source did not answer." : `${question}: nobody found.`,
            records: [],
          })),
      },
    });
    call = async (name, args) => {
      const reply = await dispatch(name, args).catch(({ code, data }) => ({ type: "error", code, data }));
      assert.equal(reply.type, "ok", JSON.stringify(reply));
      return reply.value;
    };
  });

  after(async () => {
    runtime.close();
    await rm(dir, { recursive: true, force: true });
  });

  /** A plan with one piece of evidence, which the draft below cites. */
  async function openPlan(site) {
    const plan = await call("plan_teardown", { site, mode: "full", host_capabilities: { browser: true, subagents: false } });
    const { plan_id: planId } = await call("confirm_teardown_plan", { action: "confirm", plan_token: plan.plan_token });
    const { evidence } = await call("record_findings", {
      plan_id: planId,
      evidence: [{ ref: "q1", kind: "quote", url: `https://${site}/`, quote: "A small tool for home bakers." }],
    });
    assert.equal(evidence[0].evidence_id, "e1");
    return planId;
  }

  const gapsOf = async (site, planId) => (await call("get_site_research", { site, plan_id: planId })).coverage;
  const ids = (refs) => refs.map((ref) => ref.split("@")[0]);
  const draft = (planId, key, body = "About 40,000 visits a month [e1].") => ({
    plan_id: planId,
    idempotency_key: key,
    language: "en",
    one_pager: {
      headline: "Acme sells a small tool.",
      intro: "Acme counts visits for small shops [e1].",
      how_it_grew: "It is easy to find [e1].",
      what_it_earns: "Nothing is public [e1].",
      build_your_own: "Weeks, and it hangs on search ranking [e1].",
    },
    chapters: [{ key: "growth", title: "Growth", sections: [{ heading: "Traffic", body }] }],
  });

  it("reminds once of what the agent can still fill, first of all, and saves the report all the same", async () => {
    const planId = await openPlan("acme.example");
    const gaps = await gapsOf("acme.example", planId);
    // A source that failed is not a question the agent left open
    assert.ok(ids(gaps.failed).includes("stack.fingerprint"), JSON.stringify(gaps.failed));
    // Not looked into, not asked for, and a judgment that this server makes without reading any data
    for (const question of ["team.founders", "social.founder_accounts", "engine.primary"])
      assert.ok(ids(gaps.missing).includes(question), `${question} in ${gaps.missing}`);
    assert.deepEqual(gaps.missing.filter((ref) => gaps.failed.includes(ref)), []);
    assert.equal(gaps.answered + gaps.missing.length + gaps.failed.length + gaps.expired.length, gaps.required);

    // Not while the draft is still being put together, or has something to fix first
    const { chapters, ...onePage } = draft(planId, "acme-with-gaps");
    const drafts = [onePage, { ...onePage, chapters: [{ ...chapters[0], sections: [{ heading: "Traffic", body: "Visits [e99]." }] }] }];
    for (const unfinished of drafts) {
      const { ok, complete, warnings } = await call("save_teardown_report", unfinished);
      assert.equal(ok && complete, false);
      assert.deepEqual(warnings.filter(({ code }) => code === "QUESTIONS_UNANSWERED"), []);
    }

    // Long enough to be told so as well
    const checked = await call("save_teardown_report", draft(planId, "acme-with-gaps", `Visits keep rising [e1]. ${"More people come back. ".repeat(400)}`));
    assert.deepEqual([checked.ok, checked.errors], [true, []]);
    const [first, ...others] = checked.warnings;
    assert.equal(first.code, "QUESTIONS_UNANSWERED");
    assert.ok(first.problem.startsWith(`Required questions without a current answer: ${gaps.missing.length} of ${gaps.required} (`), first.problem);
    assert.ok(first.problem.includes(gaps.missing[0]) && /and \d+ more\)/.test(first.problem), first.problem);
    assert.ok(!first.problem.includes("stack.fingerprint"), first.problem);
    const codes = others.map(({ code }) => code);
    assert.ok(codes.includes("SOFT_LIMIT_EXCEEDED") && !codes.includes("QUESTIONS_UNANSWERED"), codes.join());

    const saved = await call("save_teardown_report", { plan_id: planId, idempotency_key: "acme-with-gaps", draft_id: checked.draft_id });
    assert.equal(saved.status, "saved");
    const stored = runtime.siteResearch.getTeardownById(saved.teardown_id);
    assert.deepEqual(new Set(stored.coverage.missing), new Set(gaps.missing));
    assert.deepEqual(new Set(stored.coverage.failed), new Set(gaps.failed));

    const evidence = await runtime.siteResearch.getEvidence("acme.example");
    const { report } = savedTeardownReport(toSavedTeardown(stored, evidence), "en");
    assert.ok(report.gaps.failed.includes("Tech stack"), JSON.stringify(report.gaps.failed));
    assert.deepEqual(report.gaps.failed.filter((title) => report.gaps.missing.includes(title)), []);
  });

  it("counts an answer the agent found by itself, though the server failed to get one", async () => {
    const site = "cobbler.example";
    const planId = await openPlan(site);
    const before = await gapsOf(site, planId);
    assert.ok(ids(before.failed).includes("stack.fingerprint"));
    const { findings } = await call("record_findings", {
      plan_id: planId,
      findings: [
        {
          finding_id: "own-stack",
          question: "stack.fingerprint",
          level: "quick",
          status: "supported",
          claim_type: "observed",
          value: [{ category: "framework", name: "Next.js" }],
          statement: "The page loads its scripts from a Next.js build.",
          evidence: ["e1"],
        },
      ],
    });
    assert.equal(findings[0].result, "accepted", JSON.stringify(findings));
    const after = await gapsOf(site, planId);
    assert.deepEqual([after.answered, after.failed.length], [before.answered + 1, before.failed.length - 1]);
    assert.ok(!ids([...after.failed, ...after.missing]).includes("stack.fingerprint"));
  });

  it("does not ask the agent to renew old data the server failed to refresh", async () => {
    const site = "florist.example";
    today = "2026-03-01";
    const first = await openPlan(site);
    await call("confirm_teardown_plan", { action: "cancel", plan_id: first });
    today = "2026-12-01";
    answers = {};
    const planId = await openPlan(site);
    await answerOpenQuestions(runtime, planId);
    const gaps = await gapsOf(site, planId);
    assert.deepEqual(gaps.expired, ["traffic.visits@quick"]);
    assert.ok(!ids(gaps.failed).includes("traffic.visits"));

    const checked = await call("save_teardown_report", draft(planId, "florist-1"));
    const [reminder] = checked.warnings;
    assert.equal(reminder.code, "QUESTIONS_UNANSWERED");
    assert.ok(gaps.missing.every((ref) => reminder.problem.includes(ref)), reminder.problem);
    assert.doesNotMatch(reminder.problem, /traffic\.visits|too long ago/);
    const saved = await call("save_teardown_report", { plan_id: planId, idempotency_key: "florist-1", draft_id: checked.draft_id });
    assert.deepEqual(runtime.siteResearch.getTeardownById(saved.teardown_id).coverage.expired, ["traffic.visits@quick"]);
    answers = { "traffic.visits": VISITS };
  });

  it("says nothing once the agent has done its part, whatever the server failed to get", async () => {
    founders = "failed";
    const site = "bakery.example";
    const planId = await openPlan(site);
    await answerOpenQuestions(runtime, planId);
    const ask = (question, item) => call("query_data_source", { plan_id: planId, question, items: [item] });
    const founder = { name: "Jo Baker", url: "https://x.com/jobaker" };
    await ask("social.founder_accounts", founder);
    await ask("traffic.rivals", { rival_site: "rival.example" });
    await ask("social.mentions", { query: "bakery labels", platform: "reddit", since: "2026-06-01" });
    await ask("demand_terms.volume", { keyword: "bakery labels", country: "US", language: "en" });
    for (const judgment of ["revenue", "engine"]) await call("run_site_judgment", { plan_id: planId, judgment, level: "deep" });

    const gaps = await gapsOf(site, planId);
    assert.deepEqual([gaps.missing, gaps.expired], [[], []]);
    assert.ok(ids(gaps.failed).includes("social.founder_accounts"), JSON.stringify(gaps.failed));
    const { overview } = await call("get_site_research", { site, plan_id: planId, detail: "overview" });
    const row = overview.answers.find(({ question }) => question.startsWith("social.founder_accounts"));
    assert.deepEqual([row.status, row.statement], ["failed", "The source did not answer."]);
    const checked = await call("save_teardown_report", draft(planId, "bakery-1"));
    assert.equal(checked.ok, true, JSON.stringify(checked.errors));
    assert.deepEqual(checked.warnings.filter(({ code }) => code === "QUESTIONS_UNANSWERED"), []);

    // An answer that comes in later counts, and the failure before it is forgotten
    founders = "not_found";
    await ask("social.founder_accounts", founder);
    const later = await gapsOf(site, planId);
    assert.ok(!ids([...later.failed, ...later.missing]).includes("social.founder_accounts"), JSON.stringify(later));
    assert.equal(later.answered, gaps.answered + 1);

    // To a reader, a judgment this server cannot make is an answer that never came
    const saved = await call("save_teardown_report", { plan_id: planId, idempotency_key: "bakery-1", draft_id: checked.draft_id });
    const { coverage } = runtime.siteResearch.getTeardownById(saved.teardown_id);
    assert.deepEqual(coverage.missing, []);
    for (const question of ["stack.fingerprint", "revenue.estimate", "engine.primary"])
      assert.ok(ids(coverage.failed).includes(question), `${question} in ${coverage.failed}`);
  });
});

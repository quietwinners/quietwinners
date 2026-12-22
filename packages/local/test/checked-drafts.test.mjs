// save_teardown_report on a self-hosted server: a call with a draft only checks it, and only a
// complete draft that passed its check can be saved, by the `draft_id` of that check.
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";

import { createToolDispatcher, handleMcpMessage, validateToolResult } from "@quietwinners/core";

import { createLocalRuntime } from "../dist/index.js";

const HOUR_MS = 60 * 60 * 1000;

describe("only a checked draft can be saved", () => {
  let dir;
  let runtime;
  let call;
  let quick;
  let direction;
  let evidenceId;
  let now = Date.parse("2026-12-01T08:00:00.000Z");

  async function openPlan(site, mode) {
    const plan = await call("plan_teardown", { site, mode, host: { browser: false, subagents: false } });
    return call("confirm_teardown_plan", { plan_token: plan.plan_token });
  }

  /** Records the plans on sale, or that there are none, under one finding id. */
  async function recordPlans(planId, assignments, found) {
    const reply = await call("record_findings", {
      plan_id: planId,
      assignment_id: assignments.find((a) => a.questions.some((q) => q.startsWith("pricing.plans"))).assignment_id,
      evidence: [{ ref: "q1", kind: "quote", url: "https://acme.example/pricing", quote: "Starter is $19 a month." }],
      findings: [
        {
          finding_id: "f-plans",
          question: "pricing.plans",
          level: "quick",
          evidence: ["q1"],
          ...(found
            ? {
                status: "supported",
                claim_type: "verified",
                value: [{ plan: "Starter", price: 19, currency: "USD", period: "month" }],
                statement: "Starter is $19 a month.",
              }
            : {
                status: "not_found",
                statement: "No plan is on sale.",
                search_scope: { source_types: ["pricing_page", "app_store"] },
              }),
        },
      ],
    });
    assert.equal(reply.findings[0].result, "accepted", JSON.stringify(reply.findings));
    return reply;
  }

  before(async () => {
    dir = await mkdtemp(join(tmpdir(), "qw-drafts-"));
    runtime = createLocalRuntime({
      dbPath: join(dir, "quietwinners.db"),
      env: { QUIETWINNERS_HOME: dir },
      dataFetcherOptions: { disableExternalApis: true },
      now: () => new Date(now),
    });
    const dispatch = createToolDispatcher({
      ...runtime.ports,
      dataFetcher: {
        precheck: async () => ({ verdict: "pass" }),
        collectAuto: async () => ({ items: [] }),
        queryOnDemand: async () => [],
      },
      quoteVerifier: {
        verifyQuotes: async (requests) => requests.map((r) => ({ ref: r.ref, status: "verified" })),
      },
    });
    call = async (name, args) => {
      const reply = await handleMcpMessage(
        JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
        dispatch,
      );
      const { structuredContent, isError, content } = reply.body.result;
      if (isError) return { failed: JSON.parse(content[0].text).error };
      assert.equal(validateToolResult(name, structuredContent), null, name);
      return structuredContent;
    };
    quick = await openPlan("other.example", "quick");
    direction = await openPlan("acme.example", "find-a-direction");
    const recorded = await recordPlans(direction.plan_id, direction.assignments, true);
    evidenceId = recorded.evidence[0].evidence_id;
  });

  after(async () => {
    runtime.close();
    await rm(dir, { recursive: true, force: true });
  });

  const onePager = (e) => ({
    headline: "Acme sells a small tool.",
    why_it_grew: `It is easy to find [${e}].`,
    channels: `Search leads [${e}].`,
    revenue: `Starter is $19 a month [${e}].`,
    time_to_build: `Weeks [${e}].`,
    main_risk: `Search ranking [${e}].`,
  });
  const complete = (key = "acme-save-1") => ({
    plan_id: direction.plan_id,
    idempotency_key: key,
    language: "en",
    one_pager: onePager(evidenceId),
    chapters: [
      {
        key: "growth",
        title: "Growth",
        sections: [{ heading: "Price", body: `Starter is $19 a month [${evidenceId}].\n\n[fig:price]` }],
      },
    ],
    figures: [
      {
        id: "price",
        chapter: "growth",
        kind: "table",
        title: "Plans on sale",
        refs: ["f:f-plans"],
      },
    ],
  });
  const save = (draftId, over = {}) =>
    call("save_teardown_report", {
      plan_id: direction.plan_id,
      idempotency_key: "acme-save-1",
      draft_id: draftId,
      ...over,
    });
  const saved = () => runtime.siteResearch.listTeardowns();
  const refused = (reply, path) => {
    assert.equal(reply.failed?.code, "INVALID_ARGUMENTS", JSON.stringify(reply));
    assert.deepEqual(reply.failed.data.fields.map((f) => f.path), [path]);
    return reply.failed.data.fields[0].problem;
  };

  it("saves nothing from a call that carries a draft, and gives a draft_id only to a complete one", async () => {
    const { one_pager, chapters, figures, ...head } = complete();
    for (const part of [{ figures }, { one_pager }, { one_pager, chapters: [] }]) {
      const checked = await call("save_teardown_report", { ...head, ...part });
      assert.equal(checked.status, "checked");
      assert.equal(checked.ok, true, JSON.stringify(checked.errors));
      assert.equal("draft_id" in checked, false, Object.keys(part).join());
      assert.equal(checked.next, undefined);
    }

    const wrong = await call("save_teardown_report", {
      ...complete(),
      one_pager: { ...one_pager, revenue: "Starter is $19 a month [e99]." },
    });
    assert.equal(wrong.ok, false);
    assert.equal("draft_id" in wrong, false);
    assert.deepEqual(wrong.next.map((n) => n.hint), ["FIX_AND_RECHECK"]);

    const ready = await call("save_teardown_report", complete());
    assert.equal(ready.ok, true, JSON.stringify(ready.errors));
    assert.deepEqual(ready.next.map((n) => [n.hint, n.args]), [
      ["SAVE_AFTER_CHECK", { plan_id: direction.plan_id, idempotency_key: "acme-save-1", draft_id: ready.draft_id }],
    ]);
    assert.equal(saved().length, 0);
  });

  it("refuses a call that sends both a draft and a draft_id, or neither", async () => {
    const { draft_id: id } = await call("save_teardown_report", complete());
    assert.match(refused(await save(id, { one_pager: onePager(evidenceId) }), "one_pager"), /leave it out when saving/);
    assert.match(refused(await save(id, { language: "en" }), "language"), /leave it out when saving/);
    const bare = await call("save_teardown_report", { plan_id: direction.plan_id, idempotency_key: "acme-save-1" });
    assert.match(refused(bare, "draft_id"), /send a draft to check it/);
    assert.equal(saved().length, 0);
  });

  it("refuses the id of anything else, of another plan's draft, and of a draft checked a day ago", async () => {
    const { draft_id: id } = await call("save_teardown_report", complete());
    for (const other of ["task_none", direction.task_id]) {
      assert.match(refused(await save(other), "draft_id"), /send the complete draft again/);
    }
    refused(await save(id, { plan_id: quick.plan_id }), "draft_id");

    now += 24 * HOUR_MS;
    refused(await save(id), "draft_id");
    // The next check drops drafts too old to save; other tasks stay.
    const { draft_id: fresh } = await call("save_teardown_report", complete());
    assert.equal((await call("get_task_result", { task_id: id })).failed?.code, "TASK_NOT_FOUND");
    assert.equal((await call("get_task_result", { task_id: direction.task_id })).status, "done");
    assert.equal((await call("get_task_result", { task_id: fresh })).status, "done");
    assert.equal(saved().length, 0);
  });

  it("gives the check, never the draft, when its id is read as a task", async () => {
    const checked = await call("save_teardown_report", complete());
    const task = await call("get_task_result", { task_id: checked.draft_id });
    assert.equal(task.tool, "save_teardown_report");
    assert.equal(task.result.status, "checked");
    assert.equal(task.result.draft_id, checked.draft_id);
    assert.equal(JSON.stringify(task).includes("Acme sells a small tool"), false);
  });

  it("checks the draft again when saving, and saves it once however often the call is repeated", async () => {
    const { draft_id: id } = await call("save_teardown_report", complete());

    // The finding the table draws no longer has a price.
    await recordPlans(direction.plan_id, direction.assignments, false);
    const stale = await save(id);
    assert.equal(stale.status, "checked");
    assert.equal(stale.ok, false);
    assert.equal("draft_id" in stale, false);
    assert.ok(stale.errors.some((e) => e.path.startsWith("figures[0]")), JSON.stringify(stale.errors));
    assert.equal(saved().length, 0);

    now += 24 * HOUR_MS - 1000;
    await recordPlans(direction.plan_id, direction.assignments, true);
    const done = await save(id);
    assert.equal(done.status, "saved", JSON.stringify(done));
    assert.equal(done.replayed, false);
    // The first save closed the plan; repeating it still gives the same report.
    const again = await save(id);
    assert.equal(again.teardown_id, done.teardown_id);
    assert.equal(again.replayed, true);
    assert.equal(saved().length, 1);

    const changed = await call("save_teardown_report", { ...complete(), language: "fr" });
    assert.match(refused(await save(changed.draft_id), "idempotency_key"), /use a new key/);
    const copy = await save(changed.draft_id, { idempotency_key: "acme-save-fr" });
    assert.equal(copy.status, "saved");
    assert.equal(saved().length, 2);
  });
});

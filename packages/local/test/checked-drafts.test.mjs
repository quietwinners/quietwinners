// save_teardown_report on a self-hosted server: a call with a draft only checks it, and only a
// complete draft that passed its check can be saved, by the `draft_id` of that check.
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";

import { createToolDispatcher, handleMcpMessage, validateToolResult } from "@quietwinners/core";

import { createLocalRuntime } from "../dist/index.js";

import { answerOpenQuestions } from "./helpers.mjs";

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
    const plan = await call("plan_teardown", { site, mode, host_capabilities: { browser: false, subagents: false } });
    return call("confirm_teardown_plan", { action: "confirm", plan_token: plan.plan_token });
  }

  /** Records the plans on sale, or that there are none, under one finding id. */
  let plansVersion = 0;
  async function recordPlans(planId, found) {
    const reply = await call("record_findings", {
      plan_id: planId,
      card: "pricing",
      evidence: [{ ref: "q1", kind: "quote", url: "https://acme.example/pricing", quote: "Starter is $19 a month." }],
      findings: [
        {
          finding_id: "f-plans",
          ...(plansVersion ? { base_version: plansVersion } : {}),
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
    plansVersion = reply.findings[0].version;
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
      const { isError, content } = reply.body.result;
      const structuredContent = reply.body.result.structuredContent ?? JSON.parse(content[0].text);
      if (isError) return { failed: JSON.parse(content[0].text).error };
      assert.equal(validateToolResult(name, structuredContent), null, name);
      return structuredContent;
    };
    quick = await openPlan("other.example", "quick");
    direction = await openPlan("acme.example", "find-a-direction");
    const recorded = await recordPlans(direction.plan_id, true);
    evidenceId = recorded.evidence[0].evidence_id;
    await answerOpenQuestions(runtime, direction.plan_id);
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

  it("saves nothing from a call that carries a draft, and keeps every draft for the next change", async () => {
    const { one_pager, chapters, figures, ...head } = complete();
    for (const part of [{ figures }, { one_pager }, { one_pager, chapters: [] }]) {
      const checked = await call("save_teardown_report", { ...head, ...part });
      assert.equal(checked.status, "checked");
      assert.equal(checked.ok, true, JSON.stringify(checked.errors));
      assert.equal(checked.complete, false, Object.keys(part).join());
      assert.equal(typeof checked.draft_id, "string");
      assert.equal(checked.next, undefined);
    }

    const wrong = await call("save_teardown_report", {
      ...complete(),
      one_pager: { ...one_pager, revenue: "Starter is $19 a month [e99]." },
    });
    assert.equal(wrong.ok, false);
    assert.deepEqual(wrong.next.map((n) => [n.hint, n.args.draft_id]), [["FIX_AND_RECHECK", wrong.draft_id]]);

    const ready = await call("save_teardown_report", complete());
    assert.equal(ready.ok, true, JSON.stringify(ready.errors));
    assert.equal(ready.complete, true);
    assert.deepEqual(ready.next.map((n) => [n.hint, n.args]), [
      ["SAVE_AFTER_CHECK", { plan_id: direction.plan_id, idempotency_key: "acme-save-1", draft_id: ready.draft_id }],
    ]);
    assert.equal(saved().length, 0);
  });

  it("builds a report up from its figures and corrects it sentence by sentence, without saving", async () => {
    const { one_pager, chapters, figures, ...head } = complete();
    const first = await call("save_teardown_report", { ...head, figures });
    const second = await call("save_teardown_report", { ...head, language: undefined, draft_id: first.draft_id, one_pager });
    assert.equal(second.complete, false);
    const third = await call("save_teardown_report", { ...head, draft_id: second.draft_id, chapters });
    assert.equal(third.ok, true, JSON.stringify(third.errors));
    assert.equal(third.complete, true);
    assert.deepEqual(third.figures.map((f) => f.id), ["price"]);

    const edited = await save(third.draft_id, { edits: [{ find: "It is easy to find", replace: "People find it by name" }] });
    assert.equal(edited.status, "checked");
    assert.notEqual(edited.draft_id, third.draft_id);
    const kept = await runtime.siteResearch.getTask(edited.draft_id);
    assert.equal(kept.result.draft.one_pager.why_it_grew, `People find it by name [${evidenceId}].`);
    assert.equal(kept.result.draft.chapters.length, 1);
    const before = await runtime.siteResearch.getTask(third.draft_id);
    assert.equal(before.result.draft.one_pager.why_it_grew, `It is easy to find [${evidenceId}].`);

    assert.match(refused(await save(third.draft_id, { edits: [{ find: "no such words", replace: "" }] }), "edits[0].find"), /not in the draft/);
    // The result still has to be a draft the tool would accept.
    const long = await save(third.draft_id, { edits: [{ find: "Price", replace: "P".repeat(90) }] });
    assert.equal(long.failed?.code, "INVALID_ARGUMENTS");
    assert.match(long.failed.data.fields[0].path, /chapters\[0\]\.sections\[0\]\.heading/);
    assert.equal(saved().length, 0);
  });

  it("refuses to save a draft that lacks parts, and a call with nothing to work on", async () => {
    const { figures, ...head } = complete();
    const { draft_id: id } = await call("save_teardown_report", { plan_id: head.plan_id, idempotency_key: head.idempotency_key, figures });
    const early = await save(id);
    assert.equal(early.status, "checked");
    assert.ok(early.errors.some((e) => e.code === "DRAFT_INCOMPLETE"));
    assert.equal(early.draft_id, id);
    const bare = await call("save_teardown_report", { plan_id: direction.plan_id, idempotency_key: "acme-save-1" });
    assert.match(refused(bare, "draft_id"), /send a draft to check it/);
    const loose = await call("save_teardown_report", { plan_id: direction.plan_id, idempotency_key: "acme-save-1", remove_figures: ["price"] });
    assert.match(refused(loose, "remove_figures"), /needs the `draft_id`/);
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
    await recordPlans(direction.plan_id, false);
    const stale = await save(id);
    assert.equal(stale.status, "checked");
    assert.equal(stale.ok, false);
    assert.equal(stale.draft_id, id);
    assert.deepEqual(stale.next.map((n) => n.hint), ["FIX_AND_RECHECK"]);
    assert.ok(stale.errors.some((e) => e.path.startsWith("figures[0]")), JSON.stringify(stale.errors));
    assert.equal(saved().length, 0);

    now += 24 * HOUR_MS - 1000;
    await recordPlans(direction.plan_id, true);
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

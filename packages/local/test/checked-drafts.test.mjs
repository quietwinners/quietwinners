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
  let evidenceId, signupsId;
  let now = Date.parse("2026-12-01T08:00:00.000Z");

  async function openPlan(site, mode) {
    const plan = await call("plan_teardown", { site, mode, host_capabilities: { browser: false, subagents: false } });
    return call("confirm_teardown_plan", { action: "confirm", plan_token: plan.plan_token });
  }

  /** Records the plans on sale, or that there are none, under one finding id. */
  let plansVersion = 0;
  async function recordPlans(planId, found, price = 19) {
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
                value: [{ plan: "Starter", price, currency: "USD", period: "month" }],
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
    const noted = await call("record_findings", {
      plan_id: direction.plan_id,
      evidence: [{ ref: "q1", kind: "quote", url: "https://acme.example/blog", quote: "2140 signups in May." }],
    });
    signupsId = noted.evidence[0].evidence_id;
    await answerOpenQuestions(runtime, direction.plan_id);
  });

  after(async () => {
    runtime.close();
    await rm(dir, { recursive: true, force: true });
  });

  const onePager = (e) => ({
    headline: "Acme sells a small tool.",
    intro: `Acme counts visits for small shops, from $19 a month [${e}].`,
    how_it_grew: `It is easy to find [${e}].`,
    what_it_earns: `Starter is $19 a month [${e}].`,
    build_your_own: `Weeks, and it hangs on search ranking [${e}].`,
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
      one_pager: { ...one_pager, what_it_earns: "Starter is $19 a month [e99]." },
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

    const edited = await save(third.draft_id, { edits: [{ find: "It is easy to find", replace: "People find it by name" }] });
    assert.equal(edited.status, "checked");
    assert.notEqual(edited.draft_id, third.draft_id);
    const kept = await runtime.siteResearch.getTask(edited.draft_id);
    assert.equal(kept.result.draft.one_pager.how_it_grew, `People find it by name [${evidenceId}].`);
    assert.equal(kept.result.draft.chapters.length, 1);
    const before = await runtime.siteResearch.getTask(third.draft_id);
    assert.equal(before.result.draft.one_pager.how_it_grew, `It is easy to find [${evidenceId}].`);

    assert.match(refused(await save(third.draft_id, { edits: [{ find: "no such words", replace: "" }] }), "edits[0].find"), /not in the draft/);
    // The result still has to be a draft the tool would accept.
    const long = await save(third.draft_id, { edits: [{ find: "Price", replace: "P".repeat(300) }] });
    assert.equal(long.failed?.code, "INVALID_ARGUMENTS");
    assert.equal(long.failed.data.fields[0].path, "chapters[growth].sections[0].heading");
    assert.equal(saved().length, 0);
  });

  it("answers with the values it looked up for the figures of the call, and never repeats the draft", async () => {
    const { one_pager, chapters: [growth], figures: [price], ...head } = complete();
    const cells = (...texts) => texts.map((text) => ({ text }));
    const rivals = {
      id: "rivals",
      chapter: "growth",
      kind: "table",
      title: "Every rival gives something up",
      columns: ["Price", "Weak spot"],
      rows: [
        { label: "Bravo", cells: cells("Free with ads", "No phone app") },
        { label: "Charlie", cells: cells("Paid only", "Slow support") },
      ],
    };
    const voices = { id: "voices", chapter: "growth", kind: "quotes", title: "What people say", refs: [evidenceId] };
    const first = await call("save_teardown_report", { ...head, figures: [price, rivals, voices] });
    assert.deepEqual([first.ok, first.errors], [true, []]);
    assert.deepEqual(first.figures, [
      { id: "price", shows: [{ label: "Starter", value: "price: 19, currency: USD, period: month", source: evidenceId }] },
      { id: "rivals" },
      { id: "voices" },
    ]);

    // Later calls get nothing on figures they did not send
    const second = await save(first.draft_id, { one_pager });
    const placed = "Rivals charge ([fig:rivals], [fig:voices]).\n\n[fig:rivals]\n\n[fig:voices]";
    const chapter = { ...growth, sections: [...growth.sections, { heading: "Rivals", body: placed }] };
    const third = await save(second.draft_id, { chapters: [chapter] });
    const fourth = await save(third.draft_id, { edits: [{ find: "Weeks", replace: "Months" }] });
    for (const reply of [second, third, fourth]) assert.deepEqual([reply.ok, reply.figures], [true, undefined], JSON.stringify(reply.errors));
    const fifth = await save(fourth.draft_id, { figures: [{ ...rivals, title: "Each rival gives something up" }] });
    assert.deepEqual(fifth.figures, [{ id: "rivals" }]);

    // An agent that takes the draft over reads all of it by its id
    const { result } = await call("get_task_result", { task_id: fourth.draft_id });
    assert.deepEqual(result.figures, [price, rivals, voices].map(({ id, chapter, title }, i) => ({ id, chapter, title, ...(first.figures[i].shows && { shows: first.figures[i].shows }) })));
    assert.deepEqual([result.ok, result.lengths], [true, fourth.lengths]);

    const written = ["gives something up", "Free with ads", "No phone app", "What people say", "Rivals charge", "easy to find", "small tool", "a month."];
    for (const reply of [first, second, third, fourth, fifth])
      for (const words of written) assert.equal(JSON.stringify(reply).includes(words), false, words);
  });

  it("brings back a figure whose values changed since the last check, and only once", async () => {
    const { one_pager, chapters: [growth], figures, ...head } = complete("acme-changed");
    const first = await call("save_teardown_report", { ...head, figures });
    await recordPlans(direction.plan_id, true, 29);
    const second = await save(first.draft_id, { one_pager });
    const shows = [{ label: "Starter", value: "price: 29, currency: USD, period: month", source: evidenceId }];
    assert.deepEqual([second.ok, second.figures], [true, [{ id: "price", shows }]]);
    const third = await save(second.draft_id, { chapters: [growth] });
    assert.equal(third.figures, undefined);
    // The draft as it was checked first still tells what it showed then
    assert.match(JSON.stringify((await call("get_task_result", { task_id: first.draft_id })).result.figures), /price: 19/);
    await recordPlans(direction.plan_id, true);
  });

  it("says one mistake once, by the names of the figures and chapters it is in", async () => {
    const { chapters: [growth], figures: [price], ...head } = complete("acme-alike");
    const headed = (id, ...labels) => ({
      id,
      chapter: "demand",
      kind: "table",
      title: `Table ${id}`,
      columns: ["Rival", "Price"],
      rows: labels.map((label) => ({ label, cells: [{ text: "Free" }] })),
    });
    const first = await call("save_teardown_report", { ...head, chapters: [growth], figures: [price] });
    // By position the new ones would be figures 1 and 2 and chapter 1, which this call does not show
    const body = "Prices ([fig:rivals], [fig:tools]) are low [e98].\n\n[fig:rivals]\n\n[fig:tools]";
    const demand = { key: "demand", title: "Demand", sections: [{ heading: "Prices", body }] };
    const second = await save(first.draft_id, { chapters: [demand], figures: [headed("rivals", "Bravo", "Charlie", "Delta"), headed("tools", "Echo", "Foxtrot")] });
    assert.deepEqual(second.errors.map(({ code, path }) => [code, path]), [
      ["UNKNOWN_EVIDENCE", "chapters[demand].sections[0].body"],
      ["FIGURE_CONTRACT", "figures[rivals].columns"],
    ]);
    assert.match(second.errors[1].problem, /the row label takes none.*\(the same in figures\[tools\]\.columns\)$/);
    assert.deepEqual(second.lengths.map(({ path }) => path).filter((path) => !path.includes(".")), ["one_pager", "chapters[growth]", "chapters[demand]"]);

    const long = { ...demand, sections: [{ heading: "Prices", body: "Prices are low. ".repeat(500) }] };
    const third = await save(first.draft_id, { chapters: [long] });
    assert.deepEqual(third.warnings.filter(({ code }) => code === "SOFT_LIMIT_EXCEEDED").map(({ path }) => path), ["chapters[demand]"]);
  });

  const named = (reply, code) => reply.warnings.filter((w) => w.code === code).map(({ path }) => path);

  it("takes what arrived of a draft, and names what did not until it is sent again", async () => {
    const { figures: [price], chapters: [growth], ...head } = complete();
    const plans = { id: "plans", chapter: "growth", kind: "table", title: "Plans", columns: ["Plan", "For"], rows: [null] };
    const chapter = { ...growth, sections: [...growth.sections, null] };
    const first = await call("save_teardown_report", { ...head, chapters: [chapter], figures: [price, plans], cover_lines: { funding: "Self-funded", team_size: 3 } });
    assert.deepEqual([first.ok, first.complete], [true, true], JSON.stringify(first.errors));
    assert.deepEqual(first.warnings.slice(0, 3).map(({ code, path }) => [code, path]), [
      ["PART_LEFT_OUT", "chapters[growth].sections[1]"],
      ["PART_LEFT_OUT", "figures[plans].rows[0]"],
      ["PART_LEFT_OUT", "cover_lines.team_size"],
    ]);
    assert.match(first.warnings[1].problem, /^left out, send it again: must be an object \{ label, cells.*\}, got null: its content did not arrive; write `rows` as JSON text instead, all of it in one string, now and in every later call$/);
    assert.deepEqual(first.notices.map(({ code }) => code), ["PARTS_LEFT_OUT"]);
    assert.deepEqual(first.figures.map(({ id }) => id), ["price"]);

    // Said again at every check that does not bring the part
    const later = await save(first.draft_id, { cover_lines: { team_size: "Two people" } });
    assert.deepEqual(named(later, "PART_LEFT_OUT"), ["chapters[growth].sections[1]", "figures[plans].rows[0]"]);
    const row = { label: "Starter", cells: [{ text: "Shops" }] };
    // A list that will not come through as a list does as text
    const whole = await save(later.draft_id, { figures: [{ ...plans, columns: ["For"], rows: JSON.stringify([row]) }], chapters: [growth] });
    assert.deepEqual([named(whole, "PART_LEFT_OUT"), whole.notices], [[], undefined]);
    const kept = (await runtime.siteResearch.getTask(whole.draft_id)).result.draft;
    assert.deepEqual([kept.figures[1].rows, kept.cover_lines], [[row], { funding: "Self-funded", team_size: "Two people" }]);
    // Broken again, it is told once; and giving the figure up settles it, though it never was in the draft
    const again = await save(later.draft_id, { figures: [{ ...plans, rows: [7] }], cover_lines: { funding: "None" } });
    assert.deepEqual(named(again, "PART_LEFT_OUT"), ["chapters[growth].sections[1]", "figures[plans].rows[0]"]);
    const dropped = await save(again.draft_id, { remove_figures: ["plans"] });
    assert.deepEqual(named(dropped, "PART_LEFT_OUT"), ["chapters[growth].sections[1]"]);
    refused(await save(dropped.draft_id, { remove_figures: ["plans"] }), "remove_figures[0]");
    assert.equal(saved().length, 0);
  });

  it("names the text a one-page summary lacks and keeps the rest of the call", async () => {
    const { one_pager, ...rest } = complete();
    const { plan_id, idempotency_key } = rest;
    for (const gone of ["intro", "how_it_grew", "what_it_earns", "build_your_own"]) {
      const { [gone]: _text, ...others } = one_pager;
      const reply = await call("save_teardown_report", { ...rest, one_pager: others });
      assert.deepEqual([reply.ok, reply.complete], [true, false], gone);
      assert.deepEqual(named(reply, "PART_LEFT_OUT"), [`one_pager.${gone}`]);
      assert.deepEqual(reply.figures.map(({ id }) => id), ["price"]);
      const whole = await save(reply.draft_id, { one_pager });
      assert.deepEqual([whole.ok, whole.complete, named(whole, "PART_LEFT_OUT")], [true, true, []], gone);
      const alone = await call("save_teardown_report", { plan_id, idempotency_key, one_pager: others });
      assert.match(refused(alone, `one_pager.${gone}`), /^is required/);
    }
  });

  it("says which texts a one-page summary takes when it comes with others", async () => {
    const { one_pager, ...rest } = complete();
    const texts = ["intro", "how_it_grew", "what_it_earns", "build_your_own"];
    const other = ["channels", "main_risk"];
    const unknown = Object.fromEntries(other.map((name) => [name, `Text [${evidenceId}].`]));
    const reply = await call("save_teardown_report", { ...rest, one_pager: { headline: one_pager.headline, ...unknown } });
    assert.deepEqual([reply.ok, reply.complete], [true, false]);
    assert.deepEqual(named(reply, "PART_LEFT_OUT"), [...texts, ...other].map((name) => `one_pager.${name}`));
    const of = (name) => reply.warnings.find(({ path }) => path === `one_pager.${name}`).problem;
    assert.match(of("intro"), /is required/);
    for (const name of other) assert.match(of(name), /is not a parameter here; use headline, intro, how_it_grew, what_it_earns, build_your_own$/);
    // One too many beside the right ones costs nothing but a word about it
    const extra = await call("save_teardown_report", { ...rest, one_pager: { ...one_pager, main_risk: "Search." } });
    assert.deepEqual([extra.ok, extra.complete, named(extra, "PART_LEFT_OUT")], [true, true, ["one_pager.main_risk"]]);
    const kept = (await runtime.siteResearch.getTask(extra.draft_id)).result.draft;
    assert.deepEqual(kept.one_pager, one_pager);
  });

  it("keeps the good rows of a table, and no row that lost a cell", async () => {
    const { figures: _f, chapters: [growth], ...head } = complete();
    const cells = (...texts) => texts.map((text) => (text === null ? null : { text }));
    const table = { id: "price", chapter: "growth", kind: "table", title: "Plans", columns: ["For", "Price"], rows: [{ label: "A", cells: cells("Shops", "Free") }, null, { label: "C", cells: cells(null, "$9") }] };
    const reply = await call("save_teardown_report", { ...head, chapters: [growth], figures: [table] });
    assert.deepEqual(named(reply, "PART_LEFT_OUT"), ["figures[price].rows[1]", "figures[price].rows[2].cells[0]"]);
    const kept = (await runtime.siteResearch.getTask(reply.draft_id)).result.draft;
    assert.deepEqual(kept.figures[0].rows.map(({ label }) => label), ["A"]);
  });

  it("refuses a call with nothing usable in it, which is no order to save the draft it names", async () => {
    const { draft_id: id } = await call("save_teardown_report", complete());
    for (const [over, path] of [
      [{ figures: [{ id: "plans", chapter: "growth", kind: "table", title: "Plans", rows: [null] }] }, "figures[0].rows[0]"],
      [{ chapters: [{ key: "growth", title: "Growth", sections: [null] }] }, "chapters[0].sections[0]"],
      [{ chapters: [{ key: "growth", title: "Growth", sections: [] }] }, "chapters[0].sections"],
      [{ one_pager: null }, "one_pager"],
      [{ chapters: "see above" }, "chapters"],
      [{ draft_id: 7, edits: [{ find: "Weeks", replace: "Months" }] }, "draft_id"],
    ]) refused(await save(id, over), path);
    assert.match(refused(await save(id, { chapters: [{ key: "growth", title: "Growth", sections: [null] }] }), "chapters[0].sections[0]"), /write `sections` as JSON text instead.*so nothing changed$/);
    assert.equal(saved().length, 0);
    // The draft is as it was
    assert.equal((await save(id, { edits: [{ find: "Weeks", replace: "Months" }] })).ok, true);
  });

  it("waits for chapters that are sent one at a time, and does not call their figures mistakes", async () => {
    const { chapters: [growth], figures: [price], ...head } = complete("acme-waiting");
    const trend = { ...price, id: "trend", chapter: "demand", title: "Prices" };
    const first = await call("save_teardown_report", { ...head, chapters: [growth], figures: [price, trend] });
    assert.deepEqual([first.ok, first.complete, first.next], [true, false, undefined], JSON.stringify(first.errors));
    assert.deepEqual(named(first, "CHAPTER_NOT_SENT"), ["chapters"]);
    assert.match(first.warnings[0].problem, /demand \(trend\)/);
    const demand = { key: "demand", title: "Demand", sections: [{ heading: "Prices", body: "Prices are low.\n\n[fig:trend]" }] };
    const second = await save(first.draft_id, { chapters: [demand] });
    assert.deepEqual([second.ok, second.complete, named(second, "CHAPTER_NOT_SENT")], [true, true, []]);
  });

  it("takes a text a little over its limit with a word about it, and leaves out one far over", async () => {
    const [price] = complete().figures;
    const { figures: _f, ...head } = complete();
    const reply = await call("save_teardown_report", { ...head, figures: [{ ...price, title: "P".repeat(90) }], cover_lines: { funding: "f".repeat(81), team_size: "t".repeat(241) } });
    assert.deepEqual(named(reply, "PART_LEFT_OUT"), ["cover_lines.team_size"]);
    assert.deepEqual(named(reply, "SOFT_LIMIT_EXCEEDED"), ["figures[price].title", "cover_lines.funding"]);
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
    assert.ok(stale.errors.some((e) => e.path.startsWith("figures[price]")), JSON.stringify(stale.errors));
    // A save sends no figure
    assert.equal(stale.figures, undefined);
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

  it("checks what a row rests on like any reference, and saves its evidence with the report", async () => {
    const own = signupsId;
    const { figures: _f, chapters: [growth], ...head } = complete("acme-save-rows");
    const table = (refs) => ({
      id: "price", chapter: "growth", kind: "table", title: "What is known", columns: ["May"],
      rows: [{ label: "Sign-ups", cells: [{ text: "2,140 people" }], refs }, { label: "Team", cells: [{ text: "Not public" }] }],
    });
    const wrong = await call("save_teardown_report", { ...head, chapters: [growth], figures: [table(["e99", own])] });
    assert.deepEqual(wrong.errors.map(({ code, path }) => [code, path]), [["UNRESOLVED_REF", "figures[price].rows[0].refs[0]"]]);

    // Half a list is still a list, and one written out as text is read
    const half = await call("save_teardown_report", { ...head, chapters: [growth], figures: [table([own, "2140"])] });
    assert.deepEqual([half.ok, named(half, "PART_LEFT_OUT")], [true, ["figures[price].rows[0].refs[1]"]], JSON.stringify(half));
    const text = await call("save_teardown_report", { ...head, chapters: [growth], figures: [table(JSON.stringify([own]))] });
    assert.deepEqual([text.ok, text.errors, named(text, "PART_LEFT_OUT")], [true, [], []]);
    assert.deepEqual(text.figures, [{ id: "price" }]);

    const done = await save(text.draft_id, { idempotency_key: "acme-save-rows" });
    assert.equal(done.status, "saved", JSON.stringify(done));
    const report = runtime.siteResearch.getTeardownById(done.teardown_id);
    // No sentence of the report cites it
    assert.ok(!JSON.stringify(report.chapters).includes(`[${own}]`));
    assert.ok(report.evidenceNos.includes(own), String(report.evidenceNos));
  });
});

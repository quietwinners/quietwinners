// A long post on a self-hosted server, from the search that found it to the report that quotes it: all of
// it is kept, agents read a part unless they ask for the rest, and readers see the words that were quoted.
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";

import { createToolDispatcher, handleMcpMessage, validateToolResult } from "@quietwinners/core";
import { exportTeardownHtml } from "@quietwinners/renderer/ssr";

import { createLocalRuntime } from "../dist/index.js";
import { toSavedTeardown } from "../dist/viewer/adapt.js";

import { answerOpenQuestions } from "./helpers.mjs";

const POST = "https://x.com/acme/status/2135369220267610361";
const NEVER = "most people make one label and never come back";
const FREE = "The first label is free in full";
const UPDATE = `Acme update. MRR: $1,201.\n\n${"Nothing much happened this week. ".repeat(40)}\n\n- ${FREE}, up to 60 of them.\n\nWhat still doesn't work: ${NEVER}. That's the next problem.`;

describe("a post longer than what a reader is shown of it", () => {
  let dir;
  let runtime;
  let call;
  let planId;

  before(async () => {
    dir = await mkdtemp(join(tmpdir(), "qw-whole-posts-"));
    runtime = createLocalRuntime({
      dbPath: join(dir, "quietwinners.db"),
      env: { QUIETWINNERS_HOME: dir },
      dataFetcherOptions: { disableExternalApis: true },
    });
    const dispatch = createToolDispatcher({
      ...runtime.ports,
      dataFetcher: {
        precheck: async () => ({ verdict: "pass" }),
        collectAuto: async () => ({ items: [] }),
        queryOnDemand: async (_site, _question, items) =>
          items.map((params) => ({
            params,
            status: "ok",
            errorCode: null,
            summary: "Found a post.",
            records: [{ platform: "x", kind: "post", url: POST, text: UPDATE, author: "acme", date: "2026-10-14" }],
          })),
      },
    });
    call = async (name, args) => {
      const reply = await handleMcpMessage(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }), dispatch);
      const { isError, content, structuredContent } = reply.body.result;
      if (isError) return { failed: JSON.parse(content[0].text).error };
      const value = structuredContent ?? JSON.parse(content[0].text);
      assert.equal(validateToolResult(name, value), null, name);
      return value;
    };
    const plan = await call("plan_teardown", { site: "acme.example", mode: "find-a-direction", host_capabilities: { browser: false, subagents: false } });
    planId = (await call("confirm_teardown_plan", { action: "confirm", plan_token: plan.plan_token })).plan_id;
    const found = await call("query_data_source", { plan_id: planId, question: "social.mentions", items: [{ query: "acme", platform: "x", since: "2026-01-01" }] });
    assert.equal(found.results[0].records[0].ref, "s1-1");
  });

  after(async () => {
    runtime.close();
    await rm(dir, { recursive: true, force: true });
  });

  let version;
  const answer = (evidence, cited, statement = "Few users come back.") => ({
    plan_id: planId,
    ...(evidence.length ? { evidence } : {}),
    findings: [
      { finding_id: "f-plans", ...(version ? { base_version: version } : {}), question: "pricing.plans", level: "quick", status: "supported", claim_type: "self_reported", value: [{ plan: "Pro", price: 19, currency: "USD", period: "month" }], statement, evidence: cited },
    ],
  });
  const quote = (ref, words) => ({ ref, kind: "quote", url: POST, quote: words });
  const stored = async (no) => (await runtime.siteResearch.getEvidence("acme.example")).find((e) => e.no === no).line;
  const read = async (args) => call("get_site_research", { site: "acme.example", plan_id: planId, ...args });

  let passage, whole, second;

  it("keeps the words a finding quotes from the end of the post, and the post", async () => {
    assert.ok(UPDATE.indexOf(NEVER) > 1_000);
    const reply = await call("record_findings", answer([quote("s1-1", NEVER), quote("q2", FREE)], ["s1-1", "q2"]));
    assert.equal(reply.findings[0].result, "accepted", JSON.stringify(reply));
    version = reply.findings[0].version;
    [passage, second] = ["s1-1", "q2"].map((ref) => reply.evidence.find((e) => e.ref === ref).evidence_id);
    const line = await stored(passage);
    assert.deepEqual([line.quote, line.whole_text, line.author, line.published_at], [NEVER, UPDATE, "acme", "2026-10-14"]);
    assert.equal((await stored(second)).quote, FREE);
    // The same words once more are the same evidence, by the number of the post or by its address
    const again = await call("record_findings", answer([quote("s1-1", NEVER), quote("q9", NEVER)], ["s1-1", "q9"], "Few come back."));
    version = again.findings[0].version;
    assert.deepEqual([...new Set(again.evidence.map((e) => e.evidence_id))], [passage]);
  });

  it("sends back words the post does not have, with the finding that rests on them", async () => {
    const reply = await call("record_findings", answer([quote("s1-1", "most people make ten labels and always come back")], ["s1-1"], "Users stay."));
    assert.equal(reply.evidence[0].evidence_id, undefined);
    assert.match(reply.evidence[0].detail, new RegExp(`^s1-1 does not have these words\\. It says: ".*${NEVER}.*"`));
    assert.equal(reply.findings[0].result, "rejected");
    assert.match(reply.findings[0].problems[0].problem, /s1-1 was rejected/);
  });

  it("lists a part of the post, and all of it to an agent that asks for it by id", async () => {
    const reply = await call("record_findings", answer([], ["s1-1"], "Few people come back."));
    version = reply.findings[0].version;
    whole = reply.evidence[0].evidence_id;
    assert.notEqual(whole, passage);
    const { evidence } = await read({ detail: "evidence" });
    const listed = new Map(evidence.map((e) => [e.id, e]));
    assert.equal(listed.get(passage).quote, `\u2026${NEVER}\u2026`);
    assert.ok(listed.get(whole).quote.length <= 1_001 && listed.get(whole).quote.endsWith("\u2026"));
    assert.ok(evidence.every((e) => e.whole_text === undefined && (e.quote ?? "").length <= 1_001));

    const asked = await read({ evidence_ids: [whole, "e99", passage] });
    assert.deepEqual(asked.evidence.map((e) => [e.id, e.whole_text]), [[whole, UPDATE], [passage, UPDATE]]);
    assert.deepEqual(asked.warnings.map(({ code, path }) => [code, path]), [["UNKNOWN_EVIDENCE", "evidence_ids[1]"]]);
    assert.equal(asked.next_cursor, undefined);
    const none = await read({ detail: "evidence", evidence_ids: ["e98", "e99"] });
    assert.deepEqual([none.failed.code, none.failed.data.fields.map(({ path }) => path)], ["INVALID_ARGUMENTS", ["evidence_ids[0]", "evidence_ids[1]"]]);
  });

  it("draws the quoted words on the card and in the source list, in the saved report and its page", async () => {
    await answerOpenQuestions(runtime, planId);
    const cited = `[${passage}]`;
    const quotes = (id, refs, passages) => ({ id, chapter: "growth", kind: "quotes", title: `What the founder says ${id}`, refs, ...(passages ? { passages } : {}) });
    const draft = {
      plan_id: planId,
      idempotency_key: "acme-whole-posts",
      language: "en",
      one_pager: { headline: "Acme sells labels.", why_it_grew: `Free labels ${cited}.`, channels: `Search ${cited}.`, revenue: `Some ${cited}.`, time_to_build: `Weeks ${cited}.`, main_risk: `People leave ${cited}.` },
      chapters: [{ key: "growth", title: "Growth", sections: [{ heading: "Words", body: `The founder says so [${whole}] ([fig:named], [fig:picked], [fig:start]).\n\n[fig:named]\n\n[fig:picked]\n\n[fig:start]` }] }],
      figures: [quotes("named", [passage]), quotes("picked", [whole], [FREE]), quotes("start", [whole])],
    };
    const wrong = await call("save_teardown_report", { ...draft, figures: [quotes("named", [passage]), quotes("picked", [whole], ["The first label costs a dollar"]), quotes("start", [whole])] });
    assert.deepEqual(wrong.errors.map(({ code, path }) => [code, path]), [["UNRESOLVED_REF", "figures[picked].passages[0]"]]);

    const checked = await call("save_teardown_report", draft);
    assert.deepEqual(checked.errors, [], JSON.stringify(checked.errors));
    const saved = await call("save_teardown_report", { plan_id: planId, idempotency_key: draft.idempotency_key, draft_id: checked.draft_id });
    assert.equal(saved.status, "saved", JSON.stringify(saved));
    const teardown = await runtime.siteResearch.findTeardownByIdempotency(planId, draft.idempotency_key);
    const said = Object.fromEntries(teardown.figures.map(({ id, figure }) => [id, figure.items[0].text]));
    assert.equal(said.named, `\u2026${NEVER}\u2026`);
    assert.equal(said.picked, `\u2026${FREE}\u2026`);
    assert.ok(said.start.startsWith("Acme update.") && said.start.length <= 1_001);

    const report = toSavedTeardown(teardown, await runtime.siteResearch.getEvidence("acme.example"));
    const sources = new Map(report.evidence.map((e) => [e.id, e.quote]));
    // One cited as a whole opens as a whole: nobody said which words of it count
    assert.deepEqual([sources.get(passage), sources.get(whole)], [`\u2026${NEVER}\u2026`, UPDATE]);
    const html = exportTeardownHtml(report, { language: "en" });
    assert.ok(html.includes(`\u2026${NEVER}\u2026`), "the card in the exported page");
  });
});

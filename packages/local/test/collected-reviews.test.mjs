import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";

import { createToolDispatcher, handleMcpMessage, validateToolResult } from "@quietwinners/core";

import { createLocalRuntime } from "../dist/index.js";

const APP = "https://apps.apple.com/us/app/id1477376905";
const review = (i, app = APP) => ({
  kind: "review",
  platform: "app_store",
  url: `${app}?see-all=reviews`,
  date: "2026-12-20",
  title: `Title ${i}`,
  text: `Title ${i}\n\nThe export number ${i} failed.`,
  author: `user${i}`,
  rating: 2,
});
const answer = (records) => ({
  question: "store.reviews",
  status: "ok",
  value: [{ store: "app_store", reviews: records.length, rating: 2, url: APP }],
  statement: `Read the latest ${records.length} App Store reviews.`,
  asOf: "2026-12-23",
  records,
  evidence: [{ kind: "observation", url: APP, check: "observation", source: "local", line: { kind: "observation", url: APP, steps: ["Read them."], observed_at: "2026-12-23" } }],
});

describe("reviews collected when a plan is confirmed", () => {
  let dir;
  let runtime;
  let call;
  let planId;

  before(async () => {
    dir = await mkdtemp(join(tmpdir(), "qw-reviews-"));
    runtime = createLocalRuntime({ dbPath: join(dir, "quietwinners.db"), env: { QUIETWINNERS_HOME: dir }, dataFetcherOptions: { disableExternalApis: true } });
    const dispatch = createToolDispatcher({
      ...runtime.ports,
      dataFetcher: {
        precheck: async () => ({ verdict: "pass" }),
        collectAuto: async () => ({ items: [answer(Array.from({ length: 40 }, (_, i) => review(i)))] }),
        queryOnDemand: async (_site, question, items) =>
          items.map((params) => ({
            params,
            errorCode: null,
            ...(question === "store.reviews"
              ? { status: "ok", summary: "Read the latest 1 App Store review.", records: [review(99, params.url)], value: [{ store: "app_store", reviews: 1, url: params.url }], evidence: answer([]).evidence }
              : { status: "ok", summary: "Found posts.", records: [{ kind: "post", platform: "x", url: "https://x.com/a/status/11", text: "Hi", date: "2026-12-01" }] }),
          })),
      },
    });
    call = async (name, args) => {
      const reply = await handleMcpMessage(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }), dispatch);
      const { isError, content } = reply.body.result;
      const result = reply.body.result.structuredContent ?? JSON.parse(content[0].text);
      if (isError) return { failed: content[0].text };
      assert.equal(validateToolResult(name, result), null, name);
      return result;
    };
    const plan = await call("plan_teardown", { site: "acme.example", mode: "full", host_capabilities: { browser: false, subagents: false } });
    planId = (await call("confirm_teardown_plan", { action: "confirm", plan_token: plan.plan_token })).plan_id;
  });

  after(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  const query = (args) => call("query_data_source", { plan_id: planId, ...args });

  it("are read page by page without naming anything, at no charge", async () => {
    const { results, charged_credits } = await query({ question: "store.reviews", limit: 25 });
    assert.equal(charged_credits, 0);
    const [first] = results;
    assert.deepEqual([first.status, first.total_records, first.records.length, first.index], ["ok", 40, 25, undefined]);
    assert.equal(first.records[0].ref, "s1-1");
    assert.match(first.records[0].text, /The export number 0 failed/);
    const rest = (await query({ question: "store.reviews", limit: 25, cursor: first.next_cursor })).results[0];
    assert.deepEqual([rest.records.length, rest.records[0].ref, rest.next_cursor], [15, "s1-26", undefined]);
  });

  it("share one count with searches, so a number never names two things", async () => {
    const searched = await query({ question: "social.mentions", items: [{ query: "acme", platform: "x", since: "2026-01-01" }] });
    assert.equal(searched.results[0].records[0].ref, "s2-1");
    const other = await query({ question: "store.reviews", items: [{ url: "https://apps.apple.com/us/app/id999" }] });
    assert.equal(other.results[0].records[0].ref, "s3-1");
    const mixed = await query({ question: "store.reviews", refs: ["s3-1", "s1-7"] });
    assert.deepEqual(mixed.results[0].records.map((r) => r.ref), ["s3-1", "s1-7"]);
    // Read without naming anything, both apps come back, each review saying which app it is about
    const both = (await query({ question: "store.reviews" })).results[0];
    assert.equal(both.total_records, 41);
    assert.deepEqual([...new Set(both.records.map((r) => r.app))], ["1477376905", "999"]);
  });

  it("are quoted by number or by the page they are on, and become evidence only then", async () => {
    const before = (await runtime.siteResearch.getEvidence("acme.example")).length;
    const out = await call("record_findings", {
      plan_id: planId,
      card: "usage",
      evidence: [{ ref: "q1", kind: "quote", url: APP, quote: "The export number 7 failed." }, { ref: "q2", kind: "quote", url: APP, quote: "It never crashes." }],
    });
    assert.deepEqual(out.evidence.map((e) => [e.ref, e.check]).sort(), [["q1", "verified"], ["q2", "rejected"]]);
    const evidence = await runtime.siteResearch.getEvidence("acme.example");
    assert.equal(evidence.length, before + 1);
    assert.deepEqual([evidence.at(-1).line.source_name, evidence.at(-1).line.author], ["apps.apple.com", "user7"]);
  });

  it("say so when nothing was collected", async () => {
    const none = await query({ question: "reviews_data.ratings" });
    assert.match(none.failed, /nothing was fetched for this question yet/);
  });
});

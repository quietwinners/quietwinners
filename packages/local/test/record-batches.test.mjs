// record_findings on a self-hosted server: quotes are kept as they come, one item that does not fit
// does not send back the batch, and only a question's own mistakes count towards its rejection limit.
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";

import { createToolDispatcher, handleMcpMessage, validateToolResult } from "@quietwinners/core";

import { createLocalRuntime } from "../dist/index.js";

describe("a batch of evidence and findings", () => {
  let dir;
  let runtime;
  let call;
  let planId;
  let record;
  const fetched = [];

  before(async () => {
    dir = await mkdtemp(join(tmpdir(), "qw-batches-"));
    runtime = createLocalRuntime({
      dbPath: join(dir, "quietwinners.db"),
      env: { QUIETWINNERS_HOME: dir },
      dataFetcherOptions: { disableExternalApis: true },
      fetchOptions: {
        fetchImpl: async (url) => {
          fetched.push(String(url));
          throw new Error("no page is opened");
        },
      },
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
      const { structuredContent, isError, content } = reply.body.result;
      const value = structuredContent ?? JSON.parse(content[0].text);
      if (isError) return { failed: value.error };
      assert.equal(validateToolResult(name, value), null, JSON.stringify(validateToolResult(name, value)));
      return value;
    };
    const plan = await call("plan_teardown", { site: "acme.example", mode: "full", host_capabilities: { browser: false, subagents: false } });
    const confirmed = await call("confirm_teardown_plan", { action: "confirm", plan_token: plan.plan_token });
    planId = confirmed.plan_id;
    record = (question, evidence, findings) =>
      call("record_findings", { plan_id: planId, card: question.split(".")[0], evidence, findings });
  });

  after(async () => {
    runtime.close();
    await rm(dir, { recursive: true, force: true });
  });

  const quote = (ref, text = `Quote ${ref}`) => ({ ref, kind: "quote", url: "https://acme.example/pricing", quote: text });
  const price = (id, over = {}) => ({
    finding_id: id,
    question: "pricing.plans",
    level: "quick",
    status: "supported",
    claim_type: "verified",
    value: [{ plan: "Pro", price: 19, currency: "USD", period: "month" }],
    statement: "Pro is $19 a month.",
    evidence: ["q1"],
    ...over,
  });

  it("keeps every quote as it was sent, without opening its page", async () => {
    const quotes = {
      page: ["https://acme.example/pricing", "Pro is $19 a month."],
      spacing: ["https://acme.example/pricing", "2.9%  +\u00a0$0.30 per sale"],
      gone: ["https://no-such-host.example/plans", "The starter plan is free."],
      thread: ["https://www.reddit.com/r/startups/comments/1abc2de/acme/", "It kept losing my list."],
      video: ["https://www.youtube.com/watch?v=DXXhDS9tc00", "It costs ten dollars a week."],
      smile: ["https://acme.example/reviews", "A nice \u{1f600} caf\u00e9 tool."],
    };
    fetched.length = 0;
    const evidence = Object.entries(quotes).map(([ref, [url, text]]) => ({ ref, kind: "quote", url, quote: text }));
    const reply = await call("record_findings", { plan_id: planId, card: "pricing", evidence });
    assert.deepEqual(reply.evidence.map(({ ref }) => ref), Object.keys(quotes));
    // The reply has their numbers and nothing about the words
    for (const item of reply.evidence) assert.deepEqual(Object.keys(item).sort(), ["evidence_id", "ref", "screenshot"]);
    assert.equal(reply.notices, undefined);
    assert.deepEqual(fetched, []);
    const stored = new Map((await runtime.siteResearch.getEvidence("acme.example")).map((e) => [e.no, e]));
    for (const { ref, evidence_id: no } of reply.evidence) {
      const { url, line } = stored.get(no);
      assert.deepEqual([url, line.quote, line.visibility], [...quotes[ref], "public"]);
    }
    // Sent again, they keep their numbers
    const again = await call("record_findings", { plan_id: planId, card: "pricing", evidence });
    assert.deepEqual(again.evidence, reply.evidence);
  });

  it("keeps the title, the author and the date that come with a quote, and leaves out what does not", async () => {
    const told = { title: "Why we pay for Acme", author: "Dana Reyes", published_at: "2026-11-02" };
    const page = { ...quote("told", "It saves us a day a week."), url: "https://news.example/acme" };
    const bare = { ...quote("bare", "Support answers in a day."), url: "https://forum.example/thread/1" };
    const send = async (...evidence) =>
      (await call("record_findings", { plan_id: planId, card: "pricing", evidence })).evidence.map(({ evidence_id: no }) => no);
    const [first, other] = await send({ ...page, ...told }, bare);
    const read = async (no) => {
      const { evidence } = await call("get_site_research", { site: "acme.example", plan_id: planId, detail: "evidence", limit: 100 });
      const { title, author, published_at } = evidence.find(({ id }) => id === no);
      return { title, author, published_at };
    };
    assert.deepEqual(await read(first), told);
    assert.deepEqual(await read(other), { title: undefined, author: undefined, published_at: undefined });
    // The same quote sent again keeps its number and what was saved with it
    assert.deepEqual(await send({ ...page, title: "Another title", author: "Someone else" }), [first]);
    assert.deepEqual(await send(page), [first]);
    assert.deepEqual(await read(first), told);
  });

  it("still turns down a quote without words or without the address of a public page", async () => {
    const send = async (item) => (await call("record_findings", { plan_id: planId, card: "pricing", evidence: [{ ...quote("bad"), ...item }] })).evidence[0];
    for (const [item, detail] of [
      [{ quote: undefined }, /needs its text/],
      [{ quote: " \n " }, /needs its text/],
      [{ quote: "caf\u0000e9 con leche" }, /^quote has a null character/],
      [{ source_name: "Caf\u0000e9 News" }, /^source_name has a null character/],
      [{ kind: "observation", quote: undefined, steps: ["Opened it", "Saw a \ud83d"] }, /^steps\[1\] has a null character or half of a character pair/],
      [{ url: "http://localhost:3000/pricing" }, /public web page/],
      [{ url: "http://192.168.1.4/pricing" }, /public web page/],
      [{ url: "ftp://acme.example/pricing" }, /^url /],
      [{ url: "acme.example/pricing" }, /^url /],
      [{ published_at: "last spring" }, /^published_at /],
      [{ note: "from the footer" }, /note/],
    ]) {
      const { evidence_id: no, reason_code: code, detail: told } = await send(item);
      assert.deepEqual([no, code], [undefined, "INVALID_ARGUMENTS"], JSON.stringify(item));
      assert.match(told, detail);
    }
    const many = Array.from({ length: 41 }, (_, i) => quote(`q${i}`));
    assert.equal((await call("record_findings", { plan_id: planId, card: "pricing", evidence: many })).failed.code, "INVALID_ARGUMENTS");
    const twice = await call("record_findings", { plan_id: planId, card: "pricing", evidence: [quote("q1"), quote("q1", "Other words")] });
    assert.match(JSON.stringify(twice.failed.data), /duplicate ref/);
  });

  it("sends back only what does not fit, with a finding that cites it, and keeps the order of the call", async () => {
    // One answer per question, so each finding of the batch answers another one
    const open = [...runtime.registry.questions.values()].filter((q) => q.kind === "research" && q.levels.includes(1) && !q.param && q.unit !== "team");
    const unsure = (i) => ({ question: open[i].id, value: undefined, status: "uncertain", derivation: "Two sources disagree." });
    const reply = await record(
      "pricing.plans",
      [quote("q1"), quote("q2", "x".repeat(501)), quote("q3")],
      Array.from({ length: 10 }, (_, i) =>
        price(`f${i}`, { ...unsure(i), ...(i === 2 ? { statement: "x".repeat(501) } : i === 7 ? { evidence: ["q2"] } : {}) }),
      ),
    );
    assert.deepEqual(reply.findings.map((f) => f.finding_id), Array.from({ length: 10 }, (_, i) => `f${i}`));
    const rejected = reply.findings.filter((f) => f.result === "rejected");
    assert.deepEqual(rejected.map((f) => [f.finding_id, f.problems[0].path, f.method_ref]), [
      ["f2", "findings[2].statement", undefined],
      ["f7", "findings[7].evidence[0]", undefined],
    ]);
    assert.match(rejected[1].problems[0].problem, /q2 was rejected \(INVALID_ARGUMENTS\): quote has 501 characters; the limit is 500/);
    const bad = reply.evidence.find((e) => e.ref === "q2");
    assert.deepEqual([bad.evidence_id, bad.reason_code, bad.detail], [undefined, "INVALID_ARGUMENTS", "quote has 501 characters; the limit is 500"]);
    assert.equal(reply.evidence.filter((e) => e.evidence_id).length, 2);
  });

  it("answers a batch in which nothing fits item by item, and refuses an empty one", async () => {
    const reply = await record("pricing.plans", [], [price("g1", { statement: "x".repeat(501) })]);
    assert.equal(reply.findings[0].result, "rejected");
    assert.equal((await record("pricing.plans", [], [])).failed.code, "INVALID_ARGUMENTS");
  });

  it("does not count what broke a limit, or fell with its evidence, towards the rejection limit", async () => {
    const question = "team.hiring";
    const hiring = (over = {}) => ({
      ...price("h1", { value: undefined, status: "uncertain", derivation: "Two open roles.", statement: "Acme may be hiring.", ...over }),
      question,
    });
    const levels = runtime.registry.questions.get(question);
    const deep = levels.levels.includes(1)
      ? {}
      : { level: "deep", sub_items: levels.subItems.map((id) => ({ id, answer: "Seen.", evidence: ["q1"] })) };
    for (let i = 0; i < 3; i += 1) {
      const over = await record(question, [quote("q1")], [hiring({ ...deep, statement: "x".repeat(501) })]);
      assert.equal(over.findings[0].result, "rejected");
    }
    for (let i = 0; i < 3; i += 1) {
      const fell = await record(question, [quote("q1", "x".repeat(501 + i))], [hiring(deep)]);
      assert.match(fell.findings[0].problems[0].problem, /q1 was rejected/);
    }
    // A supported answer is what the limit would refuse
    const supported = { status: "refuted", derivation: undefined };
    const accepted = await record(question, [quote("q1")], [hiring({ ...deep, ...supported })]);
    assert.equal(accepted.findings[0].result, "accepted", JSON.stringify(accepted.findings));

    // Mistakes of its own still count
    const again = { ...deep, ...supported, finding_id: "h2", base_version: accepted.findings[0].version };
    for (let i = 0; i < 3; i += 1) {
      await record(question, [quote("q1")], [hiring({ ...again, claim_type: undefined, statement: `Try ${i}.` })]);
    }
    const refused = await record(question, [quote("q1")], [hiring(again)]);
    assert.equal(refused.findings[0].reason_code, "QUESTION_REJECTION_LIMIT");
  });
});

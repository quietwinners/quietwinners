// record_findings on a self-hosted server: one item that does not fit does not send back the batch,
// and only a question's own mistakes count towards its rejection limit.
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
  let record;
  let quoteOk = true;

  before(async () => {
    dir = await mkdtemp(join(tmpdir(), "qw-batches-"));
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
        queryOnDemand: async () => [],
      },
      quoteVerifier: {
        verifyQuotes: async (requests) =>
          requests.map((r) =>
            quoteOk
              ? { ref: r.ref, status: "verified" }
              : { ref: r.ref, status: "rejected", reasonCode: "QUOTE_NOT_FOUND" },
          ),
      },
    });
    const call = async (name, args) => {
      const reply = await handleMcpMessage(
        JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
        dispatch,
      );
      const { structuredContent, isError, content } = reply.body.result;
      if (isError) return { failed: JSON.parse(content[0].text).error };
      assert.equal(validateToolResult(name, structuredContent), null, JSON.stringify(validateToolResult(name, structuredContent)));
      return structuredContent;
    };
    const plan = await call("plan_teardown", { site: "acme.example", mode: "full", host_capabilities: { browser: false, subagents: false } });
    const confirmed = await call("confirm_teardown_plan", { action: "confirm", plan_token: plan.plan_token });
    record = (question, evidence, findings) =>
      call("record_findings", { plan_id: confirmed.plan_id, card: question.split(".")[0], evidence, findings });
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
    assert.deepEqual([bad.check, bad.evidence_id, bad.detail], ["rejected", undefined, "quote has 501 characters; the limit is 500"]);
    assert.equal(reply.evidence.filter((e) => e.check === "verified").length, 2);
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
    quoteOk = false;
    for (let i = 0; i < 3; i += 1) {
      const fell = await record(question, [quote("q1", `Never on the page ${i}`)], [hiring(deep)]);
      assert.equal(fell.findings[0].reason_code, "QUOTE_NOT_FOUND");
    }
    quoteOk = true;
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

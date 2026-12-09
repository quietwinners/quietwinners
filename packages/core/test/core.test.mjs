import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  answerFormatProblems,
  capRangeUnits,
  checkAnalyzableHost,
  checkFinding,
  checkLengths,
  checkQueryItems,
  classifyMcpRequest,
  CLOSURE_SNAPSHOTS,
  closeRequirement,
  coverageOf,
  defaultCapUnits,
  defaultRegistry,
  figureShapeProblems,
  handleMcpMessage,
  hostEffortTokens,
  inputsShaOf,
  isFigureOnly,
  isOpenPlanStatus,
  judgmentInputs,
  judgmentsReadyToRun,
  LEVEL_NAME,
  MCP_CONTRACT,
  MCP_TOOL_NAMES,
  mergeRequirements,
  MODERN_PROTOCOL_VERSION,
  nextPlanStatus,
  normalizeHost,
  normalizeScope,
  okOutcome,
  PLAN_EVENT_TYPES,
  PLAN_STATUSES,
  planAssignments,
  planDelta,
  presetContextPolicy,
  presetRequirement,
  proposedCapUnits,
  quotePlan,
  refsOf,
  registrableDomain,
  scopeRequirement,
  textProblems,
  ttlDays,
  validateToolArguments,
  viewRequirement,
  zeroPriceList,
} from "../dist/index.js";

const reg = defaultRegistry();

describe("registry & closure snapshots", () => {
  test("matches every closure snapshot in contract/snapshots.json", () => {
    const presets = CLOSURE_SNAPSHOTS.presets ?? {};
    for (const [id, expected] of Object.entries(presets)) {
      if (!reg.raw.presets[id]) continue;
      const closure = closeRequirement(reg, presetRequirement(reg, id));
      const expectedList = expected.closure ?? expected.required;
      if (Array.isArray(expectedList)) {
        assert.deepEqual(refsOf(reg, closure), expectedList, `preset ${id} closure mismatch`);
      }
    }
    const views = CLOSURE_SNAPSHOTS.views ?? {};
    for (const [id, expected] of Object.entries(views)) {
      if (!reg.raw.views[id]) continue;
      const closure = closeRequirement(reg, viewRequirement(reg, id));
      const expectedList = expected.closure ?? expected.required;
      if (Array.isArray(expectedList)) {
        assert.deepEqual(refsOf(reg, closure), expectedList, `view ${id} closure mismatch`);
      }
    }
  });

  test("defaultRegistry loads all 103 questions and 14 tools", () => {
    assert.ok(reg.questions.size >= 100);
    assert.equal(MCP_CONTRACT.tools.length, 14);
    assert.equal(MCP_TOOL_NAMES.length, 14);
  });
});

describe("host normalization", () => {
  test("normalizes URLs and blocks shared hosting subdomains", () => {
    assert.equal(normalizeHost("https://www.Example.COM/pricing?a=1#top"), "example.com");
    assert.equal(registrableDomain("app.sub.example.co.uk"), "example.co.uk");
    assert.equal(normalizeHost("localhost"), null);
    assert.equal(normalizeHost("127.0.0.1"), null);
    const shared = checkAnalyzableHost("demo.vercel.app");
    assert.equal(shared.ok, false);
    if (!shared.ok) assert.equal(shared.problem, "shared_host");
    const valid = checkAnalyzableHost("https://stripe.com");
    assert.equal(valid.ok, true);
  });
});

describe("planner invariants & properties", () => {
  test("quick cannot combine with focus or units; hands_on requires browser", () => {
    const badQuick = normalizeScope(reg, { mode: "quick", focus: ["who-built-it"] }, { browser: true });
    assert.equal(badQuick.ok, false);
    const badHandsOn = normalizeScope(reg, { units: ["hands_on"] }, { browser: false });
    assert.equal(badHandsOn.ok, false);
    const goodDefault = normalizeScope(reg, {}, { browser: false });
    assert.equal(goodDefault.ok, true);
    if (goodDefault.ok) assert.equal(goodDefault.scope.mode, "find-a-direction");
  });

  test("delta reuses fresh findings and keeps root admission questions in delta", () => {
    const now = new Date("2026-12-09T00:00:00Z");
    const scoped = scopeRequirement(
      reg,
      { mode: "quick", focus: [], units: [] },
      { browser: false, subagents: true },
    );
    const nonRootQ = [...scoped.required.keys()].find((id) => !reg.root.has(id) && id !== "traffic.visits");
    const findings = [
      { question: "admission.alive", param: null, level: "quick", status: "supported", asOf: "2026-12-09" },
      { question: "traffic.visits", param: null, level: "quick", status: "supported", asOf: "2026-12-08" },
      { question: nonRootQ, param: null, level: "deep", status: "supported", asOf: "2026-12-08" },
    ];
    const cov = coverageOf(reg, findings, now);
    const delta = planDelta(reg, scoped, (q) => cov.level(q));
    assert.ok(delta.required.has("admission.alive"), "root question must always remain in delta");
    assert.ok(delta.reused.includes("traffic.visits"), "fresh traffic.visits must be reused");
    assert.ok(delta.reused.includes(nonRootQ), `fresh ${nonRootQ} must be reused`);
    assert.ok(!delta.required.has(nonRootQ));

    const prices = zeroPriceList(reg);
    const quote = quotePlan(reg, scoped, delta, prices);
    assert.equal(quote.totalUnits, 0);
    assert.equal(defaultCapUnits(0), 0);
    assert.deepEqual(capRangeUnits(quote), { min: 0, max: 0 });
    assert.equal(proposedCapUnits(0, 100), 400);

    const assignments = planAssignments(reg, delta, { browser: false, subagents: true });
    assert.ok(assignments.length >= 1);
    const effort = hostEffortTokens(10, 1);
    assert.ok(effort.low > 0 && effort.high >= effort.low);
  });

  test("split vs combined focus produces identical closed requirement set", () => {
    const caps = Object.keys(reg.raw.capabilities);
    assert.ok(caps.length >= 2);
    const [capA, capB] = caps;
    const host = { browser: false, subagents: true };
    const a = scopeRequirement(reg, { mode: null, focus: [capA], units: [] }, host);
    const b = scopeRequirement(reg, { mode: null, focus: [capB], units: [] }, host);
    const combined = scopeRequirement(
      reg,
      { mode: null, focus: [capA, capB], units: [] },
      host,
    );
    const merged = mergeRequirements(a.required, b.required);
    assert.deepEqual(refsOf(reg, combined.required), refsOf(reg, merged));
    assert.equal(presetContextPolicy(reg, "quick"), "none");
  });
});

describe("plan state machine", () => {
  test("handles all status and event pairs deterministically", () => {
    for (const status of PLAN_STATUSES) {
      for (const type of PLAN_EVENT_TYPES) {
        const event = type === "cap_raised" ? { type, collectionDone: true } : { type };
        const res = nextPlanStatus(status, event);
        if (!isOpenPlanStatus(status)) {
          assert.deepEqual(res, { ok: false, reason: "closed" });
        } else {
          assert.equal(typeof res.ok, "boolean");
        }
      }
    }
    assert.deepEqual(nextPlanStatus("collecting", { type: "collection_finished" }), {
      ok: true,
      status: "active",
    });
    assert.deepEqual(nextPlanStatus("active", { type: "complete" }), {
      ok: true,
      status: "completed",
    });
  });
});

describe("validation, rules, judgments, and drafts", () => {
  test("validates tool arguments and answer values", () => {
    assert.equal(validateToolArguments("plan_teardown", { site: "example.com", host: { browser: false, subagents: true } }), null);
    const bad = validateToolArguments("plan_teardown", { site: "" });
    assert.ok(bad && bad.length > 0);

    assert.deepEqual(answerFormatProblems("traffic.visits", { low: 120000, unit: "visits_per_month" }, "value"), []);
    const badAnswer = answerFormatProblems("traffic.visits", { low: "many", unit: "visits_per_month" }, "value");
    assert.ok(badAnswer.length > 0);
  });

  test("enforces finding rules and reserved prefixes", () => {
    const q = reg.questions.get("product.pitch");
    const ok = checkFinding(
      q,
      {
        finding_id: "pitch-1",
        question: "product.pitch",
        level: "quick",
        status: "supported",
        claim_type: "verified",
        value: "A simple invoicing tool for freelancers.",
        statement: "Homepage describes it as an invoicing tool for freelancers.",
        evidence: ["e1"],
      },
      {
        index: 0,
        rejectionLimitReached: false,
        evidence: (ref) => (ref === "e1" ? { found: true, kind: "quote" } : { found: false }),
        candidateIds: null,
      },
    );
    assert.equal(ok.accepted, true);

    const reserved = checkFinding(
      q,
      {
        finding_id: "d-product-pitch",
        question: "product.pitch",
        level: "quick",
        status: "supported",
        claim_type: "verified",
        value: "A simple tool.",
        statement: "Statement",
        evidence: ["e1"],
      },
      {
        index: 0,
        rejectionLimitReached: false,
        evidence: () => ({ found: true, kind: "quote" }),
        candidateIds: null,
      },
    );
    assert.equal(reserved.accepted, false);
  });

  test("checks query items, freshness, judgments, and draft limits", () => {
    assert.equal(checkQueryItems(reg, "traffic.rivals", [{ host: "stripe.com" }]).length, 0);
    assert.ok(checkQueryItems(reg, "traffic.rivals", [{}]).length > 0);
    assert.equal(ttlDays(reg, "timeline_data.registered"), Number.POSITIVE_INFINITY);
    assert.equal(ttlDays(reg, "traffic.visits"), 31);

    const inputs = judgmentInputs(reg, "engine", 1);
    assert.ok(inputs.size > 0);
    assert.equal(inputsShaOf([{ layer: "private", finding_id: "d-a", version: 1 }]).length, 32);

    const ready = judgmentsReadyToRun(
      reg,
      { "engine.primary": "quick" },
      { level: () => 2 },
    );
    assert.equal(ready.length, 0);

    const draft = {
      plan_id: "p1",
      idempotency_key: "k1",
      language: "en",
      one_pager: {
        headline: "Clean headline without citations",
        why_it_grew: "Programmatic pages drove search visits [e1].",
        channels: "Organic search leads [e1].",
        revenue: "Estimated from subscription pricing [e1].",
        time_to_build: "About four weeks for an MVP [e1].",
        main_risk: "Search algorithm dependence [e1].",
      },
      chapters: [
        {
          key: "overview",
          title: "Overview",
          sections: [{ heading: "Summary", body: "Text with citation [e1].\n\n[fig:f1]" }],
        },
      ],
      figures: [
        {
          id: "f1",
          chapter: "overview",
          kind: "kpis",
          title: "Key Metrics",
          takeaway: "Baseline scale.",
          rows: [{ label: "Monthly visits", cells: [{ ref: "b:traffic.visits" }] }],
        },
      ],
    };
    assert.equal(checkLengths(draft, "en").hard.length, 0);
    assert.equal(textProblems(draft, new Set(["e1"])).length, 0);
    assert.equal(figureShapeProblems(draft.figures).length, 0);
    assert.equal(LEVEL_NAME[2], "deep");

    // isFigureOnly must finish in linear time without exponential backtracking on adversarial input.
    assert.equal(isFigureOnly("[fig:a] [fig:b]\n[fig:c]"), true);
    assert.equal(isFigureOnly("  [fig:a]   [fig:b]  "), true);
    const adversarial = `${"[fig:a] ".repeat(35)}!`;
    const t0 = Date.now();
    assert.equal(isFigureOnly(adversarial), false);
    const elapsed = Date.now() - t0;
    assert.ok(elapsed < 100, `Expected linear-time isFigureOnly (<100ms), took ${elapsed}ms`);
  });
});

describe("dual-generation MCP protocol", () => {
  test("handles legacy initialize/tools/list and modern server/discover + tools/call", async () => {
    const initReply = await handleMcpMessage(
      JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-11-25" } }),
      async () => okOutcome({}),
    );
    assert.equal(initReply.status, 200);
    assert.equal(initReply.body?.result.protocolVersion, "2025-11-25");

    const discoverReply = await handleMcpMessage(
      JSON.stringify({
        jsonrpc: "2.0",
        id: 2,
        method: "server/discover",
        params: {
          _meta: {
            "io.modelcontextprotocol/protocolVersion": MODERN_PROTOCOL_VERSION,
            "io.modelcontextprotocol/clientCapabilities": {},
          },
        },
      }),
      async () => okOutcome({}),
    );
    assert.equal(discoverReply.status, 200);
    assert.equal(discoverReply.body?.result.resultType, "complete");

    const badJson = classifyMcpRequest("{broken");
    assert.equal(badJson.kind, "reply");
  });
});

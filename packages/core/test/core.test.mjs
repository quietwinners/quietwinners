import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";

import * as browserEntry from "../dist/browser.js";
import {
  answerFormatProblems,
  buildProjectContextPacket,
  canonicalMuteScopeJson,
  canonicalOperatorTargetKey,
  capRangeUnits,
  CLOUD_ONLY_TOOL_NAMES,
  checkAnalyzableHost,
  checkFinding,
  checkLengths,
  checkQueryItems,
  classifyMcpRequest,
  CLOSURE_SNAPSHOTS,
  closeRequirement,
  CONTEXT_PACKET_TOKEN_BUDGET,
  coverageOf,
  decodeWatchCursor,
  defaultCapUnits,
  defaultProvidersConfig,
  createToolDispatcher,
  defaultRegistry,
  doesMuteRuleMatch,
  draftSha256,
  encodeWatchCursor,
  estimateWatchMonthlyUnits,
  figureShapeProblems,
  filterVisibleWatchUpdates,
  handleMcpMessage,
  hostEffortMinutes,
  hostEffortTokens,
  inputsShaOf,
  isFigureOnly,
  isLocalProjectId,
  isOpenPlanStatus,
  isWatchFrequencyAllowed,
  isWatchUpdateMuted,
  isWatchUpdateVisible,
  judgmentInputs,
  judgmentsReadyToRun,
  lengthLimits,
  KNOWN_WATCH_DIFF_TYPES,
  LEVEL_NAME,
  MCP_CONTRACT,
  MCP_ERROR_CODES,
  MCP_TOOL_NAMES,
  mergeRequirements,
  missingKeyReason,
  mcpHintEntry,
  mcpToolTerms,
  MODERN_PROTOCOL_VERSION,
  monthlyRunsForFrequency,
  nextStep,
  muteRuleHash,
  nextPlanStatus,
  normalizeHost,
  normalizeScope,
  OFFICIAL_BYOK_PROVIDERS,
  okOutcome,
  PLAN_EVENT_TYPES,
  PLAN_STATUSES,
  planAssignments,
  planDelta,
  presetContextPolicy,
  presetRequirement,
  proposedCapUnits,
  PROVIDER_TIERS,
  quotePlan,
  redactProvidersConfig,
  refsOf,
  registrableDomain,
  resolveProviderCandidates,
  routeProviderFetch,
  scopeRequirement,
  SELF_HOSTED_TOOL_NAMES,
  selfHostedHintMessage,
  textProblems,
  trimContextPackToBudget,
  ttlDays,
  validateForceRefreshQuestions,
  validateProvidersConfig,
  validateToolArguments,
  validateToolResult,
  viewRequirement,
  WATCH_MONTHLY_RUNS,
  zeroPriceList,
} from "../dist/index.js";

const HERE = dirname(fileURLToPath(import.meta.url));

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

  test("defaultRegistry loads all 103 questions, blocks, watch metadata, and 31 tools", () => {
    assert.equal(reg.questions.size, 103);
    assert.ok(reg.raw.blocks && Object.keys(reg.raw.blocks).length > 0);
    assert.equal(MCP_CONTRACT.interfaceVersion, "3.8.0");
    assert.equal(MCP_CONTRACT.tools.length, 31);
    assert.equal(MCP_TOOL_NAMES.length, 31);
    assert.equal(MCP_ERROR_CODES.length, 62);
    assert.equal(reg.questions.get("traffic.visits")?.watchMaxFrequency, "monthly");
    assert.equal(reg.questions.get("pricing.plans")?.watchDetect, "host_ai_only");
    assert.equal(reg.questions.get("pricing.plans")?.watchPricingBasis, "not_watchable");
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
  test("no mode or shortcut plans backlinks or exact rankings", () => {
    const scopes = [
      ...Object.entries(reg.raw.presets).filter(([, p]) => p.status !== "planned").map(([mode]) => ({ mode })),
      ...Object.keys(reg.raw.capabilities).map((id) => ({ focus: [id] })),
    ];
    assert.ok(scopes.length > 8);
    for (const input of scopes) {
      const scope = normalizeScope(reg, input);
      assert.equal(scope.ok, true);
      for (const browser of [true, false]) {
        const req = scopeRequirement(reg, scope.scope, { browser, subagents: true });
        for (const id of ["search.backlinks", "search.rankings"]) {
          assert.equal(req.required.has(id) || req.background.has(id), false, `${JSON.stringify(input)} plans ${id}`);
        }
      }
    }
    // The overview stays, so the search question still has its inputs.
    const growth = normalizeScope(reg, { focus: ["how-it-grew"] });
    const req = scopeRequirement(reg, growth.scope, { browser: true, subagents: true });
    assert.ok(req.required.has("acquisition.search_read"));
    assert.ok(req.required.has("search.overview"));
    assert.ok(req.required.has("traffic.channels"));
  });

  test("quick cannot combine with focus; focus-only excludes one-pager questions", () => {
    const badQuick = normalizeScope(reg, { mode: "quick", focus: ["who-built-it"] });
    assert.equal(badQuick.ok, false);
    const goodDefault = normalizeScope(reg, {});
    assert.equal(goodDefault.ok, true);
    if (goodDefault.ok) assert.equal(goodDefault.scope.mode, "full");
    const focusOnly = normalizeScope(reg, { focus: ["how-much-it-makes"] });
    assert.equal(focusOnly.ok, true);
    if (focusOnly.ok) {
      assert.equal(focusOnly.scope.mode, null);
      const req = scopeRequirement(reg, focusOnly.scope, { browser: false, subagents: true });
      assert.equal(req.required.size, 10);
      assert.ok(req.required.has("revenue.estimate"));
      assert.ok(req.required.has("revenue.fact"));
      assert.ok(req.required.has("pricing.plans"));
      assert.ok(req.required.has("revenue_claims.lines"));
      assert.ok(req.required.has("revenue_claims.points"));
      assert.ok(req.required.has("traffic.visits"));
      assert.equal(req.required.has("engine.primary"), false);
      assert.equal(req.required.has("build.scope"), false);
      assert.equal(req.required.has("deps.upstream"), false);
      assert.equal(req.required.has("product.core"), false);
    }
  });

  test("delta reuses fresh findings and keeps root admission questions in delta", () => {
    const now = new Date("2026-12-09T00:00:00Z");
    const scoped = scopeRequirement(
      reg,
      { mode: "quick", focus: [] },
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

    const quickMin = hostEffortMinutes({ agentQuestions: 12, researchGroups: 0, mode: "quick", handsOnIncluded: false });
    const dirMin = hostEffortMinutes({ agentQuestions: 36, researchGroups: 2, mode: "find-a-direction", handsOnIncluded: false });
    const fullParallel = hostEffortMinutes({ agentQuestions: 70, researchGroups: 4, mode: "full", handsOnIncluded: true });
    const fullSeq = hostEffortMinutes({ agentQuestions: 68, researchGroups: 0, mode: "full", handsOnIncluded: false });
    assert.ok(quickMin.low >= 5 && quickMin.high >= quickMin.low);
    assert.ok(dirMin.low >= 15 && dirMin.high >= 30);
    assert.ok(fullParallel.low >= 25 && fullParallel.high >= 45);
    assert.ok(fullSeq.low > fullParallel.low && fullSeq.high > fullParallel.high);
  });

  test("split vs combined focus produces identical closed requirement set", () => {
    const caps = Object.keys(reg.raw.capabilities);
    assert.ok(caps.length >= 2);
    const [capA, capB] = caps;
    const host = { browser: false, subagents: true };
    const a = scopeRequirement(reg, { mode: null, focus: [capA] }, host);
    const b = scopeRequirement(reg, { mode: null, focus: [capB] }, host);
    const combined = scopeRequirement(
      reg,
      { mode: null, focus: [capA, capB] },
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

  test("converts the length limits to the report language", () => {
    const limitsOf = (language) => {
      const { unit, onePager, subtitle, heading, chapters } = lengthLimits(language);
      return [unit, onePager, subtitle, heading, chapters.overview, chapters.demand, chapters.build];
    };
    assert.deepEqual(limitsOf("en"), ["words", 200, 90, 60, 900, 975, 2400]);
    assert.deepEqual(limitsOf("zh-Hans"), ["chars", 440, 14, 14, 1980, 2150, 5280]);
    assert.deepEqual(limitsOf("ja"), ["chars", 570, 45, 30, 2570, 2780, 6840]);
    assert.deepEqual(limitsOf("ko-KR"), ["words", 150, 52, 35, 660, 710, 1750]);
    assert.deepEqual(limitsOf("es-MX"), ["words", 230, 90, 60, 1040, 1130, 2780]);
    assert.deepEqual(limitsOf("pt-BR"), ["words", 230, 90, 60, 1040, 1120, 2760]);
    for (const other of ["fr", "de", "zho"]) assert.deepEqual(limitsOf(other), limitsOf("en"), other);

    // Japanese has no spaces between words: counted in words, a draft of any length fit the limits.
    const kana = (n) => "\u3042".repeat(n);
    const japanese = (onePager, heading) =>
      checkLengths(
        {
          one_pager: { headline: kana(onePager), why_it_grew: "", channels: "", revenue: "", time_to_build: "", main_risk: "" },
          chapters: [{ key: "overview", title: "T", subtitle: kana(45), sections: [{ heading: kana(heading), body: kana(2571) }] }],
        },
        "ja",
      );
    const fits = japanese(570, 30);
    assert.deepEqual(fits.hard, []);
    assert.deepEqual(fits.soft.map((p) => p.path), ["chapters[0]"]);
    const over = japanese(571, 31);
    assert.deepEqual(over.hard.map((p) => p.path), ["one_pager", "chapters[0].sections[0].heading"]);
    assert.match(over.hard[0].problem, /571 characters; the limit is 570/);

    // Korean bodies count words, its headings characters.
    const korean = checkLengths(
      { chapters: [{ key: "overview", title: "T", sections: [{ heading: "\uac00".repeat(36), body: "\uac00\ub098 ".repeat(660) }] }] },
      "ko",
    );
    assert.deepEqual(korean.lengths.map((l) => [l.count, l.unit]), [[660, "words"], [36, "chars"]]);
    assert.deepEqual(korean.hard.map((p) => p.path), ["chapters[0].sections[0].heading"]);
    assert.deepEqual(korean.soft, []);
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

describe("contract 1.3.0 playbooks and project memory validation", () => {
  test("validates search_playbooks, get_playbook, get_my_projects, and save_my_project arguments", () => {
    assert.equal(
      validateToolArguments("search_playbooks", {
        query: "programmatic SEO for solo SaaS",
        context_override: {
          stage: "launched",
          budget_tier: "bootstrapped",
          exclusions: { channels: ["paid ads"] },
        },
        limit: 8,
      }),
      null,
    );
    assert.ok(validateToolArguments("search_playbooks", { unknown_field: true }));

    assert.equal(validateToolArguments("get_playbook", { playbook_id: "pb-seo-tools" }), null);
    assert.equal(
      validateToolArguments("get_playbook", { playbook_ids: ["pb-seo-tools", "pb-free-tools"] }),
      null,
    );
    assert.ok(validateToolArguments("get_playbook", { playbook_ids: [] }));

    assert.equal(
      validateToolArguments("get_my_projects", { include_matrix: true, logs_limit: 10 }),
      null,
    );
    assert.equal(
      validateToolArguments("save_my_project", {
        name: "Acme Analytics",
        my_domain: "acme.example",
        pitch: "Lightweight web analytics for small teams.",
        dispositions: [{ site: "rival.example", status: "core_rival" }],
        append_logs: [
          {
            log_type: "playbook_status",
            playbook_id: "pb-seo-tools",
            playbook_status: "testing",
            note: "Shipped five free calculator pages.",
          },
        ],
      }),
      null,
    );
    for (const removed of [
      { stage: "launched" },
      { markets: ["US"] },
      { languages: ["en"] },
      { budget_tier: "bootstrapped" },
      { channels: ["seo"] },
      { exclusions: { channels: ["paid ads"] } },
    ]) {
      assert.ok(
        validateToolArguments("save_my_project", { name: "Acme Analytics", ...removed }),
        `removed field ${Object.keys(removed)[0]} should fail validation`,
      );
    }
    assert.ok(
      validateToolArguments("save_my_project", {
        project_id: "proj_1",
        dispositions: [{ site: "rival.example", status: "invalid_status" }],
      }),
    );
  });

  test("assembles project context packet within the ~800-token budget with freshness metadata", () => {
    const project = {
      id: "proj_budget_test",
      name: "MetricBox",
      myDomain: "metricbox.example",
      pitch: "Lightweight web analytics for indie makers.",
      matrixColumns: ["traffic.visits", "pricing.plans"],
      status: "active",
      baseVersion: 3,
      createdAt: "2026-12-01T00:00:00.000Z",
      updatedAt: "2026-12-10T12:00:00.000Z",
      updatedVia: "local_mcp",
    };
    const dispositions = Array.from({ length: 20 }, (_, i) => ({
      projectId: project.id,
      host: `rival-${i}.example`,
      status: i % 2 === 0 ? "core_rival" : "dismissed",
      reason: `Reason detail ${i} explaining why this site was classified this way.`,
      updatedAt: "2026-12-10T12:00:00.000Z",
    }));
    const logs = Array.from({ length: 30 }, (_, i) => ({
      id: `log_${i}`,
      projectId: project.id,
      logType: i === 0 ? "playbook_status" : "decision_note",
      playbookId: i === 0 ? "pb-free-tools" : null,
      playbookStatus: i === 0 ? "working" : null,
      host: "rival-0.example",
      note: `Detailed decision log entry number ${i} recording pricing and positioning changes across experiments.`,
      source: "ai_via_mcp",
      createdAt: `2026-12-10T10:${String(i).padStart(2, "0")}:00.000Z`,
    }));

    const packet = buildProjectContextPacket(project, dispositions, logs);
    assert.ok(packet.approx_tokens <= CONTEXT_PACKET_TOKEN_BUDGET);
    assert.equal(packet.updated_at, "2026-12-10T12:00:00.000Z");
    assert.equal(packet.updated_via, "local_mcp");
    assert.ok(packet.text.includes("MetricBox"));
    assert.ok(packet.text.includes("2026-12-10T12:00:00.000Z"));
    assert.ok(packet.text.includes("local_mcp"));
    assert.ok(packet.text.includes("Lightweight web analytics for indie makers."));
    assert.ok(packet.text.includes("pb-free-tools [working]"));
  });
});

describe("contract 1.4.0 planner hooks, watch helpers, contextPack, providers, and browser subpath", () => {
  test("planDelta honors forceRefreshQuestions and quotePlan delegates to injectable PricingStrategy", () => {
    const now = new Date("2026-12-11T00:00:00Z");
    const scoped = scopeRequirement(
      reg,
      { mode: "quick", focus: [] },
      { browser: false, subagents: false },
    );
    const findings = [
      { question: "traffic.visits", param: null, level: "quick", status: "supported", asOf: "2026-12-10" },
      { question: "traffic.channels", param: null, level: "quick", status: "supported", asOf: "2026-12-10" },
    ];
    const cov = coverageOf(reg, findings, now);
    const delta = planDelta(reg, scoped, (q) => cov.level(q), {
      forceRefreshQuestions: ["traffic.visits"],
    });
    assert.ok(delta.required.has("traffic.visits"), "forced question must not be reused");
    assert.ok(!delta.reused.includes("traffic.visits"));
    assert.ok(delta.reused.includes("traffic.channels"), "non-forced fresh question stays reused");

    const freeErrs = validateForceRefreshQuestions(reg, ["admission.alive"], { allowFree: false });
    assert.equal(freeErrs.length, 1);

    const prices = zeroPriceList(reg);
    const quote = quotePlan(reg, scoped, delta, prices, {
      quoteAutoUnits: (_r, _p, q) => (q === "traffic.visits" ? 12 : 0),
      adjustAutoQuotes: (_r, _p, auto) => {
        for (const a of auto) {
          if (a.question === "traffic.visits") a.units += 3;
        }
      },
    });
    const visitsQuote = quote.auto.find((a) => a.question === "traffic.visits");
    assert.equal(visitsQuote?.units, 15);
    assert.equal(quote.autoUnits, 15);
  });

  test("watch cursor, fixed schedule runs, callback cost estimate, and dual-layer summary mute matcher", () => {
    assert.deepEqual(WATCH_MONTHLY_RUNS, { weekly: 4, biweekly: 2, monthly: 1, event_driven: 0 });
    assert.equal(monthlyRunsForFrequency("weekly"), 4);
    assert.equal(monthlyRunsForFrequency("event_driven"), 0);
    assert.equal(isWatchFrequencyAllowed("weekly", "monthly"), false);
    assert.equal(isWatchFrequencyAllowed("biweekly", "weekly"), true);
    assert.equal(isWatchFrequencyAllowed("monthly", null), false);
    assert.equal(isWatchFrequencyAllowed("event_driven", "event_driven"), true);
    assert.equal(isWatchFrequencyAllowed("event_driven", "monthly"), false);
    assert.equal(isWatchFrequencyAllowed("monthly", "event_driven"), false);
    assert.equal(canonicalOperatorTargetKey("https://www.Example.COM/pricing"), "seed:example.com");
    assert.equal(canonicalOperatorTargetKey("seed:Example.COM"), "seed:example.com");
    assert.equal(canonicalOperatorTargetKey("localhost"), null);
    assert.equal(isLocalProjectId("proj_abc"), true);
    assert.equal(isLocalProjectId("01950000-0000-7000-8000-000000000001"), false);
    assert.ok(KNOWN_WATCH_DIFF_TYPES.includes("pricing_changed"));
    assert.ok(KNOWN_WATCH_DIFF_TYPES.includes("pricing_variants_detected"));
    assert.ok(KNOWN_WATCH_DIFF_TYPES.includes("operator_new_site_discovered"));
    assert.ok(KNOWN_WATCH_DIFF_TYPES.includes("operator_site_traffic_event"));
    assert.ok(KNOWN_WATCH_DIFF_TYPES.includes("operator_site_status_changed"));

    const token = encodeWatchCursor({
      lastId: "01950000-0000-7000-8000-000000000099",
      createdAt: "2026-12-11T00:00:00Z",
      source: "site_diffs",
    });
    assert.deepEqual(decodeWatchCursor(token), {
      lastId: "01950000-0000-7000-8000-000000000099",
      createdAt: "2026-12-11T00:00:00Z",
      source: "site_diffs",
    });
    assert.equal(decodeWatchCursor("!!!not-base64!!!"), null);
    assert.equal(decodeWatchCursor(""), null);

    // Callback-based monthly unit estimate
    const estimate = estimateWatchMonthlyUnits(
      [
        { itemKind: "page_check", question: "pricing", frequency: "weekly" },
        { itemKind: "question", question: "ads.libraries", frequency: "biweekly" },
        { itemKind: "question", question: "traffic.rivals", frequency: "monthly", itemCount: 3 },
        { itemKind: "question", question: "traffic.visits", frequency: "monthly", alreadyShared: true },
      ],
      (item) => {
        if (item.itemKind === "page_check") return { units: 10, basis: "per_month" };
        if (item.question === "ads.libraries") return 25;
        if (item.question === "traffic.rivals") return 10;
        return 24;
      },
    );
    assert.equal(estimate.items[0]?.monthlyUnits, 10);
    assert.equal(estimate.items[1]?.monthlyUnits, 50); // 25 * 2
    assert.equal(estimate.items[2]?.monthlyUnits, 30); // 10 * 1 * 3
    assert.equal(estimate.items[3]?.monthlyUnits, 0); // alreadyShared
    assert.equal(estimate.totalMonthlyUnits, 90);

    // Dual-layer + All-Projects summary mute matcher
    const itemBothProjects = {
      host: "rival.example",
      diffType: "pricing_changed",
      question: "pricing",
      impactScore: 40,
      projectIds: ["p1", "p2"],
      accountLevel: false,
    };
    const muteP1 = {
      scope: "project",
      projectId: "p1",
      match: { host: "RIVAL.EXAMPLE", diffType: "pricing_changed" },
    };
    const muteP2 = {
      scope: "project",
      projectId: "p2",
      match: { minImpactScore: 50 },
    };
    const muteAccount = {
      scope: "account",
      projectId: null,
      match: { diffType: "pricing_changed" },
    };

    // Empty match never matches
    assert.equal(doesMuteRuleMatch({}, itemBothProjects), false);

    // Single-project view: p1 muted, p2 visible when only muteP1 active
    assert.equal(isWatchUpdateMuted(itemBothProjects, [muteP1], { projectId: "p1" }), true);
    assert.equal(isWatchUpdateVisible(itemBothProjects, [muteP1], { projectId: "p2" }), true);

    // Summary view: visible when p1 mutes it but p2 does not
    assert.equal(isWatchUpdateVisible(itemBothProjects, [muteP1]), true);

    // Summary view: hidden when EVERY linked project mutes it and accountLevel is false
    assert.equal(isWatchUpdateMuted(itemBothProjects, [muteP1, muteP2]), true);
    assert.equal(filterVisibleWatchUpdates([itemBothProjects], [muteP1, muteP2]).length, 0);

    // Summary view: visible when accountLevel (account_pinned) is true even if all projects mute it
    const itemAccountPinned = { ...itemBothProjects, accountLevel: true };
    assert.equal(isWatchUpdateVisible(itemAccountPinned, [muteP1, muteP2]), true);

    // Summary view: hidden when accountLevel is false and projectIds is empty (no active destination)
    assert.equal(
      isWatchUpdateMuted({ ...itemBothProjects, accountLevel: false, projectIds: [] }, []),
      true,
    );
    assert.equal(
      isWatchUpdateVisible({ ...itemBothProjects, accountLevel: false, projectIds: [] }, []),
      false,
    );
    assert.equal(
      isWatchUpdateVisible({ ...itemBothProjects, accountLevel: true, projectIds: [] }, []),
      true,
    );

    // Account mute vetoes EVERYTHING (single-project, summary, and account_pinned!),
    // including when projectId is omitted/undefined.
    assert.equal(isWatchUpdateMuted(itemBothProjects, [muteAccount], { projectId: "p2" }), true);
    assert.equal(isWatchUpdateMuted(itemAccountPinned, [muteAccount]), true);
    const muteAccountNoProjectId = { scope: "account", match: { host: "rival.example" } };
    assert.equal(isWatchUpdateMuted(itemBothProjects, [muteAccountNoProjectId], { projectId: "p2" }), true);
    assert.equal(isWatchUpdateMuted(itemAccountPinned, [muteAccountNoProjectId]), true);

    // Host normalization and non-finite impactScore handling in mute matcher
    assert.equal(
      doesMuteRuleMatch(
        { host: "https://www.Rival.Example/pricing" },
        { ...itemBothProjects, host: "rival.example" },
      ),
      true,
    );
    assert.equal(
      doesMuteRuleMatch({ minImpactScore: 50 }, { ...itemBothProjects, impactScore: Number.NaN }),
      false,
    );
    assert.equal(
      doesMuteRuleMatch(
        { minImpactScore: 50 },
        { ...itemBothProjects, impactScore: Number.NEGATIVE_INFINITY },
      ),
      false,
    );

    // Deterministic mute rule canonical JSON & UTF-8 FNV-1a hash
    assert.equal(
      canonicalMuteScopeJson({ host: "https://www.Example.COM/path", diffType: "site_down" }),
      '{"diff_type":"site_down","host":"example.com"}',
    );
    assert.equal(
      muteRuleHash({ host: "https://www.Example.COM/", diffType: "site_down" }),
      muteRuleHash({ diffType: "site_down", host: "example.com" }),
    );
    assert.match(muteRuleHash({ diffType: "pricing_changed", host: "caf\u00e9.example" }), /^[0-9a-f]{16}$/);
  });

  test("contextPack prefers authoritative playbookStates and trims to budget", () => {
    const project = {
      id: "p_ctx",
      name: "FocusApp",
      myDomain: "focusapp.example",
      pitch: "Distraction blocker for writers.",
      matrixColumns: [],
      status: "active",
      baseVersion: 2,
      createdAt: "2026-12-01T00:00:00.000Z",
      updatedAt: "2026-12-11T00:00:00.000Z",
      updatedVia: "web",
    };
    const packet = buildProjectContextPacket(project, [], [], {
      maxTokens: 200,
      playbookStates: [
        { playbookId: "pb-programmatic-tools", status: "working", note: "Driving steady signups." },
      ],
    });
    assert.ok(packet.approx_tokens <= 200);
    assert.ok(packet.text.includes("pb-programmatic-tools [working]"));
    const trimmed = trimContextPackToBudget("word ".repeat(600), 100);
    assert.ok(trimmed.endsWith("..."));
  });

  test("providers routing tries free sources, then third-party keys, then Quiet Winners data, and never falls through on error", async () => {
    assert.deepEqual(PROVIDER_TIERS, ["free", "byok", "custom"]);
    assert.equal(OFFICIAL_BYOK_PROVIDERS[OFFICIAL_BYOK_PROVIDERS.length - 1], "quietwinners");
    assert.equal("cloud" in defaultProvidersConfig(), false);

    const validCfg = {
      ...defaultProvidersConfig(),
      byok: {
        firecrawl: { enabled: true, apiKey: "fc-secret-value" },
        quietwinners: { enabled: true, apiKey: "data-key-secret-value" },
      },
      questionOverrides: { "search.overview": "ahrefs" },
    };
    assert.deepEqual(validateProvidersConfig(validCfg), []);
    assert.ok(validateProvidersConfig({ version: 2 }).length > 0);
    assert.ok(validateProvidersConfig({ version: 1, byok: { unknown_vendor: { enabled: true } } }).length > 0);
    assert.ok(validateProvidersConfig({ version: 1, cloud: { enabled: true } }).length > 0);
    assert.ok(validateProvidersConfig({ version: 1, tierOrder: ["free", "cloud"] }).length > 0);

    const redacted = redactProvidersConfig(validCfg);
    assert.equal(redacted.byok.firecrawl?.configured, true);
    assert.equal(redacted.byok.quietwinners?.configured, true);
    assert.equal(JSON.stringify(redacted).includes("fc-secret-value"), false);
    assert.equal(JSON.stringify(redacted).includes("data-key-secret-value"), false);

    let qwCalled = false;
    const freeUnconfigured = {
      id: "free_public",
      tier: "free",
      displayName: "Free Public",
      supportsQuestion: () => true,
      isConfigured: () => false,
      fetch: async () => ({ status: "unconfigured", providerId: "free_public", tier: "free", reason: "off" }),
    };
    const similarwebFailing = {
      id: "similarweb",
      tier: "byok",
      displayName: "Similarweb",
      supportsQuestion: () => true,
      isConfigured: () => true,
      fetch: async () => ({
        status: "error",
        providerId: "similarweb",
        tier: "byok",
        code: "AUTH_INVALID",
        retryable: false,
        message: "Key rejected.",
      }),
    };
    const qwData = {
      id: "quietwinners",
      tier: "byok",
      displayName: "Quiet Winners data",
      supportsQuestion: () => true,
      isConfigured: () => true,
      fetch: async () => {
        qwCalled = true;
        return { status: "done", providerId: "quietwinners", tier: "byok", results: [] };
      },
    };

    // Inside the keyed tier, registration order decides: third-party keys are registered first.
    const ordered = resolveProviderCandidates(
      "traffic.visits",
      [freeUnconfigured, similarwebFailing, qwData],
      {},
    );
    assert.deepEqual(
      ordered.map((p) => p.id),
      ["free_public", "similarweb", "quietwinners"],
    );

    // A configured third-party key that fails MUST NOT fall through to spend Quiet Winners credits
    const routed = await routeProviderFetch(
      { host: "example.com", questions: ["traffic.visits"] },
      [freeUnconfigured, similarwebFailing, qwData],
    );
    assert.equal(routed.status, "error");
    assert.equal(routed.providerId, "similarweb");
    assert.equal(qwCalled, false, "must never silently fall through to another provider on error");

    // Per-question override restricts candidates strictly to the named provider
    assert.deepEqual(
      resolveProviderCandidates("traffic.visits", [freeUnconfigured, similarwebFailing, qwData], {
        questionOverrides: { "traffic.visits": "quietwinners" },
      }).map((p) => p.id),
      ["quietwinners"],
    );
    assert.deepEqual(
      resolveProviderCandidates("traffic.visits", [freeUnconfigured, similarwebFailing, qwData], {
        questionOverrides: { "traffic.visits": "similar_web_typo" },
      }),
      [],
    );
    const overriddenToQw = await routeProviderFetch(
      { host: "example.com", questions: ["traffic.visits"] },
      [freeUnconfigured, similarwebFailing, qwData],
      { questionOverrides: { "traffic.visits": "quietwinners" } },
    );
    assert.equal(overriddenToQw.status, "done");
    assert.equal(overriddenToQw.providerId, "quietwinners");

    // With no key at all, the answer names every provider that could answer the question
    const unconfiguredSimilarweb = { ...similarwebFailing, isConfigured: () => false };
    const unconfiguredQw = { ...qwData, isConfigured: () => false };
    const noKeys = await routeProviderFetch(
      { host: "example.com", questions: ["traffic.visits"] },
      [unconfiguredSimilarweb, unconfiguredQw],
    );
    assert.equal(noKeys.status, "unconfigured");
    assert.equal(noKeys.providerId, "similarweb");
    assert.match(noKeys.reason, /Add a key for Similarweb or Quiet Winners data/);
    assert.equal(
      missingKeyReason(["search.overview"], [
        { displayName: "Ahrefs" },
        { displayName: "Semrush" },
        { displayName: "Quiet Winners data" },
      ]),
      "No key is configured for search.overview. Add a key for Ahrefs, Semrush or Quiet Winners data in `~/.quietwinners/providers.json` or on the Settings page of `quietwinners serve`; it applies to the next call.",
    );
    // Providers that name their key variable are listed, so the user knows where the key goes
    assert.equal(
      missingKeyReason(["traffic.visits"], [
        { displayName: "Similarweb", keyEnvVar: "SIMILARWEB_API_KEY" },
        { displayName: "Quiet Winners data", keyEnvVar: "QUIETWINNERS_API_KEY" },
      ]),
      "No key is configured for traffic.visits. Add a key for Similarweb or Quiet Winners data in `~/.quietwinners/providers.json` or on the Settings page of `quietwinners serve`, which apply to the next call, or as an environment variable of this server (`SIMILARWEB_API_KEY` or `QUIETWINNERS_API_KEY`), which applies once the server restarts.",
    );
    // The file named is the one the server reads, wherever its data folder is.
    assert.match(
      missingKeyReason(["traffic.visits"], [{ displayName: "Similarweb", keyEnvVar: "SIMILARWEB_API_KEY" }], {
        keysFile: "/srv/qw/providers.json",
        settingsPage: "the Settings page of the local viewer (start it with `qw serve`)",
      }),
      /in `\/srv\/qw\/providers\.json` or on the Settings page of the local viewer \(start it with `qw serve`\), which apply/,
    );
    const overrideMissing = await routeProviderFetch(
      { host: "example.com", questions: ["traffic.visits"] },
      [unconfiguredSimilarweb, unconfiguredQw],
      { questionOverrides: { "traffic.visits": "similarweb" } },
      { keysFile: "/srv/qw/providers.json" },
    );
    assert.equal(overrideMissing.status, "unconfigured");
    assert.match(overrideMissing.reason, /remove the override in \/srv\/qw\/providers\.json\./);

    // Multi-question batch skips providers with partial support and routes to a provider supporting all questions
    let freeBatchCalled = false;
    const freePartial = {
      id: "free_public",
      tier: "free",
      displayName: "Free Public",
      supportsQuestion: (q) => q === "admission.alive",
      isConfigured: () => true,
      fetch: async () => {
        freeBatchCalled = true;
        return { status: "done", providerId: "free_public", tier: "free", results: [] };
      },
    };
    const qwAll = {
      id: "quietwinners",
      tier: "byok",
      displayName: "Quiet Winners data",
      supportsQuestion: () => true,
      isConfigured: () => true,
      fetch: async (req) => ({
        status: "done",
        providerId: "quietwinners",
        tier: "byok",
        results: req.questions.map((question) => ({ question, ok: true })),
      }),
    };
    const ahrefsSearch = {
      id: "ahrefs",
      tier: "byok",
      displayName: "Ahrefs",
      supportsQuestion: (q) => q.startsWith("search."),
      isConfigured: () => true,
      fetch: async (req) => ({
        status: "done",
        providerId: "ahrefs",
        tier: "byok",
        results: req.questions.map((question) => ({ question, ok: true })),
      }),
    };

    const batchOutcome = await routeProviderFetch(
      { host: "example.com", questions: ["admission.alive", "traffic.visits"] },
      [freePartial, ahrefsSearch, qwAll],
    );
    assert.equal(batchOutcome.status, "done");
    assert.equal(batchOutcome.providerId, "quietwinners");
    assert.equal(freeBatchCalled, false);

    // A third-party key that supports every question answers before Quiet Winners data
    const searchBatch = await routeProviderFetch(
      { host: "example.com", questions: ["search.overview", "search.backlinks"] },
      [freePartial, ahrefsSearch, qwAll],
    );
    assert.equal(searchBatch.status, "done");
    assert.equal(searchBatch.providerId, "ahrefs");

    // Non-index-0 questionOverrides mismatch returns INVALID_ARGUMENTS instead of silently ignoring index >= 1
    const mixedOverrideOutcome = await routeProviderFetch(
      { host: "example.com", questions: ["admission.alive", "traffic.visits"] },
      [freePartial, ahrefsSearch, qwAll],
      { questionOverrides: { "traffic.visits": "ahrefs" } },
    );
    assert.equal(mixedOverrideOutcome.status, "error");
    assert.equal(mixedOverrideOutcome.code, "INVALID_ARGUMENTS");
    assert.match(mixedOverrideOutcome.message, /resolveProviderCandidates/);

    // Conflicting overrides across questions in a batch also return INVALID_ARGUMENTS
    const conflictOverrideOutcome = await routeProviderFetch(
      { host: "example.com", questions: ["search.overview", "search.backlinks"] },
      [ahrefsSearch, qwAll],
      { questionOverrides: { "search.overview": "ahrefs", "search.backlinks": "semrush" } },
    );
    assert.equal(conflictOverrideOutcome.status, "error");
    assert.equal(conflictOverrideOutcome.code, "INVALID_ARGUMENTS");

    // Identical override across all questions in a batch applies when the provider supports every question
    const sharedOverrideOutcome = await routeProviderFetch(
      { host: "example.com", questions: ["search.overview", "search.backlinks"] },
      [ahrefsSearch, qwAll],
      { questionOverrides: { "search.overview": "ahrefs", "search.backlinks": "ahrefs" } },
    );
    assert.equal(sharedOverrideOutcome.status, "done");
    assert.equal(sharedOverrideOutcome.providerId, "ahrefs");

    // Explicit override NEVER silently falls back to Quiet Winners data when unsupported, typo'd, or unconfigured
    let qwCallsOnOverrideError = 0;
    const qwTracked = {
      ...qwAll,
      fetch: async (req) => {
        qwCallsOnOverrideError += 1;
        return qwAll.fetch(req);
      },
    };
    const unconfiguredAhrefs = {
      ...ahrefsSearch,
      isConfigured: () => false,
    };

    // 1. Unsupported question override returns INVALID_ARGUMENTS with no Quiet Winners data call
    const unsupportedOverrideOutcome = await routeProviderFetch(
      { host: "example.com", questions: ["search.overview", "traffic.visits"] },
      [ahrefsSearch, qwTracked],
      { questionOverrides: { "search.overview": "ahrefs", "traffic.visits": "ahrefs" } },
    );
    assert.equal(unsupportedOverrideOutcome.status, "error");
    assert.equal(unsupportedOverrideOutcome.code, "INVALID_ARGUMENTS");
    assert.match(unsupportedOverrideOutcome.message, /traffic\.visits/);
    assert.equal(qwCallsOnOverrideError, 0);

    // 2. Typo / unknown provider ID override returns INVALID_ARGUMENTS with no Quiet Winners data call
    const typoOverrideOutcome = await routeProviderFetch(
      { host: "example.com", questions: ["traffic.visits"] },
      [ahrefsSearch, qwTracked],
      { questionOverrides: { "traffic.visits": "similar_web" } },
    );
    assert.equal(typoOverrideOutcome.status, "error");
    assert.equal(typoOverrideOutcome.code, "INVALID_ARGUMENTS");
    assert.match(typoOverrideOutcome.message, /similar_web/);
    assert.equal(qwCallsOnOverrideError, 0);

    // 3. Unconfigured (missing API key) override returns unconfigured with no Quiet Winners data call
    const unconfiguredOverrideOutcome = await routeProviderFetch(
      { host: "example.com", questions: ["search.overview"] },
      [unconfiguredAhrefs, qwTracked],
      { questionOverrides: { "search.overview": "ahrefs" } },
    );
    assert.equal(unconfiguredOverrideOutcome.status, "unconfigured");
    assert.equal(unconfiguredOverrideOutcome.providerId, "ahrefs");
    assert.equal(qwCallsOnOverrideError, 0);

    // 4. validateProvidersConfig with providers rejects unsupported and unknown questionOverrides
    assert.ok(
      validateProvidersConfig(
        { version: 1, questionOverrides: { "traffic.visits": "ahrefs" } },
        { providers: [ahrefsSearch, qwTracked] },
      ).length > 0,
    );
    assert.ok(
      validateProvidersConfig(
        { version: 1, questionOverrides: { "traffic.visits": "similar_web" } },
        { providers: [ahrefsSearch, qwTracked] },
      ).length > 0,
    );
    assert.deepEqual(
      validateProvidersConfig(
        { version: 1, questionOverrides: { "search.overview": "ahrefs" } },
        { providers: [ahrefsSearch, qwTracked] },
      ),
      [],
    );
  });

  test("validates 1.4.0 tool arguments and forward-extensible watch update results", () => {
    assert.equal(validateToolArguments("get_watch_updates", { limit: 20 }), null);
    assert.equal(
      validateToolArguments("get_watchlist", {
        preview_cost: {
          target_type: "site",
          site: "example.com",
          items: [{ item_kind: "page_check", question: "pricing", frequency: "weekly" }],
        },
      }),
      null,
    );
    assert.equal(
      validateToolArguments("update_watchlist", {
        action: "upsert",
        target_type: "site",
        site: "example.com",
        link_project_ids: ["01950000-0000-7000-8000-000000000001"],
        items: [{ item_kind: "page_check", question: "pricing", frequency: "weekly" }],
      }),
      null,
    );
    assert.ok(
      validateToolArguments("update_watchlist", {
        site: "example.com",
        target_type: "niche",
      }),
    );
    assert.equal(
      validateToolArguments("record_watch_feedback", {
        action: "mute",
        scope: "project",
        project_id: "01950000-0000-7000-8000-000000000001",
        scope_json: { host: "example.com", diff_type: "pricing_promo_detected" },
      }),
      null,
    );
    assert.equal(
      validateToolArguments("query_site_data", {
        host: "example.com",
        questions: ["traffic.visits", "search.overview"],
        max_credits: 10,
      }),
      null,
    );
    assert.equal(
      validateToolResult("get_watch_updates", {
        storage: "hosted",
        items: [
          {
            id: "01950000-0000-7000-8000-000000000010",
            diff_source: "site_diffs",
            diff_type: "future_custom_event",
            host: "example.com",
            project_ids: [],
            account_level: true,
            data_month: "2026-12",
            summary: "New forward-compatible event type.",
            created_at: "2026-12-11T00:00:00Z",
          },
        ],
        next_cursor: null,
        versions: { registry: "1.4.0", interface: "1.4.0" },
      }),
      null,
    );
  });

  test("@quietwinners/core/browser subpath has zero node:* imports and zero Buffer references", () => {
    assert.equal(typeof browserEntry.encodeWatchCursor, "function");
    assert.equal(typeof browserEntry.isWatchUpdateMuted, "function");
    assert.equal(typeof browserEntry.buildProjectContextPacket, "function");
    assert.equal(typeof browserEntry.validateProvidersConfig, "function");
    assert.equal(typeof browserEntry.quotePlan, "function");
    assert.equal(typeof browserEntry.readRegistry, "function");
    for (const name of [
      "parsePlaybookVersionLabel",
      "formatPlaybookVersionLabel",
      "nextPlaybookVersionLabel",
      "rollbackChangeType",
    ]) {
      assert.equal(typeof browserEntry[name], "function", name);
    }
    assert.equal("createToolDispatcher" in browserEntry, false);

    const distDir = resolve(HERE, "..", "dist");
    const visited = new Set();
    const queue = [join(distDir, "browser.js")];
    while (queue.length) {
      const file = queue.shift();
      if (visited.has(file)) continue;
      visited.add(file);
      const src = readFileSync(file, "utf8");
      assert.doesNotMatch(src, /from\s+["']node:/, `${file} must not import node:*`);
      assert.doesNotMatch(src, /import\s*\(\s*["']node:/, `${file} must not dynamically import node:*`);
      assert.doesNotMatch(src, /\bBuffer\./, `${file} must not reference Node Buffer`);
      for (const m of src.matchAll(/(?:import|export)\s+[^"']*from\s+["'](\.[^"']+)["']/g)) {
        const next = resolve(dirname(file), m[1]);
        if (next.endsWith(".js")) queue.push(next);
      }
    }
    assert.ok(visited.size >= 15, `expected to inspect >= 15 browser modules, got ${visited.size}`);
  });
});

function makeSampleActiveContent() {
  return {
    entry_kind: "tactic",
    knowledge_status: "active",
    evidence_level: "L3",
    tags: ["programmatic_seo", "seo"],
    conditions: {
      budget: "zero_budget",
      cadence: "one_off",
      team_size: "solo",
      time_to_results: "mid_term",
    },
    at_a_glance: {
      best_for: "B2B SaaS with known incumbent competitors",
      skip_if: "Zero competitor search demand",
    },
    why_it_works: [
      "Comparison pages capture switching intent directly from branded search queries.",
    ],
    why_it_works_quotes: [
      {
        ref: "R1",
        text: "Comparison pages capture high-intent visitors comparing alternatives.",
      },
    ],
    proof: [
      {
        subject: "Example Growth",
        outcome: "positive",
        metric: "4.2% vs 0.8% conversion",
        takeaway: "Comparison pages converted at 4.2% compared to 0.8% on blog posts.",
        quotes: [
          {
            ref: "R1",
            text: "Comparison pages converted at 4.2% compared to 0.8% for top-of-funnel blog posts.",
          },
        ],
      },
    ],
    how_to: {
      prerequisites: "List of top 5 competitors with verified pricing differences.",
      steps: [
        {
          title: "Build side-by-side matrix",
          detail: "Publish honest feature and pricing tables with verified pricing dates.",
          caution: "Aggressive competitor bashing triggers legal takedowns and erodes buyer trust.",
        },
      ],
    },
    sources: [
      {
        ref: "R1",
        title: "BOFU Comparison Page Case Study",
        author: "Alex Builder",
        publisher: "Example Growth",
        url: "https://example.com/blog/comparison-pages",
        evidence_level: "L3",
        origin: "first_party_internal",
        published_at: "2026-10-01",
        verified_at: "2026-12-12",
        note: "B2B SaaS dataset with existing DR 45 domain.",
      },
    ],
    conflicts: [],
    related: [],
    history: [
      {
        at: "2026-12-12",
        action: "NEW",
        summary: "Initial structured distillation from BOFU case study.",
      },
    ],
  };
}

describe("contract 1.7.0 structured private playbooks and update_watchlist notices", () => {
  test("validates 1.7.0 tool arguments, results, and browser-safe private playbook helpers", () => {
    assert.equal(
      validateToolArguments("get_my_playbooks", {
        mode: "list",
        query: "seo",
        tags: ["programmatic_seo"],
        custom_tags: ["b2b"],
        budget: "zero_budget",
        cadence: "one_off",
        include_archived: false,
        include_superseded: false,
        limit: 10,
      }),
      null,
    );
    assert.equal(
      validateToolArguments("get_my_playbooks", {
        mode: "audit",
      }),
      null,
    );
    assert.equal(
      validateToolArguments("get_my_playbooks", {
        private_playbook_id: "local_pb_free-tools",
        include_revisions: true,
        include_related: true,
        fields: ["why_it_works", "how_to"],
      }),
      null,
    );
    assert.ok(validateToolArguments("get_my_playbooks", { unknown: true }));

    assert.equal(
      validateToolArguments("save_my_playbook", {
        action: "create",
        title: "Comparison Pages",
        custom_tags: ["bofu"],
        summary: "Capture switching intent.",
        content: makeSampleActiveContent(),
        storage: "local",
      }),
      null,
    );
    assert.equal(
      validateToolArguments("update_my_playbook", {
        action: "rollback",
        private_playbook_id: "local_pb_comparison-pages",
        base_version: 3,
        rollback_to_version: 1,
      }),
      null,
    );
    assert.equal(
      validateToolArguments("update_my_playbook", {
        action: "fork",
        source_playbook_id: "pb_programmatic_seo",
        storage: "local",
      }),
      null,
    );
    assert.equal(
      validateToolArguments("save_my_playbook", {
        action: "note",
        playbook_id: "pb_programmatic_seo",
        my_notes: {
          step_notes: [{ step_id: "s1", note: "Try on our pricing calculator first." }],
        },
      }),
      null,
    );
    // Unknown body fields are rejected with standard additionalProperties errors.
    const unknownFieldCheck = validateToolArguments("save_my_playbook", {
      action: "create",
      title: "Unknown Field Test",
      content: {
        ...makeSampleActiveContent(),
        first_test: { experiment: "Old", kill_criteria: "Old" },
      },
    });
    assert.ok(
      Array.isArray(unknownFieldCheck) &&
        unknownFieldCheck.some((p) => p.code === "additionalProperties" && p.path === "content.first_test"),
    );
    assert.equal(
      validateToolArguments("save_my_playbook", {
        action: "create",
        title: "Zero-Friction Private Draft",
        content: {
          entry_kind: "tactic",
          knowledge_status: "draft",
          evidence_level: "L4",
          tags: [],
          notes: "Quick inbox idea without sources or tags yet.",
        },
        storage: "local",
      }),
      null,
    );
    assert.equal(
      validateToolArguments("search_playbooks", {
        mode: "list",
        query: "calculators",
        tag: "programmatic_seo",
        budget: "zero_budget",
        site_only: false,
        sort: "updated",
        page: 1,
        include_private: true,
        limit: 5,
      }),
      null,
    );

    assert.equal(
      validateToolResult("update_watchlist", {
        storage: "hosted",
        watch_id: "01950000-0000-7000-8000-000000000001",
        target_type: "site",
        site: "example.com",
        watch_status: "active",
        account_pinned: false,
        project_ids: [],
        watch_items: [],
        estimated_monthly_credits: 0,
        notices: [
          {
            code: "PARTIAL_ITEMS_STOPPED",
            message: "Only the unlinked monitoring items were stopped.",
          },
        ],
        versions: { registry: "2.8.0", interface: "2.8.0" },
      }),
      null,
    );

    assert.equal(
      validateToolResult("search_playbooks", {
        mode: "list",
        source: "local",
        catalog_size: 0,
        total: 0,
        page: 1,
        limit: 20,
        has_more: false,
        playbooks: [],
        private_playbooks: [
          {
            private_playbook_id: "local_pb_notes",
            storage: "local",
            title: "My Notes",
            tags: ["programmatic_seo"],
            custom_tags: ["bofu"],
            summary: "Short summary.",
            entry_kind: "tactic",
            knowledge_status: "active",
            evidence_level: "L3",
            conditions: {
              budget: "zero_budget",
              cadence: "one_off",
              team_size: "solo",
              time_to_results: "mid_term",
            },
            best_for: "B2B SaaS with known incumbent competitors",
            source_urls: ["https://example.com/blog/comparison-pages"],
            related_ids: [],
            version_label: "1.0",
            updated_at: "2026-12-12T08:00:00.000Z",
          },
        ],
        versions: { registry: "2.8.0", interface: "2.8.0" },
      }),
      null,
    );
    assert.ok(
      validateToolResult("search_playbooks", {
        mode: "list",
        source: "local",
        playbooks: [],
        private_playbooks: [
          {
            private_playbook_id: "local_pb_notes",
            storage: "local",
            title: "My Notes",
            tags: ["programmatic_seo"],
            custom_tags: [],
            summary: "Short summary.",
            entry_kind: "tactic",
            knowledge_status: "active",
            evidence_level: "L3",
            conditions: {},
            best_for: null,
            source_urls: [],
            related_ids: [],
            body_markdown: "MUST NOT LEAK",
            updated_at: "2026-12-12T08:00:00.000Z",
          },
        ],
        versions: { registry: "2.8.0", interface: "2.8.0" },
      }),
      "search_playbooks private_playbooks output schema must reject body_markdown",
    );

    // Typed sub-schemas reject invalid proof[].data_sources type
    assert.ok(
      validateToolArguments("save_my_playbook", {
        action: "create",
        title: "Bad proof data_sources type",
        content: {
          entry_kind: "tactic",
          knowledge_status: "draft",
          evidence_level: "L4",
          proof: [
            {
              subject: "example.com",
              outcome: "positive",
              takeaway: "Strong growth",
              data_sources: "live_traffic_lookup",
            },
          ],
        },
      }),
      "save_my_playbook input schema must reject bare string for proof[].data_sources",
    );

    // Browser-safe private playbook helpers
    assert.equal(browserEntry.isLocalPrivatePlaybookId("local_pb_test"), true);
    assert.equal(browserEntry.isLocalPrivatePlaybookId("01950000-0000-7000-8000-000000000001"), false);
    assert.equal(browserEntry.isSafePrivatePlaybookId("local_pb_valid-1"), true);
    assert.equal(browserEntry.isSafePrivatePlaybookId(" local_pb_padded"), false);
    assert.equal(browserEntry.isSafePrivatePlaybookId("local_pb_../escape"), false);
    assert.equal(browserEntry.slugifyPrivatePlaybookTitle("Free Calculators & Micro-Tools!"), "free-calculators-micro-tools");
    assert.equal(browserEntry.utf8ByteLength("€".repeat(6000)), 18000);
    assert.equal(
      browserEntry.matchesPrivatePlaybookMetadata(
        {
          title: "SEO Checklist",
          tags: ["programmatic_seo"],
          customTags: ["Organic"],
          summary: "Technical audit guide.",
          conditions: { budget: "zero_budget", cadence: "weekly" },
          knowledgeStatus: "active",
        },
        { query: "audit", tags: ["programmatic_seo"], customTags: ["organic"], budget: "zero_budget" },
      ),
      true,
    );
    assert.equal(
      browserEntry.matchesPrivatePlaybookMetadata(
        {
          title: "Retired Tactic",
          tags: ["seo"],
          customTags: [],
          summary: "Old tactic.",
          conditions: {},
          knowledgeStatus: "superseded",
        },
        { query: "retired" },
      ),
      false,
    );
  });

  test("createToolDispatcher routes structured private playbooks cleanly and enforces limits, evolve, audit, and rollback validation", async () => {
    const records = new Map();
    const revisions = new Map();
    const evolveChangeTypes = [];
    const updateInputs = [];
    let seq = 0;

    const emptyQuality = {
      warnings: [],
    };

    const hostedStore = {
      storage: "hosted",
      async listPrivatePlaybooks(opts = {}) {
        return [...records.values()]
          .filter((r) => (opts.includeArchived ? true : !r.archived))
          .filter((r) => browserEntry.matchesPrivatePlaybookMetadata(r, opts));
      },
      async getPrivatePlaybook(id, opts = {}) {
        const rec = records.get(id);
        if (!rec) return null;
        return opts.includeRevisions ? { ...rec, revisions: [...(revisions.get(id) ?? [])].reverse() } : rec;
      },
      async createPrivatePlaybook(input) {
        if ([...records.values()].filter((r) => !r.archived).length >= 1) {
          return {
            ok: false,
            code: "PRIVATE_PLAYBOOK_LIMIT_REACHED",
            maxPlaybooks: 1,
            activePlaybooks: 1,
            plansUrl: "https://quietwinners.com/plans",
          };
        }
        const id = `01950000-0000-7000-8000-00000000000${++seq}`;
        const meta = browserEntry.extractPlaybookContentMeta(input.content);
        const bodyMd = browserEntry.renderPlaybookMarkdown(input.title, input.summary ?? input.title, input.content);
        const rec = {
          privatePlaybookId: id,
          storage: "hosted",
          title: input.title,
          tags: meta.tags,
          customTags: input.customTags ?? [],
          summary: input.summary ?? input.title,
          entryKind: meta.entry_kind,
          knowledgeStatus: meta.knowledge_status,
          evidenceLevel: meta.evidence_level,
          conditions: meta.conditions,
          bestFor: meta.best_for,
          skipIf: meta.skip_if,
          appliesTo: input.appliesTo ?? {},
          sourceUrls: meta.source_urls,
          relatedIds: meta.related_ids,
          content: input.content,
          bodyMarkdown: bodyMd,
          baseVersion: 1,
          versionLabel: browserEntry.nextPlaybookVersionLabel(null, null),
          archived: false,
          importKey: input.importKey ?? null,
          location: null,
          updatedAt: input.nowIso,
        };
        records.set(id, rec);
        revisions.set(id, [{
          version: 1,
          versionLabel: rec.versionLabel,
          changeType: input.changeType ?? null,
          title: rec.title,
          tags: rec.tags,
          customTags: rec.customTags,
          summary: rec.summary,
          appliesTo: rec.appliesTo,
          content: rec.content,
          bodyMarkdown: rec.bodyMarkdown,
          source: input.source,
          createdAt: input.nowIso,
        }]);
        return {
          ok: true,
          created: true,
          playbook: rec,
          rolledBackFromVersion: null,
          qualityReport: emptyQuality,
          normalizations: [],
        };
      },
      async evolvePrivatePlaybook(input) {
        const rec = records.get(input.privatePlaybookId);
        if (!rec) return { ok: false, code: "PRIVATE_PLAYBOOK_NOT_FOUND" };
        if (rec.baseVersion !== input.expectedBaseVersion) {
          return {
            ok: false,
            code: "PRIVATE_PLAYBOOK_VERSION_CONFLICT",
            currentVersion: rec.baseVersion,
            updatedAt: rec.updatedAt,
          };
        }
        const patched = browserEntry.applyPlaybookEvolutionPatch(rec.content, input.patch, {
          action: input.evolutionAction,
          changeReason: input.changeReason,
          todayIso: input.nowIso,
        });
        if (!patched.ok) return { ok: false, code: "PLAYBOOK_VALIDATION_FAILED", issues: patched.issues };
        evolveChangeTypes.push([input.evolutionAction, input.changeType]);
        const meta = browserEntry.extractPlaybookContentMeta(patched.content);
        const nextVersion = rec.baseVersion + 1;
        const updated = {
          ...rec,
          title: input.title ?? rec.title,
          content: patched.content,
          knowledgeStatus: meta.knowledge_status,
          evidenceLevel: meta.evidence_level,
          bodyMarkdown: browserEntry.renderPlaybookMarkdown(input.title ?? rec.title, rec.summary, patched.content),
          baseVersion: nextVersion,
          versionLabel: browserEntry.nextPlaybookVersionLabel(rec.versionLabel, input.changeType),
          updatedAt: input.nowIso,
        };
        records.set(rec.privatePlaybookId, updated);
        return {
          ok: true,
          created: false,
          playbook: updated,
          rolledBackFromVersion: null,
          qualityReport: emptyQuality,
          normalizations: [],
        };
      },
      async updatePrivatePlaybook(input) {
        updateInputs.push(input);
        const rec = records.get(input.privatePlaybookId);
        if (!rec) return { ok: false, code: "PRIVATE_PLAYBOOK_NOT_FOUND" };
        if (rec.baseVersion !== input.expectedBaseVersion) {
          return {
            ok: false,
            code: "PRIVATE_PLAYBOOK_VERSION_CONFLICT",
            currentVersion: rec.baseVersion,
            updatedAt: rec.updatedAt,
          };
        }
        const nextVersion = rec.baseVersion + 1;
        const updated = {
          ...rec,
          title: input.title ?? rec.title,
          archived: input.archived ?? rec.archived,
          baseVersion: nextVersion,
          updatedAt: input.nowIso,
        };
        records.set(rec.privatePlaybookId, updated);
        return {
          ok: true,
          created: false,
          playbook: updated,
          rolledBackFromVersion: input.rollbackToVersion ?? null,
          qualityReport: emptyQuality,
          normalizations: [],
        };
      },
      async auditPrivatePlaybooks(nowIso) {
        return browserEntry.auditPlaybooks(
          [...records.values()].map((r) => ({
            id: r.privatePlaybookId,
            title: r.title,
            summary: r.summary,
            archived: r.archived,
            updatedAt: r.updatedAt,
            appliesTo: r.appliesTo,
            content: r.content,
          })),
          { nowIso },
        );
      },
    };

    const dummy = () => {
      throw new Error("unused port");
    };
    const dispatch = createToolDispatcher({
      registry: reg,
      siteResearch: { getFindings: dummy },
      quoteVerifier: { verifyQuotes: dummy },
      dataFetcher: { precheck: dummy, collectAuto: dummy, queryOnDemand: dummy },
      judgmentRunner: { runJudgment: dummy },
      billing: {
        priceList: dummy,
        balanceUnits: dummy,
        reserve: dummy,
        charge: dummy,
        release: dummy,
        issuePlanToken: dummy,
        verifyPlanToken: dummy,
        issueCapCode: dummy,
        verifyCapCode: dummy,
      },
      clock: { now: () => new Date("2026-12-12T09:00:00.000Z") },
      privatePlaybooks: hostedStore,
    });

    const created = await dispatch("save_my_playbook", {
      action: "create",
      title: "Hosted Playbook",
      custom_tags: ["bofu"],
      content: makeSampleActiveContent(),
    });
    assert.equal(created.type, "ok");
    assert.equal(created.value.storage, "hosted");
    assert.equal(created.value.created, true);
    assert.deepEqual(created.value.tags, ["programmatic_seo", "seo"]);
    assert.deepEqual(created.value.custom_tags, ["bofu"]);

    // Evolve works cleanly via update_my_playbook and appends history.
    const evolved = await dispatch("update_my_playbook", {
      action: "evolve",
      private_playbook_id: created.value.private_playbook_id,
      base_version: 1,
      evolution_action: "REINFORCE",
      change_type: "addition",
      change_reason: "Validated in own B2B launch test",
      patch: {
        set_prerequisites: "Top 5 competitors with pricing snapshots.",
      },
    });
    assert.equal(evolved.type, "ok");
    assert.equal(evolved.value.base_version, 2);
    assert.equal(created.value.version_label, "1.0");
    assert.equal(evolved.value.version_label, "1.1");

    // Block-level set_* replacement succeeds in place while rejecting set_sources via inputSchema.
    const replaced = await dispatch("update_my_playbook", {
      action: "evolve",
      private_playbook_id: created.value.private_playbook_id,
      base_version: 2,
      evolution_action: "REFINE",
      change_type: "wording",
      change_reason: "Fix step wording in place",
      patch: {
        set_steps: [{ title: "Wrap code in backticks", detail: "Use inline backticks for HTML snippets." }],
      },
    });
    assert.equal(replaced.type, "ok");
    assert.equal(replaced.value.base_version, 3);
    assert.equal(replaced.value.version_label, "1.1", "a wording change keeps the label");
    assert.deepEqual(evolveChangeTypes, [["REINFORCE", "addition"], ["REFINE", "wording"]], "hosted stores receive the change type");
    assert.equal(records.get(created.value.private_playbook_id).content.how_to.steps.length, 1);
    assert.equal(
      records.get(created.value.private_playbook_id).content.how_to.steps[0].title,
      "Wrap code in backticks",
    );

    const badSetSources = validateToolArguments("update_my_playbook", {
      action: "evolve",
      private_playbook_id: created.value.private_playbook_id,
      base_version: 3,
      evolution_action: "REFINE",
      change_reason: "Attempt forbidden source wipe",
      patch: { set_sources: [] },
    });
    assert.ok(Array.isArray(badSetSources) && badSetSources.length > 0);

    await assert.rejects(
      () =>
        dispatch("update_my_playbook", {
          action: "evolve",
          private_playbook_id: created.value.private_playbook_id,
          base_version: 3,
          evolution_action: "REFINE",
          change_type: "correction",
          change_reason: "Attempt forbidden source wipe",
          patch: { set_sources: [] },
        }),
      (err) => err.code === "PLAYBOOK_VALIDATION_FAILED",
    );

    // change_type: required for content changes and forks, refused where the action sets the label itself.
    const id = created.value.private_playbook_id;
    const changeTypeProblem = (err) =>
      err.code === "INVALID_ARGUMENTS" && err.data.fields.some((f) => f.path === "change_type");
    const evolveArgs = {
      action: "evolve",
      private_playbook_id: id,
      base_version: 3,
      change_reason: "Tighten the first step",
      patch: { set_prerequisites: "A keyword list with calculation intent." },
    };
    for (const evolution_action of ["REINFORCE", "REFINE", "CONFLICT", "SUPERSEDE"]) {
      await assert.rejects(() => dispatch("update_my_playbook", { ...evolveArgs, evolution_action }), changeTypeProblem, evolution_action);
    }
    await assert.rejects(
      () => dispatch("update_my_playbook", { ...evolveArgs, evolution_action: "REFINE", change_type: "major" }),
      (err) => changeTypeProblem(err) && err.data.fields.find((f) => f.path === "change_type").problem.startsWith("must be one of"),
    );
    await assert.rejects(
      () =>
        dispatch("update_my_playbook", {
          ...evolveArgs,
          evolution_action: "CHECK",
          change_type: "wording",
          patch: { mark_official_checked: true },
        }),
      changeTypeProblem,
    );
    await assert.rejects(
      () => dispatch("update_my_playbook", { ...evolveArgs, evolution_action: "CHECK" }),
      (err) =>
        err.code === "INVALID_ARGUMENTS" &&
        err.data.fields.some((f) => f.path === "evolution_action" && f.problem.includes("patch.set_prerequisites")),
      "a CHECK cannot carry a content edit",
    );
    await assert.rejects(
      () =>
        dispatch("update_my_playbook", {
          ...evolveArgs,
          patch: { mark_official_checked: true },
          evolution_action: "CHECK",
          title: "Renamed in a check",
        }),
      (err) => err.code === "INVALID_ARGUMENTS" && err.data.fields.some((f) => f.problem.includes("title")),
    );
    await assert.rejects(
      () => dispatch("update_my_playbook", { action: "archive", private_playbook_id: id, base_version: 3, archived: true, change_reason: "Retired", change_type: "wording" }),
      changeTypeProblem,
    );
    await assert.rejects(
      () => dispatch("update_my_playbook", { action: "rollback", private_playbook_id: id, base_version: 3, rollback_to_version: 1, change_type: "addition" }),
      changeTypeProblem,
    );
    await assert.rejects(
      () => dispatch("update_my_playbook", { action: "fork", source_playbook_id: "pb_programmatic_seo", patch: { set_prerequisites: "Own keyword list." } }),
      changeTypeProblem,
      "a fork carries changes, so it says their type",
    );
    assert.equal(records.get(id).baseVersion, 3, "refused saves wrote nothing");
    const checked = await dispatch("update_my_playbook", {
      ...evolveArgs,
      evolution_action: "CHECK",
      patch: { mark_official_checked: true },
    });
    assert.equal(checked.value.version_label, "1.1", "a check keeps the label");
    assert.deepEqual(evolveChangeTypes.at(-1), ["CHECK", null]);

    // Restoring hands its required reason to the store, as archiving does.
    await dispatch("update_my_playbook", { action: "archive", private_playbook_id: id, base_version: 4, archived: true, change_reason: "Paused" });
    await dispatch("update_my_playbook", { action: "archive", private_playbook_id: id, base_version: 5, archived: false, change_reason: "Back in use" });
    assert.deepEqual(
      updateInputs.slice(-2).map((input) => [input.archived, input.archiveNote, input.restoreNote]),
      [
        [true, "Paused", undefined],
        [false, undefined, "Back in use"],
      ],
    );

    // lookup_site_traffic output schema accepts redirect_target + DOMAIN_REDIRECTS + LOOKUP_REDIRECT_TARGET.
    assert.equal(
      validateToolResult("lookup_site_traffic", {
        status: "done",
        site: "old.example",
        registered_on: null,
        months: [],
        months_of_history: 12,
        redirect_target: "new.example",
        lookups: { counted: true, used_today: 1, daily_limit: 30, resets_at: "2026-12-15T00:00:00Z" },
        notices: [
          {
            code: "DOMAIN_REDIRECTS",
            path: "redirect_target",
            message: "This domain redirects to another domain.",
          },
        ],
        next: [
          {
            hint: "LOOKUP_REDIRECT_TARGET",
            tool: "lookup_site_traffic",
            message: "Look up destination traffic instead.",
            args: { site: "new.example" },
          },
        ],
        versions: { registry: "2.0.0", interface: "2.0.0" },
      }),
      null,
    );

    // Audit mode returns clean report.
    const audited = await dispatch("get_my_playbooks", { mode: "audit" });
    assert.equal(audited.type, "ok");
    assert.equal(audited.value.audit.total_playbooks, 1);
    assert.equal(audited.value.audit.active_count, 1);

    // Second create hits PRIVATE_PLAYBOOK_LIMIT_REACHED.
    await assert.rejects(
      () =>
        dispatch("save_my_playbook", {
          action: "create",
          title: "Over Limit",
          content: makeSampleActiveContent(),
        }),
      (err) => err.code === "PRIVATE_PLAYBOOK_LIMIT_REACHED" && err.data.max_playbooks === 1,
    );

    // Rejects combining rollback_to_version with direct edits.
    await assert.rejects(
      () =>
        dispatch("update_my_playbook", {
          action: "rollback",
          private_playbook_id: created.value.private_playbook_id,
          base_version: 3,
          rollback_to_version: 1,
          title: "Disallowed combination",
        }),
      (err) => err.code === "INVALID_ARGUMENTS",
    );

    // Rejects local_pb_ on hosted-only store.
    await assert.rejects(
      () =>
        dispatch("get_my_playbooks", {
          private_playbook_id: "local_pb_not-hosted",
        }),
      (err) => err.code === "PRIVATE_PLAYBOOK_NOT_FOUND",
    );
  });

  test("focus-only plan emits COMPLETE_PLAN when ready, rejects save_teardown_report, and closes via complete", async () => {
    const nowIso = "2026-12-15T01:00:00.000Z";
    const asOf = "2026-12-15";
    const makeFocusPlan = (overrides = {}) => ({
      id: "plan-focus-1",
      host: "focus-only.example",
      tokenJti: "jti-focus-1",
      status: "active",
      mode: null,
      focus: ["how-much-it-makes"],
      hostCaps: { browser: false, subagents: false },
      skillVersion: "0.1.0",
      registryVersion: reg.version,
      pricesVersion: "local-free",
      quoteUnits: 100,
      reservedUnits: 50,
      maxUnits: 200,
      spentUnits: 20,
      scope: {
        required: {
          "admission.alive": "quick",
          "admission.restricted": "quick",
          "admission.identity": "quick",
          "admission.cloak": "quick",
          "traffic.visits": "quick",
          "pricing.plans": "deep",
          "revenue_claims.lines": "deep",
          "revenue_claims.points": "deep",
          "revenue.estimate": "deep",
          "revenue.fact": "deep",
        },
        background: {},
        not_tested: {},
        assignments: [],
      },
      taskId: null,
      confirmResponse: null,
      collectionFinishedAt: nowIso,
      createdAt: nowIso,
      closedAt: null,
      ...overrides,
    });
    let storedPlan = makeFocusPlan();
    const makeFinding = (question, level, idx) => ({
      id: `f-${idx}`,
      layer: "private",
      host: storedPlan.host,
      findingId: `f-${question}`,
      version: 1,
      question,
      param: null,
      level,
      status: "supported",
      state: "valid",
      claimType: "verified",
      value: "ok",
      statement: `Answered ${question}`,
      subItems: null,
      extra: null,
      evidenceNos: ["e1"],
      source: "host",
      planId: storedPlan.id,
      assignmentId: null,
      asOf,
      registryVersion: reg.version,
    });
    const allFindings = Object.entries(storedPlan.scope.required).map(([q, l], i) =>
      makeFinding(q, l, i),
    );
    let currentFindings = allFindings;
    let judgmentRunCounts = { succeeded: 1, failed: 0 };
    let existingTeardown = null;
    const releasedCalls = [];
    const dummy = async () => {
      throw new Error("unused port");
    };
    const dispatch = createToolDispatcher({
      registry: reg,
      siteResearch: {
        getFindings: async () => currentFindings,
        getEvidence: async () => [],
        getPanels: async () => ({}),
        findPlanById: async (id) => (id === storedPlan.id ? storedPlan : null),
        findOpenPlan: async () =>
          ["collecting", "active", "awaiting_budget"].includes(storedPlan.status)
            ? storedPlan
            : null,
        updatePlan: async (_id, patch) => {
          storedPlan = { ...storedPlan, ...patch };
          return storedPlan;
        },
        getPlanSources: async () => [],
        findTeardownByIdempotency: async (_planId, key) =>
          existingTeardown && existingTeardown.idempotencyKey === key ? existingTeardown : null,
        countJudgmentRuns: async () => judgmentRunCounts,
      },
      quoteVerifier: { verifyQuotes: dummy },
      dataFetcher: { precheck: dummy, collectAuto: dummy, queryOnDemand: dummy },
      judgmentRunner: { runJudgment: dummy },
      billing: {
        priceList: dummy,
        balanceUnits: dummy,
        reserve: dummy,
        charge: dummy,
        release: async (planId, units) => {
          releasedCalls.push({ planId, units });
        },
        issuePlanToken: dummy,
        verifyPlanToken: dummy,
        issueCapCode: dummy,
        verifyCapCode: dummy,
      },
      clock: { now: () => new Date(nowIso) },
    });

    // 1. Filtered get_site_research suppresses COMPLETE_PLAN while an unfiltered runnable judgment remains.
    currentFindings = allFindings.filter(
      (f) => f.question !== "revenue.estimate" && f.question !== "revenue.fact",
    );
    judgmentRunCounts = { succeeded: 0, failed: 0 };
    const filteredPending = await dispatch("get_site_research", {
      site: storedPlan.host,
      plan_id: storedPlan.id,
      units: ["pricing"],
    });
    assert.equal(filteredPending.type, "ok");
    assert.equal(
      Boolean(filteredPending.next?.some((n) => n.hint === "COMPLETE_PLAN")),
      false,
    );

    // 2. When judgment retries are exhausted, get_site_research still emits COMPLETE_PLAN.
    judgmentRunCounts = { succeeded: 0, failed: 3 };
    const exhaustedResearch = await dispatch("get_site_research", {
      site: storedPlan.host,
      plan_id: storedPlan.id,
    });
    assert.equal(exhaustedResearch.type, "ok");
    assert.ok(exhaustedResearch.next?.some((n) => n.hint === "COMPLETE_PLAN"));
    assert.equal(
      exhaustedResearch.next?.some((n) => n.hint === "WRITE_FIGURES_FIRST"),
      false,
    );

    // Data the user fetched on its own is listed in the views whose questions can read it, stays out
    // of the views that cannot, and never counts as missing.
    const separate = ["search.backlinks", "search.rankings"];
    currentFindings = [...allFindings, ...separate.map((q, i) => makeFinding(q, "quick", 90 + i))];
    for (const [view, listed] of [["chapter-growth", true], ["chapter-playbook", true], ["chapter-build", false]]) {
      const byView = await dispatch("get_site_research", {
        site: storedPlan.host,
        plan_id: storedPlan.id,
        views: [view],
        detail: "findings",
        limit: 50,
      });
      assert.equal(byView.type, "ok");
      const seen = new Set(byView.value.findings.map((f) => f.question));
      for (const q of separate) assert.equal(seen.has(q), listed, `${view} ${q}`);
    }
    currentFindings = allFindings;
    const growthGaps = await dispatch("get_site_research", {
      site: storedPlan.host,
      plan_id: storedPlan.id,
      views: ["chapter-growth"],
    });
    for (const q of separate) assert.equal(JSON.stringify(growthGaps.value.coverage).includes(q), false, q);

    // 3. When all required questions + judgments are answered, emits COMPLETE_PLAN (never WRITE_FIGURES_FIRST).
    currentFindings = allFindings;
    judgmentRunCounts = { succeeded: 1, failed: 0 };
    const research = await dispatch("get_site_research", {
      site: storedPlan.host,
      plan_id: storedPlan.id,
    });
    assert.equal(research.type, "ok");
    assert.ok(research.next?.some((n) => n.hint === "COMPLETE_PLAN"));
    assert.equal(
      research.next?.some((n) => n.hint === "WRITE_FIGURES_FIRST"),
      false,
    );

    // 4. save_teardown_report rejects both dry_run: true and dry_run: false on mode: null,
    //    while preserving idempotent replay if a legacy teardown already exists.
    await assert.rejects(
      () =>
        dispatch("save_teardown_report", {
          plan_id: storedPlan.id,
          idempotency_key: "focus-only-cannot-save",
          dry_run: true,
          figures: [],
        }),
      (err) => err.code === "INVALID_ARGUMENTS",
    );
    const fullDraft = {
      plan_id: storedPlan.id,
      idempotency_key: "focus-only-cannot-save-final",
      dry_run: false,
      one_pager: {
        headline: "Focus only headline.",
        why_it_grew: "Organic [e1].",
        channels: "Search [e1].",
        revenue: "Estimated [e1].",
        time_to_build: "Weeks [e1].",
        main_risk: "Platform [e1].",
      },
    };
    await assert.rejects(
      () => dispatch("save_teardown_report", fullDraft),
      (err) => err.code === "INVALID_ARGUMENTS",
    );
    existingTeardown = {
      id: "td-legacy-focus",
      host: storedPlan.host,
      planId: storedPlan.id,
      idempotencyKey: fullDraft.idempotency_key,
      draftSha256: draftSha256(fullDraft),
      createdAt: nowIso,
    };
    const replayedSave = await dispatch("save_teardown_report", fullDraft);
    assert.equal(replayedSave.type, "ok");
    assert.equal(replayedSave.value.replayed, true);
    assert.equal(replayedSave.value.spent_credits, 2);
    existingTeardown = null;

    // 5. confirm_teardown_plan strict action/field validation (including prototype keys and null).
    for (const badArgs of [
      { action: "complete", plan_id: storedPlan.id, plan_token: "pt_extra" },
      { action: "complete", plan_id: storedPlan.id, confirm_code: "cc_extra" },
      { action: "complete", plan_id: "   " },
      { action: "confirm", plan_token: "pt_ok", plan_id: storedPlan.id },
      { action: "constructor", plan_id: storedPlan.id },
      { action: "toString", plan_id: storedPlan.id },
      { action: null, plan_token: "pt_ok" },
      { action: "unknown", plan_id: storedPlan.id },
    ]) {
      await assert.rejects(
        () => dispatch("confirm_teardown_plan", badArgs),
        (err) => err.code === "INVALID_ARGUMENTS",
      );
    }

    // 6. Completing an active plan releases open reservation (50 - 20 = 30 units = 3 credits) and closes cleanly.
    const completed = await dispatch("confirm_teardown_plan", {
      action: "complete",
      plan_id: storedPlan.id,
    });
    assert.equal(completed.type, "ok");
    assert.equal(completed.value.status, "completed");
    assert.equal(completed.value.spent_credits, 2);
    assert.equal(completed.value.released_credits, 3);
    assert.equal(storedPlan.status, "completed");
    assert.equal(storedPlan.reservedUnits, 0);
    assert.equal(storedPlan.closedAt, nowIso);
    assert.deepEqual(releasedCalls, [{ planId: storedPlan.id, units: 30 }]);

    // 7. Replaying complete on an already completed plan returns completed + CACHED_RESULT without releasing again.
    const replayed = await dispatch("confirm_teardown_plan", {
      action: "complete",
      plan_id: storedPlan.id,
    });
    assert.equal(replayed.type, "ok");
    assert.equal(replayed.value.status, "completed");
    assert.equal(replayed.value.released_credits, 0);
    assert.ok(replayed.notices?.some((n) => n.code === "CACHED_RESULT"));
    assert.equal(releasedCalls.length, 1);

    // 8. awaiting_budget before vs after collectionFinishedAt; collecting rejects; closed non-completed returns PLAN_CLOSED.
    storedPlan = makeFocusPlan({ status: "collecting", collectionFinishedAt: null });
    await assert.rejects(
      () => dispatch("confirm_teardown_plan", { action: "complete", plan_id: storedPlan.id }),
      (err) => err.code === "INVALID_ARGUMENTS",
    );
    storedPlan = makeFocusPlan({ status: "awaiting_budget", collectionFinishedAt: null });
    await assert.rejects(
      () => dispatch("confirm_teardown_plan", { action: "complete", plan_id: storedPlan.id }),
      (err) => err.code === "INVALID_ARGUMENTS",
    );
    storedPlan = makeFocusPlan({ status: "awaiting_budget", collectionFinishedAt: nowIso });
    const completedFromBudget = await dispatch("confirm_teardown_plan", {
      action: "complete",
      plan_id: storedPlan.id,
    });
    assert.equal(completedFromBudget.type, "ok");
    assert.equal(completedFromBudget.value.status, "completed");
    assert.equal(completedFromBudget.value.released_credits, 3);
    assert.equal(releasedCalls.length, 2);

    for (const closedStatus of ["cancelled", "interrupted", "not_accepted"]) {
      storedPlan = makeFocusPlan({ status: closedStatus });
      await assert.rejects(
        () => dispatch("confirm_teardown_plan", { action: "complete", plan_id: storedPlan.id }),
        (err) => err.code === "PLAN_CLOSED" && err.data.plan_status === closedStatus,
      );
    }
  });
});

describe("contract 2.2.0 operator graph, xray tools, and operator watchlist extensions", () => {
  test("validates arguments and outputs for operator tools, operator watches, and operator clues", () => {
    assert.equal(validateToolArguments("get_operator_profile", { host: "example.com" }), null);
    assert.equal(validateToolArguments("get_operator_profile", { operator_slug: "acme-labs" }), null);
    assert.equal(
      validateToolResult("get_operator_profile", {
        operator: {
          slug: "acme-labs",
          display_name: "Acme Labs",
          identity_tier: "confirmed",
          identity_evidence_refs: ["https://acme.example/about"],
          entity_kind: "company",
          merged_into_slug: null,
          visible_site_count: 3,
          confirmed_site_count: 2,
          hidden_site_count: 1,
          recent_30d_new_sites: 1,
          combined_monthly_visits: 120000,
          last_scanned_at: "2026-12-14T10:00:00Z",
        },
        linked_sites: [
          {
            host: "example.com",
            slug: "example-com",
            tier: "confirmed",
            link_status: "active",
            is_chained: false,
            chain_path: null,
            first_linked_at: "2026-11-01T00:00:00Z",
            status_changed_at: null,
            latest_monthly_visits: 90000,
            evidence_refs: ["https://example.com/terms"],
          },
        ],
        signals: [
          {
            signal_type: "analytics_id",
            signal_display_masked: "G-XXXX1234",
            global_degree: 3,
            is_shared_infra: false,
            first_seen_at: "2026-11-01T00:00:00Z",
            evidence_refs: ["https://example.com"],
          },
        ],
        private_overlay: {
          last_run_at: "2026-12-14T11:00:00Z",
          candidate_sites: [
            {
              host: "beta.example",
              tier: "likely",
              matched_signals: ["analytics_id"],
              rationale: "Shared tracking tag across two verified pages.",
            },
          ],
        },
        versions: { registry: "2.2.0", interface: "2.2.0" },
      }),
      null,
    );

    assert.equal(validateToolArguments("quote_operator_xray", { host: "example.com" }), null);
    assert.equal(
      validateToolResult("quote_operator_xray", {
        host: "example.com",
        operator_slug: "acme-labs",
        quote_token: "xray_tok_123",
        expires_at: "2026-12-14T12:15:00Z",
        signal_count: 2,
        estimated_credits: 5,
        balance_credits: 50,
        sufficient_credits: true,
        signals_preview: [{ signal_type: "analytics_id", signal_display_masked: "G-XXXX1234" }],
        versions: { registry: "2.2.0", interface: "2.2.0" },
      }),
      null,
    );

    assert.equal(
      validateToolArguments("run_operator_xray", { quote_token: "xray_tok_123", confirm: true }),
      null,
    );
    assert.ok(
      validateToolArguments("run_operator_xray", { quote_token: "xray_tok_123", confirm: false }),
      "confirm must be true",
    );
    assert.equal(
      validateToolResult("run_operator_xray", {
        status: "done",
        host: "example.com",
        operator_slug: "acme-labs",
        run_id: "xray_run_001",
        charged_credits: 5,
        refunded_credits: 0,
        coverage: "full",
        candidate_sites: [
          {
            host: "beta.example",
            tier: "likely",
            matched_signals: ["analytics_id"],
            verified_reachable: true,
            rationale: "Live site shares the same masked analytics identifier.",
          },
        ],
        versions: { registry: "2.2.0", interface: "2.2.0" },
      }),
      null,
    );
    assert.equal(
      validateToolResult("run_operator_xray", {
        status: "done",
        host: "example.com",
        operator_slug: "acme-labs",
        run_id: "xray_run_002",
        charged_credits: 3,
        refunded_credits: 2,
        coverage: "partial",
        candidate_sites: [],
        notices: [
          {
            code: "PARTIAL_FAILURE",
            message: "Part of this request failed or was unavailable without charging credits.",
          },
        ],
        versions: { registry: "2.2.0", interface: "2.2.0" },
      }),
      null,
    );
    assert.equal(
      validateToolResult("run_operator_xray", {
        status: "pending",
        task_id: "task_xray_001",
        retry_after_seconds: 5,
        next: [
          {
            hint: "CHECK_TASK",
            tool: "get_task_result",
            message: "Wait and poll get_task_result.",
            args: { task_id: "task_xray_001" },
          },
        ],
        versions: { registry: "2.2.0", interface: "2.2.0" },
      }),
      null,
    );
    assert.ok(
      validateToolResult("run_operator_xray", {
        status: "done",
        host: "example.com",
        operator_slug: "acme-labs",
        run_id: "xray_run_003",
        charged_credits: 5,
        refunded_credits: 0,
        coverage: "invalid_mode",
        candidate_sites: [],
        versions: { registry: "2.2.0", interface: "2.2.0" },
      }),
      "invalid coverage enum should fail",
    );

    // Operator watchlist arguments & results (including seed:<host> output shape)
    assert.equal(
      validateToolArguments("update_watchlist", {
        action: "upsert",
        target_type: "operator",
        site: "example.com",
        account_pinned: true,
        items: [
          {
            item_kind: "operator_free_monitor",
            question: "operator_free_monitor",
            frequency: "event_driven",
          },
          {
            item_kind: "operator_reverse_lookup",
            question: "operator_reverse_lookup",
            frequency: "monthly",
          },
        ],
      }),
      null,
    );
    assert.equal(
      validateToolArguments("update_watchlist", {
        action: "stop",
        target_type: "operator",
        site: "seed:example.com",
      }),
      null,
    );
    assert.equal(
      validateToolResult("update_watchlist", {
        storage: "hosted",
        watch_id: "01950000-0000-7000-8000-000000000221",
        target_type: "operator",
        site: "seed:example.com",
        watch_status: "active",
        account_pinned: true,
        project_ids: [],
        watch_items: [
          {
            watch_item_id: "01950000-0000-7000-8000-000000000222",
            item_kind: "operator_free_monitor",
            question: "__operator_free_monitor__",
            frequency: "event_driven",
            account_pinned: true,
            project_ids: [],
            monthly_credit_cap: null,
            status: "active",
          },
        ],
        estimated_monthly_credits: 0,
        cooldown_until: null,
        versions: { registry: "2.2.0", interface: "2.2.0" },
      }),
      null,
    );
    assert.equal(
      validateToolResult("get_watchlist", {
        storage: "hosted",
        limits: {
          max_sites: 20,
          active_sites: 2,
          cooldown_sites: 0,
          cooldown_days: 7,
          next_slot_available_at: null,
        },
        operator_slots: {
          max_operators: 5,
          active_operators: 1,
          cooldown_operators: 0,
          cooldown_days: 7,
          next_slot_available_at: null,
        },
        watches: [
          {
            watch_id: "01950000-0000-7000-8000-000000000221",
            target_type: "operator",
            target_key: "seed:example.com",
            account_pinned: true,
            project_ids: [],
            status: "active",
            stopped_at: null,
            cooldown_until: null,
            created_at: "2026-12-14T10:00:00Z",
            updated_at: "2026-12-14T10:00:00Z",
          },
        ],
        watch_items: [
          {
            watch_item_id: "01950000-0000-7000-8000-000000000222",
            watch_id: "01950000-0000-7000-8000-000000000221",
            site: "seed:example.com",
            item_kind: "operator_free_monitor",
            question: "__operator_free_monitor__",
            params_json: null,
            frequency: "event_driven",
            account_pinned: true,
            project_ids: [],
            monthly_credit_cap: null,
            estimated_monthly_credits: 0,
            status: "active",
            paused_reason: null,
            next_run_at: null,
            last_run_at: null,
          },
        ],
        mute_rules: [],
        monthly_usage: { estimated_monthly_credits: 0, spent_this_month_credits: 0 },
        preview_cost: {
          site: "seed:example.com",
          estimated_monthly_credits: 0,
          items: [
            {
              item_kind: "operator_free_monitor",
              question: "__operator_free_monitor__",
              frequency: "event_driven",
              runs_per_month: 0,
              estimated_monthly_credits: 0,
              already_shared: false,
            },
          ],
        },
        versions: { registry: "2.2.0", interface: "2.2.0" },
      }),
      null,
    );

    // get_watch_updates host filter + operator event fields
    assert.equal(validateToolArguments("get_watch_updates", { host: "example.com", limit: 10 }), null);
    assert.equal(
      validateToolResult("get_watch_updates", {
        storage: "hosted",
        items: [
          {
            id: "01950000-0000-7000-8000-000000000220",
            diff_source: "user_watch_diffs",
            diff_type: "operator_new_site_discovered",
            host: "beta.example",
            operator_slug: "acme-labs",
            seed_host: "example.com",
            project_ids: [],
            account_level: true,
            data_month: "2026-12",
            summary: "New site discovered under operator acme-labs.",
            question: null,
            created_at: "2026-12-14T12:00:00Z",
          },
        ],
        next_cursor: null,
        versions: { registry: "2.2.0", interface: "2.2.0" },
      }),
      null,
    );

    // get_site_research related_brief.operator_clue
    assert.equal(
      validateToolResult("get_site_research", {
        site: "example.com",
        plan: null,
        coverage: { required: 0, answered: 0, missing: [], expired: [] },
        related_brief: {
          unverified_leads: true,
          summary: "Operator link found via public evidence.",
          operator_clue: {
            operator_slug: "acme-labs",
            display_name: "Acme Labs",
            identity_tier: "confirmed",
            visible_site_count: 3,
            link_tier: "confirmed",
          },
        },
        next_cursor: null,
        versions: { registry: "2.2.0", interface: "2.2.0" },
      }),
      null,
    );

    // event_driven cost estimation never produces NaN or Infinity
    const eventEstimate = estimateWatchMonthlyUnits(
      [{ itemKind: "operator_free_monitor", question: "operator_free_monitor", frequency: "event_driven" }],
      () => ({ units: 0, basis: "per_month" }),
    );
    assert.equal(eventEstimate.items[0]?.runsPerMonth, 0);
    assert.equal(eventEstimate.items[0]?.perRunUnits, 0);
    assert.equal(eventEstimate.totalMonthlyUnits, 0);
  });

  test("a self-hosted server leaves out the 13 cloud-only tools and refuses them if called", async () => {
    const cloudOnly = [
      "search_leaderboard",
      "get_teardown_report",
      "buy_teardown_report",
      "get_account_credits",
      "lookup_site_traffic",
      "request_hosted_teardown",
      "get_watch_updates",
      "get_watchlist",
      "update_watchlist",
      "record_watch_feedback",
      "get_operator_profile",
      "quote_operator_xray",
      "run_operator_xray",
    ];
    assert.deepEqual([...CLOUD_ONLY_TOOL_NAMES].sort(), [...cloudOnly].sort());
    assert.equal(SELF_HOSTED_TOOL_NAMES.length, MCP_TOOL_NAMES.length - cloudOnly.length);
    for (const name of cloudOnly) assert.equal(SELF_HOSTED_TOOL_NAMES.includes(name), false);

    const basePorts = {
      siteResearch: {},
      quoteVerifier: {},
      dataFetcher: {},
      judgmentRunner: {},
      billing: {},
      clock: { now: () => new Date("2026-12-14T12:00:00Z") },
    };
    const dispatch = createToolDispatcher(basePorts);
    for (const name of cloudOnly) {
      await assert.rejects(
        () => dispatch(name, { host: "example.com" }),
        (err) =>
          ["SERVICE_UNAVAILABLE", "WATCHES_NOT_AVAILABLE", "HOSTED_UNAVAILABLE"].includes(err.code) &&
          /cloud version/.test(err.message) &&
          !/login/i.test(err.message) &&
          !(err.next ?? []).some((n) => n.hint === "CONNECT_ACCOUNT"),
      );
    }

    // The protocol layer lists only the offered tools and answers the others as unknown tools.
    const listed = await handleMcpMessage(
      JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
      dispatch,
      { headers: { get: (n) => (n.toLowerCase() === "mcp-protocol-version" ? "2025-11-25" : null) }, tools: SELF_HOSTED_TOOL_NAMES },
    );
    const names = listed.body.result.tools.map((t) => t.name);
    assert.deepEqual(names, MCP_TOOL_NAMES.filter((n) => !cloudOnly.includes(n)));
    const refused = await handleMcpMessage(
      JSON.stringify({
        jsonrpc: "2.0",
        id: 2,
        method: "tools/call",
        params: { name: "search_leaderboard", arguments: {} },
      }),
      dispatch,
      { headers: { get: (n) => (n.toLowerCase() === "mcp-protocol-version" ? "2025-11-25" : null) }, tools: SELF_HOSTED_TOOL_NAMES },
    );
    assert.match(refused.body.error.message, /Unknown tool: search_leaderboard/);

    // The self-hosted instructions name none of the cloud-only tools
    for (const name of cloudOnly) {
      assert.equal(MCP_CONTRACT.localInstructions.includes(`\`${name}\``), false, name);
    }

    // A self-hosted server lists each tool with its local description, and none of them sends
    // the AI to a cloud-only tool. Without the flag the cloud wording stays.
    const headers = { get: (n) => (n.toLowerCase() === "mcp-protocol-version" ? "2025-11-25" : null) };
    const listLocal = await handleMcpMessage(
      JSON.stringify({ jsonrpc: "2.0", id: 3, method: "tools/list", params: {} }),
      dispatch,
      { headers, tools: SELF_HOSTED_TOOL_NAMES, selfHosted: true },
    );
    const localTools = listLocal.body.result.tools;
    assert.deepEqual(localTools.map((t) => t.name), names);
    for (const tool of localTools) {
      const local = mcpToolTerms(tool.name).local_description;
      if (local) assert.equal(tool.description, local, tool.name);
      for (const name of cloudOnly) {
        assert.equal(tool.description.includes(`\`${name}\``), false, `${tool.name} names ${name}`);
      }
    }
    // Parameter descriptions take their local text too, and none names a cloud-only tool.
    const paramDescriptions = (schema, out = []) => {
      for (const child of Object.values(schema?.properties ?? {})) {
        if (typeof child.description === "string") out.push(child.description);
        paramDescriptions(child, out);
        if (child.items) paramDescriptions(child.items, out);
      }
      return out;
    };
    for (const tool of localTools) {
      for (const text of paramDescriptions(tool.inputSchema)) {
        for (const name of cloudOnly) {
          assert.equal(text.includes(`\`${name}\``), false, `${tool.name} parameter names ${name}: ${text.slice(0, 80)}`);
        }
      }
    }
    const archivedLocal = localTools.find((t) => t.name === "save_my_project").inputSchema.properties.archived.description;
    assert.equal(archivedLocal, mcpToolTerms("save_my_project").local_parameters.archived);
    const archivedCloud = listed.body.result.tools.find((t) => t.name === "save_my_project").inputSchema.properties.archived.description;
    assert.match(archivedCloud, /get_watchlist/);
    const planLocal = localTools.find((t) => t.name === "plan_teardown").description;
    const planCloud = names.length && listed.body.result.tools.find((t) => t.name === "plan_teardown").description;
    assert.notEqual(planLocal, planCloud);
    assert.match(planCloud, /lookup_site_traffic/);

    // Next steps take the local message on a self-hosted server; a message a handler wrote itself stays.
    const replying = async () =>
      okOutcome({ ok: true }, {
        next: [nextStep("CONFIRM_FREE_PLAN"), nextStep("SHARE_LINK", undefined, "Custom words.")],
      });
    const call = (selfHosted) =>
      handleMcpMessage(
        JSON.stringify({
          jsonrpc: "2.0",
          id: 4,
          method: "tools/call",
          params: { name: "get_task_result", arguments: { task_id: "task_1" } },
        }),
        replying,
        { headers, tools: SELF_HOSTED_TOOL_NAMES, selfHosted },
      );
    const localNext = (await call(true)).body.result.structuredContent.next;
    assert.equal(localNext[0].message, selfHostedHintMessage("CONFIRM_FREE_PLAN"));
    assert.doesNotMatch(localNext[0].message, /PLAN_CAP_REACHED|raise the cap/);
    assert.equal(localNext[1].message, "Custom words.");
    const cloudNext = (await call(false)).body.result.structuredContent.next;
    assert.equal(cloudNext[0].message, mcpHintEntry("CONFIRM_FREE_PLAN").message);
  });

  test("save_teardown_report returns actual spent_credits on fresh save and idempotent replay", async () => {
    const nowIso = "2026-12-15T12:00:00.000Z";
    const plan = {
      id: "plan-spent-1",
      host: "example.com",
      mode: "quick",
      focus: [],
      status: "active",
      scope: { required: { "product.core": "quick" }, context: {}, not_tested: {} },
      assignments: [],
      spentUnits: 125,
      reservedUnits: 150,
      maxUnits: 200,
      collectionFinishedAt: nowIso,
    };
    let savedRecord = null;
    let releasedUnits = 0;
    const dispatch = createToolDispatcher({
      siteResearch: {
        findPlanById: async (id) => (id === plan.id ? plan : null),
        findTeardownByIdempotency: async (pid, key) =>
          savedRecord && savedRecord.planId === pid && savedRecord.idempotencyKey === key ? savedRecord : null,
        getFindings: async () => [],
        getEvidence: async () => [
          { no: "e1", url: "https://example.com", kind: "quote", line: { quote: "Acme" }, check: "verified" },
        ],
        getPanels: async () => ({}),
        saveTeardown: async (rec) => {
          savedRecord = rec;
          return rec;
        },
        updatePlan: async (_id, patch) => {
          Object.assign(plan, patch);
        },
      },
      quoteVerifier: {},
      dataFetcher: {},
      judgmentRunner: {},
      billing: {
        release: async (_planId, units) => {
          releasedUnits += units;
        },
      },
      clock: { now: () => new Date(nowIso) },
    });

    const draft = {
      plan_id: plan.id,
      idempotency_key: "spent-credits-save-key",
      dry_run: false,
      one_pager: {
        headline: "Example runs self-serve SaaS.",
        why_it_grew: "Organic search brings most visitors [e1].",
        channels: "Search leads traffic [e1].",
        revenue: "Estimated from traffic and pricing [e1].",
        time_to_build: "Three weeks for a first version [e1].",
        main_risk: "Search ranking changes [e1].",
      },
    };

    const first = await dispatch("save_teardown_report", draft);
    assert.equal(first.type, "ok");
    assert.equal(first.value.status, "saved");
    assert.equal(first.value.replayed, false);
    assert.equal(first.value.spent_credits, 12.5);
    assert.equal(releasedUnits, 25);

    const second = await dispatch("save_teardown_report", draft);
    assert.equal(second.type, "ok");
    assert.equal(second.value.status, "saved");
    assert.equal(second.value.replayed, true);
    assert.equal(second.value.spent_credits, 12.5);
  });
});

test("a playbook step without detail is written as its title alone", () => {
  const body = browserEntry.renderPlaybookMarkdown("List a new tool in free directories", "Submit it in its first week.", {
    entry_kind: "tactic",
    knowledge_status: "draft",
    evidence_level: "L5",
    tags: [],
    why_it_works: [],
    proof: [],
    how_to: { steps: [{ title: "Pick ten directories" }, { title: "Check the links", detail: "Open the page source." }] },
    sources: [],
    conflicts: [],
    related: [],
    history: [],
  });
  assert.match(body, /^1\. \*\*Pick ten directories\*\*$/m);
  assert.match(body, /^2\. \*\*Check the links\*\*: Open the page source\.$/m);
});

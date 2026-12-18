// Unified MCP tool handlers implemented once against the six pluggable ports.
import { createHash, randomUUID } from "node:crypto";

import { defaultRegistry, type McpErrorCode, type McpToolName } from "./contract.js";
import { coverageOf, findingIsFresh } from "./coverage.js";
import {
  checkLengths,
  citedNumbers,
  DEFAULT_LANGUAGE,
  type Draft,
  draftSha256,
  figureShapeProblems,
  resolveFigures,
  textProblems,
} from "./draft.js";
import { checkAnalyzableHost, normalizeHost, type NormalizedSite } from "./host.js";
import {
  inputsShaOf,
  JUDGMENT_FAILURES_LIMIT,
  JUDGMENT_RUNS_LIMIT,
  judgmentInputs,
  judgmentsReadyToRun,
  type JudgmentUnit,
  missingInputs,
  plannedJudgmentQuestions,
  planJudgmentLevel,
} from "./judgments.js";
import {
  type McpNextStep,
  type McpNotice,
  McpToolError,
  type McpToolOutcome,
  nextStep,
  notice,
  okOutcome,
} from "./outcome.js";
import { canonicalParams, checkQueryItems, stableParamsJson } from "./params.js";
import {
  agentQuestionCount,
  capRangeUnits,
  hostEffortTokens,
  normalizeScope,
  planAssignments,
  planDelta,
  proposedCapUnits,
  quotePlan,
  scopeRequirement,
} from "./planner.js";
import { isOpenPlanStatus, nextPlanStatus } from "./planStatus.js";
import {
  applyPlaybookEvolutionPatch,
  buildForkedPlaybookContent,
  type EvolveAction,
  normalizePlaybookBudgetCondition,
  normalizePlaybookCadenceCondition,
  normalizePlaybookTagGroup,
  normalizePlaybookTagId,
  normalizePlaybookTeamSizeCondition,
  normalizePlaybookTimeToResultsCondition,
  type PlaybookAppliesTo,
  type PlaybookAuditReport,
  type PlaybookBudgetCondition,
  type PlaybookCadenceCondition,
  type PlaybookConditions,
  type PlaybookContent,
  type PlaybookEntryKind,
  type PlaybookEvidenceLevel,
  type PlaybookEvolutionPatch,
  type PlaybookKnowledgeStatus,
  type PlaybookTagGroupId,
  type PlaybookTeamSizeCondition,
  type PlaybookTimeToResultsCondition,
  projectPlaybookContentFields,
  renderPlaybookMarkdown,
} from "./playbook/index.js";
import type {
  AppendProjectLogInput,
  CorePorts,
  NewEvidenceInput,
  PlanTokenPayload,
  SavePrivatePlaybookResult,
  StoredEvidence,
  StoredFinding,
  StoredPlan,
  StoredPlanSource,
  UpdateProjectProfilePatch,
  UpsertDispositionInput,
} from "./ports.js";
import {
  isLocalPrivatePlaybookId,
  isSafePrivatePlaybookId,
  LOCAL_PRIVATE_PLAYBOOK_PREFIX,
  MAX_PRIVATE_PLAYBOOK_BODY_BYTES,
  normalizePrivateCustomTags,
  type PrivatePlaybookSearchHit,
  type StoredPrivatePlaybookDetail,
  type StoredPrivatePlaybookSummary,
  toPrivatePlaybookSearchHit,
  utf8ByteLength,
} from "./privatePlaybooks.js";
import {
  buildProjectContextPacket,
  type BudgetTier,
  DEFAULT_MATRIX_COLUMNS,
  DEFAULT_PROJECT_LOGS_RETENTION,
  type PlaybookStatus,
  type ProjectLogType,
  type ProjectStage,
  type SiteDispositionStatus,
  type StoredProject,
  type StoredProjectDisposition,
} from "./projects.js";
import {
  AGENT_KINDS,
  closeRequirement,
  type Level,
  LEVEL_NAME,
  type LevelName,
  mergeRequirements,
  readableQuestions,
  refsOf,
  type Registry,
  type Requirement,
  requirementOf,
  viewRequirement,
} from "./registry.js";
import {
  checkFinding,
  type EvidenceLookup,
  type FindingInput,
  methodRef,
  REJECTION_LIMIT,
} from "./rules.js";
import { isLocalProjectId } from "./watch.js";

const UNITS_PER_CREDIT = 10;
const credits = (units: number) => Math.round(units) / UNITS_PER_CREDIT;
const unitsFromCredits = (value: number) => Math.round(value * UNITS_PER_CREDIT);

function requireSite(raw: unknown, path = "site"): NormalizedSite {
  const checked = checkAnalyzableHost(String(raw ?? ""));
  if (!checked.ok) {
    throw new McpToolError("INVALID_ARGUMENTS", {
      fields: [
        {
          path,
          problem:
            checked.problem === "shared_host"
              ? "sites on shared hosting subdomains are not supported"
              : "not a public website host name",
        },
      ],
    });
  }
  return checked.site;
}

function levelsRecord(req: ReadonlyMap<string, Level>): Record<string, LevelName> {
  return Object.fromEntries([...req].map(([id, l]) => [id, LEVEL_NAME[l]]));
}

function requirementFrom(record: Record<string, LevelName>): Requirement {
  return new Map(Object.entries(record).map(([id, l]) => [id, l === "deep" ? 2 : 1] as const));
}

function encodeCursor(offset: number): string {
  return Buffer.from(JSON.stringify({ o: offset }), "utf8").toString("base64url");
}

function decodeCursor(cursor: string): number | null {
  try {
    const parsed = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")) as { o?: unknown };
    return typeof parsed.o === "number" && Number.isInteger(parsed.o) && parsed.o >= 0
      ? parsed.o
      : null;
  } catch {
    return null;
  }
}

function dataFindingId(question: string, paramsSha: string | null): string {
  const base = `d-${question.replace(".", "-")}`;
  return paramsSha ? `${base}-${paramsSha.slice(0, 12)}` : base;
}

function judgmentFindingId(question: string, param: string | null): string {
  return dataFindingId(question, param ? createHash("sha256").update(param).digest("hex") : null);
}

function presentFinding(f: StoredFinding, reg: Registry, now: Date): Record<string, unknown> {
  return {
    finding_id: f.findingId,
    version: f.version,
    question: f.question,
    param: f.param,
    level: f.level,
    status: f.status,
    claim_type: f.claimType,
    value: f.value ?? null,
    statement: f.statement,
    evidence: f.evidenceNos,
    ...(f.subItems ? { sub_items: f.subItems } : {}),
    fresh: findingIsFresh(reg, f, now),
    as_of: f.asOf,
    by: f.layer === "official" ? "official" : "you",
  };
}

function questionFilter(reg: Registry, views: unknown, units: unknown): Set<string> | null {
  const parts: Requirement[] = [];
  if (Array.isArray(views)) {
    for (const id of views) parts.push(closeRequirement(reg, viewRequirement(reg, String(id))));
  }
  if (Array.isArray(units)) {
    for (const id of units) parts.push(requirementOf(reg, [`${String(id)}.*@deep`]));
  }
  return parts.length ? new Set(mergeRequirements(...parts).keys()) : null;
}

function filteredReq(req: Requirement, only: Set<string> | null): Requirement {
  return only ? new Map([...req].filter(([id]) => only.has(id))) : req;
}

const AUTO_DATA_STATUS: Record<string, "ok" | "failed" | "pending" | "not_applicable"> = {
  ok: "ok",
  not_found: "ok",
  reused: "ok",
  not_applicable: "not_applicable",
  failed: "failed",
  cancelled: "failed",
  queued: "pending",
  fetching: "pending",
};

function buildKeyFacts(findings: readonly StoredFinding[]): Record<string, unknown> {
  const latest = new Map<string, StoredFinding>();
  for (const f of findings) {
    if (f.state !== "valid") continue;
    const prev = latest.get(f.question);
    if (!prev || (prev.layer === "official" && f.layer === "private")) {
      latest.set(f.question, f);
    }
  }
  const pick = (q: string) => {
    const f = latest.get(q);
    if (!f) return null;
    return {
      status: f.status,
      claim_type: f.claimType,
      value: f.value,
      statement: f.statement,
      evidence: f.evidenceNos,
      as_of: f.asOf,
    };
  };
  return {
    monthly_visits: pick("traffic.visits"),
    revenue: pick("revenue.fact") ?? pick("revenue.estimate"),
    engine: pick("engine.primary"),
    registered: pick("timeline_data.registered"),
    launch: pick("origin.launch"),
    team_size: pick("team_data.headcount"),
    top_dependency: pick("top_dependency.fact"),
  };
}

function buildScorecard(findings: readonly StoredFinding[]): Record<string, unknown> | null {
  const map: Record<string, string> = {
    "scores.demand": "demand_validation",
    "scores.growth": "growth_validation",
    "scores.entry": "entry_room",
    "scores.playbook": "playbook_learnability",
    "scores.build": "build_ease",
  };
  const out: Record<string, unknown> = {};
  let count = 0;
  for (const [q, dim] of Object.entries(map)) {
    const f = findings.find((x) => x.state === "valid" && x.question === q);
    if (!f) continue;
    count += 1;
    const numeric = typeof f.value === "number" ? f.value : null;
    const sentinel =
      f.value === "undetermined" || f.value === "not_applicable" ? f.value : null;
    out[dim] = {
      rank: numeric,
      sentinel,
      basis: f.statement,
      refs: f.evidenceNos,
    };
  }
  return count > 0 ? out : null;
}

function newTaskId(): string {
  return `task_${randomUUID().replace(/-/g, "").slice(0, 26)}`;
}

// ---- Individual Tool Implementations ----

async function handlePlanTeardown(
  ports: CorePorts,
  reg: Registry,
  args: Record<string, unknown>,
): Promise<McpToolOutcome> {
  const site = requireSite(args.site);
  const hostCaps = args.host as { browser: boolean; subagents: boolean };
  const scoped = normalizeScope(reg, {
    mode: args.mode as string | undefined,
    focus: args.focus as string[] | undefined,
    forceRefreshQuestions: args.force_refresh_questions as string[] | undefined,
  });
  if (!scoped.ok) throw new McpToolError("INVALID_ARGUMENTS", { fields: scoped.problems });
  if (ports.siteResearch.isSiteRestricted && (await ports.siteResearch.isSiteRestricted(site.host))) {
    throw new McpToolError("SITE_RESTRICTED");
  }

  const now = ports.clock.now();
  const [findings, onBoard, prices, balance, open, official] = await Promise.all([
    ports.siteResearch.getFindings(site.host),
    ports.siteResearch.isOnBoard ? ports.siteResearch.isOnBoard(site.host) : Promise.resolve(false),
    ports.billing.priceList(reg),
    ports.billing.balanceUnits(),
    ports.siteResearch.findOpenPlan(site.host),
    ports.siteResearch.officialReportInfo
      ? ports.siteResearch.officialReportInfo(site.host)
      : Promise.resolve({ exists: false, purchased: false, published_at: null, price_credits: null }),
  ]);

  if (!onBoard) {
    const pre = await ports.dataFetcher.precheck(site);
    if (pre.verdict === "unreachable") throw new McpToolError("SITE_UNREACHABLE");
    if (pre.verdict === "restricted") throw new McpToolError("SITE_RESTRICTED");
  }

  const coverage = coverageOf(reg, findings, now);
  const scopeReq = scopeRequirement(reg, scoped.scope, hostCaps);
  const delta = planDelta(reg, scopeReq, (q) => coverage.level(q), {
    forceRefreshQuestions: scoped.scope.forceRefreshQuestions,
  });
  const quote = quotePlan(reg, scopeReq, delta, prices);
  const assignments = planAssignments(reg, delta, hostCaps);

  const range = capRangeUnits(quote);
  let maxUnits = range.max;
  if (args.max_credits !== undefined) {
    const asked = unitsFromCredits(Number(args.max_credits));
    if (asked < range.min || asked > range.max) {
      throw new McpToolError("MAX_CREDITS_OUT_OF_RANGE", {
        min_credits: credits(range.min),
        max_credits: credits(range.max),
      });
    }
    maxUnits = asked;
  }

  const skill = typeof args.skill_version === "string" ? args.skill_version : null;
  const { token, expiresAt } = await ports.billing.issuePlanToken(
    {
      host: site.host,
      scope: scoped.scope,
      hostCaps,
      skillVersion: skill,
      quoteUnits: quote.totalUnits,
      reserveUnits: quote.autoUnits,
      maxUnits,
      pricesVersion: prices.version,
    },
    now,
  );

  const agentQuestions = agentQuestionCount(
    reg,
    mergeRequirements(delta.required, delta.background),
  );
  const effort = hostEffortTokens(
    agentQuestions,
    assignments.filter((a) => a.runner === "subagent").length,
  );

  const notices: McpNotice[] = [];
  const next: McpNextStep[] = [];
  if (!skill) {
    notices.push(notice("SKILL_NOT_INSTALLED"));
    next.push(nextStep("INSTALL_SKILL"));
  }
  if (official.purchased) notices.push(notice("OFFICIAL_REPORT_PURCHASED", "official_report"));
  else if (official.exists) notices.push(notice("OFFICIAL_REPORT_AVAILABLE", "official_report"));
  if (official.exists) next.push(nextStep("READ_OFFICIAL_REPORT", { site: site.host }));
  if (open) {
    notices.push(notice("ACTIVE_PLAN_EXISTS"));
    next.push(nextStep("RESUME_ACTIVE_PLAN", { site: site.host, plan_id: open.id }));
  }
  if (scopeReq.handsOn === "skipped_no_browser") {
    notices.push(notice("HANDS_ON_SKIPPED", "scope.hands_on"));
  }
  if (delta.background.size) {
    notices.push(notice("BACKGROUND_QUESTIONS_ADDED", "scope.background"));
  }
  next.push(nextStep(quote.totalUnits === 0 ? "CONFIRM_FREE_PLAN" : "CONFIRM_AFTER_USER_AGREES"));

  return okOutcome(
    {
      site: site.host,
      on_board: onBoard,
      scope: {
        mode: scoped.scope.mode,
        focus: scoped.scope.focus,
        questions: scopeReq.required.size,
        to_research: delta.required.size,
        reused: delta.reused.length,
        background: delta.background.size,
        hands_on: scopeReq.handsOn,
      },
      assignments_preview: assignments.map((a) => ({
        key: a.key,
        title: a.title,
        units: a.units,
        question_count: a.questions.length,
        method_files: a.methodFiles,
        runner: a.runner,
      })),
      auto_fetched_on_confirm: quote.auto.map((a) => ({
        question: a.question,
        credits: credits(a.units),
        reused: a.reused,
      })),
      agent_triggered_sources: quote.onDemand.map((o) => ({
        question: o.question,
        needs: o.needs,
        after: o.after,
        quote_items: o.quoteItems,
        credits_per_item: credits(o.unitsPerItem),
      })),
      judgments: quote.judgments.map((j) => ({
        judgment: j.judgment,
        level: LEVEL_NAME[j.level],
        credits: credits(j.units),
        reused: j.reused,
      })),
      quote: {
        credits: credits(quote.totalUnits),
        reserve_on_confirm: credits(quote.autoUnits),
        max_credits: credits(maxUnits),
        max_credits_min: credits(range.min),
        max_credits_max: credits(range.max),
        balance_credits: credits(balance),
        enough_balance: balance >= quote.totalUnits,
      },
      host_effort: {
        questions: agentQuestions,
        tokens_low: effort.low,
        tokens_high: effort.high,
      },
      official_report: official,
      plan_token: token,
      plan_token_expires_at: expiresAt.toISOString(),
    },
    { notices, next },
  );
}

const IN_FLIGHT_CONFIRMS = new WeakMap<CorePorts, Map<string, Promise<McpToolOutcome>>>();

function getInFlightConfirms(ports: CorePorts): Map<string, Promise<McpToolOutcome>> {
  let map = IN_FLIGHT_CONFIRMS.get(ports);
  if (!map) {
    map = new Map();
    IN_FLIGHT_CONFIRMS.set(ports, map);
  }
  return map;
}

function outcomeFromExistingPlan(existing: StoredPlan): McpToolOutcome | null {
  if (!isOpenPlanStatus(existing.status)) {
    throw new McpToolError("PLAN_CLOSED", {
      plan_id: existing.id,
      plan_status: existing.status,
    });
  }
  if (existing.confirmResponse) {
    return okOutcome(existing.confirmResponse, { notices: [notice("CACHED_RESULT")] });
  }
  return null;
}

async function handleConfirmTeardownPlan(
  ports: CorePorts,
  reg: Registry,
  args: Record<string, unknown>,
): Promise<McpToolOutcome> {
  const rawAction = args.action === undefined ? "confirm" : args.action;
  const action = typeof rawAction === "string" ? rawAction : "";
  const now = ports.clock.now();

  const fieldRules = new Map<string, { required: string[]; forbidden: string[] }>([
    ["confirm", { required: ["plan_token"], forbidden: ["plan_id", "confirm_code"] }],
    ["complete", { required: ["plan_id"], forbidden: ["plan_token", "confirm_code"] }],
    ["cancel", { required: ["plan_id"], forbidden: ["plan_token", "confirm_code"] }],
    ["raise_cap", { required: ["plan_id", "confirm_code"], forbidden: ["plan_token"] }],
  ]);
  const rule = fieldRules.get(action);
  if (!rule) {
    throw new McpToolError("INVALID_ARGUMENTS", {
      fields: [{ path: "action", problem: `unknown action \`${String(rawAction)}\`` }],
    });
  }
  const argProblems = [
    ...rule.required
      .filter((f) => typeof args[f] !== "string" || !String(args[f]).trim())
      .map((f) => ({ path: f, problem: `required when action is \`${action}\`` })),
    ...rule.forbidden
      .filter((f) => args[f] !== undefined)
      .map((f) => ({ path: f, problem: `not used when action is \`${action}\`` })),
  ];
  if (argProblems.length) {
    throw new McpToolError("INVALID_ARGUMENTS", { fields: argProblems });
  }

  if (action === "complete") {
    const planId = String(args.plan_id);
    const plan = await ports.siteResearch.findPlanById(planId);
    if (!plan) throw new McpToolError("PLAN_NOT_FOUND", { plan_id: planId });
    if (plan.status === "completed") {
      return okOutcome(
        {
          status: "completed",
          plan_id: plan.id,
          spent_credits: credits(plan.spentUnits),
          released_credits: 0,
        },
        { notices: [notice("CACHED_RESULT")] },
      );
    }
    if (!isOpenPlanStatus(plan.status)) {
      throw new McpToolError("PLAN_CLOSED", { plan_id: plan.id, plan_status: plan.status });
    }
    if (
      plan.status === "collecting" ||
      (plan.status === "awaiting_budget" && plan.collectionFinishedAt === null)
    ) {
      throw new McpToolError("INVALID_ARGUMENTS", {
        fields: [
          {
            path: "plan_id",
            problem:
              "data collection for this plan is still running; wait for it to finish (get_task_result), then complete",
          },
        ],
      });
    }
    const nextState = nextPlanStatus(plan.status, { type: "complete" });
    if (!nextState.ok) {
      throw new McpToolError("PLAN_CLOSED", { plan_id: plan.id, plan_status: plan.status });
    }
    const released = Math.max(0, plan.reservedUnits - plan.spentUnits);
    if (released > 0) await ports.billing.release(plan.id, released);
    await ports.siteResearch.updatePlan(plan.id, {
      status: nextState.status,
      reservedUnits: 0,
      closedAt: now.toISOString(),
    });
    return okOutcome({
      status: "completed",
      plan_id: plan.id,
      spent_credits: credits(plan.spentUnits),
      released_credits: credits(released),
    });
  }

  if (action === "cancel") {
    const planId = String(args.plan_id ?? "");
    const plan = await ports.siteResearch.findPlanById(planId);
    if (!plan) throw new McpToolError("PLAN_NOT_FOUND", { plan_id: planId });
    const nextState = nextPlanStatus(plan.status, { type: "cancel" });
    if (!nextState.ok) {
      throw new McpToolError("PLAN_CLOSED", { plan_id: plan.id, plan_status: plan.status });
    }
    const released = Math.max(0, plan.reservedUnits - plan.spentUnits);
    if (released > 0) await ports.billing.release(plan.id, released);
    await ports.siteResearch.updatePlan(plan.id, {
      status: nextState.status,
      reservedUnits: plan.spentUnits,
      closedAt: now.toISOString(),
    });
    return okOutcome({
      status: "cancelled",
      plan_id: plan.id,
      spent_credits: credits(plan.spentUnits),
      released_credits: credits(released),
    });
  }

  if (action === "raise_cap") {
    const planId = String(args.plan_id ?? "");
    const code = String(args.confirm_code ?? "");
    const plan = await ports.siteResearch.findPlanById(planId);
    if (!plan) throw new McpToolError("PLAN_NOT_FOUND", { plan_id: planId });
    if (!isOpenPlanStatus(plan.status)) {
      throw new McpToolError("PLAN_CLOSED", { plan_id: plan.id, plan_status: plan.status });
    }
    const verified = await ports.billing.verifyCapCode(plan.id, code, now);
    if (!verified.ok) throw new McpToolError("CONFIRM_CODE_INVALID");
    const nextState = nextPlanStatus(plan.status, {
      type: "cap_raised",
      collectionDone: plan.collectionFinishedAt !== null,
    });
    const status = nextState.ok ? nextState.status : plan.status;
    await ports.siteResearch.updatePlan(plan.id, { maxUnits: verified.newMaxUnits, status });
    const balance = await ports.billing.balanceUnits();
    return okOutcome({
      status: "cap_raised",
      plan_id: plan.id,
      spent_credits: credits(plan.spentUnits),
      max_credits: credits(verified.newMaxUnits),
      balance_credits: credits(balance),
    });
  }

  const token = String(args.plan_token ?? "");
  const verified = await ports.billing.verifyPlanToken(token, now);
  if (!verified.ok) throw new McpToolError(verified.code);
  const payload = verified.payload;

  const inFlightMap = getInFlightConfirms(ports);
  const inFlight = inFlightMap.get(payload.jti);
  if (inFlight) {
    await inFlight.catch(() => undefined);
    const settled = await ports.siteResearch.findPlanByJti(payload.jti);
    if (settled) {
      const replay = outcomeFromExistingPlan(settled);
      if (replay) return replay;
    }
  }

  const runConfirm = (async () => {
    const existingByJti = await ports.siteResearch.findPlanByJti(payload.jti);
    if (existingByJti) {
      const replay = outcomeFromExistingPlan(existingByJti);
      if (replay) return replay;
    }
    return executeConfirmPlan(ports, reg, args, payload, now);
  })();
  inFlightMap.set(payload.jti, runConfirm);
  try {
    return await runConfirm;
  } finally {
    if (inFlightMap.get(payload.jti) === runConfirm) {
      inFlightMap.delete(payload.jti);
    }
  }
}

async function executeConfirmPlan(
  ports: CorePorts,
  reg: Registry,
  args: Record<string, unknown>,
  payload: PlanTokenPayload,
  now: Date,
): Promise<McpToolOutcome> {
  if (ports.siteResearch.isSiteRestricted && (await ports.siteResearch.isSiteRestricted(payload.host))) {
    throw new McpToolError("SITE_RESTRICTED");
  }

  const existingOpen = await ports.siteResearch.findOpenPlan(payload.host);
  if (existingOpen) {
    throw new McpToolError("PLAN_ALREADY_ACTIVE", {
      plan_id: existingOpen.id,
      site: payload.host,
    });
  }

  const scoped = normalizeScope(reg, {
    mode: payload.scope.mode ?? undefined,
    focus: payload.scope.focus,
    forceRefreshQuestions: payload.scope.forceRefreshQuestions,
  });
  if (!scoped.ok) throw new McpToolError("INVALID_ARGUMENTS", { fields: scoped.problems });

  const [findings, prices, balance] = await Promise.all([
    ports.siteResearch.getFindings(payload.host),
    ports.billing.priceList(reg),
    ports.billing.balanceUnits(),
  ]);
  const coverage = coverageOf(reg, findings, now);
  const scopeReq = scopeRequirement(reg, scoped.scope, payload.hostCaps);
  const delta = planDelta(reg, scopeReq, (q) => coverage.level(q), {
    forceRefreshQuestions: scoped.scope.forceRefreshQuestions,
  });
  const quote = quotePlan(reg, scopeReq, delta, prices);
  const assignments = planAssignments(reg, delta, payload.hostCaps);

  if (quote.totalUnits > payload.quoteUnits) {
    const freshRange = capRangeUnits(quote);
    const freshCap = Math.min(payload.maxUnits, freshRange.max);
    const refreshed = await ports.billing.issuePlanToken(
      {
        host: payload.host,
        scope: scoped.scope,
        hostCaps: payload.hostCaps,
        quoteUnits: quote.totalUnits,
        reserveUnits: quote.autoUnits,
        maxUnits: Math.max(freshRange.min, freshCap),
        pricesVersion: prices.version,
        skillVersion: payload.skillVersion,
      },
      now,
    );
    throw new McpToolError("QUOTE_CHANGED", {
      plan_token: refreshed.token,
      plan_token_expires_at: refreshed.expiresAt.toISOString(),
      quoted_credits: credits(payload.quoteUnits),
      new_credits: credits(quote.totalUnits),
    });
  }

  const range = capRangeUnits(quote);
  let maxUnits = Math.min(payload.maxUnits, range.max);
  if (args.max_credits !== undefined) {
    const asked = unitsFromCredits(Number(args.max_credits));
    if (asked < range.min || asked > maxUnits) {
      throw new McpToolError("MAX_CREDITS_OUT_OF_RANGE", {
        min_credits: credits(range.min),
        max_credits: credits(maxUnits),
      });
    }
    maxUnits = asked;
  }

  if (balance < quote.autoUnits) {
    throw new McpToolError("INSUFFICIENT_CREDITS", {
      required_credits: credits(quote.autoUnits),
      balance_credits: credits(balance),
    });
  }

  const planId = randomUUID();
  const taskId = newTaskId();
  if (quote.autoUnits > 0) await ports.billing.reserve(planId, quote.autoUnits);

  const responseValue: Record<string, unknown> = {
    status: "collecting",
    plan_id: planId,
    site: payload.host,
    mode: scoped.scope.mode,
    task_id: taskId,
    retry_after_seconds: 1,
    eta_seconds: 5,
    to_research: delta.required.size,
    assignments: assignments.map((a) => ({
      assignment_id: a.key,
      title: a.title,
      units: a.units,
      questions: a.questions,
      method_files: a.methodFiles,
      runner: a.runner,
    })),
    agent_triggered_sources: quote.onDemand.map((o) => ({
      question: o.question,
      needs: o.needs,
      after: o.after,
      quote_items: o.quoteItems,
      credits_per_item: credits(o.unitsPerItem),
    })),
    reserved_credits: credits(quote.autoUnits),
    max_credits: credits(maxUnits),
    balance_credits: credits(Math.max(0, balance - quote.autoUnits)),
  };

  const plan: StoredPlan = {
    id: planId,
    host: payload.host,
    tokenJti: payload.jti,
    status: "collecting",
    mode: scoped.scope.mode,
    focus: scoped.scope.focus,
    hostCaps: payload.hostCaps,
    skillVersion: payload.skillVersion,
    registryVersion: reg.version,
    pricesVersion: prices.version,
    quoteUnits: quote.totalUnits,
    reservedUnits: quote.autoUnits,
    maxUnits,
    spentUnits: 0,
    scope: {
      required: levelsRecord(scopeReq.required),
      background: levelsRecord(scopeReq.background),
      not_tested: levelsRecord(scopeReq.notTested),
      assignments,
    },
    taskId,
    confirmResponse: responseValue,
    collectionFinishedAt: null,
    createdAt: now.toISOString(),
    closedAt: null,
  };
  try {
    await ports.siteResearch.createPlan(plan);
  } catch (err) {
    // Handle cross-process races where another caller persisted the same token_jti first.
    const raced = await ports.siteResearch.findPlanByJti(payload.jti);
    if (raced) {
      if (quote.autoUnits > 0) await ports.billing.release(planId, quote.autoUnits);
      const replay = outcomeFromExistingPlan(raced);
      if (replay) return replay;
    }
    throw err;
  }

  const planSources: StoredPlanSource[] = quote.auto.map((a) => ({
    planId,
    question: a.question,
    priceUnits: a.units,
    status: a.reused ? "reused" : "queued",
    asOf: null,
    error: null,
  }));
  await ports.siteResearch.upsertPlanSources(planId, planSources);

  // Run automatic source collection and finalize task state cleanly.
  const toCollect = quote.auto.filter((a) => !a.reused).map((a) => a.question);
  const site = requireSite(payload.host);
  const asOfToday = now.toISOString().slice(0, 10);
  try {
    const batch = await ports.dataFetcher.collectAuto(site, toCollect);
    if (batch.admissionRejected) {
      if (quote.autoUnits > 0) await ports.billing.release(planId, quote.autoUnits);
      await ports.siteResearch.updatePlan(planId, {
        status: "not_accepted",
        reservedUnits: 0,
        closedAt: ports.clock.now().toISOString(),
      });
      await ports.siteResearch.saveTask({
        id: taskId,
        tool: "confirm_teardown_plan",
        status: "failed",
        error: {
          code: "SITE_NOT_ACCEPTED",
          retryable: false,
          message: batch.admissionRejected,
        },
        createdAt: now.toISOString(),
      });
    } else {
      let spent = 0;
      const byQ = new Map(batch.items.map((item) => [item.question, item]));
      const resultsOut: Array<{ question: string; status: string }> = [];
      for (const src of planSources) {
        if (src.status === "reused") {
          resultsOut.push({ question: src.question, status: "reused" });
          continue;
        }
        const item = byQ.get(src.question);
        if (!item || item.status === "failed") {
          await ports.siteResearch.updatePlanSource(planId, src.question, {
            status: "failed",
            error: item?.error ?? "source unavailable",
          });
          resultsOut.push({ question: src.question, status: "failed" });
          continue;
        }
        const evRows = item.evidence?.length
          ? await ports.siteResearch.storeEvidence(payload.host, item.evidence)
          : [];
        if (item.panel) await ports.siteResearch.savePanel(payload.host, item.panel.block, item.panel.data);
        const statusMap = {
          ok: "supported",
          not_found: "not_found",
          not_applicable: "not_applicable",
        } as const;
        await ports.siteResearch.writeFinding(payload.host, {
          layer: "private",
          findingId: dataFindingId(src.question, null),
          question: src.question,
          param: null,
          level: "quick",
          status: statusMap[item.status],
          state: "valid",
          claimType: item.status === "ok" ? (item.claimType ?? "verified") : null,
          value: item.status === "ok" ? (item.value ?? null) : null,
          statement: item.statement ?? `${src.question}: ${item.status}`,
          subItems: null,
          extra: item.asOf ? { data_as_of: item.asOf } : null,
          evidenceNos: evRows.map((e) => e.no),
          source: "local",
          planId,
          assignmentId: null,
          asOf: asOfToday,
          registryVersion: reg.version,
        });
        await ports.siteResearch.updatePlanSource(planId, src.question, {
          status: item.status,
          asOf: asOfToday,
        });
        if (item.status === "ok" || item.status === "not_found") {
          spent += src.priceUnits;
        }
        resultsOut.push({ question: src.question, status: item.status });
      }
      const released = Math.max(0, quote.autoUnits - spent);
      if (released > 0) await ports.billing.release(planId, released);
      const finishedAt = ports.clock.now().toISOString();
      await ports.siteResearch.updatePlan(planId, {
        status: "active",
        spentUnits: spent,
        reservedUnits: 0,
        collectionFinishedAt: finishedAt,
      });
      await ports.siteResearch.saveTask({
        id: taskId,
        tool: "confirm_teardown_plan",
        status: "done",
        result: {
          plan_id: planId,
          site: payload.host,
          status: "active",
          sources: resultsOut,
          spent_credits: credits(spent),
        },
        createdAt: now.toISOString(),
      });
    }
  } catch (error) {
    if (quote.autoUnits > 0) await ports.billing.release(planId, quote.autoUnits);
    await ports.siteResearch.updatePlan(planId, {
      status: "active",
      reservedUnits: 0,
      collectionFinishedAt: ports.clock.now().toISOString(),
    });
    await ports.siteResearch.saveTask({
      id: taskId,
      tool: "confirm_teardown_plan",
      status: "done",
      result: {
        plan_id: planId,
        site: payload.host,
        status: "active",
        error: error instanceof Error ? error.message : String(error),
      },
      createdAt: now.toISOString(),
    });
  }

  const next: McpNextStep[] = [nextStep("CHECK_TASK", { task_id: taskId })];
  if (assignments.length) {
    next.push(nextStep("DISPATCH_ASSIGNMENTS", { plan_id: planId }));
  }
  return okOutcome(responseValue, { next });
}

async function handleGetSiteResearch(
  ports: CorePorts,
  reg: Registry,
  args: Record<string, unknown>,
): Promise<McpToolOutcome> {
  const site = requireSite(args.site);
  const now = ports.clock.now();
  let plan: StoredPlan | null = null;
  if (typeof args.plan_id === "string") {
    plan = await ports.siteResearch.findPlanById(args.plan_id);
    if (!plan || plan.host !== site.host) {
      throw new McpToolError("PLAN_NOT_FOUND", { plan_id: args.plan_id.slice(0, 64) });
    }
  } else {
    plan = await ports.siteResearch.findOpenPlan(site.host);
  }
  const findings = (await ports.siteResearch.getFindings(site.host)).filter((f) => f.state === "valid");
  const coverage = coverageOf(reg, findings, now);
  const only = questionFilter(reg, args.views, args.units);
  const planTarget = plan ? requirementFrom(plan.scope.required) : null;
  const target = filteredReq(
    planTarget ?? closeRequirement(reg, viewRequirement(reg, "complete")),
    only,
  );
  const notTested = plan ? filteredReq(requirementFrom(plan.scope.not_tested), only) : new Map();

  const splitGaps = (req: Requirement) => {
    const miss: Requirement = new Map();
    const exp: Requirement = new Map();
    let done = 0;
    for (const [id, level] of req) {
      if (coverage.level(id) >= level) done += 1;
      else if (coverage.staleLevel(id) >= level) exp.set(id, level);
      else miss.set(id, level);
    }
    return { done, missing: miss, expired: exp };
  };
  const { done: answered, missing, expired } = splitGaps(target);
  const planGaps =
    planTarget && only ? splitGaps(planTarget) : { done: answered, missing, expired };

  const sources = plan ? await ports.siteResearch.getPlanSources(plan.id) : [];
  const shownSources = sources.filter((s) => !only || only.has(s.question));

  const value: Record<string, unknown> = {
    site: site.host,
    plan: plan
      ? {
          plan_id: plan.id,
          status: plan.status,
          mode: plan.mode,
          spent_credits: credits(plan.spentUnits),
          reserved_credits: credits(plan.reservedUnits),
          max_credits: credits(plan.maxUnits),
          collection: {
            done: sources.filter(
              (s) => AUTO_DATA_STATUS[s.status] === "ok" || s.status === "not_applicable",
            ).length,
            failed: sources.filter((s) => AUTO_DATA_STATUS[s.status] === "failed").length,
            pending: sources.filter((s) => AUTO_DATA_STATUS[s.status] === "pending").length,
          },
        }
      : null,
    coverage: {
      required: target.size,
      answered,
      missing: refsOf(reg, missing),
      expired: refsOf(reg, expired),
      not_tested: refsOf(reg, notTested),
    },
    auto_data: [...shownSources]
      .sort((a, b) => reg.questions.get(a.question)!.order - reg.questions.get(b.question)!.order)
      .map((s) => ({
        question: s.question,
        status: AUTO_DATA_STATUS[s.status] ?? "failed",
        as_of: s.asOf,
      })),
    next_cursor: null,
  };

  if (args.detail === "findings") {
    const offset = typeof args.cursor === "string" ? decodeCursor(args.cursor) : 0;
    if (offset === null) {
      throw new McpToolError("INVALID_ARGUMENTS", {
        fields: [{ path: "cursor", problem: "not a cursor this server returned" }],
      });
    }
    const limit = typeof args.limit === "number" ? args.limit : 20;
    const readable = only ? readableQuestions(reg, only) : null;
    const list = findings
      .filter((f) => reg.questions.has(f.question) && (!readable || readable.has(f.question)))
      .sort(
        (a, b) =>
          reg.questions.get(a.question)!.order - reg.questions.get(b.question)!.order ||
          (a.layer === b.layer ? 0 : a.layer === "official" ? -1 : 1) ||
          (a.param ?? "").localeCompare(b.param ?? ""),
      );
    const pageItems = list.slice(offset, offset + limit);
    value.findings = pageItems.map((f) => presentFinding(f, reg, now));
    value.next_cursor = offset + limit < list.length ? encodeCursor(offset + limit) : null;
  }

  const next: McpNextStep[] = [];
  if (plan) {
    if (plan.status === "collecting" && plan.taskId) {
      next.push(nextStep("CHECK_TASK", { task_id: plan.taskId }));
    }
    if (isOpenPlanStatus(plan.status)) {
      const isHostAnswerable = (id: string) => {
        const q = reg.questions.get(id);
        return !!q && AGENT_KINDS.has(q.kind);
      };
      const isOnDemandData = (id: string) => {
        const q = reg.questions.get(id);
        return !!q && q.kind === "data" && q.fetchMode === "on_demand";
      };
      if ([...missing.keys(), ...expired.keys()].some(isHostAnswerable)) {
        next.push(nextStep("RECORD_MISSING_QUESTIONS", { plan_id: plan.id }));
      }
      const readyJ = judgmentsReadyToRun(reg, plan.scope.required, coverage, only);
      const runnableReady: typeof readyJ = [];
      for (const item of readyJ) {
        const runs = await ports.siteResearch.countJudgmentRuns(plan.id, item.unit);
        if (runs.succeeded < JUDGMENT_RUNS_LIMIT && runs.failed < JUDGMENT_FAILURES_LIMIT) {
          runnableReady.push(item);
          next.push(
            nextStep("RUN_JUDGMENT", {
              plan_id: plan.id,
              judgment: item.unit,
              level: LEVEL_NAME[item.level],
            }),
          );
        }
      }
      let hasPlanReadyJudgments = runnableReady.length > 0;
      if (!hasPlanReadyJudgments && only) {
        for (const item of judgmentsReadyToRun(reg, plan.scope.required, coverage)) {
          const runs = await ports.siteResearch.countJudgmentRuns(plan.id, item.unit);
          if (runs.succeeded < JUDGMENT_RUNS_LIMIT && runs.failed < JUDGMENT_FAILURES_LIMIT) {
            hasPlanReadyJudgments = true;
            break;
          }
        }
      }
      const planOpen = [...planGaps.missing.keys(), ...planGaps.expired.keys()];
      const hasPending =
        hasPlanReadyJudgments ||
        planOpen.some((id) => isHostAnswerable(id) || isOnDemandData(id));
      if (plan.collectionFinishedAt !== null && !hasPending) {
        if (plan.mode === null) {
          next.push(nextStep("COMPLETE_PLAN", { action: "complete", plan_id: plan.id }));
        } else {
          next.push(nextStep("WRITE_FIGURES_FIRST", { plan_id: plan.id, dry_run: true }));
        }
      }
    } else if (missing.size || expired.size) {
      next.push(nextStep("REPLAN", { site: site.host }));
    }
  }
  return okOutcome(value, next.length ? { next } : {});
}

async function handleRecordFindings(
  ports: CorePorts,
  reg: Registry,
  args: Record<string, unknown>,
): Promise<McpToolOutcome> {
  const planId = String(args.plan_id ?? "");
  const assignmentId = String(args.assignment_id ?? "");
  const evidenceInputs = (Array.isArray(args.evidence) ? args.evidence : []) as Array<
    Record<string, unknown>
  >;
  const findingInputs = (Array.isArray(args.findings) ? args.findings : []) as FindingInput[];

  if (!evidenceInputs.length && !findingInputs.length) {
    throw new McpToolError("INVALID_ARGUMENTS", {
      fields: [{ path: "findings", problem: "provide at least one evidence item or finding" }],
    });
  }

  const plan = await ports.siteResearch.findPlanById(planId);
  if (!plan) throw new McpToolError("PLAN_NOT_FOUND", { plan_id: planId });
  if (!isOpenPlanStatus(plan.status)) {
    throw new McpToolError("PLAN_CLOSED", { plan_id: plan.id, plan_status: plan.status });
  }

  const assignment = plan.scope.assignments.find((a) => a.key === assignmentId);
  if (!assignment) {
    throw new McpToolError("ASSIGNMENT_MISMATCH", {
      assignment_id: assignmentId,
      allowed_assignments: plan.scope.assignments.map((a) => a.key),
    });
  }
  const assignmentQuestions = new Set(assignment.questions.map((ref) => ref.split("@")[0]!));
  const planQuestions = new Set([
    ...Object.keys(plan.scope.required),
    ...Object.keys(plan.scope.background),
  ]);
  for (const f of findingInputs) {
    if (planQuestions.has(f.question) && !assignmentQuestions.has(f.question)) {
      throw new McpToolError("ASSIGNMENT_MISMATCH", {
        assignment_id: assignmentId,
        question: f.question,
      });
    }
  }

  // Reject duplicate refs in the same evidence batch so one ref cannot mask another.
  const seenRefs = new Set<string>();
  const dupRefProblems: Array<{ path: string; problem: string }> = [];
  evidenceInputs.forEach((rawEv, idx) => {
    const ref = String(rawEv.ref ?? "");
    if (seenRefs.has(ref)) {
      dupRefProblems.push({ path: `evidence[${idx}].ref`, problem: `duplicate ref "${ref}" in batch` });
    }
    seenRefs.add(ref);
  });
  if (dupRefProblems.length) {
    throw new McpToolError("INVALID_ARGUMENTS", { fields: dupRefProblems });
  }

  const now = ports.clock.now();
  const asOfToday = now.toISOString().slice(0, 10);
  const existingEvidence = await ports.siteResearch.getEvidence(plan.host);
  const evidenceByNo = new Map(existingEvidence.map((e) => [e.no, e]));

  // Verify quotes in batch via QuoteVerifierPort
  const quoteRequests = evidenceInputs
    .filter((e) => e.kind === "quote")
    .map((e) => ({
      ref: String(e.ref),
      url: String(e.url),
      quote: String(e.quote),
    }));
  const verifyResults = quoteRequests.length
    ? await ports.quoteVerifier.verifyQuotes(quoteRequests)
    : [];
  const verifyByRef = new Map(verifyResults.map((r) => [r.ref, r]));

  const refToStored = new Map<string, StoredEvidence>();
  const refRejected = new Map<
    string,
    { reasonCode: "QUOTE_NOT_FOUND" | "SITE_UNREACHABLE" | "INVALID_ARGUMENTS"; detail?: string }
  >();
  const evidenceOut: Array<Record<string, unknown>> = [];
  const notices: McpNotice[] = [];
  let hasUnverified = false;

  const toStore: Array<{ ref: string; item: NewEvidenceInput }> = [];
  for (const rawEv of evidenceInputs) {
    const ref = String(rawEv.ref);
    const kind = rawEv.kind === "observation" ? "observation" : "quote";
    const url = typeof rawEv.url === "string" ? rawEv.url : null;
    if (kind === "quote") {
      const checked = verifyByRef.get(ref);
      if (checked?.status === "rejected") {
        const reasonCode = checked.reasonCode ?? "QUOTE_NOT_FOUND";
        refRejected.set(ref, { reasonCode, detail: checked.detail });
        evidenceOut.push({
          ref,
          evidence_id: null,
          check: "rejected",
          reason_code: reasonCode,
          screenshot: "none",
        });
        continue;
      }
      const checkStatus =
        checked?.status === "host_quoted_unverified" ? "host_quoted_unverified" : "verified";
      if (checkStatus === "host_quoted_unverified") hasUnverified = true;
      toStore.push({
        ref,
        item: {
          kind: "quote",
          url,
          check: checkStatus,
          source: "host",
          line: {
            kind: "quote",
            url,
            quote: rawEv.quote,
            quote_lang: rawEv.quote_lang ?? null,
            source_name: rawEv.source_name ?? null,
            title: checked?.title ?? rawEv.title ?? null,
            published_at: rawEv.published_at ?? null,
            observed_at: asOfToday,
            visibility: "public",
          },
        },
      });
    } else {
      toStore.push({
        ref,
        item: {
          kind: "observation",
          url,
          check: "observation",
          source: "host",
          line: {
            kind: "observation",
            url,
            steps: rawEv.steps ?? [],
            source_name: rawEv.source_name ?? null,
            observed_at: asOfToday,
            visibility: "public",
          },
        },
      });
    }
  }

  if (toStore.length) {
    const stored = await ports.siteResearch.storeEvidence(
      plan.host,
      toStore.map((x) => x.item),
    );
    toStore.forEach((entry, idx) => {
      const ev = stored[idx]!;
      refToStored.set(entry.ref, ev);
      evidenceByNo.set(ev.no, ev);
      evidenceOut.push({
        ref: entry.ref,
        evidence_id: ev.no,
        check: ev.check ?? "verified",
        screenshot: "none",
      });
    });
  }
  if (hasUnverified) notices.push(notice("QUOTE_UNVERIFIED"));

  const currentFindings = (await ports.siteResearch.getFindings(plan.host)).filter((f) => f.state === "valid");
  const candidateFinding = currentFindings.find((f) => f.question === "directions.candidates");
  const candidateIds =
    candidateFinding && Array.isArray(candidateFinding.value)
      ? new Set(
          (candidateFinding.value as Array<{ id?: unknown }>)
            .map((c) => (typeof c.id === "string" ? c.id : ""))
            .filter(Boolean),
        )
      : null;

  const lookupEvidence = (ref: string): EvidenceLookup => {
    const rej = refRejected.get(ref);
    if (rej) return { found: true, rejected: rej.reasonCode, detail: rej.detail };
    const newly = refToStored.get(ref);
    if (newly) return { found: true, kind: newly.kind };
    const existing = evidenceByNo.get(ref);
    if (existing) return { found: true, kind: existing.kind };
    return { found: false };
  };

  const resolveNo = (ref: string): string => refToStored.get(ref)?.no ?? ref;
  const findingsOut: Array<Record<string, unknown>> = [];

  for (const [index, input] of findingInputs.entries()) {
    const q = reg.questions.get(input.question);
    if (!q || !planQuestions.has(input.question)) {
      findingsOut.push({
        finding_id: input.finding_id,
        question: input.question,
        param: input.param ?? null,
        version: null,
        result: "rejected",
        reason_code: "QUESTION_NOT_IN_PLAN",
        problems: [
          {
            path: `findings[${index}].question`,
            problem: `"${input.question}" is not part of this teardown plan`,
          },
        ],
        method_ref: q ? methodRef(q) : null,
      });
      continue;
    }

    const rejections = await ports.siteResearch.countQuestionRejections(plan.id, input.question);
    const verdict = checkFinding(q, input, {
      index,
      rejectionLimitReached: rejections >= REJECTION_LIMIT,
      evidence: lookupEvidence,
      candidateIds,
    });

    if (!verdict.accepted) {
      await ports.siteResearch.writeFinding(plan.host, {
        layer: "private",
        findingId: input.finding_id,
        question: input.question,
        param: input.param ?? null,
        level: input.level,
        status: input.status,
        state: "rejected",
        claimType: input.claim_type ?? null,
        value: input.value ?? null,
        statement: input.statement,
        subItems: input.sub_items ?? null,
        extra: { reason_code: verdict.reasonCode },
        evidenceNos: [],
        source: "host",
        planId: plan.id,
        assignmentId,
        asOf: asOfToday,
        registryVersion: reg.version,
      });
      findingsOut.push({
        finding_id: input.finding_id,
        question: input.question,
        param: input.param ?? null,
        version: null,
        result: "rejected",
        reason_code: verdict.reasonCode,
        problems: verdict.problems,
        method_ref: verdict.methodRef,
      });
      continue;
    }

    const resolvedEvNos = [...new Set((input.evidence ?? []).map(resolveNo))];
    const resolvedSubs = input.sub_items
      ? input.sub_items.map((sub) => ({
          ...sub,
          ...(sub.evidence ? { evidence: [...new Set(sub.evidence.map(resolveNo))] } : {}),
        }))
      : null;
    const saved = await ports.siteResearch.writeFinding(plan.host, {
      layer: "private",
      findingId: input.finding_id,
      question: input.question,
      param: input.param ?? null,
      level: input.level,
      status: input.status,
      state: "valid",
      claimType: input.claim_type ?? null,
      value: input.value ?? null,
      statement: input.statement,
      subItems: resolvedSubs,
      extra: {
        ...(input.derivation ? { derivation: input.derivation } : {}),
        ...(input.search_scope ? { search_scope: input.search_scope } : {}),
        ...(input.reason ? { reason: input.reason } : {}),
        ...(input.event_date ? { event_date: input.event_date } : {}),
      },
      evidenceNos: resolvedEvNos,
      source: "host",
      planId: plan.id,
      assignmentId,
      asOf: asOfToday,
      registryVersion: reg.version,
    });
    findingsOut.push({
      finding_id: saved.findingId,
      question: saved.question,
      param: saved.param,
      version: saved.version,
      result: "accepted",
      reason_code: null,
    });
  }

  const updatedFindings = (await ports.siteResearch.getFindings(plan.host)).filter((f) => f.state === "valid");
  const cov = coverageOf(reg, updatedFindings, now);
  const assignReq = requirementOf(reg, assignment.questions);
  let answered = 0;
  const remaining: string[] = [];
  for (const [id, level] of assignReq) {
    if (cov.level(id) >= level) answered += 1;
    else remaining.push(`${id}@${LEVEL_NAME[level]}`);
  }

  const next: McpNextStep[] = [];
  if (remaining.length) {
    next.push(nextStep("RECORD_MISSING_QUESTIONS", { plan_id: plan.id }));
  } else {
    next.push(nextStep("CHECK_SITE_RESEARCH", { site: plan.host, plan_id: plan.id }));
  }

  return okOutcome(
    {
      status: "done",
      plan_id: plan.id,
      assignment_id: assignmentId,
      evidence: evidenceOut,
      findings: findingsOut,
      progress: {
        done: answered,
        total: assignReq.size,
        missing: remaining,
      },
    },
    { notices, next },
  );
}

async function handleQueryDataSource(
  ports: CorePorts,
  reg: Registry,
  args: Record<string, unknown>,
): Promise<McpToolOutcome> {
  const planId = String(args.plan_id ?? "");
  const question = String(args.question ?? "");
  const rawItems = (Array.isArray(args.items) ? args.items : []) as Array<Record<string, unknown>>;

  const plan = await ports.siteResearch.findPlanById(planId);
  if (!plan) throw new McpToolError("PLAN_NOT_FOUND", { plan_id: planId });
  if (!isOpenPlanStatus(plan.status)) {
    throw new McpToolError("PLAN_CLOSED", { plan_id: plan.id, plan_status: plan.status });
  }

  const paramProblems = checkQueryItems(reg, question, rawItems);
  if (paramProblems.length) {
    throw new McpToolError("INVALID_ARGUMENTS", { fields: paramProblems });
  }

  const normalizedItems = rawItems.map((item, idx) => {
    const res = canonicalParams(item, { normalizeHost });
    if (!res.ok) {
      throw new McpToolError("INVALID_ARGUMENTS", {
        fields: [{ path: `items[${idx}].${res.field}`, problem: res.problem }],
      });
    }
    return res.params;
  });

  const qInfo = reg.questions.get(question)!;
  if (qInfo.maxItems && normalizedItems.length > qInfo.maxItems) {
    throw new McpToolError("SOURCE_ITEM_LIMIT_REACHED", {
      question,
      items_limit: qInfo.maxItems,
    });
  }

  const now = ports.clock.now();
  const prices = await ports.billing.priceList(reg);
  const unitPrice = qInfo.cost === "free" || qInfo.cost === "host" ? 0 : (prices.data[question] ?? 0);
  const estUnits = unitPrice * normalizedItems.length;
  if (plan.spentUnits + estUnits > plan.maxUnits) {
    const proposed = proposedCapUnits(plan.maxUnits, estUnits);
    const cap = await ports.billing.issueCapCode(plan.id, proposed, now);
    await ports.siteResearch.updatePlan(plan.id, { status: "awaiting_budget" });
    throw new McpToolError(
      "PLAN_CAP_REACHED",
      {
        plan_id: plan.id,
        spent_credits: credits(plan.spentUnits),
        max_credits: credits(plan.maxUnits),
        proposed_max_credits: credits(proposed),
        confirm_code: cap.code,
        confirm_code_expires_at: cap.expiresAt.toISOString(),
      },
      [
        nextStep("RAISE_CAP_AFTER_USER_AGREES", {
          plan_id: plan.id,
          action: "raise_cap",
          confirm_code: cap.code,
        }),
      ],
    );
  }

  const site = requireSite(plan.host);
  const results = await ports.dataFetcher.queryOnDemand(site, question, normalizedItems, plan.id);
  const asOfToday = now.toISOString().slice(0, 10);
  let totalCharged = 0;

  const formattedResults = [];
  for (const item of results) {
    const paramsSha = createHash("sha256")
      .update(stableParamsJson(item.params))
      .digest("hex");
    let evidenceId: string | null = null;
    if (item.status === "ok" || item.status === "not_found" || item.status === "not_applicable") {
      const evRows = item.evidence?.length
        ? await ports.siteResearch.storeEvidence(plan.host, item.evidence)
        : [];
      evidenceId = evRows[0]?.no ?? null;
      const findingStatus =
        item.status === "ok"
          ? "supported"
          : item.status === "not_found"
            ? "not_found"
            : "not_applicable";
      await ports.siteResearch.writeFinding(plan.host, {
        layer: "private",
        findingId: dataFindingId(question, paramsSha),
        question,
        param: item.params.host ?? stableParamsJson(item.params),
        level: "quick",
        status: findingStatus,
        state: "valid",
        claimType: item.status === "ok" ? (item.claimType ?? "verified") : null,
        value: item.status === "ok" ? (item.value ?? item.records) : null,
        statement: item.summary,
        subItems: null,
        extra: { params: item.params },
        evidenceNos: evRows.map((e) => e.no),
        source: "local",
        planId: plan.id,
        assignmentId: null,
        asOf: asOfToday,
        registryVersion: reg.version,
      });
      if (item.chargedUnits && item.chargedUnits > 0) {
        totalCharged += item.chargedUnits;
        await ports.billing.charge(plan.id, item.chargedUnits, `q:${plan.id}:${question}:${paramsSha}`);
      }
    }
    const resultStatus =
      item.status === "cached"
        ? "cached"
        : item.status === "failed"
          ? "failed"
          : item.status === "rejected"
            ? "rejected"
            : "ok";
    formattedResults.push({
      item: item.params,
      status: resultStatus,
      charged_credits: credits(item.chargedUnits ?? 0),
      evidence_id: evidenceId,
      summary: item.summary,
      records: item.records,
      total_records: item.records.length,
      next_cursor: null,
      error_code: item.errorCode,
    });
  }

  const newSpent = plan.spentUnits + totalCharged;
  if (totalCharged > 0) await ports.siteResearch.updatePlan(plan.id, { spentUnits: newSpent });
  const planFindings = (await ports.siteResearch.getFindings(plan.host)).filter(
    (f) => f.state === "valid" && f.planId === plan.id && f.question === question,
  );
  const itemsUsed = Math.max(planFindings.length, normalizedItems.length);

  return okOutcome({
    status: "done",
    plan_id: plan.id,
    question,
    results: formattedResults,
    charged_credits: credits(totalCharged),
    plan: {
      spent_credits: credits(newSpent),
      max_credits: credits(plan.maxUnits),
      items_used: itemsUsed,
      items_limit: qInfo.maxItems ?? 100,
    },
  });
}

async function handleRunSiteJudgment(
  ports: CorePorts,
  reg: Registry,
  args: Record<string, unknown>,
): Promise<McpToolOutcome> {
  const planId = String(args.plan_id ?? "");
  const judgment = String(args.judgment ?? "") as JudgmentUnit;
  const levelName = String(args.level ?? "quick") as LevelName;
  const level: Level = levelName === "deep" ? 2 : 1;

  const plan = await ports.siteResearch.findPlanById(planId);
  if (!plan) throw new McpToolError("PLAN_NOT_FOUND", { plan_id: planId });
  if (!isOpenPlanStatus(plan.status)) {
    throw new McpToolError("PLAN_CLOSED", { plan_id: plan.id, plan_status: plan.status });
  }

  const maxLevel = planJudgmentLevel(reg, plan.scope.required, judgment);
  if (!maxLevel || level > maxLevel) {
    const firstQ = [...plannedJudgmentQuestions(reg, plan.scope.required, judgment).keys()][0] ?? `${judgment}.primary`;
    throw new McpToolError("QUESTION_NOT_IN_PLAN", { question: firstQ });
  }

  const now = ports.clock.now();
  const findings = (await ports.siteResearch.getFindings(plan.host)).filter((f) => f.state === "valid");
  const coverage = coverageOf(reg, findings, now);
  const reqInputs = judgmentInputs(reg, judgment, level);
  const missing = missingInputs(reg, reqInputs, coverage);
  if (missing.length) {
    throw new McpToolError(
      "JUDGMENT_INPUTS_MISSING",
      { missing },
      [nextStep("RECORD_MISSING_QUESTIONS", { plan_id: plan.id })],
    );
  }

  const relevantInputs = findings.filter(
    (f) => reqInputs.has(f.question) && findingIsFresh(reg, f, now),
  );
  const inputsSha = inputsShaOf(
    relevantInputs.map((f) => ({ layer: f.layer, finding_id: f.findingId, version: f.version })),
  );

  const cached = await ports.siteResearch.findJudgmentCache(plan.id, judgment, levelName, inputsSha);
  if (cached) {
    return okOutcome(
      {
        status: "done",
        plan_id: plan.id,
        judgment,
        level: levelName,
        reused: true,
        charged_credits: 0,
        findings: cached.map((f) => presentFinding(f, reg, now)),
      },
      { notices: [notice("CACHED_RESULT")] },
    );
  }

  const counts = await ports.siteResearch.countJudgmentRuns(plan.id, judgment);
  if (counts.succeeded >= JUDGMENT_RUNS_LIMIT || counts.failed >= JUDGMENT_FAILURES_LIMIT) {
    throw new McpToolError("JUDGMENT_RUN_LIMIT_REACHED", {
      judgment,
      runs_limit: JUDGMENT_RUNS_LIMIT,
    });
  }

  const [evidence, panels] = await Promise.all([
    ports.siteResearch.getEvidence(plan.host),
    ports.siteResearch.getPanels(plan.host),
  ]);
  const site = requireSite(plan.host);
  const result = await ports.judgmentRunner.runJudgment({
    site,
    planId: plan.id,
    judgment,
    level: levelName,
    inputs: relevantInputs,
    evidence,
    panels,
  });

  if (result.status === "unavailable") {
    await ports.siteResearch.recordJudgmentRun({
      planId: plan.id,
      judgment,
      level: levelName,
      inputsSha,
      status: "failed",
      findingIds: [],
    });
    throw new McpToolError("SERVICE_UNAVAILABLE", undefined, undefined, result.reason);
  }

  const asOfToday = now.toISOString().slice(0, 10);
  const written: StoredFinding[] = [];
  for (const f of result.findings) {
    const saved = await ports.siteResearch.writeFinding(plan.host, {
      layer: "private",
      findingId: judgmentFindingId(f.question, f.param),
      question: f.question,
      param: f.param,
      level: f.level,
      status: f.status,
      state: "valid",
      claimType: f.claimType,
      value: f.value,
      statement: f.statement,
      subItems: null,
      extra: { ...(f.extra ?? {}), inputs_sha: inputsSha },
      evidenceNos: f.evidenceNos,
      source: "judgment",
      planId: plan.id,
      assignmentId: null,
      asOf: asOfToday,
      registryVersion: reg.version,
    });
    written.push(saved);
  }

  const chargedUnits = result.status === "ok" ? (result.chargedUnits ?? 0) : 0;
  if (chargedUnits > 0) {
    await ports.billing.charge(plan.id, chargedUnits, `j:${plan.id}:${judgment}:${levelName}:${inputsSha}`);
    await ports.siteResearch.updatePlan(plan.id, { spentUnits: plan.spentUnits + chargedUnits });
  }
  await ports.siteResearch.recordJudgmentRun({
    planId: plan.id,
    judgment,
    level: levelName,
    inputsSha,
    status: result.status === "not_applicable" ? "not_applicable" : "ok",
    findingIds: written.map((w) => w.findingId),
  });

  return okOutcome({
    status: "done",
    plan_id: plan.id,
    judgment,
    level: levelName,
    reused: false,
    charged_credits: credits(chargedUnits),
    findings: written.map((f) => presentFinding(f, reg, now)),
  });
}

async function handleSaveTeardownReport(
  ports: CorePorts,
  reg: Registry,
  args: Record<string, unknown>,
): Promise<McpToolOutcome> {
  const draft = args as unknown as Draft;
  const dryRun = draft.dry_run === true;
  const language = draft.language ?? DEFAULT_LANGUAGE;

  const plan = await ports.siteResearch.findPlanById(draft.plan_id);
  if (!plan) throw new McpToolError("PLAN_NOT_FOUND", { plan_id: draft.plan_id });

  const sha = draftSha256(draft);
  const existing = await ports.siteResearch.findTeardownByIdempotency(plan.id, draft.idempotency_key);
  if (existing) {
    if (existing.draftSha256 !== sha) {
      throw new McpToolError("INVALID_ARGUMENTS", {
        fields: [{ path: "idempotency_key", problem: "already used for a different draft" }],
      });
    }
    return okOutcome(
      {
        status: "saved",
        plan_id: plan.id,
        teardown_id: existing.id,
        url: ports.siteResearch.teardownUrl
          ? ports.siteResearch.teardownUrl(existing.id, plan.host)
          : `http://127.0.0.1:3478/teardowns/${existing.id}`,
        created_at: existing.createdAt,
        replayed: true,
        spent_credits: credits(plan.spentUnits),
      },
      { notices: [notice("CACHED_RESULT")] },
    );
  }

  if (plan.mode === null) {
    throw new McpToolError("INVALID_ARGUMENTS", {
      fields: [
        {
          path: "plan_id",
          problem:
            "focused plans (without a mode) cannot be saved as a teardown report; complete the plan with confirm_teardown_plan (action `complete`) or plan a `quick`, `find-a-direction`, or `full` teardown to save a report (existing findings are reused)",
        },
      ],
    });
  }
  if (!dryRun && !draft.one_pager) {
    throw new McpToolError("INVALID_ARGUMENTS", {
      fields: [{ path: "one_pager", problem: "required when dry_run is false" }],
    });
  }
  if (!dryRun && plan.status === "not_accepted") {
    throw new McpToolError("PLAN_CLOSED", { plan_id: plan.id, plan_status: plan.status });
  }
  if (!dryRun && (plan.status === "collecting" || (plan.status === "awaiting_budget" && !plan.collectionFinishedAt))) {
    throw new McpToolError("INVALID_ARGUMENTS", {
      fields: [{ path: "plan_id", problem: "cannot save while automatic data collection is still running" }],
    });
  }

  const now = ports.clock.now();
  const [findings, evidence, panels] = await Promise.all([
    ports.siteResearch.getFindings(plan.host),
    ports.siteResearch.getEvidence(plan.host),
    ports.siteResearch.getPanels(plan.host),
  ]);
  const validFindings = findings.filter((f) => f.state === "valid");
  const evidenceByNo = new Map(evidence.map((e) => [e.no, e]));
  const knownEvidenceNos = new Set(evidenceByNo.keys());
  const availableBlocks = new Set(Object.keys(panels));

  const lengthCheck = checkLengths(draft, language);
  const textErrs = textProblems(draft, knownEvidenceNos);
  const shapeErrs = figureShapeProblems(draft.figures ?? []);
  const figRes = resolveFigures(draft, validFindings, evidenceByNo, availableBlocks);

  const errors = [...lengthCheck.hard, ...textErrs, ...shapeErrs, ...figRes.problems];

  const coverage = coverageOf(reg, validFindings, now);
  const required = requirementFrom(plan.scope.required);
  const missing: string[] = [];
  const expired: string[] = [];
  let answered = 0;
  for (const [id, lvl] of required) {
    if (coverage.level(id) >= lvl) answered += 1;
    else if (coverage.staleLevel(id) >= lvl) expired.push(`${id}@${LEVEL_NAME[lvl]}`);
    else missing.push(`${id}@${LEVEL_NAME[lvl]}`);
  }

  const warnings: Array<{ code: string; path: string; problem: string }> = [
    ...lengthCheck.soft.map((w) => ({
      code: w.code ?? "SOFT_LIMIT_EXCEEDED",
      path: w.path,
      problem: w.problem,
    })),
  ];
  if (missing.length || expired.length) {
    warnings.push({
      code: "COVERAGE_GAPS",
      path: "plan_id",
      problem: `${missing.length} missing and ${expired.length} expired required question(s)`,
    });
  }

  const notices: McpNotice[] = [];
  if (lengthCheck.soft.length) notices.push(notice("SOFT_LIMIT_EXCEEDED"));

  if (!dryRun && lengthCheck.hard.length) {
    throw new McpToolError("DRAFT_HARD_LIMIT_EXCEEDED", { violations: lengthCheck.hard });
  }

  const figuresPreview = figRes.resolved.map((f) => {
    const shows: Array<{ label: string; value: string; source?: string }> = [];
    if (f.resolved.cells && f.rows) {
      f.rows.forEach((row, r) => {
        const rowCells = f.resolved.cells?.[r] ?? [];
        rowCells.forEach((cell, c) => {
          if (!cell) return;
          const colLabel = f.columns?.[c] ? `${row.label} (${f.columns[c]})` : row.label;
          shows.push({
            label: colLabel,
            value: cell.display,
            ...(cell.source ? { source: cell.source } : {}),
          });
        });
      });
    }
    if (f.resolved.refs) {
      for (const r of f.resolved.refs) {
        shows.push({
          label: r.ref,
          value: r.display,
          ...(r.source ? { source: r.source } : {}),
        });
      }
    }
    return {
      id: f.id,
      title: f.title,
      shows,
    };
  });

  if (dryRun || errors.length > 0) {
    const figuresOnly = !draft.one_pager && !(draft.chapters?.length);
    const next: McpNextStep[] = [];
    if (errors.length === 0 && !figuresOnly) {
      next.push(nextStep("SAVE_AFTER_CHECK", { plan_id: plan.id, dry_run: false }));
    }
    return okOutcome(
      {
        status: "checked",
        plan_id: plan.id,
        ok: errors.length === 0,
        errors,
        warnings,
        figures: figuresPreview,
        ...(figuresOnly ? {} : { lengths: lengthCheck.lengths }),
      },
      { notices, next },
    );
  }

  const teardownId = randomUUID();
  const cited = [...new Set([...citedNumbers(draft), ...figRes.referencedEvidence])];
  const createdAt = now.toISOString();
  const saved = await ports.siteResearch.saveTeardown({
    id: teardownId,
    host: plan.host,
    planId: plan.id,
    idempotencyKey: draft.idempotency_key,
    draftSha256: sha,
    language,
    mode: plan.mode,
    focus: plan.focus,
    onePager: draft.one_pager!,
    keyFacts: buildKeyFacts(validFindings),
    chapters: draft.chapters ?? [],
    figures: figRes.resolved,
    dataBlocks: panels,
    scorecard: draft.include_scorecard === false ? null : buildScorecard(validFindings),
    coverage: {
      questionsTotal: required.size,
      questionsAnswered: answered,
      units: [...new Set([...required.keys()].map((id) => reg.questions.get(id)!.unit))],
      handsOn: Object.keys(plan.scope.not_tested).length
        ? "skipped_no_browser"
        : [...required.keys()].some((id) => id.startsWith("hands_on."))
          ? "included"
          : "not_in_scope",
      missing,
      expired,
    },
    evidenceNos: cited,
    versions: { registry: reg.version },
    createdAt,
  });

  if (plan.status === "active" || (plan.status === "awaiting_budget" && plan.collectionFinishedAt)) {
    const nextState = nextPlanStatus(plan.status, { type: "complete" });
    if (nextState.ok) {
      const release = Math.max(0, plan.reservedUnits - plan.spentUnits);
      if (release > 0) await ports.billing.release(plan.id, release);
      await ports.siteResearch.updatePlan(plan.id, {
        status: nextState.status,
        reservedUnits: 0,
        closedAt: createdAt,
      });
    }
  }

  const url = ports.siteResearch.teardownUrl
    ? ports.siteResearch.teardownUrl(saved.id, plan.host)
    : `http://127.0.0.1:3478/teardowns/${saved.id}`;
  return okOutcome(
    {
      status: "saved",
      plan_id: plan.id,
      teardown_id: saved.id,
      url,
      created_at: saved.createdAt,
      replayed: false,
      spent_credits: credits(plan.spentUnits),
    },
    { notices, next: [nextStep("SHARE_LINK", { url })] },
  );
}

async function handleGetTaskResult(
  ports: CorePorts,
  args: Record<string, unknown>,
): Promise<McpToolOutcome> {
  const taskId = String(args.task_id ?? "");
  const task = await ports.siteResearch.getTask(taskId);
  if (!task) {
    if (ports.remote?.isConnected()) {
      return ports.remote.callTool("get_task_result", args);
    }
    throw new McpToolError("TASK_NOT_FOUND", { task_id: taskId });
  }
  if (task.status === "pending") {
    return okOutcome({
      status: "pending",
      task_id: task.id,
      retry_after_seconds: 5,
      ...(task.progress ? { progress: task.progress } : {}),
    });
  }
  if (task.status === "failed") {
    return okOutcome({
      status: "failed",
      task_id: task.id,
      tool: task.tool,
      error: task.error ?? {
        code: "INTERNAL_ERROR",
        retryable: true,
        message: "The background task failed",
      },
    });
  }
  return okOutcome({
    status: "done",
    task_id: task.id,
    tool: task.tool,
    result: task.result ?? {},
  });
}

function isSafePlaybookId(id: string): boolean {
  return id.length > 0 && id.length <= 80 && !/[\\/\0]/.test(id) && !id.includes("..");
}

/**
 * Arguments for a playbook call forwarded to the hosted service. Projects live in this runtime's
 * own store, so `project_id` is left out and nothing from the saved project is sent in its place.
 * Every other argument, including a `context_override` the caller passed, is forwarded as given.
 */
function hostedPlaybookArgs(args: Record<string, unknown>): Record<string, unknown> {
  const forwarded = { ...args };
  delete forwarded.project_id;
  return forwarded;
}

function formatPrivatePlaybookSummary(item: StoredPrivatePlaybookSummary): Record<string, unknown> {
  return {
    private_playbook_id: item.privatePlaybookId,
    storage: item.storage,
    title: item.title,
    tags: [...item.tags],
    custom_tags: [...item.customTags],
    summary: item.summary,
    entry_kind: item.entryKind,
    knowledge_status: item.knowledgeStatus,
    evidence_level: item.evidenceLevel,
    conditions: { ...item.conditions },
    best_for: item.bestFor,
    applies_to: item.appliesTo,
    source_urls: [...item.sourceUrls],
    related_ids: [...item.relatedIds],
    first_test_kill_criteria: [...item.firstTestKillCriteria],
    base_version: item.baseVersion,
    archived: item.archived,
    import_key: item.importKey,
    location: item.location,
    updated_at: item.updatedAt,
  };
}

function formatPrivatePlaybookDetail(
  item: StoredPrivatePlaybookDetail,
  includeRevisions: boolean,
  fields?: readonly string[],
): Record<string, unknown> {
  const projectedContent = projectPlaybookContentFields(item.content, fields);
  const bodyMarkdown =
    fields && fields.length > 0
      ? renderPlaybookMarkdown(item.title, item.summary, projectedContent)
      : item.bodyMarkdown;
  return {
    ...formatPrivatePlaybookSummary(item),
    content: projectedContent,
    body_markdown: bodyMarkdown,
    ...(includeRevisions
      ? {
          revisions: (item.revisions ?? []).map((rev) => ({
            version: rev.version,
            title: rev.title,
            custom_tags: [...rev.customTags],
            summary: rev.summary,
            applies_to: rev.appliesTo,
            content: rev.content,
            body_markdown: rev.bodyMarkdown,
            source: rev.source,
            created_at: rev.createdAt,
          })),
        }
      : {}),
  };
}

function safeEntryKind(raw: unknown): PlaybookEntryKind {
  return raw === "claim_check" || raw === "tactic" ? raw : "tactic";
}

function safeKnowledgeStatus(raw: unknown): PlaybookKnowledgeStatus {
  return raw === "draft" || raw === "active" || raw === "contested" || raw === "superseded"
    ? raw
    : "active";
}

function safeEvidenceLevel(raw: unknown): PlaybookEvidenceLevel {
  return raw === "L1" || raw === "L2" || raw === "L3" || raw === "L4" || raw === "L5" ? raw : "L4";
}

function safeCatalogTags(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const norm = normalizePlaybookTagId(item);
    if (norm && !out.includes(norm)) out.push(norm);
    if (out.length >= 3) break;
  }
  return out;
}

function safeConditions(raw: unknown): PlaybookConditions {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const obj = raw as Record<string, unknown>;
  const out: PlaybookConditions = {};
  if (typeof obj.budget === "string") {
    const b = normalizePlaybookBudgetCondition(obj.budget);
    if (b) out.budget = b;
  }
  if (typeof obj.cadence === "string") {
    const c = normalizePlaybookCadenceCondition(obj.cadence);
    if (c) out.cadence = c;
  }
  if (typeof obj.team_size === "string") {
    const t = normalizePlaybookTeamSizeCondition(obj.team_size);
    if (t) out.team_size = t;
  }
  if (typeof obj.time_to_results === "string") {
    const tr = normalizePlaybookTimeToResultsCondition(obj.time_to_results);
    if (tr) out.time_to_results = tr;
  }
  return out;
}

function safeStringArray(raw: unknown): string[] {
  return Array.isArray(raw) ? raw.filter((v): v is string => typeof v === "string") : [];
}

function sanitizeRemotePrivateHit(raw: unknown): PrivatePlaybookSearchHit | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const id = typeof obj.private_playbook_id === "string" ? obj.private_playbook_id.trim() : "";
  const title = typeof obj.title === "string" ? obj.title : "";
  const summary = typeof obj.summary === "string" ? obj.summary : "";
  const updatedAt = typeof obj.updated_at === "string" ? obj.updated_at : "";
  if (!id || !title || !updatedAt) return null;
  const storage = obj.storage === "local" ? "local" : "hosted";
  return {
    private_playbook_id: id,
    storage,
    title,
    tags: safeCatalogTags(obj.tags),
    custom_tags: normalizePrivateCustomTags(safeStringArray(obj.custom_tags)),
    summary,
    entry_kind: safeEntryKind(obj.entry_kind),
    knowledge_status: safeKnowledgeStatus(obj.knowledge_status),
    evidence_level: safeEvidenceLevel(obj.evidence_level),
    conditions: safeConditions(obj.conditions),
    best_for: typeof obj.best_for === "string" && obj.best_for.trim() ? obj.best_for.trim() : null,
    source_urls: safeStringArray(obj.source_urls),
    related_ids: safeStringArray(obj.related_ids),
    updated_at: updatedAt,
  };
}

function sanitizeRemotePrivateSummary(raw: unknown): Record<string, unknown> | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const id = typeof obj.private_playbook_id === "string" ? obj.private_playbook_id.trim() : "";
  const title = typeof obj.title === "string" ? obj.title : "";
  const summary = typeof obj.summary === "string" ? obj.summary : "";
  const updatedAt = typeof obj.updated_at === "string" ? obj.updated_at : "";
  const baseVersion =
    typeof obj.base_version === "number" && Number.isInteger(obj.base_version) && obj.base_version >= 1
      ? obj.base_version
      : 1;
  if (!id || !title || !updatedAt) return null;
  const storage = obj.storage === "local" ? "local" : "hosted";
  return {
    private_playbook_id: id,
    storage,
    title,
    tags: safeCatalogTags(obj.tags),
    custom_tags: normalizePrivateCustomTags(safeStringArray(obj.custom_tags)),
    summary,
    entry_kind: safeEntryKind(obj.entry_kind),
    knowledge_status: safeKnowledgeStatus(obj.knowledge_status),
    evidence_level: safeEvidenceLevel(obj.evidence_level),
    conditions: safeConditions(obj.conditions),
    best_for: typeof obj.best_for === "string" && obj.best_for.trim() ? obj.best_for.trim() : null,
    ...(obj.applies_to && typeof obj.applies_to === "object" && !Array.isArray(obj.applies_to)
      ? { applies_to: obj.applies_to }
      : {}),
    source_urls: safeStringArray(obj.source_urls),
    related_ids: safeStringArray(obj.related_ids),
    first_test_kill_criteria: safeStringArray(obj.first_test_kill_criteria),
    base_version: baseVersion,
    archived: obj.archived === true,
    import_key: typeof obj.import_key === "string" ? obj.import_key : null,
    location: typeof obj.location === "string" ? obj.location : null,
    updated_at: updatedAt,
  };
}

function sanitizeRemoteAuditReport(raw: unknown): PlaybookAuditReport | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.total_playbooks !== "number") return null;
  const issues = Array.isArray(obj.issues)
    ? obj.issues
        .filter((i): i is Record<string, unknown> => Boolean(i) && typeof i === "object" && !Array.isArray(i))
        .map((i) => ({
          playbook_id: String(i.playbook_id ?? ""),
          code: String(i.code ?? ""),
          path: String(i.path ?? ""),
          message: String(i.message ?? ""),
        }))
    : [];
  return {
    ok: obj.ok === true && issues.length === 0,
    total_playbooks: Number(obj.total_playbooks) || 0,
    active_count: Number(obj.active_count) || 0,
    draft_count: Number(obj.draft_count) || 0,
    contested_count: Number(obj.contested_count) || 0,
    superseded_count: Number(obj.superseded_count) || 0,
    archived_count: Number(obj.archived_count) || 0,
    contested_ids: safeStringArray(obj.contested_ids),
    stale_ids: safeStringArray(obj.stale_ids),
    high_inference_ids: safeStringArray(obj.high_inference_ids),
    superseded_ids: safeStringArray(obj.superseded_ids),
    issues,
  };
}

function mergeAuditReports(
  a: PlaybookAuditReport,
  b: PlaybookAuditReport,
): PlaybookAuditReport {
  const uniq = (x: readonly string[], y: readonly string[]) => Array.from(new Set([...x, ...y]));
  const issues = [...a.issues, ...b.issues];
  return {
    ok: a.ok && b.ok && issues.length === 0,
    total_playbooks: a.total_playbooks + b.total_playbooks,
    active_count: a.active_count + b.active_count,
    draft_count: a.draft_count + b.draft_count,
    contested_count: a.contested_count + b.contested_count,
    superseded_count: a.superseded_count + b.superseded_count,
    archived_count: a.archived_count + b.archived_count,
    contested_ids: uniq(a.contested_ids, b.contested_ids),
    stale_ids: uniq(a.stale_ids, b.stale_ids),
    high_inference_ids: uniq(a.high_inference_ids, b.high_inference_ids),
    superseded_ids: uniq(a.superseded_ids, b.superseded_ids),
    issues,
  };
}

async function resolveLocalRelatedPlaybooks(
  ports: CorePorts,
  related: ReadonlyArray<{ id: string; why: string }>,
): Promise<Array<Record<string, unknown>>> {
  if (related.length === 0) return [];
  const privateList = ports.privatePlaybooks
    ? await ports.privatePlaybooks.listPrivatePlaybooks({
        includeArchived: true,
        includeSuperseded: true,
      })
    : [];
  const byPrivateId = new Map(privateList.map((p) => [p.privatePlaybookId, p]));
  const out: Array<Record<string, unknown>> = [];
  for (const rel of related) {
    const priv = byPrivateId.get(rel.id);
    if (priv) {
      out.push({
        id: priv.privatePlaybookId,
        storage: priv.storage,
        title: priv.title,
        summary: priv.summary,
        tags: [...priv.tags],
        knowledge_status: priv.knowledgeStatus,
        evidence_level: priv.evidenceLevel,
        why: rel.why,
      });
      continue;
    }
    if (ports.playbooks) {
      const local = await ports.playbooks.getLocalPlaybook(rel.id);
      if (local) {
        out.push({
          id: local.playbookId,
          storage: "local",
          title: local.title,
          summary: local.summary,
          tags: [...local.tags],
          knowledge_status: local.knowledgeStatus,
          evidence_level: local.evidenceLevel,
          why: rel.why,
        });
      }
    }
  }
  return out;
}

function compareIsoDesc(a: string, b: string): number {
  const ta = Date.parse(a);
  const tb = Date.parse(b);
  if (Number.isFinite(ta) && Number.isFinite(tb) && ta !== tb) {
    return tb - ta;
  }
  if (b !== a) return b < a ? -1 : 1;
  return 0;
}

function comparePrivateItemsDesc(
  a: { updated_at: string; private_playbook_id: string },
  b: { updated_at: string; private_playbook_id: string },
): number {
  const timeCmp = compareIsoDesc(a.updated_at, b.updated_at);
  if (timeCmp !== 0) return timeCmp;
  return a.private_playbook_id.localeCompare(b.private_playbook_id);
}

function extractMcpNextSteps(raw: unknown): McpNextStep[] {
  if (!Array.isArray(raw)) return [];
  const out: McpNextStep[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
    const obj = entry as Record<string, unknown>;
    if (typeof obj.hint !== "string" || !obj.hint.trim()) continue;
    if (typeof obj.message !== "string") continue;
    out.push({
      hint: obj.hint,
      tool: typeof obj.tool === "string" ? obj.tool : null,
      message: obj.message,
      ...(obj.args && typeof obj.args === "object" && !Array.isArray(obj.args)
        ? { args: obj.args as Record<string, unknown> }
        : {}),
    });
  }
  return out;
}

function extractMcpNotices(raw: unknown): McpNotice[] {
  if (!Array.isArray(raw)) return [];
  const out: McpNotice[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
    const obj = entry as Record<string, unknown>;
    if (typeof obj.code !== "string" || !obj.code.trim()) continue;
    if (typeof obj.message !== "string") continue;
    out.push({
      code: obj.code,
      message: obj.message,
      ...(typeof obj.path === "string" ? { path: obj.path } : {}),
    });
  }
  return out;
}

const PRIVATE_PLAYBOOKS_MIN_CONTRACT_VERSION = "1.5.0";
const MAX_HYBRID_CURSOR_LENGTH = 512;
const CONTRACT_SEMVER_RE =
  /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;

function isContractVersionBelow(
  rawVersion: string | null | undefined,
  minVersion: string,
): boolean {
  if (typeof rawVersion !== "string" || !rawVersion.trim()) return false;
  const a = CONTRACT_SEMVER_RE.exec(rawVersion.trim());
  const b = CONTRACT_SEMVER_RE.exec(minVersion.trim());
  if (!a || !b) return false;
  const aNums = [Number(a[1]), Number(a[2]), Number(a[3])] as const;
  const bNums = [Number(b[1]), Number(b[2]), Number(b[3])] as const;
  for (let i = 0; i < 3; i += 1) {
    if (aNums[i]! !== bNums[i]!) return aNums[i]! < bNums[i]!;
  }
  const aPre = a[4] ? a[4].split(".") : [];
  const bPre = b[4] ? b[4].split(".") : [];
  if (aPre.length === 0 && bPre.length === 0) return false;
  if (aPre.length === 0) return false;
  if (bPre.length === 0) return true;
  const len = Math.max(aPre.length, bPre.length);
  for (let i = 0; i < len; i += 1) {
    const ai = aPre[i];
    const bi = bPre[i];
    if (ai === undefined) return true;
    if (bi === undefined) return false;
    if (ai === bi) continue;
    const aNum = /^\d+$/.test(ai);
    const bNum = /^\d+$/.test(bi);
    if (aNum && bNum) return Number(ai) < Number(bi);
    if (aNum !== bNum) return aNum;
    return ai < bi;
  }
  return false;
}

function stripFileExtension(fileName: string): string {
  return fileName.replace(/\.(md|yaml|yml)$/i, "");
}

interface MergedPrivatePlaybookCursor {
  m: 1;
  c?: string;
  cs?: number;
  cl?: number;
  cd?: 1;
  lo?: number;
}

function encodeMergedPrivateCursor(cursor: MergedPrivatePlaybookCursor): string {
  return Buffer.from(JSON.stringify(cursor), "utf8").toString("base64url");
}

function decodeMergedPrivateCursor(raw: string): MergedPrivatePlaybookCursor | null {
  if (typeof raw !== "string" || !raw.length || raw.length > MAX_HYBRID_CURSOR_LENGTH) return null;
  if (!/^[A-Za-z0-9_-]+$/.test(raw)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(raw, "base64url").toString("utf8")) as Record<
      string,
      unknown
    >;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed) || parsed.m !== 1) {
      return null;
    }
    const out: MergedPrivatePlaybookCursor = { m: 1 };
    if (parsed.c !== undefined) {
      if (typeof parsed.c !== "string" || !parsed.c.trim() || parsed.c.length > 400) return null;
      out.c = parsed.c;
    }
    if (parsed.cs !== undefined) {
      if (
        typeof parsed.cs !== "number" ||
        !Number.isInteger(parsed.cs) ||
        parsed.cs < 0 ||
        parsed.cs > 500
      ) {
        return null;
      }
      out.cs = parsed.cs;
    }
    if (parsed.cl !== undefined) {
      if (
        typeof parsed.cl !== "number" ||
        !Number.isInteger(parsed.cl) ||
        parsed.cl < 1 ||
        parsed.cl > 50
      ) {
        return null;
      }
      out.cl = parsed.cl;
    }
    if (parsed.cd !== undefined) {
      if (parsed.cd !== 1) return null;
      out.cd = 1;
    }
    if (parsed.lo !== undefined) {
      if (
        typeof parsed.lo !== "number" ||
        !Number.isInteger(parsed.lo) ||
        parsed.lo < 0 ||
        parsed.lo > 10000
      ) {
        return null;
      }
      out.lo = parsed.lo;
    }
    return out;
  } catch {
    return null;
  }
}

function parseOptionalConditionFilters(args: Record<string, unknown>): {
  budget?: PlaybookBudgetCondition;
  cadence?: PlaybookCadenceCondition;
  teamSize?: PlaybookTeamSizeCondition;
  timeToResults?: PlaybookTimeToResultsCondition;
} {
  const problems: Array<{ path: string; problem: string }> = [];
  let budget: PlaybookBudgetCondition | undefined;
  let cadence: PlaybookCadenceCondition | undefined;
  let teamSize: PlaybookTeamSizeCondition | undefined;
  let timeToResults: PlaybookTimeToResultsCondition | undefined;

  if (typeof args.budget === "string" && args.budget.trim()) {
    const norm = normalizePlaybookBudgetCondition(args.budget);
    if (!norm) problems.push({ path: "budget", problem: `unknown budget condition "${args.budget.trim()}"` });
    else budget = norm;
  }
  if (typeof args.cadence === "string" && args.cadence.trim()) {
    const norm = normalizePlaybookCadenceCondition(args.cadence);
    if (!norm) problems.push({ path: "cadence", problem: `unknown cadence condition "${args.cadence.trim()}"` });
    else cadence = norm;
  }
  if (typeof args.team_size === "string" && args.team_size.trim()) {
    const norm = normalizePlaybookTeamSizeCondition(args.team_size);
    if (!norm) problems.push({ path: "team_size", problem: `unknown team_size condition "${args.team_size.trim()}"` });
    else teamSize = norm;
  }
  if (typeof args.time_to_results === "string" && args.time_to_results.trim()) {
    const norm = normalizePlaybookTimeToResultsCondition(args.time_to_results);
    if (!norm) {
      problems.push({
        path: "time_to_results",
        problem: `unknown time_to_results condition "${args.time_to_results.trim()}"`,
      });
    } else {
      timeToResults = norm;
    }
  }
  if (problems.length > 0) {
    throw new McpToolError("INVALID_ARGUMENTS", { fields: problems });
  }
  return { budget, cadence, teamSize, timeToResults };
}

async function handleSearchPlaybooks(
  ports: CorePorts,
  args: Record<string, unknown>,
): Promise<McpToolOutcome> {
  const mode =
    args.mode === "catalog" || args.mode === "summary" || args.mode === "list"
      ? args.mode
      : "list";

  if (mode === "summary") {
    const rawTag = typeof args.tag === "string" ? args.tag.trim() : "";
    if (!rawTag) {
      throw new McpToolError("INVALID_ARGUMENTS", {
        fields: [{ path: "tag", problem: "required when mode is summary" }],
      });
    }
    if (ports.remote?.isConnected()) {
      return ports.remote.callTool("search_playbooks", hostedPlaybookArgs({ ...args, mode: "summary" }));
    }
    return okOutcome(
      {
        mode: "summary",
        as_of_month: null,
        source: "local",
        catalog_size: 0,
        total: 0,
        page: 1,
        limit: 20,
        has_more: false,
        playbooks: [],
        summary_page: null,
        local_guidance:
          "Tag summary pages require a connected Quiet Winners account (run `quietwinners login` or set QUIETWINNERS_TOKEN).",
      },
      { next: [nextStep("CONNECT_ACCOUNT")] },
    );
  }

  if (mode === "catalog") {
    if (ports.remote?.isConnected()) {
      return ports.remote.callTool("search_playbooks", hostedPlaybookArgs({ ...args, mode: "catalog" }));
    }
    let localCatalogSize = 0;
    if (ports.playbooks) {
      if (typeof ports.playbooks.countLocalPlaybooks === "function") {
        localCatalogSize = await ports.playbooks.countLocalPlaybooks({ includeSuperseded: false });
      } else {
        localCatalogSize = (
          await ports.playbooks.searchLocalPlaybooks({ includeSuperseded: false, limit: 1000 })
        ).length;
      }
    }
    return okOutcome(
      {
        mode: "catalog",
        as_of_month: null,
        source: "local",
        catalog_size: localCatalogSize,
        total: 0,
        page: 1,
        limit: 20,
        has_more: false,
        playbooks: [],
        catalog: { groups: [] },
        local_guidance:
          "The official Quiet Winners tag catalog requires a connected Quiet Winners account (run `quietwinners login` or set QUIETWINNERS_TOKEN).",
      },
      { next: [nextStep("CONNECT_ACCOUNT")] },
    );
  }

  let project: StoredProject | null = null;
  if (typeof args.project_id === "string" && ports.projects) {
    project = await ports.projects.getProjectById(args.project_id);
    if (!project) {
      throw new McpToolError("PROJECT_NOT_FOUND", { project_id: args.project_id });
    }
  }

  const includePrivate = args.include_private === true;
  const includeSuperseded = args.include_superseded === true;
  const siteOnly = args.site_only === true;
  const sort = args.sort === "sites" ? "sites" : "updated";
  const page =
    typeof args.page === "number" && Number.isInteger(args.page) && args.page >= 1 ? args.page : 1;
  const limit =
    typeof args.limit === "number" && Number.isInteger(args.limit)
      ? Math.max(1, Math.min(50, args.limit))
      : 20;

  const ctxOverride =
    args.context_override && typeof args.context_override === "object"
      ? (args.context_override as Record<string, unknown>)
      : null;
  const explicitQuery = typeof args.query === "string" ? args.query.trim() : "";
  const overridePitch = typeof ctxOverride?.pitch === "string" ? ctxOverride.pitch.trim() : "";
  const fallbackPitch = !explicitQuery && !overridePitch && project?.pitch ? project.pitch.trim() : "";
  const queryParts = [explicitQuery, overridePitch, fallbackPitch].filter(Boolean);
  const effectiveQuery = queryParts.length ? queryParts.join(" ") : undefined;

  const rawGroup = typeof args.group === "string" && args.group.trim() ? args.group.trim() : undefined;
  let group: PlaybookTagGroupId | undefined;
  if (rawGroup) {
    const normGroup = normalizePlaybookTagGroup(rawGroup);
    if (!normGroup) {
      throw new McpToolError("INVALID_ARGUMENTS", {
        fields: [{ path: "group", problem: `unknown tag group "${rawGroup}"` }],
      });
    }
    group = normGroup;
  }

  const rawTags = [
    ...(Array.isArray(args.tags) ? args.tags.map((t) => String(t).trim()).filter(Boolean) : []),
    ...(typeof args.tag === "string" && args.tag.trim() ? [args.tag.trim()] : []),
  ];
  const normalizedTags = rawTags
    .map((t) => normalizePlaybookTagId(t) ?? t.toLowerCase())
    .filter((t, idx, arr) => Boolean(t) && arr.indexOf(t) === idx);

  const { budget, cadence, teamSize, timeToResults } = parseOptionalConditionFilters(args);

  let hybridFallbackNotices: McpNotice[] = [];
  let hybridFallbackConnectMessage: string | undefined;

  if (ports.remote?.isConnected()) {
    const hostedArgs = hostedPlaybookArgs(args);
    if (args.mode !== undefined) hostedArgs.mode = "list";
    if (group) hostedArgs.group = group;
    if (budget) hostedArgs.budget = budget;
    if (cadence) hostedArgs.cadence = cadence;
    if (teamSize) hostedArgs.team_size = teamSize;
    if (timeToResults) hostedArgs.time_to_results = timeToResults;
    if (siteOnly) hostedArgs.site_only = true;
    if (args.sort !== undefined) hostedArgs.sort = sort;
    if (args.page !== undefined) hostedArgs.page = page;
    if (args.limit !== undefined) hostedArgs.limit = limit;

    if (!includePrivate) {
      return ports.remote.callTool("search_playbooks", hostedArgs);
    }

    const knownRemoteVersion = ports.remote.getKnownContractVersion?.() ?? null;
    const remoteKnownUnsupported = isContractVersionBelow(
      knownRemoteVersion,
      PRIVATE_PLAYBOOKS_MIN_CONTRACT_VERSION,
    );

    let remoteOutcome: McpToolOutcome | null = null;
    let remoteFailedOutcome: McpToolOutcome | null = null;
    let remotePrivateDegraded = false;
    let remotePrivateDegradedReason: "unsupported" | "error" | null = null;
    let remoteErrorCode: McpErrorCode | null = null;

    if (remoteKnownUnsupported) {
      remotePrivateDegraded = true;
      remotePrivateDegradedReason = "unsupported";
      const publicOnlyArgs = { ...hostedArgs };
      delete publicOnlyArgs.include_private;
      const publicOutcome = await ports.remote.callTool("search_playbooks", publicOnlyArgs);
      if (publicOutcome.type === "ok") {
        remoteOutcome = publicOutcome;
      } else {
        remoteFailedOutcome = publicOutcome;
        remoteErrorCode = publicOutcome.code;
      }
    } else {
      const fullOutcome = await ports.remote.callTool("search_playbooks", hostedArgs);
      if (fullOutcome.type === "ok") {
        remoteOutcome = fullOutcome;
      } else {
        remotePrivateDegraded = true;
        remoteFailedOutcome = fullOutcome;
        remoteErrorCode = fullOutcome.code;
        const observedAfter = ports.remote.getKnownContractVersion?.() ?? null;
        const detectedUnsupported =
          isContractVersionBelow(observedAfter, PRIVATE_PLAYBOOKS_MIN_CONTRACT_VERSION) ||
          fullOutcome.code === "INVALID_ARGUMENTS";
        remotePrivateDegradedReason = detectedUnsupported ? "unsupported" : "error";

        if (detectedUnsupported) {
          const publicOnlyArgs = { ...hostedArgs };
          delete publicOnlyArgs.include_private;
          const publicOutcome = await ports.remote.callTool("search_playbooks", publicOnlyArgs);
          if (publicOutcome.type === "ok") {
            remoteOutcome = publicOutcome;
          } else {
            remoteFailedOutcome = publicOutcome;
            remoteErrorCode = publicOutcome.code;
          }
        }
      }
    }

    if (remoteOutcome && remoteOutcome.type === "ok") {
      const remotePrivateRaw =
        !remotePrivateDegraded && Array.isArray(remoteOutcome.value.private_playbooks)
          ? remoteOutcome.value.private_playbooks
          : [];
      const seenIds = new Set<string>();
      const mergedPrivate: PrivatePlaybookSearchHit[] = [];

      for (const rawItem of remotePrivateRaw) {
        const hit = sanitizeRemotePrivateHit(rawItem);
        if (!hit || seenIds.has(hit.private_playbook_id)) continue;
        seenIds.add(hit.private_playbook_id);
        mergedPrivate.push(hit);
      }

      if (ports.privatePlaybooks) {
        const localPrivate = await ports.privatePlaybooks.listPrivatePlaybooks({
          query: effectiveQuery,
          tags: normalizedTags.length ? normalizedTags : undefined,
          budget,
          cadence,
          teamSize,
          timeToResults,
          includeArchived: false,
          includeSuperseded,
        });
        for (const item of localPrivate) {
          const hit = toPrivatePlaybookSearchHit(item);
          if (seenIds.has(hit.private_playbook_id)) continue;
          seenIds.add(hit.private_playbook_id);
          mergedPrivate.push(hit);
        }
      }

      mergedPrivate.sort(comparePrivateItemsDesc);
      const boundedPrivate = mergedPrivate.slice(0, Math.max(1, limit));

      const {
        next: rawRemoteNext,
        notices: rawRemoteNotices,
        versions: _rawRemoteVersions,
        ...cleanRemoteValue
      } = remoteOutcome.value;

      const rawNextCandidates = [
        ...(remoteOutcome.next ?? []),
        ...extractMcpNextSteps(rawRemoteNext),
      ];
      const seenNext = new Set<string>();
      const next: McpNextStep[] = [];
      for (const step of rawNextCandidates) {
        const key = `${step.hint}|${JSON.stringify(step.args ?? null)}`;
        if (seenNext.has(key)) continue;
        seenNext.add(key);
        next.push(step);
      }
      if (
        boundedPrivate.length > 0 &&
        !next.some((step) => step.hint === "INSPECT_PRIVATE_PLAYBOOKS")
      ) {
        next.push(
          nextStep("INSPECT_PRIVATE_PLAYBOOKS", {
            private_playbook_id: boundedPrivate[0]!.private_playbook_id,
          }),
        );
      }
      if (remotePrivateDegraded && !next.some((step) => step.hint === "CONNECT_ACCOUNT")) {
        const connectMsg =
          remotePrivateDegradedReason === "unsupported"
            ? "Connect a Quiet Winners Cloud server running contract v1.5.0 or later to include hosted private playbooks alongside local files."
            : "Check your Quiet Winners Cloud connection (`quietwinners status` or `quietwinners login`) and retry to include hosted private playbooks.";
        next.push(nextStep("CONNECT_ACCOUNT", undefined, connectMsg));
      }

      const rawNoticeCandidates = [
        ...(remoteOutcome.notices ?? []),
        ...extractMcpNotices(rawRemoteNotices),
      ];
      if (remotePrivateDegraded) {
        const partialMsg =
          remotePrivateDegradedReason === "unsupported"
            ? "The connected remote server does not support private playbooks (requires contract v1.5.0+); returning hosted public playbooks with local private playbooks only."
            : `Hosted private playbooks were unavailable (${remoteErrorCode ?? "SERVICE_UNAVAILABLE"}); returning hosted public playbooks with local private playbooks only.`;
        rawNoticeCandidates.push(notice("PARTIAL_FAILURE", undefined, partialMsg));
      }
      const seenNotices = new Set<string>();
      const notices: McpNotice[] = [];
      for (const entry of rawNoticeCandidates) {
        const key = `${entry.code}|${entry.path ?? ""}|${entry.message}`;
        if (seenNotices.has(key)) continue;
        seenNotices.add(key);
        notices.push(entry);
      }

      return okOutcome(
        {
          ...cleanRemoteValue,
          private_playbooks: boundedPrivate,
        },
        {
          ...(notices.length ? { notices } : {}),
          ...(next.length ? { next } : {}),
        },
      );
    }

    if (!ports.privatePlaybooks && !ports.playbooks) {
      return remoteFailedOutcome!;
    }

    const fallbackMsg =
      remotePrivateDegradedReason === "unsupported"
        ? "The connected remote server was unavailable or does not support contract v1.5.0 private playbooks; showing local private playbooks only."
        : `Hosted playbook search was unavailable (${remoteErrorCode ?? "SERVICE_UNAVAILABLE"}); showing local private playbooks only.`;
    hybridFallbackNotices = [notice("PARTIAL_FAILURE", undefined, fallbackMsg)];
    hybridFallbackConnectMessage =
      "Check your Quiet Winners Cloud connection (`quietwinners status` or `quietwinners login`) and retry to include hosted playbooks.";
  }

  let localPrivateRaw: StoredPrivatePlaybookSummary[] = [];
  let privateHits: PrivatePlaybookSearchHit[] | undefined;
  if (includePrivate) {
    localPrivateRaw = ports.privatePlaybooks
      ? await ports.privatePlaybooks.listPrivatePlaybooks({
          query: effectiveQuery,
          tags: normalizedTags.length ? normalizedTags : undefined,
          budget,
          cadence,
          teamSize,
          timeToResults,
          includeArchived: false,
          includeSuperseded,
        })
      : [];
    privateHits = localPrivateRaw
      .map(toPrivatePlaybookSearchHit)
      .sort(comparePrivateItemsDesc)
      .slice(0, Math.max(1, limit));
  }

  const sameLocalStore = Boolean(
    includePrivate &&
      ports.playbooks &&
      ports.privatePlaybooks &&
      (ports.playbooks as unknown) === (ports.privatePlaybooks as unknown),
  );
  let localCatalogSize = 0;
  if (ports.playbooks && !sameLocalStore) {
    if (typeof ports.playbooks.countLocalPlaybooks === "function") {
      localCatalogSize = await ports.playbooks.countLocalPlaybooks({ includeSuperseded });
    } else {
      localCatalogSize = (
        await ports.playbooks.searchLocalPlaybooks({ includeSuperseded, limit: 1000 })
      ).length;
    }
  }
  let allLocalMatched =
    ports.playbooks && !sameLocalStore && !siteOnly
      ? await ports.playbooks.searchLocalPlaybooks({
          query: effectiveQuery,
          tags: normalizedTags.length ? normalizedTags : undefined,
          budget,
          cadence,
          teamSize,
          timeToResults,
          includeSuperseded,
          limit: 1000,
        })
      : [];
  if (includePrivate && allLocalMatched.length > 0 && localPrivateRaw.length > 0) {
    const privateKeys = new Set<string>();
    for (const item of localPrivateRaw) {
      privateKeys.add(item.privatePlaybookId);
      if (item.location) {
        privateKeys.add(stripFileExtension(item.location));
      }
    }
    allLocalMatched = allLocalMatched.filter(
      (item) =>
        !privateKeys.has(item.playbookId) &&
        !privateKeys.has(`${LOCAL_PRIVATE_PLAYBOOK_PREFIX}${item.playbookId}`),
    );
  }

  const total = allLocalMatched.length;
  const offset = (page - 1) * limit;
  const localItems = allLocalMatched.slice(offset, offset + limit);
  const hasMore = offset + localItems.length < total;

  const dirNote = ports.playbooks
    ? `Offline mode reads only your own YAML or Markdown playbooks from ${ports.playbooks.playbooksDir} (configure with QUIETWINNERS_PLAYBOOKS_DIR).`
    : "Offline mode has no local playbooks directory configured.";
  const localGuidance =
    `Live Quiet Winners playbooks with monthly cohort stats and benchmark examples require a connected Quiet Winners account (run \`quietwinners login\` or set QUIETWINNERS_TOKEN; full hosted playbook guides require a Pro or Max membership, except free samples). ${dirNote}`;

  const next: McpNextStep[] = [];
  if (localItems.length > 0) {
    next.push(nextStep("READ_PLAYBOOK", { playbook_id: localItems[0]!.playbookId }));
  }
  if (privateHits && privateHits.length > 0) {
    next.push(
      nextStep("INSPECT_PRIVATE_PLAYBOOKS", {
        private_playbook_id: privateHits[0]!.private_playbook_id,
      }),
    );
  }
  next.push(nextStep("CONNECT_ACCOUNT", undefined, hybridFallbackConnectMessage));

  return okOutcome(
    {
      mode: "list",
      as_of_month: null,
      source: "local",
      catalog_size: localCatalogSize,
      total,
      page,
      limit,
      has_more: hasMore,
      playbooks: localItems.map((item) => ({
        playbook_id: item.playbookId,
        title: item.title,
        summary: item.summary,
        entry_kind: item.entryKind,
        knowledge_status: item.knowledgeStatus,
        evidence_level: item.evidenceLevel,
        tags: [...item.tags],
        conditions: { ...item.conditions },
        best_for: item.bestFor,
        skip_if: item.skipIf,
        is_sample: false,
        fit_reason: null,
        rising_sites_count: 0,
        stats_period: null,
        adopted_count: null,
        source_urls: [...item.sourceUrls],
        related_ids: [...item.relatedIds],
        steps_count: item.stepsCount,
        checks_count: item.checksCount,
        examples_count: 0,
        updated_at: item.updatedAt,
        requires_membership: false,
      })),
      ...(privateHits !== undefined ? { private_playbooks: privateHits } : {}),
      local_guidance: localGuidance,
    },
    {
      ...(hybridFallbackNotices.length ? { notices: hybridFallbackNotices } : {}),
      next,
    },
  );
}

async function handleGetPlaybook(
  ports: CorePorts,
  args: Record<string, unknown>,
): Promise<McpToolOutcome> {
  const hasSingle = args.playbook_id !== undefined;
  const hasBatch = args.playbook_ids !== undefined;
  if (hasSingle === hasBatch) {
    throw new McpToolError("INVALID_ARGUMENTS", {
      fields: [
        {
          path: hasSingle ? "playbook_ids" : "playbook_id",
          problem: "provide either playbook_id or playbook_ids (not both, and at least one)",
        },
      ],
    });
  }

  if (typeof args.project_id === "string" && ports.projects) {
    const project = await ports.projects.getProjectById(args.project_id);
    if (!project) {
      throw new McpToolError("PROJECT_NOT_FOUND", { project_id: args.project_id });
    }
  }

  const fields = Array.isArray(args.fields) ? args.fields.map(String) : undefined;
  const includeRelated = args.include_related === true;

  const formatLocalPlaybookPayload = async (
    localMatch: NonNullable<Awaited<ReturnType<NonNullable<CorePorts["playbooks"]>["getLocalPlaybook"]>>>,
  ) => {
    const relatedPlaybooks = includeRelated
      ? await resolveLocalRelatedPlaybooks(ports, localMatch.content.related)
      : undefined;
    const projectedContent = projectPlaybookContentFields(localMatch.content, fields);
    const bodyMarkdown =
      fields && fields.length > 0
        ? renderPlaybookMarkdown(localMatch.title, localMatch.summary, projectedContent)
        : localMatch.bodyMarkdown;
    return {
      playbook: {
        playbook_id: localMatch.playbookId,
        title: localMatch.title,
        summary: localMatch.summary,
        version: 1,
        published_at: null,
        is_sample: false,
        applies_to: localMatch.appliesTo,
        content: projectedContent,
        body_markdown: bodyMarkdown,
      },
      stats: null,
      examples: [] as unknown[],
      ...(relatedPlaybooks !== undefined ? { related_playbooks: relatedPlaybooks } : {}),
    };
  };

  if (hasBatch) {
    if (!Array.isArray(args.playbook_ids) || args.playbook_ids.length === 0 || args.playbook_ids.length > 10) {
      throw new McpToolError("INVALID_ARGUMENTS", {
        fields: [{ path: "playbook_ids", problem: "must be an array of 1 to 10 playbook identifiers" }],
      });
    }
    const ids: string[] = [];
    const seen = new Set<string>();
    for (let i = 0; i < args.playbook_ids.length; i += 1) {
      const id = String(args.playbook_ids[i] ?? "").trim();
      if (!isSafePlaybookId(id)) {
        throw new McpToolError("INVALID_ARGUMENTS", {
          fields: [{ path: `playbook_ids[${i}]`, problem: "invalid playbook identifier" }],
        });
      }
      if (!seen.has(id)) {
        seen.add(id);
        ids.push(id);
      }
    }

    if (ports.remote?.isConnected()) {
      const remoteOutcome = await ports.remote.callTool(
        "get_playbook",
        hostedPlaybookArgs({ ...args, playbook_ids: ids }),
      );
      if (ports.playbooks) {
        if (remoteOutcome.type === "error" && remoteOutcome.code === "PLAYBOOK_NOT_FOUND") {
          const localItems: Array<Record<string, unknown>> = [];
          const stillMissing: string[] = [];
          for (const id of ids) {
            const localMatch = await ports.playbooks.getLocalPlaybook(id);
            if (localMatch) {
              localItems.push(await formatLocalPlaybookPayload(localMatch));
            } else {
              stillMissing.push(id);
            }
          }
          if (localItems.length > 0) {
            return okOutcome({
              source: "local",
              playbook: null,
              playbooks: localItems,
              examples: [],
              ...(stillMissing.length > 0 ? { not_found_ids: stillMissing } : {}),
            });
          }
        } else if (
          remoteOutcome.type === "ok" &&
          Array.isArray(remoteOutcome.value.not_found_ids) &&
          remoteOutcome.value.not_found_ids.length > 0
        ) {
          const remoteFound = Array.isArray(remoteOutcome.value.playbooks)
            ? [...(remoteOutcome.value.playbooks as Array<Record<string, unknown>>)]
            : [];
          const remainingMissing: string[] = [];
          let resolvedAnyLocal = false;
          for (const missingId of remoteOutcome.value.not_found_ids) {
            const idStr = String(missingId ?? "").trim();
            if (!idStr) continue;
            const localMatch = await ports.playbooks.getLocalPlaybook(idStr);
            if (localMatch) {
              remoteFound.push(await formatLocalPlaybookPayload(localMatch));
              resolvedAnyLocal = true;
            } else {
              remainingMissing.push(idStr);
            }
          }
          if (resolvedAnyLocal) {
            const nextValue: Record<string, unknown> = {
              ...remoteOutcome.value,
              playbooks: remoteFound,
            };
            if (remainingMissing.length > 0) {
              nextValue.not_found_ids = remainingMissing;
            } else {
              delete nextValue.not_found_ids;
            }
            return { ...remoteOutcome, value: nextValue };
          }
        }
      }
      return remoteOutcome;
    }

    const foundItems: Array<Record<string, unknown>> = [];
    const notFoundIds: string[] = [];
    for (const id of ids) {
      const localPlaybook = ports.playbooks ? await ports.playbooks.getLocalPlaybook(id) : null;
      if (localPlaybook) {
        foundItems.push(await formatLocalPlaybookPayload(localPlaybook));
      } else {
        notFoundIds.push(id);
      }
    }
    if (foundItems.length > 0) {
      return okOutcome({
        source: "local",
        playbook: null,
        playbooks: foundItems,
        examples: [],
        ...(notFoundIds.length > 0 ? { not_found_ids: notFoundIds } : {}),
      });
    }
    const dirHint = ports.playbooks
      ? `No local playbooks matching [${ids.join(", ")}] were found in ${ports.playbooks.playbooksDir} (configure with QUIETWINNERS_PLAYBOOKS_DIR).`
      : "No local playbooks directory is configured.";
    throw new McpToolError(
      "SERVICE_UNAVAILABLE",
      undefined,
      [nextStep("CONNECT_ACCOUNT")],
      `Live Quiet Winners playbooks require a connected Pro or Max account (run \`quietwinners login\` or set QUIETWINNERS_TOKEN). ${dirHint}`,
    );
  }

  const playbookId = String(args.playbook_id ?? "").trim();
  if (!isSafePlaybookId(playbookId)) {
    throw new McpToolError("INVALID_ARGUMENTS", {
      fields: [{ path: "playbook_id", problem: "invalid playbook identifier" }],
    });
  }

  const formatLocalOutcome = async (
    localMatch: NonNullable<Awaited<ReturnType<NonNullable<CorePorts["playbooks"]>["getLocalPlaybook"]>>>,
  ): Promise<McpToolOutcome> => {
    const payload = await formatLocalPlaybookPayload(localMatch);
    return okOutcome({
      source: "local",
      ...payload,
    });
  };

  if (ports.remote?.isConnected()) {
    const remoteOutcome = await ports.remote.callTool("get_playbook", hostedPlaybookArgs(args));
    if (
      remoteOutcome.type === "error" &&
      remoteOutcome.code === "PLAYBOOK_NOT_FOUND" &&
      ports.playbooks
    ) {
      const localMatch = await ports.playbooks.getLocalPlaybook(playbookId);
      if (localMatch) {
        return formatLocalOutcome(localMatch);
      }
    }
    return remoteOutcome;
  }

  const localPlaybook = ports.playbooks
    ? await ports.playbooks.getLocalPlaybook(playbookId)
    : null;
  if (localPlaybook) {
    return formatLocalOutcome(localPlaybook);
  }

  const dirHint = ports.playbooks
    ? `No local playbook matching "${playbookId}" was found in ${ports.playbooks.playbooksDir} (configure with QUIETWINNERS_PLAYBOOKS_DIR).`
    : "No local playbooks directory is configured.";
  throw new McpToolError(
    "SERVICE_UNAVAILABLE",
    undefined,
    [nextStep("CONNECT_ACCOUNT")],
    `Live Quiet Winners playbooks require a connected Pro or Max account (run \`quietwinners login\` or set QUIETWINNERS_TOKEN). ${dirHint}`,
  );
}

async function handleGetMyPlaybooks(
  ports: CorePorts,
  args: Record<string, unknown>,
): Promise<McpToolOutcome> {
  const rawMode =
    typeof args.mode === "string"
      ? args.mode
      : args.private_playbook_id !== undefined
        ? "detail"
        : "list";
  const includeRevisions = args.include_revisions === true;
  const includeRelated = args.include_related === true;
  const fields = Array.isArray(args.fields) ? args.fields.map(String) : undefined;
  const nowIso = ports.clock.now().toISOString();

  if (rawMode === "audit") {
    if (args.private_playbook_id !== undefined) {
      throw new McpToolError("INVALID_ARGUMENTS", {
        fields: [{ path: "private_playbook_id", problem: "cannot combine mode audit with private_playbook_id" }],
      });
    }
    if (ports.privatePlaybooks?.storage === "hosted") {
      const audit = await ports.privatePlaybooks.auditPrivatePlaybooks(nowIso);
      return okOutcome({
        storage: "hosted",
        playbooks: [],
        playbook: null,
        audit,
        next_cursor: null,
      });
    }
    if (ports.remote?.isConnected()) {
      const localAudit = ports.privatePlaybooks
        ? await ports.privatePlaybooks.auditPrivatePlaybooks(nowIso)
        : null;
      const remoteRes = await ports.remote.callTool("get_my_playbooks", { mode: "audit" });
      if (remoteRes.type === "ok") {
        const remoteAudit = sanitizeRemoteAuditReport(remoteRes.value.audit);
        if (remoteAudit && localAudit) {
          return okOutcome({
            storage: "hybrid",
            playbooks: [],
            playbook: null,
            audit: mergeAuditReports(remoteAudit, localAudit),
            next_cursor: null,
          });
        }
        if (remoteAudit) {
          return okOutcome({
            storage: "hosted",
            playbooks: [],
            playbook: null,
            audit: remoteAudit,
            next_cursor: null,
          });
        }
      }
      if (localAudit) {
        return okOutcome(
          {
            storage: "local",
            playbooks: [],
            playbook: null,
            audit: localAudit,
            next_cursor: null,
          },
          {
            notices: [
              notice(
                "PARTIAL_FAILURE",
                undefined,
                "Hosted private playbooks audit was unavailable; showing local audit results only.",
              ),
            ],
          },
        );
      }
      return remoteRes;
    }

    const emptyAudit: PlaybookAuditReport = {
      ok: true,
      total_playbooks: 0,
      active_count: 0,
      draft_count: 0,
      contested_count: 0,
      superseded_count: 0,
      archived_count: 0,
      contested_ids: [],
      stale_ids: [],
      high_inference_ids: [],
      superseded_ids: [],
      issues: [],
    };
    const audit = ports.privatePlaybooks
      ? await ports.privatePlaybooks.auditPrivatePlaybooks(nowIso)
      : emptyAudit;
    return okOutcome({
      storage: ports.privatePlaybooks?.storage ?? "local",
      playbooks: [],
      playbook: null,
      audit,
      next_cursor: null,
    });
  }

  if (rawMode === "detail" && args.private_playbook_id === undefined) {
    throw new McpToolError("INVALID_ARGUMENTS", {
      fields: [{ path: "private_playbook_id", problem: "required when mode is detail" }],
    });
  }
  if (args.mode === "list" && args.private_playbook_id !== undefined) {
    throw new McpToolError("INVALID_ARGUMENTS", {
      fields: [{ path: "mode", problem: "cannot combine mode list with private_playbook_id" }],
    });
  }

  // Single-playbook fetch routed strictly by ID prefix (local_pb_ -> local disk, UUID -> hosted cloud).
  if (args.private_playbook_id !== undefined) {
    const rawId = String(args.private_playbook_id);
    if (!isSafePrivatePlaybookId(rawId)) {
      throw new McpToolError("INVALID_ARGUMENTS", {
        fields: [{ path: "private_playbook_id", problem: "invalid private playbook identifier" }],
      });
    }

    if (isLocalPrivatePlaybookId(rawId)) {
      if (!ports.privatePlaybooks || ports.privatePlaybooks.storage !== "local") {
        throw new McpToolError("PRIVATE_PLAYBOOK_NOT_FOUND", { private_playbook_id: rawId });
      }
      const found = await ports.privatePlaybooks.getPrivatePlaybook(rawId, { includeRevisions });
      if (!found) {
        throw new McpToolError("PRIVATE_PLAYBOOK_NOT_FOUND", { private_playbook_id: rawId });
      }
      const relatedPlaybooks = includeRelated
        ? await resolveLocalRelatedPlaybooks(ports, found.content.related)
        : undefined;
      return okOutcome({
        storage: found.storage,
        playbooks: [formatPrivatePlaybookSummary(found)],
        playbook: formatPrivatePlaybookDetail(found, includeRevisions, fields),
        ...(relatedPlaybooks !== undefined ? { related_playbooks: relatedPlaybooks } : {}),
        audit: null,
        next_cursor: null,
      });
    }

    if (ports.privatePlaybooks?.storage === "hosted") {
      const found = await ports.privatePlaybooks.getPrivatePlaybook(rawId, { includeRevisions });
      if (!found) {
        throw new McpToolError("PRIVATE_PLAYBOOK_NOT_FOUND", { private_playbook_id: rawId });
      }
      const relatedPlaybooks = includeRelated
        ? await resolveLocalRelatedPlaybooks(ports, found.content.related)
        : undefined;
      return okOutcome({
        storage: found.storage,
        playbooks: [formatPrivatePlaybookSummary(found)],
        playbook: formatPrivatePlaybookDetail(found, includeRevisions, fields),
        ...(relatedPlaybooks !== undefined ? { related_playbooks: relatedPlaybooks } : {}),
        audit: null,
        next_cursor: null,
      });
    }

    if (ports.remote?.isConnected()) {
      return ports.remote.callTool("get_my_playbooks", args);
    }

    throw new McpToolError(
      "SERVICE_UNAVAILABLE",
      undefined,
      [nextStep("CONNECT_ACCOUNT")],
      "Hosted private playbooks require a connected Quiet Winners account (run `quietwinners login` or set QUIETWINNERS_TOKEN). Local playbooks use the `local_pb_` prefix.",
    );
  }

  // List mode: compact metadata only (never returns full bodies in bulk).
  const query = typeof args.query === "string" && args.query.trim() ? args.query.trim() : undefined;
  const tags = Array.isArray(args.tags)
    ? args.tags
        .map((t) => normalizePlaybookTagId(String(t)) ?? String(t).trim().toLowerCase())
        .filter((t, idx, arr) => Boolean(t) && arr.indexOf(t) === idx)
    : [];
  const customTags = Array.isArray(args.custom_tags)
    ? normalizePrivateCustomTags(args.custom_tags.map(String))
    : [];
  const { budget, cadence, teamSize, timeToResults } = parseOptionalConditionFilters(args);
  const includeArchived = args.include_archived === true;
  const includeSuperseded = args.include_superseded === true;
  const limit =
    typeof args.limit === "number" && Number.isInteger(args.limit)
      ? Math.max(1, Math.min(50, args.limit))
      : 20;
  const rawCursor = typeof args.cursor === "string" ? args.cursor : null;

  if (ports.remote?.isConnected()) {
    if (!ports.privatePlaybooks) {
      return ports.remote.callTool("get_my_playbooks", args);
    }

    const decodedMerged = rawCursor ? decodeMergedPrivateCursor(rawCursor) : null;
    if (rawCursor && !decodedMerged) {
      throw new McpToolError("INVALID_ARGUMENTS", {
        fields: [{ path: "cursor", problem: "invalid private playbooks cursor" }],
      });
    }

    const initialCloudCursor = decodedMerged?.c ?? null;
    const initialCloudSkip = decodedMerged?.cs ?? 0;
    const initialCloudLimit = decodedMerged?.cl ?? limit;
    const initialCloudDone = decodedMerged?.cd === 1;
    const localOffset = decodedMerged?.lo ?? 0;

    interface CloudBatch {
      requestCursor: string | null;
      requestLimit: number;
      rawCount: number;
      startSkip: number;
      nextCursor: string | null;
    }

    interface CloudPoolEntry {
      item: Record<string, unknown>;
      batchIdx: number;
      rawIdx: number;
    }

    const cloudBatches: CloudBatch[] = [];
    const cloudPool: CloudPoolEntry[] = [];
    const cloudSeenIds = new Set<string>();
    let cloudHasMoreAfterBatches = false;
    let remoteLimits: unknown = undefined;
    let remoteDegraded = false;
    let remoteDegradedReason: "unsupported" | "error" | null = null;
    let remoteErrorCode: McpErrorCode | null = null;

    const knownRemoteVersion = ports.remote.getKnownContractVersion?.() ?? null;
    const remoteKnownUnsupported = isContractVersionBelow(
      knownRemoteVersion,
      PRIVATE_PLAYBOOKS_MIN_CONTRACT_VERSION,
    );

    if (!initialCloudDone && remoteKnownUnsupported) {
      remoteDegraded = true;
      remoteDegradedReason = "unsupported";
    } else if (!initialCloudDone) {
      let curCloudCursor = initialCloudCursor;
      let curSkip = initialCloudSkip;
      let curLimit = Math.min(50, Math.max(limit, curSkip > 0 ? initialCloudLimit : limit));

      while (cloudPool.length < limit && cloudBatches.length < 4) {
        const cloudArgs: Record<string, unknown> = {
          limit: curLimit,
          include_archived: includeArchived,
          ...(includeSuperseded ? { include_superseded: true } : {}),
          ...(query ? { query } : {}),
          ...(tags.length ? { tags } : {}),
          ...(customTags.length ? { custom_tags: customTags } : {}),
          ...(budget ? { budget } : {}),
          ...(cadence ? { cadence } : {}),
          ...(teamSize ? { team_size: teamSize } : {}),
          ...(timeToResults ? { time_to_results: timeToResults } : {}),
          ...(curCloudCursor ? { cursor: curCloudCursor } : {}),
        };
        const hostedRes = await ports.remote.callTool("get_my_playbooks", cloudArgs);
        if (hostedRes.type === "error") {
          remoteDegraded = true;
          remoteErrorCode = hostedRes.code;
          const observedAfter = ports.remote.getKnownContractVersion?.() ?? null;
          remoteDegradedReason = isContractVersionBelow(
            observedAfter,
            PRIVATE_PLAYBOOKS_MIN_CONTRACT_VERSION,
          )
            ? "unsupported"
            : "error";
          break;
        }
        if (remoteLimits === undefined && hostedRes.value.limits !== undefined) {
          remoteLimits = hostedRes.value.limits;
        }
        const rawHosted = Array.isArray(hostedRes.value.playbooks)
          ? hostedRes.value.playbooks
          : [];
        const nextHostedCursor =
          typeof hostedRes.value.next_cursor === "string" && hostedRes.value.next_cursor.trim()
            ? hostedRes.value.next_cursor
            : null;

        const batchIdx = cloudBatches.length;
        cloudBatches.push({
          requestCursor: curCloudCursor,
          requestLimit: curLimit,
          rawCount: rawHosted.length,
          startSkip: curSkip,
          nextCursor: nextHostedCursor,
        });

        for (let rawIdx = curSkip; rawIdx < rawHosted.length; rawIdx += 1) {
          const clean = sanitizeRemotePrivateSummary(rawHosted[rawIdx]);
          if (!clean) continue;
          const id = String(clean.private_playbook_id);
          if (cloudSeenIds.has(id)) continue;
          cloudSeenIds.add(id);
          cloudPool.push({ item: clean, batchIdx, rawIdx });
        }

        const canAdvance =
          nextHostedCursor !== null &&
          rawHosted.length > 0 &&
          nextHostedCursor !== curCloudCursor;
        cloudHasMoreAfterBatches = canAdvance;
        if (!canAdvance) break;

        curCloudCursor = nextHostedCursor;
        curSkip = 0;
        curLimit = limit;
      }
    }

    const localAll = (
      await ports.privatePlaybooks.listPrivatePlaybooks({
        query,
        tags: tags.length ? tags : undefined,
        customTags: customTags.length ? customTags : undefined,
        budget,
        cadence,
        teamSize,
        timeToResults,
        includeArchived,
        includeSuperseded,
      })
    )
      .map(formatPrivatePlaybookSummary)
      .sort((a, b) =>
        comparePrivateItemsDesc(
          {
            updated_at: String(a.updated_at),
            private_playbook_id: String(a.private_playbook_id),
          },
          {
            updated_at: String(b.updated_at),
            private_playbook_id: String(b.private_playbook_id),
          },
        ),
      );
    const localRemaining = localAll.slice(localOffset);

    // 2-pointer merge preserving exact cloud stream order (without re-sorting cloud rows among
    // themselves) against sorted local rows.
    const emittedIds = new Set<string>();
    const page: Array<Record<string, unknown>> = [];
    let ci = 0;
    let li = 0;

    while (page.length < limit && (ci < cloudPool.length || li < localRemaining.length)) {
      while (
        ci < cloudPool.length &&
        emittedIds.has(String(cloudPool[ci]!.item.private_playbook_id))
      ) {
        ci += 1;
      }
      while (
        li < localRemaining.length &&
        emittedIds.has(String(localRemaining[li]!.private_playbook_id))
      ) {
        li += 1;
      }
      if (ci >= cloudPool.length && li >= localRemaining.length) break;

      let takeCloud: boolean;
      if (ci >= cloudPool.length) {
        takeCloud = false;
      } else if (li >= localRemaining.length) {
        takeCloud = true;
      } else {
        const cItem = cloudPool[ci]!.item;
        const lItem = localRemaining[li]!;
        const cmp = comparePrivateItemsDesc(
          {
            updated_at: String(cItem.updated_at),
            private_playbook_id: String(cItem.private_playbook_id),
          },
          {
            updated_at: String(lItem.updated_at),
            private_playbook_id: String(lItem.private_playbook_id),
          },
        );
        takeCloud = cmp <= 0;
      }

      if (takeCloud) {
        const entry = cloudPool[ci]!;
        ci += 1;
        emittedIds.add(String(entry.item.private_playbook_id));
        page.push(entry.item);
      } else {
        const item = localRemaining[li]!;
        li += 1;
        emittedIds.add(String(item.private_playbook_id));
        page.push(item);
      }
    }

    while (
      ci < cloudPool.length &&
      emittedIds.has(String(cloudPool[ci]!.item.private_playbook_id))
    ) {
      ci += 1;
    }
    while (
      li < localRemaining.length &&
      emittedIds.has(String(localRemaining[li]!.private_playbook_id))
    ) {
      li += 1;
    }

    let nextCloudDone = initialCloudDone;
    let nextCloudCursor: string | null = null;
    let nextCloudSkip = 0;
    let nextCloudLimit = limit;

    if (!initialCloudDone) {
      if (ci < cloudPool.length) {
        const nextEntry = cloudPool[ci]!;
        const batch = cloudBatches[nextEntry.batchIdx]!;
        nextCloudCursor = batch.requestCursor;
        nextCloudSkip = nextEntry.rawIdx;
        nextCloudLimit = batch.requestLimit;
        nextCloudDone = false;
      } else if (cloudHasMoreAfterBatches && cloudBatches.length > 0) {
        nextCloudCursor = cloudBatches[cloudBatches.length - 1]!.nextCursor;
        nextCloudSkip = 0;
        nextCloudLimit = limit;
        nextCloudDone = false;
      } else if (remoteDegraded) {
        nextCloudCursor = initialCloudCursor;
        nextCloudSkip = initialCloudSkip;
        nextCloudLimit = initialCloudLimit;
        nextCloudDone = false;
      } else {
        nextCloudDone = true;
      }
    }

    const nextLocalOffset = localOffset + li;
    const hasMoreLocal = nextLocalOffset < localAll.length;
    const hasMore = remoteDegraded ? ci < cloudPool.length || hasMoreLocal : !nextCloudDone || hasMoreLocal;

    let nextCursor: string | null = null;
    let cursorOverflow = false;
    if (hasMore) {
      const candidate = encodeMergedPrivateCursor({
        m: 1,
        ...(nextCloudDone
          ? { cd: 1 as const }
          : {
              ...(nextCloudCursor ? { c: nextCloudCursor } : {}),
              ...(nextCloudSkip > 0 ? { cs: nextCloudSkip, cl: nextCloudLimit } : {}),
            }),
        ...(nextLocalOffset > 0 ? { lo: nextLocalOffset } : {}),
      });
      if (candidate.length <= MAX_HYBRID_CURSOR_LENGTH) {
        nextCursor = candidate;
      } else {
        cursorOverflow = true;
        nextCursor = hasMoreLocal
          ? encodeMergedPrivateCursor({
              m: 1,
              cd: 1,
              lo: nextLocalOffset,
            })
          : null;
      }
    }

    const notices: McpNotice[] = [];
    const next: McpNextStep[] = [];
    if (remoteDegraded) {
      const partialMessage =
        remoteDegradedReason === "unsupported"
          ? "The connected remote server does not support private playbooks (requires contract v1.5.0+); showing local playbooks only."
          : `Hosted private playbooks were unavailable (${remoteErrorCode ?? "SERVICE_UNAVAILABLE"}); showing local playbooks only.`;
      notices.push(notice("PARTIAL_FAILURE", undefined, partialMessage));
      const connectMessage =
        remoteDegradedReason === "unsupported"
          ? "Connect a Quiet Winners Cloud server running contract v1.5.0 or later to include hosted private playbooks alongside local files."
          : "Check your Quiet Winners Cloud connection (`quietwinners status` or `quietwinners login`) and retry to include hosted private playbooks.";
      next.push(nextStep("CONNECT_ACCOUNT", undefined, connectMessage));
    } else if (cursorOverflow) {
      notices.push(
        notice(
          "PARTIAL_FAILURE",
          undefined,
          "Remote pagination cursor exceeded the hybrid cursor limit; continuing with local playbooks only.",
        ),
      );
    }

    const storage =
      remoteDegraded && cloudPool.length === 0
        ? "local"
        : ports.privatePlaybooks.storage === "local"
          ? "hybrid"
          : "hosted";
    return okOutcome(
      {
        storage,
        playbooks: page,
        playbook: null,
        audit: null,
        next_cursor: nextCursor,
        ...(remoteLimits !== undefined ? { limits: remoteLimits } : {}),
      },
      {
        ...(notices.length ? { notices } : {}),
        ...(next.length ? { next } : {}),
      },
    );
  }

  // Offline local mode.
  let offset = 0;
  if (rawCursor !== null) {
    const decoded = decodeCursor(rawCursor);
    if (decoded === null) {
      throw new McpToolError("INVALID_ARGUMENTS", {
        fields: [{ path: "cursor", problem: "invalid private playbooks cursor" }],
      });
    }
    offset = decoded;
  }

  const localAll = ports.privatePlaybooks
    ? (
        await ports.privatePlaybooks.listPrivatePlaybooks({
          query,
          tags: tags.length ? tags : undefined,
          customTags: customTags.length ? customTags : undefined,
          budget,
          cadence,
          teamSize,
          timeToResults,
          includeArchived,
          includeSuperseded,
        })
      )
        .map(formatPrivatePlaybookSummary)
        .sort((a, b) =>
          comparePrivateItemsDesc(
            {
              updated_at: String(a.updated_at),
              private_playbook_id: String(a.private_playbook_id),
            },
            {
              updated_at: String(b.updated_at),
              private_playbook_id: String(b.private_playbook_id),
            },
          ),
        )
    : [];

  const page = localAll.slice(offset, offset + limit);
  const nextCursor = offset + page.length < localAll.length ? encodeCursor(offset + page.length) : null;

  return okOutcome({
    storage: ports.privatePlaybooks?.storage ?? "local",
    playbooks: page,
    playbook: null,
    audit: null,
    next_cursor: nextCursor,
  });
}

function mapSavePrivatePlaybookResult(
  result: SavePrivatePlaybookResult,
  targetId?: string,
  expectedBaseVersion?: number,
  action: SavePlaybookAction = "create",
): McpToolOutcome {
  if (!result.ok) {
    if (result.code === "PRIVATE_PLAYBOOK_NOT_FOUND") {
      throw new McpToolError("PRIVATE_PLAYBOOK_NOT_FOUND", {
        private_playbook_id: targetId ?? "",
      });
    }
    if (result.code === "PRIVATE_PLAYBOOK_VERSION_CONFLICT") {
      throw new McpToolError(
        "PRIVATE_PLAYBOOK_VERSION_CONFLICT",
        {
          private_playbook_id: targetId ?? "",
          expected_version: expectedBaseVersion ?? 0,
          current_version: result.currentVersion,
          updated_at: result.updatedAt,
        },
        targetId ? [nextStep("INSPECT_PRIVATE_PLAYBOOKS", { private_playbook_id: targetId })] : undefined,
      );
    }
    if (result.code === "PRIVATE_PLAYBOOK_REVISION_NOT_FOUND") {
      throw new McpToolError(
        "PRIVATE_PLAYBOOK_REVISION_NOT_FOUND",
        {
          private_playbook_id: targetId ?? "",
          requested_version: result.requestedVersion,
          available_versions: result.availableVersions,
        },
        targetId
          ? [
              nextStep("INSPECT_PRIVATE_PLAYBOOKS", {
                private_playbook_id: targetId,
                include_revisions: true,
              }),
            ]
          : undefined,
      );
    }
    if (result.code === "PRIVATE_PLAYBOOK_LIMIT_REACHED") {
      throw new McpToolError(
        "PRIVATE_PLAYBOOK_LIMIT_REACHED",
        {
          max_playbooks: result.maxPlaybooks,
          active_playbooks: result.activePlaybooks,
          ...(result.plansUrl ? { plans_url: result.plansUrl } : {}),
        },
        undefined,
        result.message,
      );
    }
    if (result.code === "PLAYBOOK_VALIDATION_FAILED") {
      const detailSummary = result.issues
        .slice(0, 3)
        .map((issue) => `${issue.code} (${issue.path}): ${issue.message}`)
        .join("; ");
      const needsInspect =
        Boolean(targetId) &&
        result.issues.some((issue) => issue.code === "HAND_EDITED_MARKDOWN_CONFLICT");
      throw new McpToolError(
        "PLAYBOOK_VALIDATION_FAILED",
        {
          issues: result.issues,
        },
        needsInspect && targetId
          ? [nextStep("INSPECT_PRIVATE_PLAYBOOKS", { private_playbook_id: targetId })]
          : undefined,
        detailSummary || undefined,
      );
    }
    if (result.code === "PLAYBOOK_DUPLICATE_DETECTED") {
      throw new McpToolError(
        "PLAYBOOK_DUPLICATE_DETECTED",
        {
          existing_playbook_id: result.existingPlaybookId,
          reason: result.reason,
          matched_url: result.matchedUrl,
        },
        [nextStep("INSPECT_PRIVATE_PLAYBOOKS", { private_playbook_id: result.existingPlaybookId })],
      );
    }
    if (result.code === "PRIVATE_PLAYBOOK_ARCHIVED") {
      throw new McpToolError("INVALID_ARGUMENTS", {
        fields: [
          {
            path: "archived",
            problem:
              "private playbook is archived; set action archive with archived false and base_version to restore before editing",
          },
        ],
      });
    }
    throw new McpToolError("INVALID_ARGUMENTS", {
      fields: [{ path: result.path, problem: result.problem }],
    });
  }

  const pb = result.playbook;
  if (result.dryRun) {
    // validate_only: every check passed and nothing was written.
    return okOutcome({
      status: "validated",
      storage: pb.storage,
      action,
      private_playbook_id: action === "evolve" ? pb.privatePlaybookId : null,
      title: pb.title,
      tags: [...(pb.tags ?? [])],
      custom_tags: [...(pb.customTags ?? [])],
      summary: pb.summary,
      entry_kind: pb.entryKind,
      knowledge_status: pb.knowledgeStatus,
      evidence_level: pb.evidenceLevel,
      conditions: { ...(pb.conditions ?? {}) },
      best_for: pb.bestFor ?? null,
      quality_report: result.qualityReport,
      normalizations: result.normalizations,
    });
  }
  return okOutcome({
    status: "saved",
    storage: pb.storage,
    created: result.created,
    private_playbook_id: pb.privatePlaybookId,
    title: pb.title,
    tags: [...(pb.tags ?? [])],
    custom_tags: [...(pb.customTags ?? [])],
    summary: pb.summary,
    entry_kind: pb.entryKind,
    knowledge_status: pb.knowledgeStatus,
    evidence_level: pb.evidenceLevel,
    conditions: { ...(pb.conditions ?? {}) },
    best_for: pb.bestFor ?? null,
    base_version: pb.baseVersion,
    archived: pb.archived,
    import_key: pb.importKey,
    location: pb.location,
    rolled_back_from_version: result.rolledBackFromVersion,
    quality_report: result.qualityReport,
    normalizations: result.normalizations,
    updated_at: pb.updatedAt,
  });
}

type SavePlaybookAction = "create" | "evolve" | "fork" | "rollback" | "archive";

function resolveSavePlaybookAction(args: Record<string, unknown>): SavePlaybookAction {
  if (
    args.action === "create" ||
    args.action === "evolve" ||
    args.action === "fork" ||
    args.action === "rollback" ||
    args.action === "archive"
  ) {
    return args.action;
  }
  if (args.source_playbook_id !== undefined) return "fork";
  if (args.private_playbook_id === undefined) return "create";
  if (args.rollback_to_version !== undefined) return "rollback";
  if (args.evolution_action !== undefined || args.patch !== undefined) return "evolve";
  if (
    args.archived !== undefined &&
    args.title === undefined &&
    args.custom_tags === undefined &&
    args.summary === undefined &&
    args.content === undefined &&
    args.applies_to === undefined
  ) {
    return "archive";
  }
  return "evolve";
}

function asPlaybookAppliesTo(raw: unknown): PlaybookAppliesTo | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  return raw as PlaybookAppliesTo;
}

async function handleSaveMyPlaybook(
  ports: CorePorts,
  args: Record<string, unknown>,
): Promise<McpToolOutcome> {
  const problems: Array<{ path: string; problem: string }> = [];

  if (args.title !== undefined && String(args.title).trim().length === 0) {
    problems.push({ path: "title", problem: "must not be empty" });
  }
  if (args.summary !== undefined && String(args.summary).trim().length === 0) {
    problems.push({ path: "summary", problem: "must not be empty" });
  }
  if (args.import_key !== undefined && String(args.import_key).trim().length === 0) {
    problems.push({ path: "import_key", problem: "must not be empty" });
  }
  if (args.content !== undefined) {
    if (!args.content || typeof args.content !== "object" || Array.isArray(args.content)) {
      problems.push({ path: "content", problem: "must be a structured playbook content object" });
    } else if (utf8ByteLength(JSON.stringify(args.content)) > MAX_PRIVATE_PLAYBOOK_BODY_BYTES) {
      problems.push({
        path: "content",
        problem: `exceeds maximum serialized size of ${MAX_PRIVATE_PLAYBOOK_BODY_BYTES} bytes`,
      });
    }
  }

  const requestedStorage =
    args.storage === "hosted" || args.storage === "local" ? args.storage : undefined;
  const action = resolveSavePlaybookAction(args);
  const nowIso = ports.clock.now().toISOString();
  const validateOnly = args.validate_only === true;
  const dryRun = validateOnly ? { dryRun: true } : {};
  if (args.validate_only !== undefined && typeof args.validate_only !== "boolean") {
    problems.push({ path: "validate_only", problem: "must be a boolean" });
  } else if (validateOnly && action !== "create" && action !== "evolve" && action !== "fork") {
    problems.push({ path: "validate_only", problem: "works with create, evolve and fork" });
  }

  if (args.reconcile_markdown_sha256 !== undefined) {
    if (action !== "evolve") {
      problems.push({
        path: "reconcile_markdown_sha256",
        problem: "only supported when action is evolve",
      });
    } else if (
      typeof args.reconcile_markdown_sha256 !== "string" ||
      !/^[0-9a-fA-F]{64}$/.test(args.reconcile_markdown_sha256.trim())
    ) {
      problems.push({
        path: "reconcile_markdown_sha256",
        problem: "must be a 64-character SHA-256 hex digest",
      });
    }
  }

  // ---- Action: fork ----
  if (action === "fork") {
    const sourceId = typeof args.source_playbook_id === "string" ? args.source_playbook_id.trim() : "";
    if (!sourceId || !isSafePlaybookId(sourceId)) {
      problems.push({
        path: "source_playbook_id",
        problem: "valid official playbook identifier required when action is fork",
      });
    }
    if (args.private_playbook_id !== undefined) {
      problems.push({ path: "private_playbook_id", problem: "omit private_playbook_id when forking" });
    }
    if (args.base_version !== undefined) {
      problems.push({ path: "base_version", problem: "omit base_version when forking" });
    }
    if (args.archived === true) {
      problems.push({ path: "archived", problem: "cannot fork a playbook as archived" });
    }
    if (problems.length) {
      throw new McpToolError("INVALID_ARGUMENTS", { fields: problems });
    }

    const targetStorage =
      requestedStorage ??
      (ports.privatePlaybooks?.storage === "hosted"
        ? "hosted"
        : ports.remote?.isConnected()
          ? "hosted"
          : "local");

    if (targetStorage === "hosted" && ports.privatePlaybooks?.storage !== "hosted") {
      if (!ports.remote?.isConnected()) {
        throw new McpToolError(
          "SERVICE_UNAVAILABLE",
          undefined,
          [nextStep("CONNECT_ACCOUNT")],
          "Forking into hosted private playbooks requires a connected Quiet Winners account (run `quietwinners login` or set QUIETWINNERS_TOKEN), or pass storage `local`.",
        );
      }
      return ports.remote.callTool("save_my_playbook", { ...args, action: "fork" });
    }

    if (!ports.privatePlaybooks) {
      throw new McpToolError(
        "SERVICE_UNAVAILABLE",
        undefined,
        undefined,
        "Private playbook storage is not configured in this runtime.",
      );
    }

    // Fetch source playbook from remote (when connected) or local directory.
    let sourceTitle = "";
    let sourceSummary = "";
    let sourceAppliesTo: PlaybookAppliesTo | undefined;
    let sourceContent: PlaybookContent | null = null;
    let resolvedSourceId = sourceId;

    if (ports.remote?.isConnected()) {
      const fetched = await ports.remote.callTool("get_playbook", {
        playbook_id: sourceId,
        include_examples: false,
      });
      if (fetched.type === "error") {
        if (!(fetched.code === "PLAYBOOK_NOT_FOUND" && ports.playbooks)) {
          return fetched;
        }
      } else {
        const pbObj =
          fetched.value.playbook && typeof fetched.value.playbook === "object"
            ? (fetched.value.playbook as Record<string, unknown>)
            : null;
        if (pbObj && pbObj.content && typeof pbObj.content === "object") {
          resolvedSourceId =
            typeof pbObj.playbook_id === "string" && pbObj.playbook_id.trim()
              ? pbObj.playbook_id.trim()
              : sourceId;
          sourceTitle = typeof pbObj.title === "string" ? pbObj.title : sourceId;
          sourceSummary = typeof pbObj.summary === "string" ? pbObj.summary : "";
          sourceAppliesTo = asPlaybookAppliesTo(pbObj.applies_to);
          sourceContent = pbObj.content as PlaybookContent;
        }
      }
    }

    if (!sourceContent && ports.playbooks) {
      const localSrc = await ports.playbooks.getLocalPlaybook(sourceId);
      if (localSrc) {
        resolvedSourceId = localSrc.playbookId;
        sourceTitle = localSrc.title;
        sourceSummary = localSrc.summary;
        sourceAppliesTo = localSrc.appliesTo;
        sourceContent = localSrc.content;
      }
    }

    if (!sourceContent) {
      throw new McpToolError("PLAYBOOK_NOT_FOUND", { playbook_id: sourceId });
    }

    let finalContent: PlaybookContent;
    if (args.content && typeof args.content === "object") {
      finalContent = buildForkedPlaybookContent(resolvedSourceId, args.content as PlaybookContent, nowIso);
    } else {
      const forkedBase = buildForkedPlaybookContent(resolvedSourceId, sourceContent, nowIso);
      if (args.patch && typeof args.patch === "object" && !Array.isArray(args.patch)) {
        const patched = applyPlaybookEvolutionPatch(
          forkedBase,
          args.patch as PlaybookEvolutionPatch,
          {
            action: "REFINE",
            changeReason:
              typeof args.change_reason === "string" && args.change_reason.trim().length >= 3
                ? args.change_reason.trim()
                : `Customized fork of ${resolvedSourceId}`,
            todayIso: nowIso,
          },
        );
        if (!patched.ok) {
          const detailSummary = patched.issues
            .slice(0, 3)
            .map((issue) => `${issue.code} (${issue.path}): ${issue.message}`)
            .join("; ");
          throw new McpToolError(
            "PLAYBOOK_VALIDATION_FAILED",
            { issues: patched.issues },
            undefined,
            detailSummary || undefined,
          );
        }
        finalContent = patched.content;
      } else {
        finalContent = forkedBase;
      }
    }
    const customTags = Array.isArray(args.custom_tags)
      ? normalizePrivateCustomTags(args.custom_tags.map(String))
      : [];
    const created = await ports.privatePlaybooks.createPrivatePlaybook({
      title: typeof args.title === "string" ? args.title.trim() : sourceTitle,
      customTags,
      summary: typeof args.summary === "string" ? args.summary.trim() : sourceSummary || undefined,
      appliesTo: asPlaybookAppliesTo(args.applies_to) ?? sourceAppliesTo,
      content: finalContent,
      allowDuplicate: args.allow_duplicate === true,
      importKey: typeof args.import_key === "string" ? args.import_key.trim() : null,
      source: "ai_via_mcp",
      nowIso,
      ...dryRun,
    });
    return mapSavePrivatePlaybookResult(created, undefined, undefined, "fork");
  }

  // ---- Action: create ----
  if (action === "create") {
    if (args.private_playbook_id !== undefined) {
      problems.push({
        path: "private_playbook_id",
        problem: "omit private_playbook_id when creating a new private playbook",
      });
    }
    if (args.rollback_to_version !== undefined) {
      problems.push({
        path: "rollback_to_version",
        problem: "cannot roll back when creating a new private playbook",
      });
    }
    if (args.archived === true) {
      problems.push({
        path: "archived",
        problem: "cannot create a private playbook as archived",
      });
    }
    if (args.base_version !== undefined) {
      problems.push({
        path: "base_version",
        problem: "omit base_version when creating a new private playbook",
      });
    }
    if (typeof args.title !== "string" || !args.title.trim()) {
      problems.push({ path: "title", problem: "required when creating a new private playbook" });
    }
    if (!args.content || typeof args.content !== "object" || Array.isArray(args.content)) {
      problems.push({
        path: "content",
        problem: "structured PlaybookContent object is required when creating a new private playbook",
      });
    }
    if (problems.length) {
      throw new McpToolError("INVALID_ARGUMENTS", { fields: problems });
    }

    const targetStorage =
      requestedStorage ??
      (ports.privatePlaybooks?.storage === "hosted"
        ? "hosted"
        : ports.remote?.isConnected()
          ? "hosted"
          : "local");
    if (targetStorage === "hosted") {
      if (ports.privatePlaybooks?.storage === "hosted") {
        const customTags = Array.isArray(args.custom_tags)
          ? normalizePrivateCustomTags(args.custom_tags.map(String))
          : [];
        const created = await ports.privatePlaybooks.createPrivatePlaybook({
          title: String(args.title).trim(),
          customTags,
          summary: typeof args.summary === "string" ? args.summary.trim() : undefined,
          appliesTo: asPlaybookAppliesTo(args.applies_to),
          content: args.content as PlaybookContent,
          allowDuplicate: args.allow_duplicate === true,
          importKey: typeof args.import_key === "string" ? args.import_key.trim() : null,
          source: typeof args.import_key === "string" && args.import_key.trim() ? "import" : "ai_via_mcp",
          nowIso,
          ...dryRun,
        });
        return mapSavePrivatePlaybookResult(created, undefined, undefined, "create");
      }
      if (!ports.remote?.isConnected()) {
        throw new McpToolError(
          "SERVICE_UNAVAILABLE",
          undefined,
          [nextStep("CONNECT_ACCOUNT")],
          "Creating a hosted private playbook requires a connected Quiet Winners account (run `quietwinners login` or set QUIETWINNERS_TOKEN), or pass storage `local`.",
        );
      }
      return ports.remote.callTool("save_my_playbook", { ...args, action: "create" });
    }

    if (!ports.privatePlaybooks || ports.privatePlaybooks.storage !== "local") {
      throw new McpToolError(
        "SERVICE_UNAVAILABLE",
        undefined,
        undefined,
        "Local private playbook storage is not configured in this runtime.",
      );
    }

    const customTags = Array.isArray(args.custom_tags)
      ? normalizePrivateCustomTags(args.custom_tags.map(String))
      : [];
    const created = await ports.privatePlaybooks.createPrivatePlaybook({
      title: String(args.title).trim(),
      customTags,
      summary: typeof args.summary === "string" ? args.summary.trim() : undefined,
      appliesTo: asPlaybookAppliesTo(args.applies_to),
      content: args.content as PlaybookContent,
      allowDuplicate: args.allow_duplicate === true,
      importKey: typeof args.import_key === "string" ? args.import_key.trim() : null,
      source: typeof args.import_key === "string" && args.import_key.trim() ? "import" : "ai_via_mcp",
      nowIso,
      ...dryRun,
    });
    return mapSavePrivatePlaybookResult(created, undefined, undefined, "create");
  }

  // ---- Existing playbook actions: evolve, rollback, archive ----
  const rawId = typeof args.private_playbook_id === "string" ? args.private_playbook_id : "";
  if (!isSafePrivatePlaybookId(rawId)) {
    problems.push({ path: "private_playbook_id", problem: "invalid private playbook identifier" });
  }
  if (args.base_version === undefined) {
    problems.push({
      path: "base_version",
      problem: "required when evolving, rolling back, or archiving an existing private playbook",
    });
  }

  const isLocalId = isLocalPrivatePlaybookId(rawId);
  if (isLocalId && requestedStorage === "hosted") {
    problems.push({
      path: "storage",
      problem: "local private_playbook_id cannot target hosted storage",
    });
  }
  if (!isLocalId && requestedStorage === "local") {
    problems.push({
      path: "storage",
      problem: "hosted private_playbook_id cannot target local storage",
    });
  }

  if (action === "rollback") {
    if (args.rollback_to_version === undefined) {
      problems.push({
        path: "rollback_to_version",
        problem: "required when action is rollback",
      });
    }
    if (
      args.title !== undefined ||
      args.custom_tags !== undefined ||
      args.summary !== undefined ||
      args.content !== undefined ||
      args.patch !== undefined ||
      args.archived !== undefined
    ) {
      problems.push({
        path: "rollback_to_version",
        problem: "cannot combine rollback with direct edits or evolution patches in the same call",
      });
    }
  } else if (action === "archive") {
    if (typeof args.archived !== "boolean") {
      problems.push({
        path: "archived",
        problem: "boolean archived flag (true or false) is required when action is archive",
      });
    }
    if (
      args.title !== undefined ||
      args.custom_tags !== undefined ||
      args.summary !== undefined ||
      args.applies_to !== undefined ||
      args.content !== undefined ||
      args.patch !== undefined ||
      args.evolution_action !== undefined ||
      args.rollback_to_version !== undefined
    ) {
      problems.push({
        path: "action",
        problem: "cannot combine action archive with content edits, evolution patches, or rollback",
      });
    }
  } else {
    // evolve: always requires evolution_action and change_reason (never silent full-body overwrite).
    const evoAction = args.evolution_action;
    if (args.content !== undefined) {
      problems.push({
        path: "content",
        problem: "use partial patch with evolution_action and change_reason when evolving a playbook",
      });
    }
    if (
      evoAction !== "REINFORCE" &&
      evoAction !== "REFINE" &&
      evoAction !== "CONFLICT" &&
      evoAction !== "SUPERSEDE"
    ) {
      problems.push({
        path: "evolution_action",
        problem: "required when action is evolve (REINFORCE, REFINE, CONFLICT, or SUPERSEDE)",
      });
    }
    if (typeof args.change_reason !== "string" || args.change_reason.trim().length < 3) {
      problems.push({
        path: "change_reason",
        problem: "required (at least 3 characters) when action is evolve",
      });
    }
    if (args.patch !== undefined && (typeof args.patch !== "object" || args.patch === null || Array.isArray(args.patch))) {
      problems.push({
        path: "patch",
        problem: "must be an object when provided",
      });
    }
  }

  if (problems.length) {
    throw new McpToolError("INVALID_ARGUMENTS", { fields: problems });
  }

  const expectedBaseVersion = Number(args.base_version);

  // Strict ID-prefix routing: local_pb_* NEVER calls remote; UUID NEVER touches local disk.
  if (!isLocalId) {
    if (ports.privatePlaybooks?.storage === "hosted") {
      if (action === "evolve") {
        const evolved = await ports.privatePlaybooks.evolvePrivatePlaybook({
          privatePlaybookId: rawId,
          expectedBaseVersion,
          evolutionAction: args.evolution_action as EvolveAction,
          changeReason: String(args.change_reason).trim(),
          patch: (args.patch as PlaybookEvolutionPatch | undefined) ?? {},
          ...(typeof args.title === "string" ? { title: args.title.trim() } : {}),
          ...(Array.isArray(args.custom_tags)
            ? { customTags: normalizePrivateCustomTags(args.custom_tags.map(String)) }
            : {}),
          ...(typeof args.summary === "string" ? { summary: args.summary.trim() } : {}),
          ...(args.applies_to !== undefined ? { appliesTo: asPlaybookAppliesTo(args.applies_to) } : {}),
          ...(typeof args.archived === "boolean" ? { archived: args.archived } : {}),
          ...(typeof args.reconcile_markdown_sha256 === "string" &&
          args.reconcile_markdown_sha256.trim()
            ? { reconcileMarkdownSha256: args.reconcile_markdown_sha256.trim().toLowerCase() }
            : {}),
          source: "ai_via_mcp",
          nowIso,
          ...dryRun,
        });
        return mapSavePrivatePlaybookResult(evolved, rawId, expectedBaseVersion, "evolve");
      }
      const updated = await ports.privatePlaybooks.updatePrivatePlaybook({
        privatePlaybookId: rawId,
        expectedBaseVersion,
        ...(typeof args.archived === "boolean" ? { archived: args.archived } : {}),
        ...(action === "rollback" ? { rollbackToVersion: Number(args.rollback_to_version) } : {}),
        source: "ai_via_mcp",
        nowIso,
      });
      return mapSavePrivatePlaybookResult(updated, rawId, expectedBaseVersion, action);
    }
    if (!ports.remote?.isConnected()) {
      throw new McpToolError(
        "SERVICE_UNAVAILABLE",
        undefined,
        [nextStep("CONNECT_ACCOUNT")],
        "Updating a hosted private playbook requires a connected Quiet Winners account (run `quietwinners login` or set QUIETWINNERS_TOKEN). Local playbooks use the `local_pb_` prefix.",
      );
    }
    return ports.remote.callTool("save_my_playbook", { ...args, action });
  }

  if (!ports.privatePlaybooks || ports.privatePlaybooks.storage !== "local") {
    throw new McpToolError("PRIVATE_PLAYBOOK_NOT_FOUND", { private_playbook_id: rawId });
  }

  if (action === "evolve") {
    const evolved = await ports.privatePlaybooks.evolvePrivatePlaybook({
      privatePlaybookId: rawId,
      expectedBaseVersion,
      evolutionAction: args.evolution_action as EvolveAction,
      changeReason: String(args.change_reason).trim(),
      patch: (args.patch as PlaybookEvolutionPatch | undefined) ?? {},
      ...(typeof args.title === "string" ? { title: args.title.trim() } : {}),
      ...(Array.isArray(args.custom_tags)
        ? { customTags: normalizePrivateCustomTags(args.custom_tags.map(String)) }
        : {}),
      ...(typeof args.summary === "string" ? { summary: args.summary.trim() } : {}),
      ...(args.applies_to !== undefined ? { appliesTo: asPlaybookAppliesTo(args.applies_to) } : {}),
      ...(typeof args.archived === "boolean" ? { archived: args.archived } : {}),
      ...(typeof args.reconcile_markdown_sha256 === "string" &&
      args.reconcile_markdown_sha256.trim()
        ? { reconcileMarkdownSha256: args.reconcile_markdown_sha256.trim().toLowerCase() }
        : {}),
      source: "ai_via_mcp",
      nowIso,
      ...dryRun,
    });
    return mapSavePrivatePlaybookResult(evolved, rawId, expectedBaseVersion, "evolve");
  }

  const updated = await ports.privatePlaybooks.updatePrivatePlaybook({
    privatePlaybookId: rawId,
    expectedBaseVersion,
    ...(typeof args.archived === "boolean" ? { archived: args.archived } : {}),
    ...(action === "rollback" ? { rollbackToVersion: Number(args.rollback_to_version) } : {}),
    source: "ai_via_mcp",
    nowIso,
  });

  return mapSavePrivatePlaybookResult(updated, rawId, expectedBaseVersion, action);
}

async function buildLocalMatrixSnapshot(
  ports: CorePorts,
  reg: Registry,
  project: StoredProject,
  dispositions: readonly StoredProjectDisposition[],
): Promise<Record<string, unknown>> {
  const columns = (
    project.matrixColumns.length ? project.matrixColumns : [...DEFAULT_MATRIX_COLUMNS]
  ).filter((q) => reg.questions.has(q));

  const rowTargets: Array<{
    site: string;
    isSelf: boolean;
    disposition: SiteDispositionStatus | null;
  }> = [];
  const seen = new Set<string>();
  if (project.myDomain) {
    seen.add(project.myDomain);
    rowTargets.push({ site: project.myDomain, isSelf: true, disposition: null });
  }
  for (const d of dispositions) {
    if (d.status !== "core_rival" || seen.has(d.host)) continue;
    seen.add(d.host);
    rowTargets.push({ site: d.host, isSelf: false, disposition: d.status });
  }

  const rows = [];
  for (const target of rowTargets) {
    const findings = (await ports.siteResearch.getFindings(target.site)).filter((f) => f.state === "valid");
    const latestByQ = new Map<string, StoredFinding>();
    for (const f of findings) {
      const prev = latestByQ.get(f.question);
      if (!prev || (prev.layer === "official" && f.layer === "private")) {
        latestByQ.set(f.question, f);
      } else if (prev.layer === f.layer) {
        latestByQ.set(f.question, f);
      }
    }
    const cells = columns.map((question) => {
      const found = latestByQ.get(question);
      if (!found) {
        return {
          question,
          status: "missing",
          by: null,
          statement: null,
          value: null,
          as_of: null,
        };
      }
      return {
        question,
        status: "available",
        by: found.layer === "official" ? "official" : "you",
        statement: found.statement,
        value: found.value ?? null,
        as_of: found.asOf,
      };
    });
    rows.push({
      site: target.site,
      is_self: target.isSelf,
      disposition: target.disposition,
      cells,
    });
  }

  return { columns, rows };
}

async function handleGetMyProjects(
  ports: CorePorts,
  reg: Registry,
  args: Record<string, unknown>,
): Promise<McpToolOutcome> {
  if (!ports.projects) {
    throw new McpToolError(
      "SERVICE_UNAVAILABLE",
      undefined,
      undefined,
      "Project storage is not configured in this runtime.",
    );
  }

  const logsLimit = typeof args.logs_limit === "number" ? args.logs_limit : 15;
  const includeMatrix = args.include_matrix === true;

  let projects: StoredProject[];
  if (typeof args.project_id === "string") {
    const one = await ports.projects.getProjectById(args.project_id);
    if (!one) {
      throw new McpToolError("PROJECT_NOT_FOUND", { project_id: args.project_id });
    }
    projects = [one];
  } else {
    projects = await ports.projects.listProjects({
      includeArchived: args.include_archived === true,
    });
  }

  const formatted = [];
  for (const project of projects) {
    const [dispositions, packetLogs] = await Promise.all([
      ports.projects.getProjectDispositions(project.id),
      ports.projects.getProjectLogs(project.id, Math.max(logsLimit, 50)),
    ]);
    const recentLogs = packetLogs.slice(0, logsLimit);
    const contextPacket = buildProjectContextPacket(project, dispositions, packetLogs);
    const matrixSnapshot = includeMatrix
      ? await buildLocalMatrixSnapshot(ports, reg, project, dispositions)
      : null;

    formatted.push({
      project_id: project.id,
      name: project.name,
      my_domain: project.myDomain,
      pitch: project.pitch,
      matrix_columns: project.matrixColumns,
      status: project.status,
      base_version: project.baseVersion,
      updated_at: project.updatedAt,
      updated_via: project.updatedVia,
      dispositions: dispositions.map((d) => ({
        site: d.host,
        status: d.status,
        reason: d.reason,
        updated_at: d.updatedAt,
      })),
      recent_logs: recentLogs.map((l) => ({
        log_id: l.id,
        log_type: l.logType,
        playbook_id: l.playbookId,
        playbook_status: l.playbookStatus,
        site: l.host,
        note: l.note,
        source: l.source,
        created_at: l.createdAt,
      })),
      context_packet: contextPacket,
      ...(includeMatrix ? { matrix_snapshot: matrixSnapshot } : {}),
    });
  }

  return okOutcome({
    storage: ports.projects.storage,
    projects: formatted,
  });
}

async function handleSaveMyProject(
  ports: CorePorts,
  reg: Registry,
  args: Record<string, unknown>,
): Promise<McpToolOutcome> {
  if (!ports.projects) {
    throw new McpToolError(
      "SERVICE_UNAVAILABLE",
      undefined,
      undefined,
      "Project storage is not configured in this runtime.",
    );
  }

  const problems: Array<{ path: string; problem: string }> = [];

  if (args.name !== undefined && String(args.name).trim().length === 0) {
    problems.push({ path: "name", problem: "must not be empty" });
  }

  let myDomain: string | undefined;
  if (args.my_domain !== undefined) {
    const host = normalizeHost(String(args.my_domain));
    if (!host) problems.push({ path: "my_domain", problem: "not a public website host name" });
    else myDomain = host;
  }

  let matrixColumns: string[] | undefined;
  if (Array.isArray(args.matrix_columns)) {
    matrixColumns = [];
    args.matrix_columns.forEach((raw, idx) => {
      const q = String(raw);
      if (!reg.questions.has(q)) {
        problems.push({ path: `matrix_columns[${idx}]`, problem: `unknown question id "${q}"` });
      } else {
        matrixColumns!.push(q);
      }
    });
  }

  const dispositions: UpsertDispositionInput[] = [];
  if (Array.isArray(args.dispositions)) {
    args.dispositions.forEach((raw, idx) => {
      const entry = raw as Record<string, unknown>;
      const host = normalizeHost(String(entry.site ?? ""));
      if (!host) {
        problems.push({
          path: `dispositions[${idx}].site`,
          problem: "not a public website host name",
        });
      } else {
        dispositions.push({
          host,
          status: String(entry.status) as SiteDispositionStatus,
          reason: typeof entry.reason === "string" ? entry.reason.trim() || null : null,
        });
      }
    });
  }

  const appendLogs: AppendProjectLogInput[] = [];
  if (Array.isArray(args.append_logs)) {
    args.append_logs.forEach((raw, idx) => {
      const entry = raw as Record<string, unknown>;
      const logType = String(entry.log_type) as ProjectLogType;
      const playbookId =
        typeof entry.playbook_id === "string" ? entry.playbook_id.trim() || null : null;
      const playbookStatus =
        typeof entry.playbook_status === "string"
          ? (entry.playbook_status as PlaybookStatus)
          : null;
      if (logType === "playbook_status") {
        if (!playbookId) {
          problems.push({
            path: `append_logs[${idx}].playbook_id`,
            problem: "required when log_type is playbook_status",
          });
        }
        if (!playbookStatus) {
          problems.push({
            path: `append_logs[${idx}].playbook_status`,
            problem: "required when log_type is playbook_status",
          });
        }
      }
      let host: string | null = null;
      if (entry.site !== undefined) {
        const normalized = normalizeHost(String(entry.site));
        if (!normalized) {
          problems.push({
            path: `append_logs[${idx}].site`,
            problem: "not a public website host name",
          });
        } else {
          host = normalized;
        }
      }
      const note = String(entry.note ?? "").trim();
      if (!note) {
        problems.push({
          path: `append_logs[${idx}].note`,
          problem: "must not be empty",
        });
      }
      appendLogs.push({
        logType,
        playbookId,
        playbookStatus,
        host,
        note,
        source: "ai_via_mcp",
      });
    });
  }

  if (problems.length) {
    throw new McpToolError("INVALID_ARGUMENTS", { fields: problems });
  }

  const nowIso = ports.clock.now().toISOString();
  const updatedVia =
    typeof args.updated_via === "string" && args.updated_via.trim()
      ? args.updated_via.trim()
      : ports.projects.storage === "local"
        ? "local_mcp"
        : "mcp";

  const isCreate = args.project_id === undefined;
  if (isCreate) {
    const name = typeof args.name === "string" ? args.name.trim() : "";
    if (!name) {
      throw new McpToolError("INVALID_ARGUMENTS", {
        fields: [{ path: "name", problem: "required when creating a new project" }],
      });
    }
    if (args.archived === true) {
      throw new McpToolError("INVALID_ARGUMENTS", {
        fields: [{ path: "archived", problem: "cannot create a project as archived" }],
      });
    }
    const created = await ports.projects.createProject(
      {
        name,
        myDomain: myDomain ?? null,
        pitch: typeof args.pitch === "string" ? args.pitch.trim() || null : null,
        matrixColumns: matrixColumns ?? [],
        updatedAt: nowIso,
        updatedVia,
      },
      {
        dispositions,
        appendLogs,
        logsRetentionLimit: DEFAULT_PROJECT_LOGS_RETENTION,
      },
    );
    return okOutcome({
      storage: ports.projects.storage,
      created: true,
      project_id: created.project.id,
      project_status: created.project.status === "archived" ? "archived" : "active",
      base_version: created.project.baseVersion,
      updated_at: created.project.updatedAt,
      updated_via: created.project.updatedVia,
      dispositions_saved: created.dispositionsSaved,
      logs_appended: created.logsAppended,
    });
  }

  const projectId = String(args.project_id);
  const profilePatch: UpdateProjectProfilePatch = {};
  if (typeof args.name === "string") profilePatch.name = args.name.trim();
  if (myDomain !== undefined) profilePatch.myDomain = myDomain;
  if (typeof args.pitch === "string") profilePatch.pitch = args.pitch.trim() || null;
  if (matrixColumns !== undefined) profilePatch.matrixColumns = matrixColumns;
  if (args.archived === true) profilePatch.status = "archived";
  else if (args.archived === false) profilePatch.status = "active";

  const hasProfileMutation = Object.keys(profilePatch).length > 0;
  const hasSubMutation = dispositions.length > 0 || appendLogs.length > 0;
  if (!hasProfileMutation && !hasSubMutation) {
    throw new McpToolError("INVALID_ARGUMENTS", {
      fields: [
        {
          path: "project_id",
          problem: "provide at least one profile field, archived flag, disposition, or log entry",
        },
      ],
    });
  }

  if (hasProfileMutation && args.base_version === undefined) {
    throw new McpToolError("INVALID_ARGUMENTS", {
      fields: [
        {
          path: "base_version",
          problem: "required when updating project profile fields or archived status",
        },
      ],
    });
  }

  const expectedBaseVersion =
    args.base_version !== undefined ? Number(args.base_version) : undefined;
  const result = await ports.projects.mutateProject({
    projectId,
    expectedBaseVersion,
    profilePatch: hasProfileMutation ? profilePatch : undefined,
    dispositions,
    appendLogs,
    updatedAt: nowIso,
    updatedVia,
    logsRetentionLimit: DEFAULT_PROJECT_LOGS_RETENTION,
  });

  if (!result.ok) {
    if (result.code === "PROJECT_NOT_FOUND") {
      throw new McpToolError("PROJECT_NOT_FOUND", { project_id: projectId });
    }
    if (result.code === "PROJECT_FROZEN") {
      throw new McpToolError("PROJECT_FROZEN", { project_id: projectId });
    }
    if (result.code === "PROJECT_ARCHIVED") {
      throw new McpToolError("INVALID_ARGUMENTS", {
        fields: [
          {
            path: "archived",
            problem:
              "project is archived; set archived to false with base_version to restore before editing",
          },
        ],
      });
    }
    throw new McpToolError(
      "PROJECT_VERSION_CONFLICT",
      {
        project_id: projectId,
        expected_version: expectedBaseVersion ?? 0,
        current_version: result.currentVersion,
        updated_at: result.updatedAt,
        updated_via: result.updatedVia,
      },
      [nextStep("INSPECT_PROJECTS", { project_id: projectId })],
    );
  }

  return okOutcome({
    storage: ports.projects.storage,
    created: false,
    project_id: result.project.id,
    project_status: result.project.status === "archived" ? "archived" : "active",
    base_version: result.project.baseVersion,
    updated_at: result.project.updatedAt,
    updated_via: result.project.updatedVia,
    dispositions_saved: result.dispositionsSaved,
    logs_appended: result.logsAppended,
  });
}

function findLocalProjectIdInWatchArgs(args: Record<string, unknown>): string | null {
  if (typeof args.project_id === "string" && isLocalProjectId(args.project_id)) {
    return args.project_id;
  }
  for (const key of ["link_project_ids", "unlink_project_ids"] as const) {
    const list = args[key];
    if (!Array.isArray(list)) continue;
    for (const id of list) {
      if (typeof id === "string" && isLocalProjectId(id)) return id;
    }
  }
  return null;
}

async function handleWatchTool(
  ports: CorePorts,
  name: "get_watch_updates" | "get_watchlist" | "update_watchlist" | "record_watch_feedback",
  args: Record<string, unknown>,
): Promise<McpToolOutcome> {
  if (ports.remote?.isConnected()) {
    const localProjectId = findLocalProjectIdInWatchArgs(args);
    if (localProjectId) {
      throw new McpToolError("WATCH_LOCAL_PROJECT_NOT_ALLOWED", {
        project_id: localProjectId,
      });
    }
    return ports.remote.callTool(name, args);
  }
  throw new McpToolError(
    "WATCHES_NOT_AVAILABLE",
    undefined,
    [nextStep("CONNECT_ACCOUNT")],
    `${name} requires a connected Quiet Winners account or a local watch store. Run \`quietwinners login\` or set QUIETWINNERS_TOKEN.`,
  );
}

async function handleQuerySiteData(
  ports: CorePorts,
  args: Record<string, unknown>,
): Promise<McpToolOutcome> {
  if (ports.remote?.isConnected()) {
    return ports.remote.callTool("query_site_data", args);
  }
  throw new McpToolError(
    "SERVICE_UNAVAILABLE",
    undefined,
    [nextStep("CONNECT_ACCOUNT")],
    "query_site_data requires a connected Quiet Winners account or a configured data source provider. Run `quietwinners login` or set QUIETWINNERS_TOKEN.",
  );
}

async function handleOperatorTool(
  ports: CorePorts,
  name: "get_operator_profile" | "quote_operator_xray" | "run_operator_xray",
  args: Record<string, unknown>,
): Promise<McpToolOutcome> {
  if (name === "get_operator_profile" || name === "quote_operator_xray") {
    const hasSlug = typeof args.operator_slug === "string" && args.operator_slug.trim().length > 0;
    const hasHost = typeof args.host === "string" && args.host.trim().length > 0;
    if (!hasSlug && !hasHost) {
      throw new McpToolError("INVALID_ARGUMENTS", {
        fields: [{ path: "operator_slug", problem: "provide either operator_slug or host" }],
      });
    }
  }
  if (ports.remote?.isConnected()) {
    return ports.remote.callTool(name, args);
  }
  throw new McpToolError(
    "SERVICE_UNAVAILABLE",
    undefined,
    [nextStep("CONNECT_ACCOUNT")],
    `${name} is a cloud-only tool and requires a connected Quiet Winners account. Run \`quietwinners login\` or set QUIETWINNERS_TOKEN.`,
  );
}

const HOSTED_ONLY_TOOLS = new Set<McpToolName>([
  "search_leaderboard",
  "get_teardown_report",
  "buy_teardown_report",
  "get_account_credits",
  "lookup_site_traffic",
  "request_hosted_teardown",
]);

/** Creates a unified MCP tool dispatcher backed by the pluggable ports. */
export function createToolDispatcher(ports: CorePorts) {
  const reg = ports.registry ?? defaultRegistry();

  return async (name: McpToolName, args: Record<string, unknown>): Promise<McpToolOutcome> => {
    if (HOSTED_ONLY_TOOLS.has(name)) {
      if (ports.remote?.isConnected()) {
        return ports.remote.callTool(name, args);
      }
      throw new McpToolError(
        name === "request_hosted_teardown" ? "HOSTED_UNAVAILABLE" : "SERVICE_UNAVAILABLE",
        undefined,
        undefined,
        `${name} requires a connected Quiet Winners account. Run \`quietwinners login\` or set QUIETWINNERS_TOKEN.`,
      );
    }

    switch (name) {
      case "plan_teardown":
        return handlePlanTeardown(ports, reg, args);
      case "confirm_teardown_plan":
        return handleConfirmTeardownPlan(ports, reg, args);
      case "get_site_research":
        return handleGetSiteResearch(ports, reg, args);
      case "record_findings":
        return handleRecordFindings(ports, reg, args);
      case "query_data_source":
        return handleQueryDataSource(ports, reg, args);
      case "run_site_judgment":
        return handleRunSiteJudgment(ports, reg, args);
      case "save_teardown_report":
        return handleSaveTeardownReport(ports, reg, args);
      case "get_task_result":
        return handleGetTaskResult(ports, args);
      case "search_playbooks":
        return handleSearchPlaybooks(ports, args);
      case "get_playbook":
        return handleGetPlaybook(ports, args);
      case "get_my_playbooks":
        return handleGetMyPlaybooks(ports, args);
      case "save_my_playbook":
        return handleSaveMyPlaybook(ports, args);
      case "get_my_projects":
        return handleGetMyProjects(ports, reg, args);
      case "save_my_project":
        return handleSaveMyProject(ports, reg, args);
      case "get_watch_updates":
      case "get_watchlist":
      case "update_watchlist":
      case "record_watch_feedback":
        return handleWatchTool(ports, name, args);
      case "query_site_data":
        return handleQuerySiteData(ports, args);
      case "get_operator_profile":
      case "quote_operator_xray":
      case "run_operator_xray":
        return handleOperatorTool(ports, name, args);
      default:
        throw new McpToolError("INTERNAL_ERROR", undefined, undefined, `Unhandled tool: ${name}`);
    }
  };
}

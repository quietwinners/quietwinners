// Pure teardown planner: scope normalization, requirement closure, delta, pricing, caps, and assignments.
import {
  AGENT_KINDS,
  capabilityRequirement,
  closeRequirement,
  contextFor,
  type ContextPolicy,
  isOfferedPreset,
  type Level,
  LEVEL_NAME,
  mergeRequirements,
  presetContextPolicy,
  presetRequirement,
  type Registry,
  type Requirement,
  sortedIds,
} from "./registry.js";

export const DEFAULT_MODE = "full";
const HANDS_ON_UNIT = "hands_on";

export interface ScopeInput {
  mode?: string;
  focus?: readonly string[];
  forceRefreshQuestions?: readonly string[];
}

export interface HostCaps {
  browser: boolean;
  subagents: boolean;
}

export interface PlanScope {
  mode: string | null;
  focus: string[];
  forceRefreshQuestions?: string[];
}

export interface FieldProblem {
  path: string;
  problem: string;
}

const uniqueSorted = (values: readonly string[] | undefined) => [...new Set(values ?? [])].sort();

export function validateForceRefreshQuestions(
  reg: Registry,
  questions: readonly string[] | undefined,
  options: { allowFree?: boolean } = {},
): FieldProblem[] {
  const problems: FieldProblem[] = [];
  const allowFree = options.allowFree ?? true;
  for (const [i, id] of (questions ?? []).entries()) {
    const q = reg.questions.get(id);
    if (!q) {
      problems.push({
        path: `force_refresh_questions[${i}]`,
        problem: `"${id}" is not a known question`,
      });
    } else if (!allowFree && isFreeQuestion(reg, id)) {
      problems.push({
        path: `force_refresh_questions[${i}]`,
        problem: `"${id}" cannot be force-refreshed`,
      });
    }
  }
  return problems;
}

/** Which ids each action of confirm_teardown_plan takes, and which it does not. */
const CONFIRM_FIELDS: Readonly<Record<string, { required: readonly string[]; forbidden: readonly string[] }>> = {
  confirm: { required: ["plan_token"], forbidden: ["plan_id", "confirm_code"] },
  complete: { required: ["plan_id"], forbidden: ["plan_token", "confirm_code"] },
  cancel: { required: ["plan_id"], forbidden: ["plan_token", "confirm_code"] },
  raise_cap: { required: ["plan_id", "confirm_code"], forbidden: ["plan_token"] },
};

/** What is wrong with the ids a call of confirm_teardown_plan gives for its action. */
export function confirmPlanProblems(args: Readonly<Record<string, unknown>>): FieldProblem[] {
  const action = args.action === undefined ? "confirm" : args.action;
  const rule = typeof action === "string" && Object.hasOwn(CONFIRM_FIELDS, action) ? CONFIRM_FIELDS[action]! : null;
  if (!rule) return [{ path: "action", problem: `unknown action \`${String(action)}\`` }];
  return [
    ...rule.required
      .filter((f) => typeof args[f] !== "string" || !String(args[f]).trim())
      .map((f) => ({ path: f, problem: `required when action is \`${String(action)}\`` })),
    ...rule.forbidden
      .filter((f) => args[f] !== undefined)
      .map((f) => ({ path: f, problem: `not used when action is \`${String(action)}\`` })),
  ];
}

export function normalizeScope(
  reg: Registry,
  input: ScopeInput,
): { ok: true; scope: PlanScope } | { ok: false; problems: FieldProblem[] } {
  const problems: FieldProblem[] = [];
  const focus = uniqueSorted(input.focus);
  const forceRefreshQuestions = uniqueSorted(input.forceRefreshQuestions);
  if (input.mode !== undefined && !isOfferedPreset(reg, input.mode)) {
    problems.push({ path: "mode", problem: `"${input.mode}" is not an available mode` });
  }
  if (input.mode === "quick" && focus.length) {
    problems.push({ path: "mode", problem: "`quick` cannot be combined with `focus`" });
  }
  for (const [i, id] of (input.focus ?? []).entries()) {
    if (!reg.raw.capabilities[id]) {
      problems.push({ path: `focus[${i}]`, problem: `"${id}" is not a shortcut entry point` });
    }
  }
  problems.push(...validateForceRefreshQuestions(reg, input.forceRefreshQuestions));
  if (problems.length) return { ok: false, problems };
  const mode = input.mode ?? (focus.length ? null : DEFAULT_MODE);
  return {
    ok: true,
    scope: {
      mode,
      focus,
      ...(forceRefreshQuestions.length ? { forceRefreshQuestions } : {}),
    },
  };
}

export type HandsOnStatus = "included" | "skipped_no_browser" | "not_in_scope";

export interface ScopeRequirement {
  required: Requirement;
  background: Requirement;
  notTested: Requirement;
  handsOn: HandsOnStatus;
  contextPolicy: ContextPolicy;
}

export function scopeRequirement(
  reg: Registry,
  scope: PlanScope,
  host: HostCaps,
): ScopeRequirement {
  const parts: Requirement[] = [];
  if (scope.mode) parts.push(presetRequirement(reg, scope.mode));
  for (const id of scope.focus) {
    parts.push(capabilityRequirement(reg, id, { includeOptional: host.browser }));
  }
  const closure = closeRequirement(reg, mergeRequirements(...parts));
  const contextPolicy: ContextPolicy = scope.mode ? presetContextPolicy(reg, scope.mode) : "none";
  const context = contextFor(reg, closure, contextPolicy);

  const notTested: Requirement = new Map();
  const isHandsOn = (id: string) => reg.questions.get(id)!.unit === HANDS_ON_UNIT;
  const hadHandsOn = [...closure.keys()].some(isHandsOn);
  if (!host.browser) {
    for (const req of [closure, context]) {
      for (const [id, level] of [...req]) {
        if (!isHandsOn(id)) continue;
        if (req === closure) notTested.set(id, level);
        req.delete(id);
      }
    }
  }
  const handsOn: HandsOnStatus = !hadHandsOn
    ? "not_in_scope"
    : host.browser
      ? "included"
      : "skipped_no_browser";
  return { required: closure, background: context, notTested, handsOn, contextPolicy };
}

export type CoverageLevel = (question: string) => Level | 0;

export interface PlanDelta {
  required: Requirement;
  background: Requirement;
  reused: string[];
}

export interface PlanDeltaOptions {
  /** Question ids that must be re-collected even when fresh findings exist. */
  forceRefreshQuestions?: readonly string[];
}

export function planDelta(
  reg: Registry,
  scope: ScopeRequirement,
  coverage: CoverageLevel,
  options: PlanDeltaOptions = {},
): PlanDelta {
  const forceRefresh = new Set(options.forceRefreshQuestions ?? []);
  const required: Requirement = new Map();
  const reused: string[] = [];
  for (const [id, level] of scope.required) {
    if (!reg.root.has(id) && !forceRefresh.has(id) && coverage(id) >= level) reused.push(id);
    else required.set(id, level);
  }
  const background: Requirement = new Map();
  for (const [id, level] of scope.background) {
    if (forceRefresh.has(id) || coverage(id) < level) background.set(id, level);
  }
  return { required, background, reused: sortedIds(reg, reused) };
}

export interface PriceList {
  version: string;
  data: Readonly<Record<string, number>>;
  judgments: Readonly<Record<string, { quick: number; deep: number }>>;
}

export interface AutoSourceQuote {
  question: string;
  units: number;
  reused: boolean;
  background: boolean;
}

export interface OnDemandQuote {
  question: string;
  needs: string[];
  after: string[];
  quoteItems: number;
  unitsPerItem: number;
}

export interface JudgmentQuote {
  judgment: string;
  level: Level;
  units: number;
  reused: boolean;
}

export interface PlanQuote {
  auto: AutoSourceQuote[];
  onDemand: OnDemandQuote[];
  judgments: JudgmentQuote[];
  autoUnits: number;
  onDemandUnits: number;
  judgmentUnits: number;
  usageUnits?: number;
  siteScreenshots?: number;
  totalUnits: number;
}

/**
 * Optional pricing strategy hooks injected by a host runtime to customize how
 * data questions are quoted.
 */
export interface PricingStrategy {
  /** Overrides the unit price quoted for a single auto-fetched data question. */
  quoteAutoUnits?(reg: Registry, prices: PriceList, question: string): number;
  /** Overrides the per-item unit price quoted for an on-demand data question. */
  quoteOnDemandItemUnits?(reg: Registry, prices: PriceList, question: string): number;
  /** Optional post-processing pass over auto-fetched source quotes before totals are summed. */
  adjustAutoQuotes?(reg: Registry, prices: PriceList, quotes: AutoSourceQuote[]): void;
}

export function isFreeQuestion(reg: Registry, question: string): boolean {
  const q = reg.questions.get(question);
  return !!q && (q.cost === "free" || q.cost === "host");
}

export function dataQuestionUnits(reg: Registry, prices: PriceList, question: string): number {
  if (isFreeQuestion(reg, question)) return 0;
  const price = prices.data[question];
  if (price === undefined) {
    throw new Error(
      `planner: no price for data question "${question}" in price list ${prices.version}`,
    );
  }
  return price;
}

const isAutoSource = (q: { kind: string; fetchMode: string | null }) =>
  q.kind === "data" && (q.fetchMode === "auto_on_confirm" || q.fetchMode === "derived");

export function quotePlan(
  reg: Registry,
  scope: ScopeRequirement,
  delta: PlanDelta,
  prices: PriceList,
  strategy?: PricingStrategy,
  mode: string | null = null,
): PlanQuote {
  const quoteAuto = (id: string) =>
    strategy?.quoteAutoUnits
      ? strategy.quoteAutoUnits(reg, prices, id)
      : dataQuestionUnits(reg, prices, id);
  const quoteOnDemandItem = (id: string) =>
    strategy?.quoteOnDemandItemUnits
      ? strategy.quoteOnDemandItemUnits(reg, prices, id)
      : dataQuestionUnits(reg, prices, id);
  const auto: AutoSourceQuote[] = [];
  const onDemand: OnDemandQuote[] = [];
  const judgmentUnits = new Map<string, { all: Level[]; open: Level[] }>();
  for (const id of sortedIds(reg, scope.required.keys())) {
    const q = reg.questions.get(id)!;
    const open = delta.required.has(id);
    if (isAutoSource(q)) {
      auto.push({
        question: id,
        units: open ? quoteAuto(id) : 0,
        reused: !open,
        background: false,
      });
    } else if (q.kind === "data" && q.fetchMode === "on_demand" && open) {
      onDemand.push({
        question: id,
        needs: [...q.requiresParams],
        after: prerequisitesOf(reg, id),
        quoteItems: (mode !== null ? q.quoteItemsByMode[mode] : undefined) ?? q.quoteItems ?? 1,
        unitsPerItem: quoteOnDemandItem(id),
      });
    } else if (q.kind === "judgment") {
      const entry = judgmentUnits.get(q.unit) ?? { all: [], open: [] };
      entry.all.push(scope.required.get(id)!);
      if (open) entry.open.push(delta.required.get(id)!);
      judgmentUnits.set(q.unit, entry);
    }
  }
  for (const id of sortedIds(reg, delta.background.keys())) {
    if (isAutoSource(reg.questions.get(id)!)) {
      auto.push({
        question: id,
        units: quoteAuto(id),
        reused: false,
        background: true,
      });
    }
  }
  strategy?.adjustAutoQuotes?.(reg, prices, auto);
  const judgments: JudgmentQuote[] = [...judgmentUnits].map(([unit, levels]) => {
    const reused = levels.open.length === 0;
    const level = Math.max(...(reused ? levels.all : levels.open)) as Level;
    const price = prices.judgments[unit];
    if (!price) throw new Error(`planner: no judgment price for "${unit}" in ${prices.version}`);
    return { judgment: unit, level, units: reused ? 0 : price[LEVEL_NAME[level]], reused };
  });
  const autoUnits = auto.reduce((sum, a) => sum + a.units, 0);
  const onDemandUnits = onDemand.reduce((sum, o) => sum + o.quoteItems * o.unitsPerItem, 0);
  const judgmentTotal = judgments.reduce((sum, j) => sum + j.units, 0);
  return {
    auto,
    onDemand,
    judgments,
    autoUnits,
    onDemandUnits,
    judgmentUnits: judgmentTotal,
    totalUnits: autoUnits + onDemandUnits + judgmentTotal,
  };
}

export function prerequisitesOf(reg: Registry, question: string): string[] {
  const out = new Set<string>();
  for (const rule of reg.rules) {
    if (rule.question !== question) continue;
    for (const [target] of rule.targets) if (target !== question) out.add(target);
  }
  return sortedIds(reg, out);
}

const CAP_MIN_HEADROOM_UNITS = 300;
const UNITS_PER_CREDIT = 10;

export function defaultCapUnits(quoteUnits: number): number {
  if (quoteUnits <= 0) return 0;
  return Math.max(Math.ceil(quoteUnits * 1.5), quoteUnits + CAP_MIN_HEADROOM_UNITS);
}

export function capRangeUnits(quote: Pick<PlanQuote, "autoUnits" | "totalUnits">): {
  min: number;
  max: number;
} {
  return { min: quote.autoUnits, max: defaultCapUnits(quote.totalUnits) };
}

export function proposedCapUnits(capUnits: number, rejectedUnits: number): number {
  const raw =
    capUnits > 0
      ? Math.max(capUnits + rejectedUnits, Math.ceil(capUnits * 1.5))
      : Math.max(Math.ceil(rejectedUnits * 1.5), rejectedUnits + CAP_MIN_HEADROOM_UNITS);
  return Math.ceil(raw / UNITS_PER_CREDIT) * UNITS_PER_CREDIT;
}

export type Runner = "subagent" | "main";

export interface Assignment {
  key: string;
  title: string;
  units: string[];
  questions: string[];
  methodFiles: string[];
  runner: Runner;
}

const TOKENS_PER_ROUND = 2_400;
const BASE_CONTEXT_TOKENS = 40_000;
const OVERHEAD_ROUNDS = 5;
const MAX_RESEARCH_GROUPS = 4;
const K_STAR_PER_QUESTION = Math.sqrt(
  TOKENS_PER_ROUND /
    (2 * OVERHEAD_ROUNDS * BASE_CONTEXT_TOKENS + TOKENS_PER_ROUND * OVERHEAD_ROUNDS ** 2),
);
const LOAD_WEIGHT = 3;

interface Cluster {
  questions: string[];
  sources: Set<string>;
}

function researchPrerequisites(
  reg: Registry,
  levels: ReadonlyMap<string, Level>,
  research: ReadonlySet<string>,
): Map<string, Set<string>> {
  const direct = (question: string, level: Level): string[] =>
    reg.rules
      .filter((r) => r.question === question && r.at <= level)
      .flatMap((r) => r.targets.map(([t]) => t))
      .filter((t) => t !== question);
  const out = new Map<string, Set<string>>();
  for (const id of research) {
    const level = levels.get(id)!;
    const before = new Set<string>();
    for (const target of direct(id, level)) {
      if (research.has(target)) before.add(target);
      const q = reg.questions.get(target);
      if (q?.kind === "data" && q.fetchMode === "on_demand") {
        for (const next of direct(target, q.max)) if (research.has(next)) before.add(next);
      }
    }
    out.set(id, before);
  }
  return out;
}

function researchClusters(
  reg: Registry,
  levels: ReadonlyMap<string, Level>,
  research: ReadonlySet<string>,
): Cluster[] {
  const before = researchPrerequisites(reg, levels, research);
  const parent = new Map<string, string>([...research].map((id) => [id, id]));
  const find = (id: string): string => {
    let root = id;
    while (parent.get(root) !== root) root = parent.get(root)!;
    parent.set(id, root);
    return root;
  };
  for (const [id, deps] of before) for (const dep of deps) parent.set(find(id), find(dep));
  const groups = new Map<string, string[]>();
  for (const id of sortedIds(reg, research)) {
    const root = find(id);
    groups.set(root, [...(groups.get(root) ?? []), id]);
  }
  return [...groups.values()].map((members) => {
    const ordered: string[] = [];
    const left = new Set(members);
    while (left.size) {
      const ready = sortedIds(reg, left).find((id) =>
        [...before.get(id)!].every((dep) => !left.has(dep)),
      )!;
      ordered.push(ready);
      left.delete(ready);
    }
    const sources = new Set(members.flatMap((id) => [...reg.questions.get(id)!.sources]));
    return { questions: ordered, sources };
  });
}

function packClusters(clusters: readonly Cluster[], k: number): Cluster[] {
  if (k <= 0) return [];
  const sorted = [...clusters].sort(
    (a, b) =>
      b.questions.length - a.questions.length || a.questions[0]!.localeCompare(b.questions[0]!),
  );
  const total = sorted.reduce((sum, c) => sum + c.questions.length, 0);
  const target = total / k;
  const bins: Cluster[] = [];
  for (const cluster of sorted) {
    if (bins.length < k) {
      bins.push({ questions: [...cluster.questions], sources: new Set(cluster.sources) });
      continue;
    }
    let best = 0;
    let bestScore = Number.NEGATIVE_INFINITY;
    for (const [i, bin] of bins.entries()) {
      const overlap = cluster.sources.size
        ? [...cluster.sources].filter((s) => bin.sources.has(s)).length / cluster.sources.size
        : 0;
      const load = bin.questions.length;
      const overflow = Math.max(0, load + cluster.questions.length - target) / target;
      const score = overlap - LOAD_WEIGHT * overflow - 0.1 * (load / target);
      if (score > bestScore) {
        best = i;
        bestScore = score;
      }
    }
    const bin = bins[best]!;
    bin.questions.push(...cluster.questions);
    for (const source of cluster.sources) bin.sources.add(source);
  }
  return bins;
}

export function planAssignments(
  reg: Registry,
  delta: Pick<PlanDelta, "required" | "background">,
  host: HostCaps,
): Assignment[] {
  const levels = mergeRequirements(delta.required, delta.background);
  const kindOf = (id: string) => reg.questions.get(id)!.kind;
  const ids = sortedIds(reg, levels.keys());
  const research = new Set(ids.filter((id) => kindOf(id) === "research"));
  const handsOn = ids.filter((id) => kindOf(id) === "hands-on");
  const hostJudgments = ids.filter((id) => kindOf(id) === "host-judgment");

  const kStar = research.size * K_STAR_PER_QUESTION;
  const delegate = host.subagents && kStar >= 1;
  const clusters = researchClusters(reg, levels, research);
  const k = !research.size
    ? 0
    : delegate
      ? Math.max(1, Math.min(MAX_RESEARCH_GROUPS, clusters.length, Math.round(kStar)))
      : 1;
  const bins = packClusters(clusters, k);

  const out: Assignment[] = [];
  const unitOrder = (a: string, b: string) => unitIndex(reg, a) - unitIndex(reg, b);
  const push = (questions: readonly string[], runner: Runner, title?: string) => {
    if (!questions.length) return;
    const units = [...new Set(questions.map((id) => reg.questions.get(id)!.unit))].sort(unitOrder);
    out.push({
      key: `a${out.length + 1}`,
      title: title ?? units.map((u) => reg.raw.units[u]!.title).join(", "),
      units,
      questions: questions.map((id) => `${id}@${LEVEL_NAME[levels.get(id)!]}`),
      methodFiles: [...new Set(units.map((u) => reg.raw.units[u]!.method).filter(isString))].sort(),
      runner,
    });
  };
  for (const bin of bins) push(bin.questions, delegate ? "subagent" : "main");
  push(handsOn, "main");
  push(hostJudgments, "main", "Judgments");
  return out;
}

const isString = (value: unknown): value is string => typeof value === "string";

function unitIndex(reg: Registry, unit: string): number {
  return Object.keys(reg.raw.units).indexOf(unit);
}

export function agentQuestionCount(reg: Registry, req: ReadonlyMap<string, Level>): number {
  return [...req.keys()].filter((id) => AGENT_KINDS.has(reg.questions.get(id)!.kind)).length;
}

/**
 * Rough estimate of cumulative host AI input context tokens read across turns (including repeated
 * prompt-cached prefix reads), separate from Quiet Winners credits.
 */
export function hostEffortTokens(
  agentQuestions: number,
  researchGroups: number,
): { low: number; high: number } {
  if (agentQuestions <= 0) return { low: 0, high: 0 };
  const k = Math.max(1, researchGroups);
  const tokens = (rounds: number) => {
    const n = rounds + k * OVERHEAD_ROUNDS;
    return Math.round(n * BASE_CONTEXT_TOKENS + (TOKENS_PER_ROUND * n * n) / (2 * k));
  };
  return { low: tokens(0.6 * agentQuestions), high: tokens(agentQuestions) };
}

export interface HostEffortTimeInput {
  agentQuestions: number;
  researchGroups: number;
  mode: string | null;
  handsOnIncluded: boolean;
}

function roundEffortMinutes(minutes: number): number {
  if (minutes <= 0) return 0;
  if (minutes <= 15) return Math.max(1, Math.round(minutes));
  return Math.round(minutes / 5) * 5;
}

/**
 * Rough wall-clock duration estimate in minutes for a self-run teardown, covering server
 * collection, research turns (accelerated when split across parallel subagents), hands-on browser
 * checks when in scope, judgments, and report writing.
 */
export function hostEffortMinutes(input: HostEffortTimeInput): { low: number; high: number } {
  const questions = Math.max(0, input.agentQuestions);
  const parallelFactor = input.researchGroups >= 2 ? Math.min(input.researchGroups, 4) * 0.65 : 1;
  const researchLow = (questions * 0.45) / parallelFactor;
  const researchHigh = (questions * 0.8) / parallelFactor;

  let baseLow = 2;
  let baseHigh = 4;
  if (input.mode === "full") {
    baseLow = 12;
    baseHigh = 22;
  } else if (input.mode === "find-a-direction") {
    baseLow = 6;
    baseHigh = 12;
  } else if (input.mode === "quick") {
    baseLow = 3;
    baseHigh = 6;
  }

  if (input.handsOnIncluded) {
    baseLow += 4;
    baseHigh += 8;
  }

  const low = roundEffortMinutes(baseLow + researchLow);
  const high = Math.max(low, roundEffortMinutes(baseHigh + researchHigh));
  return { low, high };
}

/** Creates a zero-price list covering every data and judgment question for free/local planning. */
export function zeroPriceList(reg: Registry, version = "local-free"): PriceList {
  const data: Record<string, number> = {};
  const judgments: Record<string, { quick: number; deep: number }> = {};
  for (const q of reg.questions.values()) {
    if (q.kind === "data") data[q.id] = 0;
    if (q.kind === "judgment" && !judgments[q.unit]) judgments[q.unit] = { quick: 0, deep: 0 };
  }
  return { version, data, judgments };
}

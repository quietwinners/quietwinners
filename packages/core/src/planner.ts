// Pure teardown planner: scope normalization, requirement closure, delta, pricing, caps, and cards.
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
  type QuestionInfo,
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
  startOver?: boolean;
}

export interface HostCaps {
  browser: boolean;
  subagents: boolean;
}

export interface PlanScope {
  mode: string | null;
  focus: string[];
  forceRefreshQuestions?: string[];
  /** Look up every question again and count nothing an earlier plan found. */
  startOver?: true;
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
        problem: `"${id}" is not a known research item`,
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
  const { action } = args;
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
      ...(input.startOver ? { startOver: true } : {}),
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
  /** Most lookups it makes, when that depends on the site: `units` covers all of them, and unused ones come back. */
  maxItems?: number;
}

export interface OnDemandQuote {
  question: string;
  needs: string[];
  after: string[];
  quoteItems: number;
  unitsPerItem: number;
  /** Items that say the same in these parameters are looked up and billed together, at the price of one. */
  batchBy?: readonly string[];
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
  /** The parameters by which items of an on-demand question are billed together, for one that is. */
  batchBy?(prices: PriceList, question: string): readonly string[] | undefined;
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
  /** Items earlier plans already asked each on-demand source for, as far as their answers still count. */
  asked: ReadonlyMap<string, number> = new Map(),
): PlanQuote {
  const quoteAuto = (id: string) =>
    strategy?.quoteAutoUnits
      ? strategy.quoteAutoUnits(reg, prices, id)
      : dataQuestionUnits(reg, prices, id);
  const quoteOnDemandItem = (id: string) =>
    strategy?.quoteOnDemandItemUnits
      ? strategy.quoteOnDemandItemUnits(reg, prices, id)
      : dataQuestionUnits(reg, prices, id);
  // An on-demand source is asked item by item while the research goes on, so having one answer from it
  // does not mean it is done with: what it still costs shrinks with the research that is left.
  const research = [...scope.required.keys()].filter((id) => reg.questions.get(id)!.kind === "research");
  const researchLeft = research.filter((id) => delta.required.has(id)).length / Math.max(1, research.length);
  const itemsLeft = (q: QuestionInfo) => {
    const all = (mode !== null ? q.quoteItemsByMode[mode] : undefined) ?? q.quoteItems ?? 1;
    if (delta.required.has(q.id)) return all;
    return Math.max(0, Math.min(all - (asked.get(q.id) ?? 0), Math.ceil(all * researchLeft)));
  };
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
        ...(q.maxItems !== null ? { maxItems: q.maxItems } : {}),
      });
    } else if (q.kind === "data" && q.fetchMode === "on_demand") {
      const quoteItems = itemsLeft(q);
      const batchBy = strategy?.batchBy?.(prices, id);
      if (quoteItems) {
        onDemand.push({
          question: id,
          needs: [...q.requiresParams],
          after: prerequisitesOf(reg, id),
          quoteItems,
          unitsPerItem: quoteOnDemandItem(id),
          ...(batchBy?.length ? { batchBy } : {}),
        });
      }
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

/** An automatic source as `plan_teardown` quotes it; `credits` turns ledger units into credits. */
export function presentAutoSource(
  source: AutoSourceQuote,
  credits: (units: number) => number,
): Record<string, unknown> {
  const { question, units, reused, maxItems } = source;
  return {
    question,
    credits: credits(units),
    reused,
    ...(maxItems && !reused ? { max_items: maxItems, credits_per_item: credits(units / maxItems) } : {}),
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

/** Card name for the browser checks and for the judgments the agent makes itself. */
export const HANDS_ON_CARD = HANDS_ON_UNIT;
export const JUDGMENTS_CARD = "judgments";

/**
 * One short piece of work: the open questions of one unit, answered by one agent that records them
 * and stops. The split follows the registry alone, so every site gets the same cards.
 */
export interface Card {
  /** The unit's id, or `judgments`. */
  card: string;
  title: string;
  units: string[];
  /** `<question>@<level>`, in an order that puts each question after the ones it builds on. */
  questions: string[];
  methodFiles: string[];
  runner: Runner;
  /** 1 when no other card has to finish first; otherwise one more than the latest card it waits for. */
  step: number;
  /** Cards that answer something this one builds on. */
  waitsFor: string[];
}

/**
 * For each question in `levels` that an agent answers, the other such questions that must be answered
 * first and how deeply. Data queried on demand and server judgments in between are looked through:
 * a question that reads rival traffic waits for the rival list.
 */
export function agentPrerequisites(
  reg: Registry,
  levels: ReadonlyMap<string, Level>,
): Map<string, Map<string, Level>> {
  const isAgent = (id: string) => AGENT_KINDS.has(reg.questions.get(id)!.kind);
  const needs = (question: string, level: Level) =>
    reg.rules
      .filter((r) => r.question === question && r.at <= level)
      .flatMap((r) => r.targets)
      .filter(([target]) => target !== question);
  const out = new Map<string, Map<string, Level>>();
  for (const [id, level] of levels) {
    if (!isAgent(id)) continue;
    const before = new Map<string, Level>();
    const seen = new Set<string>();
    const queue = needs(id, level).map(([target, l]) => [target, l] as const);
    while (queue.length) {
      const [target, l] = queue.shift()!;
      if (isAgent(target)) {
        if (target !== id && levels.has(target) && (before.get(target) ?? 0) < l) before.set(target, l);
        continue;
      }
      const key = `${target}@${l}`;
      if (seen.has(key)) continue;
      seen.add(key);
      queue.push(...needs(target, l));
    }
    out.set(id, before);
  }
  return out;
}

/** The questions in an order where each one follows the questions of the same list it builds on. */
function orderedByNeed(
  reg: Registry,
  questions: readonly string[],
  before: ReadonlyMap<string, ReadonlyMap<string, Level>>,
): string[] {
  const ordered: string[] = [];
  const left = new Set(sortedIds(reg, questions));
  while (left.size) {
    const ready =
      [...left].find((id) => [...(before.get(id)?.keys() ?? [])].every((dep) => !left.has(dep))) ??
      [...left][0]!;
    ordered.push(ready);
    left.delete(ready);
  }
  return ordered;
}

/**
 * Splits the agent's open questions into cards: one per research unit, one for the browser checks and
 * one for the judgments the agent makes. Only what a card builds on decides its place; there is no
 * other gate between steps.
 */
export function planCards(
  reg: Registry,
  delta: Pick<PlanDelta, "required" | "background">,
  host: HostCaps,
): Card[] {
  const levels = mergeRequirements(delta.required, delta.background);
  const before = agentPrerequisites(reg, levels);
  const byCard = new Map<string, string[]>();
  for (const id of sortedIds(reg, before.keys())) {
    const q = reg.questions.get(id)!;
    const card = q.kind === "host-judgment" ? JUDGMENTS_CARD : q.unit;
    byCard.set(card, [...(byCard.get(card) ?? []), id]);
  }
  const cardOf = new Map([...byCard].flatMap(([card, ids]) => ids.map((id) => [id, card] as const)));
  const waitsFor = new Map<string, Set<string>>(
    [...byCard].map(([card, ids]) => [
      card,
      new Set(
        ids
          .flatMap((id) => [...before.get(id)!.keys()])
          .map((dep) => cardOf.get(dep)!)
          .filter((other) => other !== card),
      ),
    ]),
  );
  const steps = new Map<string, number>();
  const stepOf = (card: string, path: readonly string[] = []): number => {
    const known = steps.get(card);
    if (known) return known;
    // Two cards that wait for each other would never start; the registry check refuses that.
    const others = [...waitsFor.get(card)!].filter((other) => !path.includes(other) && other !== card);
    const step = 1 + Math.max(0, ...others.map((other) => stepOf(other, [...path, card])));
    if (!path.length) steps.set(card, step);
    return step;
  };

  const researchCount = [...before.keys()].filter(
    (id) => reg.questions.get(id)!.kind === "research",
  ).length;
  const delegate = host.subagents && researchCount >= MIN_QUESTIONS_TO_DELEGATE;
  const unitOrder = (card: string) =>
    card === JUDGMENTS_CARD ? Number.MAX_SAFE_INTEGER : unitIndex(reg, card);
  const cards = [...byCard].map(([card, ids]): Card => {
    const kind = reg.questions.get(ids[0]!)!.kind;
    const units = [...new Set(ids.map((id) => reg.questions.get(id)!.unit))].sort(
      (a, b) => unitIndex(reg, a) - unitIndex(reg, b),
    );
    return {
      card,
      title: card === JUDGMENTS_CARD ? "Judgments" : reg.raw.units[card]!.title,
      units,
      questions: orderedByNeed(reg, ids, before).map((id) => `${id}@${LEVEL_NAME[levels.get(id)!]}`),
      methodFiles: [...new Set(units.map((u) => reg.raw.units[u]!.method).filter(isString))].sort(),
      runner: kind === "research" && delegate ? "subagent" : "main",
      step: stepOf(card),
      waitsFor: [...waitsFor.get(card)!].sort((a, b) => unitOrder(a) - unitOrder(b)),
    };
  });
  return cards.sort((a, b) => a.step - b.step || unitOrder(a.card) - unitOrder(b.card));
}

/** A card as `confirm_teardown_plan` returns it. */
export interface PresentedCard {
  card: string;
  title: string;
  units: string[];
  questions: string[];
  method_files: string[];
  runner: Runner;
  step: number;
  waits_for: string[];
}

export function presentCard(card: Card): PresentedCard {
  return {
    card: card.card,
    title: card.title,
    units: card.units,
    questions: card.questions,
    method_files: card.methodFiles,
    runner: card.runner,
    step: card.step,
    waits_for: card.waitsFor,
  };
}

// More research than one context holds: every page read stays in it until the client compacts.
const LONG_FOR_ONE_CONTEXT = 20;

/** Whether one agent without subagents would have to research more than its context can hold. */
export function isLongWithoutSubagents(cards: readonly Card[], host: HostCaps): boolean {
  const questions = cards
    .filter((card) => card.card !== HANDS_ON_CARD && card.card !== JUDGMENTS_CARD)
    .reduce((sum, card) => sum + card.questions.length, 0);
  return !host.subagents && questions > LONG_FOR_ONE_CONTEXT;
}

const isString = (value: unknown): value is string => typeof value === "string";

function unitIndex(reg: Registry, unit: string): number {
  return Object.keys(reg.raw.units).indexOf(unit);
}

export function agentQuestionCount(reg: Registry, req: ReadonlyMap<string, Level>): number {
  return [...req.keys()].filter((id) => AGENT_KINDS.has(reg.questions.get(id)!.kind)).length;
}

/** What a teardown costs the user's AI in one client: turns and tokens as measured on a full run in it. */
interface ClientEffort {
  /** Turns a card takes. How many questions it has makes little difference: two take about as long as five. */
  cardTurns: number;
  /** Turns a card takes when all it needs are main answers, from site research and a page or two. */
  quickCardTurns: number;
  /** Tokens a card starts with: the client's own prompt, the brief and the method file. */
  cardStart: number;
  /** Tokens each turn adds to the context. */
  perTurn: number;
  /** How far the cards together come out over so many average ones: a long card costs more than two short ones save. */
  uneven: number;
  /** What the main agent spends outside the cards (plan, overview, follow-ups, judgments) plus the writer, on a full run. */
  rest: number;
  /** What the browser checks add when a subagent does them; the main agent's own are in `rest`. */
  handsOn: number;
}

// The two ends of the range: a client whose agents read little each turn, and one whose agents read a lot.
const LEAN_CLIENT: ClientEffort = {
  cardTurns: 12,
  quickCardTurns: 8,
  cardStart: 16_000,
  perTurn: 9_600,
  uneven: 1.15,
  rest: 14_600_000,
  handsOn: 0,
};
const HEAVY_CLIENT: ClientEffort = {
  cardTurns: 27,
  quickCardTurns: 13,
  cardStart: 22_000,
  perTurn: 6_600,
  uneven: 1.1,
  rest: 22_000_000,
  handsOn: 2_000_000,
};
// What the main agent and the writer spend on a narrower plan, as a share of a full run.
const REST_SHARE: Readonly<Record<string, number>> = { full: 1, "find-a-direction": 0.6, quick: 0.16 };
const FOCUS_REST_SHARE = 0.13;
// One agent that works every card itself reads the brief once, not on every card, and is compacted when
// its window fills up.
const OPENING_TURNS = 3;
const WINDOW_TOKENS = 200_000;
// Below this, opening subagents costs more than it saves.
const MIN_QUESTIONS_TO_DELEGATE = 4;

/** Input tokens one agent reads over `turns` turns: every turn reads all that came before again. */
function contextTokens(turns: number, client: ClientEffort, window = Infinity): number {
  const { cardStart: start, perTurn } = client;
  const untilFull = (window - start) / perTurn;
  return turns <= untilFull ? turns * start + (perTurn * turns * turns) / 2 : (turns * (start + window)) / 2;
}

/** Tokens the whole plan takes in one client. */
function clientTokens(input: HostEffortInput, client: ClientEffort): number {
  const turnsOf = (card: Pick<Card, "questions">) =>
    card.questions.some((ref) => ref.endsWith("@deep")) ? client.cardTurns : client.quickCardTurns;
  const research = input.cards.filter(isResearchCard);
  const delegated = research.filter((card) => card.runner === "subagent");
  const own = research.filter((card) => card.runner === "main");
  const share = input.mode === null ? FOCUS_REST_SHARE : (REST_SHARE[input.mode] ?? FOCUS_REST_SHARE);
  return (
    delegated.reduce((sum, card) => sum + contextTokens(turnsOf(card), client), 0) * client.uneven +
    contextTokens(
      own.reduce((sum, card) => sum + turnsOf(card) - OPENING_TURNS, 0),
      client,
      WINDOW_TOKENS,
    ) +
    (input.cards.some((card) => card.card === HANDS_ON_CARD) ? client.handsOn : 0) +
    client.rest * share
  );
}

export interface HostEffortInput {
  cards: readonly Pick<Card, "card" | "questions" | "runner" | "step">[];
  mode: string | null;
}

const isResearchCard = (card: Pick<Card, "card">) =>
  card.card !== HANDS_ON_CARD && card.card !== JUDGMENTS_CARD;

/** Two digits are all an estimate can carry; `round` takes the low end down and the high end up. */
const twoDigits = (value: number, round: (n: number) => number) => {
  const step = 10 ** Math.max(0, Math.floor(Math.log10(value)) - 1);
  return round(value / step) * step;
};

/**
 * Rough range of the input tokens the user's AI reads in total, most of them cached re-reads of its
 * own context; separate from Quiet Winners credits. Where a run lands in it is up to the client and
 * how hard its model thinks, not to the site.
 */
export function hostEffortTokens(input: HostEffortInput): { low: number; high: number } {
  if (!input.cards.length) return { low: 0, high: 0 };
  return {
    low: twoDigits(clientTokens(input, LEAN_CLIENT), Math.floor),
    high: twoDigits(clientTokens(input, HEAVY_CLIENT), Math.ceil),
  };
}

function roundEffortMinutes(minutes: number): number {
  if (minutes <= 0) return 0;
  if (minutes <= 15) return Math.max(1, Math.round(minutes));
  return Math.round(minutes / 5) * 5;
}

/**
 * Rough wall-clock range in minutes for a teardown the user's AI runs: server collection, the research
 * cards (those of one step run side by side), browser checks when in scope, judgments and writing.
 */
export function hostEffortMinutes(input: HostEffortInput): { low: number; high: number } {
  const research = input.cards.filter(isResearchCard);
  const steps = new Map<number, number[]>();
  for (const card of research.filter((c) => c.runner === "subagent")) {
    steps.set(card.step, [...(steps.get(card.step) ?? []), card.questions.length]);
  }
  // Each step takes as long as its largest card.
  const sideBySide = [...steps.values()].reduce((sum, sizes) => sum + 2 + Math.max(...sizes), 0);
  const inTurn = research
    .filter((c) => c.runner === "main")
    .reduce((sum, card) => sum + card.questions.length, 0);

  let baseLow = 2;
  let baseHigh = 4;
  if (input.mode === "full") {
    baseLow = 12;
    baseHigh = 22;
  } else if (input.mode === "find-a-direction") {
    baseLow = 7;
    baseHigh = 14;
  } else if (input.mode === "quick") {
    baseLow = 3;
    baseHigh = 6;
  }
  if (input.cards.some((card) => card.card === HANDS_ON_CARD)) {
    baseLow += 4;
    baseHigh += 8;
  }

  const low = roundEffortMinutes(baseLow + sideBySide * 0.45 + inTurn * 0.45);
  const high = Math.max(low, roundEffortMinutes(baseHigh + sideBySide * 1.1 + inTurn * 0.8));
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

// Question registry loader, reference expansion, hard-dependency closure, and context rules.

export type LevelName = "quick" | "deep";
export type Level = 1 | 2;

export const LEVEL_RANK: Readonly<Record<LevelName, Level>> = { quick: 1, deep: 2 };
export const LEVEL_NAME: Readonly<Record<Level, LevelName>> = { 1: "quick", 2: "deep" };

export type UnitKind = "data" | "judgment" | "host-judgment" | "research" | "hands-on";
export type FetchMode = "auto_on_confirm" | "on_demand" | "derived";
export type ContextPolicy = "none" | "free" | "all";
export type WatchDetect =
  | "public_page"
  | "auto_data"
  | "on_demand_data"
  | "not_watchable"
  | "host_ai_only";
export type WatchFrequency = "weekly" | "biweekly" | "monthly" | "event_driven";
export type WatchPricingBasis = "free" | "by_price_list" | "not_watchable";

const DEFAULT_LEVELS: Readonly<Record<UnitKind, readonly LevelName[]>> = {
  data: ["quick"],
  judgment: ["quick", "deep"],
  "host-judgment": ["quick", "deep"],
  research: ["quick", "deep"],
  "hands-on": ["deep"],
};

export const AGENT_KINDS: ReadonlySet<UnitKind> = new Set([
  "research",
  "hands-on",
  "host-judgment",
]);

const FREE_COSTS: ReadonlySet<string> = new Set(["free", "host"]);

export interface RawUnit {
  kind: UnitKind;
  title: string;
  cost: string;
  ttl: string;
  method?: string;
  requires?: string;
}

export interface RawQuestion {
  title: string;
  answer: string;
  levels?: LevelName[];
  cost?: string;
  ttl?: string;
  fetch_mode?: FetchMode;
  requires_params?: string[];
  alternate_params?: string[];
  override_params?: string[];
  plan_only?: boolean;
  gate?: boolean;
  quote_items?: number;
  quote_items_by_mode?: Record<string, number>;
  max_items?: number;
  texts?: boolean;
  when?: string;
  param?: string;
  param_count?: { min: number; max?: number };
  sources?: string[];
  sub_items?: Array<{ id: string; title: string }>;
  watch_detect?: WatchDetect;
  watch_default_frequency?: WatchFrequency | null;
  watch_max_frequency?: WatchFrequency | null;
  watch_pricing_basis?: WatchPricingBasis;
}

export interface RawRule {
  when: string;
  needs?: string[];
  uses?: string[];
}

export interface RawPreset {
  title: string;
  status?: "planned";
  deep?: string[];
  needs?: string[];
  include?: string[];
  context: ContextPolicy;
}

export interface RawView {
  title: string;
  needs?: string[];
  sameAs?: string;
}

export interface RawBlock {
  title: string;
  needs?: string[];
  uses?: string[];
  note?: string;
}

export interface RawCapability {
  title: string;
  needs: string[];
  optional?: string[];
}

/** A fact several units need. One question collects it; the others cite that answer. */
export interface RawSharedFact {
  title: string;
  collected_by: string;
  used_by: string[];
}

export interface RawRegistry {
  version: string;
  units: Record<string, RawUnit>;
  questions: Record<string, RawQuestion>;
  root: string[];
  rules: RawRule[];
  context: RawRule[];
  /** Per question, answers of other units worth reading first. A plan never adds them and no card waits for them. */
  read_first?: Record<string, string[]>;
  presets: Record<string, RawPreset>;
  views: Record<string, RawView>;
  capabilities: Record<string, RawCapability>;
  conditions?: Record<string, string>;
  blocks?: Record<string, RawBlock>;
  shared_facts?: Record<string, RawSharedFact>;
}

export interface QuestionInfo {
  id: string;
  unit: string;
  kind: UnitKind;
  title: string;
  levels: readonly Level[];
  min: Level;
  max: Level;
  cost: string;
  ttl: string;
  fetchMode: FetchMode | null;
  requiresParams: readonly string[];
  /** What an on-demand item may give instead of `requiresParams`: these parameters, and no others. */
  alternateParams: readonly string[];
  overrideParams: readonly string[];
  /** Collected only inside a teardown plan; `query_site_data` does not take it. */
  planOnly: boolean;
  /** Decides, when a plan is confirmed, whether the site is taken on at all; never fetched again. */
  gate: boolean;
  quoteItems: number | null;
  /** Items to quote for one teardown mode, where it differs from `quoteItems`. */
  quoteItemsByMode: Readonly<Record<string, number>>;
  /** Most lookups an automatic source makes, when that depends on the site: its quote covers all of them. */
  maxItems: number | null;
  when: string | null;
  paramMin: number | null;
  param: string | null;
  subItems: readonly string[];
  sources: readonly string[];
  method: string | null;
  watchDetect: WatchDetect;
  watchDefaultFrequency: WatchFrequency | null;
  watchMaxFrequency: WatchFrequency | null;
  watchPricingBasis: WatchPricingBasis;
  order: number;
}

export interface Rule {
  question: string;
  at: Level;
  targets: ReadonlyArray<readonly [string, Level]>;
}

export type Requirement = Map<string, Level>;

export interface SharedFact {
  title: string;
  collectedBy: string;
  usedBy: readonly string[];
}

export interface Registry {
  version: string;
  raw: RawRegistry;
  questions: ReadonlyMap<string, QuestionInfo>;
  rules: readonly Rule[];
  contextRules: readonly Rule[];
  /** Answers of other units a question is worked out from faster, for whoever works it to read when they are in. */
  readFirst: ReadonlyMap<string, readonly string[]>;
  sharedFacts: readonly SharedFact[];
  root: Requirement;
}

export function readRegistry(raw: RawRegistry): Registry {
  const questions = new Map<string, QuestionInfo>();
  let order = 0;
  for (const [id, q] of Object.entries(raw.questions)) {
    const [unitId, name, extra] = id.split(".");
    const unit = unitId ? raw.units[unitId] : undefined;
    if (!unit || !name || extra !== undefined) throw new Error(`registry: bad question id ${id}`);
    const levels = (q.levels ?? DEFAULT_LEVELS[unit.kind]).map((l) => LEVEL_RANK[l]);
    if (!levels.length || levels.some((l) => l === undefined)) {
      throw new Error(`registry: question ${id} has bad levels`);
    }
    questions.set(id, {
      id,
      unit: unitId!,
      kind: unit.kind,
      title: q.title,
      levels,
      min: Math.min(...levels) as Level,
      max: Math.max(...levels) as Level,
      cost: q.cost ?? unit.cost,
      ttl: q.ttl ?? unit.ttl,
      fetchMode: q.fetch_mode ?? null,
      requiresParams: q.requires_params ?? [],
      alternateParams: q.alternate_params ?? [],
      overrideParams: q.override_params ?? [],
      planOnly: q.plan_only === true,
      gate: q.gate === true,
      quoteItems: q.quote_items ?? null,
      quoteItemsByMode: q.quote_items_by_mode ?? {},
      maxItems: q.max_items ?? null,
      when: q.when ?? null,
      paramMin: q.param ? (q.param_count?.min ?? 1) : null,
      param: q.param ?? null,
      subItems: (q.sub_items ?? []).map((item) => item.id),
      sources: q.sources ?? [],
      method: unit.method ?? null,
      watchDetect: q.watch_detect ?? "not_watchable",
      watchDefaultFrequency: q.watch_default_frequency ?? null,
      watchMaxFrequency: q.watch_max_frequency ?? null,
      watchPricingBasis: q.watch_pricing_basis ?? "not_watchable",
      order: order++,
    });
  }
  const partial = { version: raw.version, raw, questions };
  const rules = readRules(partial, raw.rules, "needs");
  const contextRules = readRules(partial, raw.context, "uses");
  const sharedFacts = Object.values(raw.shared_facts ?? {}).map(
    (fact): SharedFact => ({
      title: fact.title,
      collectedBy: fact.collected_by,
      usedBy: fact.used_by,
    }),
  );
  const readFirst = new Map(Object.entries(raw.read_first ?? {}));
  return { ...partial, rules, contextRules, readFirst, sharedFacts, root: requirementOf(partial, raw.root) };
}

type RegistryCore = Pick<Registry, "raw" | "questions">;

export function expandRef(reg: RegistryCore, ref: string): Array<[string, Level]> {
  const m = /^([a-z_]+)\.([a-z_]+|\*)@(quick|deep)$/.exec(ref);
  if (!m) throw new Error(`registry: cannot read reference "${ref}"`);
  const [, unitId, name, levelName] = m as unknown as [string, string, string, LevelName];
  const level = LEVEL_RANK[levelName];
  if (!reg.raw.units[unitId]) throw new Error(`registry: unknown unit in "${ref}"`);
  if (name === "*") {
    const out: Array<[string, Level]> = [];
    for (const q of reg.questions.values()) {
      if (q.unit === unitId && q.min <= level) out.push([q.id, Math.min(level, q.max) as Level]);
    }
    return out;
  }
  const q = reg.questions.get(`${unitId}.${name}`);
  if (!q) throw new Error(`registry: unknown question in "${ref}"`);
  if (level < q.min) throw new Error(`registry: ${q.id} has no ${levelName} answer`);
  return [[q.id, Math.min(level, q.max) as Level]];
}

export function bump(req: Requirement, id: string, level: Level): boolean {
  if ((req.get(id) ?? 0) >= level) return false;
  req.set(id, level);
  return true;
}

export function requirementOf(reg: RegistryCore, refs: readonly string[] | undefined): Requirement {
  const req: Requirement = new Map();
  for (const ref of refs ?? []) for (const [id, l] of expandRef(reg, ref)) bump(req, id, l);
  return req;
}

export function mergeRequirements(...reqs: ReadonlyArray<ReadonlyMap<string, Level>>): Requirement {
  const out: Requirement = new Map();
  for (const r of reqs) for (const [id, l] of r) bump(out, id, l);
  return out;
}

function readRules(reg: RegistryCore, list: readonly RawRule[], field: "needs" | "uses"): Rule[] {
  return list.map((r, i) => {
    const when = expandRef(reg, r.when);
    if (when.length !== 1) {
      throw new Error(`registry: ${field} rule ${i} must name exactly one question`);
    }
    const [question, at] = when[0]!;
    return { question, at, targets: [...requirementOf(reg, r[field])] };
  });
}

export function closeRequirement(reg: Registry, start: ReadonlyMap<string, Level>): Requirement {
  const req: Requirement = new Map(start);
  if (req.size) for (const [id, l] of reg.root) bump(req, id, l);
  for (let changed = true; changed; ) {
    changed = false;
    for (const r of reg.rules) {
      if ((req.get(r.question) ?? 0) < r.at) continue;
      for (const [id, l] of r.targets) if (bump(req, id, l)) changed = true;
    }
  }
  return req;
}

export function missingFrom(
  target: ReadonlyMap<string, Level>,
  have: ReadonlyMap<string, Level>,
): Requirement {
  return new Map([...target].filter(([id, l]) => (have.get(id) ?? 0) < l));
}

function costsCredits(reg: Registry, req: ReadonlyMap<string, Level>): boolean {
  return [...req.keys()].some((id) => !FREE_COSTS.has(reg.questions.get(id)!.cost));
}

export function contextFor(
  reg: Registry,
  closure: ReadonlyMap<string, Level>,
  policy: ContextPolicy,
): Requirement {
  if (policy === "none") return new Map();
  const extra: Requirement = new Map();
  for (let changed = true; changed; ) {
    changed = false;
    const have = mergeRequirements(closure, extra);
    for (const r of reg.contextRules) {
      if ((have.get(r.question) ?? 0) < r.at) continue;
      for (const [id, l] of r.targets) {
        if ((have.get(id) ?? 0) >= l) continue;
        const add = missingFrom(closeRequirement(reg, new Map([[id, l]])), have);
        if (policy === "free" && costsCredits(reg, add)) continue;
        for (const [aid, al] of add) if (bump(extra, aid, al)) changed = true;
      }
    }
  }
  return extra;
}

/**
 * Question ids whose recorded findings belong to a selection: the selection itself, plus the data
 * questions its members read when site research already holds them (the registry's `context`). The
 * extras never count as missing; without them, data a user fetched on its own would stay invisible
 * to a writer who reads findings one view at a time.
 */
export function readableQuestions(reg: Registry, selected: ReadonlySet<string>): Set<string> {
  const out = new Set(selected);
  for (const rule of reg.contextRules) {
    if (!selected.has(rule.question)) continue;
    for (const [id] of rule.targets) if (reg.questions.get(id)?.kind === "data") out.add(id);
  }
  return out;
}

/** The scorecard lists its scores alone: each score comes with its own reasons. */
const SCORES_ONLY_VIEW = "scorecard";

/**
 * Modes whose report has chapters, so that every view of the plan is read in turn, each with the
 * chapters its report leaves out.
 */
const CHAPTERS_LEFT_OUT: Readonly<Record<string, readonly string[]>> = {
  "find-a-direction": ["chapter-overview"],
  full: [],
};

/**
 * Question ids whose findings are listed for some views and units of a plan; null lists everything.
 * A view lists its own questions and the data behind them. In a report with chapters, the research
 * its judgments build on is left to the chapter that writes it up, so reading view by view does not
 * repeat it. Where the report has no such chapter, that research comes with the view: a quick teardown
 * reads the one-page view alone, and still has to say what the product is and costs, and a direction
 * has no chapter on the team, whose head start decides what a newcomer can copy.
 */
export function listedQuestions(
  reg: Registry,
  views: readonly string[],
  units: readonly string[],
  mode: string | null,
  /** Questions asked for by name: listed as they are, without the data behind them. */
  questions: readonly string[] = [],
): Set<string> | null {
  if (!views.length && !units.length && !questions.length) return null;
  const out = readableQuestions(
    reg,
    new Set(requirementOf(reg, units.map((id) => `${id}.*@deep`)).keys()),
  );
  const leftOut = mode === null ? undefined : CHAPTERS_LEFT_OUT[mode];
  const noChapter = mergeRequirements(...(leftOut ?? []).map((id) => viewRequirement(reg, id)));
  const writtenElsewhere = (id: string) =>
    !!leftOut && !noChapter.has(id) && reg.questions.get(id)?.kind !== "data";
  for (const view of views) {
    const own = viewRequirement(reg, view);
    for (const id of own.keys()) out.add(id);
    if (view === SCORES_ONLY_VIEW) continue;
    for (const id of readableQuestions(reg, new Set(closeRequirement(reg, own).keys())))
      if (!writtenElsewhere(id)) out.add(id);
  }
  for (const id of questions) out.add(id);
  return out;
}

export function isOfferedPreset(reg: Registry, id: string): boolean {
  const preset = reg.raw.presets[id];
  return !!preset && preset.status !== "planned";
}

export function presetRequirement(reg: Registry, id: string): Requirement {
  const preset = reg.raw.presets[id];
  if (!preset) throw new Error(`registry: unknown preset ${id}`);
  const parts: Requirement[] = [requirementOf(reg, preset.needs)];
  for (const unitId of preset.deep ?? []) parts.push(requirementOf(reg, [`${unitId}.*@deep`]));
  for (const viewId of preset.include ?? []) parts.push(viewRequirement(reg, viewId));
  return mergeRequirements(...parts);
}

export function viewRequirement(reg: Registry, id: string): Requirement {
  const view = reg.raw.views[id];
  if (!view) throw new Error(`registry: unknown view ${id}`);
  const own = requirementOf(reg, view.needs);
  return view.sameAs ? mergeRequirements(presetRequirement(reg, view.sameAs), own) : own;
}

export function capabilityRequirement(
  reg: Registry,
  id: string,
  options: { includeOptional: boolean },
): Requirement {
  const capability = reg.raw.capabilities[id];
  if (!capability) throw new Error(`registry: unknown capability ${id}`);
  const own = requirementOf(reg, capability.needs);
  return options.includeOptional && capability.optional
    ? mergeRequirements(own, requirementOf(reg, capability.optional))
    : own;
}

export function presetContextPolicy(reg: Registry, id: string): ContextPolicy {
  const preset = reg.raw.presets[id];
  if (!preset) throw new Error(`registry: unknown preset ${id}`);
  return preset.context;
}

export function refsOf(reg: Registry, req: ReadonlyMap<string, Level>): string[] {
  return sortedIds(reg, req.keys()).map((id) => `${id}@${LEVEL_NAME[req.get(id)!]}`);
}

export function sortedIds(reg: Registry, ids: Iterable<string>): string[] {
  return [...ids].sort((a, b) => reg.questions.get(a)!.order - reg.questions.get(b)!.order);
}

export function parseQuestionRef(ref: string): { question: string; level: Level } | null {
  const m = /^([a-z][a-z_]*\.[a-z][a-z_]*)@(quick|deep)$/.exec(ref);
  return m ? { question: m[1]!, level: LEVEL_RANK[m[2] as LevelName] } : null;
}

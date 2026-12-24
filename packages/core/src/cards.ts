// Where a plan's cards stand: which can go out now, what earlier cards left behind, which judgments
// are ready and which were made before their inputs changed. Pure functions over recorded findings.
import { createHash } from "node:crypto";

import { type CoverageFinding, findingIsFresh, type SiteResearchCoverage } from "./coverage.js";
import { JUDGMENT_UNITS, judgmentReads, judgmentsReadyToRun, type JudgmentUnit } from "./judgments.js";
import { McpToolError } from "./outcome.js";
import { agentPrerequisites, type Card, JUDGMENTS_CARD } from "./planner.js";
import {
  AGENT_KINDS,
  type Level,
  LEVEL_NAME,
  LEVEL_RANK,
  type LevelName,
  parseQuestionRef,
  refsOf,
  type Registry,
  type Requirement,
  sortedIds,
} from "./registry.js";
import type { ClaimType, FindingStatus, SubItemInput } from "./rules.js";

/** The parts of a recorded finding that cards, the overview and judgments read. */
export interface ResearchFinding {
  findingId: string;
  version: number;
  layer: "official" | "private";
  question: string;
  param: string | null;
  level: LevelName;
  status: FindingStatus;
  claimType: ClaimType | null;
  value: unknown;
  statement: string;
  subItems: readonly SubItemInput[] | null;
  extra: Record<string, unknown> | null;
  asOf: string;
  planId: string | null;
  /** The name of the card that recorded it. */
  assignmentId: string | null;
}

// ---- What a card leaves behind ----

export interface UnfinishedNote {
  question?: string;
  missing: string;
  next_step: string;
}

export interface LeadInput {
  seen: string;
  source: string;
  why: string;
}

export type LeadDecision = "new_card" | "existing_card" | "concluded" | "parked" | "not_used";

export interface DeadEnd {
  /** `blocked`: could not be read; `empty`: read, nothing there; `wrong_entity`: about someone else. */
  kind: "blocked" | "empty" | "wrong_entity";
  target: string;
  source: string;
  scope?: string;
  result: string;
}

export interface WrapUpInput {
  unfinished?: UnfinishedNote[];
  leads?: LeadInput[];
  dead_ends?: DeadEnd[];
}

export interface SettleLeadInput {
  lead_id: string;
  decision: LeadDecision;
  note?: string;
}

/** One stored entry of a plan's notes. Entries are only ever appended; `foldNotes` reads them back. */
export type PlanNoteEntry =
  | {
      type: "wrap_up";
      card: string | null;
      /** Questions the card worked on, so a follow-up on one of them gets these notes. */
      questions: string[];
      unfinished: UnfinishedNote[];
      leads: Array<LeadInput & { lead_id: string }>;
      dead_ends: DeadEnd[];
    }
  | { type: "settle_leads"; settled: SettleLeadInput[] }
  /** An agent fetched a card to work on it. */
  | { type: "card_opened"; card: string | null; questions: string[] }
  /** A source queried on demand did not come back; an answer to the same question clears it. */
  | { type: "source_failed"; question: string; reason: string };

export interface StoredLead extends LeadInput {
  lead_id: string;
  card: string | null;
  questions: string[];
  decision: LeadDecision | null;
  note: string | null;
}

export interface PlanNotes {
  unfinished: Array<UnfinishedNote & { questions: string[] }>;
  leads: StoredLead[];
  deadEnds: Array<DeadEnd & { questions: string[] }>;
  /** Cards that handed in a wrap-up. */
  closedCards: ReadonlySet<string>;
  /** Cards an agent fetched, with their questions; the ones that wrapped up included. */
  openedCards: ReadonlyArray<{ card: string | null; questions: readonly string[] }>;
  /** Sources queried on demand that did not come back, with the last reason. */
  failedQueries: ReadonlyMap<string, string>;
}

const sameLead = (a: LeadInput, b: LeadInput) => a.seen === b.seen && a.source === b.source;
const sameDeadEnd = (a: DeadEnd, b: DeadEnd) =>
  a.kind === b.kind && a.target === b.target && a.source === b.source;

/** Reads a plan's note entries back, oldest first. A lead or dead end noted twice is kept once. */
export function foldNotes(entries: readonly PlanNoteEntry[]): PlanNotes {
  const unfinished: PlanNotes["unfinished"] = [];
  const leads: StoredLead[] = [];
  const deadEnds: PlanNotes["deadEnds"] = [];
  const closedCards = new Set<string>();
  const openedCards: Array<{ card: string | null; questions: string[] }> = [];
  const failedQueries = new Map<string, string>();
  for (const entry of entries) {
    if (entry.type === "source_failed") {
      failedQueries.set(entry.question, entry.reason);
      continue;
    }
    if (entry.type === "card_opened") {
      openedCards.push({ card: entry.card, questions: entry.questions });
      continue;
    }
    if (entry.type === "settle_leads") {
      for (const item of entry.settled) {
        const lead = leads.find((l) => l.lead_id === item.lead_id);
        if (!lead) continue;
        lead.decision = item.decision;
        lead.note = item.note ?? null;
      }
      continue;
    }
    if (entry.card) closedCards.add(entry.card);
    for (const item of entry.unfinished) {
      if (unfinished.some((u) => u.question === item.question && u.missing === item.missing)) continue;
      unfinished.push({ ...item, questions: entry.questions });
    }
    for (const item of entry.leads) {
      if (leads.some((l) => l.lead_id === item.lead_id)) continue;
      leads.push({ ...item, card: entry.card, questions: entry.questions, decision: null, note: null });
    }
    for (const item of entry.dead_ends) {
      const at = deadEnds.findIndex((d) => sameDeadEnd(d, item));
      if (at >= 0) deadEnds[at] = { ...item, questions: entry.questions };
      else deadEnds.push({ ...item, questions: entry.questions });
    }
  }
  return { unfinished, leads, deadEnds, closedCards, openedCards, failedQueries };
}

/**
 * A wrap-up as it is stored: leads get their ids here, counting on from the leads the plan already
 * has. A lead sent again (the same words from the same place, as after a timeout) keeps its first id
 * and is not stored twice. Null when there is nothing to store.
 */
export function wrapUpEntry(
  notes: PlanNotes,
  input: { card: string | null; questions: readonly string[]; wrapUp: WrapUpInput },
): { entry: PlanNoteEntry & { type: "wrap_up" }; leadIds: string[] } {
  const fresh: Array<LeadInput & { lead_id: string }> = [];
  const leadIds = (input.wrapUp.leads ?? []).map((lead) => {
    const known = notes.leads.find((l) => sameLead(l, lead)) ?? fresh.find((l) => sameLead(l, lead));
    if (known) return known.lead_id;
    const id = `l${notes.leads.length + fresh.length + 1}`;
    fresh.push({ ...lead, lead_id: id });
    return id;
  });
  return {
    entry: {
      type: "wrap_up",
      card: input.card,
      questions: [...new Set(input.questions)],
      unfinished: input.wrapUp.unfinished ?? [],
      leads: fresh,
      dead_ends: input.wrapUp.dead_ends ?? [],
    },
    leadIds,
  };
}

/** Problems with leads to settle: ids this plan never gave out. */
export function settleProblems(
  notes: PlanNotes,
  items: readonly SettleLeadInput[],
): Array<{ path: string; problem: string }> {
  const known = new Set(notes.leads.map((l) => l.lead_id));
  return items.flatMap((item, i) =>
    known.has(item.lead_id)
      ? []
      : [
          {
            path: `settle_leads[${i}].lead_id`,
            problem: known.size
              ? `no lead ${item.lead_id} in this plan; it has ${[...known].join(", ")}`
              : `no lead ${item.lead_id}: no card of this plan reported a lead`,
          },
        ],
  );
}

const unitOf = (question: string) => question.split(".")[0]!;

/** The notes a card needs before it works on `questions`: those of cards on the same units. */
export function notesFor(
  notes: PlanNotes,
  questions: readonly string[],
): { unfinished: UnfinishedNote[]; leads: StoredLead[]; deadEnds: DeadEnd[] } {
  const units = new Set(questions.map(unitOf));
  const wanted = new Set(questions);
  const near = (item: { questions: string[]; question?: string }) =>
    item.question ? wanted.has(item.question) : item.questions.some((q) => units.has(unitOf(q)));
  return {
    unfinished: notes.unfinished.filter(near).map(({ questions: _q, ...item }) => item),
    leads: notes.leads.filter(near),
    deadEnds: notes.deadEnds.filter(near).map(({ questions: _q, ...item }) => item),
  };
}

export function presentLead(lead: StoredLead): Record<string, unknown> {
  return {
    lead_id: lead.lead_id,
    seen: lead.seen,
    source: lead.source,
    why: lead.why,
    card: lead.card,
    ...(lead.decision ? { decision: lead.decision } : {}),
    ...(lead.note ? { note: lead.note } : {}),
  };
}

/** Leads nobody has decided on yet. */
export const openLeads = (notes: PlanNotes): StoredLead[] => notes.leads.filter((l) => !l.decision);

// ---- Which cards can go out ----

/** What `question` still waits for: agent questions its answer builds on that are not answered yet. */
function openNeeds(
  before: ReadonlyMap<string, ReadonlyMap<string, Level>>,
  coverage: Pick<SiteResearchCoverage, "level">,
  question: string,
): Array<[string, Level]> {
  return [...(before.get(question) ?? [])].filter(([dep, level]) => coverage.level(dep) < level);
}

/**
 * The note to store when an agent fetches a card, or null when the plan already has it. Reading some
 * questions without naming a card is only a look: nobody could hand such a card in.
 */
export function cardOpenedEntry(
  notes: PlanNotes,
  picked: { card: string | null; levels: ReadonlyMap<string, Level> },
): PlanNoteEntry | null {
  if (picked.card === null) return null;
  const questions = [...picked.levels.keys()].sort();
  const known = notes.openedCards.some(
    (o) => o.card === picked.card && o.questions.length === questions.length && o.questions.every((q, i) => q === questions[i]),
  );
  return known ? null : { type: "card_opened", card: picked.card, questions };
}

export interface CardProgress {
  /** Cards nothing holds back that no agent has started. */
  ready: string[];
  /** Cards an agent fetched that still have open questions and no wrap-up. */
  out: string[];
  /** Cards that still wait for an answer, with the questions they wait for. */
  waiting: Array<{ card: string; waitingOn: string[] }>;
}

/**
 * Which cards of a plan can be handed out. A card is ready as soon as every answer it builds on is in,
 * whatever the other cards of its step are doing. `started` names cards that already recorded
 * something or handed in a wrap-up; what those left open is work for a follow-up card. A card whose
 * open questions are all with agents already, under whatever name, is not ready either.
 */
export function cardProgress(
  reg: Registry,
  input: {
    cards: readonly Pick<Card, "card" | "questions">[];
    /** Every question of the plan with its level, answered ones included. */
    levels: ReadonlyMap<string, Level>;
    coverage: Pick<SiteResearchCoverage, "level">;
    started: ReadonlySet<string>;
    notes?: Pick<PlanNotes, "openedCards" | "closedCards">;
  },
): CardProgress {
  const before = agentPrerequisites(reg, input.levels);
  const isOpen = (id: string) => input.coverage.level(id) < (input.levels.get(id) ?? 0);
  const withAgents = (input.notes?.openedCards ?? []).filter(
    (o) => !(o.card !== null && input.notes!.closedCards.has(o.card)) && o.questions.some(isOpen),
  );
  const handedOut = new Set(withAgents.flatMap((o) => o.questions));
  const ready: string[] = [];
  const waiting: CardProgress["waiting"] = [];
  for (const card of input.cards) {
    if (card.card === JUDGMENTS_CARD || input.started.has(card.card)) continue;
    const refs = card.questions.flatMap((ref) => parseQuestionRef(ref) ?? []);
    const open = refs.filter((ref) => input.coverage.level(ref.question) < ref.level);
    if (!open.length || open.every((ref) => handedOut.has(ref.question))) continue;
    const own = new Set(refs.map((ref) => ref.question));
    const needs: Requirement = new Map();
    for (const ref of open) {
      for (const [dep, level] of openNeeds(before, input.coverage, ref.question)) {
        if (!own.has(dep) && (needs.get(dep) ?? 0) < level) needs.set(dep, level);
      }
    }
    if (needs.size) waiting.push({ card: card.card, waitingOn: refsOf(reg, needs) });
    else ready.push(card.card);
  }
  return { ready, waiting, out: [...new Set(withAgents.flatMap((o) => o.card ?? []))] };
}

// ---- Judgments ----

/**
 * The answers a judgment reads: its prerequisites, whether the server or the agent judges it, plus what
 * a server judgment takes when site research has it.
 */
function inputsOf(reg: Registry, question: string, level: Level): string[] {
  const q = reg.questions.get(question);
  if (!q) return [];
  if (q.kind === "judgment") return [...judgmentReads(reg, q.unit as JudgmentUnit, level).keys()];
  return reg.rules
    .filter((r) => r.question === question && r.at <= level)
    .flatMap((r) => r.targets.map(([target]) => target));
}

/**
 * One short signature per question a judgment read, from the versions of its fresh answers. Stored
 * with the judgment; comparing it with the current answers later shows which inputs changed since,
 * without comparing clocks.
 */
export function judgmentInputSignatures(
  reg: Registry,
  judgment: Pick<ResearchFinding, "question" | "level" | "param">,
  findings: readonly (CoverageFinding & Pick<ResearchFinding, "layer" | "findingId" | "version">)[],
  now: Date,
): Record<string, string> {
  const out: Record<string, string> = {};
  const judged = reg.questions.get(judgment.question);
  for (const id of sortedIds(reg, new Set(inputsOf(reg, judgment.question, LEVEL_RANK[judgment.level])))) {
    // A verdict on one direction reads the check of that direction only.
    const sameParam =
      judgment.param !== null && !!judged?.param && judged.param === reg.questions.get(id)?.param;
    const versions = findings
      .filter(
        (f) =>
          f.question === id && (!sameParam || f.param === judgment.param) && findingIsFresh(reg, f, now),
      )
      .map((f) => `${f.layer}:${f.findingId}:${f.version}`)
      .sort();
    if (!versions.length) continue;
    out[id] = createHash("sha256").update(versions.join("\n")).digest("hex").slice(0, 10);
  }
  return out;
}

/** Judgments whose inputs changed after they were made, with the inputs that did. */
export function outdatedJudgments(
  reg: Registry,
  findings: readonly ResearchFinding[],
  now: Date,
): Array<{ question: string; param: string | null; changed: string[] }> {
  const out: Array<{ question: string; param: string | null; changed: string[] }> = [];
  for (const f of findings) {
    const kind = reg.questions.get(f.question)?.kind;
    if (kind !== "host-judgment" && kind !== "judgment") continue;
    const read = f.extra?.input_versions;
    if (!read || typeof read !== "object") continue;
    const before = read as Record<string, string>;
    const current = judgmentInputSignatures(reg, f, findings, now);
    const changed = sortedIds(
      reg,
      [...new Set([...Object.keys(before), ...Object.keys(current)])].filter(
        (id) => reg.questions.has(id) && before[id] !== current[id],
      ),
    );
    if (changed.length) out.push({ question: f.question, param: f.param, changed });
  }
  return out.sort(
    (a, b) =>
      reg.questions.get(a.question)!.order - reg.questions.get(b.question)!.order ||
      (a.param ?? "").localeCompare(b.param ?? ""),
  );
}

/**
 * Judgments whose inputs are all in and that are not made yet, as `<question>@<level>`. Automatic data
 * that finished without an answer (`settledData`) no longer holds a judgment back; data that is still
 * being collected (`pendingData`) does.
 */
export function readyJudgments(
  reg: Registry,
  input: {
    required: Readonly<Record<string, LevelName>>;
    coverage: Pick<SiteResearchCoverage, "level">;
    settledData: ReadonlySet<string>;
    pendingData?: ReadonlySet<string>;
    /** False when the server's runner reads no inputs (it records its judgments as unjudged). */
    serverReadsInputs?: boolean;
  },
): string[] {
  const { required, coverage } = input;
  const has = (id: string, level: Level) => coverage.level(id) >= level || input.settledData.has(id);
  const own = Object.entries(required).flatMap(([id, name]) => {
    const level = LEVEL_RANK[name];
    if (reg.questions.get(id)?.kind !== "host-judgment" || coverage.level(id) >= level) return [];
    const needs = reg.rules.filter((r) => r.question === id && r.at <= level).flatMap((r) => r.targets);
    return needs.every(([target, l]) => has(target, l)) ? [id] : [];
  });
  const served = judgmentsReadyToRun(reg, required, coverage, null, {
    pending: input.pendingData,
    inputsRequired: input.serverReadsInputs,
  });
  const units = new Set<string>(served.map((j) => j.unit));
  const server = Object.keys(required).filter(
    (id) =>
      units.has(reg.questions.get(id)?.unit ?? "") &&
      (JUDGMENT_UNITS as readonly string[]).includes(reg.questions.get(id)!.unit),
  );
  return sortedIds(reg, [...own, ...server]).map((id) => `${id}@${required[id]}`);
}

/** True for a question the agent answers itself (research, browser checks and its own judgments). */
export function isAgentQuestion(reg: Registry, id: string): boolean {
  const q = reg.questions.get(id);
  return !!q && AGENT_KINDS.has(q.kind);
}

/** `<question>@<level>` for each id, at the level the plan asks for. */
export function planRefs(
  reg: Registry,
  levels: ReadonlyMap<string, Level>,
  ids: Iterable<string>,
): string[] {
  return sortedIds(reg, ids).flatMap((id) => {
    const level = levels.get(id);
    return level ? [`${id}@${LEVEL_NAME[level]}`] : [];
  });
}

// ---- The questions of one card ----

/**
 * The questions a card works on: the ones the call names, else those of the plan card with that name.
 * A card the main agent made up (a merged or follow-up card) names its questions or units itself.
 */
export function pickCard(
  reg: Registry,
  scope: {
    required: Readonly<Record<string, LevelName>>;
    background: Readonly<Record<string, LevelName>>;
    cards: readonly Pick<Card, "card" | "questions">[];
  },
  name: unknown,
  only: ReadonlySet<string> | null,
): { card: string | null; levels: Map<string, Level> } {
  const card = typeof name === "string" ? name : null;
  const levels = new Map<string, Level>();
  const add = (id: string) => {
    const planned = scope.required[id] ?? scope.background[id];
    if (planned && isAgentQuestion(reg, id)) levels.set(id, LEVEL_RANK[planned]);
  };
  if (only) for (const id of only) add(id);
  else {
    const known = scope.cards.find((c) => c.card === card);
    if (!known) {
      const names = scope.cards.map((c) => c.card).join(", ");
      throw new McpToolError("INVALID_ARGUMENTS", {
        fields: [
          {
            path: "card",
            problem: card
              ? `"${card}" is not a card of this plan (${names}); for a card of your own, also send its \`questions\``
              : `name a card of this plan (${names}), or send \`questions\``,
          },
        ],
      });
    }
    for (const ref of known.questions) {
      const parsed = parseQuestionRef(ref);
      if (parsed) levels.set(parsed.question, parsed.level);
    }
  }
  if (!levels.size) {
    throw new McpToolError("INVALID_ARGUMENTS", {
      fields: [{ path: "questions", problem: "none of these is a research item an agent answers in this plan" }],
    });
  }
  return { card, levels };
}

/**
 * The questions still open that the reply to a card's recording names: its own, because every reply
 * stays in the context of whoever works it and the other cards' questions are none of its business.
 * All of them when nobody named a card, or one this plan does not know.
 */
export function openForCard(
  open: ReadonlyMap<string, Level>,
  cards: readonly Pick<Card, "card" | "questions">[],
  notes: Pick<PlanNotes, "openedCards">,
  card: string | null,
): Requirement {
  // A merged or follow-up card is known by the questions it was fetched with
  const own =
    card === null
      ? undefined
      : (notes.openedCards.findLast((o) => o.card === card)?.questions ??
        cards.find((c) => c.card === card)?.questions.map((ref) => ref.split("@")[0]!));
  return new Map([...open].filter(([id]) => !own || own.includes(id)));
}

/**
 * Questions whose answers a card reads first: what its own questions build on, can use or are quicker
 * to answer with, plus facts another card collects for it.
 */
export function cardInputs(reg: Registry, levels: ReadonlyMap<string, Level>): Set<string> {
  const out = new Set<string>();
  for (const rule of [...reg.rules, ...reg.contextRules]) {
    if ((levels.get(rule.question) ?? 0) < rule.at) continue;
    for (const [target] of rule.targets) out.add(target);
  }
  for (const id of levels.keys()) for (const target of reg.readFirst.get(id) ?? []) out.add(target);
  for (const fact of reg.sharedFacts) {
    if (fact.usedBy.some((id) => levels.has(id))) out.add(fact.collectedBy);
  }
  return out;
}

/** The most `questions` and `evidence` one call of `get_site_research` takes and gives. */
const QUESTIONS_PER_CALL = 30;
const EVIDENCE_PER_PAGE = 100;

/**
 * The arguments that list the words behind the answers a card starts from, once for the whole card: it
 * can then cite them by number without going through the rest of the site's evidence. Only answers an
 * agent recorded have words behind them; collected data is cited by the number the answer gives, and
 * posts are read by theirs. Null when there are none yet, and for the agent's own judgments, which are
 * made on the answers.
 */
export function cardEvidenceArgs(
  reg: Registry,
  card: Readonly<Record<string, unknown>>,
  plan: { site: string; planId: string },
): Record<string, unknown> | null {
  const own = (card.questions as readonly string[]).flatMap((ref) => parseQuestionRef(ref)?.question ?? []);
  if (own.some((id) => reg.questions.get(id)?.kind === "host-judgment")) return null;
  const answers = [card.inputs, card.answered].flat() as Array<Record<string, unknown>>;
  const questions = answers.flatMap((f) => {
    const id = String(f.question);
    const quotes = f.by !== "official" && isAgentQuestion(reg, id) && (f.evidence as readonly string[]).length > 0;
    return quotes ? [id] : [];
  });
  if (!questions.length) return null;
  return {
    site: plan.site,
    plan_id: plan.planId,
    detail: "evidence",
    questions: sortedIds(reg, new Set(questions)).slice(0, QUESTIONS_PER_CALL),
    limit: EVIDENCE_PER_PAGE,
  };
}

/**
 * Facts several units need, and whether this card collects them or cites the answer that does. A fact
 * nobody collects in this plan (`collected` is false for its question) is left to whoever needs it.
 */
export function sharedFactsFor(
  reg: Registry,
  questions: ReadonlySet<string>,
  collected: (question: string) => boolean,
): Array<{ fact: string; collected_by: string; yours: boolean }> {
  return reg.sharedFacts.flatMap((fact) => {
    const yours = questions.has(fact.collectedBy);
    const cites = fact.usedBy.some((id) => questions.has(id)) && collected(fact.collectedBy);
    return yours || cites ? [{ fact: fact.title, collected_by: fact.collectedBy, yours }] : [];
  });
}

/** App listings the server matched to the site, read from the store answers. */
export function storeIdsOf(findings: readonly Pick<ResearchFinding, "question" | "value">[]): string[] {
  return findings.flatMap((f) =>
    f.question === "store.metrics" && Array.isArray(f.value)
      ? (f.value as Array<{ store?: unknown; id?: unknown; url?: unknown }>).flatMap((item) => {
          const at = typeof item.url === "string" ? item.url : typeof item.id === "string" ? item.id : null;
          return at && typeof item.store === "string" ? [`${item.store}: ${at}`] : [];
        })
      : [],
  );
}

/** A finding without its sub-items: enough for a card that builds on it, at a fraction of the size. */
export function asCardInput(finding: Record<string, unknown>): Record<string, unknown> {
  const { sub_items: _subItems, ...rest } = finding;
  return rest;
}

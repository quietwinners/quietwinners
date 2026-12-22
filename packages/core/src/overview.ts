// The overview: one short line per question of a plan, so the main agent can compare every answer
// without reading the findings in full.
import { cardProgress, openLeads, outdatedJudgments, type PlanNotes, presentLead, readyJudgments, type ResearchFinding } from "./cards.js";
import { findingIsFresh, type SiteResearchCoverage } from "./coverage.js";
import type { Card } from "./planner.js";
import { type Level, LEVEL_NAME, LEVEL_RANK, type LevelName, type Registry, sortedIds } from "./registry.js";

/** A statement longer than this is cut in the overview; the finding itself keeps it whole. */
const STATEMENT_MAX_CHARS = 320;
/** Rows of one data question with many answers are folded into one; it names this many of them. */
const FOLDED_ANSWERS_SHOWN = 3;
const FOLDED_EVIDENCE_SHOWN = 8;

const clip = (text: string, max: number) =>
  text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;

/** Source types a finding says could not be read. */
export function failedSourceTypes(extra: Record<string, unknown> | null | undefined): string[] {
  const scope = extra?.search_scope as { failed_source_types?: unknown } | undefined;
  return Array.isArray(scope?.failed_source_types)
    ? scope.failed_source_types.filter((s): s is string => typeof s === "string")
    : [];
}

/**
 * Short marks on an answer the main agent should weigh: `source_failed` (a source it needed could not
 * be read), `self_reported_only` and `estimated_only` (nothing stronger backs it), `exhausted` (every
 * sensible source was checked and it is still thin) and `expired`.
 */
export function answerMarks(
  reg: Registry,
  f: Pick<ResearchFinding, "question" | "claimType" | "status" | "extra">,
  fresh: boolean,
): string[] {
  const kind = reg.questions.get(f.question)?.kind;
  const researched = kind === "research" || kind === "hands-on";
  const scope = f.extra?.search_scope as { exhausted?: unknown } | undefined;
  return [
    ...(failedSourceTypes(f.extra).length ? ["source_failed"] : []),
    ...(researched && f.claimType === "self_reported" ? ["self_reported_only"] : []),
    ...(researched && f.claimType === "estimated" ? ["estimated_only"] : []),
    ...(scope?.exhausted === true ? ["exhausted"] : []),
    ...(fresh ? [] : ["expired"]),
  ];
}

export interface OverviewSource {
  question: string;
  /** What became of the automatic source. */
  status: "ok" | "empty" | "failed" | "pending" | "not_applicable";
  note?: string | null;
}

export interface OverviewInput<F extends ResearchFinding> {
  cards: readonly Pick<Card, "card" | "questions">[];
  required: Readonly<Record<string, LevelName>>;
  background: Readonly<Record<string, LevelName>>;
  /** Valid findings a reader of this plan sees. */
  findings: readonly F[];
  /** Evidence ids of a finding, main answer first. */
  evidenceOf(finding: F): readonly string[];
  coverage: SiteResearchCoverage;
  sources: readonly OverviewSource[];
  notes: PlanNotes;
  planId: string | null;
  /** Automatic data is still being collected: no card can go out yet. */
  collecting: boolean;
  /** Only these questions; null for the whole plan. The lists at the end always cover the plan. */
  only: ReadonlySet<string> | null;
  serverReadsInputs?: boolean;
  now: Date;
}

function answerRow<F extends ResearchFinding>(
  reg: Registry,
  input: OverviewInput<F>,
  f: F,
): Record<string, unknown> {
  const marks = answerMarks(reg, f, findingIsFresh(reg, f, input.now));
  const failed = failedSourceTypes(f.extra);
  // Sub-items answered from evidence are the normal case; only the others are worth a look.
  const subs = (f.subItems ?? []).filter((s) => (s.status ?? "found") !== "found");
  const evidence = [...new Set([...input.evidenceOf(f), ...(f.subItems ?? []).flatMap((s) => s.evidence ?? [])])];
  return {
    question: `${f.question}@${f.level}`,
    ...(f.param !== null ? { param: f.param } : {}),
    status: f.status,
    ...(f.claimType ? { claim_type: f.claimType } : {}),
    statement: clip(f.statement, STATEMENT_MAX_CHARS),
    ...(evidence.length ? { evidence } : {}),
    ...(subs.length ? { sub_items: Object.fromEntries(subs.map((s) => [s.id, s.status])) } : {}),
    ...(marks.length ? { marks } : {}),
    ...(failed.length ? { failed_source_types: failed } : {}),
    // A unit's own card is the usual one to answer its questions; only another card is worth naming.
    ...(f.assignmentId && f.assignmentId !== reg.questions.get(f.question)?.unit ? { card: f.assignmentId } : {}),
    version: f.version,
  };
}

/** Several answers to one data question (rival traffic, keyword volumes) as one row. */
function foldedRow<F extends ResearchFinding>(input: OverviewInput<F>, list: readonly F[]): Record<string, unknown> {
  const found = list.filter((f) => f.status === "supported");
  const shown = (found.length ? found : list).slice(0, FOLDED_ANSWERS_SHOWN);
  const rest = list.length - shown.length;
  const evidence = [...new Set(list.flatMap((f) => [...input.evidenceOf(f)]))];
  return {
    question: `${list[0]!.question}@${list[0]!.level}`,
    status: found.length ? "supported" : list[0]!.status,
    ...(found[0]?.claimType ? { claim_type: found[0].claimType } : {}),
    statement: clip(
      `${list.length} answers: ${shown.map((f) => f.statement).join(" ")}${rest > 0 ? ` And ${rest} more.` : ""}`,
      STATEMENT_MAX_CHARS,
    ),
    ...(evidence.length ? { evidence: evidence.slice(0, FOLDED_EVIDENCE_SHOWN) } : {}),
  };
}

/** Builds the overview of a plan in the shape `get_site_research` returns it. */
export function buildOverview<F extends ResearchFinding>(
  reg: Registry,
  input: OverviewInput<F>,
): Record<string, unknown> {
  const levels = new Map<string, Level>();
  for (const record of [input.required, input.background]) {
    for (const [id, name] of Object.entries(record)) {
      if (reg.questions.has(id) && (levels.get(id) ?? 0) < LEVEL_RANK[name]) levels.set(id, LEVEL_RANK[name]);
    }
  }
  const byQuestion = new Map<string, F[]>();
  for (const f of input.findings) {
    if (reg.questions.has(f.question)) byQuestion.set(f.question, [...(byQuestion.get(f.question) ?? []), f]);
  }
  const sources = new Map(input.sources.map((s) => [s.question, s]));
  const shown = sortedIds(reg, new Set([...levels.keys(), ...byQuestion.keys()])).filter(
    (id) => !input.only || input.only.has(id),
  );
  const answers = shown.flatMap((id): Array<Record<string, unknown>> => {
    const q = reg.questions.get(id)!;
    const list = [...(byQuestion.get(id) ?? [])].sort(
      (a, b) =>
        (a.layer === b.layer ? 0 : a.layer === "official" ? 1 : -1) || (a.param ?? "").localeCompare(b.param ?? ""),
    );
    if (list.length > 1 && q.kind === "data") return [foldedRow(input, list)];
    if (list.length) return list.map((f) => answerRow(reg, input, f));
    // Background questions are extras; leaving one out is not a gap.
    if (!Object.hasOwn(input.required, id)) return [];
    const source = sources.get(id);
    // Looked up, with or without data, but no answer was kept: the question is open again
    const status = source && !["ok", "empty"].includes(source.status) ? source.status : "missing";
    return [
      {
        question: `${id}@${LEVEL_NAME[levels.get(id)!]}`,
        status,
        ...(source?.note ? { statement: clip(source.note, STATEMENT_MAX_CHARS) } : {}),
      },
    ];
  });

  const started = new Set<string>(input.notes.closedCards);
  for (const f of input.findings) {
    if (f.assignmentId && f.planId === input.planId) started.add(f.assignmentId);
  }
  const progress = cardProgress(reg, {
    cards: input.cards,
    levels,
    coverage: input.coverage,
    started,
    notes: input.notes,
  });
  return {
    answers,
    ready_cards: input.collecting ? [] : progress.ready,
    cards_out: progress.out,
    waiting_cards: progress.waiting.map((w) => ({ card: w.card, waiting_on: w.waitingOn })),
    ready_judgments: readyJudgments(reg, {
      required: input.required,
      coverage: input.coverage,
      settledData: new Set(input.sources.filter((s) => s.status === "failed").map((s) => s.question)),
      serverReadsInputs: input.serverReadsInputs,
    }),
    outdated_judgments: outdatedJudgments(reg, input.findings, input.now).map((j) => ({
      question: j.question,
      ...(j.param !== null ? { param: j.param } : {}),
      changed: j.changed,
    })),
    open_leads: openLeads(input.notes).map(presentLead),
  };
}

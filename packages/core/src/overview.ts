// The overview: one short line per question of a plan, so the main agent can compare every answer
// without reading the findings in full.
import { cardProgress, openLeads, outdatedJudgments, type PlanNotes, presentLead, readyJudgments, type ResearchFinding } from "./cards.js";
import { findingIsFresh, type SiteResearchCoverage } from "./coverage.js";
import { McpToolError } from "./outcome.js";
import type { Card } from "./planner.js";
import { type Level, LEVEL_NAME, LEVEL_RANK, type LevelName, type Registry, sortedIds } from "./registry.js";
import { shorten } from "./text.js";

/** A statement longer than this is cut in the overview; the finding itself keeps it whole. */
const STATEMENT_MAX_CHARS = 320;
/** Rows of one data question with many answers are folded into one; it names this many of them. */
const FOLDED_ANSWERS_SHOWN = 3;
const FOLDED_EVIDENCE_SHOWN = 8;

/** Source types a finding says could not be read. */
export function failedSourceTypes(extra: Record<string, unknown> | null | undefined): string[] {
  const scope = extra?.search_scope as { failed_source_types?: unknown } | undefined;
  return Array.isArray(scope?.failed_source_types)
    ? scope.failed_source_types.filter((s): s is string => typeof s === "string")
    : [];
}

/**
 * What is weak about an answer, for the main agent to weigh: `source_failed` (a source it needed could not
 * be read), `self_reported_only` and `estimated_only` (nothing stronger backs it), `exhausted` (every
 * sensible source was checked and it is still thin) and `expired`.
 */
export function answerWeakPoints(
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

/** A mark says where an overview left off: the moment its newest answer was recorded, in base 36. */
const MARK_RE = /^[0-9a-z]{1,11}$/;

/** Reads the mark of an earlier overview; null when the call has none. */
export function readMark(mark: unknown): number | null {
  if (typeof mark !== "string") return null;
  if (!MARK_RE.test(mark)) {
    throw new McpToolError("INVALID_ARGUMENTS", {
      fields: [{ path: "since", problem: "not the `mark` of an overview; leave it out to read the whole overview" }],
    });
  }
  return Number.parseInt(mark, 36);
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
  /** When a finding was written, in milliseconds; 0 for one that is worked out anew on every read. */
  recordedAt(finding: F): number;
  /** List only what was recorded after this moment, see `readMark`; null for every answer. */
  since: number | null;
  serverReadsInputs?: boolean;
  now: Date;
}

function answerRow<F extends ResearchFinding>(
  reg: Registry,
  input: OverviewInput<F>,
  f: F,
): Record<string, unknown> {
  const weakPoints = answerWeakPoints(reg, f, findingIsFresh(reg, f, input.now));
  const failed = failedSourceTypes(f.extra);
  // Sub-items answered from evidence are the normal case; only the others are worth a look.
  const subs = (f.subItems ?? []).filter((s) => (s.status ?? "found") !== "found");
  const evidence = [...new Set([...input.evidenceOf(f), ...(f.subItems ?? []).flatMap((s) => s.evidence ?? [])])];
  return {
    question: `${f.question}@${f.level}`,
    ...(f.param !== null ? { param: f.param } : {}),
    status: f.status,
    ...(f.claimType ? { claim_type: f.claimType } : {}),
    statement: shorten(f.statement, STATEMENT_MAX_CHARS),
    ...(evidence.length ? { evidence } : {}),
    ...(subs.length ? { sub_items: Object.fromEntries(subs.map((s) => [s.id, s.status])) } : {}),
    ...(weakPoints.length ? { weak_points: weakPoints } : {}),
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
    statement: shorten(
      `${list.length} answers: ${shown.map((f) => f.statement).join(" ")}${rest > 0 ? ` And ${rest} more.` : ""}`,
      STATEMENT_MAX_CHARS,
    ),
    ...(evidence.length ? { evidence: evidence.slice(0, FOLDED_EVIDENCE_SHOWN) } : {}),
  };
}

/**
 * Builds the overview of a plan in the shape `get_site_research` returns it. With `since` it lists the
 * answers recorded after that moment and counts the others: the main agent compares answers each time
 * a card returns, and most of them have not changed since the last time.
 */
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
  const sourcesThat = (status: OverviewSource["status"]) =>
    new Set(input.sources.filter((s) => s.status === status).map((s) => s.question));
  const shown = sortedIds(reg, new Set([...levels.keys(), ...byQuestion.keys()])).filter(
    (id) => !input.only || input.only.has(id),
  );
  const isNew = (f: F) => input.since === null || input.recordedAt(f) > input.since;
  let unchanged = 0;
  const answers = shown.flatMap((id): Array<Record<string, unknown>> => {
    const q = reg.questions.get(id)!;
    const list = [...(byQuestion.get(id) ?? [])].sort(
      (a, b) =>
        (a.layer === b.layer ? 0 : a.layer === "official" ? 1 : -1) || (a.param ?? "").localeCompare(b.param ?? ""),
    );
    const added = list.filter(isNew);
    if (list.length > 1 && q.kind === "data") {
      if (added.length) return [foldedRow(input, list)];
      unchanged += 1;
      return [];
    }
    if (list.length) {
      unchanged += list.length - added.length;
      return added.map((f) => answerRow(reg, input, f));
    }
    // Background questions are extras; leaving one out is not a gap.
    if (!Object.hasOwn(input.required, id)) return [];
    const source = sources.get(id);
    // Looked up, with or without data, but no answer was kept: the question is open again
    const status = source && !["ok", "empty"].includes(source.status) ? source.status : "missing";
    // Open questions are in the plan's coverage; what a source failed to bring is said every time
    if (input.since !== null && status === "missing") return [];
    return [
      {
        question: `${id}@${LEVEL_NAME[levels.get(id)!]}`,
        status,
        ...(source?.note ? { statement: shorten(source.note, STATEMENT_MAX_CHARS) } : {}),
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
    ...(input.since === null ? {} : { unchanged }),
    // An overview of some questions only says nothing about new answers to the others
    ...(input.only ? {} : { mark: Math.max(0, ...input.findings.map((f) => input.recordedAt(f))).toString(36) }),
    ready_cards: input.collecting ? [] : progress.ready,
    cards_out: progress.out,
    waiting_cards: progress.waiting.map((w) => ({ card: w.card, waiting_on: w.waitingOn })),
    ready_judgments: readyJudgments(reg, {
      required: input.required,
      coverage: input.coverage,
      settledData: sourcesThat("failed"),
      pendingData: sourcesThat("pending"),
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

/**
 * The arguments that read only what is recorded after `overview`, for the next time a card returns.
 * Null when no more answers are expected, or when it covered some questions only.
 */
export function nextOverviewArgs(
  overview: Readonly<Record<string, unknown>>,
  plan: { site: string; planId: string },
): Record<string, unknown> | null {
  const open = ["ready_cards", "cards_out", "waiting_cards", "ready_judgments"].some(
    (key) => (overview[key] as readonly unknown[]).length > 0,
  );
  if (!open || overview.mark === undefined) return null;
  return { site: plan.site, plan_id: plan.planId, detail: "overview", since: overview.mark };
}

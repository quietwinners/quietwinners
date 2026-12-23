// A site has one open plan at a time, because every plan writes to the same research. Asking for a
// teardown again always goes through a new quote; confirming it ends the plan that was open. This file
// holds what the quote says about that plan, what the new plan takes over from it, and what an agent
// still working on it is told.
import type { PlanNoteEntry, ResearchFinding } from "./cards.js";
import type { SiteResearchCoverage } from "./coverage.js";
import { McpToolError } from "./outcome.js";
import { type FieldProblem, normalizeScope, type PlanScope, type ScopeInput, type ScopeRequirement } from "./planner.js";
import { LEVEL_RANK, type LevelName, type Registry, sortedIds } from "./registry.js";

type AskedFor = Pick<PlanScope, "mode"> & { focus: readonly string[] };

/**
 * The scope a call asks for: the one it names, else that of the unfinished teardown, so that going on
 * with it is what a plain request gets, else the default.
 */
export function askedScope(
  reg: Registry,
  input: ScopeInput,
  unfinished: AskedFor | null,
): { ok: true; scope: PlanScope } | { ok: false; problems: FieldProblem[] } {
  if (unfinished && input.mode === undefined && !input.focus?.length) {
    const same = normalizeScope(reg, {
      ...input,
      mode: unfinished.mode ?? undefined,
      focus: unfinished.focus,
    });
    if (same.ok) return same;
  }
  return normalizeScope(reg, input);
}

/**
 * Questions a new plan looks up whatever is known about them: its whole scope when the user starts
 * over, the ones they named, and those the unfinished plan was to look up again and has not yet.
 * `findings` are the valid ones.
 */
export function questionsToLookUpAgain(
  reg: Registry,
  scope: Pick<PlanScope, "startOver" | "forceRefreshQuestions">,
  requirement: Pick<ScopeRequirement, "required" | "background">,
  unfinished: { id: string; lookUpAgain: readonly string[] | undefined } | null,
  findings: readonly Pick<ResearchFinding, "question" | "planId">[],
): string[] {
  const inScope = sortedIds(reg, new Set([...requirement.required.keys(), ...requirement.background.keys()]));
  if (scope.startOver) return inScope;
  const answered = new Set(findings.filter((f) => f.planId === unfinished?.id).map((f) => f.question));
  const again = new Set([
    ...(scope.forceRefreshQuestions ?? []),
    ...(unfinished?.lookUpAgain ?? []).filter((id) => !answered.has(id)),
  ]);
  return inScope.filter((id) => again.has(id));
}

const minutesSince = (then: Date, now: Date) =>
  Math.max(0, Math.floor((now.getTime() - then.getTime()) / 60_000));

/** What a quote says about the unfinished teardown, for the user to choose what happens to it. */
export function presentUnfinished(
  plan: AskedFor & {
    required: Readonly<Record<string, LevelName>>;
    startedAt: Date;
    /** The last call from the agent that works on it; what the server does by itself does not count. */
    lastActiveAt: Date;
  },
  input: {
    /** Over the findings that count for that plan. */
    coverage: Pick<SiteResearchCoverage, "level">;
    /** Spent so far, without what is reserved for data that has not come in. */
    spentCredits: number;
    startOver: { credits: number; maxCredits: number; minutes: { low: number; high: number } };
    now: Date;
  },
): Record<string, unknown> {
  const required = Object.entries(plan.required);
  return {
    mode: plan.mode,
    focus: [...plan.focus],
    started_at: plan.startedAt.toISOString(),
    started_minutes_ago: minutesSince(plan.startedAt, input.now),
    last_active_minutes_ago: minutesSince(plan.lastActiveAt, input.now),
    questions: required.length,
    answered: required.filter(([id, level]) => input.coverage.level(id) >= LEVEL_RANK[level]).length,
    spent_credits: input.spentCredits,
    start_over: {
      credits: input.startOver.credits,
      max_credits: input.startOver.maxCredits,
      minutes_low: input.startOver.minutes.low,
      minutes_high: input.startOver.minutes.high,
    },
  };
}

/**
 * Notes the new plan takes over: leads, dead ends and what was left undone, so nobody walks the same
 * paths twice. They belong to no card any more, because the new plan hands its open questions out
 * again, and a lead given to a card of the old plan is open once more.
 */
export function notesTakenOver(entries: readonly PlanNoteEntry[]): PlanNoteEntry[] {
  return entries.flatMap((entry): PlanNoteEntry[] => {
    if (entry.type === "wrap_up") return [{ ...entry, card: null }];
    if (entry.type !== "settle_leads") return [];
    const settled = entry.settled.filter((s) => s.decision !== "new_card" && s.decision !== "existing_card");
    return settled.length ? [{ type: "settle_leads", settled }] : [];
  });
}

/**
 * What has happened to a site since it was quoted that the user has not been told, or null when the
 * new plan can be made. `named` is the unfinished plan the quote told them about, as it is now.
 */
export function changedSinceQuote(
  asked: Pick<PlanScope, "mode" | "focus" | "startOver">,
  named: (AskedFor & { id: string; status: string }) | null,
  open: { id: string } | null,
): "running" | "finished" | null {
  if (open) return open.id === named?.id ? null : "running";
  if (!named || named.status !== "completed" || asked.startOver) return null;
  // Finished while the user was deciding. Only a wider scope than that still has something to do.
  const same = named.mode === asked.mode && [...named.focus].sort().join() === [...asked.focus].sort().join();
  return same ? "finished" : null;
}

/** The error for a call on a plan that has ended: an agent whose plan was replaced has to stop. */
export function planEnded(plan: { id: string; status: string }): McpToolError {
  return plan.status === "replaced"
    ? new McpToolError("PLAN_REPLACED", { plan_id: plan.id })
    : new McpToolError("PLAN_CLOSED", { plan_id: plan.id, plan_status: plan.status });
}

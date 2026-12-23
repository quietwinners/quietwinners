// Pure judgment dependency, readiness, and input hashing helpers.
import { createHash } from "node:crypto";

import type { SiteResearchCoverage } from "./coverage.js";
import {
  bump,
  type Level,
  LEVEL_NAME,
  LEVEL_RANK,
  mergeRequirements,
  type Registry,
  type Requirement,
  sortedIds,
} from "./registry.js";

export const JUDGMENT_UNITS = ["revenue", "engine"] as const;
export type JudgmentUnit = (typeof JUDGMENT_UNITS)[number];

export const JUDGMENT_RUNS_LIMIT = 2;
export const JUDGMENT_FAILURES_LIMIT = 3;

export function judgmentQuestions(reg: Registry, unit: JudgmentUnit): string[] {
  return sortedIds(
    reg,
    [...reg.questions.values()].filter((q) => q.unit === unit).map((q) => q.id),
  );
}

export function planJudgmentLevel(
  reg: Registry,
  required: Readonly<Record<string, "quick" | "deep">>,
  unit: JudgmentUnit,
): Level | null {
  let level: Level | null = null;
  for (const id of judgmentQuestions(reg, unit)) {
    const name = required[id];
    if (name && LEVEL_RANK[name] > (level ?? 0)) level = LEVEL_RANK[name];
  }
  return level;
}

export function plannedJudgmentQuestions(
  reg: Registry,
  required: Readonly<Record<string, "quick" | "deep">>,
  unit: JudgmentUnit,
): Requirement {
  const out: Requirement = new Map();
  for (const id of judgmentQuestions(reg, unit)) {
    const name = required[id];
    if (name) out.set(id, LEVEL_RANK[name]);
  }
  return out;
}

export function judgmentInputs(reg: Registry, unit: JudgmentUnit, level: Level): Requirement {
  const out: Requirement = new Map();
  for (const rule of reg.rules) {
    if (reg.questions.get(rule.question)?.unit !== unit || rule.at > level) continue;
    for (const [id, l] of rule.targets) if (reg.questions.get(id)?.unit !== unit) bump(out, id, l);
  }
  return out;
}

/**
 * Answers a judgment reads when site research has them, from the registry's context rules. They never
 * count as missing: a plan that does not ask for them gains no question, and the judgment runs without.
 */
export function optionalJudgmentInputs(reg: Registry, unit: JudgmentUnit, level: Level): Requirement {
  const needed = judgmentInputs(reg, unit, level);
  const out: Requirement = new Map();
  for (const rule of reg.contextRules) {
    if (reg.questions.get(rule.question)?.unit !== unit || rule.at > level) continue;
    for (const [id, l] of rule.targets) {
      if (reg.questions.get(id)?.unit !== unit && (needed.get(id) ?? 0) < l) bump(out, id, l);
    }
  }
  return out;
}

/** Everything a judgment reads: the answers it needs, and those it takes when they are there. */
export function judgmentReads(reg: Registry, unit: JudgmentUnit, level: Level): Requirement {
  return mergeRequirements(judgmentInputs(reg, unit, level), optionalJudgmentInputs(reg, unit, level));
}

/**
 * Optional answers the plan asks for and does not have yet. A judgment is worth holding back for them:
 * made without them it would have to be made again, and a plan allows few runs.
 */
export function awaitedInputs(
  reg: Registry,
  required: Readonly<Record<string, "quick" | "deep">>,
  coverage: Pick<SiteResearchCoverage, "level">,
  unit: JudgmentUnit,
  level: Level,
): string[] {
  return sortedIds(reg, optionalJudgmentInputs(reg, unit, level).keys()).filter((id) => {
    const planned = required[id];
    return !!planned && coverage.level(id) < LEVEL_RANK[planned];
  });
}

export function missingInputs(
  reg: Registry,
  inputs: ReadonlyMap<string, Level>,
  coverage: Pick<SiteResearchCoverage, "level">,
): string[] {
  return sortedIds(reg, inputs.keys()).flatMap((id) => {
    const level = inputs.get(id)!;
    return coverage.level(id) >= level ? [] : [`${id}@${LEVEL_NAME[level]}`];
  });
}

export function judgmentsReadyToRun(
  reg: Registry,
  required: Readonly<Record<string, "quick" | "deep">>,
  coverage: Pick<SiteResearchCoverage, "level">,
  only: ReadonlySet<string> | null = null,
  /** False when the judgment runner does not read prerequisite findings (it records unjudged). */
  inputsRequired = true,
): Array<{ unit: JudgmentUnit; level: Level }> {
  const out: Array<{ unit: JudgmentUnit; level: Level }> = [];
  for (const unit of JUDGMENT_UNITS) {
    const level = planJudgmentLevel(reg, required, unit);
    if (!level) continue;
    const planned = plannedJudgmentQuestions(reg, required, unit);
    if (only && ![...planned.keys()].some((id) => only.has(id))) continue;
    if ([...planned].every(([id, l]) => coverage.level(id) >= l)) continue;
    if (inputsRequired) {
      if (missingInputs(reg, judgmentInputs(reg, unit, level), coverage).length) continue;
      if (awaitedInputs(reg, required, coverage, unit, level).length) continue;
    }
    out.push({ unit, level });
  }
  return out;
}

/** What the server tried in a plan and got no answer to. */
export interface ServerFailures {
  /** Whether a data question failed, or has no source on this server. */
  data: (question: string) => boolean;
  /** Judgments that ran as often as a plan allows. */
  judgments: ReadonlySet<JudgmentUnit>;
  /** False when the judgment runner does not read prerequisite findings (it records unjudged). */
  inputsRequired?: boolean;
}

/**
 * Which questions the server failed to answer, so that the agent has nothing left to do about them: its
 * own data, and the judgments that have no attempt left or wait for data that did not come.
 */
export function failedOnServer(
  reg: Registry,
  required: Readonly<Record<string, "quick" | "deep">>,
  coverage: Pick<SiteResearchCoverage, "level">,
  { data, judgments, inputsRequired = true }: ServerFailures,
): (question: string) => boolean {
  const stuck = new Set<string>(judgments);
  if (inputsRequired) {
    for (const unit of JUDGMENT_UNITS) {
      const level = planJudgmentLevel(reg, required, unit);
      if (!level) continue;
      const waitsFor = [...judgmentInputs(reg, unit, level)].filter(([id, l]) => coverage.level(id) < l);
      if (waitsFor.some(([id]) => data(id))) stuck.add(unit);
    }
  }
  return (question) => {
    const q = reg.questions.get(question);
    if (!q) return false;
    return q.kind === "data" ? data(question) : stuck.has(q.unit);
  };
}

export interface InputRef {
  layer: "official" | "private";
  finding_id: string;
  version: number;
}

export function inputsShaOf(inputs: readonly InputRef[]): string {
  const lines = [...inputs]
    .sort((a, b) =>
      a.finding_id === b.finding_id
        ? a.layer.localeCompare(b.layer)
        : a.finding_id < b.finding_id
          ? -1
          : 1,
    )
    .map((i) => `${i.layer}:${i.finding_id}:${i.version}`);
  return createHash("sha256").update(lines.join("\n")).digest("hex").slice(0, 32);
}

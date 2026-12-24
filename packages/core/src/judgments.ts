// Pure judgment dependency, readiness, and input hashing helpers.
import { createHash } from "node:crypto";

import type { SiteResearchCoverage } from "./coverage.js";
import { isAutomatic } from "./params.js";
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

/** What a judgment still lacks, by who can bring it. */
export interface OpenInputs {
  /** For an agent to find out and record, as `<question>@<level>`. */
  agent: string[];
  /** Sources the server fetches by itself. It does so again when the judgment runs. */
  automatic: string[];
}

export function openInputs(
  reg: Registry,
  inputs: ReadonlyMap<string, Level>,
  coverage: Pick<SiteResearchCoverage, "level">,
): OpenInputs {
  const open = new Map([...inputs].filter(([id, level]) => coverage.level(id) < level));
  const automatic = sortedIds(reg, open.keys()).filter((id) => isAutomatic(reg, id));
  for (const id of automatic) open.delete(id);
  return { agent: missingInputs(reg, open, coverage), automatic };
}

/**
 * The judgments a plan can run now: everything an agent has to answer for them is in. A source the
 * server failed to get does not hold one back, because running it fetches the source once more; one
 * that is still on its way (`pending`) does.
 */
export function judgmentsReadyToRun(
  reg: Registry,
  required: Readonly<Record<string, "quick" | "deep">>,
  coverage: Pick<SiteResearchCoverage, "level">,
  only: ReadonlySet<string> | null = null,
  {
    pending = new Set(),
    inputsRequired = true,
  }: {
    pending?: ReadonlySet<string>;
    /** False when the judgment runner does not read prerequisite findings (it records unjudged). */
    inputsRequired?: boolean;
  } = {},
): Array<{ unit: JudgmentUnit; level: Level }> {
  const out: Array<{ unit: JudgmentUnit; level: Level }> = [];
  for (const unit of JUDGMENT_UNITS) {
    const level = planJudgmentLevel(reg, required, unit);
    if (!level) continue;
    const planned = plannedJudgmentQuestions(reg, required, unit);
    if (only && ![...planned.keys()].some((id) => only.has(id))) continue;
    if ([...planned].every(([id, l]) => coverage.level(id) >= l)) continue;
    if (inputsRequired) {
      const { agent, automatic } = openInputs(reg, judgmentInputs(reg, unit, level), coverage);
      if (agent.length || automatic.some((id) => pending.has(id))) continue;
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
}

/** Which questions the server failed to answer: its own data, and the judgments that have no attempt left. */
export function failedOnServer(
  reg: Registry,
  { data, judgments }: ServerFailures,
): (question: string) => boolean {
  return (question) => {
    const q = reg.questions.get(question);
    if (!q) return false;
    return q.kind === "data" ? data(question) : (judgments as ReadonlySet<string>).has(q.unit);
  };
}

/**
 * What a judgment leaves open when one of the server's own sources is missing from it, for whoever
 * reads the finding. Every automatic input of a server judgment has its sentence here.
 */
export const JUDGED_WITHOUT: Readonly<Record<string, string>> = {
  "traffic.visits": "Monthly visits could not be collected, so nothing here rests on the site's traffic.",
  "traffic.channels":
    "Visits by channel could not be collected, so which channel brings the most visits was not measured.",
  "search.overview":
    "Search data could not be collected, so whether people find the site by its name or by what it does is not settled.",
  "ads.libraries": "The ad libraries could not be read, so whether the site runs ads now is not settled.",
};

/** The sentences for the sources in `gaps` that the answer to `question` builds on; empty when there are none. */
export function judgedWithout(
  reg: Registry,
  question: string,
  level: Level,
  gaps: readonly string[],
): string {
  const reads = new Set(
    reg.rules
      .filter((rule) => rule.question === question && rule.at <= level)
      .flatMap((rule) => rule.targets.map(([target]) => target)),
  );
  return gaps
    .filter((id) => reads.has(id))
    .map((id) => JUDGED_WITHOUT[id] ?? `\`${id}\` could not be collected.`)
    .join(" ");
}

/** A judgment's statement, followed by what it had to do without because the server could not get one of its sources. */
export function withGaps(
  reg: Registry,
  { question, statement }: { question: string; statement: string },
  level: Level,
  gaps: readonly string[],
): string {
  const without = judgedWithout(reg, question, level, gaps);
  return without && !statement.includes(without) ? `${statement} ${without}` : statement;
}

/**
 * The answers of a judgment that has nothing to go by, because the only sources it reads could not be
 * collected: the question stays open, and says why.
 */
export function notJudged(
  reg: Registry,
  questions: ReadonlyMap<string, Level>,
  gaps: readonly string[],
): Array<{ question: string; level: Level; statement: string }> {
  return [...questions].map(([question, level]) => ({
    question,
    level,
    statement: `Not judged. ${judgedWithout(reg, question, level, gaps) || JUDGED_WITHOUT[gaps[0]!]}`,
  }));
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

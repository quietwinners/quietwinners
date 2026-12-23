// Site research coverage calculation over valid findings.
import { isFresh, notFoundTtlDays, ttlDays } from "./freshness.js";
import { type Level, LEVEL_RANK, type LevelName, type Registry, type Requirement } from "./registry.js";

export interface CoverageFinding {
  question: string;
  param: string | null;
  level: LevelName;
  status: string;
  asOf: string;
  /** Read for the candidate directions: an answer that lists none leaves nothing to answer per direction. */
  value: unknown;
}

export interface SiteResearchCoverage {
  level(question: string): Level | 0;
  staleLevel(question: string): Level | 0;
}

export function findingIsFresh(
  reg: Registry,
  finding: Omit<CoverageFinding, "value">,
  now: Date,
): boolean {
  if (!reg.questions.has(finding.question)) return false;
  const days = ttlDays(reg, finding.question);
  return isFresh(finding.asOf, finding.status === "not_found" ? notFoundTtlDays(days) : days, now);
}

const EVERY_PARAM = "*";

/** Ids of the candidate entry directions research recorded; empty when it found none or none apply. */
export function candidateDirections(findings: readonly { question: string; value?: unknown }[]): Set<string> {
  return new Set(
    findings.flatMap((f) =>
      f.question === "directions.candidates" && Array.isArray(f.value)
        ? (f.value as Array<{ id?: unknown } | null>).flatMap((c) => (typeof c?.id === "string" ? [c.id] : []))
        : [],
    ),
  );
}

/**
 * True when research answered which directions there are and found none: the questions asked once per
 * direction then have nothing to ask about, and count as settled wherever gaps are counted.
 */
export function hasNoDirections(findings: readonly { question: string; value?: unknown }[]): boolean {
  return findings.some((f) => f.question === "directions.candidates") && candidateDirections(findings).size === 0;
}

/**
 * Answers given per direction that no longer stand once the candidate list is what it is now: those
 * for a direction that left the list, and "does not apply" for the question as a whole when there are
 * directions after all.
 */
export function outlivedDirections<F extends { question: string; param: string | null }>(
  reg: Registry,
  findings: readonly F[],
  candidates: { question: string; value?: unknown },
): F[] {
  const ids = candidateDirections([candidates]);
  return findings.filter(
    (f) => reg.questions.get(f.question)?.param === "direction" && (f.param === null || !ids.has(f.param)),
  );
}

export function coverageOf(
  reg: Registry,
  findings: readonly CoverageFinding[],
  now: Date,
): SiteResearchCoverage {
  const fresh = new Map<string, Map<Level, Set<string>>>();
  const stale = new Map<string, Map<Level, Set<string>>>();
  for (const finding of findings) {
    if (!reg.questions.has(finding.question)) continue;
    const target = findingIsFresh(reg, finding, now) ? fresh : stale;
    const byLevel = target.get(finding.question) ?? new Map<Level, Set<string>>();
    const level = LEVEL_RANK[finding.level];
    for (const l of [1, 2] as const) {
      if (l > level) continue;
      const params = byLevel.get(l) ?? new Set<string>();
      // "Does not apply" to the question as a whole answers it for every parameter.
      params.add(finding.status === "not_applicable" && finding.param === null ? EVERY_PARAM : (finding.param ?? ""));
      byLevel.set(l, params);
    }
    target.set(finding.question, byLevel);
  }
  const reach = (table: Map<string, Map<Level, Set<string>>>, question: string): Level | 0 => {
    const byLevel = table.get(question);
    if (!byLevel) return 0;
    const needed = reg.questions.get(question)?.paramMin ?? 1;
    for (const l of [2, 1] as const) {
      const params = byLevel.get(l);
      if (params && (params.has(EVERY_PARAM) || params.size >= needed)) return l;
    }
    return 0;
  };
  const settled = hasNoDirections(findings.filter((f) => findingIsFresh(reg, f, now)));
  return {
    level: (question) =>
      settled && reg.questions.get(question)?.param === "direction" ? 2 : reach(fresh, question),
    staleLevel: (question) => reach(stale, question),
  };
}

/**
 * How many items each question was asked for and answered, while the answers are fresh. Data asked for
 * item by item leaves one finding per item, "nothing found" included. An answer to the question as a
 * whole, such as that it does not apply, leaves no item to ask for.
 */
export function itemsAnswered(
  reg: Registry,
  findings: readonly Omit<CoverageFinding, "value">[],
  now: Date,
): Map<string, number> {
  const items = new Map<string, number>();
  for (const f of findings) {
    if (!findingIsFresh(reg, f, now)) continue;
    items.set(f.question, f.param === null ? Infinity : (items.get(f.question) ?? 0) + 1);
  }
  return items;
}

/** Where the required questions of a plan stand, each with the depth that was asked for. */
export interface RequirementGaps {
  answered: number;
  /** Still open, and up to the agent: it looks into them, asks for the data or runs the judgment. */
  missing: Requirement;
  /** The server got no answer to these, so the agent has nothing left to do about them. */
  failed: Requirement;
  /** Answered, but too long ago. */
  expired: Requirement;
}

/**
 * Sorts the required questions by whether they have an answer that counts, and the open ones by who
 * could still give it. An answer always wins: a source that failed first and an agent that found out
 * later leave the question answered.
 */
export function requirementGaps(
  required: ReadonlyMap<string, Level>,
  coverage: Pick<SiteResearchCoverage, "level" | "staleLevel">,
  failedOnServer: (question: string) => boolean,
): RequirementGaps {
  const out: RequirementGaps = { answered: 0, missing: new Map(), failed: new Map(), expired: new Map() };
  for (const [id, level] of required) {
    if (coverage.level(id) >= level) out.answered += 1;
    else if (coverage.staleLevel(id) >= level) out.expired.set(id, level);
    else (failedOnServer(id) ? out.failed : out.missing).set(id, level);
  }
  return out;
}

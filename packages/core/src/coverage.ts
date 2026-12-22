// Site research coverage calculation over valid findings.
import { isFresh, notFoundTtlDays, ttlDays } from "./freshness.js";
import { type Level, LEVEL_RANK, type LevelName, type Registry } from "./registry.js";

export interface CoverageFinding {
  question: string;
  param: string | null;
  level: LevelName;
  status: string;
  asOf: string;
}

export interface SiteResearchCoverage {
  level(question: string): Level | 0;
  staleLevel(question: string): Level | 0;
}

export function findingIsFresh(reg: Registry, finding: CoverageFinding, now: Date): boolean {
  if (!reg.questions.has(finding.question)) return false;
  const days = ttlDays(reg, finding.question);
  return isFresh(finding.asOf, finding.status === "not_found" ? notFoundTtlDays(days) : days, now);
}

const EVERY_PARAM = "*";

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
  return {
    level: (question) => reach(fresh, question),
    staleLevel: (question) => reach(stale, question),
  };
}

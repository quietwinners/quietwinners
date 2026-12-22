// A saved teardown as a report page. Whoever stores teardowns hands them over in this shape, so the
// page reads the same wherever the teardown was saved.

import {
  type TeardownChapter,
  type TeardownEvidence,
  type TeardownFigure,
  type TeardownReport,
  type TeardownTimelineEvent,
  teardownReport,
} from "./fromTeardown.js";
import type { Lang } from "./lib/langs.js";
import {
  type TeardownCoverage,
  teardownCoverage,
  teardownFacts,
  teardownScorecard,
} from "./teardownAnswers.js";
import type { ReportDocument } from "./types.js";
import type { ReportPageKey } from "./vocab.js";

export interface SavedTeardown {
  id: string;
  site: string;
  /** Language tag of the text, as the agent gave it. */
  language: string;
  created_at: string;
  coverage: TeardownCoverage;
  one_pager: Readonly<Record<string, string>>;
  /** Findings on the key facts, by question id. */
  key_facts: Readonly<Record<string, unknown>>;
  /** Findings on the scores, or null for a teardown without a scorecard. */
  scorecard: unknown;
  chapters: readonly TeardownChapter[];
  figures: readonly TeardownFigure[];
  timeline?: readonly TeardownTimelineEvent[];
  data_blocks: Readonly<Record<string, unknown>>;
  evidence: readonly TeardownEvidence[];
}

/**
 * The report of a saved teardown. `language` is the supported language closest to the one it is
 * written in; the whole page is worded in it. `patternName` gives the readers' name of a growth
 * pattern, for teardowns that do not word their own.
 */
export function savedTeardownReport(
  teardown: SavedTeardown,
  language: Lang,
  patternName: (pattern: string) => string | null = () => null,
): TeardownReport {
  const { site, created_at: savedAt } = teardown;
  return teardownReport({
    site,
    language,
    run_date: savedAt.slice(0, 10),
    one_pager: teardown.one_pager,
    facts: teardownFacts(teardown.key_facts, patternName),
    scorecard: teardownScorecard(teardown.scorecard),
    chapters: teardown.chapters,
    figures: teardown.figures,
    timeline: teardown.timeline,
    data_blocks: teardown.data_blocks,
    evidence: teardown.evidence,
    ...teardownCoverage(teardown.coverage, savedAt, language),
  });
}

/** The page an address asks for with `?page=`; the overview without one or when there is no such page. */
export function reportPageOf(
  query: URLSearchParams,
  { parts }: Pick<ReportDocument, "parts">,
): ReportPageKey {
  const key = query.get("page")?.trim();
  return key === "appendix" || parts.some(({ id }) => id === key)
    ? (key as ReportPageKey)
    : "cover";
}

/** Address of a page of the report at `pathname`. Other parameters of the current address stay. */
export function reportPageHref(
  pathname: string,
  query: URLSearchParams,
  page: ReportPageKey,
  hash?: string,
): string {
  const next = new URLSearchParams(query);
  if (page === "cover") next.delete("page");
  else next.set("page", page);
  const search = next.toString();
  return `${pathname}${search ? `?${search}` : ""}${hash ? `#${hash}` : ""}`;
}

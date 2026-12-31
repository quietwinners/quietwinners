import type { PlaybookContent } from "./types.js";
import { normalizePlaybookSourceUrl } from "./vocab.js";

/** How much a playbook holds, counted. */
export interface PlaybookBodyCounts {
  steps: number;
  cautions: number;
  examples: number;
  cases: number;
}

/** A private copy set beside the official playbook it builds on. */
export interface OfficialComparison {
  official: PlaybookBodyCounts;
  copy: PlaybookBodyCounts;
  /** Pages the copy cites and the official playbook does not. */
  new_sources: number;
}

/** Sections that count as an addition when only the copy has them. */
const OPTIONAL_SECTIONS = ["comparison_table", "flow", "objections", "claim_verdict", "why_it_works"] as const;

const countsOf = (content: PlaybookContent): PlaybookBodyCounts => {
  const steps = content.how_to?.steps ?? [];
  return {
    steps: steps.length,
    cautions: steps.filter((step) => step.caution?.trim()).length,
    examples: steps.reduce((sum, step) => sum + (step.examples?.length ?? 0), 0),
    cases: content.proof?.length ?? 0,
  };
};

const sourceKeys = (content: PlaybookContent): Set<string> =>
  new Set(
    (content.sources ?? []).flatMap((source) => {
      const place = source.url ?? source.locator;
      return place ? [(normalizePlaybookSourceUrl(place) ?? place.trim().toLowerCase()).replace(/^https?:/, "")] : [];
    }),
  );

const hasSection = (content: PlaybookContent, key: (typeof OPTIONAL_SECTIONS)[number]): boolean => {
  const value = content[key] as unknown;
  return Array.isArray(value) ? value.length > 0 : Boolean(value);
};

/**
 * Counts what a private copy and its official playbook hold. It compares numbers and addresses only, so a
 * translated copy counts the same as the original; whether a rewording matters is for the reader to judge.
 */
export function compareWithOfficial(official: PlaybookContent, copy: PlaybookContent): OfficialComparison {
  const known = sourceKeys(official);
  return {
    official: countsOf(official),
    copy: countsOf(copy),
    new_sources: [...sourceKeys(copy)].filter((key) => !known.has(key)).length,
  };
}

/** Notice codes a comparison calls for. They remind and never refuse a save. */
export function officialComparisonNotices(
  official: PlaybookContent,
  copy: PlaybookContent,
  options: { hasOwnRuns?: boolean } = {},
): ("COPY_THINNER_THAN_OFFICIAL" | "COPY_ADDS_NOTHING")[] {
  const compared = compareWithOfficial(official, copy);
  const codes: ("COPY_THINNER_THAN_OFFICIAL" | "COPY_ADDS_NOTHING")[] = [];
  if (compared.copy.steps < compared.official.steps || compared.copy.cautions < compared.official.cautions)
    codes.push("COPY_THINNER_THAN_OFFICIAL");
  const adds =
    options.hasOwnRuns === true ||
    compared.new_sources > 0 ||
    (["steps", "cautions", "examples", "cases"] as const).some((key) => compared.copy[key] > compared.official[key]) ||
    OPTIONAL_SECTIONS.some((key) => hasSection(copy, key) && !hasSection(official, key));
  if (!adds) codes.push("COPY_ADDS_NOTHING");
  return codes;
}

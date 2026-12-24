// What a complete draft owes the research behind it: no research item left open without the writer knowing,
// no headline that rests on the site's own word alone, and nothing decided before its inputs changed.
import {
  openLeads,
  outdatedJudgments,
  type PlanNotes,
  planRefs,
  type ResearchFinding,
} from "./cards.js";
import type { RequirementGaps } from "./coverage.js";
import { citedEvidence, type Draft, type DraftProblem } from "./draft.js";
import type { Registry, Requirement } from "./registry.js";
import type { ClaimType } from "./rules.js";

const SHOWN_REFS = 20;

const listed = (refs: readonly string[]) =>
  refs.length > SHOWN_REFS
    ? `${refs.slice(0, SHOWN_REFS).join(", ")} and ${refs.length - SHOWN_REFS} more`
    : refs.join(", ");

/**
 * The required research items that are still open or answered too long ago, named once before the report
 * is saved, which is when they can still be filled. None of them holds the save up: the report lists
 * what stays open. What the server failed to get, or to refresh, does not belong here: the agent cannot
 * change it. It names them without saying out of how many, as agents pass such numbers on to the user.
 */
export function openQuestionsReminder(
  reg: Registry,
  { missing, expired: old }: Pick<RequirementGaps, "missing" | "expired">,
  failedOnServer: (question: string) => boolean,
): DraftProblem[] {
  const expired: Requirement = new Map([...old].filter(([id]) => !failedOnServer(id)));
  if (!missing.size && !expired.size) return [];
  const refs = (gaps: Requirement) => listed(planRefs(reg, gaps, gaps.keys()));
  const parts = [
    ...(missing.size ? [`still open: ${refs(missing)}`] : []),
    ...(expired.size ? [`answered too long ago: ${refs(expired)}`] : []),
  ];
  return [
    {
      code: "QUESTIONS_UNANSWERED",
      path: "plan_id",
      problem: `Research items without a current answer: ${parts.join("; ")}. Now is the time to fill the ones that can be filled: have them answered, as uncertain or not_found when a search turned up nothing, and check again. Leave the rest and save as it is: the report lists them as not covered. This is only a reminder.`,
    },
  ];
}

/**
 * One-page texts readers take as fact. What a site is and charges is its own to say, and revenue may rest
 * on its word, as long as the text says so.
 */
const CLAIM_FIELDS = ["how_it_grew", "build_your_own"] as const;

/**
 * Warns when everything a headline or a one-page field cites is the site's or a founder's own claim.
 * `numbersOf` gives a finding's evidence ids; those of its sub-items count as well.
 */
export function selfReportedWarnings<F extends Pick<ResearchFinding, "claimType" | "subItems">>(
  draft: Pick<Draft, "one_pager">,
  findings: readonly F[],
  numbersOf: (finding: F) => readonly string[],
): DraftProblem[] {
  if (!draft.one_pager) return [];
  const basis = new Map<string, Set<ClaimType | null>>();
  for (const f of findings) {
    for (const no of [...numbersOf(f), ...(f.subItems ?? []).flatMap((s) => s.evidence ?? [])]) {
      basis.set(no, (basis.get(no) ?? new Set()).add(f.claimType));
    }
  }
  const onlySelf = (cited: readonly string[]) =>
    cited.length > 0 &&
    cited.every((no) => {
      const types = basis.get(no);
      return !!types && types.size === 1 && types.has("self_reported");
    });
  const cites = CLAIM_FIELDS.map((field) => [field, citedEvidence(draft.one_pager![field])] as const);
  const out: DraftProblem[] = cites
    .filter(([, cited]) => onlySelf(cited))
    .map(([field]) => ({
      code: "SELF_REPORTED_ONLY",
      path: `one_pager.${field}`,
      problem: "every source here is the site's or a founder's own claim; say who claims it, or cite something independent",
    }));
  if (onlySelf(cites.flatMap(([, cited]) => cited))) {
    out.unshift({
      code: "SELF_REPORTED_ONLY",
      path: "one_pager.headline",
      problem: "nothing independent backs this page, so the headline must not state it as fact",
    });
  }
  return out;
}

/** Loose ends of the research to settle before saving; none of them blocks it. */
export function looseEndWarnings(
  reg: Registry,
  input: { findings: readonly ResearchFinding[]; notes: PlanNotes; now: Date },
): DraftProblem[] {
  const out: DraftProblem[] = [];
  const outdated = outdatedJudgments(reg, input.findings, input.now);
  if (outdated.length) {
    out.push({
      code: "JUDGMENT_OUTDATED",
      path: "plan_id",
      problem: `made before their inputs changed: ${outdated
        .map((j) => `${j.question}${j.param ? ` (${j.param})` : ""} after ${j.changed.join(", ")}`)
        .join("; ")}; judge them again`,
    });
  }
  const leads = openLeads(input.notes);
  if (leads.length) {
    out.push({
      code: "LEADS_NOT_USED",
      path: "plan_id",
      problem: `nobody decided on ${leads.map((l) => `${l.lead_id} (${l.seen})`).join("; ")}; saving counts them as not used`,
    });
  }
  return out;
}

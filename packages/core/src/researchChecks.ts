// What a complete draft owes the research behind it: every question answered one way or another, no
// headline that rests on the site's own word alone, and nothing decided before its inputs changed.
import {
  candidateDirections,
  isAgentQuestion,
  openLeads,
  outdatedJudgments,
  type PlanNotes,
  planRefs,
  type ResearchFinding,
} from "./cards.js";
import { citedEvidence, type Draft, type DraftProblem } from "./draft.js";
import { LEVEL_RANK, type LevelName, type Registry } from "./registry.js";
import type { ClaimType } from "./rules.js";

const SHOWN_REFS = 20;

const listed = (refs: readonly string[]) =>
  refs.length > SHOWN_REFS
    ? `${refs.slice(0, SHOWN_REFS).join(", ")} and ${refs.length - SHOWN_REFS} more`
    : refs.join(", ");

/**
 * Questions an agent can answer that nobody recorded anything for. An answer that says uncertain or
 * not found counts: what must not happen is a report that skips a question without saying so.
 */
export function unansweredProblems(
  reg: Registry,
  required: Readonly<Record<string, LevelName>>,
  findings: readonly Pick<ResearchFinding, "question" | "value">[],
): DraftProblem[] {
  const answered = new Set(findings.map((f) => f.question));
  // Questions asked once per candidate direction have nothing to ask about when there is none
  const noDirections = answered.has("directions.candidates") && candidateDirections(findings).size === 0;
  const levels = new Map(
    Object.entries(required)
      .filter(([id]) => isAgentQuestion(reg, id) && !answered.has(id))
      .filter(([id]) => !(noDirections && reg.questions.get(id)?.param === "direction"))
      .map(([id, name]) => [id, LEVEL_RANK[name]] as const),
  );
  if (!levels.size) return [];
  const refs = planRefs(reg, levels, levels.keys());
  return [
    {
      code: "QUESTIONS_UNANSWERED",
      path: "plan_id",
      problem: `no answer is recorded for ${listed(refs)}; answer each one first, as uncertain or not_found when nothing turned up`,
    },
  ];
}

/** One-page fields readers take as fact. Revenue may rest on the site's own word, as long as it says so. */
const CLAIM_FIELDS = ["why_it_grew", "channels", "time_to_build", "main_risk"] as const;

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

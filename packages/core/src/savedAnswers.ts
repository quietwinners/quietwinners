// The answers a saved teardown keeps for its cover: key facts and scores, as they stood when it was
// saved. Whoever saves a teardown builds them here, so the cover reads the same from either side.

import { type CoverageFinding, findingIsFresh } from "./coverage.js";
import { citedEvidence, type CoverLines, type ScoreBasis } from "./draft.js";
import type { ResolvedFigure } from "./figureValues.js";
import type { Registry } from "./registry.js";
import type { ClaimType } from "./rules.js";

/** Questions whose answers the cover shows. */
export const KEY_FACT_QUESTIONS: readonly string[] = [
  "traffic.visits",
  "revenue.fact",
  "revenue.estimate",
  "revenue_claims.lines",
  "engine.primary",
  "traction.time",
  "origin.launch",
  "team_data.headcount",
  "team.shape",
  "team.funding",
  "top_dependency.fact",
  "build_time.estimate",
];

/** The line of a draft that words the answer to a question for the cover. */
export const COVER_LINE_OF: Readonly<Partial<Record<string, keyof CoverLines>>> = {
  "engine.primary": "growth_engine",
  "top_dependency.fact": "top_dependency",
  "team.shape": "team_size",
  "team.funding": "funding",
};

/** One finding on a key fact or a score. */
export interface SavedAnswer {
  finding_id: string;
  param: string | null;
  value: unknown;
  status: string;
  claim_type: ClaimType | null;
  as_of: string;
  /** Whose finding it is. */
  by: "you" | "official";
  /** Evidence IDs behind it. */
  evidence: string[];
  /** The answer in a few words for readers, from the draft. */
  line?: string;
  /** What the answer rests on, for readers, from the draft. */
  basis?: string;
}

export type SavedScore = SavedAnswer & { question: string };

/** What saved answers read of a finding. */
export interface AnswerFinding extends CoverageFinding {
  layer: "official" | "private";
  findingId: string;
  value: unknown;
  claimType: ClaimType | null;
}

export interface AnswerContext<F extends AnswerFinding> {
  reg: Registry;
  /** Every valid finding on the site. Only fresh ones are saved. */
  findings: readonly F[];
  now: Date;
  /** Evidence IDs behind a finding. */
  numbersOf: (finding: F) => readonly string[];
}

function savedAnswer<F extends AnswerFinding>(
  ctx: AnswerContext<F>,
  finding: F,
): SavedAnswer {
  return {
    finding_id: finding.findingId,
    param: finding.param,
    value: finding.value ?? null,
    status: finding.status,
    claim_type: finding.claimType,
    as_of: finding.asOf,
    by: finding.layer === "official" ? "official" : "you",
    evidence: [...ctx.numbersOf(finding)],
  };
}

/** Key facts by question ID. Questions without a fresh finding are left out. */
export function savedKeyFacts<F extends AnswerFinding>(
  ctx: AnswerContext<F>,
  lines: CoverLines = {},
): Record<string, SavedAnswer[]> {
  const facts: Record<string, SavedAnswer[]> = {};
  for (const question of KEY_FACT_QUESTIONS) {
    const key = COVER_LINE_OF[question];
    const line = key && lines[key]?.trim();
    const answers = ctx.findings.flatMap((finding) =>
      finding.question === question && findingIsFresh(ctx.reg, finding, ctx.now)
        ? [{ ...savedAnswer(ctx, finding), ...(line ? { line } : {}) }]
        : [],
    );
    if (answers.length) facts[question] = answers;
  }
  return facts;
}

/** Scores with the basis the draft gave them. The evidence a basis cites counts as the score's own. */
export function savedScorecard<F extends AnswerFinding>(
  ctx: AnswerContext<F>,
  basisOf: ScoreBasis = {},
): SavedScore[] {
  return ctx.findings.flatMap((finding) => {
    const { question } = finding;
    if (!question.startsWith("scores.") || !findingIsFresh(ctx.reg, finding, ctx.now)) return [];
    const answer = savedAnswer(ctx, finding);
    const basis = basisOf[question.slice("scores.".length) as keyof ScoreBasis]?.trim();
    return [
      basis
        ? {
            question,
            ...answer,
            basis,
            evidence: [...new Set([...citedEvidence(basis), ...answer.evidence])],
          }
        : { question, ...answer },
    ];
  });
}

/** Evidence IDs a teardown shows apart from its prose: behind its figures and the answers on its cover. */
export function shownEvidence(
  figures: readonly Pick<ResolvedFigure, "resolved">[],
  keyFacts: Readonly<Record<string, readonly SavedAnswer[]>>,
  scorecard: readonly SavedScore[] | null,
): string[] {
  const values = figures.flatMap(({ resolved: { cells, refs } }) => [...cells.flat(), ...refs]);
  const answers = [...Object.values(keyFacts).flat(), ...(scorecard ?? [])];
  return [
    ...new Set([
      // A value without evidence names its own reference as the source
      ...values.flatMap((value) => (value && /^e[1-9]/.test(value.source) ? [value.source] : [])),
      ...figures.flatMap(({ resolved: { row_refs } }) => (row_refs ?? []).flat()),
      ...answers.flatMap((answer) => answer.evidence),
    ]),
  ];
}

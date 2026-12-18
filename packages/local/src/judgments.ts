// Judgment runner for the self-hosted server: records revenue and growth-engine judgments as unjudged.
import type {
  JudgmentFindingOut,
  JudgmentRunnerPort,
  JudgmentRunRequest,
  JudgmentRunResult,
} from "@quietwinners/core";

const JUDGMENT_QUESTIONS: Record<"revenue" | "engine", readonly string[]> = {
  revenue: ["revenue.estimate", "revenue.fact"],
  engine: ["engine.primary", "engine.site_type"],
};

// What a report shows for each unjudged question, written for its reader.
const UNJUDGED_STATEMENTS: Record<"revenue" | "engine", string> = {
  revenue: "Not judged: revenue was not estimated for this site.",
  engine: "Not judged: the growth engine and site type were not assessed.",
};

export const LOCAL_UNJUDGED_REASON =
  "A self-hosted server does not run revenue and growth-engine judgments; they are recorded as not judged.";

export class LocalJudgmentRunner implements JudgmentRunnerPort {
  /** It never judges, so a plan's missing prerequisite findings do not block it. */
  readonly unjudgedOnly = true;

  async runJudgment(request: JudgmentRunRequest): Promise<JudgmentRunResult> {
    const questions = JUDGMENT_QUESTIONS[request.judgment] ?? [];
    const findings: JudgmentFindingOut[] = questions.map((question) => ({
      question,
      param: null,
      level: request.level,
      status: "uncertain",
      claimType: null,
      value: null,
      statement: UNJUDGED_STATEMENTS[request.judgment] ?? LOCAL_UNJUDGED_REASON,
      evidenceNos: [],
      extra: { unjudged: true, mode: "local" },
    }));

    return {
      status: "unjudged",
      reason: LOCAL_UNJUDGED_REASON,
      findings,
    };
  }
}

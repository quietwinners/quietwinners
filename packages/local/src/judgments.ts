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

export const LOCAL_UNJUDGED_REASON =
  "Revenue and growth-engine judgments are not available on a self-hosted server; recorded as unjudged.";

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
      statement: LOCAL_UNJUDGED_REASON,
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

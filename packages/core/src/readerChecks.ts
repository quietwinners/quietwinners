// Checks on what a draft says to its readers beyond prose and figures: lines for the cover, reasons for
// scores, and a starter prompt they can copy. Every server runs these, so a draft gets one answer.

import { findingIsFresh } from "./coverage.js";
import { citedEvidence, type Draft, type DraftProblem, figurePointers } from "./draft.js";
import { codeBlocks } from "./markdown.js";
import { type AnswerContext, type AnswerFinding, COVER_LINE_OF } from "./savedAnswers.js";

/** Mistakes that would show on the page. `known` are the evidence IDs of the site. */
export function readerProblems(draft: Draft, known: ReadonlySet<string>): DraftProblem[] {
  const problems: DraftProblem[] = [];
  const at = (code: string, path: string, problem: string) => problems.push({ code, path, problem });
  for (const [key, line] of Object.entries(draft.cover_lines ?? {}) as [string, string][]) {
    if (citedEvidence(line).length || figurePointers(line).length)
      at(
        "COVER_LINE_MARKS",
        `cover_lines.${key}`,
        "a cover line carries no evidence IDs or figures; the cover shows the sources of the finding behind it",
      );
  }
  for (const [key, basis] of Object.entries(draft.score_basis ?? {}) as [string, string][]) {
    const path = `score_basis.${key}`;
    for (const no of citedEvidence(basis))
      if (!known.has(no))
        at("UNKNOWN_EVIDENCE", path, `${no} is not one of your evidence IDs for this site`);
    if (figurePointers(basis).length)
      at("FIGURE_IN_SCORE_BASIS", path, "figures cannot be placed in the basis of a score");
  }
  draft.chapters?.forEach(({ sections }, i) =>
    sections.forEach(({ body }, j) => {
      const path = `chapters[${i}].sections[${j}].body`;
      const blocks = codeBlocks(body);
      if (blocks.some(({ closed }) => !closed))
        at(
          "CODE_BLOCK_OPEN",
          path,
          "a fenced code block is never closed, so everything after it would turn into code",
        );
      if (blocks.some(({ text }) => citedEvidence(text).length || figurePointers(text).length))
        at(
          "CODE_BLOCK_MARKS",
          path,
          "readers copy a code block as it stands, so it carries no evidence IDs or figures; cite its facts in the prose around it",
        );
    }),
  );
  return problems;
}

/** What readers would miss. These are warnings: they never stop a save. */
export function readerWarnings<F extends AnswerFinding>(
  draft: Draft,
  { reg, findings, now }: Pick<AnswerContext<F>, "reg" | "findings" | "now">,
): DraftProblem[] {
  const warnings: DraftProblem[] = [];
  const answered = new Set(
    findings.flatMap((finding) =>
      (finding.value ?? null) !== null && findingIsFresh(reg, finding, now) ? [finding.question] : [],
    ),
  );
  if (draft.one_pager)
    for (const [question, key] of Object.entries(COVER_LINE_OF))
      if (key && answered.has(question) && !draft.cover_lines?.[key]?.trim())
        warnings.push({
          code: "COVER_LINE_MISSING",
          path: `cover_lines.${key}`,
          problem: `${question} has an answer but no line for readers, so the report leaves it out or shows it only in general terms`,
        });
  if (draft.include_scorecard && !findings.some(({ question }) => question.startsWith("scores.")))
    warnings.push({
      code: "NO_SCORES",
      path: "include_scorecard",
      problem: "no scores are recorded for this site, so the scorecard would be empty",
    });
  if (draft.include_scorecard)
    for (const key of ["demand", "growth", "entry", "playbook", "build"] as const)
      if (answered.has(`scores.${key}`) && !draft.score_basis?.[key]?.trim())
        warnings.push({
          code: "SCORE_BASIS_MISSING",
          path: `score_basis.${key}`,
          problem: `scores.${key} has a score but no reason, so readers see it without knowing why`,
        });
  draft.chapters?.forEach(({ key, sections }, i) => {
    if (key === "build" && !sections.some(({ body }) => codeBlocks(body).length))
      warnings.push({
        code: "STARTER_PROMPT_NOT_FENCED",
        path: `chapters[${i}]`,
        problem:
          "no section holds the starter prompt in a fenced code block, so readers cannot copy it with one click",
      });
  });
  return warnings;
}

// Checks on what a draft says to its readers beyond prose and figures: lines for the cover, reasons for
// scores, and a starter prompt they can copy. Every server runs these, so a draft gets one answer.

import { findingIsFresh } from "./coverage.js";
import { citedEvidence, type Draft, type DraftProblem, figurePointers } from "./draft.js";
import { codeBlocks } from "./markdown.js";
import { type AnswerContext, type AnswerFinding, COVER_LINE_OF } from "./savedAnswers.js";

const TIMELINE_QUESTIONS = [
  "origin.launch",
  "origin.pivots",
  "timeline_data.registered",
  "timeline_data.first_seen",
] as const;

const SCORE_DIMENSIONS = ["demand", "growth", "entry", "playbook", "build"] as const;

type Answers<F extends AnswerFinding> = Pick<AnswerContext<F>, "reg" | "findings" | "now">;

/** Questions with an answer that is still fresh. */
const answeredQuestions = <F extends AnswerFinding>({ reg, findings, now }: Answers<F>) =>
  new Set(
    findings.flatMap((finding) =>
      (finding.value ?? null) !== null && findingIsFresh(reg, finding, now) ? [finding.question] : [],
    ),
  );

const FULL_DATE_RE = /^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$/;

function isValidCalendarDate(date: string): boolean {
  if (!FULL_DATE_RE.test(date)) return true;
  const parsed = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
}

/** Mistakes and gaps that would show on the page. `known` are the evidence IDs of the site. */
export function readerProblems<F extends AnswerFinding>(
  draft: Draft,
  known: ReadonlySet<string>,
  answers: Answers<F>,
): DraftProblem[] {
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
  // A check of figures alone comes before the words
  if (draft.include_scorecard && (draft.one_pager || draft.chapters)) {
    const answered = answeredQuestions(answers);
    for (const key of SCORE_DIMENSIONS)
      if (answered.has(`scores.${key}`) && !draft.score_basis?.[key]?.trim())
        at(
          "SCORE_BASIS_MISSING",
          `score_basis.${key}`,
          `readers would see the ${key} score without knowing why; say in one or two sentences what it rests on, with evidence IDs`,
        );
  }
  draft.timeline?.forEach((item, i) => {
    const path = `timeline[${i}]`;
    const date = item.date?.trim() ?? "";
    const note = item.timing_note?.trim() ?? "";
    if (!date && !note) {
      at(
        "TIMELINE_DATE_REQUIRED",
        path,
        "a timeline event needs date (YYYY, YYYY-MM, or YYYY-MM-DD) or timing_note",
      );
    } else if (date && !isValidCalendarDate(date)) {
      at("INVALID_TIMELINE_DATE", `${path}.date`, `${date} is not a valid calendar date`);
    }
    if (note && (citedEvidence(note).length || figurePointers(note).length)) {
      at("TIMELINE_NOTE_MARKS", `${path}.timing_note`, "timing_note carries no evidence IDs or figures");
    }
    if (figurePointers(item.event).length) {
      at("FIGURE_IN_TIMELINE", `${path}.event`, "figures cannot be placed in a timeline event");
    }
    for (const no of citedEvidence(item.event)) {
      if (!known.has(no))
        at("UNKNOWN_EVIDENCE", `${path}.event`, `${no} is not one of your evidence IDs for this site`);
    }
    for (const ref of item.refs ?? []) {
      if (!known.has(ref))
        at("UNKNOWN_EVIDENCE", `${path}.refs`, `${ref} is not one of your evidence IDs for this site`);
    }
  });
  draft.chapters?.forEach(({ key, sections }, i) => {
    if (key === "build" && !sections.some(({ body }) => codeBlocks(body).some(({ closed }) => closed)))
      at(
        "STARTER_PROMPT_NOT_FENCED",
        `chapters[${i}]`,
        "readers copy the starter prompt with one click: put all of it in one fenced code block (``` on a line of its own before and after), without evidence IDs or figures inside",
      );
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
    });
  });
  return problems;
}

/** What readers would miss. These are warnings: they never stop a save. */
export function readerWarnings<F extends AnswerFinding>(
  draft: Draft,
  answers: Answers<F>,
): DraftProblem[] {
  const warnings: DraftProblem[] = [];
  const answered = answeredQuestions(answers);
  if (draft.one_pager)
    for (const [question, key] of Object.entries(COVER_LINE_OF))
      if (key && answered.has(question) && !draft.cover_lines?.[key]?.trim())
        warnings.push({
          code: "COVER_LINE_MISSING",
          path: `cover_lines.${key}`,
          problem: `${question} has an answer but no line for readers, so the report leaves it out or shows it only in general terms`,
        });
  if (
    draft.include_scorecard &&
    !answers.findings.some(({ question }) => question.startsWith("scores."))
  )
    warnings.push({
      code: "NO_SCORES",
      path: "include_scorecard",
      problem: "no scores are recorded for this site, so the scorecard would be empty",
    });
  if (
    draft.chapters?.some(({ key }) => key === "overview") &&
    !(draft.timeline?.length) &&
    TIMELINE_QUESTIONS.some((q) => answered.has(q))
  ) {
    warnings.push({
      code: "TIMELINE_MISSING",
      path: "timeline",
      problem:
        "origin or timeline findings are recorded, so add key milestones in timeline to show the Key moments timeline at the top of the overview chapter",
    });
  }
  return warnings;
}

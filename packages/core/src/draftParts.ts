// Parts that never made it into a draft: said first in every check until they are sent again, so that
// a report is not saved without a table or a section that nobody knows is missing.
import type { Draft, DraftProblem } from "./draft.js";
import { type McpFieldProblem, summarizeFieldProblems } from "./schema.js";
import { summarizeCallProblems } from "./takeWhatFits.js";

export const PART_LEFT_OUT = "PART_LEFT_OUT";

/** Reminders for the parts of a call that could not be used, one for each mistake. */
export function leftOutReminders(leftOut: readonly McpFieldProblem[]): DraftProblem[] {
  return summarizeCallProblems(leftOut).map(({ path, problem }) => ({
    code: PART_LEFT_OUT,
    path,
    problem: `left out, send it again: ${problem}`,
  }));
}

/** Reminders for texts and lists that run past their limits and were taken as they are. */
export function overLimitReminders(overLimit: readonly McpFieldProblem[]): DraftProblem[] {
  return summarizeFieldProblems(overLimit).map(({ path, problem }) => ({
    code: "SOFT_LIMIT_EXCEEDED",
    path,
    problem: `${problem}; it was taken as it is`,
  }));
}

/**
 * The reminders of an earlier check that still hold after this call: a part counts as sent again when
 * the call has its chapter, figure or field in it, whole or not, and as settled when its figure is
 * removed. A correction that did not fit is told once.
 */
export function stillLeftOut(before: readonly DraftProblem[], call: Readonly<Record<string, unknown>>): DraftProblem[] {
  const names = (list: string, key: string) =>
    ((call[list] as Array<Record<string, unknown>> | undefined) ?? []).map((item) => item[key]);
  const sentAgain = new Set([
    ...names("chapters", "key").map((key) => `chapters[${key}]`),
    ...names("figures", "id").map((id) => `figures[${id}]`),
    ...((call.remove_figures as string[] | undefined) ?? []).map((id) => `figures[${id}]`),
    ...(call.intake ? (call.intake as { leftOut: McpFieldProblem[] }).leftOut.map(({ path }) => partOf(path)) : []),
    ...["cover_lines", "score_basis"].flatMap((field) => Object.keys((call[field] as object | undefined) ?? {}).map((key) => `${field}.${key}`)),
  ]);
  return before.filter(({ code, path }) => {
    if (code !== PART_LEFT_OUT || /^(edits|remove_figures)\b/.test(path)) return false;
    const field = path.split(/[.[]/)[0]!;
    const part = partOf(path);
    return !sentAgain.has(part) && !(part === field && call[field] !== undefined);
  });
}

/** The figures earlier checks say never arrived. */
export function missingFigures(before: readonly DraftProblem[]): Set<string> {
  return new Set(before.flatMap(({ code, path }) => (code === PART_LEFT_OUT ? (/^figures\[([a-z][a-z0-9-]*)\]/.exec(path)?.[1] ?? []) : [])));
}

/** The part of a draft a path is in: one chapter, one figure, one cover line, or a field as a whole. */
function partOf(path: string): string {
  return /^(?:(?:chapters|figures)\[[^\]]*[a-z][^\]]*\]|(?:cover_lines|score_basis)\.[a-z_]+)/.exec(path)?.[0] ?? path.split(/[.[]/)[0]!;
}

/** Figures by the chapter they belong to, for the chapters that are not in the draft. */
export function waitingFigures(draft: Draft): Map<string, string[]> {
  const waiting = new Map<string, string[]>();
  if (!draft.chapters?.length) return waiting;
  const keys = new Set(draft.chapters.map((chapter) => chapter.key));
  for (const { id, chapter } of draft.figures ?? []) {
    if (!keys.has(chapter)) waiting.set(chapter, [...(waiting.get(chapter) ?? []), id]);
  }
  return waiting;
}

/** Says which chapters figures still wait for. Chapters are often sent one at a time, so this is no mistake. */
export function waitingReminder(draft: Draft): DraftProblem[] {
  const waiting = [...waitingFigures(draft)].map(([chapter, ids]) => `${chapter} (${ids.join(", ")})`);
  if (!waiting.length) return [];
  return [
    {
      code: "CHAPTER_NOT_SENT",
      path: "chapters",
      problem: `not in the draft yet, though figures belong to them: ${waiting.join("; ")}. Send those chapters. If one is not coming, move its figures to another chapter or remove them`,
    },
  ];
}

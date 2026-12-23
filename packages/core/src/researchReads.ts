// What a call that reads site research asks about, and which findings it gets, in the order they are
// worth reading.
import { POSTS_QUESTION } from "./posts.js";
import {
  closeRequirement,
  listedQuestions,
  mergeRequirements,
  type Registry,
  type Requirement,
  requirementOf,
  viewRequirement,
} from "./registry.js";
import type { McpFieldProblem } from "./schema.js";

/** What a call narrows its answer to; all three empty when it wants everything. */
export interface ReadFilter {
  views: readonly string[];
  units: readonly string[];
  questions: readonly string[];
}

const strings = (value: unknown): string[] => (Array.isArray(value) ? value.map(String) : []);

export const readFilter = (args: Readonly<Record<string, unknown>>): ReadFilter => ({
  views: strings(args.views),
  units: strings(args.units),
  questions: strings(args.questions),
});

/** An id nobody can answer to, with the questions of its unit to pick from. */
function unknownQuestion(reg: Registry, id: string, index: number): McpFieldProblem {
  const unit = id.split(".")[0]!;
  const ids = [...reg.questions.values()].filter((q) => q.unit === unit).map((q) => q.id);
  return {
    path: `questions[${index}]`,
    problem: `"${id}" is not a question id${ids.length ? `; \`${unit}\` has ${ids.join(", ")}` : `, and there is no unit \`${unit}\``}`,
  };
}

/**
 * The questions a call asks about, with those their answers build on, or null when it narrows nothing.
 * An id the registry does not have goes into `unknown` and takes nothing away from the others.
 */
export function askedQuestions(
  reg: Registry,
  { views, units, questions }: ReadFilter,
): { only: Set<string> | null; unknown: McpFieldProblem[] } {
  if (!views.length && !units.length && !questions.length) return { only: null, unknown: [] };
  const parts: Requirement[] = [
    new Map(questions.flatMap((id) => (reg.questions.has(id) ? [[id, reg.questions.get(id)!.max] as const] : []))),
    ...views.map((id) => closeRequirement(reg, viewRequirement(reg, id))),
    ...units.map((id) => requirementOf(reg, [`${id}.*@deep`])),
  ];
  return {
    only: new Set(mergeRequirements(...parts).keys()),
    unknown: questions.flatMap((id, i) => (reg.questions.has(id) ? [] : [unknownQuestion(reg, id, i)])),
  };
}

/** Tells apart the questions that were read from the ids that name none. */
export const unknownQuestionReminders = (unknown: readonly McpFieldProblem[]) =>
  unknown.map((problem) => ({ code: "UNKNOWN_QUESTION", ...problem }));

/**
 * The findings a call lists, in the order of the registry. A search for posts says how many it brought
 * and nothing more, and a big site has dozens of them. So they come after everything else, and a call
 * that never named them, only a view or a unit that builds on them, gets them in `searches` instead.
 */
export function findingsToRead<F extends { question: string; layer: string; param: string | null }>(
  reg: Registry,
  findings: readonly F[],
  asked: ReadFilter,
  mode: string | null,
): { list: F[]; searches: F[] } {
  const listed = listedQuestions(reg, asked.views, asked.units, mode, asked.questions);
  const sorted = findings
    .filter((f) => reg.questions.has(f.question) && (!listed || listed.has(f.question)))
    .sort(
      (a, b) =>
        reg.questions.get(a.question)!.order - reg.questions.get(b.question)!.order ||
        (a.layer === b.layer ? 0 : a.layer === "official" ? -1 : 1) ||
        (a.param ?? "").localeCompare(b.param ?? ""),
    );
  const searches = sorted.filter((f) => f.question === POSTS_QUESTION);
  const list = sorted.filter((f) => f.question !== POSTS_QUESTION);
  const named =
    !listed ||
    asked.questions.includes(POSTS_QUESTION) ||
    asked.units.includes(reg.questions.get(POSTS_QUESTION)!.unit);
  return named ? { list: [...list, ...searches], searches: [] } : { list, searches };
}

/** Says how many searches a list leaves out, and where to find what came of them. */
export const searchesReminders = (count: number) =>
  count
    ? [
        {
          code: "SEARCHES_NOT_LISTED",
          path: "findings",
          problem: `${count} post ${count === 1 ? "search" : "searches"} (\`${POSTS_QUESTION}\`) left out: each only says how many posts it found. Posts that answers cite are in \`detail\` \`evidence\`. To list the searches, send \`questions\` ["${POSTS_QUESTION}"]`,
        },
      ]
    : [];

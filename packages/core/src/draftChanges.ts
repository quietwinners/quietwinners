// Changes to a draft the server already holds: whole parts replaced by key or id, and single
// sentences by their exact words, so a correction never costs sending the report again.
import { type Draft, DRAFT_CONTENT_FIELDS, type DraftProblem } from "./draft.js";

export interface DraftEdit {
  /** Words of the draft, exactly as they are there. They must occur once. */
  find: string;
  replace: string;
}

/** Arguments that change a stored draft; they make no sense without one. */
export const DRAFT_CHANGE_FIELDS = ["edits", "remove_figures"] as const;

export type DraftChanges = Partial<Omit<Draft, "plan_id" | "idempotency_key">> & {
  edits?: DraftEdit[];
  remove_figures?: string[];
};

/** What a call to save_teardown_report asks for. */
export type SaveCall = "check" | "change" | "save";

const sent = (args: Readonly<Record<string, unknown>>, fields: readonly string[]) =>
  fields.filter((field) => args[field] !== undefined);

/**
 * A draft alone is checked, a draft_id alone is saved, and a draft_id with anything to change is
 * changed and checked. Saving therefore never happens by accident.
 */
export function saveCallOf(args: Readonly<Record<string, unknown>>): SaveCall {
  if (args.draft_id === undefined) return "check";
  return sent(args, [...DRAFT_CONTENT_FIELDS, ...DRAFT_CHANGE_FIELDS]).length ? "change" : "save";
}

/** What is wrong with a call that sends nothing to work on, or changes without the draft they are for. */
export function saveCallProblems(args: Record<string, unknown>): DraftProblem[] {
  if (args.draft_id !== undefined) return [];
  const changes = sent(args, DRAFT_CHANGE_FIELDS);
  if (changes.length) {
    return changes.map((path) => ({ path, problem: "needs the `draft_id` of the draft to change" }));
  }
  if (sent(args, DRAFT_CONTENT_FIELDS).length) return [];
  return [
    {
      path: "draft_id",
      problem: "send a draft to check it, a `draft_id` with changes to correct one, or a `draft_id` alone to save it",
    },
  ];
}

/** One piece of prose in a draft, readable and writable in place. */
interface TextSlot {
  text: string;
  set(text: string): void;
}

/** Every text a reader sees. Ids, references, dates and choices from a list are not text to edit. */
function textSlots(draft: Draft): TextSlot[] {
  const out: TextSlot[] = [];
  const add = <T extends object>(holder: T | undefined, keys: readonly string[]) => {
    if (!holder) return;
    const record = holder as Record<string, unknown>;
    for (const key of keys) {
      const text = record[key];
      if (typeof text === "string") {
        out.push({
          text,
          set: (next) => {
            record[key] = next;
          },
        });
      }
    }
  };
  add(draft.one_pager, Object.keys(draft.one_pager ?? {}));
  add(draft.cover_lines, Object.keys(draft.cover_lines ?? {}));
  add(draft.score_basis, Object.keys(draft.score_basis ?? {}));
  for (const event of draft.timeline ?? []) add(event, ["event", "timing_note"]);
  for (const chapter of draft.chapters ?? []) {
    add(chapter, ["title", "subtitle"]);
    for (const section of chapter.sections) add(section, ["heading", "body", "takeaway"]);
  }
  for (const figure of draft.figures ?? []) {
    add(figure, ["title", "takeaway"]);
    for (const list of [figure.columns, figure.not_in_first]) if (list) add(list, Object.keys(list));
    for (const row of figure.rows ?? []) {
      add(row, ["label"]);
      for (const cell of row.cells) add(cell, ["text"]);
    }
  }
  return out;
}

function occurrences(text: string, find: string): number {
  let n = 0;
  for (let at = text.indexOf(find); at >= 0; at = text.indexOf(find, at + find.length)) n += 1;
  return n;
}

/** Puts each changed item where the one with the same name was; new ones go to the end. */
function mergeBy<T>(base: readonly T[] | undefined, changed: readonly T[] | undefined, name: (item: T) => string): T[] | undefined {
  if (!changed) return base ? [...base] : undefined;
  const out = [...(base ?? [])];
  for (const item of changed) {
    const at = out.findIndex((old) => name(old) === name(item));
    if (at >= 0) out[at] = item;
    else out.push(item);
  }
  return out;
}

/**
 * The stored draft with the changes in it. Chapters are replaced by `key` and figures by `id`, cover
 * lines and score reasons one by one, the other parts whole; edits come last. A change that does not
 * fit is skipped and stands in `problems`; `changed` says whether any other one was made. Figures in
 * `missing` never arrived, and removing one says that it is not coming.
 */
export function applyDraftChanges(
  base: Draft,
  changes: DraftChanges,
  missing: ReadonlySet<string> = new Set(),
): { draft: Draft; changed: boolean; problems: DraftProblem[] } {
  const problems: DraftProblem[] = [];
  const draft = structuredClone(base);
  const corrections = (changes.edits?.length ?? 0) + (changes.remove_figures?.length ?? 0);
  for (const field of ["language", "one_pager", "timeline", "include_scorecard"] as const) {
    if (changes[field] !== undefined) Object.assign(draft, { [field]: structuredClone(changes[field]) });
  }
  if (changes.cover_lines) draft.cover_lines = { ...draft.cover_lines, ...changes.cover_lines };
  if (changes.score_basis) draft.score_basis = { ...draft.score_basis, ...changes.score_basis };
  const chapters = mergeBy(draft.chapters, structuredClone(changes.chapters), (c) => c.key);
  if (chapters) draft.chapters = chapters;
  const figures = mergeBy(draft.figures, structuredClone(changes.figures), (f) => f.id);
  if (figures) draft.figures = figures;
  (changes.remove_figures ?? []).forEach((id, i) => {
    const before = draft.figures?.length ?? 0;
    draft.figures = (draft.figures ?? []).filter((f) => f.id !== id);
    if (draft.figures.length === before && !missing.has(id)) {
      problems.push({ path: `remove_figures[${i}]`, problem: `the draft has no figure "${id}"` });
    }
  });
  (changes.edits ?? []).forEach((edit, i) => {
    const hits = textSlots(draft).map((slot) => ({ slot, n: occurrences(slot.text, edit.find) }));
    const total = hits.reduce((sum, hit) => sum + hit.n, 0);
    if (total === 1) {
      const { slot } = hits.find((hit) => hit.n === 1)!;
      const at = slot.text.indexOf(edit.find);
      slot.set(slot.text.slice(0, at) + edit.replace + slot.text.slice(at + edit.find.length));
      return;
    }
    problems.push({
      path: `edits[${i}].find`,
      problem: total
        ? `occurs ${total} times in the draft; add words around it until it occurs once`
        : "not in the draft, which already has the earlier changes of this call; copy the words exactly",
    });
  });
  const changed = problems.length < corrections || sent(changes, DRAFT_CONTENT_FIELDS).length > 0;
  return { draft, changed, problems };
}

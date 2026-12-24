// Mechanical draft checks, length limits, and citation parsing.
import { createHash } from "node:crypto";

import { buildPlanProblems, type DraftTime } from "./buildPlan.js";
import { lengthLimits, type LengthUnit } from "./lengthLimits.js";
import { asJsonText } from "./takeWhatFits.js";

export const DEFAULT_LANGUAGE = "en";

export type FigureKind =
  | "table"
  | "kpis"
  | "bars"
  | "line"
  | "share"
  | "change"
  | "calc"
  | "quotes"
  | "bull_bear"
  | "probe_log"
  | "build_plan"
  | "screenshot"
  | "media"
  | "data_block";

export interface DraftCell {
  ref?: string;
  text?: string;
  value?: number;
}

export interface DraftRow {
  label: string;
  cells: DraftCell[];
  /** What a row of words rests on, besides the sources its cells bring with them. */
  refs?: string[];
  verdict?: string;
  result?: string;
  step?: string;
  /** How long a step of a build plan takes. */
  time?: DraftTime;
}

export interface DraftFigure {
  id: string;
  chapter: string;
  kind: FigureKind;
  title: string;
  takeaway?: string;
  block?: string;
  columns?: string[];
  rows?: DraftRow[];
  relation?: string;
  ops?: string[];
  refs?: string[];
  /** Words to show of the texts it quotes, where that is not their beginning. */
  passages?: string[];
  result?: { label: string; unit: string };
  /** Features of the site that a build plan leaves for later. */
  not_in_first?: string[];
}

export interface DraftSection {
  heading: string;
  body: string;
  takeaway?: string;
}

export interface DraftChapter {
  key: string;
  title: string;
  subtitle?: string;
  sections: DraftSection[];
}

/** The texts of the one-pager under its headline, in reading order: what the site is, then the three paragraphs. */
export const ONE_PAGER_FIELDS = ["intro", "how_it_grew", "what_it_earns", "build_your_own"] as const;

export type OnePager = { headline: string } & Record<(typeof ONE_PAGER_FIELDS)[number], string>;

/** Cover facts that research answers in prose, as the few words the cover shows. */
export interface CoverLines {
  growth_engine?: string;
  top_dependency?: string;
  team_size?: string;
  funding?: string;
}

/** Why each dimension of the scorecard got its score, for readers. */
export interface ScoreBasis {
  demand?: string;
  growth?: string;
  entry?: string;
  playbook?: string;
  build?: string;
}

export type TimelineEventKind = "identity" | "product" | "deal" | "growth" | "public";

/** One key milestone on the report's vertical timeline. */
export interface DraftTimelineEvent {
  date?: string;
  timing_note?: string;
  kind: TimelineEventKind;
  event: string;
  refs?: string[];
}

export interface Draft {
  plan_id: string;
  idempotency_key: string;
  language?: string;
  one_pager?: OnePager;
  chapters?: DraftChapter[];
  figures?: DraftFigure[];
  include_scorecard?: boolean;
  cover_lines?: CoverLines;
  score_basis?: ScoreBasis;
  timeline?: DraftTimelineEvent[];
}

/** What a draft holds besides its plan and key. */
export const DRAFT_CONTENT_FIELDS = [
  "language",
  "one_pager",
  "chapters",
  "figures",
  "include_scorecard",
  "cover_lines",
  "score_basis",
  "timeline",
] as const satisfies readonly (keyof Draft)[];

/** How long a checked draft can still be changed or saved. */
export const CHECKED_DRAFT_TTL_MS = 24 * 60 * 60 * 1000;

/** Why a `draft_id` cannot be used, with what to do about it. */
export const UNKNOWN_DRAFT_ID =
  "no draft of this plan has this id: it is over 24 hours old, belongs to another plan, or was not returned as `draft_id`; send the complete draft again and go on with the `draft_id` in the reply";

export interface DraftProblem {
  code?: string;
  path: string;
  problem: string;
}

/** Why a stored draft cannot be saved yet. */
export const INCOMPLETE_DRAFT =
  "a report needs one_pager and, except on a quick plan, chapters; send what is missing with this draft_id";

/** Whether a draft holds all a saved report needs: the one-page summary and, except on a quick plan, chapters. */
export function isCompleteDraft(draft: Draft, mode: string | null): boolean {
  return !!draft.one_pager && (mode === "quick" || !!draft.chapters?.length);
}

export interface LengthEntry {
  path: string;
  count: number;
  unit: "words" | "chars";
  soft_limit: number | null;
  hard_limit: number | null;
}

const CITE_RE = /\[(e[1-9][0-9]*(?:\s*,\s*e[1-9][0-9]*)*)\]/g;
const FIG_RE = /\[fig:([a-z][a-z0-9-]*)\]/g;
const FIG_ANY_RE = /\[fig:([^\]]*)\]/g;
const FIGURE_ONLY_RE = /^(?:\[fig:[a-z][a-z0-9-]*\]\s*)+$/;
const EVIDENCE_ID_RE = /^e[1-9]\d*$/;

export function citedEvidence(text: string): string[] {
  const out: string[] = [];
  for (const match of text.matchAll(CITE_RE)) {
    for (const part of match[1]!.split(/\s*,\s*/)) {
      if (part && !out.includes(part)) out.push(part);
    }
  }
  return out;
}

export function figurePointers(text: string): string[] {
  const out: string[] = [];
  for (const match of text.matchAll(FIG_ANY_RE)) {
    const id = match[1]!.trim();
    if (id && !out.includes(id)) out.push(id);
  }
  return out;
}

export function isFigureOnly(paragraph: string): boolean {
  return FIGURE_ONLY_RE.test(paragraph.trim());
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") {
    const obj = value as Record<string, unknown>;
    return `{${Object.keys(obj)
      .sort()
      .filter((k) => obj[k] !== undefined)
      .map((k) => `${JSON.stringify(k)}:${stableJson(obj[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

export function draftSha256(draft: Draft): string {
  const { idempotency_key: _key, ...rest } = draft;
  return createHash("sha256")
    .update(stableJson({ ...rest, language: draft.language ?? DEFAULT_LANGUAGE }))
    .digest("hex");
}

const stripMarks = (text: string) =>
  text
    .replace(/\s*\[e[1-9][0-9]*(?:\s*,\s*e[1-9][0-9]*)*\]/g, "")
    .replace(FIG_RE, " ")
    .replace(FIG_ANY_RE, " ");

export function countText(text: string, unit: LengthUnit): number {
  const plain = stripMarks(text);
  if (unit === "chars") return [...plain.replace(/\s+/g, "")].length;
  return plain.split(/\s+/).filter(Boolean).length;
}

const codePoints = (text: string) => [...text].length;

const SOFT_TO_HARD = 5;

export interface LengthCheck {
  lengths: LengthEntry[];
  hard: DraftProblem[];
  soft: DraftProblem[];
}

export function checkLengths(draft: Draft, language: string): LengthCheck {
  const limits = lengthLimits(language);
  const { unit } = limits;
  const out: LengthCheck = { lengths: [], hard: [], soft: [] };
  const hard = (path: string, count: number, countedIn: LengthUnit, limit: number, what: string) => {
    out.lengths.push({
      path,
      count,
      unit: countedIn,
      soft_limit: null,
      hard_limit: limit,
    });
    if (count > limit) {
      out.hard.push({
        code: "DRAFT_HARD_LIMIT_EXCEEDED",
        path,
        problem: `${what} is ${count} ${countedIn === "chars" ? "characters" : "words"}; the limit is ${limit}`,
      });
    }
  };
  if (draft.one_pager) {
    const text = [
      draft.one_pager.headline,
      ...ONE_PAGER_FIELDS.map((f) => draft.one_pager![f]),
    ].join(" ");
    hard("one_pager", countText(text, unit), unit, limits.onePager, "The one-pager");
  }
  (draft.chapters ?? []).forEach((chapter, i) => {
    const body = chapter.sections.map((s) => s.body).join("\n\n");
    const count = countText(body, unit);
    const soft = Object.hasOwn(limits.chapters, chapter.key) ? limits.chapters[chapter.key]! : null;
    const path = `chapters[${i}]`;
    out.lengths.push({
      path,
      count,
      unit,
      soft_limit: soft,
      hard_limit: soft === null ? null : soft * SOFT_TO_HARD,
    });
    if (soft !== null && count > soft * SOFT_TO_HARD) {
      out.hard.push({
        code: "DRAFT_HARD_LIMIT_EXCEEDED",
        path,
        problem: `This chapter's body is ${count} ${unit}, more than five times its ${soft}-${unit} target; cut it down`,
      });
    } else if (soft !== null && count > soft) {
      out.soft.push({
        code: "SOFT_LIMIT_EXCEEDED",
        path,
        problem: `This chapter's body is ${count} ${unit}, over its ${soft}-${unit} target by ${count - soft}`,
      });
    }
    if (chapter.subtitle !== undefined) {
      hard(
        `${path}.subtitle`,
        codePoints(chapter.subtitle),
        "chars",
        limits.subtitle,
        "The chapter subtitle",
      );
    }
    chapter.sections.forEach((section, j) =>
      hard(
        `${path}.sections[${j}].heading`,
        codePoints(section.heading),
        "chars",
        limits.heading,
        "The section heading",
      ),
    );
  });
  return out;
}

/** Every reference of a figure: its own, those in the cells of its rows, and what a row rests on. */
export function refsInFigure({
  refs,
  rows,
}: {
  refs?: readonly string[];
  rows?: readonly { cells: readonly { ref?: string }[]; refs?: readonly string[] }[];
}): string[] {
  return [
    ...(refs ?? []),
    ...(rows ?? []).flatMap((row) => [
      ...row.cells.flatMap(({ ref }) => ref ?? []),
      ...(row.refs ?? []),
    ]),
  ];
}

export function citedNumbers(draft: Draft): string[] {
  const out: string[] = [];
  const add = (no: string) => {
    if (!out.includes(no)) out.push(no);
  };
  if (draft.one_pager) {
    for (const field of ONE_PAGER_FIELDS) {
      for (const no of citedEvidence(draft.one_pager[field])) add(no);
    }
  }
  for (const chapter of draft.chapters ?? []) {
    for (const section of chapter.sections) {
      for (const text of [section.body, section.takeaway ?? ""]) {
        for (const no of citedEvidence(text)) add(no);
      }
    }
  }
  for (const basis of Object.values(draft.score_basis ?? {}) as string[]) {
    for (const no of citedEvidence(basis)) add(no);
  }
  for (const item of draft.timeline ?? []) {
    for (const no of citedEvidence(item.event)) add(no);
    for (const ref of item.refs ?? []) if (EVIDENCE_ID_RE.test(ref)) add(ref);
  }
  for (const figure of draft.figures ?? []) {
    for (const ref of refsInFigure(figure)) if (EVIDENCE_ID_RE.test(ref)) add(ref);
  }
  return out;
}

export function textProblems(draft: Draft, known: ReadonlySet<string>): DraftProblem[] {
  const problems: DraftProblem[] = [];
  const figureIds = new Set((draft.figures ?? []).map((f) => f.id));
  const checkCitations = (text: string, path: string) => {
    for (const no of citedEvidence(text)) {
      if (!known.has(no)) {
        problems.push({
          code: "UNKNOWN_EVIDENCE",
          path,
          problem: `${no} is not one of your evidence IDs for this site`,
        });
      }
    }
  };
  if (draft.one_pager) {
    const pager = draft.one_pager;
    if (citedEvidence(pager.headline).length) {
      problems.push({
        code: "HEADLINE_CITATION",
        path: "one_pager.headline",
        problem: "the headline carries no evidence IDs; cite its facts in the texts below it",
      });
    }
    for (const key of ["headline", ...ONE_PAGER_FIELDS] as const) {
      if (figurePointers(pager[key]).length) {
        problems.push({
          code: "FIGURE_IN_ONE_PAGER",
          path: `one_pager.${key}`,
          problem: "figures cannot be placed in the one-pager",
        });
      }
      if (key !== "headline") checkCitations(pager[key], `one_pager.${key}`);
    }
  }
  const chapters = draft.chapters ?? [];
  const placed = new Map<string, Array<{ chapter: string; path: string }>>();
  chapters.forEach((chapter, i) =>
    chapter.sections.forEach((section, j) => {
      const base = `chapters[${i}].sections[${j}]`;
      checkCitations(section.body, `${base}.body`);
      if (section.takeaway) checkCitations(section.takeaway, `${base}.takeaway`);
      for (const text of [section.body, section.takeaway ?? ""]) {
        for (const id of figurePointers(text)) {
          if (!figureIds.has(id)) {
            problems.push({
              code: "UNKNOWN_FIGURE",
              path: `${base}.body`,
              problem: `[fig:${id}] points to a figure that is not in this draft`,
            });
          }
        }
      }
      for (const paragraph of section.body.split(/\n\s*\n/)) {
        if (isFigureOnly(paragraph)) {
          for (const id of figurePointers(paragraph)) {
            placed.set(id, [
              ...(placed.get(id) ?? []),
              { chapter: chapter.key, path: `${base}.body` },
            ]);
          }
        }
      }
    }),
  );
  if (chapters.length) {
    const keys = new Set(chapters.map((c) => c.key));
    (draft.figures ?? []).forEach((figure, k) => {
      const path = `figures[${k}]`;
      // Its chapter may still be on the way; a reminder says so
      if (!keys.has(figure.chapter)) return;
      const spots = placed.get(figure.id) ?? [];
      if (!spots.length) {
        problems.push({
          code: "FIGURE_NOT_PLACED",
          path,
          problem: "not placed yet; put its [fig:id] once, in a paragraph of its own, in the chapter the figure belongs to",
        });
      } else if (spots.length > 1) {
        problems.push({
          code: "FIGURE_PLACED_TWICE",
          path,
          problem: `[fig:${figure.id}] has a paragraph of its own more than once; keep one`,
        });
      } else if (spots[0]!.chapter !== figure.chapter) {
        problems.push({
          code: "FIGURE_WRONG_CHAPTER",
          path: spots[0]!.path,
          problem: `[fig:${figure.id}] belongs to the "${figure.chapter}" chapter`,
        });
      }
    });
  }
  return problems;
}

const NO_ROW_KINDS = new Set<FigureKind>(["quotes", "screenshot", "media", "data_block"]);
const SINGLE_MEDIA_REF_KINDS = new Set<FigureKind>(["screenshot", "media"]);
export const NUMERIC_KINDS = new Set<FigureKind>([
  "kpis",
  "bars",
  "line",
  "share",
  "change",
  "calc",
]);
const TWO_COLUMN_KINDS = new Set<FigureKind>(["change", "bull_bear"]);
/** Kinds that print what others wrote: on cards, or in a cell that cites it. */
const QUOTING_KINDS: readonly FigureKind[] = ["quotes", "table", "bull_bear", "probe_log"];

/** Why the rows of a figure of numbers take no `refs`. */
export const rowRefsProblem = (kind: string) =>
  `the value in a ${kind} row brings its own source; refs on a row are for rows of words, in a table, bull_bear, probe_log or build_plan`;

export function figureShapeProblems(figures: readonly DraftFigure[]): DraftProblem[] {
  const problems: DraftProblem[] = [];
  const seen = new Set<string>();
  figures.forEach((figure, k) => {
    const path = `figures[${k}]`;
    const bad = (field: string, problem: string) =>
      problems.push({ code: "FIELD_NOT_FOR_KIND", path: `${path}.${field}`, problem });
    if (seen.has(figure.id)) {
      problems.push({
        code: "DUPLICATE_FIGURE",
        path: `${path}.id`,
        problem: `another figure already uses the id "${figure.id}"`,
      });
    }
    seen.add(figure.id);
    if (
      SINGLE_MEDIA_REF_KINDS.has(figure.kind) &&
      (figure.refs?.length !== 1 || !EVIDENCE_ID_RE.test(figure.refs[0]!))
    ) {
      bad("refs", `${figure.kind} needs refs with exactly one evidence ID (e12)`);
    }
    if (figure.kind === "data_block" ? !figure.block : figure.block !== undefined) {
      bad(
        "block",
        figure.kind === "data_block" ? "a data_block needs block" : "block is only for data_block",
      );
    }
    if (figure.rows !== undefined && NO_ROW_KINDS.has(figure.kind)) {
      bad("rows", `rows are not used by ${figure.kind}`);
    }
    if (!NO_ROW_KINDS.has(figure.kind) && !figure.rows?.length && !figure.refs?.length) {
      const needs = `${figure.kind} needs rows (or refs to expand into rows)`;
      bad("rows", `${needs}, and none arrived. If you did send some, their content got lost on the way: ${asJsonText("rows")}`);
    }
    if (figure.relation !== undefined && figure.kind !== "bull_bear") {
      bad("relation", "relation is only for bull_bear");
    }
    if (figure.kind === "bull_bear" && !figure.relation) {
      bad("relation", "bull_bear needs relation");
    }
    if (figure.ops !== undefined && figure.kind !== "calc") bad("ops", "ops are only for calc");
    if (figure.result !== undefined && figure.kind !== "calc") {
      bad("result", "result is only for calc");
    }
    if (figure.kind === "quotes" && !figure.refs?.length) {
      bad("refs", "quotes needs refs with the evidence IDs of the quotes");
    }
    if (figure.passages?.length && !QUOTING_KINDS.includes(figure.kind)) {
      bad("passages", `passages are only for figures that print quotes: ${QUOTING_KINDS.join(", ")}`);
    }
    if (TWO_COLUMN_KINDS.has(figure.kind) && figure.columns?.length !== 2) {
      bad("columns", `${figure.kind} needs exactly two columns`);
    }
    if (figure.kind === "calc") {
      if (!figure.result) bad("result", "calc needs result (label and unit)");
      const rows = figure.rows ?? [];
      if ((figure.ops?.length ?? 0) !== Math.max(0, rows.length - 1)) {
        bad("ops", "calc needs exactly one operator between each pair of neighbouring rows");
      }
      if (
        rows.length &&
        !rows.some((row) => row.cells.length === 1 && row.cells[0]!.ref !== undefined)
      ) {
        bad("rows", "at least one calc row must be a reference (f: or b:), not a constant");
      }
    }
    (figure.rows ?? []).forEach((row, r) => {
      const rowPath = `rows[${r}]`;
      if (row.verdict !== undefined && figure.kind !== "table") {
        bad(`${rowPath}.verdict`, "verdict is only for table rows");
      }
      if (row.result !== undefined && figure.kind !== "probe_log" && figure.kind !== "bull_bear") {
        bad(`${rowPath}.result`, "result is only for probe_log and bull_bear rows");
      }
      if (row.step !== undefined && figure.kind !== "build_plan") {
        bad(`${rowPath}.step`, "step is only for build_plan rows");
      }
      if (row.refs?.length && NUMERIC_KINDS.has(figure.kind)) {
        bad(`${rowPath}.refs`, rowRefsProblem(figure.kind));
      }
      if (TWO_COLUMN_KINDS.has(figure.kind) && row.cells.length !== 2) {
        bad(`${rowPath}.cells`, `each ${figure.kind} row needs exactly two cells`);
      }
      if (figure.kind === "calc" && row.cells.length !== 1) {
        bad(`${rowPath}.cells`, "each calc row needs exactly one cell: a reference or a constant");
      }
      row.cells.forEach((cell, c) => {
        const cellPath = `${rowPath}.cells[${c}]`;
        if (cell.value !== undefined) {
          if (figure.kind !== "calc") bad(cellPath, "constants are only for calc");
          else if (!(typeof cell.value === "number" && cell.value > 0)) {
            bad(`${cellPath}.value`, "a constant must be greater than 0");
          }
          return;
        }
        if (!NUMERIC_KINDS.has(figure.kind)) return;
        if (cell.text !== undefined) {
          problems.push({
            code: "NUMBER_CELL_REF",
            path: `${path}.${cellPath}.text`,
            problem: `number cells in a ${figure.kind} take f: or b:, not text`,
          });
        } else if (cell.ref && EVIDENCE_ID_RE.test(cell.ref)) {
          problems.push({
            code: "NUMBER_CELL_REF",
            path: `${path}.${cellPath}.ref`,
            problem: `number cells in a ${figure.kind} take f: or b:; an evidence ID holds a quote, not a number`,
          });
        }
      });
    });
  });
  problems.push(...buildPlanProblems(figures));
  return problems;
}

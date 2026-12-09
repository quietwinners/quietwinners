// Mechanical draft checks, length limits, citation parsing, figure resolution, and numbering.
import { createHash } from "node:crypto";

import type { StoredEvidence, StoredFinding } from "./ports.js";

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
  verdict?: string;
  result?: string;
  step?: string;
}

export interface DraftFigure {
  id: string;
  chapter: string;
  kind: FigureKind;
  title: string;
  takeaway: string;
  block?: string;
  columns?: string[];
  rows?: DraftRow[];
  relation?: string;
  ops?: string[];
  refs?: string[];
  result?: { label: string; unit: string };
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

export const ONE_PAGER_FIELDS = [
  "why_it_grew",
  "channels",
  "revenue",
  "time_to_build",
  "main_risk",
] as const;

export type OnePager = { headline: string } & Record<(typeof ONE_PAGER_FIELDS)[number], string>;

export interface Draft {
  plan_id: string;
  idempotency_key: string;
  dry_run?: boolean;
  language?: string;
  one_pager?: OnePager;
  chapters?: DraftChapter[];
  figures?: DraftFigure[];
  include_scorecard?: boolean;
}

export interface DraftProblem {
  code?: string;
  path: string;
  problem: string;
}

export interface LengthEntry {
  path: string;
  count: number;
  unit: "words" | "chars";
  soft_limit: number | null;
  hard_limit: number | null;
}

export interface ResolvedValue {
  ref: string;
  display: string;
  value: unknown;
  claim_type: "verified" | "self_reported" | "estimated" | null;
  source: string;
}

export interface ResolvedFigure extends DraftFigure {
  figure_no: string;
  resolved: {
    cells?: Array<Array<ResolvedValue | null>>;
    refs?: Array<ResolvedValue & { rows?: Array<{ label: string; display: string }> }>;
  };
}

const CITE_RE = /\[(e[1-9][0-9]*(?:\s*,\s*e[1-9][0-9]*)*)\]/g;
const FIG_RE = /\[fig:([a-z][a-z0-9-]*)\]/g;
const FIG_ANY_RE = /\[fig:([^\]]*)\]/g;
const FIGURE_ONLY_RE = /^(?:\s*\[fig:[a-z][a-z0-9-]*\]\s*)+$/;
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
  const { idempotency_key: _key, dry_run: _dry, ...rest } = draft;
  return createHash("sha256")
    .update(stableJson({ ...rest, language: draft.language ?? DEFAULT_LANGUAGE }))
    .digest("hex");
}

export const isChinese = (language: string) => /^zh\b/i.test(language);

const stripMarks = (text: string) =>
  text
    .replace(/\s*\[e[1-9][0-9]*(?:\s*,\s*e[1-9][0-9]*)*\]/g, "")
    .replace(FIG_RE, " ")
    .replace(FIG_ANY_RE, " ");

export function countText(text: string, chinese: boolean): number {
  const plain = stripMarks(text);
  if (chinese) return [...plain.replace(/\s+/g, "")].length;
  return plain.split(/\s+/).filter(Boolean).length;
}

const codePoints = (text: string) => [...text].length;

const CHAPTER_SOFT_ZH: Readonly<Record<string, number>> = {
  overview: 1400,
  demand: 1500,
  growth: 1600,
  entry: 1500,
  playbook: 2600,
  build: 3700,
};
const CHAPTER_SOFT_EN: Readonly<Record<string, number>> = {
  overview: 900,
  demand: 975,
  growth: 1040,
  entry: 975,
  playbook: 1690,
  build: 2400,
};
const SOFT_TO_HARD = 5;

export interface LengthCheck {
  lengths: LengthEntry[];
  hard: DraftProblem[];
  soft: DraftProblem[];
}

export function checkLengths(draft: Draft, language: string): LengthCheck {
  const chinese = isChinese(language);
  const unit = chinese ? "chars" : "words";
  const out: LengthCheck = { lengths: [], hard: [], soft: [] };
  const hard = (path: string, count: number, limit: number, what: string) => {
    out.lengths.push({
      path,
      count,
      unit: path.endsWith("subtitle") || path.endsWith("heading") ? "chars" : unit,
      soft_limit: null,
      hard_limit: limit,
    });
    if (count > limit) {
      out.hard.push({
        code: "DRAFT_HARD_LIMIT_EXCEEDED",
        path,
        problem: `${what} is ${count} ${chinese || path.endsWith("subtitle") || path.endsWith("heading") ? "characters" : "words"}; the limit is ${limit}`,
      });
    }
  };
  if (draft.one_pager) {
    const text = [
      draft.one_pager.headline,
      ...ONE_PAGER_FIELDS.map((f) => draft.one_pager![f]),
    ].join(" ");
    hard("one_pager", countText(text, chinese), chinese ? 400 : 200, "The one-pager");
  }
  (draft.chapters ?? []).forEach((chapter, i) => {
    const body = chapter.sections.map((s) => s.body).join("\n\n");
    const count = countText(body, chinese);
    const softTable = chinese ? CHAPTER_SOFT_ZH : CHAPTER_SOFT_EN;
    const soft = Object.hasOwn(softTable, chapter.key) ? softTable[chapter.key]! : null;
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
        chinese ? 14 : 90,
        "The chapter subtitle",
      );
    }
    chapter.sections.forEach((section, j) =>
      hard(
        `${path}.sections[${j}].heading`,
        codePoints(section.heading),
        chinese ? 14 : 60,
        "The section heading",
      ),
    );
  });
  return out;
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
  for (const figure of draft.figures ?? []) {
    for (const ref of figure.refs ?? []) if (EVIDENCE_ID_RE.test(ref)) add(ref);
    for (const row of figure.rows ?? []) {
      for (const cell of row.cells) if (cell.ref && EVIDENCE_ID_RE.test(cell.ref)) add(cell.ref);
    }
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
        problem: "the headline carries no evidence IDs; cite its facts in the five fields below",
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
      if (!keys.has(figure.chapter)) {
        problems.push({
          code: "UNKNOWN_CHAPTER",
          path: `${path}.chapter`,
          problem: `no chapter has the key "${figure.chapter}"`,
        });
        return;
      }
      const spots = placed.get(figure.id) ?? [];
      if (!spots.length) {
        problems.push({
          code: "FIGURE_NOT_PLACED",
          path,
          problem: `place [fig:${figure.id}] once, in a paragraph of its own, in the "${figure.chapter}" chapter`,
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
      bad("rows", `${figure.kind} needs rows (or refs to expand into rows)`);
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
  return problems;
}

/** Formats a finding value cleanly for display in figures and dry_run previews. */
export function displayValue(value: unknown, fallback = ""): string {
  if (value === null || value === undefined) return fallback;
  if (typeof value === "string") return value;
  if (typeof value === "number") return value.toLocaleString("en-US");
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (Array.isArray(value)) {
    return `${value.length} item${value.length === 1 ? "" : "s"}`;
  }
  if (typeof value === "object") {
    const obj = value as Record<string, unknown>;
    if (typeof obj.low === "number" && typeof obj.currency === "string") {
      const low = `${obj.currency} ${obj.low.toLocaleString("en-US")}`;
      const range =
        typeof obj.high === "number" && obj.high !== obj.low
          ? `${low}-${obj.high.toLocaleString("en-US")}`
          : low;
      return typeof obj.period === "string" ? `${range}/${obj.period}` : range;
    }
    if (typeof obj.low === "number" && typeof obj.unit === "string") {
      const low = obj.low.toLocaleString("en-US");
      const range =
        typeof obj.high === "number" && obj.high !== obj.low
          ? `${low}-${obj.high.toLocaleString("en-US")}`
          : low;
      return `${range} ${obj.unit.replaceAll("_", " ")}`;
    }
    return JSON.stringify(obj);
  }
  return String(value);
}

/** Resolves figure cell and list references against current knowledge base findings and evidence. */
export function resolveFigures(
  draft: Draft,
  findings: readonly StoredFinding[],
  evidenceByNo: ReadonlyMap<string, StoredEvidence>,
  availableBlocks: ReadonlySet<string>,
): { resolved: ResolvedFigure[]; problems: DraftProblem[]; referencedEvidence: string[] } {
  const problems: DraftProblem[] = [];
  const referencedEvidence = new Set<string>();
  const byFindingId = new Map<string, StoredFinding>();
  const byQuestion = new Map<string, StoredFinding>();
  for (const f of findings) {
    // Prefer private over official when picking latest by question
    if (!byFindingId.has(f.findingId) || f.layer === "private") {
      byFindingId.set(f.findingId, f);
    }
    const prev = byQuestion.get(f.question);
    if (!prev || (prev.layer === "official" && f.layer === "private")) {
      byQuestion.set(f.question, f);
    }
  }

  const resolveRef = (ref: string, path: string): ResolvedValue | null => {
    if (EVIDENCE_ID_RE.test(ref)) {
      const ev = evidenceByNo.get(ref);
      if (!ev) {
        problems.push({ code: "UNKNOWN_EVIDENCE", path, problem: `${ref} is not in your knowledge base` });
        return null;
      }
      referencedEvidence.add(ref);
      const quote =
        typeof ev.line.quote === "string"
          ? ev.line.quote
          : Array.isArray(ev.line.steps)
            ? (ev.line.steps as string[]).join(" -> ")
            : (ev.url ?? ref);
      return { ref, display: quote, value: ev.line, claim_type: null, source: ref };
    }
    if (ref.startsWith("f:")) {
      const id = ref.slice(2);
      const f = byFindingId.get(id);
      if (!f) {
        problems.push({ code: "UNKNOWN_FINDING", path, problem: `finding "${id}" was not found` });
        return null;
      }
      for (const no of f.evidenceNos ?? []) referencedEvidence.add(no);
      return {
        ref,
        display: displayValue(f.value, f.statement),
        value: f.value,
        claim_type: f.claimType,
        source: id,
      };
    }
    if (ref.startsWith("b:")) {
      const parts = ref.slice(2).split(".");
      const qId = `${parts[0] ?? ""}.${parts[1] ?? ""}`;
      const field = parts[2];
      const f = byQuestion.get(qId);
      if (!f) {
        problems.push({ code: "UNKNOWN_FINDING", path, problem: `no finding for "${qId}"` });
        return null;
      }
      for (const no of f.evidenceNos ?? []) referencedEvidence.add(no);
      const rawVal =
        field && f.value && typeof f.value === "object" && !Array.isArray(f.value)
          ? (f.value as Record<string, unknown>)[field]
          : f.value;
      if (field && rawVal === undefined) {
        problems.push({ code: "UNKNOWN_FIELD", path, problem: `"${qId}" has no field "${field}"` });
        return null;
      }
      return {
        ref,
        display: displayValue(rawVal, f.statement),
        value: rawVal,
        claim_type: f.claimType,
        source: qId,
      };
    }
    problems.push({ code: "INVALID_REF", path, problem: `invalid reference "${ref}"` });
    return null;
  };

  // Compute reading-order figure numbers matching chapter/section placement.
  const order: string[] = [];
  const figMap = new Map((draft.figures ?? []).map((f) => [f.id, f]));
  for (const ch of draft.chapters ?? []) {
    for (const sec of ch.sections) {
      for (const id of figurePointers(sec.body)) {
        if (figMap.has(id) && !order.includes(id)) order.push(id);
      }
    }
  }
  for (const f of draft.figures ?? []) {
    if (!order.includes(f.id)) order.push(f.id);
  }
  const numberById = new Map<string, string>();
  order.forEach((id, idx) => numberById.set(id, String(idx + 1)));

  const resolved: ResolvedFigure[] = (draft.figures ?? []).map((figure, idx) => {
    const path = `figures[${idx}]`;
    if (figure.kind === "data_block" && figure.block && !availableBlocks.has(figure.block)) {
      problems.push({
        code: "NO_BLOCK_DATA",
        path: `${path}.block`,
        problem: `no data snapshot available for block "${figure.block}"`,
      });
    }
    const cells = figure.rows?.map((row, r) =>
      row.cells.map((cell, c) => {
        if (cell.ref) return resolveRef(cell.ref, `${path}.rows[${r}].cells[${c}].ref`);
        if (cell.value !== undefined) {
          return {
            ref: String(cell.value),
            display: displayValue(cell.value),
            value: cell.value,
            claim_type: null,
            source: "constant",
          };
        }
        if (cell.text !== undefined) {
          return {
            ref: cell.text,
            display: cell.text,
            value: cell.text,
            claim_type: null,
            source: "text",
          };
        }
        return null;
      }),
    );
    const refs = figure.refs?.map((ref, r) => {
      const item = resolveRef(ref, `${path}.refs[${r}]`);
      if (!item) {
        return { ref, display: "", value: null, claim_type: null, source: ref };
      }
      if (Array.isArray(item.value)) {
        const rows = (item.value as unknown[]).slice(0, 50).map((entry, i) => {
          if (entry && typeof entry === "object") {
            const obj = entry as Record<string, unknown>;
            const label = String(
              obj.name ?? obj.channel ?? obj.keyword ?? obj.pattern ?? obj.plan ?? obj.platform ?? obj.site ?? `#${i + 1}`,
            );
            const rest = Object.entries(obj)
              .filter(([k]) => !["name", "channel", "keyword", "pattern", "plan", "platform", "site"].includes(k))
              .map(([k, v]) => `${k}: ${displayValue(v)}`)
              .join(", ");
            return { label, display: rest || displayValue(entry) };
          }
          return { label: `#${i + 1}`, display: displayValue(entry) };
        });
        return { ...item, rows };
      }
      return item;
    });
    return {
      ...figure,
      figure_no: numberById.get(figure.id) ?? String(idx + 1),
      resolved: {
        ...(cells ? { cells } : {}),
        ...(refs ? { refs } : {}),
      },
    };
  });

  return { resolved, problems, referencedEvidence: [...referencedEvidence] };
}

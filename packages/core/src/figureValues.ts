// Reads the values that the figures of a draft cite: evidence (e12), findings (f:<finding ID>), and
// data questions (b:<question ID>, with .<field> for one field of the answer). Whoever saves a
// teardown resolves its figures here, so a reference shows the same value wherever it is saved.

import { type DraftTime, planTimeOf, statesTime } from "./buildPlan.js";
import { ANSWERS_SCHEMA } from "./contract.js";
import { type CoverageFinding, findingIsFresh } from "./coverage.js";
import type { DraftFigure, DraftProblem } from "./draft.js";
import { closestPassage, passageOf, quotablePage } from "./quote/index.js";
import type { ClaimType } from "./rules.js";
import type { Registry } from "./registry.js";
import { clip } from "./text.js";

const EVIDENCE_ID_RE = /^e[1-9]\d*$/;
const DATA_REF_RE = /^b:([a-z][a-z_]*\.[a-z][a-z_]*)(?:\.([a-z][a-z_]*))?$/;
const SHA256_RE = /^[a-f0-9]{64}$/;

/** Characters of a finding's sentence shown in one cell: as many as a sentence may have, so none is cut short. */
const STATEMENT_LIMIT = 500;

/** The value behind one reference. */
export interface ResolvedValue {
  /** The reference as written; empty for a constant. */
  ref: string;
  /** The value as text. */
  display: string;
  /** The value itself; null for evidence and for a finding quoted by its sentence. */
  value: unknown;
  /** Claim type of the finding; null for evidence. */
  claim_type: ClaimType | null;
  /** The first evidence ID behind the value, the reference itself without one; empty for a constant. */
  source: string;
}

export interface ResolvedFigure extends DraftFigure {
  resolved: {
    /** Values of `rows[r].cells[c]`; null for text cells. */
    cells: Array<Array<ResolvedValue | null>>;
    /** Values of the figure's `refs`; a list comes with its items as rows. */
    refs: Array<ResolvedValue & { rows?: Array<{ label: string; display: string }> }>;
    /** Evidence IDs behind `rows[r].refs`, by row; left out when no row has any. */
    row_refs?: string[][];
  };
}

/** Data behind a data block, with the evidence IDs it came from. */
export interface BlockData {
  data: unknown;
  refs: string[];
}

/** A value the server looked up or worked out for a cell or reference, as readers see it. */
export interface ShownValue {
  label: string;
  value: string;
  source?: string;
}

/**
 * What a check tells of a figure. The words, constants and quotes in it are not in `shows`: whoever wrote
 * the draft has them already. `shows` is missing when nothing is left.
 */
export interface ShownFigure {
  id: string;
  /** Where it belongs and what it is about, for an agent that takes the draft over. */
  chapter?: string;
  title?: string;
  shows?: ShownValue[];
}

/** What figures read of a finding. */
export interface CitedFinding {
  question: string;
  status: string;
  claimType: ClaimType | null;
  value: unknown;
  statement: string;
}

/** What figures read of an evidence line. */
export interface EvidenceInfo {
  kind: string;
  quote: string | null;
  author: string | null;
  published_at: string | null;
  observed_at?: string | null;
  title?: string | null;
  source_name?: string | null;
  url: string | null;
  /** All of the text the quote is from, as far as the evidence has it. */
  source_text?: string | null;
  /** Images and files the server saved with this evidence. */
  media_sha256?: string[];
}

export interface RefContext<F extends CitedFinding = CitedFinding> {
  reg: Registry;
  /** Valid findings by finding ID. */
  findings: ReadonlyMap<string, F>;
  /** The finding each data question reads, see `latestFindings`. */
  latestByQuestion: ReadonlyMap<string, F>;
  /** Evidence by evidence ID. */
  evidence: ReadonlyMap<string, EvidenceInfo>;
  /** Evidence IDs behind a finding. */
  numbersOf: (finding: F) => readonly string[];
}

export type RefResult =
  | { ok: true; resolved: ResolvedValue; list?: unknown[] }
  /** `longList`: a list of several items where one value belongs. */
  | { ok: false; problem: string; longList?: true };

/** Kinds whose values all sit in cells, so that a list in `refs` has nowhere to go. */
export const CELLS_ONLY_KINDS: ReadonlySet<string> = new Set<DraftFigure["kind"]>([
  "change",
  "calc",
  "bull_bear",
  "build_plan",
]);

/** Words with an ellipsis where their source goes on. One after a full stop stands off from it. */
function withEllipses(words: string, before: boolean, after: boolean): string {
  return `${before ? "\u2026" : ""}${words}${after ? (/[.!?]$/.test(words) ? " \u2026" : "\u2026") : ""}`;
}

/** The quote of a stored evidence line as it is shown where there is room for a part of a long text. */
export function shownQuote(line: Readonly<Record<string, unknown>>): string | null {
  if (typeof line.quote !== "string") return null;
  return withEllipses(line.quote, line.quote_cut_before === true, line.quote_cut === true);
}

/**
 * What a list of sources shows of a stored evidence line: the words a finding names of a long text, or all
 * of the text when nobody said which of them count.
 */
export function sourceQuote(line: Readonly<Record<string, unknown>>): string | null {
  return line.passage !== true && typeof line.whole_text === "string" ? line.whole_text : shownQuote(line);
}

/** The part of a stored evidence line that figures read. An observation reads as its steps. */
export function evidenceInfo(line: Readonly<Record<string, unknown>>): EvidenceInfo {
  const text = (value: unknown) => (typeof value === "string" ? value : null);
  const steps = Array.isArray(line.steps) ? line.steps.map(String).join("\n") : null;
  const media = Array.isArray(line.media_sha256) ? line.media_sha256 : [];
  return {
    kind: String(line.kind ?? "quote"),
    quote: shownQuote(line) ?? (steps || null),
    author: text(line.author),
    published_at: text(line.published_at),
    observed_at: text(line.observed_at),
    title: text(line.title),
    source_name: text(line.source_name),
    url: text(line.url),
    source_text: text(line.whole_text) ?? shownQuote(line),
    media_sha256: [
      ...new Set(media.filter((sha): sha is string => typeof sha === "string" && SHA256_RE.test(sha))),
    ],
  };
}

/** The newest fresh finding on each question; the user's own come before official ones. */
export function latestFindings<F extends CoverageFinding & { layer: string; version: number }>(
  reg: Registry,
  findings: readonly F[],
  now: Date,
): Map<string, F> {
  const latest = new Map<string, F>();
  const ordered = findings
    .filter((finding) => findingIsFresh(reg, finding, now))
    .sort((a, b) => (a.layer === b.layer ? b.version - a.version : a.layer === "private" ? -1 : 1));
  for (const finding of ordered)
    if (!latest.has(finding.question)) latest.set(finding.question, finding);
  return latest;
}

const formatNumber = (value: number) =>
  value.toLocaleString("en-US", { maximumFractionDigits: 2 });

/** A value as the text of one cell; null for nothing and for lists, which take a row per item. */
export function displayValue(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") return formatNumber(value);
  if (typeof value === "string") return value;
  if (typeof value === "boolean") return value ? "yes" : "no";
  if (Array.isArray(value)) return null;
  if (typeof value !== "object") return String(value);
  const fields = value as Record<string, unknown>;
  if (typeof fields.low === "number") {
    const range =
      typeof fields.high === "number" && fields.high !== fields.low
        ? `${formatNumber(fields.low)}\u2013${formatNumber(fields.high)}`
        : formatNumber(fields.low);
    const currency = typeof fields.currency === "string" ? `${fields.currency} ` : "";
    const per =
      typeof fields.period === "string"
        ? ` per ${fields.period}`
        : typeof fields.unit === "string"
          ? ` ${fields.unit.replace(/_/g, " ")}`
          : "";
    return `${currency}${range}${per}`;
  }
  if (typeof fields.value === "number" || typeof fields.value === "string")
    return String(fields.value);
  return clip(JSON.stringify(value), 200);
}

interface AnswerShape {
  properties?: Readonly<Record<string, AnswerShape>>;
  items?: AnswerShape;
}

/**
 * List items with their fields in the order the question defines them, what an item is called first.
 * A row is labelled by its first text field and drawn at its first number, and a store may hand the
 * fields back in an order of its own.
 */
function inDefinedOrder(items: readonly unknown[], question: string, field: string | null): unknown[] {
  const answer = ANSWERS_SCHEMA.$defs[question] as AnswerShape | undefined;
  const list = field === null ? answer : answer?.properties?.[field];
  const order = Object.keys(list?.items?.properties ?? {});
  const rank = (key: string) => (order.includes(key) ? order.indexOf(key) : order.length);
  return items.map((item) =>
    item && typeof item === "object" && !Array.isArray(item)
      ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => rank(a) - rank(b)))
      : item,
  );
}

/** The number a list item is drawn at: its first number, with the fields in their defined order. */
function firstNumber(item: unknown): number | undefined {
  const values = item && typeof item === "object" ? Object.values(item) : [item];
  return values.find((value): value is number => typeof value === "number" && Number.isFinite(value));
}

/** One item of a list as a row: its first text field is the label, the rest reads "key: value". */
function listRow(item: unknown): { label: string; display: string } {
  if (!item || typeof item !== "object") return { label: String(item), display: String(item) };
  const entries = Object.entries(item as Record<string, unknown>);
  const labelEntry = entries.find(([, value]) => typeof value === "string");
  return {
    label: labelEntry ? String(labelEntry[1]) : "",
    display: entries
      .filter((entry) => entry !== labelEntry)
      .map(([key, value]) => `${key}: ${displayValue(value) ?? JSON.stringify(value)}`)
      .join(", "),
  };
}

const noSuchEvidence = (ref: string) => `${ref} is not one of your evidence IDs for this site`;

/** The finding that an `f:` or `b:` reference names and the field of its answer, or why there is none. */
function citedFinding<F extends CitedFinding>(
  ctx: RefContext<F>,
  ref: string,
): { finding: F; field: string | null } | { problem: string } {
  if (ref.startsWith("f:")) {
    const finding = ctx.findings.get(ref.slice(2));
    if (finding) return { finding, field: null };
    return {
      problem: `no valid finding has the ID ${ref.slice(2)} in your site research for this site`,
    };
  }
  const [, question = "", field = null] = DATA_REF_RE.exec(ref) ?? [];
  const info = ctx.reg.questions.get(question);
  if (info?.kind !== "data") return { problem: `${question || ref} is not a data question` };
  if (info.paramMin !== null)
    return {
      problem: `${question} has one finding per item; cite the one you mean with f:<finding_id>`,
    };
  const finding = ctx.latestByQuestion.get(question);
  if (finding) return { finding, field };
  return { problem: `${question} has no fresh data in your site research for this site yet` };
}

/**
 * The evidence ID behind a reference that only says where something comes from, or null without one.
 * It needs no value: a finding that nothing was found is as good a source as any.
 */
function evidenceBehind<F extends CitedFinding>(
  ctx: RefContext<F>,
  ref: string,
): { source: string | null } | { problem: string } {
  if (EVIDENCE_ID_RE.test(ref))
    return ctx.evidence.has(ref) ? { source: ref } : { problem: noSuchEvidence(ref) };
  const cited = citedFinding(ctx, ref);
  return "problem" in cited ? cited : { source: ctx.numbersOf(cited.finding)[0] ?? null };
}

/** Evidence IDs a figure cites on its own and in its cells. */
const evidenceCited = ({ refs = [], rows = [] }: DraftFigure): string[] => [
  ...new Set(
    [...refs, ...rows.flatMap(({ cells }) => cells.flatMap(({ ref }) => ref ?? []))].filter((ref) => EVIDENCE_ID_RE.test(ref)),
  ),
];

/**
 * The words `figures[k]` shows of the texts it quotes, by evidence ID, where its `passages` name them. Each
 * is looked up in all of every text; one that stands in none of them goes to `problems`.
 */
function passagesShown<F extends CitedFinding>(
  ctx: RefContext<F>,
  figure: DraftFigure,
  k: number,
  problems: DraftProblem[],
): Map<string, string> {
  const shown = new Map<string, string>();
  const { passages = [] } = figure;
  if (!passages.length) return shown;
  const cited = evidenceCited(figure);
  const texts = cited.flatMap((ref) => {
    const line = ctx.evidence.get(ref);
    return line?.kind === "quote" && line.source_text ? [{ ref, text: line.source_text }] : [];
  });
  const placed = passages.map((words) => texts.filter(({ text }) => passageOf(text, words)));
  for (const { ref, text } of texts) {
    const passage = passageOf(text, passages.filter((_, i) => placed[i]!.some((source) => source.ref === ref)));
    if (passage) shown.set(ref, withEllipses(passage.text, passage.before, passage.after));
  }
  // A reference that names nothing is a mistake of its own, and the words may well be from there
  if (cited.every((ref) => ctx.evidence.has(ref))) {
    placed.forEach((sources, i) => {
      if (!sources.length) problems.push({ code: "UNRESOLVED_REF", path: `figures[${k}].passages[${i}]`, problem: notThere(passages[i]!, texts) });
    });
  }
  return shown;
}

/** Why words cannot be shown: no text a figure quotes has them. Says what the nearest one has instead. */
function notThere(words: string, texts: readonly { ref: string; text: string }[]): string {
  if (!texts.length) return "this figure prints no quote; passages say which words of one to show";
  const lead = `these words are not in ${texts.map(({ ref }) => ref).join(" or ")}`;
  for (const { ref, text } of texts) {
    const closest = closestPassage(quotablePage(text), words);
    if (closest) return `${lead}. ${ref} says: "${closest.text}". Copy them from there`;
  }
  return `${lead}. Copy them from the text, which get_site_research gives whole by evidence_ids`;
}

/**
 * Resolves one reference. In a cell a list of one item reads as that item's number, the one its row
 * would be drawn at; a longer list is refused, since it takes a row per item. `statement` reads a
 * finding by its sentence instead of its value, for the two sides of a contrast. `passages` has the words
 * to show of a text, by evidence ID.
 */
export function resolveRef<F extends CitedFinding>(
  ctx: RefContext<F>,
  ref: string,
  inCell: boolean,
  statement = false,
  passages: ReadonlyMap<string, string> = new Map(),
): RefResult {
  if (EVIDENCE_ID_RE.test(ref)) {
    const line = ctx.evidence.get(ref);
    if (!line) return { ok: false, problem: noSuchEvidence(ref) };
    return {
      ok: true,
      resolved: {
        ref,
        display: passages.get(ref) ?? line.quote ?? line.title ?? "(observation)",
        value: null,
        claim_type: null,
        source: ref,
      },
    };
  }
  const sourceOf = (finding: F) => ctx.numbersOf(finding)[0] ?? ref;
  const fromFinding = (finding: F, field: string | null): RefResult => {
    let value = finding.value;
    if (field !== null) {
      if (
        value === null ||
        typeof value !== "object" ||
        Array.isArray(value) ||
        !Object.hasOwn(value, field)
      )
        return { ok: false, problem: `${finding.question} has no field "${field}"` };
      value = (value as Record<string, unknown>)[field];
      if (value === undefined)
        return { ok: false, problem: `${finding.question} has no field "${field}"` };
    }
    if (value === null || value === undefined)
      return { ok: false, problem: `${ref} has no value (${finding.status})` };
    const resolved = { ref, value, claim_type: finding.claimType, source: sourceOf(finding) };
    if (!Array.isArray(value))
      return { ok: true, resolved: { ...resolved, display: displayValue(value) ?? "" } };
    const list = inDefinedOrder(value, finding.question, field);
    if (inCell) {
      const number = list.length === 1 ? firstNumber(list[0]) : undefined;
      if (number === undefined)
        return {
          ok: false,
          longList: true,
          problem: "a list takes a row per item; put it in the figure's refs, where it expands into rows",
        };
      return { ok: true, resolved: { ...resolved, value: number, display: formatNumber(number) } };
    }
    return { ok: true, resolved: { ...resolved, value: list, display: `${list.length} items` }, list };
  };
  const cited = citedFinding(ctx, ref);
  if ("problem" in cited) return { ok: false, problem: cited.problem };
  const { finding, field } = cited;
  if (!statement || !ref.startsWith("f:")) return fromFinding(finding, field);
  return {
    ok: true,
    resolved: {
      ref,
      display: clip(finding.statement, STATEMENT_LIMIT),
      value: null,
      claim_type: finding.claimType,
      source: sourceOf(finding),
    },
  };
}

const timeText = (time: DraftTime, step: string | undefined) =>
  displayValue(planTimeOf(time, step)) ?? "";

/** Resolves every reference of `figures[k]`; the ones that cannot be resolved go to `problems`. */
function resolveFigure<F extends CitedFinding>(
  ctx: RefContext<F>,
  figure: DraftFigure,
  k: number,
  problems: DraftProblem[],
): { figure: ResolvedFigure; shows: ShownValue[] } {
  const shows: ShownValue[] = [];
  const rowRefs: string[][] = [];
  const passages = passagesShown(ctx, figure, k, problems);
  const cells = (figure.rows ?? []).map((row, r) => {
    const values = row.cells.map((cell, c): ResolvedValue | null => {
      // A constant of a calculation is exact and has no source
      if (cell.value !== undefined) {
        const display = displayValue(cell.value) ?? String(cell.value);
        return { ref: "", display, value: cell.value, claim_type: "verified", source: "" };
      }
      if (cell.text !== undefined || !cell.ref) return null;
      // What a step cites is only its source unless it is a time, so a list serves as well as one value
      const result = resolveRef(ctx, cell.ref, figure.kind !== "build_plan", figure.kind === "bull_bear", passages);
      if (!result.ok) {
        problems.push({
          code: "UNRESOLVED_REF",
          path: `figures[${k}].rows[${r}].cells[${c}].ref`,
          problem:
            result.longList && CELLS_ONLY_KINDS.has(figure.kind)
              ? `a ${figure.kind} takes one value here and this is a list; cite a finding that is one value`
              : result.problem,
        });
        return null;
      }
      const { display, source, value } = result.resolved;
      const label = figure.columns?.[c] ? `${row.label} \u00b7 ${figure.columns[c]}` : row.label;
      if (figure.kind === "build_plan") {
        if (statesTime(value)) shows.push({ label, value: timeText(value, row.step), source });
      } else if (!EVIDENCE_ID_RE.test(cell.ref)) shows.push({ label, value: display, source });
      return result.resolved;
    });
    const named = (row.refs ?? []).flatMap((ref, i): string[] => {
      const found = evidenceBehind(ctx, ref);
      if (!("problem" in found)) return found.source === null ? [] : [found.source];
      const path = `figures[${k}].rows[${r}].refs[${i}]`;
      problems.push({ code: "UNRESOLVED_REF", path, problem: found.problem });
      return [];
    });
    rowRefs.push(named);
    if (row.time) {
      const source = values.find((value) => value?.source)?.source ?? named[0];
      const value = timeText(row.time, row.step);
      shows.push({ label: row.label, value, ...(source ? { source } : {}) });
    }
    return values;
  });
  const refs = (figure.refs ?? []).flatMap((ref, i) => {
    const result = resolveRef(ctx, ref, false, false, passages);
    if (!result.ok) {
      problems.push({
        code: "UNRESOLVED_REF",
        path: `figures[${k}].refs[${i}]`,
        problem: result.problem,
      });
      return [];
    }
    const { display, source } = result.resolved;
    const rows = result.list?.map(listRow);
    if (rows) for (const row of rows) shows.push({ label: row.label, value: row.display, source });
    else if (!EVIDENCE_ID_RE.test(ref)) shows.push({ label: ref, value: display, source });
    return [{ ...result.resolved, ...(rows ? { rows } : {}) }];
  });
  const row_refs = rowRefs.some((cited) => cited.length) ? { row_refs: rowRefs } : {};
  return { figure: { ...figure, resolved: { cells, refs, ...row_refs } }, shows };
}

export interface ResolvedFigures {
  figures: ResolvedFigure[];
  /** By position, whether nothing is wrong with a figure so far, so that it can be finished. */
  sound: boolean[];
  /** What a check tells of each figure. */
  shown: ShownFigure[];
  /** Data of the blocks the figures draw, by block ID, plus `refs`: evidence IDs by block ID. */
  dataBlocks: Record<string, unknown>;
  problems: DraftProblem[];
}

/**
 * Fills in the values of a draft's figures. `shape` are the problems found with their structure,
 * and `blockData` gives the data of a block when there is something to draw. A figure with a problem
 * is not sound: finishing it would only report the same mistake again in other words.
 */
export async function resolveDraftFigures<F extends CitedFinding>(
  ctx: RefContext<F>,
  figures: readonly DraftFigure[],
  shape: readonly DraftProblem[],
  blockData: (block: string) => Promise<BlockData | null>,
): Promise<ResolvedFigures> {
  const out: ResolvedFigures = {
    figures: [],
    sound: [],
    shown: [],
    dataBlocks: {},
    problems: [],
  };
  const blockRefs: Record<string, string[]> = {};
  for (const [k, draft] of figures.entries()) {
    const path = `figures[${k}]`;
    const before = out.problems.length;
    const { figure, shows } = resolveFigure(ctx, draft, k, out.problems);
    if (draft.kind === "data_block" && draft.block) {
      const found = await blockData(draft.block);
      if (found) {
        out.dataBlocks[draft.block] = found.data;
        blockRefs[draft.block] = found.refs;
      } else {
        out.problems.push({
          code: "NO_BLOCK_DATA",
          path: `${path}.block`,
          problem:
            "this block has nothing to draw for this site; leave it out (available_blocks of get_site_research lists the blocks that have)",
        });
      }
    }
    out.figures.push(figure);
    out.sound.push(
      out.problems.length === before &&
        !shape.some((problem) => problem.path === path || problem.path.startsWith(`${path}.`)),
    );
    const { id, chapter, title } = draft;
    out.shown.push({ id, chapter, title, ...(shows.length ? { shows } : {}) });
  }
  if (Object.keys(blockRefs).length) out.dataBlocks.refs = blockRefs;
  return out;
}

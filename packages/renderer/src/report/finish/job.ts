// What the kinds of figures share while a figure of a draft is finished: the figure and its context,
// the problems found on the way, and what a resolved value says about its status and its sources.

import type { DraftProblem, EvidenceInfo, ResolvedFigure, ResolvedValue } from "@quietwinners/core";

import type { Figure, FigureStatus } from "../types.js";

/** A saved image or file that a figure can show. */
export interface SavedMedia {
  sha256: string;
  path: string;
  content_type: string;
  bytes: number;
  width: number | null;
  height: number | null;
  /** Page and caption of the file itself. Without them the ones of the evidence are used. */
  url?: string | null;
  title?: string | null;
}

export interface FinishContext {
  /** Language the draft is written in. */
  language: string;
  /** Evidence by evidence ID. */
  evidence: ReadonlyMap<string, EvidenceInfo>;
  /** Saved images and files by SHA-256. Without them screenshot and media figures are refused. */
  media?: ReadonlyMap<string, SavedMedia>;
  /** Number of the figure, for hosts that store one. The report page numbers figures itself. */
  figureNo?: string;
}

/**
 * Why a figure cannot be drawn: a value of the wrong kind (`FIGURE_VALUE`), a unit that cannot be
 * drawn or does not match (`FIGURE_UNIT`), or rows that do not fit the kind (`FIGURE_CONTRACT`).
 */
export type FinishCode = "FIGURE_VALUE" | "FIGURE_UNIT" | "FIGURE_CONTRACT";

export interface FinishJob {
  figure: ResolvedFigure;
  /** Position in the draft, for the paths of problems. */
  index: number;
  base: { fig_id: string; title: string; figure_no?: string };
  context: FinishContext;
  problems: DraftProblem[];
}

/** The finished figure of one type. */
export type FigureOf<T extends Figure["type"]> = Extract<Figure, { type: T }>;

/** Path of a part of the figure, such as `rows[0].cells`. */
export const pathOf = ({ index }: FinishJob, part: string) => `figures[${index}].${part}`;

/** Path of whatever the figure's items came from. */
export const itemsPath = (job: FinishJob) => pathOf(job, job.figure.rows?.length ? "rows" : "refs");

/** Notes a problem. Returns null, so that a kind can stop with `return refuse(…)`. */
export function refuse(job: FinishJob, code: FinishCode, path: string, problem: string): null {
  job.problems.push({ code, path, problem });
  return null;
}

/** Whether the number of items is within bounds, with a problem noted when it is not. */
export function countOk(
  job: FinishJob,
  count: number,
  [min, max]: readonly [number, number],
  what: string,
): boolean {
  if (count >= min && count <= max) return true;
  const bounds = max === Infinity ? `at least ${min}` : `${min} to ${max}`;
  refuse(
    job,
    "FIGURE_CONTRACT",
    itemsPath(job),
    `a ${job.figure.kind} takes ${bounds} ${what}; this one has ${count}`,
  );
  return false;
}

const EVIDENCE_ID_RE = /^e[1-9]\d*$/;
export const isEvidenceId = (ref: string) => EVIDENCE_ID_RE.test(ref);

/** Without a claim type a value counts as an estimate, the most careful reading. */
export const statusOf = (value: ResolvedValue): FigureStatus => value.claim_type ?? "estimated";

export const sourcesOf = ({ source }: ResolvedValue): string[] =>
  isEvidenceId(source) ? [source] : [];

/** What row `r` as a whole rests on, besides what its cells cite. */
export const rowSourcesOf = ({ figure }: FinishJob, r: number): string[] =>
  figure.resolved.row_refs?.[r] ?? [];

const STATUS_RANK: Readonly<Record<FigureStatus, number>> = {
  estimated: 0,
  self_reported: 1,
  verified: 2,
};

/** The least certain of several statuses: a figure is only as sure as its weakest value. */
export const weakest = (statuses: readonly FigureStatus[]): FigureStatus =>
  statuses.reduce<FigureStatus>(
    (worst, status) => (STATUS_RANK[status] < STATUS_RANK[worst] ? status : worst),
    "verified",
  );

export const union = (lists: readonly (readonly string[])[]): string[] => [
  ...new Set(lists.flat()),
];

/** Whether a date written down to the day is on the calendar; months and years always are. */
export function realDate(text: string): boolean {
  if (text.length !== 10) return true;
  const date = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === text;
}

// Evidence references in a report: ids in structured fields (`refs`, `sources`, `source`), citation
// clusters in text (`[e12]`, `[e3, e7]`), and figure pointers (`[fig:id]`). The numbering of sources
// and figures lives here too, so whoever stores a report and whoever draws it number it the same way.
// This module imports types only.

import type { Figure, ProductBlockId, ReportDocument, Source } from "../types.js";

export const PRODUCT_BLOCK_ID: ProductBlockId = "product-panel";

/**
 * Second figure drawn from the product block: store listings, placed right after the screenshots.
 * It is not a figure of the report itself and only takes a number.
 */
export const PRODUCT_STORES_ID = "product-panel-stores";

/** Store listings become a figure of their own only when there are site screenshots before them. */
export function hasStoreFigure(panel: ReportDocument["product_panel"]): boolean {
  return (
    (panel.site_screenshots?.length ?? 0) > 0 &&
    (panel.apps ?? []).some((app) => app.status === "ok")
  );
}

const EVIDENCE_ID_RE = /^e[1-9][0-9]*$/;

export const isEvidenceId = (ref: string): boolean => EVIDENCE_ID_RE.test(ref);
const CITATION_RE = /\[(e[1-9][0-9]*(?:[\s,\uff0c\u3001]+e[1-9][0-9]*)*)\]/g;
const EVIDENCE_TOKEN_RE = /e[1-9][0-9]*/g;
const FIGURE_POINTER_RE = /\[fig:([a-z0-9][a-z0-9-]*)\]/g;
const FIGURE_ONLY_RE = /^(?:\[fig:[a-z0-9][a-z0-9-]*\]\s*)+$/;

// Fields that hold nothing but evidence ids, alone or in arrays.
const REF_KEYS = new Set(["refs", "sources", "source", "row_sources", "evidence_ref", "ref"]);

/** Evidence ids cited in a text. */
export function citedEvidence(text: string): string[] {
  return [...text.matchAll(CITATION_RE)].flatMap((match) =>
    [...(match[1] ?? "").matchAll(EVIDENCE_TOKEN_RE)].map((token) => token[0]),
  );
}

/** Figure ids a text points at. */
export function figurePointers(text: string): string[] {
  return [...text.matchAll(FIGURE_POINTER_RE)].map((match) => match[1] ?? "");
}

/**
 * Whether a paragraph holds nothing but figure pointers, separated by white space or line breaks.
 * Such a paragraph marks where figures go and prints no text.
 */
export function isFigureOnly(text: string): boolean {
  return FIGURE_ONLY_RE.test(text.trim());
}

/**
 * Order of a section's own figures: in the order the text points at them, then the ones it never
 * mentions. A figure counts once.
 */
export function sectionFigureOrder(narrative: string, localIds: readonly string[]): string[] {
  const local = new Set(localIds);
  const order: string[] = [];
  const take = (id: string) => {
    if (local.has(id) && !order.includes(id)) order.push(id);
  };
  for (const paragraph of narrative.split(/\n\s*\n/)) {
    for (const id of figurePointers(paragraph)) take(id);
  }
  for (const id of localIds) take(id);
  return order;
}

/** Charts, screenshots, and images count as figures; videos, audio, and files count separately. */
export type FigureSeries = "figure" | "video" | "audio" | "file";

export interface FigureNumber {
  series: FigureSeries;
  no: number;
}

export function figureSeries(figure: Figure): FigureSeries {
  return figure.type === "media" && figure.asset.kind !== "image" ? figure.asset.kind : "figure";
}

/** Numbers every figure and data block of a report in reading order. */
export function figureNumbering(
  report: Pick<ReportDocument, "parts" | "block_placements" | "data_blocks" | "product_panel">,
): Map<string, FigureNumber> {
  const numbers = new Map<string, FigureNumber>();
  const counts: Record<FigureSeries, number> = { figure: 0, video: 0, audio: 0, file: 0 };
  for (const part of report.parts)
    for (const section of part.sections) {
      const series = new Map(
        section.figures.map((figure) => [figure.fig_id, figureSeries(figure)]),
      );
      const blocks = Object.entries(report.block_placements)
        .filter(
          ([id, at]) => at.part === part.id && at.section === section.id && report.data_blocks[id],
        )
        .map(([id]) => id);
      const local = [...section.figures.map((figure) => figure.fig_id), ...blocks];
      for (const id of sectionFigureOrder(section.narrative_md, local)) {
        if (numbers.has(id)) continue;
        const kind = series.get(id) ?? "figure";
        counts[kind] += 1;
        numbers.set(id, { series: kind, no: counts[kind] });
        if (id === PRODUCT_BLOCK_ID && hasStoreFigure(report.product_panel)) {
          counts.figure += 1;
          numbers.set(PRODUCT_STORES_ID, { series: "figure", no: counts.figure });
        }
      }
    }
  return numbers;
}

function collectIds(value: unknown, out: Set<string>): void {
  if (typeof value === "string") {
    if (EVIDENCE_ID_RE.test(value)) out.add(value);
  } else if (Array.isArray(value)) {
    for (const item of value) collectIds(item, out);
  }
}

/** Every evidence id used in a value, from structured fields and from citation clusters in text. */
export function evidenceRefs(value: unknown, out: Set<string> = new Set()): Set<string> {
  if (typeof value === "string") {
    for (const id of citedEvidence(value)) out.add(id);
  } else if (Array.isArray(value)) {
    for (const item of value) evidenceRefs(item, out);
  } else if (value && typeof value === "object") {
    for (const [key, item] of Object.entries(value)) {
      if (REF_KEYS.has(key) && (typeof item === "string" || Array.isArray(item))) {
        collectIds(item, out);
        // Arrays of objects under these names hold no ids themselves, but their text can cite.
        if (Array.isArray(item) && item.some((entry) => entry && typeof entry === "object"))
          evidenceRefs(item, out);
        continue;
      }
      evidenceRefs(item, out);
    }
  }
  return out;
}

/** Every figure id the text inside a value points at. */
export function figureRefs(value: unknown, out: Set<string> = new Set()): Set<string> {
  if (typeof value === "string") {
    for (const id of figurePointers(value)) out.add(id);
  } else if (Array.isArray(value)) {
    for (const item of value) figureRefs(item, out);
  } else if (value && typeof value === "object") {
    for (const item of Object.values(value)) figureRefs(item, out);
  }
  return out;
}

/** Keys of the revenue estimates a value points at. */
export function estimateRefs(value: unknown, out: Set<string> = new Set()): Set<string> {
  if (Array.isArray(value)) {
    for (const item of value) estimateRefs(item, out);
  } else if (value && typeof value === "object") {
    for (const [key, item] of Object.entries(value)) {
      if (key === "estimate_ref" && typeof item === "string" && item) out.add(item);
      else estimateRefs(item, out);
    }
  }
  return out;
}

/** Evidence behind a piece of content, including the evidence of the estimates it points at. */
export function contentEvidence(
  content: unknown,
  estimates: ReportDocument["estimates"],
): Set<string> {
  const out = evidenceRefs(content);
  for (const key of estimateRefs(content)) {
    const estimate = Object.hasOwn(estimates, key) ? estimates[key] : undefined;
    if (estimate) for (const id of estimate.refs) out.add(id);
  }
  return out;
}

export function byEvidenceNumber(a: string, b: string): number {
  return Number(a.slice(1)) - Number(b.slice(1));
}

export interface LedgerNumbering {
  /** Source id to number, for sources with a page. */
  numbers: Map<string, number>;
  /** Number of distinct numbers, that is, of pages readers can open. */
  total: number;
}

/** Sources with the same key are the same page to a reader and share a number. */
export function sourcePageKey(source: Pick<Source, "url" | "name">): string {
  return source.url ? `url:${source.url}` : `name:${source.name}`;
}

/**
 * Cited source ids in reading order: the overview (the introduction under the title, key facts from
 * left to right, the product brief or, without one, the one-page summary, then the rest of the
 * verdict), each chapter (the timeline
 * first in the chapter that carries it, then text, figures, and takeaway of each section, then
 * risks), and last `rest`, content that is not on any of these pages.
 */
export function readingOrder(
  report: ReportDocument,
  rest: unknown = report.estimates,
): string[] {
  const seen = new Set<string>();
  const visit = (content: unknown) => {
    for (const id of contentEvidence(content, report.estimates)) seen.add(id);
  };
  const { verdict, pattern, product_brief: brief } = report;
  visit(report.one_pager?.intro);
  visit(verdict.revenue);
  visit(verdict.key_numbers.monthly_visits);
  visit(verdict.top_dependency);
  visit(pattern);
  visit(verdict.key_numbers);
  visit(brief);
  if (!brief.narrative_md) visit(report.one_pager);
  visit(verdict);
  for (const part of report.parts) {
    if (part.sections.some((section) => section.id === report.history_section))
      visit(report.timeline);
    for (const section of part.sections) {
      const blocks = Object.entries(report.block_placements)
        .filter(([, at]) => at.part === part.id && at.section === section.id)
        .map(([id]) => report.data_blocks[id]);
      const { takeaway, ...body } = section;
      visit(body);
      visit(blocks);
      visit(takeaway);
    }
    visit(report.risks.filter((risk) => risk.part === part.id));
  }
  visit(rest);
  return [...seen];
}

/**
 * Numbers the sources of a whole report from 1, in reading order; sources nobody cites follow in
 * their stored order. A number leads to a page, so sources without one (`desk`) are skipped.
 */
export function ledgerNumbering(report: ReportDocument, rest?: unknown): LedgerNumbering {
  const byId = new Map(report.sources.map((source) => [source.id, source]));
  const pageNo = new Map<string, number>();
  const numbers = new Map<string, number>();
  const assign = (source: Source) => {
    if (source.visibility === "desk" || numbers.has(source.id)) return;
    const key = sourcePageKey(source);
    if (!pageNo.has(key)) pageNo.set(key, pageNo.size + 1);
    numbers.set(source.id, pageNo.get(key) as number);
  };
  for (const id of readingOrder(report, rest)) {
    const source = byId.get(id);
    if (source) assign(source);
  }
  for (const source of report.sources) assign(source);
  return { numbers, total: pageNo.size };
}

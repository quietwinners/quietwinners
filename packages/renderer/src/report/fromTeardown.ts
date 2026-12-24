// Turns a teardown an agent wrote into the view model of a report page. Teardowns saved by a
// reader's own agent, reports published in the same format, and teardowns on a self-hosted server
// all go through here, so the page never needs to know which of them it shows. What a teardown does
// not have stays empty.

import { codeBlocks } from "@quietwinners/core/markdown";

import { blockDrawable, isDataBlockId } from "./lib/blocks.js";
import { reportText } from "./lib/copy.js";
import { fieldsOf, listOf } from "./lib/fields.js";
import { type Lang, uiLocaleOf } from "./lib/langs.js";
import { type Panels, panelsOf } from "./lib/panels.js";
import {
  figurePointers,
  isEvidenceId,
  ledgerNumbering,
  PRODUCT_STORES_ID,
  sourcePageKey,
} from "./lib/refs.js";
import { REDDIT_HOST_RE } from "./lib/site.js";
import type { Ledger } from "./model.js";
import type {
  Chapter,
  ChapterKey,
  DataBlock,
  DependencyFact,
  Figure,
  FundingFact,
  GrowthPattern,
  LaunchFact,
  OnePager,
  ReportDocument,
  ReportEvidence,
  ReportGaps,
  RevenueFact,
  SavedDetails,
  Scorecard,
  Section,
  Source,
  TeamSizeFact,
  TimelineEvent,
  TractionFact,
  TrafficFact,
} from "./types.js";
import { CHAPTER_COPY, STARTER_PROMPT_SECTION } from "./vocab.js";

export interface TeardownChapter {
  key: string;
  title: string;
  subtitle?: string | null;
  sections: readonly {
    heading: string;
    body?: string | null;
    takeaway?: string | null;
  }[];
}

export interface TeardownFigure {
  id: string;
  chapter: string;
  title: string;
  takeaway?: string | null;
  /** Id of the data block this figure draws. */
  block?: string | null;
  /** Its rows as they were drafted, where a cell with words of others names the evidence. */
  rows?: unknown;
  /** What the references in its rows point at. */
  resolved?: unknown;
  /** The figure with its values filled in, ready to draw. A data block has none. */
  figure?: unknown;
}

export interface TeardownEvidence {
  id: string;
  kind: "quote" | "observation";
  quote: string | null;
  quote_lang: string | null;
  source_name: string | null;
  url: string | null;
  title: string | null;
  /** One of `Source["visibility"]`. Anything else counts as not said. */
  visibility: string | null;
  published_at: string | null;
  observed_at: string | null;
  /**
   * Whether the service collected it itself, for teardowns a reader's own agent saved: the rest is
   * from that agent. Left out, the page says nothing about it.
   */
  collected?: boolean;
}

/** Key facts of the overview. Facts left out are not shown. */
export interface TeardownFacts {
  revenue?: RevenueFact;
  monthly_visits?: TrafficFact;
  team_size?: TeamSizeFact;
  funding?: FundingFact;
  launch?: LaunchFact;
  traction?: TractionFact;
  pattern?: GrowthPattern;
  top_dependency?: DependencyFact;
}

export interface TeardownTimelineEvent {
  date?: string | null;
  timing_note?: string | null;
  kind: TimelineEvent["kind"];
  event: string;
  refs?: readonly string[];
  sources?: readonly string[];
}

export interface TeardownInput {
  site: string;
  /** Language the teardown is written in. */
  language: Lang;
  /** Research date, `YYYY-MM-DD`. */
  run_date: string;
  /** Title of the report. Without one the headline of the one-page summary is used. */
  title?: string | null;
  tagline?: string | null;
  opening_hook?: string | null;
  one_pager: Partial<Record<keyof OnePager, string>>;
  facts: TeardownFacts;
  scorecard: Scorecard;
  chapters: readonly TeardownChapter[];
  figures: readonly TeardownFigure[];
  /** Key moments shown at the top of the overview chapter (or first chapter if overview is absent). */
  timeline?: readonly TeardownTimelineEvent[];
  /** Data behind the block figures by block id, plus `refs`: evidence ids by block id. */
  data_blocks: Readonly<Record<string, unknown>>;
  evidence: readonly TeardownEvidence[];
  saved?: SavedDetails;
  gaps?: ReportGaps;
}

export interface TeardownReport {
  report: ReportDocument;
  ledger: Ledger;
  evidence: (evidenceRef: string) => ReportEvidence | undefined;
}

const NO_FACT = { status: "not_found", as_of: null, basis: "", refs: [] as string[] } as const;

export function teardownReport(input: TeardownInput): TeardownReport {
  const { one_pager: onePager, facts } = input;
  const summary: OnePager = {
    headline: onePager.headline?.trim() ?? "",
    ...(onePager.what_it_does ? { what_it_does: onePager.what_it_does } : {}),
    why_it_grew: onePager.why_it_grew ?? "",
    channels: onePager.channels ?? "",
    revenue: onePager.revenue ?? "",
    time_to_build: onePager.time_to_build ?? "",
    main_risk: onePager.main_risk ?? "",
  };
  const panels = panelsOf(input.data_blocks);
  const sources = input.evidence.map(sourceOf);
  const builtChapters = chaptersOf(input, panels);
  const timeline = timelineOf(input.timeline);
  const historyPart = timeline.length
    ? (builtChapters.parts.find((part) => part.id === "overview") ?? builtChapters.parts[0])
    : undefined;
  const report: ReportDocument = {
    domain: input.site,
    language: input.language,
    run_date: input.run_date,
    title: input.title?.trim() || summary.headline || input.site,
    tagline: input.tagline ?? "",
    opening_hook: input.opening_hook ?? "",
    product_brief: { narrative_md: "", refs: [] },
    verdict: {
      scale_label: "",
      key_numbers: {
        monthly_visits: facts.monthly_visits ?? { ...NO_FACT, visits: null, trend: null },
        launch: facts.launch ?? { date: null, refs: [] },
        team_size: facts.team_size ?? { ...NO_FACT, people: null },
        funding: facts.funding ?? { ...NO_FACT, stage: null, amount: null },
      },
      scorecard: input.scorecard,
      ...(facts.traction ? { traction: facts.traction } : {}),
      revenue: facts.revenue ?? { status: "not_found", models: [], amount: null, basis: "", refs: [] },
      pricing: { ...NO_FACT, free_plan: null, entry_kind: null, entry_price: null },
      top_dependency: facts.top_dependency ?? {
        status: "not_found",
        target: "",
        kind: null,
        exposure: "",
        basis: "",
        refs: [],
      },
    },
    pattern: facts.pattern ?? {
      growth_verified: "undeterminable",
      primary: { key: "", variant: "", definition: "", validated_at: null },
    },
    one_pager: summary,
    estimates: {},
    sources,
    risks: [],
    timeline,
    history_section: historyPart?.sections[0]?.id ?? "",
    ...panels,
    ...builtChapters,
    ...(input.saved ? { saved: input.saved } : {}),
    ...(input.gaps ? { gaps: input.gaps } : {}),
  };
  const lines = new Map(input.evidence.map((line) => [line.id, evidenceOf(line)]));
  return {
    report,
    ledger: { ...ledgerNumbering(report), titles: titlesOf(input.evidence, sources) },
    evidence: (evidenceRef) => lines.get(evidenceRef),
  };
}

// ---- Timeline ----

const TIMELINE_KINDS: ReadonlySet<string> = new Set<TimelineEvent["kind"]>([
  "identity",
  "product",
  "deal",
  "growth",
  "public",
]);

function timelineOf(items?: readonly TeardownTimelineEvent[]): TimelineEvent[] {
  if (!items?.length) return [];
  const out: TimelineEvent[] = [];
  for (const item of items) {
    if (!item || typeof item.event !== "string" || !item.event.trim()) continue;
    if (!TIMELINE_KINDS.has(item.kind)) continue;
    const date = typeof item.date === "string" ? item.date.trim() : "";
    const timingNote = typeof item.timing_note === "string" ? item.timing_note.trim() : "";
    if (!date && !timingNote) continue;
    const refs = [
      ...new Set(
        [...(item.refs ?? []), ...(item.sources ?? [])].filter(
          (id): id is string => typeof id === "string" && id.trim().length > 0,
        ),
      ),
    ];
    out.push({
      date,
      event: item.event.trim(),
      kind: item.kind,
      phase: "",
      timing_note: timingNote,
      sources: refs,
    });
  }
  return out;
}

// ---- Chapters and figures ----

const RESERVED_PAGES: ReadonlySet<string> = new Set(["cover", "appendix", "figures"]);

function isStandardChapter(key: string): key is ChapterKey {
  return Object.hasOwn(CHAPTER_COPY, key) && key !== "appendix";
}

/** Page of each chapter: its key, changed when that names another page or came up before. */
function pageKeys(chapters: readonly TeardownChapter[]): ChapterKey[] {
  const taken = new Set<string>(RESERVED_PAGES);
  return chapters.map(({ key }) => {
    const base = RESERVED_PAGES.has(key) ? `ch-${key}` : key;
    let page = base;
    for (let n = 2; taken.has(page); n += 1) page = `${base}-${n}`;
    taken.add(page);
    return page as ChapterKey;
  });
}

/**
 * Places every figure and splits the chapters into pages. A figure goes to the first section of its
 * chapter that points at it, or to that chapter's last section; figures without a chapter share a
 * page of their own at the end. Figures with nothing to draw are left out, along with the marks
 * that point at them.
 */
function chaptersOf(
  { chapters, figures, data_blocks: blocks, evidence, language }: TeardownInput,
  panels: Panels,
): Pick<ReportDocument, "parts" | "block_placements" | "data_blocks"> {
  const locale = uiLocaleOf(language);
  const pages = pageKeys(chapters);
  const ids = figureIds(figures);
  const quotes = new Map(
    evidence.flatMap(({ id, kind, url }) => (kind === "quote" ? [[id, url] as const] : [])),
  );
  const blockRefs = fieldsOf(blocks.refs);
  const placements: Record<string, { part: ChapterKey; section: string }> = {};
  const dataBlocks: Record<string, DataBlock> = {};

  const parts = chapters.map((chapter, c): Chapter => {
    const id = pages[c] as ChapterKey;
    const starter =
      id === "build"
        ? chapter.sections.findIndex(({ body }) => codeBlocks(body ?? "").length > 0)
        : -1;
    const sections = chapter.sections.map(
      (section, s): Section => ({
        id: s === starter ? STARTER_PROMPT_SECTION : `${id}-s${s + 1}`,
        headline: section.heading,
        narrative_md: repoint(section.body ?? "", ids),
        figures: [],
        takeaway: repoint(section.takeaway ?? "", ids),
      }),
    );
    const { title, subtitle } = chapter;
    if (!isStandardChapter(id)) return { id, name: title, title: subtitle ?? "", sections };
    // A standard chapter goes by its fixed name, so its own name is only worth keeping when it
    // says something else
    const conclusion = subtitle?.trim() || (title === CHAPTER_COPY[id].name[locale] ? "" : title);
    return { id, title: conclusion, sections };
  });

  const homeless: Section = {
    id: "figures-s1",
    headline: "",
    narrative_md: "",
    figures: [],
    takeaway: "",
  };
  const homeOf = (figure: TeardownFigure): { part: ChapterKey; section: Section } => {
    const c = chapters.findIndex((chapter) => chapter.key === figure.chapter);
    const part = parts[c];
    const at = chapters[c]?.sections.findIndex(({ body }) =>
      figurePointers(body ?? "").includes(figure.id),
    );
    const section = part?.sections[at ?? -1] ?? part?.sections.at(-1);
    return part && section
      ? { part: part.id, section }
      : { part: "figures" as ChapterKey, section: homeless };
  };
  let rest = false;
  for (const figure of figures) {
    const { block } = figure;
    const takeaway = figure.takeaway?.trim();
    const drawn = block ? null : drawnFigure(figure, ids.get(figure.id) as string, quotes);
    if (!drawn && !(block && isDataBlockId(block) && blockDrawable(block, panels))) continue;
    if (block && dataBlocks[block]) continue;
    const { part, section } = homeOf(figure);
    rest ||= section === homeless;
    if (drawn) {
      section.figures.push(takeaway ? { ...drawn, takeaway } : drawn);
    } else if (block) {
      placements[block] = { part, section: section.id };
      dataBlocks[block] = {
        refs: listOf<string>(blockRefs?.[block]),
        ...(figure.title.trim() ? { title: figure.title } : {}),
        ...(takeaway ? { takeaway } : {}),
      };
    }
  }
  if (rest)
    parts.push({
      id: "figures" as ChapterKey,
      name: reportText(locale)("Other figures"),
      title: "",
      sections: [homeless],
    });
  return { parts, block_placements: placements, data_blocks: dataBlocks };
}

/** Id of every figure on the page: data blocks go by the id of the block, others keep their own. */
function figureIds(figures: readonly TeardownFigure[]): Map<string, string> {
  const own = new Set(figures.flatMap(({ id, block }) => (block ? [] : [id])));
  return new Map(
    figures.map(({ id, block }) => {
      if (block) return [id, block];
      let page = id;
      if (isDataBlockId(id) || id === PRODUCT_STORES_ID)
        do page = `fig-${page}`;
        while (own.has(page));
      return [id, page];
    }),
  );
}

const FIGURE_MARK_RE = /\[fig:([a-z0-9][a-z0-9-]*)\]/g;

function repoint(text: string, ids: ReadonlyMap<string, string>): string {
  return text.replace(FIGURE_MARK_RE, (mark, id: string) => {
    const page = ids.get(id);
    return page === undefined ? mark : `[fig:${page}]`;
  });
}

// Kinds of figures a teardown can hold once its values are filled in
const DRAWN_TYPES: ReadonlySet<string> = new Set<Figure["type"]>([
  "kpis",
  "bars",
  "line",
  "share",
  "change",
  "calc",
  "table",
  "quotes",
  "build_plan",
  "bull_bear",
  "screenshot",
  "media",
]);

/** The finished figure under its id on the page, or null when it cannot be drawn. */
function drawnFigure(
  { figure: finished, rows, resolved, title }: TeardownFigure,
  id: string,
  quotes: ReadonlyMap<string, string | null>,
): Figure | null {
  const fields = fieldsOf(finished);
  if (!fields || typeof fields.type !== "string" || !DRAWN_TYPES.has(fields.type)) return null;
  const figure = { ...fields, fig_id: id } as unknown as Figure;
  if (figure.type === "screenshot" || figure.type === "media")
    return typeof fieldsOf(figure.asset)?.path === "string" ? figure : null;
  if (figure.type === "table")
    return { ...figure, quoted: quotedCells(rows, quotes), cell_sources: cellSources(resolved) };
  if (figure.type !== "calc") return figure;
  // A calculation of one row is named after the figure, whose title says it already
  const [row, ...more] = figure.rows;
  return row && !more.length && row.name === title
    ? { ...figure, rows: [{ ...row, name: "" }] }
    : figure;
}

/**
 * Cells of a finished table that show a quote, by the rows of its draft. `quotes` are the pages of the
 * quotes by evidence ID. Posts on Reddit are left out: they are Markdown there, and on the quote cards.
 */
function quotedCells(
  rows: unknown,
  quotes: ReadonlyMap<string, string | null>,
): [number, number][] {
  if (!Array.isArray(rows)) return [];
  return rows.flatMap((row: unknown, r) => {
    const cells = fieldsOf(row)?.cells;
    if (!Array.isArray(cells)) return [];
    return cells.flatMap((cell: unknown, c): [number, number][] => {
      const ref = fieldsOf(cell)?.ref;
      if (typeof ref !== "string" || !quotes.has(ref)) return [];
      const markdown = REDDIT_HOST_RE.test(hostOf(quotes.get(ref) ?? null) ?? "");
      // The label of the row stands in the first column
      return markdown ? [] : [[r, c + 1]];
    });
  });
}

/** What the cells of a finished table cite themselves, by the references of its draft. */
function cellSources(resolved: unknown): [number, number, string[]][] {
  const rows = fieldsOf(resolved)?.cells;
  if (!Array.isArray(rows)) return [];
  return rows.flatMap((row: unknown, r) =>
    Array.isArray(row)
      ? row.flatMap((cell: unknown, c): [number, number, string[]][] => {
          const source = fieldsOf(cell)?.source;
          // The label of the row stands in the first column
          return typeof source === "string" && isEvidenceId(source) ? [[r, c + 1, [source]]] : [];
        })
      : [],
  );
}

// ---- Sources ----

/** An address as browsers write it, so that two spellings of one page count as one page. */
function pageUrl(url: string | null): string | null {
  if (!url) return null;
  try {
    return new URL(url).href;
  } catch {
    return url;
  }
}

function hostOf(url: string | null): string | null {
  if (!url) return null;
  try {
    return new URL(url).hostname.replace(/^www\./, "") || null;
  } catch {
    return null;
  }
}

const VISIBILITIES: ReadonlySet<string | null> = new Set<Source["visibility"]>([
  "public",
  "signed_in",
  "archive",
  "desk",
]);

function sourceOf(line: TeardownEvidence): Source {
  const desk = line.visibility === "desk";
  return {
    id: line.id,
    evidence_ref: line.id,
    visibility: VISIBILITIES.has(line.visibility) ? (line.visibility as Source["visibility"]) : null,
    name: line.source_name || (desk ? "" : (hostOf(line.url) ?? "")),
    url: desk ? null : pageUrl(line.url),
    fetched_at: line.observed_at ?? "",
    published_at: line.published_at,
  };
}

/**
 * Titles of pages by source id. What an agent calls its own test or a screenshot is no title of the
 * page, so it only counts where no quote from that page has one.
 */
function titlesOf(
  lines: readonly TeardownEvidence[],
  sources: readonly Source[],
): Map<string, string> {
  const titled = lines.flatMap(({ id, kind, title }, i) => {
    const source = sources[i] as Source;
    return title && source.visibility !== "desk"
      ? [{ id, title, quoted: kind === "quote", page: sourcePageKey(source) }]
      : [];
  });
  const quoted = new Set(titled.filter((line) => line.quoted).map(({ page }) => page));
  return new Map(
    titled.filter((line) => line.quoted || !quoted.has(line.page)).map(({ id, title }) => [id, title]),
  );
}

function evidenceOf(line: TeardownEvidence): ReportEvidence {
  return {
    kind: line.kind,
    quote: line.quote,
    quote_lang: line.quote_lang,
    verbatim: line.kind === "quote",
    title: line.title,
    author: null,
    url: line.url,
    published_at: line.published_at,
    as_of: null,
    lookup_status: null,
    operator_relation: null,
    ...(line.collected === undefined ? {} : { collected: line.collected }),
  };
}

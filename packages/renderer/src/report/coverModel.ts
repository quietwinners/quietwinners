// Functions behind the overview and the rail: headings of sections, key facts, scores, source
// numbers, and how numbers and dates are written. No React. They are apart from model.ts, so that a
// page that needs only these does not load what lays out figures and chapters.

import { reportText } from "./lib/copy.js";
import {
  formatCompact,
  formatDate as writeDate,
  formatDecimal,
  formatList,
  formatMoney as formatAmount,
  formatMonthDay,
  formatPercent,
  formatRevenue,
  fractionDigits,
} from "./lib/format.js";
import type { Lang } from "./lib/langs.js";
import {
  citedEvidence,
  figureNumbering,
  type FigureSeries,
  PRODUCT_BLOCK_ID,
  PRODUCT_STORES_ID,
} from "./lib/refs.js";
import { scoreMean } from "./lib/scores.js";
import { TEXT_WIDTHS, type TextSlot } from "./lib/textWidths.js";
import { joinUnit, unitFormat, unitSuffix } from "./lib/units.js";
import type {
  Chapter,
  ChapterKey,
  Figure,
  FigureStatus,
  FundingFact,
  LaunchFact,
  PeopleRange,
  Per,
  ReportDocument,
  Score,
  Section,
  TrafficBlockId,
  Unit,
} from "./types.js";
import type { ReportLocale, ScoreKey } from "./vocab.js";

// A cluster of citations in the text, [e1] or [e1, e2], in the grammar of lib/refs.ts
const CITE_CLUSTER = String.raw`\[(e[1-9][0-9]*(?:[\s,\uff0c\u3001]+e[1-9][0-9]*)*)\]`;
export const CITE_CLUSTER_RE = new RegExp(CITE_CLUSTER, "g");

const NBSP = "\u00a0";

// The white space before a citation is matched as well. A word joiner (U+2060, no width) replaces
// it and keeps the number on the line of the word before it. Footnote marks use it too.
export const CITE_WITH_SPACE_RE = new RegExp(String.raw`[ \t]*${CITE_CLUSTER}`, "g");
export const WORD_JOINER = "\u2060";

/** A piece of a product brief: text in some form, or the source numbers of one citation cluster. */
export type BriefRun =
  { kind: "text" | "code" | "strong" | "em"; text: string } | { kind: "cite"; nos: number[] };

// A backslash before ASCII punctuation is not printed, and the character after it starts no markup
const ESCAPED = String.raw`\\([!-/:-@[-\x60{-~])`;
// An escape, `code`, **bold**, or *italics* (asterisks right at the words), whichever comes first
const BRIEF_INLINE_RE = new RegExp(
  String.raw`${ESCAPED}|\x60([^\x60]+)\x60|\*\*([^*\s](?:[^*]*[^*\s])?)\*\*|\*([^*\s](?:[^*]*[^*\s])?)\*`,
  "g",
);
const ESCAPED_RE = new RegExp(ESCAPED, "g");

function inlineRuns(text: string): BriefRun[] {
  // Soft line breaks stay, without the white space around them; browsers print them as spaces
  const flat = text.replace(/[ \t]*\n[ \t]*/g, "\n");
  const runs: BriefRun[] = [];
  let last = 0;
  for (const match of flat.matchAll(BRIEF_INLINE_RE)) {
    const at = match.index ?? 0;
    if (at > last) runs.push({ kind: "text", text: flat.slice(last, at) });
    if (match[1] !== undefined) runs.push({ kind: "text", text: match[1] });
    // Backslashes in code are printed as they are
    else if (match[2] !== undefined) runs.push({ kind: "code", text: match[2] });
    else if (match[3] !== undefined)
      runs.push({ kind: "strong", text: match[3].replace(ESCAPED_RE, "$1") });
    else runs.push({ kind: "em", text: (match[4] ?? "").replace(ESCAPED_RE, "$1") });
    last = at + match[0].length;
  }
  if (last < flat.length) runs.push({ kind: "text", text: flat.slice(last) });
  return runs;
}

/**
 * Splits a product brief into paragraphs and pieces, for pages that do without a Markdown renderer.
 * It knows what briefs use: paragraphs, escapes, code, bold, and italics. Anything else is printed
 * as written. Citations become source numbers by the rules of `linkCitations`: sources without a
 * number are dropped, and a number that two neighboring clusters on a line share stays only at the
 * second. The caller puts the word joiner in front of them.
 */
export function briefParagraphs(
  markdown: string,
  numbers: ReadonlyMap<string, number>,
): BriefRun[][] {
  return markdown
    .split(/\n[ \t]*\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean)
    .map((paragraph) => {
      const clusters = [...paragraph.matchAll(CITE_WITH_SPACE_RE)].map((match) => ({
        start: match.index ?? 0,
        end: (match.index ?? 0) + match[0].length,
        nos: citeGroups(citedEvidence(match[0]), numbers).map((group) => group.no),
      }));
      clusters.forEach((cluster, index) => {
        const prev = clusters[index - 1];
        if (!prev || paragraph.slice(prev.end, cluster.start).includes("\n")) return;
        prev.nos = prev.nos.filter((no) => !cluster.nos.includes(no));
      });
      const runs: BriefRun[] = [];
      let last = 0;
      for (const cluster of clusters) {
        runs.push(...inlineRuns(paragraph.slice(last, cluster.start)));
        if (cluster.nos.length) runs.push({ kind: "cite", nos: cluster.nos });
        last = cluster.end;
      }
      runs.push(...inlineRuns(paragraph.slice(last)));
      return runs;
    });
}

/** A source number and the sources it stands for here. Sources on the same page share a number. */
export interface CiteGroup {
  no: number;
  ids: string[];
}

/** Groups sources by number, in the order the numbers first come up. Drops sources without one. */
export function citeGroupsInOrder(
  ids: Iterable<string>,
  numbers: ReadonlyMap<string, number>,
): CiteGroup[] {
  const groups = new Map<number, string[]>();
  for (const id of ids) {
    const no = numbers.get(id);
    if (no === undefined) continue;
    const group = groups.get(no) ?? [];
    if (!group.includes(id)) group.push(id);
    groups.set(no, group);
  }
  return [...groups].map(([no, group]) => ({ no, ids: group }));
}

/** Groups sources by number, lowest first. */
export function citeGroups(
  ids: Iterable<string>,
  numbers: ReadonlyMap<string, number>,
): CiteGroup[] {
  return citeGroupsInOrder(ids, numbers).sort((a, b) => a.no - b.no);
}

/** Where a figure or data block is, so that text elsewhere in the report can point at it. */
export interface FigureLocation {
  id: string;
  title: string;
  chapter: ChapterKey;
  section: string;
  /** Figure number, counted through the whole report in reading order. */
  no: number;
  /** What the number counts: figures, or videos, audio, and files, each counted on their own. */
  series: FigureSeries;
  kind: "figure" | "block";
  /** Type of the figure, which picks its icon. Null for data blocks, which go by their id. */
  form: Figure["type"] | null;
}

export function figureIndex(report: ReportDocument): Map<string, FigureLocation> {
  const index = new Map<string, FigureLocation>();
  const numbers = figureNumbering(report);
  for (const part of report.parts)
    for (const section of part.sections)
      for (const figure of section.figures)
        index.set(figure.fig_id, {
          id: figure.fig_id,
          title: figure.title,
          chapter: part.id,
          section: section.id,
          no: numbers.get(figure.fig_id)?.no ?? 0,
          series: numbers.get(figure.fig_id)?.series ?? "figure",
          kind: "figure",
          form: figure.type,
        });
  for (const [id, placement] of Object.entries(report.block_placements)) {
    if (!report.data_blocks[id] || index.has(id)) continue;
    // A block without a title of its own is titled by its kind and language (dataBlockTitle)
    index.set(id, {
      id,
      title: report.data_blocks[id]?.title ?? "",
      chapter: placement.part,
      section: placement.section,
      no: numbers.get(id)?.no ?? 0,
      series: "figure",
      kind: "block",
      form: null,
    });
  }
  // Store listings that are a figure of their own follow right after the product block
  const stores = numbers.get(PRODUCT_STORES_ID);
  const product = index.get(PRODUCT_BLOCK_ID);
  if (stores && product)
    index.set(PRODUCT_STORES_ID, {
      ...product,
      id: PRODUCT_STORES_ID,
      title: "",
      no: stores.no,
    });
  return index;
}

/** Heading of a section, and the smaller line below it, if any. */
export interface SectionHeading {
  title: string;
  subtitle: string | null;
}

// Headings count as the same when only case, white space, or full-width forms differ
const headingKey = (text: string) =>
  text.normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase();

/**
 * Heading of a section. A role brings a fixed one, and the section's own headline moves to the line
 * below, unless it is empty or says the same. Without a role the headline is the heading.
 */
export function sectionHeading(
  section: Pick<Section, "headline" | "role">,
  locale: ReportLocale,
): SectionHeading {
  if (section.role === undefined) return { title: section.headline, subtitle: null };
  const title = reportText(locale)(`sectionRole.${section.role}`);
  const subtitle = section.headline.trim();
  return {
    title,
    subtitle: subtitle && headingKey(subtitle) !== headingKey(title) ? subtitle : null,
  };
}

/**
 * Titles for the sections of a chapter in the rail, in the same order. A section with a role goes
 * by its short fixed heading; when several share a role, their headlines follow to tell them apart.
 */
export function sectionNavTitles(
  sections: readonly Pick<Section, "headline" | "role">[],
  locale: ReportLocale,
): string[] {
  const t = reportText(locale);
  const counts = new Map<Section["role"], number>();
  for (const { role } of sections)
    if (role !== undefined) counts.set(role, (counts.get(role) ?? 0) + 1);
  return sections.map((section) => {
    const { title, subtitle } = sectionHeading(section, locale);
    return subtitle !== null && (counts.get(section.role) ?? 0) > 1
      ? t("{title} · {subtitle}", { title, subtitle })
      : title;
  });
}

/** Sections listed in a chapter's outline. One without a heading, such as loose figures, is not. */
export function outlineSections(part: Pick<Chapter, "sections"> | undefined): Section[] {
  return (part?.sections ?? []).filter(({ headline, role }) => role !== undefined || headline.trim());
}

/** The score of a chapter. Each dimension belongs to one chapter, but not every chapter has one. */
export function scoreForChapter(
  report: ReportDocument,
  chapter: ChapterKey,
): { key: ScoreKey; score: Score } | null {
  for (const [key, score] of Object.entries(report.verdict.scorecard) as [ScoreKey, Score][])
    if (score.part === chapter) return { key, score };
  return null;
}

/** Scored dimensions in chapter order; those whose chapter is not in the report come last. */
export function scoredDimensions(report: ReportDocument): { key: ScoreKey; score: Score }[] {
  const inChapters = report.parts.flatMap((part) => scoreForChapter(report, part.id) ?? []);
  const rest = (Object.entries(report.verdict.scorecard) as [ScoreKey, Score][])
    .filter(([key]) => !inChapters.some((found) => found.key === key))
    .map(([key, score]) => ({ key, score }));
  return [...inChapters, ...rest];
}

/** The rank as a whole number from 1 to 5, or null when there is no score. */
export function rankOf(score: Pick<Score, "rank">): 1 | 2 | 3 | 4 | 5 | null {
  const { rank } = score;
  return rank !== null && Number.isInteger(rank) && rank >= 1 && rank <= 5
    ? (rank as 1 | 2 | 3 | 4 | 5)
    : null;
}

/**
 * Score drawn as stars and on the radar: the mean of the scoring rounds, the same numbers the Indie
 * score is made of. `rank` picks the level and its text; it is the rank closest to that mean among
 * those a round gave. Null without a score.
 */
export function scoreValue(score: Pick<Score, "rank" | "samples">): number | null {
  const rank = rankOf(score);
  if (rank === null) return null;
  const mean = scoreMean(score);
  return mean !== null && Number.isFinite(mean) && mean >= 1 && mean <= 5 ? mean : rank;
}

/** A mean score for screen readers, with one decimal at most: "3.8", "4". */
export function scoreNumber(value: number, locale: ReportLocale): string {
  return formatDecimal(value, locale, 1);
}

/** Where a dimension without a score sits on the radar: halfway out. A placeholder, not a score. */
export const RADAR_MISSING_AT = 2.5;

/**
 * Shape of the radar. An edge next to a missing score is drawn dashed (`missing`). `area` lists the
 * axes to fill between: only those with a score, and at least three. The fill cuts straight past a
 * gap, so that it does not look like a zero or a middling score.
 */
export function radarShape(ranks: readonly (number | null)[]): {
  points: { value: number; missing: boolean }[];
  edges: { from: number; to: number; missing: boolean }[];
  area: number[];
} {
  const points = ranks.map((rank) => ({ value: rank ?? RADAR_MISSING_AT, missing: rank === null }));
  if (ranks.length < 3) return { points, edges: [], area: [] };
  const edges = ranks.map((rank, from) => {
    const to = (from + 1) % ranks.length;
    return { from, to, missing: rank === null || ranks[to] === null };
  });
  const scored = ranks.flatMap((rank, index) => (rank === null ? [] : [index]));
  return { points, edges, area: scored.length >= 3 ? scored : [] };
}

// ---- Numbers in figures ----
// A report keeps value, unit, qualifier, and currency apart; how they are written is decided here

/** Characters that take a full em: Han, kana, Hangul, and full-width forms. */
function isWide(char: string): boolean {
  const code = char.codePointAt(0) ?? 0;
  return TEXT_WIDTHS.wideRanges.some(([from, to]) => code >= from && code <= to);
}

/** Width of a text in columns: two for each full-width character, one for any other. */
export function textWidth(text: string): number {
  let width = 0;
  for (const char of text) width += isWide(char) ? 2 : 1;
  return width;
}

/** Estimated width of a title in ems, from the average character widths of its slot and language. */
export function slotEm(text: string, slot: TextSlot, lang: Lang): number {
  let wide = 0;
  let narrow = 0;
  for (const char of text) {
    if (isWide(char)) wide += 1;
    else narrow += 1;
  }
  return wide * TEXT_WIDTHS.wideEm + narrow * TEXT_WIDTHS.narrowEm[slot][lang];
}

/**
 * Two styles for numbers. `chart`, for labels, axes, and tooltips, is compact from ten thousand on
 * ("12K"). `card` is written in full up to a million ("$20,504") and compact from there, with up to
 * two decimals ("130.35M").
 */
export type NumberStyle = "chart" | "card";

const COMPACT_FROM: Record<NumberStyle, number> = { chart: 10_000, card: 1_000_000 };

/** A number in one of the two styles, or an amount in `currency`: "$270", "$716.40", "$1.2M". */
export function formatNumber(
  value: number,
  locale: ReportLocale,
  currency?: string,
  style: NumberStyle = "chart",
): string {
  if (Math.abs(value) < COMPACT_FROM[style])
    return currency ? formatAmount(value, currency, locale, true) : formatDecimal(value, locale);
  return formatCompact(value, locale, { precise: style === "card", currency });
}

/** What a number in a figure counts. Amounts of money come with a currency. */
export interface Quantity {
  unit: Unit;
  per?: Per;
  currency?: string;
}

/** A number and its unit apart, as they are set in different sizes. "%" is part of the number. */
export interface AmountText {
  number: string;
  unit: string;
}

/**
 * Rounds an amount the way revenue is rounded (`revenueText`): `down` for estimates, `nearest` for
 * verified and self-reported ones. `false` writes it like any other number.
 */
export type RevenueRounding = "down" | "nearest" | false;

export function amountText(
  { value, high, unit, per, currency }: { value: number; high?: number } & Quantity,
  locale: ReportLocale,
  style: NumberStyle = "chart",
  revenue: RevenueRounding = false,
): AmountText {
  const format = unitFormat(unit);
  if (format === "percent") {
    // In a range the percent sign is written once, at the upper end
    const percent = (n: number) => formatPercent(n, locale, fractionDigits(n));
    const number =
      high === undefined ? percent(value) : `${formatDecimal(value, locale)}–${percent(high)}`;
    return { number, unit: "" };
  }
  // Bars that name the currency once, above them, pass their amounts as plain numbers
  const one = (n: number) =>
    revenue && (format === "money" || unit === "number")
      ? revenueText(n, locale, format === "money" ? currency : undefined, revenue === "down")
      : formatNumber(n, locale, format === "money" ? currency : undefined, style);
  const number = high === undefined ? one(value) : `${one(value)}–${one(high)}`;
  // The plural of a range depends on both of its ends
  return {
    number,
    unit:
      high === undefined
        ? unitSuffix(unit, per, value, locale)
        : unitSuffix(unit, per, high, locale, value),
  };
}

/** Number and unit in one string, set apart as the unit needs it (`joinUnit`). */
export function joinAmount({ number, unit }: AmountText): string {
  return joinUnit(number, unit);
}

/** The data block with monthly visits, channels, and countries, drawn from `stats`. */
export const TRAFFIC_BLOCK_ID: TrafficBlockId = "traffic-block";

/** Footnote marks, handed out in reading order. Only the key facts can need all three. */
export const FOOTNOTE_MARKS = ["*", "†", "‡"] as const;

/** How a figure notes its statuses: `whole` when its numbers share one, else a mark for each. */
export interface FootnoteLayout<T extends string> {
  whole?: T;
  marks: ReadonlyMap<T, string>;
}

/** Key facts more than this many months older than the research say which month they are from. */
export const STALE_MONTHS = 6;

/**
 * Whether a date is more than STALE_MONTHS before the research. A year alone counts as its
 * December, so that no figure is called old by mistake.
 */
export function isStale(date: string | null | undefined, runDate: string): boolean {
  const at = monthIndex(date, 12);
  const run = monthIndex(runDate, 1);
  return at !== null && run !== null && run - at > STALE_MONTHS;
}

function monthIndex(value: string | null | undefined, missingMonth: number): number | null {
  const match = /^(\d{4})(?:-(\d{2}))?/.exec(value ?? "");
  if (!match) return null;
  return Number(match[1]) * 12 + (match[2] ? Number(match[2]) : missingMonth) - 1;
}

/**
 * Status of a key fact: one of those that figures have, or `inferred` for a growth engine that the
 * evidence points to without proving how many visits it brings.
 */
export type FactMarkStatus = FigureStatus | "inferred";

const FACT_MARKED: ReadonlySet<string> = new Set<FactMarkStatus>([
  "self_reported",
  "estimated",
  "inferred",
]);

function isFactMarked(status: string | undefined): status is FactMarkStatus {
  return status !== undefined && FACT_MARKED.has(status);
}

/**
 * Marks for the key facts, for every status but verified. Facts that all share a status are marked
 * one by one as well: unlike a figure, they have no title to carry a mark for all of them.
 */
export function factMarks(
  statuses: readonly (string | undefined)[],
): FootnoteLayout<FactMarkStatus> {
  const marks = new Map<FactMarkStatus, string>();
  for (const status of statuses)
    if (isFactMarked(status) && !marks.has(status))
      marks.set(status, FOOTNOTE_MARKS[marks.size] ?? FOOTNOTE_MARKS[0]);
  return { marks };
}

/** Footnote that explains the marks. One mark alone is worded as a sentence in some languages. */
export function footLine(
  parts: readonly { mark: string; text: string }[],
  locale: ReportLocale,
): string | undefined {
  const [only] = parts;
  if (!only) return undefined;
  const t = reportText(locale);
  return parts.length === 1
    ? t("footnote.one", { mark: only.mark, text: only.text })
    : parts.map(({ mark, text }) => `${mark} ${text}`).join(t("footnote.join"));
}

// Width in ems of a Chinese character, at the least
const WIDE_EM = 1.02;

// Rounded up to hundredths, but without the floating-point error first: 0.4 + 0.65 + 0.65 adds up to
// 1.7000000000000002, which must not become 1.71
const roundEm = (em: number) => Math.ceil(Math.round(em * 1e6) / 1e4) / 100;

/**
 * Estimated width of a key fact in ems. The widest value of a row sets the type size of all of
 * them, and it would wrap if its width were underestimated. So the factors are a little above what
 * the semibold tabular figures measure: digits and $ 0.64, slash 0.35, M 0.88, m 0.87, mark 0.38,
 * and Chinese 1.01 to 1.02, as Apple's font spaces it wider the smaller it is. These are from Chinese
 * pages, where letter spacing is not tightened.
 */
export function factEm(value: string, marked: boolean): number {
  let em = marked ? 0.4 : 0;
  for (const char of value) {
    if (textWidth(char) === 2) em += WIDE_EM;
    else if (char === "/") em += 0.4;
    else if (/[\s.,:;'|!]/.test(char)) em += 0.3;
    else if (/[Mm]/.test(char)) em += 0.9;
    else if (/[A-Z]/.test(char)) em += 0.8;
    else em += 0.65;
  }
  return roundEm(em);
}

// Widths of the letters in a host name, a little above what each measures in the semibold face at 15
// to 21px; the face is set wider there than at large sizes
const HOST_WIDTHS: readonly (readonly [RegExp, number])[] = [
  [/[ijl]/, 0.27],
  [/[ft.]/, 0.36],
  [/[r-]/, 0.47],
  [/[acekvxyzs]/, 0.59],
  [/[bdghnopqu]/, 0.63],
  [/[0-9]/, 0.67],
  [/w/, 0.84],
  [/m/, 0.9],
];

/** Estimated width of a host name in ems, which sets its type size in the rail. */
export function hostEm(host: string): number {
  let em = 0;
  for (const char of host)
    em += HOST_WIDTHS.find(([re]) => re.test(char))?.[1] ?? WIDE_EM;
  return roundEm(em);
}

/**
 * Direction of a change in visits, and its size unless it is within 10% either way. From twofold
 * on, some languages write a multiple ("4.2x") and others keep the percentage (`visits.changeUp`).
 */
export function visitsChangeAmount(
  ratio: number,
  locale: ReportLocale,
): { dir: "up" | "flat" | "down"; amount: string | null } {
  if (ratio > 0.9 && ratio < 1.1) return { dir: "flat", amount: null };
  const dir = ratio >= 1.1 ? "up" : "down";
  const percent = formatPercent(Math.round(Math.abs(ratio - 1) * 100), locale, 0);
  if (dir === "down") return { dir, amount: percent };
  const times = formatDecimal(ratio < 10 ? Number(ratio.toFixed(1)) : Math.round(ratio), locale, 1);
  const style = ratio >= 2 ? "multiple" : "percent";
  return { dir, amount: reportText(locale)("visits.changeUp", { style, times, percent }) };
}

// ---- Key facts ----

/** An amount of revenue, rounded as in headlines: without cents, and estimates always down. */
export function revenueText(
  value: number,
  locale: ReportLocale,
  currency: string | undefined,
  estimated: boolean,
): string {
  return formatRevenue(value, locale, { currency, down: estimated });
}

/** Monthly visits in compact form: "8.4M", "190K". */
export function visitsValue(visits: number, locale: ReportLocale): string {
  return compactNumber(visits, locale);
}

/** Team size: "1 person", "about 20 people", "at least 30 people", or a range. */
export function teamValue(people: PeopleRange, locale: ReportLocale): string {
  const t = reportText(locale);
  const range = people.max !== null && people.max !== people.min;
  const text = joinAmount(
    amountText(
      { value: people.min, high: range ? (people.max ?? undefined) : undefined, unit: "people" },
      locale,
      "card",
    ),
  );
  const word =
    people.max === null ? t("qualifier.at_least") : people.about ? t("qualifier.about") : "";
  return word ? `${word} ${text}` : text;
}

/**
 * The latest round of funding and its amount: "Seed, $52M". Funding that is not told as a stage is
 * given in the report's own words, which may be empty.
 */
export function fundingValue(
  { stage, amount, text = "" }: Pick<FundingFact, "stage" | "amount" | "text">,
  locale: ReportLocale,
): string {
  if (stage === null) return text;
  const t = reportText(locale);
  const name = t(`fundingStage.${stage}`);
  if (!amount) return name;
  const money = formatNumber(amount.value, locale, amount.currency, "card");
  const word = t(`qualifier.${amount.qualifier}`);
  return t("funding.round", { stage: name, amount: word ? `${word} ${money}` : money });
}

/** Launch date, no more precise than the month ("Jul 2026"). Empty when it is unknown. */
export function launchValue({ date }: Pick<LaunchFact, "date">, locale: ReportLocale): string {
  return date === null ? "" : formatDate(date.slice(0, 7), locale);
}

/** Sentence with the launch date, as precise as it is known. Empty when it is unknown. */
export function launchBasis({ date }: Pick<LaunchFact, "date">, locale: ReportLocale): string {
  return date === null
    ? ""
    : reportText(locale)("launch.basis", { date: formatDate(date, locale) });
}

/**
 * Estimated width of a line of text in px. Titles (`at`) use the averages of their typeface. Text
 * in figures counts 0.55 em for a narrow character, where Inter measures 0.50 to 0.53: better a
 * figure that is a step too wide than a cramped one.
 */
export function textPx(text: string, size: number, at?: { slot: TextSlot; lang: Lang }): number {
  if (at) return Math.ceil(slotEm(text, at.slot, at.lang) * size);
  const count = [...text].length;
  const wide = textWidth(text) - count;
  return Math.ceil(wide * size + (count - wide) * size * 0.55);
}

// Chinese report titles on wide screens (cover.css) are 44px and at most 18em wide. The text column
// is about 681px wide at a viewport of 1024px, and from 1280px on wider than those 18em (792px).
// Widths are estimates, so both limits leave some room.
const ZH_TITLE_FONT = 44;
const ZH_TITLE_ROOM_1024 = 660;
const ZH_TITLE_ROOM_1280 = 770;
// A space between Latin letters or digits: "App Store", "Top 10"
const LATIN_GAP_RE = /(?<=[\p{Script=Latin}\p{Nd}]) +(?=[\p{Script=Latin}\p{Nd}])/gu;
// A space between a number and Han after it, which is its unit or counter: no line breaks here
const NUMBER_UNIT_GAP_RE = /(?<=\p{Nd}[%‰+×★]?) +(?=\p{Script=Han})/gu;
// A space between Han and a number after it: kept from breaking where possible, see zhTitleRuns
const HAN_NUMBER_GAP_RE = /(?<=\p{Script=Han}) +(?=[\p{Sc}+\-−]?\p{Nd})/gu;
// Where Han meets Latin letters or digits, or letters meet Han. Digits before Han do not count:
// they are a number and its unit.
const SCRIPT_TURN_RE =
  /(?<=\p{Script=Han})(?=[\p{Script=Latin}\p{Nd}])|(?<=\p{Script=Latin})(?=\p{Script=Han})/u;
// Chinese punctuation and closing brackets: with keep-all, lines can still break after these
const TITLE_BREAK_PUNCT = "\uff0c\u3002\u3001\uff1b\uff1a\uff01\uff1f\uff09\u300d\u300f\u3011";
// Where a line can break with keep-all. Latin punctuation and hyphens are left out: better a piece
// that is estimated too long than too short.
const TITLE_BREAK_RE = new RegExp(` |(?<=[${TITLE_BREAK_PUNCT}])`, "u");

/** Whether the next place to break after `from` is Chinese punctuation or the end of the title. */
function breaksAtPunctOrEnd(text: string, from: number): boolean {
  let prev = text[from - 1] ?? "";
  for (const char of text.slice(from)) {
    if (char === " " || SCRIPT_TURN_RE.test(prev + char)) return false;
    if (TITLE_BREAK_PUNCT.includes(char)) return true;
    prev = char;
  }
  return true;
}

/**
 * Prepares a Chinese title for `word-break: keep-all`, which lets lines break only at spaces and
 * after Chinese punctuation. `runs` cuts it where Chinese meets Latin text, for a `<wbr>` in
 * between. No-break spaces hold Latin phrases together, and numbers with their units. `longest` is
 * the width in px of the longest piece that cannot break.
 *
 * A line that ends right before a number reads badly, so the space between Han and a number is
 * closed as well, on two conditions. The text after it has to hold together up to punctuation or
 * the end, or the break would just move to the next number. And the longer piece has to fit the
 * smallest of `rooms` (ascending widths at which keep-all works) that fitted before. A title that
 * fits none of them breaks anywhere, so there every such space is closed. Works backwards, because
 * each space depends on what follows it.
 */
export function zhTitleRuns(
  text: string,
  size: number,
  slot: TextSlot,
  rooms: readonly number[],
): { runs: string[]; longest: number } {
  const at = { slot, lang: "zh-Hans" } as const;
  const longestOf = (glued: string) =>
    Math.max(
      0,
      ...glued
        .split(SCRIPT_TURN_RE)
        .flatMap((run) => run.split(TITLE_BREAK_RE))
        .map((piece) => textPx(piece, size, at)),
    );
  let glued = text.replace(LATIN_GAP_RE, NBSP).replace(NUMBER_UNIT_GAP_RE, NBSP);
  const base = longestOf(glued);
  const room = rooms.find((width) => base <= width);
  // One no-break space for every space, so that positions in the text stay the same
  for (const gap of [...glued.matchAll(HAN_NUMBER_GAP_RE)].reverse()) {
    const end = gap.index + gap[0].length;
    const next = glued.slice(0, gap.index) + NBSP.repeat(gap[0].length) + glued.slice(end);
    if (room === undefined || (breaksAtPunctOrEnd(glued, end) && longestOf(next) <= room))
      glued = next;
  }
  return { runs: glued.split(SCRIPT_TURN_RE), longest: longestOf(glued) };
}

// Letters, digits, and signs of Latin text
const LATIN_START_RE = /^[!-~\p{Sc}]/u;
const LATIN_END_RE = /[!-~\p{Sc}]$/u;

// Particles, which lean on the word before them
const PARTICLES = new Set("\u7684\u4e86\u7740\u904e\u8fc7\u5730\u5f97\u5417\u55ce\u5462\u5427");

/**
 * Cuts Chinese text into words, for a `<wbr>` between them under `word-break: keep-all`. Punctuation,
 * particles, and a unit after a no-break space stay with the word before, and opening brackets with
 * the one after. Latin letters, digits, and signs only part at a space, as in "$49" or "K-12". Single
 * characters stay together: they are mostly a word the dictionary does not have. Every browser has a
 * dictionary of its own, so this must not run while hydrating.
 */
export function zhWords(text: string): string[] {
  if (typeof Intl.Segmenter === "undefined") return [text];
  const segments = new Intl.Segmenter("zh", { granularity: "word" }).segment(text);
  const words: string[] = [];
  let joins = true;
  let alone = false;
  for (const { segment, isWordLike } of segments) {
    const opens = /^[\p{Ps}\p{Pi}\p{Sc}]/u.test(segment);
    const single = [...segment].length === 1 && isWordLike === true;
    const leans = !opens && (!isWordLike || PARTICLES.has(segment) || (single && alone));
    const latin = LATIN_END_RE.test(words.at(-1) ?? "") && LATIN_START_RE.test(segment);
    if (words.length && (joins || leans || latin)) words[words.length - 1] += segment;
    else words.push(segment);
    joins = opens || segment.endsWith(NBSP);
    // What comes after a particle or punctuation starts anew
    alone = single && !PARTICLES.has(segment);
  }
  return words;
}

export interface CoverTitle {
  /** Pieces of the title. Put a `<wbr>` between them. */
  runs: string[];
  /** Viewport width from which `keep-all` works, or null when a piece is too long for any line. */
  keepFrom: 1024 | 1280 | null;
}

/**
 * Line breaks of a Chinese report title. On wide screens `keep-all` stops lines from breaking
 * inside words. A piece longer than a line would then be cut anywhere, so the longest one decides
 * from which width on it is used (see cover.css).
 */
export function coverTitle(text: string): CoverTitle {
  const { runs, longest } = zhTitleRuns(text, ZH_TITLE_FONT, "report_title", [
    ZH_TITLE_ROOM_1024,
    ZH_TITLE_ROOM_1280,
  ]);
  const keepFrom =
    longest <= ZH_TITLE_ROOM_1024 ? 1024 : longest <= ZH_TITLE_ROOM_1280 ? 1280 : null;
  return { runs, keepFrom };
}

/** Compact number for axes and labels: "840K", "1.2M". `precise` keeps up to two decimals. */
export function compactNumber(value: number, locale: ReportLocale, precise = false): string {
  return formatCompact(value, locale, { precise });
}

/** A report date, as precise as it is given: "2025", "Sep 2025", "Sep 4, 2025". */
export function formatDate(value: string | null | undefined, locale: ReportLocale): string {
  return writeDate(value, locale);
}

// ---- Small line of monthly visits ----

/**
 * Paths of the small visits line in a view box of 100 by 30, with zero at the bottom. The first
 * `lead` months have no reading: `base` is a flat line for them, or null when there are fewer than
 * two. `line` starts at the last of these months, so that it includes the rise of a new site.
 * `startX` is where it starts, which the area below it needs.
 */
export function sparkLine(
  shape: readonly number[],
  lead = 0,
): { line: string; base: string | null; startX: string } {
  const last = shape.length - 1;
  const x = (index: number) => (last > 0 ? ((index / last) * 100).toFixed(2) : "100.00");
  const y = (value: number) => ((1 - value) * 30).toFixed(2);
  const from = Math.max(0, Math.min(lead - 1, last));
  const line = `M${shape
    .slice(from)
    .map((value, i) => `${x(from + i)} ${y(value)}`)
    .join("L")}`;
  const base = lead >= 2 ? `M${x(0)} 30.00L${x(lead - 1)} 30.00` : null;
  return { line, base, startX: x(from) };
}

/** A date without its year, for lists grouped by year: "May 12", "May". Empty for a year alone. */
export function shortDate(value: string, locale: ReportLocale): string {
  return formatMonthDay(value, locale);
}

/** Several items in one phrase: "a, b, and c". */
export function joinList(items: readonly string[], locale: ReportLocale): string {
  return formatList(items, locale);
}

/** The address if it is a valid http(s) one, else null. For report data that goes into links. */
export function safeHttpUrl(url: string | null | undefined): string | null {
  const value = url?.trim();
  if (!value || !/^https?:\/\//i.test(value)) return null;
  try {
    return new URL(value).protocol.startsWith("http") ? value : null;
  } catch {
    return null;
  }
}

// A copy at the Wayback Machine: /web/<timestamp and optional flag>/<original address>
const ARCHIVE_URL_RE = /^https?:\/\/web\.archive\.org\/web\/(\d{4})(\d{2})(\d{2})\d*[a-z_]*\/(.+)$/;

/**
 * Page and day of a copy at the Wayback Machine, or null for any other address. The original
 * address in it sometimes has a single slash after `https:`. The second one is put back, or its
 * host is lost.
 */
export function archivedPage(url: string): { url: string; date: string } | null {
  const match = ARCHIVE_URL_RE.exec(url);
  if (!match) return null;
  const [, year, month, day, original] = match;
  return {
    url: (original as string).replace(/^(https?:)\/*/i, "$1//"),
    date: `${year}-${month}-${day}`,
  };
}

/** Address of a site's home page, or null when the domain is not a plain host name. */
export function siteHomeUrl(domain: string): string | null {
  try {
    const url = new URL(`https://${domain.trim()}`);
    const bare =
      url.pathname === "/" &&
      !url.port &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash;
    return bare && url.hostname.includes(".") ? url.origin : null;
  } catch {
    return null;
  }
}

/** Host whose icon stands for a source. For an archived copy it is that of the original page. */
export function iconHost(url: string | null | undefined): string | null {
  const page = safeHttpUrl(url);
  if (!page) return null;
  const original = archivedPage(page)?.url;
  const target = original
    ? /^https?:\/\//i.test(original)
      ? original
      : `https://${original}`
    : page;
  try {
    return new URL(target).hostname.toLowerCase() || null;
  } catch {
    return null;
  }
}

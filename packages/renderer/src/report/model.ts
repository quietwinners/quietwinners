// Logic of the report page without React: source numbers, where figures go, what each chapter
// cites, the data and widths of figures, and links. Numbers, dates, and lists are always written
// through lib/format.ts, so that the browser prints what the server did.

import { codeBlocks, type CodeFence, openingFence } from "@quietwinners/core/markdown";

import { columnShares, emptyCell, filledColumns, NUMBER_CELL_MAX, stripCitations } from "./cells.js";
import {
  amountText,
  archivedPage,
  CITE_WITH_SPACE_RE,
  citeGroups,
  type FigureLocation,
  FOOTNOTE_MARKS,
  type FootnoteLayout,
  formatDate,
  joinAmount,
  type Quantity,
  type RevenueRounding,
  scoreForChapter,
  shortDate,
  textPx,
  textWidth,
  TRAFFIC_BLOCK_ID,
  WORD_JOINER,
  zhTitleRuns,
  zhWords,
} from "./coverModel.js";
import {
  dateFirstTable,
  type DatedSeries,
  datedSeries,
  eventColumn,
  seriesSources,
} from "./dated.js";
import { linePx, wrappedLines } from "./fitText.js";
import { adsDefinite, SHOWN_STORE_STATUSES } from "./lib/blocks.js";
import { isReportMessage, type ReportMessage, reportText } from "./lib/copy.js";
import {
  capitalizeFirst,
  currencyName,
  formatCompact,
  formatDecimal,
  formatList,
  formatMoney as formatAmount,
  formatPercent,
  regionName,
  writingScript,
} from "./lib/format.js";
import {
  citedEvidence,
  contentEvidence,
  type FigureSeries,
  hasStoreFigure,
  isFigureOnly,
  ledgerNumbering,
  PRODUCT_BLOCK_ID,
  PRODUCT_STORES_ID,
} from "./lib/refs.js";
import { REDDIT_HOST_RE } from "./lib/site.js";
import { joinUnit, perWord, unitFormat, unitSuffix } from "./lib/units.js";
import type {
  AdsBlockId,
  AdsNetwork,
  BuildPlan,
  ChapterKey,
  ClusterBlockId,
  ClusterCard,
  Delta,
  Figure,
  KpiItem,
  Kpis,
  PlanRow,
  PlanSpan,
  PostMetrics,
  QuotePost,
  ReportDocument,
  ReportEvidence,
  Score,
  Section,
  SeoBlockId,
  SeoKeyword,
  SeoMarket,
  SeoPanel,
  Source,
  StoreApp,
  StoreDataSafety,
  StoreInAppPurchase,
  StorePrivacyEntry,
  Table,
} from "./types.js";
import {
  type ReportLocale,
  type ReportPageKey,
  type ScoreKey,
  STARTER_PROMPT_SECTION,
} from "./vocab.js";

// What the overview and the rail need is in coverModel.ts, which loads without the rest of this
// file. It is exported from here as well.
export {
  type AmountText,
  type CiteGroup,
  citeGroupsInOrder,
  compactNumber,
  type CoverTitle,
  coverTitle,
  factEm,
  factMarks,
  type FactMarkStatus,
  figureIndex,
  footLine,
  formatNumber,
  fundingValue,
  iconHost,
  isStale,
  joinList,
  launchBasis,
  launchValue,
  type NumberStyle,
  outlineSections,
  RADAR_MISSING_AT,
  radarShape,
  rankOf,
  revenueText,
  safeHttpUrl,
  scoreNumber,
  scoreValue,
  type SectionHeading,
  sectionHeading,
  sectionNavTitles,
  siteHomeUrl,
  slotEm,
  sparkLine,
  STALE_MONTHS,
  teamValue,
  visitsChangeAmount,
  visitsValue,
} from "./coverModel.js";
export {
  amountText,
  archivedPage,
  citeGroups,
  type FigureLocation,
  FOOTNOTE_MARKS,
  type FootnoteLayout,
  formatDate,
  joinAmount,
  type Quantity,
  type RevenueRounding,
  scoreForChapter,
  shortDate,
  textPx,
  TRAFFIC_BLOCK_ID,
  WORD_JOINER,
  zhTitleRuns,
};

export { columnShares, emptyCell, filledColumns, stripCitations };
export {
  dateFirstTable,
  monthPosition,
  seriesSources,
  timelineDate,
  type TimelineEvent,
  timelineEvents,
  wrappingDate,
  writtenDates,
} from "./dated.js";

const FIG_MARKER_RE = /\[fig:([a-z0-9][a-z0-9-]*)\]/g;
const OPENING_BRACKET_RE = /[(\uff08\u3010\u300c\u300e]/;

/** Source ids cited in a text, in order of appearance and without repeats. */
export function citedIds(text: string): string[] {
  return [...new Set(citedEvidence(text))];
}

/** A node of rendered markdown, reduced to the parts of a hast element that are read here. */
export interface MarkupNode {
  type: string;
  tagName?: string;
  value?: string;
  properties?: { href?: unknown };
  children?: readonly MarkupNode[];
}

/** Text of a code block (`pre`) as written, without the line break markdown adds at the end. */
export function codeText(node: MarkupNode): string {
  let text = "";
  const visit = (child: MarkupNode) => {
    if (child.type === "text") text += child.value ?? "";
    child.children?.forEach(visit);
  };
  node.children?.forEach(visit);
  return text.replace(/\n$/, "");
}

/**
 * The starter prompt: the first code block of the `build` chapter. Null when it is empty or when
 * that chapter comes without its text, as from a host that loads one chapter at a time.
 */
export function starterPromptText(report: ReportDocument): string | null {
  const build = report.parts.find((part) => part.id === "build");
  for (const section of build?.sections ?? []) {
    const [block] = codeBlocks(section.narrative_md ?? "");
    if (block) return block.text.trim() ? block.text : null;
  }
  return null;
}

/** How the closing panel offers the starter prompt: as text to copy or as a link to its section. */
export type EndingPrompt =
  { kind: "copy"; text: string } | { kind: "link"; page: ChapterKey; hash: string };

/**
 * On the `build` chapter the starter prompt is copied in place. Any other page may lack the text of
 * that chapter, so it links to the section. Null when the report has no such prompt.
 */
export function endingPrompt(report: ReportDocument, page: ReportPageKey): EndingPrompt | null {
  if (page === "build") {
    const text = starterPromptText(report);
    return text === null ? null : { kind: "copy", text };
  }
  const build = report.parts.find((part) => part.id === "build");
  return build?.sections.some((section) => section.id === STARTER_PROMPT_SECTION)
    ? { kind: "link", page: "build", hash: `sec-${STARTER_PROMPT_SECTION}` }
    : null;
}

/** Rows of the closing panel: every chapter that has a score, in report order. */
export function endingRows(
  report: ReportDocument,
): { chapter: ChapterKey; title: string; key: ScoreKey; score: Score }[] {
  return report.parts.flatMap((part) => {
    const found = scoreForChapter(report, part.id);
    return found ? [{ chapter: part.id, title: part.title, ...found }] : [];
  });
}

/**
 * Source ids cited in a rendered paragraph, list item, or table, in order and without repeats, read
 * from the links that linkCitations wrote. With `skipLists`, nested lists do not count, because
 * their items show sources of their own.
 */
export function citedInNode(node: MarkupNode, { skipLists = false } = {}): string[] {
  const ids: string[] = [];
  const visit = (child: MarkupNode) => {
    if (child.type !== "element") return;
    if (skipLists && (child.tagName === "ul" || child.tagName === "ol")) return;
    const href = child.properties?.href;
    if (child.tagName === "a" && typeof href === "string" && href.startsWith("#cite-"))
      for (const id of parseCiteHref(href).ids) if (!ids.includes(id)) ids.push(id);
    child.children?.forEach(visit);
  };
  node.children?.forEach(visit);
  return ids;
}

/**
 * Rewrites citation clusters such as `[e3, e7]` as links, which the page renders as source numbers.
 * A number that neighboring clusters on a line repeat stays only at the last one, which takes over
 * the ids of the others and records where its coverage starts, so that hovering it highlights every
 * sentence it stands for.
 *
 * Links read `[n](#cite-<ids>;c=<cluster>;f=<first cluster covered>)`. A cluster left without
 * numbers becomes `[](#cite-gap;c=<cluster>)`, an invisible mark that shows the highlight where a
 * sentence ends.
 */
export function linkCitations(text: string, numbers: ReadonlyMap<string, number>): string {
  const clusters = [...text.matchAll(CITE_WITH_SPACE_RE)].map((match, index) => ({
    start: match.index ?? 0,
    end: (match.index ?? 0) + match[0].length,
    cites: citeGroups(citedEvidence(match[0]), numbers).map((group) => ({ ...group, from: index })),
  }));
  clusters.forEach((cluster, index) => {
    const prev = clusters[index - 1];
    if (!prev || text.slice(prev.end, cluster.start).includes("\n")) return;
    for (const cite of cluster.cites) {
      const earlier = prev.cites.find((other) => other.no === cite.no);
      if (!earlier) continue;
      cite.ids = [...earlier.ids, ...cite.ids.filter((id) => !earlier.ids.includes(id))];
      cite.from = earlier.from;
      prev.cites = prev.cites.filter((other) => other !== earlier);
    }
  });
  let out = "";
  let last = 0;
  clusters.forEach((cluster, index) => {
    out += text.slice(last, cluster.start);
    out += cluster.cites.length
      ? WORD_JOINER +
        cluster.cites
          .map(({ no, ids, from }) => `[${no}](#cite-${ids.join(",")};c=${index};f=${from})`)
          .join("")
      : `[](#cite-gap;c=${index})`;
    last = cluster.end;
  });
  return out + text.slice(last);
}

// GFM links bare addresses in two passes, one while parsing and one over the parsed text, and both
// run on to the next space. In Chinese or Japanese text they swallow the words, punctuation, and
// citation links right behind an address, so an address also ends before these: other white space,
// `<`, square brackets (citations, figure pointers), `|` (table cells), `"` and `>` (tags someone
// typed), general punctuation (word joiners, curly quotes, dashes), CJK text, full-width forms, and
// surrogates (emoji).
const BARE_URL_STOP =
  /[\s<>"[\]|\u2000-\u206f\u2e80-\u9fff\uac00-\ud7af\ud800-\udfff\uf900-\ufaff\ufe10-\ufe4f\uff00-\uffef]/;
// Both passes stop at these, so an address followed by one of them, or by nothing, needs no help
const URL_ASCII_END = /[ \t\r\n]/;
const BARE_URL_HINT = /www\.|https?:\/\//i;
// An asterisk after a slash or hyphen, or before a host, may be a wildcard, see isWildcard
const WILDCARD_HINT = /[/-]\*|\*\./;
const WILDCARD_HOST = /^\*\.(?:[a-z0-9-]+\.)+[a-z]{2}/i;
// The part of an address in front of a wildcard; no address is longer than what is looked at
const ADDRESS_START = /[^\s<>()[\]"'`|\u2000-\u206f\u2e80-\u9fff\uac00-\ud7af\uff00-\uffef]*$/;
const ADDRESS_MAX = 300;
// Spaces a line starts with, and the marker of a list item behind them
const LINE_START_RE = /^( *)((?:[-+*]|\d{1,9}[.)]) +)?/;
// What has to come before `www.` in either pass; before `http(s)://` anything but a letter will do
const WWW_BEFORE = /[\s\p{P}\p{S}]/u;
// What GFM cuts off the end of an address: punctuation, and entities such as `&amp;`
const URL_TRAIL_PUNCT = /[!"'*,.:;?_~]$/;
const URL_TRAIL_ENTITY = /&[A-Za-z0-9]+;$/;
// Characters that would be read as markdown inside the text of a link and get a backslash
const LINK_TEXT_SPECIAL = /[\\`*_[\]<>~&]/g;

/**
 * Cuts off what GFM leaves out at the end of a bare address: punctuation, entities, and closing
 * brackets without an opening one. Follows micromark's gfm-autolink-literal.
 */
function trimUrlTrail(url: string): string {
  for (;;) {
    let next = url.replace(URL_TRAIL_PUNCT, "").replace(URL_TRAIL_ENTITY, "");
    const open = next.split("(").length - 1;
    if (next.endsWith(")") && next.split(")").length - 1 > open) next = next.slice(0, -1);
    if (next === url) return url;
    url = next;
  }
}

/**
 * Whether GFM accepts the domain of an address, which starts after the first `rest` characters
 * (`www.` or the protocol) and ends at the first punctuation or symbol other than `-`, `.`, and
 * `_`. It must not be empty, and its last two labels must not contain an underscore.
 */
function urlDomainOk(url: string, rest: number): boolean {
  const domain = /^[^\s\p{P}\p{S}]*(?:[-._][^\s\p{P}\p{S}]*)*/u.exec(url.slice(rest))?.[0] ?? "";
  if (!domain.replace(/[-._]/g, "")) return false;
  return !domain
    .split(".")
    .slice(-2)
    .some((segment) => segment.includes("_"));
}

/**
 * Reads the bare address at `start`, or gives null when GFM would not link one there. `end` is
 * where it stops. `link` holds the markdown to write instead and the end of the part it replaces,
 * or is null when the text can stay as it is.
 */
function bareUrlAt(
  text: string,
  start: number,
): { end: number; link: { markdown: string; end: number } | null } | null {
  const before = start > 0 ? text[start - 1]! : "\n";
  const head = text.slice(start, start + 8);
  let rest: number;
  if (/^www\./i.test(head) && WWW_BEFORE.test(before)) rest = 4;
  else if (/^https?:\/\//i.test(head) && !/[A-Za-z]/.test(before))
    rest = head.toLowerCase().startsWith("https") ? 8 : 7;
  else return null;
  let end = start + rest;
  while (end < text.length && !BARE_URL_STOP.test(text[end]!)) end += 1;
  const url = trimUrlTrail(text.slice(start, end));
  // GFM leaves an asterisk at the end to the text behind the link, where linkProseUrls looks at it
  const starred = text.slice(start + url.length, end).includes("*");
  if (!starred && (end >= text.length || URL_ASCII_END.test(text[end]!))) return { end, link: null };
  if (url.length <= rest || !urlDomainOk(url, rest)) return { end, link: null };
  const href = rest === 4 ? `http://${url}` : url;
  return {
    end,
    link: {
      markdown: `[${url.replace(LINK_TEXT_SPECIAL, "\\$&")}](<${href.replace(/[\\<>]/g, "\\$&")}>)`,
      end: start + url.length,
    },
  };
}

/**
 * End of the inline link that starts with the `[` at `open`, or -1 when it is not a link.
 * Parentheses inside `<...>`, the form linkBareUrls writes addresses in, do not count.
 */
function inlineLinkEnd(text: string, open: number): number {
  let depth = 0;
  let close = open;
  for (; close < text.length; close += 1) {
    const ch = text[close];
    if (ch === "\\") close += 1;
    else if (ch === "[") depth += 1;
    else if (ch === "]" && --depth === 0) break;
  }
  if (text[close + 1] !== "(") return -1;
  let index = close + 2;
  const angled = /^[ \t]*<(?:\\.|[^\\<>\n])*>/.exec(text.slice(index));
  if (angled) index += angled[0].length;
  let parens = 1;
  for (; index < text.length; index += 1) {
    const ch = text[index];
    if (ch === "\\") index += 1;
    else if (ch === "(") parens += 1;
    else if (ch === ")" && --parens === 0) return index + 1;
  }
  return -1;
}

/**
 * Whether the asterisk at `index` is a wildcard in an address: a part of a path or a word in it, as
 * in `/courses/*` or `/best-*`, or the start of a host, as in `*.example.com`. Asterisks around an
 * address, or around a word after a slash ("free/*paid*"), are markup.
 */
function isWildcard(text: string, index: number): boolean {
  const next = text[index + 1] ?? "";
  if (text[index - 1] === "*" || next === "*") return false;
  if (WILDCARD_HOST.test(text.slice(index, index + ADDRESS_MAX))) return true;
  const before = ADDRESS_START.exec(text.slice(Math.max(0, index - ADDRESS_MAX), index))?.[0] ?? "";
  const inPath = before.endsWith("/") || (before.endsWith("-") && before.includes("/"));
  if (!inPath || before.startsWith("*") || /\w/.test(next)) return false;
  // Chinese and Japanese follow without a space. Only behind a real address is that no markup.
  return !/\p{L}/u.test(next) || /^\/\w|\./.test(before);
}

/**
 * Does the work of linkBareUrls for one paragraph. Escapes, inline code, links, and `<...>`
 * autolinks stay as they are.
 */
function linkProseUrls(text: string): string {
  let out = "";
  let index = 0;
  while (index < text.length) {
    const ch = text[index]!;
    if (ch === "\\" && /[!-/:-@[-`{-~]/.test(text[index + 1] ?? "")) {
      out += text.slice(index, index + 2);
      index += 2;
      continue;
    }
    if (ch === "`") {
      const run = /^`+/.exec(text.slice(index))![0];
      const close = new RegExp(`(?<!\`)${run}(?!\`)`).exec(text.slice(index + run.length));
      const end = close ? index + run.length + close.index + run.length : index + run.length;
      out += text.slice(index, end);
      index = end;
      continue;
    }
    if (ch === "[" || (ch === "!" && text[index + 1] === "[")) {
      const end = inlineLinkEnd(text, ch === "!" ? index + 1 : index);
      if (end > 0) {
        out += text.slice(index, end);
        index = end;
        continue;
      }
    }
    if (ch === "<") {
      const auto = /^<[A-Za-z][A-Za-z0-9+.-]{1,31}:[^\s<>]*>/.exec(text.slice(index));
      if (auto) {
        out += auto[0];
        index += auto[0].length;
        continue;
      }
    }
    if (ch === "*" && isWildcard(text, index)) {
      out += "\\*";
      index += 1;
      continue;
    }
    const url = bareUrlAt(text, index);
    if (url) {
      out += url.link ? url.link.markdown : text.slice(index, url.end);
      index = url.link ? url.link.end : url.end;
      continue;
    }
    out += ch;
    index += 1;
  }
  return out;
}

/**
 * Writes bare addresses that GFM would run into the text behind them as explicit links,
 * `[address](<url>)`, which end before the first BARE_URL_STOP character. Addresses GFM gets right,
 * code, and existing links stay as they are. Square brackets that are not a link are searched too,
 * as GFM links addresses there.
 *
 * Wildcards in addresses get a backslash: two of them, as in "/courses/* and /guides/*,", would
 * otherwise set the words between them in italics and vanish.
 */
export function linkBareUrls(markdown: string): string {
  if (!BARE_URL_HINT.test(markdown) && !WILDCARD_HINT.test(markdown)) return markdown;
  let out = "";
  let prose = "";
  let fence: CodeFence | null = null;
  // Column where the text of the last list item starts, or 0 outside of lists
  let item = 0;
  for (const line of markdown.split(/(?<=\n)/)) {
    const bare = line.replace(/\r?\n$/, "");
    if (fence) {
      out += line;
      if (fence.close.test(bare)) fence = null;
      continue;
    }
    const opening = openingFence(bare);
    const [, indent = "", marker] = LINE_START_RE.exec(bare.replace(/\t/g, "    ")) ?? [];
    // Four columns further in is code, unless the line goes on with a paragraph
    const code = !prose && indent.length >= item + 4;
    if (opening || code || !bare.trim()) {
      out += linkProseUrls(prose) + line;
      prose = "";
      fence = opening;
      continue;
    }
    if (marker) item = indent.length + marker.length;
    else if (!prose && indent.length < item) item = 0;
    prose += line;
  }
  return out + linkProseUrls(prose);
}

/**
 * Reads a link written by linkCitations: its source ids (none for an empty link), its cluster, and
 * the first cluster it covers, null where not given.
 */
export function parseCiteHref(href: string): {
  ids: string[];
  cluster: number | null;
  from: number | null;
} {
  const [head = "", ...params] = href.slice("#cite-".length).split(";");
  const value = (key: string) => {
    const param = params.find((item) => item.startsWith(`${key}=`));
    const parsed = param ? Number(param.slice(key.length + 1)) : NaN;
    return Number.isInteger(parsed) ? parsed : null;
  };
  return {
    ids: head === "gap" ? [] : head.split(",").filter(Boolean),
    cluster: value("c"),
    from: value("f"),
  };
}

export { citeLeadLength, coverRestArea, excerptClip, fitRows, type MarginPiles, marginPiles, type RowFit } from "../citationLayout.js";

/** Numbers, page titles, and total of the sources. Everything that shows a source looks it up here. */
export interface Ledger {
  /**
   * Source id to number, counted from 1 in reading order through the whole report. Sources on the
   * same page share one; those without a page have none.
   */
  numbers: ReadonlyMap<string, number>;
  /** Source id to page title, for pages that have one. */
  titles: ReadonlyMap<string, string>;
  /** How many source numbers there are. */
  total: number;
}

/**
 * Numbers the sources of a whole report. A locked report holds only its overview, so there the host
 * has to supply the numbers and their total.
 */
export function ledgerOf(report: ReportDocument, titles: ReadonlyMap<string, string> = new Map()): Ledger {
  const { numbers, total } = ledgerNumbering(report);
  return { numbers, titles, total };
}

// Data blocks placed in a section. Section ids can repeat across chapters, so both have to match.
function sectionBlockIds(report: ReportDocument, chapter: ChapterKey, section: Section): string[] {
  return Object.entries(report.block_placements)
    .filter(
      ([id, placement]) =>
        placement.part === chapter && placement.section === section.id && report.data_blocks[id],
    )
    .map(([id]) => id);
}

/** Figures of a section: its own first, then the data blocks placed in it. */
export function sectionFigureIds(
  report: ReportDocument,
  chapter: ChapterKey,
  section: Section,
): string[] {
  return [
    ...section.figures.map((figure) => figure.fig_id),
    ...sectionBlockIds(report, chapter, section),
  ];
}

export type SectionBlock = { kind: "text"; markdown: string } | { kind: "figure"; id: string };

/**
 * Splits a section into text and figures. Pointers in a paragraph of their own are replaced by the
 * figures, a pointer within a sentence puts the figure after the paragraph, and figures the text
 * never points at come last. Each figure is placed once.
 *
 * `pointer` writes what a pointer turns into: `below` when the figure follows the paragraph,
 * `elsewhere` when it was placed before or belongs to another section. An empty string removes it.
 */
export function layoutSection(
  section: Section,
  localIds: readonly string[],
  pointer: (id: string, where: "below" | "elsewhere") => string,
): SectionBlock[] {
  const local = new Set(localIds);
  const placed = new Set<string>();
  const blocks: SectionBlock[] = [];
  const pushText = (markdown: string) => {
    if (!markdown.trim()) return;
    const last = blocks.at(-1);
    if (last?.kind === "text") last.markdown += `\n\n${markdown}`;
    else blocks.push({ kind: "text", markdown });
  };
  for (const paragraph of section.narrative_md.split(/\n\s*\n/)) {
    const trimmed = paragraph.trim();
    if (isFigureOnly(trimmed)) {
      // Pointers to other sections are written out before the next figure, which keeps the order
      let pointers: string[] = [];
      const flush = () => {
        if (pointers.length) pushText(pointers.join(" "));
        pointers = [];
      };
      for (const [, id = ""] of trimmed.matchAll(FIG_MARKER_RE)) {
        if (!local.has(id)) pointers.push(pointer(id, "elsewhere"));
        else if (!placed.has(id)) {
          flush();
          placed.add(id);
          blocks.push({ kind: "figure", id });
        }
      }
      flush();
      continue;
    }
    const after: string[] = [];
    const text = paragraph.replace(FIG_MARKER_RE, (_, id: string, at: number) => {
      const isNew = local.has(id) && !placed.has(id);
      if (isNew) {
        placed.add(id);
        after.push(id);
      }
      const link = pointer(id, isNew ? "below" : "elsewhere");
      // An opening bracket stays on the line of the number after it, see FigureRef
      return OPENING_BRACKET_RE.test(paragraph[at - 1] ?? "")
        ? link.replace("[", `[${WORD_JOINER}`)
        : link;
    });
    pushText(text);
    for (const id of after) blocks.push({ kind: "figure", id });
  }
  for (const id of localIds) if (!placed.has(id)) blocks.push({ kind: "figure", id });
  return blocks;
}

/**
 * Sources whose number every list cites. Excerpts from one page share a number, so numbers are
 * compared and all ids behind a shared one are returned. A list without numbers leaves nothing to
 * share, because a number written one level up claims to cover every item below it.
 */
export function sharedCites(
  lists: readonly (readonly string[])[],
  numbers: ReadonlyMap<string, number>,
): string[] {
  const shown = lists.map(
    (list) =>
      new Set(
        list.flatMap((id) => {
          const no = numbers.get(id);
          return no === undefined ? [] : [no];
        }),
      ),
  );
  const [first, ...rest] = shown;
  if (!first) return [];
  const common = new Set([...first].filter((no) => rest.every((set) => set.has(no))));
  return [...new Set(lists.flat())].filter((id) => {
    const no = numbers.get(id);
    return no !== undefined && common.has(no);
  });
}

/**
 * Sources to write behind the heading of a group inside a figure, such as one side of a contrast or
 * a quote card: those shared by all of its items, without the ones already in the figure's title. A
 * single item repeats nothing and keeps its own.
 */
export function groupCites(
  lists: readonly (readonly string[])[],
  lifted: ReadonlySet<string>,
  numbers: ReadonlyMap<string, number>,
): string[] {
  if (lists.length < 2) return [];
  return sharedCites(
    lists.map((list) => list.filter((id) => !lifted.has(id))),
    numbers,
  );
}

/** Every source a figure cites, from all of its fields, in order of appearance. */
export function figureCitations(figure: Figure): string[] {
  const refs: string[] = [];
  const add = (ids: readonly string[]) => {
    for (const id of ids) if (!refs.includes(id)) refs.push(id);
  };
  switch (figure.type) {
    case "kpis":
      kpiRows(figure).forEach((item) => add(item.source));
      break;
    case "bars":
    case "quotes":
    case "share":
    case "change":
      figure.items.forEach((item) => add(item.source));
      break;
    case "line":
      add(figure.source);
      figure.claims?.forEach((claim) => add(claim.source));
      break;
    case "calc":
      figure.rows.forEach((row) => row.terms.forEach((term) => add(term.source)));
      break;
    case "table":
      add(figure.source);
      figure.row_sources.forEach(add);
      figure.rows.forEach((row) => row.forEach((cell) => add(citedIds(cell))));
      break;
    case "probe_log":
      add(figure.source);
      figure.items.forEach((item) => add(item.source));
      break;
    case "bull_bear":
      [...figure.for, ...figure.against].forEach((item) => add(item.source));
      break;
    case "build_plan":
      planItems(figure).forEach((item) => add(item.source));
      break;
    default:
      add(figure.source);
  }
  return refs;
}

/** Steps of a build plan, from starting work to the first payment. */
export function planItems(figure: Pick<BuildPlan, "rows">): { source: readonly string[] }[] {
  return figure.rows;
}

/** Rows of a number list. The total, if there is one, comes last. */
export function kpiRows(figure: Pick<Kpis, "items" | "total">): KpiItem[] {
  return figure.total ? [...figure.items, figure.total] : [...figure.items];
}

/**
 * How the number of a row is rounded. Revenue estimates are rounded down. When the total is such an
 * estimate, all amounts in the list are rounded like revenue, so that it does not mix two styles:
 * estimates down, the others to the nearest. `false` leaves a plain number.
 */
export function kpiRounding(
  item: Pick<KpiItem, "unit" | "status" | "estimate_ref">,
  figure: Pick<Kpis, "total">,
): RevenueRounding {
  if (item.estimate_ref) return "down";
  if (!figure.total?.estimate_ref || item.unit !== "currency_amount") return false;
  return item.status === "estimated" ? "down" : "nearest";
}

// Working hours in each unit: 8 in a day, 22 days in a month
const PLAN_UNIT_HOURS: Readonly<Record<PlanSpan["unit"], number>> = {
  hours: 1,
  days: 8,
  months: 176,
};

const PLAN_UNITS: readonly PlanSpan["unit"][] = ["hours", "days", "months"];

/** A length of time in working hours. */
export function planHours(value: number, unit: PlanSpan["unit"]): number {
  return value * PLAN_UNIT_HOURS[unit];
}

/** Steps at least this many times longer than all the others count as outliers. */
export const PLAN_OUTLIER_RATIO = 10;

/**
 * Bar of a row in a build plan: where its lower and upper ends fall on the scale, in percent, or
 * `over` for an outlier, which fills the row and fades out at its end. Null for rows that wait for
 * something and for work without a time.
 */
export type PlanBar = { low: number; high: number } | { over: true } | null;

/**
 * Bars of all rows on one scale, which ends at the longest `work` step. When some steps are at
 * least PLAN_OUTLIER_RATIO times as long as all the others, and not more numerous, it ends at the
 * longest of the others instead, so that one huge step does not squeeze them into slivers.
 */
export function planBars(rows: readonly PlanRow[]): PlanBar[] {
  const spans = rows.map((row) => (row.kind === "work" && row.time ? row.time : null));
  const highs = spans
    .flatMap((span) => (span ? [planHours(span.high, span.unit)] : []))
    .sort((a, b) => b - a);
  let max = highs[0] ?? 0;
  let cut = Infinity;
  for (let k = 1; k < highs.length; k += 1) {
    const above = highs[k - 1]!;
    const below = highs[k]!;
    if (above >= PLAN_OUTLIER_RATIO * below && highs.length - k >= k) {
      max = below;
      cut = below;
      break;
    }
  }
  return spans.map((span) => {
    if (!span || !(max > 0)) return null;
    const high = planHours(span.high, span.unit);
    if (high > cut) return { over: true };
    return { low: (planHours(span.low, span.unit) / max) * 100, high: (high / max) * 100 };
  });
}

/**
 * Total of the `work` rows in the largest unit any of them uses, to the nearest half below 10 and
 * whole from there on. Null when none of them has a time.
 */
export function planTotal(rows: readonly PlanRow[]): PlanSpan | null {
  const spans = rows.flatMap((row) => (row.kind === "work" && row.time ? [row.time] : []));
  if (!spans.length) return null;
  const unit = PLAN_UNITS[Math.max(...spans.map((span) => PLAN_UNITS.indexOf(span.unit)))]!;
  const sum = (end: "low" | "high") =>
    spans.reduce((total, span) => total + planHours(span[end], span.unit), 0) /
    PLAN_UNIT_HOURS[unit];
  const round = (value: number) => (value < 10 ? Math.round(value * 2) / 2 : Math.round(value));
  const low = Math.max(round(sum("low")), 0.5);
  return { low, high: Math.max(round(sum("high")), low), unit };
}

/** Whether some `work` rows have no time, so that the total only covers the others. */
export function planTotalPartial(rows: readonly PlanRow[]): boolean {
  return rows.some((row) => row.kind === "work" && !row.time);
}

/** A time span for readers, as a single number when both ends are the same. */
export function planSpanText(span: PlanSpan, locale: ReportLocale): string {
  return joinAmount(
    amountText(
      { value: span.low, high: span.high > span.low ? span.high : undefined, unit: span.unit },
      locale,
    ),
  );
}

// Sources of each item of a figure, or null for the figures that do not write them per item: lines,
// screenshots, media, and upright columns, where numbers below every column would crowd the chart
function itemCiteLists(
  figure: Figure,
  chart: ChartedTable | undefined,
  upright: boolean | undefined,
): string[][] | null {
  switch (figure.type) {
    case "kpis":
      return kpiRows(figure).map((item) => [...item.source]);
    case "bars":
      return (upright ??
        barsAsColumns(
          figure.items.map((item) => item.label),
          figure.order,
        ))
        ? null
        : figure.items.map((item) => [...item.source]);
    case "share":
    case "change":
    case "quotes":
    case "probe_log":
      return figure.items.map((item) => [...item.source]);
    case "bull_bear":
      return [...figure.for, ...figure.against].map((item) => [...item.source]);
    case "build_plan":
      return planItems(figure).map((item) => [...item.source]);
    case "table":
      return chart
        ? chartCiteLists(figure, chart)
        : figure.rows.map((_, r) => [...(figure.row_sources[r] ?? [])]);
    case "calc":
      // Constants, such as 12 months in a year, have no source and do not count as items
      return figure.rows.flatMap((row) =>
        row.terms.filter((term) => term.source.length > 0).map((term) => [...term.source]),
      );
    default:
      return null;
  }
}

/** A table drawn as a chart, and whether the list below it gives the numbers of the chart again. */
export interface ChartedTable {
  series: DatedSeries;
  listed: boolean;
}

// Sources of the dates in the list below a chart. The others have no place beside the chart, those
// of numbers that stand in it alone among them
function chartCiteLists(figure: Table, { series, listed }: ChartedTable): string[][] {
  const { numbers, rows } = seriesSources(figure, series);
  return series.rows.flatMap(({ row }, i) => {
    if (listed) return [[...(numbers[i]?.flat() ?? []), ...(rows[i] ?? [])]];
    return series.words === null || emptyCell(figure.rows[row]?.[series.words] ?? "")
      ? []
      : [rows[i] ?? []];
  });
}

/**
 * Where a figure writes its sources. Numbers that every item cites go to the end of the title and
 * not beside the items (`lifted`). Sources of the whole figure go there too, unless an item cites
 * them. Figures that write none per item put all of them in the title, apart from the claims on a
 * line chart, which list theirs below it. `upright` tells whether bars stand (`uprightBars`).
 */
export function figureCiteLayout(
  figure: Figure,
  numbers: ReadonlyMap<string, number>,
  chart?: ChartedTable,
  upright?: boolean,
): { title: string[]; lifted: ReadonlySet<string> } {
  const lists = itemCiteLists(figure, chart, upright);
  if (!lists)
    return {
      title: figure.type === "line" ? [...figure.source] : figureCitations(figure),
      lifted: new Set(),
    };
  const shared = sharedCites(lists, numbers);
  const shown = new Set(lists.flat().map((id) => numbers.get(id)));
  const whole = chart ? figureCitations(figure) : "source" in figure ? figure.source : [];
  const level = whole.filter((id) => !shown.has(numbers.get(id)));
  return { title: [...shared, ...level], lifted: new Set(shared) };
}

// Sources a piece of content cites, including those of the estimates it points at
function citedWithEstimates(report: ReportDocument, content: object): Set<string> {
  return contentEvidence(content, report.estimates);
}

/**
 * Sources cited by a block other than a paragraph (a figure, the key moments, a risk, a takeaway),
 * in order of appearance, for the margin beside it.
 */
export function blockCitations(report: ReportDocument, content: object): string[] {
  return [...citedWithEstimates(report, content)];
}

/** A figure or data block by its id, or null when the report has neither. */
export function figureContent(report: ReportDocument, id: string): object | null {
  for (const part of report.parts)
    for (const section of part.sections)
      for (const figure of section.figures) if (figure.fig_id === id) return figure;
  return report.data_blocks[id] ?? null;
}

// Sources that have a number, sorted by it
function inLedgerOrder(ids: Iterable<string>, numbers: ReadonlyMap<string, number>): string[] {
  return [...ids]
    .filter((id) => numbers.has(id))
    .sort((a, b) => (numbers.get(a) ?? 0) - (numbers.get(b) ?? 0));
}

/**
 * Sources cited anywhere in a chapter, by number: in its score, sections, data blocks, and risks,
 * and in the first chapter also in the key moments.
 */
export function chapterCitations(
  report: ReportDocument,
  chapter: ChapterKey,
  numbers: ReadonlyMap<string, number>,
): string[] {
  const index = report.parts.findIndex((part) => part.id === chapter);
  const content = {
    score: scoreForChapter(report, chapter)?.score ?? null,
    sections: (report.parts[index]?.sections ?? []).map((section) => ({
      ...section,
      blocks: sectionBlockIds(report, chapter, section).map((id) => report.data_blocks[id]),
    })),
    // The key moments go with the section on the site's history, which is in the first chapter
    timeline: index === 0 ? report.timeline : [],
    risks: report.risks.filter((risk) => risk.part === chapter),
  };
  return inLedgerOrder(citedWithEstimates(report, content), numbers);
}

/**
 * Sources cited in a section, by number: in its text, takeaway, figures, and data blocks. The
 * score, the key moments, and the risks are not part of any section.
 */
export function sectionCitations(
  report: ReportDocument,
  chapter: ChapterKey,
  section: Section,
  numbers: ReadonlyMap<string, number>,
): string[] {
  const content = {
    section: {
      ...section,
      blocks: sectionBlockIds(report, chapter, section).map((id) => report.data_blocks[id]),
    },
  };
  return inLedgerOrder(citedWithEstimates(report, content), numbers);
}

/** Sources cited in the key moments, or in those given, by number. */
export function timelineCitations(
  report: ReportDocument,
  numbers: ReadonlyMap<string, number>,
  timeline: ReportDocument["timeline"] = report.timeline,
): string[] {
  return inLedgerOrder(citedWithEstimates(report, { timeline }), numbers);
}

/** Sources cited in the risks of a chapter, by number. */
export function riskCitations(
  report: ReportDocument,
  chapter: ChapterKey,
  numbers: ReadonlyMap<string, number>,
): string[] {
  const risks = report.risks.filter((risk) => risk.part === chapter);
  return inLedgerOrder(citedWithEstimates(report, { risks }), numbers);
}

/**
 * Sources cited anywhere on the overview, by number: in the product brief, the one-page summary,
 * the verdict with its scores and key facts, and the growth pattern. In a locked report these are
 * the ones readers can open.
 */
export function coverCitations(report: ReportDocument, numbers: ReadonlyMap<string, number>): string[] {
  const { product_brief, one_pager, verdict, pattern } = report;
  return inLedgerOrder(
    citedWithEstimates(report, {
      product_brief,
      ...(one_pager ? { one_pager } : {}),
      verdict,
      pattern,
    }),
    numbers,
  );
}

/**
 * Sources listed on the overview, by number: only those of the text beside the list, because key
 * facts, scores and the introduction under the title show their own.
 */
export function briefCitations(report: ReportDocument, numbers: ReadonlyMap<string, number>): string[] {
  const { product_brief, one_pager } = report;
  // Reports without a product brief have the one-page summary there instead.
  return inLedgerOrder(
    citedWithEstimates(
      report,
      product_brief.narrative_md ? { product_brief } : { ...one_pager, intro: "" },
    ),
    numbers,
  );
}

/** The page after this one. The order is the overview, the chapters, and all sources at the end. */
export function nextPage(report: ReportDocument, page: ReportPageKey): ReportPageKey | null {
  const order: ReportPageKey[] = ["cover", ...report.parts.map((part) => part.id), "appendix"];
  const index = order.indexOf(page);
  return index >= 0 && index < order.length - 1 ? (order[index + 1] ?? null) : null;
}

// What a change is measured against, other than a given date
const COMPARE_COPY: Record<Exclude<Delta["compare_to"], "date">, ReportMessage> = {
  previous_month: "vs last month",
  previous_year: "vs last year",
  launch: "vs launch",
};

/** What a change is measured against, in words: "vs last month", "vs Jul 2025". */
export function compareText(
  delta: Pick<Delta, "compare_to" | "since">,
  locale: ReportLocale,
): string {
  const t = reportText(locale);
  return delta.compare_to === "date"
    ? t("vs {date}", { date: formatDate(delta.since, locale) })
    : t(COMPARE_COPY[delta.compare_to]);
}

/**
 * A change in words, such as "↑ 10 vs launch", with ↓ for a drop and → for no change. `currency` is
 * that of the number that changed.
 */
export function deltaText(delta: Delta, locale: ReportLocale, currency?: string): string {
  const arrow = delta.value > 0 ? "↑" : delta.value < 0 ? "↓" : "→";
  const amount = joinAmount(
    amountText(
      {
        value: Math.abs(delta.value),
        unit: delta.unit,
        per: delta.per,
        currency: delta.unit === "currency_amount" ? currency : undefined,
      },
      locale,
    ),
  );
  return `${arrow} ${amount} ${compareText(delta, locale)}`;
}

/** Data blocks drawn from `channel_panel`: organic search, page clusters, and ads. */
export const SEO_BLOCK_ID: SeoBlockId = "seo-panel";
export const CLUSTER_BLOCK_ID: ClusterBlockId = "cluster-panel";
export const ADS_BLOCK_ID: AdsBlockId = "ads-panel";
// The product block, and the figure of store listings that can be split off from it
export { hasStoreFigure, PRODUCT_BLOCK_ID, PRODUCT_STORES_ID };

/** What a table is drawn as. */
export type TableForm = "steps" | "groups" | "bars" | "line" | "timeline" | "table";

type TableShape = Pick<
  Table,
  "steps" | "row_groups" | "columns" | "rows" | "verdict_column"
>;

const hasDates = ({ steps, row_groups: groups, columns, rows }: TableShape) =>
  !steps && !groups && Array.isArray(columns) && Array.isArray(rows) && dateFirstTable(rows);

/** The numbers of a table that is drawn as a chart; null for any other table. */
export function tableSeries(figure: TableShape, locale: ReportLocale): DatedSeries | null {
  return hasDates(figure) ? datedSeries(figure, locale) : null;
}

// Steps and groups name their columns in a legend, which has a mark for each and four of them
const LEGEND_MAX = 4;

/**
 * Steps when the rows of a table follow one another, groups when they are grouped. With a date in
 * every row it is a chart for numbers over time, and a timeline when each date has one thing to say.
 * Anything else is a plain table, whose header names the columns once.
 */
export function tableForm(figure: TableShape, locale: ReportLocale): TableForm {
  if (figure.steps || figure.row_groups) {
    const named = filledColumns(figure).length - (figure.steps ? 0 : 1);
    return named > LEGEND_MAX ? "table" : figure.steps ? "steps" : "groups";
  }
  const series = tableSeries(figure, locale);
  if (series) return series.form;
  return hasDates(figure) && eventColumn(figure) !== null ? "timeline" : "table";
}

/** A figure by its id. Reports loaded one chapter at a time lack the figures of other chapters. */
export function figureById(report: ReportDocument, id: string): Figure | undefined {
  for (const part of report.parts)
    for (const section of part.sections) {
      const found = section.figures.find((figure) => figure.fig_id === id);
      if (found) return found;
    }
  return undefined;
}

/**
 * Icon shown with a figure number, by how the figure is drawn. The form of a table depends on its
 * data; without the data at hand it gets the icon of a plain table.
 */
export type FigureIconKey =
  | "bars"
  | "line"
  | "share"
  | "change"
  | "table"
  | "steps"
  | "groups"
  | "timeline"
  | "numbers"
  | "quotes"
  | "contrast"
  | "checks"
  | "image"
  | "calc"
  | "video"
  | "audio"
  | "file"
  | "search"
  | "clusters"
  | "ads"
  | "plan";

/** Labels of figure numbers. Videos, audio, and files are each counted on their own. */
export const SERIES_LABEL_KEYS: Readonly<Record<FigureSeries, ReportMessage>> = {
  figure: "Fig. {no}",
  video: "Video {no}",
  audio: "Audio {no}",
  file: "File {no}",
};

export function figureIconKey(
  location: (Pick<FigureLocation, "id" | "form"> & { series?: FigureSeries }) | undefined,
  locale: ReportLocale,
  figure?: Figure,
): FigureIconKey {
  if (figure?.type === "table") return tableForm(figure, locale);
  const form = location?.form;
  switch (form) {
    case "bars":
    case "line":
    case "share":
    case "change":
    case "table":
      return form;
    case "kpis":
      return "numbers";
    case "quotes":
      return "quotes";
    case "bull_bear":
      return "contrast";
    case "probe_log":
      return "checks";
    case "screenshot":
      return "image";
    case "calc":
      return "calc";
    case "build_plan":
      return "plan";
    case "media":
      return location?.series && location.series !== "figure" ? location.series : "image";
  }
  if (location?.id === TRAFFIC_BLOCK_ID) return "line";
  if (location?.id === SEO_BLOCK_ID) return "search";
  if (location?.id === CLUSTER_BLOCK_ID) return "clusters";
  if (location?.id === ADS_BLOCK_ID) return "ads";
  if (location?.id === PRODUCT_BLOCK_ID || location?.id === PRODUCT_STORES_ID) return "image";
  return "table";
}

/**
 * Share of the site's estimated search visits, in percent, that comes from the listed searches for
 * its brand. A lower bound unless every keyword the site ranks for is known to be listed. Null when
 * there are no numbers to work it out from.
 */
export function seoBrandShare(
  seo: Pick<
    SeoPanel,
    "listed_keywords" | "listed_etv" | "listed_brand_etv" | "organic_etv" | "total_keywords"
  >,
): { percent: number; lowerBound: boolean } | null {
  const listed = seo.listed_keywords;
  const brand = seo.listed_brand_etv;
  const site = seo.organic_etv;
  if (listed <= 0 || brand === null || seo.listed_etv === null || site === null || site <= 0)
    return null;
  return {
    percent: (brand / site) * 100,
    lowerBound: seo.total_keywords === null || listed < seo.total_keywords,
  };
}

/**
 * The `limit` keywords with the most estimated visits, ties in the given order. Empty when none of
 * them brings any.
 */
export function seoKeywordBars(
  keywords: readonly Pick<SeoKeyword, "keyword" | "etv" | "brand" | "country">[],
  limit = 10,
): { keyword: string; etv: number; brand: boolean; country?: string }[] {
  const bars = keywords
    .flatMap(({ keyword, etv, brand, country }, index) =>
      typeof etv === "number" && Number.isFinite(etv) && etv >= 0
        ? [{ keyword, etv, brand, country, index }]
        : [],
    )
    .sort((a, b) => b.etv - a.etv || a.index - b.index)
    .slice(0, limit)
    .map(({ keyword, etv, brand, country }) => ({
      keyword,
      etv,
      brand,
      ...(country !== undefined ? { country } : {}),
    }));
  return bars.some((bar) => bar.etv > 0) ? bars : [];
}

// ---- Where search clicks come from ----

/**
 * From this share on, in percent, the first term turns the figure into a 100% bar with a legend.
 * The number list goes then, since both would say the same.
 */
export const SEO_DOMINANT_SHARE = 90;

/**
 * How a share is written. Anything between 0 and 1% is "<1%", and while there are other parts
 * nothing is rounded up to 100% but written ">99%", so that a tiny part and the rest add up.
 */
export function termShareText(percent: number, locale: ReportLocale, others: boolean): string {
  if (percent <= 0) return formatShare(0, locale);
  if (percent < 1) return `<${formatShare(1, locale)}`;
  if (others && Math.round(percent) >= 100) return `>${formatShare(99, locale)}`;
  return formatShare(Math.min(percent, 100), locale);
}

/**
 * Share of clicks that come from searches for the site's name. `atLeast` puts "at least" in front
 * when not every keyword is listed, except for "<1%" and ">99%", which are bounds already. Without
 * such a search in the list the share is 0%, or "<1%" when the list is incomplete.
 */
export function seoBrandTile(
  seo: Pick<SeoPanel, "brand_share" | "brand_share_lower_bound">,
  locale: ReportLocale,
): { value: string; atLeast: boolean } | null {
  const share = seo.brand_share;
  if (share === null || share === undefined) return null;
  const lowerBound = !!seo.brand_share_lower_bound;
  if (share <= 0)
    return {
      value: lowerBound ? `<${formatShare(1, locale)}` : formatShare(0, locale),
      atLeast: false,
    };
  const value = termShareText(share, locale, share < 100);
  return { value, atLeast: lowerBound && /^\d/.test(value) };
}

/** Combined share of the keywords not listed. Below 0.005 it is a rounding difference, so 0. */
export function seoTermsRest(terms: readonly { share: number }[]): number {
  const rest = 100 - terms.reduce((sum, term) => sum + term.share, 0);
  return rest >= 0.005 ? rest : 0;
}

export function seoTermsDominant(terms: readonly { share: number }[]): boolean {
  return (terms[0]?.share ?? 0) >= SEO_DOMINANT_SHARE;
}

/**
 * How many other keywords the site ranks for, or null when that cannot be told: a report on several
 * countries counts a keyword once for each of them.
 */
export function seoOtherTermCount(
  seo: Pick<SeoPanel, "organic_keywords" | "markets" | "terms">,
): number | null {
  if (seo.markets !== undefined || seo.organic_keywords === null) return null;
  const rest = seo.organic_keywords - (seo.terms?.length ?? 0);
  return rest > 0 ? rest : null;
}

/** The label that names the site in a domain: `example` in `example.com` and `a.example.co.uk`. */
export function siteNameStem(domain: string): string {
  const labels = domain
    .toLowerCase()
    .replace(/^www\./, "")
    .split(".")
    .filter(Boolean);
  if (labels.length <= 1) return labels[0] ?? "";
  // Suffixes of two parts, such as co.uk and com.au
  const twoPart =
    labels.length >= 3 &&
    /^[a-z]{2}$/.test(labels.at(-1) ?? "") &&
    /^(co|com|org|net|ac|gov|edu|ne|or|go)$/.test(labels.at(-2) ?? "");
  return labels.at(twoPart ? -3 : -2) ?? "";
}

/**
 * Splits a search term so that the site's name in it can be set in bold, whatever its case,
 * accents, spaces, dots, or hyphens. A term for the site (`brand`) that does not contain the name,
 * such as a misspelling, is bold as a whole.
 */
export function brandSpans(
  keyword: string,
  brand: boolean,
  domain: string,
): { text: string; bold: boolean }[] {
  if (!brand) return [{ text: keyword, bold: false }];
  // Lowercasing can add an accent of its own, as with the dotted capital I, so accents go last
  const fold = (text: string) => text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
  const stem = fold(siteNameStem(domain)).replace(/[^\p{L}\p{N}]/gu, "");
  const chars = [...keyword];
  const kept: { char: string; at: number }[] = [];
  chars.forEach((char, at) => {
    if (/[\p{L}\p{N}]/u.test(char)) kept.push({ char: fold(char), at });
  });
  // A character can take several code units. Each unit remembers its character, so that the
  // position indexOf finds can be turned back into one.
  const owner: number[] = [];
  const flat = kept
    .map((k, index) => {
      for (let unit = 0; unit < k.char.length; unit++) owner.push(index);
      return k.char;
    })
    .join("");
  const start = stem ? flat.indexOf(stem) : -1;
  if (start < 0) return [{ text: keyword, bold: true }];
  const first = owner[start] ?? 0;
  const last = owner[start + stem.length - 1] ?? kept.length - 1;
  const from = kept[first]?.at ?? 0;
  const to = (kept[last]?.at ?? chars.length - 1) + 1;
  return [
    { text: chars.slice(0, from).join(""), bold: false },
    { text: chars.slice(from, to).join(""), bold: true },
    { text: chars.slice(to).join(""), bold: false },
  ].filter((part) => part.text);
}

/** Countries noted behind a term: one or two by name, more as a number. */
export function termCountriesText(countries: readonly string[], locale: ReportLocale): string {
  if (countries.length <= 2)
    return formatList(
      countries.map((country) => regionName(country, locale)),
      locale,
      "plain",
    );
  return reportText(locale)("{count} countries", { count: countries.length });
}

/** Markets by estimated monthly visits, largest first, with unknown ones at the end. */
export function seoMarkets(markets: readonly SeoMarket[]): SeoMarket[] {
  return markets
    .map((market, index) => ({ market, index }))
    .sort((a, b) => (b.market.etv ?? -1) - (a.market.etv ?? -1) || a.index - b.index)
    .map(({ market }) => market);
}

/** A part of the page cluster bars: one URL pattern, or the rest put together. */
export interface ClusterSlice {
  key: string;
  /** URL pattern, empty for the rest. */
  template: string;
  /** Wording that the titles of sample pages share, or an empty string. */
  pattern: string;
  pages: number;
  /** The sitemap was not read to the end, so there may be more pages. */
  pagesLowerBound: boolean;
  /** Estimated visits a month, or null when unknown. One unknown pattern makes the rest unknown. */
  etv: number | null;
  /**
   * How many top keywords the visits cover, null when that is all of them. Not set for the rest.
   */
  etvKeywords: number | null;
  /** How many patterns are put together here, 0 for a single one. */
  other: number;
}

// There are five category colors, so patterns after the fifth are put together
const CLUSTER_COLORS = 5;

/**
 * Data for two 100% bars of the same patterns, one by pages and one by estimated visits. A bar
 * without anything to show is null, and so is `etv` when the visits of any pattern are unknown.
 * `partial` means that some visits only cover the top keywords, so their parts come out too small.
 */
export function clusterSlices(clusters: readonly ClusterCard[]): {
  slices: ClusterSlice[];
  pages: { total: number; lowerBound: boolean } | null;
  etv: { total: number; partial: boolean } | null;
} {
  const partialEtv = (card: ClusterCard) =>
    card.etv_keywords !== null &&
    card.ranked_keywords !== null &&
    card.etv_keywords < card.ranked_keywords;
  const one = (card: ClusterCard, index: number): ClusterSlice => ({
    key: `${index}:${card.template}`,
    template: card.template,
    pattern: card.title_pattern,
    pages: card.pages,
    pagesLowerBound: card.pages_lower_bound,
    etv: card.etv,
    etvKeywords: partialEtv(card) ? card.etv_keywords : null,
    other: 0,
  });
  const kept = clusters.length > CLUSTER_COLORS ? clusters.slice(0, CLUSTER_COLORS) : clusters;
  const rest = clusters.slice(kept.length);
  const slices = kept.map(one);
  if (rest.length)
    slices.push({
      key: "other",
      template: "",
      pattern: "",
      pages: rest.reduce((sum, card) => sum + card.pages, 0),
      pagesLowerBound: rest.some((card) => card.pages_lower_bound),
      etv: rest.every((card) => card.etv !== null)
        ? rest.reduce((sum, card) => sum + (card.etv ?? 0), 0)
        : null,
      etvKeywords: null,
      other: rest.length,
    });
  const pageTotal = clusters.reduce((sum, card) => sum + card.pages, 0);
  const etvKnown = clusters.every((card) => card.etv !== null);
  const etvTotal = clusters.reduce((sum, card) => sum + (card.etv ?? 0), 0);
  return {
    slices,
    pages:
      pageTotal > 0
        ? { total: pageTotal, lowerBound: clusters.some((card) => card.pages_lower_bound) }
        : null,
    etv: etvKnown && etvTotal > 0 ? { total: etvTotal, partial: clusters.some(partialEtv) } : null,
  };
}

/** What an ad library says about a site. */
export type AdsReading =
  /** `total` is a lower bound when `capped`. Only Meta has `active` and `inactive`, an estimate. */
  | {
      kind: "count";
      total: number;
      capped: boolean;
      listed: number;
      active: number | null;
      inactive: number | null;
    }
  /** Only the number of running ads is certain, not the total. */
  | { kind: "running"; active: number }
  /** The library's full list for the advertiser is empty. */
  | { kind: "none" }
  /** No match for the advertiser, or a failed lookup, which does not mean there are no ads. */
  | { kind: "unchecked"; status: string };

/**
 * Reads the record of an ad library. With running ads but no number of stopped ones the total is
 * not certain, so only the running ads are given.
 */
export function adsReading(
  entry: Pick<
    AdsNetwork,
    "status" | "total" | "capped" | "listed" | "active_total" | "inactive_total"
  >,
): AdsReading {
  if (entry.status === "empty") return { kind: "none" };
  if (entry.status !== "ok") return { kind: "unchecked", status: entry.status };
  if (entry.active_total !== null && entry.inactive_total === null)
    return { kind: "running", active: entry.active_total };
  return {
    kind: "count",
    total: entry.total,
    capped: entry.capped,
    listed: entry.listed,
    active: entry.active_total,
    inactive: entry.inactive_total,
  };
}

/** Ad libraries in the order they are drawn. */
export const ADS_NETWORKS = ["meta", "google", "tiktok"] as const;
export type AdsNetworkKey = (typeof ADS_NETWORKS)[number];

/** An ad library that is drawn: its record and what it says. */
export interface ShownAds {
  network: AdsNetworkKey;
  entry: AdsNetwork;
  reading: Exclude<AdsReading, { kind: "unchecked" }>;
}

/**
 * Ad libraries with a definite count (see `adsDefinite`), in the order they are drawn. The others
 * are left out, since a missing answer says nothing about the site's ads.
 */
export function shownAds(ads: Partial<Record<AdsNetworkKey, AdsNetwork>>): ShownAds[] {
  return ADS_NETWORKS.flatMap((network) => {
    const entry = ads[network];
    if (!entry || !adsDefinite(network, entry)) return [];
    const reading = adsReading(entry);
    return reading.kind === "unchecked" ? [] : [{ network, entry, reading }];
  });
}

// ---- Store listings ----

/** Store listings to draw, without those that could not be fetched. */
export function shownStoreApps(panel: ReportDocument["product_panel"]): StoreApp[] {
  return (panel.apps ?? []).filter((app) => SHOWN_STORE_STATUSES.has(app.status));
}

/**
 * The listing whose screenshots show while the store details are folded: the App Store's when it
 * has any, since both stores mostly carry the same ones.
 */
export function rowStoreApp(apps: readonly StoreApp[]): StoreApp | null {
  const withShots = apps.filter((app) => app.status === "ok" && app.screenshots?.length);
  return withShots.find((app) => app.store === "appstore") ?? withShots[0] ?? null;
}

/** Items as a line of their own, starting with a capital: "A, b, and c". */
export function listText(items: readonly string[], locale: ReportLocale): string {
  return capitalizeFirst(formatList(items, locale), locale);
}

/** Something that only shows once the store details are unfolded. */
export type StoreDetail =
  { kind: "shots"; store: StoreApp["store"] } | { kind: "iap" | "ratings" | "privacy" | "safety" };

/** What unfolding the store details adds, in the order it shows there. */
export function storeDetails(apps: readonly StoreApp[], row: StoreApp | null): StoreDetail[] {
  const listed = apps.filter((app) => app.status === "ok");
  const details: StoreDetail[] = listed
    .filter((app) => app !== row && app.screenshots?.length)
    .map((app): StoreDetail => ({ kind: "shots", store: app.store }));
  if (listed.some((app) => app.in_app_purchase_items?.length || app.in_app_purchase_range))
    details.push({ kind: "iap" });
  if (listed.some((app) => starRows(app.histogram).length || starRows(app.review_ratings).length))
    details.push({ kind: "ratings" });
  if (listed.some((app) => app.store === "appstore" && app.privacy_entries?.length))
    details.push({ kind: "privacy" });
  if (listed.some((app) => app.store === "play" && app.data_safety?.length))
    details.push({ kind: "safety" });
  return details;
}

/** Names of the stores, the same in every language. */
export const STORE_NAMES: Readonly<Record<StoreApp["store"], string>> = {
  appstore: "App Store",
  play: "Google Play",
};

// What else Apple's older addresses lead to: podcasts, music, books, and films
const ITUNES_MEDIA_RE =
  /^\/(?:[a-z]{2}\/)?(?:album|artist|audiobook|author|book|movie|music-video|playlist|podcast|tv-season)\//;

/** The store an address belongs to, or null for any other site. */
export function storeOfUrl(url: string | null | undefined): StoreApp["store"] | null {
  let host = "";
  let path = "";
  try {
    const parsed = url ? new URL(url) : null;
    host = parsed?.hostname.replace(/^www\./, "") ?? "";
    path = parsed?.pathname ?? "";
  } catch {
    return null;
  }
  if (host === "apps.apple.com") return "appstore";
  if (host === "itunes.apple.com") return ITUNES_MEDIA_RE.test(path) ? null : "appstore";
  if (host === "play.google.com") return "play";
  return null;
}

/** Ratings with this many stars; `share` is their part of all ratings, from 0 to 1. */
export interface StarRow {
  star: number;
  count: number;
  share: number;
}

/** Rows from five stars to one, from counts keyed "1" to "5". Empty when there are no ratings. */
export function starRows(counts: Readonly<Record<string, number>> | undefined): StarRow[] {
  const rows = [5, 4, 3, 2, 1].map((star) => ({
    star,
    count: Math.max(0, counts?.[String(star)] ?? 0),
  }));
  const total = rows.reduce((sum, row) => sum + row.count, 0);
  return total ? rows.map((row) => ({ ...row, share: row.count / total })) : [];
}

/** How far five stars are filled for a rating: 4.8 gives 96%. */
export function starFill(rating: number): string {
  return `${Math.round(Math.min(Math.max(rating, 0), 5) * 200) / 10}%`;
}

/** One of the App Store's privacy cards: the kinds of data on it and their uses. */
export interface PrivacyCard {
  type: StorePrivacyEntry["type"];
  categories: string[];
  purposes: string[];
}

// Order of the cards on a store page
const PRIVACY_CARD_ORDER: readonly StorePrivacyEntry["type"][] = [
  "Data Used to Track You",
  "Data Linked to You",
  "Data Not Linked to You",
];

/** Groups privacy entries into the App Store's cards. Cards without entries are left out. */
export function privacyCards(entries: readonly StorePrivacyEntry[]): PrivacyCard[] {
  return PRIVACY_CARD_ORDER.flatMap((type) => {
    const own = entries.filter((entry) => entry.type === type);
    if (!own.length) return [];
    return [
      {
        type,
        categories: [...new Set(own.map((entry) => entry.category))],
        purposes: [...new Set(own.flatMap((entry) => (entry.purpose ? [entry.purpose] : [])))],
      },
    ];
  });
}

// ---- Titles of data blocks and terms of the stores ----

/** Title of the store listings. It names the store when there is only one. */
export function storesTitle(
  listed: readonly Pick<StoreApp, "store">[],
  locale: ReportLocale,
): string {
  const t = reportText(locale);
  const [only] = listed;
  return listed.length === 1 && only
    ? t("App store ({store})", { store: STORE_NAMES[only.store] })
    : t("App stores (App Store and Google Play)");
}

/**
 * Title of a data block that brings none of its own. A product block with nothing but store
 * listings is titled like them; without the panel, as for a figure of another chapter, it is taken
 * to hold screenshots.
 */
export function dataBlockTitle(
  id: string,
  panel: ReportDocument["product_panel"] | undefined,
  locale: ReportLocale,
): string {
  const t = reportText(locale);
  const listed = panel ? shownStoreApps(panel).filter((app) => app.status === "ok") : [];
  switch (id) {
    case TRAFFIC_BLOCK_ID:
      return t("Monthly visits and channel mix");
    case SEO_BLOCK_ID:
      return t("Organic search and backlinks");
    case CLUSTER_BLOCK_ID:
      // Does not call them template pages: whether they are is for the text of the report to say
      return t("Pages and visits by URL pattern");
    case ADS_BLOCK_ID:
      return t("Ad placements");
    case PRODUCT_BLOCK_ID:
      return panel && listed.length && !hasStoreFigure(panel)
        ? storesTitle(listed, locale)
        : t("Product look (website screenshots)");
    case PRODUCT_STORES_ID:
      return listed.length ? storesTitle(listed, locale) : t("Product look (website screenshots)");
  }
  return "";
}

// Fixed terms of the stores are looked up by their original wording, as `<prefix>.<term>` with
// straight apostrophes. A term that is not in the dictionary stays as the store wrote it.
function storeWord(prefix: string, key: string, locale: ReportLocale, fallback = key): string {
  const id = `${prefix}.${key.replaceAll("’", "'")}`;
  return isReportMessage(id) ? reportText(locale)(id) : fallback;
}

/** Category of a listing, looked up by Apple's name for it or by Google Play's category code. */
export function storeGenre(
  app: Pick<StoreApp, "store" | "genre" | "category_code">,
  locale: ReportLocale,
): string {
  const genre = app.genre ?? "";
  if (app.store === "play" && app.category_code)
    return storeWord("playCategory", app.category_code, locale, genre);
  return genre ? storeWord("appStoreGenre", genre, locale) : "";
}

/** Age or content rating. The App Store's, such as "12+", need no translation; Google Play's do. */
export function storeContentRating(
  app: Pick<StoreApp, "store" | "content_rating">,
  locale: ReportLocale,
): string {
  const rating = app.content_rating ?? "";
  return app.store === "play" && rating ? storeWord("playRating", rating, locale) : rating;
}

/** Price of an app, "Free" for 0, or an empty string when unknown. */
export function storePrice(
  app: Pick<StoreApp, "price_amount" | "currency">,
  locale: ReportLocale,
): string {
  const amount = app.price_amount;
  if (amount === null || amount === undefined) return "";
  if (amount === 0) return reportText(locale)("Free");
  return app.currency
    ? formatAmount(amount, app.currency, locale, true)
    : formatDecimal(amount, locale);
}

/** Price of an in-app purchase, or the store's own text when it could not be read as an amount. */
export function purchasePrice(
  item: StoreInAppPurchase,
  currency: string | undefined,
  locale: ReportLocale,
): string {
  return item.amount !== null && currency
    ? formatAmount(item.amount, currency, locale, true)
    : item.price;
}

/** Google Play's price range for in-app purchases, per item; empty when it gives none. */
export function purchaseRange(
  app: Pick<StoreApp, "in_app_purchase_range" | "currency">,
  locale: ReportLocale,
): string {
  const range = app.in_app_purchase_range;
  if (!range || !app.currency) return "";
  const t = reportText(locale);
  const low = formatAmount(range.low, app.currency, locale, true);
  if (range.low === range.high) return t("{price} per item", { price: low });
  return t("{low}–{high} per item", {
    low,
    high: formatAmount(range.high, app.currency, locale, true),
  });
}

/** Downloads on Google Play, by the lower end of its range: "500K+". Empty when unknown. */
export function storeInstalls(app: Pick<StoreApp, "installs_min">, locale: ReportLocale): string {
  return app.installs_min === null || app.installs_min === undefined
    ? ""
    : `${formatCompact(app.installs_min, locale)}+`;
}

/** A kind of data on a privacy card, such as Contact Info, in the report's language. */
export function privacyCategoryName(category: string, locale: ReportLocale): string {
  return storeWord("privacyCategory", category, locale);
}

/** A use of the data on a privacy card, such as Analytics, in the report's language. */
export function privacyPurposeName(purpose: string, locale: ReportLocale): string {
  return storeWord("privacyPurpose", purpose, locale);
}

// After the first clause the words "data types" are left out
const PRIVACY_CLAUSES: Readonly<
  Record<StorePrivacyEntry["type"], { first: ReportMessage; rest: ReportMessage }>
> = {
  "Data Used to Track You": {
    first: "{count} data types used to track you",
    rest: "{count} data types used to track you",
  },
  "Data Linked to You": {
    first: "{count} data types linked to you",
    rest: "{count} linked to you",
  },
  "Data Not Linked to You": {
    first: "{count} data types not linked to you",
    rest: "{count} not linked to you",
  },
};

/**
 * App Store privacy labels in one line, by the number of data types on each card: "2 data types
 * used to track you, 5 linked to you". Empty without labels.
 */
export function privacySummary(
  entries: readonly StorePrivacyEntry[],
  locale: ReportLocale,
): string {
  const t = reportText(locale);
  const clauses = privacyCards(entries).map((card, i) => {
    const copy = PRIVACY_CLAUSES[card.type];
    return t(i === 0 ? copy.first : copy.rest, { count: card.categories.length });
  });
  return formatList(clauses, locale, "plain");
}

// How Google Play lists data types: "Location", "Location and Personal info", or "Location,
// Personal info and 6 others"
const PLAY_DATA_TYPES_RE = /^(.+?)(?: and (\d+) others?)?$/;

// Such a list in the report's language, or the original when any part of it is unknown
function dataTypesText(detail: string, locale: ReportLocale): string {
  const match = PLAY_DATA_TYPES_RE.exec(detail.trim());
  if (!match?.[1]) return detail;
  const words = match[1].split(/, | and /).map((name) => {
    const id = `playDataType.${name.trim()}`;
    return isReportMessage(id) ? reportText(locale)(id) : null;
  });
  if (!words.length || words.some((word) => word === null)) return detail;
  const names = words as string[];
  const others = Number(match[2] ?? 0);
  if (!others) return formatList(names, locale);
  return reportText(locale)("{names} and {count} others", {
    names: formatList(names, locale, "plain"),
    count: others,
  });
}

/**
 * An entry of Google Play's data safety section in the report's language. Details other than a list
 * of data types stay as the store wrote them.
 */
export function dataSafetyText(
  item: StoreDataSafety,
  locale: ReportLocale,
): { headline: string; detail: string } {
  return {
    headline: storeWord("dataSafety", item.headline, locale),
    detail: item.detail ? dataTypesText(item.detail, locale) : "",
  };
}

/** The status all of them share, or null when they differ. */
export function uniformStatus<T extends string>(statuses: readonly T[]): T | null {
  const [first] = statuses;
  return first !== undefined && statuses.every((status) => status === first) ? first : null;
}

/** The status if it is worth pointing out, which `verified` is not. */
export function notableStatus<T extends string>(status: T | null | undefined): T | undefined {
  return status && status !== "verified" ? status : undefined;
}

/**
 * How a figure tells which numbers are not verified. When all of them share such a status, a line
 * below the figure says so (`whole`). When they differ, their names carry marks (`marks`, from
 * status to mark) that the line explains. Verified numbers are not mentioned.
 */
export function footnoteLayout<T extends string>(statuses: readonly T[]): FootnoteLayout<T> {
  const marks = new Map<T, string>();
  const whole = notableStatus(uniformStatus(statuses));
  if (whole) return { whole, marks };
  for (const status of statuses) {
    const shown = notableStatus(status);
    if (shown && !marks.has(shown))
      marks.set(shown, FOOTNOTE_MARKS[marks.size] ?? FOOTNOTE_MARKS[0]);
  }
  return { marks };
}

/** The date of a reading, unless it is in the research month, which readers assume anyway. */
export function notableDate(date: string | null | undefined, runDate: string): string | undefined {
  return date && date.slice(0, 7) !== runDate.slice(0, 7) ? date : undefined;
}

/** Indices of the bars in drawing order: by value, largest first, or as given. */
export function barOrder(values: readonly number[], order: "value" | "given"): number[] {
  const indices = values.map((_, i) => i);
  return order === "given"
    ? indices
    : indices.sort((a, b) => (values[b] ?? 0) - (values[a] ?? 0) || a - b);
}

// Upright columns take up to this many bars and labels up to this wide (CJK characters count 2)
const COLUMNS_MAX = 8;
const COLUMN_LABEL_MAX_WIDTH = 10;
// All columns together on the narrowest phones, 320px wide, with 12px between two of them
const COLUMNS_ROOM = 276;
const COLUMN_GAP = 12;
const COLUMN_TEXT_SIZE = 13.5;
// Free at least between the names, or the numbers, of two neighbors
const COLUMN_TEXT_GAP = 3;

/**
 * Whether bars stand upright: a few items in a given order with short labels, such as star ratings
 * or tiers, read as a sequence from left to right. No name or number (`values`, as printed) may touch
 * the one beside it on any phone, with names on two lines at most. Otherwise the bars lie flat, each
 * with its name in a row of its own.
 */
export function barsAsColumns(
  labels: readonly string[],
  order: "value" | "given",
  values: readonly string[] = [],
): boolean {
  if (order !== "given" || labels.length > COLUMNS_MAX) return false;
  if (labels.some((label) => textWidth(label.trim()) > COLUMN_LABEL_MAX_WIDTH)) return false;
  // From the middle of one column to that of the next. Texts are centered on their columns and may be
  // wider, and those at the ends reach into the padding of the figure.
  const pitch = (COLUMNS_ROOM + COLUMN_GAP) / labels.length;
  const apart = (widths: readonly number[]) =>
    widths.every((width, i) => {
      const next = widths[i + 1];
      return next === undefined || (width + next) / 2 + COLUMN_TEXT_GAP <= pitch;
    }) && Math.max(widths[0] ?? 0, widths.at(-1) ?? 0) <= pitch + COLUMN_GAP;
  const names = labels.map((label) =>
    wrappedLines(label, pitch - COLUMN_GAP, (text) => linePx(text, COLUMN_TEXT_SIZE)),
  );
  return (
    names.every((lines) => lines.length <= 2) &&
    apart(names.map((lines) => Math.max(...lines))) &&
    apart(values.map((value) => linePx(value, COLUMN_TEXT_SIZE, { bold: true })))
  );
}

// Widest cell of a first column that stays on one line (CJK characters count 2)
const FIRST_COLUMN_NOWRAP_MAX = 18;
// Dates are up to 19 wide, in Chinese
const DATES_NOWRAP_MAX = 20;

/**
 * Whether the first column of a table stays on one line, which it does when every cell is short. It
 * names the rows, and broken names are hard to read. Citations do not count.
 */
export function shortFirstColumn(cells: readonly string[]): boolean {
  return (
    cells.length > 0 &&
    cells.every((cell) => textWidth(stripCitations(cell).trim()) <= FIRST_COLUMN_NOWRAP_MAX)
  );
}

/** The same for written dates, which stay on one line in tables with few columns. */
export function shortDates(names: readonly string[], columns: number): boolean {
  // They have marks without a width where they may wrap, and where not
  const shown = (name: string) => stripCitations(name).replace(/[\u200b\u2060]/g, "").trim();
  return (
    columns <= DATED_COLUMNS_ROOMY &&
    names.every((name) => textWidth(shown(name)) <= DATES_NOWRAP_MAX)
  );
}

/**
 * Columns after the first whose cells are numbers to compare: every filled one is short and has a
 * digit, like "$8", "#12", "30 hours", or a date. Columns have no type in the data, so how their
 * cells are written has to tell. `numericColumn` is stricter and only for alignment.
 */
export function numberColumns({
  columns,
  rows,
  verdict_column: verdict,
}: Pick<Table, "columns" | "rows" | "verdict_column">): number[] {
  return columns.flatMap((_, col) => {
    if (col === 0 || col === verdict) return [];
    const filled = rows
      .map((row) => stripCitations(row[col] ?? "").trim())
      .filter((cell) => !emptyCell(cell));
    const numbers = filled.every((cell) => /\d/.test(cell) && textWidth(cell) <= NUMBER_CELL_MAX);
    return filled.length > 0 && numbers ? [col] : [];
  });
}

/**
 * Whether a table is mostly numbers: at least two columns of them, and at least half of those after
 * the first. Verdicts count as neither.
 */
export function mostlyNumbers(
  figure: Pick<Table, "columns" | "rows" | "verdict_column">,
): boolean {
  const others = figure.columns.length - (figure.verdict_column === undefined ? 1 : 2);
  const numbers = numberColumns(figure).length;
  return numbers >= 2 && numbers * 2 >= others;
}

/**
 * Estimated width (px) of a text that should stay on one line in a table on phones. Medium weight,
 * and Chinese at small sizes, run up to 3% wider than the average that textPx counts with.
 */
function phoneCellPx(text: string, size: number): number {
  return Math.ceil(textPx(text, size) * 1.04);
}

// Widest column of names in a card, about 30% of the width of a phone
const CARD_NAMES_MAX = 108;

/**
 * Width (px) of the column names beside the cells when rows are cards: that of the longest,
 * estimated, up to a limit from which they wrap.
 */
export function cardNamesWidth(columns: readonly string[]): number {
  const widest = Math.max(0, ...columns.slice(1).map((name) => phoneCellPx(name, 12.5)));
  return Math.min(CARD_NAMES_MAX, widest);
}

// Widest cells among numbers on phones, before text wraps: 9em for the first column, 15em for the
// others, and 5.5em for the name above a column of numbers, each with 21px of padding and line
const NAME_CELL_MAX = 126;
const TEXT_CELL_MAX = 210;
const NUMBER_HEAD_MAX = 69;
const CELL_FRAME = 21;

/**
 * Least widths (px) of the columns when a table of numbers scrolls sideways on phones. Without them
 * text would wrap after every word, and rows would be too high to compare. `cites` is the room that
 * source numbers take after the text of a cell.
 */
export function numberTableWidths(
  { columns, rows }: Pick<Table, "columns" | "rows">,
  numbers: readonly number[],
  cites: (row: number, col: number) => number = () => 0,
): number[] {
  return columns.map((name, col) => {
    if (numbers.includes(col))
      return Math.min(NUMBER_HEAD_MAX, phoneCellPx(name, 12.5)) + CELL_FRAME;
    const widest = Math.max(
      ...rows.map((row, r) => phoneCellPx(stripCitations(row[col] ?? ""), 14) + cites(r, col)),
    );
    return Math.min(col === 0 ? NAME_CELL_MAX : TEXT_CELL_MAX, widest) + CELL_FRAME;
  });
}

// Up to this many columns the dates of a table stay on one line
const DATED_COLUMNS_ROOMY = 4;
// Bounds of the least width of a column beside dates, with 25px of padding and line. In a table with
// more columns, words have to be shorter to stay whole.
const WORD_COLUMN_MIN = 91;
const WORD_COLUMN_MAX = 136;
const WORD_COLUMN_MAX_TIGHT = 118;
const WORD_COLUMN_FRAME = 25;
// Words with the marks around them, which stay on their line. Han and kana wrap after any character.
const WORD_RE = /[^\s\u200b\u2e80-\u2fff\u3040-\ufeff]+/gu;

/**
 * Least widths (px) of the columns of a table of dates, which often has a column more than others:
 * enough for the longest word in each, so that only addresses and the like break inside. `names` are
 * the dates as written.
 */
export function datedTableWidths(
  { columns, rows }: Pick<Table, "columns" | "rows">,
  names: readonly string[],
): number[] {
  const max = columns.length > DATED_COLUMNS_ROOMY ? WORD_COLUMN_MAX_TIGHT : WORD_COLUMN_MAX;
  return columns.map((name, col) => {
    const words =
      col === 0
        ? names.map(longestDateLine)
        : [name, ...rows.map((row) => row[col] ?? "")].flatMap(
            (cell) => stripCitations(cell).match(WORD_RE) ?? [],
          );
    const longest = Math.max(0, ...words.map((word) => phoneCellPx(word, 14)));
    return Math.min(max, Math.max(WORD_COLUMN_MIN, longest + WORD_COLUMN_FRAME));
  });
}

/** The longer line of a written date that wraps after its year. */
export function longestDateLine(name: string): string {
  return name
    .split(/[ \u200b]/u)
    .reduce((a, b) => (textPx(b, 14) > textPx(a, 14) ? b : a), "");
}

/**
 * The unit a whole figure shares, in words: "visits/month", "USD per 1M characters". Languages that
 * are not written in Latin letters name the currency instead of giving its code. Undefined for
 * plain numbers and for percentages, which carry their sign.
 */
export function unitCaption(figure: Quantity, locale: ReportLocale): string | undefined {
  const format = unitFormat(figure.unit);
  if (format === "percent") return undefined;
  const per = figure.per === undefined ? "" : perWord(figure.per, locale);
  if (format === "money") {
    if (!figure.currency) return undefined;
    const code = figure.currency.toUpperCase();
    const name = writingScript(locale) === "Latn" ? code : currencyName(code, locale);
    return joinUnit(name, per);
  }
  // The plural ("people"). A plain number would leave only its rate ("/day"), which says nothing.
  const word = unitSuffix(figure.unit, undefined, 2, locale);
  return word ? joinUnit(word, per) : undefined;
}

/**
 * What all bars have in common and the subtitle says once: the unit, when there are words for it,
 * and "about", when every value is approximate. The rows then only show numbers.
 */
export function barsShared(
  items: readonly { qualifier: string }[],
  figure: Quantity,
  locale: ReportLocale,
): { unit?: string; about: boolean } {
  const about = items.length > 1 && items.every((item) => item.qualifier === "about");
  const unit = unitCaption(figure, locale);
  return unit === undefined ? { about } : { unit, about };
}

// Source numbers behind the value of a bar take this much on one line, or they wrap (figures.css)
const BAR_CITES_MAX = 190;

/** Room in px that source numbers take behind the value of a bar, by their text ("1, 28"). */
export function barCitesWidth(cites: string): number {
  return cites ? Math.min(Math.ceil(cites.length * 6.2) + 16, BAR_CITES_MAX) : 0;
}

/** Room in px to keep free behind the bars for their values, in 14px text. */
export function barValueReserve(values: readonly string[]): number {
  return Math.ceil(Math.max(0, ...values.map((value) => textWidth(value))) * 7.6) + 8;
}

// ---- Width of figures ----

/**
 * Widths a figure can have, in px with its padding and border. Content is rounded up to one of
 * these, so that figures on a page never differ by just a few pixels; anything wider fills the
 * column. The container queries in figures.css apply a step only in a column at least 100px wider.
 */
export const FIGURE_STEPS = [420, 560, 700] as const;
export type FigureStep = (typeof FIGURE_STEPS)[number];

// Up to 3% above a step still counts as that step; the text wraps to make up for it
const FIGURE_STEP_SLACK = 1.03;
// Padding (22px) and border (1px) on both sides of a figure
const FIGURE_FRAME = 46;

/**
 * Least width of figures with a chart and table switch, which puts them on the 560 step. The switch
 * takes 100px on either side of the title and at 420 would leave it only 170px.
 */
export const FIGURE_SWITCH_MIN = 500;

/**
 * The smallest step the content fits into. Undefined fills the column: for wider content, and for
 * forms that give no width, such as lines and timelines.
 */
export function figureStep(natural: number | null | undefined): FigureStep | undefined {
  if (natural === null || natural === undefined || !Number.isFinite(natural)) return undefined;
  return FIGURE_STEPS.find((step) => natural <= step * FIGURE_STEP_SLACK);
}

/**
 * Estimated width in px of a source number in text of `size`. From cites.css: a 0.18em gap, 0.76em
 * text at about 0.65em per character, and 0.36em of padding on both sides.
 */
export function citePx(text: string, size: number): number {
  if (!text) return 0;
  return Math.ceil(size * 0.18 + size * 0.76 * (0.72 + 0.65 * [...text].length));
}

// Chinese figure titles are 19px (`.rq-fig-title` in figures.css). Their narrowest line is about
// 310px wide, on a 360px phone as well as at the 560 step next to the switch. The figure number at
// its start takes 83px with two digits. All widths are estimates, so a little room is kept free.
const ZH_FIGURE_TITLE_FONT = 19;
const ZH_FIGURE_TITLE_ROOM = 300;
const ZH_FIGURE_CHIP = 83;
// Punctuation at the end of a clause. An enumeration comma is not: the items it joins belong together
const CLAUSE_END_RE = /(?<=[\uff0c\u3002\uff1b\uff1a\uff01\uff1f])/;

export interface FigureTitle {
  /** The title cut where Chinese meets Latin text, or into words; lines may break between the runs. */
  runs: string[];
  /** Whether lines may only break between words (`word-break: keep-all`). */
  keep: boolean;
}

/**
 * How a Chinese figure title wraps. It breaks at punctuation and between scripts if its longest run
 * fits on the narrowest line behind the figure number; a longer run would leave the number alone on
 * the first line. It also does if every clause fits, as only the first has the number before it.
 * Other titles break between words, or anywhere as long as `words` is not set (see zhWords).
 */
export function figureTitle(text: string, { words = false } = {}): FigureTitle {
  const beside = ZH_FIGURE_TITLE_ROOM - ZH_FIGURE_CHIP;
  const { runs, longest } = zhTitleRuns(text, ZH_FIGURE_TITLE_FONT, "figure_title", [beside]);
  const px = (piece: string) => textPx(piece, ZH_FIGURE_TITLE_FONT);
  const [first = "", ...clauses] = runs.join("").split(CLAUSE_END_RE);
  const inClauses =
    clauses.length > 0 &&
    px(first) <= beside &&
    clauses.every((clause) => px(clause) <= ZH_FIGURE_TITLE_ROOM);
  if (longest <= beside || inClauses) return { runs, keep: true };
  if (!words) return { runs, keep: false };
  const pieces = runs.flatMap((run) => (/\p{Script=Han}/u.test(run) ? zhWords(run) : [run]));
  return pieces.every((piece) => px(piece) <= beside)
    ? { runs: pieces, keep: true }
    : { runs, keep: false };
}

/**
 * A row of a number list, for its width. `tail` is the width in px of the mark and source numbers
 * behind the label, and `notes` are the small lines below it.
 */
export interface NumberRowSize {
  label: string;
  tail?: number;
  notes?: readonly string[];
  qualifier?: string;
  value: string;
  unit?: string;
}

function numberValuePx(row: NumberRowSize): number {
  const qualifier = row.qualifier ? textPx(row.qualifier, 15) + 4 : 0;
  // Chinese measure words follow the number directly, other units after 4px
  const unit = row.unit
    ? textPx(row.unit, 15) + (textWidth([...row.unit][0] ?? "") === 2 ? 0 : 4)
    : 0;
  return qualifier + textPx(row.value, 15) + unit;
}

/** Width of a number list: the longest label or note, a 24px gap, and the widest value. */
export function numberListWidth(rows: readonly NumberRowSize[]): number {
  const label = Math.max(
    0,
    ...rows.map((row) =>
      Math.max(
        textPx(row.label, 15) + (row.tail ?? 0),
        ...(row.notes ?? []).map((note) => textPx(note, 12.5)),
      ),
    ),
  );
  return FIGURE_FRAME + label + 24 + Math.max(0, ...rows.map(numberValuePx));
}

// Below the first width the lengths of bars are hard to compare; above the second labels wrap
const BAR_TRACK_MIN = 260;
const BAR_LABEL_MAX = 340;
// Bars, donuts, and before-and-after rows take their phone layout in containers under 420px, so
// they need the 560 step at least
const NARROW_FORM_MIN = 500;

/**
 * Width of horizontal bars: the labels and the notes below them, a 14px gap, and the bars with the
 * values behind them (`reserve`).
 */
export function barsWidth(
  labels: readonly { text: string; note?: string }[],
  reserve: number,
): number {
  const label = Math.min(
    BAR_LABEL_MAX,
    Math.max(
      0,
      ...labels.map((label) =>
        Math.max(textPx(label.text, 14), label.note ? textPx(label.note, 12) : 0),
      ),
    ),
  );
  return Math.max(
    NARROW_FORM_MIN,
    FIGURE_FRAME + label + 14 + Math.max(BAR_TRACK_MIN, reserve + 160),
  );
}

/**
 * Width of upright columns, each at least 64px and 12px apart. Notes below the labels widen all of
 * them until the longest one fits on two lines, up to 160px.
 */
export function columnsWidth(count: number, caveats: readonly string[]): number {
  const column = Math.max(
    64,
    ...caveats.map((caveat) => Math.min(Math.ceil(textPx(caveat, 12) / 2), 160)),
  );
  return FIGURE_FRAME + count * column + Math.max(0, count - 1) * 12;
}

/** A legend row, for its width; `tail` is that of the source numbers behind the values, in px. */
export interface LegendRowSize {
  label: string;
  notes?: readonly string[];
  values: readonly string[];
  tail?: number;
}

function legendPx(rows: readonly LegendRowSize[]): number {
  const name = Math.max(
    0,
    ...rows.map((row) =>
      Math.max(textPx(row.label, 14), ...(row.notes ?? []).map((note) => textPx(note, 12))),
    ),
  );
  const value = Math.max(
    0,
    ...rows.map((row) => Math.max(0, ...row.values.map((v) => textPx(v, 14))) + (row.tail ?? 0)),
  );
  // A 10px swatch, then 10px before the label and before the value
  return 10 + 10 + name + 10 + value;
}

/**
 * Width of a share figure: a 132px donut, a 24px gap, and a legend of up to 420px, or a 100% bar of
 * at least 300px with the legend below it.
 */
export function shareWidth(form: "donut" | "bar", rows: readonly LegendRowSize[]): number {
  const legend = legendPx(rows);
  return form === "donut"
    ? Math.max(NARROW_FORM_MIN, FIGURE_FRAME + 132 + 24 + Math.min(420, legend))
    : FIGURE_FRAME + Math.max(300, legend);
}

/**
 * Width of before-and-after rows. Labels take 1.2 parts and each side one part, at least 100px so
 * that its thin bar has room, with 16px between the columns.
 */
export function changeWidth(
  labels: readonly string[],
  before: readonly string[],
  after: readonly number[],
): number {
  const unit = Math.max(
    100,
    ...labels.map((label) => textPx(label, 14) / 1.2),
    ...before.map((value) => textPx(value, 14)),
    ...after,
  );
  return Math.max(NARROW_FORM_MIN, Math.ceil(FIGURE_FRAME + unit * 3.2 + 32));
}

/** A table column: its header, its least width, and its cells' widths without wrapping (px). */
export interface TableColumnSize {
  head: string;
  cells: readonly number[];
  min: number;
}

/** Width of a table in which no cell wraps. Each column adds 24px of padding and a 1px line. */
export function tableWidth(columns: readonly TableColumnSize[]): number {
  return (
    FIGURE_FRAME +
    1 +
    columns.reduce(
      (sum, column) => sum + Math.max(column.min, textPx(column.head, 12.5), ...column.cells) + 25,
      0,
    )
  );
}

/**
 * Indices of the points with a date on the axis: about `maxLabels` at even steps, and always the
 * last one. The one before it goes if it is less than a step away, so that they do not collide.
 */
export function axisTickIndexes(count: number, maxLabels: number): number[] {
  if (count <= 0) return [];
  const every = Math.ceil(count / Math.max(1, maxLabels));
  const last = count - 1;
  const shown = Array.from({ length: count }, (_, i) => i).filter((i) => i % every === 0);
  const lastRegular = shown.at(-1) ?? 0;
  if (lastRegular !== last) {
    if (last - lastRegular < every && shown.length > 1) shown.pop();
    shown.push(last);
  }
  return shown;
}

// Most parts of a donut. There are five category colors, so the sixth and seventh part are grey.
const DONUT_MAX_PARTS = 7;

/** Two to seven parts make a donut with names and shares beside it, any other number a 100% bar. */
export function shareForm(shares: readonly number[]): "donut" | "bar" {
  return shares.length >= 2 && shares.length <= DONUT_MAX_PARTS ? "donut" : "bar";
}

/**
 * A percentage, whole from 10 on and with one decimal below: "55%", "1.6%". What one decimal cannot
 * hold is "<0.1%", so that only nothing at all is 0%.
 */
export function formatShare(percent: number, locale: ReportLocale): string {
  if (percent > 0 && percent < 0.05) return `<${formatPercent(0.1, locale, 1)}`;
  const value = percent >= 10 ? Math.round(percent) : Math.round(percent * 10) / 10;
  return formatPercent(value, locale, 1);
}

/** Levels of the verdict column of a table, from best to worst. */
export const VERDICT_LEVELS = [
  "strong",
  "partial",
  "weak",
  "none",
  "stopped",
  "not_tried",
] as const;

/** Row indices from the best verdict to the worst; rows of the same level keep their order. */
export function verdictOrder(levels: readonly (typeof VERDICT_LEVELS)[number][]): number[] {
  const rank = (i: number) => VERDICT_LEVELS.indexOf(levels[i] ?? "not_tried");
  return levels.map((_, i) => i).sort((a, b) => rank(a) - rank(b) || a - b);
}

/**
 * Letters for a missing avatar. Latin names give the first letter of their first two words, or only
 * of the first when the second does not start with a letter; names in other scripts give their
 * first character. Symbols in front, such as `@`, are skipped.
 */
export function initialsOf(name: string): string {
  const words = name
    .trim()
    .replace(/^[^\p{L}\p{N}]+/u, "")
    .split(/[\s_\-|·•/]+/u)
    .filter(Boolean);
  const [first = "", second = ""] = words;
  const head = [...first][0] ?? "";
  if (!head) return "";
  if (!/\p{Script=Latin}/u.test(head)) return head;
  const next = [...second][0] ?? "";
  return (/\p{Script=Latin}/u.test(next) ? head + next : head).toUpperCase();
}

/**
 * How many readings at the start are 0. The site was not online yet or had too few visits to
 * measure, so these months are drawn as a grey area and not as zero visits.
 */
export function leadingZeros(values: readonly number[]): number {
  const first = values.findIndex((value) => value !== 0);
  return first === -1 ? values.length : first;
}

// A channel needs this share (0 to 1) for a part of its own, and only so many get one
const CHANNEL_SLICE_MIN = 0.05;
const CHANNEL_SLICES_MAX = 4;
const CHANNEL_SPLIT_RE = /^(.+)_(organic|paid)$/;

/** A top-level channel, its share (0 to 1), and the organic and paid parts it splits into. */
export interface ChannelSlice {
  key: string;
  share: number;
  parts: { key: string; share: number }[];
}

/** Top-level channels, largest first. `X_organic` and `X_paid` go under `X` if that is listed. */
export function channelTree(
  channels: readonly { channel: string; share: number }[],
): ChannelSlice[] {
  const keys = new Set(channels.map((item) => item.channel));
  const parentOf = (key: string) => {
    const parent = CHANNEL_SPLIT_RE.exec(key)?.[1];
    return parent && keys.has(parent) ? parent : null;
  };
  return channels
    .filter((item) => !parentOf(item.channel))
    .map((item) => ({
      key: item.channel,
      share: item.share,
      parts: channels
        .filter((part) => parentOf(part.channel) === item.channel)
        .map((part) => ({ key: part.channel, share: part.share })),
    }))
    .sort((a, b) => b.share - a.share);
}

/** Months in the table of visits, without those at the start that have no reading. */
export function trafficTableMonths(
  trend: readonly { month: string; visits: number }[],
): { month: string; visits: number }[] {
  return trend.slice(leadingZeros(trend.map((month) => month.visits)));
}

/** Parts of the channel mix. Small channels are put together in `other`, which still lists them. */
export function channelSlices(channels: readonly { channel: string; share: number }[]): {
  slices: ChannelSlice[];
  other: { share: number; channels: { key: string; share: number }[] } | null;
} {
  const top = channelTree(channels);
  const slices = top.filter((item, i) => i < CHANNEL_SLICES_MAX && item.share >= CHANNEL_SLICE_MIN);
  const rest = top.filter((item) => !slices.includes(item));
  return {
    slices,
    other: rest.length
      ? {
          share: rest.reduce((sum, item) => sum + item.share, 0),
          channels: rest.map(({ key, share }) => ({ key, share })),
        }
      : null,
  };
}

/** Countries as given, and the share left for all others, 0 when nothing is left. */
export function geoRows(geo: readonly { country: string; share: number }[]): {
  rows: { country: string; share: number }[];
  other: number;
} {
  const listed = geo.reduce((sum, item) => sum + item.share, 0);
  return { rows: [...geo], other: Math.max(0, Math.round((1 - listed) * 10_000) / 10_000) };
}

/** Row indices of each group, with the groups in order of first appearance. */
export function groupRows(groups: readonly string[]): { name: string; rows: number[] }[] {
  const out: { name: string; rows: number[] }[] = [];
  groups.forEach((name, row) => {
    const group = out.find((item) => item.name === name);
    if (group) group.rows.push(row);
    else out.push({ name, rows: [row] });
  });
  return out;
}

// A cell with a single number, which may have a sign, a currency symbol, or a unit such as % or K
const NUMERIC_CELL_RE = /^[~≈<>≥≤+\-−]?\s*[$€£¥]?\s*-?[\d,]*\.?\d+\s*(?:%|[kKmMbB\u4e07\u4ebf])?$/;
const DATE_CELL_RE = /^\d{4}-\d{2}(?:-\d{2})?$/;

/** Whether a column is aligned as numbers: every filled cell holds one, and none is a date. */
export function numericColumn(cells: readonly string[]): boolean {
  const filled = cells.map((cell) => cell.trim()).filter(Boolean);
  return (
    filled.length > 0 &&
    filled.every((cell) => NUMERIC_CELL_RE.test(cell) && !DATE_CELL_RE.test(cell))
  );
}

/** Axis ticks from 0 up to `max` or more, in steps of 1, 2, 2.5, or 5 times a power of ten. */
export function niceTicks(max: number, target = 4): number[] {
  if (!(max > 0)) return [0, 1];
  const raw = max / target;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = ([1, 2, 2.5, 5, 10].find((m) => m * power >= raw) ?? 10) * power;
  const top = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let value = 0; value <= top + step / 1e6; value += step)
    ticks.push(Number(value.toPrecision(12)));
  return ticks;
}

// ---- Time axis ----

/**
 * Gaps between ticks to choose from, in months. Ticks less than a year apart count from January;
 * the others fall on January of years divisible by the gap.
 */
const MONTH_STEPS = [1, 3, 6, 12, 24, 36, 60, 120] as const;

/** Least space between two tick labels, in the units of `labelWidth`. */
const TICK_GAP = 12;

export interface MonthTick {
  /** Position in months: the year times 12 plus the month, counted from 0. */
  at: number;
  label: string;
}

function tickDate(position: number): { year: number; month: number } {
  const year = Math.floor(position / 12);
  return { year, month: Math.round(position - year * 12) + 1 };
}

/**
 * Text of a tick: only the year when ticks are a year or more apart, otherwise the month, with its
 * year in January and on the first tick.
 */
function tickLabel(
  position: number,
  first: boolean,
  yearly: boolean,
  locale: ReportLocale,
): string {
  const { year, month } = tickDate(position);
  if (yearly) return formatDate(String(year), locale);
  const date = `${year}-${String(month).padStart(2, "0")}`;
  return first || month === 1 ? formatDate(date, locale) : shortDate(date, locale);
}

function ticksEvery(start: number, end: number, step: number): number[] {
  const ticks: number[] = [];
  for (let m = Math.ceil(start); m <= end; m += 1) {
    const { year, month } = tickDate(m);
    if (step >= 12 ? month === 1 && year % (step / 12) === 0 : (month - 1) % step === 0)
      ticks.push(m);
  }
  return ticks;
}

/**
 * Ticks between two positions in months. Takes the smallest gap, from `minStep` on, that leaves
 * room for the widest label, or the largest gap when none does. `pxPerMonth` is the width of a
 * month in the units of `labelWidth`.
 */
export function monthAxis(
  start: number,
  end: number,
  { minStep, pxPerMonth, locale }: { minStep: number; pxPerMonth: number; locale: ReportLocale },
): MonthTick[] {
  let chosen: MonthTick[] = [];
  for (const step of MONTH_STEPS) {
    if (step < minStep) continue;
    const ticks = ticksEvery(start, end, step).map((at, i) => ({
      at,
      label: tickLabel(at, i === 0, step >= 12, locale),
    }));
    chosen = ticks;
    const widest = Math.max(0, ...ticks.map((tick) => labelWidth(tick.label)));
    if (ticks.length < 2 || widest + TICK_GAP <= step * pxPerMonth) break;
  }
  return chosen;
}

/** Estimated width of an axis label in px: 12.5 for a CJK character, 6.8 for any other. */
export function labelWidth(text: string): number {
  return [...text].reduce((sum, ch) => sum + (/[\u2e80-\uffff]/u.test(ch) ? 12.5 : 6.8), 0);
}

/** The date of a reading, without its year when the research is from the same year. */
export function asOfDate(value: string, runDate: string, locale: ReportLocale): string {
  const short = value.slice(0, 4) === runDate.slice(0, 4) ? shortDate(value, locale) : "";
  return short || formatDate(value, locale);
}

/** An amount with its currency symbol. `cents` keeps a zero at the end of the cents: "$716.40". */
export function formatMoney(
  value: number,
  currency: string,
  locale: ReportLocale,
  cents = false,
): string {
  return formatAmount(value, currency, locale, cents);
}

/** A file size in KB or MB, with one decimal below 100. */
export function formatBytes(bytes: number): string {
  const unit = bytes >= 1024 * 1024 ? "MB" : "KB";
  const n = bytes / (unit === "MB" ? 1024 * 1024 : 1024);
  return `${n >= 100 ? Math.round(n) : Number(n.toFixed(1))} ${unit}`;
}

/** A playing time as `m:ss`. */
export function formatDuration(seconds: number): string {
  const total = Math.round(seconds);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

// Stands in for the site when an address is resolved; it is never requested
const PLACEHOLDER_ORIGIN = "https://report.invalid";

/**
 * Path of a link that stays on the site, with its query and anchor, or null for any other link. The
 * address is resolved by the rules browsers use, since they take `//host`, `/\host`, and
 * `/<tab>/host` to another site.
 */
export function internalPath(href: string | null | undefined): string | null {
  const value = href?.trim();
  if (!value?.startsWith("/")) return null;
  try {
    const url = new URL(value, PLACEHOLDER_ORIGIN);
    return url.origin === PLACEHOLDER_ORIGIN ? `${url.pathname}${url.search}${url.hash}` : null;
  } catch {
    return null;
  }
}

// Media files are named after the SHA-256 of their content, under `media/` or `m/`
const MEDIA_PATH_RE = /^(?:media|m)\/([a-f0-9]{64})\.[a-z0-9]{1,8}$/;

/** Content hash in a media path, or null when the path is of another kind. */
export function mediaSha256(path: string): string | null {
  return MEDIA_PATH_RE.exec(path)?.[1] ?? null;
}

/** Makes a test for media files that were taken down, from their content hashes. */
export function mediaRemovedFrom(removed: readonly string[]): (path: string) => boolean {
  const hashes = new Set(removed);
  return (path) => {
    const sha256 = mediaSha256(path);
    return sha256 !== null && hashes.has(sha256);
  };
}

/** The parts of a markdown syntax tree (mdast) that the functions below read and change. */
export interface MarkdownNode {
  type: string;
  url?: string;
  alt?: string | null;
  value?: string;
  align?: (string | null)[] | null;
  children?: MarkdownNode[];
  position?: { start: { offset?: number | undefined }; end: { offset?: number | undefined } };
}

const isCiteLink = (node: MarkdownNode) =>
  node.type === "link" && Boolean(node.url?.startsWith("#cite-"));
// White space and word joiners between source numbers
const isGlue = (node: MarkdownNode) =>
  node.type === "text" && !(node.value ?? "").replace(/[\s\u2060]/gu, "");
// Source ids behind a citation link
const citeEvidence = (node: MarkdownNode) => parseCiteHref(node.url ?? "").ids;

function citeEvidenceIn(node: MarkdownNode | undefined): string[] {
  if (!node) return [];
  if (isCiteLink(node)) return citeEvidence(node);
  return node.children?.flatMap(citeEvidenceIn) ?? [];
}

/**
 * Removes table columns that hold nothing but source numbers. Numbers shared by all rows move to
 * the column header before, or go away if the paragraph above the table has them; otherwise those
 * of each row move to the cell before. Rows are compared by source, because one number can stand
 * for different excerpts. Expects the links that linkCitations writes.
 */
export function liftCiteColumns(tree: MarkdownNode): void {
  tree.children?.forEach((node, index, siblings) => {
    if (node.type !== "table") {
      liftCiteColumns(node);
      return;
    }
    const [head, ...body] = node.children ?? [];
    const width = head?.children?.length ?? 0;
    for (let column = width - 1; column >= 1 && head && body.length; column--) {
      const cells = body.map((row) => row.children?.[column]);
      const citeOnly = cells.every((cell) =>
        (cell?.children ?? []).every((child) => isCiteLink(child) || isGlue(child)),
      );
      if (!citeOnly || !cells.some((cell) => cell?.children?.some(isCiteLink))) continue;
      const links = cells.map((cell) => (cell?.children ?? []).filter(isCiteLink));
      const evidence = links.map((list) => [...new Set(list.flatMap(citeEvidence))].sort());
      const keys = evidence.map((ids) => ids.join(","));
      const glue = (): MarkdownNode => ({ type: "text", value: WORD_JOINER });
      if (keys.every((key) => key === keys[0])) {
        const before = citeEvidenceIn(siblings[index - 1]);
        const shown = (evidence[0] ?? []).every((id) => before.includes(id));
        const target = head.children?.[column - 1];
        if (!shown && target)
          target.children = [...(target.children ?? []), glue(), ...(links[0] ?? [])];
      } else {
        body.forEach((row, r) => {
          const target = row.children?.[column - 1];
          const moved = links[r] ?? [];
          if (target && moved.length)
            target.children = [...(target.children ?? []), glue(), ...moved];
        });
      }
      for (const row of node.children ?? []) row.children?.splice(column, 1);
      node.align?.splice(column, 1);
    }
  });
}

/**
 * Turns image markup back into the characters it was written with, because the text of a report
 * shows no images. `source` is the markdown the tree was parsed from.
 */
export function settleImages(tree: MarkdownNode, source: string): void {
  tree.children?.forEach((node, index, siblings) => {
    if (node.type !== "image" && node.type !== "imageReference") {
      settleImages(node, source);
      return;
    }
    const path = node.type === "image" ? (node.url ?? "") : "";
    const start = node.position?.start.offset;
    const end = node.position?.end.offset;
    siblings[index] = {
      type: "text",
      value:
        start !== undefined && end !== undefined
          ? source.slice(start, end)
          : `![${node.alt ?? ""}](${path})`,
    };
  });
}

/** An address for display, without protocol, `www.`, and a slash at the end. */
export function displayUrl(url: string): string {
  return url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");
}

/** The same with its escapes read, which other scripts than Latin are written in. */
export function pageAddress(url: string): string {
  const address = displayUrl(url);
  try {
    return decodeURI(address);
  } catch {
    return address;
  }
}

// Platforms whose addresses start with the account, as in tiktok.com/@name
const ACCOUNT_SITES: Readonly<Record<string, string>> = {
  "tiktok.com": "TikTok",
  "youtube.com": "YouTube",
  "threads.com": "Threads",
  "threads.net": "Threads",
};

/** Platform and account of a page, or on Reddit the community, when its address names one. */
function accountOf(url: string): string | null {
  const { handle, community } = quoteAuthor(url, undefined, undefined);
  if (handle) return `X @${handle}`;
  if (community) return `Reddit ${community}`;
  const [, host = "", name] = /^(?:m\.)?([^/]+)\/(@[^/?#]+)/.exec(pageAddress(url)) ?? [];
  return ACCOUNT_SITES[host] ? `${ACCOUNT_SITES[host]} ${name}` : null;
}

/** The value that comes up most, or the first of those that do. */
function mostCommon(values: readonly string[]): string | null {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  const most = Math.max(...counts.values());
  return [...counts].find(([, count]) => count === most)?.[0] ?? null;
}

// Words with hyphens between them, as addresses in a store write names, and around them
const hyphenated = (text: string) => `-${text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-")}-`;

/**
 * Title of a page from those its sources give. In a store that can be the title of a review, which
 * all have a date. So the ones with the name of the app come first there, which most addresses have,
 * and those without a date before the others. A page with nothing but reviews goes by what it lists.
 */
function pageTitle(
  page: readonly Source[],
  titles: ReadonlyMap<string, string>,
  locale: ReportLocale,
): string | null {
  const titlesOf = (sources: readonly Source[]) => sources.flatMap(({ id }) => titles.get(id) ?? []);
  const url = page[0]?.url;
  if (!url || !storeOfUrl(url)) return mostCommon(titlesOf(page));
  const app = /\/app\/([^/]+)\/id\d/.exec(pageAddress(url))?.[1];
  const undated = page.filter((source) => !source.published_at);
  for (const sources of [undated, page]) {
    const named = titlesOf(sources).filter((title) => app && hyphenated(title).includes(hyphenated(app)));
    if (named.length) return mostCommon(named);
  }
  return undated.length ? mostCommon(titlesOf(undated)) : reportText(locale)("question.store.reviews");
}

/** What a page is called. */
export interface PageName {
  /** In lists of sources. */
  label: string;
  /** Beside its address and the name of its site: null when it would only repeat one of them. */
  title: string | null;
  /**
   * End of the label that tells the page from others like it: the day of a post, or the last part of
   * an address. It stays in view where the label is cut off.
   */
  tail?: string;
}

// A longer last part of an address says enough by its start
const ADDRESS_TAIL_RE = /\/[^/]{1,22}$/;

/**
 * Name of a page, given all sources of the report that are on it, so that a number goes by the same
 * name wherever it comes up: the title of the page, or else the account and the day of a post, or
 * its address. Archived copies add their date. Records from an archive without a title and sources
 * without an address go by the name of the source.
 */
export function pageName(
  page: readonly Source[],
  titles: ReadonlyMap<string, string>,
  { domain, runDate, locale }: { domain: string; runDate: string; locale: ReportLocale },
): PageName {
  const t = reportText(locale);
  const [source] = page;
  if (!source) return { label: "", title: null };
  const title = pageTitle(page, titles, locale);
  if (!source.url) return { label: title ?? source.name, title };
  const archived = archivedPage(source.url);
  if (archived) {
    const label = title ?? pageAddress(archived.url);
    return {
      label: t("source.dated", { label, date: formatDate(archived.date, locale) }),
      title,
    };
  }
  if (title) return { label: title, title };
  const account = accountOf(source.url);
  if (account) {
    const [posted] = page.flatMap(({ published_at: date }) => date ?? []).sort();
    const post = posted
      ? t("source.dated", { label: account, date: asOfDate(posted, runDate, locale) })
      : account;
    const tail = post.startsWith(account) ? post.slice(account.length) : "";
    return { label: post, title: post, tail };
  }
  const address = pageAddress(source.url);
  if (address === domain.replace(/^www\./, "")) return { label: t("Home page"), title: null };
  const [host] = address.split("/");
  if (source.visibility === "archive" && source.name && source.name !== host)
    return { label: source.name, title: null };
  return { label: address, title: null, tail: ADDRESS_TAIL_RE.exec(address)?.[0] };
}

// Text fragments give `-`, `,`, and `&` a meaning; encodeURIComponent escapes all but the first
const fragmentText = (text: string) => encodeURIComponent(text).replace(/-/g, "%2D");

// Shorter pieces, such as a heading or a price, tend to occur more than once on a page
const TERM_MIN_CHARS = 12;

/**
 * A block of a quote, without quotation marks around it and without the bullet or number of a list
 * in front, which the page draws but does not hold as text.
 */
const blockText = (text: string) =>
  text
    .replace(/\s+/g, " ")
    .replace(/^[\s"“”'‘’\-–•*]+|[\s"“”'‘’]+$/g, "")
    .replace(/^\d{1,3}[.)] /, "");

/**
 * The first characters of a text, or the last ones for a negative count. Cut at whole characters:
 * an address cannot hold half an emoji, and encodeURIComponent throws on one.
 */
function edgeChars(text: string, count: number): string {
  const chars = [...text];
  return (count < 0 ? chars.slice(count) : chars.slice(0, count)).join("");
}

/**
 * The first or last words of a block, or all of a short one. Text without spaces, such as Chinese,
 * is cut by characters.
 */
function blockEdge(text: string, side: "start" | "end"): string {
  const words = text.split(" ");
  if (words.length > 4) return (side === "start" ? words.slice(0, 4) : words.slice(-4)).join(" ");
  if (words.length > 1 || text.length <= 24) return text;
  return edgeChars(text, side === "start" ? 24 : -24);
}

/**
 * A quote as a text fragment. An ellipsis stands for words left out, so only the first passage long
 * enough to find counts. Browsers look for a term within one block, so a passage over several lines
 * or table cells (" | ") is given by its first and last words (`start,end`), leaving out blocks at
 * its start that are too short to find. Empty when the quote is too short.
 */
function textDirective(quote: string): string {
  const passages = quote.split(/…|\.\.\./);
  const blocks = (passages.find((passage) => passage.trim().length >= TERM_MIN_CHARS) ?? "")
    .split(/\n| \| /)
    .map(blockText)
    .filter(Boolean);
  if (blocks.join(" ").length < TERM_MIN_CHARS) return "";
  const from = blocks.findIndex((block) => block.length >= TERM_MIN_CHARS);
  const rest = blocks.slice(Math.max(from, 0));
  const text = rest[0] ?? "";
  if (rest.length > 1)
    return `${fragmentText(blockEdge(text, "start"))},${fragmentText(blockEdge(rest.at(-1) ?? "", "end"))}`;
  if (text.length <= 80) return fragmentText(text);
  const words = text.split(" ");
  if (words.length >= 10)
    return `${fragmentText(words.slice(0, 4).join(" "))},${fragmentText(words.slice(-4).join(" "))}`;
  return `${fragmentText(edgeChars(text, 24))},${fragmentText(edgeChars(text, -24))}`;
}

/**
 * Address that opens a page with the quotes highlighted (`#:~:text=`, one for each). The page opens
 * as usual when the browser cannot find them. Without a usable quote the address stays as it is.
 */
export function quoteLink(url: string, quotes: readonly string[]): string {
  const directives = quotes.map(textDirective).filter(Boolean);
  if (!directives.length) return url;
  const text = directives.map((directive) => `text=${directive}`).join("&");
  return `${url}${url.includes("#") ? "" : "#"}:~:${text}`;
}

/**
 * Text listed for a source. A `quote` is word for word and gets quotation marks; `text` is a
 * paraphrase, or a line written for readers.
 */
export interface SourceExcerpt {
  kind: "quote" | "text";
  text: string;
  /** Language of the original text, or null for a line in the language of the report. */
  lang: string | null;
  /** The text is from a post, so its line breaks are the writer's own. */
  post?: true;
}

/**
 * Text to list for a source: its original text, or its summary until that has arrived. Observations
 * are raw research notes, so only their summary is listed, and nothing when there is none. An image
 * sent by a reader's own agent has no text but a caption, in place of the title of a page; it is
 * listed unless the `heading` above says it already.
 */
export function sourceExcerpt(
  source: Pick<Source, "summary" | "url">,
  line:
    | Pick<ReportEvidence, "kind" | "quote" | "quote_lang" | "verbatim" | "title" | "url" | "collected">
    | undefined,
  heading = "",
): SourceExcerpt | null {
  const summary = source.summary?.trim() ?? "";
  const written: SourceExcerpt | null = summary
    ? { kind: "text", text: summary, lang: null }
    : null;
  // What a reader's own agent noted down while trying the product is the reader's to see
  if (line?.kind === "observation" && line.collected === undefined) return written;
  const quote = line?.quote?.trim() ?? "";
  if (quote)
    return {
      kind: line?.verbatim ? "quote" : "text",
      text: quote,
      lang: line?.quote_lang ?? null,
      ...(isPost(line?.url ?? source.url) ? { post: true } : {}),
    };
  const image = line?.kind === "observation" && line.collected === false;
  const caption = image ? (line.title?.trim() ?? "") : "";
  return caption && caption !== heading ? { kind: "text", text: caption, lang: null } : written;
}

/**
 * What all of these sources of one page are, or null when they differ: a page can be quoted as anyone
 * sees it and tested after signing in. Each excerpt then says for itself where it was seen.
 */
export function pageVisibility(
  sources: readonly Pick<Source, "visibility">[],
): Source["visibility"] {
  const [first, ...rest] = sources;
  return first && rest.every(({ visibility }) => visibility === first.visibility)
    ? first.visibility
    : null;
}

/**
 * A row of a contrast drawn point by point, with positions in `for` (`left`) and `against`
 * (`right`). `left` is null in the last row, which holds the points that are left over.
 */
export interface ContrastRow {
  left: number | null;
  right: number[];
}

/**
 * Rows of a contrast with pairs: one for each point in `for`, next to the points that answer it, if
 * any. Points in `against` that answer nothing share a row at the end.
 */
export function contrastRows(
  figure: Pick<Extract<Figure, { type: "bull_bear" }>, "for" | "against" | "pairs">,
): ContrastRow[] {
  const pairs = figure.pairs ?? [];
  const byLeft = new Map(pairs.map((pair) => [pair.for, pair]));
  const used = new Set(pairs.flatMap((pair) => pair.against));
  const rows: ContrastRow[] = figure.for.map((_, i) => ({
    left: i,
    right: [...(byLeft.get(i)?.against ?? [])],
  }));
  const rest = figure.against.map((_, j) => j).filter((j) => !used.has(j));
  if (rest.length) rows.push({ left: null, right: rest });
  return rows;
}

/** Platforms with a card of their own; `web` is any other site. */
export type QuotePlatform =
  "x" | "reddit" | "hn" | "linkedin" | "youtube" | "product_hunt" | "app_store" | "web";

const PLATFORM_HOSTS: readonly [RegExp, QuotePlatform][] = [
  [/(^|\.)(x|twitter)\.com$/, "x"],
  [REDDIT_HOST_RE, "reddit"],
  [/^(news\.ycombinator\.com|hn\.algolia\.com)$/, "hn"],
  [/(^|\.)linkedin\.com$/, "linkedin"],
  [/(^|\.)youtube(-nocookie)?\.com$|^youtu\.be$/, "youtube"],
];

/** The platform an address belongs to. */
function platformOf(url: string | null, host: string): QuotePlatform {
  return storeOfUrl(url)
    ? "app_store"
    : (PLATFORM_HOSTS.find(([re]) => re.test(host))?.[1] ?? "web");
}

const STORE_TITLE_TAIL_RE =
  /\s+(?:[-\u2013]\s+[^-\u2013]*(?:App Store|Google Play)[^-\u2013]*|on the App Store)$/;

/** Title of a page without the name YouTube and the stores add to it, as the card has that already. */
function ownTitle(title: string, platform: QuotePlatform): string {
  if (platform === "youtube") return title.replace(/\s+-\s+YouTube$/, "");
  if (platform !== "app_store") return title;
  // Apple starts its titles with an invisible mark for the direction of the text
  return title.replace(/^\u200e+/, "").replace(STORE_TITLE_TAIL_RE, "");
}

// Paths on X that do not lead to an account
const X_RESERVED = new Set(["i", "home", "search", "hashtag", "explore", "intent", "share"]);

/** Author and context on a quote card. What the address and the page title do not tell is null. */
export interface QuoteAuthor {
  platform: QuotePlatform;
  /** A person's name; on Reddit `u/name`. */
  name: string | null;
  /** Account on X, without the `@`. */
  handle: string | null;
  /** Subreddit, as `r/name`. */
  community: string | null;
  /**
   * Title of the post, video, or article; in a store, the name of the app or the title of the review.
   * Null on X, where the page title is the post itself.
   */
  context: string | null;
}

/**
 * Author of a quote, from its address, its speaker, and the title of its page. On X the name comes
 * from the title ("Name on X: ...") when the speaker is missing or only the account. On Reddit the
 * subreddit comes from the path and is cut off the end of the title.
 */
export function quoteAuthor(
  url: string | null,
  speaker: string | undefined,
  title: string | undefined,
): QuoteAuthor {
  let host = "";
  let path: string[] = [];
  try {
    const parsed = url ? new URL(url) : null;
    host = parsed?.hostname.replace(/^www\./, "") ?? "";
    path = parsed?.pathname.split("/").filter(Boolean) ?? [];
  } catch {
    host = "";
  }
  const platform = platformOf(url, host);
  const said = speaker?.replace(/\s*\(@[^)]*\)\s*$/, "").trim() || null;
  const page = title?.trim() || null;
  if (platform === "x") {
    const first = path[0];
    const handle = first && !X_RESERVED.has(first.toLowerCase()) ? first : null;
    const fromTitle =
      page?.match(/^(.+?) on X:/)?.[1] ?? page?.match(/^(.+?) \(@[^)]+\) \/ X$/)?.[1] ?? null;
    const name =
      said && said.toLowerCase() !== handle?.toLowerCase() ? said : (fromTitle ?? said ?? handle);
    return { platform, name, handle, community: null, context: null };
  }
  if (platform === "reddit") {
    const at = path.indexOf("r");
    const community = at >= 0 && path[at + 1] ? `r/${path[at + 1]}` : null;
    const context = page?.replace(/\s*:\s*r\/[^\s]+\s*$/, "").trim() || null;
    return { platform, name: said ? `u/${said}` : null, handle: null, community, context };
  }
  const context = page && ownTitle(page, platform);
  return { platform, name: said, handle: null, community: null, context };
}

const POSTED_ON: ReadonlySet<QuotePlatform> = new Set(["x", "reddit", "hn", "youtube"]);

/** Whether an address leads to a post. On other pages a line break in a quote is only their layout. */
const isPost = (url: string | null | undefined): boolean =>
  POSTED_ON.has(quoteAuthor(url ?? null, undefined, undefined).platform);

// Card for each platform a post can come from
const POST_PLATFORM: Readonly<Record<QuotePost["platform"], QuotePlatform>> = {
  x: "x",
  reddit: "reddit",
  hacker_news: "hn",
  linkedin: "linkedin",
  youtube: "youtube",
  product_hunt: "product_hunt",
  app_store: "app_store",
  web: "web",
};

/** Author of a quote whose post is known. What the post says wins; `fallback` fills the gaps. */
export function postAuthor(post: QuotePost, fallback: QuoteAuthor): QuoteAuthor {
  const platform = POST_PLATFORM[post.platform];
  if (platform === "x")
    return {
      ...fallback,
      platform,
      name: post.author_name ?? fallback.name,
      handle: post.author_handle?.replace(/^@/, "") ?? fallback.handle,
    };
  if (platform === "reddit")
    return {
      ...fallback,
      platform,
      name: post.author_handle ?? (post.author_name ? `u/${post.author_name}` : fallback.name),
      community: post.community ?? fallback.community,
      context: post.title ?? fallback.context,
    };
  return {
    ...fallback,
    platform,
    name: post.author_name ?? fallback.name,
    context: post.title ?? fallback.context,
  };
}

export type PostStatKey = keyof PostMetrics;

// Counts in the order each platform shows them
const POST_STAT_ORDER: Readonly<Record<QuotePost["platform"], readonly PostStatKey[]>> = {
  x: ["replies", "reposts", "likes", "views"],
  linkedin: ["likes", "comments", "reposts"],
  youtube: ["views", "likes", "comments"],
  reddit: ["score", "comments"],
  hacker_news: ["score", "comments"],
  product_hunt: ["score", "comments"],
  app_store: ["rating"],
  web: [],
};

/** Counts of a post in the order its platform shows them, without the unknown ones. */
export function postStats(post: QuotePost): { key: PostStatKey; value: number }[] {
  return POST_STAT_ORDER[post.platform].flatMap((key) => {
    const value = post.metrics?.[key];
    return value === undefined ? [] : [{ key, value }];
  });
}

/** Title of a markdown link in double quotes, with quotes and backslashes in it escaped. */
export function linkTitle(text: string): string {
  return `"${text.replace(/[\\"]/g, "\\$&")}"`;
}

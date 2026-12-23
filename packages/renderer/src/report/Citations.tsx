import { ArrowUpRight, Check, ChevronDown, ChevronUp, Copy, Download } from "lucide-react";
import {
  type ComponentProps,
  createContext,
  Fragment,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";
import Markdown, { type Components, type ExtraProps } from "react-markdown";
import remarkGfm from "remark-gfm";

import { fitRows, groupHeight } from "../citationLayout.js";
import {
  coverBelow,
  type CurrentRow,
  pileArea,
  type RestingRows,
  sectionMain,
  useMarginPiles,
  useRowFit,
} from "../components/MarginCitations.js";
import { holdPage, shiftPage } from "./anchor.js";
import { BlockContext, sameBlock, useBlock, useCiteScope } from "./CiteScope.js";
import { reportText } from "./lib/copy.js";
import { FigureIcon } from "./Marks.js";
import {
  archivedPage,
  citedInNode,
  citeGroups,
  citeGroupsInOrder,
  codeText,
  coverRestArea,
  displayUrl,
  figureById,
  figureIconKey,
  formatDate,
  internalPath,
  liftCiteColumns,
  linkBareUrls,
  linkCitations,
  type MarkdownNode,
  type MarkupNode,
  pagePath,
  pageVisibility,
  parseCiteHref,
  quoteLink,
  safeHttpUrl,
  settleImages,
  type SourceExcerpt,
  sourceExcerpt,
} from "./model.js";
import { PopoverButton } from "./Popover.js";
import { type ReportEvidence, useChartEnv, useReport } from "./ReportContext.js";
import { SiteIcon } from "./SiteIcon.js";
import { TableScroll } from "./TableScroll.js";
import type { Source } from "./types.js";
import { Link } from "./ui.js";
import { useMedia } from "./useMedia.js";
import { type ReportLocale, visibilityName } from "./vocab.js";

// Excerpts listed in an expanded source, each cut to three lines by sources.css. Its popover has
// them all.
const ROW_EXCERPTS = 2;

/** Rows that margin groups show at rest, by block. Groups that show all of theirs are not in it. */
const RestingRowsContext = createContext<ReadonlyMap<string, number>>(new Map());

/**
 * Text column of a section with its margin sources. Where the sources run on below the text, groups
 * fold until both end together, so that no gap opens under the text.
 */
export function SectionMain({ children }: { children: ReactNode }) {
  const main = useRef<HTMLDivElement>(null);
  const [rows, setRows] = useState<ReadonlyMap<string, number>>(new Map());
  const settle = useCallback((resting: RestingRows) => {
    const next = new Map(
      [...resting].flatMap(([group, shown]): [string, number][] => {
        // A group sits right inside its block
        const block = group.parentElement?.dataset.block;
        return block ? [[block, shown]] : [];
      }),
    );
    setRows((old) =>
      old.size === next.size && [...next].every(([block, shown]) => old.get(block) === shown)
        ? old
        : next,
    );
  }, []);
  useMarginPiles(main, settle);
  return (
    <RestingRowsContext value={rows}>
      <div className="rq-sec-main" ref={main}>
        {children}
      </div>
    </RestingRowsContext>
  );
}

/**
 * Text of one source: a quote in quotation marks, anything else as it is. `inline` writes it with
 * spans only, for margin sources, which can sit inside a paragraph.
 */
function Excerpt({ excerpt, inline = false }: { excerpt: SourceExcerpt; inline?: boolean }) {
  const Text = inline ? "span" : "p";
  const Quote = inline ? "span" : "blockquote";
  if (excerpt.kind === "quote")
    return (
      <Quote className="rq-pop-quote" lang={excerpt.lang ?? undefined}>
        {`“${excerpt.text}”`}
      </Quote>
    );
  return (
    <Text className="rq-pop-text" lang={excerpt.lang ?? undefined}>
      {excerpt.text}
    </Text>
  );
}

/**
 * Who found a source, in a report a reader's own agent wrote: a test of that agent, or data the
 * service gathered. A quote needs no such note, and other reports have none.
 */
function foundBy(line: ReportEvidence | undefined, locale: ReportLocale): string {
  const t = reportText(locale);
  if (line?.collected) return t("Collected by Quiet Winners");
  return line?.collected === false && line.kind === "observation" ? t("Tested by your AI") : "";
}

/**
 * Small notes below an excerpt: dates, author, ties to the operator, and who found it. A lookup that
 * failed (`unavailable`) is not mentioned, as readers can do nothing with that.
 */
function sourceNotes(line: ReportEvidence | undefined, locale: ReportLocale): string[] {
  const t = reportText(locale);
  return [
    line?.published_at
      ? t("Published {date}", { date: formatDate(line.published_at, locale) })
      : "",
    line?.author ? t("By {author}", { author: line.author }) : "",
    line?.as_of ? t("Data as of {date}", { date: formatDate(line.as_of, locale) }) : "",
    line?.lookup_status === "not_found" ? t("No record found") : "",
    line?.operator_relation === "affiliated" ? t("Affiliated with the operator") : "",
    line?.operator_relation === "none_found" ? t("No known ties to the operator") : "",
    foundBy(line, locale),
  ].filter(Boolean);
}

/** One source in the popover: its text, if there is any to show, and its notes. */
function SourceItem({ excerpt, notes }: { excerpt: SourceExcerpt | null; notes: string[] }) {
  return (
    <>
      {excerpt && <Excerpt excerpt={excerpt} />}
      {notes.length > 0 && (
        <ul className="rq-pop-notes">
          {notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      )}
    </>
  );
}

/**
 * What there is to show for `ids`, sources that are all on one page. Evidence that has not arrived
 * yet is requested. `link` opens the page with the quoted words marked, `url` is its plain address.
 * `excerpts` are the sources with text; `listed` adds observations that only have notes.
 */
function useSourceLines(ids: readonly string[]) {
  const { access, evidence, loadEvidence, sources } = useReport();
  const items = ids.flatMap((id) => {
    const source = sources.get(id);
    return source ? [{ id, source }] : [];
  });
  const head = items[0];
  // Joined into one string so that the effect below runs only when the missing ones change
  const missing = items
    .map(({ source }) => source.evidence_ref)
    .filter((ref) => !evidence(ref))
    .join(",");
  useEffect(() => {
    if (missing) for (const ref of missing.split(",")) loadEvidence(ref);
  }, [missing, loadEvidence]);
  const lines = items.map(({ id, source }) => {
    const line = evidence(source.evidence_ref);
    return { id, source, line, excerpt: sourceExcerpt(source, line) };
  });
  const link = head ? safeHttpUrl(head.source.url ?? lines[0]?.line?.url) : null;
  return {
    head,
    link: link ? quoteLink(link, verbatimQuotes(lines)) : null,
    url: link,
    listed: lines.filter(({ line, excerpt }) => excerpt || line?.kind === "observation"),
    excerpts: lines.flatMap(({ id, excerpt }) => (excerpt ? [{ id, excerpt }] : [])),
    // Readers with access are not sent to the full report when a quote merely failed to load
    locked: access.state === "locked",
  };
}

const verbatimQuotes = (lines: readonly { line: ReportEvidence | undefined }[]) =>
  lines.flatMap(({ line }) =>
    line?.kind === "quote" && line.verbatim && line.quote ? [line.quote] : [],
  );

/** Excerpts with their notes, then the link to the page and the day it was retrieved. */
function SourceDetails({ ids }: { ids: readonly string[] }) {
  const { locale, sources } = useReport();
  const t = reportText(locale);
  const { head, link, url, listed, locked } = useSourceLines(ids);
  if (!head) return null;
  const shared = pageVisibility(sourcesOf(ids, sources));
  const fetched =
    ids
      .map((id) => sources.get(id)?.fetched_at ?? "")
      .sort()
      .at(-1) ?? "";
  const shown = listed
    .map((item) => ({ ...item, notes: sourceNotes(item.line, locale) }))
    .filter(({ excerpt, notes }) => excerpt || notes.length > 0)
    .map(({ notes, ...item }) => {
      // The head of the popover says it when it holds for the whole page
      const seen = shared ? "" : visibilityName(item.source.visibility, locale);
      return { ...item, notes: seen ? [seen, ...notes] : notes };
    });
  return (
    <>
      {shown.length > 0 ? (
        <ul className="rq-pop-items">
          {shown.map(({ id, excerpt, notes }) => (
            <li key={id}>
              <SourceItem excerpt={excerpt} notes={notes} />
            </li>
          ))}
        </ul>
      ) : (
        locked && <p className="rq-pop-text">{t("The quote is in the full report.")}</p>
      )}
      <div className="rq-pop-foot">
        {link && url ? (
          <a className="rq-pop-link" href={link} target="_blank" rel="noopener noreferrer">
            {displayUrl(url)}
            <ArrowUpRight aria-hidden="true" />
          </a>
        ) : (
          <span />
        )}
        {fetched && <span>{t("Retrieved {date}", { date: formatDate(fetched, locale) })}</span>}
      </div>
    </>
  );
}

const sourcesOf = (ids: readonly string[], sources: ReadonlyMap<string, Source>): Source[] =>
  ids.flatMap((id) => sources.get(id) ?? []);

/** What lists say a source is. A public page goes without saying, as most of them are. */
const listedVisibility = (visibility: Source["visibility"], locale: ReportLocale): string =>
  visibility === "public" ? "" : visibilityName(visibility, locale);

/** Popover of a source number, which stands for one page: name, title, and excerpts. */
export function SourceCard({ ids }: { ids: readonly string[] }) {
  const { evidence, locale, numbers, sources, titles } = useReport();
  const page = sourcesOf(ids, sources);
  const [head] = page;
  if (!head) return null;
  const title =
    pageTitle(ids, sources, titles) ??
    ids.map((id) => evidence(sources.get(id)?.evidence_ref ?? "")?.title).find(Boolean) ??
    "";
  return (
    <>
      <div className="rq-pop-head">
        <span className="rq-pop-n">{numbers.get(head.id)}</span>
        <span>{head.name}</span>
      </div>
      <div className="rq-pop-meta">
        {[visibilityName(pageVisibility(page), locale), title === head.name ? "" : title]
          .filter(Boolean)
          .map((item) => (
            <span key={item}>{item}</span>
          ))}
      </div>
      <SourceDetails ids={ids} />
    </>
  );
}

/**
 * A source number in the text. It opens a popover with the page and the excerpts cited here. Inside
 * a CiteScope, hovering or focusing it lights up the text it backs and expands the source beside
 * it. A number repeated in neighboring sentences is kept in the last one only: `from` is the first
 * citation cluster it stands for, `cluster` its own, and all sentences in that range light up.
 */
export function Cite({
  ids,
  cluster = null,
  from = null,
}: {
  ids: readonly string[];
  cluster?: number | null;
  from?: number | null;
}) {
  const { locale, numbers, hrefFor } = useReport();
  const scope = useCiteScope();
  const block = useBlock();
  const key = useId();
  const t = reportText(locale);
  const n = ids.map((id) => numbers.get(id)).find((no) => no !== undefined);
  if (n === undefined) return null;
  const focus = scope?.focus;
  // A hovered number marks only itself; a hovered source marks its number throughout the block
  const active =
    focus?.no === n && (focus.key === null ? sameBlock(focus.block, block) : focus.key === key);
  const cited = { no: n, ids, block };
  return (
    <PopoverButton
      inline
      className="rq-cite"
      label={t("Source {n}", { n })}
      content={() => <SourceCard ids={ids} />}
      flatHref={hrefFor("appendix", `source-${n}`)}
      onOpen={(button) => scope?.openCite(cited, button, key)}
      trigger={{
        "data-cite-no": n,
        "data-cluster": cluster ?? undefined,
        "data-from": from ?? undefined,
        "data-active": active ? "" : undefined,
        onMouseEnter: (event) => scope?.hoverCite(cited, event.currentTarget, key, event),
        onMouseLeave: (event) => scope?.leaveTarget(event.currentTarget, event),
        onFocus: (event) => scope?.hoverCite(cited, event.currentTarget, key),
        onBlur: (event) => scope?.leaveTarget(event.currentTarget),
      }}
    >
      {n}
    </PopoverButton>
  );
}

/** The number in front of a source in the list of all sources; opens the same popover. */
function SourceNumber({ ids, className }: { ids: readonly string[]; className: string }) {
  const { locale, numbers } = useReport();
  const t = reportText(locale);
  const n = ids.map((id) => numbers.get(id)).find((no) => no !== undefined);
  if (n === undefined) return null;
  return (
    <PopoverButton
      className={className}
      label={t("Source {n}", { n })}
      content={() => <SourceCard ids={ids} />}
    >
      {n}
    </PopoverButton>
  );
}

/** Numbers for a list of source ids, one per page. Sources without a number are left out. */
export function Cites({ refs }: { refs: readonly string[] }) {
  const { numbers } = useChartEnv();
  const groups = citeGroups(refs, numbers);
  if (!groups.length) return null;
  return (
    <span className="rq-cite-run">
      {groups.map(({ no, ids }) => (
        <Cite key={no} ids={ids} />
      ))}
    </span>
  );
}

/** Title of a page, from any of its sources. The name that stands in for a missing one comes last. */
function pageTitle(
  ids: readonly string[],
  sources: ReadonlyMap<string, Source>,
  titles: ReadonlyMap<string, string>,
): string | undefined {
  const known = ids.map((id) => titles.get(id)).filter(Boolean);
  return known.find((title) => title !== sources.get(ids[0] as string)?.name) ?? known[0];
}

/**
 * Title of a page in a list of sources. A page without one goes by its path, an archived copy by
 * its original address, and a source without an address by its name. Archived copies add their
 * date.
 */
function pageLabel(
  ids: readonly string[],
  sources: ReadonlyMap<string, Source>,
  titles: ReadonlyMap<string, string>,
  locale: ReportLocale,
): string {
  const t = reportText(locale);
  const source = sources.get(ids[0] as string) as Source;
  const title = pageTitle(ids, sources, titles);
  const archived = source.url ? archivedPage(source.url) : null;
  const path = source.url ? pagePath(source.url) : null;
  const label =
    title ??
    (archived ? displayUrl(archived.url) : path === "" ? t("Home page") : (path ?? source.name));
  return archived
    ? t("source.archived", { label, date: formatDate(archived.date, locale) })
    : label;
}

/**
 * What an expanded source adds: its first excerpts, the link to the page, and a button for the
 * popover with all of them. The button only shows if some excerpts are left out, or are cut short,
 * which useRowFit marks with `data-clipped`. Spans only, as margin sources can sit inside a
 * paragraph.
 */
function RowDetail({ ids }: { ids: readonly string[] }) {
  const { locale } = useReport();
  const t = reportText(locale);
  const { head, link, excerpts, locked } = useSourceLines(ids);
  if (!head) return null;
  const listed = excerpts.slice(0, ROW_EXCERPTS);
  const more = listed.length < excerpts.length;
  return (
    <span className="rq-src-detail">
      {listed.length > 0 ? (
        <span className="rq-src-excerpts" role="list">
          {listed.map(({ id, excerpt }) => (
            <span key={id} role="listitem">
              <Excerpt excerpt={excerpt} inline />
            </span>
          ))}
        </span>
      ) : (
        locked && <span className="rq-pop-text">{t("The quote is in the full report.")}</span>
      )}
      {(link || listed.length > 0) && (
        <span className="rq-src-actions">
          {link && (
            <a className="rq-src-open" href={link} target="_blank" rel="noopener noreferrer">
              {t("Open the original")}
              <ArrowUpRight aria-hidden="true" />
            </a>
          )}
          {listed.length > 0 && (
            <PopoverButton
              className="rq-src-more"
              trigger={{ "data-when-clipped": more ? undefined : "" }}
              content={() => <SourceCard ids={ids} />}
            >
              {t("See all {count} excerpts", { count: excerpts.length })}
            </PopoverButton>
          )}
        </span>
      )}
    </span>
  );
}

// Widths from which a source expands in place, in view of the text that cites it. On narrower
// screens it opens a popover.
const EXPAND_MEDIA = {
  cover: "(min-width: 1024px)",
  notes: "(min-width: 1280px)",
  margin: "(min-width: 1280px)",
} as const;

/**
 * One source: number, site icon, and page title. On wide screens it expands in place when clicked,
 * or when its number in the text is hovered; on others it opens a popover. `block` is the piece of
 * text it stands beside, null in lists, and only numbers in that block are linked to it. `hidden`
 * means that it does not fit its group, `rest` that narrow screens leave it out at first.
 */
function SourceRow({
  no,
  page,
  variant,
  block = null,
  hidden = false,
  rest = false,
}: {
  no: number;
  page: readonly string[];
  variant: "cover" | "notes" | "margin";
  block?: string | null;
  hidden?: boolean;
  rest?: boolean;
}) {
  const { locale, sources, titles, hrefFor } = useReport();
  const scope = useCiteScope();
  const wide = useMedia(EXPAND_MEDIA[variant]);
  const source = sources.get(page[0] as string) as Source;
  const label = pageLabel(page, sources, titles, locale);
  const row = { no, ids: page, block };
  const mine = (item: { no: number; block: string | null } | null | undefined) =>
    item?.no === no && sameBlock(block, item.block);
  const expanded = wide && mine(scope?.expanded) ? scope?.expanded : null;
  const meta = [
    source.name === label ? "" : source.name,
    listedVisibility(pageVisibility(sourcesOf(page, sources)), locale),
  ].filter(Boolean);
  const head = (
    <>
      <span className="rq-src-n">{no}</span>
      <SiteIcon source={source} />
      <span className="rq-src-label">
        <span className="rq-src-title" title={label}>
          {label}
        </span>
        {expanded && meta.length > 0 && (
          <span className="rq-src-meta">
            {meta.map((item) => (
              <span key={item}>{item}</span>
            ))}
          </span>
        )}
      </span>
    </>
  );
  const toggle = (head: Element) => scope?.toggleRow(row, head.closest(".rq-src-card") ?? head);
  // The expanded source stays marked once the highlight has faded, so it is easy to find again
  const active = mine(scope?.focus) || (!scope?.focus && expanded != null);
  const Item = variant === "margin" ? "span" : "li";
  return (
    <Item
      className="rq-src-card"
      role={variant === "margin" ? "listitem" : undefined}
      hidden={hidden || undefined}
      data-rest={rest || undefined}
      data-no={no}
      data-active={active ? "" : undefined}
      data-expanded={expanded ? "" : undefined}
      onMouseEnter={scope ? (event) => scope.hoverRow(row, event.currentTarget, event) : undefined}
      onMouseLeave={scope ? (event) => scope.leaveTarget(event.currentTarget, event) : undefined}
    >
      {wide && scope ? (
        <span
          className="rq-src-head"
          role="button"
          tabIndex={0}
          aria-expanded={expanded != null}
          onClick={(event) => toggle(event.currentTarget)}
          onKeyDown={(event) => {
            if (event.key !== "Enter" && event.key !== " ") return;
            event.preventDefault();
            toggle(event.currentTarget);
          }}
        >
          {head}
        </span>
      ) : (
        <PopoverButton
          className="rq-src-head"
          content={() => <SourceCard ids={page} />}
          flatHref={hrefFor("appendix", `source-${no}`)}
        >
          {head}
        </PopoverButton>
      )}
      {expanded && <RowDetail ids={expanded.ids} />}
    </Item>
  );
}

/**
 * The source of a group that must not be folded away: the expanded one, or else the one marked as
 * current. `block` is null for lists.
 */
function useCurrentRow(
  pages: readonly { no: number }[],
  block: string | null,
  wide: boolean,
): CurrentRow | null {
  const { evidence, sources } = useReport();
  const scope = useCiteScope();
  const expanded = scope?.expanded;
  const focus = scope?.focus;
  const mine = (item: CiteFocusLike | null | undefined): item is CiteFocusLike =>
    item != null && sameBlock(block, item.block) && pages.some((page) => page.no === item.no);
  if (wide && mine(expanded)) {
    const loading = expanded.ids.some((id) => {
      const ref = sources.get(id)?.evidence_ref;
      return ref !== undefined && !evidence(ref);
    });
    return { no: expanded.no, expanded: true, loading };
  }
  if (mine(focus)) return { no: focus.no, expanded: false, loading: false };
  return null;
}

type CiteFocusLike = { no: number; ids: readonly string[]; block: string | null };

// Sources a long list shows on narrow screens while the rest is folded away
const NARROW_ROWS = 3;

/**
 * Whether a list is long enough to fold, which has to hide at least two sources. The width at which
 * it does is set in sources.css (`data-rest`).
 */
const foldsNarrow = (count: number) => count > NARROW_ROWS + 1;

/**
 * Whether readers have unfolded a list of sources. It only counts for the sources listed at that
 * time, as the key moments list others for each kind of event.
 */
function useUnfolded(ids: readonly string[]): [boolean, (unfolded: boolean) => void] {
  const list = ids.join(" ");
  const [unfolded, setUnfolded] = useState<string | null>(null);
  return [unfolded === list, (on) => setUnfolded(on ? list : null)];
}

/**
 * Folds a list and scrolls so that its fold row ends up where the button was on screen. The sources
 * that go are above the button, so the reader would otherwise land far below the list. Eased
 * scrolling is halted first, as it would pull the page back.
 */
function collapseInPlace(button: HTMLElement, collapse: () => void): void {
  const list = button.closest("ol, .rq-margin");
  const before = button.getBoundingClientRect().top;
  holdPage();
  flushSync(collapse);
  const fold = [...(list?.querySelectorAll<HTMLElement>(".rq-src-fold") ?? [])].find(
    (item) => item.getClientRects().length > 0,
  );
  if (fold) shiftPage(fold.getBoundingClientRect().top - before);
}

/**
 * The row that folds or unfolds a group of sources: a list item, or in a `margin` group a span.
 * `narrow` rows show on narrow screens only.
 */
function FoldRow({
  variant,
  count = 0,
  open = false,
  narrow = false,
  onToggle,
}: {
  variant: "list" | "margin";
  count?: number;
  open?: boolean;
  narrow?: boolean;
  onToggle: (button: HTMLButtonElement) => void;
}) {
  const { locale } = useReport();
  const t = reportText(locale);
  const Item = variant === "margin" ? "span" : "li";
  const label = open
    ? t("Show fewer")
    : variant === "margin"
      ? t("Show {count} more in this group", { count })
      : t("Show {count} more sources", { count });
  return (
    <Item
      className="rq-src-fold-row"
      role={variant === "margin" ? "listitem" : undefined}
      data-narrow={narrow || undefined}
    >
      <button
        type="button"
        className="rq-src-fold"
        aria-expanded={open}
        onClick={(event) => onToggle(event.currentTarget)}
      >
        {label}
        {open ? <ChevronUp aria-hidden="true" /> : <ChevronDown aria-hidden="true" />}
      </button>
    </Item>
  );
}

/**
 * Margin sources: the pages cited in one block of text, in the order they first appear in it. The
 * group floats to the right of the text, level with its block or below the group before it. Under
 * 1280px it is hidden, and the list at the end of the section takes over. Spans only, as it can sit
 * inside a paragraph.
 *
 * At rest a group shows all of its sources, or as many as its section has room for (SectionMain).
 * Expanding a source moves nothing outside its group. It may cover the groups stacked right below
 * (pileArea, coverBelow); if that is not enough, others of its group are folded away, and then its
 * excerpts are cut short (useRowFit). Once unfolded, a group takes the height it needs.
 */
function MarginNotes({ ids, block }: { ids: readonly string[]; block: string }) {
  const { locale, numbers, sources } = useReport();
  const t = reportText(locale);
  const wide = useMedia(EXPAND_MEDIA.margin);
  const [unfolded, setUnfolded] = useUnfolded(ids);
  const group = useRef<HTMLElement>(null);
  const pages = citeGroupsInOrder(
    ids.filter((id) => sources.has(id)),
    numbers,
  );
  const current = useCurrentRow(pages, block, wide);
  const resting = useContext(RestingRowsContext).get(block) ?? pages.length;
  const limit = unfolded ? pages.length : Math.min(resting, pages.length);
  const fit = useRowFit(
    group,
    (element, metrics) => {
      element.style.removeProperty("min-height");
      element.style.removeProperty("height");
      if (!wide || unfolded || !current) return null;
      // Keeps the height the group has at rest, so that neither folding nor expanding its sources
      // moves the groups below or the end of the section
      const { row, gap, fold } = metrics;
      const content = groupHeight(limit, pages.length, { row, gap, fold: fold + gap });
      const reserve = Number.parseFloat(getComputedStyle(element).minHeight) || 0;
      element.style.minHeight = "0px";
      element.style.height = `${Math.max(content, reserve)}px`;
      return { area: pileArea(element), limit };
    },
    current,
    sectionMain,
  );
  useLayoutEffect(() => {
    coverBelow(group.current, wide && !unfolded && current !== null);
  });
  if (!pages.length) return null;
  const visible = fit ? new Set(fit.visible) : null;
  const folded = fit ? fit.hidden : pages.length - limit;
  return (
    <span
      ref={group}
      className="rq-margin"
      role="list"
      aria-label={t("Sources")}
      data-rows={pages.length > 1 ? "many" : undefined}
      data-shown={limit < pages.length ? limit : undefined}
      data-unfolded={unfolded ? "" : undefined}
    >
      {pages.map(({ no, ids: page }, index) => (
        <SourceRow
          key={no}
          no={no}
          page={page}
          variant="margin"
          block={block}
          hidden={!(visible ? visible.has(index) : index < limit) && no !== current?.no}
        />
      ))}
      {/* One button for both ways, so that it keeps the focus */}
      {(folded > 0 || unfolded) && (
        <FoldRow
          variant="margin"
          count={folded}
          open={unfolded}
          onToggle={(button) =>
            unfolded
              ? collapseInPlace(button, () => setUnfolded(false))
              : setUnfolded(true)
          }
        />
      )}
    </span>
  );
}

// Width from which the overview has its sources beside the text. On phones mobile.css hides them,
// and the numbers in the text open a sheet.
const COVER_SIDE_BY_SIDE = "(min-width: 720px)";

// Text beside the sources on the overview. They are laid out again when its size changes.
const coverBrief = (list: HTMLElement) =>
  list.closest("section")?.parentElement?.firstElementChild?.lastElementChild ?? null;

/**
 * Sources of the overview text, listed beside it. The height is settled before anything is hovered,
 * with room for the tallest expanded source, so that the page never moves; sources that do not fit
 * are folded away until the reader unfolds the list.
 *
 * Evidence is requested once the pointer or the focus enters this part of the page. Sources then
 * expand complete, while readers who only pass through cause no requests.
 */
export function CoverSources({ ids }: { ids: readonly string[] }) {
  const { locale, numbers, sources, evidence, loadEvidence } = useReport();
  const t = reportText(locale);
  const wide = useMedia(EXPAND_MEDIA.cover);
  const sideBySide = useMedia(COVER_SIDE_BY_SIDE);
  const [unfolded, setUnfolded] = useState(false);
  const [engaged, setEngaged] = useState(false);
  const section = useRef<HTMLElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const pages = citeGroups(
    ids.filter((id) => sources.has(id)),
    numbers,
  );
  useEffect(() => {
    const region = section.current?.parentElement;
    if (!region || engaged) return;
    const engage = () => setEngaged(true);
    region.addEventListener("pointerenter", engage);
    region.addEventListener("focusin", engage);
    return () => {
      region.removeEventListener("pointerenter", engage);
      region.removeEventListener("focusin", engage);
    };
  }, [engaged]);
  // Joined into one string for the effect below, as in useSourceLines
  const missing = ids
    .map((id) => sources.get(id)?.evidence_ref)
    .filter((ref): ref is string => ref !== undefined && !evidence(ref))
    .join(",");
  useEffect(() => {
    if (engaged && missing) for (const ref of missing.split(",")) loadEvidence(ref);
  }, [engaged, missing, loadEvidence]);
  const current = useCurrentRow(pages, null, wide);
  const fit = useRowFit(
    list,
    (element, metrics) => {
      const box = section.current;
      const brief = coverBrief(element);
      if (!box || !brief || !sideBySide || unfolded) {
        box?.style.removeProperty("min-height");
        return null;
      }
      const top = element.getBoundingClientRect().top - box.getBoundingClientRect().top;
      const briefHeight = brief.getBoundingClientRect().bottom - box.getBoundingClientRect().top;
      // Room for the tallest expanded source. sources.css reserves the same (.rq-src-cover), so a
      // page rendered on the server does not jump once scripts run; hence no rounding.
      const reserve = wide ? metrics.cardMax + metrics.gap + metrics.fold : 0;
      // At rest the list fills the taller of the text beside it and that room. It may run past the
      // text by up to one source before anything is folded.
      const restArea = coverRestArea({
        brief: briefHeight - top,
        reserve,
        row: metrics.row,
        gap: metrics.gap,
      });
      const heights = pages.map(() => metrics.row);
      const rest = fitRows({
        heights,
        gap: metrics.gap,
        fold: metrics.fold + metrics.gap,
        ...restArea,
      });
      const restHeight =
        rest.visible.length * metrics.row +
        Math.max(0, rest.visible.length - 1) * metrics.gap +
        (rest.hidden > 0 ? metrics.fold + metrics.gap : 0);
      const region = Math.max(briefHeight, top + restHeight, top + reserve);
      box.style.minHeight = `${region}px`;
      return current ? { area: region - top } : restArea;
    },
    current,
    coverBrief,
  );
  if (!pages.length) return null;
  const visible = fit ? new Set(fit.visible) : null;
  return (
    <section ref={section} className="rq-cover-src">
      <h2 className="rq-label">{t("Sources")}</h2>
      <ol ref={list} className="rq-src rq-src-cover">
        {pages.map(({ no, ids: page }, index) => (
          <SourceRow
            key={no}
            no={no}
            page={page}
            variant="cover"
            hidden={visible !== null && !visible.has(index) && no !== current?.no}
          />
        ))}
        {fit && fit.hidden > 0 && (
          <FoldRow variant="list" count={fit.hidden} onToggle={() => setUnfolded(true)} />
        )}
        {unfolded && <FoldRow variant="list" open onToggle={() => setUnfolded(false)} />}
      </ol>
    </section>
  );
}

/**
 * A block other than a paragraph, such as a figure or a takeaway, with its margin sources. The
 * wrapper has no margin of its own: the top margin of the block collapses through it, which lines
 * up the sources with the top edge of the block.
 */
export function MarginBlock({ ids, children }: { ids: readonly string[]; children: ReactNode }) {
  const block = useId();
  return (
    <BlockContext value={block}>
      <div className="rq-margin-block" data-block={block}>
        <MarginNotes ids={ids} block={block} />
        {children}
      </div>
    </BlockContext>
  );
}

/** A page in the list of all sources: title, address, number of excerpts, and date. */
function LedgerRow({ no, page }: { no: number; page: readonly string[] }) {
  const { evidence, locale, sources, titles } = useReport();
  const t = reportText(locale);
  const source = sources.get(page[0] as string) as Source;
  const label = pageLabel(page, sources, titles, locale);
  const url = safeHttpUrl(source.url);
  const fetched = page
    .map((id) => sources.get(id)?.fetched_at ?? "")
    .sort()
    .at(-1);
  const shared = pageVisibility(sourcesOf(page, sources));
  const visibility = listedVisibility(shared, locale);
  // A reader's own agent leaves a trail: every excerpt, where it was seen, and who found it
  const trail = page.flatMap((id) => {
    const item = sources.get(id) as Source;
    const line = evidence(item.evidence_ref);
    if (line?.collected === undefined) return [];
    const excerpt = sourceExcerpt(item, line);
    const notes = [
      shared ? "" : listedVisibility(item.visibility, locale),
      foundBy(line, locale),
    ].filter(Boolean);
    return excerpt || notes.length > 0 ? [{ ref: item.evidence_ref, excerpt, notes }] : [];
  });
  return (
    <li className="rq-src-row" id={`source-${no}`}>
      <SourceNumber ids={page} className="rq-src-n" />
      <span className="rq-src-label">
        <span className="rq-src-title">
          <SiteIcon source={source} />
          {label}
        </span>
        <span className="rq-src-meta">
          {url ? (
            <a className="rq-ledger-link" href={url} target="_blank" rel="noopener noreferrer">
              {displayUrl(url)}
            </a>
          ) : (
            <span>{source.name}</span>
          )}
          {visibility && <span>{visibility}</span>}
          {page.length > 1 && <span>{t("{count} excerpts", { count: page.length })}</span>}
          {fetched && <span>{t("Retrieved {date}", { date: formatDate(fetched, locale) })}</span>}
        </span>
      </span>
      {trail.length > 0 && (
        <ul className="rq-src-trail">
          {trail.map(({ ref, excerpt, notes }) => (
            <li key={ref} data-evidence={ref}>
              {excerpt && <Excerpt excerpt={excerpt} />}
              {notes.length > 0 && (
                <p className="rq-src-meta">
                  {notes.map((note) => (
                    <span key={note}>{note}</span>
                  ))}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

/**
 * Sources sorted by number, one entry per page: `notes` at the end of a section, `ledger` on the
 * page with all sources. A section can cite dozens, so long `notes` lists fold on tablets. Phones
 * do not show them (mobile.css), as the numbers in the text open a sheet there.
 */
export function SourceList({
  ids,
  variant,
}: {
  ids: readonly string[];
  variant: "notes" | "ledger";
}) {
  const { numbers, sources, flat } = useReport();
  const [unfolded, setUnfolded] = useUnfolded(ids);
  const pages = citeGroups(
    ids.filter((id) => sources.has(id)),
    numbers,
  );
  const fold = variant === "notes" && !flat && foldsNarrow(pages.length);
  return (
    <ol className={`rq-src rq-src-${variant}`}>
      {pages.map(({ no, ids: page }, index) =>
        variant === "ledger" ? (
          <LedgerRow key={no} no={no} page={page} />
        ) : (
          <SourceRow
            key={no}
            no={no}
            page={page}
            variant={variant}
            rest={fold && !unfolded && index >= NARROW_ROWS}
          />
        ),
      )}
      {fold &&
        (unfolded ? (
          <FoldRow
            variant="list"
            narrow
            open
            onToggle={(button) => collapseInPlace(button, () => setUnfolded(false))}
          />
        ) : (
          <FoldRow
            variant="list"
            narrow
            count={pages.length - NARROW_ROWS}
            onToggle={() => setUnfolded(true)}
          />
        ))}
    </ol>
  );
}

// Options of RichText. Its Markdown components are fixed at module level, so that rendering again
// does not rebuild paragraphs and source numbers; they read the options from here.
const RichTextOptions = createContext({ notes: false });

type MarkdownProps<Tag extends "a" | "table" | "p" | "li" | "pre"> = ComponentProps<Tag> &
  ExtraProps;

/**
 * Pointer to a figure in the text: its icon and number. `href` is an anchor on this page, `to` a
 * figure in another chapter. The outer element keeps the size of the text, which makes its
 * background as tall as the line; the label inside is smaller.
 */
function FigureRef({
  href,
  to,
  title,
  children,
}: {
  href?: string;
  to?: string;
  title?: string;
  children: ReactNode;
}) {
  const { report, figures } = useReport();
  const target = href ?? to ?? "";
  const id = target.slice(target.indexOf("#fig-") + "#fig-".length);
  const mark = <FigureIcon icon={figureIconKey(figures.get(id), figureById(report, id))} />;
  const label = (
    <span className="rq-figref-in">
      {mark}
      {children}
    </span>
  );
  return to ? (
    <Link className="rq-figref" to={to} title={title}>
      {label}
    </Link>
  ) : (
    <a className="rq-figref" href={href} title={title}>
      {label}
    </a>
  );
}

/**
 * A link in Markdown. Citations become source numbers, and anchors of figures become pointers. Of
 * the rest only anchors, paths on this site, and http(s) addresses stay links.
 */
function MarkdownLink({ href, title, children }: MarkdownProps<"a">) {
  if (href?.startsWith("#fig-"))
    return (
      <FigureRef href={href} title={title}>
        {children}
      </FigureRef>
    );
  if (href?.startsWith("#cite-")) {
    const { ids, cluster, from } = parseCiteHref(href);
    // All numbers of this cluster moved to a later one. The invisible mark left here tells the
    // highlight where the sentence ends.
    if (!ids.length) return <span className="rq-cite-gap" data-cluster={cluster ?? undefined} />;
    return <Cite ids={ids} cluster={cluster} from={from} />;
  }
  if (href?.startsWith("#")) return <a href={href}>{children}</a>;
  const path = internalPath(href);
  if (path?.includes("#fig-"))
    return (
      <FigureRef to={path} title={title}>
        {children}
      </FigureRef>
    );
  if (path) return <Link to={path}>{children}</Link>;
  const url = safeHttpUrl(href);
  return url ? (
    <a href={url} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  ) : (
    <Fragment>{children}</Fragment>
  );
}

/** A table that scrolls sideways in its own box, in chapters with margin sources. */
function MarkdownTable({ node, children }: MarkdownProps<"table">) {
  const { notes } = useContext(RichTextOptions);
  const table = <TableScroll>{children}</TableScroll>;
  return notes && node ? (
    <MarginBlock ids={citedInNode(node as MarkupNode)}>{table}</MarginBlock>
  ) : (
    table
  );
}

/**
 * A paragraph, in chapters with margin sources. These go inside the paragraph, so that they line up
 * with its first line whatever its top margin.
 */
function MarkdownParagraph({ node, children }: MarkdownProps<"p">) {
  const { notes } = useContext(RichTextOptions);
  const block = useId();
  const ids = notes && node ? citedInNode(node as MarkupNode) : [];
  if (!ids.length) return <p>{children}</p>;
  return (
    <BlockContext value={block}>
      <p data-block={block}>
        <MarginNotes ids={ids} block={block} />
        {children}
      </p>
    </BlockContext>
  );
}

/**
 * A list item, handled like a paragraph. In a loose list the paragraphs inside do this themselves,
 * and items of a nested list have sources of their own.
 */
function MarkdownListItem({ node, children }: MarkdownProps<"li">) {
  const { notes } = useContext(RichTextOptions);
  const block = useId();
  const loose = node?.children.some((child) => child.type === "element" && child.tagName === "p");
  const ids = notes && node && !loose ? citedInNode(node as MarkupNode, { skipLists: true }) : [];
  if (!ids.length) return <li>{children}</li>;
  return (
    <BlockContext value={block}>
      <li data-block={block}>
        <MarginNotes ids={ids} block={block} />
        {children}
      </li>
    </BlockContext>
  );
}

function MarkdownInlineParagraph({ children }: MarkdownProps<"p">) {
  return <Fragment>{children}</Fragment>;
}

// How long the button says "Copied"
const COPIED_MS = 1500;

// Lines of the starter prompt shown at first. It only folds if that hides more than two lines; for
// less, the extra click is not worth it.
const PROMPT_FOLD_LINES = 14;

/**
 * A code block. In a report that is the starter prompt, so it is drawn as a card to copy or
 * download. The card has no heading, as the section it is in already says what it is. When the
 * browser does not let the page write to the clipboard, the prompt is unfolded and selected, ready
 * for the copy shortcut.
 */
function MarkdownCode({ node }: MarkdownProps<"pre">) {
  const { locale, report, onAction, flat } = useReport();
  const t = reportText(locale);
  const body = useRef<HTMLDivElement>(null);
  const bodyId = useId();
  const [copied, setCopied] = useState(false);
  const [open, setOpen] = useState(false);
  const [selectPending, setSelectPending] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied]);
  useEffect(() => {
    if (!selectPending || !body.current) return;
    window.getSelection()?.selectAllChildren(body.current);
    setSelectPending(false);
  }, [selectPending, open]);
  const text = node ? codeText(node as MarkupNode) : "";
  const lines = text.split("\n");
  const foldable = !flat && lines.length > PROMPT_FOLD_LINES + 2;
  const shown = foldable && !open ? lines.slice(0, PROMPT_FOLD_LINES) : lines;
  const selectAll = () => {
    setOpen(true);
    setSelectPending(true);
  };
  const copy = () => {
    onAction("prompt_copy");
    if (!navigator.clipboard) {
      selectAll();
      return;
    }
    navigator.clipboard.writeText(text).then(() => setCopied(true), selectAll);
  };
  const download = () => {
    onAction("prompt_download");
    const url = URL.createObjectURL(
      new Blob([`${text}\n`], { type: "text/markdown;charset=utf-8" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = `${report.domain}-starter-prompt.md`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  };
  return (
    <section className="rq-prompt" id="starter-prompt" aria-label={t("Starter prompt")}>
      <div className="rq-prompt-head">
        <p>{t("Paste it into Claude Code, Codex or Cursor.")}</p>
        <div className="rq-prompt-actions">
          <button
            type="button"
            className="rq-prompt-copy"
            data-control-size="sm"
            data-copied={flat ? t("Copied") : undefined}
            onClick={copy}
          >
            {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
            <span aria-live="polite">{copied ? t("Copied") : t("Copy prompt")}</span>
          </button>
          {!flat && (
            <button
              type="button"
              className="rq-prompt-download"
              data-control-size="sm"
              onClick={download}
            >
              <Download aria-hidden="true" />
              <span>{t("Download .md")}</span>
            </button>
          )}
        </div>
      </div>
      <div
        className="rq-prompt-body"
        id={bodyId}
        ref={body}
        data-folded={foldable && !open ? "" : undefined}
      >
        {shown.map((line, i) => (
          <span key={i} className="rq-prompt-line" data-head={line.startsWith("# ") || undefined}>
            {line}
          </span>
        ))}
      </div>
      {foldable && (
        <button
          type="button"
          className="rq-prompt-fold"
          aria-controls={bodyId}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {open ? t("Show less") : t("Show all {count} lines", { count: lines.length })}
        </button>
      )}
    </section>
  );
}

const BLOCK_COMPONENTS: Components = {
  a: MarkdownLink,
  table: MarkdownTable,
  p: MarkdownParagraph,
  li: MarkdownListItem,
  pre: MarkdownCode,
};
const INLINE_COMPONENTS: Components = { ...BLOCK_COMPONENTS, p: MarkdownInlineParagraph };

/**
 * Markdown text of a report. Images are shown as they were typed, since pictures only come from
 * fields of their own. `notes` puts margin sources beside every block that cites something.
 * `inline` leaves out the paragraph around short texts; lists and tables still come out as blocks,
 * so the container should be a `div`, not a `p`.
 */
export function RichText({
  markdown,
  inline = false,
  notes = false,
}: {
  markdown: string;
  inline?: boolean;
  notes?: boolean;
}) {
  const { numbers } = useReport();
  const remarkImages = () => (tree: MarkdownNode, file: { value: unknown }) =>
    settleImages(tree, String(file.value));
  const remarkCiteColumns = () => (tree: MarkdownNode) => liftCiteColumns(tree);
  return (
    <RichTextOptions value={{ notes }}>
      <Markdown
        remarkPlugins={[remarkGfm, remarkImages, remarkCiteColumns]}
        skipHtml
        components={inline ? INLINE_COMPONENTS : BLOCK_COMPONENTS}
      >
        {linkBareUrls(linkCitations(markdown, numbers))}
      </Markdown>
    </RichTextOptions>
  );
}


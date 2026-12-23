// Reusable margin citation layout engine, popover, inline pills, and margin source rows.
// Consumed directly by PlaybookCardView and adaptable by report renderers so both share one
// hover-highlight, row-fitting, pile-stacking, and popover implementation.

import {
  autoUpdate,
  flip,
  FloatingFocusManager,
  FloatingPortal,
  offset,
  shift,
  size,
  useClick,
  useDismiss,
  useFloating,
  useInteractions,
  useRole,
} from "@floating-ui/react";
import { ArrowUpRight, ChevronDown, ChevronUp, Globe } from "lucide-react";
import {
  type HTMLAttributes,
  type ReactNode,
  type RefObject,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import {
  excerptClip,
  fitRows,
  groupHeight,
  marginPiles,
  restingRows,
  type RowFit,
  type RowSizes,
} from "../citationLayout.js";
import { sanitizeRendererHref, useRendererContext } from "../i18n.js";
import { useMedia } from "../useMedia.js";
import { BlockContext, sameBlock, useBlock, useCiteScope } from "./CiteScope.js";
import { safeFaviconSrc } from "./workspace/WorkspacePrimitives.js";

const useIsomorphicLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

/** Breakpoints where source rows expand in place rather than opening a popover directly. */
export const MARGIN_EXPAND_MEDIA = "(min-width: 1280px)";
const SHEET_MEDIA = "(max-width: 719.98px)";
const EDGE = 12;
const VIEWPORT_PADDING = { top: 76, right: EDGE, bottom: EDGE, left: EDGE };
const MIN_POPOVER_HEIGHT = 180;
const SHEET_GAP = 16;
const MAX_INLINE_EXCERPTS = 2;

/** Measured dimensions for a source list container used by fixed-budget row fitting. */
export interface RowMetrics {
  row: number;
  gap: number;
  fold: number;
  cardMax: number;
}

/** Active row metadata inside a margin group or cover source list. */
export interface CurrentRow {
  no: number;
  expanded: boolean;
  loading: boolean;
}

const CARD_CHILD_SELECTOR = ":scope > .rq-src-card, :scope > .qw-src-card";
const EXCERPTS_SELECTOR = ".rq-src-excerpts, .qw-src-excerpts";
const MARGIN_SELECTOR = ".rq-margin, .qw-margin";
const SEC_MAIN_SELECTOR = ".rq-sec-main, .qw-sec-main";
const QUIET_CARD_SELECTOR =
  ".rq-margin > .rq-src-card:not([hidden]):not([data-expanded]), .qw-margin > .qw-src-card:not([hidden]):not([data-expanded])";

export function rowMetrics(list: HTMLElement, last: RefObject<number>): RowMetrics {
  const style = getComputedStyle(list);
  const collapsed = [...list.querySelectorAll<HTMLElement>(CARD_CHILD_SELECTOR)].find(
    (row) => !row.hidden && !row.hasAttribute("data-expanded"),
  );
  if (collapsed) last.current = collapsed.getBoundingClientRect().height;
  return {
    row: last.current,
    gap: Number.parseFloat(style.rowGap) || 0,
    fold:
      Number.parseFloat(style.getPropertyValue("--rq-fold-h")) ||
      Number.parseFloat(style.getPropertyValue("--qw-fold-h")) ||
      0,
    cardMax:
      Number.parseFloat(style.getPropertyValue("--rq-card-max")) ||
      Number.parseFloat(style.getPropertyValue("--qw-card-max")) ||
      0,
  };
}

export function fullHeight(row: HTMLElement, current: CurrentRow, metrics: RowMetrics): number {
  if (!current.expanded) return metrics.row;
  if (current.loading) return Math.max(metrics.cardMax, row.getBoundingClientRect().height);
  const excerpts = row.querySelector<HTMLElement>(EXCERPTS_SELECTOR);
  const height = row.getBoundingClientRect().height;
  return excerpts
    ? height - excerpts.getBoundingClientRect().height + excerpts.scrollHeight
    : height;
}

export function clipRows(
  rows: readonly HTMLElement[],
  current: HTMLElement | null,
  budget: number | null,
): void {
  for (const row of rows) {
    if (row === current && budget !== null) continue;
    row.removeAttribute("data-clipped");
    row.style.removeProperty("--rq-excerpts-max");
    row.style.removeProperty("--qw-excerpts-max");
  }
  const excerpts = current?.querySelector<HTMLElement>(EXCERPTS_SELECTOR);
  if (!current || budget === null || !excerpts) return;
  current.setAttribute("data-clipped", "");
  const box = excerpts.getBoundingClientRect();
  const lines = [...excerpts.children].flatMap((item) => {
    const rect = item.getBoundingClientRect();
    const text = item.firstElementChild ?? item;
    const lineHeight = Number.parseFloat(getComputedStyle(text).lineHeight) || rect.height || 1;
    const count = Math.max(1, Math.round(rect.height / lineHeight));
    return Array.from({ length: count }, (_, k) => rect.top - box.top + (k + 1) * lineHeight);
  });
  const rest = current.getBoundingClientRect().height - box.height;
  const clipPx = `${excerptClip(lines, rest, budget)}px`;
  current.style.setProperty("--rq-excerpts-max", clipPx);
  current.style.setProperty("--qw-excerpts-max", clipPx);
}

export const sameFit = (a: RowFit | null, b: RowFit | null): boolean =>
  a === b ||
  (a !== null &&
    b !== null &&
    a.hidden === b.hidden &&
    a.budget === b.budget &&
    a.visible.join() === b.visible.join());

/** Fits source rows inside a measured vertical budget without changing page height on hover. */
export function useRowFit(
  list: RefObject<HTMLElement | null>,
  measure: (
    list: HTMLElement,
    metrics: RowMetrics,
  ) => { area: number; tolerance?: number; limit?: number } | null,
  current: CurrentRow | null,
  watch: (list: HTMLElement) => Element | null,
): RowFit | null {
  const [fit, setFit] = useState<RowFit | null>(null);
  const [, setTick] = useState(0);
  const rowHeight = useRef(35);
  useIsomorphicLayoutEffect(() => {
    const element = list.current;
    if (!element) return;
    const rows = [...element.querySelectorAll<HTMLElement>(CARD_CHILD_SELECTOR)];
    const metrics = rowMetrics(element, rowHeight);
    const box = measure(element, metrics);
    const row = current
      ? (rows.find((item) => item.dataset.no === String(current.no)) ?? null)
      : null;
    const index = row ? rows.indexOf(row) : -1;
    const next =
      box &&
      fitRows({
        heights: rows.map(() => metrics.row),
        gap: metrics.gap,
        fold: metrics.fold + metrics.gap,
        area: box.area,
        current: row && current ? { index, height: fullHeight(row, current, metrics) } : null,
        tolerance: box.tolerance ?? 0,
        limit: box.limit ?? rows.length,
      });
    clipRows(rows, row, current?.expanded && !current.loading ? (next?.budget ?? null) : null);
    setFit((old) => (sameFit(old, next) ? old : next));
  });
  useEffect(() => {
    const element = list.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => setTick((n) => n + 1));
    observer.observe(element);
    const other = watch(element);
    if (other) observer.observe(other);
    return () => observer.disconnect();
  }, [list, watch]);
  return fit;
}

export const sectionMain = (element: HTMLElement): Element | null =>
  element.closest(SEC_MAIN_SELECTOR);

export function marginGroups(main: Element | null): HTMLElement[] {
  return [...(main?.querySelectorAll<HTMLElement>(MARGIN_SELECTOR) ?? [])].filter(
    (group) => group.getClientRects().length > 0,
  );
}

export function pileAfter(group: HTMLElement): HTMLElement[] {
  const groups = marginGroups(sectionMain(group));
  const after: HTMLElement[] = [];
  let k = groups.indexOf(group);
  while (k >= 0 && groups[k]?.hasAttribute("data-pile-next")) {
    const next = groups[k + 1];
    if (!next) break;
    after.push(next);
    k += 1;
  }
  return after;
}

export function pileArea(group: HTMLElement): number {
  const main = sectionMain(group);
  const groups = marginGroups(main);
  const after = pileAfter(group);
  const last = after[after.length - 1] ?? group;
  const next = groups[groups.indexOf(last) + 1];
  const top = group.getBoundingClientRect().top;
  const margin = Number.parseFloat(getComputedStyle(last).marginBottom) || 0;
  const bottom = next
    ? next.getBoundingClientRect().top
    : (main?.getBoundingClientRect().bottom ?? top);
  return bottom - margin - top;
}

export function ownReserve(group: HTMLElement): number {
  const joined = group.hasAttribute("data-pile-next");
  const inline = group.style.minHeight;
  group.removeAttribute("data-pile-next");
  group.style.removeProperty("min-height");
  const reserve = Number.parseFloat(getComputedStyle(group).minHeight) || 0;
  if (joined) group.setAttribute("data-pile-next", "");
  if (inline) group.style.minHeight = inline;
  return reserve;
}

/** Height of a group at rest. `data-shown` holds how many rows it shows when that is not all. */
export function quietContent(group: HTMLElement, sizes: RowSizes): number {
  if (group.hasAttribute("data-unfolded")) {
    const items = [...group.children].filter((item) => item.getClientRects().length > 0);
    const first = items[0];
    const last = items[items.length - 1];
    return first && last
      ? last.getBoundingClientRect().bottom - first.getBoundingClientRect().top
      : 0;
  }
  const count = rowCount(group);
  return groupHeight(Number(group.dataset.shown) || count, count, sizes);
}

const rowCount = (group: HTMLElement): number => group.querySelectorAll(CARD_CHILD_SELECTOR).length;

/** Where the text of a section ends. Margin groups float, so they are not part of its blocks. */
function textBottom(main: HTMLElement): number {
  return Math.max(
    ...[...main.children]
      .filter((block) => block.getClientRects().length > 0)
      .map((block) => block.getBoundingClientRect().bottom),
  );
}

/** Groups of a section that show only some of their rows at rest, with the number of those rows. */
export type RestingRows = ReadonlyMap<HTMLElement, number>;

/**
 * Marks which margin groups of a section follow each other without a gap. `onRows` also asks how
 * many rows each of them should show at rest.
 */
export function settlePiles(
  main: HTMLElement | null,
  onRows?: (rows: RestingRows) => void,
): void {
  // Rows on their way to a new height: this was settled for where they end up (glideRows.ts)
  if (main?.querySelector("[data-moving]")) return;
  const groups = marginGroups(main);
  if (!main || !groups.length) {
    onRows?.(new Map());
    return;
  }
  const sample = main.querySelector<HTMLElement>(QUIET_CARD_SELECTOR);
  const metrics = rowMetrics(groups[0] as HTMLElement, { current: 35 });
  const sizes: RowSizes = {
    row: sample?.getBoundingClientRect().height || metrics.row,
    gap: metrics.gap,
    fold: metrics.fold + metrics.gap,
  };
  const margins = groups.map((group) => {
    const style = getComputedStyle(group);
    return {
      top: Number.parseFloat(style.marginTop) || 0,
      bottom: Number.parseFloat(style.marginBottom) || 0,
    };
  });
  const spots = {
    anchors: groups.map(
      (group, k) =>
        (group.parentElement ?? group).getBoundingClientRect().top + (margins[k]?.top ?? 0),
    ),
    reserves: groups.map(ownReserve),
    gaps: groups.map((_, k) =>
      k > 0 ? (margins[k - 1]?.bottom ?? 0) + (margins[k]?.top ?? 0) : 0,
    ),
  };
  if (onRows) {
    const counts = groups.map(rowCount);
    const bottom = textBottom(main) - (margins[margins.length - 1]?.bottom ?? 0);
    const rows = restingRows({ ...spots, counts, sizes, bottom });
    onRows(
      new Map(
        groups.flatMap((group, k): [HTMLElement, number][] => {
          const shown = rows[k] ?? 0;
          return shown < (counts[k] ?? 0) ? [[group, shown]] : [];
        }),
      ),
    );
  }
  const { joined } = marginPiles({
    ...spots,
    contents: groups.map((group) => quietContent(group, sizes)),
  });
  groups.forEach((group, k) => {
    const join = joined[k] === true;
    if (group.hasAttribute("data-pile-next") !== join) {
      group.toggleAttribute("data-pile-next", join);
    }
  });
}

/**
 * Coordinates margin group pile stacking across a `.rq-sec-main` / `.qw-sec-main` prose column.
 * `onRows` must be stable; it is called on every pass, see `settlePiles`.
 */
export function useMarginPiles(
  main: RefObject<HTMLElement | null>,
  onRows?: (rows: RestingRows) => void,
): void {
  useIsomorphicLayoutEffect(() => {
    settlePiles(main.current, onRows);
  });
  useEffect(() => {
    const element = main.current;
    if (!element) return;
    let frame = 0;
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => settlePiles(element, onRows));
    };
    const resizeObserver =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule);
    const observed = new Set<Element>();
    const syncObserved = () => {
      if (!resizeObserver) return;
      const next = new Set<Element>([element]);
      for (const group of element.querySelectorAll<HTMLElement>(MARGIN_SELECTOR)) {
        next.add(group);
        if (group.parentElement) next.add(group.parentElement);
      }
      for (const node of observed) {
        if (!next.has(node)) {
          resizeObserver.unobserve(node);
          observed.delete(node);
        }
      }
      for (const node of next) {
        if (!observed.has(node)) {
          resizeObserver.observe(node);
          observed.add(node);
        }
      }
    };
    syncObserved();
    const mutationObserver =
      typeof MutationObserver === "undefined"
        ? null
        : new MutationObserver(() => {
            syncObserved();
            schedule();
          });
    mutationObserver?.observe(element, { childList: true, subtree: true });
    return () => {
      cancelAnimationFrame(frame);
      mutationObserver?.disconnect();
      resizeObserver?.disconnect();
    };
  }, [main, onRows]);
}

export function coverBelow(group: HTMLElement | null, active: boolean): void {
  if (!group) return;
  const box = group.getBoundingClientRect();
  const items = [...group.children].filter((item) => item.getClientRects().length > 0);
  const end = items[items.length - 1]?.getBoundingClientRect().bottom ?? box.top;
  if (!active || end <= box.bottom + 0.5) {
    group.removeAttribute("data-cover");
    group.style.removeProperty("--rq-cover-h");
    group.style.removeProperty("--qw-cover-h");
    return;
  }
  const gap = Number.parseFloat(getComputedStyle(group).rowGap) || 0;
  let bottom = end;
  for (const other of pileAfter(group)) {
    for (const item of other.children) {
      const rect = item.getBoundingClientRect();
      if (rect.height > 0 && rect.top < bottom + gap) bottom = Math.max(bottom, rect.bottom);
    }
  }
  group.setAttribute("data-cover", "");
  const coverPx = `${bottom - box.top}px`;
  group.style.setProperty("--rq-cover-h", coverPx);
  group.style.setProperty("--qw-cover-h", coverPx);
}

function defaultGlideBy(deltaY: number): void {
  if (typeof window === "undefined") return;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  window.scrollBy({ top: deltaY, behavior: reduced ? "auto" : "smooth" });
}

export interface CitationPopoverButtonProps {
  className: string;
  label?: string;
  inline?: boolean;
  children: ReactNode;
  content: () => ReactNode;
  trigger?: HTMLAttributes<HTMLElement> & { [key: `data-${string}`]: string | number | undefined };
  onOpen?: (button: Element) => void;
  scopeClassName?: string;
  locale?: string;
  glideBy?: (deltaY: number) => void;
}

/**
 * Accessible popover button with automatic mobile bottom-sheet presentation (<=719px).
 * Desktop renders a floating card positioned via Floating UI; mobile lifts a bottom sheet
 * and scrolls the trigger above the sheet edge if covered.
 */
export function CitationPopoverButton({
  className,
  label,
  inline = false,
  children,
  content,
  trigger,
  onOpen,
  scopeClassName = "qw-ui qw-cite-pop-scope",
  locale: localeProp,
  glideBy = defaultGlideBy,
}: CitationPopoverButtonProps) {
  const { locale: ctxLocale, ScrollContainer } = useRendererContext();
  const resolvedLocale = localeProp ?? ctxLocale;
  const [open, setOpen] = useState(false);
  const sheet = useMedia(SHEET_MEDIA);
  const { refs, elements, floatingStyles, context } = useFloating({
    open,
    onOpenChange: (next) => {
      setOpen(next);
      const button = refs.domReference.current;
      if (next && button) onOpen?.(button);
    },
    placement: "bottom-start",
    middleware: sheet
      ? []
      : [
          offset(8),
          flip({ padding: VIEWPORT_PADDING }),
          shift({ padding: VIEWPORT_PADDING }),
          size({
            padding: VIEWPORT_PADDING,
            apply({ availableHeight, elements: fl }) {
              const maxPx = `${Math.max(MIN_POPOVER_HEIGHT, Math.floor(availableHeight))}px`;
              fl.floating.style.setProperty("--rq-pop-max", maxPx);
              fl.floating.style.setProperty("--qw-pop-max", maxPx);
            },
          }),
        ],
    whileElementsMounted: sheet ? undefined : autoUpdate,
  });

  const button = elements.domReference;
  const panel = elements.floating;
  const portalTheme =
    open && button instanceof Element
      ? (button.closest(".qw-ui[data-theme]")?.getAttribute("data-theme") ?? undefined)
      : undefined;
  useIsomorphicLayoutEffect(() => {
    if (!open || !sheet || !button || !panel) return;
    const reveal = () => {
      const top = window.innerHeight - panel.getBoundingClientRect().height - SHEET_GAP;
      const bottom = button.getBoundingClientRect().bottom;
      if (bottom > top) glideBy(bottom - top);
    };
    reveal();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(reveal);
    observer?.observe(panel);
    return () => observer?.disconnect();
  }, [open, sheet, button, panel, glideBy]);

  const click = useClick(context);
  const dismiss = useDismiss(context);
  const role = useRole(context, { role: "dialog" });
  const { getReferenceProps, getFloatingProps } = useInteractions([click, dismiss, role]);
  const triggerProps = {
    className,
    "aria-label": label,
    "data-open": open || undefined,
    ...getReferenceProps(trigger),
  };

  return (
    <>
      {inline ? (
        <span ref={refs.setReference} role="button" tabIndex={0} {...triggerProps}>
          {children}
        </span>
      ) : (
        <button ref={refs.setReference} type="button" {...triggerProps}>
          {children}
        </button>
      )}
      {open ? (
        <FloatingPortal>
          {sheet ? (
            <div
              className={`${scopeClassName} qw-pop-scrim`}
              data-theme={portalTheme}
              aria-hidden="true"
            />
          ) : null}
          <FloatingFocusManager context={context} modal={false} initialFocus={-1}>
            <div
              ref={refs.setFloating}
              style={sheet ? undefined : floatingStyles}
              className={`${scopeClassName} qw-pop`}
              data-sheet={sheet ? "" : undefined}
              data-theme={portalTheme}
              lang={resolvedLocale}
              {...getFloatingProps()}
            >
              <ScrollContainer axis="y" className="qw-pop-scroll">
                <div className="qw-pop-inner">{content()}</div>
              </ScrollContainer>
            </div>
          </FloatingFocusManager>
        </FloatingPortal>
      ) : null}
    </>
  );
}

/** Normalized excerpt line inside a margin source entry. */
export interface MarginSourceExcerpt {
  kind: "quote" | "text";
  text: string;
  lang?: string | null;
}

/** Data-source-agnostic citation record rendered in inline pills, margin cards, and popovers. */
export interface MarginSourceEntry {
  no: number;
  refKey: string;
  ids: readonly string[];
  title: string;
  url?: string | null;
  host?: string | null;
  meta?: readonly string[];
  excerpts?: readonly MarginSourceExcerpt[];
  notes?: readonly string[];
  footerDate?: string | null;
}

export function MarginSourceIcon({ host }: { host?: string | null }) {
  const { faviconUrl } = useRendererContext();
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const rawSrc = host && faviconUrl ? faviconUrl(host) : null;
  const safeSrc = safeFaviconSrc(rawSrc);
  if (!safeSrc || failedSrc === safeSrc) {
    return <Globe className="qw-src-icon" aria-hidden="true" />;
  }
  return (
    <img
      className="qw-src-icon"
      src={safeSrc}
      alt=""
      width={16}
      height={16}
      loading="lazy"
      onError={() => setFailedSrc(safeSrc)}
    />
  );
}

export function CitationSourcePopoverBody({ entry }: { entry: MarginSourceEntry }) {
  const { t } = useRendererContext();
  const safeUrl = sanitizeRendererHref(entry.url ?? null, true);
  const meta = (entry.meta ?? []).filter(Boolean);
  const excerpts = (entry.excerpts ?? []).filter((e) => e.text.trim().length > 0);
  const notes = (entry.notes ?? []).filter(Boolean);

  return (
    <>
      <div className="qw-pop-head">
        <span className="qw-pop-n">{entry.no}</span>
        <span>{entry.title}</span>
      </div>
      {meta.length > 0 ? (
        <div className="qw-pop-meta">
          <span>{meta.join(" · ")}</span>
        </div>
      ) : null}
      {excerpts.length > 0 ? (
        <ul className="qw-pop-items">
          {excerpts.map((item, idx) => (
            <li key={idx}>
              {item.kind === "quote" ? (
                <blockquote className="qw-pop-quote" lang={item.lang ?? undefined}>
                  {`\u201c${item.text}\u201d`}
                </blockquote>
              ) : (
                <p className="qw-pop-text" lang={item.lang ?? undefined}>
                  {item.text}
                </p>
              )}
            </li>
          ))}
        </ul>
      ) : null}
      {notes.length > 0 ? (
        <ul className="qw-pop-notes">
          {notes.map((note, idx) => (
            <li key={idx}>{note}</li>
          ))}
        </ul>
      ) : null}
      {safeUrl || entry.footerDate ? (
        <div className="qw-pop-foot">
          {safeUrl ? (
            <a
              className="qw-pop-link"
              href={safeUrl}
              target="_blank"
              rel="nofollow noopener noreferrer"
            >
              <span>{t("citation.openSource")}</span>
              <ArrowUpRight aria-hidden="true" />
            </a>
          ) : null}
          {entry.footerDate ? <span>{entry.footerDate}</span> : null}
        </div>
      ) : null}
    </>
  );
}

/** Inline sky-blue circular citation pill linked to the surrounding CiteScope & BlockContext. */
export function SharedCitePill({ entry }: { entry: MarginSourceEntry }) {
  const { t } = useRendererContext();
  const scope = useCiteScope();
  const block = useBlock();
  const key = useId();
  const focus = scope?.focus;
  const active =
    focus !== null &&
    focus !== undefined &&
    focus.no === entry.no &&
    sameBlock(block, focus.block) &&
    (focus.key === null || focus.key === key);

  const cited = { no: entry.no, ids: entry.ids, block };
  const trigger = scope
    ? {
        "data-cite-no": entry.no,
        "data-citation-ref": entry.refKey,
        "data-active": active ? "" : undefined,
        onMouseEnter: (event: React.MouseEvent<HTMLElement>) =>
          scope.hoverCite(cited, event.currentTarget, key, event),
        onMouseLeave: (event: React.MouseEvent<HTMLElement>) =>
          scope.leaveTarget(event.currentTarget, event),
        onFocus: (event: React.FocusEvent<HTMLElement>) =>
          scope.hoverCite(cited, event.currentTarget, key),
        onBlur: (event: React.FocusEvent<HTMLElement>) => scope.leaveTarget(event.currentTarget),
      }
    : {
        "data-cite-no": entry.no,
        "data-citation-ref": entry.refKey,
      };

  return (
    <CitationPopoverButton
      inline
      className="qw-cite-pill"
      label={t("citation.sourceAria", { no: entry.no })}
      trigger={trigger}
      onOpen={scope ? (button) => scope.openCite(cited, button, key) : undefined}
      content={() => <CitationSourcePopoverBody entry={entry} />}
    >
      {entry.no}
    </CitationPopoverButton>
  );
}

function SharedMarginRowDetail({ entry }: { entry: MarginSourceEntry }) {
  const { t } = useRendererContext();
  const safeUrl = sanitizeRendererHref(entry.url ?? null, true);
  const allExcerpts = (entry.excerpts ?? []).filter((e) => e.text.trim().length > 0);
  const shown = allExcerpts.slice(0, MAX_INLINE_EXCERPTS);
  const hasMore = allExcerpts.length > shown.length || (entry.notes?.length ?? 0) > 0;

  return (
    <span className="qw-src-detail">
      {shown.length > 0 ? (
        <span className="qw-src-excerpts" role="list">
          {shown.map((item, idx) => (
            <span key={idx} role="listitem">
              {item.kind === "quote" ? (
                <span className="qw-pop-quote" lang={item.lang ?? undefined}>
                  {`\u201c${item.text}\u201d`}
                </span>
              ) : (
                <span className="qw-pop-text" lang={item.lang ?? undefined}>
                  {item.text}
                </span>
              )}
            </span>
          ))}
        </span>
      ) : null}
      {safeUrl || hasMore || shown.length > 0 ? (
        <span className="qw-src-actions">
          {safeUrl ? (
            <a
              className="qw-src-open"
              href={safeUrl}
              target="_blank"
              rel="nofollow noopener noreferrer"
            >
              <span>{t("citation.openSource")}</span>
              <ArrowUpRight aria-hidden="true" />
            </a>
          ) : null}
          {hasMore || shown.length > 0 ? (
            <CitationPopoverButton
              className="qw-src-more"
              trigger={hasMore ? undefined : { "data-when-clipped": "" }}
              content={() => <CitationSourcePopoverBody entry={entry} />}
            >
              {t("citation.viewAll")}
            </CitationPopoverButton>
          ) : null}
        </span>
      ) : null}
    </span>
  );
}

/** Margin card row matching report source row visual grammar and interaction. */
export function SharedMarginSourceRow({
  entry,
  block,
  hidden = false,
}: {
  entry: MarginSourceEntry;
  block: string;
  hidden?: boolean;
}) {
  const scope = useCiteScope();
  const wide = useMedia(MARGIN_EXPAND_MEDIA);
  const row = { no: entry.no, ids: entry.ids, block };
  const mine = (item: { no: number; block: string | null } | null | undefined) =>
    item != null && item.no === entry.no && sameBlock(block, item.block);
  const expanded = wide && mine(scope?.expanded);
  const active = mine(scope?.focus) || (!scope?.focus && expanded);
  const metaText = (entry.meta ?? []).filter(Boolean).join(" · ");

  const head = (
    <>
      <span className="qw-src-n">{entry.no}</span>
      <MarginSourceIcon host={entry.host} />
      <span className="qw-src-label">
        <span className="qw-src-title">
          {entry.title}
        </span>
        {expanded && metaText ? (
          <span className="qw-src-meta">
            <span>{metaText}</span>
          </span>
        ) : null}
      </span>
    </>
  );

  const toggle = (headEl: Element) =>
    scope?.toggleRow(row, headEl.closest(".qw-src-card") ?? headEl);

  return (
    <span
      className="qw-src-card"
      role="listitem"
      hidden={hidden || undefined}
      data-no={entry.no}
      data-active={active ? "" : undefined}
      data-expanded={expanded ? "" : undefined}
      onMouseEnter={scope ? (event) => scope.hoverRow(row, event.currentTarget, event) : undefined}
      onMouseLeave={scope ? (event) => scope.leaveTarget(event.currentTarget, event) : undefined}
    >
      {wide && scope ? (
        <span
          className="qw-src-head"
          role="button"
          tabIndex={0}
          aria-expanded={expanded}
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
        <CitationPopoverButton
          className="qw-src-head"
          content={() => <CitationSourcePopoverBody entry={entry} />}
        >
          {head}
        </CitationPopoverButton>
      )}
      {expanded ? <SharedMarginRowDetail entry={entry} /> : null}
    </span>
  );
}

/** Block-aligned right margin citation group (>=1280px) with zero height shift on hover. */
export function SharedMarginNotes({
  entries,
  block,
}: {
  entries: readonly MarginSourceEntry[];
  block: string;
}) {
  const { t } = useRendererContext();
  const scope = useCiteScope();
  const wide = useMedia(MARGIN_EXPAND_MEDIA);
  const [unfolded, setUnfolded] = useState(false);
  const group = useRef<HTMLElement>(null);
  const isUnfolded = unfolded && wide && entries.length > 1;

  useEffect(() => {
    setUnfolded(false);
  }, [block, wide, entries.length]);

  const current: CurrentRow | null = (() => {
    const mine = (item: { no: number; block: string | null } | null | undefined) =>
      item != null && sameBlock(block, item.block) && entries.some((entry) => entry.no === item.no);
    if (wide && mine(scope?.expanded)) {
      return { no: scope!.expanded!.no, expanded: true, loading: false };
    }
    if (mine(scope?.focus)) {
      return { no: scope!.focus!.no, expanded: false, loading: false };
    }
    return null;
  })();

  const fit = useRowFit(
    group,
    (element, metrics) => {
      element.style.removeProperty("min-height");
      element.style.removeProperty("height");
      if (!wide || isUnfolded || !current) return null;
      const count = entries.length;
      const content = count * metrics.row + Math.max(0, count - 1) * metrics.gap;
      const reserve = Number.parseFloat(getComputedStyle(element).minHeight) || 0;
      element.style.minHeight = "0px";
      element.style.height = `${Math.max(content, reserve)}px`;
      return { area: pileArea(element) };
    },
    current,
    sectionMain,
  );

  useIsomorphicLayoutEffect(() => {
    coverBelow(group.current, wide && !isUnfolded && current !== null);
  });

  if (!entries.length) return null;
  const visible = fit ? new Set(fit.visible) : null;

  return (
    <span
      ref={group}
      className="qw-margin"
      role="list"
      aria-label={t("common.sources")}
      data-rows={entries.length > 1 ? "many" : undefined}
      data-unfolded={isUnfolded ? "" : undefined}
    >
      {entries.map((entry, index) => (
        <SharedMarginSourceRow
          key={entry.no}
          entry={entry}
          block={block}
          hidden={visible !== null && !visible.has(index) && entry.no !== current?.no}
        />
      ))}
      {fit && fit.hidden > 0 ? (
        <span className="qw-src-fold-row" role="listitem">
          <button
            type="button"
            className="qw-src-fold"
            aria-expanded={false}
            onClick={() => setUnfolded(true)}
          >
            {t("citation.showMoreGroup", { count: fit.hidden })}
            <ChevronDown aria-hidden="true" />
          </button>
        </span>
      ) : null}
      {isUnfolded ? (
        <span className="qw-src-fold-row" role="listitem">
          <button
            type="button"
            className="qw-src-fold"
            aria-expanded={true}
            onClick={() => setUnfolded(false)}
          >
            {t("citation.showFewer")}
            <ChevronUp aria-hidden="true" />
          </button>
        </span>
      ) : null}
    </span>
  );
}

/** Block wrapper that attaches a BlockContext and floated right-margin citation group. */
export function SharedMarginBlock({
  entries,
  className,
  children,
}: {
  entries: readonly MarginSourceEntry[];
  className?: string;
  children: ReactNode;
}) {
  const block = useId();
  if (!entries.length) {
    return <>{children}</>;
  }
  return (
    <BlockContext.Provider value={block}>
      <div
        className={className ? `qw-margin-block ${className}` : "qw-margin-block"}
        data-block={block}
      >
        <SharedMarginNotes entries={entries} block={block} />
        {children}
      </div>
    </BlockContext.Provider>
  );
}

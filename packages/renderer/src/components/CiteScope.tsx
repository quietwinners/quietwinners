// Shared citation highlight and hover-corridor context for block-aligned margin citations.
// Uses CSS Custom Highlight API (::highlight(rq-cite)), hover-intent stabilization,
// convex-hull pointer corridors between prose pills and margin cards, and touch popover cleanup.

import {
  type ComponentPropsWithoutRef,
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { citeLeadLength } from "../citationLayout.js";

/** Identifies a citation entry within a scope (optional block id for margin-grouped sections). */
export interface CiteFocus {
  no: number;
  ids: readonly string[];
  /** BlockContext identifier for margin-grouped views; null for whole-scope lists. */
  block: string | null;
}

/** Active highlighted focus; key distinguishes a single inline pill vs all pills for a row. */
export type LitFocus = CiteFocus & { key: string | null };

/** Pointer coordinates from mouse/pointer events. */
export interface CitePointer {
  clientX: number;
  clientY: number;
}

export interface CiteScopeValue {
  /** Currently lit citation focus; cleared when pointer leaves the safe corridor. */
  focus: LitFocus | null;
  /** Currently expanded margin card; collapses on fade-out unless pinned via click. */
  expanded: CiteFocus | null;
  /** Hover (with pointer intent) or keyboard focus (immediate) on an inline citation pill. */
  hoverCite: (focus: CiteFocus, cite: Element, key: string, pointer?: CitePointer) => void;
  /** Touch-device popover open on an inline pill: highlights prose until popover closes. */
  openCite: (focus: CiteFocus, cite: Element, key: string) => void;
  /** Hover on a margin or list source card (with pointer intent). */
  hoverRow: (row: CiteFocus, element: Element, pointer: CitePointer) => void;
  /** Pointer or focus leave on a pill or card; starts corridor watch or fades out. */
  leaveTarget: (element: Element, pointer?: CitePointer) => void;
  /** Click toggle on a wide-screen expandable source card; pins expansion and scrolls if needed. */
  toggleRow: (row: CiteFocus, element: Element) => void;
}

const CiteScopeContext = createContext<CiteScopeValue | null>(null);

/** Returns the enclosing citation linkage scope, or null outside any CiteScope. */
export function useCiteScope(): CiteScopeValue | null {
  return useContext(CiteScopeContext);
}

/** Identifies the current prose block so margin cards and inline pills link per-block. */
export const BlockContext = createContext<string | null>(null);

export function useBlock(): string | null {
  return useContext(BlockContext);
}

/** Returns true when two optional block ids belong to the same linkage scope. */
export function sameBlock(row: string | null, block: string | null): boolean {
  return row === null || block === null || row === block;
}

const HIGHLIGHT = "rq-cite";
const TEXT_BLOCK = "p, li, td, th, blockquote, figcaption, dd, .rq-risk-body, .rq-takeaway-text";

// Single active highlight across the entire document; taking over releases the previous scope.
let activeOwner: object | null = null;
let releaseActive: (() => void) | null = null;

const INTENT_INTERVAL = 90;
const INTENT_MOVE = 6;
const LEAVE_GRACE = 60;
const PATH_STALL = 500;
const FADE = 180;
const FADE_VARS = ["--rq-mark-fade", "--qw-mark-fade"] as const;
const CITE_SELECTOR = ".rq-cite, .qw-cite-pill";
const CARD_EXPANDED_SELECTOR = ".rq-src-card[data-expanded], .qw-src-card[data-expanded]";

type Point = readonly [x: number, y: number];
type Pad = readonly [x: number, y: number];

const CITE_PAD: Pad = [8, 14];
const ROW_PAD: Pad = [2, 2];
const TEXT_PAD: Pad = [12, 8];
const GOAL_PAD: Pad = [12, 12];
const POPOVER_OPEN = "[data-open]";
const NAV_CLEARANCE = 72;

function canHover(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(hover: hover) and (pointer: fine)").matches
  );
}

function onScreen(element: Element): boolean {
  const { top, bottom } = element.getBoundingClientRect();
  return bottom > NAV_CLEARANCE && top < window.innerHeight;
}

const rowKey = ({ no, block }: CiteFocus) => `${no}@${block ?? ""}`;

let citedChips: Element[] = [];

function markChips(chips: Element[]): void {
  for (const chip of citedChips) chip.removeAttribute("data-cited");
  for (const chip of chips) chip.setAttribute("data-cited", "");
  citedChips = chips;
}

const CHIP = ".rq-figref";
const UNPAINTED = ".rq-figno, .rq-foot-mark";

const hasText = (range: Range) => /[^\s\u2060]/u.test(range.toString());

function splitAtChips(range: Range): { ranges: Range[]; chips: Element[] } {
  const root = range.commonAncestorContainer;
  const container = root instanceof Element ? root : root.parentElement;
  const cuts = [...(container?.querySelectorAll(`${CHIP}, ${UNPAINTED}`) ?? [])].filter((el) =>
    range.intersectsNode(el),
  );
  const chips = cuts.filter((el) => el.matches(CHIP));
  if (!cuts.length) return { ranges: [range], chips };
  const ranges: Range[] = [];
  let rest = range.cloneRange();
  for (const cut of cuts) {
    const piece = rest.cloneRange();
    piece.setEndBefore(cut);
    if (hasText(piece)) ranges.push(piece);
    rest = range.cloneRange();
    rest.setStartAfter(cut);
  }
  if (hasText(rest)) ranges.push(rest);
  return { ranges, chips };
}

function takeOver(owner: object, release: () => void): void {
  if (activeOwner !== owner) releaseActive?.();
  activeOwner = owner;
  releaseActive = release;
}

function giveUp(owner: object): void {
  if (activeOwner !== owner) return;
  activeOwner = null;
  releaseActive = null;
}

function setHighlight(ranges: Range[]): void {
  if (
    typeof CSS === "undefined" ||
    !("highlights" in CSS) ||
    typeof Highlight === "undefined"
  ) {
    return;
  }
  const pieces = ranges.map(splitAtChips);
  const text = pieces.flatMap((piece) => piece.ranges);
  markChips(pieces.flatMap((piece) => piece.chips));
  if (text.length) CSS.highlights.set(HIGHLIGHT, new Highlight(...text));
  else CSS.highlights.delete(HIGHLIGHT);
}

function clearHighlight(): void {
  markChips([]);
  if (typeof CSS !== "undefined" && "highlights" in CSS) CSS.highlights.delete(HIGHLIGHT);
}

const grow = (rect: DOMRect, [x, y]: Pad) =>
  new DOMRect(rect.x - x, rect.y - y, rect.width + 2 * x, rect.height + 2 * y);

const inRect = (rect: DOMRect, [x, y]: Point) =>
  x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;

const clampTo = (rect: DOMRect, [x, y]: Point): Point => [
  Math.min(Math.max(x, rect.left), rect.right),
  Math.min(Math.max(y, rect.top), rect.bottom),
];

const corners = (rect: DOMRect): Point[] => [
  [rect.left, rect.top],
  [rect.right, rect.top],
  [rect.right, rect.bottom],
  [rect.left, rect.bottom],
];

const cross = (o: Point, a: Point, b: Point) =>
  (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

function convexHull(points: Point[]): Point[] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const chain = (list: Point[]) => {
    const out: Point[] = [];
    for (const point of list) {
      while (out.length >= 2 && cross(out.at(-2) as Point, out.at(-1) as Point, point) <= 0) {
        out.pop();
      }
      out.push(point);
    }
    return out.slice(0, -1);
  };
  return [...chain(sorted), ...chain([...sorted].reverse())];
}

function inHull(hull: Point[], point: Point): boolean {
  let side = 0;
  for (const [index, from] of hull.entries()) {
    const turn = Math.sign(cross(from, hull[(index + 1) % hull.length] as Point, point));
    if (turn === 0) continue;
    if (side === 0) side = turn;
    else if (turn !== side) return false;
  }
  return hull.length > 2;
}

function visibleBounds(rects: DOMRect[]): DOMRect | null {
  const shown = rects.filter(
    (rect) => rect.width > 0 && rect.bottom > 0 && rect.top < window.innerHeight,
  );
  if (!shown.length) return null;
  const left = Math.min(...shown.map((rect) => rect.left));
  const top = Math.min(...shown.map((rect) => rect.top));
  const right = Math.max(...shown.map((rect) => rect.right));
  const bottom = Math.max(...shown.map((rect) => rect.bottom));
  return new DOMRect(left, top, right - left, bottom - top);
}

/**
 * Waits for pointer movement to settle (< INTENT_MOVE px in INTENT_INTERVAL ms) before firing,
 * preventing flicker when sweeping across unrelated pills on the way to the margin column.
 */
function hoverIntent() {
  let pending: { target: Element; timer: number; move: (event: Event) => void } | null = null;
  const cancel = () => {
    if (!pending) return;
    window.clearTimeout(pending.timer);
    pending.target.removeEventListener("mousemove", pending.move);
    pending = null;
  };
  const intend = (
    target: Element,
    pointer: CitePointer | undefined,
    immediate: boolean,
    apply: () => void,
  ) => {
    cancel();
    if (!pointer) {
      apply();
      return;
    }
    let [x, y] = [pointer.clientX, pointer.clientY];
    let [nowX, nowY] = [x, y];
    let moved = false;
    const move = (event: Event) => {
      nowX = (event as MouseEvent).clientX;
      nowY = (event as MouseEvent).clientY;
      moved = true;
      if (!immediate) return;
      cancel();
      apply();
    };
    const check = () => {
      if (moved && Math.hypot(nowX - x, nowY - y) < INTENT_MOVE) {
        cancel();
        apply();
        return;
      }
      [x, y] = [nowX, nowY];
      if (pending) pending.timer = window.setTimeout(check, INTENT_INTERVAL);
    };
    target.addEventListener("mousemove", move);
    pending = { target, timer: immediate ? 0 : window.setTimeout(check, INTENT_INTERVAL), move };
  };
  const leave = (element: Element) => {
    if (pending?.target === element) cancel();
  };
  return { intend, leave, cancel };
}

const CITE_RUN_SELECTOR = ".rq-cite-run, .qw-cite-run";

function escapeAttrValue(value: string): string {
  if (typeof CSS !== "undefined" && typeof CSS.escape === "function") {
    return CSS.escape(value);
  }
  return value.replace(/["\\]/g, "\\$&");
}

const isCite = (node: Node | null): node is Element =>
  node instanceof Element &&
  (node.classList.contains("rq-cite") || node.classList.contains("qw-cite-pill"));

const isCiteUnit = (node: Node | null): node is Element =>
  node instanceof Element &&
  (node.classList.contains("rq-cite") ||
    node.classList.contains("qw-cite-pill") ||
    node.classList.contains("rq-cite-run") ||
    node.classList.contains("qw-cite-run") ||
    node.classList.contains("qw-pb-cite-unresolved"));

const isGlue = (node: Node | null) =>
  node?.nodeType === Node.TEXT_NODE && !(node.textContent ?? "").replace(/[\s\u2060]/g, "");

function runStart(cite: Element): Element {
  let first: Element = cite.closest(CITE_RUN_SELECTOR) ?? cite;
  for (;;) {
    let prev = first.previousSibling;
    while (isGlue(prev)) prev = prev?.previousSibling ?? null;
    if (!isCiteUnit(prev)) return first;
    first = prev;
  }
}

function advanceStart(range: Range, count: number): void {
  const root = range.commonAncestorContainer;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  while (node && !range.intersectsNode(node)) node = walker.nextNode();
  let offset = node === range.startContainer ? range.startOffset : 0;
  let left = count;
  while (node && range.intersectsNode(node)) {
    const available = (node.textContent?.length ?? 0) - offset;
    if (left <= available) {
      range.setStart(node, offset + left);
      return;
    }
    left -= available;
    node = walker.nextNode();
    offset = 0;
  }
}

function segmentBetween(
  block: Element,
  after: Element | undefined,
  before: Element,
  trimLead = true,
): Range | null {
  const range = document.createRange();
  const firstChild = block.firstElementChild;
  const margin =
    firstChild &&
    (firstChild.classList.contains("rq-margin") || firstChild.classList.contains("qw-margin"))
      ? firstChild
      : null;
  if (after) range.setStartAfter(after);
  else if (margin) range.setStartAfter(margin);
  else range.setStart(block, 0);
  range.setEndBefore(before);
  if (trimLead) advanceStart(range, citeLeadLength(range.toString()));
  return range.toString().trim() ? range : null;
}

/**
 * Computes the DOM text Range(s) inside the enclosing text block supported by an inline citation pill.
 * Supports both clustered citations (data-cluster / data-from) and standard inline pill runs.
 */
export function citedSegments(cite: Element): Range[] {
  const block = cite.closest(TEXT_BLOCK);
  if (!block) return [];
  const cluster = cite.getAttribute("data-cluster");
  const from = cite.getAttribute("data-from");
  if (cluster === null || from === null) {
    const first = runStart(cite);
    const before = [...block.querySelectorAll(CITE_SELECTOR)].filter(
      (other) => first.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_PRECEDING,
    );
    const segment = segmentBetween(block, before.at(-1), first);
    return segment ? [segment] : [];
  }
  const ranges: Range[] = [];
  for (let index = Number(from); index <= Number(cluster); index++) {
    const first = block.querySelector(`[data-cluster="${index}"]`);
    if (!first) continue;
    const prev = [...block.querySelectorAll(`[data-cluster="${index - 1}"]`)].at(-1);
    const segment = segmentBetween(block, prev, first, index === Number(from));
    if (segment) ranges.push(segment);
  }
  return ranges;
}

interface Lit {
  focus: LitFocus;
  target: Element;
  ranges: Range[];
  pinned: boolean;
}

interface Open {
  row: string;
  origin: LitFocus;
  cite: Element | null;
  pinned: boolean;
}

interface LeaveZone {
  stay: DOMRect[];
  path: Point[] | null;
}

function createLinkage(
  root: () => HTMLElement | null,
  setFocus: (focus: LitFocus | null) => void,
  setExpanded: (expanded: CiteFocus | null) => void,
) {
  const owner = {};
  const intent = hoverIntent();
  let lit: Lit | null = null;
  let open: Open | null = null;
  let unwatch: (() => void) | null = null;
  let unwait: (() => void) | null = null;
  let unfade: (() => void) | null = null;

  const stopWatching = () => {
    unwatch?.();
    unwatch = null;
    unwait?.();
    unwait = null;
  };
  const stopFading = () => {
    unfade?.();
    unfade = null;
  };

  const citesOf = ({ no, block }: CiteFocus) => {
    const scope = root();
    const within =
      block === null ? scope : scope?.querySelector(`[data-block="${escapeAttrValue(block)}"]`);
    return [
      ...(within?.querySelectorAll(
        `.rq-cite[data-cite-no="${no}"], .qw-cite-pill[data-cite-no="${no}"]`,
      ) ?? []),
    ];
  };

  const release = () => {
    intent.cancel();
    stopWatching();
    stopFading();
    lit = null;
    open = null;
    setFocus(null);
    setExpanded(null);
  };

  const light = (focus: LitFocus, target: Element, ranges: Range[], pinned = false) => {
    stopWatching();
    stopFading();
    takeOver(owner, release);
    setHighlight(ranges);
    lit = { focus, target, ranges, pinned };
    setFocus(focus);
  };

  const expand = (row: CiteFocus, origin: LitFocus, cite: Element | null, pinned = false) => {
    open = { row: rowKey(row), origin, cite, pinned };
    setExpanded(row);
  };

  const relight = (target: Element) => {
    if (!open) return;
    const { origin, cite } = open;
    const ranges = cite?.isConnected ? citedSegments(cite) : citesOf(origin).flatMap(citedSegments);
    light(origin, target, ranges);
  };

  const keep = (target: Element) => {
    stopWatching();
    if (lit) lit.target = target;
  };

  const collapse = () => {
    intent.cancel();
    stopWatching();
    stopFading();
    lit = null;
    open = null;
    setFocus(null);
    setExpanded(null);
    if (activeOwner === owner) {
      clearHighlight();
      giveUp(owner);
    }
  };

  const popoverOpen = (target: Element) =>
    target.matches(POPOVER_OPEN) || target.querySelector(POPOVER_OPEN) !== null;

  const waitForClose = (target: Element) => {
    if (unwait) return;
    const observer = new MutationObserver(() => {
      if (popoverOpen(target)) return;
      unwait?.();
      unwait = null;
      if (lit?.target === target && !target.matches(":hover")) fadeOut();
    });
    observer.observe(target, { attributes: true, attributeFilter: ["data-open"], subtree: true });
    unwait = () => observer.disconnect();
  };

  const fadeOut = () => {
    const now = lit;
    if (!now) return;
    if (popoverOpen(now.target)) {
      unwatch?.();
      unwatch = null;
      waitForClose(now.target);
      return;
    }
    stopWatching();
    lit = null;
    setFocus(null);
    const scope = root();
    const finish = () => {
      if (activeOwner === owner) clearHighlight();
      if (open && !open.pinned) {
        open = null;
        setExpanded(null);
      }
      if (activeOwner === owner && !open) {
        giveUp(owner);
      }
    };
    if (!scope || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      finish();
      return;
    }
    const start = performance.now();
    let frame = requestAnimationFrame(function step(time) {
      const progress = Math.min(1, Math.max(0, time - start) / FADE);
      if (progress < 1) {
        const value = String((1 - progress) ** 2);
        for (const prop of FADE_VARS) scope.style.setProperty(prop, value);
        frame = requestAnimationFrame(step);
        return;
      }
      unfade = null;
      finish();
      for (const prop of FADE_VARS) scope.style.removeProperty(prop);
    });
    unfade = () => {
      cancelAnimationFrame(frame);
      for (const prop of FADE_VARS) scope.style.removeProperty(prop);
    };
  };

  const leaveZone = (now: Lit, exit: Point): LeaveZone => {
    const text = now.ranges.flatMap((range) => [...range.getClientRects()]);
    const marks = [...citedChips, ...(now.focus.key === null ? citesOf(now.focus) : [])].map(
      (element) => element.getBoundingClientRect(),
    );
    const fromCite = isCite(now.target);
    const own = grow(now.target.getBoundingClientRect(), fromCite ? CITE_PAD : ROW_PAD);
    const stay = [own, ...[...text, ...marks].map((rect) => grow(rect, TEXT_PAD))];
    const card = fromCite
      ? [...(root()?.querySelectorAll(CARD_EXPANDED_SELECTOR) ?? [])].find(
          (element) => element.getClientRects().length > 0,
        )
      : undefined;
    const goal = fromCite ? card?.getBoundingClientRect() : visibleBounds([...text, ...marks]);
    const path = goal
      ? convexHull([clampTo(own, exit), ...corners(grow(goal, GOAL_PAD))])
      : null;
    return { stay, path };
  };

  const watchLeave = (exit: Point) => {
    const now = lit;
    if (!now) return;
    stopWatching();
    const zone = leaveZone(now, exit);
    let grace = 0;
    let stall = 0;
    const check = (point: Point) => {
      window.clearTimeout(stall);
      stall = 0;
      if (zone.stay.some((rect) => inRect(rect, point))) {
        window.clearTimeout(grace);
        grace = 0;
        return;
      }
      if (zone.path && inHull(zone.path, point)) {
        window.clearTimeout(grace);
        grace = 0;
        stall = window.setTimeout(fadeOut, PATH_STALL);
        return;
      }
      if (!grace) grace = window.setTimeout(fadeOut, LEAVE_GRACE);
    };
    const move = (event: PointerEvent) => check([event.clientX, event.clientY]);
    const scroll = () => fadeOut();
    document.addEventListener("pointermove", move, { passive: true });
    window.addEventListener("scroll", scroll, { capture: true, passive: true });
    unwatch = () => {
      document.removeEventListener("pointermove", move);
      window.removeEventListener("scroll", scroll, { capture: true });
      window.clearTimeout(grace);
      window.clearTimeout(stall);
    };
    check(exit);
  };

  const hoverCite = (cited: CiteFocus, cite: Element, key: string, pointer?: CitePointer) => {
    if (!canHover()) return;
    if (lit?.focus.key === key) {
      intent.cancel();
      keep(cite);
      return;
    }
    const again = !lit && open?.origin.key === key;
    intent.intend(cite, pointer, again || activeOwner === null, () => {
      if (!lit && open?.origin.key === key) {
        light(open.origin, cite, citedSegments(cite));
        return;
      }
      const focus = { ...cited, key };
      expand(cited, focus, cite);
      light(focus, cite, citedSegments(cite));
    });
  };

  const openCite = (cited: CiteFocus, cite: Element, key: string) => {
    if (canHover()) return;
    intent.cancel();
    light({ ...cited, key }, cite, citedSegments(cite));
    const observer = new MutationObserver(() => {
      if (popoverOpen(cite)) return;
      unwait?.();
      unwait = null;
      if (lit?.target === cite) fadeOut();
    });
    observer.observe(cite, { attributes: true, attributeFilter: ["data-open"] });
    unwait = () => observer.disconnect();
  };

  const hoverRow = (row: CiteFocus, element: Element, pointer: CitePointer) => {
    if (!canHover()) return;
    if (lit && lit.focus.no === row.no && sameBlock(row.block, lit.focus.block)) {
      intent.cancel();
      keep(element);
      return;
    }
    const again = !lit && open?.row === rowKey(row);
    intent.intend(element, pointer, again || activeOwner === null, () => {
      if (open?.row === rowKey(row)) relight(element);
      else light({ ...row, key: null }, element, citesOf(row).flatMap(citedSegments));
    });
  };

  const leaveTarget = (element: Element, pointer?: CitePointer) => {
    intent.leave(element);
    if (lit?.target !== element || lit.pinned) return;
    if (pointer) watchLeave([pointer.clientX, pointer.clientY]);
    else if (!element.matches(":hover")) fadeOut();
  };

  const toggleRow = (row: CiteFocus, element: Element) => {
    intent.cancel();
    if (open?.row === rowKey(row)) {
      collapse();
      return;
    }
    const focus = { ...row, key: null };
    const cites = citesOf(row);
    expand(row, focus, null, true);
    light(focus, element, cites.flatMap(citedSegments), true);
    const first = cites[0];
    if (first && !cites.some(onScreen)) {
      const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      first.scrollIntoView({ block: "center", behavior: still ? "auto" : "smooth" });
    }
  };

  const dispose = () => {
    intent.cancel();
    stopWatching();
    stopFading();
    lit = null;
    open = null;
    if (activeOwner === owner) {
      clearHighlight();
      giveUp(owner);
    }
  };

  return { hoverCite, openCite, hoverRow, leaveTarget, toggleRow, dispose };
}

/** Citation linkage scope wrapping prose and its margin or footer source lists. */
export function CiteScope({
  as: Tag = "section",
  children,
  ...rest
}: { as?: "section" | "div"; children: ReactNode } & ComponentPropsWithoutRef<"section">) {
  const ref = useRef<HTMLElement>(null);
  const [focus, setFocus] = useState<CiteScopeValue["focus"]>(null);
  const [expanded, setExpanded] = useState<CiteScopeValue["expanded"]>(null);
  const [linkage] = useState(() => createLinkage(() => ref.current, setFocus, setExpanded));
  useEffect(() => linkage.dispose, [linkage]);
  const value = useMemo(
    () => ({
      focus,
      expanded,
      hoverCite: linkage.hoverCite,
      openCite: linkage.openCite,
      hoverRow: linkage.hoverRow,
      leaveTarget: linkage.leaveTarget,
      toggleRow: linkage.toggleRow,
    }),
    [focus, expanded, linkage],
  );
  return (
    <CiteScopeContext.Provider value={value}>
      <Tag
        ref={(element: HTMLElement | null) => {
          ref.current = element;
        }}
        {...rest}
      >
        {children}
      </Tag>
    </CiteScopeContext.Provider>
  );
}

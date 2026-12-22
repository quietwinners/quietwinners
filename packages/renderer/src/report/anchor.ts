import type { MouseEvent, PointerEvent } from "react";

import { getActiveRootLenis } from "./ui.js";

/**
 * Sets the room that a jump to an anchor leaves above it. A host's top bar is expected to hide
 * while the page scrolls down and to return on the way up, so only a jump up has to clear it.
 * `<html data-rq-jump>` holds the direction and picks the value of `--rq-anchor` (styles/base.css).
 * It stays after the jump, as a router may jump to the same hash again. Returns false when the page
 * is already there.
 */
export function aimAnchor(target: Element): boolean {
  const root = document.documentElement;
  const offset = () => parseFloat(getComputedStyle(target).scrollMarginTop) || 0;
  const top = target.getBoundingClientRect().top;
  if (Math.abs(top - offset()) < 2) return false;
  root.dataset.rqJump = "down";
  // The top bar stays for the first 50px of the page, so a jump that ends there has to clear it too
  if (top <= offset() || window.scrollY + top - offset() <= 50) root.dataset.rqJump = "up";
  return true;
}

// Room left below a figure that was scrolled into view; the room above it is --rq-anchor
const FIGURE_BOTTOM_GAP = 24;

// ---- Clicks while the page is moving ----
// The wheel, the inertia of a trackpad, or eased scrolling (Lenis) can still move the page when a
// link to an anchor on it is clicked. Two things go wrong then. If the page moves between press and
// release, the browser reports the click on an element around the link; and eased scrolling sets
// its own position on every frame, which undoes the jump. So pressing such a link stops the page
// and blocks the wheel until the page has arrived and the wheel is quiet.

// In ms: how long without a wheel event means that it stopped, how long a press waits for its
// click, and the longest that the wheel is ever blocked
const WHEEL_SETTLE = 150;
const PRESS_HOLD = 800;
const HOLD_MAX = 2500;

let lastWheel = Number.NEGATIVE_INFINITY;
let holding = false;
let holdStart = 0;
let holdTimer = 0;

function swallowWheel(event: Event): void {
  lastWheel = performance.now();
  event.preventDefault();
  event.stopImmediatePropagation();
}

/** Blocks the wheel. Capture on `window` comes before Lenis, which listens there on bubbling. */
function holdWheel(): void {
  window.clearTimeout(holdTimer);
  if (holding) return;
  holding = true;
  holdStart = performance.now();
  window.addEventListener("wheel", swallowWheel, { capture: true, passive: false });
}

/** Lets the wheel through again. Call it on unmount too, or the next page starts out blocked. */
export function releaseWheel(): void {
  window.clearTimeout(holdTimer);
  if (!holding) return;
  holding = false;
  window.removeEventListener("wheel", swallowWheel, { capture: true });
}

/**
 * Lets the wheel through once it is quiet and the page has reached `top`, if there is a place to
 * wait for. HOLD_MAX ends the wait in any case.
 */
function releaseWhenSettled(top: number | null): void {
  const check = () => {
    const now = performance.now();
    const arrived = top === null || Math.abs(window.scrollY - top) < 2;
    if ((arrived && now - lastWheel >= WHEEL_SETTLE) || now - holdStart >= HOLD_MAX) releaseWheel();
    else holdTimer = window.setTimeout(check, 50);
  };
  window.clearTimeout(holdTimer);
  holdTimer = window.setTimeout(check, 50);
}

/** Stops eased scrolling at the current position, if it is under way. */
function haltSmoothScroll(): void {
  const lenis = getActiveRootLenis();
  if (lenis?.isScrolling === "smooth") lenis.scrollTo(window.scrollY, { immediate: true, force: true });
}

/**
 * Keeps the page still for a button that opens or folds content: stops eased scrolling and blocks
 * the wheel until it is quiet. Otherwise the page would drift on while content opens, and eased
 * scrolling would undo the shift that keeps the button in place when content folds (`shiftPage`).
 * Call it on pointer down and on click, because a click from the keyboard has no pointer down.
 */
export function holdPage(): void {
  holdWheel();
  haltSmoothScroll();
  releaseWhenSettled(null);
}

/**
 * Moves the page by `delta` at once, to keep a button in place on screen after the content above it
 * folded. Goes through eased scrolling where there is any, or that would pull the page back.
 */
export function shiftPage(delta: number): void {
  if (Math.abs(delta) < 1) return;
  const bottom = document.documentElement.scrollHeight - window.innerHeight;
  const top = Math.max(0, Math.min(window.scrollY + delta, bottom));
  holdWheel();
  const lenis = getActiveRootLenis();
  if (lenis) lenis.scrollTo(top, { immediate: true, force: true });
  else window.scrollTo(0, top);
  releaseWhenSettled(top);
}

/** Scrolls to `top` with the page's own easing or the browser's. Jumps under reduced motion. */
function glideTo(top: number): void {
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const lenis = getActiveRootLenis();
  if (lenis) lenis.scrollTo(top, { immediate: still, force: true });
  else window.scrollTo({ top, behavior: still ? "auto" : "smooth" });
}

/** Scrolls smoothly by `delta` (down when positive), as far as the page goes. */
export function glideBy(delta: number): void {
  if (Math.abs(delta) < 1) return;
  const limit = Math.max(document.documentElement.scrollHeight - window.innerHeight, 0);
  glideTo(Math.min(Math.max(window.scrollY + delta, 0), limit));
}

/**
 * Jumps to an anchor on this page as a click on a link would, with an entry in the browser history.
 * Does nothing when the anchor is not on the page.
 */
export function jumpToAnchor(id: string): void {
  const target = document.getElementById(id);
  if (!target) return;
  aimAnchor(target);
  const link = document.createElement("a");
  link.href = `#${encodeURIComponent(id)}`;
  link.click();
}

const plainPrimary = (event: MouseEvent | PointerEvent) =>
  event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

/**
 * Address of a link and the anchor in it. Null when the link opens elsewhere or cannot be parsed,
 * as addresses in the text of a report can be malformed.
 */
function linkUrl(link: Element): { url: URL; id: string } | null {
  const href = link.getAttribute("href");
  if (!href || (link.getAttribute("target") ?? "_self") !== "_self") return null;
  try {
    const url = new URL(href, window.location.href);
    return { url, id: decodeURIComponent(url.hash.slice(1)) };
  } catch {
    return null;
  }
}

function samePage(url: URL): boolean {
  const here = window.location;
  return url.origin === here.origin && url.pathname === here.pathname && url.search === here.search;
}

/** The element on this page that a link points at, if there is one. */
function samePageTarget(link: Element): HTMLElement | null {
  const parsed = linkUrl(link);
  return parsed?.id && samePage(parsed.url) ? document.getElementById(parsed.id) : null;
}

// Last press on a link to an anchor on this page, to trace a click that was reported elsewhere
interface Press {
  link: Element;
  x: number;
  y: number;
  at: number;
}
let pressed: Press | null = null;

/**
 * For pointer down on the report, in the capture phase. A press on a link to an anchor on this page
 * stops the page and is remembered. The wheel is let go if no click follows within PRESS_HOLD.
 */
export function notePress(event: PointerEvent): void {
  pressed = null;
  if (!plainPrimary(event) || !(event.target instanceof Element)) return;
  const link = event.target.closest("a[href]");
  if (!link || !samePageTarget(link)) return;
  pressed = { link, x: event.clientX, y: event.clientY, at: event.timeStamp };
  holdWheel();
  haltSmoothScroll();
  holdTimer = window.setTimeout(releaseWheel, PRESS_HOLD);
}

/**
 * The pressed link, when the page moved before the release and the click was reported on an element
 * around it. Only for figures, which are scrolled to from here: other anchors need the browser's
 * own jump, and that takes a click on the link itself.
 */
function recoveredLink(event: MouseEvent, press: Press | null): Element | null {
  if (!press || !(event.target instanceof Element) || !event.target.contains(press.link)) return null;
  const near = Math.abs(event.clientX - press.x) <= 6 && Math.abs(event.clientY - press.y) <= 6;
  const recent = event.timeStamp - press.at <= PRESS_HOLD;
  return near && recent && samePageTarget(press.link)?.classList.contains("rq-fig")
    ? press.link
    : null;
}

/**
 * Scrolls smoothly to a figure on this page, no further than needed: until it is fully in view or,
 * when it is taller than the view, until it fills it. The top edge of the view depends on the
 * direction, as in `aimAnchor`. The wheel stays blocked until the page has arrived.
 */
export function revealFigure(target: Element): void {
  const root = document.documentElement;
  const before = root.dataset.rqJump;
  const clearance = (jump: "up" | "down") => {
    root.dataset.rqJump = jump;
    return parseFloat(getComputedStyle(target).scrollMarginTop) || 0;
  };
  const shown = clearance("up");
  const hidden = clearance("down");
  const { top, bottom, height } = target.getBoundingClientRect();
  const floor = window.innerHeight - FIGURE_BOTTOM_GAP;
  let delta = 0;
  if (bottom > floor && top > hidden) {
    // Below the view: scroll down. Where the top bar stays, the figure must not end up under it.
    delta = height <= floor - hidden ? bottom - floor : top - hidden;
    const barStays = window.scrollY + delta <= 50;
    if (barStays) delta = Math.min(delta, top - shown);
    root.dataset.rqJump = barStays ? "up" : "down";
  } else if (top < shown && bottom < floor) {
    // Above the view: scroll up
    delta = height <= floor - shown ? top - shown : bottom - floor;
    root.dataset.rqJump = "up";
  }
  if (Math.abs(delta) < 2) {
    // Nothing to scroll: put back the direction that measuring has changed, and let the wheel go
    if (before === undefined) delete root.dataset.rqJump;
    else root.dataset.rqJump = before;
    if (holding) releaseWhenSettled(null);
    return;
  }
  const limit = Math.max(document.documentElement.scrollHeight - window.innerHeight, 0);
  const destination = Math.min(Math.max(window.scrollY + delta, 0), limit);
  holdWheel();
  glideTo(destination);
  releaseWhenSettled(destination);
}

/**
 * For clicks on links in the report, in the capture phase, before the browser or a router handles
 * them. A figure on this page is scrolled to smoothly, and its anchor replaces the one in the
 * address bar without a new history entry. For other anchors on this page the direction is set and
 * the browser jumps. A link to another page clears the direction: it is not known yet which way the
 * jump there will go, and without one there is always room for the top bar.
 */
export function aimLinkedAnchor(event: MouseEvent): void {
  const press = pressed;
  pressed = null;
  if (!plainPrimary(event) || !(event.target instanceof Element)) return;
  const link = event.target.closest("a[href]") ?? recoveredLink(event, press);
  const parsed = link && linkUrl(link);
  if (!parsed?.id) return;
  if (!samePage(parsed.url)) {
    delete document.documentElement.dataset.rqJump;
    return;
  }
  const target = document.getElementById(parsed.id);
  if (!target) return;
  if (target.classList.contains("rq-fig")) {
    event.preventDefault();
    revealFigure(target);
    window.history.replaceState(window.history.state, "", parsed.url.hash);
    return;
  }
  aimAnchor(target);
  if (holding) releaseWhenSettled(null);
}

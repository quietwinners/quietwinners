// Links, scroll areas, overlays, and site icons used by the report. A host with its own router or
// eased scrolling registers replacements once, before the first render; otherwise plain elements are
// used and sites are shown without icons.

import { X } from "lucide-react";
import {
  type AnchorHTMLAttributes,
  type ComponentType,
  type HTMLAttributes,
  type ReactNode,
  type Ref,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";

/** Eased scrolling running on the page or inside a scroll area. */
export interface SmoothScroller {
  readonly isScrolling: boolean | string;
  scrollTo(target: number, options?: { immediate?: boolean; force?: boolean }): void;
}

export interface SmoothScrollContainerRef {
  readonly container: HTMLDivElement | null;
  readonly lenis: SmoothScroller | null;
}

export interface SmoothScrollContainerProps
  extends Omit<HTMLAttributes<HTMLDivElement>, "children" | "onScroll"> {
  children: ReactNode;
  ref?: Ref<SmoothScrollContainerRef>;
  direction?: "vertical" | "horizontal";
  /** Class of the element wrapping the content inside the scroll area. */
  contentClassName?: string;
  /** Fades the edge that still has content, through `data-edge-fade`. Horizontal areas only. */
  edgeFade?: boolean;
  lenisOptions?: { gestureOrientation?: "vertical" | "horizontal" | "both" };
}

export interface ReportLinkProps extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> {
  to: string;
  children?: ReactNode;
  /** Loading hint for hosts whose router can fetch a page ahead of the click. */
  prefetch?: "none" | "intent" | "render" | "viewport";
}

export interface ModalShellProps {
  open: boolean;
  onClose: () => void;
  /** Accessible name of the close button. */
  closeLabel: string;
  children: ReactNode;
}

export interface ReportUi {
  Link: ComponentType<ReportLinkProps>;
  SmoothScrollContainer: ComponentType<SmoothScrollContainerProps>;
  BodyPortal: ComponentType<{ children: ReactNode }>;
  ModalShell: ComponentType<ModalShellProps>;
  /** Eased scrolling of the whole page, or null while the browser scrolls it natively. */
  getActiveRootLenis: () => SmoothScroller | null;
  /** Address of a site's icon, or null when the host has none to serve. */
  siteIconUrl: (host: string) => string | null;
}

function PlainLink({ to, prefetch: _prefetch, ...rest }: ReportLinkProps) {
  return <a href={to} {...rest} />;
}

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

// Scroll positions are fractional on scaled displays; differences below this count as the edge.
const EDGE_SLACK = 4;

function PlainScrollContainer({
  children,
  ref,
  className,
  contentClassName,
  direction = "vertical",
  edgeFade = false,
  lenisOptions: _lenisOptions,
  ...rest
}: SmoothScrollContainerProps) {
  const box = useRef<HTMLDivElement>(null);
  useImperativeHandle(
    ref,
    () => ({
      get container() {
        return box.current;
      },
      lenis: null,
    }),
    [],
  );
  const fades = edgeFade && direction === "horizontal";
  useIsomorphicLayoutEffect(() => {
    const el = box.current;
    if (!fades || !el) return;
    const update = () => {
      const max = el.scrollWidth - el.clientWidth;
      const left = max > EDGE_SLACK && el.scrollLeft > EDGE_SLACK;
      const right = max > EDGE_SLACK && el.scrollLeft < max - EDGE_SLACK;
      if (left || right) el.dataset.edgeFade = left && right ? "both" : left ? "left" : "right";
      else delete el.dataset.edgeFade;
    };
    update();
    el.addEventListener("scroll", update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(el);
    if (el.firstElementChild) observer.observe(el.firstElementChild);
    return () => {
      el.removeEventListener("scroll", update);
      observer.disconnect();
      delete el.dataset.edgeFade;
    };
  }, [fades]);
  const base = direction === "vertical" ? "rq-scroll-y" : "rq-scroll-x";
  return (
    <div ref={box} className={className ? `${base} ${className}` : base} {...rest}>
      <div className={contentClassName ? `rq-scroll-in ${contentClassName}` : "rq-scroll-in"}>
        {children}
      </div>
    </div>
  );
}

/** Renders in place on the server and for the first client pass, then moves under `document.body`. */
function PlainBodyPortal({ children }: { children: ReactNode }): ReactNode {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return mounted ? createPortal(children, document.body) : children;
}

function PlainModalShell({ open, onClose, closeLabel, children }: ModalShellProps) {
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  }, [onClose]);
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") close.current();
    };
    const root = document.documentElement;
    const { overflow } = root.style;
    root.style.overflow = "hidden";
    window.addEventListener("keydown", onKeyDown);
    return () => {
      root.style.overflow = overflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);
  if (!open) return null;
  return (
    <div className="rq-modal">
      <div className="rq-modal-veil" onClick={onClose} />
      <div className="rq-modal-panel">
        <button type="button" className="rq-modal-x" onClick={onClose} aria-label={closeLabel}>
          <X aria-hidden="true" />
        </button>
        <div className="rq-modal-body">{children}</div>
      </div>
    </div>
  );
}

let ui: ReportUi = {
  Link: PlainLink,
  SmoothScrollContainer: PlainScrollContainer,
  BodyPortal: PlainBodyPortal,
  ModalShell: PlainModalShell,
  getActiveRootLenis: () => null,
  siteIconUrl: () => null,
};

/** Registers a host's own building blocks. Call it once at startup, on the server and in the browser. */
export function configureReportUi(overrides: Partial<ReportUi>): void {
  ui = { ...ui, ...overrides };
}

export function Link(props: ReportLinkProps) {
  const { Link: Impl } = ui;
  return <Impl {...props} />;
}

export function SmoothScrollContainer(props: SmoothScrollContainerProps) {
  const { SmoothScrollContainer: Impl } = ui;
  return <Impl {...props} />;
}

export function BodyPortal(props: { children: ReactNode }) {
  const { BodyPortal: Impl } = ui;
  return <Impl {...props} />;
}

export function ModalShell(props: ModalShellProps) {
  const { ModalShell: Impl } = ui;
  return <Impl {...props} />;
}

export function getActiveRootLenis(): SmoothScroller | null {
  return ui.getActiveRootLenis();
}

export function siteIconUrl(host: string): string | null {
  return ui.siteIconUrl(host);
}

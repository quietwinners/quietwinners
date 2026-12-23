// The frame around a report: a rail beside the text or, up to 1023px, chapter tabs above it.
// Nothing here reads the report context, so a page of another kind can use it too.

import { ArrowUpRight } from "lucide-react";
import {
  type CSSProperties,
  Fragment,
  type MouseEventHandler,
  type PointerEventHandler,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";

import { hostEm } from "./coverModel.js";
import { LockIcon } from "./Marks.js";
import { SiteMark } from "./SiteMark.js";
import { SmoothScrollContainer, type SmoothScrollContainerRef } from "./ui.js";
import { Link } from "./ui.js";
import { useScrollFade } from "./useScrollFade.js";
import type { ReportLocale } from "./vocab.js";

export interface EditorialSectionItem {
  id: string;
  no: string;
  title: string;
}

export interface EditorialNavItem {
  key: string;
  no: string;
  name: string;
  locked?: boolean;
  sections?: readonly EditorialSectionItem[];
}

/**
 * Id of the section being read: the last one whose heading is in the top 30% of the viewport or
 * above it, or the first one until then. Null unless `enabled`.
 */
export function useActiveSection(
  ids: readonly string[],
  enabled: boolean,
  idPrefix = "sec-",
): string | null {
  const [active, setActive] = useState<string | null>(null);
  const key = ids.join(" ");
  useEffect(() => {
    if (!enabled) return;
    const list = key.split(" ").filter(Boolean);
    let frame = 0;
    const update = () => {
      frame = 0;
      const headings = list
        .map((id) => document.getElementById(`${idPrefix}${id}`))
        .filter((el): el is HTMLElement => el !== null);
      const line = window.innerHeight * 0.3;
      const current = headings.filter((el) => el.getBoundingClientRect().top <= line).at(-1);
      setActive(
        current
          ? current.id.slice(idPrefix.length)
          : (headings[0]?.id.slice(idPrefix.length) ?? null),
      );
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [key, enabled, idPrefix]);
  return enabled ? active : null;
}

/** Icon, name, and link of a site, with a line below: `subNode`, or else `subtitle`. */
export function EditorialIdent({
  domain,
  host,
  subtitle,
  subNode,
  badge,
  externalUrl,
  externalLabel,
  onExternalClick,
  className,
}: {
  domain: string;
  host: string;
  subtitle?: string | null;
  subNode?: ReactNode;
  badge?: ReactNode;
  externalUrl?: string | null;
  externalLabel?: string;
  onExternalClick?: () => void;
  className?: string;
}) {
  return (
    <>
      <div className={className ? `rq-ident ${className}` : "rq-ident"}>
        <SiteMark domain={domain} prefix="rq-ident" size={24} />
        <div>
          <span className="rq-ident-head">
            <span
              className="rq-ident-name"
              title={host}
              style={{ "--host-em": hostEm(host) } as CSSProperties}
            >
              {host}
            </span>
            {externalUrl && (
              <a
                className="rq-site-link"
                href={externalUrl}
                target="_blank"
                rel="nofollow noopener noreferrer"
                onClick={onExternalClick}
                title={externalLabel}
                aria-label={externalLabel}
              >
                <ArrowUpRight aria-hidden="true" />
              </a>
            )}
          </span>
          {subNode ?? (subtitle && <span className="rq-ident-type">{subtitle}</span>)}
        </div>
      </div>
      {badge && <div className="rq-chips">{badge}</div>}
    </>
  );
}

function EditorialSectionFold({
  sections,
  open,
  ariaLabel,
  idPrefix = "sec-",
}: {
  sections: readonly EditorialSectionItem[];
  open: boolean;
  ariaLabel: string;
  idPrefix?: string;
}) {
  const active = useActiveSection(
    sections.map((section) => section.id),
    open,
    idPrefix,
  );
  if (!sections.length) return null;
  return (
    <div className="rq-fold" data-open={open ? "" : undefined}>
      <div>
        <ol className="rq-railnav-sub" aria-label={ariaLabel}>
          {sections.map((section) => (
            <li key={section.id}>
              <a
                className="rq-railnav-sub-item"
                href={`#${idPrefix}${section.id}`}
                data-active={active === section.id || undefined}
              >
                <span className="rq-railnav-sub-no">{section.no}</span>
                <span>{section.title}</span>
              </a>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

/** Chapters in the rail. `outline` unfolds the sections of the current one below it. */
export function EditorialRailNav({
  items,
  activeKey,
  hrefFor,
  outline,
  label,
  outlineLabel,
  lockedLabel,
  idPrefix = "sec-",
}: {
  items: readonly EditorialNavItem[];
  activeKey: string;
  hrefFor: (key: string) => string;
  outline: boolean;
  label: string;
  outlineLabel: string;
  lockedLabel?: string;
  idPrefix?: string;
}) {
  return (
    <nav className="rq-railnav" aria-label={label}>
      {items.map((item) => (
        <Fragment key={item.key}>
          <Link to={hrefFor(item.key)} aria-current={item.key === activeKey ? "page" : undefined}>
            <span className="rq-railnav-no">{item.no}</span>
            <span>{item.name}</span>
            {item.locked ? <LockIcon label={lockedLabel} /> : <span />}
          </Link>
          {outline && item.sections && item.sections.length > 0 && (
            <EditorialSectionFold
              sections={item.sections}
              open={item.key === activeKey}
              ariaLabel={outlineLabel}
              idPrefix={idPrefix}
            />
          )}
        </Fragment>
      ))}
    </nav>
  );
}

/** Line under the chapter tabs that fills as the page is read. */
export function EditorialReadingProgress({ pageKey }: { pageKey: string }) {
  const bar = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const main = bar.current?.closest(".rq-page")?.querySelector<HTMLElement>(".rq-main");
    if (!main) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const element = bar.current;
      if (!element) return;
      const top = main.getBoundingClientRect().top + window.scrollY;
      const span = main.offsetHeight - window.innerHeight;
      const share = span > 0 ? (window.scrollY - top) / span : 1;
      element.style.transform = `scaleX(${Math.min(1, Math.max(0, share))})`;
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule);
    observer?.observe(main);
    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      observer?.disconnect();
      if (frame) cancelAnimationFrame(frame);
    };
  }, [pageKey]);
  return (
    <span className="rq-progress" aria-hidden="true">
      <span ref={bar} />
    </span>
  );
}

/** Chapter tabs, scrolled to the current one. Screens with a rail hide them (responsive.css). */
export function EditorialChapterTabs({
  items,
  activeKey,
  hrefFor,
  label,
  lockedLabel,
}: {
  items: readonly EditorialNavItem[];
  activeKey: string;
  hrefFor: (key: string) => string;
  label: string;
  lockedLabel?: string;
}) {
  const tabsRef = useRef<SmoothScrollContainerRef>(null);
  useEffect(() => {
    const container = tabsRef.current?.container;
    const active = container?.querySelector<HTMLElement>("[aria-current]");
    if (!container || !active) return;
    const offset = () => {
      const box = container.getBoundingClientRect();
      const tab = active.getBoundingClientRect();
      return tab.left + tab.width / 2 - (box.left + box.width / 2);
    };
    const center = () => {
      container.scrollLeft += offset();
    };
    center();
    const row = container.querySelector(".rq-tabs-row");
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(center);
    if (row) observer?.observe(row);
    return () => observer?.disconnect();
  }, [activeKey]);
  const row = (
    <SmoothScrollContainer ref={tabsRef} direction="horizontal" edgeFade>
      <div className="rq-tabs-row">
        {items.map((item) => (
          <Link
            key={item.key}
            to={hrefFor(item.key)}
            aria-current={item.key === activeKey ? "page" : undefined}
          >
            {item.no && <span className="rq-tabs-no">{item.no}</span>}
            {item.name}
            {item.locked && <LockIcon label={lockedLabel} />}
          </Link>
        ))}
      </div>
    </SmoothScrollContainer>
  );
  return (
    <div className="rq-tabs">
      <nav className="rq-tabs-nav" aria-label={label}>
        {row}
      </nav>
      <EditorialReadingProgress pageKey={activeKey} />
    </div>
  );
}

/** Rail and main column. Narrow screens have no rail, only `tabs` at the top. */
export function EditorialFrame({
  locale,
  className,
  dataMainOverride,
  tabs,
  railAriaLabel,
  rail,
  mainTop,
  children,
  onPointerDownCapture,
  onClickCapture,
}: {
  locale: ReportLocale;
  className?: string;
  dataMainOverride?: boolean;
  tabs?: ReactNode;
  railAriaLabel: string;
  rail: ReactNode;
  mainTop?: ReactNode;
  children: ReactNode;
  onPointerDownCapture?: PointerEventHandler<HTMLDivElement>;
  onClickCapture?: MouseEventHandler<HTMLDivElement>;
}) {
  const railRef = useRef<SmoothScrollContainerRef>(null);
  useScrollFade(railRef);

  return (
    <div
      className={className ? `rq-scope rq-page ${className}` : "rq-scope rq-page"}
      lang={locale}
      data-main-override={dataMainOverride ? "true" : undefined}
      onPointerDownCapture={onPointerDownCapture}
      onClickCapture={onClickCapture}
    >
      {tabs}
      <div className="rq-shell">
        <aside className="rq-rail" aria-label={railAriaLabel}>
          <SmoothScrollContainer ref={railRef} className="rq-rail-scroll scrollbar-hide">
            <div className="rq-rail-inner">{rail}</div>
          </SmoothScrollContainer>
        </aside>
        <main className="rq-main">
          <div className="rq-wrap">
            {mainTop}
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}

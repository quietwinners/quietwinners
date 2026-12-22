import { ChevronRight, ChevronUp } from "lucide-react";
import { type RefObject, useCallback, useEffect, useId, useRef, useState } from "react";

import { jumpToAnchor } from "./anchor.js";
import { reportText } from "./lib/copy.js";
import { LockIcon } from "./Marks.js";
import { outlineSections, sectionNavTitles } from "./model.js";
import { navItems, RailIdent, RailNav, useActiveSection } from "./Rail.js";
import { useReport } from "./ReportContext.js";
import { showsOutline } from "./ReportShell.js";
import { SiteMark } from "./SiteMark.js";
import { BodyPortal, ModalShell } from "./ui.js";

// Navigation within a chapter on screens without a rail (up to 1023px): its sections are listed at
// the top, and a floating button shows the one being read and opens the contents of the report.
// Wider screens hide both (mobile.css).

/**
 * The sections of a chapter, listed at its top. A locked chapter lists them too, since its headings
 * are public, but with a lock instead of a link.
 */
export function ChapterSections({ no }: { no: number }) {
  const { report, locale, access } = useReport();
  const t = reportText(locale);
  const headingId = useId();
  const sections = outlineSections(report.parts[no - 1]);
  if (!sections.length) return null;
  const titles = sectionNavTitles(sections, locale);
  const locked = access.state === "locked";
  const Wrap = locked ? "section" : "nav";
  return (
    <Wrap className="rq-seclist" aria-labelledby={headingId}>
      <p className="rq-seclist-h" id={headingId}>
        {t("{count} sections in this chapter", { count: sections.length })}
      </p>
      <ol>
        {sections.map((section, i) => {
          const body = (
            <>
              <span className="rq-seclist-no">
                {no}.{i + 1}
              </span>
              <span className="rq-seclist-t">{titles[i]}</span>
              {locked ? (
                <LockIcon label={t("Locked")} />
              ) : (
                <ChevronRight className="rq-seclist-go" aria-hidden="true" strokeWidth={1.8} />
              )}
            </>
          );
          return (
            <li key={section.id}>
              {locked ? (
                <span className="rq-seclist-row">{body}</span>
              ) : (
                <a className="rq-seclist-row" href={`#sec-${section.id}`}>
                  {body}
                </a>
              )}
            </li>
          );
        })}
      </ol>
    </Wrap>
  );
}

// The floating button shows while the text starts above the first of these shares of the viewport
// height and ends below the second: from past the top of a chapter to shortly before its end
const PILL_START = 0.25;
const PILL_END = 0.85;

/**
 * Floating button with the section being read, at the bottom of the screen; it opens the contents.
 * The site icon says which report this is even in the middle of a chapter. The button is attached
 * to the body, so that it stays put when the page bounces at its end.
 */
export function SectionPill({ no }: { no: number }) {
  const { report, locale, access, flat } = useReport();
  const t = reportText(locale);
  const sections = outlineSections(report.parts[no - 1]);
  const enabled = access.state === "full" && !flat && sections.length > 0;
  const active = useActiveSection(
    sections.map((section) => section.id),
    enabled,
  );
  const [shown, setShown] = useState(false);
  const [open, setOpen] = useState(false);
  const pill = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setOpen(false), []);

  // Picking another chapter in the sheet closes it
  useEffect(() => setOpen(false), [no]);

  useEffect(() => {
    if (!enabled) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const body = document.querySelector<HTMLElement>(".rq-chap-body");
      if (!body) {
        setShown(false);
        return;
      }
      const { top, bottom } = body.getBoundingClientRect();
      const height = window.innerHeight;
      setShown(top <= height * PILL_START && bottom >= height * PILL_END);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [enabled, no]);

  if (!enabled) return null;
  const index = Math.max(
    0,
    sections.findIndex((section) => section.id === active),
  );
  const number = `${no}.${index + 1}`;
  const title = sectionNavTitles(sections, locale)[index] ?? "";
  return (
    <>
      <BodyPortal>
        <button
          ref={pill}
          type="button"
          className="rq-scope rq-pill"
          lang={locale}
          data-shown={shown && !open ? "" : undefined}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-label={t("Contents, now reading {section}", { section: `${number} ${title}` })}
          onClick={() => setOpen(true)}
        >
          <SiteMark domain={report.domain} prefix="rq-pill-site" size={15} />
          <span className="rq-pill-no">{number}</span>
          <span className="rq-pill-t">{title}</span>
          <ChevronUp className="rq-pill-up" aria-hidden="true" strokeWidth={1.8} />
        </button>
      </BodyPortal>
      <ContentsSheet open={open} onClose={close} returnTo={pill} />
    </>
  );
}

/** The contents as a sheet: the site, the chapters, and the sections of the current one. */
function ContentsSheet({
  open,
  onClose,
  returnTo,
}: {
  open: boolean;
  onClose: () => void;
  returnTo: RefObject<HTMLElement | null>;
}) {
  const { locale } = useReport();
  return (
    <BodyPortal>
      <ModalShell open={open} onClose={onClose} closeLabel={reportText(locale)("Close")}>
        <SheetBody onClose={onClose} returnTo={returnTo} />
      </ModalShell>
    </BodyPortal>
  );
}

/**
 * Inside of the sheet. It takes the focus when it opens and hands it back once it is gone. The jump
 * to a picked section waits for that as well: while the sheet is open, the page is locked and would
 * not stay there.
 */
function SheetBody({
  onClose,
  returnTo,
}: {
  onClose: () => void;
  returnTo: RefObject<HTMLElement | null>;
}) {
  const { report, locale, access } = useReport();
  const t = reportText(locale);
  const titleId = useId();
  const dialog = useRef<HTMLDivElement>(null);
  const picked = useRef<string | null>(null);
  const items = navItems(report, locale, access.state === "locked");

  useEffect(() => {
    dialog.current?.focus({ preventScroll: true });
    return () => {
      const id = picked.current;
      const back = returnTo.current;
      window.setTimeout(() => {
        if (id) jumpToAnchor(id);
        const focused = document.activeElement;
        if (back && (!focused || focused === document.body)) back.focus({ preventScroll: true });
      }, 0);
    };
  }, [returnTo]);

  return (
    <div
      ref={dialog}
      className="rq-scope rq-navsheet"
      lang={locale}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      tabIndex={-1}
      onClickCapture={(event) => {
        if (!(event.target instanceof Element)) return;
        const link = event.target.closest<HTMLAnchorElement>('a[href^="#sec-"]');
        if (!link) return;
        event.preventDefault();
        picked.current = decodeURIComponent(link.hash.slice(1));
        onClose();
      }}
    >
      <h2 className="rq-navsheet-h" id={titleId}>
        {t("Contents")}
      </h2>
      <RailIdent />
      <RailNav
        items={items}
        outline={showsOutline(access)}
        label={t("Report chapters")}
      />
    </div>
  );
}

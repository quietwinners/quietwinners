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
import { type HTMLAttributes, type ReactNode, useLayoutEffect, useState } from "react";

import { glideBy } from "./anchor.js";
import { useReport } from "./ReportContext.js";
import { SmoothScrollContainer } from "./ui.js";
import { useMedia } from "./useMedia.js";
import type { ReportLocale } from "./vocab.js";

// Space between a popover and the edges of the viewport. The top also clears a fixed bar of the
// host, up to 64px tall, so that a popover above its button does not end up under it.
const EDGE = 12;
const VIEWPORT_PADDING = { top: 76, right: EDGE, bottom: EDGE, left: EDGE };
// A popover is at least this tall, however little room there is; its content scrolls
const MIN_HEIGHT = 180;
// Phones, where the popover becomes a sheet at the bottom of the screen
const SHEET_MEDIA = "(max-width: 719.98px)";
// Space between the sheet and the button that opened it
const SHEET_GAP = 16;

/**
 * A button that opens a popover, whose content is only rendered while it is open. On phones a
 * popover would often cover the very lines it is about. There it is a sheet at the bottom of the
 * screen, and the page moves up until the button is visible above it.
 *
 * The popover is attached to the body, so it sets `rq-scope` and the language again. `inline` draws
 * the button as inline text, which keeps a source number on the same line as the word before it.
 */
export function FloatingPopoverButton({
  locale,
  className,
  label,
  inline = false,
  children,
  content,
  trigger,
  onOpen,
}: {
  locale: ReportLocale;
  className: string;
  /** Accessible name, required when the button shows only a number or a symbol. */
  label?: string;
  inline?: boolean;
  children: ReactNode;
  content: (close: () => void) => ReactNode;
  /** More attributes and handlers for the button, merged with those of the popover. */
  trigger?: HTMLAttributes<HTMLElement> & { [key: `data-${string}`]: string | number | undefined };
  /** Called with the button when the popover opens. */
  onOpen?: (button: Element) => void;
}) {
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
    // A sheet is placed by its styles, not by where the button is
    middleware: sheet
      ? []
      : [
          offset(8),
          flip({ padding: VIEWPORT_PADDING }),
          shift({ padding: VIEWPORT_PADDING }),
          size({
            padding: VIEWPORT_PADDING,
            apply({ availableHeight, elements }) {
              elements.floating.style.setProperty(
                "--rq-pop-max",
                `${Math.max(MIN_HEIGHT, Math.floor(availableHeight))}px`,
              );
            },
          }),
        ],
    whileElementsMounted: sheet ? undefined : autoUpdate,
  });
  // Moves the page when the sheet covers the button. The sheet is mounted one commit after `open`
  // is set, hence the wait for its element. It grows when the original text arrives, hence the
  // observer.
  const button = elements.domReference;
  const panel = elements.floating;
  useLayoutEffect(() => {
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
  }, [open, sheet, button, panel]);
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
      {open && (
        <FloatingPortal>
          {sheet && <div className="rq-scope rq-pop-scrim" aria-hidden="true" />}
          <FloatingFocusManager context={context} modal={false} initialFocus={-1}>
            <div
              ref={refs.setFloating}
              style={sheet ? undefined : floatingStyles}
              className="rq-scope rq-pop"
              data-sheet={sheet ? "" : undefined}
              lang={locale}
              {...getFloatingProps()}
            >
              <SmoothScrollContainer className="rq-pop-scroll" contentClassName="rq-pop-inner">
                {content(() => setOpen(false))}
              </SmoothScrollContainer>
            </div>
          </FloatingFocusManager>
        </FloatingPortal>
      )}
    </>
  );
}

/**
 * A popover button in the language of the report. On a flat page there is nothing to open: it is a
 * link to `flatHref`, where the same content is written out, or plain text without one.
 */
export function PopoverButton({
  flatHref,
  content,
  ...props
}: Omit<Parameters<typeof FloatingPopoverButton>[0], "locale" | "content"> & {
  content: () => ReactNode;
  flatHref?: string;
}) {
  const { locale, flat } = useReport();
  if (!flat) return <FloatingPopoverButton {...props} locale={locale} content={() => content()} />;
  const { className, label, children } = props;
  return flatHref ? (
    <a className={className} href={flatHref} aria-label={label}>
      {children}
    </a>
  ) : (
    <span className={className}>{children}</span>
  );
}

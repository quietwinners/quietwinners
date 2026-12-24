import { ChevronDown, ChevronUp } from "lucide-react";
import { type CSSProperties, type ReactNode, useId, useState } from "react";
import { flushSync } from "react-dom";

import { holdPage, shiftPage } from "./anchor.js";
import { reportText } from "./lib/copy.js";
import { useChartEnv } from "./ReportContext.js";
import type { TableTightness } from "./tableColumns.js";
import { SmoothScrollContainer } from "./ui.js";

// Rows that show on phones before the rest is folded away
const PHONE_ROWS = 6;

/**
 * Rows to fold away on phones: those after the first few, but at least two, as a button in place of
 * a single row saves nothing. A row that `stays` is never folded.
 */
export function foldedRows<Row>(
  rows: readonly Row[],
  stays: (row: Row) => boolean = () => false,
): ReadonlySet<Row> {
  const rest = rows.slice(PHONE_ROWS).filter((row) => !stays(row));
  return new Set(rest.length > 1 ? rest : []);
}

/**
 * Table in a box of its own that scrolls sideways, so that a wide one widens neither the figure nor
 * the page. Text columns wrap before it comes to that (`w-fit`), and the wheel keeps scrolling the
 * page. The first column stays put while the others scroll. `nowrapFirst` keeps one of short names on
 * one line.
 *
 * `phone` changes its form at phone width, where the same markup is restyled (figures.css). In
 * `cards` each row is a card titled by its first cell. The other cells stand beside their column
 * names, from `data-label` and `namesWidth` px wide, and those marked `data-empty` are left out.
 * Among `numbers` columns stay columns and scroll. `folded` counts the rows marked `data-rest`, which
 * phones only show once a button below is pressed.
 */
export function TableScroll({
  children,
  phone,
  namesWidth,
  folded = 0,
  nowrapFirst,
  dated,
  tight,
}: {
  children: ReactNode;
  phone?: "cards" | "numbers";
  namesWidth?: number;
  folded?: number;
  nowrapFirst?: boolean;
  /** The first cell of every row is a date. */
  dated?: boolean;
  /** How far it is tightened on wide screens, where it would be cut off otherwise (`fitTable`). */
  tight?: TableTightness;
}) {
  const { locale, flat } = useChartEnv();
  const t = reportText(locale);
  const id = useId();
  const [open, setOpen] = useState(false);
  const foldable = folded > 0 && !flat;
  return (
    <>
      <SmoothScrollContainer
        id={id}
        direction="horizontal"
        edgeFade
        className="rq-table-scroll"
        contentClassName="w-fit"
        lenisOptions={{ gestureOrientation: "horizontal" }}
        style={namesWidth ? ({ "--rq-names": `${namesWidth}px` } as CSSProperties) : undefined}
        data-phone={phone}
        data-folded={foldable && !open ? "" : undefined}
      >
        <table
          className="rq-table"
          data-nowrap-first={nowrapFirst || undefined}
          data-dated={dated || undefined}
          data-tight={tight}
        >
          {children}
        </table>
      </SmoothScrollContainer>
      {foldable && (
        <button
          type="button"
          className="rq-table-more"
          aria-expanded={open}
          aria-controls={id}
          onPointerDown={holdPage}
          onClick={({ currentTarget: button }) => {
            // Folding takes rows from above the button, which stays where it is on screen
            const { top } = button.getBoundingClientRect();
            holdPage();
            flushSync(() => setOpen(!open));
            if (open) shiftPage(button.getBoundingClientRect().top - top);
          }}
        >
          {open ? t("Show fewer") : t("Show {count} more rows", { count: folded })}
          {open ? <ChevronUp aria-hidden="true" /> : <ChevronDown aria-hidden="true" />}
        </button>
      )}
    </>
  );
}

import type { ReactNode } from "react";

import { SmoothScrollContainer } from "./ui.js";

/**
 * Table in a box of its own that scrolls sideways, so that a wide one widens neither the figure nor
 * the page. Text columns wrap before it comes to that (`w-fit`), and the wheel keeps scrolling the
 * page.
 *
 * With `cards`, each row is a card at phone width: the same markup restyled, with column names from
 * the `data-label` of the cells. `nowrapFirst` keeps a first column of short names on one line.
 */
export function TableScroll({
  children,
  cards,
  nowrapFirst,
}: {
  children: ReactNode;
  cards?: boolean;
  nowrapFirst?: boolean;
}) {
  return (
    <SmoothScrollContainer
      direction="horizontal"
      edgeFade
      className="rq-table-scroll"
      contentClassName="w-fit"
      lenisOptions={{ gestureOrientation: "horizontal" }}
    >
      <table
        className="rq-table"
        data-cards={cards || undefined}
        data-nowrap-first={nowrapFirst || undefined}
      >
        {children}
      </table>
    </SmoothScrollContainer>
  );
}

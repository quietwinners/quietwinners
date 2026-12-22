import { type PointerEvent as ReactPointerEvent, type ReactNode, useEffect, useState } from "react";

/** A line of the card: a colored dot and a value. */
export interface TipRow {
  color: string;
  value: ReactNode;
}

/**
 * Card next to the point under the pointer, for charts that do not print every value. `at` is its
 * anchor inside the positioned box of the chart, `side` the side of the anchor it opens on.
 */
export function ChartTip({
  head,
  rows,
  at,
  side = "right",
}: {
  head?: ReactNode;
  rows: readonly TipRow[];
  at: { left: string; top: string };
  side?: "right" | "left";
}) {
  return (
    <div className="rq-tip" role="tooltip" data-side={side} style={{ left: at.left, top: at.top }}>
      {head && <div className="rq-tip-head">{head}</div>}
      {rows.map((row, i) => (
        <div key={i} className="rq-tip-row">
          <span className="rq-tip-dot" style={{ background: row.color }} aria-hidden="true" />
          <span className="rq-tip-value">{row.value}</span>
        </div>
      ))}
    </div>
  );
}

/**
 * The item of a chart being pointed at, and from where (`from`: the mark itself or its row in the
 * legend). A touch leaves as soon as the finger lifts, so that does not clear the item; a tap
 * elsewhere does.
 */
export function useActiveItem<From extends string = "mark">() {
  const [active, setActive] = useState<{ index: number; from: From } | null>(null);
  useEffect(() => {
    if (!active) return;
    const clear = (event: PointerEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest("[data-tip-item]"))
        setActive(null);
    };
    document.addEventListener("pointerdown", clear);
    return () => document.removeEventListener("pointerdown", clear);
  }, [active]);
  const bind = (index: number, from: From) => ({
    "data-tip-item": "",
    onPointerEnter: () => setActive({ index, from }),
    onPointerLeave: (event: ReactPointerEvent) => {
      if (event.pointerType === "touch") return;
      setActive((current) => (current?.index === index && current.from === from ? null : current));
    },
  });
  return { active, bind };
}

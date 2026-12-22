// What a build plan takes that no other figure does: how long each step takes, and features left for
// a later version. Every server checks it here, and the report page draws the times of `planTimeOf`.

import type { DraftFigure, DraftProblem } from "./draft.js";

/** How long a step takes, as a draft writes it. */
export interface DraftTime {
  low: number;
  /** Upper end, when the time is a range. */
  high?: number | null;
  unit: "hours" | "days" | "weeks" | "months";
}

/** How long a step takes, as the report draws it. */
export interface PlanTime {
  low: number;
  high: number;
  unit: "hours" | "days" | "months";
}

const DAYS_PER_WEEK = 7;
const UNITS: ReadonlySet<unknown> = new Set<DraftTime["unit"]>(["hours", "days", "weeks", "months"]);

/** Whether a value a row cites is itself how long the step takes, rather than only its source. */
export function statesTime(value: unknown): value is DraftTime {
  const { low, unit } = (value ?? {}) as Partial<DraftTime>;
  return typeof low === "number" && UNITS.has(unit);
}

/** One number stands for both ends. Weeks become days, because a build plan has no bar for weeks. */
export function planTimeOf({ low, high: end, unit }: DraftTime): PlanTime {
  const high = end ?? low;
  return unit === "weeks"
    ? { low: low * DAYS_PER_WEEK, high: high * DAYS_PER_WEEK, unit: "days" }
    : { low, high, unit };
}

/**
 * Mistakes in what only a build plan takes. Anything the figure would leave out is refused, so that
 * whoever writes the draft never believes the report shows it.
 */
export function buildPlanProblems(figures: readonly DraftFigure[]): DraftProblem[] {
  const problems: DraftProblem[] = [];
  figures.forEach((figure, k) => {
    const at = (code: "FIGURE_CONTRACT" | "FIGURE_VALUE", part: string, problem: string) =>
      problems.push({ code, path: `figures[${k}].${part}`, problem });
    const rows = figure.rows ?? [];
    if (figure.kind !== "build_plan") {
      if (figure.not_in_first?.length)
        at("FIGURE_CONTRACT", "not_in_first", "not_in_first is only for build_plan");
      rows.forEach(({ time }, r) => {
        if (time) at("FIGURE_CONTRACT", `rows[${r}].time`, "time is only for build_plan rows");
      });
      return;
    }
    if (figure.columns?.length)
      at(
        "FIGURE_CONTRACT",
        "columns",
        "a build_plan has no columns; put how long a step takes in the row's time, and features left for later in the figure's not_in_first",
      );
    rows.forEach(({ cells, step, time }, r) => {
      const texts = cells.flatMap(({ text }, c) => (text === undefined ? [] : [c]));
      for (const c of texts.slice(1))
        at(
          "FIGURE_CONTRACT",
          `rows[${r}].cells[${c}].text`,
          "a build_plan row shows one text cell; put how long the step takes in the row's time, and features left for later in the figure's not_in_first",
        );
      if (!time) return;
      if (step === "gate")
        return at(
          "FIGURE_CONTRACT",
          `rows[${r}].time`,
          "a gate row waits for a condition and has no time; put the time on a work or wait row",
        );
      const { low } = time;
      const high = time.high ?? low;
      if (low <= 0) at("FIGURE_VALUE", `rows[${r}].time.low`, "a step's time is more than zero");
      else if (high < low)
        at(
          "FIGURE_VALUE",
          `rows[${r}].time.high`,
          `this range ends at ${high}, below where it starts (${low})`,
        );
      if (!cells.some(({ ref }) => ref))
        at(
          "FIGURE_CONTRACT",
          `rows[${r}].cells`,
          "a row with a time needs a cell with the ref the time rests on, usually the finding on build_time.estimate",
        );
    });
  });
  return problems;
}

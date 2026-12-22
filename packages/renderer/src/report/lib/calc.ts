// Arithmetic of calculation figures. Numbers are written the way readers see them, so each one is
// scaled by its unit before it enters the calculation, and the result is scaled back.

import type { CalcOp, CalcResult, CalcTerm, Per, Unit } from "../types.js";

/**
 * What a number counts for by its unit and its rate: 37 percent is 0.37, and a price of $8 per
 * thousand views is $0.008 per view. Units and rates left out count as written.
 */
export const CALC_SCALE: {
  readonly unit: Readonly<Partial<Record<Unit, number>>>;
  readonly per: Readonly<Partial<Record<Per, number>>>;
} = {
  unit: { percent: 0.01, percentage_points: 0.01 },
  per: { thousand: 0.001, million: 0.000001, million_chars: 0.000001, million_tokens: 0.000001 },
};

export function calcScale(unit: Unit, per?: Per): number {
  return (CALC_SCALE.unit[unit] ?? 1) * ((per && CALC_SCALE.per[per]) ?? 1);
}

/** The parts of a calculation row its result depends on. */
export interface CalcInput {
  terms: readonly Pick<CalcTerm, "value" | "unit" | "per">[];
  ops: readonly CalcOp[];
  result: Pick<CalcResult, "unit" | "per">;
}

/**
 * Result of a calculation row in the unit of its result. Operators apply strictly from left to
 * right. Null when it divides by zero or the operators do not match the terms.
 */
export function calcValue({ terms, ops, result }: CalcInput): number | null {
  if (ops.length !== terms.length - 1) return null;
  const values = terms.map((term) => term.value * calcScale(term.unit, term.per));
  let value = values[0] ?? 0;
  for (const [i, op] of ops.entries()) {
    const next = values[i + 1] ?? 0;
    if (op === "/" && next === 0) return null;
    value =
      op === "+"
        ? value + next
        : op === "-"
          ? value - next
          : op === "*"
            ? value * next
            : value / next;
  }
  return value / calcScale(result.unit, result.per);
}

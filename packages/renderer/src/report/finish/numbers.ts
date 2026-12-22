// Figures that draw numbers: number cards, bars, lines, shares, before and after, and calculations.
// A plain number takes its unit from the other values of the figure. A range or an amount of money
// brings its own.

import type { ResolvedValue } from "@quietwinners/core";

import { calcValue } from "../lib/calc.js";
import { fieldsOf } from "../lib/fields.js";
import { isUnit } from "../lib/units.js";
import type {
  BarItem,
  CalcOp,
  CalcTerm,
  ChangeItem,
  FigureStatus,
  KpiItem,
  LinePoint,
  Per,
  Qualifier,
  ShareItem,
  Unit,
} from "../types.js";
import {
  countOk,
  type FigureOf,
  type FinishCode,
  type FinishJob,
  itemsPath,
  pathOf,
  realDate,
  refuse,
  sourcesOf,
  statusOf,
  union,
  weakest,
} from "./job.js";

interface Amount {
  value: number;
  /** Upper end of a range. */
  high?: number;
  /** Missing on a plain number. */
  unit?: Unit;
  per?: Per;
  currency?: string;
  /** Precision the value itself states. */
  qualifier?: Qualifier;
}

interface UnitSpec {
  unit: Unit;
  per?: Per;
  currency?: string;
}

interface NumberItem {
  label: string;
  resolved: ResolvedValue;
  amount: Amount;
  /** Where problems with this item point. */
  path: string;
  /** Date of the point, on a line. */
  x?: string;
}

const QUALIFIERS: ReadonlySet<string> = new Set<Qualifier>([
  "exact",
  "about",
  "at_least",
  "over",
  "under",
  "up_to",
]);
const PER_OF_PERIOD: Readonly<Record<string, Per>> = { month: "month", year: "year", once: "once" };
const CURRENCY_RE = /^[A-Z]{3}$/;
const LINE_DATE_RE = /^[0-9]{4}-(0[1-9]|1[0-2])(-(0[1-9]|[12][0-9]|3[01]))?$/;
const isLineDate = (text: string) => LINE_DATE_RE.test(text) && realDate(text);

/** Without a stated precision, only a verified number is exact. */
const qualifierOf = (amount: Amount, status: FigureStatus): Qualifier =>
  amount.qualifier ?? (status === "verified" ? "exact" : "about");

/** Drops the tail that binary arithmetic leaves (0.1 + 0.2). */
const tidy = (value: number) => Number(value.toPrecision(12));

const sameUnit = (a: UnitSpec, b: UnitSpec) =>
  a.unit === b.unit && a.per === b.per && a.currency === b.currency;

const unitText = ({ unit, per, currency }: UnitSpec) =>
  [unit, per && `per ${per}`, currency].filter(Boolean).join(" ");

const unitFields = ({ unit, per, currency }: UnitSpec) => ({
  unit,
  ...(per ? { per } : {}),
  ...(currency ? { currency } : {}),
});

function describe(value: unknown): string {
  if (value === null || value === undefined) return "empty";
  if (typeof value === "string") return "text";
  if (typeof value === "boolean") return "yes or no";
  return Array.isArray(value) ? "a list" : "not a number";
}

/** A cited value as a number, or why it is none. */
function amountOf(value: unknown): Amount | { code: FinishCode; problem: string } {
  if (typeof value === "number")
    return Number.isFinite(value)
      ? { value }
      : { code: "FIGURE_VALUE", problem: "this value is not a finite number" };
  const fields = fieldsOf(value);
  const low = fields?.low;
  if (!fields || typeof low !== "number" || !Number.isFinite(low))
    return {
      code: "FIGURE_VALUE",
      problem: `this value is ${describe(value)}; this figure draws numbers`,
    };
  const { high, qualifier, currency, period, unit } = fields;
  const amount: Amount = { value: low };
  if (typeof high === "number" && Number.isFinite(high)) {
    if (high < low)
      return {
        code: "FIGURE_VALUE",
        problem: `this range ends at ${high}, below where it starts (${low})`,
      };
    if (high > low) amount.high = high;
  }
  if (typeof qualifier === "string" && QUALIFIERS.has(qualifier))
    amount.qualifier = qualifier as Qualifier;
  if (typeof currency === "string") {
    if (!CURRENCY_RE.test(currency))
      return {
        code: "FIGURE_UNIT",
        problem: `the currency ${currency} is not a three-letter ISO 4217 code`,
      };
    amount.unit = "currency_amount";
    amount.currency = currency;
    if (period !== undefined && period !== null) {
      const per =
        typeof period === "string" && Object.hasOwn(PER_OF_PERIOD, period)
          ? PER_OF_PERIOD[period]
          : undefined;
      if (!per)
        return {
          code: "FIGURE_UNIT",
          problem: `an amount per ${String(period)} can't be drawn; month, year and once can`,
        };
      amount.per = per;
    }
    return amount;
  }
  if (typeof unit === "string") {
    if (!isUnit(unit))
      return {
        code: "FIGURE_UNIT",
        problem: `the unit ${unit} can't be drawn in a number figure; cite a value in a unit the report draws (such as days, months, people or visits_per_month)`,
      };
    amount.unit = unit;
  }
  return amount;
}

/** The unit all items share. Plain numbers go along with it; on their own they are just numbers. */
function sharedUnit(
  job: FinishJob,
  items: readonly Pick<NumberItem, "amount" | "path">[],
): UnitSpec | null {
  let spec: UnitSpec | undefined;
  let ok = true;
  for (const { amount, path } of items) {
    if (amount.unit === undefined) continue;
    const own: UnitSpec = { unit: amount.unit, per: amount.per, currency: amount.currency };
    if (!spec) spec = own;
    else if (!sameUnit(spec, own)) {
      ok = false;
      refuse(
        job,
        "FIGURE_UNIT",
        path,
        `this value is in ${unitText(own)} but an earlier one is in ${unitText(spec)}; every value in this figure needs the same unit`,
      );
    }
  }
  return ok ? (spec ?? { unit: "number" }) : null;
}

/** The first number and the first date among the fields of a list item. */
function listFields(item: unknown): { number?: number; date?: string } {
  const values = Object.values(fieldsOf(item) ?? {});
  return {
    number: values.find((value) => typeof value === "number" && Number.isFinite(value)) as
      | number
      | undefined,
    date: values.find((value) => typeof value === "string" && isLineDate(value)) as
      | string
      | undefined,
  };
}

/**
 * Items of number cards, bars, lines, and shares: one per row, from the row's only cell, and one per
 * item of the lists in the figure's `refs`. A list item is labelled by its first text field and
 * drawn at its first number.
 */
function numberItems(
  job: FinishJob,
  { ranges = false, dated = false }: { ranges?: boolean; dated?: boolean },
): NumberItem[] | null {
  const { figure } = job;
  const items: NumberItem[] = [];
  const before = job.problems.length;
  (figure.rows ?? []).forEach((row, r) => {
    const rowPath = pathOf(job, `rows[${r}]`);
    if (row.cells.length !== 1)
      return refuse(
        job,
        "FIGURE_CONTRACT",
        `${rowPath}.cells`,
        `each ${figure.kind} row takes exactly one cell: the reference to its number`,
      );
    const resolved = figure.resolved.cells[r]?.[0];
    if (!resolved) return;
    const path = `${rowPath}.cells[0].ref`;
    const amount = amountOf(resolved.value);
    if ("code" in amount) return refuse(job, amount.code, path, amount.problem);
    if (!ranges && amount.high !== undefined)
      return refuse(
        job,
        "FIGURE_VALUE",
        path,
        `this value is a range (${amount.value}\u2013${amount.high}); a ${figure.kind} takes one number per row, so cite one end of it`,
      );
    if (dated && !isLineDate(row.label))
      return refuse(
        job,
        "FIGURE_CONTRACT",
        `${rowPath}.label`,
        "a line's row labels are the dates of its points: write YYYY-MM or YYYY-MM-DD",
      );
    items.push({ label: row.label, resolved, amount, path, ...(dated ? { x: row.label } : {}) });
  });
  figure.resolved.refs.forEach((resolved, i) => {
    const path = pathOf(job, `refs[${i}]`);
    if (!Array.isArray(resolved.value))
      return refuse(
        job,
        "FIGURE_CONTRACT",
        path,
        `refs on a ${figure.kind} expand a list into rows; ${resolved.ref} is a single value, so put it in a row's cell`,
      );
    resolved.value.forEach((entry, j) => {
      const { number, date } = listFields(entry);
      const label = resolved.rows?.[j]?.label ?? "";
      const lacks = (what: string) =>
        refuse(job, "FIGURE_VALUE", path, `item ${j + 1} of this list has no ${what}`);
      if (number === undefined) return lacks("number to draw");
      if (dated && date === undefined)
        return lacks("date (YYYY-MM or YYYY-MM-DD) to plot it at");
      if (!dated && !label) return lacks("text to label it");
      items.push({ label, resolved, amount: { value: number }, path, ...(date ? { x: date } : {}) });
    });
  });
  return job.problems.length === before ? items : null;
}

function itemFields({ label, resolved, amount }: NumberItem) {
  const status = statusOf(resolved);
  return {
    label,
    value: amount.value,
    ...(amount.high !== undefined ? { value_high: amount.high } : {}),
    qualifier: qualifierOf(amount, status),
    status,
    source: sourcesOf(resolved),
  };
}

export function kpis(job: FinishJob): FigureOf<"kpis"> | null {
  const items = numberItems(job, { ranges: true });
  if (!items || !countOk(job, items.length, [1, Infinity], "numbers")) return null;
  return {
    ...job.base,
    type: "kpis",
    items: items.map((item): KpiItem => ({
      ...itemFields(item),
      ...unitFields({ ...item.amount, unit: item.amount.unit ?? "number" }),
    })),
  };
}

export function bars(job: FinishJob): FigureOf<"bars"> | null {
  const items = numberItems(job, { ranges: true });
  if (!items || !countOk(job, items.length, [2, Infinity], "bars to compare")) return null;
  const spec = sharedUnit(job, items);
  if (!spec) return null;
  return {
    ...job.base,
    type: "bars",
    ...unitFields(spec),
    order: "given",
    items: items.map((item): BarItem => itemFields(item)),
  };
}

export function line(job: FinishJob): FigureOf<"line"> | null {
  const items = numberItems(job, { dated: true });
  if (!items || !countOk(job, items.length, [3, Infinity], "points")) return null;
  const spec = sharedUnit(job, items);
  if (!spec) return null;
  const points = items
    .map(({ x = "", amount }): LinePoint => ({ x, y: amount.value }))
    .sort((a, b) => (a.x < b.x ? -1 : a.x > b.x ? 1 : 0));
  const wrong = (problem: string) => refuse(job, "FIGURE_CONTRACT", itemsPath(job), problem);
  if (points.some(({ x }) => x.length !== points[0]?.x.length))
    return wrong(
      "a line's dates are all months (YYYY-MM) or all days (YYYY-MM-DD); this one mixes the two",
    );
  const twice = points.find(({ x }, i) => x === points[i - 1]?.x);
  if (twice) return wrong(`a line takes one point per date; ${twice.x} has more than one`);
  return {
    ...job.base,
    type: "line",
    ...unitFields(spec),
    status: weakest(items.map(({ resolved }) => statusOf(resolved))),
    partial_last: false,
    items: points,
    source: union(items.map(({ resolved }) => sourcesOf(resolved))),
  };
}

export function share(job: FinishJob): FigureOf<"share"> | null {
  const items = numberItems(job, {});
  if (!items) return null;
  const others = items.filter(({ amount }) => amount.unit !== undefined && amount.unit !== "percent");
  for (const { amount, path } of others)
    refuse(
      job,
      "FIGURE_UNIT",
      path,
      `a share chart takes percentages or fractions of a whole; this value is in ${unitText(amount as UnitSpec)}`,
    );
  if (others.length || !countOk(job, items.length, [2, 8], "parts")) return null;
  // Plain numbers between 0 and 1 are fractions of the whole
  const fractions = items.every(
    ({ amount }) => amount.unit === undefined && amount.value >= 0 && amount.value <= 1,
  );
  const parts = items.map(({ label, amount, resolved }): ShareItem => ({
    label,
    share: fractions ? tidy(amount.value * 100) : amount.value,
    source: sourcesOf(resolved),
  }));
  const outside = parts.findIndex((part) => part.share < 0 || part.share > 100);
  if (outside >= 0)
    return refuse(
      job,
      "FIGURE_VALUE",
      items[outside]?.path ?? itemsPath(job),
      `a part of a whole is between 0% and 100%; this one is ${parts[outside]?.share}%`,
    );
  const total = parts.reduce((sum, part) => sum + part.share, 0);
  if (total < 97 || total > 103)
    return refuse(
      job,
      "FIGURE_CONTRACT",
      itemsPath(job),
      `the parts add up to ${tidy(total)}%; a share chart needs them to add up to 100% (97 to 103 with rounding)`,
    );
  return {
    ...job.base,
    type: "share",
    status: weakest(items.map(({ resolved }) => statusOf(resolved))),
    items: parts,
  };
}

export function change(job: FinishJob): FigureOf<"change"> | null {
  const { figure } = job;
  const items: ChangeItem[] = [];
  const started = job.problems.length;
  (figure.rows ?? []).forEach((row, r) => {
    const [before, after] = figure.resolved.cells[r] ?? [];
    if (!before || !after) return;
    const [from, to] = [before, after].map(({ value }, c) => {
      const amount = amountOf(value);
      const path = pathOf(job, `rows[${r}].cells[${c}].ref`);
      return "code" in amount
        ? refuse(job, amount.code, path, amount.problem)
        : { amount, path };
    });
    if (!from || !to) return;
    const spec = sharedUnit(job, [from, to]);
    if (!spec) return;
    items.push({
      label: row.label,
      before: from.amount.value,
      ...(from.amount.high !== undefined ? { before_high: from.amount.high } : {}),
      before_qualifier: qualifierOf(from.amount, statusOf(before)),
      after: to.amount.value,
      ...(to.amount.high !== undefined ? { after_high: to.amount.high } : {}),
      after_qualifier: qualifierOf(to.amount, statusOf(after)),
      ...unitFields(spec),
      status: weakest([statusOf(before), statusOf(after)]),
      source: union([sourcesOf(before), sourcesOf(after)]),
    });
  });
  if (job.problems.length > started) return null;
  if (!countOk(job, items.length, [1, Infinity], "rows")) return null;
  const [before_label = "", after_label = ""] = figure.columns ?? [];
  return { ...job.base, type: "change", before_label, after_label, items };
}

export function calc(job: FinishJob): FigureOf<"calc"> | null {
  const { figure } = job;
  const { result } = figure;
  const terms: CalcTerm[] = [];
  const started = job.problems.length;
  (figure.rows ?? []).forEach((row, r) => {
    const [cell] = row.cells;
    const resolved = figure.resolved.cells[r]?.[0];
    if (!cell || !resolved) return;
    // A constant, such as 12 months in a year, is exact and has no source
    if (cell.value !== undefined) {
      terms.push({
        label: row.label,
        value: cell.value,
        unit: "number",
        qualifier: "exact",
        status: "verified",
        source: [],
      });
      return;
    }
    const path = pathOf(job, `rows[${r}].cells[0].ref`);
    const amount = amountOf(resolved.value);
    if ("code" in amount) return refuse(job, amount.code, path, amount.problem);
    if (amount.high !== undefined)
      return refuse(
        job,
        "FIGURE_VALUE",
        path,
        `this value is a range (${amount.value}\u2013${amount.high}); a calc input is one number, so cite one end of it`,
      );
    const status = statusOf(resolved);
    terms.push({
      label: row.label,
      value: amount.value,
      ...unitFields({ ...amount, unit: amount.unit ?? "number" }),
      qualifier: qualifierOf(amount, status),
      status,
      source: sourcesOf(resolved),
    });
  });
  if (job.problems.length > started || !result) return null;
  if (!countOk(job, terms.length, [2, 4], "rows")) return null;
  const unit = result.unit as Unit;
  const currencies = [
    ...new Set(
      terms.flatMap((term) =>
        term.unit === "currency_amount" && term.currency ? [term.currency] : [],
      ),
    ),
  ];
  if (unit === "currency_amount" && currencies.length !== 1)
    return refuse(
      job,
      "FIGURE_UNIT",
      pathOf(job, "result.unit"),
      currencies.length
        ? `the money inputs are in different currencies (${currencies.join(", ")}); a currency_amount result needs one currency`
        : "a currency_amount result takes its currency from a money input, and none of the inputs is money",
    );
  const ops = (figure.ops ?? []) as CalcOp[];
  const value = calcValue({ terms, ops, result: { unit } });
  if (value === null) {
    const zero = ops.findIndex((op, i) => op === "/" && terms[i + 1]?.value === 0);
    return zero >= 0
      ? refuse(
          job,
          "FIGURE_CONTRACT",
          pathOf(job, `rows[${zero + 1}].cells[0]`),
          "this calculation divides by zero here",
        )
      : refuse(
          job,
          "FIGURE_CONTRACT",
          pathOf(job, "ops"),
          "calc needs exactly one operator between each pair of neighbouring rows",
        );
  }
  return {
    ...job.base,
    type: "calc",
    rows: [
      {
        name: figure.title,
        terms,
        ops,
        result: {
          label: result.label,
          value: tidy(value),
          ...unitFields({
            unit,
            ...(unit === "currency_amount" ? { currency: currencies[0] } : {}),
          }),
          qualifier: terms.every((term) => term.qualifier === "exact") ? "exact" : "about",
        },
      },
    ],
  };
}

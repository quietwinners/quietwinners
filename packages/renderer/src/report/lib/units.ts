// Units of the numbers in figures: how the number is written, and the words that follow it. The words
// are messages of the report dictionaries, `unit.<code>.<plural category>` and `per.<code>`.

import type { Per, Unit } from "../types.js";
import { isReportMessage, reportText } from "./copy.js";
import { type FormatLocale, fractionDigits, langOf, pinned } from "./format.js";
import type { Lang } from "./langs.js";

const NBSP = "\u00a0";

/** Every unit a number in a figure can have. */
export const UNITS = [
  "number",
  "people",
  "visits_per_month",
  "percent",
  "percentage_points",
  "multiple",
  "milliseconds",
  "seconds",
  "minutes",
  "hours",
  "days",
  "months",
  "years",
  "age",
  "megabytes",
  "gigabytes",
  "currency_amount",
] as const satisfies readonly Unit[];

export function isUnit(value: unknown): value is Unit {
  return (UNITS as readonly unknown[]).includes(value);
}

/** How a number of this unit is written: a plain number, a percentage, or an amount of money. */
export function unitFormat(unit: Unit): "decimal" | "percent" | "money" {
  if (unit === "percent") return "percent";
  return unit === "currency_amount" ? "money" : "decimal";
}

const pluralRules = new Map<Lang, Intl.PluralRules>();

// Older engines lack selectRange; there the upper bound decides.
type RangeRules = Intl.PluralRules & {
  selectRange?: (start: number, end: number) => Intl.LDMLPluralRule;
};

// Plurals follow the number as printed: 1.004 prints as 1 and takes the singular, 0.996 does not.
const written = (n: number) => Number(Math.abs(n).toFixed(fractionDigits(n)));

/** Plural category of a number, or of the range `from` to `count` ("0.5\u20131 days"). */
function pluralOf(count: number, lang: Lang, from?: number): Intl.LDMLPluralRule {
  const n = written(count);
  const start = from === undefined ? undefined : written(from);
  if (!Number.isFinite(n) || (start !== undefined && !Number.isFinite(start))) return "other";
  return pinned(`pl|${lang}|${start ?? ""}|${n}`, () => {
    let rules = pluralRules.get(lang);
    if (!rules) {
      rules = new Intl.PluralRules(lang);
      pluralRules.set(lang, rules);
    }
    const range = (rules as RangeRules).selectRange;
    return start !== undefined && start <= n && range
      ? range.call(rules, start, n)
      : rules.select(n);
  }) as Intl.LDMLPluralRule;
}

/** The word of a unit, in the plural form of `count`; empty for units that are only a number. */
export function unitWord(unit: Unit, count: number, locale: FormatLocale, from?: number): string {
  const lang = langOf(locale);
  const key = `unit.${unit}.${pluralOf(count, lang, from)}`;
  return reportText(lang)(isReportMessage(key) ? key : `unit.${unit}.other`);
}

/** The rate a number is counted by: "/month", "each", "per 1M characters". */
export function perWord(per: Per, locale: FormatLocale): string {
  return reportText(langOf(locale))(`per.${per}`);
}

const SYMBOL_START = /^[\p{P}\p{S}]/u;
const HAN_END = /\p{Script=Han}$/u;
const HAN_START = /^\p{Script=Han}/u;

/**
 * Joins a number and what follows it. A symbol sticks to the number ("$20/month"), and so does Han
 * after Han; anything else is set apart by a no-break space ("22 people", "$8 each").
 */
export function joinUnit(head: string, tail: string): string {
  if (!head) return tail;
  if (!tail) return head;
  if (SYMBOL_START.test(tail) || (HAN_END.test(head) && HAN_START.test(tail))) return head + tail;
  return `${head}${NBSP}${tail}`;
}

/**
 * Everything after the number: the unit's word and its rate ("people/day"), only the rate for plain
 * numbers ("/day"), or nothing. For a range, `from` is the lower bound and `count` the upper one.
 */
export function unitSuffix(
  unit: Unit,
  per: Per | undefined,
  count: number,
  locale: FormatLocale,
  from?: number,
): string {
  const word = unitWord(unit, count, locale, from);
  return per === undefined ? word : joinUnit(word, perWord(per, locale));
}

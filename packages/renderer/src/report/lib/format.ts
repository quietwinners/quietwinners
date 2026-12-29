// Numbers, dates, lists, and names of regions, written through Intl with CLDR data. Typographic rules
// of a script that CLDR leaves out are applied on top, such as the space between digits and Han.
//
// The server and a browser can carry different CLDR versions. To hydrate without differences, every
// value written while rendering on the server is recorded and handed to the browser in an inline
// script (`formatSeedScript`); the browser reuses the result of the same call instead of its own.

import { AMOUNT_STEPS } from "./amountSteps.js";
import { isLang, type Lang, langOfUiLocale, type UiLocale } from "./langs.js";

/** A language code or an interface locale; both are accepted everywhere. */
export type FormatLocale = Lang | UiLocale;

const NBSP = "\u00a0";

/** Language code of either form. */
export function langOf(locale: FormatLocale): Lang {
  return isLang(locale) ? locale : langOfUiLocale(locale);
}

export const isChinese = (lang: Lang) => lang.split("-")[0] === "zh";

// ---- Values written on the server, reused in the browser ----

/** What one server render wrote: call to text. */
export type FormatLog = Map<string, string>;

const SEED_GLOBAL = "__REPORT_FORMATS__";
let currentLog: (() => FormatLog | undefined) | null = null;
let seed: ReadonlyMap<string, string> | null | undefined;

/**
 * Server only: how to get the log of the current request, for example from an AsyncLocalStorage.
 * Without it, formatting is a plain function and nothing is recorded.
 */
export function recordFormats(current: () => FormatLog | undefined): void {
  currentLog = current;
}

/** Replaces the values reused in the browser, which are otherwise read from the inline script. */
export function installFormatSeed(entries: Readonly<Record<string, string>> | null): void {
  seed = entries ? new Map(Object.entries(entries)) : null;
}

function seeded(): ReadonlyMap<string, string> | null {
  if (seed === undefined) {
    const raw: unknown = (globalThis as Record<string, unknown>)[SEED_GLOBAL];
    installFormatSeed(raw && typeof raw === "object" ? (raw as Record<string, string>) : null);
  }
  return seed ?? null;
}

/** Returns what the server wrote for the same call, or computes the text and records it. */
export function pinned(key: string, compute: () => string): string {
  const hit = seeded()?.get(key);
  if (hit !== undefined) return hit;
  const text = compute();
  currentLog?.()?.set(key, text);
  return text;
}

const callKey = (kind: string, lang: Lang, args: readonly unknown[]) =>
  `${kind}|${lang}|${JSON.stringify(args)}`;

/**
 * Server only: body of an inline script with everything this render wrote, or an empty string. Place
 * it before the entry script. `<` is escaped, so no text in it can close the script tag.
 */
export function formatSeedScript(): string {
  const log = currentLog?.();
  if (!log?.size) return "";
  const json = JSON.stringify(Object.fromEntries(log)).replace(/</g, "\\u003c");
  return `self.${SEED_GLOBAL}=${json}`;
}

// ---- Typographic rules of one script ----

const DIGIT_HAN = /(?<=\d)(?=\p{Script=Han})|(?<=\p{Script=Han})(?=\d)/gu;

/**
 * Final touch on a number or date. Engines differ in the white space they print, so all of it becomes
 * a no-break space and the text never wraps inside; Chinese gets one between digits and Han as well.
 */
export function settle(text: string, lang: Lang): string {
  const spaced = text.replace(/\s/gu, NBSP);
  return isChinese(lang) ? spaced.replace(DIGIT_HAN, NBSP) : spaced;
}

const finite = (value: number) => (Object.is(value, -0) ? 0 : value);

// ---- Numbers ----

const numberFormats = new Map<string, Intl.NumberFormat>();

function numberFormat(lang: Lang, options: Intl.NumberFormatOptions): Intl.NumberFormat {
  const id = `${lang}|${JSON.stringify(options)}`;
  let format = numberFormats.get(id);
  if (!format) {
    // "negative" drops the sign of values that round to zero.
    format = new Intl.NumberFormat(lang, { signDisplay: "negative", ...options });
    numberFormats.set(id, format);
  }
  return format;
}

// Rounding errors of a calculation, such as 0.3 - 0.1 - 0.2, come after this many decimals
const MAX_DECIMALS = 10;

/**
 * How many decimals a number is written with at most: two, and below 1 enough for three significant
 * digits. With two, a price of $0.003 would become $0, and one of $0.0054 would become $0.01.
 */
export function fractionDigits(value: number): number {
  const size = Math.abs(value);
  if (size === 0 || size >= 1) return 2;
  return Math.min(MAX_DECIMALS, 2 - Math.floor(Math.log10(size)));
}

/** A number with grouping: 1,234.57. `minimumFractionDigits` keeps trailing zeros, as in "4.0". */
export function formatDecimal(
  value: number,
  locale: FormatLocale,
  maximumFractionDigits = fractionDigits(value),
  minimumFractionDigits = 0,
): string {
  const lang = langOf(locale);
  if (!Number.isFinite(value)) return String(value);
  const n = finite(value);
  return pinned(callKey("n", lang, [n, maximumFractionDigits, minimumFractionDigits]), () =>
    settle(numberFormat(lang, { minimumFractionDigits, maximumFractionDigits }).format(n), lang),
  );
}

/** A percentage; the value is already in percent, so 55 is written as 55%. */
export function formatPercent(
  value: number,
  locale: FormatLocale,
  maximumFractionDigits = 1,
): string {
  const lang = langOf(locale);
  if (!Number.isFinite(value)) return `${value}%`;
  const n = finite(value);
  return pinned(callKey("p", lang, [n, maximumFractionDigits]), () =>
    settle(
      numberFormat(lang, { style: "unit", unit: "percent", maximumFractionDigits }).format(n),
      lang,
    ),
  );
}

function currencyOptions(code: string): Intl.NumberFormatOptions {
  return { style: "currency", currency: code, currencyDisplay: "narrowSymbol" };
}

/** Codes Intl accepts; anything else is written in front of the number as it is. */
const isCurrencyCode = (code: string) => /^[A-Z]{3}$/.test(code);

/**
 * An amount with the narrow symbol of its currency ("$716.4", "CHF 25"), and more than two decimals
 * only when it is a small one ("$0.003"). With `cents`, amounts that have cents always show both
 * digits ("$716.40"); whole ones still show none.
 */
export function formatMoney(
  value: number,
  currency: string,
  locale: FormatLocale,
  cents = false,
): string {
  const lang = langOf(locale);
  const code = currency.toUpperCase();
  if (!Number.isFinite(value)) return `${code} ${value}`;
  const n = finite(value);
  const fraction = cents && !Number.isInteger(Math.round(n * 100) / 100) ? 2 : 0;
  return pinned(callKey("$", lang, [n, code, fraction]), () => {
    if (!isCurrencyCode(code)) return settle(`${code} ${formatDecimal(n, lang)}`, lang);
    return settle(
      numberFormat(lang, {
        ...currencyOptions(code),
        minimumFractionDigits: fraction,
        maximumFractionDigits: fractionDigits(n),
      }).format(n),
      lang,
    );
  });
}

/**
 * Compact notation: "53.2M", "$1.2M". Numbers below the first unit of the language are written in
 * full. From 100 units on the result is rounded ("840K"), below that it keeps one decimal ("12.3K");
 * `precise` keeps up to two in either case. Intl moves to the next unit when rounding reaches it, so
 * 999,950 is "1M" and not "1000K".
 */
export function formatCompact(
  value: number,
  locale: FormatLocale,
  options: { precise?: boolean; currency?: string } = {},
): string {
  const lang = langOf(locale);
  const precise = options.precise ?? false;
  const code = options.currency?.toUpperCase();
  if (!Number.isFinite(value)) return String(value);
  const n = finite(value);
  return pinned(callKey("c", lang, [n, precise, code ?? null]), () => {
    if (code && !isCurrencyCode(code))
      return settle(`${code} ${formatCompact(n, lang, { precise })}`, lang);
    // Without a minimum, some engines pad amounts of money to the decimals of the currency: "$1.20M".
    const base: Intl.NumberFormatOptions = {
      notation: "compact",
      minimumFractionDigits: 0,
      ...(code ? currencyOptions(code) : {}),
    };
    const parts = numberFormat(lang, {
      ...base,
      maximumFractionDigits: precise ? 2 : 1,
    }).formatToParts(n);
    if (!parts.some((part) => part.type === "compact"))
      return code
        ? formatMoney(n, code, lang)
        : formatDecimal(n, lang, Math.max(3, fractionDigits(n)));
    const digits = parts
      .filter((part) => part.type === "integer")
      .map((part) => part.value)
      .join("");
    const text =
      !precise && digits.length >= 3
        ? numberFormat(lang, { ...base, maximumFractionDigits: 0 }).format(n)
        : parts.map((part) => part.value).join("");
    return settle(text, lang);
  });
}

// ---- Revenue ----

export interface RoundedRevenue {
  value: number;
  /** The number once scaled to `step`: 32.6 for 32,612 in steps of a thousand. */
  number: string;
  /** Unit the number is scaled to, or 1 when the amount is written in full. */
  step: number;
}

// Integer division; the remainder is exact, which Math.floor(n / d) is not for large numbers.
const quotient = (n: number, d: number) => (n - (n % d)) / d;
const grouped = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");

/**
 * Rounds revenue the way headlines do: drop the cents, scale to the largest step that fits, keep one
 * decimal below 100 and none above. `down` never rounds up, for estimates that must not overstate.
 * Works in integers, so every place that prints the same amount shows the same number.
 */
export function roundRevenue(value: number, locale: FormatLocale, down = false): RoundedRevenue {
  const sign = value < 0 ? -1 : 1;
  const whole = Math.trunc(Math.abs(value));
  const minus = sign < 0 && whole > 0 ? "-" : "";
  const scale = down ? quotient : (n: number, d: number) => quotient(n + quotient(d, 2), d);
  const steps = AMOUNT_STEPS[langOf(locale)];
  for (const [index, fit] of steps.entries()) {
    if (whole < fit) continue;
    let step = fit;
    let tenths = scale(whole * 10, step);
    if (tenths >= 1000) tenths = scale(whole, step) * 10;
    const larger = steps[index - 1];
    // Rounding reached the next step: 999,999 is "1M", not "1000K".
    if (larger && tenths * (step / 10) >= larger) {
      step = larger;
      tenths = 10;
    }
    const decimal = tenths % 10;
    const integer = quotient(tenths, 10);
    return {
      value: sign * tenths * (step / 10),
      number: `${minus}${decimal ? `${integer}.${decimal}` : integer}`,
      step,
    };
  }
  return { value: minus ? -whole : whole, number: `${minus}${grouped(whole)}`, step: 1 };
}

/**
 * Revenue as readers see it, rounded by `roundRevenue`: "$32.6K", "$1.5M", or in full below the first
 * step ("$4,824"). Without a currency only the number is written.
 */
export function formatRevenue(
  value: number,
  locale: FormatLocale,
  options: { currency?: string; down?: boolean } = {},
): string {
  const { currency, down = false } = options;
  if (!Number.isFinite(value))
    return currency ? formatMoney(value, currency, locale) : formatDecimal(value, locale);
  const rounded = roundRevenue(value, locale, down);
  if (rounded.step > 1) return formatCompact(rounded.value, locale, { currency });
  return currency
    ? formatMoney(rounded.value, currency, locale)
    : formatDecimal(rounded.value, locale, 0);
}

// ---- Dates ----

const DATE_RE = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?/;
const dateFormats = new Map<string, Intl.DateTimeFormat>();

function dateText(
  lang: Lang,
  options: Intl.DateTimeFormatOptions,
  year: number,
  month: number,
  day: number,
) {
  const id = `${lang}|${JSON.stringify(options)}`;
  let format = dateFormats.get(id);
  if (!format) {
    // Report dates carry no time zone. UTC keeps the day the same on the server and in the browser.
    format = new Intl.DateTimeFormat(lang, { timeZone: "UTC", ...options });
    dateFormats.set(id, format);
  }
  const date = new Date(Date.UTC(2000, month - 1, day));
  date.setUTCFullYear(year);
  return settle(format.format(date), lang);
}

/** Year, month, and day of a report date; parts that are not given are 0. */
function dateParts(value: string): { year: number; month: number; day: number } | null {
  const match = DATE_RE.exec(value);
  if (!match) return null;
  const [, year, month, day] = match;
  return { year: Number(year), month: month ? Number(month) : 0, day: day ? Number(day) : 0 };
}

/**
 * A `YYYY`, `YYYY-MM`, or `YYYY-MM-DD` date, written as precisely as it is given: "2025", "Sep 2025",
 * "Sep 4, 2025". A time after the date is ignored; anything else is returned unchanged.
 */
export function formatDate(
  value: string | null | undefined,
  locale: FormatLocale,
  { month: width = "short" }: { month?: "long" | "short" } = {},
): string {
  if (!value) return "";
  const parts = dateParts(value);
  if (!parts) return value;
  const lang = langOf(locale);
  const { year, month, day } = parts;
  return pinned(callKey(width === "long" ? "dl" : "d", lang, [value.slice(0, 10)]), () => {
    if (month < 1 || month > 12) return dateText(lang, { year: "numeric" }, year, 1, 1);
    if (!day) return dateText(lang, { year: "numeric", month: width }, year, month, 1);
    return dateText(lang, { year: "numeric", month: width, day: "numeric" }, year, month, day);
  });
}

/** The same date without its year ("May 12", "May"); empty when only a year is given. */
export function formatMonthDay(value: string, locale: FormatLocale): string {
  const parts = dateParts(value);
  if (!parts) return value;
  const { year, month, day } = parts;
  if (month < 1 || month > 12) return "";
  const lang = langOf(locale);
  return pinned(callKey("md", lang, [month, day]), () =>
    day
      ? dateText(lang, { month: "short", day: "numeric" }, year, month, day)
      : dateText(lang, { month: "short" }, year, month, 1),
  );
}

// ---- Lists ----

const LATIN_DIGIT_END = /[\p{Script=Latin}\d]$/u;
const LATIN_DIGIT_START = /^[\p{Script=Latin}\d]/u;

const LIST_OPTIONS: Record<ListKind, Intl.ListFormatOptions> = {
  and: { type: "conjunction" },
  or: { type: "disjunction" },
  plain: { type: "conjunction", style: "narrow" },
};

/** What stands between two items that are not the last. Even a narrow list ends in "and" in some languages. */
function plainSeparator(lang: Lang): string {
  return new Intl.ListFormat(lang, LIST_OPTIONS.plain).formatToParts(["1", "2", "3"])[1]?.value ?? ", ";
}

/** `plain` separates the items and has no "and" or "or". */
export type ListKind = "and" | "or" | "plain";

/**
 * Several items in one phrase: "a, b, and c". In Chinese, the word for "and" or "or" gets a space next
 * to Latin letters and digits, as in running text.
 */
export function formatList(
  items: readonly string[],
  locale: FormatLocale,
  kind: ListKind = "and",
): string {
  if (items.length <= 1) return items[0] ?? "";
  const lang = langOf(locale);
  return pinned(callKey(`l${kind}`, lang, [items]), () => {
    if (kind === "plain") return items.join(plainSeparator(lang));
    const parts = new Intl.ListFormat(lang, LIST_OPTIONS[kind]).formatToParts([...items]);
    if (!isChinese(lang)) return parts.map((part) => part.value).join("");
    return parts
      .map((part, index) => {
        if (part.type !== "literal" || !/\p{Script=Han}/u.test(part.value)) return part.value;
        const before = LATIN_DIGIT_END.test(parts[index - 1]?.value ?? "") ? " " : "";
        const after = LATIN_DIGIT_START.test(parts[index + 1]?.value ?? "") ? " " : "";
        return `${before}${part.value}${after}`;
      })
      .join("");
  });
}

/** Capitalizes the first letter by the rules of the language, for words that start a line. */
export function capitalizeFirst(text: string, locale: FormatLocale): string {
  return text.charAt(0).toLocaleUpperCase(langOf(locale)) + text.slice(1);
}

const scripts = new Map<Lang, string>();

/** Script of a language (ISO 15924), for layout rules that depend on the script, not the language. */
export function writingScript(locale: FormatLocale): string {
  const lang = langOf(locale);
  let script = scripts.get(lang);
  if (!script) {
    script = new Intl.Locale(lang).maximize().script ?? "Latn";
    scripts.set(lang, script);
  }
  return script;
}

// ---- Names of regions, languages, and currencies ----

/** Name of a country or region from its two-letter code; `short` gives "US" where CLDR has one. */
export function regionName(
  code: string,
  locale: FormatLocale,
  style: "long" | "short" = "long",
): string {
  const lang = langOf(locale);
  return pinned(callKey("r", lang, [code, style]), () => {
    try {
      return new Intl.DisplayNames([lang], { type: "region", style }).of(code) ?? code;
    } catch {
      return code;
    }
  });
}

/**
 * Name of a language from its code. A region in the code only tells the script: `zh-TW` becomes
 * "Traditional Chinese" because that region writes the language in another script than its usual one.
 */
export function languageName(code: string, locale: FormatLocale): string {
  const lang = langOf(locale);
  return pinned(callKey("ln", lang, [code]), () => {
    try {
      const tag = new Intl.Locale(code);
      const script = tag.maximize().script;
      const usual = new Intl.Locale(tag.language).maximize().script;
      const named = script && script !== usual ? `${tag.language}-${script}` : tag.language;
      return new Intl.DisplayNames([lang], { type: "language" }).of(named) ?? code;
    } catch {
      return code;
    }
  });
}

/** Name of a currency ("US Dollar"), or its code when unknown. */
export function currencyName(code: string, locale: FormatLocale): string {
  const lang = langOf(locale);
  const upper = code.toUpperCase();
  return pinned(callKey("cn", lang, [upper]), () => {
    try {
      return new Intl.DisplayNames([lang], { type: "currency" }).of(upper) ?? upper;
    } catch {
      return upper;
    }
  });
}

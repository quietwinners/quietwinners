// Table cells that hold a quantity, such as "$15,300", "30 posts", or "at least 20 (still running)",
// taken apart into the number, what it counts, and a note. Cells are plain text, so only the way they
// are written can tell. Whatever could be read in two ways is not taken for a quantity.

import { reportText } from "./copy.js";
import { type FormatLocale, langOf } from "./format.js";

/** A cell with one number in it. */
export interface Quantity {
  value: number;
  /** The number as the cell writes it, with its signs and scale: "$15,300", "~1.2M", "about 40". */
  shown: string;
  /** What is counted, in the words behind the number; empty for a bare number or an amount of money. */
  unit: string;
  /** Words in front of the number: "Teams 300". */
  lead: string;
  /** What the cell adds in brackets at its end. */
  note: string;
}

/** A column of quantities of one kind. */
export interface QuantityColumn {
  /** The words that all its cells have behind the number, and in front of it. */
  unit: string;
  lead: string;
  /** By row; null where a cell has words instead of a number, such as "not published". */
  cells: (Quantity | null)[];
}

/** The text of a cell without the brackets at its end, and what they say. */
export function splitNote(text: string): { text: string; note: string } {
  const match = /^(.*?\S)\s*[(\uff08]([^()\uff08\uff09]+)[)\uff09]$/su.exec(text.trim());
  return match ? { text: match[1] ?? "", note: (match[2] ?? "").trim() } : { text: text.trim(), note: "" };
}

/** Several texts without a note that all of them end with, and that note. */
export function sharedNote(texts: readonly string[]): { texts: string[]; note: string } {
  const parts = texts.map(splitNote);
  const note = parts[0]?.note ?? "";
  return note && parts.length > 1 && parts.every((part) => part.note === note)
    ? { texts: parts.map(({ text }) => text), note }
    : { texts: [...texts], note: "" };
}

// ---- One cell ----

const DIGITS_RE = /\d+(?:[.,\u00a0\u202f]\d+)*/g;

// Scales written right after a number. Letters count only on their own: "5 MB" is a size.
const SCALES: readonly [RegExp, number][] = [
  [/^[kK](?!\p{L})/u, 1e3],
  [/^M(?!\p{L})/u, 1e6],
  [/^B(?!\p{L})/u, 1e9],
  [/^\s?[\u4e07\u842c\ub9cc]/u, 1e4],
  [/^\s?[\u4ebf\u5104\uc5b5]/u, 1e8],
];

const decimalMarks = new Map<string, "." | ",">();

function decimalMark(locale: FormatLocale): "." | "," {
  const lang = langOf(locale);
  let mark = decimalMarks.get(lang);
  if (!mark) {
    const parts = new Intl.NumberFormat(lang).formatToParts(0.5);
    mark = parts.some(({ type, value }) => type === "decimal" && value === ",") ? "," : ".";
    decimalMarks.set(lang, mark);
  }
  return mark;
}

/**
 * The value of digits with marks in between. Three digits after every mark make it a separator of
 * thousands. A single point can also be a decimal one, so there the language decides.
 */
function numberOf(digits: string, locale: FormatLocale): number | null {
  const marks = [...digits.matchAll(/\D/g)].map(([mark]) => mark);
  const last = marks.at(-1);
  if (!last) return Number(digits);
  const grouped = /^[1-9]\d{0,2}(?:\D\d{3})+$/;
  const plain = (text: string) => Number(text.replace(/\D/g, ""));
  if (marks.every((mark) => mark === last)) {
    if (grouped.test(digits) && (last !== "." || marks.length > 1 || decimalMark(locale) === ","))
      return plain(digits);
    return marks.length === 1 && (last === "." || last === ",")
      ? Number(digits.replace(last, "."))
      : null;
  }
  const [whole = "", ...rest] = digits.split(last);
  const [decimals] = rest;
  return rest.length === 1 && grouped.test(whole) && (last === "." || last === ",")
    ? Number(`${whole.replace(/\D/g, "")}.${decimals}`)
    : null;
}

/**
 * The words the page itself puts before a number that is not exact, longest first. Only those of the
 * language of the report: a browser has the messages of no other.
 */
function qualifierWords(locale: FormatLocale): string[] {
  const t = reportText(locale);
  return (["about", "at_least", "over", "under", "up_to"] as const)
    .map((key) => t(`qualifier.${key}`).toLowerCase())
    .filter((word) => /\p{L}/u.test(word))
    .sort((a, b) => b.length - a.length);
}

// Signs and currencies before a number, and what may stick to its end
const SIGNS_BEFORE_RE = /(?:[~\u2248\u223c<>\u2264\u2265\u00b1+\-\u2212]\s*)?(?:[A-Z]{0,3}\p{Sc}\s?)?$/u;
const SIGNS_AFTER_RE = /^(?:\+|\s?[%\u2030\p{Sc}]|\u00b0|[x\u00d7](?!\p{L}))+/u;
// "/mo" belongs to the amount before it: on its own it would be no unit
const RATE_RE = /^\s?\/\s?\S+$/u;
// Places in a list and parts of a date are numbers, but not amounts of anything
const ORDINAL_RE = /^(?:\u7b2c|\uc81c|no\.?|n\.?[\u00ba\u00b0]|\u2116)$/iu;
const DATE_UNIT_RE = /^[\u5e74\u6708\u65e5\u53f7\u865f\ub144\uc6d4\uc77c]$/u;

/** Reads a cell as a quantity, or returns null when it is none. */
export function readQuantity(cell: string, locale: FormatLocale): Quantity | null {
  const { text: whole, note } = splitNote(cell);
  const text = whole.replace(/[.\u3002]$/u, "");
  const [found, ...more] = [...text.matchAll(DIGITS_RE)];
  if (!found || more.length) return null;
  const value = numberOf(found[0], locale);
  if (value === null || !Number.isFinite(value)) return null;

  const lead = text.slice(0, found.index);
  // A letter or a number sign right at the digits makes a name of them: "v2", "#12"
  if (/[\p{Script=Latin}#]$/u.test(lead)) return null;
  const signs = SIGNS_BEFORE_RE.exec(lead)?.[0] ?? "";
  const words = lead.slice(0, lead.length - signs.length);
  const qualifier = qualifierWords(locale).find((word) =>
    words.trimEnd().toLowerCase().endsWith(word),
  );
  const start = qualifier ? words.trimEnd().length - qualifier.length : words.length;
  const before = words.slice(0, start).trim();
  if (ORDINAL_RE.test(before)) return null;

  let after = text.slice(found.index + found[0].length);
  let shown = found[0];
  let scaled = value;
  const take = (length: number) => {
    shown += after.slice(0, length);
    after = after.slice(length);
  };
  for (const [scale, factor] of SCALES) {
    const match = scale.exec(after);
    if (!match) continue;
    take(match[0].length);
    scaled *= factor;
    break;
  }
  take(SIGNS_AFTER_RE.exec(after)?.[0].length ?? 0);
  if (RATE_RE.test(after)) take(after.length);
  after = after.trim();
  if (!before && DATE_UNIT_RE.test(after)) return null;

  return {
    value: /[-\u2212]/u.test(signs) ? -scaled : scaled,
    shown: `${words.slice(start)}${signs}${shown}`.trimStart(),
    unit: after,
    lead: before,
    note,
  };
}

// ---- A column ----

/** Everything of a printed number that has to be the same down a column: "$", "%", "/mo". */
const frameOf = ({ shown }: Quantity) =>
  (/[A-Z]{0,3}\p{Sc}/u.exec(shown)?.[0] ?? "") +
  (/[%\u2030\u00b0x\u00d7]|\/.+$/u.exec(shown.replace(/^.*?\d/su, ""))?.[0] ?? "");

/** Whether two cells count the same thing. The singular may be up to two letters shorter: "1 post". */
function sameUnit(a: string, b: string): boolean {
  const [short, long] = [a.toLowerCase(), b.toLowerCase()].sort((x, y) => x.length - y.length) as [
    string,
    string,
  ];
  if (short === long) return true;
  return (
    long.length - short.length <= 2 && long.startsWith(short) && /\p{Script=Latin}$/u.test(short)
  );
}

// Fewer numbers than this show no course of anything
const NUMBERS_MIN = 3;
// Names with a number in them seldom count up to this
const NAMES_MAX = 100;

/**
 * Reads the cells of a column as quantities of one kind. Null unless at least three of them are, and
 * they differ. A cell with a number that does not fit in with the others rules the column out; one
 * without any digit is a gap.
 */
export function quantityColumn(
  cells: readonly string[],
  locale: FormatLocale,
): QuantityColumn | null {
  const read = cells.map((cell) => (/\d/.test(splitNote(cell).text) ? readQuantity(cell, locale) : null));
  if (cells.some((cell, i) => !read[i] && /\d/.test(splitNote(cell).text))) return null;
  const numbers = read.filter((item) => item !== null);
  const [first] = numbers;
  if (!first || numbers.length < NUMBERS_MIN) return null;
  const alike = numbers.every(
    (item) =>
      item.lead === first.lead && sameUnit(item.unit, first.unit) && frameOf(item) === frameOf(first),
  );
  if (!alike || new Set(numbers.map(({ value }) => value)).size < 2) return null;
  // "Phase 2" and "Batch 14" are names that count up
  if (first.lead && numbers.every(({ value }) => Number.isInteger(value) && value < NAMES_MAX))
    return null;
  // Years, and versions, which count 1.9, 1.10 where a number would end in no zero
  const bare = numbers.every(({ shown, unit }) => /^\d+(?:\.\d+)?$/.test(shown) && !unit);
  if (bare) {
    if (numbers.every(({ shown }) => /^(?:19|20)\d{2}$/.test(shown))) return null;
    const decimals = numbers.map(({ shown }) => shown.split(".")[1] ?? "");
    if (decimals.some((part) => part.endsWith("0")) && new Set(decimals.map((d) => d.length)).size > 1)
      return null;
  }
  const unit = numbers.map((item) => item.unit).reduce((a, b) => (b.length > a.length ? b : a), "");
  return { unit, lead: first.lead, cells: read };
}

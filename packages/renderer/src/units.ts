// Unit codes, per-unit divisors, revenue rounding bands, and text budgets.

import type { PerCode, UnitCode } from "./types.js";

export type UnitFormatKind = "currency" | "percent" | "count" | "duration" | "rating" | "ratio" | "rank" | "bytes";

export interface UnitSpec {
  code: UnitCode;
  kind: UnitFormatKind;
  currency?: string;
  singular: string;
  plural: string;
  short: string;
  allowPer: boolean;
}

export const UNIT_CODES: Readonly<Record<UnitCode, UnitSpec>> = {
  usd: { code: "usd", kind: "currency", currency: "USD", singular: "USD", plural: "USD", short: "$", allowPer: true },
  eur: { code: "eur", kind: "currency", currency: "EUR", singular: "EUR", plural: "EUR", short: "\u20AC", allowPer: true },
  gbp: { code: "gbp", kind: "currency", currency: "GBP", singular: "GBP", plural: "GBP", short: "\u00A3", allowPer: true },
  cny: { code: "cny", kind: "currency", currency: "CNY", singular: "CNY", plural: "CNY", short: "\u00A5", allowPer: true },
  jpy: { code: "jpy", kind: "currency", currency: "JPY", singular: "JPY", plural: "JPY", short: "\u00A5", allowPer: true },
  cad: { code: "cad", kind: "currency", currency: "CAD", singular: "CAD", plural: "CAD", short: "CA$", allowPer: true },
  aud: { code: "aud", kind: "currency", currency: "AUD", singular: "AUD", plural: "AUD", short: "A$", allowPer: true },
  krw: { code: "krw", kind: "currency", currency: "KRW", singular: "KRW", plural: "KRW", short: "\u20A9", allowPer: true },
  inr: { code: "inr", kind: "currency", currency: "INR", singular: "INR", plural: "INR", short: "\u20B9", allowPer: true },
  brl: { code: "brl", kind: "currency", currency: "BRL", singular: "BRL", plural: "BRL", short: "R$", allowPer: true },
  pct: { code: "pct", kind: "percent", singular: "%", plural: "%", short: "%", allowPer: false },
  count: { code: "count", kind: "count", singular: "", plural: "", short: "", allowPer: true },
  visits: { code: "visits", kind: "count", singular: "visit", plural: "visits", short: "visits", allowPer: true },
  users: { code: "users", kind: "count", singular: "user", plural: "users", short: "users", allowPer: true },
  downloads: { code: "downloads", kind: "count", singular: "download", plural: "downloads", short: "downloads", allowPer: true },
  reviews: { code: "reviews", kind: "count", singular: "review", plural: "reviews", short: "reviews", allowPer: true },
  keywords: { code: "keywords", kind: "count", singular: "keyword", plural: "keywords", short: "keywords", allowPer: true },
  backlinks: { code: "backlinks", kind: "count", singular: "backlink", plural: "backlinks", short: "backlinks", allowPer: true },
  pages: { code: "pages", kind: "count", singular: "page", plural: "pages", short: "pages", allowPer: true },
  days: { code: "days", kind: "duration", singular: "day", plural: "days", short: "d", allowPer: true },
  weeks: { code: "weeks", kind: "duration", singular: "week", plural: "weeks", short: "wk", allowPer: true },
  months: { code: "months", kind: "duration", singular: "month", plural: "months", short: "mo", allowPer: true },
  years: { code: "years", kind: "duration", singular: "year", plural: "years", short: "yr", allowPer: true },
  hours: { code: "hours", kind: "duration", singular: "hour", plural: "hours", short: "h", allowPer: true },
  minutes: { code: "minutes", kind: "duration", singular: "minute", plural: "minutes", short: "m", allowPer: true },
  seconds: { code: "seconds", kind: "duration", singular: "second", plural: "seconds", short: "s", allowPer: true },
  ms: { code: "ms", kind: "duration", singular: "ms", plural: "ms", short: "ms", allowPer: false },
  stars: { code: "stars", kind: "rating", singular: "star", plural: "stars", short: "\u2605", allowPer: false },
  ratio: { code: "ratio", kind: "ratio", singular: "x", plural: "x", short: "x", allowPer: false },
  rank: { code: "rank", kind: "rank", singular: "#", plural: "#", short: "#", allowPer: false },
  score: { code: "score", kind: "rating", singular: "pt", plural: "pts", short: "pts", allowPer: false },
  mb: { code: "mb", kind: "bytes", singular: "MB", plural: "MB", short: "MB", allowPer: false },
  gb: { code: "gb", kind: "bytes", singular: "GB", plural: "GB", short: "GB", allowPer: false },
};

export const PER_LABELS: Readonly<Record<PerCode, { long: string; short: string }>> = {
  month: { long: "month", short: "mo" },
  year: { long: "year", short: "yr" },
  week: { long: "week", short: "wk" },
  day: { long: "day", short: "day" },
  user: { long: "user", short: "user" },
  seat: { long: "seat", short: "seat" },
  page: { long: "page", short: "page" },
  visit: { long: "visit", short: "visit" },
  click: { long: "click", short: "click" },
  request: { long: "request", short: "req" },
  order: { long: "order", short: "order" },
  item: { long: "item", short: "item" },
  site: { long: "site", short: "site" },
  team: { long: "team", short: "team" },
  "1k": { long: "1k", short: "1k" },
  "10k": { long: "10k", short: "10k" },
};

export const REVENUE_SCALE_STEPS = [
  { threshold: 1_000_000_000_000, divisor: 1_000_000_000_000, suffix: "T" },
  { threshold: 1_000_000_000, divisor: 1_000_000_000, suffix: "B" },
  { threshold: 1_000_000, divisor: 1_000_000, suffix: "M" },
  { threshold: 1_000, divisor: 1_000, suffix: "K" },
] as const;

export const TEXT_BUDGETS = {
  headlineMaxWords: 24,
  takeawayMaxWords: 45,
  captionMaxWords: 36,
  sectionMaxWords: 450,
} as const;

export function isUnitCode(value: unknown): value is UnitCode {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(UNIT_CODES, value);
}

export function isPerCode(value: unknown): value is PerCode {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(PER_LABELS, value);
}

export function unitFormat(code: string | null | undefined): UnitFormatKind {
  if (!code || !isUnitCode(code)) return "count";
  return UNIT_CODES[code].kind;
}

export function unitCurrency(code: string | null | undefined): string | null {
  if (!code || !isUnitCode(code)) return null;
  return UNIT_CODES[code].currency ?? null;
}

export function perAllowed(code: string | null | undefined): boolean {
  if (!code || !isUnitCode(code)) return true;
  return UNIT_CODES[code].allowPer;
}

export function calcScale(unit: string | null | undefined): number {
  if (unit === "pct") return 0.01;
  return 1;
}

export function unitWord(code: string | null | undefined, amount?: number | null): string {
  if (!code) return "";
  if (!isUnitCode(code)) return code;
  const spec = UNIT_CODES[code];
  if (spec.kind === "currency") return spec.short;
  if (spec.kind === "percent") return "%";
  if (spec.kind === "rank") return "#";
  if (spec.singular === "") return "";
  return amount === 1 ? spec.singular : spec.plural;
}

export function perWord(per: string | null | undefined, compact = true): string {
  if (!per) return "";
  if (isPerCode(per)) {
    return compact ? PER_LABELS[per].short : PER_LABELS[per].long;
  }
  return per;
}

export function joinUnit(formatted: string, unit?: string | null, per?: string | null, amount?: number | null): string {
  let out = formatted;
  if (unit && isUnitCode(unit)) {
    const spec = UNIT_CODES[unit];
    if (spec.kind === "rank") {
      out = `#${formatted}`;
    } else if (spec.kind === "ratio") {
      out = `${formatted}x`;
    } else if (spec.kind === "percent") {
      out = formatted.endsWith("%") ? formatted : `${formatted}%`;
    } else if (spec.kind === "currency") {
      out = formatted;
    } else if (spec.singular) {
      out = `${formatted} ${amount === 1 ? spec.singular : spec.plural}`;
    }
  } else if (unit) {
    out = `${formatted} ${unit}`;
  }
  if (per && perAllowed(unit)) {
    out = `${out}/${perWord(per, true)}`;
  }
  return out;
}

export function unitSuffix(unit?: string | null, per?: string | null): string {
  const parts: string[] = [];
  if (unit && isUnitCode(unit)) {
    const spec = UNIT_CODES[unit];
    if (spec.kind === "currency") parts.push(spec.singular);
    else if (spec.plural) parts.push(spec.plural);
  } else if (unit) {
    parts.push(unit);
  }
  if (per && perAllowed(unit)) {
    parts.push(`/${perWord(per, true)}`);
  }
  return parts.join(" ");
}

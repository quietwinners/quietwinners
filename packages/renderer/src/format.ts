// Locale-aware number, currency, percentage, compact, and date formatting helpers.
// Pure Intl implementations with safe fallbacks so SSR and client rendering match cleanly.

import { REVENUE_SCALE_STEPS } from "./units.js";

export interface RendererFormatters {
  decimal: (value: number, options?: Intl.NumberFormatOptions) => string;
  compact: (value: number, options?: Intl.NumberFormatOptions) => string;
  percent: (value: number, options?: Intl.NumberFormatOptions) => string;
  money: (value: number, currency?: string, options?: Intl.NumberFormatOptions) => string;
  revenue: (value: number, currency?: string) => string;
  date: (value: string | Date, options?: Intl.DateTimeFormatOptions) => string;
  monthDay: (value: string | Date) => string;
  list: (items: readonly string[], type?: "conjunction" | "disjunction" | "unit") => string;
  regionName: (code: string) => string;
  languageName: (code: string) => string;
  currencyName: (code: string) => string;
}

export interface WorkspaceFormatters {
  formatNumber: (value: number, options?: Intl.NumberFormatOptions) => string;
  formatCurrency: (value: number, currency?: string, options?: Intl.NumberFormatOptions) => string;
  formatPercent: (value: number, options?: Intl.NumberFormatOptions) => string;
  formatDate: (value: string | Date, options?: Intl.DateTimeFormatOptions) => string;
  formatMonth: (value: string | Date, options?: Intl.DateTimeFormatOptions) => string;
}

const HAN_SCRIPT_RE = /\p{Script=Han}/u;

export function writingScript(text: string): "han" | "latin" {
  return HAN_SCRIPT_RE.test(text) ? "han" : "latin";
}

export function capitalizeFirst(text: string): string {
  if (!text) return "";
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function formatDecimal(
  value: number,
  locale = "en",
  options: Intl.NumberFormatOptions = {},
): string {
  if (!Number.isFinite(value)) return "";
  try {
    return new Intl.NumberFormat(locale, {
      maximumFractionDigits: Math.abs(value) >= 100 ? 0 : Math.abs(value) >= 10 ? 1 : 2,
      ...options,
    }).format(value);
  } catch {
    return String(value);
  }
}

export function formatCompact(
  value: number,
  locale = "en",
  options: Intl.NumberFormatOptions = {},
): string {
  if (!Number.isFinite(value)) return "";
  try {
    return new Intl.NumberFormat(locale, {
      notation: "compact",
      maximumFractionDigits: Math.abs(value) >= 100_000 ? 1 : Math.abs(value) >= 10_000 ? 1 : 1,
      ...options,
    }).format(value);
  } catch {
    const abs = Math.abs(value);
    for (const step of REVENUE_SCALE_STEPS) {
      if (abs >= step.threshold) {
        return `${(value / step.divisor).toFixed(1).replace(/\.0$/, "")}${step.suffix}`;
      }
    }
    return String(Math.round(value));
  }
}

export function formatPercent(
  value: number,
  locale = "en",
  options: Intl.NumberFormatOptions = {},
): string {
  if (!Number.isFinite(value)) return "";
  // Callers may pass 0..100 percentages (the contract standard for unit "pct") or ratios if explicitly styled.
  const decimals = Math.abs(value) < 10 && Math.abs(value) > 0 && !Number.isInteger(value) ? 1 : 0;
  try {
    return `${new Intl.NumberFormat(locale, {
      maximumFractionDigits: decimals,
      ...options,
    }).format(value)}%`;
  } catch {
    return `${value.toFixed(decimals)}%`;
  }
}

export function formatMoney(
  value: number,
  currency = "USD",
  locale = "en",
  options: Intl.NumberFormatOptions = {},
): string {
  if (!Number.isFinite(value)) return "";
  const cur = currency.toUpperCase();
  try {
    const abs = Math.abs(value);
    const hasFraction = Math.abs(value - Math.round(value)) > 1e-6;
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency: cur,
      maximumFractionDigits: abs >= 100 ? 0 : hasFraction ? 2 : 0,
      minimumFractionDigits: 0,
      ...options,
    }).format(value);
  } catch {
    return `${cur} ${formatDecimal(value, locale)}`;
  }
}

export function roundRevenue(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const abs = Math.abs(value);
  if (abs >= 10_000_000) return Math.round(value / 1_000_000) * 1_000_000;
  if (abs >= 1_000_000) return Math.round(value / 100_000) * 100_000;
  if (abs >= 100_000) return Math.round(value / 10_000) * 10_000;
  if (abs >= 10_000) return Math.round(value / 1_000) * 1_000;
  if (abs >= 1_000) return Math.round(value / 100) * 100;
  return Math.round(value);
}

export function formatRevenue(value: number, currency = "USD", locale = "en"): string {
  if (!Number.isFinite(value)) return "";
  const cur = currency.toUpperCase();
  const abs = Math.abs(value);
  if (abs < 1_000) {
    return formatMoney(value, cur, locale, { maximumFractionDigits: 0 });
  }
  try {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency: cur,
      notation: "compact",
      maximumFractionDigits: abs >= 10_000_000 ? 1 : 1,
    }).format(value);
  } catch {
    for (const step of REVENUE_SCALE_STEPS) {
      if (abs >= step.threshold) {
        const scaled = (value / step.divisor).toFixed(1).replace(/\.0$/, "");
        const sym = cur === "USD" ? "$" : `${cur} `;
        return `${sym}${scaled}${step.suffix}`;
      }
    }
    return formatMoney(value, cur, locale);
  }
}

function parseDateSafe(input: string | Date): Date | null {
  if (input instanceof Date) {
    return Number.isNaN(input.getTime()) ? null : input;
  }
  const trimmed = input.trim();
  if (!trimmed) return null;
  // YYYY-MM format
  if (/^\d{4}-\d{2}$/.test(trimmed)) {
    const parsed = new Date(`${trimmed}-01T00:00:00Z`);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  // YYYY-MM-DD format
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const parsed = new Date(`${trimmed}T00:00:00Z`);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function formatDate(
  value: string | Date,
  locale = "en",
  options?: Intl.DateTimeFormatOptions,
): string {
  if (typeof value === "string" && /^\d{4}$/.test(value.trim())) {
    return value.trim();
  }
  const parsed = parseDateSafe(value);
  if (!parsed) return typeof value === "string" ? value : "";
  const isMonthOnly = typeof value === "string" && /^\d{4}-\d{2}$/.test(value.trim());
  try {
    return new Intl.DateTimeFormat(locale, {
      timeZone: "UTC",
      year: "numeric",
      month: "short",
      ...(isMonthOnly ? {} : { day: "numeric" }),
      ...options,
    }).format(parsed);
  } catch {
    return parsed.toISOString().slice(0, isMonthOnly ? 7 : 10);
  }
}

export function formatMonth(
  value: string | Date,
  locale = "en",
  options?: Intl.DateTimeFormatOptions,
): string {
  if (typeof value === "string" && /^\d{4}$/.test(value.trim())) {
    return value.trim();
  }
  const parsed = parseDateSafe(value);
  if (!parsed) return typeof value === "string" ? value : "";
  try {
    return new Intl.DateTimeFormat(locale, {
      timeZone: "UTC",
      year: "numeric",
      month: "short",
      ...options,
    }).format(parsed);
  } catch {
    return parsed.toISOString().slice(0, 7);
  }
}

export function formatMonthDay(value: string | Date, locale = "en"): string {
  const parsed = parseDateSafe(value);
  if (!parsed) return typeof value === "string" ? value : "";
  try {
    return new Intl.DateTimeFormat(locale, {
      timeZone: "UTC",
      month: "short",
      day: "numeric",
    }).format(parsed);
  } catch {
    return parsed.toISOString().slice(5, 10);
  }
}

export function formatList(
  items: readonly string[],
  locale = "en",
  type: "conjunction" | "disjunction" | "unit" = "conjunction",
): string {
  const clean = items.filter(Boolean);
  if (clean.length === 0) return "";
  if (clean.length === 1) return clean[0]!;
  try {
    return new Intl.ListFormat(locale, { style: "short", type }).format(clean);
  } catch {
    return clean.join(", ");
  }
}

export function regionName(code: string, locale = "en"): string {
  const upper = code.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(upper)) return code;
  try {
    return new Intl.DisplayNames([locale], { type: "region" }).of(upper) ?? upper;
  } catch {
    return upper;
  }
}

export function languageName(code: string, locale = "en"): string {
  const clean = code.trim();
  if (!clean) return "";
  try {
    return new Intl.DisplayNames([locale], { type: "language" }).of(clean) ?? clean;
  } catch {
    return clean;
  }
}

export function currencyName(code: string, locale = "en"): string {
  const upper = code.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(upper)) return code;
  try {
    return new Intl.DisplayNames([locale], { type: "currency" }).of(upper) ?? upper;
  } catch {
    return upper;
  }
}

export function createDefaultFormatters(locale = "en"): RendererFormatters {
  return {
    decimal: (v, opts) => formatDecimal(v, locale, opts),
    compact: (v, opts) => formatCompact(v, locale, opts),
    percent: (v, opts) => formatPercent(v, locale, opts),
    money: (v, cur, opts) => formatMoney(v, cur, locale, opts),
    revenue: (v, cur) => formatRevenue(v, cur, locale),
    date: (v, opts) => formatDate(v, locale, opts),
    monthDay: (v) => formatMonthDay(v, locale),
    list: (items, type) => formatList(items, locale, type),
    regionName: (code) => regionName(code, locale),
    languageName: (code) => languageName(code, locale),
    currencyName: (code) => currencyName(code, locale),
  };
}

export function createDefaultWorkspaceFormatters(locale = "en"): WorkspaceFormatters {
  return {
    formatNumber: (v, opts) => formatDecimal(v, locale, opts),
    formatCurrency: (v, cur, opts) => formatMoney(v, cur ?? "USD", locale, opts),
    formatPercent: (v, opts) =>
      formatPercent(v, locale, {
        maximumFractionDigits: Number.isInteger(v) ? 0 : 1,
        ...opts,
      }),
    formatDate: (v, opts) => formatDate(v, locale, opts),
    formatMonth: (v, opts) => formatMonth(v, locale, opts),
  };
}

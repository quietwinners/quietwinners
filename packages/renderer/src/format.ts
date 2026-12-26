// Locale-aware number, currency, percentage, compact, and date formatting helpers.
// Pure Intl implementations with safe fallbacks so SSR and client rendering match cleanly.

export interface WorkspaceFormatters {
  formatNumber: (value: number, options?: Intl.NumberFormatOptions) => string;
  formatCurrency: (value: number, currency?: string, options?: Intl.NumberFormatOptions) => string;
  formatPercent: (value: number, options?: Intl.NumberFormatOptions) => string;
  formatDate: (value: string | Date, options?: Intl.DateTimeFormatOptions) => string;
  formatMonth: (value: string | Date, options?: Intl.DateTimeFormatOptions) => string;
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
      maximumFractionDigits: 1,
      ...options,
    }).format(value);
  } catch {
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

const ONE_YEAR_RE = /^(\d{4})(?:-(?:0[1-9]|1[0-2])(?:-(?:0[1-9]|[12]\d|3[01]))?)?$/;
const TWO_YEARS_RE = /^(\d{4})-(\d{4})$/;

/**
 * When something happened, to the year, in the reader's language. A month or a day gives the year it falls in,
 * `2021-2022` gives both years, and anything else, such as "2018 Q3", stays as it was written.
 */
export function formatYears(
  value: string,
  t: (key: string, values?: Record<string, string | number>) => string,
): string {
  const year = ONE_YEAR_RE.exec(value)?.[1];
  if (year) return t("workspace.playbooks.proof.year", { year });
  const [, from, to] = TWO_YEARS_RE.exec(value) ?? [];
  return from && to && from < to ? t("workspace.playbooks.proof.years", { from, to }) : value;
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

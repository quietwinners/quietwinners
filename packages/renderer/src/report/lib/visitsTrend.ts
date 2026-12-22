// Monthly visits turned into a small line and a growth figure. Results carry shapes and ratios, not
// the visits themselves, so they can be shown where the monthly numbers are not public.

/** Months in the line: the three compared and the three before them. */
export const VISITS_WINDOW = 6;

// Zeros at the start of the last twelve months mean "not measured yet", not "no visits".
const VISITS_LOOKBACK = 12;

/** With fewer months measured than this there is no growth figure. */
const MIN_POINTS = 3;

/** Below this many visits a month a ratio says nothing, so none is given. */
export const MIN_BASE_VISITS = 1000;

/** One month of visits; `month` is `YYYY-MM` or a date in it. */
export type MonthVisits = { month: string; visits: number };

/**
 * Growth as a ratio with four decimals. `prior-3` compares the mean of the last three months with
 * the three before; with three to five months measured it is the last month over the first (`span`).
 */
export interface CoverVisitsChange {
  ratio: number;
  basis: "prior-3" | "span";
  months: number;
}

export interface CoverVisitsTrend {
  /** First and last month of the line, `YYYY-MM`. */
  from: string;
  to: string;
  /** Visits of each month over the highest one, two decimals, oldest first. */
  shape: number[];
  /** Months at the start without a reading, drawn as a flat grey line. */
  lead: number;
  change: CoverVisitsChange | null;
}

/** The trend up to one month, with the change against the month before. */
export interface MonthVisitsTrend {
  from: string;
  to: string;
  shape: number[];
  lead: number;
  /** Visits gained since the month before (`month`), or all of them when it had no reading (`new`). */
  delta: number;
  basis: "month" | "new";
  /** This month over the month before, four decimals; null below `MIN_BASE_VISITS`. */
  ratio: number | null;
}

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

const round = (value: number, digits: number) => Number(value.toFixed(digits));

const mean = (values: readonly number[]) =>
  values.reduce((sum, value) => sum + value, 0) / values.length;

/** The last twelve months, starting from the first one with a reading. */
function liveVisits(points: readonly MonthVisits[] | null | undefined): MonthVisits[] {
  if (!points?.length) return [];
  const recent = points.slice(-VISITS_LOOKBACK);
  const start = recent.findIndex(({ visits }) => visits > 0);
  return start < 0 ? [] : recent.slice(start);
}

function windowShape(
  live: readonly MonthVisits[],
): Pick<CoverVisitsTrend, "from" | "to" | "shape"> | null {
  const window = live.slice(-VISITS_WINDOW);
  const top = Math.max(...window.map(({ visits }) => visits));
  const first = window[0];
  const last = window[window.length - 1];
  if (!first || !last || !(top > 0)) return null;
  return {
    from: first.month.slice(0, 7),
    to: last.month.slice(0, 7),
    shape: window.map(({ visits }) => round(visits / top, 2)),
  };
}

/**
 * Trend next to the visits on the overview. The line ends at `month`, the month that number is for,
 * even when the data goes on; without a usable `month` it ends at the last month in the data.
 */
export function coverVisitsTrend(
  points: readonly MonthVisits[] | null | undefined,
  month: string | null | undefined,
): CoverVisitsTrend | null {
  const given = month?.slice(0, 7);
  const end = given && MONTH_RE.test(given) ? given : points?.at(-1)?.month.slice(0, 7);
  if (!points || !end) return null;
  const trend = monthVisitsTrend(points, end)?.trend;
  if (!trend) return null;
  const live = liveVisits(points.filter((point) => point.month.slice(0, 7) <= end));
  return {
    from: trend.from,
    to: trend.to,
    shape: trend.shape,
    lead: trend.lead,
    change: live.length >= MIN_POINTS ? visitsChange(live.map(({ visits }) => visits)) : null,
  };
}

/** Trend of the last months in the data, for places that are not about one particular month. */
export function recentVisitsTrend(
  points: readonly MonthVisits[] | null | undefined,
): CoverVisitsTrend | null {
  const live = liveVisits(points);
  if (live.length < MIN_POINTS) return null;
  const shape = windowShape(live);
  return shape && { ...shape, lead: 0, change: visitsChange(live.map(({ visits }) => visits)) };
}

/** Moves a `YYYY-MM` month forward or back. */
export function shiftMonth(month: string, by: number): string {
  const [year, mon] = month.split("-").map(Number) as [number, number];
  const index = year * 12 + (mon - 1) + by;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
}

/** Looks visits up by month; a month that is missing or not positive counts as 0. */
export function visitsByMonth(
  points: readonly MonthVisits[] | null | undefined,
): (month: string) => number {
  const byMonth = new Map(points?.map((point) => [point.month.slice(0, 7), point.visits]));
  return (month) => {
    const value = byMonth.get(month) ?? 0;
    return Number.isFinite(value) && value > 0 ? value : 0;
  };
}

/**
 * Trend of the `window` months up to `month`, with the visits of each. Months without a reading are
 * drawn at 0. Null when `month` has no reading, when the data holds a single month, or when it only
 * starts at `month`: calling the site new would then be a guess.
 */
export function monthVisitsTrend(
  points: readonly MonthVisits[] | null | undefined,
  month: string,
  window = VISITS_WINDOW,
): { trend: MonthVisitsTrend; visits: number[] } | null {
  if (!MONTH_RE.test(month)) return null;
  const known = new Set(
    points?.map((point) => point.month.slice(0, 7)).filter((m) => MONTH_RE.test(m)),
  );
  if (known.size < 2) return null;
  const prevMonth = shiftMonth(month, -1);
  if (!known.has(prevMonth) && [...known].every((m) => m > prevMonth)) return null;
  const visitsOf = visitsByMonth(points);
  const current = visitsOf(month);
  if (!(current > 0)) return null;
  const months = Array.from({ length: window }, (_, i) => shiftMonth(month, i - (window - 1)));
  const visits = months.map(visitsOf);
  const top = Math.max(...visits);
  const previous = visitsOf(prevMonth);
  return {
    trend: {
      from: months[0] ?? month,
      to: month,
      shape: visits.map((v) => round(v / top, 2)),
      lead: visits.findIndex((v) => v > 0),
      delta: Math.round(previous > 0 ? current - previous : current),
      basis: previous > 0 ? "month" : "new",
      ratio: previous >= MIN_BASE_VISITS ? round(current / previous, 4) : null,
    },
    visits: visits.map((v) => Math.round(v)),
  };
}

function visitsChange(visits: readonly number[]): CoverVisitsChange | null {
  if (visits.length < VISITS_WINDOW) {
    const first = visits[0] ?? 0;
    const last = visits[visits.length - 1] ?? 0;
    return first < MIN_BASE_VISITS
      ? null
      : { ratio: round(last / first, 4), basis: "span", months: visits.length };
  }
  const prior = mean(visits.slice(-VISITS_WINDOW, -3));
  if (prior < MIN_BASE_VISITS) return null;
  return {
    ratio: round(mean(visits.slice(-3)) / prior, 4),
    basis: "prior-3",
    months: VISITS_WINDOW,
  };
}

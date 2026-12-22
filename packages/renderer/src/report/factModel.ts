// Values and wording of the key facts: a row of numbers (revenue, monthly visits, team, funding)
// above lines of text (launch date or time to traction, growth engine, biggest dependency), with
// their sources, marks, footnote, and the size of the numbers. Data only, no React context.

import type { CSSProperties } from "react";

import {
  amountText,
  compactNumber,
  factEm,
  factMarks,
  type FactMarkStatus,
  footLine,
  type FootnoteLayout,
  formatDate,
  fundingValue,
  isStale,
  joinAmount,
  joinList,
  launchBasis,
  launchValue,
  revenueText,
  teamValue,
} from "./coverModel.js";
import { reportText } from "./lib/copy.js";
import { capitalizeFirst, formatDecimal } from "./lib/format.js";
import { joinUnit, perWord } from "./lib/units.js";
import type {
  Qualifier,
  ReportDocument,
  ReportEstimate,
  RevenueAmount,
  RevenueStatus,
  TimeSpan,
} from "./types.js";
import {
  type Bilingual,
  FACT_INFERRED_COPY,
  FOOTNOTE_COPY,
  KEY_NUMBER_COPY,
  PERIOD_COPY,
  type ReportLocale,
  REVENUE_MODEL_COPY,
  REVENUE_MODEL_INLINE,
  STATUS_COPY,
} from "./vocab.js";

export type FactKey =
  | "revenue"
  | "monthly_visits"
  | "team_size"
  | "funding"
  | "launch"
  | "traction"
  | "engine"
  | "dependency";

export interface Fact {
  key: FactKey;
  label: string;
  value: string;
  /** The value is itself a status ("Not monetized"): set small and grey, without a mark. */
  muted?: boolean;
  status?: RevenueStatus;
  /** Date of the figure, shown in the popover only. */
  asOf?: string | null;
  refs: readonly string[];
  basis?: string;
  /** Sources shown in the popover instead of `refs`: an estimate adds those of its inputs. */
  basisRefs?: readonly string[];
  /** One more line in the popover, such as the revenue models. */
  extra?: { label: string; text: string };
  /** Small line below the value: the month of an old figure, or of the last confirmation. */
  note?: string;
  /** The growth engine is inferred (`growth_verified` is `likely`): it gets a mark and a note. */
  inferred?: boolean;
}

/**
 * Puts a qualifier in front of a value that stands on its own ("At least $5K/mo"). "About" is left
 * out of estimates, whose mark says it already.
 */
function qualifiedValue(
  text: string,
  qualifier: Qualifier | undefined,
  estimated: boolean,
  locale: ReportLocale,
): string {
  const word =
    qualifier === undefined || (qualifier === "about" && estimated)
      ? ""
      : reportText(locale)(`qualifier.${qualifier}`);
  return word ? capitalizeFirst(`${word} ${text}`, locale) : text;
}

/** "low\u2013high", or the one value when there is no upper end above it. */
function rangeText(low: number, high: number | null | undefined, write: (n: number) => string) {
  return high != null && high > low ? `${write(low)}\u2013${write(high)}` : write(low);
}

/** Revenue on the overview: the amount or its range, the period, and the qualifier. */
function revenueValue(
  amount: RevenueAmount,
  locale: ReportLocale,
  estimated: boolean,
): string {
  const money = rangeText(amount.value, amount.high, (n) =>
    revenueText(n, locale, amount.currency, estimated),
  );
  const text =
    amount.period === "once"
      ? joinUnit(money, perWord("once", locale))
      : `${money}${PERIOD_COPY[amount.period][locale]}`;
  return qualifiedValue(text, amount.qualifier, estimated, locale);
}

/** Time from launch to clear traction. */
function timeSpanValue(span: TimeSpan, locale: ReportLocale, estimated: boolean): string {
  const { value, unit } = span;
  const high = span.high != null && span.high > value ? span.high : undefined;
  const text =
    unit === "weeks"
      ? reportText(locale)("{value} weeks", {
          count: high ?? value,
          value: rangeText(value, high, (n) => formatDecimal(n, locale)),
        })
      : joinAmount(amountText({ value, high, unit }, locale, "card"));
  return qualifiedValue(text, span.qualifier, estimated, locale);
}

/** The sources of a fact, followed by those behind the estimate it points at. */
function withEstimateInputs(
  refs: readonly string[],
  estimate: ReportEstimate | undefined,
): string[] {
  return [...new Set([...refs, ...(estimate?.refs ?? [])])];
}

/** Status that a fact is marked with. Verified is the default and gets no mark. */
export function markable(fact: Fact): FactMarkStatus | undefined {
  if (fact.muted) return undefined;
  if (fact.inferred) return "inferred";
  return fact.status === "self_reported" || fact.status === "estimated" ? fact.status : undefined;
}

/** Footnote and screen reader text of a mark. */
function factMarkCopy(status: FactMarkStatus): { item: Bilingual; label: Bilingual } | undefined {
  if (status === "verified") return undefined;
  if (status === "inferred") return FACT_INFERRED_COPY;
  return { item: FOOTNOTE_COPY[status].item, label: STATUS_COPY[status].label };
}

/** What screen readers read for the mark after a value. */
export function factMarkLabel(status: FactMarkStatus, locale: ReportLocale): string | undefined {
  return factMarkCopy(status)?.label[locale];
}

/** Footnote of the key facts, or undefined when nothing is marked. */
export function factFoot(
  layout: FootnoteLayout<FactMarkStatus>,
  locale: ReportLocale,
): string | undefined {
  return footLine(
    [...layout.marks].flatMap(([status, mark]) => {
      const copy = factMarkCopy(status);
      return copy ? [{ mark, text: copy.item[locale] }] : [];
    }),
    locale,
  );
}

export interface CoverFacts {
  /** Numbers along the top. */
  row: Fact[];
  /** Lines of text below them. */
  lines: Fact[];
  /** Mark of each status. */
  layout: FootnoteLayout<FactMarkStatus>;
  /** Footnote below the card, or undefined when nothing is marked. */
  foot: string | undefined;
  /** Monthly visits, which also show a small line and the change; undefined when there are none. */
  visits: Fact | undefined;
  /**
   * Style variables for the columns and the type size of the row, from the estimated width of its
   * values. Visits are measured apart, because they share their cell with the small line.
   */
  sizing: CSSProperties;
}

/**
 * The key facts of a report, or null when there are none. Facts that were not found are left out,
 * but "not monetized" is a finding and stays. Only the answer is shown: what is not verified gets a
 * mark, and basis and date are in the popover. Apart from the visits, a figure more than six months
 * older than the research says which month it is from.
 */
export function coverFacts(report: ReportDocument, locale: ReportLocale): CoverFacts | null {
  const t = reportText(locale);
  const { revenue, top_dependency: dependency, key_numbers: numbers, traction } = report.verdict;
  const engine = report.pattern.primary;
  const staleNote = (date: string | null | undefined) =>
    date && isStale(date, report.run_date)
      ? t("Figure from {date}", { date: formatDate(date, locale) })
      : undefined;

  const row: Fact[] = [];
  if (revenue.amount) {
    const { as_of: asOf } = revenue.amount;
    // These end up in one phrase, so only the first keeps its capital
    const models = revenue.models.map(
      (model, i) => (i ? REVENUE_MODEL_INLINE : REVENUE_MODEL_COPY)[model][locale],
    );
    row.push({
      key: "revenue",
      label: t("Revenue"),
      value: revenueValue(revenue.amount, locale, revenue.status === "estimated"),
      status: revenue.status,
      asOf,
      refs: revenue.refs,
      basis: revenue.basis,
      basisRefs: withEstimateInputs(
        revenue.refs,
        revenue.estimate_ref ? report.estimates[revenue.estimate_ref] : undefined,
      ),
      extra: models.length
        ? { label: t("Revenue model"), text: joinList(models, locale) }
        : undefined,
      note: staleNote(asOf),
    });
  } else if (revenue.status === "not_monetized")
    row.push({
      key: "revenue",
      label: t("Revenue"),
      value: STATUS_COPY.not_monetized.label[locale],
      muted: true,
      status: revenue.status,
      refs: revenue.refs,
      basis: revenue.basis,
    });
  const { monthly_visits: visitsFact, team_size: team } = numbers;
  const values = {
    monthly_visits:
      visitsFact.visits === null
        ? ""
        : qualifiedValue(
            rangeText(visitsFact.visits, visitsFact.visits_high, (n) => compactNumber(n, locale)),
            visitsFact.qualifier,
            visitsFact.status === "estimated",
            locale,
          ),
    team_size: team.text || (team.people ? teamValue(team.people, locale) : ""),
    funding: fundingValue(numbers.funding, locale),
  };
  for (const key of ["monthly_visits", "team_size", "funding"] as const) {
    const fact = numbers[key];
    if (fact.status === "not_found" || !values[key]) continue;
    row.push({
      key,
      label: KEY_NUMBER_COPY[key][locale],
      // Stands on its own, so it starts with a capital: "About 20 people"
      value: capitalizeFirst(values[key], locale),
      status: fact.status,
      asOf: fact.as_of,
      refs: fact.refs,
      basis: fact.basis,
      note: key === "monthly_visits" ? undefined : staleNote(fact.as_of),
    });
  }

  const lines: Fact[] = [];
  // A launch date has no status and gets no mark. When it is unknown, time to traction stands in.
  const launch = numbers.launch;
  const launchText = launchValue(launch, locale);
  if (launchText)
    lines.push({
      key: "launch",
      label: KEY_NUMBER_COPY.launch[locale],
      value: capitalizeFirst(launchText, locale),
      refs: launch.refs,
      basis: launchBasis(launch, locale),
    });
  else if (traction?.time)
    lines.push({
      key: "traction",
      label: t("Time to traction"),
      value: capitalizeFirst(
        timeSpanValue(traction.time, locale, traction.status === "estimated"),
        locale,
      ),
      status: traction.status,
      asOf: traction.as_of,
      refs: traction.refs,
      basis: traction.basis,
      note: staleNote(traction.as_of),
    });
  // `likely` marks the growth engine as inferred, and then there is no date of a last confirmation.
  // When it is unclear what drove the growth, the sentence itself says so and gets no mark.
  const inferred = report.pattern.growth_verified === "likely";
  if (engine.definition.trim())
    lines.push({
      key: "engine",
      label: t("Growth engine"),
      value: engine.definition.trim(),
      refs: [],
      inferred: inferred || undefined,
      note:
        !inferred && engine.validated_at && isStale(engine.validated_at, report.run_date)
          ? t("Last confirmed {date}", { date: formatDate(engine.validated_at, locale) })
          : undefined,
    });
  if (dependency.target.trim())
    lines.push({
      key: "dependency",
      label: t("Biggest dependency"),
      value: dependency.target.trim(),
      status: dependency.status,
      refs: dependency.refs,
      basis: dependency.basis,
    });

  if (!row.length && !lines.length) return null;
  const layout = factMarks([...row, ...lines].map(markable));
  const visits = row.find(({ key }) => key === "monthly_visits");
  const plain = row.filter((fact) => !fact.muted && fact !== visits);
  const sizing = {
    "--fact-cols": row.length,
    "--fact-cols-narrow": Math.min(2, row.length),
    ...(plain.length
      ? { "--fact-em": Math.max(...plain.map((fact) => factEm(fact.value, !!markable(fact)))) }
      : {}),
    ...(visits ? { "--visits-em": factEm(visits.value, !!markable(visits)) } : {}),
  } as CSSProperties;
  return { row, lines, layout, foot: factFoot(layout, locale), visits, sizing };
}

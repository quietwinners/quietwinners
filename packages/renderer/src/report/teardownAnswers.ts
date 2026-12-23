// Reads the cover of a teardown out of its research: key facts and scores from the findings saved with
// it, and what the research left open.

import type { TeardownFacts } from "./fromTeardown.js";
import { type Fields, fieldsOf, listOf } from "./lib/fields.js";
import { type Lang, uiLocaleOf } from "./lib/langs.js";
import { questionTitle } from "./lib/questions.js";
import { stripCitations } from "./model.js";
import type {
  ChapterKey,
  FactStatus,
  Qualifier,
  ReportGaps,
  RevenueModel,
  SavedDetails,
  Score,
  Scorecard,
  ScoreKey,
  TimeSpan,
} from "./types.js";
import { REVENUE_MODEL_COPY } from "./vocab.js";

interface Finding {
  by?: string;
  value?: unknown;
  status?: string;
  claim_type?: string | null;
  as_of?: string | null;
  evidence?: readonly string[];
  /** The answer as a short line for readers. An answer in prose is a research note without it. */
  line?: string | null;
  /** What the answer rests on, in a sentence or two for readers. */
  basis?: string | null;
}

const QUALIFIERS: ReadonlySet<string> = new Set<Qualifier>([
  "exact",
  "about",
  "at_least",
  "over",
  "under",
  "up_to",
]);
const TIME_UNITS: ReadonlySet<string> = new Set<TimeSpan["unit"]>([
  "days",
  "weeks",
  "months",
  "years",
]);
const REVENUE_PERIODS: ReadonlySet<string> = new Set(["month", "year", "once"]);
const CURRENCY_RE = /^[A-Z]{3}$/;
const DATE_RE = /^\d{4}(-\d{2}(-\d{2})?)?$/;
const NO_ANSWER: ReadonlySet<string | undefined> = new Set([
  "not_found",
  "not_applicable",
  "refuted",
]);

interface Range {
  low: number;
  high: number | null;
  qualifier?: Qualifier;
  as_of: string | null;
  fields: Fields;
}

function rangeOf(value: unknown): Range | null {
  const fields = fieldsOf(value);
  const low = fields?.low;
  if (!fields || typeof low !== "number" || !Number.isFinite(low) || low < 0) return null;
  const { high, qualifier, as_of: asOf } = fields;
  return {
    low,
    high: typeof high === "number" && Number.isFinite(high) && high > low ? high : null,
    ...(typeof qualifier === "string" && QUALIFIERS.has(qualifier)
      ? { qualifier: qualifier as Qualifier }
      : {}),
    as_of: typeof asOf === "string" && asOf ? asOf : null,
    fields,
  };
}

/** The ways a site charges, in the order they were listed; lines that do not count as revenue are out. */
function revenueModels(value: unknown): RevenueModel[] | null {
  const models = listOf(value).flatMap((line) => {
    const { model, counted } = fieldsOf(line) ?? {};
    return typeof model === "string" && Object.hasOwn(REVENUE_MODEL_COPY, model) && counted !== false
      ? [model as RevenueModel]
      : [];
  });
  return models.length ? [...new Set(models)] : null;
}

function textOf(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

/** The words behind a fact. Its sources are listed after them, so the marks go. */
function basisOf({ basis }: Finding): string {
  return stripCitations(textOf(basis) ?? "");
}

/** Without a claim type the value counts as an estimate, the most careful reading. */
function factStatus({ claim_type: type }: Finding): Exclude<FactStatus, "not_found"> {
  return type === "verified" || type === "self_reported" ? type : "estimated";
}

/** The growth pattern id an engine answer starts with; the answer may go on to explain it after a colon. */
export function patternKey(answer: string): string {
  return (answer.split(":")[0] ?? "").trim();
}

/**
 * Key facts from the findings of a teardown, by question id. Of several findings on a question the
 * reader's own come first, then the ones that hold up. `patternName` gives the readers' name of a
 * growth pattern, for findings without a line of their own.
 */
export function teardownFacts(
  findings: Readonly<Record<string, unknown>>,
  patternName: (pattern: string) => string | null,
): TeardownFacts {
  const about = (question: string) => listOf<Finding>(findings[question]).filter(fieldsOf);
  const best = <T>(question: string, read: (value: unknown) => T | null) => {
    const order = (finding: Finding) =>
      (finding.by === "you" ? 0 : 2) + (finding.status === "supported" ? 0 : 1);
    const [first] = about(question)
      .filter(({ status }) => !NO_ANSWER.has(status))
      .flatMap((finding) => {
        const value = read(finding.value);
        return value === null ? [] : [{ finding, value }];
      })
      .sort((a, b) => order(a.finding) - order(b.finding));
    return first;
  };
  const claim = (finding: Finding, asOf?: string | null) => ({
    status: factStatus(finding),
    as_of: asOf ?? finding.as_of ?? null,
    basis: basisOf(finding),
    refs: [...(finding.evidence ?? [])],
  });
  const facts: TeardownFacts = {};

  const revenue = best("revenue.fact", (value) => {
    const range = rangeOf(value);
    const { currency, period } = range?.fields ?? {};
    return range &&
      typeof currency === "string" &&
      CURRENCY_RE.test(currency) &&
      typeof period === "string" &&
      REVENUE_PERIODS.has(period)
      ? { ...range, currency, period: period as "month" | "year" | "once" }
      : null;
  });
  if (revenue) {
    const { value, finding } = revenue;
    const { status, as_of: asOf, basis, refs } = claim(finding, value.as_of);
    facts.revenue = {
      status,
      models: best("revenue_claims.lines", revenueModels)?.value ?? [],
      amount: {
        value: value.low,
        high: value.high,
        qualifier: value.qualifier,
        currency: value.currency,
        period: value.period,
        as_of: asOf ?? "",
      },
      basis,
      refs,
    };
  } else {
    const lookedAt = [...about("revenue.fact"), ...about("revenue.estimate")];
    if (lookedAt.length && lookedAt.every(({ status }) => status === "not_applicable")) {
      // The search for ways to charge says more than the verdict that there are none
      const reasons = [...about("revenue_claims.lines"), ...lookedAt];
      facts.revenue = {
        status: "not_monetized",
        models: [],
        amount: null,
        basis: reasons.map(basisOf).find(Boolean) ?? "",
        refs: [...new Set(reasons.flatMap(({ evidence }) => evidence ?? []))],
      };
    }
  }

  const visits = best("traffic.visits", rangeOf);
  if (visits)
    facts.monthly_visits = {
      ...claim(visits.finding, visits.value.as_of),
      visits: visits.value.low,
      visits_high: visits.value.high,
      qualifier: visits.value.qualifier,
      trend: null,
    };

  // A line about the team comes before the headcount of its company page, which is not the number of
  // people who work on the site
  const shape = best("team.shape", textOf)?.finding;
  const size = textOf(shape?.line);
  const team = best("team_data.headcount", rangeOf);
  if (shape && size) facts.team_size = { ...claim(shape), people: null, text: size };
  else if (team) {
    const { low, high, qualifier } = team.value;
    const open = qualifier === "at_least" || qualifier === "over";
    facts.team_size = {
      ...claim(team.finding, team.value.as_of),
      people: { min: low, max: open ? null : (high ?? low), about: qualifier === "about" },
    };
  }

  const launch = best("origin.launch", (value) => {
    const date = textOf(value);
    return date && DATE_RE.test(date) ? date : null;
  });
  if (launch) facts.launch = { date: launch.value, refs: claim(launch.finding).refs };

  const traction = best("traction.time", (value) => {
    const range = rangeOf(value);
    const unit = range?.fields.unit;
    return range && typeof unit === "string" && TIME_UNITS.has(unit)
      ? { ...range, unit: unit as TimeSpan["unit"] }
      : null;
  });
  if (traction) {
    const { low, high, qualifier, unit } = traction.value;
    facts.traction = { ...claim(traction.finding), time: { value: low, high, qualifier, unit } };
  }

  const engine = best("engine.primary", textOf);
  if (engine) {
    const key = patternKey(engine.value);
    const { status, as_of: asOf } = claim(engine.finding);
    facts.pattern = {
      growth_verified: status === "verified" ? "yes" : "likely",
      primary: {
        key,
        variant: "",
        definition: textOf(engine.finding.line) ?? patternName(key) ?? "",
        validated_at: asOf,
      },
    };
  }

  const dependency = best("top_dependency.fact", textOf)?.finding;
  const target = textOf(dependency?.line);
  if (dependency && target) {
    const { status, basis, refs } = claim(dependency);
    facts.top_dependency = { status, target, kind: null, exposure: "", basis, refs };
  }

  const funding = best("team.funding", textOf)?.finding;
  const text = textOf(funding?.line);
  if (funding && text) facts.funding = { ...claim(funding), stage: null, amount: null, text };

  return facts;
}

const SCORES: readonly (readonly [string, ScoreKey, ChapterKey])[] = [
  ["demand", "demand_validation", "demand"],
  ["growth", "growth_validation", "growth"],
  ["entry", "entry_room", "entry"],
  ["playbook", "playbook_learnability", "playbook"],
  ["build", "build_ease", "build"],
];

/**
 * Scorecard from the scores of a teardown (`scores.demand` and so on). The reader's own scores come
 * before official ones, and dimensions nobody scored are left out.
 */
export function teardownScorecard(scores: unknown): Scorecard {
  const theirs = (finding: Finding) => (finding.by === "you" ? 0 : 1);
  const found = listOf<Finding & { question?: string }>(scores)
    .filter(fieldsOf)
    .sort((a, b) => theirs(a) - theirs(b));
  const card: Scorecard = {};
  for (const [name, key, part] of SCORES) {
    const scored = found.flatMap((finding) => {
      if (finding.question !== `scores.${name}`) return [];
      const { value, status } = finding;
      if (status === "refuted" || status === "not_found") return [];
      const verdict: Pick<Score, "rank" | "sentinel"> | null =
        value === "not_applicable" || status === "not_applicable"
          ? { rank: null, sentinel: "not_applicable" }
          : typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 5
            ? { rank: value, sentinel: null }
            : value === "undetermined" || status === "uncertain"
              ? { rank: null, sentinel: "undetermined" }
              : null;
      return verdict
        ? [{ ...verdict, basis: textOf(finding.basis) ?? "", refs: [...(finding.evidence ?? [])] }]
        : [];
    });
    const score = scored.find(({ rank }) => rank !== null) ?? scored[0];
    if (!score) continue;
    card[key] = {
      ...score,
      level: "",
      part,
      samples: score.rank === null ? [] : [score.rank],
    };
  }
  return card;
}

/** What a saved teardown covered: how many questions it answered and what it left open. */
export interface TeardownCoverage {
  questionsTotal: number;
  questionsAnswered: number;
  handsOn: string;
  /** Question ids, each followed by `@` and the depth that was asked for. */
  missing: readonly string[];
  /** Questions the server could not get an answer to. A teardown saved before they were told apart has none. */
  failed?: readonly string[];
  expired: readonly string[];
}

/** Save details and gaps of a teardown, with the open questions worded in its language. */
export function teardownCoverage(
  { questionsTotal, questionsAnswered, handsOn, missing, failed = [], expired }: TeardownCoverage,
  savedAt: string,
  language: Lang,
): { saved: SavedDetails; gaps?: ReportGaps } {
  const locale = uiLocaleOf(language);
  const titles = (questions: readonly string[]) => [
    ...new Set(
      questions.map((entry) => {
        const question = entry.split("@")[0] ?? entry;
        return questionTitle(question, locale) ?? question.replace(/[._]+/g, " ");
      }),
    ),
  ];
  const saved = { date: savedAt.slice(0, 10), answered: questionsAnswered, total: questionsTotal };
  const untested = handsOn === "skipped_no_browser";
  return missing.length || failed.length || expired.length || untested
    ? { saved, gaps: { missing: titles(missing), failed: titles(failed), expired: titles(expired), untested } }
    : { saved };
}

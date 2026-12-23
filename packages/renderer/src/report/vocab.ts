// Wording of the fixed values in a report, such as chapters, scores, statuses, and revenue models,
// as tables over the types in types.ts. The text itself is in the report dictionaries. A value
// without an entry here, or an entry without a message, does not compile.

import { isReportMessage, type ReportMessage, reportText } from "./lib/copy.js";
import { REPORT_LANGUAGES } from "./lib/langs.js";
import type {
  ChapterKey,
  CheckResult,
  EvidenceCheck,
  FigureStatus,
  Qualifier,
  ReportDocument,
  RevenueAmount,
  RevenueModel,
  RevenueStatus,
  ScoreSentinel,
  Source,
  UiLocale,
  VerdictLevel,
} from "./types.js";

/** Interface locale of the report page: `en`, `zh-CN`, and so on. */
export type ReportLocale = UiLocale;
/** One text in every interface language. */
export type Bilingual = Record<ReportLocale, string>;

export type ScoreKey = keyof ReportDocument["verdict"]["scorecard"];
export type KeyNumberKey = keyof ReportDocument["verdict"]["key_numbers"];
/** Pages of a report: the overview, the chapters, and the source list. */
export type ReportPageKey = "cover" | ChapterKey | "appendix";

/**
 * A message in every interface language. Getters look it up when it is read: a browser evaluates
 * this module before its dictionary has loaded, and plain values would keep the fallback text. They
 * are enumerable, so that the result still works as a plain record.
 */
function b(key: ReportMessage): Bilingual {
  const entry = {} as Bilingual;
  for (const { ui_locale } of REPORT_LANGUAGES) {
    Object.defineProperty(entry, ui_locale, {
      enumerable: true,
      get: () => reportText(ui_locale)(key),
    });
  }
  return entry;
}

/**
 * Names of the standard chapters and of the source list, with the question each one answers. A
 * chapter's own `title` is what one report concludes, not its name. `overview` is the first
 * chapter, not the overview page, which is `cover`.
 */
export const CHAPTER_COPY: Record<
  ChapterKey | "appendix",
  { name: Bilingual; question: Bilingual }
> = {
  overview: { name: b("chapter.overview.name"), question: b("chapter.overview.question") },
  demand: { name: b("chapter.demand.name"), question: b("chapter.demand.question") },
  growth: { name: b("chapter.growth.name"), question: b("chapter.growth.question") },
  entry: { name: b("chapter.entry.name"), question: b("chapter.entry.question") },
  playbook: { name: b("chapter.playbook.name"), question: b("chapter.playbook.question") },
  build: { name: b("chapter.build.name"), question: b("chapter.build.question") },
  appendix: { name: b("chapter.appendix.name"), question: b("chapter.appendix.question") },
};

/** Id of the section with the starter prompt, in the chapter about building a first version. */
export const STARTER_PROMPT_SECTION = "starter-prompt";

/**
 * Name of a chapter or of the source list, and the question it answers. The standard chapters have
 * fixed wording; a chapter that brings its own name has no question.
 */
export function pageCopy(
  report: Pick<ReportDocument, "parts">,
  page: ChapterKey | "appendix",
  locale: ReportLocale,
): { name: string; question: string | null } {
  const name = report.parts.find((part) => part.id === page)?.name;
  if (name !== undefined) return { name, question: null };
  const copy = CHAPTER_COPY[page];
  return { name: copy.name[locale], question: copy.question[locale] };
}

/**
 * Scored dimensions: full name, short name for the radar, and a name for each rank. More stars are
 * always better, hence "ease of building" and not "difficulty". Names of levels come from here, by
 * rank; the `level` stored with a score is free text in the language of the report.
 */
export const SCORE_COPY: Record<
  ScoreKey,
  { name: Bilingual; short: Bilingual; levels: Record<1 | 2 | 3 | 4 | 5, Bilingual> }
> = {
  demand_validation: {
    name: b("score.demand_validation.name"),
    short: b("score.demand_validation.short"),
    levels: {
      5: b("score.demand_validation.level.5"),
      4: b("score.demand_validation.level.4"),
      3: b("score.demand_validation.level.3"),
      2: b("score.demand_validation.level.2"),
      1: b("score.demand_validation.level.1"),
    },
  },
  growth_validation: {
    name: b("score.growth_validation.name"),
    short: b("score.growth_validation.short"),
    levels: {
      5: b("score.growth_validation.level.5"),
      4: b("score.growth_validation.level.4"),
      3: b("score.growth_validation.level.3"),
      2: b("score.growth_validation.level.2"),
      1: b("score.growth_validation.level.1"),
    },
  },
  entry_room: {
    name: b("score.entry_room.name"),
    short: b("score.entry_room.short"),
    levels: {
      5: b("score.entry_room.level.5"),
      4: b("score.entry_room.level.4"),
      3: b("score.entry_room.level.3"),
      2: b("score.entry_room.level.2"),
      1: b("score.entry_room.level.1"),
    },
  },
  playbook_learnability: {
    name: b("score.playbook_learnability.name"),
    short: b("score.playbook_learnability.short"),
    levels: {
      5: b("score.playbook_learnability.level.5"),
      4: b("score.playbook_learnability.level.4"),
      3: b("score.playbook_learnability.level.3"),
      2: b("score.playbook_learnability.level.2"),
      1: b("score.playbook_learnability.level.1"),
    },
  },
  build_ease: {
    name: b("score.build_ease.name"),
    short: b("score.build_ease.short"),
    levels: {
      5: b("score.build_ease.level.5"),
      4: b("score.build_ease.level.4"),
      3: b("score.build_ease.level.3"),
      2: b("score.build_ease.level.2"),
      1: b("score.build_ease.level.1"),
    },
  },
};

/** Number of scored dimensions in a full report. */
export const SCORE_COUNT = Object.keys(SCORE_COPY).length;

/** Shown in place of a score. "Not determined" does not stand for a low one. */
export const SENTINEL_COPY: Record<ScoreSentinel, Bilingual> = {
  undetermined: b("sentinel.undetermined"),
  not_applicable: b("sentinel.not_applicable"),
};

/**
 * Statuses of the key facts. `help` is the line below the status in the popover. Verified and
 * estimated facts have none, because the basis that follows says where the number comes from.
 */
export const STATUS_COPY: Record<RevenueStatus, { label: Bilingual; help?: Bilingual }> = {
  verified: { label: b("status.verified.label") },
  self_reported: { label: b("status.self_reported.label"), help: b("status.self_reported.help") },
  estimated: { label: b("status.estimated.label") },
  not_found: { label: b("status.not_found.label"), help: b("status.not_found.help") },
  not_monetized: { label: b("status.not_monetized.label"), help: b("status.not_monetized.help") },
};

/** Notes at the foot of a figure: `item` explains a mark, `whole` applies to every number in it. */
export const FOOTNOTE_COPY: Record<
  Exclude<FigureStatus, "verified">,
  { item: Bilingual; whole: Bilingual }
> = {
  self_reported: {
    item: b("footnote.self_reported.item"),
    whole: b("footnote.self_reported.whole"),
  },
  estimated: { item: b("footnote.estimated.item"), whole: b("footnote.estimated.whole") },
};

/** For an inferred growth engine: the note that explains its mark, and what screen readers read. */
export const FACT_INFERRED_COPY: { item: Bilingual; label: Bilingual } = {
  item: b("footnote.inferred.item"),
  label: b("footnote.inferred.label"),
};

export const REVENUE_MODEL_COPY: Record<RevenueModel, Bilingual> = {
  subscription: b("revenueModel.subscription"),
  one_time: b("revenueModel.one_time"),
  usage_based: b("revenueModel.usage_based"),
  digital_products: b("revenueModel.digital_products"),
  advertising: b("revenueModel.advertising"),
  sponsorship: b("revenueModel.sponsorship"),
  affiliate: b("revenueModel.affiliate"),
  marketplace_fee: b("revenueModel.marketplace_fee"),
  services: b("revenueModel.services"),
  product_sales: b("revenueModel.product_sales"),
  enterprise_contract: b("revenueModel.enterprise_contract"),
  other: b("revenueModel.other"),
};

/** Revenue models as they read inside a sentence: all but the first in a list. */
export const REVENUE_MODEL_INLINE: Record<RevenueModel, Bilingual> = {
  subscription: b("revenueModel.subscription.inline"),
  one_time: b("revenueModel.one_time.inline"),
  usage_based: b("revenueModel.usage_based.inline"),
  digital_products: b("revenueModel.digital_products.inline"),
  advertising: b("revenueModel.advertising.inline"),
  sponsorship: b("revenueModel.sponsorship.inline"),
  affiliate: b("revenueModel.affiliate.inline"),
  marketplace_fee: b("revenueModel.marketplace_fee.inline"),
  services: b("revenueModel.services.inline"),
  product_sales: b("revenueModel.product_sales.inline"),
  enterprise_contract: b("revenueModel.enterprise_contract.inline"),
  other: b("revenueModel.other.inline"),
};

/** What follows an amount of revenue: per month, per year, or the total so far. */
export const PERIOD_COPY: Record<Exclude<RevenueAmount["period"], "once">, Bilingual> = {
  month: b("period.month"),
  year: b("period.year"),
  cumulative: b("period.cumulative"),
};

export const KEY_NUMBER_COPY: Record<KeyNumberKey, Bilingual> = {
  monthly_visits: b("keyNumber.monthly_visits"),
  launch: b("keyNumber.launch"),
  team_size: b("keyNumber.team_size"),
  funding: b("keyNumber.funding"),
};

/** Kinds of sources in the source list. Collected data has no entry there. */
const VISIBILITY_COPY: Record<Exclude<Source["visibility"], "desk" | null>, Bilingual> = {
  public: b("visibility.public"),
  signed_in: b("visibility.signed_in"),
  archive: b("visibility.archive"),
};

/** What a source is, in words. Empty when nobody said, and for a kind this page does not know. */
export function visibilityName(visibility: Source["visibility"], locale: ReportLocale): string {
  const copy: Partial<Record<string, Bilingual>> = VISIBILITY_COPY;
  return copy[visibility ?? ""]?.[locale] ?? "";
}

/** Word in front of a number. Exact ones have none. */
export const QUALIFIER_COPY: Record<Qualifier, Bilingual> = {
  exact: b("qualifier.exact"),
  about: b("qualifier.about"),
  at_least: b("qualifier.at_least"),
  over: b("qualifier.over"),
  under: b("qualifier.under"),
  up_to: b("qualifier.up_to"),
};

/** Levels in the verdict column of a table, best first. */
export const VERDICT_COPY: Record<VerdictLevel, Bilingual> = {
  strong: b("verdict.strong"),
  partial: b("verdict.partial"),
  weak: b("verdict.weak"),
  none: b("verdict.none"),
  stopped: b("verdict.stopped"),
  not_tried: b("verdict.not_tried"),
};

/** Whether a claim held up when it was checked. */
export const CHECK_COPY: Record<CheckResult, Bilingual> = {
  match: b("check.match"),
  mismatch: b("check.mismatch"),
  untested: b("check.untested"),
};

/** How the text of a source was checked, in reports a reader's own agent wrote. */
export const EVIDENCE_CHECK_COPY: Record<EvidenceCheck, Bilingual> = {
  verified: b("Quote checked word for word on the page"),
  host_quoted_unverified: b("Quoted by your AI, not checked"),
  observation: b("Tested by your AI"),
  collected: b("Collected by Quiet Winners"),
};

/**
 * Name of a traffic channel. `X_organic` and `X_paid` are parts of channel X. A channel without a
 * message gets its key, with spaces and a capital.
 */
export function channelName(key: string, locale: ReportLocale): string {
  const id = `channel.${key}`;
  if (isReportMessage(id)) return reportText(locale)(id);
  const text = key.replace(/_/g, " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Kinds of key moments. */
export const TIMELINE_KIND_COPY: Record<ReportDocument["timeline"][number]["kind"], Bilingual> = {
  identity: b("timelineKind.identity"),
  product: b("timelineKind.product"),
  deal: b("timelineKind.deal"),
  growth: b("timelineKind.growth"),
  public: b("timelineKind.public"),
};

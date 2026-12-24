// View model of a report page. Components read only this shape: hosts map their own stored
// reports or teardowns onto it, and fields a source does not have stay empty.

import type { Lang, UiLocale } from "./lib/langs.js";

export type { Lang, UiLocale };

export type FactStatus = "verified" | "self_reported" | "estimated" | "not_found";
export type TrafficTrend = "growing" | "stable" | "declining";
export type FundingStage =
  | "bootstrapped"
  | "angel"
  | "seed"
  | "pre_a"
  | "series_a_plus"
  | "acquired"
  | "parent_company"
  | "other";
export type Qualifier = "exact" | "about" | "at_least" | "over" | "under" | "up_to";
export type ScoreSentinel = "undetermined" | "not_applicable";
export type ChapterKey = "overview" | "demand" | "growth" | "entry" | "playbook" | "build";
export type RevenueStatus = "verified" | "self_reported" | "estimated" | "not_found" | "not_monetized";
export type RevenueModel =
  | "subscription"
  | "one_time"
  | "usage_based"
  | "digital_products"
  | "advertising"
  | "sponsorship"
  | "affiliate"
  | "marketplace_fee"
  | "services"
  | "product_sales"
  | "enterprise_contract"
  | "other";
export type PricingEntryKind = "subscription" | "usage" | "one_time" | "contact_sales" | "none";
export type DependencyKind =
  | "search"
  | "social_platform"
  | "app_store"
  | "marketplace"
  | "paid_ads"
  | "ai_model"
  | "partner"
  | "key_person"
  | "other";
/** Sections with a role get a fixed heading; the section's own headline becomes the line below it. */
export type SectionRole =
  | "worth_borrowing"
  | "not_worth_borrowing"
  | "other_ideas"
  | "entry"
  | "starter_prompt"
  | "build_process"
  | "hard_parts"
  | "first_users";

export type Unit =
  | "number"
  | "people"
  | "visits_per_month"
  | "percent"
  | "percentage_points"
  | "multiple"
  | "milliseconds"
  | "seconds"
  | "minutes"
  | "hours"
  | "days"
  | "months"
  | "years"
  | "age"
  | "megabytes"
  | "gigabytes"
  | "currency_amount";
export type Per =
  | "second"
  | "minute"
  | "hour"
  | "day"
  | "month"
  | "year"
  | "once"
  | "each"
  | "thousand"
  | "million"
  | "million_chars"
  | "million_tokens";
export type FigureStatus = "verified" | "self_reported" | "estimated";
export type CompareTo = "previous_month" | "previous_year" | "launch" | "date";
export type VerdictLevel = "strong" | "partial" | "weak" | "none" | "stopped" | "not_tried";
export type CheckResult = "match" | "mismatch" | "untested";
export type ContrastRelation =
  | "claim_vs_record"
  | "promise_vs_terms"
  | "for_vs_against"
  | "can_vs_cannot"
  | "option_vs_option";
export type CalcOp = "+" | "-" | "*" | "/";
export type PlanRowKind = "work" | "wait" | "gate";

export type TrafficBlockId = "traffic-block";
export type SeoBlockId = "seo-panel";
export type ClusterBlockId = "cluster-panel";
export type AdsBlockId = "ads-panel";
export type ProductBlockId = "product-panel";
export type DataBlockId = TrafficBlockId | SeoBlockId | ClusterBlockId | AdsBlockId | ProductBlockId;

export interface ReportDocument {
  domain: string;
  /** Content language, as a language code (`en`, `zh-Hans`). */
  language: string;
  /** Research date, `YYYY-MM-DD`. */
  run_date: string;
  title: string;
  tagline: string;
  opening_hook: string;
  product_brief: ProductBrief;
  verdict: Verdict;
  pattern: GrowthPattern;
  /** Conclusions on one page, for reports that open with them. */
  one_pager?: OnePager;
  parts: Chapter[];
  /** Revenue estimates that figures and the revenue fact point at with `estimate_ref`. */
  estimates: Readonly<Record<string, ReportEstimate>>;
  sources: Source[];
  /** Section each data block is drawn in. */
  block_placements: Readonly<Record<string, { part: ChapterKey; section: string }>>;
  risks: Risk[];
  stats: TrafficStats;
  product_panel: ProductPanel;
  channel_panel: ChannelPanel;
  timeline: TimelineEvent[];
  data_blocks: Readonly<Record<string, DataBlock>>;
  /** Id of the section whose chapter opens with the timeline. */
  history_section: string;
  /** Save details, for reports a reader's own agent wrote. */
  saved?: SavedDetails;
  /** What the research behind the report left out. */
  gaps?: ReportGaps;
}

export interface DataBlock {
  refs: string[];
  /** Conclusion in the block's title. Without one the block carries the fixed title of its kind. */
  title?: string;
  /** A line below the block. */
  takeaway?: string;
}

export interface SavedDetails {
  /** `YYYY-MM-DD` */
  date: string;
}

export interface ReportGaps {
  /** Research items nobody covered, by name in the report's language. */
  missing: string[];
  /** Research items whose data could not be retrieved, named the same way. That is not "looked and found nothing". */
  failed: string[];
  /** Research items whose answer was out of date when the report was saved, named the same way. */
  expired: string[];
  /** The product was not tried out, because the agent had no browser. */
  untested: boolean;
}

export interface GrowthPattern {
  /** How sure the report is that this is what drove the growth. */
  growth_verified: "yes" | "likely" | "no" | "undeterminable";
  primary: {
    key: string;
    variant: string;
    /** The growth engine in a short line for readers. */
    definition: string;
    validated_at: string | null;
  };
}

/** The one-page summary. A text that is missing is empty, and the page leaves it out. */
export interface OnePager {
  headline: string;
  /** What the site is, for someone who has never heard of it. Printed under the title. */
  intro: string;
  how_it_grew: string;
  what_it_earns: string;
  build_your_own: string;
}

export interface ProductBrief {
  narrative_md: string;
  refs: string[];
}

export interface Verdict {
  scale_label: string;
  key_numbers: {
    monthly_visits: TrafficFact;
    launch: LaunchFact;
    team_size: TeamSizeFact;
    funding: FundingFact;
  };
  scorecard: Scorecard;
  /** Time from launch to clear traction, shown when the launch date is unknown. */
  traction?: TractionFact;
  revenue: RevenueFact;
  pricing: PricingFact;
  top_dependency: DependencyFact;
}

export interface TrafficFact {
  status: FactStatus;
  visits: number | null;
  /** Upper end, when the figure is a range. */
  visits_high?: number | null;
  qualifier?: Qualifier;
  trend: TrafficTrend | null;
  as_of: string | null;
  basis: string;
  refs: string[];
}

export interface LaunchFact {
  date: string | null;
  refs: string[];
}

export interface TractionFact {
  status: FactStatus;
  time: TimeSpan | null;
  as_of: string | null;
  basis: string;
  refs: string[];
}

export interface TimeSpan {
  value: number;
  /** Upper end, when the time is a range. */
  high?: number | null;
  unit: "days" | "weeks" | "months" | "years";
  qualifier?: Qualifier;
}

export interface TeamSizeFact {
  status: FactStatus;
  people: PeopleRange | null;
  /** The report's own words for the size of the team, shown instead of a count. */
  text?: string;
  as_of: string | null;
  basis: string;
  refs: string[];
}

export interface PeopleRange {
  min: number;
  max: number | null;
  about: boolean;
}

export interface FundingFact {
  status: FactStatus;
  stage: FundingStage | null;
  amount: FundingAmount | null;
  /** The report's own words, for funding that is not told as a stage. */
  text?: string;
  as_of: string | null;
  basis: string;
  refs: string[];
}

export interface FundingAmount {
  value: number;
  currency: string;
  qualifier: Qualifier;
}

export type ScoreKey =
  | "demand_validation"
  | "growth_validation"
  | "entry_room"
  | "playbook_learnability"
  | "build_ease";

/** Dimensions nobody scored are left out. */
export type Scorecard = Partial<Record<ScoreKey, Score>>;

export interface Score {
  level: string;
  rank: number | null;
  sentinel: ScoreSentinel | null;
  basis: string;
  refs: string[];
  part: ChapterKey;
  /** One rank per scoring pass, null where a pass gave no rank. */
  samples: (number | null)[];
}

export interface RevenueFact {
  status: RevenueStatus;
  models: RevenueModel[];
  amount: RevenueAmount | null;
  basis: string;
  refs: string[];
  estimate_ref?: string;
}

export interface RevenueAmount {
  value: number;
  /** Upper end, when the amount is a range. */
  high?: number | null;
  qualifier?: Qualifier;
  currency: string;
  period: "month" | "year" | "once" | "cumulative";
  as_of: string;
}

export interface PricingFact {
  status: FactStatus;
  free_plan: boolean | null;
  entry_kind: PricingEntryKind | null;
  entry_price: PriceAmount | null;
  as_of: string | null;
  basis: string;
  refs: string[];
}

export interface PriceAmount {
  value: number;
  currency: string;
  period: "month" | "year" | "once";
}

export interface DependencyFact {
  status: FactStatus;
  target: string;
  kind: DependencyKind | null;
  exposure: string;
  basis: string;
  refs: string[];
}

export interface ReportEstimate {
  /** Evidence behind the estimate that readers can open. */
  refs: readonly string[];
}

export interface Chapter {
  id: ChapterKey;
  /** Name of a chapter outside the standard six, which have fixed names. */
  name?: string;
  title: string;
  sections: Section[];
}

export interface Section {
  id: string;
  headline: string;
  role?: SectionRole;
  narrative_md: string;
  figures: Figure[];
  takeaway: string;
}

export type Figure =
  | Screenshot
  | Quotes
  | Kpis
  | Bars
  | Table
  | Line
  | Share
  | Change
  | ProbeLog
  | Contrast
  | Calc
  | Media
  | BuildPlan;

interface FigureBase {
  fig_id: string;
  title: string;
  figure_no?: string;
  /** A line below the figure. */
  takeaway?: string;
}

export interface Screenshot extends FigureBase {
  type: "screenshot";
  source: string[];
  asset: ScreenshotAsset;
}

export interface ScreenshotAsset {
  path: string;
  width: number;
  height: number;
  url: string;
  caption: string;
  alt: string;
  observed_at: string;
  scope: string;
}

export interface Quotes extends FigureBase {
  type: "quotes";
  items: QuoteItem[];
}

export interface QuoteItem {
  text: string;
  source: string[];
  speaker?: string;
  date?: string;
  site?: string;
  post?: QuotePost;
}

export interface QuotePost {
  platform:
    | "x"
    | "reddit"
    | "hacker_news"
    | "linkedin"
    | "youtube"
    | "product_hunt"
    | "app_store"
    | "web";
  author_name?: string;
  author_handle?: string;
  avatar?: PostImage;
  verified?: boolean;
  followers?: number;
  community?: string;
  community_icon?: PostImage;
  title?: string;
  metrics?: PostMetrics;
  counted_at?: string;
}

export interface PostImage {
  path: string;
}

export interface PostMetrics {
  likes?: number;
  reposts?: number;
  replies?: number;
  views?: number;
  score?: number;
  comments?: number;
  rating?: number;
}

export interface Kpis extends FigureBase {
  type: "kpis";
  items: KpiItem[];
  total?: KpiItem;
  note?: string;
}

export interface KpiItem {
  label: string;
  value: number;
  value_high?: number;
  unit: Unit;
  per?: Per;
  currency?: string;
  qualifier: Qualifier;
  status: FigureStatus;
  delta?: Delta;
  as_of?: string;
  estimate_ref?: string;
  source: string[];
}

export interface Delta {
  value: number;
  unit: Unit;
  per?: Per;
  compare_to: CompareTo;
  since?: string;
}

export interface Bars extends FigureBase {
  type: "bars";
  unit: Unit;
  per?: Per;
  currency?: string;
  order: "value" | "given";
  items: BarItem[];
}

export interface BarItem {
  label: string;
  value: number;
  value_high?: number;
  qualifier: Qualifier;
  status: FigureStatus;
  caveat?: string;
  highlight?: boolean;
  as_of?: string;
  estimate_ref?: string;
  source: string[];
}

export interface Table extends FigureBase {
  type: "table";
  columns: string[];
  rows: string[][];
  row_sources: string[][];
  source: string[];
  /**
   * Cells with somebody's words as they stand, by row and column; the others are Markdown. The page
   * works them out from the draft, and no stored figure has them.
   */
  quoted?: [row: number, column: number][];
  /** Sources of single cells, where the draft names them. `row_sources` has them as well. */
  cell_sources?: [row: number, column: number, sources: string[]][];
  verdict_column?: number;
  verdict_levels?: VerdictLevel[];
  highlight_row?: number;
  steps?: boolean;
  checks?: CheckResult[];
  row_groups?: string[];
}

export interface Line extends FigureBase {
  type: "line";
  unit: Unit;
  per?: Per;
  currency?: string;
  status: FigureStatus;
  /** The last point covers an unfinished period. */
  partial_last: boolean;
  step?: boolean;
  items: LinePoint[];
  claims?: LineClaim[];
  source: string[];
  align_with?: string;
}

export interface LinePoint {
  x: string;
  y: number;
  label?: string;
}

export interface LineClaim {
  x: string;
  y: number;
  label: string;
  source: string[];
}

export interface Share extends FigureBase {
  type: "share";
  status: FigureStatus;
  as_of?: string;
  items: ShareItem[];
}

export interface ShareItem {
  label: string;
  share: number;
  source: string[];
}

export interface Change extends FigureBase {
  type: "change";
  before_label: string;
  after_label: string;
  items: ChangeItem[];
}

export interface ChangeItem {
  label: string;
  before: number;
  before_high?: number;
  before_qualifier: Qualifier;
  after: number;
  after_high?: number;
  after_qualifier: Qualifier;
  unit: Unit;
  per?: Per;
  currency?: string;
  status: FigureStatus;
  source: string[];
}

export interface ProbeLog extends FigureBase {
  type: "probe_log";
  items: { query: string; platform: string; result: string; source: string[] }[];
  source: string[];
}

export interface Contrast extends FigureBase {
  type: "bull_bear";
  relation: ContrastRelation;
  for_label: string;
  against_label: string;
  for: ContrastPoint[];
  against: ContrastPoint[];
  /** Points that answer each other, by position in `for` and `against`. */
  pairs?: { for: number; against: number[]; check?: CheckResult }[];
}

export interface ContrastPoint {
  point: string;
  source: string[];
}

export interface Calc extends FigureBase {
  type: "calc";
  rows: CalcRow[];
}

export interface CalcRow {
  name: string;
  terms: CalcTerm[];
  ops: CalcOp[];
  result: CalcResult;
}

export interface CalcTerm {
  label: string;
  value: number;
  unit: Unit;
  per?: Per;
  currency?: string;
  qualifier: Qualifier;
  status: FigureStatus;
  source: string[];
}

export interface CalcResult {
  label: string;
  value: number;
  unit: Unit;
  per?: Per;
  currency?: string;
  qualifier: Qualifier;
}

export interface Media extends FigureBase {
  type: "media";
  source: string[];
  asset: ProductAsset;
}

export interface ProductAsset {
  kind: "image" | "audio" | "video" | "file";
  path: string;
  content_type: string;
  name: string;
  bytes: number;
  url: string;
  caption: string;
  observed_at: string;
  scope: string;
  preview: { path: string } | null;
  excerpt: string;
  duration_seconds: number | null;
}

export interface BuildPlan extends FigureBase {
  type: "build_plan";
  rows: PlanRow[];
  not_in_first: string[];
}

export interface PlanRow {
  text: string;
  kind: PlanRowKind;
  time?: PlanSpan;
  condition?: string;
  source: string[];
}

export interface PlanSpan {
  low: number;
  high: number;
  unit: "hours" | "days" | "months";
}

export interface Source {
  id: string;
  evidence_ref: string;
  /**
   * `signed_in` only shows after signing in to the site. `desk` has no page to open; numbers lead to
   * pages, so it goes without one. Null when nobody said what it is.
   */
  visibility: "public" | "signed_in" | "archive" | "desk" | null;
  /** What readers see. */
  name: string;
  url: string | null;
  fetched_at: string;
  /** When a post or review was written, where that comes with the source. */
  published_at?: string | null;
  /** A line about this source in the report's language. */
  summary?: string;
}

export interface Risk {
  sources: string[];
  body: string;
  label: string;
  part: ChapterKey;
}

export interface TimelineEvent {
  date: string;
  event: string;
  kind: "identity" | "product" | "deal" | "growth" | "public";
  phase: string;
  timing_note: string;
  sources: string[];
}

export interface TrafficStats {
  as_of?: string;
  traffic_trend?: TrafficMonth[];
  traffic_channels?: TrafficChannel[] | null;
  geo?: TrafficCountry[];
}

export interface TrafficMonth {
  month: string;
  visits: number;
}

export interface TrafficChannel {
  channel: string;
  share: number;
}

export interface TrafficCountry {
  country: string;
  share: number;
}

export interface ProductPanel {
  site_screenshots?: SiteScreenshot[];
  apps?: StoreApp[];
  notes?: { kind: string }[];
}

export interface SiteScreenshot {
  page: string;
  url: string;
  path: string;
  as_of?: string;
  signed_in?: boolean;
}

export interface StoreApp {
  store: "appstore" | "play";
  url: string;
  status: string;
  evidence_refs: Readonly<Record<string, string>>;
  name?: string;
  seller?: string;
  genre?: string;
  category_code?: string;
  content_rating?: string;
  rating?: number | null;
  rating_count?: number | null;
  reviews_count?: number | null;
  installs?: string;
  installs_min?: number | null;
  real_installs?: number | null;
  histogram?: Readonly<Record<string, number>>;
  price?: string;
  price_amount?: number | null;
  currency?: string;
  in_app_purchases?: string[];
  in_app_purchase_items?: StoreInAppPurchase[];
  in_app_purchase_range?: { low: number; high: number } | null;
  version?: string;
  updated?: string;
  released?: string;
  versions_count?: number | null;
  privacy?: string[];
  privacy_entries?: StorePrivacyEntry[];
  data_safety?: StoreDataSafety[];
  reviews_fetched?: number;
  review_ratings?: Readonly<Record<string, number>>;
  reviews_date_min?: string;
  reviews_date_max?: string;
  icon?: StoreImage | null;
  screenshots?: StoreImage[];
  screenshots_total?: number;
}

export interface StoreInAppPurchase {
  name: string;
  price: string;
  amount: number | null;
}

export interface StorePrivacyEntry {
  type: "Data Used to Track You" | "Data Linked to You" | "Data Not Linked to You";
  purpose: string | null;
  category: string;
  types: string[];
}

export interface StoreDataSafety {
  headline: string;
  detail: string;
}

export interface StoreImage {
  path: string;
  url?: string;
}

export interface ChannelPanel {
  seo?: SeoPanel | null;
  clusters?: ClusterCard[];
  ads?: { meta?: AdsNetwork; google?: AdsNetwork; tiktok?: AdsNetwork };
}

export interface SeoPanel {
  status: string;
  organic_keywords: number | null;
  organic_etv: number | null;
  listed_keywords: number;
  listed_etv: number | null;
  listed_brand_etv: number | null;
  total_keywords: number | null;
  markets?: SeoMarket[];
  terms?: SeoTerm[];
  terms_month?: string | null;
  brand_share?: number | null;
  brand_share_lower_bound?: boolean;
  top_keywords: SeoKeyword[];
  serp: SerpCheck[];
  serp_market?: { country: string; language: string };
  backlinks: { backlinks: number | null; referring_domains: number | null } | null;
}

export interface SeoMarket {
  country: string;
  language: string;
  keywords: number | null;
  etv: number | null;
}

export interface SeoTerm {
  keyword: string;
  share: number;
  brand: boolean;
  countries: string[];
}

export interface SeoKeyword {
  keyword: string;
  search_volume?: number | null;
  rank?: number | null;
  etv: number | null;
  brand: boolean;
  country?: string;
  language?: string;
}

export interface SerpCheck {
  term: string;
  kind: "brand" | "category";
  rank: number | null;
  top_domains: string[];
}

export interface ClusterCard {
  template: string;
  pages: number;
  pages_lower_bound: boolean;
  title_pattern: string;
  ranked_keywords: number | null;
  etv_keywords: number | null;
  etv: number | null;
  lastmod_min: string;
  lastmod_max: string;
  sample_similarity: number | null;
  noindex: boolean | null;
}

export interface AdsNetwork {
  status: string;
  advertiser: string;
  total: number;
  listed: number;
  capped: boolean;
  active_total: number | null;
  inactive_total: number | null;
  sample_active: number;
  first_seen: string;
  last_seen: string;
  sample_complete: boolean;
  creatives: AdCreative[];
}

export interface AdCreative {
  media_kind: "image" | "video" | "";
  preview_path: string;
  video_path: string;
  youtube_id: string;
  text: string;
  start_date: string;
  end_date: string;
  active: boolean | null;
  also_inactive: boolean;
  evidence_ref: string;
}

/** Original text behind a source, shown when a reader opens it. */
export interface ReportEvidence {
  kind: "quote" | "observation";
  quote: string | null;
  quote_lang: string | null;
  verbatim: boolean;
  title: string | null;
  author: string | null;
  url: string | null;
  published_at: string | null;
  as_of: string | null;
  lookup_status: "not_found" | "unavailable" | null;
  operator_relation: "affiliated" | "none_found" | null;
  /**
   * Whether the service gathered it itself, for reports a reader's own agent wrote: the rest is from
   * that agent. Left out of other reports.
   */
  collected?: boolean;
}

export interface ReportRevision {
  id: string;
  at: string;
  note: string;
  note_lang: Lang;
}

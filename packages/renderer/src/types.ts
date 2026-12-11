// Public TypeScript contracts for @quietwinners/renderer.
// Preserves compatibility with Quiet Winners report contracts, teardowns, and local viewer models.

export type Locale = string;

export type UnitCode =
  | "usd"
  | "eur"
  | "gbp"
  | "cny"
  | "jpy"
  | "cad"
  | "aud"
  | "krw"
  | "inr"
  | "brl"
  | "pct"
  | "count"
  | "visits"
  | "users"
  | "downloads"
  | "reviews"
  | "keywords"
  | "backlinks"
  | "pages"
  | "days"
  | "weeks"
  | "months"
  | "years"
  | "hours"
  | "minutes"
  | "seconds"
  | "ms"
  | "stars"
  | "ratio"
  | "rank"
  | "score"
  | "mb"
  | "gb";

export type PerCode =
  | "month"
  | "year"
  | "week"
  | "day"
  | "user"
  | "seat"
  | "page"
  | "visit"
  | "click"
  | "request"
  | "order"
  | "item"
  | "site"
  | "team"
  | "1k"
  | "10k";

export type Qualifier = "approx" | "lt" | "gt" | "lte" | "gte" | "plus";

export type RevenueStatus = "found" | "estimated" | "unverified" | "not_found";

export type FigureStatus =
  | "verified"
  | "self_reported"
  | "estimated"
  | "unverified"
  | "mixed"
  | "not_found";

export type VerdictLevel = "pass" | "warn" | "fail" | "info";
export type CheckResult = "ok" | "fail" | "block" | "timeout";
export type ContrastRelation = "supports" | "contradicts" | "refines" | "mixed";

export type ScoreKey = "replication" | "traffic" | "monetization" | "defensibility" | "market";
export type ScoreSentinel = "not_found";
export type Score = number | ScoreSentinel;

export type ChapterKey =
  | "overview"
  | "what_it_does"
  | "growth"
  | "monetization"
  | "moat"
  | "verdict"
  | "deep_dive"
  | "methodology";

export type DataBlockId =
  | "traffic-block"
  | "seo-panel"
  | "cluster-panel"
  | "ads-panel"
  | "product-panel";

export interface Source {
  id: string;
  title: string;
  url: string | null;
  type: string;
  date?: string | null;
  quote?: string | null;
  archiveUrl?: string | null;
  archiveDate?: string | null;
  source?: string | null;
}

export interface FigureBase {
  id: string;
  title: string;
  caption?: string | null;
  refs?: readonly string[];
}

export interface ScreenshotFigure extends FigureBase {
  kind: "screenshot";
  path: string;
  alt: string;
  capturedAt?: string;
  url?: string;
}

export interface MediaFigure extends FigureBase {
  kind: "media";
  items: readonly {
    path: string;
    alt: string;
    label?: string;
    caption?: string;
    aspect?: "wide" | "tall" | "square";
    capturedAt?: string;
    url?: string;
    refs?: readonly string[];
  }[];
}

export interface QuotesFigure extends FigureBase {
  kind: "quotes";
  quotes: readonly {
    text: string;
    author?: string;
    role?: string;
    source?: string;
    date?: string;
    url?: string;
    rating?: number;
    likes?: number;
    replies?: number;
    reposts?: number;
    views?: number;
    refs?: readonly string[];
  }[];
}

export interface KpiItem {
  label: string;
  value?: number | null;
  low?: number | null;
  high?: number | null;
  text?: string | null;
  unit?: UnitCode | string | null;
  per?: PerCode | string | null;
  qualifier?: Qualifier | null;
  delta?: number | null;
  deltaText?: string | null;
  status?: FigureStatus | null;
  asOf?: string | null;
  note?: string | null;
  refs?: readonly string[];
}

export interface KpisFigure extends FigureBase {
  kind: "kpis";
  items: readonly KpiItem[];
}

export interface BarItem {
  label: string;
  value?: number | null;
  low?: number | null;
  high?: number | null;
  text?: string | null;
  unit?: UnitCode | string | null;
  per?: PerCode | string | null;
  qualifier?: Qualifier | null;
  note?: string | null;
  highlight?: boolean;
  refs?: readonly string[];
}

export interface BarsFigure extends FigureBase {
  kind: "bars";
  unit?: UnitCode | string | null;
  per?: PerCode | string | null;
  orientation?: "horizontal" | "vertical";
  items: readonly BarItem[];
}

export interface TableRow {
  label: string;
  values: readonly (string | number | null | undefined)[];
  verdict?: VerdictLevel;
  step?: string;
  group?: string;
  note?: string;
  highlight?: boolean;
  refs?: readonly string[];
}

export interface TableFigure extends FigureBase {
  kind: "table";
  columns: readonly string[];
  rows: readonly TableRow[];
  summary?: string | null;
}

export interface LineSeries {
  name: string;
  points: readonly {
    x: string;
    y: number | null;
    note?: string;
    refs?: readonly string[];
  }[];
  unit?: UnitCode | string | null;
  per?: PerCode | string | null;
  refs?: readonly string[];
}

export interface LineFigure extends FigureBase {
  kind: "line";
  unit?: UnitCode | string | null;
  per?: PerCode | string | null;
  series: readonly LineSeries[];
}

export interface ShareSlice {
  label: string;
  value: number;
  note?: string;
  highlight?: boolean;
  refs?: readonly string[];
}

export interface ShareFigure extends FigureBase {
  kind: "share";
  unit?: UnitCode | string | null;
  total?: number | null;
  slices: readonly ShareSlice[];
}

export interface ChangeItem {
  label: string;
  before: number;
  after: number;
  unit?: UnitCode | string | null;
  per?: PerCode | string | null;
  note?: string;
  refs?: readonly string[];
}

export interface ChangeFigure extends FigureBase {
  kind: "change";
  unit?: UnitCode | string | null;
  per?: PerCode | string | null;
  beforeLabel?: string;
  afterLabel?: string;
  items: readonly ChangeItem[];
}

export interface ProbeLogFigure extends FigureBase {
  kind: "probe_log";
  checks: readonly {
    label: string;
    target?: string;
    result: CheckResult;
    status?: number | string;
    latencyMs?: number;
    note?: string;
    refs?: readonly string[];
  }[];
}

export interface ContrastFigure extends FigureBase {
  kind: "contrast";
  leftLabel?: string;
  rightLabel?: string;
  pairs: readonly {
    topic?: string;
    left: string;
    right: string;
    relation?: ContrastRelation;
    refs?: readonly string[];
  }[];
}

export interface CalcFigure extends FigureBase {
  kind: "calc";
  formula?: string;
  inputs: readonly {
    label: string;
    value?: number | null;
    low?: number | null;
    high?: number | null;
    text?: string | null;
    unit?: UnitCode | string | null;
    per?: PerCode | string | null;
    qualifier?: Qualifier | null;
    note?: string;
    refs?: readonly string[];
  }[];
  ops?: readonly string[];
  result: {
    label: string;
    value?: number | null;
    low?: number | null;
    high?: number | null;
    text?: string | null;
    unit?: UnitCode | string | null;
    per?: PerCode | string | null;
    qualifier?: Qualifier | null;
    note?: string;
    refs?: readonly string[];
  };
}

export interface BuildPlanPhase {
  label: string;
  start?: number;
  duration?: number;
  low?: number;
  high?: number;
  unit?: "days" | "weeks" | "months";
  owner?: string;
  deliverable?: string;
  note?: string;
  refs?: readonly string[];
}

export interface BuildPlanFigure extends FigureBase {
  kind: "build_plan";
  unit?: "days" | "weeks" | "months";
  total?: {
    low?: number;
    high?: number;
    value?: number;
    unit?: "days" | "weeks" | "months";
  };
  phases: readonly BuildPlanPhase[];
}

export interface BullBearFigure extends FigureBase {
  kind: "bull_bear";
  bullTitle?: string;
  bearTitle?: string;
  bull: readonly {
    title?: string;
    text: string;
    refs?: readonly string[];
  }[];
  bear: readonly {
    title?: string;
    text: string;
    refs?: readonly string[];
  }[];
  pairs?: readonly {
    topic?: string;
    bull: string;
    bear: string;
    refs?: readonly string[];
  }[];
}

export type Figure =
  | ScreenshotFigure
  | MediaFigure
  | QuotesFigure
  | KpisFigure
  | BarsFigure
  | TableFigure
  | LineFigure
  | ShareFigure
  | ChangeFigure
  | ProbeLogFigure
  | ContrastFigure
  | CalcFigure
  | BuildPlanFigure
  | BullBearFigure;

export type FigureKind = Figure["kind"];

// ---------------------------------------------------------------------------
// Data Blocks (Traffic, SEO, Clusters, Ads, Product)
// ---------------------------------------------------------------------------

export interface TrafficMonthlyPoint {
  date: string;
  visits: number | null;
}

export interface TrafficChannelShare {
  direct?: number | null;
  search?: number | null;
  social?: number | null;
  referrals?: number | null;
  mail?: number | null;
  paid?: number | null;
  display?: number | null;
}

export interface TrafficGeoEntry {
  country: string;
  code?: string;
  share: number;
}

export interface TrafficData {
  domain: string;
  asOf?: string | null;
  monthlyVisits?: number | null;
  monthly?: readonly TrafficMonthlyPoint[];
  channels?: TrafficChannelShare | null;
  countries?: readonly TrafficGeoEntry[];
  engagement?: {
    bounceRate?: number | null;
    pagesPerVisit?: number | null;
    avgVisitDuration?: number | null;
  } | null;
  rank?: {
    global?: number | null;
    country?: number | null;
    countryCode?: string | null;
    category?: number | null;
    categoryName?: string | null;
  } | null;
  summary?: string | null;
  refs?: readonly string[];
}

export interface SeoTermItem {
  term: string;
  share?: number | null;
  volume?: number | null;
  position?: number | null;
  branded?: boolean;
  countries?: readonly string[];
  url?: string | null;
  refs?: readonly string[];
}

export interface SeoMarketEntry {
  country: string;
  code?: string;
  share?: number | null;
  traffic?: number | null;
  keywords?: number | null;
}

export interface SeoPanel {
  asOf?: string | null;
  organicTraffic?: number | null;
  organicKeywords?: number | null;
  brandShare?: number | null;
  nonBrandShare?: number | null;
  domainRating?: number | null;
  backlinks?: number | null;
  referringDomains?: number | null;
  terms?: readonly SeoTermItem[];
  keywords?: readonly SeoTermItem[];
  markets?: readonly SeoMarketEntry[];
  summary?: string | null;
  refs?: readonly string[];
}

export interface ClusterCard {
  name: string;
  share?: number | null;
  traffic?: number | null;
  keywords?: number | null;
  pages?: number | null;
  intent?: string | null;
  example?: string | null;
  exampleUrl?: string | null;
  sampleTerms?: readonly string[];
  refs?: readonly string[];
}

export interface ClusterPanel {
  asOf?: string | null;
  totalPages?: number | null;
  totalKeywords?: number | null;
  clusters: readonly ClusterCard[];
  summary?: string | null;
  refs?: readonly string[];
}

export interface AdsNetwork {
  network: "meta" | "google" | "tiktok" | "linkedin" | "reddit" | "x" | string;
  active: boolean | null;
  count?: number | null;
  activeCount?: number | null;
  since?: string | null;
  lastSeen?: string | null;
  formats?: readonly string[];
  regions?: readonly string[];
  note?: string | null;
  url?: string | null;
  refs?: readonly string[];
}

export interface AdsPanel {
  asOf?: string | null;
  networks: readonly AdsNetwork[];
  summary?: string | null;
  refs?: readonly string[];
}

export interface StoreApp {
  store: "ios" | "android" | "chrome" | "shopify" | "mac" | "windows" | "steam" | string;
  name: string;
  status?: "found" | "active" | "delisted" | "unverified" | "not_found" | string;
  url?: string | null;
  icon?: string | null;
  developer?: string | null;
  rating?: number | null;
  ratingCount?: number | null;
  ratingDistribution?: readonly number[];
  installs?: string | number | null;
  price?: string | number | null;
  currency?: string | null;
  inAppPurchases?: readonly { label?: string; price: string | number }[];
  genre?: string | null;
  contentRating?: string | null;
  version?: string | null;
  releasedAt?: string | null;
  updatedAt?: string | null;
  sizeBytes?: number | null;
  languages?: readonly string[];
  privacy?: readonly {
    category: string;
    purposes?: readonly string[];
    items?: readonly string[];
  }[];
  dataSafety?: {
    shared?: readonly string[];
    collected?: readonly string[];
    encrypted?: boolean | null;
    deletable?: boolean | null;
  } | null;
  screenshots?: readonly { path: string; alt?: string }[];
  note?: string | null;
  refs?: readonly string[];
}

export interface ProductMediaItem {
  kind?: "image" | "video" | "youtube";
  path: string;
  alt: string;
  label?: string;
  caption?: string;
  aspect?: "wide" | "tall" | "square";
  url?: string | null;
  capturedAt?: string | null;
  removed?: boolean;
  refs?: readonly string[];
}

export interface ProductPanel {
  asOf?: string | null;
  name?: string | null;
  tagline?: string | null;
  category?: string | null;
  pricingModel?: string | null;
  platforms?: readonly string[];
  media?: readonly ProductMediaItem[];
  stores?: readonly StoreApp[];
  highlights?: readonly string[];
  summary?: string | null;
  refs?: readonly string[];
}

export interface DataBlockEnvelope<T = unknown> {
  status?: "ok" | "empty" | "not_found" | "error" | string;
  data?: T | null;
  fetchedAt?: string | null;
  refs?: readonly string[];
}

export interface TeardownDataBlocks {
  "traffic-block"?: TrafficData | DataBlockEnvelope<TrafficData> | null;
  "seo-panel"?: SeoPanel | DataBlockEnvelope<SeoPanel> | null;
  "cluster-panel"?: ClusterPanel | DataBlockEnvelope<ClusterPanel> | null;
  "ads-panel"?: AdsPanel | DataBlockEnvelope<AdsPanel> | null;
  "product-panel"?: ProductPanel | DataBlockEnvelope<ProductPanel> | null;
  [key: string]: unknown;
}

// ---------------------------------------------------------------------------
// Teardown Report Document (matches site MyTeardown & local saved teardown)
// ---------------------------------------------------------------------------

export interface ResolvedValue {
  ref: string;
  display: string;
  value: unknown;
  claim_type: "verified" | "self_reported" | "estimated" | null;
  source: string;
}

export interface TeardownFigureCell {
  ref?: string;
  text?: string;
  value?: number;
}

export interface TeardownFigureRow {
  label: string;
  cells: readonly TeardownFigureCell[];
  verdict?: VerdictLevel | string;
  result?: CheckResult | string;
  step?: string;
  group?: string;
  note?: string;
}

export interface TeardownFigure {
  id: string;
  figure_no?: string;
  chapter: string;
  kind:
    | FigureKind
    | "data_block"
    | string;
  title: string;
  takeaway?: string | null;
  caption?: string | null;
  block?: DataBlockId | string;
  columns?: readonly string[];
  rows?: readonly TeardownFigureRow[];
  relation?: ContrastRelation | string;
  ops?: readonly string[];
  refs?: readonly string[];
  result?: {
    label: string;
    unit?: string;
    value?: number | null;
    text?: string | null;
  };
  /** Optional native Figure payload when figure is already materialized. */
  figure?: Figure | null;
  resolved?: {
    cells?: ReadonlyArray<ReadonlyArray<ResolvedValue | null>>;
    refs?: ReadonlyArray<
      ResolvedValue & {
        rows?: ReadonlyArray<{ label: string; display: string }>;
      }
    >;
  };
  /** Optional fields when figure embeds native contract keys directly. */
  items?: readonly unknown[];
  quotes?: readonly unknown[];
  series?: readonly unknown[];
  slices?: readonly unknown[];
  checks?: readonly unknown[];
  pairs?: readonly unknown[];
  inputs?: readonly unknown[];
  phases?: readonly unknown[];
  bull?: readonly unknown[];
  bear?: readonly unknown[];
  path?: string;
  alt?: string;
  unit?: string | null;
  per?: string | null;
  orientation?: "horizontal" | "vertical";
  beforeLabel?: string;
  afterLabel?: string;
  leftLabel?: string;
  rightLabel?: string;
  bullTitle?: string;
  bearTitle?: string;
  formula?: string;
  total?: unknown;
  summary?: string | null;
  capturedAt?: string;
  url?: string;
}

export interface TeardownSection {
  heading: string;
  body: string;
  takeaway?: string | null;
}

export interface TeardownChapter {
  key: ChapterKey | string;
  title: string;
  subtitle?: string | null;
  sections: readonly TeardownSection[];
}

export interface TeardownOnePager {
  headline: string;
  why_it_grew: string;
  channels: string;
  revenue: string;
  time_to_build: string;
  main_risk: string;
}

export interface TeardownEvidence {
  id: string;
  title?: string | null;
  url?: string | null;
  source?: string | null;
  type?: string | null;
  date?: string | null;
  as_of?: string | null;
  quote?: string | null;
  excerpt?: string | null;
  archive_url?: string | null;
  archive_date?: string | null;
  claim_type?: "verified" | "self_reported" | "estimated" | null;
}

export interface TeardownCoverage {
  answered: number;
  total: number;
  not_found?: number;
  gaps?: readonly {
    question: string;
    title?: string;
    reason?: string;
    status?: string;
  }[];
  missing?: readonly string[];
}

export interface TeardownKeyFacts {
  revenue?: {
    value?: number | null;
    low?: number | null;
    high?: number | null;
    unit?: string | null;
    per?: string | null;
    status?: RevenueStatus | FigureStatus | null;
    text?: string | null;
    as_of?: string | null;
    refs?: readonly string[];
  } | null;
  visits?: {
    value?: number | null;
    change?: number | null;
    spark?: readonly (number | null)[];
    as_of?: string | null;
    refs?: readonly string[];
  } | null;
  time_to_traction?: {
    value?: number | null;
    unit?: string | null;
    text?: string | null;
    note?: string | null;
    refs?: readonly string[];
  } | null;
  engine?: {
    primary?: string | null;
    secondary?: readonly string[];
    label?: string | null;
    note?: string | null;
    refs?: readonly string[];
  } | null;
  dependency?: {
    value?: number | null;
    channel?: string | null;
    text?: string | null;
    note?: string | null;
    refs?: readonly string[];
  } | null;
  build_time?: {
    low?: number | null;
    high?: number | null;
    value?: number | null;
    unit?: string | null;
    text?: string | null;
    note?: string | null;
    refs?: readonly string[];
  } | null;
}

export interface TeardownScorecard {
  composite?: number | null;
  scores: Partial<Record<ScoreKey, Score | { score: Score; note?: string; refs?: readonly string[] }>>;
  notes?: Partial<Record<ScoreKey, string>>;
  summary?: string | null;
  refs?: readonly string[];
}

export interface TeardownData {
  id: string;
  site: string;
  host?: string;
  title?: string | null;
  tagline?: string | null;
  language?: string;
  created_at?: string;
  updated_at?: string;
  plan_id?: string | null;
  one_pager?: TeardownOnePager | null;
  key_facts?: TeardownKeyFacts | null;
  scorecard?: TeardownScorecard | null;
  chapters: readonly TeardownChapter[];
  figures?: readonly TeardownFigure[];
  data_blocks?: TeardownDataBlocks | null;
  evidence?: readonly TeardownEvidence[];
  coverage?: TeardownCoverage | null;
}

export interface TeardownItem {
  id: string;
  site: string;
  title?: string | null;
  headline?: string | null;
  language?: string;
  created_at: string;
  chapter_count?: number;
  figure_count?: number;
  href?: string;
}

// ---------------------------------------------------------------------------
// Local Viewer Models (Dashboard & Site Research)
// ---------------------------------------------------------------------------

export interface ConnectionStatus {
  connected: boolean;
  label?: string;
  account?: string | null;
  serverUrl?: string | null;
  credits?: number | null;
}

export interface DashboardSiteSummary {
  site: string;
  host?: string;
  findingCount: number;
  freshCount?: number;
  staleCount?: number;
  teardownCount: number;
  updatedAt?: string | null;
  href?: string;
  tags?: readonly string[];
}

export interface DashboardData {
  title?: string;
  subtitle?: string;
  connection?: ConnectionStatus | null;
  sites: readonly DashboardSiteSummary[];
  teardowns: readonly TeardownItem[];
  generatedAt?: string;
}

export interface SiteResearchEvidence {
  id: string;
  title?: string | null;
  url?: string | null;
  source?: string | null;
  date?: string | null;
  excerpt?: string | null;
  layer?: "official" | "local";
}

export interface SiteResearchFinding {
  id?: string;
  unit: string;
  unitTitle?: string;
  question: string;
  questionTitle?: string;
  layer: "official" | "local";
  status: "answered" | "not_found" | "estimated" | "unverified" | "pending" | string;
  freshness: "fresh" | "expiring" | "stale" | "unknown";
  freshUntil?: string | null;
  asOf?: string | null;
  value?: unknown;
  displayValue?: string | null;
  statement?: string | null;
  claimType?: "verified" | "self_reported" | "estimated" | null;
  evidenceIds?: readonly string[];
  updatedAt?: string | null;
}

export interface SiteResearchPlanSummary {
  id: string;
  preset?: string | null;
  status: string;
  createdAt?: string | null;
  questionCount?: number;
  answeredCount?: number;
}

export interface SiteResearchData {
  site: string;
  host?: string;
  title?: string;
  connection?: ConnectionStatus | null;
  findings: readonly SiteResearchFinding[];
  evidence: readonly SiteResearchEvidence[];
  plans?: readonly SiteResearchPlanSummary[];
  teardowns?: readonly TeardownItem[];
  dashboardHref?: string;
  generatedAt?: string;
}

export interface ViewerRenderOptions {
  locale?: string;
  title?: string;
  theme?: "light" | "dark" | "auto";
  backHref?: string;
  backLabel?: string;
  exportHref?: string;
  siteResearchHref?: string;
  messages?: Record<string, string>;
  mediaUrl?: (path: string) => string | null;
  faviconUrl?: (host: string) => string | null;
  inlineCss?: string;
  cspImgSrc?: string;
}

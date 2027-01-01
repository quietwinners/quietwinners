// Public TypeScript contracts for shared pure presentational workspace components.
// Components are framework-agnostic and accept optional slots for host-specific actions and notices.

import type {
  PlaybookAppliesTo,
  PlaybookAtAGlance,
  PlaybookCaseReport,
  PlaybookConditions,
  PlaybookContent,
  PlaybookEntryKind,
  PlaybookKnowledgeStatus,
  PlaybookTagGroupId,
  StoredPlaybookMyNotes,
} from "@quietwinners/core/browser";
import type { ReactNode } from "react";

import type { WorkspaceFormatters } from "./format.js";

export type WorkspaceSourceLayer = "official" | "your_ai" | "local" | "ai" | "empty";

export interface WorkspaceEvidenceRef {
  id?: string;
  ref?: string;
  label: string;
  url?: string | null;
  source?: string | null;
  asOf?: string | null;
  excerpt?: string | null;
}

export type MatrixCellAsyncStatus = "idle" | "running" | "fresh" | "failed_refunded";

export type MatrixColumnType =
  | "traffic"
  | "seo"
  | "pricing"
  | "ads"
  | "team"
  | "tech"
  | "reviews"
  | "metric"
  | "analysis"
  | "custom";

export type ComparisonMatrixViewMode = "now" | "change";

export interface ComparisonMatrixColumn {
  key: string;
  label: string;
  /** Optional column group heading (e.g. "Traffic", "Pricing", "SEO", "Backlinks", "Ads"). */
  group?: string | null;
  columnType?: MatrixColumnType;
  /** Optional reference month (YYYY-MM) displayed in the column header. */
  period?: string | null;
  /** True when the column has an active scheduled tracking check. */
  watchActive?: boolean;
  /** Optional short cadence label next to the active dot (e.g. "4x/mo"). */
  watchFrequencyLabel?: string | null;
  /** Optional helper tooltip shown on hover. */
  description?: string | null;
}

export interface ComparisonMatrixCell {
  question?: string;
  layer: WorkspaceSourceLayer;
  display?: string | null;
  /** Optional numeric value formatted with formatters when display is omitted. */
  numericValue?: number | null;
  numericKind?: "number" | "currency" | "percent";
  currency?: string;
  /** Fact period (YYYY-MM). */
  period?: string | null;
  /** Optional numeric trend series rendered as a 48px inline SVG sparkline. */
  sparkline?: readonly (number | null)[];
  /** Relative 0..1 ratio within the column for the 3px subtle bottom data bar. */
  relativeRatio?: number | null;
  /** Marks this cell as having a recent material change (renders a subtle coral indicator dot). */
  hasRecentChange?: boolean;
  /** Optional accessible label for the recent-change indicator dot. */
  recentChangeLabel?: string | null;
  /** Optional explicit delta text displayed in "change" view mode. */
  changeDisplay?: string | null;
  /** Optional semantic tone for changeDisplay. */
  changeTone?: "positive" | "negative" | "neutral";
  /** 4-state async refresh status for cell-level feedback. */
  cellStatus?: MatrixCellAsyncStatus;
  /** Optional status label override for running/fresh/failed states. */
  statusNote?: string | null;
  /** Evidence references supporting this cell. */
  evidence?: readonly WorkspaceEvidenceRef[];
}

export interface SiteRiskIndicator {
  tone: "risk" | "pending" | "info";
  label: string;
}

export interface ComparisonMatrixRow {
  host: string;
  slug?: string | null;
  title?: string | null;
  href?: string | null;
  /** Marks this row as the pinned baseline reference site ("You"). */
  isOwnSite?: boolean;
  disposition?: string | null;
  riskIndicator?: SiteRiskIndicator | null;
  cells: Readonly<Record<string, ComparisonMatrixCell | undefined>>;
}

export interface ComparisonDispositionTab {
  id: string;
  label: string;
  count?: number;
}

export interface ComparisonColumnPreset {
  id: string;
  label: string;
  columns: readonly string[];
}

export interface SiteLiveMetricItem {
  id: string;
  label: string;
  value: string;
  delta?: string | null;
  deltaTone?: "positive" | "negative" | "neutral";
  period?: string | null;
  source?: Exclude<WorkspaceSourceLayer, "empty">;
  sparkline?: readonly (number | null)[];
  evidence?: readonly WorkspaceEvidenceRef[];
}

export interface SiteLiveFindingItem {
  id: string;
  question: string;
  label: string;
  summary: string;
  /** Optional section heading for grouping observations in the spec sheet. */
  section?: string | null;
  source: Exclude<WorkspaceSourceLayer, "empty">;
  period?: string | null;
  displayValue?: string | null;
  evidence: readonly WorkspaceEvidenceRef[];
}

export type SiteAttributionTier = "confirmed" | "likely" | "possible";

export interface SiteOperatorItem {
  name: string;
  tier: SiteAttributionTier;
  summary?: string | null;
  period?: string | null;
  href?: string | null;
  evidence: readonly WorkspaceEvidenceRef[];
}

export interface SiteLiveSummaryInsight {
  id?: string;
  heading?: string;
  body: string;
  period?: string | null;
  evidence?: readonly WorkspaceEvidenceRef[];
}

export interface SiteLiveCardSiteMeta {
  host: string;
  displayHost?: string | null;
  slug?: string | null;
  title?: string | null;
  summary?: string | null;
  category?: string | null;
  period?: string | null;
}

export interface PlaybookStatsData {
  /** Explicit cutoff month (YYYY-MM). */
  period: string;
  /** Candidate pool denominator (e.g. 13000). */
  candidateDenominator: number;
  adoptedCount: number;
  /** 0..1 ratio by default (or 0..100 when statsScale="percent"). */
  adoptedBoardRate: number;
  nonAdoptedBoardRate: number;
  trackGrowingPct?: number | null;
  trackCrashPct?: number | null;
  trackRecoveryPct?: number | null;
}

export interface PlaybookTagData {
  key: string;
  label: string;
  groupId?: PlaybookTagGroupId | null;
}

export interface PlaybookRelatedData {
  title: string;
  summary?: string | null;
  tags?: readonly PlaybookTagData[];
}

export interface PlaybookLockedRelatedData {
  id: string;
  title: string;
  href: string;
}

export interface PlaybookSummaryData {
  id: string;
  slug: string;
  title: string;
  summary: string;
  version?: number | null;
  source?: "official" | "local";
  href?: string | null;
  tags?: readonly PlaybookTagData[];
  customTags?: readonly string[];
  conditions?: PlaybookConditions | null;
  risingSitesCount?: number | null;
  latestStats?: PlaybookStatsData | null;
  entryKind?: PlaybookEntryKind | null;
  knowledgeStatus?: PlaybookKnowledgeStatus | null;
  /** The entry's own sentence on where its evidence comes from. */
  basis?: string | null;
  isSample?: boolean;
  stepsCount?: number | null;
  examplesCount?: number | null;
  /** Optional scannable triage metadata shown in editorial header even before unlock. */
  atAGlance?: PlaybookAtAGlance | null;
  /** Optional ISO date/timestamp of latest update for quiet header trigger. */
  updatedAt?: string | null;
}

export type PlaybookSummaryItem = PlaybookSummaryData;

export type PlaybookExampleRole = "benchmark" | "crash" | "recovery" | "hosted_teardown";

export interface PlaybookExampleData {
  period: string;
  host: string;
  href?: string | null;
  role: PlaybookExampleRole;
  summary?: string | null;
  detail?: Readonly<Record<string, unknown>>;
  evidenceRefs?: readonly WorkspaceEvidenceRef[];
}

export interface PlaybookDetailData {
  /** Unified structured playbook content (v3). */
  content?: PlaybookContent | null;
  /** Optional regional applicability metadata (markets, languages). */
  appliesTo?: PlaybookAppliesTo | null;
  /** Optional derived Markdown body. */
  bodyMarkdown?: string | null;
  /** Flat Markdown/list fields supported when structured `content` is omitted. */
  mechanismMd?: string | null;
  prerequisites?: readonly string[];
  steps?: readonly { title: string; detailMd: string }[];
  boundaries?: readonly string[];
  risksMd?: string | null;
  examples?: readonly PlaybookExampleData[];
  /** Reports the reader can open behind cases that rest on our own research. */
  caseReports?: readonly PlaybookCaseReport[];
  /** Optional user-owned personal and project-specific notes rendered alongside steps and runs. */
  myNotes?: readonly StoredPlaybookMyNotes[] | null;
}

export interface StructuredPricingDiffRow {
  plan: string;
  before: string | null;
  after: string | null;
  changeKind?: "added" | "removed" | "increased" | "decreased" | "changed" | "unchanged";
}

export interface StructuredPricingDiff {
  headline?: string | null;
  currency?: string | null;
  rows: readonly StructuredPricingDiffRow[];
}

export type TimelinePricingVariantKind =
  | "suspected_ab_test"
  | "regional_or_variant_pricing"
  | (string & {});

export interface SiteTimelineItem {
  id: string;
  host: string;
  siteHref?: string | null;
  /** Forward-extensible diff type; unknown strings render a graceful neutral update card. */
  diffType: string;
  questionOrMetric?: string | null;
  /** Fact period (YYYY-MM). */
  period: string;
  /** Optional ISO timestamp compared deterministically against lastVisitAt. */
  occurredAt?: string | null;
  /** Explicit marker indicating this item is newer than the last-visit divider. */
  isNewAfterDivider?: boolean;
  summary: string;
  beforeText?: string | null;
  afterText?: string | null;
  /** Distinguishes suspected_ab_test vs regional_or_variant_pricing for pricing_variants_detected. */
  variantKind?: TimelinePricingVariantKind | null;
  /** Optional 3-column structured pricing comparison table (Plan | Before | After). */
  structuredDiff?: StructuredPricingDiff | null;
  /** Objective event-level analysis. */
  objectiveInsight?: string | null;
  /** Context-specific takeaway rendered in a visually distinct block. */
  contextTakeaway?: string | null;
  source?: Exclude<WorkspaceSourceLayer, "empty">;
  archived?: boolean;
  projectTag?: { name: string; color?: string | null } | null;
  /** Optional compact delta text (e.g. "+34%", "-18%") shown in observatory layout. */
  delta?: string | null;
  /** Optional semantic tone for compact delta text. */
  deltaTone?: "positive" | "negative" | "neutral";
  /** Optional numeric series rendered as an inline sparkline in observatory layout. */
  sparkline?: readonly (number | null)[];
  /** Optional pre-formatted timestamp label (e.g. "2d ago") for compact rows. */
  timestampLabel?: string | null;
  evidence?: readonly WorkspaceEvidenceRef[];
}

export type WorkspaceInspectPayload =
  | {
      kind: "matrix_cell";
      host: string;
      columnKey: string;
      cell?: ComparisonMatrixCell;
      row: ComparisonMatrixRow;
    }
  | {
      kind: "matrix_row";
      host: string;
      row: ComparisonMatrixRow;
    }
  | {
      kind: "live_metric";
      host: string;
      metric: SiteLiveMetricItem;
    }
  | {
      kind: "live_finding";
      host: string;
      finding: SiteLiveFindingItem;
    }
  | {
      kind: "live_operator";
      host: string;
      operator: SiteOperatorItem;
    }
  | {
      kind: "playbook_example";
      playbookSlug: string;
      example: PlaybookExampleData;
    }
  | {
      kind: "timeline_item";
      item: SiteTimelineItem;
    }
  | {
      kind: "evidence";
      ref: WorkspaceEvidenceRef;
      contextId?: string;
    };

export interface WorkspacePeekPayload {
  kind: "site" | "cell" | "finding" | "playbook";
  host?: string;
  slug?: string | null;
  title?: string;
  summary?: string | null;
  columnKey?: string;
  period?: string | null;
}

export interface ComparisonMatrixTableProps {
  columns: readonly ComparisonMatrixColumn[];
  rows: readonly ComparisonMatrixRow[];
  /** Controlled comparison mode ("now" shows current values; "change" emphasizes 3-month deltas). */
  viewMode?: ComparisonMatrixViewMode;
  /** Initial uncontrolled comparison mode (defaults to "now"). */
  defaultViewMode?: ComparisonMatrixViewMode;
  onViewModeChange?: (mode: ComparisonMatrixViewMode) => void;
  /** Set to false to hide the built-in Now / 3-month change toggle. */
  showViewModeToggle?: boolean;
  dispositionTabs?: readonly ComparisonDispositionTab[];
  activeDisposition?: string;
  onDispositionChange?: (dispositionId: string) => void;
  columnPresets?: readonly ComparisonColumnPreset[];
  activePresetId?: string;
  onPresetChange?: (presetId: string) => void;
  onInspect?: (payload: WorkspaceInspectPayload) => void;
  onPeek?: (payload: WorkspacePeekPayload) => void;
  toolbarSlot?: ReactNode;
  headerActionSlot?: (column: ComparisonMatrixColumn) => ReactNode;
  cellActionSlot?: (context: {
    row: ComparisonMatrixRow;
    column: ComparisonMatrixColumn;
    cell?: ComparisonMatrixCell;
  }) => ReactNode;
  rowHoverActionsSlot?: (row: ComparisonMatrixRow) => ReactNode;
  sharedWatchBadgeSlot?: (row: ComparisonMatrixRow) => ReactNode;
  libraryMatchBannerSlot?: ReactNode;
  actionBridgeSlot?: ReactNode;
  accessNoticeSlot?: ReactNode;
  emptySlot?: ReactNode;
  formatters?: Partial<WorkspaceFormatters>;
  className?: string;
}

export interface SiteLiveCardGridProps {
  site: SiteLiveCardSiteMeta;
  metrics?: readonly SiteLiveMetricItem[];
  findings: readonly SiteLiveFindingItem[];
  summaryInsights?: readonly SiteLiveSummaryInsight[];
  recentChanges?: readonly SiteTimelineItem[];
  operators?: readonly SiteOperatorItem[];
  privateFindings?: readonly SiteLiveFindingItem[];
  showPrivateSection?: boolean;
  onInspect?: (payload: WorkspaceInspectPayload) => void;
  onPeek?: (payload: WorkspacePeekPayload) => void;
  headerMetaSlot?: ReactNode;
  cellActionSlot?: (finding: SiteLiveFindingItem) => ReactNode;
  sharedWatchBadgeSlot?: ReactNode;
  actionBridgeSlot?: ReactNode;
  accessNoticeSlot?: ReactNode;
  changesNoticeSlot?: ReactNode;
  formatters?: Partial<WorkspaceFormatters>;
  className?: string;
}

export interface PlaybookCardViewProps {
  mode?: "list" | "detail";
  items?: readonly PlaybookSummaryData[];
  layout?: "list" | "grid";
  playbook?: PlaybookSummaryData | null;
  detail?: PlaybookDetailData | null;
  statsScale?: "ratio" | "percent";
  backHref?: string | null;
  backLabel?: string | null;
  filterBarSlot?: ReactNode;
  emptySlot?: ReactNode;
  itemHref?: (item: PlaybookSummaryData) => string;
  itemBadgeSlot?: (item: PlaybookSummaryData) => ReactNode;
  /** Right-aligned action slot for list rows (e.g. buttons the host adds to each row). */
  itemActionsSlot?: (item: PlaybookSummaryData) => ReactNode;
  relatedHref?: (playbookId: string) => string | null | undefined;
  /** Resolves what to show for a related playbook. Entries that resolve to nothing stay hidden. */
  relatedPlaybook?: (playbookId: string) => PlaybookRelatedData | null | undefined;
  /** Locked related playbooks shown by title and link only (no summary or relation note). */
  lockedRelated?: readonly PlaybookLockedRelatedData[];
  /** Shown under the related playbooks. The section stays for it when none of them can be shown. */
  relatedNoteSlot?: ReactNode;
  onSelectPlaybook?: (item: PlaybookSummaryData) => void;
  onInspect?: (payload: WorkspaceInspectPayload) => void;
  onPeek?: (payload: WorkspacePeekPayload) => void;
  headerActionsSlot?: ReactNode;
  statusSelectorSlot?: ReactNode;
  actionBridgeSlot?: ReactNode;
  accessNoticeSlot?: ReactNode;
  /** Optional leading navigation element in the top bar (e.g. host-provided back link). */
  railTopSlot?: ReactNode;
  /** Optional extra card/metadata rendered above the detail sections. */
  sidebarExtraSlot?: ReactNode;
  /** Hide the top navigation and action bar (e.g. when embedded in a side-peek drawer with its own sticky header). */
  hideTopLine?: boolean;
  /** Heading level used for the detail card title (defaults to 1; use 2 inside drawers to avoid duplicate H1s). */
  headingLevel?: 1 | 2;
  /** Optional ISO date/timestamp for the quiet version/updated header line. */
  updatedAt?: string | null;
  /** Optional inline action button rendered in the private My Runs header (e.g. Log run). */
  myRunsActionSlot?: ReactNode;
  /** Indicates private playbook detail mode (e.g. shows My Runs strip when slot/runs exist). */
  isPrivate?: boolean;
  /** Optional personal and project-specific notes (overrides `detail.myNotes` when supplied). */
  myNotes?: readonly StoredPlaybookMyNotes[] | null;
  formatters?: Partial<WorkspaceFormatters>;
  className?: string;
}

export type SiteTimelineLayout = "split" | "list" | "default" | "observatory";

export interface TimelineOverflowAction {
  id: string;
  label: string;
  onSelect: (item: SiteTimelineItem) => void;
  disabled?: boolean;
  tone?: "default" | "danger";
}

export interface SiteTimelineFeedProps {
  items: readonly SiteTimelineItem[];
  layout?: SiteTimelineLayout;
  selectedId?: string | null;
  defaultSelectedId?: string | null;
  onSelect?: (id: string, item: SiteTimelineItem) => void;
  lastVisitAt?: string | null;
  collapseLowPriorityPromos?: boolean;
  onInspect?: (payload: WorkspaceInspectPayload) => void;
  topAlertSlot?: ReactNode;
  filterBarSlot?: ReactNode;
  /** Primary action slot rendered beside subtle feedback actions. */
  primaryActionSlot?: (item: SiteTimelineItem) => ReactNode;
  /** Subtle "Not relevant" action callback rendered alongside the primary action. */
  onMarkIrrelevant?: (item: SiteTimelineItem) => void;
  /** Optional custom label for the subtle "Not relevant" action. */
  irrelevantLabel?: string;
  /** Low-frequency secondary actions grouped behind an accessible overflow menu trigger. */
  secondaryActions?: (item: SiteTimelineItem) => readonly TimelineOverflowAction[];
  /** Optional custom content slot inside the accessible overflow menu. */
  overflowActionsSlot?: (item: SiteTimelineItem) => ReactNode;
  itemActionSlot?: (item: SiteTimelineItem) => ReactNode;
  actionBridgeSlot?: ReactNode | ((item: SiteTimelineItem) => ReactNode);
  accessNoticeSlot?: ReactNode;
  emptySlot?: ReactNode;
  formatters?: Partial<WorkspaceFormatters>;
  className?: string;
}

import type {
  BudgetTier,
  OfficialByokProviderId,
  PlaybookAppliesTo,
  PlaybookAuditReport,
  PlaybookContent,
  PlaybookStatus,
  ProjectExclusions,
  ProjectLogType,
  ProjectStage,
  RedactedProvidersStatus,
  SiteDispositionStatus,
  WatchFrequency,
  WatchItemKind,
  WatchTargetType,
} from "@quietwinners/core/browser";
import type {
  PlaybookDetailData,
  PlaybookSummaryData,
  SiteLiveFindingItem,
  SiteLiveMetricItem,
  SiteTimelineItem,
  WorkspaceEvidenceRef,
} from "@quietwinners/renderer";

export const PROJECT_ACCENT_COLORS = [
  { id: "coral", label: "Coral", hex: "#ea580c" },
  { id: "sky", label: "Sky", hex: "#0284c7" },
  { id: "violet", label: "Violet", hex: "#783afb" },
  { id: "rose", label: "Rose", hex: "#db2777" },
  { id: "amber", label: "Amber", hex: "#b45309" },
] as const;

export interface AuthStatusPayload {
  authRequired: boolean;
  authenticated: boolean;
  mode: "loopback" | "remote";
}

export interface ConnectionSummary {
  connected: boolean;
  label: string;
  apiUrl: string;
}

export interface MatrixSnapshotCellPayload {
  question: string;
  status: "available" | "missing";
  by: "official" | "you" | null;
  statement: string | null;
  value: unknown;
  as_of: string | null;
}

export interface MatrixSnapshotRowPayload {
  site: string;
  is_self: boolean;
  disposition: SiteDispositionStatus | null;
  cells: MatrixSnapshotCellPayload[];
}

export interface MatrixSnapshotPayload {
  columns: string[];
  rows: MatrixSnapshotRowPayload[];
}

export interface ProjectDispositionRecord {
  site: string;
  status: SiteDispositionStatus;
  reason: string | null;
  updated_at: string;
}

export interface ProjectLogRecord {
  log_id: string;
  log_type: ProjectLogType;
  playbook_id: string | null;
  playbook_status: PlaybookStatus | null;
  site: string | null;
  note: string;
  source: string;
  created_at: string;
}

export interface ProjectRecord {
  project_id: string;
  name: string;
  my_domain: string | null;
  pitch: string | null;
  stage: ProjectStage | null;
  markets: string[];
  languages: string[];
  budget_tier: BudgetTier | null;
  channels: string[];
  exclusions: ProjectExclusions;
  matrix_columns: string[];
  status: "active" | "frozen" | "archived";
  base_version: number;
  updated_at: string;
  updated_via: string;
  dispositions: ProjectDispositionRecord[];
  recent_logs: ProjectLogRecord[];
  context_packet: {
    text: string;
    approx_tokens: number;
    updated_at: string;
    updated_via: string;
  };
  matrix_snapshot?: MatrixSnapshotPayload | null;
}

export interface SiteSummaryItem {
  host: string;
  findingsCount: number;
  evidenceCount: number;
  teardownsCount: number;
  latestActivityAt: string | null;
  latestTeardownId: string | null;
}

export interface TeardownSummaryItem {
  id: string;
  host: string;
  planId: string;
  mode: string | null;
  language: string;
  headline: string;
  chapterCount: number;
  figureCount: number;
  createdAt: string;
}

export interface SiteReferenceBadge {
  projectId: string;
  projectName: string;
  status: SiteDispositionStatus;
}

export interface BootstrapPayload {
  connection: ConnectionSummary;
  schemaVersion: number;
  dbPath: string;
  playbooksDir: string;
  authRequired: boolean;
  projects: ProjectRecord[];
  projectColors: Record<string, string>;
  activeProjectId: string | null;
  sites: SiteSummaryItem[];
  teardowns: TeardownSummaryItem[];
  referencesByHost: Record<string, SiteReferenceBadge[]>;
  playbooksCount: number;
  watchesCount: number;
  diffsCount: number;
}

export interface SiteDetailPayload {
  host: string;
  canonicalHost: string;
  findings: SiteLiveFindingItem[];
  metrics: SiteLiveMetricItem[];
  evidence: WorkspaceEvidenceRef[];
  diffs: SiteTimelineItem[];
  teardowns: TeardownSummaryItem[];
  plans: Array<{
    id: string;
    mode: string | null;
    status: string;
    createdAt: string;
    questionCount: number;
  }>;
  watch: {
    watchId: string;
    status: string;
    accountPinned: boolean;
    projectIds: string[];
  } | null;
  referencedBy: SiteReferenceBadge[];
}

export interface LocalPlaybooksListPayload {
  playbooksDir: string;
  items: PlaybookSummaryData[];
  audit: PlaybookAuditReport | null;
}

export interface LocalPlaybookDetailPayload {
  playbook: PlaybookSummaryData;
  detail: PlaybookDetailData;
  content: PlaybookContent;
  appliesTo: PlaybookAppliesTo;
  baseVersion: number;
  location: string | null;
}

export interface WatchListRecord {
  watch_id: string;
  target_type: WatchTargetType;
  target_key: string;
  account_pinned: boolean;
  project_ids: string[];
  status: string;
  stopped_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface WatchItemRecord {
  watch_item_id: string;
  watch_id: string;
  site: string;
  item_kind: WatchItemKind;
  question: string;
  frequency: WatchFrequency;
  account_pinned: boolean;
  project_ids: string[];
  estimated_monthly_credits?: number;
  status: string;
}

export interface WatchMuteRuleRecord {
  rule_id: string;
  scope: "account" | "project";
  project_id: string | null;
  scope_json: {
    host?: string;
    diff_type?: string;
    question?: string;
    min_impact_score?: number;
  };
  created_at: string;
}

export interface WatchlistPayload {
  storage: "local" | "hosted";
  limits: {
    max_sites: number;
    active_sites: number;
    cooldown_sites: number;
    cooldown_days: number;
    next_slot_available_at: string | null;
  };
  operator_slots?: {
    max_operators: number;
    active_operators: number;
    cooldown_operators: number;
    cooldown_days: number;
    next_slot_available_at: string | null;
  } | null;
  watches: WatchListRecord[];
  watch_items: WatchItemRecord[];
  mute_rules: WatchMuteRuleRecord[];
  monthly_usage: {
    estimated_monthly_credits: number;
    spent_this_month_credits: number;
  };
  updates: SiteTimelineItem[];
  lastVisitedAt: string | null;
  note: string;
}

export interface ByokProviderStatusItem {
  id: OfficialByokProviderId;
  displayName: string;
  envVar: string;
  enabled: boolean;
  configured: boolean;
  source: "env" | "config" | "disabled" | "none";
  baseUrl: string | null;
}

export interface SettingsPayload {
  cloud: {
    connected: boolean;
    enabled: boolean;
    apiUrl: string;
    tokenSource: "env" | "config" | "none";
    tokenConfigured: boolean;
    storedTokenConfigured?: boolean;
    envTokenNotice?: string | null;
  };
  monthlyUsage: {
    estimatedMonthlyCredits: number;
    spentThisMonthCredits: number;
    activeWatches: number;
    activeWatchItems: number;
    note: string;
  };
  providers: RedactedProvidersStatus;
  byokDetails: ByokProviderStatusItem[];
  storage: {
    dbPath: string;
    schemaVersion: number;
    playbooksDir: string;
    providersConfigPath: string;
  };
}

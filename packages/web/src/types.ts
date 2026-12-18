import type {
  OfficialByokProviderId,
  PlaybookAppliesTo,
  PlaybookAuditReport,
  PlaybookContent,
  PlaybookStatus,
  ProjectLogType,
  RedactedProvidersStatus,
  SiteDispositionStatus,
} from "@quietwinners/core/browser";
import type {
  PlaybookDetailData,
  PlaybookRelatedData,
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
  /** Names of the local playbooks this one links to, by id. */
  related?: Record<string, PlaybookRelatedData>;
  content: PlaybookContent;
  appliesTo: PlaybookAppliesTo;
  baseVersion: number;
  location: string | null;
}

export interface ByokProviderStatusItem {
  id: OfficialByokProviderId;
  displayName: string;
  envVar: string;
  enabled: boolean;
  configured: boolean;
  source: "env" | "config" | "disabled" | "none";
  baseUrl: string | null;
  /** Where to create the key (set for the Quiet Winners data key). */
  keyUrl?: string;
}

export interface SettingsPayload {
  providers: RedactedProvidersStatus;
  byokDetails: ByokProviderStatusItem[];
  storage: {
    dbPath: string;
    schemaVersion: number;
    playbooksDir: string;
    providersConfigPath: string;
  };
}

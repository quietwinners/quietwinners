// Data of the plain viewer pages: the dashboard and the research on one site.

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
  messages?: Record<string, string>;
  inlineCss?: string;
  cspImgSrc?: string;
}

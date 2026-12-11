// Pure project memory types and normalization shared across runtimes.
export {
  buildProjectContextPacket,
  CONTEXT_PACKET_TOKEN_BUDGET,
  estimateApproxTokens,
  formatProjectContextMarkdown,
  trimContextPackToBudget,
  type BuildContextPacketOptions,
  type StoredProjectPlaybookState,
} from "./contextPack.js";

export type ProjectStage = "exploring" | "pre_launch" | "launched" | "scaling";
export type BudgetTier = "bootstrapped" | "low" | "medium" | "high";
export type SiteDispositionStatus = "core_rival" | "reference" | "dismissed" | "due_diligence";
export type PlaybookStatus = "considering" | "testing" | "working" | "dropped";
export type ProjectLogType = "playbook_status" | "launch_change" | "decision_note";
export type ProjectSource = "user_ui" | "ai_via_mcp" | "local_cli";
export type ProjectStatus = "active" | "frozen" | "archived";

export interface ProjectExclusions {
  business_models?: string[];
  channels?: string[];
  site_types?: string[];
  notes?: string[];
}

export interface StoredProject {
  id: string;
  name: string;
  myDomain: string | null;
  pitch: string | null;
  stage: ProjectStage | null;
  markets: string[];
  languages: string[];
  budgetTier: BudgetTier | null;
  channels: string[];
  exclusions: ProjectExclusions;
  matrixColumns: string[];
  status: ProjectStatus;
  baseVersion: number;
  createdAt: string;
  updatedAt: string;
  updatedVia: string;
}

export interface StoredProjectDisposition {
  projectId: string;
  host: string;
  status: SiteDispositionStatus;
  reason: string | null;
  updatedAt: string;
}

export interface StoredProjectLog {
  id: string;
  projectId: string;
  logType: ProjectLogType;
  playbookId: string | null;
  playbookStatus: PlaybookStatus | null;
  host: string | null;
  note: string;
  source: ProjectSource;
  createdAt: string;
}

export interface ProjectContextPacket {
  text: string;
  approx_tokens: number;
  updated_at: string;
  updated_via: string;
}

export const DEFAULT_MATRIX_COLUMNS: readonly string[] = [
  "traffic.visits",
  "engine.primary",
  "pricing.plans",
  "revenue.estimate",
];

export const DEFAULT_PROJECT_LOGS_RETENTION = 200;

function cleanStringList(items?: readonly string[] | null): string[] {
  if (!Array.isArray(items)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of items) {
    const trimmed = String(raw).trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

export function normalizeExclusions(input?: ProjectExclusions | null): ProjectExclusions {
  if (!input) return {};
  const businessModels = cleanStringList(input.business_models);
  const channels = cleanStringList(input.channels);
  const siteTypes = cleanStringList(input.site_types);
  const notes = cleanStringList(input.notes);
  return {
    ...(businessModels.length ? { business_models: businessModels } : {}),
    ...(channels.length ? { channels } : {}),
    ...(siteTypes.length ? { site_types: siteTypes } : {}),
    ...(notes.length ? { notes } : {}),
  };
}

// Pure project memory types and normalization shared across runtimes.
import { type McpNextStep, nextStep } from "./outcome.js";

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
export type ProjectSource = "user_ui" | "ai_via_mcp";
export type ProjectStatus = "active" | "frozen" | "archived";

export interface StoredProject {
  id: string;
  name: string;
  myDomain: string | null;
  pitch: string | null;
  matrixColumns: string[];
  status: ProjectStatus;
  baseVersion: number;
  createdAt: string;
  updatedAt: string;
  updatedVia: string;
}

/**
 * The reminder a new project gets when it was saved without its site address or its pitch. It comes with
 * the reply that created the project and never again: an idea may have neither for a long time.
 */
export function completeProjectProfileSteps(
  project: Pick<StoredProject, "id" | "baseVersion" | "myDomain" | "pitch">,
): McpNextStep[] {
  if (project.myDomain?.trim() && project.pitch?.trim()) return [];
  return [
    nextStep("COMPLETE_PROJECT_PROFILE", { project_id: project.id, base_version: project.baseVersion }),
  ];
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

// Pure project memory types and ~800-token context packet assembly shared across runtimes.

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
export const CONTEXT_PACKET_TOKEN_BUDGET = 800;

export function estimateApproxTokens(text: string): number {
  if (!text) return 0;
  const words = (text.match(/\S+/g) ?? []).length;
  return Math.ceil(Math.max(text.length / 4, words * (4 / 3)));
}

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

function activePlaybooksFromLogs(
  logs: readonly StoredProjectLog[],
): Array<{ playbookId: string; status: PlaybookStatus; note: string; createdAt: string }> {
  // Logs arrive newest-first; keep the most recent status per playbook_id.
  const latest = new Map<
    string,
    { playbookId: string; status: PlaybookStatus; note: string; createdAt: string }
  >();
  for (const log of logs) {
    if (log.logType !== "playbook_status" || !log.playbookId || !log.playbookStatus) continue;
    if (!latest.has(log.playbookId)) {
      latest.set(log.playbookId, {
        playbookId: log.playbookId,
        status: log.playbookStatus,
        note: log.note,
        createdAt: log.createdAt,
      });
    }
  }
  return [...latest.values()];
}

function renderPacket(
  project: StoredProject,
  dispositions: readonly StoredProjectDisposition[],
  logs: readonly StoredProjectLog[],
  maxLogs: number,
  maxDispositionsPerGroup: number,
): string {
  const lines: string[] = [];
  lines.push(`# Project: ${project.name} (${project.id})`);
  lines.push(
    `Status: ${project.status} | Version: ${project.baseVersion} | Snapshot updated: ${project.updatedAt} via ${project.updatedVia}`,
  );
  if (project.myDomain) lines.push(`Domain: ${project.myDomain}`);
  if (project.stage || project.budgetTier) {
    const meta: string[] = [];
    if (project.stage) meta.push(`Stage: ${project.stage}`);
    if (project.budgetTier) meta.push(`Budget: ${project.budgetTier}`);
    lines.push(meta.join(" | "));
  }
  if (project.markets.length || project.languages.length) {
    const geo: string[] = [];
    if (project.markets.length) geo.push(`Markets: ${project.markets.join(", ")}`);
    if (project.languages.length) geo.push(`Languages: ${project.languages.join(", ")}`);
    lines.push(geo.join(" | "));
  }
  if (project.channels.length) lines.push(`Channels: ${project.channels.join(", ")}`);
  if (project.pitch) lines.push(`Pitch: ${project.pitch}`);

  const ex = project.exclusions;
  const exParts: string[] = [];
  if (ex.business_models?.length) exParts.push(`models: ${ex.business_models.join(", ")}`);
  if (ex.channels?.length) exParts.push(`channels: ${ex.channels.join(", ")}`);
  if (ex.site_types?.length) exParts.push(`site types: ${ex.site_types.join(", ")}`);
  if (ex.notes?.length) exParts.push(`notes: ${ex.notes.join("; ")}`);
  if (exParts.length) {
    lines.push("", `Exclusions: ${exParts.join(" | ")}`);
  }

  const playbooks = activePlaybooksFromLogs(logs);
  if (playbooks.length) {
    lines.push("", "Playbooks:");
    for (const pb of playbooks.slice(0, 8)) {
      lines.push(`- ${pb.playbookId} [${pb.status}]: ${pb.note.slice(0, 120)}`);
    }
  }

  if (dispositions.length && maxDispositionsPerGroup > 0) {
    const groups: Array<[SiteDispositionStatus, string]> = [
      ["core_rival", "Core rivals"],
      ["due_diligence", "Due diligence"],
      ["reference", "References"],
      ["dismissed", "Dismissed"],
    ];
    const dispLines: string[] = [];
    for (const [status, label] of groups) {
      const matched = dispositions.filter((d) => d.status === status);
      if (!matched.length) continue;
      const shown = matched
        .slice(0, maxDispositionsPerGroup)
        .map((d) => (d.reason ? `${d.host} (${d.reason.slice(0, 60)})` : d.host));
      const extra = matched.length > maxDispositionsPerGroup ? ` +${matched.length - maxDispositionsPerGroup} more` : "";
      dispLines.push(`- ${label}: ${shown.join(", ")}${extra}`);
    }
    if (dispLines.length) {
      lines.push("", "Tracked sites:", ...dispLines);
    }
  }

  if (logs.length && maxLogs > 0) {
    lines.push("", "Recent logs:");
    for (const log of logs.slice(0, maxLogs)) {
      const date = log.createdAt.slice(0, 10);
      const tag =
        log.logType === "playbook_status" && log.playbookId
          ? `${log.logType}:${log.playbookId}=${log.playbookStatus ?? ""}`
          : log.logType;
      const hostPart = log.host ? ` [${log.host}]` : "";
      lines.push(`- ${date} (${tag}${hostPart}, ${log.source}): ${log.note.slice(0, 140)}`);
    }
  }

  return lines.join("\n");
}

function hardTrimToTokenBudget(text: string, maxTokens: number): string {
  if (estimateApproxTokens(text) <= maxTokens) return text;
  const maxChars = Math.max(64, maxTokens * 4 - 4);
  let trimmed = text.slice(0, maxChars).trimEnd();
  while (trimmed.length > 32 && estimateApproxTokens(`${trimmed}...`) > maxTokens) {
    trimmed = trimmed.slice(0, Math.floor(trimmed.length * 0.9)).trimEnd();
  }
  return `${trimmed}...`;
}

/** Assembles a compact (~800-token) project context packet carrying updated_at and updated_via. */
export function buildProjectContextPacket(
  project: StoredProject,
  dispositions: readonly StoredProjectDisposition[],
  logs: readonly StoredProjectLog[],
  maxTokens = CONTEXT_PACKET_TOKEN_BUDGET,
): ProjectContextPacket {
  const attempts: Array<[number, number]> = [
    [15, 10],
    [10, 8],
    [6, 5],
    [3, 4],
    [0, 3],
    [0, 0],
  ];
  let chosen = "";
  for (const [maxLogs, maxDisp] of attempts) {
    chosen = renderPacket(project, dispositions, logs, maxLogs, maxDisp);
    if (estimateApproxTokens(chosen) <= maxTokens) {
      break;
    }
  }
  const text = hardTrimToTokenBudget(chosen, maxTokens);
  return {
    text,
    approx_tokens: estimateApproxTokens(text),
    updated_at: project.updatedAt,
    updated_via: project.updatedVia,
  };
}

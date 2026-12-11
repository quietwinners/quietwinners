// Pure, browser-safe 800-token project context pack trimmer and Markdown serializer.
import type {
  PlaybookStatus,
  ProjectContextPacket,
  SiteDispositionStatus,
  StoredProject,
  StoredProjectDisposition,
  StoredProjectLog,
} from "./projects.js";

export const CONTEXT_PACKET_TOKEN_BUDGET = 800;

export interface StoredProjectPlaybookState {
  playbookId: string;
  status: PlaybookStatus;
  note?: string | null;
  updatedAt?: string;
}

export interface BuildContextPacketOptions {
  maxTokens?: number;
  /** Authoritative playbook status rows; falls back to deriving latest statuses from logs when omitted. */
  playbookStates?: readonly StoredProjectPlaybookState[];
}

export function estimateApproxTokens(text: string): number {
  if (!text) return 0;
  const words = (text.match(/\S+/g) ?? []).length;
  return Math.ceil(Math.max(text.length / 4, words * (4 / 3)));
}

function activePlaybooksFromLogs(
  logs: readonly StoredProjectLog[],
): StoredProjectPlaybookState[] {
  // Logs arrive newest-first; keep the most recent status per playbook_id.
  const latest = new Map<string, StoredProjectPlaybookState>();
  for (const log of logs) {
    if (log.logType !== "playbook_status" || !log.playbookId || !log.playbookStatus) continue;
    if (!latest.has(log.playbookId)) {
      latest.set(log.playbookId, {
        playbookId: log.playbookId,
        status: log.playbookStatus,
        note: log.note,
        updatedAt: log.createdAt,
      });
    }
  }
  return [...latest.values()];
}

/** Serializes a project profile, playbooks, tracked sites, and recent logs to compact Markdown. */
export function formatProjectContextMarkdown(
  project: StoredProject,
  dispositions: readonly StoredProjectDisposition[],
  logs: readonly StoredProjectLog[],
  limits: {
    maxLogs: number;
    maxDispositionsPerGroup: number;
    maxPlaybooks?: number;
    playbookStates?: readonly StoredProjectPlaybookState[];
  },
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

  const playbooks = limits.playbookStates ?? activePlaybooksFromLogs(logs);
  const maxPlaybooks = limits.maxPlaybooks ?? 8;
  if (playbooks.length && maxPlaybooks > 0) {
    lines.push("", "Playbooks:");
    for (const pb of playbooks.slice(0, maxPlaybooks)) {
      const note = pb.note?.trim() ? `: ${pb.note.trim().slice(0, 120)}` : "";
      lines.push(`- ${pb.playbookId} [${pb.status}]${note}`);
    }
  }

  if (dispositions.length && limits.maxDispositionsPerGroup > 0) {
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
        .slice(0, limits.maxDispositionsPerGroup)
        .map((d) => (d.reason ? `${d.host} (${d.reason.slice(0, 60)})` : d.host));
      const extra =
        matched.length > limits.maxDispositionsPerGroup
          ? ` +${matched.length - limits.maxDispositionsPerGroup} more`
          : "";
      dispLines.push(`- ${label}: ${shown.join(", ")}${extra}`);
    }
    if (dispLines.length) {
      lines.push("", "Tracked sites:", ...dispLines);
    }
  }

  if (logs.length && limits.maxLogs > 0) {
    lines.push("", "Recent logs:");
    for (const log of logs.slice(0, limits.maxLogs)) {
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

/** Trims arbitrary Markdown text to stay within `maxTokens`, appending an ellipsis when truncated. */
export function trimContextPackToBudget(
  text: string,
  maxTokens = CONTEXT_PACKET_TOKEN_BUDGET,
): string {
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
  maxTokensOrOptions: number | BuildContextPacketOptions = CONTEXT_PACKET_TOKEN_BUDGET,
): ProjectContextPacket {
  const maxTokens =
    typeof maxTokensOrOptions === "number"
      ? maxTokensOrOptions
      : (maxTokensOrOptions.maxTokens ?? CONTEXT_PACKET_TOKEN_BUDGET);
  const playbookStates =
    typeof maxTokensOrOptions === "number" ? undefined : maxTokensOrOptions.playbookStates;

  const attempts: Array<[number, number, number]> = [
    [15, 10, 8],
    [10, 8, 8],
    [6, 5, 6],
    [3, 4, 5],
    [0, 3, 4],
    [0, 0, 4],
    [0, 0, 0],
  ];
  let chosen = "";
  for (const [maxLogs, maxDispositionsPerGroup, maxPlaybooks] of attempts) {
    chosen = formatProjectContextMarkdown(project, dispositions, logs, {
      maxLogs,
      maxDispositionsPerGroup,
      maxPlaybooks,
      playbookStates,
    });
    if (estimateApproxTokens(chosen) <= maxTokens) {
      break;
    }
  }
  const text = trimContextPackToBudget(chosen, maxTokens);
  return {
    text,
    approx_tokens: estimateApproxTokens(text),
    updated_at: project.updatedAt,
    updated_via: project.updatedVia,
  };
}

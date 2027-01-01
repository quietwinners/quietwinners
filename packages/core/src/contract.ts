// Machine-readable MCP contract loader backed by @quietwinners/contract.
import answersJson from "@quietwinners/contract/contract/answers.schema.json" with { type: "json" };
import guidesJson from "@quietwinners/contract/contract/guides.json" with { type: "json" };
import snapshotsJson from "@quietwinners/contract/contract/snapshots.json" with { type: "json" };
import toolsJson from "@quietwinners/contract/contract/tools.json" with { type: "json" };
import registryJson from "@quietwinners/contract/registry/registry.json" with { type: "json" };

import { type RawRegistry, readRegistry, type Registry } from "./registry.js";

export interface McpToolDefinition {
  name: string;
  title: string;
  description: string;
  inputSchema: Record<string, unknown>;
  outputSchema: Record<string, unknown>;
  annotations?: Record<string, unknown>;
  _meta?: Record<string, unknown>;
}

/** A tool as `tools/list` gives it; one that replies in text only has no `outputSchema`. */
export type ListedTool = Omit<McpToolDefinition, "outputSchema"> &
  Partial<Pick<McpToolDefinition, "outputSchema">>;

export interface McpToolTerms {
  caller: "any" | "main" | "worker";
  spends_credits: boolean;
  slow: boolean;
  /** Replies are text laid out by line, never structured content; the tool list then has no `outputSchema`. */
  text_only?: boolean;
  /**
   * The parameters as `tools/list` gives them, when they are not `definition.inputSchema`: without the
   * limits, and with wording on the upper levels only. Calls are checked against `definition.inputSchema`.
   */
  listed_input?: Record<string, unknown>;
  /** Fields of a text-only reply whose text follows the object instead of standing in it. */
  text_after?: string[];
  errors: string[];
  notices?: string[];
  hints?: string[];
  item_errors?: string[];
  background_result?: Record<string, unknown>;
  background_errors?: string[];
  /** The description a self-hosted server lists instead of `definition.description`. */
  local_description?: string;
  /** Parameter descriptions a self-hosted server lists instead, by parameter path (`content.tags`, `evidence[].screenshot`). */
  local_parameters?: Record<string, string>;
}

export interface CatalogError {
  code: string;
  retryable: boolean;
  message: string;
  data?: Record<string, unknown>;
}

export interface CatalogNotice {
  code: string;
  message: string;
}

export interface CatalogHint {
  code: string;
  tool?: string | null;
  message: string;
  /** The message a self-hosted server gives instead of `message`. */
  local_message?: string;
}

interface McpContractFile {
  interface_version: string;
  registry_version: string;
  mcp_spec: string;
  min_skill_version: string;
  versions_meta: string;
  server: {
    name: string;
    url: string;
    title: string;
    instructions: string;
    local_instructions: string;
    skill_guide: string;
  };
  tools: { definition: McpToolDefinition; contract: McpToolTerms }[];
  errors: CatalogError[];
  notices: CatalogNotice[];
  hints: CatalogHint[];
  schemas: Record<string, Record<string, unknown>>;
}

const contract = toolsJson as unknown as McpContractFile;

export const MCP_TOOL_NAMES = [
  "search_leaderboard",
  "get_teardown_report",
  "buy_teardown_report",
  "get_account_credits",
  "lookup_site_traffic",
  "plan_teardown",
  "confirm_teardown_plan",
  "query_data_source",
  "record_findings",
  "prepare_evidence_upload",
  "run_site_judgment",
  "get_site_research",
  "save_teardown_report",
  "get_task_result",
  "search_playbooks",
  "get_playbook",
  "buy_playbooks",
  "get_my_playbooks",
  "save_my_playbook",
  "update_my_playbook",
  "verify_my_playbook",
  "get_my_projects",
  "save_my_project",
  "query_site_data",
  "get_tool_guide",
  "send_feedback",
] as const;

export type McpToolName = (typeof MCP_TOOL_NAMES)[number];

export const MCP_ERROR_CODES = [
  "INVALID_ARGUMENTS",
  "INSUFFICIENT_CREDITS",
  "MEMBERSHIP_REQUIRED",
  "RATE_LIMITED",
  "DAILY_FREE_LIMIT_REACHED",
  "DAILY_ROW_LIMIT_REACHED",
  "FREE_POOL_PAUSED",
  "NEW_SITE_HOURLY_LIMIT",
  "SITE_UNREACHABLE",
  "SITE_RESTRICTED",
  "SITE_NOT_ACCEPTED",
  "REPORT_NOT_FOUND",
  "CONFIRM_CODE_INVALID",
  "PLAN_TOKEN_INVALID",
  "PLAN_TOKEN_EXPIRED",
  "QUOTE_CHANGED",
  "MAX_CREDITS_OUT_OF_RANGE",
  "TEARDOWN_ELSEWHERE",
  "PLAN_NOT_FOUND",
  "PLAN_CLOSED",
  "PLAN_REPLACED",
  "PLAN_CAP_REACHED",
  "QUESTION_NOT_IN_PLAN",
  "ALREADY_ANSWERED",
  "SOURCE_UNAVAILABLE",
  "SOURCE_ITEM_LIMIT_REACHED",
  "JUDGMENT_INPUTS_MISSING",
  "JUDGMENT_RUN_LIMIT_REACHED",
  "INTERNAL_ERROR",
  "SERVICE_UNAVAILABLE",
  "TASK_NOT_FOUND",
  "PLAYBOOK_NOT_FOUND",
  "PLAYBOOK_READ_LIMIT_REACHED",
  "PROJECT_NOT_FOUND",
  "PROJECT_FROZEN",
  "PROJECT_VERSION_CONFLICT",
  "PROJECT_LIMIT_REACHED",
  "INSUFFICIENT_SCOPE",
  "PAT_DAILY_LIMIT_REACHED",
  "PRIVATE_PLAYBOOK_NOT_FOUND",
  "PRIVATE_PLAYBOOK_VERSION_CONFLICT",
  "PRIVATE_PLAYBOOK_LIMIT_REACHED",
  "PRIVATE_PLAYBOOK_REVISION_NOT_FOUND",
  "PLAYBOOK_VALIDATION_FAILED",
  "PLAYBOOK_DUPLICATE_DETECTED",
] as const;

export type McpErrorCode = (typeof MCP_ERROR_CODES)[number];

const toolsByName = new Map<string, { definition: McpToolDefinition; contract: McpToolTerms }>(
  contract.tools.map((entry) => [entry.definition.name, entry]),
);
const errorsByCode = new Map<string, CatalogError>(
  contract.errors.map((entry) => [entry.code, entry]),
);
const noticesByCode = new Map<string, CatalogNotice>(
  contract.notices.map((entry) => [entry.code, entry]),
);
const hintsByCode = new Map<string, CatalogHint>(
  contract.hints.map((entry) => [entry.code, entry]),
);

export const MCP_CONTRACT = {
  interfaceVersion: contract.interface_version,
  registryVersion: contract.registry_version,
  mcpSpec: contract.mcp_spec,
  /** The oldest skill these tools still work with; `plan_teardown` answers an older one with a notice. */
  minSkillVersion: contract.min_skill_version,
  /** The `_meta` key every tool result carries the contract versions under. */
  versionsMeta: contract.versions_meta,
  serverName: contract.server.name,
  serverUrl: contract.server.url,
  serverTitle: contract.server.title,
  instructions: contract.server.instructions,
  /** Server instructions for a self-hosted server, which offers only `SELF_HOSTED_TOOL_NAMES`. */
  localInstructions: contract.server.local_instructions,
  /** How to run a teardown without the skill: what `get_tool_guide` gives for `plan_teardown`. */
  skillGuide: contract.server.skill_guide,
  /** The tools as a server lists them. */
  tools: contract.tools.map((entry): ListedTool => {
    const { listed_input: listedInput, text_only: textOnly } = entry.contract;
    const { outputSchema, ...listed } = entry.definition;
    return {
      ...listed,
      ...(listedInput ? { inputSchema: listedInput } : {}),
      ...(textOnly ? {} : { outputSchema }),
    };
  }),
} as const;

/** The guides `get_tool_guide` gives, page by page, under the name of the tool they are about. */
export const TOOL_GUIDES = guidesJson as Readonly<Record<string, readonly string[]>>;

export const ANSWERS_SCHEMA = answersJson as unknown as {
  $defs: Record<string, Record<string, unknown>>;
};
export const CLOSURE_SNAPSHOTS = snapshotsJson as Record<string, unknown>;
export const RAW_REGISTRY = registryJson as unknown as RawRegistry;

let cachedRegistry: Registry | null = null;

export function defaultRegistry(): Registry {
  if (!cachedRegistry) cachedRegistry = readRegistry(RAW_REGISTRY);
  return cachedRegistry;
}

export function isMcpToolName(name: string): name is McpToolName {
  return toolsByName.has(name);
}

export function mcpToolDefinition(name: McpToolName): McpToolDefinition {
  const entry = toolsByName.get(name);
  if (!entry) throw new Error(`Unknown MCP tool: ${name}`);
  return entry.definition;
}

export function mcpToolTerms(name: McpToolName): McpToolTerms {
  const entry = toolsByName.get(name);
  if (!entry) throw new Error(`Unknown MCP tool: ${name}`);
  return entry.contract;
}

export function mcpErrorEntry(code: McpErrorCode): CatalogError {
  const entry = errorsByCode.get(code);
  if (!entry) throw new Error(`Unknown MCP error code: ${code}`);
  return entry;
}

export function mcpNoticeMessage(code: string): string {
  const entry = noticesByCode.get(code);
  if (!entry) throw new Error(`Unknown MCP notice code: ${code}`);
  return entry.message;
}

const selfHostedDefinitions = new Map<string, ListedTool>();

/**
 * A tool as a self-hosted server lists it: with its local description and local parameter
 * descriptions where the contract has them.
 */
export function selfHostedToolDefinition(definition: ListedTool): ListedTool {
  const cached = selfHostedDefinitions.get(definition.name);
  if (cached) return cached;
  const terms = toolsByName.get(definition.name)?.contract;
  let out = definition;
  if (terms?.local_description) out = { ...out, description: terms.local_description };
  if (terms?.local_parameters) {
    const inputSchema = structuredClone(definition.inputSchema);
    for (const [path, text] of Object.entries(terms.local_parameters)) {
      const node = schemaNodeAt(inputSchema, path);
      if (node) node.description = text;
    }
    out = { ...out, inputSchema };
  }
  selfHostedDefinitions.set(definition.name, out);
  return out;
}

/** The schema node at a parameter path: dots between properties, `[]` for an array's items. */
function schemaNodeAt(schema: Record<string, unknown>, path: string): Record<string, unknown> | null {
  let node: Record<string, unknown> | undefined = schema;
  for (const part of path.split(".")) {
    const arrays = (part.match(/\[\]/g) ?? []).length;
    const properties = node?.properties as Record<string, Record<string, unknown>> | undefined;
    node = properties?.[part.replace(/\[\]/g, "")];
    for (let i = 0; i < arrays; i += 1) node = node?.items as Record<string, unknown> | undefined;
    if (!node) return null;
  }
  return node ?? null;
}

/** The message a self-hosted server gives for a next step, or null when it keeps the shared one. */
export function selfHostedHintMessage(code: string): string | null {
  return hintsByCode.get(code)?.local_message ?? null;
}

export function mcpHintEntry(code: string): { tool: string | null; message: string } {
  const entry = hintsByCode.get(code);
  if (!entry) throw new Error(`Unknown MCP hint code: ${code}`);
  return { tool: entry.tool ?? null, message: entry.message };
}

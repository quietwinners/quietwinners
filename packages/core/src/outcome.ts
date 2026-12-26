// Tool outcomes, structured errors, notices, next-step hints, and MCP response envelopes.
import {
  MCP_CONTRACT,
  type McpErrorCode,
  type McpToolName,
  mcpErrorEntry,
  mcpHintEntry,
  mcpNoticeMessage,
  mcpToolDefinition,
  mcpToolTerms,
  selfHostedHintMessage,
} from "./contract.js";
import { withoutEmptyFields } from "./schema.js";

export interface McpNotice {
  code: string;
  message: string;
  path?: string;
}

export interface McpNextStep {
  hint: string;
  tool: string | null;
  message: string;
  args?: Record<string, unknown>;
}

export type McpToolOutcome =
  | {
      type: "ok";
      value: Record<string, unknown>;
      notices?: McpNotice[];
      next?: McpNextStep[];
    }
  | {
      type: "error";
      code: McpErrorCode;
      data?: Record<string, unknown>;
      next?: McpNextStep[];
      message?: string;
      /** Set when sending the same call again does not follow the error's usual rule. */
      retryable?: boolean;
    };

export class McpToolError extends Error {
  readonly detailMessage?: string;

  constructor(
    readonly code: McpErrorCode,
    readonly data?: Record<string, unknown>,
    readonly next?: McpNextStep[],
    message?: string,
  ) {
    super(message ?? code);
    this.name = "McpToolError";
    this.detailMessage = message;
  }

  toOutcome(): McpToolOutcome {
    return {
      type: "error",
      code: this.code,
      data: this.data,
      next: this.next,
      ...(this.detailMessage ? { message: this.detailMessage } : {}),
    };
  }
}

export function okOutcome(
  value: Record<string, unknown>,
  extra: { notices?: McpNotice[]; next?: McpNextStep[] } = {},
): McpToolOutcome {
  return { type: "ok", value, ...extra };
}

export function errorOutcome(
  code: McpErrorCode,
  data?: Record<string, unknown>,
  next?: McpNextStep[],
  message?: string,
): McpToolOutcome {
  return {
    type: "error",
    code,
    ...(data !== undefined ? { data } : {}),
    ...(next !== undefined ? { next } : {}),
    ...(message !== undefined ? { message } : {}),
  };
}

export function notice(code: string, path?: string, message?: string): McpNotice {
  return { code, message: message ?? mcpNoticeMessage(code), ...(path ? { path } : {}) };
}

export function nextStep(
  hint: string,
  args?: Record<string, unknown>,
  message?: string,
): McpNextStep {
  const entry = mcpHintEntry(hint);
  return {
    hint,
    tool: entry.tool,
    message: message ?? entry.message,
    ...(args ? { args } : {}),
  };
}

/**
 * The outcome as a self-hosted server gives it: next steps take the contract's local message where
 * one is written. A message a handler wrote itself is kept.
 */
export function withSelfHostedWording(outcome: McpToolOutcome): McpToolOutcome {
  if (!outcome.next?.length) return outcome;
  return { ...outcome, next: outcome.next.map(selfHostedStep) };
}

function selfHostedStep(step: McpNextStep): McpNextStep {
  const local = selfHostedHintMessage(step.hint);
  if (local === null || step.message !== mcpHintEntry(step.hint).message) return step;
  return { ...step, message: local };
}

/**
 * A slow request that failed, as `get_task_result` gives it: the error of the tool that started it,
 * with the task and the tool in `data`. When the task could not be read, `data` names no `tool`.
 */
export function taskFailedOutcome(task: {
  id: string;
  tool: string;
  error?: { code: string; message?: string; retryable?: boolean; data?: Record<string, unknown>; next?: McpNextStep[] } | null;
}): McpToolOutcome {
  const { code, message, retryable, data, next } = task.error ?? { code: "INTERNAL_ERROR" };
  return {
    type: "error",
    code: code as McpErrorCode,
    data: { ...data, task_id: task.id, tool: task.tool },
    ...(next?.length ? { next } : {}),
    ...(message ? { message } : {}),
    ...(retryable === undefined ? {} : { retryable }),
  };
}

/** Whether an error of `get_task_result` is the task's own: asking again gives the same one. */
export function isTaskFailure(outcome: McpToolOutcome, taskId: string): boolean {
  return outcome.type === "error" && outcome.data?.task_id === taskId && typeof outcome.data.tool === "string";
}

/** The contract versions every tool result carries in `_meta`, out of the way of what the model reads. */
export function contractVersions(): { registry: string; interface: string; min_skill_version: string } {
  return {
    registry: MCP_CONTRACT.registryVersion,
    interface: MCP_CONTRACT.interfaceVersion,
    min_skill_version: MCP_CONTRACT.minSkillVersion,
  };
}

/** Whether an installed skill is older than the tools expect. A version that cannot be read is not. */
export function isSkillOutdated(installed: unknown): boolean {
  const parts = (version: unknown) => /^v?(\d+)\.(\d+)\.(\d+)/.exec(String(version ?? ""))?.slice(1).map(Number);
  const [have, need] = [parts(installed), parts(MCP_CONTRACT.minSkillVersion)];
  if (!have || !need) return false;
  const at = have.findIndex((part, i) => part !== need[i]);
  return at !== -1 && have[at]! < need[at]!;
}

/** Lists whose items hold lists of their own; every other list keeps one item per line. */
const OPEN_LISTS: ReadonlySet<string> = new Set(["results", "index", "groups"]);
const ONE_LINE_CHARS = 200;

/**
 * JSON laid out so a long reply can be searched and paged by line, also when a host saves it to a
 * file: each field on its own line, and each item of a list of objects or texts on one line of its own.
 */
export function resultText(value: unknown, key = ""): string {
  if (Array.isArray(value)) {
    const flat = JSON.stringify(value);
    if (flat.length <= ONE_LINE_CHARS && !value.some((item) => item && typeof item === "object")) return flat;
    const open = OPEN_LISTS.has(key);
    return value.length
      ? `[\n${value.map((item) => (open ? resultText(item) : JSON.stringify(item ?? null))).join(",\n")}\n]`
      : "[]";
  }
  if (value && typeof value === "object") {
    const flat = JSON.stringify(value);
    if (flat.length <= ONE_LINE_CHARS && !flat.includes("[{")) return flat;
    return `{\n${Object.entries(value)
      .filter(([, v]) => v !== undefined)
      .map(([k, v]) => `${JSON.stringify(k)}: ${resultText(v, k)}`)
      .join(",\n")}\n}`;
  }
  return JSON.stringify(value) ?? "null";
}

const AFTER_NOTE = "(its text follows this object)";

/**
 * The text of a reply. A field listed in `text_after`, a chapter or a page, comes after the object
 * under its own name, so it reads as written and pages by line; a short one stays in its place.
 */
export function toolResultText(textAfter: readonly string[] | undefined, value: Record<string, unknown>): string {
  let head = value;
  const after: string[] = [];
  for (const path of textAfter ?? []) {
    const [outer, inner] = path.split(".") as [string, string];
    const holder = head[outer] as Record<string, unknown> | undefined;
    const text = holder?.[inner];
    if (typeof text !== "string" || text.length <= ONE_LINE_CHARS) continue;
    head = { ...head, [outer]: { ...holder, [inner]: AFTER_NOTE } };
    after.push(`${path}:\n\n${text}`);
  }
  return [resultText(head), ...after].join("\n\n");
}

/** The object of a reply with the texts after it put back in their fields: for programs that read replies. */
export function parseToolResultText(textAfter: readonly string[] | undefined, text: string): Record<string, unknown> {
  let head = text;
  const found: [string, string][] = [];
  for (const path of [...(textAfter ?? [])].reverse()) {
    const mark = `\n\n${path}:\n\n`;
    const at = head.indexOf(mark);
    if (at === -1) continue;
    found.push([path, head.slice(at + mark.length)]);
    head = head.slice(0, at);
  }
  const value = JSON.parse(head) as Record<string, unknown>;
  for (const [path, body] of found) {
    const [outer, inner] = path.split(".") as [string, string];
    (value[outer] as Record<string, unknown>)[inner] = body;
  }
  return value;
}

export function formatMcpToolOutcome(tool: McpToolName, outcome: McpToolOutcome): Record<string, unknown> {
  const _meta = { [MCP_CONTRACT.versionsMeta]: contractVersions() };
  if (outcome.type === "error") {
    const entry = mcpErrorEntry(outcome.code);
    const payload: Record<string, unknown> = {
      error: {
        code: outcome.code,
        retryable: outcome.retryable ?? entry.retryable,
        message: outcome.message ?? entry.message,
        ...(outcome.data !== undefined ? { data: outcome.data } : {}),
        ...(outcome.next?.length ? { next: outcome.next } : {}),
      },
    };
    return {
      isError: true,
      content: [{ type: "text", text: JSON.stringify(payload) }],
      _meta,
    };
  }
  const structured = withoutEmptyFields(mcpToolDefinition(tool).outputSchema, {
    ...outcome.value,
    ...(outcome.notices?.length ? { notices: outcome.notices } : {}),
    ...(outcome.next?.length ? { next: outcome.next } : {}),
  });
  const { text_only: textOnly, text_after: textAfter } = mcpToolTerms(tool);
  const content = [{ type: "text", text: toolResultText(textAfter, structured) }];
  if (textOnly) return { content, _meta };
  return { structuredContent: structured, content, _meta };
}

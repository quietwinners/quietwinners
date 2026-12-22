// Tool outcomes, structured errors, notices, next-step hints, and MCP response envelopes.
import {
  MCP_CONTRACT,
  type McpErrorCode,
  mcpErrorEntry,
  mcpHintEntry,
  mcpNoticeMessage,
  selfHostedHintMessage,
} from "./contract.js";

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

export function contractVersions(minSkillVersion: string | null = null): Record<string, unknown> {
  return {
    registry: MCP_CONTRACT.registryVersion,
    interface: MCP_CONTRACT.interfaceVersion,
    min_skill_version: minSkillVersion,
  };
}

/** Lists whose items hold lists of their own; every other list keeps one item per line. */
const OPEN_LISTS: ReadonlySet<string> = new Set(["results"]);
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

export function formatMcpToolOutcome(
  outcome: McpToolOutcome,
  options: { minSkillVersion?: string | null; textOnly?: boolean } = {},
): Record<string, unknown> {
  const versions = contractVersions(options.minSkillVersion ?? null);
  if (outcome.type === "error") {
    const entry = mcpErrorEntry(outcome.code);
    const payload: Record<string, unknown> = {
      error: {
        code: outcome.code,
        retryable: entry.retryable,
        message: outcome.message ?? entry.message,
        ...(outcome.data !== undefined ? { data: outcome.data } : {}),
        ...(outcome.next?.length ? { next: outcome.next } : {}),
      },
      versions,
    };
    return {
      isError: true,
      content: [{ type: "text", text: JSON.stringify(payload) }],
    };
  }
  const structured: Record<string, unknown> = {
    ...outcome.value,
    ...(outcome.notices?.length ? { notices: outcome.notices } : {}),
    ...(outcome.next?.length ? { next: outcome.next } : {}),
    versions,
  };
  if (options.textOnly) return { content: [{ type: "text", text: resultText(structured) }] };
  return {
    structuredContent: structured,
    content: [{ type: "text", text: resultText(structured) }],
  };
}

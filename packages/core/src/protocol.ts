// Dual-generation MCP JSON-RPC 2.0 protocol framing (2026-07-28 + 2025-11-25/06-18/03-26).
import {
  isMcpToolName,
  MCP_CONTRACT,
  type McpToolName,
  selfHostedToolDefinition,
} from "./contract.js";
import {
  errorOutcome,
  formatMcpToolOutcome,
  McpToolError,
  type McpToolOutcome,
  withSelfHostedWording,
} from "./outcome.js";
import { checkToolCall } from "./recordInput.js";
import type { ToolCallOrigin } from "./handlers.js";
import { validateToolArguments } from "./schema.js";

export const MODERN_PROTOCOL_VERSION = "2026-07-28";
export const LEGACY_PROTOCOL_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26"] as const;
export const SUPPORTED_PROTOCOL_VERSIONS: readonly string[] = [
  MODERN_PROTOCOL_VERSION,
  ...LEGACY_PROTOCOL_VERSIONS,
];
const LEGACY_DEFAULT_VERSION = "2025-03-26";

export const META_PROTOCOL_VERSION = "io.modelcontextprotocol/protocolVersion";
export const META_CLIENT_CAPABILITIES = "io.modelcontextprotocol/clientCapabilities";
export const META_SERVER_INFO = "io.modelcontextprotocol/serverInfo";

export const RPC_ERROR = {
  PARSE_ERROR: -32700,
  INVALID_REQUEST: -32600,
  METHOD_NOT_FOUND: -32601,
  INVALID_PARAMS: -32602,
  INTERNAL_ERROR: -32603,
  HEADER_MISMATCH: -32020,
  UNSUPPORTED_PROTOCOL_VERSION: -32022,
  // Our own code, sent with HTTP 429. The MCP specification keeps -32020 to -32099 for the codes it
  // defines itself and asks for other codes to sit outside the JSON-RPC range (-32768 to -32000).
  RATE_LIMITED: 429,
} as const;

export const DISCOVERY_TTL_MS = 60 * 60 * 1000;

export type JsonRpcId = string | number;
export type McpEra = "modern" | "legacy";

export interface McpHttpReply {
  status: number;
  body: Record<string, unknown> | null;
  headers?: Record<string, string>;
}

export interface McpCall {
  era: McpEra;
  protocolVersion: string;
  id: JsonRpcId;
  method: string;
  params: Record<string, unknown>;
}

export type McpClassification =
  | { kind: "reply"; reply: McpHttpReply }
  | { kind: "call"; call: McpCall };

export interface McpHeaderReader {
  get(name: string): string | null;
}

const MODERN_METHODS = new Set(["server/discover", "tools/list", "tools/call"]);
const LEGACY_METHODS = new Set(["initialize", "ping", "tools/list", "tools/call"]);

export function rpcError(
  id: JsonRpcId | null,
  code: number,
  message: string,
  data?: unknown,
): Record<string, unknown> {
  return {
    jsonrpc: "2.0",
    id,
    error: { code, message, ...(data === undefined ? {} : { data }) },
  };
}

export function rpcResult(
  id: JsonRpcId,
  result: Record<string, unknown>,
): Record<string, unknown> {
  return { jsonrpc: "2.0", id, result };
}

function reply(status: number, body: Record<string, unknown> | null): McpClassification {
  return { kind: "reply", reply: { status, body } };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readableId(message: unknown): JsonRpcId | null {
  if (!isObject(message)) return null;
  return typeof message.id === "string" || typeof message.id === "number" ? message.id : null;
}

function unsupportedVersion(id: JsonRpcId, requested: string): Record<string, unknown> {
  return rpcError(id, RPC_ERROR.UNSUPPORTED_PROTOCOL_VERSION, "Unsupported protocol version", {
    supported: SUPPORTED_PROTOCOL_VERSIONS,
    requested,
  });
}

function decodeHeaderValue(value: string): string {
  const trimmed = value.trim();
  if (!trimmed.includes("%")) return trimmed;
  try {
    return decodeURIComponent(trimmed);
  } catch {
    return trimmed;
  }
}

export const EMPTY_HEADERS: McpHeaderReader = { get: () => null };

export function classifyMcpRequest(
  raw: string,
  headers: McpHeaderReader = EMPTY_HEADERS,
): McpClassification {
  let message: unknown;
  try {
    message = JSON.parse(raw);
  } catch {
    return reply(
      400,
      rpcError(null, RPC_ERROR.PARSE_ERROR, "Parse error: the body is not valid JSON"),
    );
  }
  if (Array.isArray(message)) {
    return reply(
      400,
      rpcError(
        null,
        RPC_ERROR.INVALID_REQUEST,
        "Batch requests are not supported; send one JSON-RPC message per request",
      ),
    );
  }
  if (!isObject(message) || message.jsonrpc !== "2.0") {
    return reply(
      400,
      rpcError(
        readableId(message),
        RPC_ERROR.INVALID_REQUEST,
        "Invalid request: expected a JSON-RPC 2.0 object",
      ),
    );
  }
  const hasId = "id" in message;
  if (typeof message.method !== "string") {
    if (hasId && ("result" in message || "error" in message)) return reply(202, null);
    return reply(
      400,
      rpcError(readableId(message), RPC_ERROR.INVALID_REQUEST, "Invalid request: missing method"),
    );
  }
  if (!hasId) return reply(202, null);
  const id = message.id;
  if (typeof id !== "string" && typeof id !== "number") {
    return reply(
      400,
      rpcError(null, RPC_ERROR.INVALID_REQUEST, "Invalid request: id must be a string or a number"),
    );
  }
  const method = message.method;
  const params = message.params === undefined ? {} : message.params;
  const meta = isObject(params) && isObject(params._meta) ? params._meta : null;
  const headerVersion = headers.get("mcp-protocol-version")?.trim() || null;
  if (
    method !== "initialize" &&
    (meta?.[META_PROTOCOL_VERSION] !== undefined || headerVersion === MODERN_PROTOCOL_VERSION)
  ) {
    return classifyModern(id, method, params, meta, headers, headerVersion);
  }
  return classifyLegacy(id, method, params, headerVersion);
}

function classifyModern(
  id: JsonRpcId,
  method: string,
  params: unknown,
  meta: Record<string, unknown> | null,
  headers: McpHeaderReader,
  headerVersion: string | null,
): McpClassification {
  if (!isObject(params)) {
    return reply(
      400,
      rpcError(id, RPC_ERROR.INVALID_PARAMS, "Invalid params: params must be an object"),
    );
  }
  const version = meta?.[META_PROTOCOL_VERSION];
  if (typeof version !== "string") {
    return reply(
      400,
      rpcError(
        id,
        RPC_ERROR.INVALID_PARAMS,
        `Invalid params: _meta["${META_PROTOCOL_VERSION}"] is required`,
      ),
    );
  }
  if (version !== MODERN_PROTOCOL_VERSION) return reply(400, unsupportedVersion(id, version));
  if (headerVersion !== null && headerVersion !== version) {
    return reply(
      400,
      rpcError(
        id,
        RPC_ERROR.HEADER_MISMATCH,
        "Header mismatch: MCP-Protocol-Version does not match the protocol version in _meta",
      ),
    );
  }
  if (!isObject(meta?.[META_CLIENT_CAPABILITIES])) {
    return reply(
      400,
      rpcError(
        id,
        RPC_ERROR.INVALID_PARAMS,
        `Invalid params: _meta["${META_CLIENT_CAPABILITIES}"] is required`,
      ),
    );
  }
  const methodHeader = headers.get("mcp-method");
  if (methodHeader !== null && methodHeader.trim() !== method) {
    return reply(
      400,
      rpcError(
        id,
        RPC_ERROR.HEADER_MISMATCH,
        "Header mismatch: Mcp-Method does not match the request method",
      ),
    );
  }
  if (method === "tools/call") {
    const nameHeader = headers.get("mcp-name");
    if (nameHeader !== null && decodeHeaderValue(nameHeader) !== params.name) {
      return reply(
        400,
        rpcError(
          id,
          RPC_ERROR.HEADER_MISMATCH,
          "Header mismatch: Mcp-Name does not match params.name",
        ),
      );
    }
  }
  if (!MODERN_METHODS.has(method)) {
    return reply(404, rpcError(id, RPC_ERROR.METHOD_NOT_FOUND, `Method not found: ${method}`));
  }
  return { kind: "call", call: { era: "modern", protocolVersion: version, id, method, params } };
}

function classifyLegacy(
  id: JsonRpcId,
  method: string,
  params: unknown,
  headerVersion: string | null,
): McpClassification {
  if (!isObject(params)) {
    return reply(
      200,
      rpcError(id, RPC_ERROR.INVALID_PARAMS, "Invalid params: params must be an object"),
    );
  }
  if (method === "initialize") {
    const requested = typeof params.protocolVersion === "string" ? params.protocolVersion : null;
    const version =
      requested && (LEGACY_PROTOCOL_VERSIONS as readonly string[]).includes(requested)
        ? requested
        : LEGACY_PROTOCOL_VERSIONS[0];
    return { kind: "call", call: { era: "legacy", protocolVersion: version, id, method, params } };
  }
  const version = headerVersion ?? LEGACY_DEFAULT_VERSION;
  if (!(LEGACY_PROTOCOL_VERSIONS as readonly string[]).includes(version)) {
    return reply(400, unsupportedVersion(id, version));
  }
  if (!LEGACY_METHODS.has(method)) {
    return reply(200, rpcError(id, RPC_ERROR.METHOD_NOT_FOUND, `Method not found: ${method}`));
  }
  return { kind: "call", call: { era: "legacy", protocolVersion: version, id, method, params } };
}

export function mcpServerInfo(): { name: string; title: string; version: string } {
  return {
    name: MCP_CONTRACT.serverName,
    title: MCP_CONTRACT.serverTitle,
    version: MCP_CONTRACT.interfaceVersion,
  };
}

const SERVER_CAPABILITIES = { tools: { listChanged: false } };

export function discoverResult(instructions = MCP_CONTRACT.instructions): Record<string, unknown> {
  return {
    resultType: "complete",
    supportedVersions: [...SUPPORTED_PROTOCOL_VERSIONS],
    capabilities: SERVER_CAPABILITIES,
    instructions,
    ttlMs: DISCOVERY_TTL_MS,
    cacheScope: "public",
    _meta: { [META_SERVER_INFO]: mcpServerInfo() },
  };
}

export function initializeResult(
  protocolVersion: string,
  instructions = MCP_CONTRACT.instructions,
): Record<string, unknown> {
  return {
    protocolVersion,
    capabilities: SERVER_CAPABILITIES,
    serverInfo: mcpServerInfo(),
    instructions,
  };
}

/**
 * Lists the contract tools. A server that offers only some of them (a self-hosted server leaves
 * out the cloud-only tools) passes `toolNames`; the listing keeps the contract order. With
 * `selfHosted`, each tool carries its local description where the contract has one.
 */
export function toolsListResult(
  era: McpEra,
  toolNames?: readonly McpToolName[],
  options: { selfHosted?: boolean } = {},
): Record<string, unknown> {
  const offered = toolNames ? new Set<string>(toolNames) : null;
  const listed = offered
    ? MCP_CONTRACT.tools.filter((tool) => offered.has(tool.name))
    : MCP_CONTRACT.tools;
  const tools = options.selfHosted ? listed.map(selfHostedToolDefinition) : listed;
  if (era === "modern") {
    return {
      resultType: "complete",
      tools,
      ttlMs: DISCOVERY_TTL_MS,
      cacheScope: "public",
      _meta: { [META_SERVER_INFO]: mcpServerInfo() },
    };
  }
  return { tools };
}

export type ToolDispatcher = (
  name: McpToolName,
  args: Record<string, unknown>,
  origin?: ToolCallOrigin,
) => Promise<McpToolOutcome>;

/** Dispatches a single raw JSON-RPC message through protocol classification and tool validation. */
export async function handleMcpMessage(
  raw: string,
  dispatch: ToolDispatcher,
  options: {
    headers?: McpHeaderReader;
    instructions?: string;
    /** Tools this server offers; other tool names are answered as unknown tools. Defaults to all. */
    tools?: readonly McpToolName[];
    /** A self-hosted server: tool descriptions and next steps use the contract's local wording. */
    selfHosted?: boolean;
  } = {},
): Promise<McpHttpReply> {
  const classified = classifyMcpRequest(raw, options.headers ?? EMPTY_HEADERS);
  if (classified.kind === "reply") return classified.reply;
  const { call } = classified;
  const { era, id, method, params, protocolVersion } = call;

  if (method === "server/discover") {
    return { status: 200, body: rpcResult(id, discoverResult(options.instructions)) };
  }
  if (method === "initialize") {
    return {
      status: 200,
      body: rpcResult(id, initializeResult(protocolVersion, options.instructions)),
    };
  }
  if (method === "ping") {
    return { status: 200, body: rpcResult(id, {}) };
  }
  if (method === "tools/list") {
    return {
      status: 200,
      body: rpcResult(id, toolsListResult(era, options.tools, { selfHosted: options.selfHosted })),
    };
  }
  if (method === "tools/call") {
    const toolName = params.name;
    if (
      typeof toolName !== "string" ||
      !isMcpToolName(toolName) ||
      (options.tools !== undefined && !options.tools.includes(toolName))
    ) {
      return {
        status: era === "modern" ? 400 : 200,
        body: rpcError(id, RPC_ERROR.INVALID_PARAMS, `Unknown tool: ${String(toolName)}`),
      };
    }
    const rawArgs = params.arguments === undefined ? {} : params.arguments;
    if (!isObject(rawArgs)) {
      return {
        status: era === "modern" ? 400 : 200,
        body: rpcError(id, RPC_ERROR.INVALID_PARAMS, "Tool arguments must be an object"),
      };
    }
    const checked = checkToolCall(toolName, rawArgs, validateToolArguments);
    let outcome: McpToolOutcome;
    if (!checked.ok) {
      outcome = errorOutcome("INVALID_ARGUMENTS", { fields: checked.problems });
    } else {
      try {
        outcome = await dispatch(toolName, checked.args);
      } catch (error) {
        if (error instanceof McpToolError) {
          outcome = error.toOutcome();
        } else {
          outcome = errorOutcome("INTERNAL_ERROR");
        }
      }
    }
    if (options.selfHosted) outcome = withSelfHostedWording(outcome);
    const formatted = formatMcpToolOutcome(toolName, outcome);
    const result =
      era === "modern"
        ? {
            resultType: "complete",
            ...formatted,
            _meta: { [META_SERVER_INFO]: mcpServerInfo(), ...(formatted._meta as Record<string, unknown>) },
          }
        : formatted;
    return { status: 200, body: rpcResult(id, result) };
  }

  return {
    status: era === "modern" ? 404 : 200,
    body: rpcError(id, RPC_ERROR.METHOD_NOT_FOUND, `Method not found: ${method}`),
  };
}

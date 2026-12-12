// Local provider configuration store backed by ~/.quietwinners/providers.json with 0600 permissions.
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

import {
  defaultProvidersConfig,
  defaultRegistry,
  OFFICIAL_BYOK_PROVIDERS,
  redactProvidersConfig,
  validateProvidersConfig,
  type OfficialByokProviderId,
  type ProviderConfigStore,
  type RedactedProvidersStatus,
  type StoredProvidersConfig,
} from "@quietwinners/core";

import { resolveProvidersConfigPath } from "../config.js";
import { FREE_PUBLIC_QUESTIONS } from "./freePublicProvider.js";
import {
  OFFICIAL_BYOK_HOSTNAMES,
  OFFICIAL_BYOK_SUPPORTED_QUESTIONS,
  validateByokBaseUrl,
  validateEndpointUrl,
} from "./httpHelpers.js";

const OFFICIAL_BYOK_SET = new Set<string>(OFFICIAL_BYOK_PROVIDERS);

function lineAndColumnFromOffset(text: string, offset: number): { line: number; column: number } {
  const safeOffset = Math.max(0, Math.min(text.length, offset));
  let line = 1;
  let column = 1;
  for (let i = 0; i < safeOffset; i += 1) {
    if (text.charCodeAt(i) === 10) {
      line += 1;
      column = 1;
    } else {
      column += 1;
    }
  }
  return { line, column };
}

function findFirstInvalidJsonTokenOffset(text: string): number | null {
  let i = 0;
  const len = text.length;
  while (i < len) {
    const ch = text[i]!;
    if (ch === " " || ch === "\t" || ch === "\r" || ch === "\n") {
      i += 1;
      continue;
    }
    if (ch === "{" || ch === "}" || ch === "[" || ch === "]" || ch === ":" || ch === ",") {
      i += 1;
      continue;
    }
    if (ch === '"') {
      i += 1;
      let closed = false;
      while (i < len) {
        const c = text[i]!;
        if (c === "\\") {
          i += 2;
          continue;
        }
        if (c === '"') {
          i += 1;
          closed = true;
          break;
        }
        if (c.charCodeAt(0) < 0x20) {
          return i;
        }
        i += 1;
      }
      if (!closed) return len;
      continue;
    }
    if (ch === "-" || (ch >= "0" && ch <= "9")) {
      const rest = text.slice(i);
      const numMatch = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/.exec(rest);
      if (!numMatch) return i;
      i += numMatch[0].length;
      continue;
    }
    if (text.startsWith("true", i)) {
      i += 4;
      continue;
    }
    if (text.startsWith("false", i)) {
      i += 5;
      continue;
    }
    if (text.startsWith("null", i)) {
      i += 4;
      continue;
    }
    return i;
  }
  return null;
}

/**
 * Extracts only line and column numbers from a JSON parse error without ever
 * quoting raw file text that could contain API keys or tokens.
 */
function formatSafeJsonErrorLocation(rawText: string, error: unknown): string {
  const msg = error instanceof Error ? error.message : "";
  const lineColMatch = /line\s+(\d+)\s+column\s+(\d+)/i.exec(msg);
  if (lineColMatch?.[1] && lineColMatch[2]) {
    return `line ${lineColMatch[1]}, column ${lineColMatch[2]}`;
  }
  const posMatch = /position\s+(\d+)/i.exec(msg);
  if (posMatch?.[1]) {
    const pos = Number(posMatch[1]);
    if (Number.isFinite(pos) && pos >= 0) {
      const loc = lineAndColumnFromOffset(rawText, pos);
      return `line ${loc.line}, column ${loc.column}`;
    }
  }
  const tokenOffset = findFirstInvalidJsonTokenOffset(rawText);
  if (tokenOffset !== null) {
    const loc = lineAndColumnFromOffset(rawText, tokenOffset);
    return `line ${loc.line}, column ${loc.column}`;
  }
  return "syntax error";
}

function isOfficialByokBaseUrl(id: OfficialByokProviderId, baseUrl: string | undefined): boolean {
  if (!baseUrl || !baseUrl.trim()) return true;
  try {
    const parsed = new URL(baseUrl.trim());
    return (
      parsed.protocol === "https:" &&
      parsed.hostname.toLowerCase() === OFFICIAL_BYOK_HOSTNAMES[id]
    );
  } catch {
    return false;
  }
}

export interface WriteProvidersConfigOptions {
  allowLoopbackByok?: boolean;
  allowedCustomProviderIds?: readonly string[];
}

/** Environment variable names for optional user-supplied BYOK backup adapters. */
export const OFFICIAL_BYOK_ENV_VARS: Readonly<Record<OfficialByokProviderId, string>> = {
  similarweb: "SIMILARWEB_API_KEY",
  ahrefs: "AHREFS_API_KEY",
  semrush: "SEMRUSH_API_KEY",
  firecrawl: "FIRECRAWL_API_KEY",
  tavily: "TAVILY_API_KEY",
};

export interface ResolvedByokCredentials {
  enabled: boolean;
  apiKey: string | null;
  baseUrl?: string;
  source: "env" | "config" | "disabled" | "none";
}

/** Raised when an existing providers.json file cannot be parsed or fails schema validation. */
export class ProvidersConfigError extends Error {
  readonly code = "INVALID_PROVIDERS_CONFIG" as const;
  readonly filePath: string;

  constructor(filePath: string, message: string) {
    super(message);
    this.name = "ProvidersConfigError";
    this.filePath = filePath;
  }
}

export class FileProviderConfigStore implements ProviderConfigStore {
  readonly filePath: string;

  constructor(filePath: string = resolveProvidersConfigPath()) {
    this.filePath = filePath;
  }

  readSync(): StoredProvidersConfig {
    if (!existsSync(this.filePath)) {
      return defaultProvidersConfig();
    }

    let rawText: string;
    try {
      rawText = readFileSync(this.filePath, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException)?.code === "ENOENT") {
        return defaultProvidersConfig();
      }
      throw new ProvidersConfigError(
        this.filePath,
        `Could not read providers configuration at ${this.filePath}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(rawText);
    } catch (error) {
      const location = formatSafeJsonErrorLocation(rawText, error);
      throw new ProvidersConfigError(
        this.filePath,
        `Malformed JSON in providers configuration at ${this.filePath} (${location}). Fix or remove the file instead of falling back to defaults.`,
      );
    }

    const problems = validateProvidersConfig(parsed);
    if (problems.length > 0) {
      const detail = problems.map((p) => `${p.path || "config"}: ${p.problem}`).join("; ");
      throw new ProvidersConfigError(
        this.filePath,
        `Invalid providers configuration at ${this.filePath}: ${detail}. Fix or remove the file instead of falling back to defaults.`,
      );
    }

    const cfg = parsed as StoredProvidersConfig;
    return {
      version: 1,
      tierOrder: cfg.tierOrder?.length ? [...cfg.tierOrder] : defaultProvidersConfig().tierOrder,
      cloud: cfg.cloud ? { ...cfg.cloud } : { enabled: true },
      byok: cfg.byok ? { ...cfg.byok } : {},
      custom: cfg.custom ? { ...cfg.custom } : {},
      questionOverrides: cfg.questionOverrides ? { ...cfg.questionOverrides } : {},
    };
  }

  async read(): Promise<StoredProvidersConfig> {
    return this.readSync();
  }

  writeSync(config: StoredProvidersConfig, options: WriteProvidersConfigOptions = {}): void {
    const problems = validateProvidersConfig(config);
    if (problems.length > 0) {
      const detail = problems.map((p) => `${p.path || "config"}: ${p.problem}`).join("; ");
      throw new ProvidersConfigError(
        this.filePath,
        `Invalid providers configuration: ${detail}`,
      );
    }

    if (config.cloud?.apiUrl) {
      const cloudUrlCheck = validateEndpointUrl(config.cloud.apiUrl);
      if (!cloudUrlCheck.ok) {
        throw new ProvidersConfigError(
          this.filePath,
          `Invalid providers configuration: cloud.apiUrl: ${cloudUrlCheck.error}`,
        );
      }
    }

    const allowLoopback =
      options.allowLoopbackByok ?? process.env.QUIETWINNERS_ALLOW_LOOPBACK_BYOK === "1";
    for (const id of OFFICIAL_BYOK_PROVIDERS) {
      const entry = config.byok?.[id];
      if (entry?.baseUrl) {
        const baseCheck = validateByokBaseUrl(id, entry.baseUrl, { allowLoopback });
        if (!baseCheck.ok) {
          throw new ProvidersConfigError(
            this.filePath,
            `Invalid providers configuration: byok.${id}.baseUrl: ${baseCheck.error}`,
          );
        }
      }
    }

    if (config.questionOverrides) {
      const registryQuestions = defaultRegistry().questions;
      const customSet = new Set([
        ...Object.keys(config.custom ?? {}),
        ...(options.allowedCustomProviderIds ?? []),
      ]);
      for (const [question, rawProviderId] of Object.entries(config.questionOverrides)) {
        const providerId = rawProviderId.trim();
        if (OFFICIAL_BYOK_SET.has(providerId)) {
          const supported = OFFICIAL_BYOK_SUPPORTED_QUESTIONS[providerId as OfficialByokProviderId];
          if (!supported.has(question)) {
            throw new ProvidersConfigError(
              this.filePath,
              `Invalid providers configuration: questionOverrides.${question}: provider "${providerId}" does not support question "${question}"`,
            );
          }
          continue;
        }
        if (providerId === "free_public") {
          if (!FREE_PUBLIC_QUESTIONS.has(question)) {
            throw new ProvidersConfigError(
              this.filePath,
              `Invalid providers configuration: questionOverrides.${question}: provider "free_public" does not support question "${question}"`,
            );
          }
          continue;
        }
        if (providerId === "quietwinners_cloud") {
          const def = registryQuestions.get(question);
          if (!def || (def.fetchMode !== "auto_on_confirm" && def.fetchMode !== "on_demand")) {
            throw new ProvidersConfigError(
              this.filePath,
              `Invalid providers configuration: questionOverrides.${question}: provider "quietwinners_cloud" does not support question "${question}"`,
            );
          }
          continue;
        }
        if (customSet.has(providerId)) {
          continue;
        }
        throw new ProvidersConfigError(
          this.filePath,
          `Invalid providers configuration: questionOverrides.${question}: unknown provider "${providerId}"`,
        );
      }
    }

    mkdirSync(dirname(this.filePath), { recursive: true, mode: 0o700 });
    writeFileSync(this.filePath, `${JSON.stringify(config, null, 2)}\n`, { mode: 0o600 });
    try {
      chmodSync(this.filePath, 0o600);
    } catch {
      // Ignore permission adjustments on platforms that do not enforce POSIX file modes.
    }
  }

  async write(
    config: StoredProvidersConfig,
    options?: WriteProvidersConfigOptions,
  ): Promise<void> {
    this.writeSync(config, options);
  }
}

/**
 * Resolves effective credentials for an optional user-supplied BYOK adapter from
 * providers.json and the corresponding environment variable.
 */
export function resolveByokCredentials(
  id: OfficialByokProviderId,
  config: StoredProvidersConfig,
  env: NodeJS.ProcessEnv = process.env,
): ResolvedByokCredentials {
  const entry = config.byok?.[id];
  if (entry && entry.enabled === false) {
    return {
      enabled: false,
      apiKey: null,
      ...(entry.baseUrl ? { baseUrl: entry.baseUrl } : {}),
      source: "disabled",
    };
  }
  const envName = OFFICIAL_BYOK_ENV_VARS[id];
  const envKey = env[envName]?.trim() || null;
  const officialHost = isOfficialByokBaseUrl(id, entry?.baseUrl);
  // Never forward an ambient environment API key to a non-official custom baseUrl.
  if (envKey && officialHost) {
    return {
      enabled: true,
      apiKey: envKey,
      ...(entry?.baseUrl ? { baseUrl: entry.baseUrl } : {}),
      source: "env",
    };
  }
  const storedKey = entry?.apiKey?.trim() || null;
  if (storedKey) {
    return {
      enabled: true,
      apiKey: storedKey,
      ...(entry?.baseUrl ? { baseUrl: entry.baseUrl } : {}),
      source: "config",
    };
  }
  return {
    enabled: entry?.enabled ?? true,
    apiKey: null,
    ...(entry?.baseUrl ? { baseUrl: entry.baseUrl } : {}),
    source: "none",
  };
}

/**
 * Returns a redacted status view combining providers.json and environment variables.
 * Plaintext API keys are never included.
 */
export function buildEffectiveRedactedProvidersStatus(
  config: StoredProvidersConfig,
  env: NodeJS.ProcessEnv = process.env,
): RedactedProvidersStatus {
  const base = redactProvidersConfig(config);
  const byok: RedactedProvidersStatus["byok"] = { ...base.byok };
  for (const id of OFFICIAL_BYOK_PROVIDERS) {
    const resolved = resolveByokCredentials(id, config, env);
    byok[id] = {
      enabled: resolved.enabled,
      configured: Boolean(resolved.enabled && resolved.apiKey),
      ...(resolved.baseUrl ? { baseUrl: resolved.baseUrl } : {}),
    };
  }
  return {
    ...base,
    byok,
  };
}

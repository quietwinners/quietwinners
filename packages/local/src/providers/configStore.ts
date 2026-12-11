// Local provider configuration store backed by ~/.quietwinners/providers.json with 0600 permissions.
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

import {
  defaultProvidersConfig,
  OFFICIAL_BYOK_PROVIDERS,
  redactProvidersConfig,
  validateProvidersConfig,
  type OfficialByokProviderId,
  type ProviderConfigStore,
  type RedactedProvidersStatus,
  type StoredProvidersConfig,
} from "@quietwinners/core";

import { resolveProvidersConfigPath } from "../config.js";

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
      throw new ProvidersConfigError(
        this.filePath,
        `Malformed JSON in providers configuration at ${this.filePath}: ${error instanceof Error ? error.message : String(error)}. Fix or remove the file instead of falling back to defaults.`,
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

  writeSync(config: StoredProvidersConfig): void {
    const problems = validateProvidersConfig(config);
    if (problems.length > 0) {
      const detail = problems.map((p) => `${p.path || "config"}: ${p.problem}`).join("; ");
      throw new ProvidersConfigError(
        this.filePath,
        `Invalid providers configuration: ${detail}`,
      );
    }
    mkdirSync(dirname(this.filePath), { recursive: true, mode: 0o700 });
    writeFileSync(this.filePath, `${JSON.stringify(config, null, 2)}\n`, { mode: 0o600 });
    try {
      chmodSync(this.filePath, 0o600);
    } catch {
      // Ignore permission adjustments on platforms that do not enforce POSIX file modes.
    }
  }

  async write(config: StoredProvidersConfig): Promise<void> {
    this.writeSync(config);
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
  if (envKey) {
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

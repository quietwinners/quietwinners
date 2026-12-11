// Redacted status summary formatting for the CLI without exposing credentials or API keys.
import { OFFICIAL_BYOK_PROVIDERS, type DataSourceProvider, type StoredProvidersConfig } from "@quietwinners/core";

import type { LocalRuntimeConfig } from "./config.js";
import { OFFICIAL_BYOK_ENV_VARS, resolveByokCredentials } from "./providers/configStore.js";

export interface LocalStatusInput {
  config: LocalRuntimeConfig;
  schemaVersion: number;
  sitesCount: number;
  teardownsCount: number;
  cloudConnected: boolean;
  providersConfig: StoredProvidersConfig;
  providers?: readonly DataSourceProvider[];
  env?: NodeJS.ProcessEnv;
}

/**
 * Formats a human-readable local status report covering SQLite storage, Quiet Winners Cloud
 * connection status, optional BYOK backup adapters, custom providers, and per-question overrides.
 * Plaintext tokens and API keys are never included.
 */
export function formatLocalStatus(input: LocalStatusInput): string {
  const env = input.env ?? process.env;
  const lines: string[] = [];

  lines.push(`Database: ${input.config.dbPath} (schema v${input.schemaVersion})`);
  lines.push(`Sites: ${input.sitesCount} | Saved teardowns: ${input.teardownsCount}`);

  const cloudEnabled = input.providersConfig.cloud?.enabled ?? true;
  if (input.cloudConnected && cloudEnabled) {
    lines.push(`Quiet Winners Cloud: connected (${input.config.apiUrl})`);
  } else if (input.cloudConnected && !cloudEnabled) {
    lines.push(
      `Quiet Winners Cloud: token present but disabled in ${input.config.providersConfigPath}`,
    );
  } else {
    lines.push("Quiet Winners Cloud: not connected (offline local mode)");
  }

  lines.push(`Providers config: ${input.config.providersConfigPath}`);
  lines.push("Optional BYOK providers:");
  for (const id of OFFICIAL_BYOK_PROVIDERS) {
    const resolved = resolveByokCredentials(id, input.providersConfig, env);
    const envName = OFFICIAL_BYOK_ENV_VARS[id];
    let state: string;
    if (!resolved.enabled) {
      state = "disabled";
    } else if (resolved.apiKey) {
      const origin = resolved.source === "env" ? `env ${envName}` : "providers.json";
      state = `configured (${origin})`;
    } else {
      state = `unconfigured (set ${envName} or add to providers.json)`;
    }
    lines.push(`  - ${id}: ${state}`);
  }

  const customProviders = (input.providers ?? []).filter((p) => p.tier === "custom");
  if (customProviders.length > 0) {
    lines.push("Custom providers:");
    for (const p of customProviders) {
      lines.push(`  - ${p.id} (${p.displayName}): ${p.isConfigured() ? "configured" : "unconfigured"}`);
    }
  }

  const overrides = Object.entries(input.providersConfig.questionOverrides ?? {}).sort(([a], [b]) =>
    a.localeCompare(b),
  );
  if (overrides.length > 0) {
    lines.push("Question overrides:");
    for (const [question, providerId] of overrides) {
      lines.push(`  - ${question} -> ${providerId}`);
    }
  } else {
    lines.push("Question overrides: none");
  }

  return `${lines.join("\n")}\n`;
}

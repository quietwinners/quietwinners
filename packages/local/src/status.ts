// Redacted status summary formatting for the CLI without exposing API keys.
import { OFFICIAL_BYOK_PROVIDERS, type DataSourceProvider, type StoredProvidersConfig } from "@quietwinners/core";

import type { LocalRuntimeConfig } from "./config.js";
import { OFFICIAL_BYOK_ENV_VARS, resolveByokCredentials } from "./providers/configStore.js";

export interface LocalStatusInput {
  config: LocalRuntimeConfig;
  schemaVersion: number;
  sitesCount: number;
  teardownsCount: number;
  providersConfig: StoredProvidersConfig;
  providers?: readonly DataSourceProvider[];
  env?: NodeJS.ProcessEnv;
}

/**
 * Formats a human-readable local status report covering SQLite storage, the data provider keys
 * (third-party keys and the Quiet Winners data key), custom providers, and per-question overrides.
 * API keys are never included.
 */
export function formatLocalStatus(input: LocalStatusInput): string {
  const env = input.env ?? process.env;
  const lines: string[] = [];

  lines.push(`Database: ${input.config.dbPath} (schema v${input.schemaVersion})`);
  lines.push(`Sites: ${input.sitesCount} | Saved teardowns: ${input.teardownsCount}`);
  lines.push(`Providers config: ${input.config.providersConfigPath}`);
  lines.push("Free public sources: always on (no key needed)");
  lines.push("Data provider keys (your third-party keys are used before the Quiet Winners data key):");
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
      state = `not set (set ${envName} or add it to providers.json)`;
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
    lines.push("Provider overrides:");
    for (const [question, providerId] of overrides) {
      lines.push(`  - ${question} -> ${providerId}`);
    }
  } else {
    lines.push("Provider overrides: none");
  }

  return `${lines.join("\n")}\n`;
}

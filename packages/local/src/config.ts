// Local configuration, data directory resolution, and stored account credentials.
import { chmodSync, existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";

export const DEFAULT_REMOTE_API_URL = "https://mcp.quietwinners.com/mcp";
export const DEFAULT_VIEWER_HOST = "127.0.0.1";
export const DEFAULT_VIEWER_PORT = 3478;

export interface StoredLocalConfig {
  token?: string;
  apiUrl?: string;
  updatedAt?: string;
}

export interface LocalRuntimeConfig {
  dataDir: string;
  dbPath: string;
  playbooksDir: string;
  configPath: string;
  providersConfigPath: string;
  apiUrl: string;
  token: string | null;
  viewerOrigin: string | null;
}

export function defaultDataDir(env: NodeJS.ProcessEnv = process.env): string {
  if (env.QUIETWINNERS_HOME?.trim()) {
    return resolve(env.QUIETWINNERS_HOME.trim());
  }
  return join(homedir(), ".quietwinners");
}

export function resolveConfigPath(env: NodeJS.ProcessEnv = process.env): string {
  return join(defaultDataDir(env), "config.json");
}

export function resolveProvidersConfigPath(
  overridePath?: string,
  env: NodeJS.ProcessEnv = process.env,
): string {
  if (overridePath?.trim()) {
    return resolve(overridePath.trim());
  }
  if (env.QUIETWINNERS_PROVIDERS_CONFIG?.trim()) {
    return resolve(env.QUIETWINNERS_PROVIDERS_CONFIG.trim());
  }
  return join(defaultDataDir(env), "providers.json");
}

export function resolveDbPath(
  overridePath?: string,
  env: NodeJS.ProcessEnv = process.env,
): string {
  if (overridePath?.trim()) {
    return overridePath.trim() === ":memory:" ? ":memory:" : resolve(overridePath.trim());
  }
  if (env.QUIETWINNERS_DB?.trim()) {
    const raw = env.QUIETWINNERS_DB.trim();
    return raw === ":memory:" ? ":memory:" : resolve(raw);
  }
  return join(defaultDataDir(env), "quietwinners.db");
}

export function resolvePlaybooksDir(
  overridePath?: string,
  env: NodeJS.ProcessEnv = process.env,
): string {
  if (overridePath?.trim()) {
    return resolve(overridePath.trim());
  }
  if (env.QUIETWINNERS_PLAYBOOKS_DIR?.trim()) {
    return resolve(env.QUIETWINNERS_PLAYBOOKS_DIR.trim());
  }
  return join(defaultDataDir(env), "playbooks");
}

export function readStoredConfig(configPath = resolveConfigPath()): StoredLocalConfig {
  if (!existsSync(configPath)) return {};
  try {
    const parsed = JSON.parse(readFileSync(configPath, "utf8")) as unknown;
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return {};
    const record = parsed as Record<string, unknown>;
    return {
      ...(typeof record.token === "string" && record.token.trim() ? { token: record.token.trim() } : {}),
      ...(typeof record.apiUrl === "string" && record.apiUrl.trim() ? { apiUrl: record.apiUrl.trim() } : {}),
      ...(typeof record.updatedAt === "string" ? { updatedAt: record.updatedAt } : {}),
    };
  } catch {
    return {};
  }
}

export function writeStoredConfig(
  config: StoredLocalConfig,
  configPath = resolveConfigPath(),
): void {
  const dir = dirname(configPath);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const payload = JSON.stringify(
    {
      ...config,
      updatedAt: new Date().toISOString(),
    },
    null,
    2,
  );
  writeFileSync(configPath, `${payload}\n`, { mode: 0o600 });
  try {
    chmodSync(configPath, 0o600);
  } catch {
    // Ignore permission adjustments on platforms that do not enforce POSIX file modes.
  }
}

export function clearStoredToken(configPath = resolveConfigPath()): boolean {
  if (!existsSync(configPath)) return false;
  const current = readStoredConfig(configPath);
  if (!current.token) return false;
  const next: StoredLocalConfig = { ...current };
  delete next.token;
  if (!next.apiUrl) {
    unlinkSync(configPath);
  } else {
    writeStoredConfig(next, configPath);
  }
  return true;
}

export function normalizeEndpointForComparison(raw: string | undefined): string | undefined {
  const trimmed = raw?.trim();
  if (!trimmed) return undefined;
  try {
    return new URL(trimmed).href.replace(/\/+$/, "");
  } catch {
    return trimmed.replace(/\/+$/, "");
  }
}

export function resolveExpectedEnvApiUrl(env: NodeJS.ProcessEnv = process.env): string {
  const raw = env.QUIETWINNERS_API_URL?.trim() || DEFAULT_REMOTE_API_URL;
  return normalizeEndpointForComparison(raw) ?? DEFAULT_REMOTE_API_URL;
}

export function loadLocalConfig(
  options: {
    dbPath?: string;
    playbooksDir?: string;
    configPath?: string;
    providersConfigPath?: string;
    token?: string | null;
    apiUrl?: string;
    viewerOrigin?: string | null;
  } = {},
  env: NodeJS.ProcessEnv = process.env,
): LocalRuntimeConfig {
  const dataDir = defaultDataDir(env);
  const configPath = options.configPath ?? resolveConfigPath(env);
  const providersConfigPath = resolveProvidersConfigPath(options.providersConfigPath, env);
  const stored = readStoredConfig(configPath);
  const apiUrl = (
    options.apiUrl ??
    (env.QUIETWINNERS_API_URL?.trim() || undefined) ??
    stored.apiUrl ??
    DEFAULT_REMOTE_API_URL
  ).replace(/\/+$/, "");
  const expectedEnvApiUrl = resolveExpectedEnvApiUrl(env);
  const envToken =
    normalizeEndpointForComparison(apiUrl) === expectedEnvApiUrl
      ? (env.QUIETWINNERS_TOKEN?.trim() || null)
      : null;
  const token =
    options.token !== undefined ? options.token : (envToken ?? stored.token ?? null);
  const viewerOrigin =
    options.viewerOrigin !== undefined
      ? options.viewerOrigin
      : (env.QUIETWINNERS_VIEWER_URL?.trim()?.replace(/\/+$/, "") ?? null);
  return {
    dataDir,
    dbPath: resolveDbPath(options.dbPath, env),
    playbooksDir: resolvePlaybooksDir(options.playbooksDir, env),
    configPath,
    providersConfigPath,
    apiUrl,
    token,
    viewerOrigin,
  };
}

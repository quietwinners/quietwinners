// Local configuration and data directory resolution.
import { homedir } from "node:os";
import { join, resolve } from "node:path";

export const DEFAULT_VIEWER_HOST = "127.0.0.1";
export const DEFAULT_VIEWER_PORT = 3478;

export interface LocalRuntimeConfig {
  dataDir: string;
  dbPath: string;
  playbooksDir: string;
  /** Where uploaded screenshots are stored. */
  mediaDir: string;
  providersConfigPath: string;
  viewerOrigin: string | null;
  publicDns: boolean | string;
}

export function defaultDataDir(env: NodeJS.ProcessEnv = process.env): string {
  if (env.QUIETWINNERS_HOME?.trim()) {
    return resolve(env.QUIETWINNERS_HOME.trim());
  }
  return join(homedir(), ".quietwinners");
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

export function normalizeEndpointForComparison(raw: string | undefined): string | undefined {
  const trimmed = raw?.trim();
  if (!trimmed) return undefined;
  try {
    return new URL(trimmed).href.replace(/\/+$/, "");
  } catch {
    return trimmed.replace(/\/+$/, "");
  }
}

export function resolvePublicDns(
  override?: boolean | string,
  env: NodeJS.ProcessEnv = process.env,
): boolean | string {
  const raw = override !== undefined ? override : env.QUIETWINNERS_PUBLIC_DNS;
  if (typeof raw === "boolean") return raw;
  if (typeof raw !== "string") return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();
  if (lower === "0" || lower === "false" || lower === "no") return false;
  if (lower === "1" || lower === "true" || lower === "yes") return true;
  if (trimmed.startsWith("https://")) return trimmed;
  return true;
}

export function loadLocalConfig(
  options: {
    dbPath?: string;
    playbooksDir?: string;
    mediaDir?: string;
    providersConfigPath?: string;
    viewerOrigin?: string | null;
    publicDns?: boolean | string;
  } = {},
  env: NodeJS.ProcessEnv = process.env,
): LocalRuntimeConfig {
  const viewerOrigin =
    options.viewerOrigin !== undefined
      ? options.viewerOrigin
      : (env.QUIETWINNERS_VIEWER_URL?.trim()?.replace(/\/+$/, "") ?? null);
  return {
    dataDir: defaultDataDir(env),
    dbPath: resolveDbPath(options.dbPath, env),
    playbooksDir: resolvePlaybooksDir(options.playbooksDir, env),
    mediaDir: options.mediaDir ?? join(defaultDataDir(env), "media"),
    providersConfigPath: resolveProvidersConfigPath(options.providersConfigPath, env),
    viewerOrigin,
    publicDns: resolvePublicDns(options.publicDns, env),
  };
}

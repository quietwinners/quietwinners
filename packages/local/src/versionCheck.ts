// Lightweight, non-blocking contract version update check (zero telemetry, zero user data).
import { MCP_CONTRACT, META_SERVER_INFO } from "@quietwinners/core";

export const UPDATE_CHECK_DISABLE_ENV = "QUIETWINNERS_NO_UPDATE_CHECK";

export interface ParsedSemver {
  major: number;
  minor: number;
  patch: number;
  prerelease: readonly string[];
}

export interface VersionCheckResult {
  localVersion: string;
  latestVersion: string | null;
  updateAvailable: boolean;
  source: "remote_mcp" | "provider" | "skipped";
  message: string | null;
}

/**
 * Pluggable interface for future release registry checks in pure local mode.
 * Implementations must never transmit user data, domains, or telemetry.
 */
export interface ReleaseVersionProvider {
  readonly id: string;
  fetchLatestVersion(signal?: AbortSignal): Promise<string | null>;
}

export interface HeaderLookup {
  get(name: string): string | null;
}

export interface ContractVersionNotifierOptions {
  localVersion?: string;
  env?: NodeJS.ProcessEnv;
  onNotice?: (result: VersionCheckResult) => void;
  provider?: ReleaseVersionProvider | null;
}

const SEMVER_RE =
  /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;
const CONTRACT_VERSION_HEADERS = [
  "x-quietwinners-contract-version",
  "x-mcp-contract-version",
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Returns true when version update notices are opted out via environment variable. */
export function isUpdateCheckDisabled(env: NodeJS.ProcessEnv = process.env): boolean {
  const raw = env[UPDATE_CHECK_DISABLE_ENV]?.trim().toLowerCase();
  return raw === "1" || raw === "true" || raw === "yes";
}

/** Parses a semantic version string (`MAJOR.MINOR.PATCH[-prerelease]`). */
export function parseSemver(raw: string): ParsedSemver | null {
  const m = SEMVER_RE.exec(raw.trim());
  if (!m) return null;
  const major = Number.parseInt(m[1]!, 10);
  const minor = Number.parseInt(m[2]!, 10);
  const patch = Number.parseInt(m[3]!, 10);
  if (!Number.isSafeInteger(major) || !Number.isSafeInteger(minor) || !Number.isSafeInteger(patch)) {
    return null;
  }
  const prerelease = m[4] ? m[4].split(".").filter(Boolean) : [];
  return { major, minor, patch, prerelease };
}

/**
 * Compares two semantic version strings following SemVer 2.0.0 precedence.
 * Returns -1 when a < b, 0 when a == b, 1 when a > b, or null if either string is invalid.
 */
export function compareSemver(a: string, b: string): -1 | 0 | 1 | null {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) return null;

  if (pa.major !== pb.major) return pa.major > pb.major ? 1 : -1;
  if (pa.minor !== pb.minor) return pa.minor > pb.minor ? 1 : -1;
  if (pa.patch !== pb.patch) return pa.patch > pb.patch ? 1 : -1;

  if (pa.prerelease.length === 0 && pb.prerelease.length === 0) return 0;
  if (pa.prerelease.length === 0) return 1;
  if (pb.prerelease.length === 0) return -1;

  const len = Math.max(pa.prerelease.length, pb.prerelease.length);
  for (let i = 0; i < len; i += 1) {
    const ai = pa.prerelease[i];
    const bi = pb.prerelease[i];
    if (ai === undefined) return -1;
    if (bi === undefined) return 1;
    if (ai === bi) continue;

    const aNum = /^\d+$/.test(ai);
    const bNum = /^\d+$/.test(bi);
    if (aNum && bNum) {
      const av = Number.parseInt(ai, 10);
      const bv = Number.parseInt(bi, 10);
      if (av !== bv) return av > bv ? 1 : -1;
    } else if (aNum !== bNum) {
      return aNum ? -1 : 1;
    } else {
      return ai > bi ? 1 : -1;
    }
  }
  return 0;
}

/** Returns true strictly when `candidate` is a valid semver newer than `baseline`. */
export function isNewerSemver(candidate: string, baseline: string): boolean {
  return compareSemver(candidate, baseline) === 1;
}

function validSemverString(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  return parseSemver(trimmed) ? trimmed.replace(/^v/, "") : null;
}

/**
 * Extracts a remote server's advertised contract version from `/mcp` HTTP headers or JSON-RPC body
 * (`structuredContent.versions.interface`, `serverInfo.version`, `_meta` serverInfo, or JSON text block).
 */
export function extractRemoteContractVersion(input: {
  headers?: HeaderLookup | null;
  body?: Record<string, unknown> | null;
}): string | null {
  if (input.headers) {
    for (const header of CONTRACT_VERSION_HEADERS) {
      const fromHeader = validSemverString(input.headers.get(header));
      if (fromHeader) return fromHeader;
    }
  }

  const body = input.body;
  if (!isRecord(body)) return null;

  const result = isRecord(body.result) ? body.result : body;

  const structured = isRecord(result.structuredContent) ? result.structuredContent : null;
  if (structured && isRecord(structured.versions)) {
    const ver =
      validSemverString(structured.versions.interface) ??
      validSemverString(structured.versions.registry);
    if (ver) return ver;
  }

  if (isRecord(result.serverInfo)) {
    const ver = validSemverString(result.serverInfo.version);
    if (ver) return ver;
  }

  if (isRecord(result._meta)) {
    const info = result._meta[META_SERVER_INFO];
    if (isRecord(info)) {
      const ver = validSemverString(info.version);
      if (ver) return ver;
    }
  }

  if (isRecord(result.versions)) {
    const ver =
      validSemverString(result.versions.interface) ?? validSemverString(result.versions.registry);
    if (ver) return ver;
  }

  if (Array.isArray(result.content)) {
    for (const block of result.content) {
      if (!isRecord(block) || typeof block.text !== "string") continue;
      try {
        const parsed = JSON.parse(block.text) as unknown;
        if (isRecord(parsed) && isRecord(parsed.versions)) {
          const ver =
            validSemverString(parsed.versions.interface) ??
            validSemverString(parsed.versions.registry);
          if (ver) return ver;
        }
      } catch {
        // Ignore non-JSON text blocks.
      }
    }
  }

  return null;
}

export function formatContractUpdateNotice(remoteVersion: string, localVersion: string): string {
  return `A newer Quiet Winners contract (v${remoteVersion}) is available (local client bundles v${localVersion}). Update your local Quiet Winners client and skills to get the latest tools and schemas. Set ${UPDATE_CHECK_DISABLE_ENV}=1 to disable this notice.`;
}

/**
 * Emits at most one gentle, non-blocking update notice per session/process when a remote `/mcp`
 * server or optional release provider advertises a newer contract version than bundled locally.
 */
export class ContractVersionNotifier {
  readonly localVersion: string;
  private readonly env: NodeJS.ProcessEnv;
  private readonly onNotice?: (result: VersionCheckResult) => void;
  private readonly provider: ReleaseVersionProvider | null;
  private notified = false;
  private lastNotice: VersionCheckResult | null = null;

  constructor(options: ContractVersionNotifierOptions = {}) {
    this.localVersion = options.localVersion ?? MCP_CONTRACT.interfaceVersion;
    this.env = options.env ?? process.env;
    this.onNotice = options.onNotice;
    this.provider = options.provider ?? null;
  }

  hasNotified(): boolean {
    return this.notified;
  }

  getLastNotice(): VersionCheckResult | null {
    return this.lastNotice;
  }

  private emitOnce(
    latestVersion: string,
    source: "remote_mcp" | "provider",
  ): VersionCheckResult | null {
    if (this.notified || isUpdateCheckDisabled(this.env)) return null;
    const cleanLatest = validSemverString(latestVersion);
    if (!cleanLatest || !isNewerSemver(cleanLatest, this.localVersion)) return null;

    this.notified = true;
    const result: VersionCheckResult = {
      localVersion: this.localVersion,
      latestVersion: cleanLatest,
      updateAvailable: true,
      source,
      message: formatContractUpdateNotice(cleanLatest, this.localVersion),
    };
    this.lastNotice = result;
    try {
      this.onNotice?.(result);
    } catch {
      // Update notices are strictly non-blocking and must never throw into callers.
    }
    return result;
  }

  /** Compares a remote server's advertised contract version and emits at most once per process. */
  observeRemoteVersion(remoteVersion: string | null | undefined): VersionCheckResult | null {
    if (!remoteVersion) return null;
    return this.emitOnce(remoteVersion, "remote_mcp");
  }

  /** Extracts and evaluates the advertised contract version from a remote `/mcp` response. */
  observeRemoteMcpResponse(input: {
    headers?: HeaderLookup | null;
    body?: Record<string, unknown> | null;
  }): VersionCheckResult | null {
    const remoteVersion = extractRemoteContractVersion(input);
    return this.observeRemoteVersion(remoteVersion);
  }

  /**
   * Non-blocking provider check for pure local mode. Silently skips when disabled, already
   * notified, or when no release provider is configured (making zero network requests).
   */
  async checkWithProvider(
    options: { timeoutMs?: number } = {},
  ): Promise<VersionCheckResult> {
    const skipped: VersionCheckResult = {
      localVersion: this.localVersion,
      latestVersion: null,
      updateAvailable: false,
      source: "skipped",
      message: null,
    };
    if (this.notified || isUpdateCheckDisabled(this.env) || !this.provider) {
      return skipped;
    }

    const timeoutMs = Math.max(100, Math.min(5_000, Math.floor(options.timeoutMs ?? 2_000)));
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const latest = await this.provider.fetchLatestVersion(controller.signal);
      if (!latest) return skipped;
      const emitted = this.emitOnce(latest, "provider");
      if (emitted) return emitted;
      return {
        localVersion: this.localVersion,
        latestVersion: validSemverString(latest),
        updateAvailable: false,
        source: "provider",
        message: null,
      };
    } catch {
      return skipped;
    } finally {
      clearTimeout(timer);
    }
  }
}

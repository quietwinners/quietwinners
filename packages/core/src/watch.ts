// Pure, browser-safe watchlist helpers: fixed schedules, callback cost estimation, cursors, and mute matching.
import { normalizeHost } from "./host.js";
import type { WatchFrequency } from "./registry.js";

const UTF8_ENCODER = new TextEncoder();

export const KNOWN_WATCH_DIFF_TYPES = [
  "pricing_changed",
  "pricing_variants_detected",
  "pricing_promo_detected",
  "traffic_surge",
  "traffic_drop",
  "new_entrant",
  "rank_jump",
  "crash_watch_entered",
  "site_down",
  "sitemap_surge",
  "blindspot",
  "playbook_alert",
  "operator_new_site_discovered",
  "operator_site_traffic_event",
  "operator_site_status_changed",
] as const;

export type KnownWatchDiffType = (typeof KNOWN_WATCH_DIFF_TYPES)[number];
/** Forward-extensible diff type; unknown strings are handled gracefully as neutral updates. */
export type WatchDiffType = KnownWatchDiffType | (string & {});

export type PricingVariantKind = "suspected_ab_test" | "regional_or_variant_pricing";
export type WatchDiffSource = "site_diffs" | "user_watch_diffs" | "project_radar_items";
export type WatchItemKind =
  | "page_check"
  | "question"
  | "operator_free_monitor"
  | "operator_reverse_lookup";
export type WatchTargetType = "site" | "operator";
export type OperatorIdentityTier = "confirmed" | "likely" | "possible" | "anonymous";
export type OperatorEntityKind = "person" | "company" | "unknown";
export type OperatorLinkTier = "confirmed" | "likely" | "possible";
export type OperatorLinkStatus = "active" | "offline" | "detached";
export type WatchStatus = "active" | "paused_tier_limit" | "paused_restricted" | "stopped";
export type WatchItemStatus =
  | "active"
  | "paused_insufficient_credits"
  | "paused_price_changed"
  | "paused_unavailable"
  | "paused_no_demand"
  | "stopped";
export type WatchFeedbackVerdict = "wrong_fact" | "useful" | "irrelevant";
export type WatchFeedbackTargetType =
  | "site_diff"
  | "user_watch_diff"
  | "radar_item"
  | "playbook"
  | "matrix_cell";

/** Fixed monthly run counts by watch schedule: weekly=4, biweekly=2, monthly=1, event_driven=0. */
export const WATCH_MONTHLY_RUNS: Readonly<Record<WatchFrequency, number>> = {
  weekly: 4,
  biweekly: 2,
  monthly: 1,
  event_driven: 0,
};

const FREQUENCY_RANK: Readonly<Record<WatchFrequency, number>> = {
  event_driven: 0,
  monthly: 1,
  biweekly: 2,
  weekly: 3,
};

/** Returns the fixed number of scheduled runs per month for a watch frequency. */
export function monthlyRunsForFrequency(frequency: WatchFrequency): number {
  return WATCH_MONTHLY_RUNS[frequency];
}

/** Returns true when `frequency` does not exceed the allowed `maxFrequency`. */
export function isWatchFrequencyAllowed(
  frequency: WatchFrequency,
  maxFrequency: WatchFrequency | null,
): boolean {
  if (!maxFrequency) return false;
  if (frequency === "event_driven" || maxFrequency === "event_driven") {
    return frequency === maxFrequency;
  }
  return FREQUENCY_RANK[frequency] <= FREQUENCY_RANK[maxFrequency];
}

/** Canonicalizes a seed site hostname into a stable operator watch target key (`seed:<host>`). */
export function canonicalOperatorTargetKey(seedHost: string): string | null {
  const raw = seedHost.trim();
  const inner = raw.toLowerCase().startsWith("seed:") ? raw.slice(5) : raw;
  const host = normalizeHost(inner);
  return host ? `seed:${host}` : null;
}

/** Identifies local-only SQLite project IDs (prefixed with `proj_`). */
export function isLocalProjectId(projectId: string): boolean {
  return projectId.startsWith("proj_");
}

// ---- Callback-based monthly unit estimation ----

export interface WatchCostItemInput {
  itemKind: WatchItemKind;
  question: string;
  frequency: WatchFrequency;
  /** Number of parameter items queried per run (defaults to 1). */
  itemCount?: number;
  /** When true, an active shared account-level watch item already covers this item at 0 extra cost. */
  alreadyShared?: boolean;
}

export type WatchUnitQuoteValue =
  | number
  | {
      units: number;
      /** Defaults to `"per_run"`, multiplied by fixed monthly runs and itemCount; `"per_month"` applies once per month. */
      basis?: "per_run" | "per_month";
    };

export type WatchUnitQuoteCallback = (item: WatchCostItemInput) => WatchUnitQuoteValue;

export interface WatchItemCostEstimate {
  itemKind: WatchItemKind;
  question: string;
  frequency: WatchFrequency;
  runsPerMonth: number;
  perRunUnits: number;
  monthlyUnits: number;
  alreadyShared: boolean;
}

export interface WatchMonthlyCostEstimate {
  items: WatchItemCostEstimate[];
  totalMonthlyUnits: number;
}

/**
 * Estimates fixed-schedule monthly units using a caller-supplied unit quote callback.
 */
export function estimateWatchMonthlyUnits(
  items: readonly WatchCostItemInput[],
  quoteUnits: WatchUnitQuoteCallback,
): WatchMonthlyCostEstimate {
  const out: WatchItemCostEstimate[] = [];
  let totalMonthlyUnits = 0;

  for (const item of items) {
    const runsPerMonth = monthlyRunsForFrequency(item.frequency);
    const count =
      typeof item.itemCount === "number" && Number.isFinite(item.itemCount) && item.itemCount > 0
        ? Math.floor(item.itemCount)
        : 1;
    const alreadyShared = Boolean(item.alreadyShared);
    const raw = quoteUnits(item);
    const unitValue = typeof raw === "number" ? raw : raw.units;
    const basis = typeof raw === "number" ? "per_run" : (raw.basis ?? "per_run");
    const safeUnits = Number.isFinite(unitValue) && unitValue > 0 ? unitValue : 0;

    const monthlyUnits = alreadyShared
      ? 0
      : basis === "per_month"
        ? safeUnits
        : safeUnits * runsPerMonth * count;
    const perRunUnits =
      basis === "per_month" ? (runsPerMonth > 0 ? safeUnits / runsPerMonth : 0) : safeUnits * count;

    totalMonthlyUnits += monthlyUnits;
    out.push({
      itemKind: item.itemKind,
      question: item.question,
      frequency: item.frequency,
      runsPerMonth,
      perRunUnits,
      monthlyUnits,
      alreadyShared,
    });
  }

  return { items: out, totalMonthlyUnits };
}

// ---- Browser-safe stateless watch updates cursor ----

export interface WatchUpdatesCursor {
  /** Monotonic item ID (such as a UUIDv7) marking the last returned entry. */
  lastId: string;
  /** Optional ISO timestamp for lookback window checks. */
  createdAt?: string;
  /** Optional source tag for tie-breaking merged feeds. */
  source?: WatchDiffSource;
}

const VALID_DIFF_SOURCES: ReadonlySet<string> = new Set<WatchDiffSource>([
  "site_diffs",
  "user_watch_diffs",
  "project_radar_items",
]);

const BASE64_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

function encodeUtf8Base64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i]!;
    const b1 = i + 1 < bytes.length ? bytes[i + 1]! : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2]! : 0;
    const triple = (b0 << 16) | (b1 << 8) | b2;
    out += BASE64_ALPHABET[(triple >> 18) & 0x3f];
    out += BASE64_ALPHABET[(triple >> 12) & 0x3f];
    if (i + 1 < bytes.length) out += BASE64_ALPHABET[(triple >> 6) & 0x3f];
    if (i + 2 < bytes.length) out += BASE64_ALPHABET[triple & 0x3f];
  }
  return out.replace(/\+/g, "-").replace(/\//g, "_");
}

function decodeUtf8Base64Url(token: string): string | null {
  if (!/^[A-Za-z0-9_-]+$/.test(token)) return null;
  const standard = token.replace(/-/g, "+").replace(/_/g, "/");
  const mod = standard.length % 4;
  if (mod === 1) return null;
  const padded = mod === 0 ? standard : standard + "=".repeat(4 - mod);
  const bytes: number[] = [];
  for (let i = 0; i < padded.length; i += 4) {
    const c0 = BASE64_ALPHABET.indexOf(padded[i]!);
    const c1 = BASE64_ALPHABET.indexOf(padded[i + 1]!);
    const c2 = padded[i + 2] === "=" ? 0 : BASE64_ALPHABET.indexOf(padded[i + 2]!);
    const c3 = padded[i + 3] === "=" ? 0 : BASE64_ALPHABET.indexOf(padded[i + 3]!);
    if (c0 < 0 || c1 < 0 || c2 < 0 || c3 < 0) return null;
    const triple = (c0 << 18) | (c1 << 12) | (c2 << 6) | c3;
    bytes.push((triple >> 16) & 0xff);
    if (padded[i + 2] !== "=") bytes.push((triple >> 8) & 0xff);
    if (padded[i + 3] !== "=") bytes.push(triple & 0xff);
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(new Uint8Array(bytes));
  } catch {
    return null;
  }
}

/** Encodes a stateless watch updates cursor into a compact base64url string. */
export function encodeWatchCursor(cursor: WatchUpdatesCursor): string {
  const id = cursor.lastId.trim();
  if (!id) throw new Error("watch cursor requires a non-empty lastId");
  const payload: Record<string, string> = { i: id };
  if (cursor.createdAt) payload.t = cursor.createdAt;
  if (cursor.source) payload.s = cursor.source;
  return encodeUtf8Base64Url(JSON.stringify(payload));
}

/** Decodes and validates a stateless watch updates cursor, returning null when invalid. */
export function decodeWatchCursor(raw: string): WatchUpdatesCursor | null {
  if (typeof raw !== "string" || !raw.length || raw.length > 512) return null;
  const decoded = decodeUtf8Base64Url(raw);
  if (!decoded) return null;
  try {
    const parsed = JSON.parse(decoded) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    if (typeof parsed.i !== "string" || !parsed.i.trim() || parsed.i.length > 128) return null;
    const out: WatchUpdatesCursor = { lastId: parsed.i };
    if (parsed.t !== undefined) {
      if (typeof parsed.t !== "string" || !parsed.t.trim() || parsed.t.length > 64) return null;
      out.createdAt = parsed.t;
    }
    if (parsed.s !== undefined) {
      if (typeof parsed.s !== "string" || !VALID_DIFF_SOURCES.has(parsed.s)) return null;
      out.source = parsed.s as WatchDiffSource;
    }
    return out;
  } catch {
    return null;
  }
}

// ---- Dual-layer and All-Projects summary mute matching ----

export interface WatchMuteScope {
  host?: string;
  diffType?: string;
  question?: string;
  /** Suppresses items whose impact score is strictly below this threshold. */
  minImpactScore?: number;
}

export interface WatchMuteRule {
  scope: "account" | "project";
  projectId?: string | null;
  match: WatchMuteScope;
}

export interface WatchUpdateCandidate {
  host: string | null;
  diffType: string;
  question?: string | null;
  impactScore?: number | null;
  /** Linked active project IDs for this update. */
  projectIds: readonly string[];
  /** True when surfaced via an account-pinned watch or account-level stream. */
  accountLevel: boolean;
}

function normalizeMuteHost(host: string): string {
  return normalizeHost(host) ?? host.trim().toLowerCase();
}

/** Produces a canonical JSON key for a mute rule scope (useful for deduplication). */
export function canonicalMuteScopeJson(scope: WatchMuteScope): string {
  const normalized: Record<string, string | number> = {};
  if (typeof scope.diffType === "string" && scope.diffType.trim()) {
    normalized.diff_type = scope.diffType.trim();
  }
  if (typeof scope.host === "string" && scope.host.trim()) {
    normalized.host = normalizeMuteHost(scope.host);
  }
  if (typeof scope.minImpactScore === "number" && Number.isFinite(scope.minImpactScore)) {
    normalized.min_impact_score = scope.minImpactScore;
  }
  if (typeof scope.question === "string" && scope.question.trim()) {
    normalized.question = scope.question.trim();
  }
  const keys = Object.keys(normalized).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${JSON.stringify(normalized[k])}`).join(",")}}`;
}

/** Pure, browser-safe FNV-1a 64-bit hex fingerprint over UTF-8 bytes for deduplicating mute rules. */
export function muteRuleHash(scope: WatchMuteScope): string {
  const bytes = UTF8_ENCODER.encode(canonicalMuteScopeJson(scope));
  let hash = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  const mask = 0xffffffffffffffffn;
  for (const byte of bytes) {
    hash ^= BigInt(byte);
    hash = (hash * prime) & mask;
  }
  return hash.toString(16).padStart(16, "0");
}

/** Returns true when a single mute rule's criteria all match the candidate update. */
export function doesMuteRuleMatch(
  match: WatchMuteScope,
  item: Pick<WatchUpdateCandidate, "host" | "diffType" | "question" | "impactScore">,
): boolean {
  let hasCriterion = false;

  if (typeof match.host === "string" && match.host.trim()) {
    hasCriterion = true;
    if (!item.host || normalizeMuteHost(item.host) !== normalizeMuteHost(match.host)) {
      return false;
    }
  }
  if (typeof match.diffType === "string" && match.diffType.trim()) {
    hasCriterion = true;
    if (item.diffType !== match.diffType.trim()) return false;
  }
  if (typeof match.question === "string" && match.question.trim()) {
    hasCriterion = true;
    if (!item.question || item.question !== match.question.trim()) return false;
  }
  if (typeof match.minImpactScore === "number" && Number.isFinite(match.minImpactScore)) {
    hasCriterion = true;
    if (
      typeof item.impactScore !== "number" ||
      !Number.isFinite(item.impactScore) ||
      item.impactScore >= match.minImpactScore
    ) {
      return false;
    }
  }

  return hasCriterion;
}

/**
 * Evaluates dual-layer account + project mute rules across single-project and All-Projects views:
 * - Account-level mute rules veto matching updates across every view.
 * - Single-project view (`options.projectId` provided) checks account rules union that project's rules.
 * - All-Projects summary view (`options.projectId` omitted/null) shows the item if it is NOT
 *   account-muted AND at least one linked active project or account-pinned destination is unmuted.
 */
export function isWatchUpdateMuted(
  item: WatchUpdateCandidate,
  rules: readonly WatchMuteRule[],
  options: { projectId?: string | null } = {},
): boolean {
  // 1. Account-level mutes always veto (whether projectId is null or omitted/undefined).
  for (const rule of rules) {
    if (rule.scope === "account" && doesMuteRuleMatch(rule.match, item)) {
      return true;
    }
  }

  const targetProjectId = options.projectId?.trim() || null;

  // 2. Single-project view: check account (already done) union that project's rules.
  if (targetProjectId) {
    for (const rule of rules) {
      if (
        rule.scope === "project" &&
        rule.projectId === targetProjectId &&
        doesMuteRuleMatch(rule.match, item)
      ) {
        return true;
      }
    }
    return false;
  }

  // 3. All-Projects summary view: visible if accountLevel is true, or at least one linked
  // active project destination is unmuted. Items with neither are hidden (muted).
  if (item.accountLevel) return false;
  if (item.projectIds.length === 0) return true;

  for (const pid of item.projectIds) {
    const mutedInProject = rules.some(
      (rule) =>
        rule.scope === "project" &&
        rule.projectId === pid &&
        doesMuteRuleMatch(rule.match, item),
    );
    if (!mutedInProject) return false;
  }
  return true;
}

/** Convenience negation of `isWatchUpdateMuted`. */
export function isWatchUpdateVisible(
  item: WatchUpdateCandidate,
  rules: readonly WatchMuteRule[],
  options: { projectId?: string | null } = {},
): boolean {
  return !isWatchUpdateMuted(item, rules, options);
}

/** Filters a list of candidate watch updates according to dual-layer mute rules. */
export function filterVisibleWatchUpdates<T extends WatchUpdateCandidate>(
  items: readonly T[],
  rules: readonly WatchMuteRule[],
  options: { projectId?: string | null } = {},
): T[] {
  return items.filter((item) => isWatchUpdateVisible(item, rules, options));
}

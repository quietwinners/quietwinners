// Pure, browser-safe data source provider interface, 4-tier routing priority, and config schema.
import { type McpFieldProblem, validateSchema } from "./schema.js";

/** Four-tier provider priority: free public -> cloud account -> user BYOK -> custom plugins. */
export const PROVIDER_TIERS = ["free", "cloud", "byok", "custom"] as const;
export type ProviderTier = (typeof PROVIDER_TIERS)[number];

/** Optional user-supplied official bring-your-own-key (BYOK) provider adapters. */
export const OFFICIAL_BYOK_PROVIDERS = [
  "similarweb",
  "ahrefs",
  "semrush",
  "firecrawl",
  "tavily",
] as const;
export type OfficialByokProviderId = (typeof OFFICIAL_BYOK_PROVIDERS)[number];

export type ProviderId =
  | "free_public"
  | "quietwinners_cloud"
  | OfficialByokProviderId
  | (string & {});

export interface ProviderFetchRequest {
  host: string;
  questions: readonly string[];
  params?: Readonly<Record<string, string>>;
  maxCredits?: number;
}

export interface ProviderQuestionResult {
  question: string;
  status: "ok" | "cached" | "not_found" | "not_applicable" | "failed" | "rejected";
  chargedCredits?: number;
  asOf?: string | null;
  value?: unknown;
  summary?: string | null;
  records?: unknown[];
  errorCode?: string | null;
  errorMessage?: string | null;
}

export type ProviderFetchOutcome =
  | {
      status: "done";
      providerId: ProviderId;
      tier: ProviderTier;
      results: ProviderQuestionResult[];
      chargedCredits?: number;
    }
  | {
      status: "pending";
      providerId: ProviderId;
      tier: ProviderTier;
      taskId: string;
      retryAfterSeconds: number;
      etaSeconds?: number | null;
    }
  | {
      status: "unconfigured";
      providerId: ProviderId;
      tier: ProviderTier;
      reason: string;
    }
  | {
      status: "error";
      providerId: ProviderId;
      tier: ProviderTier;
      code: string;
      retryable: boolean;
      message: string;
      retryAfterSeconds?: number;
    };

export interface DataSourceProvider {
  readonly id: ProviderId;
  readonly tier: ProviderTier;
  readonly displayName: string;
  supportsQuestion(question: string): boolean;
  isConfigured(): boolean;
  fetch(request: ProviderFetchRequest): Promise<ProviderFetchOutcome>;
}

// ---- Provider config storage schema (validated via schema.ts, zero external validator deps) ----

export interface ProviderEntryConfig {
  enabled: boolean;
  apiKey?: string;
  baseUrl?: string;
  extra?: Record<string, string>;
}

export interface StoredProvidersConfig {
  version: 1;
  tierOrder?: ProviderTier[];
  cloud?: {
    enabled: boolean;
    apiUrl?: string;
  };
  /** User-supplied BYOK adapter credentials (optional backup to Quiet Winners Cloud). */
  byok?: Partial<Record<OfficialByokProviderId, ProviderEntryConfig>>;
  /** Custom user-registered data source adapters. */
  custom?: Record<string, ProviderEntryConfig>;
  /** Optional per-question override mapping `<question_id>` to a preferred `ProviderId`. */
  questionOverrides?: Record<string, string>;
}

export interface RedactedProviderEntry {
  enabled: boolean;
  configured: boolean;
  baseUrl?: string;
}

export interface RedactedProvidersStatus {
  version: 1;
  tierOrder: ProviderTier[];
  cloud: { enabled: boolean; apiUrl?: string };
  byok: Partial<Record<OfficialByokProviderId, RedactedProviderEntry>>;
  custom: Record<string, RedactedProviderEntry>;
  questionOverrides: Record<string, string>;
}

/** Storage contract for reading and persisting local provider settings without coupling to Node fs. */
export interface ProviderConfigStore {
  read(): Promise<StoredProvidersConfig>;
  write(config: StoredProvidersConfig): Promise<void>;
}

const PROVIDER_ENTRY_SCHEMA: Record<string, unknown> = {
  type: "object",
  properties: {
    enabled: { type: "boolean" },
    apiKey: { type: "string", minLength: 1, maxLength: 512 },
    baseUrl: { type: "string", pattern: "^https?://\\S+$", maxLength: 512 },
    extra: {
      type: "object",
      additionalProperties: { type: "string", maxLength: 512 },
      maxProperties: 20,
    },
  },
  required: ["enabled"],
  additionalProperties: false,
};

export const PROVIDER_CONFIG_SCHEMA: Record<string, unknown> = {
  type: "object",
  properties: {
    version: { const: 1 },
    tierOrder: {
      type: "array",
      minItems: 1,
      maxItems: 4,
      uniqueItems: true,
      items: { type: "string", enum: [...PROVIDER_TIERS] },
    },
    cloud: {
      type: "object",
      properties: {
        enabled: { type: "boolean" },
        apiUrl: { type: "string", pattern: "^https?://\\S+$", maxLength: 512 },
      },
      required: ["enabled"],
      additionalProperties: false,
    },
    byok: {
      type: "object",
      properties: Object.fromEntries(
        OFFICIAL_BYOK_PROVIDERS.map((id) => [id, PROVIDER_ENTRY_SCHEMA]),
      ),
      additionalProperties: false,
    },
    custom: {
      type: "object",
      maxProperties: 20,
      additionalProperties: PROVIDER_ENTRY_SCHEMA,
    },
    questionOverrides: {
      type: "object",
      maxProperties: 100,
      additionalProperties: { type: "string", minLength: 1, maxLength: 64 },
    },
  },
  required: ["version"],
  additionalProperties: false,
};

export function defaultProvidersConfig(): StoredProvidersConfig {
  return {
    version: 1,
    tierOrder: [...PROVIDER_TIERS],
    cloud: { enabled: true },
    byok: {},
    custom: {},
    questionOverrides: {},
  };
}

/** Validates a provider configuration object using the built-in JSON Schema validator. */
export function validateProvidersConfig(value: unknown): McpFieldProblem[] {
  return validateSchema(PROVIDER_CONFIG_SCHEMA, value, PROVIDER_CONFIG_SCHEMA, "");
}

/** Returns a UI- and CLI-safe view of provider configuration that never exposes plaintext keys. */
export function redactProvidersConfig(config: StoredProvidersConfig): RedactedProvidersStatus {
  const tierOrder = config.tierOrder?.length ? [...config.tierOrder] : [...PROVIDER_TIERS];
  const byok: Partial<Record<OfficialByokProviderId, RedactedProviderEntry>> = {};
  for (const id of OFFICIAL_BYOK_PROVIDERS) {
    const entry = config.byok?.[id];
    if (!entry) continue;
    byok[id] = {
      enabled: entry.enabled,
      configured: Boolean(entry.apiKey && entry.apiKey.trim().length > 0),
      ...(entry.baseUrl ? { baseUrl: entry.baseUrl } : {}),
    };
  }
  const custom: Record<string, RedactedProviderEntry> = {};
  for (const [id, entry] of Object.entries(config.custom ?? {})) {
    custom[id] = {
      enabled: entry.enabled,
      configured: Boolean(entry.apiKey && entry.apiKey.trim().length > 0),
      ...(entry.baseUrl ? { baseUrl: entry.baseUrl } : {}),
    };
  }
  return {
    version: 1,
    tierOrder,
    cloud: {
      enabled: config.cloud?.enabled ?? true,
      ...(config.cloud?.apiUrl ? { apiUrl: config.cloud.apiUrl } : {}),
    },
    byok,
    custom,
    questionOverrides: { ...(config.questionOverrides ?? {}) },
  };
}

/**
 * Resolves ordered candidate providers for a single question according to the 4-tier priority
 * (`free -> cloud -> byok -> custom`) and any per-question override.
 */
export function resolveProviderCandidates(
  question: string,
  providers: readonly DataSourceProvider[],
  config: Pick<StoredProvidersConfig, "tierOrder" | "questionOverrides"> = {},
): DataSourceProvider[] {
  const supported = providers.filter((p) => p.supportsQuestion(question));
  const tierOrder = config.tierOrder?.length ? config.tierOrder : PROVIDER_TIERS;
  const tierRank = new Map<ProviderTier, number>(tierOrder.map((t, i) => [t, i]));
  const overrideId = config.questionOverrides?.[question];

  return [...supported].sort((a, b) => {
    if (overrideId) {
      if (a.id === overrideId && b.id !== overrideId) return -1;
      if (b.id === overrideId && a.id !== overrideId) return 1;
    }
    const rankA = tierRank.get(a.tier) ?? PROVIDER_TIERS.length;
    const rankB = tierRank.get(b.tier) ?? PROVIDER_TIERS.length;
    return rankA - rankB;
  });
}

/**
 * Executes a provider fetch along the resolved tier chain with strict failure semantics:
 * only unconfigured providers fall through to the next tier. A configured provider that fails
 * returns its error immediately instead of silently falling through to spend on another tier.
 *
 * For multi-question batches, every candidate provider must support all requested questions.
 * If questions map to different `questionOverrides` targets (or only a subset has an override),
 * returns `INVALID_ARGUMENTS` so callers split or group questions via `resolveProviderCandidates`.
 */
export async function routeProviderFetch(
  request: ProviderFetchRequest,
  providers: readonly DataSourceProvider[],
  config: Pick<StoredProvidersConfig, "tierOrder" | "questionOverrides"> = {},
): Promise<ProviderFetchOutcome> {
  if (request.questions.length === 0) {
    return {
      status: "error",
      providerId: "free_public",
      tier: "free",
      code: "INVALID_ARGUMENTS",
      retryable: false,
      message: "At least one question is required to fetch site data.",
    };
  }

  const overrides = config.questionOverrides ?? {};
  const overrideTargets = new Set<string | null>();
  for (const question of request.questions) {
    const raw = overrides[question];
    const normalized = typeof raw === "string" && raw.trim().length > 0 ? raw.trim() : null;
    overrideTargets.add(normalized);
  }
  if (overrideTargets.size > 1) {
    return {
      status: "error",
      providerId: "free_public",
      tier: "free",
      code: "INVALID_ARGUMENTS",
      retryable: false,
      message:
        "Requested questions resolve to different questionOverrides providers; group or split questions per provider using resolveProviderCandidates before calling routeProviderFetch.",
    };
  }

  const sharedOverrideId = [...overrideTargets][0] ?? null;
  const supported = providers.filter((p) => request.questions.every((q) => p.supportsQuestion(q)));
  const tierOrder = config.tierOrder?.length ? config.tierOrder : PROVIDER_TIERS;
  const tierRank = new Map<ProviderTier, number>(tierOrder.map((t, i) => [t, i]));
  const effectiveOverrideId =
    sharedOverrideId && supported.some((p) => p.id === sharedOverrideId)
      ? sharedOverrideId
      : null;

  const candidates = [...supported].sort((a, b) => {
    if (effectiveOverrideId) {
      if (a.id === effectiveOverrideId && b.id !== effectiveOverrideId) return -1;
      if (b.id === effectiveOverrideId && a.id !== effectiveOverrideId) return 1;
    }
    const rankA = tierRank.get(a.tier) ?? PROVIDER_TIERS.length;
    const rankB = tierRank.get(b.tier) ?? PROVIDER_TIERS.length;
    return rankA - rankB;
  });

  let lastUnconfigured: ProviderFetchOutcome | null = null;

  for (const provider of candidates) {
    if (!provider.isConfigured()) {
      lastUnconfigured = {
        status: "unconfigured",
        providerId: provider.id,
        tier: provider.tier,
        reason: `${provider.displayName} is not configured.`,
      };
      continue;
    }
    const outcome = await provider.fetch(request);
    if (outcome.status === "unconfigured") {
      lastUnconfigured = outcome;
      continue;
    }
    // Done, pending, or configured error: return immediately without falling through.
    return outcome;
  }

  return (
    lastUnconfigured ?? {
      status: "unconfigured",
      providerId: "quietwinners_cloud",
      tier: "cloud",
      reason: "No configured provider supports all requested questions.",
    }
  );
}

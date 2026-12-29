// Pure, browser-safe data source provider interface, tiered routing priority, and config schema.
import { type McpFieldProblem, validateSchema } from "./schema.js";

/** Provider priority: free public sources -> keyed providers -> custom adapters. */
export const PROVIDER_TIERS = ["free", "byok", "custom"] as const;
export type ProviderTier = (typeof PROVIDER_TIERS)[number];

/**
 * Built-in keyed providers, in default routing order. Third-party keys come first; the
 * Quiet Winners data key comes last, so a question that several keys can answer uses the
 * user's own third-party key unless `questionOverrides` says otherwise.
 */
export const OFFICIAL_BYOK_PROVIDERS = [
  "similarweb",
  "ahrefs",
  "semrush",
  "firecrawl",
  "tavily",
  "quietwinners",
] as const;
export type OfficialByokProviderId = (typeof OFFICIAL_BYOK_PROVIDERS)[number];

export type ProviderId = "free_public" | OfficialByokProviderId | (string & {});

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
      /** Structured error data from the provider, such as the credits a quote needs. */
      details?: Record<string, unknown>;
    };

export interface DataSourceProvider {
  readonly id: ProviderId;
  readonly tier: ProviderTier;
  readonly displayName: string;
  /** Environment variable that holds this provider's key, named when telling the user how to add one. */
  readonly keyEnvVar?: string;
  supportsQuestion(question: string): boolean;
  /**
   * Whether it can answer with these parameters, for a question it answers only in one of its forms:
   * a web search finds posts by words but cannot open the thread behind a link. Left out, it takes all.
   */
  takesParams?(question: string, params: Readonly<Record<string, string>>): boolean;
  isConfigured(): boolean;
  fetch(request: ProviderFetchRequest): Promise<ProviderFetchOutcome>;
}

/** Whether a provider answers a question asked with these parameters. */
export function providerAnswers(
  provider: DataSourceProvider,
  question: string,
  params: Readonly<Record<string, string>> = {},
): boolean {
  return provider.supportsQuestion(question) && (provider.takesParams?.(question, params) ?? true);
}

/** What a message about a missing key says was asked for: a question, or the form of it that takes another key. */
export function askedFor(question: string, params: Readonly<Record<string, string>> = {}): string {
  return question === "social.mentions" && params.url !== undefined ? `${question} by link` : question;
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
  /** Keys for the built-in providers, including the Quiet Winners data key. */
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
      maxItems: PROVIDER_TIERS.length,
      uniqueItems: true,
      items: { type: "string", enum: [...PROVIDER_TIERS] },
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
    byok: {},
    custom: {},
    questionOverrides: {},
  };
}

export interface ValidateProvidersConfigOptions {
  providers?: readonly DataSourceProvider[];
  knownQuestions?: ReadonlySet<string> | ReadonlyMap<string, unknown>;
}

/**
 * Validates `questionOverrides` entries against registered providers and optional known question IDs.
 * Rejects unknown question IDs, unknown/typo provider IDs, and providers that do not support the question.
 */
export function validateProviderQuestionOverrides(
  overrides: Readonly<Record<string, string>> | undefined,
  providers: readonly DataSourceProvider[],
  knownQuestions?: ReadonlySet<string> | ReadonlyMap<string, unknown>,
): McpFieldProblem[] {
  if (!overrides) return [];
  const problems: McpFieldProblem[] = [];
  const byId = new Map<string, DataSourceProvider>(providers.map((p) => [p.id, p]));
  for (const [question, rawProviderId] of Object.entries(overrides)) {
    const providerId = typeof rawProviderId === "string" ? rawProviderId.trim() : "";
    if (knownQuestions && !knownQuestions.has(question)) {
      problems.push({
        path: `questionOverrides.${question}`,
        problem: `unknown research item id "${question}"`,
      });
      continue;
    }
    const target = byId.get(providerId);
    if (!target) {
      problems.push({
        path: `questionOverrides.${question}`,
        problem: `unknown provider "${providerId}"`,
      });
      continue;
    }
    if (!target.supportsQuestion(question)) {
      problems.push({
        path: `questionOverrides.${question}`,
        problem: `provider "${target.id}" (${target.displayName}) does not support research item "${question}"`,
      });
    }
  }
  return problems;
}

/** Validates a provider configuration object using the built-in JSON Schema validator. */
export function validateProvidersConfig(
  value: unknown,
  options?: ValidateProvidersConfigOptions,
): McpFieldProblem[] {
  const problems = validateSchema(PROVIDER_CONFIG_SCHEMA, value, PROVIDER_CONFIG_SCHEMA, "");
  if (problems.length > 0 || !options?.providers) {
    return problems;
  }
  const cfg = value as StoredProvidersConfig;
  return validateProviderQuestionOverrides(
    cfg.questionOverrides,
    options.providers,
    options.knownQuestions,
  );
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
    byok,
    custom,
    questionOverrides: { ...(config.questionOverrides ?? {}) },
  };
}

/**
 * Resolves ordered candidate providers for a single question according to the tier priority
 * (`free -> byok -> custom`, providers keep their registration order inside a tier) and any
 * per-question override.
 *
 * When a question has an explicit per-question override, candidate selection is restricted
 * strictly to that named provider so an unconfigured, unknown, or unsupported override never
 * silently falls through to another tier.
 */
export function resolveProviderCandidates(
  question: string,
  providers: readonly DataSourceProvider[],
  config: Pick<StoredProvidersConfig, "tierOrder" | "questionOverrides"> = {},
  params: Readonly<Record<string, string>> = {},
): DataSourceProvider[] {
  const rawOverride = config.questionOverrides?.[question];
  const overrideId =
    typeof rawOverride === "string" && rawOverride.trim().length > 0 ? rawOverride.trim() : null;
  if (overrideId) {
    return providers.filter((p) => p.id === overrideId && providerAnswers(p, question, params));
  }

  const supported = providers.filter((p) => providerAnswers(p, question, params));
  const tierOrder = config.tierOrder?.length ? config.tierOrder : PROVIDER_TIERS;
  const tierRank = new Map<ProviderTier, number>(tierOrder.map((t, i) => [t, i]));

  return [...supported].sort((a, b) => {
    const rankA = tierRank.get(a.tier) ?? PROVIDER_TIERS.length;
    const rankB = tierRank.get(b.tier) ?? PROVIDER_TIERS.length;
    return rankA - rankB;
  });
}

/**
 * Executes a provider fetch along the resolved tier chain with strict failure semantics:
 * - When a question has an explicit `questionOverrides` target, routing is restricted strictly
 *   to that named provider and NEVER falls through to another provider if it is unknown,
 *   unsupported for the question, or unconfigured.
 * - Without an explicit override, only unconfigured providers fall through to the next tier.
 *   A configured provider that fails returns its error immediately instead of silently falling
 *   through to spend on another tier.
 *
 * For multi-question batches, every candidate provider must support all requested questions.
 * If questions map to different `questionOverrides` targets (or only a subset has an override),
 * returns `INVALID_ARGUMENTS` so callers split or group questions via `resolveProviderCandidates`.
 */
export async function routeProviderFetch(
  request: ProviderFetchRequest,
  providers: readonly DataSourceProvider[],
  config: Pick<StoredProvidersConfig, "tierOrder" | "questionOverrides"> = {},
  places: KeyPlaces = {},
): Promise<ProviderFetchOutcome> {
  const keysFile = places.keysFile ?? DEFAULT_KEYS_FILE;
  if (request.questions.length === 0) {
    return {
      status: "error",
      providerId: "free_public",
      tier: "free",
      code: "INVALID_ARGUMENTS",
      retryable: false,
      message: "At least one research item is required to fetch site data.",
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
        "The requested research items resolve to different questionOverrides providers; group or split them per provider using resolveProviderCandidates before calling routeProviderFetch.",
    };
  }

  const sharedOverrideId = [...overrideTargets][0] ?? null;
  if (sharedOverrideId) {
    const target = providers.find((p) => p.id === sharedOverrideId);
    if (!target) {
      return {
        status: "error",
        providerId: sharedOverrideId,
        tier: "custom",
        code: "INVALID_ARGUMENTS",
        retryable: false,
        message: `A provider override points to unknown provider "${sharedOverrideId}". Check the provider ID or remove the override in ${keysFile}.`,
      };
    }
    const unsupported = request.questions.filter((q) => !target.supportsQuestion(q));
    const refused = request.questions.filter((q) => !providerAnswers(target, q, request.params));
    if (refused.length > 0) {
      const what = unsupported.length
        ? unsupported.join(", ")
        : `${refused.join(", ")} with ${Object.keys(request.params ?? {}).join(", ")}`;
      return {
        status: "error",
        providerId: target.id,
        tier: target.tier,
        code: "INVALID_ARGUMENTS",
        retryable: false,
        message: `Provider override "${target.id}" (${target.displayName}) does not support ${what}. Update or remove the override in ${keysFile}.`,
      };
    }
    if (!target.isConfigured()) {
      return {
        status: "unconfigured",
        providerId: target.id,
        tier: target.tier,
        reason: `Explicit override provider "${target.id}" (${target.displayName}) is not configured. Set its API key or remove the override in ${keysFile}.`,
      };
    }
    // Never fall through from an explicit override to any other tier.
    return target.fetch(request);
  }

  const supported = providers.filter((p) =>
    request.questions.every((q) => providerAnswers(p, q, request.params)),
  );
  const tierOrder = config.tierOrder?.length ? config.tierOrder : PROVIDER_TIERS;
  const tierRank = new Map<ProviderTier, number>(tierOrder.map((t, i) => [t, i]));

  const candidates = [...supported].sort((a, b) => {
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

  if (candidates.length > 0) {
    const first = candidates[0]!;
    return {
      status: "unconfigured",
      providerId: first.id,
      tier: first.tier,
      reason: missingKeyReason(
        request.questions.map((q) => askedFor(q, request.params)),
        candidates,
        places,
      ),
    };
  }
  return (
    lastUnconfigured ?? {
      status: "unconfigured",
      providerId: "free_public",
      tier: "free",
      reason: `No data provider answers ${request.questions.join(", ")}.`,
    }
  );
}

/** Where the self-hosted server keeps provider keys unless it is told otherwise. */
export const DEFAULT_KEYS_FILE = "~/.quietwinners/providers.json";

/** Where a user adds a provider key on this server, as messages name it. */
export interface KeyPlaces {
  /** The providers.json the server reads; defaults to `DEFAULT_KEYS_FILE`. */
  keysFile?: string;
  /** How to reach the Settings page that writes that file, for example with the command that starts it. */
  settingsPage?: string;
}

/**
 * Explains which providers could answer questions that no configured provider covers, where a
 * key goes, and when it applies, so the user knows which key to add and how.
 */
export function missingKeyReason(
  questions: readonly string[],
  candidates: readonly DataSourceProvider[],
  places: KeyPlaces = {},
): string {
  // Named first because it answers the most questions. Routing still tries the user's other keys before it.
  const named = [
    ...candidates.filter((p) => p.id === "quietwinners"),
    ...candidates.filter((p) => p.id !== "quietwinners"),
  ];
  const names = [...new Set(named.map((p) => p.displayName))];
  const envVars = [
    ...new Set(named.map((p) => p.keyEnvVar).filter((v): v is string => !!v)),
  ].map((v) => `\`${v}\``);
  const keysFile = places.keysFile ?? DEFAULT_KEYS_FILE;
  const settingsPage = places.settingsPage ?? "the Settings page of `quietwinners serve`";
  // How an entry in that file looks, for the first built-in provider named.
  const builtIn = named.find((p) => p.tier === "byok");
  const example = builtIn
    ? ` (for example \`{"version": 1, "byok": {"${builtIn.id}": {"enabled": true, "apiKey": "..."}}}\`)`
    : "";
  const saved = `in \`${keysFile}\`${example} or on ${settingsPage}`;
  const where = envVars.length
    ? `${saved}, which apply to the next call, or as an environment variable of this server (${orList(envVars)}), which applies once the server restarts`
    : `${saved}; it applies to the next call`;
  return `No key is configured for ${questions.join(", ")}. Add a key for ${orList(names, "a data provider")} ${where}.`;
}

/** "a", "a or b", "a, b or c". */
function orList(items: readonly string[], empty = ""): string {
  if (items.length <= 1) return items[0] ?? empty;
  return `${items.slice(0, -1).join(", ")} or ${items[items.length - 1]}`;
}

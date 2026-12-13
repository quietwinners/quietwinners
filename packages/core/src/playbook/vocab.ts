// Controlled vocabularies, alias normalization, and deterministic URL/title helpers for playbooks.
import type {
  PlaybookPhase,
  PlaybookCategory,
  PlaybookDataOrigin,
  PlaybookDataSupportType,
  PlaybookEntryKind,
  PlaybookEvidenceLevel,
  PlaybookEvolutionAction,
  PlaybookKnowledgeStatus,
  PlaybookObservability,
  PlaybookVerificationAlignment,
  PlaybookVerificationSource,
  PlaybookClaimVerdict,
} from "./types.js";

export const PLAYBOOK_PHASES: readonly PlaybookPhase[] = [
  "idea_validation",
  "product_design",
  "build_ship",
  "acquisition",
  "activation_revenue",
  "retention_growth",
];

export const PLAYBOOK_CATEGORIES: readonly PlaybookCategory[] = [
  "idea_discovery",
  "demand_validation",
  "positioning_mvp",
  "ux_copywriting",
  "engineering_launch",
  "programmatic_seo",
  "content_social",
  "creators_affiliates",
  "paid_acquisition",
  "directories_ecosystems",
  "geo_ai_search",
  "outbound_partnerships",
  "landing_onboarding",
  "pricing_paywalls",
  "lifecycle_retention",
  "product_led_virality",
  "analytics_experiments",
  "ops_compliance",
];

export const PLAYBOOK_ENTRY_KINDS: readonly PlaybookEntryKind[] = [
  "tactic",
  "case_study",
  "claim_check",
];

export const PLAYBOOK_KNOWLEDGE_STATUSES: readonly PlaybookKnowledgeStatus[] = [
  "draft",
  "active",
  "contested",
  "superseded",
];

export const PLAYBOOK_EVIDENCE_LEVELS: readonly PlaybookEvidenceLevel[] = [
  "L1",
  "L2",
  "L3",
  "L4",
  "L5",
];

export const PLAYBOOK_EVOLUTION_ACTIONS: readonly PlaybookEvolutionAction[] = [
  "NEW",
  "REINFORCE",
  "REFINE",
  "CONFLICT",
  "SUPERSEDE",
];

export const PLAYBOOK_DATA_SUPPORT_TYPES: readonly PlaybookDataSupportType[] = [
  "quantitative",
  "qualitative_only",
  "official_policy",
];

export const PLAYBOOK_DATA_ORIGINS: readonly PlaybookDataOrigin[] = [
  "official_doc",
  "controlled_test",
  "first_party_internal",
  "observed_external",
  "author_claim",
  "synthesis",
];

export const PLAYBOOK_VERIFICATION_SOURCES: readonly PlaybookVerificationSource[] = [
  "live_traffic_lookup",
  "graph_traffic",
  "leaderboard",
  "site_research",
  "official_report",
  "site_diffs",
  "public_playbook_stats",
];

export const PLAYBOOK_VERIFICATION_ALIGNMENTS: readonly PlaybookVerificationAlignment[] = [
  "supports",
  "mixed",
  "contradicts",
  "insufficient_data",
];

export const PLAYBOOK_CLAIM_VERDICTS: readonly PlaybookClaimVerdict[] = [
  "supported",
  "partially_supported",
  "contradicted",
  "insufficient_evidence",
];

export const PLAYBOOK_OBSERVABILITIES: readonly PlaybookObservability[] = [
  "high",
  "medium",
  "low",
];

export const PLAYBOOK_STAGES = ["exploring", "pre_launch", "launched", "scaling"] as const;
export type PlaybookStage = (typeof PLAYBOOK_STAGES)[number];

export const PLAYBOOK_BUDGET_TIERS = ["bootstrapped", "low", "medium", "high"] as const;
export type PlaybookBudgetTier = (typeof PLAYBOOK_BUDGET_TIERS)[number];

export const PLAYBOOK_SITE_TYPES = [
  "ai_tool",
  "saas",
  "tool_utility",
  "dev_tool",
  "consumer_app",
  "content_community",
  "media_news",
  "media_streaming",
  "directory",
  "game",
  "dtc_ecom",
  "marketplace",
  "affiliate_offer",
  "digital_assets",
  "lead_gen",
  "edu_learning",
  "fintech_crypto",
] as const;

export const PLAYBOOK_CHANNELS = [
  "seo",
  "programmatic_seo",
  "geo",
  "content",
  "newsletter",
  "app_store_optimization",
  "directories",
  "app_marketplaces",
  "free_tools",
  "open_source",
  "youtube",
  "tiktok",
  "instagram",
  "x",
  "linkedin",
  "facebook",
  "reddit",
  "pinterest",
  "threads",
  "building_in_public",
  "product_hunt",
  "hacker_news",
  "discord",
  "slack_communities",
  "forums",
  "events",
  "google_ads",
  "meta_ads",
  "tiktok_ads",
  "youtube_ads",
  "linkedin_ads",
  "x_ads",
  "apple_search_ads",
  "cold_email",
  "cold_dm",
  "cold_calling",
  "email_marketing",
  "affiliate_program",
  "influencers",
  "partnerships",
  "podcasts",
  "press",
  "referral_program",
  "webinars",
  "viral_sharing",
] as const;

const PHASE_ALIASES: Record<string, PlaybookPhase> = {
  idea: "idea_validation",
  validation: "idea_validation",
  discovery: "idea_validation",
  opportunity: "idea_validation",
  design: "product_design",
  positioning: "product_design",
  mvp: "product_design",
  ux: "product_design",
  build: "build_ship",
  launch: "build_ship",
  shipping: "build_ship",
  engineering: "build_ship",
  traffic: "acquisition",
  distribution: "acquisition",
  growth: "acquisition",
  activation: "activation_revenue",
  revenue: "activation_revenue",
  monetization: "activation_revenue",
  paid_conversion: "activation_revenue",
  conversion: "activation_revenue",
  signup: "activation_revenue",
  onboarding: "activation_revenue",
  pricing: "activation_revenue",
  retention: "retention_growth",
  referral: "retention_growth",
  virality: "retention_growth",
  word_of_mouth: "retention_growth",
  churn: "retention_growth",
  renewal: "retention_growth",
  compounding: "retention_growth",
};

const CATEGORY_ALIASES: Record<string, PlaybookCategory> = {
  idea: "idea_discovery",
  ideas: "idea_discovery",
  opportunity: "idea_discovery",
  niche_discovery: "idea_discovery",
  validation: "demand_validation",
  demand: "demand_validation",
  fake_door: "demand_validation",
  presale: "demand_validation",
  positioning: "positioning_mvp",
  mvp: "positioning_mvp",
  offer: "positioning_mvp",
  scoping: "positioning_mvp",
  ux: "ux_copywriting",
  copywriting: "ux_copywriting",
  conversion_copy: "ux_copywriting",
  localization: "ux_copywriting",
  launch: "engineering_launch",
  engineering: "engineering_launch",
  ai_coding: "engineering_launch",
  launch_infra: "engineering_launch",
  pseo: "programmatic_seo",
  free_tools: "programmatic_seo",
  seo_tools: "programmatic_seo",
  seo: "programmatic_seo",
  social: "content_social",
  content: "content_social",
  building_in_public: "content_social",
  kol: "creators_affiliates",
  kol_marketing: "creators_affiliates",
  influencers: "creators_affiliates",
  creators: "creators_affiliates",
  affiliates: "creators_affiliates",
  paid_ads: "paid_acquisition",
  ads: "paid_acquisition",
  directories: "directories_ecosystems",
  ecosystems: "directories_ecosystems",
  open_source: "directories_ecosystems",
  oss_ecosystem: "directories_ecosystems",
  geo: "geo_ai_search",
  ai_seo: "geo_ai_search",
  ai_search: "geo_ai_search",
  outbound: "outbound_partnerships",
  cold_email: "outbound_partnerships",
  partnerships: "outbound_partnerships",
  landing_page: "landing_onboarding",
  onboarding: "landing_onboarding",
  cro: "landing_onboarding",
  pricing: "pricing_paywalls",
  paywalls: "pricing_paywalls",
  retention: "lifecycle_retention",
  lifecycle: "lifecycle_retention",
  email_lifecycle: "lifecycle_retention",
  plg: "product_led_virality",
  viral_loops: "product_led_virality",
  analytics: "analytics_experiments",
  experiments: "analytics_experiments",
  ab_testing: "analytics_experiments",
  metrics: "analytics_experiments",
  attribution: "analytics_experiments",
  ops: "ops_compliance",
  compliance: "ops_compliance",
  moderation: "ops_compliance",
  risk: "ops_compliance",
  guardrails: "ops_compliance",
};

const STAGE_ALIASES: Record<string, PlaybookStage> = {
  seeking_growth: "launched",
  early_traction: "launched",
  growth: "launched",
  idea: "exploring",
  validation: "exploring",
  mvp: "pre_launch",
  beta: "pre_launch",
  scale: "scaling",
};

const BUDGET_ALIASES: Record<string, PlaybookBudgetTier> = {
  zero: "bootstrapped",
  free: "bootstrapped",
  modest: "low",
  small: "low",
  mid: "medium",
  funded: "high",
  enterprise: "high",
};

const SITE_TYPE_ALIASES: Record<string, (typeof PLAYBOOK_SITE_TYPES)[number]> = {
  b2b_saas: "saas",
  b2c_app: "consumer_app",
  mobile_app: "consumer_app",
  utility: "tool_utility",
  tools: "tool_utility",
  developer_tool: "dev_tool",
  ecommerce: "dtc_ecom",
  ecom: "dtc_ecom",
  community: "content_community",
  education: "edu_learning",
  fintech: "fintech_crypto",
  crypto: "fintech_crypto",
};

const CHANNEL_ALIASES: Record<string, (typeof PLAYBOOK_CHANNELS)[number]> = {
  x_twitter: "x",
  twitter: "x",
  pseo: "programmatic_seo",
  ai_search: "geo",
  ai_app_directory: "directories",
  directory: "directories",
  oss: "open_source",
  github: "open_source",
  creators: "influencers",
  kol: "influencers",
  affiliate: "affiliate_program",
  affiliates: "affiliate_program",
  referral: "referral_program",
  email: "email_marketing",
  facebook_ads: "meta_ads",
  ig: "instagram",
  yt: "youtube",
  ph: "product_hunt",
  hn: "hacker_news",
};

export interface VocabResolveResult<T extends string> {
  ok: true;
  value: T;
  normalizedFrom?: string;
}

export interface VocabResolveError {
  ok: false;
  raw: string;
  allowed: readonly string[];
}

function normalizeKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[\s/-]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function resolveWithAliases<T extends string>(
  raw: string,
  allowed: readonly T[],
  aliases: Record<string, T>,
): VocabResolveResult<T> | VocabResolveError {
  const trimmed = raw.trim();
  const key = normalizeKey(trimmed);
  const allowedSet = new Set<string>(allowed);
  if (allowedSet.has(trimmed)) {
    return { ok: true, value: trimmed as T };
  }
  if (allowedSet.has(key)) {
    return { ok: true, value: key as T, normalizedFrom: trimmed };
  }
  if (Object.prototype.hasOwnProperty.call(aliases, key)) {
    const mapped = aliases[key];
    if (mapped && allowedSet.has(mapped)) {
      return { ok: true, value: mapped, normalizedFrom: trimmed };
    }
  }
  return { ok: false, raw: trimmed, allowed };
}

export function resolvePlaybookPhase(raw: string): VocabResolveResult<PlaybookPhase> | VocabResolveError {
  return resolveWithAliases(raw, PLAYBOOK_PHASES, PHASE_ALIASES);
}

export function normalizePlaybookPhase(raw: string): PlaybookPhase | null {
  const res = resolvePlaybookPhase(raw);
  return res.ok ? res.value : null;
}

export function resolvePlaybookCategory(
  raw: string,
): VocabResolveResult<PlaybookCategory> | VocabResolveError {
  return resolveWithAliases(raw, PLAYBOOK_CATEGORIES, CATEGORY_ALIASES);
}

export function normalizePlaybookCategory(raw: string): PlaybookCategory | null {
  const res = resolvePlaybookCategory(raw);
  return res.ok ? res.value : null;
}

export function resolvePlaybookStage(
  raw: string,
): VocabResolveResult<PlaybookStage> | VocabResolveError {
  return resolveWithAliases(raw, PLAYBOOK_STAGES, STAGE_ALIASES);
}

export function resolvePlaybookBudgetTier(
  raw: string,
): VocabResolveResult<PlaybookBudgetTier> | VocabResolveError {
  return resolveWithAliases(raw, PLAYBOOK_BUDGET_TIERS, BUDGET_ALIASES);
}

export function resolvePlaybookSiteType(
  raw: string,
): VocabResolveResult<(typeof PLAYBOOK_SITE_TYPES)[number]> | VocabResolveError {
  return resolveWithAliases(raw, PLAYBOOK_SITE_TYPES, SITE_TYPE_ALIASES);
}

export function resolvePlaybookChannel(
  raw: string,
): VocabResolveResult<(typeof PLAYBOOK_CHANNELS)[number]> | VocabResolveError {
  return resolveWithAliases(raw, PLAYBOOK_CHANNELS, CHANNEL_ALIASES);
}

const TRACKING_QUERY_PARAMS = new Set([
  "fbclid",
  "gclid",
  "mc_cid",
  "mc_eid",
  "ref",
  "ref_src",
  "s",
  "si",
  "t",
]);

/** Canonicalizes a source URL for deterministic duplicate matching (strips tracking params and trailing slash). */
export function normalizePlaybookSourceUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    parsed.hash = "";
    parsed.hostname = parsed.hostname.toLowerCase().replace(/^www\./, "");
    const kept: Array<[string, string]> = [];
    for (const [k, v] of parsed.searchParams.entries()) {
      const lower = k.toLowerCase();
      if (lower.startsWith("utm_") || TRACKING_QUERY_PARAMS.has(lower)) continue;
      kept.push([k, v]);
    }
    kept.sort(([a], [b]) => a.localeCompare(b));
    parsed.search = "";
    for (const [k, v] of kept) parsed.searchParams.append(k, v);
    const pathname = parsed.pathname.replace(/\/+$/, "") || "/";
    const query = parsed.searchParams.toString();
    const hostWithPort = parsed.port ? `${parsed.hostname}:${parsed.port}` : parsed.hostname;
    return `${parsed.protocol}//${hostWithPort}${pathname === "/" && !query ? "" : pathname}${query ? `?${query}` : ""}`;
  } catch {
    return null;
  }
}

const CJK_RUN_RE = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]+/g;
const LATIN_WORD_RE = /[a-z0-9\u00c0-\u024f]{2,}/g;

/** Tokenizes a playbook title into normalized Latin words and CJK character bigrams for similarity checks. */
export function tokenizePlaybookTitle(title: string): Set<string> {
  const lower = title.toLowerCase();
  const out = new Set<string>();

  for (const match of lower.matchAll(LATIN_WORD_RE)) {
    out.add(match[0]);
  }
  for (const match of lower.matchAll(CJK_RUN_RE)) {
    const run = match[0];
    if (run.length === 1) {
      out.add(run);
    } else {
      for (let i = 0; i < run.length - 1; i += 1) {
        out.add(run.slice(i, i + 2));
      }
    }
  }
  return out;
}

/** Computes Jaccard token similarity (0 to 1) between two titles. */
export function titleTokenSimilarity(a: string, b: string): number {
  const normA = a.trim().toLowerCase().replace(/\s+/g, " ");
  const normB = b.trim().toLowerCase().replace(/\s+/g, " ");
  if (!normA || !normB) return 0;
  if (normA === normB) return 1;
  const setA = tokenizePlaybookTitle(normA);
  const setB = tokenizePlaybookTitle(normB);
  if (setA.size === 0 || setB.size === 0) return 0;
  let overlap = 0;
  for (const token of setA) {
    if (setB.has(token)) overlap += 1;
  }
  const union = setA.size + setB.size - overlap;
  return union === 0 ? 0 : overlap / union;
}

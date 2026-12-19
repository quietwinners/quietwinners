// Controlled vocabularies for playbook conditions & metadata, open-set tag slug helpers,
// and deterministic URL/title helpers for playbooks (v3).
import type {
  PlaybookBudgetCondition,
  PlaybookCadenceCondition,
  PlaybookClaimVerdict,
  PlaybookDataOrigin,
  PlaybookEntryKind,
  PlaybookEvidenceLevel,
  PlaybookEvolutionAction,
  PlaybookHistoryAction,
  PlaybookKnowledgeStatus,
  PlaybookOfficialRelationKind,
  PlaybookProofOutcome,
  PlaybookRunOutcome,
  PlaybookTagGroupId,
  PlaybookTeamSizeCondition,
  PlaybookTimeToResultsCondition,
  PlaybookVerificationSource,
} from "./types.js";

export const PLAYBOOK_TAG_GROUPS: readonly PlaybookTagGroupId[] = [
  "research",
  "product",
  "qa_infra",
  "acquisition",
  "conversion",
  "retention",
  "analytics",
  "ops",
];

export const PLAYBOOK_BUDGET_CONDITIONS: readonly PlaybookBudgetCondition[] = [
  "zero_budget",
  "low_budget",
  "high_budget",
];

export const PLAYBOOK_CADENCE_CONDITIONS: readonly PlaybookCadenceCondition[] = [
  "one_off",
  "monthly",
  "weekly",
  "daily",
];

export const PLAYBOOK_TEAM_SIZE_CONDITIONS: readonly PlaybookTeamSizeCondition[] = [
  "solo",
  "small_team",
  "large_team",
];

export const PLAYBOOK_TIME_TO_RESULTS_CONDITIONS: readonly PlaybookTimeToResultsCondition[] = [
  "short_term",
  "mid_term",
  "long_term",
];

export const PLAYBOOK_ENTRY_KINDS: readonly PlaybookEntryKind[] = [
  "tactic",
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
  "CHECK",
];

/** History items also record archiving and restoring. */
export const PLAYBOOK_HISTORY_ACTIONS: readonly PlaybookHistoryAction[] = [
  ...PLAYBOOK_EVOLUTION_ACTIONS,
  "ARCHIVE",
  "RESTORE",
];

export const PLAYBOOK_OFFICIAL_RELATIONS: readonly PlaybookOfficialRelationKind[] = [
  "replaces",
  "disproves",
  "duplicates",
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

export const PLAYBOOK_PROOF_OUTCOMES: readonly PlaybookProofOutcome[] = [
  "positive",
  "mixed",
  "cautionary",
  "reference",
];

export const PLAYBOOK_RUN_OUTCOMES: readonly PlaybookRunOutcome[] = [
  "positive",
  "mixed",
  "negative",
];

export const PLAYBOOK_CLAIM_VERDICTS: readonly PlaybookClaimVerdict[] = [
  "supported",
  "partially_supported",
  "contradicted",
  "insufficient_evidence",
];

export const MAX_PLAYBOOK_CATALOG_TAGS = 3;
/**
 * Reading limits in words (two CJK characters count as one word). Longer text still saves but returns a
 * TRIM_TEXT warning. Title limits act as high guardrails rather than hard targets so writers never clip
 * standard terms to fit. The rubric and the tool descriptions quote the same numbers.
 */
export const PLAYBOOK_TEXT_LIMITS = {
  title: 20,
  summary: 45,
  "at_a_glance.best_for": 15,
  "at_a_glance.skip_if": 18,
  "at_a_glance.cost_note": 8,
  why_it_works: 80,
  "proof[].metric": 14,
  "proof[].takeaway": 55,
  "how_to.prerequisites": 20,
  "how_to.steps[].title": 18,
  "how_to.steps[].detail": 55,
  "how_to.steps[].caution": 40,
  "first_test.experiment": 40,
  "first_test.pass_signal": 22,
  "first_test.kill_criteria": 22,
  "claim_verdict.statement": 22,
  "claim_verdict.reasoning": 28,
  "claim_verdict.exceptions": 40,
} as const;

/** Longest lists the page reads well with; more entries return a TRIM_LIST warning. */
export const PLAYBOOK_LIST_LIMITS = { proof: 4, "how_to.steps": 6 } as const;

export const PLAYBOOK_TAG_ID_RE = /^[a-z][a-z0-9_]{1,47}$/;

const TAG_GROUP_ALIASES: Record<string, PlaybookTagGroupId> = {
  idea: "research",
  validation: "research",
  positioning: "research",
  engineering: "product",
  design: "product",
  build: "product",
  qa: "qa_infra",
  infra: "qa_infra",
  infrastructure: "qa_infra",
  testing: "qa_infra",
  growth: "acquisition",
  marketing: "acquisition",
  distribution: "acquisition",
  monetization: "conversion",
  pricing: "conversion",
  revenue: "conversion",
  community: "retention",
  lifecycle: "retention",
  data: "analytics",
  experiments: "analytics",
  operations: "ops",
  business: "ops",
};

const BUDGET_CONDITION_ALIASES: Record<string, PlaybookBudgetCondition> = {
  zero: "zero_budget",
  free: "zero_budget",
  bootstrapped: "zero_budget",
  no_budget: "zero_budget",
  low: "low_budget",
  modest: "low_budget",
  small: "low_budget",
  medium: "low_budget",
  mid: "low_budget",
  high: "high_budget",
  paid: "high_budget",
  funded: "high_budget",
  enterprise: "high_budget",
};

const CADENCE_CONDITION_ALIASES: Record<string, PlaybookCadenceCondition> = {
  once: "one_off",
  one_time: "one_off",
  onetime: "one_off",
  single: "one_off",
  month: "monthly",
  per_month: "monthly",
  week: "weekly",
  per_week: "weekly",
  day: "daily",
  every_day: "daily",
  ongoing: "weekly",
};

const TEAM_SIZE_CONDITION_ALIASES: Record<string, PlaybookTeamSizeCondition> = {
  indie: "solo",
  one: "solo",
  solo_founder: "solo",
  small: "small_team",
  startup: "small_team",
  large: "large_team",
  team: "small_team",
  enterprise: "large_team",
};

const TIME_TO_RESULTS_ALIASES: Record<string, PlaybookTimeToResultsCondition> = {
  short: "short_term",
  fast: "short_term",
  immediate: "short_term",
  days: "short_term",
  mid: "mid_term",
  medium: "mid_term",
  medium_term: "mid_term",
  weeks: "mid_term",
  long: "long_term",
  slow: "long_term",
  months: "long_term",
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

export function resolvePlaybookTagGroup(
  raw: string,
): VocabResolveResult<PlaybookTagGroupId> | VocabResolveError {
  return resolveWithAliases(raw, PLAYBOOK_TAG_GROUPS, TAG_GROUP_ALIASES);
}

export function normalizePlaybookTagGroup(raw: string): PlaybookTagGroupId | null {
  const res = resolvePlaybookTagGroup(raw);
  return res.ok ? res.value : null;
}

export function resolvePlaybookBudgetCondition(
  raw: string,
): VocabResolveResult<PlaybookBudgetCondition> | VocabResolveError {
  return resolveWithAliases(raw, PLAYBOOK_BUDGET_CONDITIONS, BUDGET_CONDITION_ALIASES);
}

export function normalizePlaybookBudgetCondition(raw: string): PlaybookBudgetCondition | null {
  const res = resolvePlaybookBudgetCondition(raw);
  return res.ok ? res.value : null;
}

export function resolvePlaybookCadenceCondition(
  raw: string,
): VocabResolveResult<PlaybookCadenceCondition> | VocabResolveError {
  return resolveWithAliases(raw, PLAYBOOK_CADENCE_CONDITIONS, CADENCE_CONDITION_ALIASES);
}

export function normalizePlaybookCadenceCondition(raw: string): PlaybookCadenceCondition | null {
  const res = resolvePlaybookCadenceCondition(raw);
  return res.ok ? res.value : null;
}

export function resolvePlaybookTeamSizeCondition(
  raw: string,
): VocabResolveResult<PlaybookTeamSizeCondition> | VocabResolveError {
  return resolveWithAliases(raw, PLAYBOOK_TEAM_SIZE_CONDITIONS, TEAM_SIZE_CONDITION_ALIASES);
}

export function normalizePlaybookTeamSizeCondition(raw: string): PlaybookTeamSizeCondition | null {
  const res = resolvePlaybookTeamSizeCondition(raw);
  return res.ok ? res.value : null;
}

export function resolvePlaybookTimeToResultsCondition(
  raw: string,
): VocabResolveResult<PlaybookTimeToResultsCondition> | VocabResolveError {
  return resolveWithAliases(raw, PLAYBOOK_TIME_TO_RESULTS_CONDITIONS, TIME_TO_RESULTS_ALIASES);
}

export function normalizePlaybookTimeToResultsCondition(
  raw: string,
): PlaybookTimeToResultsCondition | null {
  const res = resolvePlaybookTimeToResultsCondition(raw);
  return res.ok ? res.value : null;
}

/** Normalizes an open-set catalog tag ID into canonical lowercase snake_case slug format. */
export function normalizePlaybookTagId(raw: string): string | null {
  const slug = normalizeKey(raw);
  if (!PLAYBOOK_TAG_ID_RE.test(slug)) return null;
  return slug;
}

export interface TagCatalogResolutionNode {
  id: string;
  parent_id: string | null;
  merged_into_id?: string | null;
  aliases?: readonly string[];
}

/**
 * Resolves open-set tag IDs against an optional live catalog: maps aliases and merged tags to
 * canonical IDs, folds child tags into their parent when all siblings (or >= 3 siblings) are
 * listed, deduplicates while preserving primary-first order, and caps at maxTags (default 3).
 */
export function resolvePlaybookTagIds(
  rawTags: readonly string[],
  catalog?: readonly TagCatalogResolutionNode[],
  maxTags = MAX_PLAYBOOK_CATALOG_TAGS,
): {
  tags: string[];
  normalizations: Array<{ from: string; to: string }>;
} {
  const normalizations: Array<{ from: string; to: string }> = [];
  const byId = new Map<string, TagCatalogResolutionNode>();
  const aliasMap = new Map<string, string>();
  const childrenByParent = new Map<string, string[]>();

  if (catalog) {
    for (const node of catalog) {
      byId.set(node.id, node);
      if (node.parent_id) {
        const list = childrenByParent.get(node.parent_id) ?? [];
        list.push(node.id);
        childrenByParent.set(node.parent_id, list);
      }
      for (const alias of node.aliases ?? []) {
        const key = alias.trim().toLowerCase();
        if (key && !aliasMap.has(key)) aliasMap.set(key, node.id);
        const norm = normalizeKey(alias);
        if (norm && !aliasMap.has(norm)) aliasMap.set(norm, node.id);
      }
    }
  }

  const followMerge = (id: string): string => {
    let cur = id;
    const seen = new Set<string>();
    while (byId.has(cur) && byId.get(cur)!.merged_into_id && !seen.has(cur)) {
      seen.add(cur);
      cur = byId.get(cur)!.merged_into_id!;
    }
    return cur;
  };

  const resolved: string[] = [];
  for (const raw of rawTags) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const lower = trimmed.toLowerCase();
    const normSlug = normalizeKey(trimmed);
    let target: string | null = null;

    if (byId.has(trimmed)) {
      target = followMerge(trimmed);
    } else if (byId.has(normSlug)) {
      target = followMerge(normSlug);
    } else if (aliasMap.has(lower)) {
      target = followMerge(aliasMap.get(lower)!);
    } else if (aliasMap.has(normSlug)) {
      target = followMerge(aliasMap.get(normSlug)!);
    } else if (PLAYBOOK_TAG_ID_RE.test(normSlug)) {
      target = normSlug;
    }

    if (!target) continue;
    if (target !== trimmed) {
      normalizations.push({ from: trimmed, to: target });
    }
    if (!resolved.includes(target)) {
      resolved.push(target);
    }
  }

  // Fold children into their parent when all children of a parent (or >= 3 children) are present,
  // or drop redundant parent when 1-2 specific children are selected alongside their parent.
  if (catalog && resolved.length > 1) {
    const byParent = new Map<string, string[]>();
    for (const id of resolved) {
      const parentId = byId.get(id)?.parent_id;
      if (parentId) {
        const canonicalParent = followMerge(parentId);
        const list = byParent.get(canonicalParent) ?? [];
        list.push(id);
        byParent.set(canonicalParent, list);
      }
    }
    const folded = new Set<string>();
    const replacements = new Map<string, string>();
    const redundantParents = new Map<string, string>();
    for (const [parentId, selectedChildren] of byParent.entries()) {
      const totalChildren = childrenByParent.get(parentId)?.length ?? 0;
      if (selectedChildren.length >= 3 || (totalChildren >= 2 && selectedChildren.length === totalChildren)) {
        for (const childId of selectedChildren) {
          folded.add(childId);
          replacements.set(childId, parentId);
        }
      } else if (resolved.includes(parentId) && selectedChildren.length > 0) {
        redundantParents.set(parentId, selectedChildren[0]!);
      }
    }
    if (folded.size > 0 || redundantParents.size > 0) {
      const next: string[] = [];
      for (const id of resolved) {
        if (redundantParents.has(id)) {
          normalizations.push({ from: id, to: redundantParents.get(id)! });
          continue;
        }
        const mapped = replacements.get(id) ?? id;
        if (mapped !== id) {
          normalizations.push({ from: id, to: mapped });
        }
        if (!next.includes(mapped)) next.push(mapped);
      }
      return { tags: next.slice(0, maxTags), normalizations };
    }
  }

  return { tags: resolved.slice(0, maxTags), normalizations };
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

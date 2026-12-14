// Deterministic three-tier validator for PlaybookContent: attribution closure, controlled vocabularies,
// secret scanning, tiered private/public admission gates, and duplicate detection.
import type {
  PlaybookPhase,
  PlaybookAppliesTo,
  PlaybookCategory,
  PlaybookCheckItem,
  PlaybookClaimCheck,
  PlaybookConflict,
  PlaybookContent,
  PlaybookDetection,
  PlaybookDuplicateMatch,
  PlaybookHistoryItem,
  PlaybookQualityReport,
  PlaybookRelatedLink,
  PlaybookSiteVerification,
  PlaybookSource,
  PlaybookStep,
  PlaybookValidationIssue,
  PlaybookValidationResult,
  PlaybookValidationScope,
  TermNormalization,
} from "./types.js";
import {
  PLAYBOOK_CLAIM_VERDICTS,
  PLAYBOOK_DATA_ORIGINS,
  PLAYBOOK_DATA_SUPPORT_TYPES,
  PLAYBOOK_ENTRY_KINDS,
  PLAYBOOK_EVIDENCE_LEVELS,
  PLAYBOOK_EVOLUTION_ACTIONS,
  PLAYBOOK_KNOWLEDGE_STATUSES,
  PLAYBOOK_OBSERVABILITIES,
  PLAYBOOK_VERIFICATION_ALIGNMENTS,
  PLAYBOOK_VERIFICATION_SOURCES,
  normalizePlaybookSourceUrl,
  resolvePlaybookPhase,
  resolvePlaybookBudgetTier,
  resolvePlaybookCategory,
  resolvePlaybookChannel,
  resolvePlaybookSiteType,
  resolvePlaybookStage,
  titleTokenSimilarity,
} from "./vocab.js";

const DAY_DATE_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const PARTIAL_DATE_RE = /^\d{4}-(0[1-9]|1[0-2])(?:-(0[1-9]|[12]\d|3[01]))?$/;
const REF_ID_RE = /^R[1-9]\d*$/;
const INLINE_REF_RE = /\[(R[1-9]\d*(?:\s*,\s*R[1-9]\d*)+)\]|\[(R[1-9]\d*)(?:\s+[^\]]{1,80})?\]/g;

// English attribution tags plus common CJK bracketed equivalents written via Unicode escapes to keep source ASCII-only.
const CJK_INFERENCE_CORE = "(?:\\u63a8\\u65ad|\\u63a8\\u6f14|\\u63a8\\u6d4b|\\u63a8\\u7406)";
const CJK_UNVERIFIED_CORE =
  "(?:\\u672a\\u6838(?:\\u5b9e|\\u9a8c)?|\\u672a\\u9a8c\\u8bc1|\\u5f85(?:\\u6838\\u5b9e|\\u9a8c\\u8bc1))";

function buildLocalizedTagRegex(english: string, cjkCore: string): RegExp {
  return new RegExp(
    `(?:\\[${english}\\]|\\[${cjkCore}\\]|\\u3014${cjkCore}\\u3015|\\u3010${cjkCore}\\u3011|\\uff3b${cjkCore}\\uff3d)`,
    "i",
  );
}

const INFERENCE_TAG_RE = buildLocalizedTagRegex("inference", CJK_INFERENCE_CORE);
const UNVERIFIED_TAG_RE = buildLocalizedTagRegex("unverified", CJK_UNVERIFIED_CORE);

// High-precision detector for misspelled or unsupported attribution tags (never flags normal links or UI labels).
const UNKNOWN_TORTOISE_TAG_RE = /\u3014([^\u3015]{1,16})\u3015/g;
const UNKNOWN_ASCII_ATTR_RE =
  /(?:^|[\s(])(\[(?:r[1-9]\d*|inferred|assumption|assumed|speculation|guess|hypothesis|unconfirmed|unproven)\])(?=$|[\s.,;:!?)\u3002\uff0c\uff1b\uff1a\uff01\uff1f])/gi;
const UNKNOWN_LOWERCASE_REF_RE =
  /(?:^|[\s(])(\[r[1-9]\d*(?:\s*,\s*r[1-9]\d*)*\])(?=$|[\s.,;:!?)\u3002\uff0c\uff1b\uff1a\uff01\uff1f])/g;
const UNKNOWN_CJK_NEAR_MISS_CORE =
  "(?:\\u5047\\u8bbe|\\u731c\\u6d4b|\\u4f30\\u8ba1|\\u672a\\u8bc1\\u5b9e|\\u5f85\\u786e\\u8ba4)";
const UNKNOWN_CJK_ATTR_RE = new RegExp(
  `(\\[${UNKNOWN_CJK_NEAR_MISS_CORE}\\]|\\u3010${UNKNOWN_CJK_NEAR_MISS_CORE}\\u3011|\\uff3b${UNKNOWN_CJK_NEAR_MISS_CORE}\\uff3d)`,
  "g",
);

const SECRET_PATTERNS: ReadonlyArray<{ name: string; regex: RegExp }> = [
  { name: "API secret key", regex: /\bsk[-_](?:live|test|proj|svcacct|admin|ant|or)[-_][A-Za-z0-9_-]{16,}\b/ },
  { name: "API secret key", regex: /\bsk-[A-Za-z0-9]{32,}\b/ },
  { name: "Stripe restricted key", regex: /\brk_(?:live|test)_[A-Za-z0-9]{16,}\b/ },
  { name: "Stripe webhook secret", regex: /\bwhsec_[A-Za-z0-9]{20,}\b/ },
  { name: "GitHub token", regex: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/ },
  { name: "GitHub token", regex: /\bgithub_pat_[A-Za-z0-9_]{20,}\b/ },
  { name: "AWS access key", regex: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/ },
  { name: "Slack token", regex: /\bxox[baprs]-[A-Za-z0-9-]{16,}\b/ },
  { name: "Private key block", regex: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
];

export function extractInlineRefs(text: string): string[] {
  const out: string[] = [];
  const re = new RegExp(INLINE_REF_RE.source, "g");
  let match: RegExpExecArray | null;
  while ((match = re.exec(text)) !== null) {
    if (match[1]) {
      for (const part of match[1].split(",")) {
        const ref = part.trim();
        if (ref) out.push(ref);
      }
    } else if (match[2]) {
      out.push(match[2]);
    }
  }
  return out;
}

export function hasInferenceTag(text: string): boolean {
  return INFERENCE_TAG_RE.test(text);
}

export function hasUnverifiedTag(text: string): boolean {
  return UNVERIFIED_TAG_RE.test(text);
}

export function findUnknownAttributionTags(text: string): string[] {
  const found: string[] = [];
  const seen = new Set<string>();
  const add = (token: string) => {
    if (seen.has(token)) return;
    if (INFERENCE_TAG_RE.test(token) || UNVERIFIED_TAG_RE.test(token)) return;
    seen.add(token);
    found.push(token);
  };

  for (const match of text.matchAll(UNKNOWN_TORTOISE_TAG_RE)) {
    if (match[0]) add(match[0]);
  }
  for (const match of text.matchAll(UNKNOWN_LOWERCASE_REF_RE)) {
    if (match[1]) add(match[1]);
  }
  for (const match of text.matchAll(UNKNOWN_ASCII_ATTR_RE)) {
    const token = match[1];
    if (!token) continue;
    // Skip uppercase [R#] citations, which are validated separately by INLINE_REF_RE.
    if (/^\[R[1-9]\d*\]$/.test(token)) continue;
    add(token);
  }
  for (const match of text.matchAll(UNKNOWN_CJK_ATTR_RE)) {
    if (match[1]) add(match[1]);
  }
  return found;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isValidHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function cleanStringArray(
  value: unknown,
  path?: string,
  issues?: PlaybookValidationIssue[],
): string[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) {
    if (path && issues) {
      issues.push({
        severity: "error",
        code: "INVALID_TYPE",
        path,
        message: `${path} must be an array of strings.`,
      });
    }
    return [];
  }
  const out: string[] = [];
  value.forEach((item, idx) => {
    if (typeof item === "string") {
      const trimmed = item.trim();
      if (trimmed) out.push(trimmed);
    } else if (path && issues) {
      issues.push({
        severity: "error",
        code: "INVALID_TYPE",
        path: `${path}[${idx}]`,
        message: "Expected a string item.",
      });
    }
  });
  return out;
}

function truncateSafe(raw: string, maxLen: number): string {
  const cps = Array.from(raw);
  return cps.length <= maxLen ? raw : cps.slice(0, maxLen).join("");
}

function scanSecretsInUnknown(
  value: unknown,
  path: string,
  issues: PlaybookValidationIssue[],
): void {
  if (typeof value === "string") {
    for (const pat of SECRET_PATTERNS) {
      if (pat.regex.test(value)) {
        issues.push({
          severity: "error",
          code: "SECRET_DETECTED",
          path,
          message: `Potential secret detected (${pat.name}); remove credentials before saving.`,
        });
      }
    }
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item, idx) => scanSecretsInUnknown(item, `${path}[${idx}]`, issues));
    return;
  }
  if (isPlainObject(value)) {
    for (const key of Object.getOwnPropertyNames(value)) {
      const childPath = path ? `${path}.${key}` : key;
      scanSecretsInUnknown(key, childPath, issues);
      scanSecretsInUnknown(value[key], childPath, issues);
    }
  }
}

function normalizeStringListField<T extends string>(
  rawList: unknown,
  fieldPath: string,
  resolver: (raw: string) => { ok: true; value: T; normalizedFrom?: string } | { ok: false; raw: string; allowed: readonly string[] },
  issues: PlaybookValidationIssue[],
  normalizations: TermNormalization[],
): T[] {
  if (rawList === undefined) return [];
  if (!Array.isArray(rawList)) {
    issues.push({
      severity: "error",
      code: "INVALID_TYPE",
      path: fieldPath,
      message: `${fieldPath} must be an array of strings.`,
    });
    return [];
  }
  const seen = new Set<T>();
  const out: T[] = [];
  rawList.forEach((entry, idx) => {
    if (typeof entry !== "string" || !entry.trim()) {
      issues.push({
        severity: "error",
        code: "INVALID_VALUE",
        path: `${fieldPath}[${idx}]`,
        message: "Value must be a non-empty string.",
      });
      return;
    }
    const res = resolver(entry);
    if (!res.ok) {
      issues.push({
        severity: "error",
        code: "INVALID_VOCABULARY_TERM",
        path: `${fieldPath}[${idx}]`,
        message: `Unknown term "${res.raw}". Allowed values: ${res.allowed.join(", ")}.`,
      });
      return;
    }
    if (res.normalizedFrom) {
      normalizations.push({ field: `${fieldPath}[${idx}]`, from: res.normalizedFrom, to: res.value });
    }
    if (!seen.has(res.value)) {
      seen.add(res.value);
      out.push(res.value);
    }
  });
  return out;
}

export function validatePlaybookAppliesTo(
  raw: unknown,
  issues: PlaybookValidationIssue[],
  normalizations: TermNormalization[],
  prefix = "applies_to",
): PlaybookAppliesTo {
  if (raw === undefined || raw === null) return {};
  if (!isPlainObject(raw)) {
    issues.push({
      severity: "error",
      code: "INVALID_TYPE",
      path: prefix,
      message: `${prefix} must be an object.`,
    });
    return {};
  }
  const site_types = normalizeStringListField(
    raw.site_types,
    `${prefix}.site_types`,
    resolvePlaybookSiteType,
    issues,
    normalizations,
  );
  const stages = normalizeStringListField(
    raw.stages,
    `${prefix}.stages`,
    resolvePlaybookStage,
    issues,
    normalizations,
  );
  const budget_tiers = normalizeStringListField(
    raw.budget_tiers,
    `${prefix}.budget_tiers`,
    resolvePlaybookBudgetTier,
    issues,
    normalizations,
  );
  const channels = normalizeStringListField(
    raw.channels,
    `${prefix}.channels`,
    resolvePlaybookChannel,
    issues,
    normalizations,
  );
  const markets = cleanStringArray(raw.markets, `${prefix}.markets`, issues).map((m) => m.toUpperCase());
  const languages = cleanStringArray(raw.languages, `${prefix}.languages`, issues);
  return {
    ...(site_types.length ? { site_types } : {}),
    ...(stages.length ? { stages } : {}),
    ...(budget_tiers.length ? { budget_tiers } : {}),
    ...(markets.length ? { markets } : {}),
    ...(languages.length ? { languages } : {}),
    ...(channels.length ? { channels } : {}),
  };
}

interface StatementItem {
  path: string;
  text: string;
  checkAttribution: boolean;
}

function collectStatements(summary: string | undefined, content: PlaybookContent): StatementItem[] {
  const out: StatementItem[] = [];
  const pushStr = (path: string, text: string | undefined, checkAttribution = true) => {
    if (text && text.trim()) out.push({ path, text: text.trim(), checkAttribution });
  };
  const pushArr = (path: string, list: readonly string[], checkAttribution = true) => {
    list.forEach((item, idx) => pushStr(`${path}[${idx}]`, item, checkAttribution));
  };

  pushStr("summary", summary, false);
  pushArr("content.mechanism", content.mechanism, true);
  pushArr("content.execution.inputs", content.execution.inputs, true);
  content.execution.steps.forEach((step, idx) => {
    pushStr(`content.execution.steps[${idx}].title`, step.title, false);
    pushStr(`content.execution.steps[${idx}].detail`, step.detail, true);
  });
  content.execution.checks.forEach((chk, idx) => {
    pushStr(`content.execution.checks[${idx}].what`, chk.what, false);
    pushArr(`content.execution.checks[${idx}].how_to_check`, chk.how_to_check, false);
    pushArr(`content.execution.checks[${idx}].pass_criteria`, chk.pass_criteria, false);
    if (chk.on_fail?.length) {
      pushArr(`content.execution.checks[${idx}].on_fail`, chk.on_fail, false);
    }
  });
  pushArr("content.reality_check.cost_and_effort", content.reality_check.cost_and_effort, true);
  pushArr(
    "content.reality_check.prerequisites_and_tailwinds",
    content.reality_check.prerequisites_and_tailwinds,
    true,
  );
  pushArr("content.reality_check.pitfalls_and_bias", content.reality_check.pitfalls_and_bias, true);
  pushArr("content.first_test.experiment", content.first_test.experiment, true);
  pushArr("content.first_test.pass_signal", content.first_test.pass_signal, true);
  pushArr("content.first_test.kill_criteria", content.first_test.kill_criteria, true);
  content.site_verifications.forEach((sv, idx) => {
    pushStr(`content.site_verifications[${idx}].observed_summary`, sv.observed_summary, false);
    pushStr(`content.site_verifications[${idx}].note`, sv.note, false);
  });
  content.claims_checked.forEach((claim, idx) => {
    pushStr(`content.claims_checked[${idx}].statement`, claim.statement, false);
    pushArr(`content.claims_checked[${idx}].evidence_summary`, claim.evidence_summary, true);
    pushArr(`content.claims_checked[${idx}].counter_evidence`, claim.counter_evidence, true);
  });
  content.conflicts.forEach((conflict, idx) => {
    pushStr(`content.conflicts[${idx}].side_a`, conflict.side_a, true);
    pushStr(`content.conflicts[${idx}].side_b`, conflict.side_b, true);
    pushStr(`content.conflicts[${idx}].open_question`, conflict.open_question, false);
  });
  if (content.superseded) {
    pushStr("content.superseded.reason", content.superseded.reason, false);
  }
  content.related.forEach((rel, idx) => {
    pushStr(`content.related[${idx}].why`, rel.why, false);
  });
  if (content.detection) {
    pushStr("content.detection.observability_reason", content.detection.observability_reason, false);
    pushArr("content.detection.signals", content.detection.signals, false);
    pushArr("content.detection.false_positives", content.detection.false_positives, false);
    pushArr("content.detection.false_negatives", content.detection.false_negatives, false);
  }
  pushStr("content.notes", content.notes, false);
  return out;
}

export interface ValidatePlaybookOptions {
  summary?: string;
  applies_to?: unknown;
  /** Optional title included in secret scanning. */
  title?: string;
  /** Optional tags included in secret scanning. */
  tags?: unknown;
  /** Admission tier scope: "public" (strict default, fail-closed) or "private". */
  scope?: PlaybookValidationScope;
  /** Reference ISO timestamp or YYYY-MM-DD date used for private-scope auto-filled defaults. */
  todayIso?: string;
}

/**
 * Validates and normalizes structured PlaybookContent with deterministic tiered gates and self-healing errors.
 */
export function validatePlaybookContent(
  rawContent: unknown,
  options: ValidatePlaybookOptions = {},
): PlaybookValidationResult {
  const issues: PlaybookValidationIssue[] = [];
  const normalizations: TermNormalization[] = [];
  const scope: PlaybookValidationScope = options.scope === "private" ? "private" : "public";
  const isPrivateScope = scope === "private";
  const todayDay =
    typeof options.todayIso === "string" && DAY_DATE_RE.test(options.todayIso.slice(0, 10))
      ? options.todayIso.slice(0, 10)
      : new Date().toISOString().slice(0, 10);

  if (options.title) scanSecretsInUnknown(options.title, "title", issues);
  if (options.summary) scanSecretsInUnknown(options.summary, "summary", issues);
  if (options.tags !== undefined) scanSecretsInUnknown(options.tags, "tags", issues);
  if (options.applies_to !== undefined) scanSecretsInUnknown(options.applies_to, "applies_to", issues);
  scanSecretsInUnknown(rawContent, "content", issues);

  const applies_to = validatePlaybookAppliesTo(options.applies_to, issues, normalizations);

  if (!isPlainObject(rawContent)) {
    issues.push({
      severity: "error",
      code: "INVALID_TYPE",
      path: "content",
      message: "content must be a structured PlaybookContent object.",
    });
    const empty = makeEmptyFallbackContent();
    return {
      ok: false,
      content: empty,
      applies_to,
      normalizations,
      issues,
      quality_report: emptyQualityReport(issues),
    };
  }

  // 1. Enum header fields
  const rawEntryKind = typeof rawContent.entry_kind === "string" ? rawContent.entry_kind.trim() : "tactic";
  const entry_kind = (PLAYBOOK_ENTRY_KINDS as readonly string[]).includes(rawEntryKind)
    ? (rawEntryKind as PlaybookContent["entry_kind"])
    : "tactic";
  if (!(PLAYBOOK_ENTRY_KINDS as readonly string[]).includes(rawEntryKind)) {
    issues.push({
      severity: "error",
      code: "INVALID_ENUM",
      path: "content.entry_kind",
      message: `entry_kind must be one of: ${PLAYBOOK_ENTRY_KINDS.join(", ")}.`,
    });
  }

  const rawStatus =
    typeof rawContent.knowledge_status === "string" ? rawContent.knowledge_status.trim() : "";
  const knowledge_status = (PLAYBOOK_KNOWLEDGE_STATUSES as readonly string[]).includes(rawStatus)
    ? (rawStatus as PlaybookContent["knowledge_status"])
    : "draft";
  if (!(PLAYBOOK_KNOWLEDGE_STATUSES as readonly string[]).includes(rawStatus)) {
    issues.push({
      severity: "error",
      code: "INVALID_ENUM",
      path: "content.knowledge_status",
      message: `knowledge_status must be one of: ${PLAYBOOK_KNOWLEDGE_STATUSES.join(", ")}.`,
    });
  }

  const rawEvidence =
    typeof rawContent.evidence_level === "string" ? rawContent.evidence_level.trim() : "";
  const evidence_level = (PLAYBOOK_EVIDENCE_LEVELS as readonly string[]).includes(rawEvidence)
    ? (rawEvidence as PlaybookContent["evidence_level"])
    : "L4";
  if (!(PLAYBOOK_EVIDENCE_LEVELS as readonly string[]).includes(rawEvidence)) {
    issues.push({
      severity: "error",
      code: "INVALID_ENUM",
      path: "content.evidence_level",
      message: `evidence_level must be one of: ${PLAYBOOK_EVIDENCE_LEVELS.join(", ")}.`,
    });
  }

  const isPrivateDraft = isPrivateScope && knowledge_status === "draft";
  const requireClassification =
    !isPrivateScope || knowledge_status === "active" || knowledge_status === "contested";

  // 2. Dual-axis classification (6 lifecycle phases + 18 controlled categories)
  let primaryPhaseValid = false;
  let primary_phase: PlaybookPhase | null = null;
  if (
    rawContent.primary_phase === undefined ||
    rawContent.primary_phase === null ||
    (typeof rawContent.primary_phase === "string" && !rawContent.primary_phase.trim())
  ) {
    if (requireClassification) {
      issues.push({
        severity: "error",
        code: "REQUIRED_FIELD",
        path: "content.primary_phase",
        message:
          "primary_phase is required (idea_validation, product_design, build_ship, acquisition, activation_revenue, or retention_growth).",
      });
    }
  } else if (typeof rawContent.primary_phase !== "string") {
    issues.push({
      severity: "error",
      code: "INVALID_TYPE",
      path: "content.primary_phase",
      message: "primary_phase must be a lifecycle phase string or null.",
    });
  } else {
    const resolved = resolvePlaybookPhase(rawContent.primary_phase);
    if (!resolved.ok) {
      issues.push({
        severity: "error",
        code: "INVALID_VOCABULARY_TERM",
        path: "content.primary_phase",
        message: `Unknown lifecycle phase "${resolved.raw}". Allowed values: ${resolved.allowed.join(", ")}.`,
      });
    } else {
      primaryPhaseValid = true;
      primary_phase = resolved.value;
      if (resolved.normalizedFrom) {
        normalizations.push({
          field: "content.primary_phase",
          from: resolved.normalizedFrom,
          to: resolved.value,
        });
      }
    }
  }

  const rawSecondary = normalizeStringListField(
    rawContent.secondary_phases ?? [],
    "content.secondary_phases",
    resolvePlaybookPhase,
    issues,
    normalizations,
  );
  const secondary_phases =
    primaryPhaseValid && primary_phase !== null
      ? rawSecondary.filter((p) => p !== primary_phase)
      : rawSecondary;
  if (primaryPhaseValid && primary_phase !== null && rawSecondary.includes(primary_phase)) {
    issues.push({
      severity: "error",
      code: "DUPLICATE_PHASE",
      path: "content.secondary_phases",
      message: `secondary_phases must not repeat primary_phase ("${primary_phase}").`,
    });
  }
  if (secondary_phases.length > 1) {
    issues.push({
      severity: "error",
      code: "TOO_MANY_ITEMS",
      path: "content.secondary_phases",
      message: "secondary_phases may contain at most 1 secondary lifecycle phase.",
    });
  }

  const categories: PlaybookCategory[] = normalizeStringListField(
    rawContent.categories === null ? [] : rawContent.categories,
    "content.categories",
    resolvePlaybookCategory,
    issues,
    normalizations,
  );
  if (categories.length === 0) {
    if (requireClassification) {
      issues.push({
        severity: "error",
        code: "REQUIRED_FIELD",
        path: "content.categories",
        message: "At least 1 category is required in content.categories.",
      });
    }
  } else if (categories.length > 2) {
    issues.push({
      severity: "error",
      code: "TOO_MANY_ITEMS",
      path: "content.categories",
      message: "content.categories may contain at most 2 categories.",
    });
  }

  // 3. Five content blocks
  const mechanism = cleanStringArray(rawContent.mechanism, "content.mechanism", issues);

  const rawExec = isPlainObject(rawContent.execution) ? rawContent.execution : {};
  const inputs = cleanStringArray(rawExec.inputs, "content.execution.inputs", issues);
  const steps: PlaybookStep[] = [];
  if (Array.isArray(rawExec.steps)) {
    rawExec.steps.forEach((step, idx) => {
      if (!isPlainObject(step)) {
        issues.push({
          severity: "error",
          code: "INVALID_TYPE",
          path: `content.execution.steps[${idx}]`,
          message: "Each step must be an object with title and detail.",
        });
        return;
      }
      const title = typeof step.title === "string" ? step.title.trim() : "";
      const detail = typeof step.detail === "string" ? step.detail.trim() : "";
      if (!title || !detail) {
        issues.push({
          severity: "error",
          code: "REQUIRED_FIELD",
          path: `content.execution.steps[${idx}]`,
          message: "Each execution step requires non-empty title and detail.",
        });
        return;
      }
      steps.push({ title, detail });
    });
  }

  const checks: PlaybookCheckItem[] = [];
  if (Array.isArray(rawExec.checks)) {
    rawExec.checks.forEach((chk, idx) => {
      if (!isPlainObject(chk)) {
        issues.push({
          severity: "error",
          code: "INVALID_TYPE",
          path: `content.execution.checks[${idx}]`,
          message: "Each check item must be an object.",
        });
        return;
      }
      const what = typeof chk.what === "string" ? chk.what.trim() : "";
      const how_to_check = cleanStringArray(chk.how_to_check, `content.execution.checks[${idx}].how_to_check`, issues);
      const pass_criteria = cleanStringArray(chk.pass_criteria, `content.execution.checks[${idx}].pass_criteria`, issues);
      const on_fail = cleanStringArray(chk.on_fail, `content.execution.checks[${idx}].on_fail`, issues);
      if (!what || how_to_check.length === 0 || pass_criteria.length === 0) {
        issues.push({
          severity: "error",
          code: "REQUIRED_FIELD",
          path: `content.execution.checks[${idx}]`,
          message: "Each check item requires what, how_to_check, and pass_criteria.",
        });
        return;
      }
      checks.push({
        what,
        how_to_check,
        pass_criteria,
        ...(on_fail.length ? { on_fail } : {}),
      });
    });
  }

  const rawReality = isPlainObject(rawContent.reality_check) ? rawContent.reality_check : {};
  const cost_and_effort = cleanStringArray(rawReality.cost_and_effort, "content.reality_check.cost_and_effort", issues);
  const prerequisites_and_tailwinds = cleanStringArray(
    rawReality.prerequisites_and_tailwinds,
    "content.reality_check.prerequisites_and_tailwinds",
    issues,
  );
  const pitfalls_and_bias = cleanStringArray(rawReality.pitfalls_and_bias, "content.reality_check.pitfalls_and_bias", issues);

  const rawTest = isPlainObject(rawContent.first_test) ? rawContent.first_test : {};
  const experiment = cleanStringArray(rawTest.experiment, "content.first_test.experiment", issues);
  const pass_signal = cleanStringArray(rawTest.pass_signal, "content.first_test.pass_signal", issues);
  const kill_criteria = cleanStringArray(rawTest.kill_criteria, "content.first_test.kill_criteria", issues);

  // 4. Sources validation (tiered by scope and status)
  const sources: PlaybookSource[] = [];
  const seenRefs = new Set<string>();
  if (
    rawContent.sources !== undefined &&
    rawContent.sources !== null &&
    !Array.isArray(rawContent.sources)
  ) {
    issues.push({
      severity: "error",
      code: "INVALID_TYPE",
      path: "content.sources",
      message: "content.sources must be an array of source objects.",
    });
  }
  const rawSources = Array.isArray(rawContent.sources) ? rawContent.sources : [];
  if (rawSources.length === 0) {
    if (!isPrivateScope) {
      issues.push({
        severity: "error",
        code: "REQUIRED_FIELD",
        path: "content.sources",
        message: "At least 1 grounded source is required in content.sources.",
      });
    } else if (knowledge_status === "active" || knowledge_status === "contested") {
      issues.push({
        severity: "warning",
        code: "NO_SOURCES",
        path: "content.sources",
        message:
          "No sources attached; add at least 1 first-party or external source to strengthen traceability and prepare for public promotion.",
      });
    }
  } else {
    rawSources.forEach((rawSrc, idx) => {
      const p = `content.sources[${idx}]`;
      if (!isPlainObject(rawSrc)) {
        issues.push({ severity: "error", code: "INVALID_TYPE", path: p, message: "Source must be an object." });
        return;
      }
      const ref = typeof rawSrc.ref === "string" ? rawSrc.ref.trim() : "";
      if (!REF_ID_RE.test(ref)) {
        issues.push({
          severity: "error",
          code: "INVALID_REF",
          path: `${p}.ref`,
          message: 'Source ref must follow "R1", "R2", ... format.',
        });
      } else if (seenRefs.has(ref)) {
        issues.push({
          severity: "error",
          code: "DUPLICATE_REF",
          path: `${p}.ref`,
          message: `Duplicate source ref "${ref}".`,
        });
      } else {
        seenRefs.add(ref);
      }

      const rawDs = isPlainObject(rawSrc.data_support) ? rawSrc.data_support : {};
      const dsType = typeof rawDs.type === "string" ? rawDs.type.trim() : "";
      const dsOrigin = typeof rawDs.origin === "string" ? rawDs.origin.trim() : "";
      let dsSummary = typeof rawDs.summary === "string" ? rawDs.summary.trim() : "";
      const isPrivateFirstPartyOrSynthesis =
        isPrivateScope && (dsOrigin === "first_party_internal" || dsOrigin === "synthesis");
      const isMissingOrBlank = (v: unknown): boolean =>
        v === undefined || v === null || (typeof v === "string" && !v.trim());

      const title = typeof rawSrc.title === "string" ? rawSrc.title.trim() : "";
      let author = typeof rawSrc.author === "string" ? rawSrc.author.trim() : "";
      let publisher = typeof rawSrc.publisher === "string" ? rawSrc.publisher.trim() : "";
      if (!title) {
        issues.push({ severity: "error", code: "REQUIRED_FIELD", path: `${p}.title`, message: "Source title is required." });
      }
      if (!author) {
        if (isPrivateFirstPartyOrSynthesis && isMissingOrBlank(rawSrc.author)) {
          author = "Owner";
        } else {
          issues.push({
            severity: "error",
            code: isMissingOrBlank(rawSrc.author) ? "REQUIRED_FIELD" : "INVALID_TYPE",
            path: `${p}.author`,
            message: isMissingOrBlank(rawSrc.author)
              ? "Source author is required."
              : "Source author must be a string.",
          });
        }
      }
      if (!publisher) {
        if (isPrivateFirstPartyOrSynthesis && isMissingOrBlank(rawSrc.publisher)) {
          publisher = dsOrigin === "first_party_internal" ? "First-party notes" : "Personal synthesis";
        } else {
          issues.push({
            severity: "error",
            code: isMissingOrBlank(rawSrc.publisher) ? "REQUIRED_FIELD" : "INVALID_TYPE",
            path: `${p}.publisher`,
            message: isMissingOrBlank(rawSrc.publisher)
              ? "Source publisher is required."
              : "Source publisher must be a string.",
          });
        }
      }

      let url: string | null = null;
      if (rawSrc.url === null || rawSrc.url === undefined || rawSrc.url === "") {
        url = null;
      } else if (typeof rawSrc.url === "string" && isValidHttpUrl(rawSrc.url.trim())) {
        url = rawSrc.url.trim();
      } else {
        issues.push({
          severity: "error",
          code: "INVALID_URL",
          path: `${p}.url`,
          message: "Source url must be a valid http(s) URL or null (with locator).",
        });
      }
      let locator = typeof rawSrc.locator === "string" && rawSrc.locator.trim() ? rawSrc.locator.trim() : undefined;
      if (!isMissingOrBlank(rawSrc.locator) && typeof rawSrc.locator !== "string") {
        issues.push({
          severity: "error",
          code: "INVALID_TYPE",
          path: `${p}.locator`,
          message: "Source locator must be a string.",
        });
      } else if (url === null && !locator) {
        if (isPrivateFirstPartyOrSynthesis) {
          locator = dsOrigin === "first_party_internal" ? "First-party note" : "Personal synthesis note";
        } else {
          issues.push({
            severity: "error",
            code: "MISSING_LOCATOR",
            path: `${p}.locator`,
            message: "locator is required when url is null (do not fabricate URLs).",
          });
        }
      }

      const srcLevelRaw = typeof rawSrc.evidence_level === "string" ? rawSrc.evidence_level.trim() : "";
      const srcLevel = (PLAYBOOK_EVIDENCE_LEVELS as readonly string[]).includes(srcLevelRaw)
        ? (srcLevelRaw as PlaybookSource["evidence_level"])
        : "L4";
      if (!(PLAYBOOK_EVIDENCE_LEVELS as readonly string[]).includes(srcLevelRaw)) {
        issues.push({
          severity: "error",
          code: "INVALID_ENUM",
          path: `${p}.evidence_level`,
          message: `Source evidence_level must be one of: ${PLAYBOOK_EVIDENCE_LEVELS.join(", ")}.`,
        });
      }

      let published_at: string | null = null;
      if (rawSrc.published_at === null || rawSrc.published_at === undefined || rawSrc.published_at === "") {
        published_at = null;
      } else if (typeof rawSrc.published_at === "string") {
        published_at = rawSrc.published_at.trim();
        if (!PARTIAL_DATE_RE.test(published_at)) {
          issues.push({
            severity: "error",
            code: "INVALID_DATE",
            path: `${p}.published_at`,
            message: "published_at must be YYYY-MM-DD, YYYY-MM, or null.",
          });
        }
      } else {
        issues.push({
          severity: "error",
          code: "INVALID_DATE",
          path: `${p}.published_at`,
          message: "published_at must be a YYYY-MM-DD or YYYY-MM string, or null.",
        });
      }
      let date_note =
        typeof rawSrc.date_note === "string" && rawSrc.date_note.trim() ? rawSrc.date_note.trim() : undefined;
      if (!isMissingOrBlank(rawSrc.date_note) && typeof rawSrc.date_note !== "string") {
        issues.push({
          severity: "error",
          code: "INVALID_TYPE",
          path: `${p}.date_note`,
          message: "Source date_note must be a string.",
        });
      } else if ((published_at === null || published_at.length === 7) && !date_note) {
        if (isPrivateFirstPartyOrSynthesis) {
          date_note = "Internal note without external publication date";
        } else {
          issues.push({
            severity: "error",
            code: "MISSING_DATE_NOTE",
            path: `${p}.date_note`,
            message: "date_note is required when published_at is null or month-only (YYYY-MM).",
          });
        }
      }

      let verified_at = typeof rawSrc.verified_at === "string" ? rawSrc.verified_at.trim() : "";
      if (isMissingOrBlank(rawSrc.verified_at) && isPrivateFirstPartyOrSynthesis) {
        verified_at = todayDay;
      } else if (!DAY_DATE_RE.test(verified_at)) {
        issues.push({
          severity: "error",
          code: "INVALID_DATE",
          path: `${p}.verified_at`,
          message: "verified_at must be a valid YYYY-MM-DD date.",
        });
      }

      if (!(PLAYBOOK_DATA_SUPPORT_TYPES as readonly string[]).includes(dsType)) {
        issues.push({
          severity: "error",
          code: "INVALID_ENUM",
          path: `${p}.data_support.type`,
          message: `data_support.type must be one of: ${PLAYBOOK_DATA_SUPPORT_TYPES.join(", ")}.`,
        });
      }
      if (!(PLAYBOOK_DATA_ORIGINS as readonly string[]).includes(dsOrigin)) {
        issues.push({
          severity: "error",
          code: "INVALID_ENUM",
          path: `${p}.data_support.origin`,
          message: `data_support.origin must be one of: ${PLAYBOOK_DATA_ORIGINS.join(", ")}.`,
        });
      }
      if (!isMissingOrBlank(rawDs.summary) && typeof rawDs.summary !== "string") {
        issues.push({
          severity: "error",
          code: "INVALID_TYPE",
          path: `${p}.data_support.summary`,
          message: "data_support.summary must be a string.",
        });
      } else if (dsSummary.length < 4) {
        if (isPrivateFirstPartyOrSynthesis) {
          dsSummary =
            title.length >= 4
              ? title
              : dsOrigin === "first_party_internal"
                ? "First-party observation"
                : "Personal synthesis note";
        } else {
          issues.push({
            severity: "error",
            code: "REQUIRED_FIELD",
            path: `${p}.data_support.summary`,
            message: "data_support.summary must describe the supporting data or qualitative basis (at least 4 chars).",
          });
        }
      }
      if (srcLevel === "L1" && dsOrigin !== "official_doc") {
        issues.push({
          severity: "error",
          code: "EVIDENCE_ORIGIN_MISMATCH",
          path: `${p}.data_support.origin`,
          message: 'L1 sources must have data_support.origin set to "official_doc".',
        });
      }
      if (srcLevel === "L3" && dsOrigin !== "first_party_internal" && dsOrigin !== "observed_external") {
        issues.push({
          severity: "error",
          code: "EVIDENCE_ORIGIN_MISMATCH",
          path: `${p}.data_support.origin`,
          message: 'L3 sources must have data_support.origin set to "first_party_internal" or "observed_external".',
        });
      }

      let observed: PlaybookSource["observed"];
      if (isPlainObject(rawSrc.observed)) {
        const captured_at = typeof rawSrc.observed.captured_at === "string" ? rawSrc.observed.captured_at.trim() : "";
        if (!DAY_DATE_RE.test(captured_at)) {
          issues.push({
            severity: "error",
            code: "INVALID_DATE",
            path: `${p}.observed.captured_at`,
            message: "observed.captured_at must be YYYY-MM-DD.",
          });
        } else {
          const cleanedObs: Record<string, string | number | boolean | null> = { captured_at };
          for (const [k, v] of Object.entries(rawSrc.observed)) {
            if (k === "captured_at") continue;
            if (typeof v === "string" || typeof v === "number" || typeof v === "boolean" || v === null) {
              cleanedObs[k] = v;
            }
          }
          observed = cleanedObs as PlaybookSource["observed"];
        }
      }

      const excerpt =
        typeof rawSrc.excerpt === "string" && rawSrc.excerpt.trim()
          ? truncateSafe(rawSrc.excerpt.trim(), 400)
          : undefined;

      sources.push({
        ref: ref || `R${idx + 1}`,
        title,
        author,
        url,
        ...(locator ? { locator } : {}),
        publisher,
        evidence_level: srcLevel,
        published_at,
        ...(date_note ? { date_note } : {}),
        verified_at,
        data_support: {
          type: (PLAYBOOK_DATA_SUPPORT_TYPES as readonly string[]).includes(dsType)
            ? (dsType as PlaybookSource["data_support"]["type"])
            : "qualitative_only",
          origin: (PLAYBOOK_DATA_ORIGINS as readonly string[]).includes(dsOrigin)
            ? (dsOrigin as PlaybookSource["data_support"]["origin"])
            : "author_claim",
          summary: dsSummary,
        },
        ...(observed ? { observed } : {}),
        caveats: cleanStringArray(rawSrc.caveats, `${p}.caveats`, issues),
        source_skepticism: cleanStringArray(rawSrc.source_skepticism, `${p}.source_skepticism`, issues),
        ...(excerpt ? { excerpt } : {}),
      });
    });
  }

  // 5. Optional structured blocks: site_verifications, claims_checked, detection, conflicts, superseded, related, history
  const site_verifications: PlaybookSiteVerification[] = [];
  if (Array.isArray(rawContent.site_verifications)) {
    rawContent.site_verifications.forEach((sv, idx) => {
      const p = `content.site_verifications[${idx}]`;
      if (!isPlainObject(sv)) {
        issues.push({ severity: "error", code: "INVALID_TYPE", path: p, message: "Site verification must be an object." });
        return;
      }
      const host = typeof sv.host === "string" ? sv.host.trim().toLowerCase() : "";
      const verified_at = typeof sv.verified_at === "string" ? sv.verified_at.trim() : "";
      const observed_summary = typeof sv.observed_summary === "string" ? sv.observed_summary.trim() : "";
      const alignment = typeof sv.alignment === "string" ? sv.alignment.trim() : "";
      const rawDataSources = cleanStringArray(sv.data_sources, `${p}.data_sources`, issues);
      const data_sources: PlaybookSiteVerification["data_sources"] = [];
      rawDataSources.forEach((ds, dsIdx) => {
        if ((PLAYBOOK_VERIFICATION_SOURCES as readonly string[]).includes(ds)) {
          data_sources.push(ds as PlaybookSiteVerification["data_sources"][number]);
        } else {
          issues.push({
            severity: "error",
            code: "INVALID_ENUM",
            path: `${p}.data_sources[${dsIdx}]`,
            message: `Unknown data_source "${ds}". Allowed values: ${PLAYBOOK_VERIFICATION_SOURCES.join(", ")}.`,
          });
        }
      });
      if (!host) issues.push({ severity: "error", code: "REQUIRED_FIELD", path: `${p}.host`, message: "host is required." });
      if (!DAY_DATE_RE.test(verified_at)) {
        issues.push({ severity: "error", code: "INVALID_DATE", path: `${p}.verified_at`, message: "verified_at must be YYYY-MM-DD." });
      }
      if (data_sources.length === 0) {
        issues.push({
          severity: "error",
          code: "REQUIRED_FIELD",
          path: `${p}.data_sources`,
          message: `data_sources must include at least one of: ${PLAYBOOK_VERIFICATION_SOURCES.join(", ")}.`,
        });
      }
      if (!observed_summary) {
        issues.push({ severity: "error", code: "REQUIRED_FIELD", path: `${p}.observed_summary`, message: "observed_summary is required." });
      }
      if (!(PLAYBOOK_VERIFICATION_ALIGNMENTS as readonly string[]).includes(alignment)) {
        issues.push({
          severity: "error",
          code: "INVALID_ENUM",
          path: `${p}.alignment`,
          message: `alignment must be one of: ${PLAYBOOK_VERIFICATION_ALIGNMENTS.join(", ")}.`,
        });
      }
      const note = typeof sv.note === "string" && sv.note.trim() ? sv.note.trim() : undefined;
      site_verifications.push({
        host,
        verified_at,
        data_sources,
        observed_summary,
        alignment: (PLAYBOOK_VERIFICATION_ALIGNMENTS as readonly string[]).includes(alignment)
          ? (alignment as PlaybookSiteVerification["alignment"])
          : "insufficient_data",
        ...(note ? { note } : {}),
      });
    });
  }

  const claims_checked: PlaybookClaimCheck[] = [];
  if (Array.isArray(rawContent.claims_checked)) {
    rawContent.claims_checked.forEach((cc, idx) => {
      const p = `content.claims_checked[${idx}]`;
      if (!isPlainObject(cc)) {
        issues.push({ severity: "error", code: "INVALID_TYPE", path: p, message: "Claim check must be an object." });
        return;
      }
      const statement = typeof cc.statement === "string" ? cc.statement.trim() : "";
      const verdict = typeof cc.verdict === "string" ? cc.verdict.trim() : "";
      const evidence_summary = cleanStringArray(cc.evidence_summary, `${p}.evidence_summary`, issues);
      const counter_evidence = cleanStringArray(cc.counter_evidence, `${p}.counter_evidence`, issues);
      if (!statement) issues.push({ severity: "error", code: "REQUIRED_FIELD", path: `${p}.statement`, message: "statement is required." });
      if (!(PLAYBOOK_CLAIM_VERDICTS as readonly string[]).includes(verdict)) {
        issues.push({
          severity: "error",
          code: "INVALID_ENUM",
          path: `${p}.verdict`,
          message: `verdict must be one of: ${PLAYBOOK_CLAIM_VERDICTS.join(", ")}.`,
        });
      }
      claims_checked.push({
        statement,
        verdict: (PLAYBOOK_CLAIM_VERDICTS as readonly string[]).includes(verdict)
          ? (verdict as PlaybookClaimCheck["verdict"])
          : "insufficient_evidence",
        evidence_summary,
        counter_evidence,
      });
    });
  }

  let detection: PlaybookDetection | undefined;
  if (rawContent.detection !== undefined && rawContent.detection !== null) {
    if (!isPlainObject(rawContent.detection)) {
      issues.push({ severity: "error", code: "INVALID_TYPE", path: "content.detection", message: "detection must be an object." });
    } else {
      const obs = typeof rawContent.detection.observability === "string" ? rawContent.detection.observability.trim() : "";
      const reason =
        typeof rawContent.detection.observability_reason === "string"
          ? rawContent.detection.observability_reason.trim()
          : "";
      if (!(PLAYBOOK_OBSERVABILITIES as readonly string[]).includes(obs)) {
        issues.push({
          severity: "error",
          code: "INVALID_ENUM",
          path: "content.detection.observability",
          message: `observability must be one of: ${PLAYBOOK_OBSERVABILITIES.join(", ")}.`,
        });
      }
      if (!reason) {
        issues.push({
          severity: "error",
          code: "REQUIRED_FIELD",
          path: "content.detection.observability_reason",
          message: "observability_reason is required when detection is provided.",
        });
      }
      detection = {
        observability: (PLAYBOOK_OBSERVABILITIES as readonly string[]).includes(obs)
          ? (obs as PlaybookDetection["observability"])
          : "low",
        observability_reason: reason,
        signals: cleanStringArray(rawContent.detection.signals, "content.detection.signals", issues),
        false_positives: cleanStringArray(rawContent.detection.false_positives, "content.detection.false_positives", issues),
        false_negatives: cleanStringArray(rawContent.detection.false_negatives, "content.detection.false_negatives", issues),
      };
    }
  }

  const conflicts: PlaybookConflict[] = [];
  if (Array.isArray(rawContent.conflicts)) {
    rawContent.conflicts.forEach((c, idx) => {
      const p = `content.conflicts[${idx}]`;
      if (!isPlainObject(c)) {
        issues.push({ severity: "error", code: "INVALID_TYPE", path: p, message: "Conflict must be an object." });
        return;
      }
      const side_a = typeof c.side_a === "string" ? c.side_a.trim() : "";
      const side_b = typeof c.side_b === "string" ? c.side_b.trim() : "";
      const open_question = typeof c.open_question === "string" ? c.open_question.trim() : "";
      if (!side_a || !side_b || !open_question) {
        issues.push({
          severity: "error",
          code: "REQUIRED_FIELD",
          path: p,
          message: "Each conflict requires side_a, side_b, and open_question.",
        });
        return;
      }
      conflicts.push({ side_a, side_b, open_question });
    });
  }

  let superseded: PlaybookContent["superseded"];
  if (isPlainObject(rawContent.superseded)) {
    const at = typeof rawContent.superseded.at === "string" ? rawContent.superseded.at.trim() : "";
    const reason = typeof rawContent.superseded.reason === "string" ? rawContent.superseded.reason.trim() : "";
    const by = typeof rawContent.superseded.by === "string" && rawContent.superseded.by.trim()
      ? rawContent.superseded.by.trim()
      : undefined;
    if (!DAY_DATE_RE.test(at)) {
      issues.push({ severity: "error", code: "INVALID_DATE", path: "content.superseded.at", message: "superseded.at must be YYYY-MM-DD." });
    }
    if (!reason) {
      issues.push({ severity: "error", code: "REQUIRED_FIELD", path: "content.superseded.reason", message: "superseded.reason is required." });
    }
    superseded = { at, ...(by ? { by } : {}), reason };
  }

  const related: PlaybookRelatedLink[] = [];
  if (Array.isArray(rawContent.related)) {
    rawContent.related.forEach((r, idx) => {
      const p = `content.related[${idx}]`;
      if (!isPlainObject(r)) {
        issues.push({ severity: "error", code: "INVALID_TYPE", path: p, message: "Related link must be an object." });
        return;
      }
      const id = typeof r.id === "string" ? r.id.trim() : "";
      const why = typeof r.why === "string" ? r.why.trim() : "";
      if (!id || !why) {
        issues.push({ severity: "error", code: "REQUIRED_FIELD", path: p, message: "Each related link requires id and why." });
        return;
      }
      related.push({ id, why });
    });
  }

  const history: PlaybookHistoryItem[] = [];
  if (
    rawContent.history !== undefined &&
    rawContent.history !== null &&
    !Array.isArray(rawContent.history)
  ) {
    issues.push({
      severity: "error",
      code: "INVALID_TYPE",
      path: "content.history",
      message: "content.history must be an array of history records.",
    });
  } else if (Array.isArray(rawContent.history)) {
    rawContent.history.forEach((h, idx) => {
      const p = `content.history[${idx}]`;
      if (!isPlainObject(h)) {
        issues.push({ severity: "error", code: "INVALID_TYPE", path: p, message: "History item must be an object." });
        return;
      }
      const at = typeof h.at === "string" ? h.at.trim() : "";
      const action = typeof h.action === "string" ? h.action.trim() : "";
      const summary = typeof h.summary === "string" ? h.summary.trim() : "";
      if (!DAY_DATE_RE.test(at)) {
        issues.push({ severity: "error", code: "INVALID_DATE", path: `${p}.at`, message: "history.at must be YYYY-MM-DD." });
      }
      if (!(PLAYBOOK_EVOLUTION_ACTIONS as readonly string[]).includes(action)) {
        issues.push({
          severity: "error",
          code: "INVALID_ENUM",
          path: `${p}.action`,
          message: `history.action must be one of: ${PLAYBOOK_EVOLUTION_ACTIONS.join(", ")}.`,
        });
      }
      if (!summary) {
        issues.push({ severity: "error", code: "REQUIRED_FIELD", path: `${p}.summary`, message: "history.summary is required." });
      }
      history.push({
        at,
        action: (PLAYBOOK_EVOLUTION_ACTIONS as readonly string[]).includes(action)
          ? (action as PlaybookHistoryItem["action"])
          : "NEW",
        summary,
      });
    });
  }
  if (history.length === 0) {
    if (isPrivateScope) {
      if (
        rawContent.history === undefined ||
        rawContent.history === null ||
        (Array.isArray(rawContent.history) && rawContent.history.length === 0)
      ) {
        history.push({
          at: todayDay,
          action: "NEW",
          summary: "Created private playbook.",
        });
      }
    } else {
      issues.push({
        severity: "error",
        code: "REQUIRED_FIELD",
        path: "content.history",
        message: "At least 1 history record is required in content.history.",
      });
    }
  }

  const notes =
    typeof rawContent.notes === "string" && rawContent.notes.trim() ? rawContent.notes.trim() : undefined;

  const content: PlaybookContent = {
    entry_kind,
    knowledge_status,
    evidence_level,
    primary_phase,
    secondary_phases,
    categories,
    mechanism,
    execution: { inputs, steps, checks },
    reality_check: { cost_and_effort, prerequisites_and_tailwinds, pitfalls_and_bias },
    first_test: { experiment, pass_signal, kill_criteria },
    sources,
    site_verifications,
    claims_checked,
    ...(detection ? { detection } : {}),
    conflicts,
    ...(superseded ? { superseded } : {}),
    related,
    history,
    ...(notes ? { notes } : {}),
  };

  // 6. Lifecycle status invariants
  if (knowledge_status === "contested" && conflicts.length === 0) {
    issues.push({
      severity: "error",
      code: "MISSING_CONFLICTS",
      path: "content.conflicts",
      message: 'knowledge_status "contested" requires at least 1 conflict entry.',
    });
  }
  if (knowledge_status === "superseded" && !superseded) {
    issues.push({
      severity: "error",
      code: "MISSING_SUPERSEDED",
      path: "content.superseded",
      message: 'knowledge_status "superseded" requires superseded.at and superseded.reason.',
    });
  }

  // 7. Tier 1 body substance gate (private draft) & Active / contested completeness gates
  if (isPrivateDraft) {
    const hasSubstance =
      mechanism.length > 0 ||
      Boolean(notes) ||
      steps.length > 0 ||
      claims_checked.length > 0 ||
      experiment.length > 0;
    if (!hasSubstance) {
      issues.push({
        severity: "error",
        code: "REQUIRED_FIELD",
        path: "content",
        message:
          "Private draft playbooks require at least one body note or bullet (mechanism, notes, execution.steps, claims_checked, or first_test.experiment).",
      });
    }
  }

  if (knowledge_status === "active" || knowledge_status === "contested") {
    if (entry_kind === "tactic") {
      if (mechanism.length === 0) {
        issues.push({
          severity: "error",
          code: "INCOMPLETE_ACTIVE_PLAYBOOK",
          path: "content.mechanism",
          message: "Active tactics require at least 1 core mechanism explaining why it works.",
        });
      }
      if (steps.length === 0) {
        issues.push({
          severity: "error",
          code: "INCOMPLETE_ACTIVE_PLAYBOOK",
          path: "content.execution.steps",
          message: "Active tactics require at least 1 concrete execution step.",
        });
      }
      if (cost_and_effort.length === 0) {
        issues.push({
          severity: "error",
          code: "INCOMPLETE_ACTIVE_PLAYBOOK",
          path: "content.reality_check.cost_and_effort",
          message: "Active tactics require reality_check.cost_and_effort (money, time, or upkeep).",
        });
      }
      if (prerequisites_and_tailwinds.length === 0) {
        issues.push({
          severity: "error",
          code: "INCOMPLETE_ACTIVE_PLAYBOOK",
          path: "content.reality_check.prerequisites_and_tailwinds",
          message:
            "Active tactics require reality_check.prerequisites_and_tailwinds (hard prerequisites or unstated tailwinds).",
        });
      }
      if (pitfalls_and_bias.length === 0) {
        issues.push({
          severity: "error",
          code: "INCOMPLETE_ACTIVE_PLAYBOOK",
          path: "content.reality_check.pitfalls_and_bias",
          message:
            "Active tactics require reality_check.pitfalls_and_bias (failure modes, policy risks, or source bias).",
        });
      }
      if (experiment.length === 0 || kill_criteria.length === 0) {
        issues.push({
          severity: "error",
          code: "INCOMPLETE_ACTIVE_PLAYBOOK",
          path: "content.first_test",
          message: "Active tactics require first_test.experiment and first_test.kill_criteria.",
        });
      }
    } else if (entry_kind === "case_study") {
      if (mechanism.length === 0) {
        issues.push({
          severity: "error",
          code: "INCOMPLETE_ACTIVE_PLAYBOOK",
          path: "content.mechanism",
          message: "Active case studies require mechanism explaining why it worked.",
        });
      }
      if (prerequisites_and_tailwinds.length === 0) {
        issues.push({
          severity: "error",
          code: "INCOMPLETE_ACTIVE_PLAYBOOK",
          path: "content.reality_check.prerequisites_and_tailwinds",
          message: "Active case studies require prerequisites_and_tailwinds (starting assets and non-replicable tailwinds).",
        });
      }
      if (pitfalls_and_bias.length === 0) {
        issues.push({
          severity: "error",
          code: "INCOMPLETE_ACTIVE_PLAYBOOK",
          path: "content.reality_check.pitfalls_and_bias",
          message: "Active case studies require pitfalls_and_bias (limits or source skepticism).",
        });
      }
    } else if (entry_kind === "claim_check") {
      if (claims_checked.length === 0) {
        issues.push({
          severity: "error",
          code: "INCOMPLETE_ACTIVE_PLAYBOOK",
          path: "content.claims_checked",
          message: "Active claim checks require at least 1 entry in claims_checked.",
        });
      } else {
        claims_checked.forEach((cc, idx) => {
          if (cc.evidence_summary.length === 0 && cc.counter_evidence.length === 0) {
            issues.push({
              severity: "error",
              code: "INCOMPLETE_ACTIVE_PLAYBOOK",
              path: `content.claims_checked[${idx}]`,
              message: "Each active claim check must cite supporting or counter evidence.",
            });
          }
        });
      }
    }
  }

  // 8. Reference closure ([R#] zero-dangling + zero-orphan) & attribution statistics
  const declaredRefs = new Set(sources.map((s) => s.ref));
  const usedRefs = new Set<string>();
  const statements = collectStatements(options.summary, content);

  let totalStatements = 0;
  let citedStatements = 0;
  let inferenceOnlyStatements = 0;
  let unverifiedStatements = 0;

  for (const stmt of statements) {
    const refs = extractInlineRefs(stmt.text);
    for (const ref of refs) {
      if (!declaredRefs.has(ref)) {
        issues.push({
          severity: "error",
          code: "DANGLING_REFERENCE",
          path: stmt.path,
          message: `Inline citation [${ref}] does not match any source in content.sources.`,
        });
      } else {
        usedRefs.add(ref);
      }
    }
    if (stmt.checkAttribution) {
      totalStatements += 1;
      const hasRef = refs.length > 0;
      const hasInf = hasInferenceTag(stmt.text);
      const hasUnv = hasUnverifiedTag(stmt.text);
      if (hasRef) citedStatements += 1;
      if (hasInf && !hasRef) inferenceOnlyStatements += 1;
      if (hasUnv) unverifiedStatements += 1;
      const unknownTags = findUnknownAttributionTags(stmt.text);
      for (const badTag of unknownTags) {
        issues.push({
          severity: "warning",
          code: "UNKNOWN_ATTRIBUTION_TAG",
          path: stmt.path,
          message: `Unrecognized attribution tag "${badTag}"; use canonical [R#], [Inference], or [Unverified] so attribution checks count it accurately.`,
        });
      }
    }
  }

  if (!isPrivateDraft) {
    sources.forEach((src, idx) => {
      if (!usedRefs.has(src.ref)) {
        issues.push({
          severity: isPrivateScope ? "warning" : "error",
          code: "ORPHAN_SOURCE",
          path: `content.sources[${idx}]`,
          message: `Source "${src.ref}" is declared in content.sources but never cited inline as [${src.ref}].`,
        });
      }
    });
  }

  const inferenceRatio = totalStatements > 0 ? Math.round((inferenceOnlyStatements / totalStatements) * 1000) / 1000 : 0;
  if (totalStatements >= 3 && inferenceRatio > 0.5) {
    issues.push({
      severity: "warning",
      code: "HIGH_INFERENCE_RATIO",
      path: "content",
      message: `${Math.round(inferenceRatio * 100)}% of statements are inference-only without direct source citations; add verifiable sources or factual checks where possible.`,
    });
  }

  const warnings = issues.filter((i) => i.severity === "warning");
  const hasErrors = issues.some((i) => i.severity === "error");

  return {
    ok: !hasErrors,
    content,
    applies_to,
    normalizations,
    issues,
    quality_report: {
      total_statements: totalStatements,
      cited_statements: citedStatements,
      inference_only_statements: inferenceOnlyStatements,
      unverified_statements: unverifiedStatements,
      inference_only_ratio: inferenceRatio,
      warnings,
    },
  };
}

/** Checks incoming playbook against existing summaries by normalized source URLs or high title similarity. */
export function detectDuplicatePlaybook(
  candidate: {
    title: string;
    source_urls: readonly string[];
  },
  existing: ReadonlyArray<{
    id: string;
    title: string;
    source_urls: readonly string[];
    archived?: boolean;
  }>,
): PlaybookDuplicateMatch | null {
  const candidateUrls = new Set(
    candidate.source_urls
      .map(normalizePlaybookSourceUrl)
      .filter((u): u is string => u !== null),
  );

  for (const item of existing) {
    if (item.archived) continue;
    for (const rawUrl of item.source_urls) {
      const norm = normalizePlaybookSourceUrl(rawUrl);
      if (norm && candidateUrls.has(norm)) {
        return {
          existing_playbook_id: item.id,
          reason: `Source URL already recorded in "${item.title}". Use action "evolve" to reinforce, refine, conflict, or supersede the existing playbook, or pass allow_duplicate: true for a distinct tactic from the same article.`,
          matched_url: norm,
        };
      }
    }
    const sim = titleTokenSimilarity(candidate.title, item.title);
    if (sim >= 0.8) {
      return {
        existing_playbook_id: item.id,
        reason: `Title closely matches existing playbook "${item.title}" (similarity ${Math.round(sim * 100)}%). Use action "evolve" instead of creating a duplicate, or pass allow_duplicate: true.`,
        matched_url: null,
      };
    }
  }
  return null;
}

function makeEmptyFallbackContent(): PlaybookContent {
  return {
    entry_kind: "tactic",
    knowledge_status: "draft",
    evidence_level: "L4",
    primary_phase: null,
    secondary_phases: [],
    categories: [],
    mechanism: [],
    execution: { inputs: [], steps: [], checks: [] },
    reality_check: { cost_and_effort: [], prerequisites_and_tailwinds: [], pitfalls_and_bias: [] },
    first_test: { experiment: [], pass_signal: [], kill_criteria: [] },
    sources: [],
    site_verifications: [],
    claims_checked: [],
    conflicts: [],
    related: [],
    history: [],
  };
}

function emptyQualityReport(issues: PlaybookValidationIssue[]): PlaybookQualityReport {
  return {
    total_statements: 0,
    cited_statements: 0,
    inference_only_statements: 0,
    unverified_statements: 0,
    inference_only_ratio: 0,
    warnings: issues.filter((i) => i.severity === "warning"),
  };
}

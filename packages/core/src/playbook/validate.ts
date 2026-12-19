// Deterministic three-tier validator for PlaybookContent v3: attribution closure, open-set tags,
// structured conditions, visual block constraints, secret scanning, tiered private/public gates,
// and duplicate detection.
import type {
  PlaybookAppliesTo,
  PlaybookAtAGlance,
  PlaybookCheckItem,
  PlaybookClaimVerdictRecord,
  PlaybookComparisonTable,
  PlaybookComparisonTableRow,
  PlaybookConditions,
  PlaybookConflict,
  PlaybookContent,
  PlaybookDuplicateMatch,
  PlaybookExampleArtifact,
  PlaybookFirstTest,
  PlaybookFlowStep,
  PlaybookHistoryItem,
  PlaybookProofItem,
  PlaybookQualityReport,
  PlaybookRelatedLink,
  PlaybookRunLog,
  PlaybookSource,
  PlaybookStep,
  PlaybookOfficialRelation,
  PlaybookValidationIssue,
  PlaybookValidationResult,
  PlaybookValidationScope,
  TermNormalization,
} from "./types.js";
import {
  MAX_PLAYBOOK_CATALOG_TAGS,
  PLAYBOOK_CLAIM_VERDICTS,
  PLAYBOOK_DATA_ORIGINS,
  PLAYBOOK_ENTRY_KINDS,
  PLAYBOOK_EVIDENCE_LEVELS,
  PLAYBOOK_HISTORY_ACTIONS,
  PLAYBOOK_OFFICIAL_RELATIONS,
  PLAYBOOK_KNOWLEDGE_STATUSES,
  PLAYBOOK_LIST_LIMITS,
  PLAYBOOK_PROOF_OUTCOMES,
  PLAYBOOK_RUN_OUTCOMES,
  PLAYBOOK_TEXT_LIMITS,
  PLAYBOOK_VERIFICATION_SOURCES,
  normalizePlaybookSourceUrl,
  normalizePlaybookTagId,
  resolvePlaybookBudgetCondition,
  resolvePlaybookCadenceCondition,
  resolvePlaybookTagIds,
  resolvePlaybookTeamSizeCondition,
  resolvePlaybookTimeToResultsCondition,
  titleTokenSimilarity,
  type TagCatalogResolutionNode,
} from "./vocab.js";

const DAY_DATE_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const PARTIAL_DATE_RE = /^\d{4}-(0[1-9]|1[0-2])(?:-(0[1-9]|[12]\d|3[01]))?$/;
const REF_ID_RE = /^R[1-9]\d*$/;
// `[R1]`, `[R1, R2]`, `[R1 02:08]`, and prose links to a source: `[their policy](R2)`.
const INLINE_REF_RE =
  /\[(R[1-9]\d*(?:\s*,\s*R[1-9]\d*)+)\]|\[(R[1-9]\d*)(?:\s+[^\]]{1,80})?\]|\[[^\]\n]{1,120}\]\((R[1-9]\d*)\)/g;
const SOURCE_LINK_RE = /\[([^\]\n]{1,120})\]\(R[1-9]\d*\)/g;
const CODE_SPAN_RE = /`[^`\n]+`/g;
// What is left once valid citations are gone but still looks like one: `[R1-R3]`, `[text](R1, R2)`, `[text](https://...)`.
// Lengths are capped so that a pasted page full of brackets still scans in linear time.
const MALFORMED_CITATION_RE = /\[[^\]\n]{1,400}\]\([^)\n]{0,400}\)|\[R\d[^\]\n]{0,200}\]/g;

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

// Takes the space before a tag along; capped, because an open-ended run rescans every blank line.
const CITATION_TAG_RE = new RegExp(
  `[ \\t]{0,4}(?:${INLINE_REF_RE.source}|${INFERENCE_TAG_RE.source}|${UNVERIFIED_TAG_RE.source})`,
  "gi",
);

// High-precision detector for misspelled or unsupported attribution tags (never flags normal links or UI labels).
const UNKNOWN_TORTOISE_TAG_RE = /\u3014([^\u3014\u3015]{1,16})\u3015/g;
const UNKNOWN_ASCII_ATTR_RE =
  /(?<![A-Za-z0-9_`])(\[(?:inferred|assumption|assumed|speculation|guess|hypothesis|unconfirmed|unproven)\])(?![(`])/gi;
const UNKNOWN_LOWERCASE_REF_RE =
  /(?<![A-Za-z0-9_`])(\[(?:[Rr][1-9]\d*(?:\s*,\s*[Rr][1-9]\d*)+|r[1-9]\d*(?:\s+[^\]]{1,80})?)\])(?![(`])/g;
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

/** Refs cited in prose. Code spans are code, so `rows[R1]` in backticks is not a citation. */
export function extractInlineRefs(text: string): string[] {
  const out: string[] = [];
  const prose = text.replace(CODE_SPAN_RE, " ");
  const re = new RegExp(INLINE_REF_RE.source, "g");
  let match: RegExpExecArray | null;
  while ((match = re.exec(prose)) !== null) {
    if (match[1]) {
      for (const part of match[1].split(",")) {
        const ref = part.trim();
        if (ref) out.push(ref);
      }
    } else {
      const ref = match[2] ?? match[3];
      if (ref) out.push(ref);
    }
  }
  return out;
}

/** Prose without citation and attribution tags, for places that show plain text. */
export function stripCitationTags(text: string): string {
  return text
    .replace(SOURCE_LINK_RE, "$1")
    .replace(CITATION_TAG_RE, "")
    .trim();
}

function findMalformedCitations(text: string): string[] {
  const rest = text.replace(CODE_SPAN_RE, " ").replace(INLINE_REF_RE, " ");
  return [...new Set(rest.match(MALFORMED_CITATION_RE) ?? [])];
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
    const token = match[1];
    if (!token || !/r[1-9]\d*/.test(token)) continue;
    add(token);
  }
  for (const match of text.matchAll(UNKNOWN_ASCII_ATTR_RE)) {
    if (match[1]) add(match[1]);
  }
  for (const match of text.matchAll(UNKNOWN_CJK_ATTR_RE)) {
    if (match[1]) add(match[1]);
  }
  return found;
}

/** Most judgments about official playbooks one private playbook can carry. */
export const MAX_PLAYBOOK_OFFICIAL_RELATIONS = 20;

/** Parses judgments about official playbooks, recording each problem under `path`. */
export function parsePlaybookOfficialRelations(
  raw: unknown,
  path: string,
  issues: PlaybookValidationIssue[],
): PlaybookOfficialRelation[] {
  if (!Array.isArray(raw)) {
    issues.push({
      severity: "error",
      code: "INVALID_TYPE",
      path,
      message: `${path} must be an array of { playbook_id, version, relation, reason }.`,
    });
    return [];
  }
  if (raw.length > MAX_PLAYBOOK_OFFICIAL_RELATIONS) {
    issues.push({
      severity: "error",
      code: "TOO_MANY_ITEMS",
      path,
      message: `${path} holds at most ${MAX_PLAYBOOK_OFFICIAL_RELATIONS} official playbooks.`,
    });
  }
  const out: PlaybookOfficialRelation[] = [];
  const seen = new Set<string>();
  raw.slice(0, MAX_PLAYBOOK_OFFICIAL_RELATIONS).forEach((item, index) => {
    const p = `${path}[${index}]`;
    if (!isPlainObject(item)) {
      issues.push({ severity: "error", code: "INVALID_TYPE", path: p, message: "Each official relation must be an object." });
      return;
    }
    const id = typeof item.playbook_id === "string" ? item.playbook_id.trim() : "";
    const version = item.version;
    const relation = typeof item.relation === "string" ? item.relation.trim() : "";
    const reason = typeof item.reason === "string" ? item.reason.trim() : "";
    let ok = true;
    if (!id || id.length > 80) {
      issues.push({
        severity: "error",
        code: "REQUIRED_FIELD",
        path: `${p}.playbook_id`,
        message: "playbook_id must name the official playbook (up to 80 characters).",
      });
      ok = false;
    }
    if (typeof version !== "number" || !Number.isInteger(version) || version < 1) {
      issues.push({
        severity: "error",
        code: "INVALID_TYPE",
        path: `${p}.version`,
        message: "version must be the official version the judgment was made against (a positive integer).",
      });
      ok = false;
    }
    if (!(PLAYBOOK_OFFICIAL_RELATIONS as readonly string[]).includes(relation)) {
      issues.push({
        severity: "error",
        code: "INVALID_ENUM",
        path: `${p}.relation`,
        message: `relation must be one of: ${PLAYBOOK_OFFICIAL_RELATIONS.join(", ")}.`,
      });
      ok = false;
    }
    if (reason.length < 3 || reason.length > 1000) {
      issues.push({
        severity: "error",
        code: "REQUIRED_FIELD",
        path: `${p}.reason`,
        message: "reason must explain the judgment and its evidence (3 to 1,000 characters).",
      });
      ok = false;
    }
    if (ok && seen.has(id)) {
      issues.push({
        severity: "error",
        code: "DUPLICATE_ITEM",
        path: `${p}.playbook_id`,
        message: "Each official playbook may appear once; keep one judgment per official playbook.",
      });
      ok = false;
    }
    if (ok) {
      seen.add(id);
      out.push({
        playbook_id: id,
        version: version as number,
        relation: relation as PlaybookOfficialRelation["relation"],
        reason,
      });
    }
  });
  return out;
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

function isMissingOrBlank(v: unknown): boolean {
  return v === undefined || v === null || (typeof v === "string" && !v.trim());
}

function cleanOptionalString(
  value: unknown,
  path: string,
  issues: PlaybookValidationIssue[],
): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string") {
    issues.push({
      severity: "error",
      code: "INVALID_TYPE",
      path,
      message: `${path} must be a string.`,
    });
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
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

function parseExamples(
  raw: unknown,
  path: string,
  issues: PlaybookValidationIssue[],
): PlaybookExampleArtifact[] {
  const examples: PlaybookExampleArtifact[] = [];
  if (raw !== undefined && raw !== null && !Array.isArray(raw)) {
    issues.push({
      severity: "error",
      code: "INVALID_TYPE",
      path,
      message: `${path} must be an array of compare or snippet example objects.`,
    });
  } else if (Array.isArray(raw)) {
    raw.forEach((ex, idx) => {
      const p = `${path}[${idx}]`;
      if (!isPlainObject(ex)) {
        issues.push({ severity: "error", code: "INVALID_TYPE", path: p, message: "Each example must be an object." });
        return;
      }
      const kind = typeof ex.kind === "string" ? ex.kind.trim() : "";
      const label = cleanOptionalString(ex.label, `${p}.label`, issues) ?? "";
      if (!label) {
        issues.push({ severity: "error", code: "REQUIRED_FIELD", path: `${p}.label`, message: "example.label is required." });
      }
      if (kind === "compare") {
        const bad = cleanOptionalString(ex.bad, `${p}.bad`, issues) ?? "";
        const good = cleanOptionalString(ex.good, `${p}.good`, issues) ?? "";
        if (!bad || !good) {
          issues.push({
            severity: "error",
            code: "REQUIRED_FIELD",
            path: p,
            message: 'Compare examples require non-empty "bad" and "good" strings.',
          });
          return;
        }
        if (ex.text !== undefined && ex.text !== null) {
          issues.push({
            severity: "error",
            code: "INVALID_FIELD",
            path: `${p}.text`,
            message: 'Compare examples must not include "text" (use "bad" and "good").',
          });
        }
        if (ex.style !== undefined && ex.style !== null) {
          issues.push({
            severity: "error",
            code: "INVALID_FIELD",
            path: `${p}.style`,
            message: 'Compare examples must not include "style" (only snippet examples use "style").',
          });
        }
        if (label) {
          examples.push({ kind: "compare", label, bad, good });
        }
      } else if (kind === "snippet") {
        const text = cleanOptionalString(ex.text, `${p}.text`, issues) ?? "";
        const rawStyle = cleanOptionalString(ex.style, `${p}.style`, issues);
        if (!text) {
          issues.push({
            severity: "error",
            code: "REQUIRED_FIELD",
            path: `${p}.text`,
            message: 'Snippet examples require non-empty "text".',
          });
          return;
        }
        if (rawStyle && rawStyle !== "prose" && rawStyle !== "code") {
          issues.push({
            severity: "error",
            code: "INVALID_ENUM",
            path: `${p}.style`,
            message: 'Snippet example style must be "prose" or "code".',
          });
        }
        if (
          (ex.bad !== undefined && ex.bad !== null) ||
          (ex.good !== undefined && ex.good !== null)
        ) {
          issues.push({
            severity: "error",
            code: "INVALID_FIELD",
            path: p,
            message: 'Snippet examples must not include "bad" or "good" (use "text").',
          });
        }
        if (label) {
          const style = rawStyle === "code" ? "code" : rawStyle === "prose" ? "prose" : undefined;
          examples.push({ kind: "snippet", label, text, ...(style ? { style } : {}) });
        }
      } else {
        issues.push({
          severity: "error",
          code: "INVALID_ENUM",
          path: `${p}.kind`,
          message: 'example.kind must be "compare" or "snippet".',
        });
      }
    });
  }
  return examples;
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

export function validatePlaybookAppliesTo(
  raw: unknown,
  issues: PlaybookValidationIssue[],
  _normalizations: TermNormalization[],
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
  const markets = cleanStringArray(raw.markets, `${prefix}.markets`, issues).map((m) => m.toUpperCase());
  const languages = cleanStringArray(raw.languages, `${prefix}.languages`, issues);
  return {
    ...(markets.length ? { markets } : {}),
    ...(languages.length ? { languages } : {}),
  };
}

export function validatePlaybookConditions(
  raw: unknown,
  issues: PlaybookValidationIssue[],
  normalizations: TermNormalization[],
  prefix = "content.conditions",
): PlaybookConditions | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (!isPlainObject(raw)) {
    issues.push({
      severity: "error",
      code: "INVALID_TYPE",
      path: prefix,
      message: `${prefix} must be an object with optional budget, cadence, team_size, and time_to_results.`,
    });
    return undefined;
  }

  const out: PlaybookConditions = {};
  const checkOne = <T extends string>(
    key: keyof PlaybookConditions,
    resolver: (v: string) => { ok: true; value: T; normalizedFrom?: string } | { ok: false; raw: string; allowed: readonly string[] },
  ) => {
    const val = raw[key];
    if (val === undefined || val === null || (typeof val === "string" && !val.trim())) return;
    if (typeof val !== "string") {
      issues.push({
        severity: "error",
        code: "INVALID_TYPE",
        path: `${prefix}.${key}`,
        message: `${prefix}.${key} must be a string or null.`,
      });
      return;
    }
    const res = resolver(val);
    if (!res.ok) {
      issues.push({
        severity: "error",
        code: "INVALID_VOCABULARY_TERM",
        path: `${prefix}.${key}`,
        message: `Unknown ${key} "${res.raw}". Allowed values: ${res.allowed.join(", ")}.`,
      });
      return;
    }
    if (res.normalizedFrom) {
      normalizations.push({ field: `${prefix}.${key}`, from: res.normalizedFrom, to: res.value });
    }
    (out as Record<string, string>)[key] = res.value;
  };

  checkOne("budget", resolvePlaybookBudgetCondition);
  checkOne("cadence", resolvePlaybookCadenceCondition);
  checkOne("team_size", resolvePlaybookTeamSizeCondition);
  checkOne("time_to_results", resolvePlaybookTimeToResultsCondition);

  return Object.keys(out).length > 0 ? out : undefined;
}

const CJK_CHAR_RE = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af\uf900-\ufaff]/g;

/** Reading length in words; two CJK characters count as one word so a single limit fits both scripts. */
function readingLength(text: string): number {
  const plain = text
    .replace(/`[^`\n]*`/g, " code ")
    .replace(/\[([^\]\n]{1,120})\]\(R[1-9]\d*\)/g, "$1")
    .replace(/\[[^\]\n]{1,90}\]/g, " ");
  const cjk = plain.match(CJK_CHAR_RE)?.length ?? 0;
  const words = plain.replace(CJK_CHAR_RE, " ").match(/[\p{L}\p{N}][\p{L}\p{N}.,%$'\u2019-]*/gu)?.length ?? 0;
  return words + cjk / 2;
}

/** Warns where the page would turn into a wall of text. Lengths never block a save. */
function checkReadingLengths(
  title: string | undefined,
  summary: string | undefined,
  content: PlaybookContent,
  issues: PlaybookValidationIssue[],
): void {
  const limit = (field: keyof typeof PLAYBOOK_TEXT_LIMITS, text: string | undefined, idx = 0) => {
    const max = PLAYBOOK_TEXT_LIMITS[field];
    const length = text ? Math.round(readingLength(text)) : 0;
    if (length <= max) return;
    const isTitle = field === "title" || field === "how_to.steps[].title";
    issues.push({
      severity: "warning",
      code: "TRIM_TEXT",
      path: field === "title" || field === "summary" ? field : `content.${field.replace("[]", `[${idx}]`)}`,
      message: isTitle
        ? `About ${length} words long (guardrail ${max}, or ${max * 2} CJK characters); tighten only if wordy, without abbreviating standard terms or dropping needed context.`
        : `About ${length} words long; trim to ${max} (${max * 2} Chinese characters) so the page stays scannable.`,
    });
  };
  const atMost = (field: keyof typeof PLAYBOOK_LIST_LIMITS, count: number) => {
    const max = PLAYBOOK_LIST_LIMITS[field];
    if (count <= max) return;
    issues.push({
      severity: "warning",
      code: "TRIM_LIST",
      path: `content.${field}`,
      message: `${count} entries; keep the ${max} that matter most.`,
    });
  };
  const { at_a_glance: glance, how_to: howTo, first_test: test, claim_verdict: claim } = content;
  limit("title", title);
  limit("summary", summary);
  limit("at_a_glance.best_for", glance?.best_for);
  limit("at_a_glance.skip_if", glance?.skip_if);
  limit("at_a_glance.cost_note", glance?.cost_note);
  limit("why_it_works", content.why_it_works.join(" "));
  atMost("proof", content.proof.length);
  content.proof.forEach((item, idx) => {
    limit("proof[].metric", item.metric, idx);
    limit("proof[].takeaway", item.takeaway, idx);
  });
  limit("how_to.prerequisites", howTo.prerequisites);
  atMost("how_to.steps", howTo.steps.length);
  howTo.steps.forEach((step, idx) => {
    limit("how_to.steps[].title", step.title, idx);
    limit("how_to.steps[].detail", step.detail, idx);
    limit("how_to.steps[].caution", step.caution, idx);
  });
  limit("first_test.experiment", test?.experiment);
  limit("first_test.pass_signal", test?.pass_signal);
  limit("first_test.kill_criteria", test?.kill_criteria);
  limit("claim_verdict.statement", claim?.statement);
  limit("claim_verdict.reasoning", claim?.reasoning);
  limit("claim_verdict.exceptions", claim?.exceptions);
}

interface StatementItem {
  path: string;
  text: string;
  checkAttribution: boolean;
  /** `plain` text is shown without citations, and `raw` text belongs to the user, links included. */
  form: "prose" | "plain" | "raw";
}

function collectStatements(
  title: string | undefined,
  summary: string | undefined,
  content: PlaybookContent,
): StatementItem[] {
  const out: StatementItem[] = [];
  const push = (path: string, text: string | undefined, checkAttribution: boolean, form: StatementItem["form"]) => {
    if (text && text.trim()) out.push({ path, text: text.trim(), checkAttribution, form });
  };
  const pushStr = (path: string, text: string | undefined, checkAttribution = true) =>
    push(path, text, checkAttribution, "prose");
  const pushPlain = (path: string, text: string | undefined) => push(path, text, false, "plain");
  const pushArr = (path: string, list: readonly string[], checkAttribution = true) => {
    list.forEach((item, idx) => pushStr(`${path}[${idx}]`, item, checkAttribution));
  };

  pushPlain("title", title);
  pushPlain("summary", summary);
  if (content.at_a_glance) {
    pushStr("content.at_a_glance.best_for", content.at_a_glance.best_for, false);
    pushStr("content.at_a_glance.skip_if", content.at_a_glance.skip_if, false);
    pushStr("content.at_a_glance.cost_note", content.at_a_glance.cost_note, false);
  }
  pushArr("content.why_it_works", content.why_it_works, true);
  content.flow?.forEach((node, idx) => {
    pushStr(`content.flow[${idx}].label`, node.label, false);
    pushStr(`content.flow[${idx}].sub`, node.sub, false);
  });
  content.proof.forEach((item, idx) => {
    pushPlain(`content.proof[${idx}].subject`, item.subject);
    pushStr(`content.proof[${idx}].metric`, item.metric, false);
    pushStr(`content.proof[${idx}].takeaway`, item.takeaway, false);
  });
  if (content.comparison_table) {
    pushStr("content.comparison_table.caption", content.comparison_table.caption, false);
    pushArr("content.comparison_table.columns", content.comparison_table.columns, false);
    content.comparison_table.rows.forEach((row, rIdx) => {
      row.cells.forEach((cell, cIdx) => {
        pushStr(`content.comparison_table.rows[${rIdx}].cells[${cIdx}]`, cell, false);
      });
    });
  }
  if (content.first_test) {
    pushStr("content.first_test.experiment", content.first_test.experiment, true);
    pushStr("content.first_test.pass_signal", content.first_test.pass_signal, true);
    pushStr("content.first_test.kill_criteria", content.first_test.kill_criteria, true);
  }
  pushStr("content.how_to.prerequisites", content.how_to.prerequisites, false);
  content.how_to.steps.forEach((step, idx) => {
    pushStr(`content.how_to.steps[${idx}].title`, step.title, false);
    pushStr(`content.how_to.steps[${idx}].detail`, step.detail, true);
    pushStr(`content.how_to.steps[${idx}].caution`, step.caution, true);
    step.examples?.forEach((example, eIdx) => {
      const base = `content.how_to.steps[${idx}].examples[${eIdx}]`;
      pushPlain(`${base}.label`, example.label);
      if (example.kind === "compare") {
        pushPlain(`${base}.bad`, example.bad);
        pushPlain(`${base}.good`, example.good);
      } else if (example.style !== "code") {
        pushPlain(`${base}.text`, example.text);
      }
    });
  });
  content.how_to.checks?.forEach((chk, idx) => {
    pushStr(`content.how_to.checks[${idx}].what`, chk.what, false);
    pushStr(`content.how_to.checks[${idx}].verify`, chk.verify, false);
  });
  content.my_runs?.forEach((run, idx) => {
    pushStr(`content.my_runs[${idx}].summary`, run.summary, false);
  });
  if (content.claim_verdict) {
    pushStr("content.claim_verdict.statement", content.claim_verdict.statement, false);
    pushStr("content.claim_verdict.reasoning", content.claim_verdict.reasoning, true);
    pushStr("content.claim_verdict.exceptions", content.claim_verdict.exceptions, false);
  }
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
  push("content.notes", content.notes, false, "raw");
  return out;
}

export interface ValidatePlaybookOptions {
  summary?: string;
  applies_to?: unknown;
  /** Optional title included in secret scanning. */
  title?: string;
  /** Optional personal custom tags included in secret scanning. */
  custom_tags?: unknown;
  /** Optional live tag catalog for alias resolution and parent folding. */
  tagCatalog?: readonly TagCatalogResolutionNode[];
  /** Admission tier scope: "public" (strict default, fail-closed) or "private". */
  scope?: PlaybookValidationScope;
  /** Reference ISO timestamp or YYYY-MM-DD date used for private-scope auto-filled defaults. */
  todayIso?: string;
}

/**
 * Validates and normalizes structured PlaybookContent v3 with deterministic tiered gates and self-healing errors.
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
  if (options.custom_tags !== undefined) scanSecretsInUnknown(options.custom_tags, "custom_tags", issues);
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

  // 2. Open-set catalog tags (1-3 ordered slugs; 0-3 on private drafts) & 4 structured conditions
  let tags: string[] = [];
  if (rawContent.tags !== undefined && rawContent.tags !== null) {
    if (!Array.isArray(rawContent.tags)) {
      issues.push({
        severity: "error",
        code: "INVALID_TYPE",
        path: "content.tags",
        message: "content.tags must be an array of 1 to 3 tag slugs (first is primary).",
      });
    } else {
      const validRawEntries: Array<{ raw: string; origIdx: number }> = [];
      rawContent.tags.forEach((entry, idx) => {
        if (typeof entry !== "string" || !entry.trim()) {
          issues.push({
            severity: "error",
            code: "INVALID_VALUE",
            path: `content.tags[${idx}]`,
            message: "Each tag must be a non-empty string.",
          });
          return;
        }
        if (options.tagCatalog) {
          // Defer alias/slug resolution to resolvePlaybookTagIds so localized aliases also work.
          validRawEntries.push({ raw: entry.trim(), origIdx: idx });
        } else {
          const slug = normalizePlaybookTagId(entry);
          if (!slug) {
            issues.push({
              severity: "error",
              code: "INVALID_VALUE",
              path: `content.tags[${idx}]`,
              message: `Tag "${entry.trim()}" must be a lowercase snake_case slug (2-48 chars, starting with a letter).`,
            });
            return;
          }
          if (slug !== entry.trim()) {
            normalizations.push({ field: `content.tags[${idx}]`, from: entry.trim(), to: slug });
          }
          if (!validRawEntries.some((item) => item.raw === slug)) {
            validRawEntries.push({ raw: slug, origIdx: idx });
          }
        }
      });

      if (options.tagCatalog) {
        // Resolve against live catalog (alias + merged + parent folding).
        const resolved = resolvePlaybookTagIds(
          validRawEntries.map((item) => item.raw),
          options.tagCatalog,
          100,
        );
        for (const norm of resolved.normalizations) {
          normalizations.push({ field: "content.tags", from: norm.from, to: norm.to });
        }
        // Check any raw strings that failed both catalog lookup and slug format.
        for (const { raw: rawStr, origIdx } of validRawEntries) {
          const single = resolvePlaybookTagIds([rawStr], options.tagCatalog, 1);
          if (single.tags.length === 0) {
            issues.push({
              severity: "error",
              code: "INVALID_VALUE",
              path: `content.tags[${origIdx}]`,
              message: `Tag "${rawStr}" must match a catalog tag/alias or be a lowercase snake_case slug (2-48 chars).`,
            });
          }
        }
        tags = resolved.tags;
      } else {
        tags = validRawEntries.map((item) => item.raw);
      }
    }
  }

  if (tags.length === 0) {
    if (requireClassification) {
      issues.push({
        severity: "error",
        code: "REQUIRED_FIELD",
        path: "content.tags",
        message: "At least 1 tag is required in content.tags (call search_playbooks mode=catalog to browse official tags).",
      });
    }
  } else if (tags.length > MAX_PLAYBOOK_CATALOG_TAGS) {
    issues.push({
      severity: "error",
      code: "TOO_MANY_ITEMS",
      path: "content.tags",
      message: `content.tags may contain at most ${MAX_PLAYBOOK_CATALOG_TAGS} tags (put the primary tag first).`,
    });
    tags = tags.slice(0, MAX_PLAYBOOK_CATALOG_TAGS);
  }

  const conditions = validatePlaybookConditions(rawContent.conditions, issues, normalizations);

  // 3. Decision header: at_a_glance
  let at_a_glance: PlaybookAtAGlance | undefined;
  if (rawContent.at_a_glance !== undefined && rawContent.at_a_glance !== null) {
    if (!isPlainObject(rawContent.at_a_glance)) {
      issues.push({
        severity: "error",
        code: "INVALID_TYPE",
        path: "content.at_a_glance",
        message: "at_a_glance must be an object with best_for, skip_if, and optional cost_note.",
      });
    } else {
      const best_for = cleanOptionalString(rawContent.at_a_glance.best_for, "content.at_a_glance.best_for", issues) ?? "";
      const skip_if = cleanOptionalString(rawContent.at_a_glance.skip_if, "content.at_a_glance.skip_if", issues) ?? "";
      const cost_note = cleanOptionalString(rawContent.at_a_glance.cost_note, "content.at_a_glance.cost_note", issues);
      if (!best_for || (!skip_if && entry_kind === "tactic")) {
        issues.push({
          severity: "error",
          code: "REQUIRED_FIELD",
          path: "content.at_a_glance",
          message: "at_a_glance requires best_for, and skip_if on tactics.",
        });
      }
      if (best_for || skip_if || cost_note) {
        at_a_glance = {
          best_for,
          ...(skip_if ? { skip_if } : {}),
          ...(cost_note ? { cost_note } : {}),
        };
      }
    }
  }

  // 4. Core editorial sections: why_it_works, optional flow, proof, optional comparison_table, optional first_test, how_to
  const why_it_works = cleanStringArray(rawContent.why_it_works, "content.why_it_works", issues);

  let flow: PlaybookFlowStep[] | undefined;
  if (rawContent.flow !== undefined && rawContent.flow !== null) {
    if (!Array.isArray(rawContent.flow)) {
      issues.push({
        severity: "error",
        code: "INVALID_TYPE",
        path: "content.flow",
        message: "content.flow must be an array of 2 to 6 { label, sub? } steps.",
      });
    } else if (rawContent.flow.length > 0) {
      if (rawContent.flow.length < 2) {
        issues.push({
          severity: "error",
          code: "TOO_FEW_ITEMS",
          path: "content.flow",
          message: "content.flow must have at least 2 steps (or omit flow when not needed).",
        });
      } else if (rawContent.flow.length > 6) {
        issues.push({
          severity: "error",
          code: "TOO_MANY_ITEMS",
          path: "content.flow",
          message: "content.flow may contain at most 6 steps (3-5 recommended).",
        });
      }
      const parsedFlow: PlaybookFlowStep[] = [];
      rawContent.flow.forEach((node, idx) => {
        const p = `content.flow[${idx}]`;
        if (!isPlainObject(node)) {
          issues.push({ severity: "error", code: "INVALID_TYPE", path: p, message: "Each flow step must be an object with label and optional sub." });
          return;
        }
        const label = cleanOptionalString(node.label, `${p}.label`, issues) ?? "";
        const sub = cleanOptionalString(node.sub, `${p}.sub`, issues);
        if (!label) {
          issues.push({ severity: "error", code: "REQUIRED_FIELD", path: `${p}.label`, message: "flow.label is required." });
          return;
        }
        if (Array.from(label).length > 80) {
          issues.push({ severity: "error", code: "TOO_LONG", path: `${p}.label`, message: "flow.label must be at most 80 characters." });
        }
        if (sub && Array.from(sub).length > 120) {
          issues.push({ severity: "error", code: "TOO_LONG", path: `${p}.sub`, message: "flow.sub must be at most 120 characters." });
        }
        parsedFlow.push({ label, ...(sub ? { sub } : {}) });
      });
      if (parsedFlow.length >= 2) flow = parsedFlow;
    }
  }

  const proof: PlaybookProofItem[] = [];
  if (rawContent.proof !== undefined && rawContent.proof !== null && !Array.isArray(rawContent.proof)) {
    issues.push({
      severity: "error",
      code: "INVALID_TYPE",
      path: "content.proof",
      message: "content.proof must be an array of proof objects.",
    });
  } else if (Array.isArray(rawContent.proof)) {
    rawContent.proof.forEach((item, idx) => {
      const p = `content.proof[${idx}]`;
      if (!isPlainObject(item)) {
        issues.push({ severity: "error", code: "INVALID_TYPE", path: p, message: "Each proof entry must be an object." });
        return;
      }
      const subject = cleanOptionalString(item.subject, `${p}.subject`, issues) ?? "";
      const outcome = typeof item.outcome === "string" ? item.outcome.trim() : "";
      const takeaway = cleanOptionalString(item.takeaway, `${p}.takeaway`, issues) ?? "";
      const metric = cleanOptionalString(item.metric, `${p}.metric`, issues);
      const rawHost = cleanOptionalString(item.host, `${p}.host`, issues);
      const host = rawHost ? rawHost.toLowerCase() : undefined;
      const verified_at = cleanOptionalString(item.verified_at, `${p}.verified_at`, issues);

      if (!subject) {
        issues.push({ severity: "error", code: "REQUIRED_FIELD", path: `${p}.subject`, message: "proof.subject is required." });
      }
      if (!(PLAYBOOK_PROOF_OUTCOMES as readonly string[]).includes(outcome)) {
        issues.push({
          severity: "error",
          code: "INVALID_ENUM",
          path: `${p}.outcome`,
          message: `proof.outcome must be one of: ${PLAYBOOK_PROOF_OUTCOMES.join(", ")}.`,
        });
      }
      if (!takeaway) {
        issues.push({ severity: "error", code: "REQUIRED_FIELD", path: `${p}.takeaway`, message: "proof.takeaway is required." });
      }
      if (verified_at && !DAY_DATE_RE.test(verified_at)) {
        issues.push({
          severity: "error",
          code: "INVALID_DATE",
          path: `${p}.verified_at`,
          message: "proof.verified_at must be YYYY-MM-DD.",
        });
      }

      let data_sources: PlaybookProofItem["data_sources"];
      if (item.data_sources !== undefined && item.data_sources !== null) {
        const rawSourcesList = cleanStringArray(item.data_sources, `${p}.data_sources`, issues);
        const validSources: NonNullable<PlaybookProofItem["data_sources"]> = [];
        rawSourcesList.forEach((ds, dsIdx) => {
          if ((PLAYBOOK_VERIFICATION_SOURCES as readonly string[]).includes(ds)) {
            validSources.push(ds as NonNullable<PlaybookProofItem["data_sources"]>[number]);
          } else {
            issues.push({
              severity: "error",
              code: "INVALID_ENUM",
              path: `${p}.data_sources[${dsIdx}]`,
              message: `Unknown data_source "${ds}". Allowed values: ${PLAYBOOK_VERIFICATION_SOURCES.join(", ")}.`,
            });
          }
        });
        if (validSources.length > 0) data_sources = validSources;
      }

      proof.push({
        subject,
        outcome: (PLAYBOOK_PROOF_OUTCOMES as readonly string[]).includes(outcome)
          ? (outcome as PlaybookProofItem["outcome"])
          : "mixed",
        ...(metric ? { metric } : {}),
        takeaway,
        ...(host ? { host } : {}),
        ...(verified_at ? { verified_at } : {}),
        ...(data_sources ? { data_sources } : {}),
      });
    });
  }

  let comparison_table: PlaybookComparisonTable | undefined;
  if (rawContent.comparison_table !== undefined && rawContent.comparison_table !== null) {
    if (!isPlainObject(rawContent.comparison_table)) {
      issues.push({
        severity: "error",
        code: "INVALID_TYPE",
        path: "content.comparison_table",
        message: "content.comparison_table must be an object with columns (2-4) and rows (2-6).",
      });
    } else {
      const caption = cleanOptionalString(rawContent.comparison_table.caption, "content.comparison_table.caption", issues);
      const columns: string[] = [];
      let columnsValid = true;
      if (!Array.isArray(rawContent.comparison_table.columns)) {
        columnsValid = false;
        issues.push({
          severity: "error",
          code: "INVALID_TYPE",
          path: "content.comparison_table.columns",
          message: "comparison_table.columns must be an array of 2 to 4 non-empty headings.",
        });
      } else {
        rawContent.comparison_table.columns.forEach((col, cIdx) => {
          if (typeof col !== "string") {
            columnsValid = false;
            issues.push({
              severity: "error",
              code: "INVALID_TYPE",
              path: `content.comparison_table.columns[${cIdx}]`,
              message: "Column heading must be a non-empty string.",
            });
            return;
          }
          const trimmed = col.trim();
          if (!trimmed) {
            columnsValid = false;
            issues.push({
              severity: "error",
              code: "REQUIRED_FIELD",
              path: `content.comparison_table.columns[${cIdx}]`,
              message: "Column heading must not be empty.",
            });
            return;
          }
          columns.push(trimmed);
        });
        if (rawContent.comparison_table.columns.length < 2 || rawContent.comparison_table.columns.length > 4) {
          issues.push({
            severity: "error",
            code: rawContent.comparison_table.columns.length < 2 ? "TOO_FEW_ITEMS" : "TOO_MANY_ITEMS",
            path: "content.comparison_table.columns",
            message: "comparison_table.columns must have 2 to 4 column headings.",
          });
        }
      }
      const expectedColCount = Array.isArray(rawContent.comparison_table.columns)
        ? rawContent.comparison_table.columns.length
        : 0;
      const rows: PlaybookComparisonTableRow[] = [];
      if (!Array.isArray(rawContent.comparison_table.rows)) {
        issues.push({
          severity: "error",
          code: "INVALID_TYPE",
          path: "content.comparison_table.rows",
          message: "comparison_table.rows must be an array of 2 to 6 row objects.",
        });
      } else {
        if (rawContent.comparison_table.rows.length < 2 || rawContent.comparison_table.rows.length > 6) {
          issues.push({
            severity: "error",
            code: rawContent.comparison_table.rows.length < 2 ? "TOO_FEW_ITEMS" : "TOO_MANY_ITEMS",
            path: "content.comparison_table.rows",
            message: "comparison_table.rows must have 2 to 6 rows.",
          });
        }
        rawContent.comparison_table.rows.forEach((rawRow, rIdx) => {
          const rp = `content.comparison_table.rows[${rIdx}]`;
          if (!isPlainObject(rawRow)) {
            issues.push({ severity: "error", code: "INVALID_TYPE", path: rp, message: "Each comparison_table row must be an object with cells." });
            return;
          }
          const cells: string[] = [];
          if (!Array.isArray(rawRow.cells)) {
            issues.push({
              severity: "error",
              code: "INVALID_TYPE",
              path: `${rp}.cells`,
              message: "Row cells must be an array of non-empty strings.",
            });
          } else {
            if (expectedColCount >= 2 && rawRow.cells.length !== expectedColCount) {
              issues.push({
                severity: "error",
                code: "COLUMN_MISMATCH",
                path: `${rp}.cells`,
                message: `Row has ${rawRow.cells.length} cell(s), expected ${expectedColCount} to match comparison_table.columns.`,
              });
            }
            rawRow.cells.forEach((cell, cellIdx) => {
              if (typeof cell !== "string") {
                issues.push({
                  severity: "error",
                  code: "INVALID_TYPE",
                  path: `${rp}.cells[${cellIdx}]`,
                  message: "Cell value must be a non-empty string.",
                });
                return;
              }
              const trimmed = cell.trim();
              if (!trimmed) {
                issues.push({
                  severity: "error",
                  code: "REQUIRED_FIELD",
                  path: `${rp}.cells[${cellIdx}]`,
                  message: "Cell value must not be empty.",
                });
                return;
              }
              cells.push(trimmed);
            });
          }
          rows.push({ cells });
        });
      }
      if (columnsValid && columns.length >= 2 && rows.length >= 2) {
        comparison_table = {
          ...(caption ? { caption } : {}),
          columns,
          rows,
        };
      }
    }
  }

  let first_test: PlaybookFirstTest | undefined;
  if (rawContent.first_test !== undefined && rawContent.first_test !== null) {
    if (!isPlainObject(rawContent.first_test)) {
      issues.push({
        severity: "error",
        code: "INVALID_TYPE",
        path: "content.first_test",
        message: "content.first_test must be an object with experiment, optional pass_signal, and kill_criteria strings.",
      });
    } else {
      const experiment = cleanOptionalString(rawContent.first_test.experiment, "content.first_test.experiment", issues) ?? "";
      const pass_signal = cleanOptionalString(rawContent.first_test.pass_signal, "content.first_test.pass_signal", issues);
      const kill_criteria = cleanOptionalString(rawContent.first_test.kill_criteria, "content.first_test.kill_criteria", issues) ?? "";
      if (experiment || pass_signal || kill_criteria) {
        first_test = {
          experiment,
          ...(pass_signal ? { pass_signal } : {}),
          kill_criteria,
        };
      }
    }
  }

  const rawHowTo = isPlainObject(rawContent.how_to) ? rawContent.how_to : {};
  if (rawContent.how_to !== undefined && rawContent.how_to !== null && !isPlainObject(rawContent.how_to)) {
    issues.push({
      severity: "error",
      code: "INVALID_TYPE",
      path: "content.how_to",
      message: "content.how_to must be an object.",
    });
  }
  const prerequisites = cleanOptionalString(rawHowTo.prerequisites, "content.how_to.prerequisites", issues);

  const steps: PlaybookStep[] = [];
  if (rawHowTo.steps !== undefined && rawHowTo.steps !== null && !Array.isArray(rawHowTo.steps)) {
    issues.push({
      severity: "error",
      code: "INVALID_TYPE",
      path: "content.how_to.steps",
      message: "content.how_to.steps must be an array of { title, detail? } objects.",
    });
  } else if (Array.isArray(rawHowTo.steps)) {
    rawHowTo.steps.forEach((step, idx) => {
      const p = `content.how_to.steps[${idx}]`;
      if (!isPlainObject(step)) {
        issues.push({ severity: "error", code: "INVALID_TYPE", path: p, message: "Each step must be an object with a title and an optional detail." });
        return;
      }
      const title = cleanOptionalString(step.title, `${p}.title`, issues) ?? "";
      const detail = cleanOptionalString(step.detail, `${p}.detail`, issues);
      if (!title) {
        issues.push({
          severity: "error",
          code: "REQUIRED_FIELD",
          path: p,
          message: "Each step requires a non-empty title.",
        });
        return;
      }
      const caution = cleanOptionalString(step.caution, `${p}.caution`, issues);
      const stepExamples = parseExamples(step.examples, `${p}.examples`, issues);
      steps.push({
        title,
        ...(detail ? { detail } : {}),
        ...(caution ? { caution } : {}),
        ...(stepExamples.length > 0 ? { examples: stepExamples } : {}),
      });
    });
  }

  const checks: PlaybookCheckItem[] = [];
  if (rawHowTo.checks !== undefined && rawHowTo.checks !== null && !Array.isArray(rawHowTo.checks)) {
    issues.push({
      severity: "error",
      code: "INVALID_TYPE",
      path: "content.how_to.checks",
      message: "content.how_to.checks must be an array of { what, verify } objects.",
    });
  } else if (Array.isArray(rawHowTo.checks)) {
    rawHowTo.checks.forEach((chk, idx) => {
      const p = `content.how_to.checks[${idx}]`;
      if (!isPlainObject(chk)) {
        issues.push({ severity: "error", code: "INVALID_TYPE", path: p, message: "Each check item must be an object." });
        return;
      }
      const what = cleanOptionalString(chk.what, `${p}.what`, issues) ?? "";
      const verify = cleanOptionalString(chk.verify, `${p}.verify`, issues) ?? "";
      if (!what || !verify) {
        issues.push({
          severity: "error",
          code: "REQUIRED_FIELD",
          path: p,
          message: "Each check item requires non-empty what and verify strings.",
        });
        return;
      }
      checks.push({ what, verify });
    });
  }

  // 5. Sources validation (tiered by scope and status)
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

      const originRaw = typeof rawSrc.origin === "string" ? rawSrc.origin.trim() : "";
      const isPrivateFirstPartyOrSynthesis =
        isPrivateScope && (originRaw === "first_party_internal" || originRaw === "synthesis");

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
          publisher = originRaw === "first_party_internal" ? "First-party notes" : "Personal synthesis";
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
          locator = originRaw === "first_party_internal" ? "First-party note" : "Personal synthesis note";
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

      if (!(PLAYBOOK_DATA_ORIGINS as readonly string[]).includes(originRaw)) {
        issues.push({
          severity: "error",
          code: "INVALID_ENUM",
          path: `${p}.origin`,
          message: `Source origin must be one of: ${PLAYBOOK_DATA_ORIGINS.join(", ")}.`,
        });
      }
      if (srcLevel === "L1" && originRaw !== "official_doc") {
        issues.push({
          severity: "error",
          code: "EVIDENCE_ORIGIN_MISMATCH",
          path: `${p}.origin`,
          message: 'L1 sources must have origin set to "official_doc".',
        });
      }
      if (srcLevel === "L3" && originRaw !== "first_party_internal" && originRaw !== "observed_external") {
        issues.push({
          severity: "error",
          code: "EVIDENCE_ORIGIN_MISMATCH",
          path: `${p}.origin`,
          message: 'L3 sources must have origin set to "first_party_internal" or "observed_external".',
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

      const rawExcerpt = cleanOptionalString(rawSrc.excerpt, `${p}.excerpt`, issues);
      const excerpt = rawExcerpt ? truncateSafe(rawExcerpt, 400) : undefined;
      // Public entries quote every outside page they cite, so a reviewer can check the claim against the original.
      if (
        !isPrivateScope &&
        url !== null &&
        !excerpt &&
        originRaw !== "first_party_internal" &&
        originRaw !== "synthesis"
      ) {
        issues.push({
          severity: "error",
          code: "REQUIRED_FIELD",
          path: `${p}.excerpt`,
          message:
            "Public playbooks need a verbatim excerpt (up to 400 characters, in the original language) for every outside source with a url. Open the original page, not a summary of it, and copy the sentence this playbook relies on.",
        });
      }
      const note = cleanOptionalString(rawSrc.note, `${p}.note`, issues);

      sources.push({
        ref: ref || `R${idx + 1}`,
        title,
        author,
        publisher,
        url,
        ...(locator ? { locator } : {}),
        evidence_level: srcLevel,
        origin: (PLAYBOOK_DATA_ORIGINS as readonly string[]).includes(originRaw)
          ? (originRaw as PlaybookSource["origin"])
          : "author_claim",
        published_at,
        ...(date_note ? { date_note } : {}),
        verified_at,
        ...(excerpt ? { excerpt } : {}),
        ...(note ? { note } : {}),
      });
    });
  }

  // 6. Optional structured blocks: my_runs, claim_verdict, conflicts, superseded, related, history, notes
  const my_runs: PlaybookRunLog[] = [];
  if (rawContent.my_runs !== undefined && rawContent.my_runs !== null && !Array.isArray(rawContent.my_runs)) {
    issues.push({
      severity: "error",
      code: "INVALID_TYPE",
      path: "content.my_runs",
      message: "content.my_runs must be an array of run log objects.",
    });
  } else if (Array.isArray(rawContent.my_runs)) {
    rawContent.my_runs.forEach((run, idx) => {
      const p = `content.my_runs[${idx}]`;
      if (!isPlainObject(run)) {
        issues.push({ severity: "error", code: "INVALID_TYPE", path: p, message: "Each run log must be an object." });
        return;
      }
      const date = cleanOptionalString(run.date, `${p}.date`, issues) ?? "";
      const project = cleanOptionalString(run.project, `${p}.project`, issues);
      const outcome = typeof run.outcome === "string" ? run.outcome.trim() : "";
      const summaryText = cleanOptionalString(run.summary, `${p}.summary`, issues) ?? "";
      if (!DAY_DATE_RE.test(date)) {
        issues.push({ severity: "error", code: "INVALID_DATE", path: `${p}.date`, message: "my_runs.date must be YYYY-MM-DD." });
      }
      if (!(PLAYBOOK_RUN_OUTCOMES as readonly string[]).includes(outcome)) {
        issues.push({
          severity: "error",
          code: "INVALID_ENUM",
          path: `${p}.outcome`,
          message: `my_runs.outcome must be one of: ${PLAYBOOK_RUN_OUTCOMES.join(", ")}.`,
        });
      }
      if (!summaryText) {
        issues.push({ severity: "error", code: "REQUIRED_FIELD", path: `${p}.summary`, message: "my_runs.summary is required." });
      }
      my_runs.push({
        date,
        ...(project ? { project } : {}),
        outcome: (PLAYBOOK_RUN_OUTCOMES as readonly string[]).includes(outcome)
          ? (outcome as PlaybookRunLog["outcome"])
          : "mixed",
        summary: summaryText,
      });
    });
  }

  let claim_verdict: PlaybookClaimVerdictRecord | undefined;
  if (rawContent.claim_verdict !== undefined && rawContent.claim_verdict !== null) {
    if (!isPlainObject(rawContent.claim_verdict)) {
      issues.push({
        severity: "error",
        code: "INVALID_TYPE",
        path: "content.claim_verdict",
        message: "claim_verdict must be an object with statement, verdict, and reasoning.",
      });
    } else {
      const statement = cleanOptionalString(rawContent.claim_verdict.statement, "content.claim_verdict.statement", issues) ?? "";
      const verdict = typeof rawContent.claim_verdict.verdict === "string" ? rawContent.claim_verdict.verdict.trim() : "";
      const reasoning = cleanOptionalString(rawContent.claim_verdict.reasoning, "content.claim_verdict.reasoning", issues) ?? "";
      const exceptions = cleanOptionalString(rawContent.claim_verdict.exceptions, "content.claim_verdict.exceptions", issues);
      if (!statement) {
        issues.push({ severity: "error", code: "REQUIRED_FIELD", path: "content.claim_verdict.statement", message: "claim_verdict.statement is required." });
      }
      if (!(PLAYBOOK_CLAIM_VERDICTS as readonly string[]).includes(verdict)) {
        issues.push({
          severity: "error",
          code: "INVALID_ENUM",
          path: "content.claim_verdict.verdict",
          message: `claim_verdict.verdict must be one of: ${PLAYBOOK_CLAIM_VERDICTS.join(", ")}.`,
        });
      }
      if (!reasoning) {
        issues.push({ severity: "error", code: "REQUIRED_FIELD", path: "content.claim_verdict.reasoning", message: "claim_verdict.reasoning is required." });
      }
      claim_verdict = {
        statement,
        verdict: (PLAYBOOK_CLAIM_VERDICTS as readonly string[]).includes(verdict)
          ? (verdict as PlaybookClaimVerdictRecord["verdict"])
          : "insufficient_evidence",
        reasoning,
        ...(exceptions ? { exceptions } : {}),
      };
    }
  }

  const conflicts: PlaybookConflict[] = [];
  if (
    rawContent.conflicts !== undefined &&
    rawContent.conflicts !== null &&
    !Array.isArray(rawContent.conflicts)
  ) {
    issues.push({
      severity: "error",
      code: "INVALID_TYPE",
      path: "content.conflicts",
      message: "content.conflicts must be an array of conflict objects.",
    });
  } else if (Array.isArray(rawContent.conflicts)) {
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
  if (
    rawContent.superseded !== undefined &&
    rawContent.superseded !== null &&
    !isPlainObject(rawContent.superseded)
  ) {
    issues.push({
      severity: "error",
      code: "INVALID_TYPE",
      path: "content.superseded",
      message: "content.superseded must be an object.",
    });
  } else if (isPlainObject(rawContent.superseded)) {
    const at = typeof rawContent.superseded.at === "string" ? rawContent.superseded.at.trim() : "";
    const reason = typeof rawContent.superseded.reason === "string" ? rawContent.superseded.reason.trim() : "";
    const by =
      typeof rawContent.superseded.by === "string" && rawContent.superseded.by.trim()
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

  let upstream: PlaybookContent["upstream"];
  if (rawContent.upstream !== undefined && rawContent.upstream !== null) {
    if (!isPlainObject(rawContent.upstream)) {
      issues.push({
        severity: "error",
        code: "INVALID_TYPE",
        path: "content.upstream",
        message: "content.upstream must be an object with playbook_id and version, or null.",
      });
    } else if (!isPrivateScope) {
      issues.push({
        severity: "error",
        code: "INVALID_FIELD",
        path: "content.upstream",
        message: "Only a private copy keeps its official base; remove upstream before publishing.",
      });
    } else {
      const upstreamId =
        typeof rawContent.upstream.playbook_id === "string" ? rawContent.upstream.playbook_id.trim() : "";
      const upstreamVersion = rawContent.upstream.version;
      if (!upstreamId || upstreamId.length > 80) {
        issues.push({
          severity: "error",
          code: "REQUIRED_FIELD",
          path: "content.upstream.playbook_id",
          message: "upstream.playbook_id must name the official playbook (up to 80 characters).",
        });
      }
      if (typeof upstreamVersion !== "number" || !Number.isInteger(upstreamVersion) || upstreamVersion < 1) {
        issues.push({
          severity: "error",
          code: "INVALID_TYPE",
          path: "content.upstream.version",
          message: "upstream.version must be a positive integer.",
        });
      }
      if (upstreamId && upstreamId.length <= 80 && typeof upstreamVersion === "number" && Number.isInteger(upstreamVersion) && upstreamVersion >= 1) {
        upstream = { playbook_id: upstreamId, version: upstreamVersion };
      }
    }
  }

  let official_relations: PlaybookOfficialRelation[] = [];
  if (rawContent.official_relations !== undefined && rawContent.official_relations !== null) {
    if (!isPrivateScope) {
      issues.push({
        severity: "error",
        code: "INVALID_FIELD",
        path: "content.official_relations",
        message: "Only a private playbook records judgments about official playbooks; remove official_relations before publishing.",
      });
    } else {
      official_relations = parsePlaybookOfficialRelations(
        rawContent.official_relations,
        "content.official_relations",
        issues,
      );
      const baseId = upstream?.playbook_id;
      if (baseId && official_relations.some((item) => item.playbook_id === baseId)) {
        issues.push({
          severity: "error",
          code: "INVALID_FIELD",
          path: "content.official_relations",
          message: "A copy cannot replace, disprove or duplicate its own official base; drop that relation or clear upstream.",
        });
      }
    }
  }

  const related: PlaybookRelatedLink[] = [];
  if (
    rawContent.related !== undefined &&
    rawContent.related !== null &&
    !Array.isArray(rawContent.related)
  ) {
    issues.push({
      severity: "error",
      code: "INVALID_TYPE",
      path: "content.related",
      message: "content.related must be an array of related playbook links.",
    });
  } else if (Array.isArray(rawContent.related)) {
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
      if (!(PLAYBOOK_HISTORY_ACTIONS as readonly string[]).includes(action)) {
        issues.push({
          severity: "error",
          code: "INVALID_ENUM",
          path: `${p}.action`,
          message: `history.action must be one of: ${PLAYBOOK_HISTORY_ACTIONS.join(", ")}.`,
        });
      }
      if (!summary) {
        issues.push({ severity: "error", code: "REQUIRED_FIELD", path: `${p}.summary`, message: "history.summary is required." });
      }
      history.push({
        at,
        action: (PLAYBOOK_HISTORY_ACTIONS as readonly string[]).includes(action)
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

  const notes = cleanOptionalString(rawContent.notes, "content.notes", issues);

  const content: PlaybookContent = {
    entry_kind,
    knowledge_status,
    evidence_level,
    tags,
    ...(conditions ? { conditions } : {}),
    ...(at_a_glance ? { at_a_glance } : {}),
    why_it_works,
    ...(flow ? { flow } : {}),
    proof,
    ...(comparison_table ? { comparison_table } : {}),
    ...(first_test ? { first_test } : {}),
    how_to: {
      ...(prerequisites ? { prerequisites } : {}),
      steps,
      ...(checks.length > 0 ? { checks } : {}),
    },
    sources,
    ...(my_runs.length > 0 ? { my_runs } : {}),
    ...(claim_verdict ? { claim_verdict } : {}),
    conflicts,
    ...(superseded ? { superseded } : {}),
    ...(upstream ? { upstream } : {}),
    ...(official_relations.length > 0 ? { official_relations } : {}),
    related,
    history,
    ...(notes ? { notes } : {}),
  };

  // 7. Lifecycle status invariants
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

  // 8. Tier 1 body substance gate (private draft) & Active / contested completeness gates
  if (isPrivateDraft) {
    const hasSubstance =
      why_it_works.length > 0 ||
      steps.length > 0 ||
      Boolean(first_test?.experiment) ||
      Boolean(claim_verdict) ||
      Boolean(notes);
    if (!hasSubstance) {
      issues.push({
        severity: "error",
        code: "REQUIRED_FIELD",
        path: "content",
        message:
          "Private draft playbooks require at least one body note or entry (why_it_works, how_to.steps, first_test.experiment, claim_verdict, or notes).",
      });
    }
  }

  // A claim check changes what the reader believes; anything to carry out is a tactic of its own.
  const misplaced: Array<[path: string, present: boolean]> =
    entry_kind === "claim_check"
      ? [
          ["conditions", Boolean(conditions)],
          ["why_it_works", why_it_works.length > 0],
          ["flow", Boolean(flow)],
          ["first_test", Boolean(first_test)],
          ["how_to", steps.length > 0 || Boolean(prerequisites) || checks.length > 0],
          ["at_a_glance.skip_if", Boolean(at_a_glance?.skip_if)],
          ["at_a_glance.cost_note", Boolean(at_a_glance?.cost_note)],
        ]
      : [["claim_verdict", Boolean(claim_verdict)]];
  for (const [field, present] of misplaced) {
    if (!present) continue;
    issues.push({
      severity: "error",
      code: "INVALID_FIELD",
      path: `content.${field}`,
      message:
        entry_kind === "claim_check"
          ? `Claim checks have no ${field}: put what is true in claim_verdict.reasoning, where the belief still applies in claim_verdict.exceptions, and the evidence in proof. Save work to carry out as a separate tactic and link it in related.`
          : "Tactics have no claim_verdict: describe the tactic in why_it_works and how_to. For a belief to correct, create a claim_check instead; a saved entry keeps its type, so archive the old one.",
    });
  }

  checkReadingLengths(options.title, options.summary, content, issues);

  if (knowledge_status === "active" || knowledge_status === "contested") {
    if (entry_kind === "tactic") {
      if (!at_a_glance || !at_a_glance.best_for || !at_a_glance.skip_if) {
        issues.push({
          severity: "error",
          code: "INCOMPLETE_ACTIVE_PLAYBOOK",
          path: "content.at_a_glance",
          message: "Active tactics require at_a_glance with best_for and skip_if.",
        });
      }
      if (!conditions) {
        issues.push({
          severity: "warning",
          code: "MISSING_CONDITIONS",
          path: "content.conditions",
          message: "State budget, cadence, team_size, and time_to_results so readers can filter for this tactic and see what it takes.",
        });
      }
      if (why_it_works.length === 0) {
        issues.push({
          severity: "error",
          code: "INCOMPLETE_ACTIVE_PLAYBOOK",
          path: "content.why_it_works",
          message: "Active tactics require at least 1 paragraph in content.why_it_works.",
        });
      }
      if (steps.length === 0) {
        issues.push({
          severity: "error",
          code: "INCOMPLETE_ACTIVE_PLAYBOOK",
          path: "content.how_to.steps",
          message: "Active tactics require at least 1 concrete execution step in content.how_to.steps.",
        });
      }
      if (first_test && (!first_test.experiment || !first_test.kill_criteria)) {
        issues.push({
          severity: "error",
          code: "INCOMPLETE_ACTIVE_PLAYBOOK",
          path: "content.first_test",
          message: "When provided on an active tactic, first_test requires non-empty experiment and kill_criteria.",
        });
      }
    } else if (entry_kind === "claim_check") {
      if (!claim_verdict || !claim_verdict.statement || !claim_verdict.reasoning) {
        issues.push({
          severity: "error",
          code: "INCOMPLETE_ACTIVE_PLAYBOOK",
          path: "content.claim_verdict",
          message: "Active claim checks require claim_verdict with statement, verdict, and reasoning.",
        });
      }
      if (proof.length === 0 && !comparison_table) {
        issues.push({
          severity: "error",
          code: "INCOMPLETE_ACTIVE_PLAYBOOK",
          path: "content.proof",
          message: "Active claim checks require at least 1 proof entry or a comparison_table as evidence.",
        });
      }
    }
  }

  // 9. Reference closure ([R#] zero-dangling + zero-orphan) & attribution statistics
  const declaredRefs = new Set(sources.map((s) => s.ref));
  const usedRefs = new Set<string>();
  const statements = collectStatements(options.title, options.summary, content);

  let totalStatements = 0;
  let citedStatements = 0;
  let inferenceOnlyStatements = 0;
  let unverifiedStatements = 0;

  for (const stmt of statements) {
    const refs = extractInlineRefs(stmt.text);
    for (const ref of refs) {
      if (declaredRefs.has(ref)) {
        usedRefs.add(ref);
      } else if (stmt.path !== "title") {
        // Brackets in a title may be the user's own wording, so they get the softer warning below.
        issues.push({
          severity: "error",
          code: "DANGLING_REFERENCE",
          path: stmt.path,
          message: `Inline citation [${ref}] does not match any source in content.sources.`,
        });
      }
    }
    if (stmt.form === "plain") {
      if (refs.length > 0 || hasInferenceTag(stmt.text) || hasUnverifiedTag(stmt.text)) {
        issues.push({
          severity: "warning",
          code: "MISPLACED_CITATION",
          path: stmt.path,
          message: `${stmt.path} is shown and copied as plain text. Move the citation tag to the sentence in the body that states the fact.`,
        });
      }
    } else if (stmt.form === "prose") {
      for (const token of findMalformedCitations(stmt.text)) {
        issues.push({
          severity: "warning",
          code: "MALFORMED_CITATION",
          path: stmt.path,
          message: `"${token.slice(0, 80)}" would show up as typed. Write [R1], [R1, R2], or [linked words](R1) with one ref from content.sources.`,
        });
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

/**
 * Source URLs that say what a playbook was distilled from, for duplicate checks: articles, test
 * write-ups and published studies, plus any source graded at the playbook's own evidence level (the
 * one its core conclusion rests on). Official docs cited for a caution and live pages shown as
 * examples are shared by many different playbooks, so on their own they never mark a duplicate.
 */
export function playbookDedupeSourceUrls(content: unknown): string[] {
  if (!content || typeof content !== "object") return [];
  const body = content as { evidence_level?: unknown; sources?: unknown };
  const playbookLevel = typeof body.evidence_level === "string" ? body.evidence_level : null;
  const sources = Array.isArray(body.sources) ? body.sources : [];
  const urls: string[] = [];
  const seen = new Set<string>();
  for (const raw of sources) {
    if (!raw || typeof raw !== "object") continue;
    const src = raw as { url?: unknown; origin?: unknown; evidence_level?: unknown };
    if (typeof src.url !== "string" || !src.url.trim()) continue;
    const origin = typeof src.origin === "string" ? src.origin : "";
    const level = typeof src.evidence_level === "string" ? src.evidence_level : "";
    const distilledFrom =
      origin === "author_claim" ||
      origin === "controlled_test" ||
      (origin === "observed_external" && level === "L2") ||
      (playbookLevel !== null && level === playbookLevel);
    if (!distilledFrom) continue;
    const norm = normalizePlaybookSourceUrl(src.url) ?? src.url.trim();
    if (!seen.has(norm)) {
      seen.add(norm);
      urls.push(norm);
    }
  }
  return urls;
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
    tags: [],
    why_it_works: [],
    proof: [],
    how_to: { steps: [] },
    sources: [],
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

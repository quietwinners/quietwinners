// Local YAML/Markdown private playbook store (structured PlaybookContent, validation, dedup, evolution, 5-revision rollback, audit, zero network).
import { createHash, randomBytes } from "node:crypto";
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { basename, extname, isAbsolute, join, relative, resolve } from "node:path";

import {
  applyPlaybookEvolutionPatch,
  auditPlaybooks,
  derivePrivatePlaybookSummary,
  detectDuplicatePlaybook,
  extractPlaybookContentMeta,
  isSafeLocalPrivatePlaybookId,
  LOCAL_PRIVATE_PLAYBOOK_PREFIX,
  matchesPrivatePlaybookMetadata,
  MAX_PRIVATE_PLAYBOOK_BODY_BYTES,
  MAX_PRIVATE_PLAYBOOK_REVISIONS,
  normalizeAarrrGoal,
  normalizePlaybookCategory,
  normalizePrivatePlaybookTags,
  parsePlaybookYamlWithError,
  renderPlaybookMarkdown,
  resolvePlaybookBudgetTier,
  resolvePlaybookChannel,
  resolvePlaybookSiteType,
  resolvePlaybookStage,
  serializePlaybookYaml,
  slugifyPrivatePlaybookTitle,
  utf8ByteLength,
  validatePlaybookContent,
  type AarrrGoal,
  type BudgetTier,
  type CreatePrivatePlaybookInput,
  type EvolvePrivatePlaybookInput,
  type LocalPlaybookDetail,
  type LocalPlaybookStorePort,
  type LocalPlaybookSummary,
  type PlaybookAppliesTo,
  type PlaybookAuditIssue,
  type PlaybookAuditReport,
  type PlaybookCategory,
  type PlaybookContent,
  type PlaybookQualityReport,
  type PlaybookValidationIssue,
  type PrivatePlaybookSource,
  type PrivatePlaybookStorePort,
  type ProjectStage,
  type SavePrivatePlaybookResult,
  type StoredPrivatePlaybookDetail,
  type StoredPrivatePlaybookRevision,
  type StoredPrivatePlaybookSummary,
  type TermNormalization,
  type UpdatePrivatePlaybookInput,
} from "@quietwinners/core";

const ALLOWED_EXTENSIONS = new Set([".yaml", ".yml", ".md"]);
const VALID_STAGES = new Set<ProjectStage>(["exploring", "pre_launch", "launched", "scaling"]);
const VALID_BUDGETS = new Set<BudgetTier>(["bootstrapped", "low", "medium", "high"]);
const VALID_SOURCES = new Set<PrivatePlaybookSource>([
  "user_ui",
  "ai_via_mcp",
  "import",
  "local_file",
]);
const MAX_FILE_BYTES = 256 * 1024;
const MAX_REVISION_FILE_BYTES = 2 * 1024 * 1024;
const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/;
const EXT_PRIORITY = [".yaml", ".yml", ".md"] as const;
const REVISIONS_DIR_NAME = ".revisions";
const ISO_DATETIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;

const KNOWN_TOP_LEVEL_KEYS = new Set([
  "private_playbook_id",
  "title",
  "summary",
  "tags",
  "base_version",
  "archived",
  "import_key",
  "updated_at",
  "applies_to",
  "content",
]);

const KNOWN_CONTENT_KEYS = new Set([
  "entry_kind",
  "knowledge_status",
  "evidence_level",
  "primary_goal",
  "secondary_goals",
  "categories",
  "mechanism",
  "execution",
  "reality_check",
  "first_test",
  "sources",
  "site_verifications",
  "claims_checked",
  "detection",
  "conflicts",
  "superseded",
  "related",
  "history",
  "notes",
]);

const VALID_ENTRY_KINDS = new Set(["tactic", "case_study", "claim_check"]);
const VALID_KNOWLEDGE_STATUSES = new Set(["draft", "active", "contested", "superseded"]);
const VALID_EVIDENCE_LEVELS = new Set(["L1", "L2", "L3", "L4", "L5"]);

function isSafeLocalId(id: string): boolean {
  return SAFE_ID.test(id) && !id.includes("..");
}

function isInsideRoot(rootReal: string, candidateReal: string): boolean {
  const rel = relative(rootReal, candidateReal);
  return rel !== "" && !rel.startsWith("..") && !isAbsolute(rel);
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function strVal(obj: Record<string, unknown>, key: string): string | null {
  const v = obj[key];
  if (typeof v === "string" && v.trim()) return v.trim();
  return null;
}

function strList(obj: Record<string, unknown>, key: string): string[] {
  const v = obj[key];
  if (Array.isArray(v)) {
    return v
      .map((item) => (typeof item === "string" ? item.trim() : String(item ?? "").trim()))
      .filter(Boolean);
  }
  if (typeof v === "string" && v.trim()) return [v.trim()];
  return [];
}

function boolVal(obj: Record<string, unknown>, key: string, fallback = false): boolean {
  const v = obj[key];
  if (typeof v === "boolean") return v;
  if (typeof v === "string") {
    const lower = v.trim().toLowerCase();
    if (lower === "true") return true;
    if (lower === "false") return false;
  }
  return fallback;
}

function posIntVal(obj: Record<string, unknown>, key: string, fallback: number): number {
  const v = obj[key];
  if (typeof v === "number" && Number.isInteger(v) && v >= 1) return v;
  if (typeof v === "string" && /^[1-9]\d*$/.test(v.trim())) {
    const parsed = Number.parseInt(v.trim(), 10);
    if (Number.isSafeInteger(parsed) && parsed >= 1) return parsed;
  }
  return fallback;
}

function pathOccupied(filePath: string): boolean {
  try {
    lstatSync(filePath);
    return true;
  } catch {
    return false;
  }
}

function trimTrailingBlankLines(lines: readonly string[]): string[] {
  let end = lines.length;
  while (end > 0 && lines[end - 1]!.trim() === "") {
    end -= 1;
  }
  return lines.slice(0, end);
}

function hasIndentedOrSequenceAhead(lines: readonly string[], startIdx: number): boolean {
  for (let i = startIdx; i < lines.length; i += 1) {
    const line = lines[i]!;
    const trimmed = line.trim();
    if (trimmed === "" || trimmed.startsWith("#")) continue;
    return /^[ \t]+/.test(line) || /^-(?:\s+.*)?$/.test(line);
  }
  return false;
}

function hasIndentedContinuationAhead(lines: readonly string[], startIdx: number): boolean {
  for (let i = startIdx; i < lines.length; i += 1) {
    const line = lines[i]!;
    if (line.trim() === "") continue;
    if (line.trim().startsWith("#")) return false;
    return /^[ \t]+\S/.test(line);
  }
  return false;
}

function extractExtraTopLevelLines(rawYaml: string): string[] {
  const normalized = rawYaml.replace(/\r\n/g, "\n");
  if (normalized.trimStart().startsWith("{")) return [];

  const allLines = normalized.split("\n");
  let start = 0;
  while (start < allLines.length && allLines[start]!.trim() === "") start += 1;
  if (start < allLines.length && /^---(?:\s+(?:#.*)?|\s*)$/.test(allLines[start]!)) {
    start += 1;
  }
  let end = allLines.length;
  for (let idx = start; idx < allLines.length; idx += 1) {
    if (/^\.\.\.(?:\s+(?:#.*)?|\s*)$/.test(allLines[idx]!)) {
      end = idx;
      break;
    }
  }
  const lines = allLines.slice(start, end);
  const extraLines: string[] = [];

  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    const trimmed = line.trim();
    if (trimmed === "") {
      i += 1;
      continue;
    }
    if (line.startsWith("#")) {
      extraLines.push(line);
      i += 1;
      continue;
    }
    if (/^[ \t]+/.test(line)) {
      i += 1;
      continue;
    }

    const kv = /^([A-Za-z0-9_.-]+):(?:\s+(.*)|\s*)$/.exec(line);
    if (!kv) {
      i += 1;
      continue;
    }

    const key = kv[1]!.toLowerCase();
    const rest = (kv[2] ?? "").trim();
    const startIdx = i;
    i += 1;

    if (/^[|>](?:[1-9][+-]?|[+-][1-9]?)?(?:\s+#.*)?$/.test(rest)) {
      while (i < lines.length) {
        const cur = lines[i]!;
        if (cur.trim() === "" || /^[ \t]+/.test(cur)) {
          i += 1;
          continue;
        }
        break;
      }
      if (!KNOWN_TOP_LEVEL_KEYS.has(key)) {
        extraLines.push(...trimTrailingBlankLines(lines.slice(startIdx, i)));
      }
      continue;
    }

    if (rest === "" || rest.startsWith("#")) {
      while (i < lines.length) {
        const nextLine = lines[i]!;
        const nextTrimmed = nextLine.trim();
        if (nextTrimmed === "" || nextTrimmed.startsWith("#")) {
          if (hasIndentedOrSequenceAhead(lines, i + 1)) {
            i += 1;
            continue;
          }
          break;
        }
        if (/^[ \t]+/.test(nextLine) || /^-(?:\s+.*)?$/.test(nextLine)) {
          i += 1;
          continue;
        }
        break;
      }
      if (!KNOWN_TOP_LEVEL_KEYS.has(key)) {
        extraLines.push(...trimTrailingBlankLines(lines.slice(startIdx, i)));
      }
      continue;
    }

    while (i < lines.length) {
      const nextLine = lines[i]!;
      if (nextLine.trim() === "") {
        if (hasIndentedContinuationAhead(lines, i + 1)) {
          i += 1;
          continue;
        }
        break;
      }
      if (/^[ \t]+\S/.test(nextLine)) {
        i += 1;
        continue;
      }
      break;
    }
    if (!KNOWN_TOP_LEVEL_KEYS.has(key)) {
      extraLines.push(...trimTrailingBlankLines(lines.slice(startIdx, i)));
    }
  }

  return trimTrailingBlankLines(extraLines);
}

function spliceExtraTopLevelLines(yamlText: string, extraLines: readonly string[]): string {
  const cleaned = trimTrailingBlankLines(extraLines);
  if (cleaned.length === 0) return yamlText;

  const leadingComments: string[] = [];
  let splitIdx = 0;
  while (splitIdx < cleaned.length && cleaned[splitIdx]!.trim().startsWith("#")) {
    leadingComments.push(cleaned[splitIdx]!);
    splitIdx += 1;
  }
  const restExtra = cleaned.slice(splitIdx);

  let outLines = yamlText.trimEnd().split("\n");
  if (restExtra.length > 0) {
    const contentIdx = outLines.findIndex((line) => line === "content:" || line.startsWith("content: "));
    if (contentIdx >= 0) {
      outLines = [...outLines.slice(0, contentIdx), ...restExtra, ...outLines.slice(contentIdx)];
    } else {
      outLines = [...outLines, ...restExtra];
    }
  }
  if (leadingComments.length > 0) {
    outLines = [...leadingComments, ...outLines];
  }
  return `${outLines.join("\n")}\n`;
}

function patchYamlStatusLines(
  yamlLines: readonly string[],
  updates: {
    baseVersion: number;
    archived: boolean;
    updatedAt: string;
  },
): string[] {
  const out: string[] = [];
  let sawVersion = false;
  let sawArchived = false;
  let sawUpdated = false;
  for (let i = 0; i < yamlLines.length; i += 1) {
    const line = yamlLines[i]!;
    const kv = /^([A-Za-z0-9_.-]+):/.exec(line);
    const key = kv?.[1]?.toLowerCase();
    if (key === "base_version" || key === "archived" || key === "updated_at") {
      if (key === "base_version" && !sawVersion) {
        out.push(`base_version: ${updates.baseVersion}`);
        sawVersion = true;
      } else if (key === "archived" && !sawArchived) {
        out.push(`archived: ${updates.archived ? "true" : "false"}`);
        sawArchived = true;
      } else if (key === "updated_at" && !sawUpdated) {
        out.push(`updated_at: ${JSON.stringify(updates.updatedAt)}`);
        sawUpdated = true;
      }
      while (i + 1 < yamlLines.length && /^[ \t]+\S/.test(yamlLines[i + 1]!)) {
        i += 1;
      }
      continue;
    }
    out.push(line);
  }

  const missing: string[] = [];
  if (!sawVersion) missing.push(`base_version: ${updates.baseVersion}`);
  if (!sawArchived) missing.push(`archived: ${updates.archived ? "true" : "false"}`);
  if (!sawUpdated) missing.push(`updated_at: ${JSON.stringify(updates.updatedAt)}`);

  if (missing.length > 0) {
    const contentIdx = out.findIndex((line) => line === "content:" || line.startsWith("content: "));
    const docEndIdx = out.findIndex((line) => /^\.\.\.(?:\s+(?:#.*)?|\s*)$/.test(line));
    const insertAt = contentIdx >= 0 ? contentIdx : docEndIdx >= 0 ? docEndIdx : out.length;
    out.splice(insertAt, 0, ...missing);
  }
  return out;
}

function patchRawStatusFields(
  rawText: string,
  ext: string,
  updates: {
    baseVersion: number;
    archived: boolean;
    updatedAt: string;
  },
): string {
  const normalized = rawText.replace(/\r\n/g, "\n");
  if (ext === ".md") {
    const fmMatch = /^([ \t]*\n)*---[ \t]*\n([\s\S]*?)\n---[ \t]*(?:\n|$)([\s\S]*)$/.exec(normalized);
    if (fmMatch) {
      const patched = patchYamlStatusLines(fmMatch[2]!.split("\n"), updates);
      const body = fmMatch[3]!;
      const suffix = body.endsWith("\n") ? body : `${body}\n`;
      return `---\n${patched.join("\n")}\n---\n${suffix}`;
    }
    const emptyFm = /^([ \t]*\n)*---[ \t]*\n---[ \t]*(?:\n|$)([\s\S]*)$/.exec(normalized);
    if (emptyFm) {
      const patched = patchYamlStatusLines([], updates);
      const body = emptyFm[2]!;
      const suffix = body.endsWith("\n") ? body : `${body}\n`;
      return `---\n${patched.join("\n")}\n---\n${suffix}`;
    }
    const patched = patchYamlStatusLines([], updates);
    const suffix = normalized.endsWith("\n") ? normalized : `${normalized}\n`;
    return `---\n${patched.join("\n")}\n---\n\n${suffix}`;
  }

  if (normalized.trimStart().startsWith("{")) {
    try {
      const parsed = JSON.parse(normalized) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        const obj = {
          ...(parsed as Record<string, unknown>),
          base_version: updates.baseVersion,
          archived: updates.archived,
          updated_at: updates.updatedAt,
        };
        return `${JSON.stringify(obj, null, 2)}\n`;
      }
    } catch {
      // Fall through to line-preserving YAML patching when JSON cannot be parsed cleanly.
    }
  }

  const lines = normalized.endsWith("\n") ? normalized.slice(0, -1).split("\n") : normalized.split("\n");
  const patched = patchYamlStatusLines(lines, updates);
  return `${patched.join("\n")}\n`;
}

function coerceAppliesTo(
  raw: Record<string, unknown>,
  strictNested: boolean,
): { appliesTo: PlaybookAppliesTo; coercionIssues: PlaybookValidationIssue[] } {
  const coercionIssues: PlaybookValidationIssue[] = [];
  if (strictNested && raw.applies_to !== undefined && raw.applies_to !== null && !asRecord(raw.applies_to)) {
    coercionIssues.push({
      severity: "error",
      code: "INVALID_TYPE",
      path: "applies_to",
      message: "applies_to must be an object.",
    });
    return { appliesTo: {}, coercionIssues };
  }
  const nested = asRecord(raw.applies_to);
  const src = nested ?? raw;
  const checkIssues = strictNested && Boolean(nested);
  const out: PlaybookAppliesTo = {};

  const collectVocab = <T extends string>(
    field: string,
    resolver: (s: string) => { ok: true; value: T } | { ok: false; raw: string; allowed: readonly string[] },
    allowedFilter?: (v: T) => boolean,
  ): T[] => {
    const rawVal = src[field];
    if (rawVal === undefined || rawVal === null) return [];
    if (checkIssues && !Array.isArray(rawVal)) {
      coercionIssues.push({
        severity: "error",
        code: "INVALID_TYPE",
        path: `applies_to.${field}`,
        message: `applies_to.${field} must be an array of strings.`,
      });
    }
    const items = strList(src, field);
    const result: T[] = [];
    items.forEach((s, idx) => {
      const r = resolver(s);
      if (r.ok && (!allowedFilter || allowedFilter(r.value))) {
        if (!result.includes(r.value)) result.push(r.value);
      } else if (checkIssues) {
        coercionIssues.push({
          severity: "error",
          code: "INVALID_VOCABULARY_TERM",
          path: `applies_to.${field}[${idx}]`,
          message: `Unknown term "${s}" in applies_to.${field}.`,
        });
      }
    });
    return result;
  };

  const siteTypes = collectVocab("site_types", resolvePlaybookSiteType);
  if (siteTypes.length) out.site_types = siteTypes;

  const stages = collectVocab("stages", resolvePlaybookStage, (v) => VALID_STAGES.has(v));
  if (stages.length) out.stages = stages;

  const budgetTiers = collectVocab("budget_tiers", resolvePlaybookBudgetTier, (v) => VALID_BUDGETS.has(v));
  if (budgetTiers.length) out.budget_tiers = budgetTiers;

  const markets = strList(src, "markets");
  if (markets.length) out.markets = markets;

  const languages = strList(src, "languages");
  if (languages.length) out.languages = languages;

  const channels = collectVocab("channels", resolvePlaybookChannel);
  if (channels.length) out.channels = channels;

  return { appliesTo: out, coercionIssues };
}

function coerceStructuredContent(
  rawContent: Record<string, unknown>,
  fallbackDateIso: string,
): { content: PlaybookContent; coercionIssues: PlaybookValidationIssue[] } {
  const coercionIssues: PlaybookValidationIssue[] = [];

  for (const key of Object.keys(rawContent)) {
    if (!KNOWN_CONTENT_KEYS.has(key)) {
      coercionIssues.push({
        severity: "error",
        code: "UNKNOWN_FIELD",
        path: `content.${key}`,
        message: `Unknown field "${key}" inside content would be dropped if overwritten; edit or remove it manually before evolving.`,
      });
    }
  }

  const rawEntryKind = rawContent.entry_kind;
  const entryKind: PlaybookContent["entry_kind"] =
    typeof rawEntryKind === "string" && VALID_ENTRY_KINDS.has(rawEntryKind)
      ? (rawEntryKind as PlaybookContent["entry_kind"])
      : "tactic";
  if (rawEntryKind !== undefined && (typeof rawEntryKind !== "string" || !VALID_ENTRY_KINDS.has(rawEntryKind))) {
    coercionIssues.push({
      severity: "error",
      code: "INVALID_ENUM",
      path: "content.entry_kind",
      message: `Invalid entry_kind "${String(rawEntryKind)}"; allowed values: tactic, case_study, claim_check.`,
    });
  }

  const rawStatus = rawContent.knowledge_status;
  const knowledgeStatus: PlaybookContent["knowledge_status"] =
    typeof rawStatus === "string" && VALID_KNOWLEDGE_STATUSES.has(rawStatus)
      ? (rawStatus as PlaybookContent["knowledge_status"])
      : "active";
  if (rawStatus !== undefined && (typeof rawStatus !== "string" || !VALID_KNOWLEDGE_STATUSES.has(rawStatus))) {
    coercionIssues.push({
      severity: "error",
      code: "INVALID_ENUM",
      path: "content.knowledge_status",
      message: `Invalid knowledge_status "${String(rawStatus)}"; allowed values: draft, active, contested, superseded.`,
    });
  }

  const rawEvidence = rawContent.evidence_level;
  const evidenceLevel: PlaybookContent["evidence_level"] =
    typeof rawEvidence === "string" && VALID_EVIDENCE_LEVELS.has(rawEvidence)
      ? (rawEvidence as PlaybookContent["evidence_level"])
      : "L4";
  if (rawEvidence !== undefined && (typeof rawEvidence !== "string" || !VALID_EVIDENCE_LEVELS.has(rawEvidence))) {
    coercionIssues.push({
      severity: "error",
      code: "INVALID_ENUM",
      path: "content.evidence_level",
      message: `Invalid evidence_level "${String(rawEvidence)}"; allowed values: L1, L2, L3, L4, L5.`,
    });
  }

  const rawPrimary = typeof rawContent.primary_goal === "string" ? rawContent.primary_goal : "";
  const resolvedPrimary = rawPrimary ? normalizeAarrrGoal(rawPrimary) : null;
  if (rawContent.primary_goal === undefined || rawContent.primary_goal === null) {
    coercionIssues.push({
      severity: "error",
      code: "REQUIRED_FIELD",
      path: "content.primary_goal",
      message: "content.primary_goal is required.",
    });
  } else if (!resolvedPrimary) {
    coercionIssues.push({
      severity: "error",
      code: "INVALID_VOCABULARY_TERM",
      path: "content.primary_goal",
      message: `Invalid primary_goal "${String(rawContent.primary_goal)}".`,
    });
  }
  const primaryGoal: AarrrGoal = resolvedPrimary ?? "acquisition";

  const secondaryGoals: AarrrGoal[] = [];
  if (rawContent.secondary_goals !== undefined && !Array.isArray(rawContent.secondary_goals)) {
    coercionIssues.push({
      severity: "error",
      code: "INVALID_TYPE",
      path: "content.secondary_goals",
      message: "content.secondary_goals must be an array of AARRR goals.",
    });
  } else if (Array.isArray(rawContent.secondary_goals)) {
    rawContent.secondary_goals.forEach((item, idx) => {
      if (typeof item !== "string") {
        coercionIssues.push({
          severity: "error",
          code: "INVALID_TYPE",
          path: `content.secondary_goals[${idx}]`,
          message: "Secondary goal must be a string.",
        });
        return;
      }
      const norm = normalizeAarrrGoal(item);
      if (!norm) {
        coercionIssues.push({
          severity: "error",
          code: "INVALID_VOCABULARY_TERM",
          path: `content.secondary_goals[${idx}]`,
          message: `Unknown secondary_goal "${item}".`,
        });
        return;
      }
      if (norm === primaryGoal) {
        coercionIssues.push({
          severity: "error",
          code: "INVALID_VALUE",
          path: `content.secondary_goals[${idx}]`,
          message: `secondary_goals must not repeat primary_goal "${primaryGoal}".`,
        });
        return;
      }
      if (!secondaryGoals.includes(norm)) {
        if (secondaryGoals.length >= 1) {
          coercionIssues.push({
            severity: "error",
            code: "INVALID_VALUE",
            path: `content.secondary_goals[${idx}]`,
            message: "At most 1 secondary_goal is allowed.",
          });
          return;
        }
        secondaryGoals.push(norm);
      }
    });
  }

  const categories: PlaybookCategory[] = [];
  if (rawContent.categories !== undefined && !Array.isArray(rawContent.categories)) {
    coercionIssues.push({
      severity: "error",
      code: "INVALID_TYPE",
      path: "content.categories",
      message: "content.categories must be an array of category identifiers.",
    });
  } else if (Array.isArray(rawContent.categories)) {
    rawContent.categories.forEach((item, idx) => {
      if (typeof item !== "string") {
        coercionIssues.push({
          severity: "error",
          code: "INVALID_TYPE",
          path: `content.categories[${idx}]`,
          message: "Category must be a string.",
        });
        return;
      }
      const norm = normalizePlaybookCategory(item);
      if (!norm) {
        coercionIssues.push({
          severity: "error",
          code: "INVALID_VOCABULARY_TERM",
          path: `content.categories[${idx}]`,
          message: `Unknown category "${item}".`,
        });
        return;
      }
      if (!categories.includes(norm)) {
        if (categories.length >= 2) {
          coercionIssues.push({
            severity: "error",
            code: "INVALID_VALUE",
            path: `content.categories[${idx}]`,
            message: "At most 2 categories are allowed.",
          });
          return;
        }
        categories.push(norm);
      }
    });
  }
  if (categories.length === 0) {
    coercionIssues.push({
      severity: "error",
      code: "REQUIRED_FIELD",
      path: "content.categories",
      message: "content.categories requires at least 1 valid tactical category.",
    });
    categories.push("content_social");
  }

  if (rawContent.execution !== undefined && rawContent.execution !== null && !asRecord(rawContent.execution)) {
    coercionIssues.push({
      severity: "error",
      code: "INVALID_TYPE",
      path: "content.execution",
      message: "content.execution must be an object.",
    });
  }
  const execObj = asRecord(rawContent.execution) ?? {};
  const steps: PlaybookContent["execution"]["steps"] = [];
  if (execObj.steps !== undefined && !Array.isArray(execObj.steps)) {
    coercionIssues.push({
      severity: "error",
      code: "INVALID_TYPE",
      path: "content.execution.steps",
      message: "content.execution.steps must be an array of { title, detail } objects.",
    });
  } else if (Array.isArray(execObj.steps)) {
    execObj.steps.forEach((s, idx) => {
      const obj = asRecord(s);
      if (!obj) {
        coercionIssues.push({
          severity: "error",
          code: "INVALID_TYPE",
          path: `content.execution.steps[${idx}]`,
          message: "Each step must be an object with title and detail strings.",
        });
        return;
      }
      const title = strVal(obj, "title");
      const detail = strVal(obj, "detail");
      if (!title || !detail) {
        coercionIssues.push({
          severity: "error",
          code: "REQUIRED_FIELD",
          path: `content.execution.steps[${idx}]`,
          message: "Each step requires both title and detail strings.",
        });
        return;
      }
      steps.push({ title, detail });
    });
  }

  const checks: PlaybookContent["execution"]["checks"] = [];
  if (execObj.checks !== undefined && !Array.isArray(execObj.checks)) {
    coercionIssues.push({
      severity: "error",
      code: "INVALID_TYPE",
      path: "content.execution.checks",
      message: "content.execution.checks must be an array of check objects.",
    });
  } else if (Array.isArray(execObj.checks)) {
    execObj.checks.forEach((c, idx) => {
      const obj = asRecord(c);
      if (!obj) {
        coercionIssues.push({
          severity: "error",
          code: "INVALID_TYPE",
          path: `content.execution.checks[${idx}]`,
          message: "Each check item must be an object.",
        });
        return;
      }
      const what = strVal(obj, "what");
      if (!what) {
        coercionIssues.push({
          severity: "error",
          code: "REQUIRED_FIELD",
          path: `content.execution.checks[${idx}].what`,
          message: "Check item requires a non-empty what string.",
        });
        return;
      }
      const onFail = strList(obj, "on_fail");
      checks.push({
        what,
        how_to_check: strList(obj, "how_to_check"),
        pass_criteria: strList(obj, "pass_criteria"),
        ...(onFail.length ? { on_fail: onFail } : {}),
      });
    });
  }

  if (
    rawContent.reality_check !== undefined &&
    rawContent.reality_check !== null &&
    !asRecord(rawContent.reality_check)
  ) {
    coercionIssues.push({
      severity: "error",
      code: "INVALID_TYPE",
      path: "content.reality_check",
      message: "content.reality_check must be an object.",
    });
  }
  if (
    rawContent.first_test !== undefined &&
    rawContent.first_test !== null &&
    !asRecord(rawContent.first_test)
  ) {
    coercionIssues.push({
      severity: "error",
      code: "INVALID_TYPE",
      path: "content.first_test",
      message: "content.first_test must be an object.",
    });
  }
  const rcObj = asRecord(rawContent.reality_check) ?? {};
  const ftObj = asRecord(rawContent.first_test) ?? {};

  const sources: PlaybookContent["sources"] = [];
  if (rawContent.sources !== undefined && !Array.isArray(rawContent.sources)) {
    coercionIssues.push({
      severity: "error",
      code: "INVALID_TYPE",
      path: "content.sources",
      message: "content.sources must be an array of source objects.",
    });
  } else if (Array.isArray(rawContent.sources)) {
    rawContent.sources.forEach((rawSrc, idx) => {
      const obj = asRecord(rawSrc);
      if (!obj) {
        coercionIssues.push({
          severity: "error",
          code: "INVALID_TYPE",
          path: `content.sources[${idx}]`,
          message: "Each source entry must be an object.",
        });
        return;
      }
      const sanitized: Record<string, unknown> = { ...obj };
      if (obj.url !== undefined && obj.url !== null && typeof obj.url !== "string") {
        coercionIssues.push({
          severity: "error",
          code: "INVALID_TYPE",
          path: `content.sources[${idx}].url`,
          message: "Source url must be an http(s) URL string or null.",
        });
        sanitized.url = null;
      }
      sources.push(sanitized as unknown as PlaybookContent["sources"][number]);
    });
  }

  const siteVerifications: PlaybookContent["site_verifications"] = [];
  if (rawContent.site_verifications !== undefined && !Array.isArray(rawContent.site_verifications)) {
    coercionIssues.push({
      severity: "error",
      code: "INVALID_TYPE",
      path: "content.site_verifications",
      message: "content.site_verifications must be an array.",
    });
  } else if (Array.isArray(rawContent.site_verifications)) {
    rawContent.site_verifications.forEach((rawSv, idx) => {
      const obj = asRecord(rawSv);
      if (!obj) {
        coercionIssues.push({
          severity: "error",
          code: "INVALID_TYPE",
          path: `content.site_verifications[${idx}]`,
          message: "Each site verification entry must be an object.",
        });
        return;
      }
      const sanitized: Record<string, unknown> = { ...obj };
      if (obj.data_sources !== undefined && !Array.isArray(obj.data_sources)) {
        coercionIssues.push({
          severity: "error",
          code: "INVALID_TYPE",
          path: `content.site_verifications[${idx}].data_sources`,
          message: "data_sources must be an array of verification source identifiers.",
        });
        sanitized.data_sources = strList(obj, "data_sources");
      }
      siteVerifications.push(sanitized as unknown as PlaybookContent["site_verifications"][number]);
    });
  }

  const collectObjectArray = <T>(rawField: unknown, fieldPath: string): T[] => {
    if (rawField === undefined || rawField === null) return [];
    if (!Array.isArray(rawField)) {
      coercionIssues.push({
        severity: "error",
        code: "INVALID_TYPE",
        path: fieldPath,
        message: `${fieldPath} must be an array of objects.`,
      });
      return [];
    }
    const items: T[] = [];
    rawField.forEach((entry, idx) => {
      if (!asRecord(entry)) {
        coercionIssues.push({
          severity: "error",
          code: "INVALID_TYPE",
          path: `${fieldPath}[${idx}]`,
          message: "Each entry must be an object.",
        });
        return;
      }
      items.push(entry as T);
    });
    return items;
  };

  const claimsChecked = collectObjectArray<PlaybookContent["claims_checked"][number]>(
    rawContent.claims_checked,
    "content.claims_checked",
  );
  const conflicts = collectObjectArray<PlaybookContent["conflicts"][number]>(
    rawContent.conflicts,
    "content.conflicts",
  );
  const related = collectObjectArray<PlaybookContent["related"][number]>(
    rawContent.related,
    "content.related",
  );
  const history = collectObjectArray<PlaybookContent["history"][number]>(
    rawContent.history,
    "content.history",
  );

  if (rawContent.detection !== undefined && rawContent.detection !== null && !asRecord(rawContent.detection)) {
    coercionIssues.push({
      severity: "error",
      code: "INVALID_TYPE",
      path: "content.detection",
      message: "content.detection must be an object.",
    });
  }
  if (rawContent.superseded !== undefined && rawContent.superseded !== null && !asRecord(rawContent.superseded)) {
    coercionIssues.push({
      severity: "error",
      code: "INVALID_TYPE",
      path: "content.superseded",
      message: "content.superseded must be an object.",
    });
  }
  if (rawContent.notes !== undefined && rawContent.notes !== null && typeof rawContent.notes !== "string") {
    coercionIssues.push({
      severity: "error",
      code: "INVALID_TYPE",
      path: "content.notes",
      message: "content.notes must be a string.",
    });
  }

  const detection = asRecord(rawContent.detection) as PlaybookContent["detection"] | null;
  const superseded = asRecord(rawContent.superseded) as PlaybookContent["superseded"] | null;
  const notes = typeof rawContent.notes === "string" && rawContent.notes.trim() ? rawContent.notes.trim() : undefined;

  return {
    content: {
      entry_kind: entryKind,
      knowledge_status: knowledgeStatus,
      evidence_level: evidenceLevel,
      primary_goal: primaryGoal,
      secondary_goals: secondaryGoals,
      categories,
      mechanism: strList(rawContent, "mechanism"),
      execution: {
        inputs: strList(execObj, "inputs"),
        steps,
        checks,
      },
      reality_check: {
        cost_and_effort: strList(rcObj, "cost_and_effort"),
        prerequisites_and_tailwinds: strList(rcObj, "prerequisites_and_tailwinds"),
        pitfalls_and_bias: strList(rcObj, "pitfalls_and_bias"),
      },
      first_test: {
        experiment: strList(ftObj, "experiment"),
        pass_signal: strList(ftObj, "pass_signal"),
        kill_criteria: strList(ftObj, "kill_criteria"),
      },
      sources,
      site_verifications: siteVerifications,
      claims_checked: claimsChecked,
      ...(detection ? { detection } : {}),
      conflicts,
      ...(superseded ? { superseded } : {}),
      related,
      history:
        history.length > 0
          ? history
          : [
              {
                at: fallbackDateIso.slice(0, 10),
                action: "NEW",
                summary: "Loaded from local playbook file.",
              },
            ],
      ...(notes ? { notes } : {}),
    },
    coercionIssues,
  };
}

function buildDraftContentFromLooseFile(
  meta: Record<string, unknown>,
  body: string,
  dateIso: string,
  fileName: string,
  title: string,
): PlaybookContent {
  const rawGoal = strVal(meta, "primary_goal") ?? strVal(meta, "goal") ?? "";
  const primaryGoal: AarrrGoal = normalizeAarrrGoal(rawGoal) ?? "acquisition";
  const rawCat =
    strList(meta, "categories")[0] ?? strVal(meta, "category") ?? strVal(meta, "growth_engine") ?? "";
  const category: PlaybookCategory = normalizePlaybookCategory(rawCat) ?? "content_social";

  const inputs = strList(meta, "prerequisites");
  const steps = strList(meta, "steps").map((detail, idx) => ({
    title: `Step ${idx + 1}`,
    detail,
  }));
  const pitfalls = strList(meta, "risks");

  const firstParagraph =
    body
      .replace(/\r\n/g, "\n")
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .find((p) => p && !p.startsWith("#") && !p.startsWith("---"))
      ?.replace(/\s+/g, " ")
      .slice(0, 400) ?? "";
  const dayIso = dateIso.slice(0, 10);

  return {
    entry_kind: "tactic",
    knowledge_status: "draft",
    evidence_level: "L4",
    primary_goal: primaryGoal,
    secondary_goals: [],
    categories: [category],
    mechanism: firstParagraph ? [`${firstParagraph} [R1]`] : ["Captured from local note [R1]."],
    execution: {
      inputs,
      steps,
      checks: [],
    },
    reality_check: {
      cost_and_effort: [],
      prerequisites_and_tailwinds: [],
      pitfalls_and_bias: pitfalls,
    },
    first_test: {
      experiment: [],
      pass_signal: [],
      kill_criteria: [],
    },
    sources: [
      {
        ref: "R1",
        title,
        author: "Local author",
        url: null,
        locator: `Local file: ${fileName}`,
        publisher: "Local playbooks directory",
        evidence_level: "L4",
        published_at: null,
        date_note: "Imported from local file without explicit publication date.",
        verified_at: dayIso,
        data_support: {
          type: "qualitative_only",
          origin: "author_claim",
          summary: "Imported directly from local playbook note.",
        },
        caveats: ["Unstructured local note imported as draft."],
        source_skepticism: ["Needs full distillation and external cross-check before marking active."],
        excerpt: firstParagraph || title,
      },
    ],
    site_verifications: [],
    claims_checked: [],
    conflicts: [],
    related: [],
    history: [
      {
        at: dayIso,
        action: "NEW",
        summary: "Imported local note as draft.",
      },
    ],
    ...(body.trim() ? { notes: body.trim() } : {}),
  };
}

interface ParsedLocalRecord {
  basenameId: string;
  fileName: string;
  ext: string;
  realPath: string;
  privatePlaybookId: string;
  title: string;
  tags: string[];
  summary: string;
  appliesTo: PlaybookAppliesTo;
  content: PlaybookContent;
  baseVersion: number;
  archived: boolean;
  importKey: string | null;
  updatedAt: string;
  bodyMarkdown: string;
  rawText: string;
  isLooseMarkdown: boolean;
  hasCustomMarkdownBody: boolean;
  extraFrontmatterLines: string[];
  parseError: string | null;
  coercionIssues: PlaybookValidationIssue[];
}

interface LocalStoredRevision extends StoredPrivatePlaybookRevision {
  raw_text?: string;
  is_loose_markdown?: boolean;
}

function deriveLocalPrivateId(meta: Record<string, unknown>, basenameId: string): string | null {
  const fromMeta = strVal(meta, "private_playbook_id");
  if (fromMeta && isSafeLocalPrivatePlaybookId(fromMeta)) {
    return fromMeta;
  }
  if (isSafeLocalPrivatePlaybookId(basenameId)) {
    return basenameId;
  }
  const prefixed = `${LOCAL_PRIVATE_PLAYBOOK_PREFIX}${basenameId}`;
  if (isSafeLocalPrivatePlaybookId(prefixed)) {
    return prefixed;
  }
  if (isSafeLocalId(basenameId)) {
    const hash = createHash("sha256").update(basenameId).digest("hex").slice(0, 8);
    const stem = basenameId.slice(0, 62).replace(/[._-]+$/, "") || basenameId.slice(0, 62);
    const compact = `${LOCAL_PRIVATE_PLAYBOOK_PREFIX}${stem}-${hash}`;
    if (isSafeLocalPrivatePlaybookId(compact)) {
      return compact;
    }
  }
  return null;
}

function parseLocalRecord(
  basenameId: string,
  fileName: string,
  ext: string,
  realPath: string,
  mtimeIso: string,
  rawText: string,
): ParsedLocalRecord | null {
  const normalized = rawText.replace(/\r\n/g, "\n").trim();
  let meta: Record<string, unknown> = {};
  let markdownBody = "";
  let extraFrontmatterLines: string[] = [];
  let parseError: string | null = null;

  if (ext === ".md") {
    const fm = /^---[ \t]*\n([\s\S]*?)\n---[ \t]*(?:\n|$)([\s\S]*)$/.exec(normalized);
    if (fm) {
      const fmRaw = fm[1]!;
      markdownBody = fm[2]!.trim();
      if (fmRaw.trim().length > 0) {
        const parsed = parsePlaybookYamlWithError(fmRaw);
        if (parsed.ok) {
          meta = parsed.value;
          extraFrontmatterLines = extractExtraTopLevelLines(fmRaw);
        } else {
          parseError = `Failed to parse YAML frontmatter: ${parsed.error}`;
        }
      }
    } else {
      const emptyFm = /^---[ \t]*\n---[ \t]*(?:\n|$)([\s\S]*)$/.exec(normalized);
      markdownBody = emptyFm ? emptyFm[1]!.trim() : normalized;
    }
  } else {
    if (normalized.length > 0) {
      const parsed = parsePlaybookYamlWithError(normalized);
      if (parsed.ok) {
        meta = parsed.value;
        extraFrontmatterLines = extractExtraTopLevelLines(normalized);
      } else {
        parseError = `Failed to parse YAML playbook: ${parsed.error}`;
      }
    } else {
      parseError = "YAML playbook file is empty.";
    }
  }

  const privatePlaybookId = deriveLocalPrivateId(meta, basenameId);
  if (!privatePlaybookId) return null;

  const rawUpdatedAt = strVal(meta, "updated_at");
  const parsedUpdatedMs =
    rawUpdatedAt && ISO_DATETIME_RE.test(rawUpdatedAt) ? Date.parse(rawUpdatedAt) : Number.NaN;
  const updatedAt = Number.isFinite(parsedUpdatedMs)
    ? new Date(parsedUpdatedMs).toISOString()
    : mtimeIso;

  const h1Match = /^#\s+(.+)$/m.exec(markdownBody);
  const title = strVal(meta, "title") ?? h1Match?.[1]?.trim() ?? basenameId;
  const tags = normalizePrivatePlaybookTags(strList(meta, "tags"));
  const baseVersion = posIntVal(meta, "base_version", 1);
  const archived = boolVal(meta, "archived", false);
  const importKey = strVal(meta, "import_key");

  const structuredRaw = parseError ? null : asRecord(meta.content);
  const appliesToResult = coerceAppliesTo(meta, Boolean(structuredRaw));
  const appliesTo = appliesToResult.appliesTo;

  let content: PlaybookContent;
  let coercionIssues: PlaybookValidationIssue[] = [...appliesToResult.coercionIssues];
  if (structuredRaw) {
    const coerced = coerceStructuredContent(structuredRaw, updatedAt);
    content = coerced.content;
    coercionIssues = [...coercionIssues, ...coerced.coercionIssues];
  } else {
    content = buildDraftContentFromLooseFile(meta, markdownBody || normalized, updatedAt, fileName, title);
  }

  const explicitSummary = strVal(meta, "summary");
  const fallbackBodyForSummary =
    markdownBody || content.mechanism[0] || content.notes || title;
  const summary = derivePrivatePlaybookSummary(title, fallbackBodyForSummary, explicitSummary);
  const renderedCanonical = renderPlaybookMarkdown(title, summary, content);
  const hasDiskMarkdownBody = ext === ".md" && markdownBody.length > 0;
  const bodyMarkdown = hasDiskMarkdownBody ? markdownBody : renderedCanonical;
  const hasCustomMarkdownBody = Boolean(
    ext === ".md" &&
      structuredRaw &&
      hasDiskMarkdownBody &&
      markdownBody.replace(/\r\n/g, "\n").trim() !== renderedCanonical.replace(/\r\n/g, "\n").trim(),
  );

  return {
    basenameId,
    fileName,
    ext,
    realPath,
    privatePlaybookId,
    title,
    tags,
    summary,
    appliesTo,
    content,
    baseVersion,
    archived,
    importKey,
    updatedAt,
    bodyMarkdown,
    rawText,
    isLooseMarkdown: ext === ".md" && !structuredRaw,
    hasCustomMarkdownBody,
    extraFrontmatterLines,
    parseError,
    coercionIssues,
  };
}

function serializeRecordForExt(
  ext: string,
  record: {
    privatePlaybookId: string;
    title: string;
    summary: string;
    tags: string[];
    baseVersion: number;
    archived: boolean;
    importKey: string | null;
    updatedAt: string;
    appliesTo: PlaybookAppliesTo;
    content: PlaybookContent;
    extraFrontmatterLines?: readonly string[];
  },
): string {
  const doc = {
    private_playbook_id: record.privatePlaybookId,
    title: record.title,
    summary: record.summary,
    tags: record.tags,
    base_version: record.baseVersion,
    archived: record.archived,
    ...(record.importKey ? { import_key: record.importKey } : {}),
    updated_at: record.updatedAt,
    ...(Object.keys(record.appliesTo).length > 0 ? { applies_to: record.appliesTo } : {}),
    content: record.content,
  };
  const extra = record.extraFrontmatterLines ?? [];
  if (ext === ".md") {
    const yamlWithExtras = spliceExtraTopLevelLines(serializePlaybookYaml(doc), extra).trimEnd();
    const body = renderPlaybookMarkdown(doc.title, doc.summary, doc.content);
    return `---\n${yamlWithExtras}\n---\n\n${body}`;
  }
  return spliceExtraTopLevelLines(serializePlaybookYaml(doc), extra);
}

function atomicWriteFile(targetPath: string, content: string): void {
  const dir = resolve(targetPath, "..");
  const tmpPath = join(dir, `.tmp-${randomBytes(8).toString("hex")}`);
  try {
    writeFileSync(tmpPath, content, { encoding: "utf8", mode: 0o600 });
    try {
      chmodSync(tmpPath, 0o600);
    } catch {
      // Ignore permission adjustments on platforms that do not enforce POSIX modes.
    }
    renameSync(tmpPath, targetPath);
  } catch (error) {
    try {
      if (existsSync(tmpPath)) unlinkSync(tmpPath);
    } catch {
      // Ignore cleanup errors.
    }
    throw error;
  }
}

function toLocalSummary(record: ParsedLocalRecord): LocalPlaybookSummary {
  const meta = extractPlaybookContentMeta(record.content);
  return {
    playbookId: record.basenameId,
    title: record.title,
    summary: record.summary,
    entryKind: meta.entry_kind,
    knowledgeStatus: meta.knowledge_status,
    evidenceLevel: meta.evidence_level,
    primaryGoal: meta.primary_goal,
    secondaryGoals: meta.secondary_goals,
    categories: meta.categories,
    appliesTo: record.appliesTo,
    sourceUrls: meta.source_urls,
    relatedIds: meta.related_ids,
    stepsCount: record.content.execution.steps.length,
    checksCount: record.content.execution.checks.length,
  };
}

function toLocalDetail(record: ParsedLocalRecord): LocalPlaybookDetail {
  return {
    ...toLocalSummary(record),
    content: record.content,
    bodyMarkdown: record.bodyMarkdown,
  };
}

function toPrivateSummary(record: ParsedLocalRecord): StoredPrivatePlaybookSummary {
  const meta = extractPlaybookContentMeta(record.content);
  return {
    privatePlaybookId: record.privatePlaybookId,
    storage: "local",
    title: record.title,
    tags: [...record.tags],
    summary: record.summary,
    entryKind: meta.entry_kind,
    knowledgeStatus: meta.knowledge_status,
    evidenceLevel: meta.evidence_level,
    primaryGoal: meta.primary_goal,
    secondaryGoals: meta.secondary_goals,
    categories: meta.categories,
    appliesTo: record.appliesTo,
    sourceUrls: meta.source_urls,
    relatedIds: meta.related_ids,
    firstTestKillCriteria: meta.first_test_kill_criteria,
    baseVersion: record.baseVersion,
    archived: record.archived,
    importKey: record.importKey,
    location: record.fileName,
    updatedAt: record.updatedAt,
  };
}

function toPrivateDetail(
  record: ParsedLocalRecord,
  revisions?: StoredPrivatePlaybookRevision[],
): StoredPrivatePlaybookDetail {
  return {
    ...toPrivateSummary(record),
    content: record.content,
    bodyMarkdown: record.bodyMarkdown,
    ...(revisions !== undefined ? { revisions } : {}),
  };
}

function toPublicRevision(rev: LocalStoredRevision): StoredPrivatePlaybookRevision {
  return {
    version: rev.version,
    title: rev.title,
    tags: [...rev.tags],
    summary: rev.summary,
    appliesTo: rev.appliesTo,
    content: rev.content,
    bodyMarkdown: rev.bodyMarkdown,
    source: rev.source,
    createdAt: rev.createdAt,
  };
}

function revisionMatchesRecord(
  rev: LocalStoredRevision,
  record: ParsedLocalRecord,
): boolean {
  return (
    rev.version === record.baseVersion &&
    rev.title === record.title &&
    rev.summary === record.summary &&
    rev.raw_text === record.rawText &&
    rev.tags.length === record.tags.length &&
    rev.tags.every((tag, idx) => tag === record.tags[idx])
  );
}

function isCanonicalBasenameId(record: ParsedLocalRecord): boolean {
  const expected = deriveLocalPrivateId({}, record.basenameId);
  return expected !== null && record.privatePlaybookId === expected;
}

function allocateUniqueFallbackPrivateId(
  basenameId: string,
  claimedIds: ReadonlySet<string>,
): string | null {
  const baseCandidate = isSafeLocalPrivatePlaybookId(basenameId)
    ? basenameId
    : `${LOCAL_PRIVATE_PLAYBOOK_PREFIX}${basenameId}`;
  if (isSafeLocalPrivatePlaybookId(baseCandidate) && !claimedIds.has(baseCandidate)) {
    return baseCandidate;
  }
  const stem = baseCandidate.startsWith(LOCAL_PRIVATE_PLAYBOOK_PREFIX)
    ? baseCandidate.slice(LOCAL_PRIVATE_PLAYBOOK_PREFIX.length)
    : basenameId;
  for (let suffix = 2; suffix <= 500; suffix += 1) {
    const candidate = `${LOCAL_PRIVATE_PLAYBOOK_PREFIX}${stem.slice(0, 60)}-${suffix}`;
    if (isSafeLocalPrivatePlaybookId(candidate) && !claimedIds.has(candidate)) {
      return candidate;
    }
  }
  return null;
}

function compareIsoDesc(a: string, b: string): number {
  const ta = Date.parse(a);
  const tb = Date.parse(b);
  if (Number.isFinite(ta) && Number.isFinite(tb) && ta !== tb) {
    return tb - ta;
  }
  if (b !== a) return b < a ? -1 : 1;
  return 0;
}

function isValidRevision(raw: unknown): raw is LocalStoredRevision {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return false;
  const obj = raw as Record<string, unknown>;
  return (
    typeof obj.version === "number" &&
    Number.isInteger(obj.version) &&
    obj.version >= 1 &&
    typeof obj.title === "string" &&
    Array.isArray(obj.tags) &&
    obj.tags.every((t) => typeof t === "string") &&
    typeof obj.summary === "string" &&
    Boolean(asRecord(obj.content)) &&
    typeof obj.bodyMarkdown === "string" &&
    typeof obj.source === "string" &&
    VALID_SOURCES.has(obj.source as PrivatePlaybookSource) &&
    typeof obj.createdAt === "string" &&
    (obj.raw_text === undefined || typeof obj.raw_text === "string")
  );
}

const EMPTY_QUALITY_REPORT: PlaybookQualityReport = {
  total_statements: 0,
  cited_statements: 0,
  inference_only_statements: 0,
  unverified_statements: 0,
  inference_only_ratio: 0,
  warnings: [],
};

export class LocalPlaybookStore implements LocalPlaybookStorePort, PrivatePlaybookStorePort {
  readonly playbooksDir: string;
  readonly storage = "local" as const;
  private readonly maxFiles: number;

  constructor(playbooksDir: string, options?: { maxFiles?: number }) {
    this.playbooksDir = resolve(playbooksDir);
    this.maxFiles = options?.maxFiles ?? Number.POSITIVE_INFINITY;
  }

  private resolveRootReal(): string | null {
    if (!existsSync(this.playbooksDir)) return null;
    try {
      const stat = statSync(this.playbooksDir);
      if (!stat.isDirectory()) return null;
      return realpathSync(this.playbooksDir);
    } catch {
      return null;
    }
  }

  private ensureRootReal(): string {
    mkdirSync(this.playbooksDir, { recursive: true, mode: 0o700 });
    const stat = statSync(this.playbooksDir);
    if (!stat.isDirectory()) {
      throw new Error(`Playbooks path is not a directory: ${this.playbooksDir}`);
    }
    return realpathSync(this.playbooksDir);
  }

  private resolveRevisionsDir(rootReal: string, create: boolean): string | null {
    const revDir = join(rootReal, REVISIONS_DIR_NAME);
    let lstat;
    try {
      lstat = lstatSync(revDir);
    } catch (err) {
      const code = (err as NodeJS.ErrnoException)?.code;
      if (code !== "ENOENT") return null;
      if (!create) return null;
      mkdirSync(revDir, { recursive: true, mode: 0o700 });
      lstat = lstatSync(revDir);
    }
    if (lstat.isSymbolicLink() || !lstat.isDirectory()) return null;
    const revReal = realpathSync(revDir);
    if (!isInsideRoot(rootReal, revReal)) return null;
    return revReal;
  }

  private prepareRevisionsWritePath(rootReal: string, privatePlaybookId: string): string {
    const revDir = this.resolveRevisionsDir(rootReal, true);
    if (!revDir) {
      throw new Error("Could not safely initialize local playbook revisions directory.");
    }
    const revPath = join(revDir, `${privatePlaybookId}.json`);
    let lstat;
    try {
      lstat = lstatSync(revPath);
    } catch (err) {
      const code = (err as NodeJS.ErrnoException)?.code;
      if (code === "ENOENT") return revPath;
      throw err;
    }
    if (lstat.isSymbolicLink() || !lstat.isFile()) {
      throw new Error("Refusing to write revisions over a symlink or non-file target.");
    }
    const real = realpathSync(revPath);
    if (!isInsideRoot(revDir, real)) {
      throw new Error("Refusing to write revisions outside the playbooks directory.");
    }
    return revPath;
  }

  private readRevisions(rootReal: string, privatePlaybookId: string): LocalStoredRevision[] {
    if (!isSafeLocalPrivatePlaybookId(privatePlaybookId)) return [];
    const revDir = this.resolveRevisionsDir(rootReal, false);
    if (!revDir) return [];
    const revPath = join(revDir, `${privatePlaybookId}.json`);
    try {
      const lstat = lstatSync(revPath);
      if (lstat.isSymbolicLink() || !lstat.isFile() || lstat.size > MAX_REVISION_FILE_BYTES) {
        return [];
      }
      const real = realpathSync(revPath);
      if (!isInsideRoot(revDir, real)) return [];
      const parsed = JSON.parse(readFileSync(real, "utf8")) as { revisions?: unknown };
      if (!Array.isArray(parsed.revisions)) return [];
      return parsed.revisions
        .filter(isValidRevision)
        .map((rev) => ({
          ...rev,
          appliesTo: rev.appliesTo ?? {},
        }))
        .sort((a, b) => a.version - b.version)
        .slice(-MAX_PRIVATE_PLAYBOOK_REVISIONS);
    } catch {
      return [];
    }
  }

  private writeRevisions(
    rootReal: string,
    privatePlaybookId: string,
    revisions: readonly LocalStoredRevision[],
  ): void {
    const revPath = this.prepareRevisionsWritePath(rootReal, privatePlaybookId);
    const trimmed = [...revisions]
      .sort((a, b) => a.version - b.version)
      .slice(-MAX_PRIVATE_PLAYBOOK_REVISIONS);
    atomicWriteFile(revPath, `${JSON.stringify({ revisions: trimmed }, null, 2)}\n`);
  }

  private loadAllRecords(): ParsedLocalRecord[] {
    const rootReal = this.resolveRootReal();
    if (!rootReal) return [];

    const entries = readdirSync(rootReal, { withFileTypes: true }).sort((a, b) => {
      const extA = extname(a.name).toLowerCase();
      const extB = extname(b.name).toLowerCase();
      const baseA = basename(a.name, extname(a.name));
      const baseB = basename(b.name, extname(b.name));
      if (baseA === baseB) {
        const prioA = EXT_PRIORITY.indexOf(extA as (typeof EXT_PRIORITY)[number]);
        const prioB = EXT_PRIORITY.indexOf(extB as (typeof EXT_PRIORITY)[number]);
        if (prioA !== prioB) return (prioA === -1 ? 99 : prioA) - (prioB === -1 ? 99 : prioB);
      }
      return a.name.localeCompare(b.name);
    });

    const parsedRecords: ParsedLocalRecord[] = [];
    const seenBasenames = new Set<string>();
    for (const entry of entries) {
      if (parsedRecords.length >= this.maxFiles) break;
      if (entry.name.startsWith(".")) continue;
      const rawExt = extname(entry.name);
      const ext = rawExt.toLowerCase();
      if (!ALLOWED_EXTENSIONS.has(ext)) continue;
      const id = basename(entry.name, rawExt);
      if (!isSafeLocalId(id) || seenBasenames.has(id)) continue;

      const fullPath = join(rootReal, entry.name);
      try {
        const entryLstat = lstatSync(fullPath);
        if (entryLstat.isSymbolicLink() || !entryLstat.isFile() || entryLstat.size > MAX_FILE_BYTES) {
          continue;
        }
        const real = realpathSync(fullPath);
        if (!isInsideRoot(rootReal, real)) continue;
        const raw = readFileSync(real, "utf8");
        const parsed = parseLocalRecord(
          id,
          entry.name,
          ext,
          real,
          entryLstat.mtime.toISOString(),
          raw,
        );
        if (!parsed) continue;
        seenBasenames.add(id);
        parsedRecords.push(parsed);
      } catch {
        // Ignore unreadable entries.
      }
    }

    const claimedIds = new Set<string>();
    const assigned = new Set<ParsedLocalRecord>();

    for (const record of parsedRecords) {
      if (isCanonicalBasenameId(record) && !claimedIds.has(record.privatePlaybookId)) {
        claimedIds.add(record.privatePlaybookId);
        assigned.add(record);
      }
    }

    const out: ParsedLocalRecord[] = [];
    for (const record of parsedRecords) {
      if (assigned.has(record)) {
        out.push(record);
        continue;
      }
      if (!claimedIds.has(record.privatePlaybookId)) {
        claimedIds.add(record.privatePlaybookId);
        out.push(record);
        continue;
      }
      const fallbackId = allocateUniqueFallbackPrivateId(record.basenameId, claimedIds);
      if (!fallbackId) continue;
      claimedIds.add(fallbackId);
      out.push({ ...record, privatePlaybookId: fallbackId });
    }
    return out;
  }

  private findRecordByPrivateId(privatePlaybookId: string): {
    rootReal: string;
    record: ParsedLocalRecord;
  } | null {
    if (!isSafeLocalPrivatePlaybookId(privatePlaybookId)) return null;
    const rootReal = this.resolveRootReal();
    if (!rootReal) return null;
    const all = this.loadAllRecords();
    const match = all.find((r) => r.privatePlaybookId === privatePlaybookId);
    return match ? { rootReal, record: match } : null;
  }

  private snapshotCurrentDiskRevision(
    rootReal: string,
    record: ParsedLocalRecord,
  ): LocalStoredRevision[] {
    let revisions = this.readRevisions(rootReal, record.privatePlaybookId);
    const latestStoredRev = revisions.length > 0 ? revisions[revisions.length - 1]! : null;
    if (!latestStoredRev || !revisionMatchesRecord(latestStoredRev, record)) {
      const diskSnapshot: LocalStoredRevision = {
        version: record.baseVersion,
        title: record.title,
        tags: [...record.tags],
        summary: record.summary,
        appliesTo: record.appliesTo,
        content: record.content,
        bodyMarkdown: record.bodyMarkdown,
        source: "local_file",
        createdAt: record.updatedAt,
        raw_text: record.rawText,
        ...(record.isLooseMarkdown ? { is_loose_markdown: true } : {}),
      };
      const existingIdx = revisions.findIndex((r) => r.version === record.baseVersion);
      if (existingIdx >= 0) {
        revisions = [
          ...revisions.slice(0, existingIdx),
          diskSnapshot,
          ...revisions.slice(existingIdx + 1),
        ];
      } else {
        revisions = [...revisions, diskSnapshot]
          .sort((a, b) => a.version - b.version)
          .slice(-MAX_PRIVATE_PLAYBOOK_REVISIONS);
      }
    }
    return revisions;
  }

  // ---- LocalPlaybookStorePort ----

  async searchLocalPlaybooks(query: {
    query?: string;
    goal?: AarrrGoal;
    category?: PlaybookCategory;
    stage?: ProjectStage;
    budgetTier?: BudgetTier;
    includeSuperseded?: boolean;
    limit: number;
  }): Promise<LocalPlaybookSummary[]> {
    const all = this.loadAllRecords().filter((r) => !r.archived);
    const filtered = all.filter((item) => {
      if (!query.includeSuperseded && item.content.knowledge_status === "superseded") {
        return false;
      }
      if (query.goal) {
        const matchesGoal =
          item.content.primary_goal === query.goal ||
          item.content.secondary_goals.includes(query.goal);
        if (!matchesGoal) return false;
      }
      if (query.category && !item.content.categories.includes(query.category)) {
        return false;
      }
      if (
        query.stage &&
        item.appliesTo.stages &&
        item.appliesTo.stages.length > 0 &&
        !item.appliesTo.stages.includes(query.stage)
      ) {
        return false;
      }
      if (
        query.budgetTier &&
        item.appliesTo.budget_tiers &&
        item.appliesTo.budget_tiers.length > 0 &&
        !item.appliesTo.budget_tiers.includes(query.budgetTier)
      ) {
        return false;
      }
      if (query.query && query.query.trim()) {
        const terms = query.query
          .toLowerCase()
          .split(/\s+/)
          .map((t) => t.trim())
          .filter((t) => t.length >= 2);
        const haystack =
          `${item.basenameId} ${item.title} ${item.summary} ${item.tags.join(" ")} ${item.content.primary_goal} ${item.content.categories.join(" ")} ${item.bodyMarkdown}`.toLowerCase();
        if (terms.length > 0) {
          if (!terms.some((term) => haystack.includes(term))) return false;
        } else if (!haystack.includes(query.query.trim().toLowerCase())) {
          return false;
        }
      }
      return true;
    });

    return filtered.slice(0, Math.max(1, query.limit)).map(toLocalSummary);
  }

  async getLocalPlaybook(playbookId: string): Promise<LocalPlaybookDetail | null> {
    if (!isSafeLocalId(playbookId)) return null;
    const rootReal = this.resolveRootReal();
    if (!rootReal) return null;

    const entries = readdirSync(rootReal, { withFileTypes: true });
    const matches: Array<{ name: string; ext: string; priority: number }> = [];
    for (const entry of entries) {
      if (entry.name.startsWith(".")) continue;
      const rawExt = extname(entry.name);
      const ext = rawExt.toLowerCase();
      if (!ALLOWED_EXTENSIONS.has(ext)) continue;
      if (basename(entry.name, rawExt) !== playbookId) continue;
      const priority = EXT_PRIORITY.indexOf(ext as (typeof EXT_PRIORITY)[number]);
      matches.push({ name: entry.name, ext, priority: priority === -1 ? 99 : priority });
    }
    matches.sort((a, b) => a.priority - b.priority || a.name.localeCompare(b.name));

    for (const match of matches) {
      const candidate = join(rootReal, match.name);
      try {
        const entryLstat = lstatSync(candidate);
        if (entryLstat.isSymbolicLink() || !entryLstat.isFile() || entryLstat.size > MAX_FILE_BYTES) {
          continue;
        }
        const real = realpathSync(candidate);
        if (!isInsideRoot(rootReal, real)) continue;
        const parsed = parseLocalRecord(
          playbookId,
          match.name,
          match.ext,
          real,
          entryLstat.mtime.toISOString(),
          readFileSync(real, "utf8"),
        );
        if (parsed) return toLocalDetail(parsed);
      } catch {
        continue;
      }
    }
    return null;
  }

  /** Exports any local playbook losslessly as either `.yaml` or human-readable `.md` with YAML frontmatter. */
  async exportLocalPlaybook(
    playbookIdOrPrivateId: string,
    format: "yaml" | "md",
  ): Promise<{ fileName: string; content: string } | null> {
    const all = this.loadAllRecords();
    const record = all.find(
      (r) => r.privatePlaybookId === playbookIdOrPrivateId || r.basenameId === playbookIdOrPrivateId,
    );
    if (!record) return null;
    const ext = format === "md" ? ".md" : ".yaml";
    const text = serializeRecordForExt(ext, record);
    return {
      fileName: `${record.basenameId}${ext}`,
      content: text,
    };
  }

  // ---- PrivatePlaybookStorePort ----

  async listPrivatePlaybooks(
    options: {
      query?: string;
      tags?: readonly string[];
      goal?: AarrrGoal;
      category?: PlaybookCategory;
      includeArchived?: boolean;
      includeSuperseded?: boolean;
    } = {},
  ): Promise<StoredPrivatePlaybookSummary[]> {
    const includeArchived = options.includeArchived === true;
    const all = this.loadAllRecords();
    const filtered = all.filter((item) => {
      if (!includeArchived && item.archived) return false;
      const summary = toPrivateSummary(item);
      return matchesPrivatePlaybookMetadata(summary, {
        query: options.query,
        tags: options.tags,
        goal: options.goal,
        category: options.category,
        includeSuperseded: options.includeSuperseded,
      });
    });

    filtered.sort((a, b) => {
      const timeCmp = compareIsoDesc(a.updatedAt, b.updatedAt);
      if (timeCmp !== 0) return timeCmp;
      return a.privatePlaybookId.localeCompare(b.privatePlaybookId);
    });

    return filtered.map(toPrivateSummary);
  }

  async getPrivatePlaybook(
    privatePlaybookId: string,
    options: { includeRevisions?: boolean } = {},
  ): Promise<StoredPrivatePlaybookDetail | null> {
    const located = this.findRecordByPrivateId(privatePlaybookId);
    if (!located) return null;
    const { rootReal, record } = located;

    if (!options.includeRevisions) {
      return toPrivateDetail(record);
    }

    const revisions = this.snapshotCurrentDiskRevision(rootReal, record);
    const newestFirst = [...revisions].sort((a, b) => b.version - a.version).map(toPublicRevision);
    return toPrivateDetail(record, newestFirst);
  }

  async createPrivatePlaybook(
    input: CreatePrivatePlaybookInput,
  ): Promise<SavePrivatePlaybookResult> {
    const cleanTitle = input.title.replace(/[\r\n]+/g, " ").trim();
    const cleanTags = normalizePrivatePlaybookTags(input.tags);
    const validation = validatePlaybookContent(input.content, {
      title: cleanTitle,
      summary: input.summary,
      tags: cleanTags,
      applies_to: input.appliesTo,
    });
    if (!validation.ok) {
      return {
        ok: false,
        code: "PLAYBOOK_VALIDATION_FAILED",
        issues: validation.issues,
      };
    }

    const normalizedContent = validation.content;
    const normalizedAppliesTo = validation.applies_to ?? input.appliesTo ?? {};
    const contentJsonBytes = utf8ByteLength(JSON.stringify(normalizedContent));
    if (contentJsonBytes > MAX_PRIVATE_PLAYBOOK_BODY_BYTES) {
      return {
        ok: false,
        code: "INVALID_ARGUMENTS",
        path: "content",
        problem: `exceeds maximum serialized size of ${MAX_PRIVATE_PLAYBOOK_BODY_BYTES} bytes`,
      };
    }

    const rootReal = this.ensureRootReal();
    const existingAll = this.loadAllRecords();

    // Idempotent import by importKey if one already exists locally.
    const cleanImportKey = input.importKey?.trim() || null;
    if (cleanImportKey) {
      const existingByImport = existingAll.find((r) => r.importKey === cleanImportKey);
      if (existingByImport) {
        return this.updatePrivatePlaybook({
          privatePlaybookId: existingByImport.privatePlaybookId,
          expectedBaseVersion: existingByImport.baseVersion,
          title: cleanTitle,
          tags: cleanTags,
          ...(input.summary !== undefined ? { summary: input.summary } : {}),
          appliesTo: normalizedAppliesTo,
          content: normalizedContent,
          archived: false,
          source: input.source,
          nowIso: input.nowIso,
        });
      }
    }

    // Duplicate source URL or near-identical title check against non-archived/non-superseded playbooks.
    if (!input.allowDuplicate) {
      const activeExisting = existingAll
        .filter((r) => !r.archived && r.content.knowledge_status !== "superseded")
        .map((r) => ({
          id: r.privatePlaybookId,
          title: r.title,
          source_urls: extractPlaybookContentMeta(r.content).source_urls,
        }));
      const dup = detectDuplicatePlaybook(
        {
          title: cleanTitle,
          source_urls: extractPlaybookContentMeta(normalizedContent).source_urls,
        },
        activeExisting,
      );
      if (dup) {
        return {
          ok: false,
          code: "PLAYBOOK_DUPLICATE_DETECTED",
          existingPlaybookId: dup.existing_playbook_id,
          reason: dup.reason,
          matchedUrl: dup.matched_url,
        };
      }
    }

    const usedIds = new Set(existingAll.map((r) => r.privatePlaybookId));
    const usedBasenames = new Set(existingAll.map((r) => r.basenameId.toLowerCase()));

    const baseSlug = slugifyPrivatePlaybookTitle(cleanTitle);
    let slug = baseSlug;
    let suffix = 2;
    while (
      usedIds.has(`${LOCAL_PRIVATE_PLAYBOOK_PREFIX}${slug}`) ||
      usedBasenames.has(slug.toLowerCase()) ||
      pathOccupied(join(rootReal, `${slug}.yaml`)) ||
      pathOccupied(join(rootReal, `${slug}.yml`)) ||
      pathOccupied(join(rootReal, `${slug}.md`))
    ) {
      slug = `${baseSlug.slice(0, 48)}-${suffix}`;
      suffix += 1;
      if (suffix > 500) {
        slug = `${baseSlug.slice(0, 40)}-${randomBytes(4).toString("hex")}`;
        break;
      }
    }

    const privatePlaybookId = `${LOCAL_PRIVATE_PLAYBOOK_PREFIX}${slug}`;
    const fileName = `${slug}.yaml`;
    const filePath = join(rootReal, fileName);

    this.prepareRevisionsWritePath(rootReal, privatePlaybookId);

    const renderedBody = renderPlaybookMarkdown(
      cleanTitle,
      input.summary ?? normalizedContent.mechanism[0] ?? cleanTitle,
      normalizedContent,
    );
    const cleanSummary = derivePrivatePlaybookSummary(
      cleanTitle,
      normalizedContent.mechanism[0] ?? renderedBody,
      input.summary,
    );
    const finalBodyMarkdown = renderPlaybookMarkdown(cleanTitle, cleanSummary, normalizedContent);

    const serialized = serializeRecordForExt(".yaml", {
      privatePlaybookId,
      title: cleanTitle,
      summary: cleanSummary,
      tags: cleanTags,
      baseVersion: 1,
      archived: false,
      importKey: cleanImportKey,
      updatedAt: input.nowIso,
      appliesTo: normalizedAppliesTo,
      content: normalizedContent,
    });

    atomicWriteFile(filePath, serialized);

    const rev1: LocalStoredRevision = {
      version: 1,
      title: cleanTitle,
      tags: cleanTags,
      summary: cleanSummary,
      appliesTo: normalizedAppliesTo,
      content: normalizedContent,
      bodyMarkdown: finalBodyMarkdown,
      source: input.source,
      createdAt: input.nowIso,
      raw_text: serialized,
    };
    this.writeRevisions(rootReal, privatePlaybookId, [rev1]);

    const meta = extractPlaybookContentMeta(normalizedContent);
    const detail: StoredPrivatePlaybookDetail = {
      privatePlaybookId,
      storage: "local",
      title: cleanTitle,
      tags: cleanTags,
      summary: cleanSummary,
      entryKind: meta.entry_kind,
      knowledgeStatus: meta.knowledge_status,
      evidenceLevel: meta.evidence_level,
      primaryGoal: meta.primary_goal,
      secondaryGoals: meta.secondary_goals,
      categories: meta.categories,
      appliesTo: normalizedAppliesTo,
      sourceUrls: meta.source_urls,
      relatedIds: meta.related_ids,
      firstTestKillCriteria: meta.first_test_kill_criteria,
      baseVersion: 1,
      archived: false,
      importKey: cleanImportKey,
      location: fileName,
      updatedAt: input.nowIso,
      content: normalizedContent,
      bodyMarkdown: finalBodyMarkdown,
      revisions: [toPublicRevision(rev1)],
    };

    return {
      ok: true,
      created: true,
      playbook: detail,
      rolledBackFromVersion: null,
      qualityReport: validation.quality_report,
      normalizations: validation.normalizations,
    };
  }

  async evolvePrivatePlaybook(
    input: EvolvePrivatePlaybookInput,
  ): Promise<SavePrivatePlaybookResult> {
    const located = this.findRecordByPrivateId(input.privatePlaybookId);
    if (!located) {
      return { ok: false, code: "PRIVATE_PLAYBOOK_NOT_FOUND" };
    }
    const { rootReal, record } = located;

    const rawPath = join(rootReal, record.fileName);
    const lstat = lstatSync(rawPath);
    if (lstat.isSymbolicLink() || !lstat.isFile()) {
      return { ok: false, code: "PRIVATE_PLAYBOOK_NOT_FOUND" };
    }

    if (record.baseVersion !== input.expectedBaseVersion) {
      return {
        ok: false,
        code: "PRIVATE_PLAYBOOK_VERSION_CONFLICT",
        currentVersion: record.baseVersion,
        updatedAt: record.updatedAt,
      };
    }

    if (record.archived && input.archived !== false) {
      return { ok: false, code: "PRIVATE_PLAYBOOK_ARCHIVED" };
    }
    if (record.parseError) {
      return {
        ok: false,
        code: "PLAYBOOK_VALIDATION_FAILED",
        issues: [
          {
            severity: "error",
            code: "YAML_PARSE_ERROR",
            path: record.fileName,
            message: record.parseError,
          },
        ],
      };
    }
    if (record.coercionIssues.length > 0) {
      return {
        ok: false,
        code: "PLAYBOOK_VALIDATION_FAILED",
        issues: record.coercionIssues,
      };
    }
    if (record.ext === ".md" && !record.isLooseMarkdown && record.hasCustomMarkdownBody) {
      return {
        ok: false,
        code: "PLAYBOOK_VALIDATION_FAILED",
        issues: [
          {
            severity: "error",
            code: "HAND_EDITED_MARKDOWN_CONFLICT",
            path: record.fileName,
            message:
              "The Markdown body on disk was hand-edited and differs from the structured YAML frontmatter; reconcile your Markdown edits before evolving so hand-written notes are not overwritten.",
          },
        ],
      };
    }
    const nextArchived = input.archived !== undefined ? input.archived : record.archived;

    const patched = applyPlaybookEvolutionPatch(record.content, input.patch, {
      action: input.evolutionAction,
      changeReason: input.changeReason,
      todayIso: input.nowIso,
    });
    if (!patched.ok) {
      return {
        ok: false,
        code: "PLAYBOOK_VALIDATION_FAILED",
        issues: patched.issues,
      };
    }

    const nextTitle =
      input.title !== undefined ? input.title.replace(/[\r\n]+/g, " ").trim() : record.title;
    const nextTags =
      input.tags !== undefined ? normalizePrivatePlaybookTags(input.tags) : [...record.tags];
    const nextAppliesTo = input.appliesTo ?? record.appliesTo;
    const nextSummary =
      input.summary !== undefined
        ? derivePrivatePlaybookSummary(nextTitle, patched.content.mechanism[0] ?? nextTitle, input.summary)
        : record.summary;

    const validation = validatePlaybookContent(patched.content, {
      title: nextTitle,
      summary: nextSummary,
      tags: nextTags,
      applies_to: nextAppliesTo,
    });
    if (!validation.ok) {
      return {
        ok: false,
        code: "PLAYBOOK_VALIDATION_FAILED",
        issues: validation.issues,
      };
    }

    const normalizedContent = validation.content;
    const normalizedAppliesTo = validation.applies_to ?? nextAppliesTo;
    if (utf8ByteLength(JSON.stringify(normalizedContent)) > MAX_PRIVATE_PLAYBOOK_BODY_BYTES) {
      return {
        ok: false,
        code: "INVALID_ARGUMENTS",
        path: "patch",
        problem: `evolved content exceeds maximum serialized size of ${MAX_PRIVATE_PLAYBOOK_BODY_BYTES} bytes`,
      };
    }

    const revisions = this.snapshotCurrentDiskRevision(rootReal, record);
    this.prepareRevisionsWritePath(rootReal, record.privatePlaybookId);

    const nextVersion = record.baseVersion + 1;
    const nextBodyMarkdown = renderPlaybookMarkdown(nextTitle, nextSummary, normalizedContent);
    const serialized = serializeRecordForExt(record.ext, {
      privatePlaybookId: record.privatePlaybookId,
      title: nextTitle,
      summary: nextSummary,
      tags: nextTags,
      baseVersion: nextVersion,
      archived: nextArchived,
      importKey: record.importKey,
      updatedAt: input.nowIso,
      appliesTo: normalizedAppliesTo,
      content: normalizedContent,
      extraFrontmatterLines: record.extraFrontmatterLines,
    });

    atomicWriteFile(record.realPath, serialized);

    const newRev: LocalStoredRevision = {
      version: nextVersion,
      title: nextTitle,
      tags: [...nextTags],
      summary: nextSummary,
      appliesTo: normalizedAppliesTo,
      content: normalizedContent,
      bodyMarkdown: nextBodyMarkdown,
      source: input.source,
      createdAt: input.nowIso,
      raw_text: serialized,
    };
    this.writeRevisions(rootReal, record.privatePlaybookId, [...revisions, newRev]);

    const meta = extractPlaybookContentMeta(normalizedContent);
    return {
      ok: true,
      created: false,
      rolledBackFromVersion: null,
      qualityReport: validation.quality_report,
      normalizations: validation.normalizations,
      playbook: {
        privatePlaybookId: record.privatePlaybookId,
        storage: "local",
        title: nextTitle,
        tags: nextTags,
        summary: nextSummary,
        entryKind: meta.entry_kind,
        knowledgeStatus: meta.knowledge_status,
        evidenceLevel: meta.evidence_level,
        primaryGoal: meta.primary_goal,
        secondaryGoals: meta.secondary_goals,
        categories: meta.categories,
        appliesTo: normalizedAppliesTo,
        sourceUrls: meta.source_urls,
        relatedIds: meta.related_ids,
        firstTestKillCriteria: meta.first_test_kill_criteria,
        baseVersion: nextVersion,
        archived: nextArchived,
        importKey: record.importKey,
        location: record.fileName,
        updatedAt: input.nowIso,
        content: normalizedContent,
        bodyMarkdown: nextBodyMarkdown,
      },
    };
  }

  async updatePrivatePlaybook(
    input: UpdatePrivatePlaybookInput,
  ): Promise<SavePrivatePlaybookResult> {
    const located = this.findRecordByPrivateId(input.privatePlaybookId);
    if (!located) {
      return { ok: false, code: "PRIVATE_PLAYBOOK_NOT_FOUND" };
    }
    const { rootReal, record } = located;

    const rawPath = join(rootReal, record.fileName);
    const lstat = lstatSync(rawPath);
    if (lstat.isSymbolicLink() || !lstat.isFile()) {
      return { ok: false, code: "PRIVATE_PLAYBOOK_NOT_FOUND" };
    }

    if (record.baseVersion !== input.expectedBaseVersion) {
      return {
        ok: false,
        code: "PRIVATE_PLAYBOOK_VERSION_CONFLICT",
        currentVersion: record.baseVersion,
        updatedAt: record.updatedAt,
      };
    }

    const revisions = this.snapshotCurrentDiskRevision(rootReal, record);

    if (input.rollbackToVersion !== undefined) {
      if (record.archived) {
        return { ok: false, code: "PRIVATE_PLAYBOOK_ARCHIVED" };
      }
      const targetRev = revisions.find((r) => r.version === input.rollbackToVersion);
      if (!targetRev) {
        return {
          ok: false,
          code: "PRIVATE_PLAYBOOK_REVISION_NOT_FOUND",
          requestedVersion: input.rollbackToVersion,
          availableVersions: [...revisions].map((r) => r.version).sort((a, b) => b - a),
        };
      }

      if (utf8ByteLength(JSON.stringify(targetRev.content)) > MAX_PRIVATE_PLAYBOOK_BODY_BYTES) {
        return {
          ok: false,
          code: "INVALID_ARGUMENTS",
          path: "content",
          problem: `exceeds maximum serialized size of ${MAX_PRIVATE_PLAYBOOK_BODY_BYTES} bytes`,
        };
      }

      this.prepareRevisionsWritePath(rootReal, record.privatePlaybookId);

      const nextVersion = record.baseVersion + 1;
      const hasRawSnapshot = typeof targetRev.raw_text === "string";
      const serialized = hasRawSnapshot
        ? patchRawStatusFields(targetRev.raw_text!, record.ext, {
            baseVersion: nextVersion,
            archived: record.archived,
            updatedAt: input.nowIso,
          })
        : serializeRecordForExt(record.ext, {
            privatePlaybookId: record.privatePlaybookId,
            title: targetRev.title,
            summary: targetRev.summary,
            tags: [...targetRev.tags],
            baseVersion: nextVersion,
            archived: record.archived,
            importKey: record.importKey,
            updatedAt: input.nowIso,
            appliesTo: targetRev.appliesTo,
            content: targetRev.content,
            extraFrontmatterLines: record.extraFrontmatterLines,
          });
      const restoredParsed = hasRawSnapshot
        ? parseLocalRecord(
            record.basenameId,
            record.fileName,
            record.ext,
            record.realPath,
            input.nowIso,
            serialized,
          )
        : null;
      const bodyMd =
        restoredParsed?.bodyMarkdown ??
        (hasRawSnapshot
          ? targetRev.bodyMarkdown
          : renderPlaybookMarkdown(targetRev.title, targetRev.summary, targetRev.content));
      const restoredTitle = restoredParsed?.title ?? targetRev.title;
      const restoredTags = restoredParsed ? [...restoredParsed.tags] : [...targetRev.tags];
      const restoredSummary = restoredParsed?.summary ?? targetRev.summary;
      const restoredAppliesTo = restoredParsed?.appliesTo ?? targetRev.appliesTo;
      const restoredContent = restoredParsed?.content ?? targetRev.content;
      const restoredLoose = restoredParsed?.isLooseMarkdown ?? Boolean(targetRev.is_loose_markdown);

      atomicWriteFile(record.realPath, serialized);

      const newRev: LocalStoredRevision = {
        version: nextVersion,
        title: restoredTitle,
        tags: [...restoredTags],
        summary: restoredSummary,
        appliesTo: restoredAppliesTo,
        content: restoredContent,
        bodyMarkdown: bodyMd,
        source: input.source,
        createdAt: input.nowIso,
        raw_text: serialized,
        ...(restoredLoose ? { is_loose_markdown: true } : {}),
      };
      this.writeRevisions(rootReal, record.privatePlaybookId, [...revisions, newRev]);

      const check = validatePlaybookContent(restoredContent, {
        title: restoredTitle,
        summary: restoredSummary,
        tags: restoredTags,
        applies_to: restoredAppliesTo,
      });
      const meta = extractPlaybookContentMeta(restoredContent);
      return {
        ok: true,
        created: false,
        rolledBackFromVersion: input.rollbackToVersion,
        qualityReport: check.ok ? check.quality_report : EMPTY_QUALITY_REPORT,
        normalizations: check.ok ? check.normalizations : [],
        playbook: {
          privatePlaybookId: record.privatePlaybookId,
          storage: "local",
          title: restoredTitle,
          tags: [...restoredTags],
          summary: restoredSummary,
          entryKind: meta.entry_kind,
          knowledgeStatus: meta.knowledge_status,
          evidenceLevel: meta.evidence_level,
          primaryGoal: meta.primary_goal,
          secondaryGoals: meta.secondary_goals,
          categories: meta.categories,
          appliesTo: restoredAppliesTo,
          sourceUrls: meta.source_urls,
          relatedIds: meta.related_ids,
          firstTestKillCriteria: meta.first_test_kill_criteria,
          baseVersion: nextVersion,
          archived: record.archived,
          importKey: record.importKey,
          location: record.fileName,
          updatedAt: input.nowIso,
          content: restoredContent,
          bodyMarkdown: bodyMd,
        },
      };
    }

    if (record.archived && input.archived !== false) {
      return { ok: false, code: "PRIVATE_PLAYBOOK_ARCHIVED" };
    }

    const nextTitle =
      input.title !== undefined ? input.title.replace(/[\r\n]+/g, " ").trim() : record.title;
    const nextTags =
      input.tags !== undefined ? normalizePrivatePlaybookTags(input.tags) : [...record.tags];
    const nextAppliesTo = input.appliesTo ?? record.appliesTo;
    const nextArchived = input.archived !== undefined ? input.archived : record.archived;
    const nextContentRaw = input.content ?? record.content;
    const nextSummary =
      input.summary !== undefined
        ? derivePrivatePlaybookSummary(nextTitle, nextContentRaw.mechanism[0] ?? nextTitle, input.summary)
        : record.summary;

    const isArchiveOnly =
      input.archived !== undefined &&
      input.title === undefined &&
      input.tags === undefined &&
      input.summary === undefined &&
      input.appliesTo === undefined &&
      input.content === undefined;

    if (!isArchiveOnly && input.content === undefined) {
      if (record.parseError) {
        return {
          ok: false,
          code: "PLAYBOOK_VALIDATION_FAILED",
          issues: [
            {
              severity: "error",
              code: "YAML_PARSE_ERROR",
              path: record.fileName,
              message: record.parseError,
            },
          ],
        };
      }
      if (record.coercionIssues.length > 0) {
        return {
          ok: false,
          code: "PLAYBOOK_VALIDATION_FAILED",
          issues: record.coercionIssues,
        };
      }
      if (record.ext === ".md" && !record.isLooseMarkdown && record.hasCustomMarkdownBody) {
        return {
          ok: false,
          code: "PLAYBOOK_VALIDATION_FAILED",
          issues: [
            {
              severity: "error",
              code: "HAND_EDITED_MARKDOWN_CONFLICT",
              path: record.fileName,
              message:
                "The Markdown body on disk was hand-edited and differs from the structured YAML frontmatter; pass explicit replacement content or reconcile the file manually before updating.",
            },
          ],
        };
      }
    }

    let finalContent = nextContentRaw;
    let finalAppliesTo = nextAppliesTo;
    let qualityReport = EMPTY_QUALITY_REPORT;
    let normalizations: TermNormalization[] = [];

    const check = validatePlaybookContent(nextContentRaw, {
      title: nextTitle,
      summary: nextSummary,
      tags: nextTags,
      applies_to: nextAppliesTo,
    });
    if (!isArchiveOnly && !check.ok) {
      return {
        ok: false,
        code: "PLAYBOOK_VALIDATION_FAILED",
        issues: check.issues,
      };
    }
    if (check.ok) {
      finalContent = check.content;
      finalAppliesTo = check.applies_to ?? nextAppliesTo;
      qualityReport = check.quality_report;
      normalizations = check.normalizations;
    }

    if (!isArchiveOnly && utf8ByteLength(JSON.stringify(finalContent)) > MAX_PRIVATE_PLAYBOOK_BODY_BYTES) {
      return {
        ok: false,
        code: "INVALID_ARGUMENTS",
        path: "content",
        problem: `exceeds maximum serialized size of ${MAX_PRIVATE_PLAYBOOK_BODY_BYTES} bytes`,
      };
    }

    this.prepareRevisionsWritePath(rootReal, record.privatePlaybookId);

    const nextVersion = record.baseVersion + 1;
    const nextBodyMarkdown = isArchiveOnly
      ? record.bodyMarkdown
      : renderPlaybookMarkdown(nextTitle, nextSummary, finalContent);
    const serialized = isArchiveOnly
      ? patchRawStatusFields(record.rawText, record.ext, {
          baseVersion: nextVersion,
          archived: nextArchived,
          updatedAt: input.nowIso,
        })
      : serializeRecordForExt(record.ext, {
          privatePlaybookId: record.privatePlaybookId,
          title: nextTitle,
          summary: nextSummary,
          tags: nextTags,
          baseVersion: nextVersion,
          archived: nextArchived,
          importKey: record.importKey,
          updatedAt: input.nowIso,
          appliesTo: finalAppliesTo,
          content: finalContent,
          extraFrontmatterLines: record.extraFrontmatterLines,
        });

    atomicWriteFile(record.realPath, serialized);

    const newRev: LocalStoredRevision = {
      version: nextVersion,
      title: nextTitle,
      tags: [...nextTags],
      summary: nextSummary,
      appliesTo: finalAppliesTo,
      content: finalContent,
      bodyMarkdown: nextBodyMarkdown,
      source: input.source,
      createdAt: input.nowIso,
      raw_text: serialized,
      ...(isArchiveOnly && record.isLooseMarkdown ? { is_loose_markdown: true } : {}),
    };
    this.writeRevisions(rootReal, record.privatePlaybookId, [...revisions, newRev]);

    const meta = extractPlaybookContentMeta(finalContent);
    return {
      ok: true,
      created: false,
      rolledBackFromVersion: null,
      qualityReport,
      normalizations,
      playbook: {
        privatePlaybookId: record.privatePlaybookId,
        storage: "local",
        title: nextTitle,
        tags: nextTags,
        summary: nextSummary,
        entryKind: meta.entry_kind,
        knowledgeStatus: meta.knowledge_status,
        evidenceLevel: meta.evidence_level,
        primaryGoal: meta.primary_goal,
        secondaryGoals: meta.secondary_goals,
        categories: meta.categories,
        appliesTo: finalAppliesTo,
        sourceUrls: meta.source_urls,
        relatedIds: meta.related_ids,
        firstTestKillCriteria: meta.first_test_kill_criteria,
        baseVersion: nextVersion,
        archived: nextArchived,
        importKey: record.importKey,
        location: record.fileName,
        updatedAt: input.nowIso,
        content: finalContent,
        bodyMarkdown: nextBodyMarkdown,
      },
    };
  }

  async auditPrivatePlaybooks(nowIso: string): Promise<PlaybookAuditReport> {
    const records = this.loadAllRecords();
    const parseFailedIds = new Set<string>();
    const extraIssues: PlaybookAuditIssue[] = [];

    for (const r of records) {
      if (r.archived) continue;
      if (r.parseError) {
        parseFailedIds.add(r.privatePlaybookId);
        extraIssues.push({
          playbook_id: r.privatePlaybookId,
          code: "YAML_PARSE_ERROR",
          path: r.fileName,
          message: r.parseError,
        });
      } else if (r.coercionIssues.length > 0) {
        for (const issue of r.coercionIssues) {
          extraIssues.push({
            playbook_id: r.privatePlaybookId,
            code: issue.code,
            path: issue.path,
            message: issue.message,
          });
        }
      }
    }

    const report = auditPlaybooks(
      records
        .filter((r) => !parseFailedIds.has(r.privatePlaybookId))
        .map((r) => ({
          id: r.privatePlaybookId,
          title: r.title,
          summary: r.summary,
          tags: r.tags,
          archived: r.archived,
          updatedAt: r.updatedAt,
          appliesTo: r.appliesTo,
          content: r.content,
        })),
      { nowIso },
    );

    const seenKeys = new Set(
      report.issues.map((i) => `${i.playbook_id}|${i.code}|${i.path}|${i.message}`),
    );
    const mergedIssues = [...report.issues];
    for (const issue of extraIssues) {
      const key = `${issue.playbook_id}|${issue.code}|${issue.path}|${issue.message}`;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        mergedIssues.push(issue);
      }
    }

    return {
      ...report,
      total_playbooks: records.length,
      ok: mergedIssues.length === 0,
      issues: mergedIssues,
    };
  }
}

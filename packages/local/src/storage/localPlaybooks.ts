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
  ensurePlaybookStepIds,
  extractPlaybookContentMeta,
  findSameSourcePlaybooks,
  FIRST_PLAYBOOK_VERSION_LABEL,
  formatPlaybookVersionLabel,
  isPlaybookChangeType,
  isSafeLocalPrivatePlaybookId,
  LOCAL_PRIVATE_PLAYBOOK_PREFIX,
  matchesPrivatePlaybookMetadata,
  MAX_PRIVATE_PLAYBOOK_BODY_BYTES,
  MAX_PRIVATE_PLAYBOOK_REVISIONS,
  MAX_PRIVATE_PLAYBOOK_CUSTOM_TAGS,
  nextPlaybookVersionLabel,
  normalizePlaybookBudgetCondition,
  normalizePlaybookCadenceCondition,
  normalizePlaybookTagId,
  normalizePlaybookTeamSizeCondition,
  normalizePlaybookTimeToResultsCondition,
  normalizePrivateCustomTags,
  parsePlaybookVersionLabel,
  parsePlaybookYamlWithError,
  PLAYBOOK_KNOWLEDGE_STATUSES,
  playbookDedupeSourceUrls,
  playbookLeadText,
  renderPlaybookMarkdown,
  rollbackChangeType,
  serializePlaybookYaml,
  serializeYamlObject,
  slugifyPrivatePlaybookTitle,
  splitYamlKeyValue,
  STEP_ID_RE,
  utf8ByteLength,
  validatePlaybookContent,
  withStoredCaseNames,
  type CreatePrivatePlaybookInput,
  type EvolvePrivatePlaybookInput,
  type LocalPlaybookDetail,
  type LocalPlaybookStorePort,
  type LocalPlaybookSummary,
  type PlaybookAppliesTo,
  type PlaybookAuditIssue,
  type PlaybookAuditReport,
  type PlaybookBudgetCondition,
  type PlaybookCadenceCondition,
  type PlaybookChangeType,
  type PlaybookComparisonTable,
  type PlaybookComparisonTableRow,
  type PlaybookConditions,
  type PlaybookContent,
  type PlaybookExampleArtifact,
  type PlaybookFlowStep,
  type PlaybookOption,
  type PlaybookQualityReport,
  type PlaybookQuote,
  type PlaybookSameSourceMatch,
  type PlaybookStep,
  type PlaybookTeamSizeCondition,
  type PlaybookTimeToResultsCondition,
  type PlaybookValidationIssue,
  type PrivatePlaybookSource,
  type PrivatePlaybookStorePort,
  type SavePrivatePlaybookResult,
  type StoredPrivatePlaybookDetail,
  type StoredPrivatePlaybookRevision,
  type StoredPrivatePlaybookSummary,
  type TermNormalization,
  type UpdatePrivatePlaybookInput,
} from "@quietwinners/core";

const ALLOWED_EXTENSIONS = new Set([".yaml", ".yml", ".md"]);
const VALID_SOURCES = new Set<PrivatePlaybookSource>([
  "user_ui",
  "ai_via_mcp",
  "import",
  "local_file",
]);
const MAX_FILE_BYTES = 256 * 1024;
const MAX_REVISION_FILE_BYTES = 8 * 1024 * 1024;
const SHA256_HEX_RE = /^[0-9a-f]{64}$/i;
const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/;
const EXT_PRIORITY = [".yaml", ".yml", ".md"] as const;
const REVISIONS_DIR_NAME = ".revisions";
const ISO_DATETIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;

const KNOWN_TOP_LEVEL_KEYS = new Set([
  "private_playbook_id",
  "title",
  "summary",
  "custom_tags",
  "base_version",
  "version_label",
  "archived",
  "archive_note",
  "merged_into",
  "restore_note",
  "import_key",
  "updated_at",
  "applies_to",
  "content",
]);

const KNOWN_CONTENT_KEYS = new Set([
  "entry_kind",
  "knowledge_status",
  "tags",
  "conditions",
  "at_a_glance",
  "basis",
  "analysis",
  "why_it_works",
  "why_it_works_quotes",
  "flow",
  "options",
  "proof",
  "comparison_table",
  "how_to",
  "sources",
  "claim_verdict",
  "conflicts",
  "superseded",
  "upstream",
  "official_relations",
  "related",
  "history",
  "notes",
]);

const KNOWN_APPLIES_TO_KEYS = new Set(["markets", "languages"]);

/** Returns true when `text` contains any non-ASCII letter (e.g. CJK, Kana, Hangul, accented Latin). */
function hasNonAsciiLetter(text: string): boolean {
  for (const ch of text) {
    if ((ch.codePointAt(0) ?? 0) > 0x7f && /\p{L}/u.test(ch)) return true;
  }
  return false;
}

/**
 * Picks a readable ASCII filename stem for a local playbook file.
 * Titles containing non-ASCII letters fall back to the first tag slug (e.g. `email-onboarding`)
 * so local filenames do not collapse to generic `playbook` or stray digits.
 */
function localPlaybookBaseSlug(title: string, tags: readonly string[]): string {
  if (hasNonAsciiLetter(title)) {
    const firstTag = tags[0]?.trim();
    if (firstTag) {
      return slugifyPrivatePlaybookTitle(firstTag);
    }
  }
  return slugifyPrivatePlaybookTitle(title);
}
const KNOWN_CONDITIONS_KEYS = new Set(["budget", "cadence", "team_size", "time_to_results"]);
const KNOWN_AT_A_GLANCE_KEYS = new Set(["best_for", "skip_if"]);
const KNOWN_ANALYSIS_KEYS = new Set(["mechanism", "assumptions"]);
const KNOWN_FLOW_STEP_KEYS = new Set(["label", "sub"]);
const KNOWN_OPTION_KEYS = new Set(["id", "label"]);
const KNOWN_QUOTE_KEYS = new Set(["ref", "text", "from_image"]);
const KNOWN_COMPARISON_TABLE_KEYS = new Set(["caption", "columns", "rows", "quotes"]);
const KNOWN_COMPARISON_ROW_KEYS = new Set(["cells"]);
const KNOWN_PROOF_KEYS = new Set([
  "subject",
  "product",
  "outcome",
  "option",
  "metric",
  "takeaway",
  "host",
  "when",
  "caveat",
  "quotes",
  "verified_at",
  "data_sources",
]);
const KNOWN_HOW_TO_KEYS = new Set(["prerequisites", "steps"]);
const KNOWN_STEP_KEYS = new Set(["id", "title", "detail", "caution", "examples"]);
const KNOWN_EXAMPLE_KEYS = new Set(["kind", "label", "bad", "good", "text", "style"]);
const KNOWN_SOURCE_KEYS = new Set([
  "ref",
  "title",
  "author",
  "publisher",
  "url",
  "locator",
  "origin",
  "published_at",
  "date_note",
  "verified_at",
  "note",
]);
const KNOWN_CLAIM_VERDICT_KEYS = new Set(["statement", "verdict", "reasoning", "exceptions"]);
const KNOWN_CONFLICT_KEYS = new Set(["side_a", "side_b", "side_a_quotes", "side_b_quotes", "open_question"]);
const KNOWN_SUPERSEDED_KEYS = new Set(["at", "by", "reason"]);
const KNOWN_UPSTREAM_KEYS = new Set(["playbook_id", "version"]);
const KNOWN_OFFICIAL_RELATION_KEYS = new Set(["playbook_id", "version", "relation", "reason"]);
const KNOWN_RELATED_KEYS = new Set(["id", "why", "relation"]);
const KNOWN_HISTORY_KEYS = new Set(["at", "action", "summary"]);
const UTF8_BOM = "\uFEFF";

const VALID_ENTRY_KINDS = new Set(["tactic", "claim_check"]);
const VALID_KNOWLEDGE_STATUSES: ReadonlySet<string> = new Set(PLAYBOOK_KNOWLEDGE_STATUSES);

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
    const out: string[] = [];
    for (const item of v) {
      if (typeof item === "string") {
        const trimmed = item.trim();
        if (trimmed) out.push(trimmed);
      } else if (typeof item === "number" && Number.isInteger(item)) {
        out.push(String(item));
      }
    }
    return out;
  }
  if (typeof v === "string" && v.trim()) return [v.trim()];
  if (typeof v === "number" && Number.isInteger(v)) return [String(v)];
  return [];
}

function codePointLength(text: string): number {
  return Array.from(text).length;
}

function sliceByCodePoints(text: string, maxCodePoints: number): string {
  const cps = Array.from(text);
  return cps.length <= maxCodePoints ? text : cps.slice(0, maxCodePoints).join("");
}

function sha256Hex(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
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

interface SplitMarkdownResult {
  hasBom: boolean;
  hasFrontmatter: boolean;
  frontmatterRaw: string;
  bodyRaw: string;
  bodyTrimmed: string;
}

function splitMarkdownFrontmatter(rawText: string): SplitMarkdownResult {
  const hasBom = rawText.startsWith(UTF8_BOM);
  const withoutBom = hasBom ? rawText.slice(1) : rawText;
  const normalized = withoutBom.replace(/\r\n/g, "\n");
  const fmMatch = /^([ \t]*\n)*---[ \t]*\n([\s\S]*?)\n---[ \t]*(?:\n|$)([\s\S]*)$/.exec(normalized);
  if (fmMatch) {
    const bodyRaw = fmMatch[3]!;
    return {
      hasBom,
      hasFrontmatter: true,
      frontmatterRaw: fmMatch[2]!,
      bodyRaw,
      bodyTrimmed: bodyRaw.trim(),
    };
  }
  const emptyFm = /^([ \t]*\n)*---[ \t]*\n---[ \t]*(?:\n|$)([\s\S]*)$/.exec(normalized);
  if (emptyFm) {
    const bodyRaw = emptyFm[2]!;
    return {
      hasBom,
      hasFrontmatter: true,
      frontmatterRaw: "",
      bodyRaw,
      bodyTrimmed: bodyRaw.trim(),
    };
  }
  return {
    hasBom,
    hasFrontmatter: false,
    frontmatterRaw: "",
    bodyRaw: normalized,
    bodyTrimmed: normalized.trim(),
  };
}

function countLeadingSpaces(line: string): number {
  let count = 0;
  while (count < line.length && line[count] === " ") {
    count += 1;
  }
  return count;
}

function isFlowRootYaml(normalizedNoBom: string): boolean {
  const lines = normalizedNoBom.split("\n");
  let idx = 0;
  while (idx < lines.length) {
    const trimmed = lines[idx]!.trim();
    if (trimmed === "" || trimmed.startsWith("#")) {
      idx += 1;
      continue;
    }
    if (/^---(?:\s+|$)/.test(trimmed)) {
      const rest = trimmed.slice(3).trim();
      if (rest === "" || rest.startsWith("#")) {
        idx += 1;
        continue;
      }
      return rest.startsWith("{");
    }
    return trimmed.startsWith("{");
  }
  return false;
}

const DOC_START_COL0_RE = /^---(?:\s+(?:#[^\n]*)?|\s*)$/;
const DOC_END_COL0_RE = /^\.\.\.(?:\s+(?:#[^\n]*)?|\s*)$/;

function detectRootIndent(lines: readonly string[]): number {
  let idx = 0;
  while (idx < lines.length) {
    const line = lines[idx]!;
    const trimmed = line.trim();
    if (trimmed === "" || trimmed.startsWith("#")) {
      idx += 1;
      continue;
    }
    if (DOC_START_COL0_RE.test(line)) {
      idx += 1;
      continue;
    }
    if (DOC_END_COL0_RE.test(line)) {
      return 0;
    }
    const indent = countLeadingSpaces(line);
    const rest = line.slice(indent);
    if (!rest.startsWith("\t") && splitYamlKeyValue(rest)) {
      return indent;
    }
    return 0;
  }
  return 0;
}

function isDeeperIndent(line: string, baseIndent: number): boolean {
  let i = 0;
  while (i < line.length && (line[i] === " " || line[i] === "\t")) {
    i += 1;
  }
  if (i >= line.length) return false;
  const spaces = countLeadingSpaces(line);
  if (spaces > baseIndent) return true;
  if (spaces === baseIndent && line[spaces] === "\t") return true;
  return false;
}

function unindentLines(lines: readonly string[], indent: number): string[] {
  if (indent <= 0) return [...lines];
  return lines.map((line) => {
    const spaces = countLeadingSpaces(line);
    return line.slice(Math.min(indent, spaces));
  });
}

function precomputeNextLineLookups(lines: readonly string[]): {
  nextNonBlank: Int32Array;
  nextNonBlankNonComment: Int32Array;
} {
  const nextNonBlank = new Int32Array(lines.length);
  const nextNonBlankNonComment = new Int32Array(lines.length);
  let nb = -1;
  let nbNc = -1;
  for (let idx = lines.length - 1; idx >= 0; idx -= 1) {
    nextNonBlank[idx] = nb;
    nextNonBlankNonComment[idx] = nbNc;
    const trimmed = lines[idx]!.trim();
    if (trimmed !== "") {
      nb = idx;
      if (!trimmed.startsWith("#")) {
        nbNc = idx;
      }
    }
  }
  return { nextNonBlank, nextNonBlankNonComment };
}

function extractExtraTopLevelLines(
  rawYaml: string,
  parsedMeta?: Record<string, unknown>,
): string[] {
  const withoutBom = rawYaml.startsWith(UTF8_BOM) ? rawYaml.slice(1) : rawYaml;
  const normalized = withoutBom.replace(/\r\n/g, "\n");
  if (isFlowRootYaml(normalized)) {
    if (!parsedMeta) return [];
    const extras: Record<string, unknown> = {};
    let hasExtras = false;
    for (const key of Object.keys(parsedMeta)) {
      if (!KNOWN_TOP_LEVEL_KEYS.has(key)) {
        Object.defineProperty(extras, key, {
          value: parsedMeta[key],
          writable: true,
          enumerable: true,
          configurable: true,
        });
        hasExtras = true;
      }
    }
    if (!hasExtras) return [];
    return trimTrailingBlankLines(serializeYamlObject(extras).split("\n"));
  }

  const allLines = normalized.split("\n");
  let start = 0;
  while (start < allLines.length && allLines[start]!.trim() === "") start += 1;
  if (start < allLines.length && DOC_START_COL0_RE.test(allLines[start]!)) {
    start += 1;
  }
  let end = allLines.length;
  for (let idx = start; idx < allLines.length; idx += 1) {
    if (DOC_END_COL0_RE.test(allLines[idx]!)) {
      end = idx;
      break;
    }
  }
  const lines = allLines.slice(start, end);
  const rootIndent = detectRootIndent(lines);
  const { nextNonBlank, nextNonBlankNonComment } = precomputeNextLineLookups(lines);
  const extraLines: string[] = [];

  const isIndentedOrSeqAt = (lineIdx: number): boolean => {
    if (lineIdx < 0 || lineIdx >= lines.length) return false;
    const candidate = lines[lineIdx]!;
    if (isDeeperIndent(candidate, rootIndent)) return true;
    const spaces = countLeadingSpaces(candidate);
    if (spaces === rootIndent && /^-(?:\s+[^\n]*)?$/.test(candidate.slice(rootIndent))) {
      return true;
    }
    return false;
  };

  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    const trimmed = line.trim();
    if (trimmed === "") {
      i += 1;
      continue;
    }
    const indent = countLeadingSpaces(line);
    if (indent !== rootIndent || line[indent] === "\t") {
      i += 1;
      continue;
    }
    const contentAtRoot = line.slice(rootIndent);
    if (contentAtRoot.startsWith("#")) {
      extraLines.push(contentAtRoot);
      i += 1;
      continue;
    }

    const kv = splitYamlKeyValue(contentAtRoot);
    if (!kv) {
      i += 1;
      continue;
    }

    const key = kv.key;
    const rest = kv.rest.trim();
    const startIdx = i;
    i += 1;

    if (/^[|>](?:[1-9][+-]?|[+-][1-9]?)?(?:\s+#[^\n]*)?$/.test(rest)) {
      while (i < lines.length) {
        const cur = lines[i]!;
        if (cur.trim() === "" || isDeeperIndent(cur, rootIndent)) {
          i += 1;
          continue;
        }
        break;
      }
      if (!KNOWN_TOP_LEVEL_KEYS.has(key)) {
        extraLines.push(...unindentLines(trimTrailingBlankLines(lines.slice(startIdx, i)), rootIndent));
      }
      continue;
    }

    if (rest === "" || rest.startsWith("#")) {
      while (i < lines.length) {
        const nextLine = lines[i]!;
        const nextTrimmed = nextLine.trim();
        if (nextTrimmed === "" || nextTrimmed.startsWith("#")) {
          const ahead = nextNonBlankNonComment[i]!;
          if (isIndentedOrSeqAt(ahead)) {
            i += 1;
            continue;
          }
          break;
        }
        if (isIndentedOrSeqAt(i)) {
          i += 1;
          continue;
        }
        break;
      }
      if (!KNOWN_TOP_LEVEL_KEYS.has(key)) {
        extraLines.push(...unindentLines(trimTrailingBlankLines(lines.slice(startIdx, i)), rootIndent));
      }
      continue;
    }

    while (i < lines.length) {
      const nextLine = lines[i]!;
      if (nextLine.trim() === "") {
        const ahead = nextNonBlank[i]!;
        if (ahead >= 0 && !lines[ahead]!.trim().startsWith("#") && isDeeperIndent(lines[ahead]!, rootIndent)) {
          i += 1;
          continue;
        }
        break;
      }
      if (isDeeperIndent(nextLine, rootIndent)) {
        i += 1;
        continue;
      }
      break;
    }
    if (!KNOWN_TOP_LEVEL_KEYS.has(key)) {
      extraLines.push(...unindentLines(trimTrailingBlankLines(lines.slice(startIdx, i)), rootIndent));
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

/** Header fields rewritten in place when only the status changes, so a hand-edited body stays as it is. */
interface YamlStatusUpdates {
  baseVersion: number;
  /** Version label of `baseVersion`, always written so a later read never has to work it out again. */
  versionLabel: string;
  archived: boolean;
  updatedAt: string;
  /** Why the entry was archived: a string writes it, null drops it, undefined leaves the line alone. */
  archiveNote?: string | null;
  /** Official playbook the entry was merged into: a string writes it, null drops it, undefined leaves it alone. */
  mergedInto?: string | null;
  /** Why the entry was restored: a string writes it, null drops it, undefined leaves the line alone. */
  restoreNote?: string | null;
}

function patchYamlStatusLines(
  yamlLines: readonly string[],
  updates: YamlStatusUpdates,
): string[] {
  const rootIndent = detectRootIndent(yamlLines);
  const pad = " ".repeat(rootIndent);
  const { nextNonBlank } = precomputeNextLineLookups(yamlLines);
  const out: string[] = [];
  let sawVersion = false;
  let sawVersionLabel = false;
  let sawArchived = false;
  let sawUpdated = false;
  let sawArchiveNote = false;
  let sawMergedInto = false;
  let sawRestoreNote = false;
  let minInsertIdx = 0;
  let afterDocEnd = false;
  let sawNonHeader = false;

  for (let i = 0; i < yamlLines.length; i += 1) {
    const line = yamlLines[i]!;
    const trimmed = line.trim();
    if (!afterDocEnd && DOC_END_COL0_RE.test(line)) {
      afterDocEnd = true;
      sawNonHeader = true;
      out.push(line);
      continue;
    }
    if (afterDocEnd) {
      out.push(line);
      continue;
    }
    if (!sawNonHeader && DOC_START_COL0_RE.test(line)) {
      out.push(line);
      minInsertIdx = out.length;
      sawNonHeader = true;
      continue;
    }
    if (trimmed !== "" && !trimmed.startsWith("#")) {
      sawNonHeader = true;
    }

    const indent = countLeadingSpaces(line);
    const kv =
      trimmed !== "" && !trimmed.startsWith("#") && indent === rootIndent && line[indent] !== "\t"
        ? splitYamlKeyValue(line.slice(rootIndent))
        : null;
    const key = kv?.key;
    if (
      key === "base_version" ||
      key === "version_label" ||
      key === "archived" ||
      key === "updated_at" ||
      (key === "archive_note" && updates.archiveNote !== undefined) ||
      (key === "merged_into" && updates.mergedInto !== undefined) ||
      (key === "restore_note" && updates.restoreNote !== undefined)
    ) {
      if (key === "base_version" && !sawVersion) {
        out.push(`${pad}base_version: ${updates.baseVersion}`);
        sawVersion = true;
      } else if (key === "version_label" && !sawVersionLabel) {
        out.push(`${pad}version_label: ${JSON.stringify(updates.versionLabel)}`);
        sawVersionLabel = true;
      } else if (key === "archived" && !sawArchived) {
        out.push(`${pad}archived: ${updates.archived ? "true" : "false"}`);
        sawArchived = true;
      } else if (key === "updated_at" && !sawUpdated) {
        out.push(`${pad}updated_at: ${JSON.stringify(updates.updatedAt)}`);
        sawUpdated = true;
      } else if (key === "archive_note" && !sawArchiveNote) {
        if (typeof updates.archiveNote === "string") {
          out.push(`${pad}archive_note: ${JSON.stringify(updates.archiveNote)}`);
        }
        sawArchiveNote = true;
      } else if (key === "merged_into" && !sawMergedInto) {
        if (typeof updates.mergedInto === "string") {
          out.push(`${pad}merged_into: ${JSON.stringify(updates.mergedInto)}`);
        }
        sawMergedInto = true;
      } else if (key === "restore_note" && !sawRestoreNote) {
        if (typeof updates.restoreNote === "string") {
          out.push(`${pad}restore_note: ${JSON.stringify(updates.restoreNote)}`);
        }
        sawRestoreNote = true;
      }
      while (i + 1 < yamlLines.length) {
        const nextLine = yamlLines[i + 1]!;
        if (nextLine.trim() === "") {
          const ahead = nextNonBlank[i + 1]!;
          if (ahead >= 0 && !yamlLines[ahead]!.trim().startsWith("#") && isDeeperIndent(yamlLines[ahead]!, rootIndent)) {
            i += 1;
            continue;
          }
          break;
        }
        if (isDeeperIndent(nextLine, rootIndent)) {
          i += 1;
          continue;
        }
        break;
      }
      continue;
    }
    out.push(line);
  }

  const missing: string[] = [];
  if (!sawVersion) missing.push(`${pad}base_version: ${updates.baseVersion}`);
  if (!sawVersionLabel) missing.push(`${pad}version_label: ${JSON.stringify(updates.versionLabel)}`);
  if (!sawArchived) missing.push(`${pad}archived: ${updates.archived ? "true" : "false"}`);
  if (!sawUpdated) missing.push(`${pad}updated_at: ${JSON.stringify(updates.updatedAt)}`);
  if (!sawArchiveNote && typeof updates.archiveNote === "string") {
    missing.push(`${pad}archive_note: ${JSON.stringify(updates.archiveNote)}`);
  }
  if (!sawMergedInto && typeof updates.mergedInto === "string") {
    missing.push(`${pad}merged_into: ${JSON.stringify(updates.mergedInto)}`);
  }
  if (!sawRestoreNote && typeof updates.restoreNote === "string") {
    missing.push(`${pad}restore_note: ${JSON.stringify(updates.restoreNote)}`);
  }

  if (missing.length > 0) {
    const contentIdx = out.findIndex((line, idx) => {
      if (idx < minInsertIdx) return false;
      const indent = countLeadingSpaces(line);
      if (indent !== rootIndent || line[indent] === "\t") return false;
      const kv = splitYamlKeyValue(line.slice(rootIndent));
      return kv?.key === "content";
    });
    const docEndIdx = out.findIndex(
      (line, idx) => idx >= minInsertIdx && DOC_END_COL0_RE.test(line),
    );
    const insertAt =
      contentIdx >= 0 ? contentIdx : docEndIdx >= 0 ? docEndIdx : Math.max(minInsertIdx, out.length);
    out.splice(insertAt, 0, ...missing);
  }
  return out;
}

function patchYamlDocumentStatus(
  rawYaml: string,
  updates: YamlStatusUpdates,
): { ok: true; text: string } | { ok: false } {
  const withoutBom = rawYaml.startsWith(UTF8_BOM) ? rawYaml.slice(1) : rawYaml;
  const normalized = withoutBom.replace(/\r\n/g, "\n");
  if (isFlowRootYaml(normalized)) {
    const parsed = parsePlaybookYamlWithError(normalized);
    if (!parsed.ok) return { ok: false };
    const merged: Record<string, unknown> = {};
    for (const key of Object.keys(parsed.value)) {
      Object.defineProperty(merged, key, {
        value: parsed.value[key],
        writable: true,
        enumerable: true,
        configurable: true,
      });
    }
    Object.defineProperty(merged, "base_version", {
      value: updates.baseVersion,
      writable: true,
      enumerable: true,
      configurable: true,
    });
    Object.defineProperty(merged, "version_label", {
      value: updates.versionLabel,
      writable: true,
      enumerable: true,
      configurable: true,
    });
    Object.defineProperty(merged, "archived", {
      value: updates.archived,
      writable: true,
      enumerable: true,
      configurable: true,
    });
    Object.defineProperty(merged, "updated_at", {
      value: updates.updatedAt,
      writable: true,
      enumerable: true,
      configurable: true,
    });
    for (const [key, value] of [
      ["archive_note", updates.archiveNote],
      ["merged_into", updates.mergedInto],
      ["restore_note", updates.restoreNote],
    ] as const) {
      if (value === undefined) continue;
      if (value === null) {
        delete merged[key];
      } else {
        Object.defineProperty(merged, key, { value, writable: true, enumerable: true, configurable: true });
      }
    }
    const jsonText = JSON.stringify(merged, null, 2)
      .replace(/\u2028/g, "\\u2028")
      .replace(/\u2029/g, "\\u2029");
    return { ok: true, text: `${jsonText}\n` };
  }

  const lines =
    normalized.length === 0
      ? []
      : normalized.endsWith("\n")
        ? normalized.slice(0, -1).split("\n")
        : normalized.split("\n");
  const patched = patchYamlStatusLines(lines, updates);
  return { ok: true, text: `${patched.join("\n")}\n` };
}

function patchRawStatusFields(
  rawText: string,
  ext: string,
  updates: YamlStatusUpdates,
): { ok: true; text: string } | { ok: false } {
  if (ext === ".md") {
    const split = splitMarkdownFrontmatter(rawText);
    const bomPrefix = split.hasBom ? UTF8_BOM : "";
    const patched = patchYamlDocumentStatus(split.hasFrontmatter ? split.frontmatterRaw : "", updates);
    if (!patched.ok) return { ok: false };
    const fmText = patched.text.replace(/\n$/, "");
    const suffix = split.bodyRaw.endsWith("\n") ? split.bodyRaw : `${split.bodyRaw}\n`;
    if (split.hasFrontmatter) {
      return { ok: true, text: `${bomPrefix}---\n${fmText}\n---\n${suffix}` };
    }
    return { ok: true, text: `${bomPrefix}---\n${fmText}\n---\n\n${suffix}` };
  }

  const hasBom = rawText.startsWith(UTF8_BOM);
  const patched = patchYamlDocumentStatus(rawText, updates);
  if (!patched.ok) return { ok: false };
  return { ok: true, text: `${hasBom ? UTF8_BOM : ""}${patched.text}` };
}

function checkUnknownKeys(
  obj: Record<string, unknown>,
  allowed: ReadonlySet<string>,
  pathPrefix: string,
  issues: PlaybookValidationIssue[],
): void {
  for (const key of Object.keys(obj)) {
    if (!allowed.has(key)) {
      issues.push({
        severity: "error",
        code: "UNKNOWN_FIELD",
        path: `${pathPrefix}.${key}`,
        message: `Unknown field "${key}" inside ${pathPrefix} would be dropped if overwritten; edit or remove it manually before evolving.`,
      });
    }
  }
}

function strictStrList(
  obj: Record<string, unknown>,
  key: string,
  path: string,
  issues: PlaybookValidationIssue[],
): string[] {
  const v = obj[key];
  if (v === undefined || v === null) return [];
  if (typeof v === "string") {
    const trimmed = v.trim();
    if (!trimmed) {
      issues.push({
        severity: "error",
        code: "INVALID_VALUE",
        path,
        message: `${path} must not be empty.`,
      });
      return [];
    }
    return [trimmed];
  }
  if (!Array.isArray(v)) {
    issues.push({
      severity: "error",
      code: "INVALID_TYPE",
      path,
      message: `${path} must be an array of strings.`,
    });
    return [];
  }
  const out: string[] = [];
  v.forEach((item, idx) => {
    if (typeof item !== "string") {
      issues.push({
        severity: "error",
        code: "INVALID_TYPE",
        path: `${path}[${idx}]`,
        message: `Item in ${path} must be a string, not ${Array.isArray(item) ? "array" : typeof item}.`,
      });
      return;
    }
    const trimmed = item.trim();
    if (!trimmed) {
      issues.push({
        severity: "error",
        code: "INVALID_VALUE",
        path: `${path}[${idx}]`,
        message: `Item in ${path} must not be empty.`,
      });
      return;
    }
    out.push(trimmed);
  });
  return out;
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
  if (checkIssues && nested) {
    checkUnknownKeys(nested, KNOWN_APPLIES_TO_KEYS, "applies_to", coercionIssues);
  }
  const out: PlaybookAppliesTo = {};

  const markets = checkIssues
    ? strictStrList(src, "markets", "applies_to.markets", coercionIssues)
    : strList(src, "markets");
  if (markets.length) out.markets = markets;

  const languages = checkIssues
    ? strictStrList(src, "languages", "applies_to.languages", coercionIssues)
    : strList(src, "languages");
  if (languages.length) out.languages = languages;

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
      message: `Invalid entry_kind "${String(rawEntryKind)}"; allowed values: tactic, claim_check.`,
    });
  }

  const rawStatus = rawContent.knowledge_status;
  const knowledgeStatus: PlaybookContent["knowledge_status"] =
    typeof rawStatus === "string" && VALID_KNOWLEDGE_STATUSES.has(rawStatus)
      ? (rawStatus as PlaybookContent["knowledge_status"])
      : "idea";
  if (rawStatus !== undefined && (typeof rawStatus !== "string" || !VALID_KNOWLEDGE_STATUSES.has(rawStatus))) {
    coercionIssues.push({
      severity: "error",
      code: "INVALID_ENUM",
      path: "content.knowledge_status",
      message: `Invalid knowledge_status "${String(rawStatus)}"; allowed values: ${PLAYBOOK_KNOWLEDGE_STATUSES.join(", ")}.`,
    });
  }

  const requiresClassification = knowledgeStatus === "proven";

  const tags: string[] = [];
  if (rawContent.tags !== undefined && rawContent.tags !== null && !Array.isArray(rawContent.tags)) {
    coercionIssues.push({
      severity: "error",
      code: "INVALID_TYPE",
      path: "content.tags",
      message: "content.tags must be an array of 1 to 3 tag slugs.",
    });
  } else if (Array.isArray(rawContent.tags)) {
    rawContent.tags.forEach((item, idx) => {
      if (typeof item !== "string") {
        coercionIssues.push({
          severity: "error",
          code: "INVALID_TYPE",
          path: `content.tags[${idx}]`,
          message: "Tag must be a string.",
        });
        return;
      }
      const norm = normalizePlaybookTagId(item);
      if (!norm) {
        coercionIssues.push({
          severity: "error",
          code: "INVALID_VALUE",
          path: `content.tags[${idx}]`,
          message: `Invalid tag slug "${item}".`,
        });
        return;
      }
      if (!tags.includes(norm)) {
        if (tags.length >= 3) {
          coercionIssues.push({
            severity: "error",
            code: "INVALID_VALUE",
            path: `content.tags[${idx}]`,
            message: "At most 3 tags are allowed.",
          });
          return;
        }
        tags.push(norm);
      }
    });
  }
  if (tags.length === 0 && requiresClassification) {
    coercionIssues.push({
      severity: "error",
      code: "REQUIRED_FIELD",
      path: "content.tags",
      message: "content.tags requires at least 1 valid tag slug for proven playbooks.",
    });
  }

  let conditions: PlaybookConditions | undefined;
  const conditionsRaw = asRecord(rawContent.conditions);
  if (rawContent.conditions !== undefined && rawContent.conditions !== null && !conditionsRaw) {
    coercionIssues.push({
      severity: "error",
      code: "INVALID_TYPE",
      path: "content.conditions",
      message: "content.conditions must be an object.",
    });
  } else if (conditionsRaw) {
    checkUnknownKeys(conditionsRaw, KNOWN_CONDITIONS_KEYS, "content.conditions", coercionIssues);
    const condOut: PlaybookConditions = {};
    const coerceCond = <T extends string>(
      key: keyof PlaybookConditions,
      normalizer: (raw: string) => T | null,
    ) => {
      const val = conditionsRaw[key];
      if (val === undefined || val === null || (typeof val === "string" && !val.trim())) return;
      if (typeof val !== "string") {
        coercionIssues.push({
          severity: "error",
          code: "INVALID_TYPE",
          path: `content.conditions.${key}`,
          message: `content.conditions.${key} must be a string or null.`,
        });
        return;
      }
      const norm = normalizer(val);
      if (!norm) {
        coercionIssues.push({
          severity: "error",
          code: "INVALID_VOCABULARY_TERM",
          path: `content.conditions.${key}`,
          message: `Unknown ${key} "${val}".`,
        });
        return;
      }
      (condOut as Record<string, string>)[key] = norm;
    };
    coerceCond("budget", normalizePlaybookBudgetCondition);
    coerceCond("cadence", normalizePlaybookCadenceCondition);
    coerceCond("team_size", normalizePlaybookTeamSizeCondition);
    coerceCond("time_to_results", normalizePlaybookTimeToResultsCondition);
    if (Object.keys(condOut).length > 0) conditions = condOut;
  }

  const checkOptionalStr = (val: unknown, path: string): string | undefined => {
    if (val === undefined || val === null) return undefined;
    if (typeof val !== "string") {
      coercionIssues.push({
        severity: "error",
        code: "INVALID_TYPE",
        path,
        message: `${path} must be a string.`,
      });
      return undefined;
    }
    const trimmed = val.trim();
    return trimmed ? trimmed : undefined;
  };

  const atAGlanceRaw = asRecord(rawContent.at_a_glance);
  let atAGlance: PlaybookContent["at_a_glance"];
  if (rawContent.at_a_glance !== undefined && rawContent.at_a_glance !== null && !atAGlanceRaw) {
    coercionIssues.push({
      severity: "error",
      code: "INVALID_TYPE",
      path: "content.at_a_glance",
      message: "content.at_a_glance must be an object.",
    });
  } else if (atAGlanceRaw) {
    checkUnknownKeys(atAGlanceRaw, KNOWN_AT_A_GLANCE_KEYS, "content.at_a_glance", coercionIssues);
    const bestFor = checkOptionalStr(atAGlanceRaw.best_for, "content.at_a_glance.best_for") ?? "";
    const skipIf = checkOptionalStr(atAGlanceRaw.skip_if, "content.at_a_glance.skip_if");
    atAGlance = {
      best_for: bestFor,
      ...(skipIf ? { skip_if: skipIf } : {}),
    };
  }

  const whyItWorks = strictStrList(rawContent, "why_it_works", "content.why_it_works", coercionIssues);

  const analysisRaw = asRecord(rawContent.analysis);
  let analysis: PlaybookContent["analysis"];
  if (rawContent.analysis !== undefined && rawContent.analysis !== null && !analysisRaw) {
    coercionIssues.push({
      severity: "error",
      code: "INVALID_TYPE",
      path: "content.analysis",
      message: "content.analysis must be an object.",
    });
  } else if (analysisRaw) {
    checkUnknownKeys(analysisRaw, KNOWN_ANALYSIS_KEYS, "content.analysis", coercionIssues);
    const mechanism = checkOptionalStr(analysisRaw.mechanism, "content.analysis.mechanism");
    const assumptions = strictStrList(analysisRaw, "assumptions", "content.analysis.assumptions", coercionIssues);
    if (mechanism || assumptions.length > 0) analysis = { ...(mechanism ? { mechanism } : {}), assumptions };
  }

  const collectQuotes = (rawField: unknown, fieldPath: string): PlaybookQuote[] => {
    if (rawField === undefined || rawField === null) return [];
    if (!Array.isArray(rawField)) {
      coercionIssues.push({
        severity: "error",
        code: "INVALID_TYPE",
        path: fieldPath,
        message: `${fieldPath} must be an array of { ref, text, from_image? } objects.`,
      });
      return [];
    }
    const out: PlaybookQuote[] = [];
    rawField.forEach((entry, idx) => {
      const obj = asRecord(entry);
      const itemPath = `${fieldPath}[${idx}]`;
      if (!obj) {
        coercionIssues.push({
          severity: "error",
          code: "INVALID_TYPE",
          path: itemPath,
          message: "Each quote must be an object.",
        });
        return;
      }
      checkUnknownKeys(obj, KNOWN_QUOTE_KEYS, itemPath, coercionIssues);
      const ref = checkOptionalStr(obj.ref, `${itemPath}.ref`) ?? "";
      const text = checkOptionalStr(obj.text, `${itemPath}.text`) ?? "";
      if (obj.from_image !== undefined && obj.from_image !== null && typeof obj.from_image !== "boolean") {
        coercionIssues.push({
          severity: "error",
          code: "INVALID_TYPE",
          path: `${itemPath}.from_image`,
          message: `${itemPath}.from_image must be a boolean.`,
        });
      }
      out.push({
        ref,
        text,
        ...(obj.from_image === true ? { from_image: true } : {}),
      });
    });
    return out;
  };

  const whyItWorksQuotes = collectQuotes(rawContent.why_it_works_quotes, "content.why_it_works_quotes");

  let flow: PlaybookFlowStep[] | undefined;
  if (rawContent.flow !== undefined && rawContent.flow !== null && !Array.isArray(rawContent.flow)) {
    coercionIssues.push({
      severity: "error",
      code: "INVALID_TYPE",
      path: "content.flow",
      message: "content.flow must be an array of { label, sub? } objects.",
    });
  } else if (Array.isArray(rawContent.flow) && rawContent.flow.length > 0) {
    const parsedFlow: PlaybookFlowStep[] = [];
    rawContent.flow.forEach((entry, idx) => {
      const obj = asRecord(entry);
      const itemPath = `content.flow[${idx}]`;
      if (!obj) {
        coercionIssues.push({ severity: "error", code: "INVALID_TYPE", path: itemPath, message: "Each flow step must be an object." });
        return;
      }
      checkUnknownKeys(obj, KNOWN_FLOW_STEP_KEYS, itemPath, coercionIssues);
      const label = checkOptionalStr(obj.label, `${itemPath}.label`) ?? "";
      const sub = checkOptionalStr(obj.sub, `${itemPath}.sub`);
      if (!label) {
        coercionIssues.push({
          severity: "error",
          code: "REQUIRED_FIELD",
          path: `${itemPath}.label`,
          message: "Flow step label is required.",
        });
      }
      parsedFlow.push({ label, ...(sub ? { sub } : {}) });
    });
    if (parsedFlow.length > 0) flow = parsedFlow;
  }

  const collectObjectArray = <T>(
    rawField: unknown,
    fieldPath: string,
    allowedKeys: ReadonlySet<string>,
    perItemCheck?: (obj: Record<string, unknown>, itemPath: string) => void,
  ): T[] => {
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
      const rec = asRecord(entry);
      if (!rec) {
        coercionIssues.push({
          severity: "error",
          code: "INVALID_TYPE",
          path: `${fieldPath}[${idx}]`,
          message: "Each entry must be an object.",
        });
        return;
      }
      const itemPath = `${fieldPath}[${idx}]`;
      checkUnknownKeys(rec, allowedKeys, itemPath, coercionIssues);
      perItemCheck?.(rec, itemPath);
      items.push(rec as T);
    });
    return items;
  };

  const options = collectObjectArray<PlaybookOption>(
    rawContent.options,
    "content.options",
    KNOWN_OPTION_KEYS,
    (obj, itemPath) => {
      for (const key of KNOWN_OPTION_KEYS) checkOptionalStr(obj[key], `${itemPath}.${key}`);
    },
  );
  const proof = collectObjectArray<PlaybookContent["proof"][number]>(
    rawContent.proof,
    "content.proof",
    KNOWN_PROOF_KEYS,
    (obj, itemPath) => {
      checkOptionalStr(obj.subject, `${itemPath}.subject`);
      checkOptionalStr(obj.product, `${itemPath}.product`);
      checkOptionalStr(obj.option, `${itemPath}.option`);
      checkOptionalStr(obj.metric, `${itemPath}.metric`);
      checkOptionalStr(obj.takeaway, `${itemPath}.takeaway`);
      checkOptionalStr(obj.host, `${itemPath}.host`);
      checkOptionalStr(obj.when, `${itemPath}.when`);
      checkOptionalStr(obj.caveat, `${itemPath}.caveat`);
      if (obj.quotes !== undefined && obj.quotes !== null) {
        obj.quotes = collectQuotes(obj.quotes, `${itemPath}.quotes`);
      }
      checkOptionalStr(obj.verified_at, `${itemPath}.verified_at`);
      const ds = strictStrList(obj, "data_sources", `${itemPath}.data_sources`, coercionIssues);
      if (obj.data_sources !== undefined && !Array.isArray(obj.data_sources)) {
        obj.data_sources = ds;
      }
    },
  );

  let comparisonTable: PlaybookComparisonTable | undefined;
  const compRaw = asRecord(rawContent.comparison_table);
  if (rawContent.comparison_table !== undefined && rawContent.comparison_table !== null && !compRaw) {
    coercionIssues.push({
      severity: "error",
      code: "INVALID_TYPE",
      path: "content.comparison_table",
      message: "content.comparison_table must be an object.",
    });
  } else if (compRaw) {
    checkUnknownKeys(compRaw, KNOWN_COMPARISON_TABLE_KEYS, "content.comparison_table", coercionIssues);
    const caption = checkOptionalStr(compRaw.caption, "content.comparison_table.caption");
    const columns = strictStrList(compRaw, "columns", "content.comparison_table.columns", coercionIssues);
    const rows: PlaybookComparisonTableRow[] = [];
    if (!Array.isArray(compRaw.rows)) {
      coercionIssues.push({
        severity: "error",
        code: "INVALID_TYPE",
        path: "content.comparison_table.rows",
        message: "content.comparison_table.rows must be an array of row objects.",
      });
    } else {
      compRaw.rows.forEach((rawRow, rIdx) => {
        const obj = asRecord(rawRow);
        const rp = `content.comparison_table.rows[${rIdx}]`;
        if (!obj) {
          coercionIssues.push({ severity: "error", code: "INVALID_TYPE", path: rp, message: "Each comparison_table row must be an object." });
          return;
        }
        checkUnknownKeys(obj, KNOWN_COMPARISON_ROW_KEYS, rp, coercionIssues);
        const cells = strictStrList(obj, "cells", `${rp}.cells`, coercionIssues);
        rows.push({ cells });
      });
    }
    const tableQuotes = collectQuotes(compRaw.quotes, "content.comparison_table.quotes");
    comparisonTable = {
      ...(caption ? { caption } : {}),
      columns,
      rows,
      ...(tableQuotes.length > 0 ? { quotes: tableQuotes } : {}),
    };
  }

  const howToRaw = asRecord(rawContent.how_to);
  if (rawContent.how_to !== undefined && rawContent.how_to !== null && !howToRaw) {
    coercionIssues.push({
      severity: "error",
      code: "INVALID_TYPE",
      path: "content.how_to",
      message: "content.how_to must be an object.",
    });
  }
  const howToObj = howToRaw ?? {};
  if (howToRaw) {
    checkUnknownKeys(howToRaw, KNOWN_HOW_TO_KEYS, "content.how_to", coercionIssues);
  }
  const prerequisites = checkOptionalStr(howToObj.prerequisites, "content.how_to.prerequisites");

  const collectExamples = (raw: unknown, fieldPath: string) =>
    collectObjectArray<PlaybookExampleArtifact>(raw, fieldPath, KNOWN_EXAMPLE_KEYS, (obj, itemPath) => {
      for (const key of KNOWN_EXAMPLE_KEYS) checkOptionalStr(obj[key], `${itemPath}.${key}`);
    });

  const steps: PlaybookContent["how_to"]["steps"] = [];
  if (howToObj.steps !== undefined && howToObj.steps !== null && !Array.isArray(howToObj.steps)) {
    coercionIssues.push({
      severity: "error",
      code: "INVALID_TYPE",
      path: "content.how_to.steps",
      message: "content.how_to.steps must be an array of { title, detail? } objects.",
    });
  } else if (Array.isArray(howToObj.steps)) {
    howToObj.steps.forEach((s, idx) => {
      const obj = asRecord(s);
      const itemPath = `content.how_to.steps[${idx}]`;
      if (!obj) {
        coercionIssues.push({
          severity: "error",
          code: "INVALID_TYPE",
          path: itemPath,
          message: "Each step must be an object with a title and an optional detail.",
        });
        return;
      }
      checkUnknownKeys(obj, KNOWN_STEP_KEYS, itemPath, coercionIssues);
      const id = checkOptionalStr(obj.id, `${itemPath}.id`);
      const title = checkOptionalStr(obj.title, `${itemPath}.title`);
      const detail = checkOptionalStr(obj.detail, `${itemPath}.detail`);
      const caution = checkOptionalStr(obj.caution, `${itemPath}.caution`);
      const examples = collectExamples(obj.examples, `${itemPath}.examples`);
      if (!title) {
        coercionIssues.push({
          severity: "error",
          code: "REQUIRED_FIELD",
          path: itemPath,
          message: "Each step requires a non-empty title.",
        });
        return;
      }
      steps.push({
        ...(id ? { id } : {}),
        title,
        ...(detail ? { detail } : {}),
        ...(caution ? { caution } : {}),
        ...(examples.length > 0 ? { examples } : {}),
      });
    });
  }

  const sources: PlaybookContent["sources"] = [];
  if (rawContent.sources !== undefined && rawContent.sources !== null && !Array.isArray(rawContent.sources)) {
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
      const srcPath = `content.sources[${idx}]`;
      checkUnknownKeys(obj, KNOWN_SOURCE_KEYS, srcPath, coercionIssues);
      checkOptionalStr(obj.locator, `${srcPath}.locator`);
      checkOptionalStr(obj.date_note, `${srcPath}.date_note`);
      checkOptionalStr(obj.note, `${srcPath}.note`);
      const sanitized: Record<string, unknown> = { ...obj };
      if (obj.url !== undefined && obj.url !== null && typeof obj.url !== "string") {
        coercionIssues.push({
          severity: "error",
          code: "INVALID_TYPE",
          path: `${srcPath}.url`,
          message: "Source url must be an http(s) URL string or null.",
        });
        sanitized.url = null;
      }
      sources.push(sanitized as unknown as PlaybookContent["sources"][number]);
    });
  }

  const claimVerdictRaw = asRecord(rawContent.claim_verdict);
  if (rawContent.claim_verdict !== undefined && rawContent.claim_verdict !== null && !claimVerdictRaw) {
    coercionIssues.push({
      severity: "error",
      code: "INVALID_TYPE",
      path: "content.claim_verdict",
      message: "content.claim_verdict must be an object.",
    });
  } else if (claimVerdictRaw) {
    checkUnknownKeys(claimVerdictRaw, KNOWN_CLAIM_VERDICT_KEYS, "content.claim_verdict", coercionIssues);
  }

  const conflicts = collectObjectArray<PlaybookContent["conflicts"][number]>(
    rawContent.conflicts,
    "content.conflicts",
    KNOWN_CONFLICT_KEYS,
    (obj, itemPath) => {
      if (obj.side_a_quotes !== undefined && obj.side_a_quotes !== null) {
        obj.side_a_quotes = collectQuotes(obj.side_a_quotes, `${itemPath}.side_a_quotes`);
      }
      if (obj.side_b_quotes !== undefined && obj.side_b_quotes !== null) {
        obj.side_b_quotes = collectQuotes(obj.side_b_quotes, `${itemPath}.side_b_quotes`);
      }
    },
  );
  const related = collectObjectArray<PlaybookContent["related"][number]>(
    rawContent.related,
    "content.related",
    KNOWN_RELATED_KEYS,
  );
  const history = collectObjectArray<PlaybookContent["history"][number]>(
    rawContent.history,
    "content.history",
    KNOWN_HISTORY_KEYS,
  );

  const supersededRaw = asRecord(rawContent.superseded);
  if (rawContent.superseded !== undefined && rawContent.superseded !== null && !supersededRaw) {
    coercionIssues.push({
      severity: "error",
      code: "INVALID_TYPE",
      path: "content.superseded",
      message: "content.superseded must be an object.",
    });
  } else if (supersededRaw) {
    checkUnknownKeys(supersededRaw, KNOWN_SUPERSEDED_KEYS, "content.superseded", coercionIssues);
    if (supersededRaw.by !== undefined && supersededRaw.by !== null && typeof supersededRaw.by !== "string") {
      coercionIssues.push({
        severity: "error",
        code: "INVALID_TYPE",
        path: "content.superseded.by",
        message: "content.superseded.by must be a string.",
      });
    }
  }
  const upstreamRaw = asRecord(rawContent.upstream);
  if (rawContent.upstream !== undefined && rawContent.upstream !== null && !upstreamRaw) {
    coercionIssues.push({
      severity: "error",
      code: "INVALID_TYPE",
      path: "content.upstream",
      message: "content.upstream must be an object.",
    });
  } else if (upstreamRaw) {
    checkUnknownKeys(upstreamRaw, KNOWN_UPSTREAM_KEYS, "content.upstream", coercionIssues);
  }
  const officialRelationsRaw = rawContent.official_relations;
  if (Array.isArray(officialRelationsRaw)) {
    officialRelationsRaw.forEach((item, index) => {
      const rec = asRecord(item);
      if (rec) {
        checkUnknownKeys(rec, KNOWN_OFFICIAL_RELATION_KEYS, `content.official_relations[${index}]`, coercionIssues);
      }
    });
  } else if (officialRelationsRaw !== undefined && officialRelationsRaw !== null) {
    coercionIssues.push({
      severity: "error",
      code: "INVALID_TYPE",
      path: "content.official_relations",
      message: "content.official_relations must be a list.",
    });
  }
  const basis = checkOptionalStr(rawContent.basis, "content.basis");
  const notes = checkOptionalStr(rawContent.notes, "content.notes");

  const claimVerdict = claimVerdictRaw as PlaybookContent["claim_verdict"] | null;
  const superseded = supersededRaw as PlaybookContent["superseded"] | null;
  const upstream = upstreamRaw as PlaybookContent["upstream"] | null;

  return {
    content: {
      entry_kind: entryKind,
      knowledge_status: knowledgeStatus,
      tags,
      ...(conditions ? { conditions } : {}),
      ...(atAGlance ? { at_a_glance: atAGlance } : {}),
      ...(basis ? { basis } : {}),
      why_it_works: whyItWorks,
      ...(whyItWorksQuotes.length > 0 ? { why_it_works_quotes: whyItWorksQuotes } : {}),
      ...(analysis ? { analysis } : {}),
      ...(flow ? { flow } : {}),
      ...(options.length > 0 ? { options } : {}),
      proof,
      ...(comparisonTable ? { comparison_table: comparisonTable } : {}),
      how_to: {
        ...(prerequisites ? { prerequisites } : {}),
        steps,
      },
      sources,
      ...(claimVerdict ? { claim_verdict: claimVerdict } : {}),
      conflicts,
      ...(superseded ? { superseded } : {}),
      ...(upstream ? { upstream } : {}),
      ...(Array.isArray(officialRelationsRaw)
        ? { official_relations: officialRelationsRaw as NonNullable<PlaybookContent["official_relations"]> }
        : {}),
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
  const rawTags = strList(meta, "tags");
  const tags: string[] = [];
  for (const candidate of rawTags) {
    const norm = normalizePlaybookTagId(candidate);
    if (norm && !tags.includes(norm)) {
      tags.push(norm);
      if (tags.length >= 3) break;
    }
  }

  const prereqs = strList(meta, "prerequisites");
  const steps = strList(meta, "steps").map((detail, idx) => ({
    title: `Step ${idx + 1}`,
    detail,
  }));
  const risks = strList(meta, "risks");

  const rawParagraph =
    body
      .replace(/\r\n/g, "\n")
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .find((p) => p && !p.startsWith("#") && !p.startsWith("---"))
      ?.replace(/\s+/g, " ") ?? "";
  const firstParagraph = sliceByCodePoints(rawParagraph, 400);
  const dayIso = dateIso.slice(0, 10);

  const looseConditions: PlaybookConditions = {};
  const condMeta = asRecord(meta.conditions);
  const rawBudget = condMeta?.budget ?? meta.budget;
  const rawCadence = condMeta?.cadence ?? meta.cadence;
  const rawTeamSize = condMeta?.team_size ?? meta.team_size;
  const rawTime = condMeta?.time_to_results ?? meta.time_to_results;
  const normBudget = typeof rawBudget === "string" ? normalizePlaybookBudgetCondition(rawBudget) : null;
  const normCadence = typeof rawCadence === "string" ? normalizePlaybookCadenceCondition(rawCadence) : null;
  const normTeam = typeof rawTeamSize === "string" ? normalizePlaybookTeamSizeCondition(rawTeamSize) : null;
  const normTime = typeof rawTime === "string" ? normalizePlaybookTimeToResultsCondition(rawTime) : null;
  if (normBudget) looseConditions.budget = normBudget;
  if (normCadence) looseConditions.cadence = normCadence;
  if (normTeam) looseConditions.team_size = normTeam;
  if (normTime) looseConditions.time_to_results = normTime;

  return {
    entry_kind: "tactic",
    knowledge_status: "idea",
    tags,
    ...(Object.keys(looseConditions).length > 0 ? { conditions: looseConditions } : {}),
    why_it_works: [],
    proof: [],
    how_to: {
      ...(prereqs.length > 0 ? { prerequisites: prereqs.join("; ") } : {}),
      steps,
    },
    sources: [
      {
        ref: "R1",
        title,
        author: "Local author",
        publisher: "Local playbooks directory",
        url: null,
        locator: `Local file: ${fileName}`,
        origin: "first_party_internal",
        published_at: null,
        date_note: "Imported from local file without explicit publication date.",
        verified_at: dayIso,
        note: "Unstructured local note imported as an idea; distill it and check its sources before raising the status.",
      },
    ],
    conflicts: [],
    related: [],
    history: [
      {
        at: dayIso,
        action: "NEW",
        summary: "Imported local note as an idea.",
      },
    ],
    // The page shows the note as written until it is distilled into the other sections.
    notes: [body.trim() || title, ...(risks.length > 0 ? [risks.map((risk) => `- ${risk}`).join("\n")] : [])].join("\n\n"),
  };
}

interface ParsedLocalRecord {
  basenameId: string;
  fileName: string;
  ext: string;
  realPath: string;
  privatePlaybookId: string;
  title: string;
  customTags: string[];
  summary: string;
  appliesTo: PlaybookAppliesTo;
  content: PlaybookContent;
  baseVersion: number;
  /** Version label from the file header, or the label worked out for a file written before labels were stored. */
  versionLabel: string;
  archived: boolean;
  /** Why the entry was archived, kept in the file header. */
  archiveNote: string | null;
  /** Official playbook the entry was merged into when it was archived. */
  mergedInto: string | null;
  /** Why the entry was last restored, kept in the file header until it is archived again. */
  restoreNote: string | null;
  importKey: string | null;
  updatedAt: string;
  bodyMarkdown: string;
  diskMarkdownBody: string;
  rawText: string;
  isLooseMarkdown: boolean;
  extraFrontmatterLines: string[];
  parseError: string | null;
  coercionIssues: PlaybookValidationIssue[];
}

interface LocalStoredRevision extends StoredPrivatePlaybookRevision {
  raw_text?: string;
  is_loose_markdown?: boolean;
  preserved_hand_edited_body?: boolean;
}

/** A stored version label in its canonical form, or null when it is missing or not a label. */
function storedVersionLabel(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const parts = parsePlaybookVersionLabel(value.trim());
  return parts ? formatPlaybookVersionLabel(parts) : null;
}

function normalizeMarkdownBody(md: string): string {
  return md.replace(/\r\n/g, "\n").trim();
}

function extractCanonicalBodyAfterHeader(md: string): string | null {
  const norm = normalizeMarkdownBody(md);
  const match =
    /^# [^\n]+\n\n(?:(?!> \*\*Tags:\*\*)(?!## )[^\n]+\n\n)?> \*\*Tags:\*\* [^\n]+(?:\n\n([\s\S]*))?$/.exec(
      norm,
    );
  if (!match) return null;
  return (match[1] ?? "").trim();
}

function buildHandEditedMarkdownConflictMessage(): string {
  return "The Markdown body on disk was hand-edited and differs from the structured YAML frontmatter. Read body_markdown via get_my_playbooks, fold or migrate your edits, confirm with the user, and retry evolve with reconcile_markdown_sha256 set to the SHA-256 hex digest of body_markdown.";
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
  const withoutBom = rawText.startsWith(UTF8_BOM) ? rawText.slice(1) : rawText;
  const normalized = withoutBom.replace(/\r\n/g, "\n").trim();
  let meta: Record<string, unknown> = {};
  let markdownBody = "";
  let extraFrontmatterLines: string[] = [];
  let parseError: string | null = null;

  if (ext === ".md") {
    const split = splitMarkdownFrontmatter(rawText);
    markdownBody = split.bodyTrimmed;
    if (split.hasFrontmatter && split.frontmatterRaw.trim().length > 0) {
      const parsed = parsePlaybookYamlWithError(split.frontmatterRaw);
      if (parsed.ok) {
        meta = parsed.value;
        extraFrontmatterLines = extractExtraTopLevelLines(split.frontmatterRaw, meta);
      } else {
        parseError = `Failed to parse YAML frontmatter: ${parsed.error}`;
      }
    }
  } else {
    if (normalized.length > 0) {
      const parsed = parsePlaybookYamlWithError(withoutBom);
      if (parsed.ok) {
        meta = parsed.value;
        extraFrontmatterLines = extractExtraTopLevelLines(withoutBom, meta);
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

  const h1Match = /^#\s+([^\n]+)$/m.exec(markdownBody);
  const title = strVal(meta, "title") ?? h1Match?.[1]?.trim() ?? basenameId;
  // Files call the site of a case `host`; one written by hand may use the tools' name for it
  const written = parseError ? null : asRecord(meta.content);
  const structuredRaw = written && withStoredCaseNames(written);
  const rawCustomTagList =
    meta.custom_tags !== undefined
      ? strList(meta, "custom_tags")
      : !structuredRaw
        ? strList(meta, "tags")
        : [];
  const customTags = normalizePrivateCustomTags(rawCustomTagList);
  const baseVersion = posIntVal(meta, "base_version", 1);
  // Hand-edited files that omit version_label default to 1.0 until the next write stores it.
  const versionLabel = storedVersionLabel(meta.version_label) ?? FIRST_PLAYBOOK_VERSION_LABEL;
  const archived = boolVal(meta, "archived", false);
  // Only the latest archive or restore reason counts: a note left over from the other state is ignored.
  const archiveNote = archived ? strVal(meta, "archive_note") : null;
  const mergedInto = archived ? strVal(meta, "merged_into") : null;
  const restoreNote = archived ? null : strVal(meta, "restore_note");
  const importKey = strVal(meta, "import_key");

  const appliesToResult = coerceAppliesTo(meta, Boolean(structuredRaw));
  const appliesTo = appliesToResult.appliesTo;

  let content: PlaybookContent;
  let coercionIssues: PlaybookValidationIssue[] = [...appliesToResult.coercionIssues];
  if (!parseError && meta.content !== undefined && meta.content !== null && !structuredRaw) {
    coercionIssues.push({
      severity: "error",
      code: "INVALID_TYPE",
      path: "content",
      message: "content must be an object.",
    });
  }
  if (structuredRaw) {
    if (meta.title !== undefined && meta.title !== null) {
      if (typeof meta.title !== "string") {
        coercionIssues.push({
          severity: "error",
          code: "INVALID_TYPE",
          path: "title",
          message: "title must be a string.",
        });
      } else {
        const foldedTitle = meta.title.replace(/[\r\n]+/g, " ").trim();
        if (!foldedTitle) {
          coercionIssues.push({
            severity: "error",
            code: "INVALID_VALUE",
            path: "title",
            message: "title must not be empty.",
          });
        }
      }
    }
    if (meta.summary !== undefined && meta.summary !== null) {
      if (typeof meta.summary !== "string") {
        coercionIssues.push({
          severity: "error",
          code: "INVALID_TYPE",
          path: "summary",
          message: "summary must be a string.",
        });
      }
    }
    if (meta.custom_tags !== undefined && meta.custom_tags !== null) {
      const rawTagItems = Array.isArray(meta.custom_tags)
        ? meta.custom_tags
        : typeof meta.custom_tags === "string" ||
            (typeof meta.custom_tags === "number" && Number.isInteger(meta.custom_tags))
          ? [meta.custom_tags]
          : null;
      if (!rawTagItems) {
        coercionIssues.push({
          severity: "error",
          code: "INVALID_TYPE",
          path: "custom_tags",
          message: "custom_tags must be a string or an array of strings.",
        });
      } else {
        if (rawTagItems.length > MAX_PRIVATE_PLAYBOOK_CUSTOM_TAGS) {
          coercionIssues.push({
            severity: "error",
            code: "INVALID_VALUE",
            path: "custom_tags",
            message: `At most ${MAX_PRIVATE_PLAYBOOK_CUSTOM_TAGS} custom_tags are allowed (found ${rawTagItems.length}); remove excess custom tags manually before evolving so tags are not silently dropped.`,
          });
        }
        const seenTagKeys = new Set<string>();
        rawTagItems.forEach((rawTag, idx) => {
          const coercedTag =
            typeof rawTag === "string"
              ? rawTag
              : typeof rawTag === "number" && Number.isInteger(rawTag)
                ? String(rawTag)
                : null;
          if (coercedTag === null) {
            coercionIssues.push({
              severity: "error",
              code: "INVALID_TYPE",
              path: `custom_tags[${idx}]`,
              message: "Each custom tag must be a string or integer.",
            });
            return;
          }
          const cleaned = coercedTag.replace(/[\r\n]+/g, " ").trim();
          if (!cleaned || codePointLength(cleaned) > 64) {
            coercionIssues.push({
              severity: "error",
              code: "INVALID_VALUE",
              path: `custom_tags[${idx}]`,
              message:
                "Each custom tag must be a non-empty string of at most 64 characters so it is not silently truncated or dropped.",
            });
            return;
          }
          const lower = cleaned.toLowerCase();
          if (seenTagKeys.has(lower)) {
            coercionIssues.push({
              severity: "error",
              code: "INVALID_VALUE",
              path: `custom_tags[${idx}]`,
              message: `Duplicate custom tag "${cleaned}" (case-insensitive) would be dropped on write; deduplicate tags manually before evolving.`,
            });
            return;
          }
          seenTagKeys.add(lower);
        });
      }
    }
    const coerced = coerceStructuredContent(structuredRaw, updatedAt);
    content = coerced.content;
    coercionIssues = [...coercionIssues, ...coerced.coercionIssues];
  } else {
    content = buildDraftContentFromLooseFile(meta, markdownBody || normalized, updatedAt, fileName, title);
  }

  const explicitSummary = strVal(meta, "summary");
  const fallbackBodyForSummary = markdownBody || playbookLeadText(content) || title;
  const summary = derivePrivatePlaybookSummary(title, fallbackBodyForSummary, explicitSummary);
  const renderedCanonical = renderPlaybookMarkdown(title, summary, content);
  const hasDiskMarkdownBody = ext === ".md" && markdownBody.length > 0;
  const bodyMarkdown = hasDiskMarkdownBody ? markdownBody : renderedCanonical;

  return {
    basenameId,
    fileName,
    ext,
    realPath,
    privatePlaybookId,
    title,
    customTags,
    summary,
    appliesTo,
    content,
    baseVersion,
    versionLabel,
    archived,
    archiveNote,
    mergedInto,
    restoreNote,
    importKey,
    updatedAt,
    bodyMarkdown,
    diskMarkdownBody: ext === ".md" ? markdownBody : "",
    rawText,
    isLooseMarkdown: ext === ".md" && !structuredRaw,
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
    customTags: string[];
    baseVersion: number;
    versionLabel: string;
    archived: boolean;
    archiveNote?: string | null;
    mergedInto?: string | null;
    restoreNote?: string | null;
    importKey: string | null;
    updatedAt: string;
    appliesTo: PlaybookAppliesTo;
    content: PlaybookContent;
    extraFrontmatterLines?: readonly string[];
  },
  /** For a Markdown file: the current file text, whose body is kept as it is instead of rendered again. */
  keepBodyOf?: string,
): string {
  const doc = {
    private_playbook_id: record.privatePlaybookId,
    title: record.title,
    summary: record.summary,
    custom_tags: record.customTags,
    base_version: record.baseVersion,
    version_label: record.versionLabel,
    archived: record.archived,
    ...(record.archiveNote ? { archive_note: record.archiveNote } : {}),
    ...(record.mergedInto ? { merged_into: record.mergedInto } : {}),
    ...(record.restoreNote ? { restore_note: record.restoreNote } : {}),
    ...(record.importKey ? { import_key: record.importKey } : {}),
    updated_at: record.updatedAt,
    ...(Object.keys(record.appliesTo).length > 0 ? { applies_to: record.appliesTo } : {}),
    content: record.content,
  };
  const extra = record.extraFrontmatterLines ?? [];
  if (ext === ".md") {
    const yamlWithExtras = spliceExtraTopLevelLines(serializePlaybookYaml(doc), extra).trimEnd();
    if (keepBodyOf !== undefined) {
      const split = splitMarkdownFrontmatter(keepBodyOf);
      const bomPrefix = split.hasBom ? UTF8_BOM : "";
      const suffix = split.bodyRaw.endsWith("\n") ? split.bodyRaw : `${split.bodyRaw}\n`;
      return split.hasFrontmatter
        ? `${bomPrefix}---\n${yamlWithExtras}\n---\n${suffix}`
        : `${bomPrefix}---\n${yamlWithExtras}\n---\n\n${suffix}`;
    }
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
    tags: meta.tags,
    conditions: meta.conditions,
    bestFor: meta.best_for,
    skipIf: meta.skip_if,
    appliesTo: record.appliesTo,
    sourceUrls: meta.source_urls,
    relatedIds: meta.related_ids,
    links: meta.links,
    basis: meta.basis,
    evidence: meta.evidence,
    stepsCount: record.content.how_to.steps.length,
    versionLabel: record.versionLabel,
    updatedAt: record.updatedAt,
  };
}

function toLocalDetail(
  record: ParsedLocalRecord,
  reservedStepIds?: ReadonlySet<string>,
): LocalPlaybookDetail {
  return {
    ...toLocalSummary(record),
    baseVersion: record.baseVersion,
    content: ensurePlaybookStepIds(record.content, reservedStepIds),
    bodyMarkdown: record.bodyMarkdown,
  };
}

function toPrivateSummary(record: ParsedLocalRecord): StoredPrivatePlaybookSummary {
  const meta = extractPlaybookContentMeta(record.content);
  return {
    privatePlaybookId: record.privatePlaybookId,
    storage: "local",
    title: record.title,
    tags: meta.tags,
    customTags: [...record.customTags],
    summary: record.summary,
    entryKind: meta.entry_kind,
    knowledgeStatus: meta.knowledge_status,
    conditions: meta.conditions,
    bestFor: meta.best_for,
    skipIf: meta.skip_if,
    appliesTo: record.appliesTo,
    sourceUrls: meta.source_urls,
    relatedIds: meta.related_ids,
    links: meta.links,
    basis: meta.basis,
    evidence: meta.evidence,
    upstream: meta.upstream,
    officialRelations: meta.official_relations,
    baseVersion: record.baseVersion,
    versionLabel: record.versionLabel,
    archived: record.archived,
    archiveNote: record.archiveNote,
    mergedInto: record.mergedInto,
    importKey: record.importKey,
    location: record.fileName,
    updatedAt: record.updatedAt,
  };
}

function toPrivateDetail(
  record: ParsedLocalRecord,
  revisions?: StoredPrivatePlaybookRevision[],
  reservedStepIds?: ReadonlySet<string>,
): StoredPrivatePlaybookDetail {
  return {
    ...toPrivateSummary(record),
    content: ensurePlaybookStepIds(record.content, reservedStepIds),
    bodyMarkdown: record.bodyMarkdown,
    ...(revisions !== undefined ? { revisions } : {}),
  };
}

function toPublicRevision(rev: LocalStoredRevision): StoredPrivatePlaybookRevision {
  return {
    version: rev.version,
    versionLabel: rev.versionLabel,
    changeType: rev.changeType,
    title: rev.title,
    customTags: [...rev.customTags],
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
    rev.customTags.length === record.customTags.length &&
    rev.customTags.every((tag, idx) => tag === record.customTags[idx])
  );
}

/**
 * The revisions after a bookkeeping write (archiving, restoring, or a check that changes no text): the
 * current content version's revision follows the file instead of a new one being added, so these writes
 * take no rollback slot. It keeps that content version's label, change type, source and creation time.
 */
function bookkeepingRevisions(
  revisions: readonly LocalStoredRevision[],
  currentVersion: number,
  written: LocalStoredRevision,
): LocalStoredRevision[] {
  const current = revisions.find((rev) => rev.version === currentVersion);
  let entry = written;
  if (current) {
    const kept: LocalStoredRevision = { ...current };
    delete kept.is_loose_markdown;
    delete kept.preserved_hand_edited_body;
    entry = {
      ...kept,
      ...written,
      versionLabel: current.versionLabel,
      changeType: current.changeType,
      source: current.source,
      createdAt: current.createdAt,
    };
  }
  return [
    ...revisions.filter((rev) => rev.version !== currentVersion && rev.version !== entry.version),
    entry,
  ].sort((a, b) => a.version - b.version);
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
    Array.isArray(obj.customTags) &&
    obj.customTags.every((t) => typeof t === "string") &&
    typeof obj.summary === "string" &&
    Boolean(asRecord(obj.content)) &&
    typeof obj.bodyMarkdown === "string" &&
    typeof obj.source === "string" &&
    VALID_SOURCES.has(obj.source as PrivatePlaybookSource) &&
    typeof obj.createdAt === "string" &&
    (obj.raw_text === undefined || typeof obj.raw_text === "string") &&
    (obj.is_loose_markdown === undefined || typeof obj.is_loose_markdown === "boolean") &&
    (obj.preserved_hand_edited_body === undefined ||
      typeof obj.preserved_hand_edited_body === "boolean")
  );
}

const EMPTY_QUALITY_REPORT: PlaybookQualityReport = {
  warnings: [],
};

function collectStepIdsFromContent(content: PlaybookContent | null | undefined, target: Set<string>): void {
  const steps = content?.how_to?.steps;
  if (!Array.isArray(steps)) return;
  for (const step of steps) {
    if (typeof step.id === "string" && step.id.trim()) {
      target.add(step.id.trim());
    }
  }
}

/** Result of a dry run: every check a save runs has passed, nothing was written. */
function dryRunSaveResult(params: {
  privatePlaybookId: string;
  title: string;
  summary: string;
  customTags: string[];
  appliesTo: PlaybookAppliesTo;
  content: PlaybookContent;
  baseVersion: number;
  /** The label the save would write. */
  versionLabel: string;
  archived: boolean;
  importKey: string | null;
  location: string | null;
  nowIso: string;
  qualityReport: PlaybookQualityReport;
  normalizations: TermNormalization[];
  sameSourcePlaybooks?: PlaybookSameSourceMatch[];
}): SavePrivatePlaybookResult {
  const meta = extractPlaybookContentMeta(params.content);
  return {
    ok: true,
    created: false,
    dryRun: true,
    rolledBackFromVersion: null,
    qualityReport: params.qualityReport,
    normalizations: params.normalizations,
    ...(params.sameSourcePlaybooks && params.sameSourcePlaybooks.length > 0
      ? { sameSourcePlaybooks: params.sameSourcePlaybooks }
      : {}),
    playbook: {
      privatePlaybookId: params.privatePlaybookId,
      storage: "local",
      title: params.title,
      tags: meta.tags,
      customTags: params.customTags,
      summary: params.summary,
      entryKind: meta.entry_kind,
      knowledgeStatus: meta.knowledge_status,
      conditions: meta.conditions,
      bestFor: meta.best_for,
      skipIf: meta.skip_if,
      appliesTo: params.appliesTo,
      sourceUrls: meta.source_urls,
      relatedIds: meta.related_ids,
      basis: meta.basis,
      evidence: meta.evidence,
      upstream: meta.upstream,
      officialRelations: meta.official_relations,
      baseVersion: params.baseVersion,
      versionLabel: params.versionLabel,
      archived: params.archived,
      importKey: params.importKey,
      location: params.location,
      updatedAt: params.nowIso,
      content: params.content,
      bodyMarkdown: renderPlaybookMarkdown(params.title, params.summary, params.content),
    },
  };
}

export class LocalPlaybookStore implements LocalPlaybookStorePort, PrivatePlaybookStorePort {
  readonly playbooksDir: string;
  readonly storage = "local" as const;
  private readonly maxFiles: number;
  private viewerOrigin: string | null;

  constructor(playbooksDir: string, options?: { maxFiles?: number; viewerOrigin?: string | null }) {
    this.playbooksDir = resolve(playbooksDir);
    this.maxFiles = options?.maxFiles ?? Number.POSITIVE_INFINITY;
    this.viewerOrigin = options?.viewerOrigin ?? null;
  }

  setViewerOrigin(origin: string | null): void {
    this.viewerOrigin = origin ? origin.replace(/\/+$/, "") : null;
  }

  playbookUrl(privatePlaybookId: string): string {
    const base = this.viewerOrigin ?? "http://127.0.0.1:3478";
    return `${base}/playbooks/${encodeURIComponent(privatePlaybookId)}`;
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

  private readRevisionStore(
    rootReal: string,
    privatePlaybookId: string,
  ): { lastStoreBodySha256: string | null; revisions: LocalStoredRevision[]; usedStepIds: string[] } {
    if (!isSafeLocalPrivatePlaybookId(privatePlaybookId)) {
      return { lastStoreBodySha256: null, revisions: [], usedStepIds: [] };
    }
    const revDir = this.resolveRevisionsDir(rootReal, false);
    if (!revDir) return { lastStoreBodySha256: null, revisions: [], usedStepIds: [] };
    const revPath = join(revDir, `${privatePlaybookId}.json`);
    try {
      const lstat = lstatSync(revPath);
      if (lstat.isSymbolicLink() || !lstat.isFile() || lstat.size > MAX_REVISION_FILE_BYTES) {
        return { lastStoreBodySha256: null, revisions: [], usedStepIds: [] };
      }
      const real = realpathSync(revPath);
      if (!isInsideRoot(revDir, real)) return { lastStoreBodySha256: null, revisions: [], usedStepIds: [] };
      const parsed = JSON.parse(readFileSync(real, "utf8")) as {
        last_store_body_sha256?: unknown;
        used_step_ids?: unknown;
        revisions?: unknown;
      };
      const lastStoreBodySha256 =
        typeof parsed.last_store_body_sha256 === "string" &&
        SHA256_HEX_RE.test(parsed.last_store_body_sha256)
          ? parsed.last_store_body_sha256.toLowerCase()
          : null;
      const usedStepIds = Array.isArray(parsed.used_step_ids)
        ? parsed.used_step_ids.filter((id): id is string => typeof id === "string" && id.trim().length > 0)
        : [];
      if (!Array.isArray(parsed.revisions)) {
        return { lastStoreBodySha256, revisions: [], usedStepIds };
      }
      const revisions = parsed.revisions
        .filter(isValidRevision)
        .map((rev) => ({
          ...rev,
          appliesTo: rev.appliesTo ?? {},
          versionLabel: storedVersionLabel(rev.versionLabel) ?? FIRST_PLAYBOOK_VERSION_LABEL,
          changeType: isPlaybookChangeType(rev.changeType) ? rev.changeType : null,
        }))
        .sort((a, b) => a.version - b.version)
        .slice(-MAX_PRIVATE_PLAYBOOK_REVISIONS);
      return { lastStoreBodySha256, revisions, usedStepIds };
    } catch {
      return { lastStoreBodySha256: null, revisions: [], usedStepIds: [] };
    }
  }

  private readRevisions(rootReal: string, privatePlaybookId: string): LocalStoredRevision[] {
    return this.readRevisionStore(rootReal, privatePlaybookId).revisions;
  }

  private writeRevisions(
    rootReal: string,
    privatePlaybookId: string,
    revisions: readonly LocalStoredRevision[],
    lastStoreBodySha256: string | null,
    usedStepIds?: readonly string[],
  ): void {
    const revPath = this.prepareRevisionsWritePath(rootReal, privatePlaybookId);
    const trimmed = [...revisions]
      .sort((a, b) => a.version - b.version)
      .slice(-MAX_PRIVATE_PLAYBOOK_REVISIONS);
    const stepIdSet = new Set<string>(usedStepIds ?? []);
    for (const rev of trimmed) {
      collectStepIdsFromContent(rev.content, stepIdSet);
    }
    const payload = {
      ...(lastStoreBodySha256 ? { last_store_body_sha256: lastStoreBodySha256 } : {}),
      ...(stepIdSet.size > 0 ? { used_step_ids: [...stepIdSet] } : {}),
      revisions: trimmed,
    };
    atomicWriteFile(revPath, `${JSON.stringify(payload, null, 2)}\n`);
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

  private hasHandEditedMarkdownBody(rootReal: string, record: ParsedLocalRecord): boolean {
    if (
      record.ext !== ".md" ||
      record.isLooseMarkdown ||
      Boolean(record.parseError) ||
      record.diskMarkdownBody.length === 0
    ) {
      return false;
    }
    const normDisk = normalizeMarkdownBody(record.diskMarkdownBody);
    const normRendered = normalizeMarkdownBody(
      renderPlaybookMarkdown(record.title, record.summary, record.content),
    );
    if (normDisk === normRendered) {
      return false;
    }

    const { lastStoreBodySha256, revisions } = this.readRevisionStore(
      rootReal,
      record.privatePlaybookId,
    );
    if (lastStoreBodySha256 !== null) {
      return sha256Hex(normDisk) !== lastStoreBodySha256;
    }

    const storeWrittenRevs = revisions.filter(
      (rev) =>
        rev.source !== "local_file" &&
        !rev.is_loose_markdown &&
        !rev.preserved_hand_edited_body,
    );
    if (storeWrittenRevs.length > 0) {
      for (const rev of storeWrittenRevs) {
        if (normalizeMarkdownBody(rev.bodyMarkdown) === normDisk) {
          return false;
        }
      }
      return true;
    }
    if (revisions.some((rev) => rev.preserved_hand_edited_body === true)) {
      return true;
    }

    const diskSections = extractCanonicalBodyAfterHeader(normDisk);
    const renderedSections = extractCanonicalBodyAfterHeader(normRendered);
    if (diskSections !== null && renderedSections !== null && diskSections === renderedSections) {
      return false;
    }
    return true;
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
        versionLabel: record.versionLabel,
        changeType: null,
        title: record.title,
        customTags: [...record.customTags],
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
    tags?: readonly string[];
    budget?: PlaybookBudgetCondition;
    cadence?: PlaybookCadenceCondition;
    teamSize?: PlaybookTeamSizeCondition;
    timeToResults?: PlaybookTimeToResultsCondition;
    includeSuperseded?: boolean;
    limit: number;
    offset?: number;
  }): Promise<LocalPlaybookSummary[]> {
    const all = this.loadAllRecords().filter((r) => !r.archived);
    const filtered = all.filter((item) => {
      if (!query.includeSuperseded && item.content.knowledge_status === "superseded") {
        return false;
      }
      if (query.tags && query.tags.length > 0) {
        const tagSet = new Set(item.content.tags.map((t) => t.toLowerCase()));
        if (!query.tags.some((t) => tagSet.has(t.toLowerCase()))) return false;
      }
      if (query.budget && item.content.conditions?.budget !== query.budget) return false;
      if (query.cadence && item.content.conditions?.cadence !== query.cadence) return false;
      if (query.teamSize && item.content.conditions?.team_size !== query.teamSize) return false;
      if (query.timeToResults && item.content.conditions?.time_to_results !== query.timeToResults) {
        return false;
      }
      if (query.query && query.query.trim()) {
        const terms = query.query
          .toLowerCase()
          .split(/\s+/)
          .map((t) => t.trim())
          .filter((t) => t.length >= 2);
        // The text names the status in words, so without this "idea" would find every idea.
        const body = item.bodyMarkdown.replace(/ \| \*\*Status:\*\* [^|\n]*/, "");
        const haystack =
          `${item.basenameId} ${item.title} ${item.summary} ${item.content.tags.join(" ")} ${item.customTags.join(" ")} ${item.content.at_a_glance?.best_for ?? ""} ${body}`.toLowerCase();
        if (terms.length > 0) {
          if (!terms.some((term) => haystack.includes(term))) return false;
        } else if (!haystack.includes(query.query.trim().toLowerCase())) {
          return false;
        }
      }
      return true;
    });

    filtered.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.basenameId.localeCompare(b.basenameId));
    const start = Math.max(0, query.offset ?? 0);
    return filtered.slice(start, start + Math.max(1, query.limit)).map(toLocalSummary);
  }

  async countLocalPlaybooks(options?: { includeSuperseded?: boolean }): Promise<number> {
    return this.loadAllRecords().filter(
      (r) => !r.archived && (options?.includeSuperseded || r.content.knowledge_status !== "superseded"),
    ).length;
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
        if (parsed) {
          const reserved = this.collectReservedStepIdsForRecord(rootReal, parsed);
          return toLocalDetail(parsed, reserved);
        }
      } catch {
        continue;
      }
    }
    return null;
  }

  /** Exports a local playbook as structured `.yaml` or human-readable `.md` with YAML frontmatter. */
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
      customTags?: readonly string[];
      budget?: PlaybookBudgetCondition;
      cadence?: PlaybookCadenceCondition;
      teamSize?: PlaybookTeamSizeCondition;
      timeToResults?: PlaybookTimeToResultsCondition;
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
        customTags: options.customTags,
        budget: options.budget,
        cadence: options.cadence,
        teamSize: options.teamSize,
        timeToResults: options.timeToResults,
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

  private collectReservedStepIdsForRecord(
    rootReal: string,
    record: ParsedLocalRecord,
    extraReserved?: ReadonlySet<string>,
  ): Set<string> {
    const revStore = this.readRevisionStore(rootReal, record.privatePlaybookId);
    const reserved = new Set<string>(revStore.usedStepIds);
    if (extraReserved) {
      for (const id of extraReserved) {
        if (STEP_ID_RE.test(id)) reserved.add(id);
      }
    }
    collectStepIdsFromContent(record.content, reserved);
    for (const rev of revStore.revisions) {
      collectStepIdsFromContent(rev.content, reserved);
    }
    return reserved;
  }

  async ensureStepIdsPersisted(
    privatePlaybookId: string,
    extraReservedStepIds?: ReadonlySet<string>,
  ): Promise<PlaybookStep[] | null> {
    const located = this.findRecordByPrivateId(privatePlaybookId);
    if (!located) return null;
    const { rootReal, record } = located;
    const steps = record.content.how_to?.steps ?? [];
    if (steps.length === 0) return [];
    const allHaveValidId = steps.every((s) => typeof s.id === "string" && STEP_ID_RE.test(s.id.trim()));
    if (allHaveValidId) return steps;

    const reserved = this.collectReservedStepIdsForRecord(rootReal, record, extraReservedStepIds);
    const contentWithIds = ensurePlaybookStepIds(record.content, reserved);
    const persistedSteps = contentWithIds.how_to?.steps ?? [];

    const existingRevStore = this.readRevisionStore(rootReal, record.privatePlaybookId);
    collectStepIdsFromContent(contentWithIds, reserved);

    const canRewriteFile =
      !record.parseError &&
      record.coercionIssues.length === 0 &&
      !record.isLooseMarkdown &&
      !this.hasHandEditedMarkdownBody(rootReal, record);

    if (canRewriteFile) {
      const serialized = serializeRecordForExt(record.ext, {
        privatePlaybookId: record.privatePlaybookId,
        title: record.title,
        summary: record.summary,
        customTags: [...record.customTags],
        baseVersion: record.baseVersion,
        versionLabel: record.versionLabel,
        archived: record.archived,
        archiveNote: record.archiveNote,
        mergedInto: record.mergedInto,
        restoreNote: record.restoreNote,
        importKey: record.importKey,
        updatedAt: record.updatedAt,
        appliesTo: record.appliesTo,
        content: contentWithIds,
        extraFrontmatterLines: record.extraFrontmatterLines,
      });
      atomicWriteFile(record.realPath, serialized);
      const nextBodyMarkdown = renderPlaybookMarkdown(record.title, record.summary, contentWithIds);
      this.prepareRevisionsWritePath(rootReal, record.privatePlaybookId);
      this.writeRevisions(
        rootReal,
        record.privatePlaybookId,
        existingRevStore.revisions,
        sha256Hex(normalizeMarkdownBody(nextBodyMarkdown)),
        [...reserved],
      );
    } else {
      this.prepareRevisionsWritePath(rootReal, record.privatePlaybookId);
      this.writeRevisions(
        rootReal,
        record.privatePlaybookId,
        existingRevStore.revisions,
        existingRevStore.lastStoreBodySha256,
        [...reserved],
      );
    }

    return persistedSteps;
  }

  async getPrivatePlaybook(
    privatePlaybookId: string,
    options: { includeRevisions?: boolean } = {},
  ): Promise<StoredPrivatePlaybookDetail | null> {
    const located = this.findRecordByPrivateId(privatePlaybookId);
    if (!located) return null;
    const { rootReal, record } = located;
    const reserved = this.collectReservedStepIdsForRecord(rootReal, record);

    if (!options.includeRevisions) {
      return toPrivateDetail(record, undefined, reserved);
    }

    const revisions = this.snapshotCurrentDiskRevision(rootReal, record);
    const newestFirst = [...revisions].sort((a, b) => b.version - a.version).map(toPublicRevision);
    return toPrivateDetail(record, newestFirst, reserved);
  }

  async createPrivatePlaybook(
    input: CreatePrivatePlaybookInput,
  ): Promise<SavePrivatePlaybookResult> {
    const cleanTitle = input.title.replace(/[\r\n]+/g, " ").trim();
    const cleanCustomTags = normalizePrivateCustomTags(input.customTags);
    const rootReal = this.ensureRootReal();
    const existingAll = this.loadAllRecords();

    // Check idempotent importKey BEFORE validating input.content so unnumbered steps align against
    // the existing entry's steps and historically used step IDs instead of renumbering from s1.
    const cleanImportKey = input.importKey?.trim() || null;
    if (cleanImportKey) {
      const existingByImport = existingAll.find((r) => r.importKey === cleanImportKey);
      if (existingByImport) {
        return this.updatePrivatePlaybook({
          privatePlaybookId: existingByImport.privatePlaybookId,
          expectedBaseVersion: existingByImport.baseVersion,
          title: cleanTitle,
          customTags: cleanCustomTags,
          ...(input.summary !== undefined ? { summary: input.summary } : {}),
          appliesTo: input.appliesTo,
          content: input.content,
          archived: false,
          changeType: input.changeType ?? null,
          hasOwnRunEvidence: input.hasOwnRunEvidence,
          reservedStepIds: input.reservedStepIds,
          source: input.source,
          nowIso: input.nowIso,
          ...(input.dryRun ? { dryRun: true } : {}),
        });
      }
    }

    const validation = validatePlaybookContent(input.content, {
      title: cleanTitle,
      summary: input.summary,
      custom_tags: cleanCustomTags,
      applies_to: input.appliesTo,
      scope: "private",
      todayIso: input.nowIso,
      hasOwnRunEvidence: input.hasOwnRunEvidence,
      reservedStepIds: input.reservedStepIds,
      previousContent: input.previousContent,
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

    const activeExisting = existingAll
      .filter((r) => !r.archived && r.content.knowledge_status !== "superseded")
      .map((r) => ({
        id: r.privatePlaybookId,
        title: r.title,
        source_urls: extractPlaybookContentMeta(r.content).source_urls,
      }));
    const candidateDedupeUrls = playbookDedupeSourceUrls(normalizedContent);

    // The same title blocks unless allowDuplicate is true; the same source URL with a different title never blocks.
    if (!input.allowDuplicate) {
      const dup = detectDuplicatePlaybook(
        {
          title: cleanTitle,
          source_urls: candidateDedupeUrls,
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

    const sameSourcePlaybooks = findSameSourcePlaybooks({ source_urls: candidateDedupeUrls }, activeExisting);

    const usedIds = new Set(existingAll.map((r) => r.privatePlaybookId));
    const usedBasenames = new Set(existingAll.map((r) => r.basenameId.toLowerCase()));

    const baseSlug = localPlaybookBaseSlug(cleanTitle, normalizedContent.tags);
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

    if (input.dryRun) {
      return dryRunSaveResult({
        privatePlaybookId,
        title: cleanTitle,
        summary: derivePrivatePlaybookSummary(cleanTitle, playbookLeadText(normalizedContent), input.summary),
        customTags: cleanCustomTags,
        appliesTo: normalizedAppliesTo,
        content: normalizedContent,
        baseVersion: 1,
        versionLabel: FIRST_PLAYBOOK_VERSION_LABEL,
        archived: false,
        importKey: cleanImportKey,
        location: null,
        nowIso: input.nowIso,
        qualityReport: validation.quality_report,
        normalizations: validation.normalizations,
        sameSourcePlaybooks,
      });
    }

    this.prepareRevisionsWritePath(rootReal, privatePlaybookId);

    const cleanSummary = derivePrivatePlaybookSummary(
      cleanTitle,
      playbookLeadText(normalizedContent),
      input.summary,
    );
    const finalBodyMarkdown = renderPlaybookMarkdown(cleanTitle, cleanSummary, normalizedContent);

    const serialized = serializeRecordForExt(".yaml", {
      privatePlaybookId,
      title: cleanTitle,
      summary: cleanSummary,
      customTags: cleanCustomTags,
      baseVersion: 1,
      versionLabel: FIRST_PLAYBOOK_VERSION_LABEL,
      archived: false,
      importKey: cleanImportKey,
      updatedAt: input.nowIso,
      appliesTo: normalizedAppliesTo,
      content: normalizedContent,
    });

    atomicWriteFile(filePath, serialized);

    // A new entry starts at 1.0; a fork keeps how it departs from its source with its first revision.
    const rev1: LocalStoredRevision = {
      version: 1,
      versionLabel: FIRST_PLAYBOOK_VERSION_LABEL,
      changeType: input.changeType ?? null,
      title: cleanTitle,
      customTags: cleanCustomTags,
      summary: cleanSummary,
      appliesTo: normalizedAppliesTo,
      content: normalizedContent,
      bodyMarkdown: finalBodyMarkdown,
      source: input.source,
      createdAt: input.nowIso,
      raw_text: serialized,
    };
    const initialUsedStepIds = new Set<string>(input.reservedStepIds ?? []);
    collectStepIdsFromContent(normalizedContent, initialUsedStepIds);
    this.writeRevisions(
      rootReal,
      privatePlaybookId,
      [rev1],
      sha256Hex(normalizeMarkdownBody(finalBodyMarkdown)),
      [...initialUsedStepIds],
    );

    const meta = extractPlaybookContentMeta(normalizedContent);
    const detail: StoredPrivatePlaybookDetail = {
      privatePlaybookId,
      storage: "local",
      title: cleanTitle,
      tags: meta.tags,
      customTags: cleanCustomTags,
      summary: cleanSummary,
      entryKind: meta.entry_kind,
      knowledgeStatus: meta.knowledge_status,
      conditions: meta.conditions,
      bestFor: meta.best_for,
      skipIf: meta.skip_if,
      appliesTo: normalizedAppliesTo,
      sourceUrls: meta.source_urls,
      relatedIds: meta.related_ids,
      basis: meta.basis,
      evidence: meta.evidence,
      upstream: meta.upstream,
      officialRelations: meta.official_relations,
      baseVersion: 1,
      versionLabel: FIRST_PLAYBOOK_VERSION_LABEL,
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
      ...(sameSourcePlaybooks.length > 0 ? { sameSourcePlaybooks } : {}),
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
    // A check changes no text: it keeps the label and the rollback slots, and a Markdown file keeps its body
    // as it is on disk (the page does not show what a check changes), so a hand-edited body is no conflict.
    const isCheck = input.evolutionAction === "CHECK";
    const keepDiskBody = isCheck && record.ext === ".md" && input.title === undefined && input.summary === undefined;
    const wasHandEdited = this.hasHandEditedMarkdownBody(rootReal, record);
    if (wasHandEdited && !keepDiskBody) {
      const diskSha = sha256Hex(normalizeMarkdownBody(record.diskMarkdownBody));
      const ackSha = input.reconcileMarkdownSha256?.trim().toLowerCase();
      if (ackSha !== diskSha) {
        return {
          ok: false,
          code: "PLAYBOOK_VALIDATION_FAILED",
          issues: [
            {
              severity: "error",
              code: "HAND_EDITED_MARKDOWN_CONFLICT",
              path: record.fileName,
              message: buildHandEditedMarkdownConflictMessage(),
            },
          ],
        };
      }
    }
    const nextArchived = input.archived !== undefined ? input.archived : record.archived;
    // Archiving or restoring here keeps its reason in the header like the archive action does.
    const nextArchiveNote = !nextArchived ? null : record.archived ? record.archiveNote : input.changeReason;
    const nextMergedInto = nextArchived ? record.mergedInto : null;
    const nextRestoreNote = nextArchived ? null : record.archived ? input.changeReason : record.restoreNote;
    // A CHECK changes no content and keeps the label; any other evolve moves it by its change type, an
    // unrecorded type counting as an addition.
    const evolveChangeType: PlaybookChangeType | null = isCheck ? null : (input.changeType ?? "addition");
    const nextVersionLabel = nextPlaybookVersionLabel(record.versionLabel, evolveChangeType);

    const existingRevStore = this.readRevisionStore(rootReal, record.privatePlaybookId);
    const allReservedStepIds = this.collectReservedStepIdsForRecord(rootReal, record, input.reservedStepIds);
    const recordContentWithIds = ensurePlaybookStepIds(record.content, allReservedStepIds);
    collectStepIdsFromContent(recordContentWithIds, allReservedStepIds);

    const patched = applyPlaybookEvolutionPatch(recordContentWithIds, input.patch, {
      action: input.evolutionAction,
      changeReason: input.changeReason,
      todayIso: input.nowIso,
      reservedStepIds: allReservedStepIds,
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
    const nextCustomTags =
      input.customTags !== undefined
        ? normalizePrivateCustomTags(input.customTags)
        : [...record.customTags];
    const nextAppliesTo = input.appliesTo ?? record.appliesTo;
    const nextSummary =
      input.summary !== undefined
        ? derivePrivatePlaybookSummary(
            nextTitle,
            playbookLeadText(patched.content),
            input.summary,
          )
        : record.summary;

    const validation = validatePlaybookContent(patched.content, {
      title: nextTitle,
      summary: nextSummary,
      custom_tags: nextCustomTags,
      applies_to: nextAppliesTo,
      scope: "private",
      todayIso: input.nowIso,
      hasOwnRunEvidence: input.hasOwnRunEvidence,
      reservedStepIds: allReservedStepIds,
      previousContent: recordContentWithIds,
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

    if (input.dryRun) {
      return dryRunSaveResult({
        privatePlaybookId: record.privatePlaybookId,
        title: nextTitle,
        summary: nextSummary,
        customTags: nextCustomTags,
        appliesTo: normalizedAppliesTo,
        content: normalizedContent,
        baseVersion: record.baseVersion,
        versionLabel: nextVersionLabel,
        archived: nextArchived,
        importKey: record.importKey,
        location: record.fileName,
        nowIso: input.nowIso,
        qualityReport: validation.quality_report,
        normalizations: validation.normalizations,
      });
    }

    const revisions = this.snapshotCurrentDiskRevision(rootReal, record);
    this.prepareRevisionsWritePath(rootReal, record.privatePlaybookId);

    const nextVersion = record.baseVersion + 1;
    const nextBodyMarkdown = keepDiskBody
      ? record.bodyMarkdown
      : renderPlaybookMarkdown(nextTitle, nextSummary, normalizedContent);
    const serialized = serializeRecordForExt(
      record.ext,
      {
        privatePlaybookId: record.privatePlaybookId,
        title: nextTitle,
        summary: nextSummary,
        customTags: nextCustomTags,
        baseVersion: nextVersion,
        versionLabel: nextVersionLabel,
        archived: nextArchived,
        archiveNote: nextArchiveNote,
        mergedInto: nextMergedInto,
        restoreNote: nextRestoreNote,
        importKey: record.importKey,
        updatedAt: input.nowIso,
        appliesTo: normalizedAppliesTo,
        content: normalizedContent,
        extraFrontmatterLines: record.extraFrontmatterLines,
      },
      keepDiskBody ? record.rawText : undefined,
    );

    atomicWriteFile(record.realPath, serialized);

    const keptUserBody = keepDiskBody && (wasHandEdited || record.isLooseMarkdown);
    const newRev: LocalStoredRevision = {
      version: nextVersion,
      versionLabel: nextVersionLabel,
      changeType: isCheck ? null : (input.changeType ?? null),
      title: nextTitle,
      customTags: [...nextCustomTags],
      summary: nextSummary,
      appliesTo: normalizedAppliesTo,
      content: normalizedContent,
      bodyMarkdown: nextBodyMarkdown,
      source: input.source,
      createdAt: input.nowIso,
      raw_text: serialized,
      ...(keptUserBody ? { preserved_hand_edited_body: true } : {}),
    };
    collectStepIdsFromContent(normalizedContent, allReservedStepIds);
    this.writeRevisions(
      rootReal,
      record.privatePlaybookId,
      isCheck ? bookkeepingRevisions(revisions, record.baseVersion, newRev) : [...revisions, newRev],
      keepDiskBody ? existingRevStore.lastStoreBodySha256 : sha256Hex(normalizeMarkdownBody(nextBodyMarkdown)),
      [...allReservedStepIds],
    );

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
        tags: meta.tags,
        customTags: nextCustomTags,
        summary: nextSummary,
        entryKind: meta.entry_kind,
        knowledgeStatus: meta.knowledge_status,
        conditions: meta.conditions,
        bestFor: meta.best_for,
        skipIf: meta.skip_if,
        appliesTo: normalizedAppliesTo,
        sourceUrls: meta.source_urls,
        relatedIds: meta.related_ids,
        basis: meta.basis,
        evidence: meta.evidence,
        upstream: meta.upstream,
        officialRelations: meta.official_relations,
        baseVersion: nextVersion,
        versionLabel: nextVersionLabel,
        archived: nextArchived,
        archiveNote: nextArchiveNote,
        mergedInto: nextMergedInto,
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

    if (input.dryRun && input.rollbackToVersion !== undefined) {
      return {
        ok: false,
        code: "INVALID_ARGUMENTS",
        path: "validate_only",
        problem: "works with create, evolve and fork, not with a rollback",
      };
    }

    const existingRevStore = this.readRevisionStore(rootReal, record.privatePlaybookId);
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
      // A rollback is a new version and its label only moves forward: a minor step when it returns to
      // the current major version, a major step otherwise.
      const rollbackType = rollbackChangeType(targetRev.versionLabel, record.versionLabel);
      const nextVersionLabel = nextPlaybookVersionLabel(record.versionLabel, rollbackType);
      const hasRawSnapshot = typeof targetRev.raw_text === "string";
      // The restored text takes the header notes of the entry as it is now (never archived here), not
      // those of the old version, so no stale archive reason or merge target comes back with it.
      const headerNotes = { archiveNote: null, mergedInto: null, restoreNote: record.restoreNote };
      let serialized: string;
      if (hasRawSnapshot) {
        const patchedRaw = patchRawStatusFields(targetRev.raw_text!, record.ext, {
          baseVersion: nextVersion,
          versionLabel: nextVersionLabel,
          archived: record.archived,
          updatedAt: input.nowIso,
          ...headerNotes,
        });
        if (!patchedRaw.ok) {
          return {
            ok: false,
            code: "PLAYBOOK_VALIDATION_FAILED",
            issues: [
              {
                severity: "error",
                code: "YAML_PARSE_ERROR",
                path: record.fileName,
                message:
                  "Stored snapshot YAML could not be patched cleanly during rollback; inspect the file on disk.",
              },
            ],
          };
        }
        serialized = patchedRaw.text;
      } else {
        serialized = serializeRecordForExt(record.ext, {
          privatePlaybookId: record.privatePlaybookId,
          title: targetRev.title,
          summary: targetRev.summary,
          customTags: [...targetRev.customTags],
          baseVersion: nextVersion,
          versionLabel: nextVersionLabel,
          archived: record.archived,
          ...headerNotes,
          importKey: record.importKey,
          updatedAt: input.nowIso,
          appliesTo: targetRev.appliesTo,
          content: targetRev.content,
          extraFrontmatterLines: record.extraFrontmatterLines,
        });
      }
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
      const restoredTitle = restoredParsed?.title ?? targetRev.title;
      const restoredCustomTags = restoredParsed
        ? [...restoredParsed.customTags]
        : [...targetRev.customTags];
      const restoredSummary = restoredParsed?.summary ?? targetRev.summary;
      const restoredAppliesTo = restoredParsed?.appliesTo ?? targetRev.appliesTo;
      const restoredContent = restoredParsed?.content ?? targetRev.content;
      const restoredLoose = restoredParsed?.isLooseMarkdown ?? Boolean(targetRev.is_loose_markdown);
      const restoredHandEdited = Boolean(
        hasRawSnapshot &&
          restoredParsed &&
          this.hasHandEditedMarkdownBody(rootReal, restoredParsed),
      );
      const bodyMd =
        restoredParsed?.bodyMarkdown ??
        (hasRawSnapshot
          ? targetRev.bodyMarkdown
          : renderPlaybookMarkdown(restoredTitle, restoredSummary, restoredContent));

      atomicWriteFile(record.realPath, serialized);

      const newRev: LocalStoredRevision = {
        version: nextVersion,
        versionLabel: nextVersionLabel,
        changeType: rollbackType,
        title: restoredTitle,
        customTags: [...restoredCustomTags],
        summary: restoredSummary,
        appliesTo: restoredAppliesTo,
        content: restoredContent,
        bodyMarkdown: bodyMd,
        source: input.source,
        createdAt: input.nowIso,
        raw_text: serialized,
        ...(restoredLoose ? { is_loose_markdown: true } : {}),
        ...(restoredHandEdited ? { preserved_hand_edited_body: true } : {}),
      };
      const rollbackStoreSha =
        !restoredHandEdited &&
        !restoredLoose &&
        (!hasRawSnapshot ||
          (targetRev.source !== "local_file" && !targetRev.preserved_hand_edited_body))
          ? sha256Hex(normalizeMarkdownBody(bodyMd))
          : existingRevStore.lastStoreBodySha256;
      this.writeRevisions(
        rootReal,
        record.privatePlaybookId,
        [...revisions, newRev],
        rollbackStoreSha,
        existingRevStore.usedStepIds,
      );

      const check = validatePlaybookContent(restoredContent, {
        title: restoredTitle,
        summary: restoredSummary,
        custom_tags: restoredCustomTags,
        applies_to: restoredAppliesTo,
        scope: "private",
        todayIso: input.nowIso,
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
          tags: meta.tags,
          customTags: [...restoredCustomTags],
          summary: restoredSummary,
          entryKind: meta.entry_kind,
          knowledgeStatus: meta.knowledge_status,
          conditions: meta.conditions,
          bestFor: meta.best_for,
          skipIf: meta.skip_if,
          appliesTo: restoredAppliesTo,
          sourceUrls: meta.source_urls,
          relatedIds: meta.related_ids,
          basis: meta.basis,
          evidence: meta.evidence,
          upstream: meta.upstream,
          officialRelations: meta.official_relations,
          baseVersion: nextVersion,
          versionLabel: nextVersionLabel,
          archived: record.archived,
          archiveNote: null,
          mergedInto: null,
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
    const nextCustomTags =
      input.customTags !== undefined
        ? normalizePrivateCustomTags(input.customTags)
        : [...record.customTags];
    const nextAppliesTo = input.appliesTo ?? record.appliesTo;
    const nextArchived = input.archived !== undefined ? input.archived : record.archived;
    // Archiving records why (and where to, for a merge); restoring clears both.
    const nextArchiveNote = !nextArchived
      ? null
      : input.archived === true
        ? (input.archiveNote ?? record.archiveNote)
        : record.archiveNote;
    const nextMergedInto = !nextArchived
      ? null
      : input.archived === true
        ? (input.mergedInto ?? null)
        : record.mergedInto;
    // Restoring keeps its reason in the header until the entry is archived again.
    const nextRestoreNote = nextArchived
      ? null
      : input.archived === false
        ? (input.restoreNote ?? record.restoreNote)
        : record.restoreNote;
    const nextContentRaw = input.content ?? record.content;
    const rawSummaryInput =
      input.summary !== undefined ? input.summary.replace(/[\r\n]+/g, " ").trim() : record.summary;

    const isArchiveOnly =
      input.archived !== undefined &&
      input.title === undefined &&
      input.customTags === undefined &&
      input.summary === undefined &&
      input.appliesTo === undefined &&
      input.content === undefined;
    // Archiving and restoring keep the label; an edit moves it by its change type, an unrecorded type
    // counting as an addition.
    const updateChangeType: PlaybookChangeType | null = isArchiveOnly ? null : (input.changeType ?? "addition");
    const nextVersionLabel = nextPlaybookVersionLabel(record.versionLabel, updateChangeType);

    if (record.parseError && (isArchiveOnly || input.content === undefined)) {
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

    const wasHandEdited = this.hasHandEditedMarkdownBody(rootReal, record);

    if (!isArchiveOnly && input.content === undefined) {
      if (record.coercionIssues.length > 0) {
        return {
          ok: false,
          code: "PLAYBOOK_VALIDATION_FAILED",
          issues: record.coercionIssues,
        };
      }
      if (wasHandEdited) {
        return {
          ok: false,
          code: "PLAYBOOK_VALIDATION_FAILED",
          issues: [
            {
              severity: "error",
              code: "HAND_EDITED_MARKDOWN_CONFLICT",
              path: record.fileName,
              message: buildHandEditedMarkdownConflictMessage(),
            },
          ],
        };
      }
    }

    const allReservedStepIds = this.collectReservedStepIdsForRecord(rootReal, record, input.reservedStepIds);
    const recordContentWithIds = ensurePlaybookStepIds(record.content, allReservedStepIds);
    const existingStepsWithIds = recordContentWithIds.how_to?.steps ?? [];
    collectStepIdsFromContent(recordContentWithIds, allReservedStepIds);

    const candidateContent = isArchiveOnly
      ? nextContentRaw
      : input.content !== undefined
        ? input.content
        : recordContentWithIds;

    let finalContent = candidateContent;
    let finalAppliesTo = nextAppliesTo;
    let qualityReport = EMPTY_QUALITY_REPORT;
    let normalizations: TermNormalization[] = [];

    const check = validatePlaybookContent(candidateContent, {
      title: nextTitle,
      summary: rawSummaryInput || undefined,
      custom_tags: nextCustomTags,
      applies_to: nextAppliesTo,
      scope: "private",
      todayIso: input.nowIso,
      hasOwnRunEvidence: input.hasOwnRunEvidence,
      reservedStepIds: allReservedStepIds,
      ...(input.content !== undefined && !isArchiveOnly
        ? { previousSteps: existingStepsWithIds, previousContent: recordContentWithIds }
        : {}),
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

    const nextSummary =
      input.summary !== undefined
        ? derivePrivatePlaybookSummary(
            nextTitle,
            playbookLeadText(finalContent),
            input.summary,
          )
        : record.summary;

    if (!isArchiveOnly && utf8ByteLength(JSON.stringify(finalContent)) > MAX_PRIVATE_PLAYBOOK_BODY_BYTES) {
      return {
        ok: false,
        code: "INVALID_ARGUMENTS",
        path: "content",
        problem: `exceeds maximum serialized size of ${MAX_PRIVATE_PLAYBOOK_BODY_BYTES} bytes`,
      };
    }

    if (input.dryRun) {
      return dryRunSaveResult({
        privatePlaybookId: record.privatePlaybookId,
        title: nextTitle,
        summary: nextSummary,
        customTags: nextCustomTags,
        appliesTo: finalAppliesTo,
        content: finalContent,
        baseVersion: record.baseVersion,
        versionLabel: nextVersionLabel,
        archived: nextArchived,
        importKey: record.importKey,
        location: record.fileName,
        nowIso: input.nowIso,
        qualityReport,
        normalizations,
      });
    }

    this.prepareRevisionsWritePath(rootReal, record.privatePlaybookId);

    const nextVersion = record.baseVersion + 1;
    const nextBodyMarkdown = isArchiveOnly
      ? record.bodyMarkdown
      : renderPlaybookMarkdown(nextTitle, nextSummary, finalContent);
    let serialized: string;
    if (isArchiveOnly) {
      const patchedRaw = patchRawStatusFields(record.rawText, record.ext, {
        baseVersion: nextVersion,
        versionLabel: nextVersionLabel,
        archived: nextArchived,
        updatedAt: input.nowIso,
        archiveNote: nextArchiveNote,
        mergedInto: nextMergedInto,
        restoreNote: nextRestoreNote,
      });
      if (!patchedRaw.ok) {
        return {
          ok: false,
          code: "PLAYBOOK_VALIDATION_FAILED",
          issues: [
            {
              severity: "error",
              code: "YAML_PARSE_ERROR",
              path: record.fileName,
              message:
                "Failed to patch archive status metadata without corrupting the local YAML file; fix YAML syntax on disk first.",
            },
          ],
        };
      }
      serialized = patchedRaw.text;
    } else {
      serialized = serializeRecordForExt(record.ext, {
        privatePlaybookId: record.privatePlaybookId,
        title: nextTitle,
        summary: nextSummary,
        customTags: nextCustomTags,
        baseVersion: nextVersion,
        versionLabel: nextVersionLabel,
        archived: nextArchived,
        archiveNote: nextArchiveNote,
        mergedInto: nextMergedInto,
        restoreNote: nextRestoreNote,
        importKey: record.importKey,
        updatedAt: input.nowIso,
        appliesTo: finalAppliesTo,
        content: finalContent,
        extraFrontmatterLines: record.extraFrontmatterLines,
      });
    }

    atomicWriteFile(record.realPath, serialized);

    const newRev: LocalStoredRevision = {
      version: nextVersion,
      versionLabel: nextVersionLabel,
      changeType: isArchiveOnly ? null : (input.changeType ?? null),
      title: nextTitle,
      customTags: [...nextCustomTags],
      summary: nextSummary,
      appliesTo: finalAppliesTo,
      content: finalContent,
      bodyMarkdown: nextBodyMarkdown,
      source: input.source,
      createdAt: input.nowIso,
      raw_text: serialized,
      ...(isArchiveOnly && record.isLooseMarkdown ? { is_loose_markdown: true } : {}),
      ...(isArchiveOnly && wasHandEdited ? { preserved_hand_edited_body: true } : {}),
    };
    const nextStoreSha = isArchiveOnly
      ? existingRevStore.lastStoreBodySha256
      : sha256Hex(normalizeMarkdownBody(nextBodyMarkdown));
    collectStepIdsFromContent(finalContent, allReservedStepIds);
    this.writeRevisions(
      rootReal,
      record.privatePlaybookId,
      isArchiveOnly ? bookkeepingRevisions(revisions, record.baseVersion, newRev) : [...revisions, newRev],
      nextStoreSha,
      [...allReservedStepIds],
    );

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
        tags: meta.tags,
        customTags: nextCustomTags,
        summary: nextSummary,
        entryKind: meta.entry_kind,
        knowledgeStatus: meta.knowledge_status,
        conditions: meta.conditions,
        bestFor: meta.best_for,
        skipIf: meta.skip_if,
        appliesTo: finalAppliesTo,
        sourceUrls: meta.source_urls,
        relatedIds: meta.related_ids,
        basis: meta.basis,
        evidence: meta.evidence,
        upstream: meta.upstream,
        officialRelations: meta.official_relations,
        baseVersion: nextVersion,
        versionLabel: nextVersionLabel,
        archived: nextArchived,
        archiveNote: nextArchiveNote,
        mergedInto: nextMergedInto,
        importKey: record.importKey,
        location: record.fileName,
        updatedAt: input.nowIso,
        content: finalContent,
        bodyMarkdown: nextBodyMarkdown,
      },
    };
  }

  async applyVerificationFixesInPlace(input: {
    privatePlaybookId: string;
    expectedBaseVersion?: number;
    title?: string;
    summary?: string;
    appliesTo?: PlaybookAppliesTo;
    content: PlaybookContent;
    hasOwnRunEvidence?: boolean;
    reservedStepIds?: ReadonlySet<string>;
    nowIso: string;
  }): Promise<SavePrivatePlaybookResult> {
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
    if (record.archived) {
      return { ok: false, code: "PRIVATE_PLAYBOOK_ARCHIVED" };
    }
    if (
      input.expectedBaseVersion !== undefined &&
      record.baseVersion !== input.expectedBaseVersion
    ) {
      return {
        ok: false,
        code: "PRIVATE_PLAYBOOK_VERSION_CONFLICT",
        currentVersion: record.baseVersion,
        updatedAt: record.updatedAt,
      };
    }

    const existingRevStore = this.readRevisionStore(rootReal, record.privatePlaybookId);
    const allReservedStepIds = this.collectReservedStepIdsForRecord(
      rootReal,
      record,
      input.reservedStepIds,
    );
    const existingWithIds = ensurePlaybookStepIds(record.content, allReservedStepIds);
    const existingSteps = existingWithIds.how_to?.steps ?? [];
    collectStepIdsFromContent(existingWithIds, allReservedStepIds);

    const nextTitle =
      input.title !== undefined ? input.title.replace(/[\r\n]+/g, " ").trim() : record.title;
    const nextAppliesTo = input.appliesTo ?? record.appliesTo;
    // Never mutate content.history during in-place verification fixes.
    const candidateContent: PlaybookContent = {
      ...input.content,
      history: JSON.parse(JSON.stringify(record.content.history ?? [])) as PlaybookContent["history"],
    };
    const rawSummaryInput =
      input.summary !== undefined ? input.summary.replace(/[\r\n]+/g, " ").trim() : record.summary;

    const validation = validatePlaybookContent(candidateContent, {
      title: nextTitle,
      summary: rawSummaryInput || undefined,
      custom_tags: record.customTags,
      applies_to: nextAppliesTo,
      scope: "private",
      todayIso: input.nowIso,
      hasOwnRunEvidence: input.hasOwnRunEvidence,
      reservedStepIds: allReservedStepIds,
      previousSteps: existingSteps,
      previousContent: existingWithIds,
    });
    if (!validation.ok) {
      return {
        ok: false,
        code: "PLAYBOOK_VALIDATION_FAILED",
        issues: validation.issues,
      };
    }

    const normalizedContent: PlaybookContent = {
      ...validation.content,
      history: JSON.parse(JSON.stringify(record.content.history ?? [])) as PlaybookContent["history"],
    };
    const normalizedAppliesTo = validation.applies_to ?? nextAppliesTo;
    const nextSummary =
      input.summary !== undefined
        ? derivePrivatePlaybookSummary(nextTitle, playbookLeadText(normalizedContent), input.summary)
        : record.summary;

    if (utf8ByteLength(JSON.stringify(normalizedContent)) > MAX_PRIVATE_PLAYBOOK_BODY_BYTES) {
      return {
        ok: false,
        code: "INVALID_ARGUMENTS",
        path: "patch",
        problem: `verified content exceeds maximum serialized size of ${MAX_PRIVATE_PLAYBOOK_BODY_BYTES} bytes`,
      };
    }

    this.prepareRevisionsWritePath(rootReal, record.privatePlaybookId);
    const nextBodyMarkdown = renderPlaybookMarkdown(nextTitle, nextSummary, normalizedContent);
    const serialized = serializeRecordForExt(record.ext, {
      privatePlaybookId: record.privatePlaybookId,
      title: nextTitle,
      summary: nextSummary,
      customTags: record.customTags,
      baseVersion: record.baseVersion,
      versionLabel: record.versionLabel,
      archived: record.archived,
      archiveNote: record.archiveNote,
      mergedInto: record.mergedInto,
      restoreNote: record.restoreNote,
      importKey: record.importKey,
      updatedAt: record.updatedAt,
      appliesTo: normalizedAppliesTo,
      content: normalizedContent,
      extraFrontmatterLines: record.extraFrontmatterLines,
    });

    atomicWriteFile(record.realPath, serialized);

    // Update the matching current revision snapshot in place without adding a new revision.
    const revisions = [...existingRevStore.revisions];
    const matchIdx = revisions.findIndex((rev) => rev.version === record.baseVersion);
    const updatedRev: LocalStoredRevision = {
      version: record.baseVersion,
      versionLabel: record.versionLabel,
      changeType: matchIdx >= 0 ? revisions[matchIdx]!.changeType : null,
      title: nextTitle,
      customTags: [...record.customTags],
      summary: nextSummary,
      appliesTo: normalizedAppliesTo,
      content: normalizedContent,
      bodyMarkdown: nextBodyMarkdown,
      source: matchIdx >= 0 ? revisions[matchIdx]!.source : "ai_via_mcp",
      createdAt: matchIdx >= 0 ? revisions[matchIdx]!.createdAt : record.updatedAt,
      raw_text: serialized,
    };
    if (matchIdx >= 0) {
      revisions[matchIdx] = updatedRev;
    } else if (revisions.length > 0) {
      revisions[revisions.length - 1] = updatedRev;
    } else {
      revisions.push(updatedRev);
    }

    collectStepIdsFromContent(normalizedContent, allReservedStepIds);
    this.writeRevisions(
      rootReal,
      record.privatePlaybookId,
      revisions,
      sha256Hex(normalizeMarkdownBody(nextBodyMarkdown)),
      [...allReservedStepIds],
    );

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
        tags: meta.tags,
        customTags: [...record.customTags],
        summary: nextSummary,
        entryKind: meta.entry_kind,
        knowledgeStatus: meta.knowledge_status,
        conditions: meta.conditions,
        bestFor: meta.best_for,
        skipIf: meta.skip_if,
        appliesTo: normalizedAppliesTo,
        sourceUrls: meta.source_urls,
        relatedIds: meta.related_ids,
        basis: meta.basis,
        evidence: meta.evidence,
        upstream: meta.upstream,
        officialRelations: meta.official_relations,
        baseVersion: record.baseVersion,
        versionLabel: record.versionLabel,
        archived: record.archived,
        archiveNote: record.archiveNote,
        mergedInto: record.mergedInto,
        importKey: record.importKey,
        location: record.fileName,
        updatedAt: record.updatedAt,
        content: normalizedContent,
        bodyMarkdown: nextBodyMarkdown,
      },
    };
  }

  async auditPrivatePlaybooks(
    nowIso: string,
    options?: { ownRunPlaybookIds?: ReadonlySet<string> },
  ): Promise<PlaybookAuditReport> {
    const rootReal = this.resolveRootReal();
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
      } else {
        if (r.coercionIssues.length > 0) {
          for (const issue of r.coercionIssues) {
            extraIssues.push({
              playbook_id: r.privatePlaybookId,
              code: issue.code,
              path: issue.path,
              message: issue.message,
            });
          }
        }
        if (rootReal && this.hasHandEditedMarkdownBody(rootReal, r)) {
          extraIssues.push({
            playbook_id: r.privatePlaybookId,
            code: "HAND_EDITED_MARKDOWN_CONFLICT",
            path: r.fileName,
            message: buildHandEditedMarkdownConflictMessage(),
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
          customTags: r.customTags,
          archived: r.archived,
          updatedAt: r.updatedAt,
          appliesTo: r.appliesTo,
          hasOwnRunEvidence: options?.ownRunPlaybookIds?.has(r.privatePlaybookId) === true,
          content: r.content,
        })),
      { nowIso, scope: "private" },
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

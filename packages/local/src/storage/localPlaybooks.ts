// Local Markdown/YAML private playbook store (CRUD, optimistic locking, 5-revision rollback, zero network).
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
  derivePrivatePlaybookSummary,
  isSafeLocalPrivatePlaybookId,
  LOCAL_PRIVATE_PLAYBOOK_PREFIX,
  matchesPrivatePlaybookMetadata,
  MAX_PRIVATE_PLAYBOOK_BODY_BYTES,
  MAX_PRIVATE_PLAYBOOK_REVISIONS,
  normalizePrivatePlaybookTags,
  slugifyPrivatePlaybookTitle,
  utf8ByteLength,
  type BudgetTier,
  type CreatePrivatePlaybookInput,
  type LocalPlaybookDetail,
  type LocalPlaybookStorePort,
  type LocalPlaybookSummary,
  type PrivatePlaybookSource,
  type PrivatePlaybookStorePort,
  type ProjectStage,
  type SavePrivatePlaybookResult,
  type StoredPrivatePlaybookDetail,
  type StoredPrivatePlaybookRevision,
  type StoredPrivatePlaybookSummary,
  type UpdatePrivatePlaybookInput,
} from "@quietwinners/core";

const ALLOWED_EXTENSIONS = new Set([".md", ".yaml", ".yml"]);
const VALID_STAGES = new Set<ProjectStage>(["exploring", "pre_launch", "launched", "scaling"]);
const VALID_BUDGETS = new Set<BudgetTier>(["bootstrapped", "low", "medium", "high"]);
const VALID_SOURCES = new Set<PrivatePlaybookSource>([
  "user_ui",
  "ai_via_mcp",
  "import",
  "local_file",
]);
const MAX_PLAYBOOK_FILES = 200;
const MAX_FILE_BYTES = 256 * 1024;
const MAX_REVISION_FILE_BYTES = 1024 * 1024;
const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/;
const EXT_PRIORITY = [".md", ".yaml", ".yml"] as const;
const REVISIONS_DIR_NAME = ".revisions";
const ISO_DATETIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;
const KNOWN_FRONTMATTER_KEYS = new Set([
  "private_playbook_id",
  "title",
  "summary",
  "tags",
  "base_version",
  "archived",
  "import_key",
  "updated_at",
  "growth_engine",
  "stages",
  "budget_tiers",
  "prerequisites",
  "steps",
  "risks",
]);

function isSafeLocalId(id: string): boolean {
  return SAFE_ID.test(id) && !id.includes("..");
}

function isInsideRoot(rootReal: string, candidateReal: string): boolean {
  const rel = relative(rootReal, candidateReal);
  return rel !== "" && !rel.startsWith("..") && !isAbsolute(rel);
}

function unquote(value: string): string {
  const trimmed = value.trim();
  if (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      if (typeof parsed === "string") return parsed;
    } catch {
      // Fall back to simple quote stripping for non-JSON YAML double-quoted strings.
    }
    return trimmed.slice(1, -1).trim();
  }
  if (trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length >= 2) {
    return trimmed.slice(1, -1).replace(/''/g, "'").trim();
  }
  return trimmed;
}

function parseInlineArray(raw: string): string[] {
  const inner = raw.slice(1, -1).trim();
  if (!inner) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) {
      return parsed.map((item) => String(item).trim()).filter(Boolean);
    }
  } catch {
    // Fall back to comma splitting for unquoted YAML inline lists.
  }
  return inner
    .split(",")
    .map((part) => unquote(part))
    .filter(Boolean);
}

function parseBlockScalarHeader(
  raw: string,
): { style: "|" | ">"; chomp: "clip" | "strip" | "keep"; indent: number | null } | null {
  const m = /^([|>])(?:([1-9])([+-]?)|([+-])([1-9]?))?(?:\s+#.*)?$/.exec(raw.trim());
  if (!m) return null;
  const style = m[1] as "|" | ">";
  const indentStr = m[2] || m[5] || "";
  const chompChar = m[3] || m[4] || "";
  const chomp = chompChar === "-" ? "strip" : chompChar === "+" ? "keep" : "clip";
  const indent = indentStr ? Number.parseInt(indentStr, 10) : null;
  return { style, chomp, indent };
}

function collectBlockScalar(
  lines: readonly string[],
  startIdx: number,
  header: { style: "|" | ">"; chomp: "clip" | "strip" | "keep"; indent: number | null },
): { value: string; nextIdx: number } {
  let detectedIndent: number | null = header.indent;
  const collected: string[] = [];
  let idx = startIdx;

  while (idx < lines.length) {
    const line = lines[idx]!;
    if (/^[ \t]*$/.test(line)) {
      collected.push(line);
      idx += 1;
      continue;
    }
    const leadingSpaces = /^ */.exec(line)![0].length;
    if (leadingSpaces === 0) break;
    if (detectedIndent === null) {
      detectedIndent = leadingSpaces;
    } else if (leadingSpaces < detectedIndent) {
      break;
    }
    collected.push(line);
    idx += 1;
  }

  const indent = detectedIndent ?? 0;
  const stripped = collected.map((line) => {
    if (/^[ \t]*$/.test(line)) {
      return line.length > indent ? line.slice(indent) : "";
    }
    return line.slice(indent);
  });

  let contentEnd = stripped.length;
  while (contentEnd > 0 && stripped[contentEnd - 1] === "") {
    contentEnd -= 1;
  }
  const contentLines = stripped.slice(0, contentEnd);
  const trailingEmptyCount = stripped.length - contentEnd;

  let value: string;
  if (contentLines.length === 0) {
    value = header.chomp === "keep" ? "\n".repeat(trailingEmptyCount) : "";
  } else if (header.style === "|") {
    value = contentLines.join("\n");
    if (header.chomp === "keep" && trailingEmptyCount > 0) {
      value += "\n".repeat(trailingEmptyCount);
    }
  } else {
    const parts: string[] = [];
    let curIdx = 0;
    while (curIdx < contentLines.length) {
      const cur = contentLines[curIdx]!;
      if (cur === "") {
        let blanks = 0;
        while (curIdx < contentLines.length && contentLines[curIdx] === "") {
          blanks += 1;
          curIdx += 1;
        }
        parts.push("\n".repeat(blanks));
        continue;
      }
      const isMoreIndented = /^[ \t]/.test(cur);
      if (parts.length > 0) {
        const prev = parts[parts.length - 1]!;
        const prevEndedWithNewline = prev.endsWith("\n");
        const prevWasMoreIndented =
          !prevEndedWithNewline && /^[ \t]/.test(contentLines[curIdx - 1] ?? "");
        if (!prevEndedWithNewline) {
          parts.push(isMoreIndented || prevWasMoreIndented ? "\n" : " ");
        }
      }
      parts.push(cur);
      curIdx += 1;
    }
    value = parts.join("");
    if (header.chomp === "keep" && trailingEmptyCount > 0) {
      value += "\n".repeat(trailingEmptyCount);
    }
  }

  return { value, nextIdx: idx };
}

function trimTrailingBlankLines(lines: readonly string[]): string[] {
  let end = lines.length;
  while (end > 0 && lines[end - 1]!.trim() === "") {
    end -= 1;
  }
  return lines.slice(0, end);
}

function hasIndentedOrSequenceAhead(lines: readonly string[], fromIdx: number): boolean {
  for (let j = fromIdx; j < lines.length; j += 1) {
    const line = lines[j]!;
    if (line.trim() === "") continue;
    return /^[ \t]+/.test(line) || /^-(?:\s+.*)?$/.test(line);
  }
  return false;
}

function parseYamlFrontmatter(raw: string): {
  meta: Record<string, string | string[]>;
  extraLines: string[];
} {
  const meta: Record<string, string | string[]> = {};
  const extraLines: string[] = [];
  const lines = raw.replace(/\r\n/g, "\n").split("\n");

  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    const trimmed = line.trim();
    if (!trimmed) {
      i += 1;
      continue;
    }
    if (trimmed.startsWith("#")) {
      extraLines.push(line);
      i += 1;
      continue;
    }

    const kv = /^([A-Za-z][A-Za-z0-9_.-]*):(?:\s+(.*)|\s*)$/.exec(line);
    if (!kv) {
      extraLines.push(line);
      i += 1;
      continue;
    }

    const key = kv[1]!.toLowerCase();
    const rest = (kv[2] ?? "").trim();
    const startIdx = i;
    i += 1;

    const blockHeader = rest ? parseBlockScalarHeader(rest) : null;
    if (blockHeader) {
      const { value, nextIdx } = collectBlockScalar(lines, i, blockHeader);
      const blockLines = trimTrailingBlankLines(lines.slice(startIdx, nextIdx));
      i = nextIdx;
      if (KNOWN_FRONTMATTER_KEYS.has(key)) {
        meta[key] = value;
      } else {
        extraLines.push(...blockLines);
      }
      continue;
    }

    if (rest === "") {
      while (i < lines.length) {
        const nextLine = lines[i]!;
        if (nextLine.trim() === "") {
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
      const blockLines = trimTrailingBlankLines(lines.slice(startIdx, i));
      if (KNOWN_FRONTMATTER_KEYS.has(key)) {
        const list: string[] = [];
        for (const child of blockLines.slice(1)) {
          const itemMatch = /^-\s+(.+)$/.exec(child.trim());
          if (itemMatch) {
            list.push(unquote(itemMatch[1]!));
          }
        }
        meta[key] = list;
      } else {
        extraLines.push(...blockLines);
      }
      continue;
    }

    while (i < lines.length && /^[ \t]+\S/.test(lines[i]!)) {
      i += 1;
    }
    const blockLines = trimTrailingBlankLines(lines.slice(startIdx, i));
    if (KNOWN_FRONTMATTER_KEYS.has(key)) {
      const fullRest = [rest, ...blockLines.slice(1).map((l) => l.trim())].join(" ");
      if (fullRest.startsWith("[") && fullRest.endsWith("]")) {
        meta[key] = parseInlineArray(fullRest);
      } else {
        meta[key] = unquote(fullRest);
      }
    } else {
      extraLines.push(...blockLines);
    }
  }

  return { meta, extraLines };
}

function stringField(meta: Record<string, string | string[]>, key: string): string | null {
  const value = meta[key];
  if (typeof value === "string" && value.trim()) return value.trim();
  return null;
}

function listField(meta: Record<string, string | string[]>, key: string): string[] {
  const value = meta[key];
  if (Array.isArray(value)) return value.map((v) => v.trim()).filter(Boolean);
  if (typeof value === "string" && value.trim()) return [value.trim()];
  return [];
}

function boolField(meta: Record<string, string | string[]>, key: string, fallback = false): boolean {
  const value = stringField(meta, key)?.toLowerCase();
  if (value === "true") return true;
  if (value === "false") return false;
  return fallback;
}

function positiveIntField(
  meta: Record<string, string | string[]>,
  key: string,
  fallback: number,
): number {
  const value = stringField(meta, key);
  if (!value || !/^[1-9]\d*$/.test(value)) return fallback;
  const parsed = Number.parseInt(value, 10);
  return Number.isSafeInteger(parsed) && parsed >= 1 ? parsed : fallback;
}

function yamlScalar(value: string): string {
  return JSON.stringify(value.replace(/[\r\n]+/g, " ").trim());
}

function pushYamlList(lines: string[], key: string, items: readonly string[]): void {
  if (items.length === 0) {
    lines.push(`${key}: []`);
    return;
  }
  lines.push(`${key}:`);
  for (const item of items) {
    lines.push(`  - ${yamlScalar(item)}`);
  }
}

interface LegacyExtraMeta {
  growthEngine: string | null;
  stages: ProjectStage[];
  budgetTiers: BudgetTier[];
  prerequisites: string[];
  steps: string[];
  risks: string[];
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
  hasSummaryInFrontmatter: boolean;
  baseVersion: number;
  archived: boolean;
  importKey: string | null;
  updatedAt: string;
  bodyMarkdown: string;
  rawMarkdown: string;
  extraFrontmatterLines: string[];
  legacy: LegacyExtraMeta;
}

interface LocalStoredRevision extends StoredPrivatePlaybookRevision {
  raw_markdown?: string;
  summary_auto?: boolean;
}

function deriveLocalPrivateId(
  meta: Record<string, string | string[]>,
  basenameId: string,
): string | null {
  const fromMeta = stringField(meta, "private_playbook_id");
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
  content: string,
): ParsedLocalRecord | null {
  const normalized = content.replace(/\r\n/g, "\n").trim();
  let meta: Record<string, string | string[]> = {};
  let extraFrontmatterLines: string[] = [];
  let body = normalized;

  if (ext === ".md") {
    const fm = /^---[ \t]*\n([\s\S]*?)\n---[ \t]*(?:\n|$)([\s\S]*)$/.exec(normalized);
    if (fm) {
      const parsedFm = parseYamlFrontmatter(fm[1]!);
      meta = parsedFm.meta;
      extraFrontmatterLines = parsedFm.extraLines;
      body = fm[2]!.trim();
    } else {
      const emptyFm = /^---[ \t]*\n---[ \t]*(?:\n|$)([\s\S]*)$/.exec(normalized);
      if (emptyFm) {
        body = emptyFm[1]!.trim();
      }
    }
  } else {
    const parsedYaml = parseYamlFrontmatter(normalized);
    meta = parsedYaml.meta;
    extraFrontmatterLines = parsedYaml.extraLines;
  }

  const privatePlaybookId = deriveLocalPrivateId(meta, basenameId);
  if (!privatePlaybookId) return null;

  const h1Match = /^#\s+(.+)$/m.exec(body);
  const title = stringField(meta, "title") ?? h1Match?.[1]?.trim() ?? basenameId;
  const bodyMarkdown = body || normalized;
  const explicitSummary = stringField(meta, "summary");
  const summary = derivePrivatePlaybookSummary(title, bodyMarkdown, explicitSummary);
  const tags = normalizePrivatePlaybookTags(listField(meta, "tags"));
  const baseVersion = positiveIntField(meta, "base_version", 1);
  const archived = boolField(meta, "archived", false);
  const importKey = stringField(meta, "import_key");
  const rawUpdatedAt = stringField(meta, "updated_at");
  const parsedUpdatedMs =
    rawUpdatedAt && ISO_DATETIME_RE.test(rawUpdatedAt) ? Date.parse(rawUpdatedAt) : Number.NaN;
  const updatedAt = Number.isFinite(parsedUpdatedMs)
    ? new Date(parsedUpdatedMs).toISOString()
    : mtimeIso;

  const growthEngine = stringField(meta, "growth_engine");
  const stages = listField(meta, "stages").filter((s): s is ProjectStage =>
    VALID_STAGES.has(s as ProjectStage),
  );
  const budgetTiers = listField(meta, "budget_tiers").filter((b): b is BudgetTier =>
    VALID_BUDGETS.has(b as BudgetTier),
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
    hasSummaryInFrontmatter: explicitSummary !== null,
    baseVersion,
    archived,
    importKey,
    updatedAt,
    bodyMarkdown,
    rawMarkdown: content,
    extraFrontmatterLines,
    legacy: {
      growthEngine,
      stages,
      budgetTiers,
      prerequisites: listField(meta, "prerequisites"),
      steps: listField(meta, "steps"),
      risks: listField(meta, "risks"),
    },
  };
}

function serializeMarkdownPlaybook(record: {
  privatePlaybookId: string;
  title: string;
  tags: readonly string[];
  summary: string;
  baseVersion: number;
  archived: boolean;
  importKey: string | null;
  updatedAt: string;
  bodyMarkdown: string;
  legacy?: LegacyExtraMeta;
  extraFrontmatterLines?: readonly string[];
}): string {
  const lines: string[] = ["---"];
  lines.push(`private_playbook_id: ${record.privatePlaybookId}`);
  lines.push(`title: ${yamlScalar(record.title)}`);
  lines.push(`summary: ${yamlScalar(record.summary)}`);
  pushYamlList(lines, "tags", record.tags);
  lines.push(`base_version: ${record.baseVersion}`);
  lines.push(`archived: ${record.archived ? "true" : "false"}`);
  if (record.importKey) {
    lines.push(`import_key: ${yamlScalar(record.importKey)}`);
  }
  lines.push(`updated_at: ${yamlScalar(record.updatedAt)}`);

  const legacy = record.legacy;
  if (legacy?.growthEngine) {
    lines.push(`growth_engine: ${yamlScalar(legacy.growthEngine)}`);
  }
  if (legacy?.stages.length) {
    pushYamlList(lines, "stages", legacy.stages);
  }
  if (legacy?.budgetTiers.length) {
    pushYamlList(lines, "budget_tiers", legacy.budgetTiers);
  }
  if (legacy?.prerequisites.length) {
    pushYamlList(lines, "prerequisites", legacy.prerequisites);
  }
  if (legacy?.steps.length) {
    pushYamlList(lines, "steps", legacy.steps);
  }
  if (legacy?.risks.length) {
    pushYamlList(lines, "risks", legacy.risks);
  }

  if (record.extraFrontmatterLines?.length) {
    for (const extraLine of record.extraFrontmatterLines) {
      lines.push(extraLine);
    }
  }

  lines.push("---", "");
  const cleanBody = record.bodyMarkdown.replace(/\r\n/g, "\n").trimEnd();
  return `${lines.join("\n")}${cleanBody}\n`;
}

function patchFrontmatterMetadataLines(
  fmLines: readonly string[],
  updates: {
    privatePlaybookId?: string;
    baseVersion: number;
    updatedAt: string;
    archived: boolean;
  },
): string[] {
  const out: string[] = [];
  let sawBaseVersion = false;
  let sawUpdatedAt = false;
  let sawArchived = false;
  let sawPrivateId = false;

  let i = 0;
  while (i < fmLines.length) {
    const line = fmLines[i]!;
    const kv = /^([A-Za-z][A-Za-z0-9_.-]*):(?:\s+(.*)|\s*)$/.exec(line);
    if (kv) {
      const key = kv[1]!.toLowerCase();
      if (
        key === "base_version" ||
        key === "updated_at" ||
        key === "archived" ||
        (key === "private_playbook_id" && updates.privatePlaybookId !== undefined)
      ) {
        i += 1;
        while (i < fmLines.length && /^[ \t]+\S/.test(fmLines[i]!)) {
          i += 1;
        }
        if (key === "base_version") {
          if (!sawBaseVersion) {
            out.push(`base_version: ${updates.baseVersion}`);
            sawBaseVersion = true;
          }
        } else if (key === "updated_at") {
          if (!sawUpdatedAt) {
            out.push(`updated_at: ${yamlScalar(updates.updatedAt)}`);
            sawUpdatedAt = true;
          }
        } else if (key === "archived") {
          if (!sawArchived) {
            out.push(`archived: ${updates.archived ? "true" : "false"}`);
            sawArchived = true;
          }
        } else if (key === "private_playbook_id" && updates.privatePlaybookId !== undefined) {
          if (!sawPrivateId) {
            out.push(`private_playbook_id: ${updates.privatePlaybookId}`);
            sawPrivateId = true;
          }
        }
        continue;
      }
    }
    out.push(line);
    i += 1;
  }

  if (updates.privatePlaybookId !== undefined && !sawPrivateId) {
    out.push(`private_playbook_id: ${updates.privatePlaybookId}`);
  }
  if (!sawBaseVersion) {
    out.push(`base_version: ${updates.baseVersion}`);
  }
  if (updates.archived && !sawArchived) {
    out.push("archived: true");
  }
  if (!sawUpdatedAt) {
    out.push(`updated_at: ${yamlScalar(updates.updatedAt)}`);
  }
  return out;
}

function restoreRawMarkdownForVersion(
  rawMarkdown: string,
  record: { basenameId: string; privatePlaybookId: string; archived: boolean },
  nextVersion: number,
  updatedAt: string,
): string {
  const normalized = rawMarkdown.replace(/\r\n/g, "\n");
  const needsExplicitPrivateId =
    deriveLocalPrivateId({}, record.basenameId) !== record.privatePlaybookId;
  const patchOpts = {
    ...(needsExplicitPrivateId ? { privatePlaybookId: record.privatePlaybookId } : {}),
    baseVersion: nextVersion,
    updatedAt,
    archived: record.archived,
  };

  const fmMatch = /^---[ \t]*\n([\s\S]*?)\n---[ \t]*(?:\n|$)([\s\S]*)$/.exec(normalized);
  if (fmMatch) {
    const patched = patchFrontmatterMetadataLines(fmMatch[1]!.split("\n"), patchOpts);
    const restBody = fmMatch[2]!;
    const bodyWithTrailingNl = restBody.endsWith("\n") ? restBody : `${restBody}\n`;
    return `---\n${patched.join("\n")}\n---\n${bodyWithTrailingNl}`;
  }

  const emptyFmMatch = /^---[ \t]*\n---[ \t]*(?:\n|$)([\s\S]*)$/.exec(normalized);
  if (emptyFmMatch) {
    const patched = patchFrontmatterMetadataLines([], patchOpts);
    const restBody = emptyFmMatch[1]!;
    const bodyWithTrailingNl = restBody.endsWith("\n") ? restBody : `${restBody}\n`;
    return `---\n${patched.join("\n")}\n---\n${bodyWithTrailingNl}`;
  }

  const patched = patchFrontmatterMetadataLines([], patchOpts);
  const bodyWithTrailingNl = normalized.endsWith("\n") ? normalized : `${normalized}\n`;
  return `---\n${patched.join("\n")}\n---\n\n${bodyWithTrailingNl}`;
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

function toLegacyDetail(record: ParsedLocalRecord): LocalPlaybookDetail {
  return {
    playbookId: record.basenameId,
    title: record.title,
    summary: record.summary,
    growthEngine: record.legacy.growthEngine,
    stages: [...record.legacy.stages],
    budgetTiers: [...record.legacy.budgetTiers],
    bodyMarkdown: record.bodyMarkdown,
    prerequisites: [...record.legacy.prerequisites],
    steps: [...record.legacy.steps],
    risks: [...record.legacy.risks],
  };
}

function toPrivateSummary(record: ParsedLocalRecord): StoredPrivatePlaybookSummary {
  return {
    privatePlaybookId: record.privatePlaybookId,
    storage: "local",
    title: record.title,
    tags: [...record.tags],
    summary: record.summary,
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
    rev.bodyMarkdown === record.bodyMarkdown &&
    rev.raw_markdown === record.rawMarkdown &&
    rev.tags.length === record.tags.length &&
    rev.tags.every((tag, idx) => tag === record.tags[idx])
  );
}

function isCanonicalBasenameId(record: ParsedLocalRecord): boolean {
  const expected = deriveLocalPrivateId({}, record.basenameId);
  return expected !== null && record.privatePlaybookId === expected;
}

function allocateUniqueFallbackPrivateId(basenameId: string, claimedIds: ReadonlySet<string>): string | null {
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
    typeof obj.bodyMarkdown === "string" &&
    typeof obj.source === "string" &&
    VALID_SOURCES.has(obj.source as PrivatePlaybookSource) &&
    typeof obj.createdAt === "string" &&
    (obj.raw_markdown === undefined || typeof obj.raw_markdown === "string") &&
    (obj.summary_auto === undefined || typeof obj.summary_auto === "boolean")
  );
}

export class LocalPlaybookStore implements LocalPlaybookStorePort, PrivatePlaybookStorePort {
  readonly playbooksDir: string;
  readonly storage = "local" as const;

  constructor(playbooksDir: string) {
    this.playbooksDir = resolve(playbooksDir);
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

    const entries = readdirSync(rootReal, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name),
    );
    const parsedRecords: ParsedLocalRecord[] = [];
    const seenBasenames = new Set<string>();
    for (const entry of entries) {
      if (parsedRecords.length >= MAX_PLAYBOOK_FILES) break;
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

    // Deduplicate privatePlaybookId deterministically: canonical basename matches win first;
    // any duplicate frontmatter ID falls back to a unique basename-derived ID.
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

  // ---- LocalPlaybookStorePort (backwards-compatible local search & read) ----

  async searchLocalPlaybooks(query: {
    query?: string;
    growthEngine?: string;
    stage?: ProjectStage;
    budgetTier?: BudgetTier;
    limit: number;
  }): Promise<LocalPlaybookSummary[]> {
    const all = this.loadAllRecords().filter((r) => !r.archived);
    const terms = (query.query ?? "")
      .toLowerCase()
      .split(/\s+/)
      .map((t) => t.trim())
      .filter((t) => t.length >= 2);
    const engineNeedle = query.growthEngine?.toLowerCase();

    const filtered = all.filter((item) => {
      if (engineNeedle && item.legacy.growthEngine?.toLowerCase() !== engineNeedle) return false;
      if (query.stage && item.legacy.stages.length > 0 && !item.legacy.stages.includes(query.stage)) {
        return false;
      }
      if (
        query.budgetTier &&
        item.legacy.budgetTiers.length > 0 &&
        !item.legacy.budgetTiers.includes(query.budgetTier)
      ) {
        return false;
      }
      if (terms.length > 0) {
        const haystack =
          `${item.basenameId} ${item.title} ${item.summary} ${item.tags.join(" ")} ${item.bodyMarkdown}`.toLowerCase();
        return terms.some((term) => haystack.includes(term));
      }
      return true;
    });

    return filtered.slice(0, Math.max(1, query.limit)).map((item) => ({
      playbookId: item.basenameId,
      title: item.title,
      summary: item.summary,
      growthEngine: item.legacy.growthEngine,
      stages: [...item.legacy.stages],
      budgetTiers: [...item.legacy.budgetTiers],
    }));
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
        if (parsed) return toLegacyDetail(parsed);
      } catch {
        continue;
      }
    }
    return null;
  }

  // ---- PrivatePlaybookStorePort (private playbooks CRUD, revisions, rollback, archive) ----

  async listPrivatePlaybooks(
    options: { query?: string; tags?: readonly string[]; includeArchived?: boolean } = {},
  ): Promise<StoredPrivatePlaybookSummary[]> {
    const includeArchived = options.includeArchived === true;
    const all = this.loadAllRecords();
    const filtered = all.filter((item) => {
      if (!includeArchived && item.archived) return false;
      return matchesPrivatePlaybookMetadata(item, {
        query: options.query,
        tags: options.tags,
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

    let revisions = this.readRevisions(rootReal, record.privatePlaybookId);
    const latestStoredRev = revisions.length > 0 ? revisions[revisions.length - 1]! : null;
    if (!latestStoredRev || !revisionMatchesRecord(latestStoredRev, record)) {
      const diskSnapshot: LocalStoredRevision = {
        version: record.baseVersion,
        title: record.title,
        tags: [...record.tags],
        summary: record.summary,
        bodyMarkdown: record.bodyMarkdown,
        source: "local_file",
        createdAt: record.updatedAt,
        raw_markdown: record.rawMarkdown,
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
    const newestFirst = [...revisions].sort((a, b) => b.version - a.version).map(toPublicRevision);
    return toPrivateDetail(record, newestFirst);
  }

  async createPrivatePlaybook(
    input: CreatePrivatePlaybookInput,
  ): Promise<SavePrivatePlaybookResult> {
    if (utf8ByteLength(input.bodyMarkdown) > MAX_PRIVATE_PLAYBOOK_BODY_BYTES) {
      return {
        ok: false,
        code: "INVALID_ARGUMENTS",
        path: "body_markdown",
        problem: `exceeds maximum size of ${MAX_PRIVATE_PLAYBOOK_BODY_BYTES} bytes`,
      };
    }

    const rootReal = this.ensureRootReal();
    const existingAll = this.loadAllRecords();

    // Idempotent import by importKey if one already exists locally.
    const cleanImportKey = input.importKey?.trim() || null;
    if (cleanImportKey) {
      const existingByImport = existingAll.find(
        (r) => r.importKey === cleanImportKey && r.ext === ".md",
      );
      if (existingByImport) {
        const updated = await this.updatePrivatePlaybook({
          privatePlaybookId: existingByImport.privatePlaybookId,
          expectedBaseVersion: existingByImport.baseVersion,
          title: input.title,
          tags: input.tags,
          ...(input.summary !== undefined ? { summary: input.summary } : {}),
          bodyMarkdown: input.bodyMarkdown,
          archived: false,
          source: input.source,
          nowIso: input.nowIso,
        });
        return updated;
      }
    }

    if (existingAll.length >= MAX_PLAYBOOK_FILES) {
      return {
        ok: false,
        code: "PRIVATE_PLAYBOOK_LIMIT_REACHED",
        maxPlaybooks: MAX_PLAYBOOK_FILES,
        activePlaybooks: existingAll.length,
        message: `Local playbooks directory reached the maximum of ${MAX_PLAYBOOK_FILES} playbook files; remove or consolidate existing files before creating a new one.`,
      };
    }

    const usedIds = new Set(existingAll.map((r) => r.privatePlaybookId));
    const usedFiles = new Set(existingAll.map((r) => r.fileName.toLowerCase()));

    const baseSlug = slugifyPrivatePlaybookTitle(input.title);
    let slug = baseSlug;
    let suffix = 2;
    while (
      usedIds.has(`${LOCAL_PRIVATE_PLAYBOOK_PREFIX}${slug}`) ||
      usedFiles.has(`${slug}.md`) ||
      existsSync(join(rootReal, `${slug}.md`))
    ) {
      const candidate = `${baseSlug.slice(0, 48)}-${suffix}`;
      slug = candidate;
      suffix += 1;
      if (suffix > 500) {
        slug = `${baseSlug.slice(0, 40)}-${randomBytes(4).toString("hex")}`;
        break;
      }
    }

    const privatePlaybookId = `${LOCAL_PRIVATE_PLAYBOOK_PREFIX}${slug}`;
    const fileName = `${slug}.md`;
    const filePath = join(rootReal, fileName);

    // Validate the revisions directory and target before writing the main Markdown file.
    this.prepareRevisionsWritePath(rootReal, privatePlaybookId);

    const cleanTitle = input.title.replace(/[\r\n]+/g, " ").trim();
    const cleanTags = normalizePrivatePlaybookTags(input.tags);
    const summaryAuto = input.summary === undefined || input.summary.trim().length === 0;
    const cleanSummary = derivePrivatePlaybookSummary(cleanTitle, input.bodyMarkdown, input.summary);
    const cleanBody = input.bodyMarkdown.replace(/\r\n/g, "\n").trimEnd();

    const serialized = serializeMarkdownPlaybook({
      privatePlaybookId,
      title: cleanTitle,
      tags: cleanTags,
      summary: cleanSummary,
      baseVersion: 1,
      archived: false,
      importKey: cleanImportKey,
      updatedAt: input.nowIso,
      bodyMarkdown: cleanBody,
    });

    atomicWriteFile(filePath, serialized);

    const rev1: LocalStoredRevision = {
      version: 1,
      title: cleanTitle,
      tags: cleanTags,
      summary: cleanSummary,
      bodyMarkdown: cleanBody,
      source: input.source,
      createdAt: input.nowIso,
      raw_markdown: serialized,
      summary_auto: summaryAuto,
    };
    this.writeRevisions(rootReal, privatePlaybookId, [rev1]);

    const detail: StoredPrivatePlaybookDetail = {
      privatePlaybookId,
      storage: "local",
      title: cleanTitle,
      tags: cleanTags,
      summary: cleanSummary,
      baseVersion: 1,
      archived: false,
      importKey: cleanImportKey,
      location: fileName,
      updatedAt: input.nowIso,
      bodyMarkdown: cleanBody,
      revisions: [toPublicRevision(rev1)],
    };

    return {
      ok: true,
      created: true,
      playbook: detail,
      rolledBackFromVersion: null,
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

    if (record.ext !== ".md") {
      return {
        ok: false,
        code: "INVALID_ARGUMENTS",
        path: "private_playbook_id",
        problem: "only Markdown (.md) local playbooks can be updated via save_my_playbook",
      };
    }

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

    let revisions = this.readRevisions(rootReal, record.privatePlaybookId);
    const latestStoredRev = revisions.length > 0 ? revisions[revisions.length - 1]! : null;
    const matchingCurrentRev =
      latestStoredRev && revisionMatchesRecord(latestStoredRev, record) ? latestStoredRev : null;
    if (!matchingCurrentRev) {
      const diskSnapshot: LocalStoredRevision = {
        version: record.baseVersion,
        title: record.title,
        tags: [...record.tags],
        summary: record.summary,
        bodyMarkdown: record.bodyMarkdown,
        source: "local_file",
        createdAt: record.updatedAt,
        raw_markdown: record.rawMarkdown,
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
      if (utf8ByteLength(targetRev.bodyMarkdown) > MAX_PRIVATE_PLAYBOOK_BODY_BYTES) {
        return {
          ok: false,
          code: "INVALID_ARGUMENTS",
          path: "body_markdown",
          problem: `exceeds maximum size of ${MAX_PRIVATE_PLAYBOOK_BODY_BYTES} bytes`,
        };
      }

      // Validate the revisions target before touching the main Markdown file.
      this.prepareRevisionsWritePath(rootReal, record.privatePlaybookId);

      const nextVersion = record.baseVersion + 1;
      const serialized =
        typeof targetRev.raw_markdown === "string"
          ? restoreRawMarkdownForVersion(targetRev.raw_markdown, record, nextVersion, input.nowIso)
          : serializeMarkdownPlaybook({
              privatePlaybookId: record.privatePlaybookId,
              title: targetRev.title,
              tags: targetRev.tags,
              summary: targetRev.summary,
              baseVersion: nextVersion,
              archived: record.archived,
              importKey: record.importKey,
              updatedAt: input.nowIso,
              bodyMarkdown: targetRev.bodyMarkdown,
              legacy: record.legacy,
              extraFrontmatterLines: record.extraFrontmatterLines,
            });

      atomicWriteFile(record.realPath, serialized);

      const newRev: LocalStoredRevision = {
        version: nextVersion,
        title: targetRev.title,
        tags: [...targetRev.tags],
        summary: targetRev.summary,
        bodyMarkdown: targetRev.bodyMarkdown,
        source: input.source,
        createdAt: input.nowIso,
        raw_markdown: serialized,
        ...(targetRev.summary_auto !== undefined ? { summary_auto: targetRev.summary_auto } : {}),
      };
      const nextRevisions = [...revisions, newRev].slice(-MAX_PRIVATE_PLAYBOOK_REVISIONS);
      this.writeRevisions(rootReal, record.privatePlaybookId, nextRevisions);

      return {
        ok: true,
        created: false,
        rolledBackFromVersion: input.rollbackToVersion,
        playbook: {
          privatePlaybookId: record.privatePlaybookId,
          storage: "local",
          title: targetRev.title,
          tags: [...targetRev.tags],
          summary: targetRev.summary,
          baseVersion: nextVersion,
          archived: record.archived,
          importKey: record.importKey,
          location: record.fileName,
          updatedAt: input.nowIso,
          bodyMarkdown: targetRev.bodyMarkdown,
        },
      };
    }

    if (record.archived && input.archived !== false) {
      return { ok: false, code: "PRIVATE_PLAYBOOK_ARCHIVED" };
    }

    const nextBody =
      input.bodyMarkdown !== undefined
        ? input.bodyMarkdown.replace(/\r\n/g, "\n").trimEnd()
        : record.bodyMarkdown;
    if (utf8ByteLength(nextBody) > MAX_PRIVATE_PLAYBOOK_BODY_BYTES) {
      return {
        ok: false,
        code: "INVALID_ARGUMENTS",
        path: "body_markdown",
        problem: `exceeds maximum size of ${MAX_PRIVATE_PLAYBOOK_BODY_BYTES} bytes`,
      };
    }

    // Validate the revisions target before touching the main Markdown file.
    this.prepareRevisionsWritePath(rootReal, record.privatePlaybookId);

    const nextTitle =
      input.title !== undefined ? input.title.replace(/[\r\n]+/g, " ").trim() : record.title;
    const nextTags =
      input.tags !== undefined ? normalizePrivatePlaybookTags(input.tags) : [...record.tags];
    const derivedFromCurrent = derivePrivatePlaybookSummary(record.title, record.bodyMarkdown);
    const existingSummaryIsAuto =
      matchingCurrentRev?.summary_auto !== undefined
        ? matchingCurrentRev.summary_auto
        : !record.hasSummaryInFrontmatter ||
          record.summary === derivedFromCurrent ||
          record.summary === record.title;
    const explicitSummaryProvided = input.summary !== undefined;
    const nextSummary = explicitSummaryProvided
      ? derivePrivatePlaybookSummary(nextTitle, nextBody, input.summary)
      : (input.bodyMarkdown !== undefined || input.title !== undefined) && existingSummaryIsAuto
        ? derivePrivatePlaybookSummary(nextTitle, nextBody)
        : record.summary;
    const nextSummaryAuto = explicitSummaryProvided ? false : existingSummaryIsAuto;
    const nextArchived = input.archived !== undefined ? input.archived : record.archived;
    const nextVersion = record.baseVersion + 1;

    const serialized = serializeMarkdownPlaybook({
      privatePlaybookId: record.privatePlaybookId,
      title: nextTitle,
      tags: nextTags,
      summary: nextSummary,
      baseVersion: nextVersion,
      archived: nextArchived,
      importKey: record.importKey,
      updatedAt: input.nowIso,
      bodyMarkdown: nextBody,
      legacy: record.legacy,
      extraFrontmatterLines: record.extraFrontmatterLines,
    });

    atomicWriteFile(record.realPath, serialized);

    const newRev: LocalStoredRevision = {
      version: nextVersion,
      title: nextTitle,
      tags: [...nextTags],
      summary: nextSummary,
      bodyMarkdown: nextBody,
      source: input.source,
      createdAt: input.nowIso,
      raw_markdown: serialized,
      summary_auto: nextSummaryAuto,
    };
    const nextRevisions = [...revisions, newRev].slice(-MAX_PRIVATE_PLAYBOOK_REVISIONS);
    this.writeRevisions(rootReal, record.privatePlaybookId, nextRevisions);

    return {
      ok: true,
      created: false,
      rolledBackFromVersion: null,
      playbook: {
        privatePlaybookId: record.privatePlaybookId,
        storage: "local",
        title: nextTitle,
        tags: nextTags,
        summary: nextSummary,
        baseVersion: nextVersion,
        archived: nextArchived,
        importKey: record.importKey,
        location: record.fileName,
        updatedAt: input.nowIso,
        bodyMarkdown: nextBody,
      },
    };
  }
}

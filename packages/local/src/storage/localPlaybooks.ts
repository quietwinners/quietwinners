// Local Markdown/YAML private playbook directory reader (zero network, zero upload).
import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { basename, extname, isAbsolute, join, relative, resolve } from "node:path";

import type {
  BudgetTier,
  LocalPlaybookDetail,
  LocalPlaybookStorePort,
  LocalPlaybookSummary,
  ProjectStage,
} from "@quietwinners/core";

const ALLOWED_EXTENSIONS = new Set([".md", ".yaml", ".yml"]);
const VALID_STAGES = new Set<ProjectStage>(["exploring", "pre_launch", "launched", "scaling"]);
const VALID_BUDGETS = new Set<BudgetTier>(["bootstrapped", "low", "medium", "high"]);
const MAX_PLAYBOOK_FILES = 200;
const MAX_FILE_BYTES = 256 * 1024;
const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/;
const EXT_PRIORITY = [".md", ".yaml", ".yml"] as const;

function isSafeLocalId(id: string): boolean {
  return SAFE_ID.test(id) && !id.includes("..");
}

function isInsideRoot(rootReal: string, candidateReal: string): boolean {
  const rel = relative(rootReal, candidateReal);
  return rel !== "" && !rel.startsWith("..") && !isAbsolute(rel);
}

function unquote(value: string): string {
  const trimmed = value.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function parseSimpleYamlBlock(raw: string): Record<string, string | string[]> {
  const out: Record<string, string | string[]> = {};
  let currentListKey: string | null = null;
  for (const line of raw.replace(/\r\n/g, "\n").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const itemMatch = /^-\s+(.+)$/.exec(trimmed);
    if (itemMatch && currentListKey) {
      const existing = out[currentListKey];
      const list = Array.isArray(existing) ? existing : [];
      list.push(unquote(itemMatch[1]!));
      out[currentListKey] = list;
      continue;
    }
    const kv = /^([a-z][a-z0-9_-]*):\s*(.*)$/i.exec(trimmed);
    if (!kv) {
      currentListKey = null;
      continue;
    }
    const key = kv[1]!.toLowerCase();
    const rest = kv[2]!.trim();
    if (rest === "") {
      currentListKey = key;
      out[key] = [];
    } else if (rest.startsWith("[") && rest.endsWith("]")) {
      currentListKey = null;
      out[key] = rest
        .slice(1, -1)
        .split(",")
        .map((part) => unquote(part))
        .filter(Boolean);
    } else {
      currentListKey = null;
      out[key] = unquote(rest);
    }
  }
  return out;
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

function parsePlaybookFile(playbookId: string, ext: string, content: string): LocalPlaybookDetail {
  const normalized = content.replace(/\r\n/g, "\n").trim();
  let meta: Record<string, string | string[]> = {};
  let body = normalized;

  if (ext === ".md") {
    const fm = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(normalized);
    if (fm) {
      meta = parseSimpleYamlBlock(fm[1]!);
      body = fm[2]!.trim();
    }
  } else {
    meta = parseSimpleYamlBlock(normalized);
  }

  const h1Match = /^#\s+(.+)$/m.exec(body);
  const title = stringField(meta, "title") ?? h1Match?.[1]?.trim() ?? playbookId;

  const firstParagraph =
    body
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .find((p) => p && !p.startsWith("#") && !p.startsWith("---"))
      ?.replace(/\s+/g, " ")
      .slice(0, 240) ?? "";
  const summary = stringField(meta, "summary") ?? (firstParagraph || title);
  const growthEngine = stringField(meta, "growth_engine");
  const stages = listField(meta, "stages").filter((s): s is ProjectStage =>
    VALID_STAGES.has(s as ProjectStage),
  );
  const budgetTiers = listField(meta, "budget_tiers").filter((b): b is BudgetTier =>
    VALID_BUDGETS.has(b as BudgetTier),
  );

  return {
    playbookId,
    title,
    summary,
    growthEngine,
    stages,
    budgetTiers,
    bodyMarkdown: body || normalized,
    prerequisites: listField(meta, "prerequisites"),
    steps: listField(meta, "steps"),
    risks: listField(meta, "risks"),
  };
}

export class LocalPlaybookStore implements LocalPlaybookStorePort {
  readonly playbooksDir: string;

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

  private loadAll(): LocalPlaybookDetail[] {
    const rootReal = this.resolveRootReal();
    if (!rootReal) return [];

    const entries = readdirSync(this.playbooksDir, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name),
    );
    const out: LocalPlaybookDetail[] = [];
    const seenIds = new Set<string>();
    for (const entry of entries) {
      if (out.length >= MAX_PLAYBOOK_FILES) break;
      const rawExt = extname(entry.name);
      const ext = rawExt.toLowerCase();
      if (!ALLOWED_EXTENSIONS.has(ext)) continue;
      const id = basename(entry.name, rawExt);
      if (!isSafeLocalId(id) || seenIds.has(id)) continue;

      const fullPath = join(this.playbooksDir, entry.name);
      try {
        const real = realpathSync(fullPath);
        if (!isInsideRoot(rootReal, real)) continue;
        const stat = lstatSync(real);
        if (!stat.isFile() || stat.size > MAX_FILE_BYTES) continue;
        const raw = readFileSync(real, "utf8");
        seenIds.add(id);
        out.push(parsePlaybookFile(id, ext, raw));
      } catch {
        // Ignore unreadable entries.
      }
    }
    return out;
  }

  async searchLocalPlaybooks(query: {
    query?: string;
    growthEngine?: string;
    stage?: ProjectStage;
    budgetTier?: BudgetTier;
    limit: number;
  }): Promise<LocalPlaybookSummary[]> {
    const all = this.loadAll();
    const terms = (query.query ?? "")
      .toLowerCase()
      .split(/\s+/)
      .map((t) => t.trim())
      .filter((t) => t.length >= 2);
    const engineNeedle = query.growthEngine?.toLowerCase();

    const filtered = all.filter((item) => {
      if (engineNeedle && item.growthEngine?.toLowerCase() !== engineNeedle) return false;
      if (query.stage && item.stages.length > 0 && !item.stages.includes(query.stage)) {
        return false;
      }
      if (
        query.budgetTier &&
        item.budgetTiers.length > 0 &&
        !item.budgetTiers.includes(query.budgetTier)
      ) {
        return false;
      }
      if (terms.length > 0) {
        const haystack = `${item.playbookId} ${item.title} ${item.summary} ${item.bodyMarkdown}`.toLowerCase();
        return terms.some((term) => haystack.includes(term));
      }
      return true;
    });

    return filtered.slice(0, Math.max(1, query.limit)).map((item) => ({
      playbookId: item.playbookId,
      title: item.title,
      summary: item.summary,
      growthEngine: item.growthEngine,
      stages: item.stages,
      budgetTiers: item.budgetTiers,
    }));
  }

  async getLocalPlaybook(playbookId: string): Promise<LocalPlaybookDetail | null> {
    if (!isSafeLocalId(playbookId)) return null;
    const rootReal = this.resolveRootReal();
    if (!rootReal) return null;

    const entries = readdirSync(this.playbooksDir, { withFileTypes: true });
    const matches: Array<{ name: string; ext: string; priority: number }> = [];
    for (const entry of entries) {
      const rawExt = extname(entry.name);
      const ext = rawExt.toLowerCase();
      if (!ALLOWED_EXTENSIONS.has(ext)) continue;
      if (basename(entry.name, rawExt) !== playbookId) continue;
      const priority = EXT_PRIORITY.indexOf(ext as (typeof EXT_PRIORITY)[number]);
      matches.push({ name: entry.name, ext, priority: priority === -1 ? 99 : priority });
    }
    matches.sort((a, b) => a.priority - b.priority || a.name.localeCompare(b.name));

    for (const match of matches) {
      const candidate = join(this.playbooksDir, match.name);
      try {
        const real = realpathSync(candidate);
        if (!isInsideRoot(rootReal, real)) continue;
        const stat = lstatSync(real);
        if (!stat.isFile() || stat.size > MAX_FILE_BYTES) continue;
        return parsePlaybookFile(playbookId, match.ext, readFileSync(real, "utf8"));
      } catch {
        continue;
      }
    }
    return null;
  }
}

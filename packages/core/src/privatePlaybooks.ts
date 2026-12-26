// Pure, browser-safe private playbook helpers: ID prefix routing, size bounds, and metadata matching (v3).
import type {
  PlaybookAppliesTo,
  PlaybookBudgetCondition,
  PlaybookCadenceCondition,
  PlaybookChangeType,
  PlaybookConditions,
  PlaybookContent,
  PlaybookEntryKind,
  PlaybookOfficialRelationKind,
  PlaybookKnowledgeStatus,
  PlaybookTeamSizeCondition,
  PlaybookTimeToResultsCondition,
} from "./playbook/types.js";
import type { PlaybookLink } from "./playbook/seeAlso.js";
import { stripCitationTags } from "./playbook/validate.js";
import { playbookTagWords, type PlaybookTagWords, rankPlaybooksByWords } from "./playbook/wordSearch.js";

const UTF8_ENCODER = new TextEncoder();

export const LOCAL_PRIVATE_PLAYBOOK_PREFIX = "local_pb_";
/** The one size limit on a playbook. It only stops runaway text: typical entries are 4 to 20 KB. */
export const MAX_PRIVATE_PLAYBOOK_BODY_BYTES = 32 * 1024;
export const PRIVATE_PLAYBOOK_SAFETY_CAP = 1000;
export const MAX_PRIVATE_PLAYBOOK_REVISIONS = 5;
export const MAX_PRIVATE_PLAYBOOK_CUSTOM_TAGS = 20;

export type PrivatePlaybookStorage = "hosted" | "local";
export type PrivatePlaybookSource = "user_ui" | "ai_via_mcp" | "import" | "local_file";

export interface StoredPrivatePlaybookSummary {
  privatePlaybookId: string;
  storage: PrivatePlaybookStorage;
  title: string;
  /** 1-3 ordered catalog tag slugs from content.tags. */
  tags: string[];
  /** Up to 20 user-defined private custom tag labels (never shared or promoted). */
  customTags: string[];
  summary: string;
  entryKind: PlaybookEntryKind;
  knowledgeStatus: PlaybookKnowledgeStatus;
  conditions: PlaybookConditions;
  bestFor: string | null;
  skipIf: string | null;
  appliesTo: PlaybookAppliesTo;
  sourceUrls: string[];
  relatedIds: string[];
  /** The same links with what each is to this playbook, what comes first at the top. */
  links?: PlaybookLink[];
  /** Where the evidence comes from, in the sentence readers see. */
  basis?: string | null;
  /** Official playbook and version this private copy started from or was last aligned to. */
  upstream?: { playbook_id: string; version: number } | null;
  /** Judgments about official playbooks (replaces, disproves, duplicates), each against one official version. */
  officialRelations?: Array<{ playbook_id: string; version: number; relation: PlaybookOfficialRelationKind }>;
  baseVersion: number;
  /** Version label of the current version, such as 2.1 (stored when the version was written). */
  versionLabel: string;
  archived: boolean;
  /** Why the entry was archived. */
  archiveNote?: string | null;
  /** Official playbook the entry was merged into when it was archived. */
  mergedInto?: string | null;
  importKey: string | null;
  location: string | null;
  updatedAt: string;
}

export interface StoredPrivatePlaybookRevision {
  version: number;
  /** Version label of this revision, such as 2.1. */
  versionLabel: string;
  /** How this revision changed the meaning; null when it changed no content or its type was not recorded. */
  changeType: PlaybookChangeType | null;
  title: string;
  customTags: string[];
  summary: string;
  appliesTo: PlaybookAppliesTo;
  content: PlaybookContent;
  bodyMarkdown: string;
  source: PrivatePlaybookSource;
  createdAt: string;
}

export interface StoredPrivatePlaybookDetail extends StoredPrivatePlaybookSummary {
  content: PlaybookContent;
  bodyMarkdown: string;
  revisions?: StoredPrivatePlaybookRevision[];
}

export interface PrivatePlaybookSearchHit {
  /** Page that shows this playbook, when the runtime has one. */
  url?: string;
  private_playbook_id: string;
  storage: PrivatePlaybookStorage;
  title: string;
  tags: string[];
  custom_tags: string[];
  summary: string;
  entry_kind: PlaybookEntryKind;
  knowledge_status: PlaybookKnowledgeStatus;
  conditions: PlaybookConditions;
  best_for: string | null;
  skip_if: string | null;
  basis: string | null;
  source_urls: string[];
  related_ids: string[];
  version_label: string;
  updated_at: string;
}

const SAFE_LOCAL_PRIVATE_ID = /^local_pb_[A-Za-z0-9][A-Za-z0-9._-]{0,70}$/;
const UNSAFE_ID_CHARS = /[\\/\0\u0000-\u001f\u007f]/;

/** Identifies local filesystem private playbook IDs (prefixed with `local_pb_`). */
export function isLocalPrivatePlaybookId(id: string): boolean {
  return id.startsWith(LOCAL_PRIVATE_PLAYBOOK_PREFIX);
}

/** Validates a local private playbook identifier against path traversal and unsafe characters. */
export function isSafeLocalPrivatePlaybookId(id: string): boolean {
  return id.length <= 80 && SAFE_LOCAL_PRIVATE_ID.test(id) && !id.includes("..");
}

/** Validates any private playbook identifier (local `local_pb_*` or hosted UUID). */
export function isSafePrivatePlaybookId(id: string): boolean {
  if (id.length === 0 || id.length > 80) return false;
  if (id !== id.trim()) return false;
  if (UNSAFE_ID_CHARS.test(id) || id.includes("..")) return false;
  if (isLocalPrivatePlaybookId(id)) {
    return isSafeLocalPrivatePlaybookId(id);
  }
  return true;
}

/** Returns exact UTF-8 byte length of a string (browser-safe). */
/** Says how far over the size limit a playbook is, or `null` when it fits. */
export function playbookSizeProblem(playbook: Record<string, unknown>): string | null {
  const bytes = utf8ByteLength(JSON.stringify(playbook));
  if (bytes <= MAX_PRIVATE_PLAYBOOK_BODY_BYTES) return null;
  const kb = (n: number): number => Math.ceil(n / 1024);
  return `is ${kb(bytes)} KB in total, and a playbook holds at most ${kb(MAX_PRIVATE_PLAYBOOK_BODY_BYTES)} KB; shorten the quotes or split it into two playbooks`;
}

export function utf8ByteLength(text: string): number {
  return UTF8_ENCODER.encode(text).byteLength;
}

function sliceByCodePoints(text: string, maxCodePoints: number): string {
  const cps = Array.from(text);
  return cps.length <= maxCodePoints ? text : cps.slice(0, maxCodePoints).join("");
}

/** Normalizes, trims, and deduplicates private custom tags (case-insensitive deduplication, max 20). */
export function normalizePrivateCustomTags(tags?: readonly string[] | null): string[] {
  if (!Array.isArray(tags)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of tags) {
    const cleaned = sliceByCodePoints(String(raw).replace(/[\r\n]+/g, " ").trim(), 64);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
    if (out.length >= MAX_PRIVATE_PLAYBOOK_CUSTOM_TAGS) break;
  }
  return out;
}

const WINDOWS_RESERVED_BASENAMES = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

/** Converts a playbook title into a clean ASCII kebab-case slug suitable for `local_pb_<slug>`. */
export function slugifyPrivatePlaybookTitle(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 56)
    .replace(/-+$/g, "");
  if (!slug) return "playbook";
  if (WINDOWS_RESERVED_BASENAMES.test(slug)) return `playbook-${slug}`;
  return slug;
}

/** The body sentence that can stand in for a missing summary, without its citation tags. */
export function playbookLeadText(content: PlaybookContent | null | undefined): string {
  const why = Array.isArray(content?.why_it_works) ? content.why_it_works : [];
  const steps = Array.isArray(content?.how_to?.steps) ? content.how_to.steps : [];
  const lead = [
    why[0],
    content?.claim_verdict?.reasoning,
    content?.notes,
    steps[0]?.detail ?? steps[0]?.title,
  ].find((text) => typeof text === "string" && text.trim());
  return stripCitationTags(lead ?? "");
}

/** Derives a compact metadata summary from explicit summary, first body paragraph, or title. */
export function derivePrivatePlaybookSummary(
  title: string,
  bodyMarkdown: string,
  explicitSummary?: string | null,
): string {
  const cleanExplicit = typeof explicitSummary === "string" ? explicitSummary.replace(/[\r\n]+/g, " ").trim() : "";
  if (cleanExplicit) return cleanExplicit;
  const firstParagraph =
    bodyMarkdown
      .replace(/\r\n/g, "\n")
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .find((p) => p && !p.startsWith("#") && !p.startsWith("---") && !p.startsWith(">"))
      ?.replace(/\s+/g, " ") ?? "";
  return (
    sliceByCodePoints(firstParagraph, 240) ||
    sliceByCodePoints(title.replace(/[\r\n]+/g, " ").trim(), 240)
  );
}

/** Filters a private playbook by its tags, conditions and status, without opening its body. */
export function matchesPrivatePlaybookMetadata(
  item: {
    tags: readonly string[];
    customTags?: readonly string[];
    conditions?: PlaybookConditions;
    knowledgeStatus?: PlaybookKnowledgeStatus;
  },
  options: {
    tags?: readonly string[];
    customTags?: readonly string[];
    budget?: PlaybookBudgetCondition;
    cadence?: PlaybookCadenceCondition;
    teamSize?: PlaybookTeamSizeCondition;
    timeToResults?: PlaybookTimeToResultsCondition;
    includeSuperseded?: boolean;
  } = {},
): boolean {
  if (!options.includeSuperseded && item.knowledgeStatus === "superseded") {
    return false;
  }

  if (options.budget && item.conditions?.budget !== options.budget) return false;
  if (options.cadence && item.conditions?.cadence !== options.cadence) return false;
  if (options.teamSize && item.conditions?.team_size !== options.teamSize) return false;
  if (options.timeToResults && item.conditions?.time_to_results !== options.timeToResults) return false;

  if (options.tags && options.tags.length > 0) {
    const itemTagSet = new Set(item.tags.map((t) => t.toLowerCase()));
    const hasMatch = options.tags.some((t) => itemTagSet.has(t.trim().toLowerCase()));
    if (!hasMatch) return false;
  }

  const requiredCustom = normalizePrivateCustomTags(options.customTags);
  if (requiredCustom.length > 0) {
    const customSet = new Set((item.customTags ?? []).map((t) => t.toLowerCase()));
    for (const tag of requiredCustom) {
      if (!customSet.has(tag.toLowerCase())) return false;
    }
  }

  return true;
}

/**
 * The private playbooks with any word of the query, closest first; pass them newest first. Looks where a search of the
 * official library looks, plus the labels the user made up, and never in the body.
 */
export function rankPrivatePlaybooks<
  T extends Pick<StoredPrivatePlaybookSummary, "title" | "tags" | "summary" | "knowledgeStatus"> &
    Partial<Pick<StoredPrivatePlaybookSummary, "customTags" | "bestFor" | "basis">>,
>(items: readonly T[], query: string, tagWords: PlaybookTagWords = playbookTagWords()): T[] {
  return rankPlaybooksByWords(
    items,
    query,
    (item) => ({
      title: item.title,
      tags: [tagWords.textOf(item.tags), ...(item.customTags ?? [])].join("\n"),
      // The summary names nobody, so whoever looks for a company finds it in the sentence on the evidence
      body: [item.summary, item.bestFor, item.basis].filter(Boolean).join("\n"),
      status: item.knowledgeStatus,
    }),
    tagWords.names,
  ).hits;
}

/** Projects a private playbook onto a strict metadata-only search hit (zero body content). */
export function toPrivatePlaybookSearchHit(
  item: Pick<
    StoredPrivatePlaybookSummary,
    | "privatePlaybookId"
    | "storage"
    | "title"
    | "tags"
    | "customTags"
    | "summary"
    | "entryKind"
    | "knowledgeStatus"
    | "conditions"
    | "bestFor"
    | "skipIf"
    | "basis"
    | "sourceUrls"
    | "relatedIds"
    | "versionLabel"
    | "updatedAt"
  >,
): PrivatePlaybookSearchHit {
  return {
    private_playbook_id: item.privatePlaybookId,
    storage: item.storage,
    title: item.title,
    tags: [...item.tags],
    custom_tags: [...item.customTags],
    summary: item.summary,
    entry_kind: item.entryKind,
    knowledge_status: item.knowledgeStatus,
    conditions: { ...item.conditions },
    best_for: item.bestFor,
    skip_if: item.skipIf,
    basis: item.basis ?? null,
    source_urls: [...item.sourceUrls],
    related_ids: [...item.relatedIds],
    version_label: item.versionLabel,
    updated_at: item.updatedAt,
  };
}

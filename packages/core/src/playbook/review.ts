// Pure, browser-safe playbook verification engine: checklist, quote checking, smart source
// pagination, privacy sanitization for the reviewer, URL withholding, and catch-up nudge timing.
import type { StoredPrivatePlaybookDetail } from "../privatePlaybooks.js";
import type { StoredProject } from "../projects.js";
import { findQuote } from "../quote/match.js";
import { type NormOffsetsResult, sourceWithOffsets } from "../quote/textnorm.js";
import type { EvolveAction } from "./patch.js";
import type {
  PlaybookAppliesTo,
  PlaybookContent,
  PlaybookEvolutionPatch,
  PlaybookKnowledgeStatus,
  PlaybookQuote,
  PlaybookSource,
  PlaybookValidationIssue,
} from "./types.js";
import { ensurePlaybookStepIds } from "./validate.js";

export const PLAYBOOK_REVIEW_QUESTION_IDS = [
  "q1",
  "q2",
  "q3",
  "q4",
  "q5",
  "q6",
  "q7",
  "q8",
  "q9",
] as const;

export type PlaybookReviewQuestionId = (typeof PLAYBOOK_REVIEW_QUESTION_IDS)[number];

const PLAYBOOK_REVIEW_QUESTION_ID_SET: ReadonlySet<string> = new Set(PLAYBOOK_REVIEW_QUESTION_IDS);
const SOURCE_EVIDENCE_REQUIRED_QUESTIONS: ReadonlySet<PlaybookReviewQuestionId> = new Set([
  "q1",
  "q2",
  "q3",
  "q4",
  "q5",
]);

/** Maximum unanswered catch-up nudges before stopping nudges and releasing the link. */
export const PLAYBOOK_VERIFICATION_MAX_NUDGES = 2;
/** Grace window before a sibling save nudges an earlier unverified playbook (protects batch saves). */
export const PLAYBOOK_VERIFICATION_SAVE_NUDGE_GRACE_MS = 10 * 60 * 1000;
/** Grace window after save/edit before a read call increments the catch-up nudge counter. */
export const PLAYBOOK_VERIFICATION_NEW_READ_GRACE_MS = 60 * 1000;
/** Cooldown between read-triggered nudge increments so repeated reads cannot burn nudges to unlock URLs. */
export const PLAYBOOK_VERIFICATION_READ_NUDGE_COOLDOWN_MS = 5 * 60 * 1000;
/** Default character budget per paginated source page. */
export const DEFAULT_SOURCE_PAGE_CHARS = 16_000;

export type PlaybookReviewVerdict = "ok" | "fixed";

export interface PlaybookReviewCheckInput {
  question: PlaybookReviewQuestionId;
  verdict: PlaybookReviewVerdict;
  note: string;
  source_evidence?: PlaybookQuote[];
}

export type PlaybookVerificationStatus = "unverified" | "verified" | "not_required";
export type PlaybookSourceVerificationState =
  | "all_fetched"
  | "partial_unfetchable"
  | "no_fetchable_sources";

export interface PlaybookVerificationStateRecord {
  privatePlaybookId: string;
  status: PlaybookVerificationStatus;
  verifiedAt: string | null;
  nudgeCount: number;
  lastNudgedAt: string | null;
  sourceState: PlaybookSourceVerificationState | null;
  updatedAt: string;
}

export type SourcePageFetchStatus =
  | "ok"
  | "blocked"
  | "login_wall"
  | "not_text"
  | "empty_shell"
  | "timeout"
  | "unreachable"
  | "bad_url"
  | "dns_failed"
  | "paid_limit_reached"
  | "known_unfetchable"
  | "offline";

export interface FetchedSourcePage {
  url: string;
  normalizedUrl: string;
  finalUrl: string | null;
  status: SourcePageFetchStatus;
  title: string | null;
  text: string | null;
  detail: string | null;
  fetchedAt: string;
}

export type SourcePagesFetchOutcome =
  | {
      status: "ready";
      pages: ReadonlyMap<string, FetchedSourcePage>;
    }
  | {
      status: "fetching";
      retryAfterSeconds: number;
      fetchedUrls: string[];
      pendingUrls: string[];
      totalUrls: number;
    };

export interface PlaybookReviewSourcePage {
  ref: string;
  url: string | null;
  final_url: string | null;
  fetch_status: SourcePageFetchStatus;
  title: string | null;
  page: number;
  total_pages: number;
  total_chars: number;
  truncated: boolean;
  content: string | null;
  query_matches?: number;
  detail: string | null;
}

export interface PlaybookReviewQuoteSummary {
  total: number;
  matched: number;
  not_found: number;
  from_image: number;
  source_unfetchable: number;
  bad_source_url: number;
}

export interface PlaybookReviewUnmatchedQuote {
  path: string;
  ref: string;
  url: string | null;
  text: string;
  reason: "not_found" | "bad_source_url";
  detail: string;
}

export interface PlaybookReviewUnverifiedQuote {
  path: string;
  ref: string;
  url: string | null;
  text: string;
  reason: "from_image" | "source_unfetchable";
  detail: string;
}

export interface PlaybookReviewUnmatchedEvidence {
  question: PlaybookReviewQuestionId;
  ref: string;
  url: string | null;
  text: string;
  reason: "not_found" | "bad_source_url" | "unknown_ref";
  detail: string;
}

export interface PlaybookReviewDraft {
  private_playbook_id: string;
  title: string;
  summary: string;
  applies_to?: PlaybookAppliesTo;
  base_version: number;
  version_label: string;
  content: Omit<PlaybookContent, "history" | "sources"> & {
    sources: Array<Omit<PlaybookSource, "note">>;
  };
}

export interface PlaybookReviewProjectBrief {
  project_id: string;
  name: string;
  my_domain: string | null;
  pitch: string | null;
}

export interface PlaybookReviewChecklist {
  method: string[];
  questions: Array<{
    id: PlaybookReviewQuestionId;
    prompt: string;
  }>;
}

export const PLAYBOOK_REVIEW_CHECKLIST: PlaybookReviewChecklist = {
  method: [
    "Do q5 first: read the source pages alone and list every opposite result, caveat, condition, and exception before comparing against the draft, then check whether the draft includes them.",
    "Check every fact one-to-one against the verbatim quotes beside it, paying close attention to denominators, baselines, sample scope, who made the claim, and whether a claim is speculation.",
    "Fix only errors that would mislead a reader or cause wrong execution; do not add optional polish or bloat.",
    "Quotes marked from_image come from images, charts, or screenshots and will not appear in plain page text.",
    "proof[].host names the site the case is about, not the website hosting the article.",
    "When a source page could not be fetched, check against any raw source excerpts provided alongside the task; do not invent fixes without evidence.",
  ],
  questions: [
    {
      id: "q1",
      prompt:
        "Does the source really say this without overstating it? Do steps add strategies or prerequisites the source never mentioned?",
    },
    {
      id: "q2",
      prompt:
        "Who said it, and whose result is it (author, third party, specific site, or user segment)?",
    },
    {
      id: "q3",
      prompt:
        "Did the source itself attribute cause and credit, or did the draft connect them? Were other changes made at the same time?",
    },
    {
      id: "q4",
      prompt:
        "For every percentage or number, what is it a percentage of, what is it compared against, and over what time window?",
    },
    {
      id: "q5",
      prompt:
        "Does the same source page contain opposite results or essential conditions left out of the draft? When covering official rules of platforms, card networks, or app stores, are all conditions and exceptions stated completely (such as price increases vs. decreases, all duration options, or monthly vs. annual billing)?",
    },
    {
      id: "q6",
      prompt:
        "Does the draft contradict itself across sections (or between earlier and newly updated parts)?",
    },
    {
      id: "q7",
      prompt:
        "Do step examples invent anything for a real website or the user's product? Do code examples match what the step describes?",
    },
    {
      id: "q8",
      prompt: "Are there mistranslations, inverted meanings, or opaque coined jargon?",
    },
    {
      id: "q9",
      prompt:
        "Did the user's own product, numbers, domain, or plans leak into the general playbook body? If so, move them into my_notes.",
    },
  ],
};

/** Normalizes an HTTP(S) URL for fetch deduplication and page map lookup (strips `#fragment`). */
export function normalizeSourceFetchUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return trimmed;
    parsed.hash = "";
    return parsed.toString();
  } catch {
    return trimmed;
  }
}

/** Collects unique normalized HTTP(S) URLs referenced by `sources`. */
export function collectFetchableSourceUrls(sources: readonly PlaybookSource[] | undefined): string[] {
  if (!Array.isArray(sources)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const src of sources) {
    if (typeof src.url !== "string" || !src.url.trim()) continue;
    const trimmed = src.url.trim();
    const norm = normalizeSourceFetchUrl(trimmed);
    if (!norm || seen.has(norm)) continue;
    seen.add(norm);
    out.push(trimmed);
  }
  return out;
}

/** Drafts and one-line ideas skip post-save verification until promoted to active/contested/superseded. */
export function saveRequiresPlaybookVerification(knowledgeStatus: PlaybookKnowledgeStatus): boolean {
  return knowledgeStatus !== "draft";
}

const METADATA_ONLY_PATCH_KEYS: ReadonlySet<string> = new Set([
  "knowledge_status",
  "set_tags",
  "set_conditions",
  "set_superseded",
  "set_related",
  "append_related",
  "set_upstream",
  "set_official_relations",
  "mark_official_checked",
]);

export interface PlaybookVerificationTriggerInput {
  action: "evolve" | "fork" | "rollback" | "archive";
  evolutionAction?: EvolveAction;
  previousStatus?: PlaybookKnowledgeStatus;
  resultingStatus: PlaybookKnowledgeStatus;
  resultingArchived?: boolean;
  titleChanged?: boolean;
  summaryChanged?: boolean;
  patch?: PlaybookEvolutionPatch;
}

/**
 * Decides whether an `update_my_playbook` call requires post-save verification:
 * - Archive, rollback, CHECK, drafts, and metadata-only edits skip verification.
 * - Non-draft forks, draft promotions, and substantive content edits require verification.
 */
export function evolveRequiresPlaybookVerification(input: PlaybookVerificationTriggerInput): boolean {
  if (input.action === "archive" || input.action === "rollback") return false;
  if (input.resultingArchived) return false;
  if (input.action === "fork") {
    return input.resultingStatus !== "draft";
  }
  if (input.evolutionAction === "CHECK") return false;
  if (input.resultingStatus === "draft") return false;
  if (input.previousStatus === "draft") return true;
  if (input.titleChanged || input.summaryChanged) return true;
  if (input.patch && typeof input.patch === "object") {
    for (const [key, value] of Object.entries(input.patch)) {
      if (value !== undefined && !METADATA_ONLY_PATCH_KEYS.has(key)) {
        return true;
      }
    }
  }
  return false;
}

/** True when a private playbook's `url` must be withheld until verified or nudge cap is reached. */
export function shouldWithholdPrivatePlaybookUrl(
  state: PlaybookVerificationStateRecord | null | undefined,
  knowledgeStatus: PlaybookKnowledgeStatus,
  archived: boolean,
): boolean {
  if (archived || knowledgeStatus === "draft") return false;
  if (!state) return false;
  return state.status === "unverified" && state.nudgeCount < PLAYBOOK_VERIFICATION_MAX_NUDGES;
}

/**
 * True when reading an unverified playbook should consume one catch-up nudge.
 * Enforces both a post-save grace period and an inter-nudge cooldown so repeated reads in a tight
 * loop cannot burn through nudges to unlock the link.
 */
export function shouldIncrementReadNudge(
  state: PlaybookVerificationStateRecord,
  nowMs: number,
): boolean {
  if (state.status !== "unverified" || state.nudgeCount >= PLAYBOOK_VERIFICATION_MAX_NUDGES) {
    return false;
  }
  const updatedMs = Date.parse(state.updatedAt);
  if (Number.isFinite(updatedMs) && nowMs - updatedMs < PLAYBOOK_VERIFICATION_NEW_READ_GRACE_MS) {
    return false;
  }
  if (state.lastNudgedAt) {
    const lastMs = Date.parse(state.lastNudgedAt);
    if (Number.isFinite(lastMs) && nowMs - lastMs < PLAYBOOK_VERIFICATION_READ_NUDGE_COOLDOWN_MS) {
      return false;
    }
  }
  return true;
}

/**
 * True when an unverified playbook is stale enough to be surfaced during a later save/update of
 * another playbook (10-minute grace protects sibling entries saved together from one article).
 */
export function isEligibleForSaveCatchupNudge(
  state: PlaybookVerificationStateRecord,
  nowMs: number,
  excludePrivatePlaybookId?: string,
): boolean {
  if (excludePrivatePlaybookId && state.privatePlaybookId === excludePrivatePlaybookId) {
    return false;
  }
  if (state.status !== "unverified" || state.nudgeCount >= PLAYBOOK_VERIFICATION_MAX_NUDGES) {
    return false;
  }
  const updatedMs = Date.parse(state.updatedAt);
  if (Number.isFinite(updatedMs) && nowMs - updatedMs < PLAYBOOK_VERIFICATION_SAVE_NUDGE_GRACE_MS) {
    return false;
  }
  if (state.lastNudgedAt) {
    const lastMs = Date.parse(state.lastNudgedAt);
    if (Number.isFinite(lastMs) && nowMs - lastMs < PLAYBOOK_VERIFICATION_SAVE_NUDGE_GRACE_MS) {
      return false;
    }
  }
  return true;
}

/**
 * Strips private-only metadata (`sources[].note`, `history`, `revisions`, `custom_tags`,
 * `my_notes`, `url`, `archive_note`, `merged_into`, `import_key`, `location`) before passing a
 * draft to the reviewer.
 */
export function sanitizePlaybookForReview(detail: StoredPrivatePlaybookDetail): PlaybookReviewDraft {
  const cloned = JSON.parse(
    JSON.stringify(ensurePlaybookStepIds(detail.content)),
  ) as PlaybookContent;
  const { history: _droppedHistory, sources, ...restContent } = cloned;
  const sanitizedSources = (sources ?? []).map((src) => {
    const { note: _droppedNote, ...restSource } = src;
    return restSource;
  });
  const hasAppliesTo =
    detail.appliesTo &&
    ((Array.isArray(detail.appliesTo.markets) && detail.appliesTo.markets.length > 0) ||
      (Array.isArray(detail.appliesTo.languages) && detail.appliesTo.languages.length > 0));
  return {
    private_playbook_id: detail.privatePlaybookId,
    title: detail.title,
    summary: detail.summary,
    ...(hasAppliesTo ? { applies_to: detail.appliesTo } : {}),
    base_version: detail.baseVersion,
    version_label: detail.versionLabel,
    content: {
      ...restContent,
      sources: sanitizedSources,
    },
  };
}

/** Exposes only minimal non-archived project briefs (`project_id`, `name`, `my_domain`, `pitch`) for q9. */
export function sanitizeProjectsForReview(
  projects: readonly StoredProject[],
): PlaybookReviewProjectBrief[] {
  return projects
    .filter((project) => project.status !== "archived")
    .map((project) => ({
      project_id: project.id,
      name: project.name,
      my_domain: project.myDomain ?? null,
      pitch: project.pitch ?? null,
    }));
}

export interface CollectedPlaybookQuote {
  path: string;
  quote: PlaybookQuote;
}

/** Collects every verbatim quote in a playbook together with its exact JSON path. */
export function collectPlaybookQuotes(content: PlaybookContent): CollectedPlaybookQuote[] {
  const out: CollectedPlaybookQuote[] = [];
  if (Array.isArray(content.why_it_works_quotes)) {
    content.why_it_works_quotes.forEach((quote, idx) => {
      out.push({ path: `content.why_it_works_quotes[${idx}]`, quote });
    });
  }
  if (Array.isArray(content.proof)) {
    content.proof.forEach((item, i) => {
      if (!Array.isArray(item.quotes)) return;
      item.quotes.forEach((quote, j) => {
        out.push({ path: `content.proof[${i}].quotes[${j}]`, quote });
      });
    });
  }
  if (content.comparison_table && Array.isArray(content.comparison_table.quotes)) {
    content.comparison_table.quotes.forEach((quote, idx) => {
      out.push({ path: `content.comparison_table.quotes[${idx}]`, quote });
    });
  }
  if (Array.isArray(content.conflicts)) {
    content.conflicts.forEach((conflict, i) => {
      if (Array.isArray(conflict.side_a_quotes)) {
        conflict.side_a_quotes.forEach((quote, j) => {
          out.push({ path: `content.conflicts[${i}].side_a_quotes[${j}]`, quote });
        });
      }
      if (Array.isArray(conflict.side_b_quotes)) {
        conflict.side_b_quotes.forEach((quote, j) => {
          out.push({ path: `content.conflicts[${i}].side_b_quotes[${j}]`, quote });
        });
      }
    });
  }
  return out;
}

interface PreparedPageCacheEntry {
  nfcText: string;
  haystack: NormOffsetsResult;
}

function getPreparedPage(
  cache: Map<string, PreparedPageCacheEntry>,
  normUrl: string,
  text: string,
): PreparedPageCacheEntry {
  const existing = cache.get(normUrl);
  if (existing) return existing;
  const nfcText = text.normalize("NFC");
  const entry = { nfcText, haystack: sourceWithOffsets(nfcText) };
  cache.set(normUrl, entry);
  return entry;
}

export interface QuoteVerificationReport {
  quote_summary: PlaybookReviewQuoteSummary;
  unmatched_quotes: PlaybookReviewUnmatchedQuote[];
  unverified_quotes: PlaybookReviewUnverifiedQuote[];
  matchedOffsetsByUrl: Map<string, number[]>;
  sourceState: PlaybookSourceVerificationState;
  hasFetchedSourcePage: boolean;
}

/** Verifies every quote in `content` against the fetched source pages keyed by normalized URL. */
export function verifyPlaybookQuotesAgainstPages(
  content: PlaybookContent,
  pagesByNormalizedUrl: ReadonlyMap<string, FetchedSourcePage>,
): QuoteVerificationReport {
  const sourceByRef = new Map<string, PlaybookSource>();
  for (const src of content.sources ?? []) {
    if (typeof src.ref === "string" && src.ref.trim()) {
      sourceByRef.set(src.ref.trim(), src);
    }
  }

  let sourcesWithUrl = 0;
  let fetchedOkCount = 0;
  for (const src of content.sources ?? []) {
    if (typeof src.url !== "string" || !src.url.trim()) continue;
    sourcesWithUrl += 1;
    const normUrl = normalizeSourceFetchUrl(src.url);
    const page = pagesByNormalizedUrl.get(normUrl);
    if (page && page.status === "ok" && typeof page.text === "string" && page.text.length > 0) {
      fetchedOkCount += 1;
    }
  }
  const hasFetchedSourcePage = fetchedOkCount > 0;
  const sourceState: PlaybookSourceVerificationState =
    sourcesWithUrl === 0 || fetchedOkCount === 0
      ? "no_fetchable_sources"
      : fetchedOkCount === sourcesWithUrl
        ? "all_fetched"
        : "partial_unfetchable";

  const collected = collectPlaybookQuotes(content);
  const summary: PlaybookReviewQuoteSummary = {
    total: collected.length,
    matched: 0,
    not_found: 0,
    from_image: 0,
    source_unfetchable: 0,
    bad_source_url: 0,
  };
  const unmatched_quotes: PlaybookReviewUnmatchedQuote[] = [];
  const unverified_quotes: PlaybookReviewUnverifiedQuote[] = [];
  const matchedOffsetsByUrl = new Map<string, number[]>();
  const preparedCache = new Map<string, PreparedPageCacheEntry>();

  for (const { path, quote } of collected) {
    const ref = String(quote.ref ?? "").trim();
    const text = String(quote.text ?? "");
    const src = sourceByRef.get(ref);
    const url = typeof src?.url === "string" && src.url.trim() ? src.url.trim() : null;

    if (quote.from_image === true) {
      summary.from_image += 1;
      unverified_quotes.push({
        path,
        ref,
        url,
        text,
        reason: "from_image",
        detail: "Quote is marked from_image and is not checked against plain page text.",
      });
      continue;
    }

    if (!src) {
      summary.not_found += 1;
      unmatched_quotes.push({
        path,
        ref,
        url: null,
        text,
        reason: "not_found",
        detail: `Source ref "${ref}" is not listed in content.sources.`,
      });
      continue;
    }

    if (!url) {
      summary.source_unfetchable += 1;
      unverified_quotes.push({
        path,
        ref,
        url: null,
        text,
        reason: "source_unfetchable",
        detail: "Source has no public URL (offline or user-pasted text).",
      });
      continue;
    }

    const normUrl = normalizeSourceFetchUrl(url);
    const page = pagesByNormalizedUrl.get(normUrl);
    if (!page) {
      summary.source_unfetchable += 1;
      unverified_quotes.push({
        path,
        ref,
        url,
        text,
        reason: "source_unfetchable",
        detail: "Source page was not fetched.",
      });
      continue;
    }

    if (page.status === "bad_url" || page.status === "dns_failed") {
      summary.bad_source_url += 1;
      unmatched_quotes.push({
        path,
        ref,
        url,
        text,
        reason: "bad_source_url",
        detail: page.detail ?? `Source URL could not be resolved (${page.status}).`,
      });
      continue;
    }

    if (page.status !== "ok" || !page.text) {
      summary.source_unfetchable += 1;
      unverified_quotes.push({
        path,
        ref,
        url,
        text,
        reason: "source_unfetchable",
        detail: page.detail ?? `Source page could not be read (${page.status}).`,
      });
      continue;
    }

    const prepared = getPreparedPage(preparedCache, normUrl, page.text);
    const matched = findQuote(prepared.nfcText, text, { preparedHaystack: prepared.haystack });
    if (matched) {
      summary.matched += 1;
      const list = matchedOffsetsByUrl.get(normUrl) ?? [];
      list.push(matched.start);
      matchedOffsetsByUrl.set(normUrl, list);
    } else {
      summary.not_found += 1;
      unmatched_quotes.push({
        path,
        ref,
        url,
        text,
        reason: "not_found",
        detail:
          "Quote was not found verbatim on the cited source page. Copy an exact sentence from this source or point ref to the page where the sentence actually appears.",
      });
    }
  }

  return {
    quote_summary: summary,
    unmatched_quotes,
    unverified_quotes,
    matchedOffsetsByUrl,
    sourceState,
    hasFetchedSourcePage,
  };
}

interface TextParagraph {
  index: number;
  start: number;
  end: number;
  text: string;
}

function splitParagraphsWithOffsets(text: string): TextParagraph[] {
  const out: TextParagraph[] = [];
  const len = text.length;
  let pos = 0;
  let index = 0;
  while (pos < len) {
    while (pos < len && (text[pos] === "\n" || text[pos] === "\r")) pos += 1;
    if (pos >= len) break;
    const start = pos;
    let sep = text.indexOf("\n\n", start);
    if (sep < 0) sep = len;
    const slice = text.slice(start, sep).trim();
    if (slice) {
      out.push({ index, start, end: sep, text: slice });
      index += 1;
    }
    pos = sep + 2;
  }
  return out;
}

function splitIntoSequentialChunks(text: string, pageSize: number): string[] {
  const size = Math.max(1000, pageSize);
  if (text.length <= size) return [text];

  const chunks: string[] = [];
  let cursor = 0;
  while (cursor < text.length) {
    let end = Math.min(text.length, cursor + size);
    if (end < text.length) {
      // Prefer paragraph break, then newline, then whitespace, inside the second half of the chunk.
      const minBreak = cursor + Math.floor(size * 0.5);
      const paraBreak = text.lastIndexOf("\n\n", end);
      if (paraBreak >= minBreak) {
        end = paraBreak;
      } else {
        const lineBreak = text.lastIndexOf("\n", end);
        if (lineBreak >= minBreak) {
          end = lineBreak;
        } else {
          const spaceBreak = text.lastIndexOf(" ", end);
          if (spaceBreak >= minBreak) {
            end = spaceBreak;
          }
        }
      }
      // Never split a UTF-16 surrogate pair.
      if (end > cursor && end < text.length) {
        const prev = text.charCodeAt(end - 1);
        if (prev >= 0xd800 && prev <= 0xdbff) end -= 1;
      }
    }
    const piece = text.slice(cursor, end).trim();
    if (piece) chunks.push(piece);
    cursor = end;
    while (cursor < text.length && (text[cursor] === "\n" || text[cursor] === "\r" || text[cursor] === " ")) {
      cursor += 1;
    }
  }
  return chunks.length ? chunks : [text];
}

const PRIORITY_RULE_OR_NUMBER_RE =
  /(?:\d+(?:[.,]\d+)?%|\$\s?\d|\d+\s?(?:days?|weeks?|months?|years?|x|k|m|b)\b|\b(?:exception|except|unless|caveat|limitation|cannot|can't|not eligible|only if|price increase|price decrease|annual|monthly|weekly|billing|grace period|pause|paused|chargeback|refund)\b)/i;

function clipCenteredExcerpt(paragraph: TextParagraph, focusOffset: number | null, maxChars: number): string {
  if (paragraph.text.length <= maxChars) return paragraph.text;
  if (focusOffset === null) {
    return `${paragraph.text.slice(0, maxChars - 16).trimEnd()} [... clipped]`;
  }
  const rel = Math.max(0, Math.min(paragraph.text.length, focusOffset - paragraph.start));
  const half = Math.floor((maxChars - 32) / 2);
  const start = Math.max(0, rel - half);
  const end = Math.min(paragraph.text.length, start + (maxChars - 32));
  const prefix = start > 0 ? "[...] " : "";
  const suffix = end < paragraph.text.length ? " [...]" : "";
  return `${prefix}${paragraph.text.slice(start, end).trim()}${suffix}`;
}

function buildSmartFirstPage(
  ref: string,
  fullText: string,
  pageSize: number,
  totalPages: number,
  matchedOffsets: readonly number[],
): string {
  const paragraphs = splitParagraphsWithOffsets(fullText);
  if (paragraphs.length === 0) return fullText.slice(0, pageSize);

  const selected = new Map<number, string>();
  let usedChars = 0;
  const maxSingleParagraph = Math.min(2800, Math.floor(pageSize * 0.28));

  const tryAdd = (idx: number, focusOffset: number | null = null): boolean => {
    if (idx < 0 || idx >= paragraphs.length) return false;
    if (selected.has(idx)) return true;
    const p = paragraphs[idx]!;
    const excerpt = clipCenteredExcerpt(p, focusOffset, maxSingleParagraph);
    const needed = excerpt.length + 12;
    if (usedChars + needed > pageSize - 180 && selected.size > 0) return false;
    selected.set(idx, excerpt);
    usedChars += needed;
    return true;
  };

  // Tier 1: opening (first 2 paragraphs) and closing (last 2 paragraphs).
  tryAdd(0);
  tryAdd(1);
  tryAdd(paragraphs.length - 1);
  tryAdd(paragraphs.length - 2);

  // Tier 2: +/- 2 paragraphs around every matched quote offset.
  for (const offset of matchedOffsets) {
    const hit = paragraphs.find((p) => offset >= p.start && offset <= p.end);
    if (!hit) continue;
    tryAdd(hit.index, offset);
    for (const delta of [-1, 1, -2, 2]) {
      tryAdd(hit.index + delta);
    }
  }

  // Tier 3: paragraphs with numbers, percentages, prices, or rule conditions/exceptions.
  for (const p of paragraphs) {
    if (selected.has(p.index)) continue;
    if (PRIORITY_RULE_OR_NUMBER_RE.test(p.text)) {
      if (!tryAdd(p.index)) break;
    }
  }

  // Tier 4: fill any remaining space from early document paragraphs.
  for (const p of paragraphs) {
    if (selected.has(p.index)) continue;
    if (!tryAdd(p.index)) break;
  }

  const ordered = [...selected.keys()].sort((a, b) => a - b);
  const parts: string[] = [];
  let prevIdx = -1;
  for (const idx of ordered) {
    if (prevIdx >= 0 && idx > prevIdx + 1) {
      parts.push(
        `[... ${idx - prevIdx - 1} paragraph(s) omitted; call verify_my_playbook action="read_source" source_ref="${ref}" page=2..${totalPages} or query="..." to read more ...]`,
      );
    }
    parts.push(selected.get(idx)!);
    prevIdx = idx;
  }
  if (ordered.length > 0 && ordered[ordered.length - 1]! < paragraphs.length - 1) {
    parts.push(
      `[... more text follows; call verify_my_playbook action="read_source" source_ref="${ref}" page=2..${totalPages} or query="..." to read more ...]`,
    );
  }
  return parts.join("\n\n");
}

export interface PaginateSourcePageOptions {
  page?: number;
  query?: string;
  pageSize?: number;
  matchedOffsets?: readonly number[];
}

/**
 * Formats a source page for `verify_my_playbook`:
 * - Short pages return full text on page 1 (`total_pages: 1`, `truncated: false`).
 * - Long pages return a smart digest on page 1 (opening, +/-2 paragraphs around matched quotes,
 *   numeric/rule paragraphs, closing) and full sequential text on pages `2..total_pages`.
 * - Optional `query` returns matching paragraphs with +/-1 neighboring paragraph.
 */
export function paginateSourcePage(
  source: PlaybookSource,
  fetchedPage: FetchedSourcePage | undefined,
  options: PaginateSourcePageOptions = {},
): PlaybookReviewSourcePage {
  const url = typeof source.url === "string" && source.url.trim() ? source.url.trim() : null;
  if (!url) {
    return {
      ref: source.ref,
      url: null,
      final_url: null,
      fetch_status: "offline",
      title: source.title || null,
      page: 1,
      total_pages: 0,
      total_chars: 0,
      truncated: false,
      content: null,
      detail: "Source has no public URL (offline or user-provided text).",
    };
  }
  if (!fetchedPage || fetchedPage.status !== "ok" || !fetchedPage.text) {
    return {
      ref: source.ref,
      url,
      final_url: fetchedPage?.finalUrl ?? null,
      fetch_status: fetchedPage?.status ?? "unreachable",
      title: fetchedPage?.title ?? null,
      page: 1,
      total_pages: 0,
      total_chars: 0,
      truncated: false,
      content: null,
      detail: fetchedPage?.detail ?? "Source page could not be fetched.",
    };
  }

  const fullText = fetchedPage.text;
  const totalChars = fullText.length;
  const pageSize = Math.max(1000, options.pageSize ?? DEFAULT_SOURCE_PAGE_CHARS);
  const requestedPage = Math.max(1, options.page ?? 1);
  const rawQuery = typeof options.query === "string" ? options.query.trim() : "";

  if (rawQuery) {
    const paragraphs = splitParagraphsWithOffsets(fullText);
    const lowerQuery = rawQuery.toLowerCase();
    const tokens = lowerQuery
      .split(/\s+/)
      .map((t) => t.trim())
      .filter((t) => t.length >= 2);
    const hitIndices: number[] = [];
    for (const p of paragraphs) {
      const lower = p.text.toLowerCase();
      if (lower.includes(lowerQuery) || (tokens.length > 1 && tokens.every((tok) => lower.includes(tok)))) {
        hitIndices.push(p.index);
      }
    }
    if (hitIndices.length === 0) {
      return {
        ref: source.ref,
        url,
        final_url: fetchedPage.finalUrl,
        fetch_status: "ok",
        title: fetchedPage.title,
        page: 1,
        total_pages: 0,
        total_chars: totalChars,
        truncated: false,
        content: "",
        query_matches: 0,
        detail: `No paragraphs matched query "${rawQuery}".`,
      };
    }
    const expanded = new Set<number>();
    for (const idx of hitIndices) {
      for (const delta of [-1, 0, 1]) {
        const next = idx + delta;
        if (next >= 0 && next < paragraphs.length) expanded.add(next);
      }
    }
    const ordered = [...expanded].sort((a, b) => a - b);
    const joinedParts: string[] = [];
    let prev = -1;
    for (const idx of ordered) {
      if (prev >= 0 && idx > prev + 1) joinedParts.push("[... omitted ...]");
      joinedParts.push(paragraphs[idx]!.text);
      prev = idx;
    }
    const queryChunks = splitIntoSequentialChunks(joinedParts.join("\n\n"), pageSize);
    const clampedPage = Math.min(requestedPage, queryChunks.length);
    return {
      ref: source.ref,
      url,
      final_url: fetchedPage.finalUrl,
      fetch_status: "ok",
      title: fetchedPage.title,
      page: clampedPage,
      total_pages: queryChunks.length,
      total_chars: totalChars,
      truncated: queryChunks.length > 1 || expanded.size < paragraphs.length,
      content: queryChunks[clampedPage - 1] ?? "",
      query_matches: hitIndices.length,
      detail: null,
    };
  }

  if (totalChars <= pageSize) {
    return {
      ref: source.ref,
      url,
      final_url: fetchedPage.finalUrl,
      fetch_status: "ok",
      title: fetchedPage.title,
      page: 1,
      total_pages: 1,
      total_chars: totalChars,
      truncated: false,
      content: fullText,
      detail: null,
    };
  }

  const fullChunks = splitIntoSequentialChunks(fullText, pageSize);
  const totalPages = 1 + fullChunks.length;
  const clampedPage = Math.min(requestedPage, totalPages);
  const content =
    clampedPage === 1
      ? buildSmartFirstPage(source.ref, fullText, pageSize, totalPages, options.matchedOffsets ?? [])
      : (fullChunks[clampedPage - 2] ?? "");

  return {
    ref: source.ref,
    url,
    final_url: fetchedPage.finalUrl,
    fetch_status: "ok",
    title: fetchedPage.title,
    page: clampedPage,
    total_pages: totalPages,
    total_chars: totalChars,
    truncated: true,
    content,
    detail:
      clampedPage === 1
        ? `Showing smart digest (page 1 of ${totalPages}); call read_source with page 2..${totalPages} or query for full text.`
        : null,
  };
}

export interface ValidateReviewChecksOptions {
  hasAnyMutation: boolean;
  hasFetchedSourcePage: boolean;
  content: PlaybookContent;
  pagesByNormalizedUrl: ReadonlyMap<string, FetchedSourcePage>;
}

export interface ValidateReviewChecksResult {
  issues: PlaybookValidationIssue[];
  unmatched_evidence: PlaybookReviewUnmatchedEvidence[];
  checks: PlaybookReviewCheckInput[];
}

/**
 * Validates the 9 review checklist answers submitted to `verify_my_playbook` and verifies every
 * cited `source_evidence` sentence verbatim against the fetched source pages.
 */
export function validatePlaybookReviewChecks(
  rawChecks: unknown,
  options: ValidateReviewChecksOptions,
): ValidateReviewChecksResult {
  const issues: PlaybookValidationIssue[] = [];
  const unmatched_evidence: PlaybookReviewUnmatchedEvidence[] = [];
  const parsed: PlaybookReviewCheckInput[] = [];

  if (!Array.isArray(rawChecks) || rawChecks.length !== PLAYBOOK_REVIEW_QUESTION_IDS.length) {
    issues.push({
      severity: "error",
      code: "REVIEW_CHECKS_INCOMPLETE",
      path: "checks",
      message: `checks must contain all ${PLAYBOOK_REVIEW_QUESTION_IDS.length} review questions (q1 through q9).`,
    });
    return { issues, unmatched_evidence, checks: parsed };
  }

  const seenQuestions = new Set<string>();
  let anyFixed = false;

  const sourceByRef = new Map<string, PlaybookSource>();
  for (const src of options.content.sources ?? []) {
    if (typeof src.ref === "string" && src.ref.trim()) {
      sourceByRef.set(src.ref.trim(), src);
    }
  }
  const preparedCache = new Map<string, PreparedPageCacheEntry>();

  for (let i = 0; i < rawChecks.length; i += 1) {
    const raw = rawChecks[i];
    const path = `checks[${i}]`;
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      issues.push({
        severity: "error",
        code: "INVALID_TYPE",
        path,
        message: "Each check entry must be an object with question, verdict, and note.",
      });
      continue;
    }
    const obj = raw as Record<string, unknown>;
    const q = typeof obj.question === "string" ? obj.question.trim() : "";
    if (!PLAYBOOK_REVIEW_QUESTION_ID_SET.has(q)) {
      issues.push({
        severity: "error",
        code: "INVALID_REVIEW_QUESTION",
        path: `${path}.question`,
        message: `question must be one of ${PLAYBOOK_REVIEW_QUESTION_IDS.join(", ")}.`,
      });
      continue;
    }
    if (seenQuestions.has(q)) {
      issues.push({
        severity: "error",
        code: "DUPLICATE_REVIEW_QUESTION",
        path: `${path}.question`,
        message: `Duplicate answer for review question "${q}".`,
      });
      continue;
    }
    seenQuestions.add(q);
    const questionId = q as PlaybookReviewQuestionId;

    const verdict = obj.verdict;
    if (verdict !== "ok" && verdict !== "fixed") {
      issues.push({
        severity: "error",
        code: "INVALID_REVIEW_VERDICT",
        path: `${path}.verdict`,
        message: 'verdict must be "ok" or "fixed".',
      });
      continue;
    }
    if (verdict === "fixed") anyFixed = true;

    const note = typeof obj.note === "string" ? obj.note.trim() : "";
    if (note.length < 2 || note.length > 600) {
      issues.push({
        severity: "error",
        code: "INVALID_REVIEW_NOTE",
        path: `${path}.note`,
        message: "note must be between 2 and 600 characters.",
      });
      continue;
    }

    let sourceEvidence: PlaybookQuote[] | undefined;
    if (obj.source_evidence !== undefined) {
      if (!Array.isArray(obj.source_evidence) || obj.source_evidence.length > 5) {
        issues.push({
          severity: "error",
          code: "INVALID_SOURCE_EVIDENCE",
          path: `${path}.source_evidence`,
          message: "source_evidence must be an array of at most 5 quotes.",
        });
        continue;
      }
      sourceEvidence = [];
      for (let j = 0; j < obj.source_evidence.length; j += 1) {
        const ev = obj.source_evidence[j];
        const evPath = `${path}.source_evidence[${j}]`;
        if (!ev || typeof ev !== "object" || Array.isArray(ev)) {
          issues.push({
            severity: "error",
            code: "INVALID_SOURCE_EVIDENCE",
            path: evPath,
            message: "Each source_evidence item must be an object with ref and text.",
          });
          continue;
        }
        const evObj = ev as Record<string, unknown>;
        const evRef = typeof evObj.ref === "string" ? evObj.ref.trim() : "";
        const evText = typeof evObj.text === "string" ? evObj.text.trim() : "";
        const fromImage = evObj.from_image === true;
        if (!evRef || !evText || evText.length > 500) {
          issues.push({
            severity: "error",
            code: "INVALID_SOURCE_EVIDENCE",
            path: evPath,
            message: "Each source_evidence item requires a non-empty ref and verbatim text (<= 500 chars).",
          });
          continue;
        }
        sourceEvidence.push({ ref: evRef, text: evText, ...(fromImage ? { from_image: true } : {}) });

        if (fromImage) continue;

        const src = sourceByRef.get(evRef);
        if (!src) {
          unmatched_evidence.push({
            question: questionId,
            ref: evRef,
            url: null,
            text: evText,
            reason: "unknown_ref",
            detail: `Source ref "${evRef}" is not listed in content.sources.`,
          });
          continue;
        }
        const url = typeof src.url === "string" && src.url.trim() ? src.url.trim() : null;
        if (!url) continue; // Offline source cannot be text-checked on the server.
        const normUrl = normalizeSourceFetchUrl(url);
        const page = options.pagesByNormalizedUrl.get(normUrl);
        if (!page) continue;
        if (page.status === "bad_url" || page.status === "dns_failed") {
          unmatched_evidence.push({
            question: questionId,
            ref: evRef,
            url,
            text: evText,
            reason: "bad_source_url",
            detail: page.detail ?? `Source URL could not be resolved (${page.status}).`,
          });
          continue;
        }
        if (page.status !== "ok" || !page.text) continue;
        const prepared = getPreparedPage(preparedCache, normUrl, page.text);
        if (!findQuote(prepared.nfcText, evText, { preparedHaystack: prepared.haystack })) {
          unmatched_evidence.push({
            question: questionId,
            ref: evRef,
            url,
            text: evText,
            reason: "not_found",
            detail: "source_evidence quote was not found verbatim on the cited source page.",
          });
        }
      }
    }

    if (
      verdict === "fixed" &&
      SOURCE_EVIDENCE_REQUIRED_QUESTIONS.has(questionId) &&
      options.hasFetchedSourcePage &&
      (!sourceEvidence || sourceEvidence.length === 0)
    ) {
      issues.push({
        severity: "error",
        code: "MISSING_SOURCE_EVIDENCE",
        path: `${path}.source_evidence`,
        message: `Question ${questionId} marked "fixed" requires at least one verbatim source_evidence quote from the source page.`,
      });
    }

    parsed.push({
      question: questionId,
      verdict,
      note,
      ...(sourceEvidence ? { source_evidence: sourceEvidence } : {}),
    });
  }

  for (const requiredQ of PLAYBOOK_REVIEW_QUESTION_IDS) {
    if (!seenQuestions.has(requiredQ)) {
      issues.push({
        severity: "error",
        code: "MISSING_REVIEW_QUESTION",
        path: "checks",
        message: `Missing answer for review question "${requiredQ}".`,
      });
    }
  }

  if (anyFixed && !options.hasAnyMutation) {
    issues.push({
      severity: "error",
      code: "FIX_WITHOUT_CHANGES",
      path: "checks",
      message:
        'At least one check has verdict "fixed", but no changes (title, summary, applies_to, patch, or my_notes) were provided.',
    });
  }

  return { issues, unmatched_evidence, checks: parsed };
}

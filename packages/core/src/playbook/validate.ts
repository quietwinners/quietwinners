// Deterministic three-tier validator for PlaybookContent v3: quote format and reference closure,
// open-set tags, structured conditions, stable step IDs, personal notes validation, secret scanning,
// tiered private/public gates, and duplicate detection.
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
  PlaybookMyNotesInput,
  PlaybookPersonalRun,
  PlaybookProofItem,
  PlaybookQualityReport,
  PlaybookQuote,
  PlaybookRelatedLink,
  PlaybookRunLog,
  PlaybookSameSourceMatch,
  PlaybookSource,
  PlaybookStep,
  PlaybookStepNote,
  PlaybookOfficialRelation,
  PlaybookValidationIssue,
  PlaybookValidationResult,
  PlaybookValidationScope,
  StoredPlaybookMyNotes,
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
  PLAYBOOK_PROOF_OUTCOMES,
  PLAYBOOK_RUN_OUTCOMES,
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
export const STEP_ID_RE = /^[a-z0-9][a-z0-9_-]{0,31}$/;
export const MAX_PLAYBOOK_QUOTE_CHARS = 500;
export const MAX_PLAYBOOK_QUOTES_PER_BLOCK = 10;
export const MAX_PUBLIC_SOURCE_QUOTES_CHARS = 400;
// `[R1]`, `[R1, R2]`, `[R1 02:08]` (legacy bracket refs) and prose links to a source: `[their policy](R2)`.
const STRICT_BRACKET_REF_RE = /\[(R[1-9]\d*(?:\s*,\s*R[1-9]\d*)*)\]/g;
const INLINE_REF_RE =
  /\[(R[1-9]\d*(?:\s*,\s*R[1-9]\d*)+)\]|\[(R[1-9]\d*)(?:\s+[^\]]{1,80})?\]|\[[^\]\n]{1,120}\]\((R[1-9]\d*)\)/g;
const SOURCE_LINK_RE = /\[([^\]\n]{1,120})\]\((R[1-9]\d*)\)/g;
const FENCED_CODE_RE = /```[\s\S]*?```/g;
const CODE_SPAN_RE = /`[^`\n]+`/g;
// What is left once valid citations are gone but still looks like one: `[R1-R3]`, `[text](R1, R2)`, `[text](https://...)`.
// Lengths are capped so that a pasted page full of brackets still scans in linear time.
const MALFORMED_CITATION_RE = /\[[^\]\n]{1,400}\]\([^)\n]{0,400}\)|\[R\d[^\]\n]{0,200}\]/g;

// Legacy attribution tags kept for stripping older playbooks when rendering plain text.
const ASCII_ATTRIBUTION_TAG_RE = /\[(?:inference|unverified)\]/gi;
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

/** Refs cited via `[label](R#)` markdown source links (ignoring fenced code blocks and inline code spans). */
export function extractSourceLinkRefs(text: string): string[] {
  const out: string[] = [];
  const prose = text.replace(FENCED_CODE_RE, " ").replace(CODE_SPAN_RE, " ");
  const re = new RegExp(SOURCE_LINK_RE.source, "g");
  let match: RegExpExecArray | null;
  while ((match = re.exec(prose)) !== null) {
    if (match[2]) out.push(match[2]);
  }
  return out;
}

function stripNonProseForTagCheck(text: string): string {
  return text
    .replace(FENCED_CODE_RE, " ")
    .replace(CODE_SPAN_RE, " ")
    .replace(SOURCE_LINK_RE, " ");
}

function findLegacyBracketRefs(text: string, declaredRefs: ReadonlySet<string>): string[] {
  if (declaredRefs.size === 0) return [];
  const prose = stripNonProseForTagCheck(text);
  const found: string[] = [];
  const re = new RegExp(STRICT_BRACKET_REF_RE.source, "g");
  let match: RegExpExecArray | null;
  while ((match = re.exec(prose)) !== null) {
    const refs = (match[1] ?? "")
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
    if (refs.length > 0 && refs.every((ref) => declaredRefs.has(ref))) {
      found.push(match[0]);
    }
  }
  return [...new Set(found)];
}

function findLegacyAttributionTags(text: string): string[] {
  const prose = stripNonProseForTagCheck(text);
  const found: string[] = [];
  const re = new RegExp(ASCII_ATTRIBUTION_TAG_RE.source, "gi");
  let match: RegExpExecArray | null;
  while ((match = re.exec(prose)) !== null) {
    found.push(match[0]);
  }
  return [...new Set(found)];
}

/** Prose without citation and attribution tags, for places that show plain text. */
export function stripCitationTags(text: string): string {
  return text
    .replace(SOURCE_LINK_RE, "$1")
    .replace(CITATION_TAG_RE, "")
    .trim();
}

function findMalformedCitations(text: string): string[] {
  const rest = text
    .replace(FENCED_CODE_RE, " ")
    .replace(CODE_SPAN_RE, " ")
    .replace(INLINE_REF_RE, " ");
  return [...new Set(rest.match(MALFORMED_CITATION_RE) ?? [])];
}

function hasLegacyAttributionTag(text: string): boolean {
  const prose = text.replace(FENCED_CODE_RE, " ").replace(CODE_SPAN_RE, " ");
  return INFERENCE_TAG_RE.test(prose) || UNVERIFIED_TAG_RE.test(prose);
}

// Skip fenced code blocks, inline backtick spans, and already-escaped backslashes (\\)
// so only standalone literal \n / \r\n sequences unescape. File paths belong in backticks.
const UNESCAPE_SKIP_OR_NL_RE = /```[\s\S]*?```|`[^`\n]+`|\\\\|\\r\\n|\\n/g;

/** Replaces literal two-character `\n` (and `\r\n`) escape sequences with real line breaks outside code and paths. */
export function unescapeLiteralNewlines(text: string): string {
  return text.replace(UNESCAPE_SKIP_OR_NL_RE, (match) => {
    if (match === "\\r\\n" || match === "\\n") return "\n";
    return match;
  });
}

/**
 * Assigns stable step IDs (`s1`, `s2`, ...) to steps that do not carry one while preserving existing
 * IDs and never reusing IDs listed in `reservedStepIds` (for example removed steps that notes still
 * reference).
 */
export function assignPlaybookStepIds(
  steps: readonly PlaybookStep[],
  reservedStepIds?: ReadonlySet<string>,
): PlaybookStep[] {
  const used = new Set<string>();
  let maxNum = 0;
  const noteId = (id: string) => {
    used.add(id);
    const match = /^s([1-9]\d*)$/.exec(id);
    if (match) {
      const n = Number.parseInt(match[1]!, 10);
      if (Number.isSafeInteger(n) && n > maxNum) maxNum = n;
    }
  };
  if (reservedStepIds) {
    for (const id of reservedStepIds) {
      if (STEP_ID_RE.test(id)) noteId(id);
    }
  }
  for (const step of steps) {
    if (typeof step.id === "string" && STEP_ID_RE.test(step.id.trim())) {
      noteId(step.id.trim());
    }
  }

  const assignedInPass = new Set<string>();
  return steps.map((step) => {
    const rawId = typeof step.id === "string" ? step.id.trim() : "";
    if (rawId && STEP_ID_RE.test(rawId) && !assignedInPass.has(rawId)) {
      assignedInPass.add(rawId);
      return { ...step, id: rawId };
    }
    let candidate = "";
    do {
      maxNum += 1;
      candidate = `s${maxNum}`;
    } while (used.has(candidate) || assignedInPass.has(candidate));
    used.add(candidate);
    assignedInPass.add(candidate);
    return { ...step, id: candidate };
  });
}

/**
 * Ensures every step on a playbook carries a stable `id` (`s1`, `s2`, ...) on read without
 * mutating the input, avoiding any IDs listed in `reservedStepIds`. Legacy playbooks stored
 * without step IDs receive non-colliding IDs immediately so callers can attach `my_notes.step_notes`.
 */
export function ensurePlaybookStepIds(
  content: PlaybookContent,
  reservedStepIds?: ReadonlySet<string>,
): PlaybookContent {
  const steps = content.how_to?.steps;
  if (!Array.isArray(steps) || steps.length === 0) return content;
  const allHaveValidId = steps.every((s) => typeof s.id === "string" && STEP_ID_RE.test(s.id.trim()));
  if (allHaveValidId) return content;
  return {
    ...content,
    how_to: {
      ...content.how_to,
      steps: assignPlaybookStepIds(steps, reservedStepIds),
    },
  };
}

/**
 * Aligns incoming steps from a full-content import or fork against `previousSteps` and
 * `reservedStepIds`:
 * - Explicitly supplied step IDs that exist on `previousSteps` are kept.
 * - Unnumbered steps reuse a previous step's ID ONLY on an exact title match (when unclaimed).
 * - All other steps receive fresh IDs that never collide with `previousSteps` or `reservedStepIds`.
 */
export function alignPlaybookStepIds(
  incomingSteps: readonly PlaybookStep[],
  previousSteps: readonly PlaybookStep[],
  reservedStepIds?: ReadonlySet<string>,
): PlaybookStep[] {
  const prevWithIds = assignPlaybookStepIds(previousSteps);
  const used = new Set<string>();
  if (reservedStepIds) {
    for (const id of reservedStepIds) {
      if (STEP_ID_RE.test(id)) used.add(id);
    }
  }
  const prevIdSet = new Set<string>();
  for (const prev of prevWithIds) {
    if (prev.id) {
      used.add(prev.id);
      prevIdSet.add(prev.id);
    }
  }

  const claimedPrevIds = new Set<string>();
  // First pass: claim any explicit valid IDs matching a current previous step.
  const firstPass: Array<{ step: PlaybookStep; resolvedId?: string }> = incomingSteps.map((step) => {
    const rawId = typeof step.id === "string" ? step.id.trim() : "";
    if (rawId && STEP_ID_RE.test(rawId) && prevIdSet.has(rawId) && !claimedPrevIds.has(rawId)) {
      claimedPrevIds.add(rawId);
      return { step, resolvedId: rawId };
    }
    // Strip unowned/deleted/missing IDs so step alignment never hijacks a removed step's ID.
    const withoutId: PlaybookStep = { ...step };
    delete withoutId.id;
    return { step: withoutId };
  });

  // Queue unclaimed previous step IDs by exact trimmed title.
  const prevIdsByTitle = new Map<string, string[]>();
  for (const prev of prevWithIds) {
    if (!prev.id || claimedPrevIds.has(prev.id)) continue;
    const key = prev.title.trim();
    const list = prevIdsByTitle.get(key);
    if (list) list.push(prev.id);
    else prevIdsByTitle.set(key, [prev.id]);
  }

  const aligned: PlaybookStep[] = firstPass.map(({ step, resolvedId }) => {
    if (resolvedId) return { ...step, id: resolvedId };
    const titleKey = step.title.trim();
    const queue = prevIdsByTitle.get(titleKey);
    if (queue && queue.length > 0) {
      const matchedId = queue.shift()!;
      claimedPrevIds.add(matchedId);
      return { ...step, id: matchedId };
    }
    return step;
  });

  return assignPlaybookStepIds(aligned, used);
}

/**
 * Strips removed legacy fields (`first_test`, `my_runs`, `at_a_glance.cost_note`, `how_to.checks`,
 * `sources[].excerpt`) from an older playbook before strict v3 validation, returning the user's
 * own `first_test` and `my_runs` so callers can migrate them into `my_notes` without data loss.
 */
export function stripLegacyPlaybookFields(content: PlaybookContent): {
  cleaned: PlaybookContent;
  migratedFirstTest: PlaybookFirstTest | null;
  migratedRuns: PlaybookPersonalRun[];
} {
  const cloned = JSON.parse(JSON.stringify(content)) as PlaybookContent;
  const migratedFirstTest: PlaybookFirstTest | null =
    cloned.first_test && cloned.first_test.experiment?.trim() && cloned.first_test.kill_criteria?.trim()
      ? {
          experiment: cloned.first_test.experiment.trim(),
          ...(cloned.first_test.pass_signal?.trim()
            ? { pass_signal: cloned.first_test.pass_signal.trim() }
            : {}),
          kill_criteria: cloned.first_test.kill_criteria.trim(),
        }
      : null;

  const migratedRuns: PlaybookPersonalRun[] = [];
  if (Array.isArray(cloned.my_runs)) {
    for (const run of cloned.my_runs) {
      if (!run || !run.date || !run.summary) continue;
      migratedRuns.push({
        date: run.date,
        outcome: run.outcome,
        summary: run.summary,
        ...(run.project?.trim() ? { source_note: `Project: ${run.project.trim()}` } : {}),
      });
    }
  }

  delete cloned.first_test;
  delete cloned.my_runs;
  if (cloned.at_a_glance) {
    delete cloned.at_a_glance.cost_note;
  }
  if (cloned.how_to) {
    delete cloned.how_to.checks;
  }
  if (Array.isArray(cloned.sources)) {
    for (const src of cloned.sources) {
      if (src) delete src.excerpt;
    }
  }

  return { cleaned: cloned, migratedFirstTest, migratedRuns };
}

/**
 * Collapses step notes whose `step_id` is not in `activeStepIds` into the single playbook-level
 * (`step_id: null`) entry, preserving order and combining notes/examples without losing data.
 */
function collapseOrphanStepNotes(
  entries: readonly PlaybookStepNote[],
  activeStepIds: ReadonlySet<string>,
): NormalizedStepNote[] {
  const buckets = new Map<string | null, { noteParts: string[]; examples: PlaybookExampleArtifact[] }>();
  const order: Array<string | null> = [];
  const getBucket = (key: string | null) => {
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { noteParts: [], examples: [] };
      buckets.set(key, bucket);
      order.push(key);
    }
    return bucket;
  };
  for (const item of entries) {
    const rawKey = typeof item.step_id === "string" && item.step_id.trim() ? item.step_id.trim() : null;
    const key = rawKey !== null && activeStepIds.has(rawKey) ? rawKey : null;
    const noteText = typeof item.note === "string" ? item.note.trim() : "";
    const examplesList = Array.isArray(item.examples) ? item.examples : [];
    if (!noteText && examplesList.length === 0) continue;
    const bucket = getBucket(key);
    if (noteText) bucket.noteParts.push(noteText);
    for (const ex of examplesList) bucket.examples.push({ ...ex });
  }
  const out: NormalizedStepNote[] = [];
  for (const key of order) {
    const bucket = buckets.get(key)!;
    const mergedNote = bucket.noteParts.length > 0 ? bucket.noteParts.join("\n\n") : undefined;
    const mergedExamples = bucket.examples.length > 0 ? bucket.examples : undefined;
    if (!mergedNote && !mergedExamples) continue;
    out.push({
      step_id: key,
      ...(mergedNote !== undefined ? { note: mergedNote } : {}),
      ...(mergedExamples !== undefined ? { examples: mergedExamples } : {}),
    });
  }
  return out;
}

/**
 * Maps step notes whose `step_id` no longer matches any current step to the single playbook-level
 * (`step_id: null`) entry so reads and writes share one consistent entry per step (and one at playbook level).
 */
export function reconcileMyNotesStepIds(
  notes: readonly StoredPlaybookMyNotes[],
  steps: readonly PlaybookStep[],
): StoredPlaybookMyNotes[] {
  const validIds = new Set<string>();
  for (const step of steps) {
    if (typeof step.id === "string" && step.id.trim()) validIds.add(step.id.trim());
  }
  return notes.map((entry) => ({
    ...entry,
    step_notes: collapseOrphanStepNotes(entry.step_notes, validIds),
  }));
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

function parseQuotes(
  raw: unknown,
  path: string,
  issues: PlaybookValidationIssue[],
): PlaybookQuote[] {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) {
    issues.push({
      severity: "error",
      code: "INVALID_TYPE",
      path,
      message: `${path} must be an array of { ref, text, from_image? } quote objects.`,
    });
    return [];
  }
  if (raw.length > MAX_PLAYBOOK_QUOTES_PER_BLOCK) {
    issues.push({
      severity: "error",
      code: "TOO_MANY_ITEMS",
      path,
      message: `${path} may contain at most ${MAX_PLAYBOOK_QUOTES_PER_BLOCK} quotes.`,
    });
  }
  const out: PlaybookQuote[] = [];
  raw.slice(0, MAX_PLAYBOOK_QUOTES_PER_BLOCK).forEach((entry, idx) => {
    const p = `${path}[${idx}]`;
    if (!isPlainObject(entry)) {
      issues.push({
        severity: "error",
        code: "INVALID_TYPE",
        path: p,
        message: "Each quote must be an object with ref and text.",
      });
      return;
    }
    const ref = typeof entry.ref === "string" ? entry.ref.trim() : "";
    const text = cleanOptionalString(entry.text, `${p}.text`, issues) ?? "";
    let ok = true;
    if (!REF_ID_RE.test(ref)) {
      issues.push({
        severity: "error",
        code: "INVALID_REF",
        path: `${p}.ref`,
        message: 'Quote ref must follow "R1", "R2", ... format.',
      });
      ok = false;
    }
    if (!text) {
      issues.push({
        severity: "error",
        code: "REQUIRED_FIELD",
        path: `${p}.text`,
        message: "Quote text is required.",
      });
      ok = false;
    } else if (Array.from(text).length > MAX_PLAYBOOK_QUOTE_CHARS) {
      issues.push({
        severity: "error",
        code: "TOO_LONG",
        path: `${p}.text`,
        message: `Quote text must be at most ${MAX_PLAYBOOK_QUOTE_CHARS} characters; split longer passages into separate quotes.`,
      });
      ok = false;
    }
    let fromImage: boolean | undefined;
    if (entry.from_image !== undefined && entry.from_image !== null) {
      if (typeof entry.from_image !== "boolean") {
        issues.push({
          severity: "error",
          code: "INVALID_TYPE",
          path: `${p}.from_image`,
          message: "Quote from_image must be a boolean.",
        });
        ok = false;
      } else if (entry.from_image) {
        fromImage = true;
      }
    }
    if (ok) {
      out.push({
        ref,
        text,
        ...(fromImage ? { from_image: true } : {}),
      });
    }
  });
  return out;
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
        const rawBad = cleanOptionalString(ex.bad, `${p}.bad`, issues) ?? "";
        const rawGood = cleanOptionalString(ex.good, `${p}.good`, issues) ?? "";
        const bad = rawBad ? unescapeLiteralNewlines(rawBad) : "";
        const good = rawGood ? unescapeLiteralNewlines(rawGood) : "";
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
        const rawText = cleanOptionalString(ex.text, `${p}.text`, issues) ?? "";
        const rawStyle = cleanOptionalString(ex.style, `${p}.style`, issues);
        if (!rawText) {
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
          // Auto-convert literal two-character \n into real line breaks except in code snippets.
          const text = style === "code" ? rawText : unescapeLiteralNewlines(rawText);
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

export interface ValidateMyNotesResult {
  ok: boolean;
  notes: PlaybookMyNotesInput;
  hasRuns: boolean;
  hasAnyField: boolean;
  issues: PlaybookValidationIssue[];
}

/** Validates and normalizes `my_notes` (personal adaptations, examples, first_test, and runs). */
export function validatePlaybookMyNotes(raw: unknown): ValidateMyNotesResult {
  const issues: PlaybookValidationIssue[] = [];
  if (!isPlainObject(raw)) {
    issues.push({
      severity: "error",
      code: "INVALID_TYPE",
      path: "my_notes",
      message: "my_notes must be an object.",
    });
    return { ok: false, notes: {}, hasRuns: false, hasAnyField: false, issues };
  }

  scanSecretsInUnknown(raw, "my_notes", issues);

  const allowedKeys = new Set(["project_id", "step_notes", "first_test", "runs", "append_runs"]);
  for (const key of Object.keys(raw)) {
    if (raw[key] !== undefined && !allowedKeys.has(key)) {
      issues.push({
        severity: "error",
        code: "UNKNOWN_FIELD",
        path: `my_notes.${key}`,
        message: `Unknown my_notes field "${key}".`,
      });
    }
  }

  const out: PlaybookMyNotesInput = {};
  let hasAnyField = false;

  if (raw.project_id !== undefined) {
    if (raw.project_id === null) {
      out.project_id = null;
    } else if (typeof raw.project_id === "string") {
      const trimmed = raw.project_id.trim();
      if (!trimmed || trimmed.length > 64) {
        issues.push({
          severity: "error",
          code: "INVALID_VALUE",
          path: "my_notes.project_id",
          message: "my_notes.project_id must be a non-empty string (up to 64 characters) or null.",
        });
      } else {
        out.project_id = trimmed;
      }
    } else {
      issues.push({
        severity: "error",
        code: "INVALID_TYPE",
        path: "my_notes.project_id",
        message: "my_notes.project_id must be a string or null.",
      });
    }
  }

  if (raw.step_notes !== undefined) {
    hasAnyField = true;
    if (!Array.isArray(raw.step_notes)) {
      issues.push({
        severity: "error",
        code: "INVALID_TYPE",
        path: "my_notes.step_notes",
        message: "my_notes.step_notes must be an array of { step_id?, note?, examples? } objects.",
      });
    } else {
      const stepNotes: PlaybookStepNote[] = [];
      raw.step_notes.forEach((entry, idx) => {
        const p = `my_notes.step_notes[${idx}]`;
        if (!isPlainObject(entry)) {
          issues.push({ severity: "error", code: "INVALID_TYPE", path: p, message: "Each step_note must be an object." });
          return;
        }
        let stepId: string | null = null;
        if (entry.step_id !== undefined && entry.step_id !== null) {
          if (typeof entry.step_id !== "string" || !STEP_ID_RE.test(entry.step_id.trim())) {
            issues.push({
              severity: "error",
              code: "INVALID_VALUE",
              path: `${p}.step_id`,
              message: "step_id must match a valid step id (lowercase letters, digits, hyphens, underscores) or null.",
            });
          } else {
            stepId = entry.step_id.trim();
          }
        }
        const hasNoteKey = Object.prototype.hasOwnProperty.call(entry, "note") && entry.note !== undefined;
        const hasExamplesKey =
          Object.prototype.hasOwnProperty.call(entry, "examples") && entry.examples !== undefined;
        const explicitClearNote =
          hasNoteKey && (entry.note === null || (typeof entry.note === "string" && entry.note.trim() === ""));
        const explicitClearExamples =
          hasExamplesKey && (entry.examples === null || (Array.isArray(entry.examples) && entry.examples.length === 0));

        const note = cleanOptionalString(entry.note, `${p}.note`, issues);
        const examples = parseExamples(entry.examples, `${p}.examples`, issues);
        if (!hasNoteKey && !hasExamplesKey) {
          issues.push({
            severity: "error",
            code: "REQUIRED_FIELD",
            path: p,
            message:
              "Each step_note requires note or examples (pass null on a field to clear it).",
          });
          return;
        }
        const normalizedItem: PlaybookStepNote = { step_id: stepId };
        if (hasNoteKey) {
          normalizedItem.note = explicitClearNote ? null : note;
        }
        if (hasExamplesKey) {
          normalizedItem.examples = explicitClearExamples ? null : examples;
        }
        stepNotes.push(normalizedItem);
      });
      out.step_notes = stepNotes;
    }
  }

  if (raw.first_test !== undefined) {
    hasAnyField = true;
    if (raw.first_test === null) {
      out.first_test = null;
    } else if (!isPlainObject(raw.first_test)) {
      issues.push({
        severity: "error",
        code: "INVALID_TYPE",
        path: "my_notes.first_test",
        message: "my_notes.first_test must be an object with experiment, optional pass_signal, and kill_criteria, or null.",
      });
    } else {
      const experiment = cleanOptionalString(raw.first_test.experiment, "my_notes.first_test.experiment", issues) ?? "";
      const pass_signal = cleanOptionalString(raw.first_test.pass_signal, "my_notes.first_test.pass_signal", issues);
      const kill_criteria = cleanOptionalString(raw.first_test.kill_criteria, "my_notes.first_test.kill_criteria", issues) ?? "";
      if (!experiment || !kill_criteria) {
        issues.push({
          severity: "error",
          code: "REQUIRED_FIELD",
          path: "my_notes.first_test",
          message: "my_notes.first_test requires non-empty experiment and kill_criteria.",
        });
      } else {
        out.first_test = {
          experiment,
          ...(pass_signal ? { pass_signal } : {}),
          kill_criteria,
        };
      }
    }
  }

  if (raw.runs !== undefined && raw.append_runs !== undefined) {
    issues.push({
      severity: "error",
      code: "INVALID_FIELD",
      path: "my_notes.runs",
      message: "Provide either my_notes.runs or my_notes.append_runs, not both.",
    });
  }

  const parseRunList = (listRaw: unknown, path: string): PlaybookPersonalRun[] => {
    if (!Array.isArray(listRaw)) {
      issues.push({
        severity: "error",
        code: "INVALID_TYPE",
        path,
        message: `${path} must be an array of { date, outcome, summary, source_note? } objects.`,
      });
      return [];
    }
    const runsOut: PlaybookPersonalRun[] = [];
    listRaw.forEach((run, idx) => {
      const p = `${path}[${idx}]`;
      if (!isPlainObject(run)) {
        issues.push({ severity: "error", code: "INVALID_TYPE", path: p, message: "Each run must be an object." });
        return;
      }
      const date = cleanOptionalString(run.date, `${p}.date`, issues) ?? "";
      const outcome = typeof run.outcome === "string" ? run.outcome.trim() : "";
      const summary = cleanOptionalString(run.summary, `${p}.summary`, issues) ?? "";
      const source_note = cleanOptionalString(run.source_note, `${p}.source_note`, issues);
      if (!DAY_DATE_RE.test(date)) {
        issues.push({ severity: "error", code: "INVALID_DATE", path: `${p}.date`, message: "run.date must be YYYY-MM-DD." });
      }
      if (!(PLAYBOOK_RUN_OUTCOMES as readonly string[]).includes(outcome)) {
        issues.push({
          severity: "error",
          code: "INVALID_ENUM",
          path: `${p}.outcome`,
          message: `run.outcome must be one of: ${PLAYBOOK_RUN_OUTCOMES.join(", ")}.`,
        });
      }
      if (!summary) {
        issues.push({ severity: "error", code: "REQUIRED_FIELD", path: `${p}.summary`, message: "run.summary is required." });
      }
      runsOut.push({
        date,
        outcome: (PLAYBOOK_RUN_OUTCOMES as readonly string[]).includes(outcome)
          ? (outcome as PlaybookPersonalRun["outcome"])
          : "mixed",
        summary,
        ...(source_note ? { source_note } : {}),
      });
    });
    return runsOut;
  };

  if (raw.runs !== undefined) {
    hasAnyField = true;
    out.runs = parseRunList(raw.runs, "my_notes.runs");
  }
  if (raw.append_runs !== undefined) {
    hasAnyField = true;
    out.append_runs = parseRunList(raw.append_runs, "my_notes.append_runs");
  }

  const hasRuns = (out.runs?.length ?? 0) > 0 || (out.append_runs?.length ?? 0) > 0;
  return {
    ok: !issues.some((i) => i.severity === "error"),
    notes: out,
    hasRuns,
    hasAnyField,
    issues,
  };
}

type NormalizedStepNote = StoredPlaybookMyNotes["step_notes"][number];

function cloneStepNoteEntry(item: PlaybookStepNote): NormalizedStepNote {
  const noteStr = typeof item.note === "string" && item.note.trim() ? item.note : undefined;
  const exList = Array.isArray(item.examples) && item.examples.length > 0 ? item.examples : undefined;
  return {
    step_id: item.step_id ?? null,
    ...(noteStr !== undefined ? { note: noteStr } : {}),
    ...(exList !== undefined ? { examples: exList.map((ex) => ({ ...ex })) } : {}),
  };
}

function isEmptyStoredStepNote(item: PlaybookStepNote): boolean {
  const hasNote = typeof item.note === "string" && item.note.trim().length > 0;
  const hasExamples = Array.isArray(item.examples) && item.examples.length > 0;
  return !hasNote && !hasExamples;
}

/** True when a patch entry only clears `note` and/or `examples` (sets no new non-empty value). */
export function isClearOnlyStepNote(item: PlaybookStepNote): boolean {
  const setsNote = typeof item.note === "string" && item.note.trim().length > 0;
  const setsExamples = Array.isArray(item.examples) && item.examples.length > 0;
  if (setsNote || setsExamples) return false;
  const clearsNote = item.note === null || (typeof item.note === "string" && item.note.trim() === "");
  const clearsExamples =
    item.examples === null || (Array.isArray(item.examples) && item.examples.length === 0);
  // Also accept legacy empty tombstone `{ step_id }` with both omitted from older callers.
  const bothOmitted = item.note === undefined && item.examples === undefined;
  return clearsNote || clearsExamples || bothOmitted;
}

function applyStepNoteFieldPatch(
  target: { note?: string; examples?: PlaybookExampleArtifact[] },
  patch: PlaybookStepNote,
): void {
  // Legacy bare tombstone `{ step_id }` clears both fields.
  if (patch.note === undefined && patch.examples === undefined) {
    delete target.note;
    delete target.examples;
    return;
  }
  if (patch.note !== undefined) {
    if (patch.note === null || patch.note.trim() === "") {
      delete target.note;
    } else {
      target.note = patch.note;
    }
  }
  if (patch.examples !== undefined) {
    if (patch.examples === null || patch.examples.length === 0) {
      delete target.examples;
    } else {
      target.examples = patch.examples.map((ex) => ({ ...ex }));
    }
  }
}

/**
 * Merges incoming `step_notes` with existing `step_notes` by `step_id` (shared by local and hosted stores):
 * - Passing an empty `incoming` array (`[]`) explicitly clears all step notes.
 * - Unmentioned steps stay untouched; inside a mentioned step, omitted fields (`note` or `examples`)
 *   keep their existing values while `null` (or `""` / `[]`) clears only that field.
 * - When `activeStepIds` is provided:
 *   1. Incoming clear-only entries targeting a step being removed in the same call are applied first.
 *   2. Any remaining existing notes on deleted steps collapse into the single playbook-level
 *      (`step_id: null`) entry before merging, so orphaned notes can be edited or cleared cleanly.
 */
export function mergePlaybookStepNotes(
  existing: readonly PlaybookStepNote[],
  incoming: readonly PlaybookStepNote[],
  activeStepIds?: ReadonlySet<string>,
): NormalizedStepNote[] {
  if (incoming.length === 0) return [];

  // Step 1: Work on a copy of existing entries so we can apply exact-ID clears for deleted steps first.
  const preBuckets = new Map<string | null, { note?: string; examples?: PlaybookExampleArtifact[] }>();
  const preOrder: Array<string | null> = [];
  for (const item of existing) {
    if (isEmptyStoredStepNote(item)) continue;
    const key = typeof item.step_id === "string" && item.step_id.trim() ? item.step_id.trim() : null;
    let bucket = preBuckets.get(key);
    if (!bucket) {
      bucket = {};
      preBuckets.set(key, bucket);
      preOrder.push(key);
    }
    const clean = cloneStepNoteEntry(item);
    if (clean.note) {
      bucket.note = bucket.note ? `${bucket.note}\n\n${clean.note}` : clean.note;
    }
    if (clean.examples) {
      bucket.examples = [...(bucket.examples ?? []), ...clean.examples];
    }
  }

  const remainingIncoming: PlaybookStepNote[] = [];
  for (const item of incoming) {
    const key = typeof item.step_id === "string" && item.step_id.trim() ? item.step_id.trim() : null;
    if (activeStepIds !== undefined && key !== null && !activeStepIds.has(key) && isClearOnlyStepNote(item)) {
      const bucket = preBuckets.get(key);
      if (bucket) {
        applyStepNoteFieldPatch(bucket, item);
      }
      continue;
    }
    remainingIncoming.push(item);
  }

  const preList: NormalizedStepNote[] = [];
  for (const key of preOrder) {
    const bucket = preBuckets.get(key)!;
    if (!bucket.note && (!bucket.examples || bucket.examples.length === 0)) continue;
    preList.push({
      step_id: key,
      ...(bucket.note !== undefined ? { note: bucket.note } : {}),
      ...(bucket.examples && bucket.examples.length > 0 ? { examples: bucket.examples } : {}),
    });
  }

  // Step 2: Collapse any remaining orphaned notes on deleted steps into the single `step_id: null` entry.
  const baseEntries =
    activeStepIds !== undefined ? collapseOrphanStepNotes(preList, activeStepIds) : preList;

  // Step 3: Merge remaining incoming entries per step_id, preserving omitted fields inside each step.
  const buckets = new Map<string | null, { note?: string; examples?: PlaybookExampleArtifact[] }>();
  const order: Array<string | null> = [];
  for (const item of baseEntries) {
    const key = item.step_id ?? null;
    buckets.set(key, {
      ...(item.note !== undefined ? { note: item.note } : {}),
      ...(item.examples ? { examples: item.examples.map((ex) => ({ ...ex })) } : {}),
    });
    order.push(key);
  }

  for (const patch of remainingIncoming) {
    const key = typeof patch.step_id === "string" && patch.step_id.trim() ? patch.step_id.trim() : null;
    let bucket = buckets.get(key);
    if (!bucket) {
      if (isClearOnlyStepNote(patch)) continue;
      bucket = {};
      buckets.set(key, bucket);
      order.push(key);
    }
    applyStepNoteFieldPatch(bucket, patch);
  }

  const out: NormalizedStepNote[] = [];
  for (const key of order) {
    const bucket = buckets.get(key)!;
    if (!bucket.note && (!bucket.examples || bucket.examples.length === 0)) continue;
    out.push({
      step_id: key,
      ...(bucket.note !== undefined ? { note: bucket.note } : {}),
      ...(bucket.examples && bucket.examples.length > 0 ? { examples: bucket.examples } : {}),
    });
  }
  return out;
}

/**
 * Applies a `PlaybookMyNotesInput` patch onto an existing `StoredPlaybookMyNotes` record (or null).
 * Shared by both local and hosted storage backends so `step_notes` merge, `first_test` replace/clear,
 * and `runs` / `append_runs` behave identically everywhere. Returns `null` when the resulting note
 * record is completely empty.
 */
export function mergePlaybookMyNotes(
  existing: StoredPlaybookMyNotes | null,
  input: PlaybookMyNotesInput,
  meta: {
    playbookId: string;
    playbookScope: "private" | "official";
    projectId: string | null;
    activeStepIds?: ReadonlySet<string>;
    nowIso: string;
  },
): StoredPlaybookMyNotes | null {
  const nextStepNotes =
    input.step_notes !== undefined
      ? mergePlaybookStepNotes(existing?.step_notes ?? [], input.step_notes, meta.activeStepIds)
      : (existing?.step_notes ?? []).filter((sn) => !isEmptyStoredStepNote(sn)).map(cloneStepNoteEntry);

  const cloneFirstTestVal = (ft: PlaybookFirstTest | null | undefined): PlaybookFirstTest | null =>
    ft
      ? {
          experiment: ft.experiment,
          ...(ft.pass_signal !== undefined ? { pass_signal: ft.pass_signal } : {}),
          kill_criteria: ft.kill_criteria,
        }
      : null;

  const nextFirstTest =
    input.first_test !== undefined
      ? cloneFirstTestVal(input.first_test)
      : cloneFirstTestVal(existing?.first_test);

  const cloneRunVal = (r: PlaybookPersonalRun): PlaybookPersonalRun => ({
    date: r.date,
    outcome: r.outcome,
    summary: r.summary,
    ...(r.source_note !== undefined ? { source_note: r.source_note } : {}),
  });

  let nextRuns: PlaybookPersonalRun[];
  if (input.runs !== undefined) {
    nextRuns = input.runs.map(cloneRunVal);
  } else if (input.append_runs !== undefined) {
    nextRuns = [...(existing?.runs ?? []).map(cloneRunVal), ...input.append_runs.map(cloneRunVal)];
  } else {
    nextRuns = (existing?.runs ?? []).map(cloneRunVal);
  }

  if (nextStepNotes.length === 0 && nextFirstTest === null && nextRuns.length === 0) {
    return null;
  }

  return {
    playbook_id: meta.playbookId,
    playbook_scope: meta.playbookScope,
    project_id: meta.projectId,
    step_notes: nextStepNotes,
    first_test: nextFirstTest,
    runs: nextRuns,
    updated_at: meta.nowIso,
  };
}

/**
 * Validates that every non-null `step_id` in `notes.step_notes` matches an actual step on `steps`
 * (or is a clear-only entry targeting a step in `removableStepIds`, such as a step deleted in the
 * same evolve call). Returns `UNKNOWN_STEP_ID` validation issues naming the available step IDs otherwise.
 */
export function validateMyNotesStepIds(
  notes: PlaybookMyNotesInput,
  steps: readonly PlaybookStep[],
  removableStepIds?: ReadonlySet<string>,
): PlaybookValidationIssue[] {
  if (!notes.step_notes || notes.step_notes.length === 0) return [];
  const normalizedSteps = assignPlaybookStepIds(steps);
  const validIds = normalizedSteps
    .map((s) => (typeof s.id === "string" ? s.id.trim() : ""))
    .filter(Boolean);
  const validSet = new Set(validIds);
  const issues: PlaybookValidationIssue[] = [];
  notes.step_notes.forEach((sn, idx) => {
    if (typeof sn.step_id === "string" && sn.step_id.length > 0 && !validSet.has(sn.step_id)) {
      if (isClearOnlyStepNote(sn) && removableStepIds?.has(sn.step_id)) {
        return;
      }
      const availableMsg =
        validIds.length > 0
          ? `Available step ids: ${validIds.join(", ")} (or pass step_id: null for a playbook-level note).`
          : "This playbook has no steps; pass step_id: null for a playbook-level note.";
      issues.push({
        severity: "error",
        code: "UNKNOWN_STEP_ID",
        path: `my_notes.step_notes[${idx}].step_id`,
        message: `Step id "${sn.step_id}" does not exist on this playbook. ${availableMsg}`,
      });
    }
  });
  return issues;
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
    pushStr(`content.proof[${idx}].when`, item.when, false);
    pushStr(`content.proof[${idx}].caveat`, item.caveat, false);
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
  /**
   * True when reading or auditing older playbooks stored before removed fields were retired and
   * quotes became required. New writes always leave this false.
   */
  allowLegacy?: boolean;
  /**
   * True when the user's personal notes (`my_notes.runs`) already carry first-party test runs for
   * this private playbook, satisfying the active tactic evidence requirement without external proof.
   */
  hasOwnRunEvidence?: boolean;
  /** Step IDs that must not be reused when assigning new step IDs (for example removed steps). */
  reservedStepIds?: ReadonlySet<string>;
  /**
   * Previous version's steps when validating a full-content replacement (such as an `import_key`
   * re-import or full-`content` fork). Unnumbered steps reuse an old ID only on exact title match.
   */
  previousSteps?: readonly PlaybookStep[];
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
  const allowLegacy = options.allowLegacy === true;
  const hasOwnRunEvidence = isPrivateScope && options.hasOwnRunEvidence === true;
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
        message: "at_a_glance must be an object with best_for and optional skip_if.",
      });
    } else {
      const best_for = cleanOptionalString(rawContent.at_a_glance.best_for, "content.at_a_glance.best_for", issues) ?? "";
      const skip_if = cleanOptionalString(rawContent.at_a_glance.skip_if, "content.at_a_glance.skip_if", issues) ?? "";
      let cost_note: string | undefined;
      if (rawContent.at_a_glance.cost_note !== undefined && rawContent.at_a_glance.cost_note !== null) {
        if (!allowLegacy) {
          issues.push({
            severity: "error",
            code: "DEPRECATED_FIELD",
            path: "content.at_a_glance.cost_note",
            message: "at_a_glance.cost_note was removed; express effort and budget in content.conditions instead.",
          });
        } else {
          cost_note = cleanOptionalString(rawContent.at_a_glance.cost_note, "content.at_a_glance.cost_note", issues);
        }
      }
      if (!best_for) {
        issues.push({
          severity: "error",
          code: "REQUIRED_FIELD",
          path: "content.at_a_glance.best_for",
          message: "at_a_glance.best_for is required.",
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

  // 4. Core editorial sections: why_it_works (+ quotes), optional flow, proof (+ quotes), optional comparison_table (+ quotes), how_to
  const why_it_works = cleanStringArray(rawContent.why_it_works, "content.why_it_works", issues);
  const why_it_works_quotes = parseQuotes(rawContent.why_it_works_quotes, "content.why_it_works_quotes", issues);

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
      const when = cleanOptionalString(item.when, `${p}.when`, issues);
      const caveat = cleanOptionalString(item.caveat, `${p}.caveat`, issues);
      const quotes = parseQuotes(item.quotes, `${p}.quotes`, issues);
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
      if (when && Array.from(when).length > 80) {
        issues.push({ severity: "error", code: "TOO_LONG", path: `${p}.when`, message: "proof.when must be at most 80 characters." });
      }
      if (caveat && Array.from(caveat).length > 400) {
        issues.push({ severity: "error", code: "TOO_LONG", path: `${p}.caveat`, message: "proof.caveat must be at most 400 characters." });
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
        ...(when ? { when } : {}),
        ...(caveat ? { caveat } : {}),
        ...(quotes.length > 0 ? { quotes } : {}),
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
      const tableQuotes = parseQuotes(rawContent.comparison_table.quotes, "content.comparison_table.quotes", issues);
      if (columnsValid && columns.length >= 2 && rows.length >= 2) {
        comparison_table = {
          ...(caption ? { caption } : {}),
          columns,
          rows,
          ...(tableQuotes.length > 0 ? { quotes: tableQuotes } : {}),
        };
      }
    }
  }

  let first_test: PlaybookFirstTest | undefined;
  if (rawContent.first_test !== undefined && rawContent.first_test !== null) {
    if (!allowLegacy) {
      issues.push({
        severity: "error",
        code: "DEPRECATED_FIELD",
        path: "content.first_test",
        message: "content.first_test was removed; save product-specific validation plans in my_notes.first_test instead.",
      });
    } else if (!isPlainObject(rawContent.first_test)) {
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

  const parsedSteps: PlaybookStep[] = [];
  const seenStepIds = new Set<string>();
  if (rawHowTo.steps !== undefined && rawHowTo.steps !== null && !Array.isArray(rawHowTo.steps)) {
    issues.push({
      severity: "error",
      code: "INVALID_TYPE",
      path: "content.how_to.steps",
      message: "content.how_to.steps must be an array of { id?, title, detail? } objects.",
    });
  } else if (Array.isArray(rawHowTo.steps)) {
    rawHowTo.steps.forEach((step, idx) => {
      const p = `content.how_to.steps[${idx}]`;
      if (!isPlainObject(step)) {
        issues.push({ severity: "error", code: "INVALID_TYPE", path: p, message: "Each step must be an object with a title and an optional detail." });
        return;
      }
      const rawStepId = cleanOptionalString(step.id, `${p}.id`, issues);
      let stepId: string | undefined;
      if (rawStepId !== undefined) {
        if (!STEP_ID_RE.test(rawStepId)) {
          issues.push({
            severity: "error",
            code: "INVALID_VALUE",
            path: `${p}.id`,
            message: "Step id must be 1 to 32 lowercase letters, digits, hyphens, or underscores starting with a letter or digit.",
          });
        } else if (seenStepIds.has(rawStepId)) {
          issues.push({
            severity: "error",
            code: "DUPLICATE_STEP_ID",
            path: `${p}.id`,
            message: `Duplicate step id "${rawStepId}"; each step must have a unique id.`,
          });
        } else {
          seenStepIds.add(rawStepId);
          stepId = rawStepId;
        }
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
      parsedSteps.push({
        ...(stepId ? { id: stepId } : {}),
        title,
        ...(detail ? { detail } : {}),
        ...(caution ? { caution } : {}),
        ...(stepExamples.length > 0 ? { examples: stepExamples } : {}),
      });
    });
  }
  const steps = allowLegacy
    ? parsedSteps
    : options.previousSteps
      ? alignPlaybookStepIds(parsedSteps, options.previousSteps, options.reservedStepIds)
      : assignPlaybookStepIds(parsedSteps, options.reservedStepIds);

  const checks: PlaybookCheckItem[] = [];
  if (rawHowTo.checks !== undefined && rawHowTo.checks !== null) {
    if (!allowLegacy) {
      issues.push({
        severity: "error",
        code: "DEPRECATED_FIELD",
        path: "content.how_to.checks",
        message: "content.how_to.checks was removed; fold essential actions into content.how_to.steps or omit checks.",
      });
    } else if (!Array.isArray(rawHowTo.checks)) {
      issues.push({
        severity: "error",
        code: "INVALID_TYPE",
        path: "content.how_to.checks",
        message: "content.how_to.checks must be an array of { what, verify } objects.",
      });
    } else {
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
    } else if ((knowledge_status === "active" || knowledge_status === "contested") && !hasOwnRunEvidence) {
      issues.push({
        severity: "warning",
        code: "NO_SOURCES",
        path: "content.sources",
        message:
          "No sources attached; add at least 1 source with quotes to back claims.",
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

      let excerpt: string | undefined;
      if (rawSrc.excerpt !== undefined && rawSrc.excerpt !== null) {
        if (!allowLegacy) {
          issues.push({
            severity: "error",
            code: "DEPRECATED_FIELD",
            path: `${p}.excerpt`,
            message:
              "sources[].excerpt was removed; put verbatim source quotes in quotes on proof, why_it_works_quotes, comparison_table, or conflicts instead.",
          });
        } else {
          const rawExcerpt = cleanOptionalString(rawSrc.excerpt, `${p}.excerpt`, issues);
          excerpt = rawExcerpt ? truncateSafe(rawExcerpt, 400) : undefined;
        }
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

  // 6. Optional structured blocks: legacy my_runs, claim_verdict, conflicts, superseded, related, history, notes
  const my_runs: PlaybookRunLog[] = [];
  if (rawContent.my_runs !== undefined && rawContent.my_runs !== null) {
    if (!allowLegacy) {
      issues.push({
        severity: "error",
        code: "DEPRECATED_FIELD",
        path: "content.my_runs",
        message: "content.my_runs was removed; save your own test runs in my_notes.runs or my_notes.append_runs instead.",
      });
    } else if (!Array.isArray(rawContent.my_runs)) {
      issues.push({
        severity: "error",
        code: "INVALID_TYPE",
        path: "content.my_runs",
        message: "content.my_runs must be an array of run log objects.",
      });
    } else {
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
      const side_a_quotes = parseQuotes(c.side_a_quotes, `${p}.side_a_quotes`, issues);
      const side_b_quotes = parseQuotes(c.side_b_quotes, `${p}.side_b_quotes`, issues);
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
      conflicts.push({
        side_a,
        side_b,
        ...(side_a_quotes.length > 0 ? { side_a_quotes } : {}),
        ...(side_b_quotes.length > 0 ? { side_b_quotes } : {}),
        open_question,
      });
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
    ...(why_it_works_quotes.length > 0 ? { why_it_works_quotes } : {}),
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
      proof.length > 0 ||
      steps.length > 0 ||
      Boolean(first_test?.experiment) ||
      Boolean(claim_verdict) ||
      Boolean(notes) ||
      hasOwnRunEvidence;
    if (!hasSubstance) {
      issues.push({
        severity: "error",
        code: "REQUIRED_FIELD",
        path: "content",
        message:
          "Private draft playbooks require at least one body note or entry (why_it_works, proof, how_to.steps, claim_verdict, notes, or own test runs in my_notes).",
      });
    }
  }

  // A claim check changes what the reader believes; anything to carry out is a tactic of its own.
  const misplaced: Array<[path: string, present: boolean]> =
    entry_kind === "claim_check"
      ? [
          ["conditions", Boolean(conditions)],
          ["why_it_works", why_it_works.length > 0],
          ["why_it_works_quotes", why_it_works_quotes.length > 0],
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
          : "Tactics have no claim_verdict: describe the tactic in how_to and proof. For a belief to correct, create a claim_check instead; a saved entry keeps its type, so archive the old one.",
    });
  }

  if (why_it_works.length === 0 && why_it_works_quotes.length > 0) {
    issues.push({
      severity: "error",
      code: "INVALID_FIELD",
      path: "content.why_it_works_quotes",
      message: "why_it_works_quotes requires non-empty why_it_works.",
    });
  }

  if (knowledge_status === "active" || knowledge_status === "contested") {
    if (entry_kind === "tactic") {
      if (!at_a_glance || !at_a_glance.best_for) {
        issues.push({
          severity: "error",
          code: "INCOMPLETE_ACTIVE_PLAYBOOK",
          path: "content.at_a_glance",
          message: "Active tactics require at_a_glance.best_for.",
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
      if (steps.length === 0) {
        issues.push({
          severity: "error",
          code: "INCOMPLETE_ACTIVE_PLAYBOOK",
          path: "content.how_to.steps",
          message: "Active tactics require at least 1 concrete execution step in content.how_to.steps.",
        });
      }
      if (!allowLegacy) {
        if (why_it_works.length > 0 && why_it_works_quotes.length === 0) {
          issues.push({
            severity: "error",
            code: "MISSING_QUOTES",
            path: "content.why_it_works_quotes",
            message: "When why_it_works is provided, include verbatim source quotes in content.why_it_works_quotes (or omit why_it_works when the source does not explain why).",
          });
        }
        proof.forEach((item, idx) => {
          if (!item.quotes || item.quotes.length === 0) {
            issues.push({
              severity: "error",
              code: "MISSING_QUOTES",
              path: `content.proof[${idx}].quotes`,
              message: "Every proof entry on an active playbook requires at least 1 verbatim quote in quotes.",
            });
          }
        });
        const hasQuotedProof = proof.some((item) => (item.quotes?.length ?? 0) > 0);
        if (!hasQuotedProof && !hasOwnRunEvidence) {
          issues.push({
            severity: "error",
            code: "INCOMPLETE_ACTIVE_PLAYBOOK",
            path: "content.proof",
            message: isPrivateScope
              ? "Active tactics require at least 1 proof entry with source quotes, or your own test run in my_notes.runs."
              : "Active public tactics require at least 1 proof entry with source quotes.",
          });
        }
        if (comparison_table && (!comparison_table.quotes || comparison_table.quotes.length === 0)) {
          issues.push({
            severity: "error",
            code: "MISSING_QUOTES",
            path: "content.comparison_table.quotes",
            message: "comparison_table requires at least 1 verbatim quote from content.sources in comparison_table.quotes.",
          });
        }
      }
      if (allowLegacy && first_test && (!first_test.experiment || !first_test.kill_criteria)) {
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
      if (!allowLegacy) {
        proof.forEach((item, idx) => {
          if (!item.quotes || item.quotes.length === 0) {
            issues.push({
              severity: "error",
              code: "MISSING_QUOTES",
              path: `content.proof[${idx}].quotes`,
              message: "Every proof entry on an active claim_check requires at least 1 verbatim quote in quotes.",
            });
          }
        });
        if (comparison_table && (!comparison_table.quotes || comparison_table.quotes.length === 0)) {
          issues.push({
            severity: "error",
            code: "MISSING_QUOTES",
            path: "content.comparison_table.quotes",
            message: "comparison_table requires at least 1 verbatim quote from content.sources in comparison_table.quotes.",
          });
        }
      }
    }
    if (!allowLegacy) {
      conflicts.forEach((conflict, idx) => {
        if (!conflict.side_a_quotes || conflict.side_a_quotes.length === 0) {
          issues.push({
            severity: "error",
            code: "MISSING_QUOTES",
            path: `content.conflicts[${idx}].side_a_quotes`,
            message: "Each conflict requires at least 1 verbatim quote in side_a_quotes.",
          });
        }
        if (!conflict.side_b_quotes || conflict.side_b_quotes.length === 0) {
          issues.push({
            severity: "error",
            code: "MISSING_QUOTES",
            path: `content.conflicts[${idx}].side_b_quotes`,
            message: "Each conflict requires at least 1 verbatim quote in side_b_quotes.",
          });
        }
      });
    }
  }

  // 9. Reference closure (quotes[].ref + inline [label](R#) zero-dangling + zero-orphan)
  const declaredRefs = new Set(sources.map((s) => s.ref));
  const usedRefs = new Set<string>();
  const quotedCharsByRef = new Map<string, number>();

  const checkQuoteRefs = (quotes: readonly PlaybookQuote[] | undefined, basePath: string) => {
    if (!quotes) return;
    quotes.forEach((q, idx) => {
      if (declaredRefs.has(q.ref)) {
        usedRefs.add(q.ref);
        quotedCharsByRef.set(q.ref, (quotedCharsByRef.get(q.ref) ?? 0) + Array.from(q.text).length);
      } else {
        issues.push({
          severity: "error",
          code: "DANGLING_REFERENCE",
          path: `${basePath}[${idx}].ref`,
          message: `Quote ref "${q.ref}" does not match any source in content.sources.`,
        });
      }
    });
  };

  checkQuoteRefs(why_it_works_quotes, "content.why_it_works_quotes");
  proof.forEach((item, idx) => checkQuoteRefs(item.quotes, `content.proof[${idx}].quotes`));
  if (comparison_table) {
    checkQuoteRefs(comparison_table.quotes, "content.comparison_table.quotes");
  }
  conflicts.forEach((c, idx) => {
    checkQuoteRefs(c.side_a_quotes, `content.conflicts[${idx}].side_a_quotes`);
    checkQuoteRefs(c.side_b_quotes, `content.conflicts[${idx}].side_b_quotes`);
  });

  // Active claim_check corroborated-source check: based on each quoted source's own evidence_level
  // and distinct normalized URLs (or locators), preventing single-author L4/L5 claims from bypassing
  // the two-source bar by inflating top-level evidence_level or duplicating the same URL under R1/R2.
  if (
    !allowLegacy &&
    entry_kind === "claim_check" &&
    (knowledge_status === "active" || knowledge_status === "contested")
  ) {
    const quotedSources = sources.filter((src) => (quotedCharsByRef.get(src.ref) ?? 0) > 0);
    const hasStrongQuotedSource = quotedSources.some(
      (src) =>
        src.evidence_level === "L1" ||
        src.evidence_level === "L2" ||
        src.evidence_level === "L3",
    );
    if (evidence_level === "L4" || evidence_level === "L5" || !hasStrongQuotedSource) {
      const distinctQuotedKeys = new Set<string>();
      for (const src of quotedSources) {
        if (src.url) {
          const normUrl = normalizePlaybookSourceUrl(src.url) ?? src.url.trim().toLowerCase();
          distinctQuotedKeys.add(`url:${normUrl}`);
        } else {
          distinctQuotedKeys.add(`loc:${(src.locator ?? src.ref).trim().toLowerCase()}`);
        }
      }
      if (distinctQuotedKeys.size < 2) {
        issues.push({
          severity: "error",
          code: "INCOMPLETE_ACTIVE_PLAYBOOK",
          path: "content.sources",
          message:
            "Active claim_check entries backed only by L4/L5 sources require at least 2 distinct quoted sources (different URLs); save as draft until corroborated by a second independent source or L1-L3 evidence.",
        });
      }
    }
  }

  if (!isPrivateScope && !allowLegacy) {
    sources.forEach((src, idx) => {
      const totalChars = quotedCharsByRef.get(src.ref) ?? 0;
      if (src.url && src.origin !== "synthesis" && totalChars === 0) {
        issues.push({
          severity: "error",
          code: "MISSING_QUOTES",
          path: `content.sources[${idx}]`,
          message: `Public playbooks require at least 1 verbatim quote for outside source ${src.ref} in proof, why_it_works_quotes, comparison_table, or conflicts.`,
        });
      }
      if (totalChars > MAX_PUBLIC_SOURCE_QUOTES_CHARS) {
        issues.push({
          severity: "error",
          code: "TOO_LONG",
          path: `content.sources[${idx}]`,
          message: `Public playbooks allow at most ${MAX_PUBLIC_SOURCE_QUOTES_CHARS} total quoted characters per source (${src.ref} currently has ${totalChars}); trim non-essential quotes first.`,
        });
      }
    });
  }

  const statements = collectStatements(options.title, options.summary, content);

  for (const stmt of statements) {
    if (!allowLegacy) {
      const isExampleField = stmt.path.includes(".examples[");
      const bracketRefs = isExampleField ? [] : findLegacyBracketRefs(stmt.text, declaredRefs);
      if (bracketRefs.length > 0 && stmt.path !== "title") {
        issues.push({
          severity: "error",
          code: "DEPRECATED_INLINE_TAG",
          path: stmt.path,
          message: `Inline bracket citation ${bracketRefs[0]} was removed and would show literally to readers. Move verbatim source sentences into quotes (on proof, why_it_works_quotes, comparison_table, or conflicts) or use [linked text](R1) for an inline source link.`,
        });
      }
      const attrTags = isExampleField ? [] : findLegacyAttributionTags(stmt.text);
      if (attrTags.length > 0) {
        issues.push({
          severity: "error",
          code: "DEPRECATED_INLINE_TAG",
          path: stmt.path,
          message: `Inline tag ${attrTags[0]} was removed and would show literally to readers. State who reported a claim naturally in prose and put verbatim source sentences in quotes.`,
        });
      }
      const linkRefs = extractSourceLinkRefs(stmt.text);
      for (const ref of linkRefs) {
        if (declaredRefs.has(ref)) {
          usedRefs.add(ref);
        } else if (stmt.path !== "title") {
          issues.push({
            severity: "error",
            code: "DANGLING_REFERENCE",
            path: stmt.path,
            message: `Inline source link (${ref}) does not match any source in content.sources.`,
          });
        }
      }
      if (stmt.form === "plain") {
        const titleBracketWarn = stmt.path === "title" && extractInlineRefs(stmt.text).length > 0;
        if (linkRefs.length > 0 || titleBracketWarn) {
          issues.push({
            severity: "warning",
            code: "MISPLACED_CITATION",
            path: stmt.path,
            message: `${stmt.path} is shown and copied as plain text. Move source references to quotes or linked prose in the body.`,
          });
        }
      } else if (stmt.form === "prose") {
        for (const token of findMalformedCitations(stmt.text)) {
          issues.push({
            severity: "warning",
            code: "MALFORMED_CITATION",
            path: stmt.path,
            message: `"${token.slice(0, 80)}" would show up as typed. Write [linked words](R1) with a ref from content.sources, and put source sentences in quotes.`,
          });
        }
      }
      continue;
    }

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
      if (refs.length > 0 || hasLegacyAttributionTag(stmt.text)) {
        issues.push({
          severity: "warning",
          code: "MISPLACED_CITATION",
          path: stmt.path,
          message: `${stmt.path} is shown and copied as plain text. Move source references to quotes or linked prose in the body.`,
        });
      }
    } else if (stmt.form === "prose") {
      for (const token of findMalformedCitations(stmt.text)) {
        issues.push({
          severity: "warning",
          code: "MALFORMED_CITATION",
          path: stmt.path,
          message: `"${token.slice(0, 80)}" would show up as typed. Write [linked words](R1) with a ref from content.sources, and put source sentences in quotes.`,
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
          message: `Source "${src.ref}" is declared in content.sources but never referenced by any quote or [label](${src.ref}) link.`,
        });
      }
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

/**
 * Finds non-archived existing playbooks that share a normalized source URL with `candidate`.
 * Same-URL entries with distinct titles are allowed to save; callers surface these matches as a note.
 */
export function findSameSourcePlaybooks(
  candidate: {
    source_urls: readonly string[];
  },
  existing: ReadonlyArray<{
    id: string;
    title: string;
    source_urls: readonly string[];
    archived?: boolean;
  }>,
): PlaybookSameSourceMatch[] {
  const candidateUrls = new Set(
    candidate.source_urls
      .map(normalizePlaybookSourceUrl)
      .filter((u): u is string => u !== null),
  );
  if (candidateUrls.size === 0) return [];
  const matches: PlaybookSameSourceMatch[] = [];
  for (const item of existing) {
    if (item.archived) continue;
    for (const rawUrl of item.source_urls) {
      const norm = normalizePlaybookSourceUrl(rawUrl);
      if (norm && candidateUrls.has(norm)) {
        matches.push({
          private_playbook_id: item.id,
          title: item.title,
          matched_url: norm,
        });
        break;
      }
    }
  }
  return matches;
}

/**
 * Checks incoming playbook against existing summaries by high title similarity (>= 80%).
 * Sharing a source URL with a distinct title no longer blocks creation; use `findSameSourcePlaybooks`
 * to return an informational note instead.
 */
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
    const sim = titleTokenSimilarity(candidate.title, item.title);
    if (sim >= 0.8) {
      let matchedUrl: string | null = null;
      for (const rawUrl of item.source_urls) {
        const norm = normalizePlaybookSourceUrl(rawUrl);
        if (norm && candidateUrls.has(norm)) {
          matchedUrl = norm;
          break;
        }
      }
      return {
        existing_playbook_id: item.id,
        reason: `Title closely matches existing playbook "${item.title}" (similarity ${Math.round(sim * 100)}%). Use update_my_playbook with action "evolve" instead of creating a duplicate, or pass allow_duplicate: true.`,
        matched_url: matchedUrl,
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
    warnings: issues.filter((i) => i.severity === "warning"),
  };
}

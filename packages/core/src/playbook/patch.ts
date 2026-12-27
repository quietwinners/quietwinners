// Deterministic evolution patch engine, official-to-private fork helper, and lightweight metadata extractor (v3).
import type {
  PlaybookConditions,
  PlaybookContent,
  PlaybookEvolutionAction,
  PlaybookEvolutionPatch,
  PlaybookFlowStep,
  PlaybookHistoryAction,
  PlaybookObjection,
  PlaybookOfficialRelation,
  PlaybookProofItem,
  PlaybookQuote,
  PlaybookProofUpdate,
  PlaybookSourceUpdate,
  PlaybookStepUpdate,
  PlaybookStep,
  PlaybookValidationIssue,
} from "./types.js";
import { type PlaybookLink, playbookLinks } from "./seeAlso.js";
import { assignPlaybookStepIds, parsePlaybookOfficialRelations, STEP_ID_RE } from "./validate.js";
import { normalizePlaybookSourceUrl } from "./vocab.js";

export type EvolveAction = Exclude<PlaybookEvolutionAction, "NEW">;

export interface ApplyEvolutionOptions {
  action: EvolveAction;
  changeReason: string;
  todayIso: string;
  /** Step IDs that must not be reused when assigning IDs to newly added steps. */
  reservedStepIds?: ReadonlySet<string>;
  /** Set false for in-place verification fixes that must not append to `content.history`. Defaults to true. */
  recordHistory?: boolean;
}

export type ApplyEvolutionResult =
  | { ok: true; content: PlaybookContent }
  | { ok: false; issues: PlaybookValidationIssue[] };

function cloneContent(content: PlaybookContent): PlaybookContent {
  return JSON.parse(JSON.stringify(content)) as PlaybookContent;
}

function cloneValue<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function appendUniqueStrings(
  target: string[],
  incoming: unknown,
  path: string,
  issues: PlaybookValidationIssue[],
): string[] {
  if (incoming === undefined) return target;
  if (!Array.isArray(incoming)) {
    issues.push({
      severity: "error",
      code: "INVALID_TYPE",
      path,
      message: `${path} must be an array of strings.`,
    });
    return target;
  }
  if (incoming.length === 0) return target;
  const seen = new Set(target.map((s) => s.trim()));
  const out = [...target];
  for (let i = 0; i < incoming.length; i += 1) {
    const item = incoming[i];
    if (typeof item !== "string") {
      issues.push({
        severity: "error",
        code: "INVALID_TYPE",
        path: `${path}[${i}]`,
        message: `${path}[${i}] must be a string.`,
      });
      continue;
    }
    const trimmed = item.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

function replaceUniqueStrings(
  incoming: unknown,
  path: string,
  issues: PlaybookValidationIssue[],
  fallback: string[],
): string[] {
  if (!Array.isArray(incoming)) {
    issues.push({
      severity: "error",
      code: "INVALID_TYPE",
      path,
      message: `${path} must be an array of strings.`,
    });
    return fallback;
  }
  const seen = new Set<string>();
  const out: string[] = [];
  for (let i = 0; i < incoming.length; i += 1) {
    const item = incoming[i];
    if (typeof item !== "string") {
      issues.push({
        severity: "error",
        code: "INVALID_TYPE",
        path: `${path}[${i}]`,
        message: `${path}[${i}] must be a string.`,
      });
      continue;
    }
    const trimmed = item.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function checkObjectArrayField<T>(
  incoming: unknown,
  path: string,
  issues: PlaybookValidationIssue[],
): T[] | null {
  if (incoming === undefined) return null;
  if (!Array.isArray(incoming)) {
    issues.push({
      severity: "error",
      code: "INVALID_TYPE",
      path,
      message: `${path} must be an array.`,
    });
    return null;
  }
  let valid = true;
  for (let i = 0; i < incoming.length; i += 1) {
    if (!isPlainObject(incoming[i])) {
      valid = false;
      issues.push({
        severity: "error",
        code: "INVALID_TYPE",
        path: `${path}[${i}]`,
        message: `${path}[${i}] must be an object.`,
      });
    }
  }
  if (!valid) return null;
  return cloneValue(incoming as T[]);
}

const FORBIDDEN_REPLACE_KEYS = ["set_sources", "sources", "set_history", "history"] as const;
const FORBIDDEN_REPLACE_KEY_SET: ReadonlySet<string> = new Set(FORBIDDEN_REPLACE_KEYS);

const ALLOWED_PATCH_KEYS: ReadonlySet<string> = new Set<keyof PlaybookEvolutionPatch>([
  "knowledge_status",
  "set_tags",
  "set_conditions",
  "set_at_a_glance",
  "set_basis",
  "append_why_it_works",
  "set_why_it_works",
  "append_why_it_works_quotes",
  "set_why_it_works_quotes",
  "set_flow",
  "append_proof",
  "set_proof",
  "update_proof",
  "set_comparison_table",
  "set_prerequisites",
  "append_steps",
  "set_steps",
  "update_steps",
  "append_sources",
  "update_sources",
  "set_claim_verdict",
  "append_objections",
  "set_objections",
  "append_related",
  "set_related",
  "set_superseded",
  "set_upstream",
  "set_official_relations",
  "mark_official_checked",
  "set_notes",
]);

const PAIRED_BLOCK_KEYS: ReadonlyArray<readonly [keyof PlaybookEvolutionPatch, keyof PlaybookEvolutionPatch]> = [
  ["set_why_it_works", "append_why_it_works"],
  ["set_why_it_works_quotes", "append_why_it_works_quotes"],
  ["set_proof", "append_proof"],
  ["set_proof", "update_proof"],
  ["set_steps", "append_steps"],
  ["set_steps", "update_steps"],
  ["set_objections", "append_objections"],
  ["set_related", "append_related"],
];

/** What `update_sources` may correct. `url` is left out on purpose: another page is another source. */
const SOURCE_UPDATE_KEYS: ReadonlySet<string> = new Set<keyof PlaybookSourceUpdate>([
  "ref",
  "title",
  "author",
  "publisher",
  "locator",
  "origin",
  "published_at",
  "date_note",
  "verified_at",
  "note",
]);
/** What `update_proof` may change on one case, and which of those fields null removes. */
const PROOF_UPDATE_KEYS: ReadonlySet<string> = new Set<keyof PlaybookProofUpdate>([
  "subject",
  "product",
  "host",
  "outcome",
  "metric",
  "takeaway",
  "when",
  "caveat",
  "quotes",
]);
const CLEARABLE_PROOF_KEYS: ReadonlySet<string> = new Set(["product", "host", "metric", "when", "caveat"]);
/** What `update_steps` may change on one step, and which of those fields null removes. */
const STEP_UPDATE_KEYS: ReadonlySet<string> = new Set<keyof PlaybookStepUpdate>(["title", "detail", "caution", "examples"]);
const CLEARABLE_STEP_KEYS: ReadonlySet<string> = new Set(["detail", "caution", "examples"]);

/** Writes only the given fields onto one listed item; null removes an optional field. */
function applyFieldChanges(
  target: object,
  changes: Record<string, unknown>,
  path: string,
  allowed: ReadonlySet<string>,
  clearable: ReadonlySet<string>,
  issues: PlaybookValidationIssue[],
): void {
  const keys = Object.keys(changes).filter((key) => changes[key] !== undefined);
  const unknown = keys.filter((key) => !allowed.has(key));
  for (const key of unknown) {
    issues.push({
      severity: "error",
      code: "UNKNOWN_FIELD",
      path: `${path}.${key}`,
      message: `Unknown field "${key}"; send only ${[...allowed].join(", ")}.`,
    });
  }
  if (unknown.length > 0) return;
  if (keys.length === 0) {
    issues.push({ severity: "error", code: "REQUIRED_FIELD", path, message: `${path} must change at least one field.` });
    return;
  }
  const row = target as Record<string, unknown>;
  for (const key of keys) {
    if (changes[key] === null && clearable.has(key)) delete row[key];
    else row[key] = changes[key];
  }
}

/** Optional source fields that null removes. `published_at` keeps null as its own value (an undated page). */
const CLEARABLE_SOURCE_KEYS: ReadonlySet<string> = new Set(["title", "locator", "date_note", "note"]);

/**
 * Applies a partial field patch to an existing PlaybookContent v3 deterministically without wiping sources or history.
 */
export function applyPlaybookEvolutionPatch(
  existing: PlaybookContent,
  patch: PlaybookEvolutionPatch,
  options: ApplyEvolutionOptions,
): ApplyEvolutionResult {
  const issues: PlaybookValidationIssue[] = [];
  const shouldRecordHistory = options.recordHistory !== false;
  // A review corrects the entry in place: its patch takes no new cases or steps
  const forANewOne = (key: string) => (shouldRecordHistory ? `; use ${key} for a new one` : "");
  const reason = options.changeReason.trim();
  if (shouldRecordHistory && reason.length < 3) {
    issues.push({
      severity: "error",
      code: "REQUIRED_FIELD",
      path: "change_reason",
      message: "change_reason must clearly explain why this playbook is evolving (at least 3 chars).",
    });
  }

  const rawPatchInput: unknown = patch;
  if (!isPlainObject(rawPatchInput)) {
    issues.push({
      severity: "error",
      code: "INVALID_TYPE",
      path: "patch",
      message: "patch must be an object.",
    });
    return { ok: false, issues };
  }

  for (const key of Object.keys(rawPatchInput)) {
    if (rawPatchInput[key] === undefined) continue;
    if (FORBIDDEN_REPLACE_KEY_SET.has(key)) {
      issues.push({
        severity: "error",
        code: "PATCH_FORBIDDEN_FIELD",
        path: `patch.${key}`,
        message: `Replacing or clearing ${key.replace(/^set_/, "")} is forbidden in evolve patches; use append_sources to add provenance, or update_sources to correct the details of a source already listed.`,
      });
    } else if (!ALLOWED_PATCH_KEYS.has(key)) {
      issues.push({
        severity: "error",
        code: "UNKNOWN_FIELD",
        path: `patch.${key}`,
        message: `Unknown evolution patch field "${key}".`,
      });
    }
  }

  const conflictedSets = new Set<keyof PlaybookEvolutionPatch>();
  for (const [setKey, otherKey] of PAIRED_BLOCK_KEYS) {
    if (patch[setKey] !== undefined && patch[otherKey] !== undefined) {
      conflictedSets.add(setKey);
      issues.push({
        severity: "error",
        code: "PATCH_CONFLICT",
        path: `patch.${setKey}`,
        message: `Cannot supply both ${setKey} and ${otherKey} in the same evolution patch; ${setKey} already replaces the whole block, so send only one of them.`,
      });
    }
  }

  const next = cloneContent(existing);
  if (!Array.isArray(next.tags)) next.tags = [];
  if (!Array.isArray(next.why_it_works)) next.why_it_works = [];
  if (!Array.isArray(next.proof)) next.proof = [];
  if (!Array.isArray(next.sources)) next.sources = [];
  if (!Array.isArray(next.related)) next.related = [];
  if (!Array.isArray(next.history)) next.history = [];
  if (!isPlainObject(next.how_to)) {
    next.how_to = { steps: [] };
  } else if (!Array.isArray(next.how_to.steps)) {
    next.how_to.steps = [];
  }

  const appendSources = checkObjectArrayField<PlaybookContent["sources"][number]>(
    patch.append_sources,
    "patch.append_sources",
    issues,
  );
  if (appendSources && appendSources.length > 0) {
    const existingRefs = new Set(next.sources.map((s) => s.ref));
    for (let i = 0; i < appendSources.length; i += 1) {
      const src = appendSources[i]!;
      const ref = typeof src.ref === "string" ? src.ref.trim() : "";
      if (!ref) {
        issues.push({
          severity: "error",
          code: "REQUIRED_FIELD",
          path: `patch.append_sources[${i}].ref`,
          message: `patch.append_sources[${i}].ref must be a non-empty citation ref (e.g. R${next.sources.length + 1}).`,
        });
        continue;
      }
      if (existingRefs.has(ref)) {
        issues.push({
          severity: "error",
          code: "DUPLICATE_REF",
          path: `patch.append_sources[${i}].ref`,
          message: `Source ref "${ref}" already exists on this playbook; choose the next unused ref (e.g. R${next.sources.length + 1}).`,
        });
      } else {
        existingRefs.add(ref);
        next.sources.push({ ...src, ref });
      }
    }
  }

  const updateSources = checkObjectArrayField<PlaybookSourceUpdate>(patch.update_sources, "patch.update_sources", issues);
  if (updateSources?.length) {
    const listed = new Map(existing.sources?.map((s) => [s.ref, true]) ?? []);
    const seen = new Set<string>();
    for (let i = 0; i < updateSources.length; i += 1) {
      const path = `patch.update_sources[${i}]`;
      const { ref: rawRef, ...changes } = updateSources[i]!;
      const ref = typeof rawRef === "string" ? rawRef.trim() : "";
      const unknown = Object.keys(changes).filter((key) => !SOURCE_UPDATE_KEYS.has(key));
      if (!ref || !listed.has(ref) || seen.has(ref)) {
        issues.push({
          severity: "error",
          code: ref && seen.has(ref) ? "DUPLICATE_REF" : "REQUIRED_FIELD",
          path: `${path}.ref`,
          message:
            ref && seen.has(ref)
              ? `Source ref "${ref}" is updated twice in this patch; put all its changes in one item.`
              : `${path}.ref must name a source already listed on this playbook; use append_sources for a new one.`,
        });
        continue;
      }
      seen.add(ref);
      for (const key of unknown) {
        issues.push({
          severity: "error",
          code: key === "url" ? "PATCH_FORBIDDEN_FIELD" : "UNKNOWN_FIELD",
          path: `${path}.${key}`,
          message:
            key === "url"
              ? "A source keeps its url; add the other page with append_sources and move the citations to it."
              : `Unknown source field "${key}".`,
        });
      }
      if (unknown.length > 0) continue;
      if (Object.keys(changes).length === 0) {
        issues.push({
          severity: "error",
          code: "REQUIRED_FIELD",
          path,
          message: `${path} must change at least one field besides ref.`,
        });
        continue;
      }
      const target = next.sources.find((s) => s.ref === ref) as unknown as Record<string, unknown>;
      for (const [key, value] of Object.entries(changes)) {
        if (value === null && CLEARABLE_SOURCE_KEYS.has(key)) delete target[key];
        else target[key] = value;
      }
    }
  }

  if (patch.knowledge_status !== undefined) next.knowledge_status = patch.knowledge_status;

  if (patch.set_tags !== undefined) {
    next.tags = replaceUniqueStrings(patch.set_tags, "patch.set_tags", issues, next.tags);
  }

  if (patch.set_conditions === null) {
    delete next.conditions;
  } else if (patch.set_conditions !== undefined) {
    if (!isPlainObject(patch.set_conditions)) {
      issues.push({
        severity: "error",
        code: "INVALID_TYPE",
        path: "patch.set_conditions",
        message: "patch.set_conditions must be an object or null.",
      });
    } else {
      next.conditions = cloneValue(patch.set_conditions);
    }
  }

  if (patch.set_at_a_glance === null) {
    delete next.at_a_glance;
  } else if (patch.set_at_a_glance !== undefined) {
    if (!isPlainObject(patch.set_at_a_glance)) {
      issues.push({ severity: "error", code: "INVALID_TYPE", path: "patch.set_at_a_glance", message: "patch.set_at_a_glance must be an object or null." });
    } else {
      next.at_a_glance = cloneValue(patch.set_at_a_glance);
    }
  }

  if (patch.set_basis === null) {
    delete next.basis;
  } else if (patch.set_basis !== undefined) {
    if (typeof patch.set_basis !== "string") {
      issues.push({ severity: "error", code: "INVALID_TYPE", path: "patch.set_basis", message: "patch.set_basis must be a string or null." });
    } else {
      next.basis = patch.set_basis;
    }
  }

  const prevWhySet = new Set(
    (Array.isArray(existing.why_it_works) ? existing.why_it_works : []).map((s) => s.trim()),
  );
  let addedOrChangedWhyItems = false;
  if (!conflictedSets.has("set_why_it_works")) {
    next.why_it_works =
      patch.set_why_it_works !== undefined
        ? replaceUniqueStrings(patch.set_why_it_works, "patch.set_why_it_works", issues, next.why_it_works)
        : appendUniqueStrings(next.why_it_works, patch.append_why_it_works, "patch.append_why_it_works", issues);
    if (patch.set_why_it_works !== undefined || patch.append_why_it_works !== undefined) {
      addedOrChangedWhyItems = next.why_it_works.some((s) => !prevWhySet.has(s.trim()));
    }
  }

  let suppliedWhyQuoteInPatch = false;
  const hasNonEmptyQuote = (items: readonly PlaybookQuote[]): boolean =>
    items.some(
      (q) =>
        typeof q.ref === "string" &&
        q.ref.trim().length > 0 &&
        typeof q.text === "string" &&
        q.text.trim().length > 0,
    );
  if (!conflictedSets.has("set_why_it_works_quotes")) {
    if (patch.set_why_it_works_quotes === null) {
      delete next.why_it_works_quotes;
    } else if (patch.set_why_it_works_quotes !== undefined) {
      const items = checkObjectArrayField<PlaybookQuote>(
        patch.set_why_it_works_quotes,
        "patch.set_why_it_works_quotes",
        issues,
      );
      if (items) {
        if (items.length > 0) {
          next.why_it_works_quotes = items;
          suppliedWhyQuoteInPatch = hasNonEmptyQuote(items);
        } else {
          delete next.why_it_works_quotes;
        }
      }
    } else if (patch.append_why_it_works_quotes !== undefined) {
      const items = checkObjectArrayField<PlaybookQuote>(
        patch.append_why_it_works_quotes,
        "patch.append_why_it_works_quotes",
        issues,
      );
      if (items && items.length > 0) {
        suppliedWhyQuoteInPatch = hasNonEmptyQuote(items);
        const existingList = next.why_it_works_quotes ?? [];
        const seenKeys = new Set(
          existingList.map((q) => `${q.ref.trim()}\u0000${q.text.trim()}`),
        );
        const dedupedNew = items.filter((q) => {
          const key = `${typeof q.ref === "string" ? q.ref.trim() : ""}\u0000${typeof q.text === "string" ? q.text.trim() : ""}`;
          if (seenKeys.has(key)) return false;
          seenKeys.add(key);
          return true;
        });
        next.why_it_works_quotes = [...existingList, ...dedupedNew];
      }
    }
  }

  if (
    addedOrChangedWhyItems &&
    next.knowledge_status === "proven" &&
    !suppliedWhyQuoteInPatch
  ) {
    const quotePath =
      patch.set_why_it_works !== undefined
        ? "patch.set_why_it_works_quotes"
        : "patch.append_why_it_works_quotes";
    issues.push({
      severity: "error",
      code: "MISSING_QUOTES",
      path: quotePath,
      message:
        `Adding or rewriting points in why_it_works on a playbook that is proven requires supporting verbatim source quotes in ${quotePath} (re-citing an existing quote is allowed when it backs the new wording).`,
    });
  }

  if (patch.set_flow === null) {
    delete next.flow;
  } else if (patch.set_flow !== undefined) {
    const items = checkObjectArrayField<PlaybookFlowStep>(patch.set_flow, "patch.set_flow", issues);
    if (items) {
      if (items.length > 0) next.flow = items;
      else delete next.flow;
    }
  }

  if (!conflictedSets.has("set_proof")) {
    if (patch.set_proof !== undefined) {
      const items = checkObjectArrayField<PlaybookProofItem>(patch.set_proof, "patch.set_proof", issues);
      if (items) next.proof = items;
    } else {
      const updates = checkObjectArrayField<PlaybookProofUpdate>(patch.update_proof, "patch.update_proof", issues) ?? [];
      const listed = next.proof.length;
      const seen = new Set<number>();
      updates.forEach(({ index, ...changes }, i) => {
        const path = `patch.update_proof[${i}]`;
        if (!Number.isInteger(index) || index < 0 || index >= listed || seen.has(index)) {
          issues.push({
            severity: "error",
            code: seen.has(index) ? "DUPLICATE_REF" : "INVALID_VALUE",
            path: `${path}.index`,
            message: seen.has(index)
              ? `Case ${index} is updated twice in this patch; put all its changes in one item.`
              : `${path}.index must be the position of a listed case, counting from 0 (this playbook has ${listed})${forANewOne("append_proof")}.`,
          });
          return;
        }
        seen.add(index);
        applyFieldChanges(next.proof[index]!, changes, path, PROOF_UPDATE_KEYS, CLEARABLE_PROOF_KEYS, issues);
      });
      const items = checkObjectArrayField<PlaybookProofItem>(patch.append_proof, "patch.append_proof", issues);
      if (items?.length) next.proof.push(...items);
    }
  }

  if (patch.set_comparison_table === null) {
    delete next.comparison_table;
  } else if (patch.set_comparison_table !== undefined) {
    if (!isPlainObject(patch.set_comparison_table)) {
      issues.push({
        severity: "error",
        code: "INVALID_TYPE",
        path: "patch.set_comparison_table",
        message: "patch.set_comparison_table must be an object or null.",
      });
    } else {
      next.comparison_table = cloneValue(patch.set_comparison_table);
    }
  }

  if (patch.set_prerequisites === null) {
    delete next.how_to.prerequisites;
  } else if (patch.set_prerequisites !== undefined) {
    if (typeof patch.set_prerequisites !== "string") {
      issues.push({ severity: "error", code: "INVALID_TYPE", path: "patch.set_prerequisites", message: "patch.set_prerequisites must be a string or null." });
    } else {
      const trimmed = patch.set_prerequisites.trim();
      if (trimmed) next.how_to.prerequisites = trimmed;
      else delete next.how_to.prerequisites;
    }
  }

  const currentStepsWithIds = assignPlaybookStepIds(existing.how_to?.steps ?? []);
  const currentStepIds = new Set<string>();
  const reservedStepIds = new Set<string>(options.reservedStepIds ?? []);
  for (const existingStep of currentStepsWithIds) {
    if (typeof existingStep?.id === "string" && existingStep.id.trim()) {
      const clean = existingStep.id.trim();
      currentStepIds.add(clean);
      reservedStepIds.add(clean);
    }
  }

  if (!conflictedSets.has("set_steps")) {
    if (patch.set_steps !== undefined) {
      const steps = checkObjectArrayField<PlaybookStep>(patch.set_steps, "patch.set_steps", issues);
      if (steps) {
        const seenIncomingIds = new Set<string>();
        let stepIdError = false;
        const availableList = [...currentStepIds].join(", ");
        steps.forEach((step, idx) => {
          if (step.id === undefined) return;
          if (typeof step.id !== "string" || !STEP_ID_RE.test(step.id.trim())) {
            stepIdError = true;
            issues.push({
              severity: "error",
              code: "INVALID_VALUE",
              path: `patch.set_steps[${idx}].id`,
              message:
                "Step id must be 1 to 32 lowercase letters, digits, hyphens, or underscores starting with a letter or digit.",
            });
            return;
          }
          const cleanId = step.id.trim();
          if (seenIncomingIds.has(cleanId)) {
            stepIdError = true;
            issues.push({
              severity: "error",
              code: "DUPLICATE_STEP_ID",
              path: `patch.set_steps[${idx}].id`,
              message: `Duplicate step id "${cleanId}" in patch.set_steps; each step must have a unique id.`,
            });
            return;
          }
          if (!currentStepIds.has(cleanId)) {
            stepIdError = true;
            issues.push({
              severity: "error",
              code: "INVALID_STEP_ID",
              path: `patch.set_steps[${idx}].id`,
              message: `Step id "${cleanId}" is not on the current version${availableList ? ` (available: ${availableList})` : ""}. Omit id for newly added steps so deleted step ids are never reused.`,
            });
            return;
          }
          seenIncomingIds.add(cleanId);
        });
        if (!stepIdError) {
          next.how_to.steps = assignPlaybookStepIds(steps, reservedStepIds);
        }
      }
    } else {
      const updates = checkObjectArrayField<PlaybookStepUpdate>(patch.update_steps, "patch.update_steps", issues) ?? [];
      const editedSteps = cloneValue(currentStepsWithIds);
      const seen = new Set<string>();
      updates.forEach(({ id: rawId, ...changes }, i) => {
        const path = `patch.update_steps[${i}]`;
        const id = typeof rawId === "string" ? rawId.trim() : "";
        const target = editedSteps.find((step) => step.id?.trim() === id);
        if (!id || !target || seen.has(id)) {
          issues.push({
            severity: "error",
            code: seen.has(id) ? "DUPLICATE_STEP_ID" : "INVALID_STEP_ID",
            path: `${path}.id`,
            message: seen.has(id)
              ? `Step "${id}" is updated twice in this patch; put all its changes in one item.`
              : `${path}.id must be the id of a listed step (${[...currentStepIds].join(", ") || "none"})${forANewOne("append_steps")}.`,
          });
          return;
        }
        seen.add(id);
        applyFieldChanges(target, changes, path, STEP_UPDATE_KEYS, CLEARABLE_STEP_KEYS, issues);
      });
      if (updates.length > 0) next.how_to.steps = editedSteps;
      const steps = checkObjectArrayField<PlaybookStep>(patch.append_steps, "patch.append_steps", issues);
      if (steps?.length) {
        let stepIdError = false;
        steps.forEach((step, idx) => {
          if (step.id !== undefined) {
            stepIdError = true;
            issues.push({
              severity: "error",
              code: "INVALID_FIELD",
              path: `patch.append_steps[${idx}].id`,
              message: "Omit id on patch.append_steps; the server assigns fresh step ids automatically.",
            });
          }
        });
        if (!stepIdError) {
          next.how_to.steps = assignPlaybookStepIds([...editedSteps, ...steps], reservedStepIds);
        }
      }
    }
  }

  if (patch.set_claim_verdict === null) {
    delete next.claim_verdict;
  } else if (patch.set_claim_verdict !== undefined) {
    if (!isPlainObject(patch.set_claim_verdict)) {
      issues.push({ severity: "error", code: "INVALID_TYPE", path: "patch.set_claim_verdict", message: "patch.set_claim_verdict must be an object or null." });
    } else {
      next.claim_verdict = cloneValue(patch.set_claim_verdict);
    }
  }

  if (!conflictedSets.has("set_objections")) {
    if (patch.set_objections === null) {
      delete next.objections;
    } else if (patch.set_objections !== undefined) {
      const objections = checkObjectArrayField<PlaybookObjection>(patch.set_objections, "patch.set_objections", issues);
      if (objections) next.objections = objections;
    } else {
      const objections = checkObjectArrayField<PlaybookObjection>(patch.append_objections, "patch.append_objections", issues);
      if (objections?.length) next.objections = [...(next.objections ?? []), ...objections];
    }
  }

  const relatedKey = patch.set_related !== undefined ? "set_related" : "append_related";
  const incomingRelated = conflictedSets.has("set_related")
    ? null
    : checkObjectArrayField<PlaybookContent["related"][number]>(patch[relatedKey], `patch.${relatedKey}`, issues);
  if (incomingRelated) {
    if (relatedKey === "set_related") next.related = [];
    const named = new Set<string>();
    for (let i = 0; i < incomingRelated.length; i += 1) {
      const path = `patch.${relatedKey}[${i}]`;
      const rel = incomingRelated[i]!;
      const relId = typeof rel.id === "string" ? rel.id.trim() : "";
      if (!relId) {
        issues.push({
          severity: "error",
          code: "REQUIRED_FIELD",
          path: `${path}.id`,
          message: `${path}.id must be a non-empty playbook identifier.`,
        });
        continue;
      }
      const linked = next.related.find((r) => r.id === relId);
      if (!linked && !shouldRecordHistory) {
        // Most likely an id copied wrong: added as a new link, it would lead nowhere and leave the one it meant as it was
        const ids = next.related.map((r) => r.id).join(", ");
        issues.push({
          severity: "error",
          code: "UNKNOWN_LINK",
          path: `${path}.id`,
          message: `This playbook has no link to "${relId}", and a review adds none. Name one of the links it has (${ids || "none"}), or leave this one out.`,
        });
      } else if (!linked) {
        next.related.push({ ...rel, id: relId });
      } else if (relatedKey === "set_related") {
        // Listed twice in the new list: the later one counts only when it says what the other playbook is
        if (rel.relation) Object.assign(linked, { relation: rel.relation, why: rel.why });
      } else if (named.has(relId)) {
        issues.push({
          severity: "error",
          code: "DUPLICATE_REF",
          path: `${path}.id`,
          message: `Playbook "${relId}" is linked twice in this patch; put its reason and relation in one item.`,
        });
      } else if (typeof rel.why !== "string" || !rel.why.trim()) {
        issues.push({
          severity: "error",
          code: "REQUIRED_FIELD",
          path: `${path}.why`,
          message: `${path}.why must say how the two relate; it replaces the reason this link has now.`,
        });
      } else {
        // Linked already: the new reason replaces the old one, and a relation left out stays as it was
        Object.assign(linked, rel, { id: relId });
      }
      named.add(relId);
    }
  }

  if (patch.set_superseded === null) {
    delete next.superseded;
  } else if (patch.set_superseded !== undefined) {
    if (!isPlainObject(patch.set_superseded)) {
      issues.push({
        severity: "error",
        code: "INVALID_TYPE",
        path: "patch.set_superseded",
        message: "patch.set_superseded must be an object or null.",
      });
    } else {
      next.superseded = cloneValue(patch.set_superseded);
    }
  }
  if (patch.set_upstream === null) {
    delete next.upstream;
  } else if (patch.set_upstream !== undefined) {
    const id = isPlainObject(patch.set_upstream) && typeof patch.set_upstream.playbook_id === "string"
      ? patch.set_upstream.playbook_id.trim()
      : "";
    const version = isPlainObject(patch.set_upstream) ? patch.set_upstream.version : undefined;
    if (!id || typeof version !== "number" || !Number.isInteger(version) || version < 1) {
      issues.push({
        severity: "error",
        code: "INVALID_TYPE",
        path: "patch.set_upstream",
        message: "patch.set_upstream must be { playbook_id, version } with a positive integer version, or null.",
      });
    } else {
      next.upstream = { playbook_id: id, version };
    }
  }
  if (patch.set_official_relations === null) {
    delete next.official_relations;
  } else if (patch.set_official_relations !== undefined) {
    const relations = parsePlaybookOfficialRelations(
      patch.set_official_relations,
      "patch.set_official_relations",
      issues,
    );
    if (relations.length > 0) {
      next.official_relations = relations;
    } else {
      delete next.official_relations;
    }
  }
  // The storage layer records the check time; the content only carries the reason in history.
  if (patch.mark_official_checked !== undefined && patch.mark_official_checked !== true) {
    issues.push({
      severity: "error",
      code: "INVALID_TYPE",
      path: "patch.mark_official_checked",
      message: "patch.mark_official_checked must be true when given.",
    });
  }
  const baseId = next.upstream?.playbook_id;
  if (baseId && next.official_relations?.some((item) => item.playbook_id === baseId)) {
    issues.push({
      severity: "error",
      code: "INVALID_FIELD",
      path: "patch.set_official_relations",
      message: "A copy cannot replace, disprove or duplicate its own official base; drop that relation or clear upstream.",
    });
  }
  if (patch.set_notes === null) {
    delete next.notes;
  } else if (patch.set_notes !== undefined) {
    if (typeof patch.set_notes !== "string") {
      issues.push({
        severity: "error",
        code: "INVALID_TYPE",
        path: "patch.set_notes",
        message: "patch.set_notes must be a string or null.",
      });
    } else {
      next.notes = patch.set_notes;
    }
  }

  const dayIso = options.todayIso.slice(0, 10);

  if (options.action === "SUPERSEDE") {
    next.knowledge_status = "superseded";
    if (!next.superseded) {
      next.superseded = {
        at: dayIso,
        reason,
      };
    }
  } else if (
    next.knowledge_status !== "superseded" &&
    patch.set_superseded === undefined &&
    next.superseded
  ) {
    delete next.superseded;
  }

  if (issues.length > 0) {
    return { ok: false, issues };
  }

  if (shouldRecordHistory) {
    next.history.push({
      at: dayIso,
      action: options.action,
      summary: reason,
    });
  }

  return { ok: true, content: next };
}

/**
 * Creates an independent private playbook fork linked back to an official public playbook.
 * The history line carries `changeReason` when there is one, so the reason the user agreed to is never lost.
 */
export function buildForkedPlaybookContent(
  sourcePublicId: string,
  sourceContent: PlaybookContent,
  todayIso: string,
  sourceVersion?: number,
  changeReason?: string,
): PlaybookContent {
  const cloned = cloneContent(sourceContent);
  // A private copy remembers which official version it started from, so later official updates can be merged.
  if (typeof sourceVersion === "number" && Number.isInteger(sourceVersion) && sourceVersion >= 1) {
    cloned.upstream = { playbook_id: sourcePublicId, version: sourceVersion };
  } else {
    delete cloned.upstream;
  }
  const dayIso = todayIso.slice(0, 10);
  const related = Array.isArray(cloned.related) ? cloned.related : [];
  if (!related.some((r) => r && r.id === sourcePublicId)) {
    related.unshift({
      id: sourcePublicId,
      why: "Forked and adapted from the official Quiet Winners playbook.",
    });
  }
  cloned.related = related;
  const history = Array.isArray(cloned.history) ? cloned.history : [];
  cloned.history = [
    ...history,
    {
      at: dayIso,
      action: "NEW",
      summary: changeReason?.trim() || `Forked from official playbook ${sourcePublicId}.`,
    },
  ];
  return cloned;
}

/** Every playbook a page has to name: the related ones, and the one that replaced it. */
export function linkedPlaybookIds(content: PlaybookContent): string[] {
  const related = Array.isArray(content?.related) ? content.related : [];
  const ids = [...related.map((item) => item?.id), content?.superseded?.by];
  return [...new Set(ids.map((id) => (typeof id === "string" ? id.trim() : "")).filter(Boolean))];
}

/** Extracts lightweight, index-safe metadata fields from structured PlaybookContent v3. */
export function extractPlaybookContentMeta(content: PlaybookContent): {
  entry_kind: PlaybookContent["entry_kind"];
  knowledge_status: PlaybookContent["knowledge_status"];
  tags: string[];
  conditions: PlaybookConditions;
  best_for: string | null;
  skip_if: string | null;
  /** Where the evidence comes from, in the sentence readers see. */
  basis: string | null;
  source_urls: string[];
  related_ids: string[];
  /** The same links with what each is to this playbook, what comes first at the top. */
  links: PlaybookLink[];
  upstream: { playbook_id: string; version: number } | null;
  official_relations: Array<Pick<PlaybookOfficialRelation, "playbook_id" | "version" | "relation">>;
} {
  const sourceUrls: string[] = [];
  const seenUrls = new Set<string>();
  const rawSources = Array.isArray(content?.sources) ? content.sources : [];
  for (const src of rawSources) {
    if (!src || typeof src.url !== "string" || !src.url.trim()) continue;
    const norm = normalizePlaybookSourceUrl(src.url) ?? src.url.trim();
    if (!seenUrls.has(norm)) {
      seenUrls.add(norm);
      sourceUrls.push(norm);
    }
  }

  const relatedIds: string[] = [];
  const seenRel = new Set<string>();
  const rawRelated = Array.isArray(content?.related) ? content.related : [];
  for (const rel of rawRelated) {
    if (!rel || typeof rel.id !== "string") continue;
    const cleanId = rel.id.trim();
    if (cleanId && !seenRel.has(cleanId)) {
      seenRel.add(cleanId);
      relatedIds.push(cleanId);
    }
  }

  const cond: PlaybookConditions = {};
  if (content?.conditions?.budget) cond.budget = content.conditions.budget;
  if (content?.conditions?.cadence) cond.cadence = content.conditions.cadence;
  if (content?.conditions?.team_size) cond.team_size = content.conditions.team_size;
  if (content?.conditions?.time_to_results) cond.time_to_results = content.conditions.time_to_results;

  const bestFor =
    typeof content?.at_a_glance?.best_for === "string" && content.at_a_glance.best_for.trim()
      ? content.at_a_glance.best_for.trim()
      : null;
  const skipIf =
    typeof content?.at_a_glance?.skip_if === "string" && content.at_a_glance.skip_if.trim()
      ? content.at_a_glance.skip_if.trim()
      : null;

  return {
    entry_kind: content.entry_kind,
    knowledge_status: content.knowledge_status,
    tags: Array.isArray(content.tags) ? [...content.tags] : [],
    conditions: cond,
    best_for: bestFor,
    skip_if: skipIf,
    basis: (typeof content?.basis === "string" && content.basis.trim()) || null,
    source_urls: sourceUrls,
    related_ids: relatedIds,
    links: playbookLinks(content),
    upstream:
      content?.upstream && typeof content.upstream.playbook_id === "string" && typeof content.upstream.version === "number"
        ? { playbook_id: content.upstream.playbook_id, version: content.upstream.version }
        : null,
    official_relations: Array.isArray(content?.official_relations)
      ? content.official_relations
          .filter((item) => item && typeof item.playbook_id === "string" && typeof item.version === "number")
          .map((item) => ({ playbook_id: item.playbook_id, version: item.version, relation: item.relation }))
      : [],
  };
}

/**
 * Appends one history item without touching anything else, for changes that are not content edits
 * (archiving, restoring) but still need their reason on record.
 */
export function recordPlaybookHistory(
  existing: PlaybookContent,
  item: { action: PlaybookHistoryAction; summary: string; todayIso: string },
): PlaybookContent {
  const next = cloneContent(existing);
  next.history = Array.isArray(next.history) ? next.history : [];
  next.history.push({ at: item.todayIso.slice(0, 10), action: item.action, summary: item.summary.trim() });
  return next;
}

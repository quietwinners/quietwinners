// Deterministic evolution patch engine, official-to-private fork helper, and lightweight metadata extractor (v3).
import type {
  PlaybookCheckItem,
  PlaybookConditions,
  PlaybookContent,
  PlaybookEvolutionAction,
  PlaybookEvolutionPatch,
  PlaybookFlowStep,
  PlaybookHistoryAction,
  PlaybookOfficialRelation,
  PlaybookProofItem,
  PlaybookRunLog,
  PlaybookSourceUpdate,
  PlaybookStep,
  PlaybookValidationIssue,
} from "./types.js";
import { parsePlaybookOfficialRelations } from "./validate.js";
import { normalizePlaybookSourceUrl } from "./vocab.js";

export type EvolveAction = Exclude<PlaybookEvolutionAction, "NEW">;

export interface ApplyEvolutionOptions {
  action: EvolveAction;
  changeReason: string;
  todayIso: string;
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
  "evidence_level",
  "set_tags",
  "set_conditions",
  "set_at_a_glance",
  "append_why_it_works",
  "set_why_it_works",
  "set_flow",
  "append_proof",
  "set_proof",
  "set_comparison_table",
  "set_first_test",
  "set_prerequisites",
  "append_steps",
  "set_steps",
  "append_checks",
  "set_checks",
  "append_sources",
  "update_sources",
  "append_my_runs",
  "set_my_runs",
  "set_claim_verdict",
  "add_conflicts",
  "set_conflicts",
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
  ["set_proof", "append_proof"],
  ["set_steps", "append_steps"],
  ["set_checks", "append_checks"],
  ["set_my_runs", "append_my_runs"],
  ["set_conflicts", "add_conflicts"],
  ["set_related", "append_related"],
];

/** What `update_sources` may correct. `url` is left out on purpose: another page is another source. */
const SOURCE_UPDATE_KEYS: ReadonlySet<string> = new Set<keyof PlaybookSourceUpdate>([
  "ref",
  "title",
  "author",
  "publisher",
  "locator",
  "evidence_level",
  "origin",
  "published_at",
  "date_note",
  "verified_at",
  "excerpt",
  "note",
]);
/** Optional source fields that null removes. `published_at` keeps null as its own value (an undated page). */
const CLEARABLE_SOURCE_KEYS: ReadonlySet<string> = new Set(["locator", "date_note", "excerpt", "note"]);

/**
 * Applies a partial field patch to an existing PlaybookContent v3 deterministically without wiping sources or history.
 */
export function applyPlaybookEvolutionPatch(
  existing: PlaybookContent,
  patch: PlaybookEvolutionPatch,
  options: ApplyEvolutionOptions,
): ApplyEvolutionResult {
  const issues: PlaybookValidationIssue[] = [];
  const reason = options.changeReason.trim();
  if (reason.length < 3) {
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
  for (const [setKey, appendKey] of PAIRED_BLOCK_KEYS) {
    if (patch[setKey] !== undefined && patch[appendKey] !== undefined) {
      conflictedSets.add(setKey);
      issues.push({
        severity: "error",
        code: "PATCH_CONFLICT",
        path: `patch.${setKey}`,
        message: `Cannot supply both ${setKey} and ${appendKey} in the same evolution patch; choose either block replacement or append.`,
      });
    }
  }

  const next = cloneContent(existing);
  if (!Array.isArray(next.tags)) next.tags = [];
  if (!Array.isArray(next.why_it_works)) next.why_it_works = [];
  if (!Array.isArray(next.proof)) next.proof = [];
  if (!Array.isArray(next.sources)) next.sources = [];
  if (!Array.isArray(next.conflicts)) next.conflicts = [];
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
  if (patch.evidence_level !== undefined) next.evidence_level = patch.evidence_level;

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

  if (!conflictedSets.has("set_why_it_works")) {
    next.why_it_works =
      patch.set_why_it_works !== undefined
        ? replaceUniqueStrings(patch.set_why_it_works, "patch.set_why_it_works", issues, next.why_it_works)
        : appendUniqueStrings(next.why_it_works, patch.append_why_it_works, "patch.append_why_it_works", issues);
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

  if (patch.set_first_test === null) {
    delete next.first_test;
  } else if (patch.set_first_test !== undefined) {
    if (!isPlainObject(patch.set_first_test)) {
      issues.push({ severity: "error", code: "INVALID_TYPE", path: "patch.set_first_test", message: "patch.set_first_test must be an object or null." });
    } else {
      const ftPatch = patch.set_first_test as Record<string, unknown>;
      for (const k of Object.keys(ftPatch)) {
        if (k !== "experiment" && k !== "pass_signal" && k !== "kill_criteria") {
          issues.push({
            severity: "error",
            code: "UNKNOWN_FIELD",
            path: `patch.set_first_test.${k}`,
            message: `Unknown first_test patch field "${k}".`,
          });
        }
      }
      if (!isPlainObject(next.first_test)) {
        next.first_test = { experiment: "", kill_criteria: "" };
      }
      if (ftPatch.experiment !== undefined) {
        if (typeof ftPatch.experiment !== "string") {
          issues.push({ severity: "error", code: "INVALID_TYPE", path: "patch.set_first_test.experiment", message: "experiment must be a string." });
        } else {
          next.first_test.experiment = ftPatch.experiment.trim();
        }
      }
      if (ftPatch.pass_signal !== undefined) {
        if (ftPatch.pass_signal === null) {
          delete next.first_test.pass_signal;
        } else if (typeof ftPatch.pass_signal !== "string") {
          issues.push({ severity: "error", code: "INVALID_TYPE", path: "patch.set_first_test.pass_signal", message: "pass_signal must be a string." });
        } else {
          const trimmed = ftPatch.pass_signal.trim();
          if (trimmed) next.first_test.pass_signal = trimmed;
          else delete next.first_test.pass_signal;
        }
      }
      if (ftPatch.kill_criteria !== undefined) {
        if (typeof ftPatch.kill_criteria !== "string") {
          issues.push({ severity: "error", code: "INVALID_TYPE", path: "patch.set_first_test.kill_criteria", message: "kill_criteria must be a string." });
        } else {
          next.first_test.kill_criteria = ftPatch.kill_criteria.trim();
        }
      }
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

  if (!conflictedSets.has("set_steps")) {
    if (patch.set_steps !== undefined) {
      const steps = checkObjectArrayField<PlaybookStep>(patch.set_steps, "patch.set_steps", issues);
      if (steps) next.how_to.steps = steps;
    } else {
      const steps = checkObjectArrayField<PlaybookStep>(patch.append_steps, "patch.append_steps", issues);
      if (steps?.length) next.how_to.steps.push(...steps);
    }
  }

  if (!conflictedSets.has("set_checks")) {
    if (patch.set_checks !== undefined) {
      const checks = checkObjectArrayField<PlaybookCheckItem>(patch.set_checks, "patch.set_checks", issues);
      if (checks) {
        if (checks.length > 0) next.how_to.checks = checks;
        else delete next.how_to.checks;
      }
    } else {
      const checks = checkObjectArrayField<PlaybookCheckItem>(patch.append_checks, "patch.append_checks", issues);
      if (checks?.length) {
        next.how_to.checks = [...(next.how_to.checks ?? []), ...checks];
      }
    }
  }

  if (!conflictedSets.has("set_my_runs")) {
    if (patch.set_my_runs !== undefined) {
      const runs = checkObjectArrayField<PlaybookRunLog>(patch.set_my_runs, "patch.set_my_runs", issues);
      if (runs) {
        if (runs.length > 0) next.my_runs = runs;
        else delete next.my_runs;
      }
    } else {
      const runs = checkObjectArrayField<PlaybookRunLog>(patch.append_my_runs, "patch.append_my_runs", issues);
      if (runs?.length) {
        next.my_runs = [...(next.my_runs ?? []), ...runs];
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

  if (!conflictedSets.has("set_conflicts")) {
    if (patch.set_conflicts !== undefined) {
      const conflicts = checkObjectArrayField<PlaybookContent["conflicts"][number]>(
        patch.set_conflicts,
        "patch.set_conflicts",
        issues,
      );
      if (conflicts) next.conflicts = conflicts;
    } else {
      const conflicts = checkObjectArrayField<PlaybookContent["conflicts"][number]>(
        patch.add_conflicts,
        "patch.add_conflicts",
        issues,
      );
      if (conflicts?.length) next.conflicts.push(...conflicts);
    }
  }

  const relatedKey = patch.set_related !== undefined ? "set_related" : "append_related";
  const incomingRelated = conflictedSets.has("set_related")
    ? null
    : checkObjectArrayField<PlaybookContent["related"][number]>(patch[relatedKey], `patch.${relatedKey}`, issues);
  if (incomingRelated) {
    if (relatedKey === "set_related") next.related = [];
    const existingIds = new Set(next.related.map((r) => r.id));
    for (let i = 0; i < incomingRelated.length; i += 1) {
      const rel = incomingRelated[i]!;
      const relId = typeof rel.id === "string" ? rel.id.trim() : "";
      if (!relId) {
        issues.push({
          severity: "error",
          code: "REQUIRED_FIELD",
          path: `patch.${relatedKey}[${i}].id`,
          message: `patch.${relatedKey}[${i}].id must be a non-empty playbook identifier.`,
        });
        continue;
      }
      if (!existingIds.has(relId)) {
        existingIds.add(relId);
        next.related.push({ ...rel, id: relId });
      }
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

  if (options.action === "CONFLICT") {
    next.knowledge_status = "contested";
    if (next.conflicts.length === 0) {
      issues.push({
        severity: "error",
        code: "MISSING_CONFLICTS",
        path: "patch.add_conflicts",
        message: 'Evolution action "CONFLICT" requires at least 1 entry in patch.add_conflicts or patch.set_conflicts.',
      });
    }
  }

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

  next.history.push({
    at: dayIso,
    action: options.action,
    summary: reason,
  });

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
  evidence_level: PlaybookContent["evidence_level"];
  tags: string[];
  conditions: PlaybookConditions;
  best_for: string | null;
  skip_if: string | null;
  source_urls: string[];
  related_ids: string[];
  first_test_kill_criteria: string[];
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

  const killText =
    typeof content?.first_test?.kill_criteria === "string"
      ? content.first_test.kill_criteria.trim()
      : "";
  const firstTestKillCriteria = killText ? [killText] : [];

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
    evidence_level: content.evidence_level,
    tags: Array.isArray(content.tags) ? [...content.tags] : [],
    conditions: cond,
    best_for: bestFor,
    skip_if: skipIf,
    source_urls: sourceUrls,
    related_ids: relatedIds,
    first_test_kill_criteria: firstTestKillCriteria,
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

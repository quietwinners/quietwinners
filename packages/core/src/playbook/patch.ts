// Deterministic evolution patch engine, official-to-private fork helper, and lightweight metadata extractor.
import type {
  PlaybookContent,
  PlaybookEvolutionAction,
  PlaybookEvolutionPatch,
  PlaybookValidationIssue,
} from "./types.js";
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
  "primary_phase",
  "secondary_phases",
  "categories",
  "append_mechanism",
  "set_mechanism",
  "append_inputs",
  "set_inputs",
  "append_steps",
  "set_steps",
  "append_checks",
  "set_checks",
  "append_cost_and_effort",
  "set_cost_and_effort",
  "append_prerequisites_and_tailwinds",
  "set_prerequisites_and_tailwinds",
  "append_pitfalls_and_bias",
  "set_pitfalls_and_bias",
  "append_experiment",
  "set_experiment",
  "append_pass_signal",
  "set_pass_signal",
  "append_kill_criteria",
  "set_kill_criteria",
  "append_sources",
  "append_site_verifications",
  "set_site_verifications",
  "append_claims_checked",
  "set_claims_checked",
  "add_conflicts",
  "append_related",
  "set_detection",
  "set_superseded",
  "set_notes",
]);

const PAIRED_BLOCK_KEYS: ReadonlyArray<readonly [keyof PlaybookEvolutionPatch, keyof PlaybookEvolutionPatch]> = [
  ["set_mechanism", "append_mechanism"],
  ["set_inputs", "append_inputs"],
  ["set_steps", "append_steps"],
  ["set_checks", "append_checks"],
  ["set_cost_and_effort", "append_cost_and_effort"],
  ["set_prerequisites_and_tailwinds", "append_prerequisites_and_tailwinds"],
  ["set_pitfalls_and_bias", "append_pitfalls_and_bias"],
  ["set_experiment", "append_experiment"],
  ["set_pass_signal", "append_pass_signal"],
  ["set_kill_criteria", "append_kill_criteria"],
  ["set_site_verifications", "append_site_verifications"],
  ["set_claims_checked", "append_claims_checked"],
];

/**
 * Applies a partial field patch to an existing PlaybookContent deterministically without wiping sources or history.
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
        message: `Replacing or clearing ${key.replace(/^set_/, "")} is forbidden in evolve patches; use append_sources to add provenance and preserve audit history.`,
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

  // Merge sources while rejecting duplicate ref collisions (sources are strictly append-only).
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

  if (patch.knowledge_status !== undefined) next.knowledge_status = patch.knowledge_status;
  if (patch.evidence_level !== undefined) next.evidence_level = patch.evidence_level;
  if (patch.primary_phase !== undefined) next.primary_phase = patch.primary_phase;
  if (patch.secondary_phases !== undefined) {
    next.secondary_phases = replaceUniqueStrings(
      patch.secondary_phases,
      "patch.secondary_phases",
      issues,
      next.secondary_phases,
    ) as PlaybookContent["secondary_phases"];
  }
  if (patch.categories !== undefined) {
    next.categories = replaceUniqueStrings(
      patch.categories,
      "patch.categories",
      issues,
      next.categories,
    ) as PlaybookContent["categories"];
  }

  if (!conflictedSets.has("set_mechanism")) {
    next.mechanism =
      patch.set_mechanism !== undefined
        ? replaceUniqueStrings(patch.set_mechanism, "patch.set_mechanism", issues, next.mechanism)
        : appendUniqueStrings(next.mechanism, patch.append_mechanism, "patch.append_mechanism", issues);
  }
  if (!conflictedSets.has("set_inputs")) {
    next.execution.inputs =
      patch.set_inputs !== undefined
        ? replaceUniqueStrings(patch.set_inputs, "patch.set_inputs", issues, next.execution.inputs)
        : appendUniqueStrings(next.execution.inputs, patch.append_inputs, "patch.append_inputs", issues);
  }
  if (!conflictedSets.has("set_steps")) {
    if (patch.set_steps !== undefined) {
      const steps = checkObjectArrayField<PlaybookContent["execution"]["steps"][number]>(
        patch.set_steps,
        "patch.set_steps",
        issues,
      );
      if (steps) next.execution.steps = steps;
    } else {
      const steps = checkObjectArrayField<PlaybookContent["execution"]["steps"][number]>(
        patch.append_steps,
        "patch.append_steps",
        issues,
      );
      if (steps?.length) next.execution.steps.push(...steps);
    }
  }
  if (!conflictedSets.has("set_checks")) {
    if (patch.set_checks !== undefined) {
      const checks = checkObjectArrayField<PlaybookContent["execution"]["checks"][number]>(
        patch.set_checks,
        "patch.set_checks",
        issues,
      );
      if (checks) next.execution.checks = checks;
    } else {
      const checks = checkObjectArrayField<PlaybookContent["execution"]["checks"][number]>(
        patch.append_checks,
        "patch.append_checks",
        issues,
      );
      if (checks?.length) next.execution.checks.push(...checks);
    }
  }

  if (!conflictedSets.has("set_cost_and_effort")) {
    next.reality_check.cost_and_effort =
      patch.set_cost_and_effort !== undefined
        ? replaceUniqueStrings(
            patch.set_cost_and_effort,
            "patch.set_cost_and_effort",
            issues,
            next.reality_check.cost_and_effort,
          )
        : appendUniqueStrings(
            next.reality_check.cost_and_effort,
            patch.append_cost_and_effort,
            "patch.append_cost_and_effort",
            issues,
          );
  }
  if (!conflictedSets.has("set_prerequisites_and_tailwinds")) {
    next.reality_check.prerequisites_and_tailwinds =
      patch.set_prerequisites_and_tailwinds !== undefined
        ? replaceUniqueStrings(
            patch.set_prerequisites_and_tailwinds,
            "patch.set_prerequisites_and_tailwinds",
            issues,
            next.reality_check.prerequisites_and_tailwinds,
          )
        : appendUniqueStrings(
            next.reality_check.prerequisites_and_tailwinds,
            patch.append_prerequisites_and_tailwinds,
            "patch.append_prerequisites_and_tailwinds",
            issues,
          );
  }
  if (!conflictedSets.has("set_pitfalls_and_bias")) {
    next.reality_check.pitfalls_and_bias =
      patch.set_pitfalls_and_bias !== undefined
        ? replaceUniqueStrings(
            patch.set_pitfalls_and_bias,
            "patch.set_pitfalls_and_bias",
            issues,
            next.reality_check.pitfalls_and_bias,
          )
        : appendUniqueStrings(
            next.reality_check.pitfalls_and_bias,
            patch.append_pitfalls_and_bias,
            "patch.append_pitfalls_and_bias",
            issues,
          );
  }

  if (!conflictedSets.has("set_experiment")) {
    next.first_test.experiment =
      patch.set_experiment !== undefined
        ? replaceUniqueStrings(
            patch.set_experiment,
            "patch.set_experiment",
            issues,
            next.first_test.experiment,
          )
        : appendUniqueStrings(
            next.first_test.experiment,
            patch.append_experiment,
            "patch.append_experiment",
            issues,
          );
  }
  if (!conflictedSets.has("set_pass_signal")) {
    next.first_test.pass_signal =
      patch.set_pass_signal !== undefined
        ? replaceUniqueStrings(
            patch.set_pass_signal,
            "patch.set_pass_signal",
            issues,
            next.first_test.pass_signal,
          )
        : appendUniqueStrings(
            next.first_test.pass_signal,
            patch.append_pass_signal,
            "patch.append_pass_signal",
            issues,
          );
  }
  if (!conflictedSets.has("set_kill_criteria")) {
    next.first_test.kill_criteria =
      patch.set_kill_criteria !== undefined
        ? replaceUniqueStrings(
            patch.set_kill_criteria,
            "patch.set_kill_criteria",
            issues,
            next.first_test.kill_criteria,
          )
        : appendUniqueStrings(
            next.first_test.kill_criteria,
            patch.append_kill_criteria,
            "patch.append_kill_criteria",
            issues,
          );
  }

  if (!conflictedSets.has("set_site_verifications")) {
    if (patch.set_site_verifications !== undefined) {
      const verifs = checkObjectArrayField<PlaybookContent["site_verifications"][number]>(
        patch.set_site_verifications,
        "patch.set_site_verifications",
        issues,
      );
      if (verifs) next.site_verifications = verifs;
    } else {
      const verifs = checkObjectArrayField<PlaybookContent["site_verifications"][number]>(
        patch.append_site_verifications,
        "patch.append_site_verifications",
        issues,
      );
      if (verifs?.length) next.site_verifications.push(...verifs);
    }
  }
  if (!conflictedSets.has("set_claims_checked")) {
    if (patch.set_claims_checked !== undefined) {
      const claims = checkObjectArrayField<PlaybookContent["claims_checked"][number]>(
        patch.set_claims_checked,
        "patch.set_claims_checked",
        issues,
      );
      if (claims) next.claims_checked = claims;
    } else {
      const claims = checkObjectArrayField<PlaybookContent["claims_checked"][number]>(
        patch.append_claims_checked,
        "patch.append_claims_checked",
        issues,
      );
      if (claims?.length) next.claims_checked.push(...claims);
    }
  }
  const addConflicts = checkObjectArrayField<PlaybookContent["conflicts"][number]>(
    patch.add_conflicts,
    "patch.add_conflicts",
    issues,
  );
  if (addConflicts?.length) {
    next.conflicts.push(...addConflicts);
  }
  const appendRelated = checkObjectArrayField<PlaybookContent["related"][number]>(
    patch.append_related,
    "patch.append_related",
    issues,
  );
  if (appendRelated?.length) {
    const existingIds = new Set(next.related.map((r) => r.id));
    for (let i = 0; i < appendRelated.length; i += 1) {
      const rel = appendRelated[i]!;
      const relId = typeof rel.id === "string" ? rel.id.trim() : "";
      if (!relId) {
        issues.push({
          severity: "error",
          code: "REQUIRED_FIELD",
          path: `patch.append_related[${i}].id`,
          message: `patch.append_related[${i}].id must be a non-empty playbook identifier.`,
        });
        continue;
      }
      if (!existingIds.has(relId)) {
        existingIds.add(relId);
        next.related.push({ ...rel, id: relId });
      }
    }
  }
  if (patch.set_detection === null) {
    delete next.detection;
  } else if (patch.set_detection !== undefined) {
    next.detection = patch.set_detection;
  }
  if (patch.set_superseded === null) {
    delete next.superseded;
  } else if (patch.set_superseded !== undefined) {
    next.superseded = patch.set_superseded;
  }
  if (patch.set_notes === null) {
    delete next.notes;
  } else if (patch.set_notes !== undefined) {
    next.notes = patch.set_notes;
  }

  const dayIso = options.todayIso.slice(0, 10);

  if (options.action === "CONFLICT") {
    next.knowledge_status = "contested";
    if (next.conflicts.length === 0) {
      issues.push({
        severity: "error",
        code: "MISSING_CONFLICTS",
        path: "patch.add_conflicts",
        message: 'Evolution action "CONFLICT" requires at least 1 entry in patch.add_conflicts.',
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

/** Creates an independent private playbook fork linked back to an official public playbook. */
export function buildForkedPlaybookContent(
  sourcePublicId: string,
  sourceContent: PlaybookContent,
  todayIso: string,
): PlaybookContent {
  const cloned = cloneContent(sourceContent);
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
      summary: `Forked from official playbook ${sourcePublicId}.`,
    },
  ];
  return cloned;
}

/** Extracts lightweight, index-safe metadata fields from structured PlaybookContent. */
export function extractPlaybookContentMeta(content: PlaybookContent): {
  entry_kind: PlaybookContent["entry_kind"];
  knowledge_status: PlaybookContent["knowledge_status"];
  evidence_level: PlaybookContent["evidence_level"];
  primary_phase: PlaybookContent["primary_phase"];
  secondary_phases: PlaybookContent["secondary_phases"];
  categories: PlaybookContent["categories"];
  source_urls: string[];
  related_ids: string[];
  first_test_kill_criteria: string[];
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

  const rawKillCriteria = Array.isArray(content?.first_test?.kill_criteria)
    ? content.first_test.kill_criteria.filter(
        (item): item is string => typeof item === "string" && item.trim().length > 0,
      )
    : [];

  return {
    entry_kind: content.entry_kind,
    knowledge_status: content.knowledge_status,
    evidence_level: content.evidence_level,
    primary_phase: content.primary_phase ?? null,
    secondary_phases: Array.isArray(content.secondary_phases) ? [...content.secondary_phases] : [],
    categories: Array.isArray(content.categories) ? [...content.categories] : [],
    source_urls: sourceUrls,
    related_ids: relatedIds,
    first_test_kill_criteria: rawKillCriteria.slice(0, 5),
  };
}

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

function appendUniqueStrings(target: string[], incoming?: readonly string[]): string[] {
  if (!incoming || incoming.length === 0) return target;
  const seen = new Set(target.map((s) => s.trim()));
  const out = [...target];
  for (const item of incoming) {
    const trimmed = item.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

/**
 * Applies a partial field patch to an existing PlaybookContent deterministically without wiping prior details.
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

  const next = cloneContent(existing);

  // Merge sources while rejecting duplicate ref collisions.
  if (patch.append_sources && patch.append_sources.length > 0) {
    const existingRefs = new Set(next.sources.map((s) => s.ref));
    for (let i = 0; i < patch.append_sources.length; i += 1) {
      const src = patch.append_sources[i]!;
      if (existingRefs.has(src.ref)) {
        issues.push({
          severity: "error",
          code: "DUPLICATE_REF",
          path: `patch.append_sources[${i}].ref`,
          message: `Source ref "${src.ref}" already exists on this playbook; choose the next unused ref (e.g. R${next.sources.length + 1}).`,
        });
      } else {
        existingRefs.add(src.ref);
        next.sources.push(src);
      }
    }
  }

  if (patch.knowledge_status !== undefined) next.knowledge_status = patch.knowledge_status;
  if (patch.evidence_level !== undefined) next.evidence_level = patch.evidence_level;
  if (patch.primary_phase !== undefined) next.primary_phase = patch.primary_phase;
  if (patch.secondary_phases !== undefined) next.secondary_phases = [...patch.secondary_phases];
  if (patch.categories !== undefined) next.categories = [...patch.categories];

  next.mechanism = appendUniqueStrings(next.mechanism, patch.append_mechanism);
  next.execution.inputs = appendUniqueStrings(next.execution.inputs, patch.append_inputs);
  if (patch.append_steps?.length) {
    next.execution.steps.push(...patch.append_steps);
  }
  if (patch.append_checks?.length) {
    next.execution.checks.push(...patch.append_checks);
  }

  next.reality_check.cost_and_effort = appendUniqueStrings(
    next.reality_check.cost_and_effort,
    patch.append_cost_and_effort,
  );
  next.reality_check.prerequisites_and_tailwinds = appendUniqueStrings(
    next.reality_check.prerequisites_and_tailwinds,
    patch.append_prerequisites_and_tailwinds,
  );
  next.reality_check.pitfalls_and_bias = appendUniqueStrings(
    next.reality_check.pitfalls_and_bias,
    patch.append_pitfalls_and_bias,
  );

  next.first_test.experiment = appendUniqueStrings(next.first_test.experiment, patch.append_experiment);
  next.first_test.pass_signal = appendUniqueStrings(next.first_test.pass_signal, patch.append_pass_signal);
  next.first_test.kill_criteria = appendUniqueStrings(
    next.first_test.kill_criteria,
    patch.append_kill_criteria,
  );

  if (patch.append_site_verifications?.length) {
    next.site_verifications.push(...patch.append_site_verifications);
  }
  if (patch.append_claims_checked?.length) {
    next.claims_checked.push(...patch.append_claims_checked);
  }
  if (patch.add_conflicts?.length) {
    next.conflicts.push(...patch.add_conflicts);
  }
  if (patch.append_related?.length) {
    const existingIds = new Set(next.related.map((r) => r.id));
    for (const rel of patch.append_related) {
      if (!existingIds.has(rel.id)) {
        existingIds.add(rel.id);
        next.related.push(rel);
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

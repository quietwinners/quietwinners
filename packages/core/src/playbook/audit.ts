// Deterministic full-library playbook audit and field-projection helpers (v3).
import type {
  PlaybookAppliesTo,
  PlaybookAuditIssue,
  PlaybookAuditReport,
  PlaybookContent,
  PlaybookValidationScope,
} from "./types.js";
import { validatePlaybookContent } from "./validate.js";

export interface AuditablePlaybookRecord {
  id: string;
  title: string;
  summary: string;
  customTags?: readonly string[];
  archived: boolean;
  updatedAt: string;
  appliesTo?: PlaybookAppliesTo;
  content: PlaybookContent;
}

export interface AuditPlaybooksOptions {
  nowIso: string;
  staleDays?: number;
  scope?: PlaybookValidationScope;
}

/**
 * Latest date any source or proof was checked. Stored records may predate a field, and the validator already
 * reports what is missing, so absent lists count as empty instead of failing the whole audit.
 */
function latestVerifiedMs(record: AuditablePlaybookRecord): number {
  let latest = 0;
  for (const src of record.content.sources ?? []) {
    const ms = Date.parse(`${src.verified_at}T00:00:00Z`);
    if (Number.isFinite(ms) && ms > latest) latest = ms;
  }
  for (const proof of record.content.proof ?? []) {
    if (!proof.verified_at) continue;
    const ms = Date.parse(`${proof.verified_at}T00:00:00Z`);
    if (Number.isFinite(ms) && ms > latest) latest = ms;
  }
  if (latest > 0) return latest;
  const fallback = Date.parse(record.updatedAt);
  return Number.isFinite(fallback) ? fallback : 0;
}

/** Runs a deterministic health audit across a collection of structured playbooks. */
export function auditPlaybooks(
  records: readonly AuditablePlaybookRecord[],
  options: AuditPlaybooksOptions,
): PlaybookAuditReport {
  const nowMs = Date.parse(options.nowIso);
  const staleDays = options.staleDays ?? 180;
  const staleThresholdMs = staleDays * 24 * 60 * 60 * 1000;

  let activeCount = 0;
  let draftCount = 0;
  let contestedCount = 0;
  let supersededCount = 0;
  let archivedCount = 0;

  const contestedIds: string[] = [];
  const staleIds: string[] = [];
  const highInferenceIds: string[] = [];
  const supersededIds: string[] = [];
  const issues: PlaybookAuditIssue[] = [];

  for (const record of records) {
    if (record.archived) {
      archivedCount += 1;
      continue;
    }

    const status = record.content.knowledge_status;
    if (status === "active") activeCount += 1;
    else if (status === "draft") draftCount += 1;
    else if (status === "contested") {
      contestedCount += 1;
      contestedIds.push(record.id);
    } else if (status === "superseded") {
      supersededCount += 1;
      supersededIds.push(record.id);
    }

    const check = validatePlaybookContent(record.content, {
      title: record.title,
      summary: record.summary,
      custom_tags: record.customTags,
      applies_to: record.appliesTo,
      scope: options.scope ?? "private",
      todayIso: options.nowIso,
    });
    for (const issue of check.issues) {
      if (issue.severity === "error") {
        issues.push({
          playbook_id: record.id,
          code: issue.code,
          path: issue.path,
          message: issue.message,
        });
      }
    }

    if (
      check.quality_report.total_statements >= 3 &&
      check.quality_report.inference_only_ratio > 0.5
    ) {
      highInferenceIds.push(record.id);
    }

    if (status !== "superseded" && Number.isFinite(nowMs)) {
      const lastMs = latestVerifiedMs(record);
      if (lastMs > 0 && nowMs - lastMs > staleThresholdMs) {
        staleIds.push(record.id);
      }
    }
  }

  return {
    ok: issues.length === 0,
    total_playbooks: records.length,
    active_count: activeCount,
    draft_count: draftCount,
    contested_count: contestedCount,
    superseded_count: supersededCount,
    archived_count: archivedCount,
    contested_ids: contestedIds,
    stale_ids: staleIds,
    high_inference_ids: highInferenceIds,
    superseded_ids: supersededIds,
    issues,
  };
}

/** Projects optional fields on PlaybookContent to trim response tokens while preserving required header fields. */
export function projectPlaybookContentFields(
  content: PlaybookContent,
  fields?: readonly string[],
): PlaybookContent {
  if (!fields || fields.length === 0) return content;
  const allow = new Set(fields.map((f) => f.trim()));
  return {
    entry_kind: content.entry_kind,
    knowledge_status: content.knowledge_status,
    evidence_level: content.evidence_level,
    tags: content.tags,
    ...(content.conditions ? { conditions: content.conditions } : {}),
    ...(allow.has("thesis") && content.thesis ? { thesis: content.thesis } : {}),
    ...(allow.has("at_a_glance") && content.at_a_glance ? { at_a_glance: content.at_a_glance } : {}),
    why_it_works: allow.has("why_it_works") ? content.why_it_works : [],
    ...(allow.has("flow") && content.flow?.length ? { flow: content.flow } : {}),
    proof: allow.has("proof") ? content.proof : [],
    ...(allow.has("comparison_table") && content.comparison_table
      ? { comparison_table: content.comparison_table }
      : {}),
    watch_outs: allow.has("watch_outs") ? content.watch_outs : [],
    ...(allow.has("first_test") && content.first_test ? { first_test: content.first_test } : {}),
    how_to: allow.has("how_to") ? content.how_to : { steps: [] },
    sources: allow.has("sources") ? content.sources : [],
    ...(allow.has("my_runs") && content.my_runs?.length ? { my_runs: content.my_runs } : {}),
    ...(allow.has("claim_verdict") && content.claim_verdict ? { claim_verdict: content.claim_verdict } : {}),
    conflicts: allow.has("conflicts") ? content.conflicts : [],
    ...(allow.has("superseded") && content.superseded ? { superseded: content.superseded } : {}),
    related: allow.has("related") ? content.related : [],
    history: allow.has("history") ? content.history : [],
    ...(allow.has("notes") && content.notes ? { notes: content.notes } : {}),
  };
}

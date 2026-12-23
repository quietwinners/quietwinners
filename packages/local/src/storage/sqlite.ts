// Single-file SQLite store implementing SiteResearchPort and ProjectStorePort via Node's built-in node:sqlite.
import { randomBytes, randomUUID } from "node:crypto";
import { chmodSync, existsSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";

import type {
  AppendProjectLogInput,
  BlockData,
  CreateProjectInput,
  JudgmentUnit,
  SiteResearchPort,
  LevelName,
  NewEvidenceInput,
  NewFindingInput,
  OfficialReportMeta,
  PlanNoteEntry,
  PlaybookStatus,
  ProjectLogType,
  ProjectSource,
  ProjectStatus,
  ProjectStorePort,
  SaveProjectMutation,
  SaveProjectResult,
  SiteDispositionStatus,
  StoredEvidence,
  StoredFinding,
  StoredPlan,
  StoredPlanSource,
  StoredProject,
  StoredProjectDisposition,
  StoredProjectLog,
  StoredTask,
  StoredTeardown,
  UpsertDispositionInput,
} from "@quietwinners/core";
import {
  CHECKED_DRAFT_TTL_MS,
  DEFAULT_PROJECT_LOGS_RETENTION,
  lastPostQueryNo,
  mergePlaybookMyNotes,
  normalizeHost,
  numberPosts,
  type PlaybookFirstTest,
  type PlaybookPersonalRun,
  type PlaybookSourceVerificationState,
  type PlaybookStepNote,
  type PlaybookVerificationStateRecord,
  type PlaybookVerificationStatus,
  hasTextRecords,
  textQuestions,
  type StoredPlaybookMyNotes,
  type UpsertPlaybookMyNotesInput,
} from "@quietwinners/core";

export interface SiteSummaryRow {
  host: string;
  findingsCount: number;
  evidenceCount: number;
  teardownsCount: number;
  latestActivityAt: string | null;
  latestTeardownId: string | null;
}

export interface TeardownSummaryRow {
  id: string;
  host: string;
  planId: string;
  mode: string | null;
  language: string;
  headline: string;
  chapterCount: number;
  figureCount: number;
  createdAt: string;
}

export interface SqliteSiteResearchOptions {
  dbPath: string;
  viewerOrigin?: string | null;
}

export type RemoteTaskStatus = "pending" | "done" | "failed" | "expired";

export interface StoredRemoteTask {
  taskId: string;
  toolName: string;
  host: string;
  questions: string[];
  params?: Record<string, string> | null;
  /** The `max_credits` the request was sent with; a pending task is resumed only by a request with the same cap. */
  maxCredits?: number | null;
  status: RemoteTaskStatus;
  retryAfterSeconds: number | null;
  result: Record<string, unknown> | null;
  createdAt: string;
  updatedAt: string;
}

export interface RemoteTaskStore {
  saveRemoteTask(task: StoredRemoteTask): void;
  getRemoteTask(taskId: string): StoredRemoteTask | null;
  findResumableRemoteTask(
    toolName: string,
    host: string,
    questions: readonly string[],
    params?: Readonly<Record<string, string>> | null,
    nowIso?: string,
    maxAgeHours?: number,
    maxCredits?: number | null,
  ): StoredRemoteTask | null;
  updateRemoteTask(
    taskId: string,
    patch: {
      status: RemoteTaskStatus;
      retryAfterSeconds?: number | null;
      result?: Record<string, unknown> | null;
      updatedAt?: string;
    },
  ): void;
  expireStaleRemoteTasks(nowIso?: string, maxAgeHours?: number): number;
}

export interface SqliteMigration {
  version: number;
  name: string;
  sql: string;
}

export interface StoredSiteObservation {
  id: string;
  host: string;
  dataMonth: string;
  question: string;
  value: unknown;
  statement: string | null;
  source: string;
  observedAt: string;
  createdAt: string;
}

export interface NewSiteObservationInput {
  host: string;
  dataMonth: string;
  question: string;
  value?: unknown;
  statement?: string | null;
  source?: string;
  observedAt?: string;
  createdAt?: string;
}

export interface StoredStructuredPricingRow {
  plan: string;
  before: string | null;
  after: string | null;
  changeKind?: "added" | "removed" | "increased" | "decreased" | "changed" | "unchanged";
}

export interface StoredStructuredPricingDiff {
  headline?: string | null;
  currency?: string | null;
  rows: StoredStructuredPricingRow[];
}

export interface StoredSiteDiff {
  id: string;
  host: string;
  diffType: string;
  question: string | null;
  dataMonth: string;
  summary: string;
  variantKind: "suspected_ab_test" | "regional_or_variant_pricing" | null;
  before: unknown;
  after: unknown;
  structuredDiff: StoredStructuredPricingDiff | null;
  evidenceNos: string[];
  detail: Record<string, unknown> | null;
  archivedAt: string | null;
  createdAt: string;
}

export interface NewSiteDiffInput {
  id?: string;
  host: string;
  diffType: string;
  question?: string | null;
  dataMonth: string;
  summary: string;
  variantKind?: "suspected_ab_test" | "regional_or_variant_pricing" | null;
  before?: unknown;
  after?: unknown;
  structuredDiff?: StoredStructuredPricingDiff | null;
  evidenceNos?: readonly string[];
  detail?: Record<string, unknown> | null;
  createdAt?: string;
}

export interface StoredSiteAlias {
  aliasHost: string;
  canonicalHost: string;
  reason: string | null;
  createdAt: string;
}

const BASELINE_V1_SQL = `
CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS plans (
  id TEXT PRIMARY KEY,
  host TEXT NOT NULL,
  token_jti TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL,
  mode TEXT,
  focus_json TEXT NOT NULL,
  units_json TEXT NOT NULL,
  host_caps_json TEXT NOT NULL,
  skill_version TEXT,
  registry_version TEXT NOT NULL,
  prices_version TEXT NOT NULL,
  quote_units INTEGER NOT NULL,
  reserved_units INTEGER NOT NULL,
  max_units INTEGER NOT NULL,
  spent_units INTEGER NOT NULL,
  scope_json TEXT NOT NULL,
  task_id TEXT,
  confirm_response_json TEXT,
  collection_finished_at TEXT,
  created_at TEXT NOT NULL,
  closed_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_plans_host_status ON plans(host, status);

CREATE TABLE IF NOT EXISTS plan_sources (
  plan_id TEXT NOT NULL,
  question TEXT NOT NULL,
  price_units INTEGER NOT NULL,
  status TEXT NOT NULL,
  as_of TEXT,
  error TEXT,
  PRIMARY KEY (plan_id, question),
  FOREIGN KEY (plan_id) REFERENCES plans(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS evidence_counters (
  host TEXT PRIMARY KEY,
  next_no INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS evidence (
  id TEXT PRIMARY KEY,
  no TEXT NOT NULL,
  layer TEXT NOT NULL,
  host TEXT NOT NULL,
  kind TEXT NOT NULL,
  line_json TEXT NOT NULL,
  url TEXT,
  source TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE(host, no)
);

CREATE INDEX IF NOT EXISTS idx_evidence_host ON evidence(host);

CREATE TABLE IF NOT EXISTS findings (
  id TEXT PRIMARY KEY,
  layer TEXT NOT NULL,
  host TEXT NOT NULL,
  finding_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  question TEXT NOT NULL,
  param TEXT,
  level TEXT NOT NULL,
  status TEXT NOT NULL,
  state TEXT NOT NULL,
  claim_type TEXT,
  value_json TEXT,
  statement TEXT NOT NULL,
  sub_items_json TEXT,
  extra_json TEXT,
  evidence_nos_json TEXT NOT NULL,
  source TEXT NOT NULL,
  plan_id TEXT,
  assignment_id TEXT,
  as_of TEXT NOT NULL,
  registry_version TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE(host, layer, finding_id, version)
);

CREATE INDEX IF NOT EXISTS idx_findings_host_state ON findings(host, state);
CREATE INDEX IF NOT EXISTS idx_findings_plan_question ON findings(plan_id, question, state);

CREATE TABLE IF NOT EXISTS panels (
  host TEXT NOT NULL,
  block TEXT NOT NULL,
  data_json TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (host, block)
);

CREATE TABLE IF NOT EXISTS teardowns (
  id TEXT PRIMARY KEY,
  host TEXT NOT NULL,
  plan_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  draft_sha256 TEXT NOT NULL,
  language TEXT NOT NULL,
  mode TEXT,
  focus_json TEXT NOT NULL,
  units_json TEXT NOT NULL,
  one_pager_json TEXT NOT NULL,
  key_facts_json TEXT NOT NULL,
  chapters_json TEXT NOT NULL,
  figures_json TEXT NOT NULL,
  data_blocks_json TEXT NOT NULL,
  scorecard_json TEXT,
  coverage_json TEXT NOT NULL,
  evidence_nos_json TEXT NOT NULL,
  versions_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE(plan_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_teardowns_host_created ON teardowns(host, created_at DESC);

CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY,
  tool TEXT NOT NULL,
  status TEXT NOT NULL,
  result_json TEXT,
  error_json TEXT,
  progress_json TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS judgment_runs (
  id TEXT PRIMARY KEY,
  plan_id TEXT NOT NULL,
  judgment TEXT NOT NULL,
  level TEXT NOT NULL,
  inputs_sha TEXT NOT NULL,
  status TEXT NOT NULL,
  finding_ids_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_judgment_runs_lookup
  ON judgment_runs(plan_id, judgment, level, inputs_sha);

CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  my_domain TEXT,
  pitch TEXT,
  stage TEXT,
  markets_json TEXT NOT NULL,
  languages_json TEXT NOT NULL,
  budget_tier TEXT,
  channels_json TEXT NOT NULL,
  exclusions_json TEXT NOT NULL,
  matrix_columns_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  base_version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  updated_via TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS project_dispositions (
  project_id TEXT NOT NULL,
  host TEXT NOT NULL,
  status TEXT NOT NULL,
  reason TEXT,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (project_id, host),
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_project_dispositions_project
  ON project_dispositions(project_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS project_logs (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  log_type TEXT NOT NULL,
  playbook_id TEXT,
  playbook_status TEXT,
  host TEXT,
  note TEXT NOT NULL,
  source TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_project_logs_project_created
  ON project_logs(project_id, created_at DESC);

CREATE TABLE IF NOT EXISTS remote_tasks (
  task_id TEXT PRIMARY KEY,
  tool_name TEXT NOT NULL,
  host TEXT NOT NULL,
  questions_json TEXT NOT NULL,
  params_json TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL,
  retry_after_seconds INTEGER,
  result_json TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_remote_tasks_lookup
  ON remote_tasks(tool_name, host, questions_json, params_json, status, created_at DESC);
`;

const GRAPH_AND_SITE_DIFFS_V2_SQL = `
-- Local graph observations, teardown comparison diffs, and host aliases.
-- Note: site_diffs is populated only when local teardown or site research comparisons are
-- re-run on this machine; local mode runs no background polling daemon.

CREATE TABLE IF NOT EXISTS site_observations (
  id TEXT PRIMARY KEY,
  host TEXT NOT NULL,
  data_month TEXT NOT NULL,
  question TEXT NOT NULL,
  value_json TEXT,
  statement TEXT,
  source TEXT NOT NULL,
  observed_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_site_observations_host_month
  ON site_observations(host, data_month DESC, question);

-- Populated only when local teardown or site research comparisons are re-run (no local background daemon).
CREATE TABLE IF NOT EXISTS site_diffs (
  id TEXT PRIMARY KEY,
  host TEXT NOT NULL,
  diff_type TEXT NOT NULL,
  question TEXT,
  data_month TEXT NOT NULL,
  summary TEXT NOT NULL,
  variant_kind TEXT,
  before_json TEXT,
  after_json TEXT,
  structured_diff_json TEXT,
  evidence_nos_json TEXT NOT NULL DEFAULT '[]',
  detail_json TEXT,
  archived_at TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_site_diffs_created
  ON site_diffs(created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_site_diffs_host_created
  ON site_diffs(host, created_at DESC);

CREATE TABLE IF NOT EXISTS site_aliases (
  alias_host TEXT PRIMARY KEY,
  canonical_host TEXT NOT NULL,
  reason TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_site_aliases_canonical
  ON site_aliases(canonical_host);
`;

const REMOTE_TASKS_MAX_CREDITS_V3_SQL = `
-- The credit cap a remote data request was sent with, so a pending quote-only request is never
-- resumed by a later request the user approved with a higher cap.
ALTER TABLE remote_tasks ADD COLUMN max_credits REAL;
`;

const PLAYBOOK_NOTES_V4_SQL = `
-- Per-project personal playbook notes (my_notes), isolated from shareable playbook bodies.
-- One note store per local SQLite database so moving the data directory never hides notes.
CREATE TABLE IF NOT EXISTS playbook_notes (
  id TEXT PRIMARY KEY,
  playbook_id TEXT NOT NULL,
  playbook_scope TEXT NOT NULL,
  project_id TEXT,
  step_notes_json TEXT NOT NULL DEFAULT '[]',
  first_test_json TEXT,
  runs_json TEXT NOT NULL DEFAULT '[]',
  updated_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_playbook_notes_project
  ON playbook_notes(playbook_id, project_id)
  WHERE project_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_playbook_notes_general
  ON playbook_notes(playbook_id)
  WHERE project_id IS NULL;

CREATE INDEX IF NOT EXISTS idx_playbook_notes_lookup
  ON playbook_notes(playbook_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_playbook_notes_project_id
  ON playbook_notes(project_id)
  WHERE project_id IS NOT NULL;
`;

const PLAYBOOK_VERIFICATIONS_V5_SQL = `
-- Post-save verification state, inspect tokens, and catch-up nudge counters for private playbooks.
CREATE TABLE IF NOT EXISTS playbook_verifications (
  private_playbook_id TEXT PRIMARY KEY,
  status TEXT NOT NULL,
  verified_at TEXT,
  nudge_count INTEGER NOT NULL DEFAULT 0,
  last_nudged_at TEXT,
  source_state TEXT,
  inspect_token TEXT,
  inspect_fingerprint TEXT,
  verified_fingerprint TEXT,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_playbook_verifications_status_nudge
  ON playbook_verifications(status, nudge_count, updated_at);
`;

const TEARDOWN_TIMELINE_V6_SQL = `
-- Key moments timeline stored with each saved teardown.
ALTER TABLE teardowns ADD COLUMN timeline_json TEXT NOT NULL DEFAULT '[]';
`;

const PLAN_LAST_ACTIVE_V7_SQL = `
-- The last call from the agent working on a plan.
ALTER TABLE plans ADD COLUMN last_active_at TEXT;
UPDATE plans SET last_active_at = created_at;
`;

export const SQLITE_MIGRATIONS: readonly SqliteMigration[] = [
  {
    version: 1,
    name: "baseline_and_remote_tasks",
    sql: BASELINE_V1_SQL,
  },
  {
    version: 2,
    name: "graph_and_site_diffs",
    sql: GRAPH_AND_SITE_DIFFS_V2_SQL,
  },
  {
    version: 3,
    name: "remote_tasks_max_credits",
    sql: REMOTE_TASKS_MAX_CREDITS_V3_SQL,
  },
  {
    version: 4,
    name: "playbook_notes",
    sql: PLAYBOOK_NOTES_V4_SQL,
  },
  {
    version: 5,
    name: "playbook_verifications",
    sql: PLAYBOOK_VERIFICATIONS_V5_SQL,
  },
  {
    version: 6,
    name: "teardown_timeline",
    sql: TEARDOWN_TIMELINE_V6_SQL,
  },
  {
    version: 7,
    name: "plan_last_active",
    sql: PLAN_LAST_ACTIVE_V7_SQL,
  },
];

export const LATEST_SCHEMA_VERSION = SQLITE_MIGRATIONS[SQLITE_MIGRATIONS.length - 1]!.version;

export function getSqliteUserVersion(db: DatabaseSync): number {
  const row = db.prepare("PRAGMA user_version").get() as { user_version?: number } | undefined;
  return Number(row?.user_version ?? 0);
}

function safeRollback(db: DatabaseSync): void {
  try {
    db.exec("ROLLBACK");
  } catch {
    // SQLite may auto-rollback transactions on certain errors (e.g. SQLITE_BUSY, SQLITE_FULL,
    // or ON CONFLICT ROLLBACK). Ignore "cannot rollback - no transaction is active" so the
    // original error is never overwritten.
  }
}

function isSqliteBusyError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const err = error as { errcode?: unknown; errstr?: unknown; message?: unknown };
  if (typeof err.errcode === "number") {
    const primary = err.errcode & 0xff;
    // SQLITE_BUSY (5) or SQLITE_LOCKED (6)
    if (primary === 5 || primary === 6) return true;
  }
  const msg = `${String(err.message ?? "")} ${String(err.errstr ?? "")}`.toLowerCase();
  return (
    msg.includes("database is locked") ||
    msg.includes("database is busy") ||
    msg.includes("sqlite_busy") ||
    msg.includes("sqlite_locked")
  );
}

function sleepSyncMs(ms: number): void {
  const sab = new SharedArrayBuffer(4);
  Atomics.wait(new Int32Array(sab), 0, 0, Math.max(1, ms));
}

function runWithSqliteBusyRetry<T>(fn: () => T, maxAttempts = 10): T {
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      return fn();
    } catch (error) {
      if (!isSqliteBusyError(error) || attempt === maxAttempts - 1) {
        throw error;
      }
      sleepSyncMs(20 * (attempt + 1));
    }
  }
  throw new Error("SQLite busy retry exhausted");
}

function hardenSqlitePermissions(dbPath: string): void {
  if (dbPath === ":memory:") return;
  for (const filePath of [dbPath, `${dbPath}-wal`, `${dbPath}-shm`]) {
    try {
      if (existsSync(filePath)) {
        chmodSync(filePath, 0o600);
      }
    } catch {
      // Ignore permission adjustments on platforms/filesystems without POSIX file modes.
    }
  }
}

/**
 * Applies sequential PRAGMA user_version migrations idempotently inside IMMEDIATE transactions.
 * Reads PRAGMA user_version inside each IMMEDIATE transaction so concurrent processes never
 * race to apply the same migration twice.
 * Databases created before versioning (user_version = 0) upgrade smoothly without losing rows.
 */
export function runSqliteMigrations(
  db: DatabaseSync,
  migrations: readonly SqliteMigration[] = SQLITE_MIGRATIONS,
): number {
  const ordered = [...migrations].sort((a, b) => a.version - b.version);
  for (let i = 0; i < ordered.length; i += 1) {
    const m = ordered[i]!;
    if (!Number.isInteger(m.version) || m.version < 1) {
      throw new Error(`Invalid SQLite migration version: ${String(m.version)}`);
    }
    if (i > 0 && m.version <= ordered[i - 1]!.version) {
      throw new Error(`Duplicate SQLite migration version: ${m.version}`);
    }
  }

  const latest = ordered.length ? ordered[ordered.length - 1]!.version : 0;
  let current = runWithSqliteBusyRetry(() => {
    db.exec("BEGIN IMMEDIATE");
    try {
      const ver = getSqliteUserVersion(db);
      db.exec("COMMIT");
      return ver;
    } catch (error) {
      safeRollback(db);
      throw error;
    }
  });
  if (current > latest) {
    throw new Error(
      `Local SQLite schema version ${current} is newer than supported version ${latest}. Upgrade the quietwinners CLI.`,
    );
  }

  for (const migration of ordered) {
    if (migration.version <= current) continue;
    current = runWithSqliteBusyRetry(() => {
      db.exec("BEGIN IMMEDIATE");
      try {
        const lockedCurrent = getSqliteUserVersion(db);
        if (lockedCurrent > latest) {
          throw new Error(
            `Local SQLite schema version ${lockedCurrent} is newer than supported version ${latest}. Upgrade the quietwinners CLI.`,
          );
        }
        if (migration.version <= lockedCurrent) {
          db.exec("COMMIT");
          return lockedCurrent;
        }
        db.exec(migration.sql);
        db.exec(`PRAGMA user_version = ${migration.version};`);
        db.exec("COMMIT");
        return migration.version;
      } catch (error) {
        safeRollback(db);
        throw error;
      }
    });
  }

  return current;
}

function canonicalQuestionsJson(questions: readonly string[]): string {
  const normalized = [...new Set(questions.map((q) => q.trim()).filter(Boolean))].sort();
  return JSON.stringify(normalized);
}

/** Returns deterministic JSON for query params (sorted keys, "{}" when empty or absent). */
export function canonicalParamsJson(
  params?: Readonly<Record<string, string>> | null,
): string {
  if (!params || typeof params !== "object") return "{}";
  const keys = Object.keys(params)
    .filter((k) => typeof params[k] === "string")
    .sort();
  if (keys.length === 0) return "{}";
  const ordered: Record<string, string> = {};
  for (const key of keys) {
    ordered[key] = params[key]!;
  }
  return JSON.stringify(ordered);
}

function rowToRemoteTask(row: Record<string, unknown>): StoredRemoteTask {
  const parsedParams = parseJson<Record<string, string>>(row.params_json, {});
  return {
    taskId: String(row.task_id),
    toolName: String(row.tool_name),
    host: String(row.host),
    questions: parseJson<string[]>(row.questions_json, []),
    params: Object.keys(parsedParams).length > 0 ? parsedParams : {},
    status: String(row.status) as RemoteTaskStatus,
    retryAfterSeconds:
      row.retry_after_seconds === null || row.retry_after_seconds === undefined
        ? null
        : Number(row.retry_after_seconds),
    maxCredits:
      row.max_credits === null || row.max_credits === undefined ? null : Number(row.max_credits),
    result:
      row.result_json === null || row.result_json === undefined
        ? null
        : parseJson<Record<string, unknown> | null>(row.result_json, null),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function parseJson<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== "string") return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function rowToPlan(row: Record<string, unknown>): StoredPlan {
  return {
    id: String(row.id),
    host: String(row.host),
    tokenJti: String(row.token_jti),
    status: String(row.status) as StoredPlan["status"],
    mode: row.mode === null ? null : String(row.mode),
    focus: parseJson<string[]>(row.focus_json, []),
    hostCaps: parseJson<StoredPlan["hostCaps"]>(row.host_caps_json, {
      browser: false,
      subagents: false,
    }),
    skillVersion: row.skill_version === null ? null : String(row.skill_version),
    registryVersion: String(row.registry_version),
    pricesVersion: String(row.prices_version),
    quoteUnits: Number(row.quote_units),
    reservedUnits: Number(row.reserved_units),
    maxUnits: Number(row.max_units),
    spentUnits: Number(row.spent_units),
    scope: parseJson<StoredPlan["scope"]>(row.scope_json, {
      required: {},
      background: {},
      not_tested: {},
      cards: [],
      notes: [],
    }),
    taskId: row.task_id === null ? null : String(row.task_id),
    confirmResponse: parseJson<Record<string, unknown> | null>(row.confirm_response_json, null),
    collectionFinishedAt:
      row.collection_finished_at === null ? null : String(row.collection_finished_at),
    lastActiveAt: String(row.last_active_at),
    createdAt: String(row.created_at),
    closedAt: row.closed_at === null ? null : String(row.closed_at),
  };
}

function rowToFinding(row: Record<string, unknown>): StoredFinding {
  return {
    id: String(row.id),
    layer: String(row.layer) as StoredFinding["layer"],
    host: String(row.host),
    findingId: String(row.finding_id),
    version: Number(row.version),
    question: String(row.question),
    param: row.param === null ? null : String(row.param),
    level: String(row.level) as LevelName,
    status: String(row.status) as StoredFinding["status"],
    state: String(row.state) as StoredFinding["state"],
    claimType: row.claim_type === null ? null : (String(row.claim_type) as StoredFinding["claimType"]),
    value: row.value_json === null ? null : parseJson<unknown>(row.value_json, null),
    statement: String(row.statement),
    subItems: parseJson<StoredFinding["subItems"]>(row.sub_items_json, null),
    extra: parseJson<Record<string, unknown> | null>(row.extra_json, null),
    evidenceNos: parseJson<string[]>(row.evidence_nos_json, []),
    source: String(row.source) as StoredFinding["source"],
    planId: row.plan_id === null ? null : String(row.plan_id),
    assignmentId: row.assignment_id === null ? null : String(row.assignment_id),
    asOf: String(row.as_of),
    registryVersion: String(row.registry_version),
    recordedAt: String(row.created_at),
  };
}

function rowToEvidence(row: Record<string, unknown>): StoredEvidence {
  return {
    id: String(row.id),
    no: String(row.no),
    layer: String(row.layer) as StoredEvidence["layer"],
    host: String(row.host),
    kind: String(row.kind) as StoredEvidence["kind"],
    line: parseJson<Record<string, unknown>>(row.line_json, {}),
    url: row.url === null ? null : String(row.url),
    source: String(row.source) as StoredEvidence["source"],
  };
}

function rowToTeardown(row: Record<string, unknown>): StoredTeardown {
  return {
    id: String(row.id),
    host: String(row.host),
    planId: String(row.plan_id),
    idempotencyKey: String(row.idempotency_key),
    draftSha256: String(row.draft_sha256),
    language: String(row.language),
    mode: row.mode === null ? null : String(row.mode),
    focus: parseJson<string[]>(row.focus_json, []),
    onePager: parseJson<StoredTeardown["onePager"]>(row.one_pager_json, {
      headline: "",
      why_it_grew: "",
      channels: "",
      revenue: "",
      time_to_build: "",
      main_risk: "",
    }),
    keyFacts: parseJson<StoredTeardown["keyFacts"]>(row.key_facts_json, {}),
    chapters: parseJson<StoredTeardown["chapters"]>(row.chapters_json, []),
    figures: parseJson<StoredTeardown["figures"]>(row.figures_json, []),
    timeline: parseJson<NonNullable<StoredTeardown["timeline"]>>(row.timeline_json, []),
    dataBlocks: parseJson<Record<string, unknown>>(row.data_blocks_json, {}),
    scorecard: parseJson<StoredTeardown["scorecard"]>(row.scorecard_json, null),
    coverage: parseJson<StoredTeardown["coverage"]>(row.coverage_json, {
      questionsTotal: 0,
      questionsAnswered: 0,
      units: [],
      handsOn: "not_in_scope",
      missing: [],
      failed: [],
      expired: [],
    }),
    evidenceNos: parseJson<string[]>(row.evidence_nos_json, []),
    versions: parseJson<Record<string, unknown>>(row.versions_json, {}),
    createdAt: String(row.created_at),
  };
}

function rowToProject(row: Record<string, unknown>): StoredProject {
  return {
    id: String(row.id),
    name: String(row.name),
    myDomain: row.my_domain === null ? null : String(row.my_domain),
    pitch: row.pitch === null ? null : String(row.pitch),
    matrixColumns: parseJson<string[]>(row.matrix_columns_json, []),
    status: String(row.status) as ProjectStatus,
    baseVersion: Number(row.base_version),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    updatedVia: String(row.updated_via),
  };
}

function rowToProjectDisposition(row: Record<string, unknown>): StoredProjectDisposition {
  return {
    projectId: String(row.project_id),
    host: String(row.host),
    status: String(row.status) as SiteDispositionStatus,
    reason: row.reason === null ? null : String(row.reason),
    updatedAt: String(row.updated_at),
  };
}

function rowToProjectLog(row: Record<string, unknown>): StoredProjectLog {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    logType: String(row.log_type) as ProjectLogType,
    playbookId: row.playbook_id === null ? null : String(row.playbook_id),
    playbookStatus:
      row.playbook_status === null ? null : (String(row.playbook_status) as PlaybookStatus),
    host: row.host === null ? null : String(row.host),
    note: String(row.note),
    source: String(row.source) as ProjectSource,
    createdAt: String(row.created_at),
  };
}

/** The open plan of a site; `createPlan` keeps it the only one. */
const OPEN_PLAN_SQL = `
SELECT * FROM plans
WHERE host = ? AND status IN ('collecting', 'active', 'awaiting_budget')
ORDER BY created_at DESC LIMIT 1`;

export class SqliteSiteResearchStore
  implements SiteResearchPort, ProjectStorePort, RemoteTaskStore
{
  readonly storage = "local" as const;
  readonly db: DatabaseSync;
  readonly dbPath: string;
  private viewerOrigin: string | null;

  constructor(options: SqliteSiteResearchOptions) {
    this.dbPath = options.dbPath;
    this.viewerOrigin = options.viewerOrigin ?? null;
    if (this.dbPath !== ":memory:") {
      const dir = resolve(dirname(this.dbPath));
      mkdirSync(dir, { recursive: true, mode: 0o700 });
      const resolvedTmp = resolve(tmpdir());
      if (dir !== dirname(dir) && dir !== resolvedTmp) {
        try {
          chmodSync(dir, 0o700);
        } catch {
          // Ignore permission adjustments on platforms/filesystems without POSIX file modes.
        }
      }
    }
    this.db = new DatabaseSync(this.dbPath);
    // Set busy_timeout BEFORE checking/enabling WAL so concurrent startup does not fail with SQLITE_BUSY.
    this.db.exec("PRAGMA busy_timeout = 5000;");
    this.db.exec("PRAGMA foreign_keys = ON;");
    if (this.dbPath !== ":memory:") {
      runWithSqliteBusyRetry(() => {
        const modeRow = this.db.prepare("PRAGMA journal_mode;").get() as
          | { journal_mode?: string }
          | undefined;
        if (String(modeRow?.journal_mode ?? "").toLowerCase() !== "wal") {
          this.db.exec("PRAGMA journal_mode = WAL;");
        }
      });
    }
    runSqliteMigrations(this.db);
    hardenSqlitePermissions(this.dbPath);
  }

  getSchemaVersion(): number {
    return getSqliteUserVersion(this.db);
  }

  setViewerOrigin(origin: string | null): void {
    this.viewerOrigin = origin ? origin.replace(/\/+$/, "") : null;
  }

  close(): void {
    this.db.close();
  }

  getOrCreateSecret(key: string): string {
    const existing = this.db
      .prepare("SELECT value FROM meta WHERE key = ?")
      .get(key) as { value?: string } | undefined;
    if (existing?.value) return existing.value;
    const secret = randomBytes(32).toString("hex");
    this.db
      .prepare("INSERT OR IGNORE INTO meta (key, value) VALUES (?, ?)")
      .run(key, secret);
    const reread = this.db
      .prepare("SELECT value FROM meta WHERE key = ?")
      .get(key) as { value: string };
    return reread.value;
  }

  teardownUrl(teardownId: string): string {
    const base = this.viewerOrigin ?? "http://127.0.0.1:3478";
    return `${base}/teardowns/${teardownId}`;
  }

  async officialReportInfo(): Promise<OfficialReportMeta> {
    return {
      exists: false,
      purchased: false,
      issue: null,
      data_as_of: null,
      published_at: null,
      price_credits: null,
      languages: [],
      chapters_count: null,
      has_scorecard: null,
    };
  }

  async getFindings(host: string): Promise<StoredFinding[]> {
    const rows = this.db
      .prepare("SELECT * FROM findings WHERE host = ? ORDER BY created_at ASC, version ASC")
      .all(host) as Record<string, unknown>[];
    return rows.map(rowToFinding);
  }

  async getEvidence(host: string): Promise<StoredEvidence[]> {
    const rows = this.db
      .prepare("SELECT * FROM evidence WHERE host = ? ORDER BY rowid ASC")
      .all(host) as Record<string, unknown>[];
    return rows.map(rowToEvidence);
  }

  async getPanels(host: string): Promise<Record<string, BlockData>> {
    const rows = this.db
      .prepare("SELECT block, data_json FROM panels WHERE host = ?")
      .all(host) as Array<{ block: string; data_json: string }>;
    const out: Record<string, BlockData> = {};
    for (const row of rows) {
      out[row.block] = parseJson<BlockData>(row.data_json, { data: null, refs: [] });
    }
    return out;
  }

  async storeEvidence(host: string, items: readonly NewEvidenceInput[]): Promise<StoredEvidence[]> {
    if (!items.length) return [];
    const now = new Date().toISOString();
    const out: StoredEvidence[] = [];
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const counterRow = this.db
        .prepare("SELECT next_no FROM evidence_counters WHERE host = ?")
        .get(host) as { next_no?: number } | undefined;
      let nextNo = counterRow?.next_no ?? 1;
      const insertStmt = this.db.prepare(
        `INSERT INTO evidence (id, no, layer, host, kind, line_json, url, source, created_at)
         VALUES (?, ?, 'private', ?, ?, ?, ?, ?, ?)`,
      );
      for (const item of items) {
        const id = randomUUID();
        const no = `e${nextNo}`;
        nextNo += 1;
        insertStmt.run(
          id,
          no,
          host,
          item.kind,
          JSON.stringify(item.line),
          item.url,
          item.source,
          now,
        );
        out.push({
          id,
          no,
          layer: "private",
          host,
          kind: item.kind,
          line: item.line,
          url: item.url,
          source: item.source,
        });
      }
      this.db
        .prepare(
          `INSERT INTO evidence_counters (host, next_no) VALUES (?, ?)
           ON CONFLICT(host) DO UPDATE SET next_no = excluded.next_no`,
        )
        .run(host, nextNo);
      this.db.exec("COMMIT");
      return out;
    } catch (error) {
      safeRollback(this.db);
      throw error;
    }
  }

  async retireFindings(
    host: string,
    findings: ReadonlyArray<{ findingId: string; version: number }>,
  ): Promise<void> {
    const retire = this.db.prepare(
      `UPDATE findings SET state = 'superseded'
       WHERE host = ? AND layer = 'private' AND state = 'valid' AND finding_id = ? AND version = ?`,
    );
    for (const f of findings) retire.run(host, f.findingId, f.version);
  }

  /**
   * A finding with the texts of its query numbered after those of every earlier query about the site.
   * Runs inside the transaction that saves it, so no other query takes the same number meanwhile.
   */
  private withPostNumbers(host: string, finding: NewFindingInput): NewFindingInput {
    const records = finding.extra?.records;
    if (!hasTextRecords(finding.question) || !Array.isArray(records) || !records.length) return finding;
    const questions = textQuestions();
    const first = this.db
      .prepare(
        `SELECT json_extract(extra_json, '$.records[0].ref') AS ref FROM findings
         WHERE host = ? AND question IN (${questions.map(() => "?").join(", ")})`,
      )
      .all(host, ...questions) as Array<Record<string, unknown>>;
    return {
      ...finding,
      extra: { ...finding.extra, records: numberPosts(records, lastPostQueryNo(first) + 1) },
    };
  }

  /**
   * The time to save the next finding of a site under: now, or just after the last one when that was in
   * the same millisecond or the clock was set back. Runs inside the transaction that saves it, so
   * whoever read the findings up to some moment finds every later one after it.
   */
  private nextFindingTime(host: string): string {
    const { last } = this.db.prepare("SELECT MAX(created_at) AS last FROM findings WHERE host = ?").get(host) as {
      last: string | null;
    };
    return new Date(Math.max(Date.now(), last === null ? 0 : Date.parse(last) + 1)).toISOString();
  }

  async writeFinding(host: string, input: NewFindingInput): Promise<StoredFinding> {
    const id = randomUUID();
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const recordedAt = this.nextFindingTime(host);
      const finding = this.withPostNumbers(host, input);
      const maxRow = this.db
        .prepare(
          // Answers to one question count their versions together, whatever id they came with, so a
          // version names one answer and an old one is never mistaken for its successor.
          `SELECT COALESCE(MAX(version), 0) AS max_v FROM findings
           WHERE host = ? AND layer = ? AND (finding_id = ? OR (question = ? AND param IS ?))`,
        )
        .get(host, finding.layer, finding.findingId, finding.question, finding.param) as { max_v: number };
      const version = Number(maxRow.max_v) + 1;

      if (finding.state === "valid") {
        this.db
          .prepare(
            // A question the agent answers holds one answer per parameter, whatever id it came with.
            `UPDATE findings SET state = 'superseded'
             WHERE host = ? AND layer = ? AND state = 'valid'
               AND (finding_id = ? OR (? = 'host' AND source = 'host' AND question = ? AND param IS ?))`,
          )
          .run(
            host,
            finding.layer,
            finding.findingId,
            finding.source,
            finding.question,
            finding.param,
          );
      }

      this.db
        .prepare(
          `INSERT INTO findings (
            id, layer, host, finding_id, version, question, param, level, status, state,
            claim_type, value_json, statement, sub_items_json, extra_json, evidence_nos_json,
            source, plan_id, assignment_id, as_of, registry_version, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          id,
          finding.layer,
          host,
          finding.findingId,
          version,
          finding.question,
          finding.param,
          finding.level,
          finding.status,
          finding.state,
          finding.claimType,
          finding.value === undefined ? null : JSON.stringify(finding.value),
          finding.statement,
          finding.subItems ? JSON.stringify(finding.subItems) : null,
          finding.extra ? JSON.stringify(finding.extra) : null,
          JSON.stringify(finding.evidenceNos),
          finding.source,
          finding.planId,
          finding.assignmentId,
          finding.asOf,
          finding.registryVersion,
          recordedAt,
        );
      this.db.exec("COMMIT");
      return {
        id,
        host,
        version,
        recordedAt,
        ...finding,
      };
    } catch (error) {
      safeRollback(this.db);
      throw error;
    }
  }

  async countQuestionRejections(planId: string, question: string): Promise<number> {
    const row = this.db
      .prepare(
        "SELECT COUNT(*) AS cnt FROM findings WHERE plan_id = ? AND question = ? AND state = 'rejected'",
      )
      .get(planId, question) as { cnt: number };
    return Number(row.cnt);
  }

  async findOpenPlan(host: string): Promise<StoredPlan | null> {
    const row = this.db.prepare(OPEN_PLAN_SQL).get(host) as Record<string, unknown> | undefined;
    return row ? rowToPlan(row) : null;
  }

  async findPlanById(planId: string): Promise<StoredPlan | null> {
    const row = this.db
      .prepare("SELECT * FROM plans WHERE id = ?")
      .get(planId) as Record<string, unknown> | undefined;
    return row ? rowToPlan(row) : null;
  }

  async findPlanByJti(jti: string): Promise<StoredPlan | null> {
    const row = this.db
      .prepare("SELECT * FROM plans WHERE token_jti = ?")
      .get(jti) as Record<string, unknown> | undefined;
    return row ? rowToPlan(row) : null;
  }

  async createPlan(plan: StoredPlan, { replaces }: { replaces: string | null }): Promise<boolean> {
    // Several agents may each run a server on this file, so looking and storing is one transaction
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const open = this.db.prepare(OPEN_PLAN_SQL).get(plan.host) as { id: string } | undefined;
      const free = (open?.id ?? null) === replaces;
      if (free && open) {
        this.db
          .prepare("UPDATE plans SET status = 'replaced', reserved_units = spent_units, closed_at = ? WHERE id = ?")
          .run(plan.createdAt, open.id);
      }
      if (free) this.insertPlan(plan);
      this.db.exec("COMMIT");
      return free;
    } catch (error) {
      safeRollback(this.db);
      throw error;
    }
  }

  private insertPlan(plan: StoredPlan): void {
    this.db
      .prepare(
        `INSERT INTO plans (
          id, host, token_jti, status, mode, focus_json, units_json, host_caps_json,
          skill_version, registry_version, prices_version, quote_units, reserved_units,
          max_units, spent_units, scope_json, task_id, confirm_response_json,
          collection_finished_at, created_at, closed_at, last_active_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        plan.id,
        plan.host,
        plan.tokenJti,
        plan.status,
        plan.mode,
        JSON.stringify(plan.focus),
        "[]",
        JSON.stringify(plan.hostCaps),
        plan.skillVersion,
        plan.registryVersion,
        plan.pricesVersion,
        plan.quoteUnits,
        plan.reservedUnits,
        plan.maxUnits,
        plan.spentUnits,
        JSON.stringify(plan.scope),
        plan.taskId,
        plan.confirmResponse ? JSON.stringify(plan.confirmResponse) : null,
        plan.collectionFinishedAt,
        plan.createdAt,
        plan.closedAt,
        plan.lastActiveAt,
      );
  }

  async touchPlan(planId: string, at: string): Promise<void> {
    this.db.prepare("UPDATE plans SET last_active_at = ? WHERE id = ? AND closed_at IS NULL").run(at, planId);
  }

  async updatePlan(planId: string, patch: Partial<StoredPlan>): Promise<StoredPlan> {
    const current = await this.findPlanById(planId);
    if (!current) throw new Error(`Plan not found: ${planId}`);
    const next: StoredPlan = { ...current, ...patch };
    this.db
      .prepare(
        `UPDATE plans SET
          status = CASE status WHEN 'replaced' THEN status ELSE ? END,
          mode = ?,
          focus_json = ?,
          units_json = ?,
          host_caps_json = ?,
          skill_version = ?,
          quote_units = ?,
          reserved_units = ?,
          max_units = ?,
          spent_units = ?,
          scope_json = COALESCE(?, scope_json),
          task_id = ?,
          confirm_response_json = ?,
          collection_finished_at = ?,
          closed_at = CASE status WHEN 'replaced' THEN closed_at ELSE ? END
         WHERE id = ?`,
      )
      .run(
        next.status,
        next.mode,
        JSON.stringify(next.focus),
        "[]",
        JSON.stringify(next.hostCaps),
        next.skillVersion,
        next.quoteUnits,
        next.reservedUnits,
        next.maxUnits,
        next.spentUnits,
        // The scope also holds the plan's notes, which another card may be adding to right now.
        patch.scope ? JSON.stringify(patch.scope) : null,
        next.taskId,
        next.confirmResponse ? JSON.stringify(next.confirmResponse) : null,
        next.collectionFinishedAt,
        next.closedAt,
        planId,
      );
    return next;
  }

  async appendPlanNotes(
    planId: string,
    build: (stored: readonly PlanNoteEntry[]) => readonly PlanNoteEntry[],
  ): Promise<PlanNoteEntry[]> {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const row = this.db.prepare("SELECT * FROM plans WHERE id = ?").get(planId) as
        | Record<string, unknown>
        | undefined;
      if (!row) throw new Error(`Plan not found: ${planId}`);
      const { scope } = rowToPlan(row);
      const notes = [...scope.notes, ...build(scope.notes)];
      this.db
        .prepare("UPDATE plans SET scope_json = ? WHERE id = ?")
        .run(JSON.stringify({ ...scope, notes }), planId);
      this.db.exec("COMMIT");
      return notes;
    } catch (error) {
      safeRollback(this.db);
      throw error;
    }
  }

  async upsertPlanSources(planId: string, sources: readonly StoredPlanSource[]): Promise<void> {
    if (!sources.length) return;
    const stmt = this.db.prepare(
      `INSERT INTO plan_sources (plan_id, question, price_units, status, as_of, error)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(plan_id, question) DO UPDATE SET
         price_units = excluded.price_units,
         status = excluded.status,
         as_of = excluded.as_of,
         error = excluded.error`,
    );
    for (const s of sources) {
      stmt.run(planId, s.question, s.priceUnits, s.status, s.asOf, s.error);
    }
  }

  async getPlanSources(planId: string): Promise<StoredPlanSource[]> {
    const rows = this.db
      .prepare("SELECT * FROM plan_sources WHERE plan_id = ?")
      .all(planId) as Record<string, unknown>[];
    return rows.map((row) => ({
      planId: String(row.plan_id),
      question: String(row.question),
      priceUnits: Number(row.price_units),
      status: String(row.status) as StoredPlanSource["status"],
      asOf: row.as_of === null ? null : String(row.as_of),
      error: row.error === null ? null : String(row.error),
    }));
  }

  async updatePlanSource(
    planId: string,
    question: string,
    patch: Partial<StoredPlanSource>,
  ): Promise<void> {
    const current = this.db
      .prepare("SELECT * FROM plan_sources WHERE plan_id = ? AND question = ?")
      .get(planId, question) as Record<string, unknown> | undefined;
    if (!current) return;
    this.db
      .prepare(
        `UPDATE plan_sources SET
          price_units = ?, status = ?, as_of = ?, error = ?
         WHERE plan_id = ? AND question = ?`,
      )
      .run(
        patch.priceUnits ?? Number(current.price_units),
        patch.status ?? String(current.status),
        patch.asOf !== undefined ? patch.asOf : (current.as_of === null ? null : String(current.as_of)),
        patch.error !== undefined ? patch.error : (current.error === null ? null : String(current.error)),
        planId,
        question,
      );
  }

  async savePanel(host: string, block: string, panel: BlockData): Promise<void> {
    this.db
      .prepare(
        `INSERT INTO panels (host, block, data_json, updated_at) VALUES (?, ?, ?, ?)
         ON CONFLICT(host, block) DO UPDATE SET
           data_json = excluded.data_json,
           updated_at = excluded.updated_at`,
      )
      .run(host, block, JSON.stringify(panel), new Date().toISOString());
  }

  async findTeardownByIdempotency(
    planId: string,
    key: string,
  ): Promise<StoredTeardown | null> {
    const row = this.db
      .prepare("SELECT * FROM teardowns WHERE plan_id = ? AND idempotency_key = ?")
      .get(planId, key) as Record<string, unknown> | undefined;
    return row ? rowToTeardown(row) : null;
  }

  async findTeardownByPlan(planId: string): Promise<StoredTeardown | null> {
    const row = this.db
      .prepare("SELECT * FROM teardowns WHERE plan_id = ? ORDER BY created_at DESC LIMIT 1")
      .get(planId) as Record<string, unknown> | undefined;
    return row ? rowToTeardown(row) : null;
  }

  async saveTeardown(teardown: StoredTeardown): Promise<StoredTeardown> {
    this.db
      .prepare(
        `INSERT INTO teardowns (
          id, host, plan_id, idempotency_key, draft_sha256, language, mode,
          focus_json, units_json, one_pager_json, key_facts_json, chapters_json,
          figures_json, timeline_json, data_blocks_json, scorecard_json, coverage_json,
          evidence_nos_json, versions_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        teardown.id,
        teardown.host,
        teardown.planId,
        teardown.idempotencyKey,
        teardown.draftSha256,
        teardown.language,
        teardown.mode,
        JSON.stringify(teardown.focus),
        "[]",
        JSON.stringify(teardown.onePager),
        JSON.stringify(teardown.keyFacts),
        JSON.stringify(teardown.chapters),
        JSON.stringify(teardown.figures),
        JSON.stringify(teardown.timeline ?? []),
        JSON.stringify(teardown.dataBlocks),
        teardown.scorecard ? JSON.stringify(teardown.scorecard) : null,
        JSON.stringify(teardown.coverage),
        JSON.stringify(teardown.evidenceNos),
        JSON.stringify(teardown.versions),
        teardown.createdAt,
      );
    return teardown;
  }

  async getTask(taskId: string): Promise<StoredTask | null> {
    const row = this.db
      .prepare("SELECT * FROM tasks WHERE id = ?")
      .get(taskId) as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      id: String(row.id),
      tool: String(row.tool),
      status: String(row.status) as StoredTask["status"],
      ...(row.result_json
        ? { result: parseJson<Record<string, unknown>>(row.result_json, {}) }
        : {}),
      ...(row.error_json
        ? { error: parseJson<StoredTask["error"]>(row.error_json, undefined) }
        : {}),
      ...(row.progress_json
        ? { progress: parseJson<StoredTask["progress"]>(row.progress_json, undefined) }
        : {}),
      createdAt: String(row.created_at),
    };
  }

  async saveTask(task: StoredTask): Promise<void> {
    if (task.tool === "save_teardown_report") {
      // A checked draft can no longer be saved after this long, so it only takes up room
      const cutoff = new Date(Date.parse(task.createdAt) - CHECKED_DRAFT_TTL_MS).toISOString();
      this.db.prepare("DELETE FROM tasks WHERE tool = ? AND created_at <= ?").run(task.tool, cutoff);
    }
    this.db
      .prepare(
        `INSERT INTO tasks (id, tool, status, result_json, error_json, progress_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           status = excluded.status,
           result_json = excluded.result_json,
           error_json = excluded.error_json,
           progress_json = excluded.progress_json`,
      )
      .run(
        task.id,
        task.tool,
        task.status,
        task.result ? JSON.stringify(task.result) : null,
        task.error ? JSON.stringify(task.error) : null,
        task.progress ? JSON.stringify(task.progress) : null,
        task.createdAt,
      );
  }

  async countJudgmentRuns(
    planId: string,
    judgment: JudgmentUnit,
  ): Promise<{ succeeded: number; failed: number }> {
    const rows = this.db
      .prepare(
        "SELECT status, COUNT(*) AS cnt FROM judgment_runs WHERE plan_id = ? AND judgment = ? GROUP BY status",
      )
      .all(planId, judgment) as Array<{ status: string; cnt: number }>;
    let succeeded = 0;
    let failed = 0;
    for (const r of rows) {
      if (r.status === "failed") failed += Number(r.cnt);
      else succeeded += Number(r.cnt);
    }
    return { succeeded, failed };
  }

  async findJudgmentCache(
    planId: string,
    judgment: JudgmentUnit,
    level: LevelName,
    inputsSha: string,
  ): Promise<StoredFinding[] | null> {
    const run = this.db
      .prepare(
        `SELECT finding_ids_json FROM judgment_runs
         WHERE plan_id = ? AND judgment = ? AND level = ? AND inputs_sha = ? AND status != 'failed'
         ORDER BY created_at DESC LIMIT 1`,
      )
      .get(planId, judgment, level, inputsSha) as { finding_ids_json?: string } | undefined;
    if (!run?.finding_ids_json) return null;
    const ids = parseJson<string[]>(run.finding_ids_json, []);
    if (!ids.length) return [];
    const plan = await this.findPlanById(planId);
    if (!plan) return null;
    const all = await this.getFindings(plan.host);
    const idSet = new Set(ids);
    return all.filter((f) => f.state === "valid" && idSet.has(f.findingId));
  }

  async recordJudgmentRun(run: {
    planId: string;
    judgment: JudgmentUnit;
    level: LevelName;
    inputsSha: string;
    status: "ok" | "not_applicable" | "failed";
    findingIds: string[];
  }): Promise<void> {
    this.db
      .prepare(
        `INSERT INTO judgment_runs (id, plan_id, judgment, level, inputs_sha, status, finding_ids_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        randomUUID(),
        run.planId,
        run.judgment,
        run.level,
        run.inputsSha,
        run.status,
        JSON.stringify(run.findingIds),
        new Date().toISOString(),
      );
  }

  // ---- Viewer and CLI read helpers ----

  listSites(): SiteSummaryRow[] {
    const hosts = this.db
      .prepare(
        `SELECT host FROM (
           SELECT host FROM findings
           UNION SELECT host FROM teardowns
           UNION SELECT host FROM plans
         ) ORDER BY host ASC`,
      )
      .all() as Array<{ host: string }>;

    return hosts
      .map(({ host }) => {
        const fCount = (
          this.db
            .prepare("SELECT COUNT(*) AS cnt FROM findings WHERE host = ? AND state = 'valid'")
            .get(host) as { cnt: number }
        ).cnt;
        const eCount = (
          this.db
            .prepare("SELECT COUNT(*) AS cnt FROM evidence WHERE host = ?")
            .get(host) as { cnt: number }
        ).cnt;
        const tCount = (
          this.db
            .prepare("SELECT COUNT(*) AS cnt FROM teardowns WHERE host = ?")
            .get(host) as { cnt: number }
        ).cnt;
        const latestTeardown = this.db
          .prepare("SELECT id, created_at FROM teardowns WHERE host = ? ORDER BY created_at DESC LIMIT 1")
          .get(host) as { id?: string; created_at?: string } | undefined;
        const latestFinding = this.db
          .prepare("SELECT MAX(created_at) AS ts FROM findings WHERE host = ?")
          .get(host) as { ts?: string | null } | undefined;
        const latestActivityAt =
          latestTeardown?.created_at && latestFinding?.ts
            ? latestTeardown.created_at > latestFinding.ts
              ? latestTeardown.created_at
              : latestFinding.ts
            : (latestTeardown?.created_at ?? latestFinding?.ts ?? null);
        return {
          host,
          findingsCount: Number(fCount),
          evidenceCount: Number(eCount),
          teardownsCount: Number(tCount),
          latestActivityAt,
          latestTeardownId: latestTeardown?.id ?? null,
        };
      })
      .sort((a, b) => (b.latestActivityAt ?? "").localeCompare(a.latestActivityAt ?? ""));
  }

  listTeardowns(host?: string): TeardownSummaryRow[] {
    const rows = host
      ? (this.db
          .prepare(
            "SELECT id, host, plan_id, mode, language, one_pager_json, chapters_json, figures_json, created_at FROM teardowns WHERE host = ? ORDER BY created_at DESC",
          )
          .all(host) as Record<string, unknown>[])
      : (this.db
          .prepare(
            "SELECT id, host, plan_id, mode, language, one_pager_json, chapters_json, figures_json, created_at FROM teardowns ORDER BY created_at DESC",
          )
          .all() as Record<string, unknown>[]);
    return rows.map((r) => {
      const onePager = parseJson<{ headline?: string }>(r.one_pager_json, {});
      const chapters = parseJson<unknown[]>(r.chapters_json, []);
      const figures = parseJson<unknown[]>(r.figures_json, []);
      return {
        id: String(r.id),
        host: String(r.host),
        planId: String(r.plan_id),
        mode: r.mode === null ? null : String(r.mode),
        language: String(r.language),
        headline: typeof onePager.headline === "string" ? onePager.headline : "",
        chapterCount: chapters.length,
        figureCount: figures.length,
        createdAt: String(r.created_at),
      };
    });
  }

  listPlans(host: string): StoredPlan[] {
    const rows = this.db
      .prepare("SELECT * FROM plans WHERE host = ? ORDER BY created_at DESC")
      .all(host) as Record<string, unknown>[];
    return rows.map(rowToPlan);
  }

  getTeardownById(id: string): StoredTeardown | null {
    const row = this.db
      .prepare("SELECT * FROM teardowns WHERE id = ?")
      .get(id) as Record<string, unknown> | undefined;
    return row ? rowToTeardown(row) : null;
  }

  getLatestTeardownForHost(host: string): StoredTeardown | null {
    const row = this.db
      .prepare("SELECT * FROM teardowns WHERE host = ? ORDER BY created_at DESC LIMIT 1")
      .get(host) as Record<string, unknown> | undefined;
    return row ? rowToTeardown(row) : null;
  }

  resolveTeardown(idOrHost: string): StoredTeardown | null {
    const byId = this.getTeardownById(idOrHost);
    if (byId) return byId;
    const cleanHost = idOrHost
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, "")
      .replace(/\/.*$/, "")
      .replace(/^www\./, "");
    return this.getLatestTeardownForHost(cleanHost);
  }

  // ---- Local project memory (100% SQLite, zero upload) ----

  async listProjects(options?: { includeArchived?: boolean }): Promise<StoredProject[]> {
    const includeArchived = options?.includeArchived === true;
    const rows = includeArchived
      ? (this.db
          .prepare("SELECT * FROM projects ORDER BY updated_at DESC, rowid DESC")
          .all() as Record<string, unknown>[])
      : (this.db
          .prepare(
            "SELECT * FROM projects WHERE status != 'archived' ORDER BY updated_at DESC, rowid DESC",
          )
          .all() as Record<string, unknown>[]);
    return rows.map(rowToProject);
  }

  async getProjectById(projectId: string): Promise<StoredProject | null> {
    const row = this.db
      .prepare("SELECT * FROM projects WHERE id = ?")
      .get(projectId) as Record<string, unknown> | undefined;
    return row ? rowToProject(row) : null;
  }

  async getProjectDispositions(projectId: string): Promise<StoredProjectDisposition[]> {
    const rows = this.db
      .prepare(
        "SELECT * FROM project_dispositions WHERE project_id = ? ORDER BY updated_at DESC, host ASC",
      )
      .all(projectId) as Record<string, unknown>[];
    return rows.map(rowToProjectDisposition);
  }

  async getProjectLogs(projectId: string, limit: number): Promise<StoredProjectLog[]> {
    const capped = Math.max(1, Math.min(200, Math.floor(limit)));
    const rows = this.db
      .prepare(
        "SELECT * FROM project_logs WHERE project_id = ? ORDER BY created_at DESC, rowid DESC LIMIT ?",
      )
      .all(projectId, capped) as Record<string, unknown>[];
    return rows.map(rowToProjectLog);
  }

  setProjectStatus(projectId: string, status: ProjectStatus): boolean {
    const res = this.db
      .prepare("UPDATE projects SET status = ? WHERE id = ?")
      .run(status, projectId);
    return Number(res.changes) > 0;
  }

  private upsertDispositionsSync(
    projectId: string,
    dispositions: readonly UpsertDispositionInput[],
    updatedAt: string,
  ): number {
    if (!dispositions.length) return 0;
    const stmt = this.db.prepare(
      `INSERT INTO project_dispositions (project_id, host, status, reason, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(project_id, host) DO UPDATE SET
         status = excluded.status,
         reason = excluded.reason,
         updated_at = excluded.updated_at`,
    );
    for (const d of dispositions) {
      stmt.run(projectId, d.host, d.status, d.reason, updatedAt);
    }
    return dispositions.length;
  }

  private appendLogsSync(
    projectId: string,
    logs: readonly AppendProjectLogInput[],
    createdAt: string,
    retentionLimit: number,
  ): number {
    if (!logs.length) return 0;
    const stmt = this.db.prepare(
      `INSERT INTO project_logs (
        id, project_id, log_type, playbook_id, playbook_status, host, note, source, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const entry of logs) {
      stmt.run(
        `log_${randomUUID().replace(/-/g, "").slice(0, 20)}`,
        projectId,
        entry.logType,
        entry.playbookId,
        entry.playbookStatus,
        entry.host,
        entry.note,
        entry.source,
        createdAt,
      );
    }
    const keep = Math.max(1, Math.floor(retentionLimit));
    this.db
      .prepare(
        `DELETE FROM project_logs
         WHERE project_id = ?
           AND id NOT IN (
             SELECT id FROM project_logs
             WHERE project_id = ?
             ORDER BY created_at DESC, rowid DESC
             LIMIT ?
           )`,
      )
      .run(projectId, projectId, keep);
    return logs.length;
  }

  async createProject(
    input: CreateProjectInput,
    options?: {
      dispositions?: readonly UpsertDispositionInput[];
      appendLogs?: readonly AppendProjectLogInput[];
      logsRetentionLimit?: number;
    },
  ): Promise<{
    project: StoredProject;
    dispositionsSaved: number;
    logsAppended: number;
  }> {
    const id = `proj_${randomUUID().replace(/-/g, "").slice(0, 20)}`;
    const retention = options?.logsRetentionLimit ?? DEFAULT_PROJECT_LOGS_RETENTION;
    this.db.exec("BEGIN IMMEDIATE");
    try {
      this.db
        .prepare(
          `INSERT INTO projects (
            id, name, my_domain, pitch, stage, markets_json, languages_json, budget_tier,
            channels_json, exclusions_json, matrix_columns_json, status, base_version,
            created_at, updated_at, updated_via
          ) VALUES (?, ?, ?, ?, NULL, '[]', '[]', NULL, '[]', '{}', ?, 'active', 1, ?, ?, ?)`,
        )
        .run(
          id,
          input.name,
          input.myDomain,
          input.pitch,
          JSON.stringify(input.matrixColumns),
          input.updatedAt,
          input.updatedAt,
          input.updatedVia,
        );
      const dispositionsSaved = this.upsertDispositionsSync(
        id,
        options?.dispositions ?? [],
        input.updatedAt,
      );
      const logsAppended = this.appendLogsSync(
        id,
        options?.appendLogs ?? [],
        input.updatedAt,
        retention,
      );
      const createdRow = this.db
        .prepare("SELECT * FROM projects WHERE id = ?")
        .get(id) as Record<string, unknown> | undefined;
      if (!createdRow) throw new Error(`Created project missing: ${id}`);
      const created = rowToProject(createdRow);
      this.db.exec("COMMIT");
      return { project: created, dispositionsSaved, logsAppended };
    } catch (error) {
      safeRollback(this.db);
      throw error;
    }
  }

  async mutateProject(mutation: SaveProjectMutation): Promise<SaveProjectResult> {
    const retention = mutation.logsRetentionLimit ?? DEFAULT_PROJECT_LOGS_RETENTION;
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const row = this.db
        .prepare("SELECT * FROM projects WHERE id = ?")
        .get(mutation.projectId) as Record<string, unknown> | undefined;
      if (!row) {
        this.db.exec("ROLLBACK");
        return { ok: false, code: "PROJECT_NOT_FOUND" };
      }
      const current = rowToProject(row);
      if (current.status === "frozen") {
        this.db.exec("ROLLBACK");
        return { ok: false, code: "PROJECT_FROZEN" };
      }
      const restoring = mutation.profilePatch?.status === "active";
      if (current.status === "archived" && !restoring) {
        this.db.exec("ROLLBACK");
        return { ok: false, code: "PROJECT_ARCHIVED" };
      }

      const hasProfile = Boolean(
        mutation.profilePatch && Object.keys(mutation.profilePatch).length > 0,
      );
      if (hasProfile) {
        if (mutation.expectedBaseVersion !== current.baseVersion) {
          this.db.exec("ROLLBACK");
          return {
            ok: false,
            code: "PROJECT_VERSION_CONFLICT",
            currentVersion: current.baseVersion,
            updatedAt: current.updatedAt,
            updatedVia: current.updatedVia,
          };
        }
        const patch = mutation.profilePatch!;
        const nextVersion = current.baseVersion + 1;
        this.db
          .prepare(
            `UPDATE projects SET
              name = ?,
              my_domain = ?,
              pitch = ?,
              matrix_columns_json = ?,
              status = ?,
              base_version = ?,
              updated_at = ?,
              updated_via = ?
             WHERE id = ?`,
          )
          .run(
            patch.name ?? current.name,
            patch.myDomain !== undefined ? patch.myDomain : current.myDomain,
            patch.pitch !== undefined ? patch.pitch : current.pitch,
            JSON.stringify(patch.matrixColumns ?? current.matrixColumns),
            patch.status ?? current.status,
            nextVersion,
            mutation.updatedAt,
            mutation.updatedVia,
            current.id,
          );
      } else {
        // Append-only logs and dispositions update freshness metadata without bumping base_version.
        this.db
          .prepare("UPDATE projects SET updated_at = ?, updated_via = ? WHERE id = ?")
          .run(mutation.updatedAt, mutation.updatedVia, current.id);
      }

      const dispositionsSaved = this.upsertDispositionsSync(
        current.id,
        mutation.dispositions ?? [],
        mutation.updatedAt,
      );
      const logsAppended = this.appendLogsSync(
        current.id,
        mutation.appendLogs ?? [],
        mutation.updatedAt,
        retention,
      );

      const updatedRow = this.db
        .prepare("SELECT * FROM projects WHERE id = ?")
        .get(current.id) as Record<string, unknown> | undefined;
      if (!updatedRow) throw new Error(`Updated project missing: ${current.id}`);
      const updated = rowToProject(updatedRow);
      this.db.exec("COMMIT");
      return {
        ok: true,
        project: updated,
        dispositionsSaved,
        logsAppended,
      };
    } catch (error) {
      safeRollback(this.db);
      throw error;
    }
  }

  // ---- Persisted remote async tasks (24-hour cross-restart resume) ----

  saveRemoteTask(task: StoredRemoteTask): void {
    const questionsJson = canonicalQuestionsJson(task.questions);
    const paramsJson = canonicalParamsJson(task.params);
    this.db
      .prepare(
        `INSERT INTO remote_tasks (
          task_id, tool_name, host, questions_json, params_json, status, retry_after_seconds,
          result_json, created_at, updated_at, max_credits
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(task_id) DO UPDATE SET
          params_json = excluded.params_json,
          status = excluded.status,
          retry_after_seconds = excluded.retry_after_seconds,
          result_json = excluded.result_json,
          updated_at = excluded.updated_at`,
      )
      .run(
        task.taskId,
        task.toolName,
        task.host.toLowerCase(),
        questionsJson,
        paramsJson,
        task.status,
        task.retryAfterSeconds,
        task.result ? JSON.stringify(task.result) : null,
        task.createdAt,
        task.updatedAt,
        typeof task.maxCredits === "number" && Number.isFinite(task.maxCredits)
          ? task.maxCredits
          : null,
      );
  }

  getRemoteTask(taskId: string): StoredRemoteTask | null {
    const row = this.db
      .prepare("SELECT * FROM remote_tasks WHERE task_id = ?")
      .get(taskId) as Record<string, unknown> | undefined;
    return row ? rowToRemoteTask(row) : null;
  }

  findResumableRemoteTask(
    toolName: string,
    host: string,
    questions: readonly string[],
    params: Readonly<Record<string, string>> | null = null,
    nowIso = new Date().toISOString(),
    maxAgeHours = 24,
    maxCredits: number | null = null,
  ): StoredRemoteTask | null {
    const questionsJson = canonicalQuestionsJson(questions);
    const paramsJson = canonicalParamsJson(params);
    const normalizedHost = host.toLowerCase();
    const cap = typeof maxCredits === "number" && Number.isFinite(maxCredits) ? maxCredits : null;
    const row = this.db
      .prepare(
        `SELECT * FROM remote_tasks
         WHERE tool_name = ? AND host = ? AND questions_json = ? AND params_json = ?
           AND max_credits IS ? AND status = 'pending'
         ORDER BY created_at DESC LIMIT 1`,
      )
      .get(toolName, normalizedHost, questionsJson, paramsJson, cap) as
      | Record<string, unknown>
      | undefined;
    if (!row) return null;
    const task = rowToRemoteTask(row);
    const createdMs = Date.parse(task.createdAt);
    const nowMs = Date.parse(nowIso);
    const maxAgeMs = Math.max(1, maxAgeHours) * 60 * 60 * 1000;
    if (!Number.isFinite(createdMs) || !Number.isFinite(nowMs) || nowMs - createdMs > maxAgeMs) {
      this.updateRemoteTask(task.taskId, {
        status: "expired",
        updatedAt: nowIso,
      });
      return null;
    }
    return task;
  }

  updateRemoteTask(
    taskId: string,
    patch: {
      status: RemoteTaskStatus;
      retryAfterSeconds?: number | null;
      result?: Record<string, unknown> | null;
      updatedAt?: string;
    },
  ): void {
    const hasRetry = patch.retryAfterSeconds !== undefined ? 1 : 0;
    const hasResult = patch.result !== undefined ? 1 : 0;
    this.db
      .prepare(
        `UPDATE remote_tasks SET
          status = ?,
          retry_after_seconds = CASE WHEN ? = 1 THEN ? ELSE retry_after_seconds END,
          result_json = CASE WHEN ? = 1 THEN ? ELSE result_json END,
          updated_at = ?
         WHERE task_id = ?`,
      )
      .run(
        patch.status,
        hasRetry,
        hasRetry ? patch.retryAfterSeconds! : null,
        hasResult,
        hasResult && patch.result ? JSON.stringify(patch.result) : null,
        patch.updatedAt ?? new Date().toISOString(),
        taskId,
      );
  }

  expireStaleRemoteTasks(nowIso = new Date().toISOString(), maxAgeHours = 24): number {
    const nowMs = Date.parse(nowIso);
    if (!Number.isFinite(nowMs)) return 0;
    const cutoffIso = new Date(nowMs - Math.max(1, maxAgeHours) * 60 * 60 * 1000).toISOString();
    const res = this.db
      .prepare(
        `UPDATE remote_tasks
         SET status = 'expired', updated_at = ?
         WHERE status = 'pending' AND created_at < ?`,
      )
      .run(nowIso, cutoffIso);
    return Number(res.changes ?? 0);
  }

  // ---- Generic JSON metadata helpers ----

  getMetaJson<T>(key: string, fallback: T): T {
    const row = this.db
      .prepare("SELECT value FROM meta WHERE key = ?")
      .get(key) as { value?: string } | undefined;
    if (!row?.value) return fallback;
    return parseJson<T>(row.value, fallback);
  }

  setMetaJson(key: string, value: unknown): void {
    this.db
      .prepare(
        `INSERT INTO meta (key, value) VALUES (?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      )
      .run(key, JSON.stringify(value));
  }

  listAllProjectDispositions(): Array<StoredProjectDisposition & { projectName: string }> {
    const rows = this.db
      .prepare(
        `SELECT d.project_id, d.host, d.status, d.reason, d.updated_at, p.name AS project_name
         FROM project_dispositions d
         JOIN projects p ON p.id = d.project_id
         WHERE p.status != 'archived'
         ORDER BY d.updated_at DESC, d.host ASC`,
      )
      .all() as Record<string, unknown>[];
    return rows.map((row) => ({
      ...rowToProjectDisposition(row),
      projectName: String(row.project_name),
    }));
  }

  // ---- Site aliases (v2) ----

  upsertSiteAlias(
    aliasHost: string,
    canonicalHost: string,
    reason: string | null = null,
    nowIso = new Date().toISOString(),
  ): StoredSiteAlias {
    const alias = normalizeHost(aliasHost) ?? aliasHost.trim().toLowerCase();
    const canonical = normalizeHost(canonicalHost) ?? canonicalHost.trim().toLowerCase();
    this.db
      .prepare(
        `INSERT INTO site_aliases (alias_host, canonical_host, reason, created_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(alias_host) DO UPDATE SET
           canonical_host = excluded.canonical_host,
           reason = excluded.reason`,
      )
      .run(alias, canonical, reason, nowIso);
    return {
      aliasHost: alias,
      canonicalHost: canonical,
      reason,
      createdAt: nowIso,
    };
  }

  resolveCanonicalHost(host: string): string {
    let current = normalizeHost(host) ?? host.trim().toLowerCase();
    const visited = new Set<string>();
    for (let depth = 0; depth < 4; depth += 1) {
      if (visited.has(current)) break;
      visited.add(current);
      const row = this.db
        .prepare("SELECT canonical_host FROM site_aliases WHERE alias_host = ?")
        .get(current) as { canonical_host?: string } | undefined;
      if (!row?.canonical_host) break;
      current = String(row.canonical_host).toLowerCase();
    }
    return current;
  }

  listSiteAliases(canonicalHost?: string): StoredSiteAlias[] {
    const rows = canonicalHost
      ? (this.db
          .prepare("SELECT * FROM site_aliases WHERE canonical_host = ? ORDER BY alias_host ASC")
          .all(canonicalHost.trim().toLowerCase()) as Record<string, unknown>[])
      : (this.db
          .prepare("SELECT * FROM site_aliases ORDER BY alias_host ASC")
          .all() as Record<string, unknown>[]);
    return rows.map((row) => ({
      aliasHost: String(row.alias_host),
      canonicalHost: String(row.canonical_host),
      reason: row.reason === null ? null : String(row.reason),
      createdAt: String(row.created_at),
    }));
  }

  // ---- Site observations (v2) ----

  recordSiteObservation(input: NewSiteObservationInput): StoredSiteObservation {
    const nowIso = input.createdAt ?? new Date().toISOString();
    const observedAt = input.observedAt ?? nowIso.slice(0, 10);
    const id = `obs_${Date.parse(nowIso).toString(36).padStart(10, "0")}_${randomUUID().replace(/-/g, "").slice(0, 10)}`;
    const host = this.resolveCanonicalHost(input.host);
    const source = input.source ?? "local";
    this.db
      .prepare(
        `INSERT INTO site_observations (
          id, host, data_month, question, value_json, statement, source, observed_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        host,
        input.dataMonth,
        input.question,
        input.value === undefined ? null : JSON.stringify(input.value),
        input.statement ?? null,
        source,
        observedAt,
        nowIso,
      );
    return {
      id,
      host,
      dataMonth: input.dataMonth,
      question: input.question,
      value: input.value ?? null,
      statement: input.statement ?? null,
      source,
      observedAt,
      createdAt: nowIso,
    };
  }

  listSiteObservations(
    host: string,
    options: { question?: string; limit?: number } = {},
  ): StoredSiteObservation[] {
    const canonical = this.resolveCanonicalHost(host);
    const limit = Math.max(1, Math.min(500, Math.floor(options.limit ?? 100)));
    const rows = options.question
      ? (this.db
          .prepare(
            `SELECT * FROM site_observations
             WHERE host = ? AND question = ?
             ORDER BY created_at DESC, rowid DESC LIMIT ?`,
          )
          .all(canonical, options.question, limit) as Record<string, unknown>[])
      : (this.db
          .prepare(
            `SELECT * FROM site_observations
             WHERE host = ?
             ORDER BY created_at DESC, rowid DESC LIMIT ?`,
          )
          .all(canonical, limit) as Record<string, unknown>[]);
    return rows.map((row) => ({
      id: String(row.id),
      host: String(row.host),
      dataMonth: String(row.data_month),
      question: String(row.question),
      value: row.value_json === null ? null : parseJson<unknown>(row.value_json, null),
      statement: row.statement === null ? null : String(row.statement),
      source: String(row.source),
      observedAt: String(row.observed_at),
      createdAt: String(row.created_at),
    }));
  }

  // ---- Local site diffs (v2; populated only when local research/teardown comparisons are re-run) ----

  recordSiteDiff(input: NewSiteDiffInput): StoredSiteDiff {
    const nowIso = input.createdAt ?? new Date().toISOString();
    const ts = Number.isFinite(Date.parse(nowIso)) ? Date.parse(nowIso) : Date.now();
    const id =
      input.id ??
      `ldiff_${ts.toString(36).padStart(10, "0")}_${randomUUID().replace(/-/g, "").slice(0, 12)}`;
    const host = this.resolveCanonicalHost(input.host);
    const evidenceNos = input.evidenceNos ? [...input.evidenceNos] : [];
    this.db
      .prepare(
        `INSERT INTO site_diffs (
          id, host, diff_type, question, data_month, summary, variant_kind,
          before_json, after_json, structured_diff_json, evidence_nos_json,
          detail_json, archived_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)`,
      )
      .run(
        id,
        host,
        input.diffType,
        input.question ?? null,
        input.dataMonth,
        input.summary,
        input.variantKind ?? null,
        input.before === undefined ? null : JSON.stringify(input.before),
        input.after === undefined ? null : JSON.stringify(input.after),
        input.structuredDiff ? JSON.stringify(input.structuredDiff) : null,
        JSON.stringify(evidenceNos),
        input.detail ? JSON.stringify(input.detail) : null,
        nowIso,
      );
    return {
      id,
      host,
      diffType: input.diffType,
      question: input.question ?? null,
      dataMonth: input.dataMonth,
      summary: input.summary,
      variantKind: input.variantKind ?? null,
      before: input.before ?? null,
      after: input.after ?? null,
      structuredDiff: input.structuredDiff ?? null,
      evidenceNos,
      detail: input.detail ?? null,
      archivedAt: null,
      createdAt: nowIso,
    };
  }

  listSiteDiffs(
    options: { host?: string; includeArchived?: boolean; limit?: number } = {},
  ): StoredSiteDiff[] {
    const includeArchived = options.includeArchived === true;
    const limit = Math.max(1, Math.min(500, Math.floor(options.limit ?? 100)));
    const canonicalHost = options.host ? this.resolveCanonicalHost(options.host) : null;
    const whereParts: string[] = [];
    const params: Array<string | number> = [];
    if (canonicalHost) {
      whereParts.push("host = ?");
      params.push(canonicalHost);
    }
    if (!includeArchived) {
      whereParts.push("archived_at IS NULL");
    }
    const whereSql = whereParts.length ? `WHERE ${whereParts.join(" AND ")}` : "";
    const rows = this.db
      .prepare(`SELECT * FROM site_diffs ${whereSql} ORDER BY created_at DESC, id DESC LIMIT ?`)
      .all(...params, limit) as Record<string, unknown>[];
    return rows.map((row) => ({
      id: String(row.id),
      host: String(row.host),
      diffType: String(row.diff_type),
      question: row.question === null ? null : String(row.question),
      dataMonth: String(row.data_month),
      summary: String(row.summary),
      variantKind:
        row.variant_kind === "suspected_ab_test" ||
        row.variant_kind === "regional_or_variant_pricing"
          ? row.variant_kind
          : null,
      before: row.before_json === null ? null : parseJson<unknown>(row.before_json, null),
      after: row.after_json === null ? null : parseJson<unknown>(row.after_json, null),
      structuredDiff:
        row.structured_diff_json === null
          ? null
          : parseJson<StoredStructuredPricingDiff | null>(row.structured_diff_json, null),
      evidenceNos: parseJson<string[]>(row.evidence_nos_json, []),
      detail:
        row.detail_json === null
          ? null
          : parseJson<Record<string, unknown> | null>(row.detail_json, null),
      archivedAt: row.archived_at === null ? null : String(row.archived_at),
      createdAt: String(row.created_at),
    }));
  }

  archiveSiteDiff(
    diffId: string,
    archived = true,
    nowIso = new Date().toISOString(),
  ): boolean {
    const res = this.db
      .prepare("UPDATE site_diffs SET archived_at = ? WHERE id = ?")
      .run(archived ? nowIso : null, diffId);
    return Number(res.changes ?? 0) > 0;
  }

  /**
   * Compares current local findings against prior recorded observations (or an explicit previous
   * snapshot) and writes clean site_diffs rows offline when meaningful values change.
   * Called explicitly on local research/teardown comparison re-runs (never by a background daemon).
   */
  recordLocalComparisonDiffs(
    host: string,
    options: {
      previousFindings?: readonly StoredFinding[];
      nextFindings?: readonly StoredFinding[];
      dataMonth?: string;
      now?: Date;
    } = {},
  ): StoredSiteDiff[] {
    const canonical = this.resolveCanonicalHost(host);
    const now = options.now ?? new Date();
    const nowIso = now.toISOString();
    const dataMonth =
      options.dataMonth && /^\d{4}-(0[1-9]|1[0-2])$/.test(options.dataMonth)
        ? options.dataMonth
        : nowIso.slice(0, 7);

    const allRows = options.nextFindings
      ? [...options.nextFindings]
      : (this.db
          .prepare("SELECT * FROM findings WHERE host = ? ORDER BY created_at ASC, version ASC")
          .all(canonical) as Record<string, unknown>[]
        ).map(rowToFinding);

    const latestValid = new Map<string, StoredFinding>();
    for (const f of allRows) {
      if (f.state !== "valid") continue;
      latestValid.set(f.question, f);
    }

    const explicitPrev = new Map<string, { value: unknown; statement: string }>();
    if (options.previousFindings) {
      for (const f of options.previousFindings) {
        explicitPrev.set(f.question, { value: f.value ?? null, statement: f.statement });
      }
    }

    const created: StoredSiteDiff[] = [];

    this.db.exec("BEGIN IMMEDIATE");
    try {
      for (const [question, next] of latestValid.entries()) {
        let prevValue: unknown = undefined;
        let prevStatement: string | null = null;
        let hasBaseline = false;

        if (options.previousFindings) {
          const prev = explicitPrev.get(question);
          if (prev) {
            hasBaseline = true;
            prevValue = prev.value;
            prevStatement = prev.statement;
          }
        } else {
          const lastObs = this.db
            .prepare(
              `SELECT value_json, statement FROM site_observations
               WHERE host = ? AND question = ?
               ORDER BY created_at DESC, rowid DESC LIMIT 1`,
            )
            .get(canonical, question) as { value_json?: string | null; statement?: string | null } | undefined;
          if (lastObs) {
            hasBaseline = true;
            prevValue =
              lastObs.value_json === null || lastObs.value_json === undefined
                ? null
                : parseJson<unknown>(lastObs.value_json, null);
            prevStatement = lastObs.statement ?? null;
          } else {
            const prevSuperseded = this.db
              .prepare(
                `SELECT value_json, statement FROM findings
                 WHERE host = ? AND question = ? AND state = 'superseded'
                 ORDER BY version DESC, created_at DESC LIMIT 1`,
              )
              .get(canonical, question) as
              | { value_json?: string | null; statement?: string | null }
              | undefined;
            if (prevSuperseded) {
              hasBaseline = true;
              prevValue =
                prevSuperseded.value_json === null || prevSuperseded.value_json === undefined
                  ? null
                  : parseJson<unknown>(prevSuperseded.value_json, null);
              prevStatement = prevSuperseded.statement ?? null;
            }
          }
        }

        const nextValue = next.value ?? null;
        const nextMonth = /^\d{4}-(0[1-9]|1[0-2])/.test(next.asOf) ? next.asOf.slice(0, 7) : dataMonth;

        if (hasBaseline) {
          const prevSig = stableValueSignature(prevValue, prevStatement);
          const nextSig = stableValueSignature(nextValue, next.statement);
          if (prevSig !== nextSig) {
            const built = classifyLocalDiff(canonical, question, prevValue, nextValue, prevStatement, next.statement);
            const diff = this.recordSiteDiff({
              host: canonical,
              diffType: built.diffType,
              question,
              dataMonth: nextMonth,
              summary: built.summary,
              before: prevValue ?? prevStatement,
              after: nextValue ?? next.statement,
              structuredDiff: built.structuredDiff,
              evidenceNos: next.evidenceNos,
              detail: {
                source: "local_comparison",
                before_statement: prevStatement,
                after_statement: next.statement,
                ...(built.structuredDiff ? { structured_diff: built.structuredDiff } : {}),
              },
              createdAt: nowIso,
            });
            created.push(diff);
          }
        }

        // Update latest local observation baseline only when none exists or value changed.
        const prevObsSig = hasBaseline ? stableValueSignature(prevValue, prevStatement) : null;
        const currSig = stableValueSignature(nextValue, next.statement);
        if (!hasBaseline || prevObsSig !== currSig) {
          this.recordSiteObservation({
            host: canonical,
            dataMonth: nextMonth,
            question,
            value: nextValue,
            statement: next.statement,
            source: next.source,
            observedAt: next.asOf,
            createdAt: nowIso,
          });
        }
      }

      this.db.exec("COMMIT");
      return created;
    } catch (error) {
      safeRollback(this.db);
      throw error;
    }
  }

  // ---- Personal playbook notes (my_notes) ----

  private parsePlaybookNoteRow(row: {
    playbook_id: string;
    playbook_scope: string;
    project_id: string | null;
    step_notes_json: string;
    first_test_json: string | null;
    runs_json: string;
    updated_at: string;
  }): StoredPlaybookMyNotes {
    const stepNotes = JSON.parse(row.step_notes_json) as unknown;
    const firstTest = row.first_test_json ? (JSON.parse(row.first_test_json) as unknown) : null;
    const runs = JSON.parse(row.runs_json) as unknown;
    if (!Array.isArray(stepNotes) || !Array.isArray(runs)) {
      throw new Error("Corrupted playbook_notes row in local SQLite database.");
    }
    const scope = row.playbook_scope === "official" ? "official" : "private";
    return {
      playbook_id: row.playbook_id,
      playbook_scope: scope,
      project_id: row.project_id ?? null,
      step_notes: (stepNotes as PlaybookStepNote[]).map((sn) => ({
        step_id: sn.step_id ?? null,
        ...(typeof sn.note === "string" ? { note: sn.note } : {}),
        ...(Array.isArray(sn.examples) && sn.examples.length > 0 ? { examples: sn.examples } : {}),
      })),
      first_test: firstTest as PlaybookFirstTest | null,
      runs: runs as PlaybookPersonalRun[],
      updated_at: row.updated_at,
    };
  }

  getPlaybookNotes(
    playbookId: string,
    options?: { projectId?: string | null },
  ): StoredPlaybookMyNotes[] {
    const trimmedId = playbookId.trim();
    if (!trimmedId) return [];
    const rows = this.db
      .prepare(
        `SELECT playbook_id, playbook_scope, project_id, step_notes_json, first_test_json, runs_json, updated_at
         FROM playbook_notes
         WHERE playbook_id = ?`,
      )
      .all(trimmedId) as Array<{
      playbook_id: string;
      playbook_scope: string;
      project_id: string | null;
      step_notes_json: string;
      first_test_json: string | null;
      runs_json: string;
      updated_at: string;
    }>;

    const parsed = rows.map((row) => this.parsePlaybookNoteRow(row));
    const projectFilter = options?.projectId;
    const filtered =
      projectFilter === undefined
        ? parsed
        : projectFilter === null
          ? parsed.filter((entry) => entry.project_id === null)
          : parsed.filter(
              (entry) => entry.project_id === projectFilter || entry.project_id === null,
            );

    filtered.sort((a, b) => {
      if (typeof projectFilter === "string") {
        const aExact = a.project_id === projectFilter ? 0 : 1;
        const bExact = b.project_id === projectFilter ? 0 : 1;
        if (aExact !== bExact) return aExact - bExact;
      }
      const aNull = a.project_id === null ? 1 : 0;
      const bNull = b.project_id === null ? 1 : 0;
      if (aNull !== bNull) return aNull - bNull;
      return b.updated_at.localeCompare(a.updated_at);
    });

    return filtered;
  }

  upsertPlaybookNotes(input: UpsertPlaybookMyNotesInput): StoredPlaybookMyNotes | null {
    const playbookId = input.playbookId.trim();
    const projectId =
      typeof input.notes.project_id === "string" && input.notes.project_id.trim()
        ? input.notes.project_id.trim()
        : null;

    return runWithSqliteBusyRetry(() => {
      this.db.exec("BEGIN IMMEDIATE");
      try {
        const existingRow = (
          projectId !== null
            ? this.db
                .prepare(
                  `SELECT id, playbook_id, playbook_scope, project_id, step_notes_json, first_test_json, runs_json, updated_at
                   FROM playbook_notes
                   WHERE playbook_id = ? AND project_id = ?`,
                )
                .get(playbookId, projectId)
            : this.db
                .prepare(
                  `SELECT id, playbook_id, playbook_scope, project_id, step_notes_json, first_test_json, runs_json, updated_at
                   FROM playbook_notes
                   WHERE playbook_id = ? AND project_id IS NULL`,
                )
                .get(playbookId)
        ) as
          | {
              id: string;
              playbook_id: string;
              playbook_scope: string;
              project_id: string | null;
              step_notes_json: string;
              first_test_json: string | null;
              runs_json: string;
              updated_at: string;
            }
          | undefined;

        const existingEntry = existingRow ? this.parsePlaybookNoteRow(existingRow) : null;
        const merged = mergePlaybookMyNotes(existingEntry, input.notes, {
          playbookId,
          playbookScope: input.playbookScope,
          projectId,
          activeStepIds: input.activeStepIds,
          nowIso: input.nowIso,
        });

        if (!merged) {
          if (existingRow) {
            this.db.prepare("DELETE FROM playbook_notes WHERE id = ?").run(existingRow.id);
          }
          this.db.exec("COMMIT");
          return null;
        }

        const stepNotesJson = JSON.stringify(merged.step_notes);
        const firstTestJson = merged.first_test ? JSON.stringify(merged.first_test) : null;
        const runsJson = JSON.stringify(merged.runs);

        if (existingRow) {
          this.db
            .prepare(
              `UPDATE playbook_notes
               SET playbook_scope = ?, step_notes_json = ?, first_test_json = ?, runs_json = ?, updated_at = ?
               WHERE id = ?`,
            )
            .run(merged.playbook_scope, stepNotesJson, firstTestJson, runsJson, merged.updated_at, existingRow.id);
        } else {
          this.db
            .prepare(
              `INSERT INTO playbook_notes
               (id, playbook_id, playbook_scope, project_id, step_notes_json, first_test_json, runs_json, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            )
            .run(
              randomUUID(),
              merged.playbook_id,
              merged.playbook_scope,
              merged.project_id,
              stepNotesJson,
              firstTestJson,
              runsJson,
              merged.updated_at,
            );
        }

        this.db.exec("COMMIT");
        return merged;
      } catch (error) {
        safeRollback(this.db);
        throw error;
      }
    });
  }

  copyPlaybookNotes(
    fromPlaybookId: string,
    toPlaybookId: string,
    toScope: "private" | "official",
    nowIso: string,
  ): void {
    const srcId = fromPlaybookId.trim();
    const dstId = toPlaybookId.trim();
    if (!srcId || !dstId || srcId === dstId) return;

    runWithSqliteBusyRetry(() => {
      this.db.exec("BEGIN IMMEDIATE");
      try {
        const sourceRows = this.db
          .prepare(
            `SELECT project_id, step_notes_json, first_test_json, runs_json
             FROM playbook_notes
             WHERE playbook_id = ?`,
          )
          .all(srcId) as Array<{
          project_id: string | null;
          step_notes_json: string;
          first_test_json: string | null;
          runs_json: string;
        }>;
        if (sourceRows.length === 0) {
          this.db.exec("COMMIT");
          return;
        }

        const insertStmt = this.db.prepare(
          `INSERT INTO playbook_notes
           (id, playbook_id, playbook_scope, project_id, step_notes_json, first_test_json, runs_json, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        );

        for (const src of sourceRows) {
          const exists =
            src.project_id !== null
              ? this.db
                  .prepare(
                    `SELECT 1 FROM playbook_notes
                     WHERE playbook_id = ? AND project_id = ?`,
                  )
                  .get(dstId, src.project_id)
              : this.db
                  .prepare(
                    `SELECT 1 FROM playbook_notes
                     WHERE playbook_id = ? AND project_id IS NULL`,
                  )
                  .get(dstId);
          if (exists) continue;

          insertStmt.run(
            randomUUID(),
            dstId,
            toScope,
            src.project_id,
            src.step_notes_json,
            src.first_test_json,
            src.runs_json,
            nowIso,
          );
        }

        this.db.exec("COMMIT");
      } catch (error) {
        safeRollback(this.db);
        throw error;
      }
    });
  }

  deleteAllPlaybookNotes(): number {
    return runWithSqliteBusyRetry(() => {
      this.db.exec("BEGIN IMMEDIATE");
      try {
        const res = this.db.prepare("DELETE FROM playbook_notes").run();
        this.db.exec("COMMIT");
        return Number(res.changes ?? 0);
      } catch (error) {
        safeRollback(this.db);
        throw error;
      }
    });
  }

  // ---- Private playbook verification state ----

  private parsePlaybookVerificationRow(row: {
    private_playbook_id: string;
    status: string;
    verified_at: string | null;
    nudge_count: number;
    last_nudged_at: string | null;
    source_state: string | null;
    inspect_token: string | null;
    inspect_fingerprint: string | null;
    verified_fingerprint: string | null;
    updated_at: string;
  }): PlaybookVerificationStateRecord {
    const status: PlaybookVerificationStatus =
      row.status === "verified" || row.status === "not_required" ? row.status : "unverified";
    const sourceState: PlaybookSourceVerificationState | null =
      row.source_state === "all_fetched" ||
      row.source_state === "partial_unfetchable" ||
      row.source_state === "no_fetchable_sources"
        ? row.source_state
        : null;
    return {
      privatePlaybookId: row.private_playbook_id,
      status,
      verifiedAt: row.verified_at ?? null,
      nudgeCount: Number.isFinite(row.nudge_count) ? Math.max(0, Math.trunc(row.nudge_count)) : 0,
      lastNudgedAt: row.last_nudged_at ?? null,
      sourceState,
      inspectToken: row.inspect_token ?? null,
      inspectFingerprint: row.inspect_fingerprint ?? null,
      verifiedFingerprint: row.verified_fingerprint ?? null,
      updatedAt: row.updated_at,
    };
  }

  getPlaybookVerification(privatePlaybookId: string): PlaybookVerificationStateRecord | null {
    const id = privatePlaybookId.trim();
    if (!id) return null;
    const row = this.db
      .prepare(
        `SELECT private_playbook_id, status, verified_at, nudge_count, last_nudged_at, source_state,
                inspect_token, inspect_fingerprint, verified_fingerprint, updated_at
         FROM playbook_verifications
         WHERE private_playbook_id = ?`,
      )
      .get(id) as
      | {
          private_playbook_id: string;
          status: string;
          verified_at: string | null;
          nudge_count: number;
          last_nudged_at: string | null;
          source_state: string | null;
          inspect_token: string | null;
          inspect_fingerprint: string | null;
          verified_fingerprint: string | null;
          updated_at: string;
        }
      | undefined;
    return row ? this.parsePlaybookVerificationRow(row) : null;
  }

  getPlaybookVerifications(
    privatePlaybookIds: readonly string[],
  ): Map<string, PlaybookVerificationStateRecord> {
    const out = new Map<string, PlaybookVerificationStateRecord>();
    const ids = [...new Set(privatePlaybookIds.map((id) => id.trim()).filter(Boolean))];
    if (ids.length === 0) return out;
    const placeholders = ids.map(() => "?").join(", ");
    const rows = this.db
      .prepare(
        `SELECT private_playbook_id, status, verified_at, nudge_count, last_nudged_at, source_state,
                inspect_token, inspect_fingerprint, verified_fingerprint, updated_at
         FROM playbook_verifications
         WHERE private_playbook_id IN (${placeholders})`,
      )
      .all(...ids) as Array<{
      private_playbook_id: string;
      status: string;
      verified_at: string | null;
      nudge_count: number;
      last_nudged_at: string | null;
      source_state: string | null;
      inspect_token: string | null;
      inspect_fingerprint: string | null;
      verified_fingerprint: string | null;
      updated_at: string;
    }>;
    for (const row of rows) {
      const parsed = this.parsePlaybookVerificationRow(row);
      out.set(parsed.privatePlaybookId, parsed);
    }
    return out;
  }

  listUnverifiedPlaybookVerifications(): PlaybookVerificationStateRecord[] {
    const rows = this.db
      .prepare(
        `SELECT private_playbook_id, status, verified_at, nudge_count, last_nudged_at, source_state,
                inspect_token, inspect_fingerprint, verified_fingerprint, updated_at
         FROM playbook_verifications
         WHERE status = 'unverified'
         ORDER BY updated_at ASC, private_playbook_id ASC`,
      )
      .all() as Array<{
      private_playbook_id: string;
      status: string;
      verified_at: string | null;
      nudge_count: number;
      last_nudged_at: string | null;
      source_state: string | null;
      inspect_token: string | null;
      inspect_fingerprint: string | null;
      verified_fingerprint: string | null;
      updated_at: string;
    }>;
    return rows.map((row) => this.parsePlaybookVerificationRow(row));
  }

  setPlaybookVerification(record: PlaybookVerificationStateRecord): void {
    const id = record.privatePlaybookId.trim();
    if (!id) return;
    runWithSqliteBusyRetry(() => {
      this.db.exec("BEGIN IMMEDIATE");
      try {
        this.db
          .prepare(
            `INSERT INTO playbook_verifications
             (private_playbook_id, status, verified_at, nudge_count, last_nudged_at, source_state,
              inspect_token, inspect_fingerprint, verified_fingerprint, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(private_playbook_id) DO UPDATE SET
               status = excluded.status,
               verified_at = excluded.verified_at,
               nudge_count = excluded.nudge_count,
               last_nudged_at = excluded.last_nudged_at,
               source_state = excluded.source_state,
               inspect_token = excluded.inspect_token,
               inspect_fingerprint = excluded.inspect_fingerprint,
               verified_fingerprint = excluded.verified_fingerprint,
               updated_at = excluded.updated_at`,
          )
          .run(
            id,
            record.status,
            record.verifiedAt ?? null,
            Math.max(0, Math.trunc(record.nudgeCount)),
            record.lastNudgedAt ?? null,
            record.sourceState ?? null,
            record.inspectToken ?? null,
            record.inspectFingerprint ?? null,
            record.verifiedFingerprint ?? null,
            record.updatedAt,
          );
        this.db.exec("COMMIT");
      } catch (error) {
        safeRollback(this.db);
        throw error;
      }
    });
  }

}

function stableValueSignature(value: unknown, statement: string | null): string {
  if (value !== null && value !== undefined) {
    return `v:${stableSerialize(value)}`;
  }
  return `s:${(statement ?? "").trim()}`;
}

function stableSerialize(value: unknown): string {
  if (value === undefined) return "null";
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => (item === undefined ? "null" : stableSerialize(item))).join(",")}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableSerialize(obj[k])}`).join(",")}}`;
}

function extractNumericMetric(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const obj = value as Record<string, unknown>;
    if (typeof obj.low === "number" && Number.isFinite(obj.low)) return obj.low;
    if (typeof obj.value === "number" && Number.isFinite(obj.value)) return obj.value;
    if (typeof obj.count === "number" && Number.isFinite(obj.count)) return obj.count;
  }
  return null;
}

function formatPlanPrice(entry: Record<string, unknown>): string {
  const price = typeof entry.price === "number" && Number.isFinite(entry.price) ? entry.price : null;
  const currency = typeof entry.currency === "string" && entry.currency.trim() ? entry.currency.trim().toUpperCase() : "USD";
  const period = typeof entry.period === "string" && entry.period.trim() ? `/${entry.period.trim()}` : "";
  if (price === null) {
    return typeof entry.limits === "string" && entry.limits.trim() ? entry.limits.trim() : "Custom";
  }
  const symbol = currency === "USD" ? "$" : currency === "EUR" ? "EUR " : `${currency} `;
  return `${symbol}${price}${period}`;
}

function buildStructuredPricingDiff(
  beforeVal: unknown,
  afterVal: unknown,
  host: string,
): StoredStructuredPricingDiff | null {
  if (!Array.isArray(beforeVal) || !Array.isArray(afterVal)) return null;
  const toMap = (arr: unknown[]) => {
    const map = new Map<string, Record<string, unknown>>();
    for (const item of arr) {
      if (!item || typeof item !== "object" || Array.isArray(item)) continue;
      const rec = item as Record<string, unknown>;
      const name = typeof rec.plan === "string" && rec.plan.trim() ? rec.plan.trim() : null;
      if (name) map.set(name, rec);
    }
    return map;
  };
  const beforeMap = toMap(beforeVal);
  const afterMap = toMap(afterVal);
  if (beforeMap.size === 0 && afterMap.size === 0) return null;

  const names = [...new Set([...beforeMap.keys(), ...afterMap.keys()])];
  const rows: StoredStructuredPricingRow[] = [];
  for (const plan of names) {
    const b = beforeMap.get(plan);
    const a = afterMap.get(plan);
    const bText = b ? formatPlanPrice(b) : null;
    const aText = a ? formatPlanPrice(a) : null;
    let changeKind: StoredStructuredPricingRow["changeKind"] = "unchanged";
    if (!b && a) changeKind = "added";
    else if (b && !a) changeKind = "removed";
    else if (b && a) {
      const bp = typeof b.price === "number" ? b.price : null;
      const ap = typeof a.price === "number" ? a.price : null;
      if (bp !== null && ap !== null && bp !== ap) {
        changeKind = ap > bp ? "increased" : "decreased";
      } else if (bText !== aText) {
        changeKind = "changed";
      }
    }
    rows.push({ plan, before: bText, after: aText, changeKind });
  }
  return {
    headline: `Pricing update detected during local re-run on ${host}`,
    rows,
  };
}

function classifyLocalDiff(
  host: string,
  question: string,
  prevValue: unknown,
  nextValue: unknown,
  prevStatement: string | null,
  nextStatement: string,
): { diffType: string; summary: string; structuredDiff: StoredStructuredPricingDiff | null } {
  if (question === "pricing.plans" || question.startsWith("pricing.")) {
    const structuredDiff = buildStructuredPricingDiff(prevValue, nextValue, host);
    const changedPlans = structuredDiff?.rows
      .filter((r) => r.changeKind && r.changeKind !== "unchanged")
      .map((r) => `${r.plan}: ${r.before ?? "none"} -> ${r.after ?? "removed"}`);
    const summary =
      changedPlans && changedPlans.length > 0
        ? `Pricing changed on ${host} (${changedPlans.slice(0, 3).join("; ")})`
        : `Pricing changed on ${host}: ${nextStatement}`;
    return { diffType: "pricing_changed", summary, structuredDiff };
  }

  if (question === "traffic.visits") {
    const prevNum = extractNumericMetric(prevValue);
    const nextNum = extractNumericMetric(nextValue);
    if (prevNum !== null && nextNum !== null) {
      const diffType = nextNum > prevNum ? "traffic_surge" : nextNum < prevNum ? "traffic_drop" : "traffic_changed";
      const verb = nextNum > prevNum ? "increased" : nextNum < prevNum ? "decreased" : "updated";
      return {
        diffType,
        summary: `Monthly visits ${verb} on ${host} from ${prevNum.toLocaleString("en-US")} to ${nextNum.toLocaleString("en-US")}.`,
        structuredDiff: null,
      };
    }
  }

  if (question.startsWith("sitemap.")) {
    const prevNum = extractNumericMetric(prevValue);
    const nextNum = extractNumericMetric(nextValue);
    if (prevNum !== null && nextNum !== null && nextNum > prevNum) {
      return {
        diffType: "sitemap_surge",
        summary: `Indexed sitemap pages grew on ${host} from ${prevNum.toLocaleString("en-US")} to ${nextNum.toLocaleString("en-US")}.`,
        structuredDiff: null,
      };
    }
  }

  if (question === "admission.alive" && nextValue === false) {
    return {
      diffType: "site_down",
      summary: `${host} became unreachable during local check.`,
      structuredDiff: null,
    };
  }

  return {
    diffType: "research_updated",
    summary: prevStatement
      ? `${question} changed on ${host}: ${nextStatement}`
      : `${question} updated on ${host}: ${nextStatement}`,
    structuredDiff: null,
  };
}

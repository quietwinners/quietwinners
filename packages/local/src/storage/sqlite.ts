// Single-file SQLite store implementing SiteResearchPort and ProjectStorePort via Node's built-in node:sqlite.
import { randomBytes, randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";

import type {
  AppendProjectLogInput,
  BudgetTier,
  CreateProjectInput,
  JudgmentUnit,
  SiteResearchPort,
  LevelName,
  NewEvidenceInput,
  NewFindingInput,
  OfficialReportMeta,
  PlaybookStatus,
  ProjectExclusions,
  ProjectLogType,
  ProjectSource,
  ProjectStage,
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
import { DEFAULT_PROJECT_LOGS_RETENTION } from "@quietwinners/core";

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
  check_status TEXT,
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

export const SQLITE_MIGRATIONS: readonly SqliteMigration[] = [
  {
    version: 1,
    name: "baseline_and_remote_tasks",
    sql: BASELINE_V1_SQL,
  },
];

export const LATEST_SCHEMA_VERSION = SQLITE_MIGRATIONS[SQLITE_MIGRATIONS.length - 1]!.version;

export function getSqliteUserVersion(db: DatabaseSync): number {
  const row = db.prepare("PRAGMA user_version").get() as { user_version?: number } | undefined;
  return Number(row?.user_version ?? 0);
}

/**
 * Applies sequential PRAGMA user_version migrations idempotently inside transactions.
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
  let current = getSqliteUserVersion(db);
  if (current > latest) {
    throw new Error(
      `Local SQLite schema version ${current} is newer than supported version ${latest}. Upgrade the quietwinners CLI.`,
    );
  }

  for (const migration of ordered) {
    if (migration.version <= current) continue;
    db.exec("BEGIN IMMEDIATE");
    try {
      db.exec(migration.sql);
      db.exec(`PRAGMA user_version = ${migration.version};`);
      db.exec("COMMIT");
      current = migration.version;
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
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
    units: parseJson<string[]>(row.units_json, []),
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
      assignments: [],
    }),
    taskId: row.task_id === null ? null : String(row.task_id),
    confirmResponse: parseJson<Record<string, unknown> | null>(row.confirm_response_json, null),
    collectionFinishedAt:
      row.collection_finished_at === null ? null : String(row.collection_finished_at),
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
    check:
      row.check_status === null ? null : (String(row.check_status) as StoredEvidence["check"]),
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
    units: parseJson<string[]>(row.units_json, []),
    onePager: parseJson<StoredTeardown["onePager"]>(row.one_pager_json, {
      headline: "",
      why_it_grew: "",
      channels: "",
      revenue: "",
      time_to_build: "",
      main_risk: "",
    }),
    keyFacts: parseJson<Record<string, unknown>>(row.key_facts_json, {}),
    chapters: parseJson<StoredTeardown["chapters"]>(row.chapters_json, []),
    figures: parseJson<StoredTeardown["figures"]>(row.figures_json, []),
    dataBlocks: parseJson<Record<string, unknown>>(row.data_blocks_json, {}),
    scorecard: parseJson<Record<string, unknown> | null>(row.scorecard_json, null),
    coverage: parseJson<StoredTeardown["coverage"]>(row.coverage_json, {
      questionsTotal: 0,
      questionsAnswered: 0,
      units: [],
      handsOn: "not_in_scope",
      missing: [],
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
    stage: row.stage === null ? null : (String(row.stage) as ProjectStage),
    markets: parseJson<string[]>(row.markets_json, []),
    languages: parseJson<string[]>(row.languages_json, []),
    budgetTier: row.budget_tier === null ? null : (String(row.budget_tier) as BudgetTier),
    channels: parseJson<string[]>(row.channels_json, []),
    exclusions: parseJson<ProjectExclusions>(row.exclusions_json, {}),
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
      mkdirSync(dirname(this.dbPath), { recursive: true, mode: 0o700 });
    }
    this.db = new DatabaseSync(this.dbPath);
    if (this.dbPath !== ":memory:") {
      this.db.exec("PRAGMA journal_mode = WAL;");
    }
    this.db.exec("PRAGMA busy_timeout = 5000;");
    this.db.exec("PRAGMA foreign_keys = ON;");
    runSqliteMigrations(this.db);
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
      published_at: null,
      price_credits: null,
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

  async getPanels(host: string): Promise<Record<string, unknown>> {
    const rows = this.db
      .prepare("SELECT block, data_json FROM panels WHERE host = ?")
      .all(host) as Array<{ block: string; data_json: string }>;
    const out: Record<string, unknown> = {};
    for (const row of rows) {
      out[row.block] = parseJson<unknown>(row.data_json, null);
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
        `INSERT INTO evidence (id, no, layer, host, kind, line_json, url, check_status, source, created_at)
         VALUES (?, ?, 'private', ?, ?, ?, ?, ?, ?, ?)`,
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
          item.check,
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
          check: item.check,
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
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  async writeFinding(host: string, finding: NewFindingInput): Promise<StoredFinding> {
    const now = new Date().toISOString();
    const id = randomUUID();
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const maxRow = this.db
        .prepare(
          "SELECT COALESCE(MAX(version), 0) AS max_v FROM findings WHERE host = ? AND layer = ? AND finding_id = ?",
        )
        .get(host, finding.layer, finding.findingId) as { max_v: number };
      const version = Number(maxRow.max_v) + 1;

      if (finding.state === "valid") {
        this.db
          .prepare(
            `UPDATE findings SET state = 'superseded'
             WHERE host = ? AND layer = ? AND finding_id = ? AND state = 'valid'`,
          )
          .run(host, finding.layer, finding.findingId);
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
          now,
        );
      this.db.exec("COMMIT");
      return {
        id,
        host,
        version,
        ...finding,
      };
    } catch (error) {
      this.db.exec("ROLLBACK");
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
    const row = this.db
      .prepare(
        `SELECT * FROM plans
         WHERE host = ? AND status IN ('collecting', 'active', 'awaiting_budget')
         ORDER BY created_at DESC LIMIT 1`,
      )
      .get(host) as Record<string, unknown> | undefined;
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

  async createPlan(plan: StoredPlan): Promise<StoredPlan> {
    this.db
      .prepare(
        `INSERT INTO plans (
          id, host, token_jti, status, mode, focus_json, units_json, host_caps_json,
          skill_version, registry_version, prices_version, quote_units, reserved_units,
          max_units, spent_units, scope_json, task_id, confirm_response_json,
          collection_finished_at, created_at, closed_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        plan.id,
        plan.host,
        plan.tokenJti,
        plan.status,
        plan.mode,
        JSON.stringify(plan.focus),
        JSON.stringify(plan.units),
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
      );
    return plan;
  }

  async updatePlan(planId: string, patch: Partial<StoredPlan>): Promise<StoredPlan> {
    const current = await this.findPlanById(planId);
    if (!current) throw new Error(`Plan not found: ${planId}`);
    const next: StoredPlan = { ...current, ...patch };
    this.db
      .prepare(
        `UPDATE plans SET
          status = ?,
          mode = ?,
          focus_json = ?,
          units_json = ?,
          host_caps_json = ?,
          skill_version = ?,
          quote_units = ?,
          reserved_units = ?,
          max_units = ?,
          spent_units = ?,
          scope_json = ?,
          task_id = ?,
          confirm_response_json = ?,
          collection_finished_at = ?,
          closed_at = ?
         WHERE id = ?`,
      )
      .run(
        next.status,
        next.mode,
        JSON.stringify(next.focus),
        JSON.stringify(next.units),
        JSON.stringify(next.hostCaps),
        next.skillVersion,
        next.quoteUnits,
        next.reservedUnits,
        next.maxUnits,
        next.spentUnits,
        JSON.stringify(next.scope),
        next.taskId,
        next.confirmResponse ? JSON.stringify(next.confirmResponse) : null,
        next.collectionFinishedAt,
        next.closedAt,
        planId,
      );
    return next;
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

  async savePanel(host: string, block: string, data: unknown): Promise<void> {
    this.db
      .prepare(
        `INSERT INTO panels (host, block, data_json, updated_at) VALUES (?, ?, ?, ?)
         ON CONFLICT(host, block) DO UPDATE SET
           data_json = excluded.data_json,
           updated_at = excluded.updated_at`,
      )
      .run(host, block, JSON.stringify(data), new Date().toISOString());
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

  async saveTeardown(teardown: StoredTeardown): Promise<StoredTeardown> {
    this.db
      .prepare(
        `INSERT INTO teardowns (
          id, host, plan_id, idempotency_key, draft_sha256, language, mode,
          focus_json, units_json, one_pager_json, key_facts_json, chapters_json,
          figures_json, data_blocks_json, scorecard_json, coverage_json,
          evidence_nos_json, versions_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
        JSON.stringify(teardown.units),
        JSON.stringify(teardown.onePager),
        JSON.stringify(teardown.keyFacts),
        JSON.stringify(teardown.chapters),
        JSON.stringify(teardown.figures),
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
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', 1, ?, ?, ?)`,
        )
        .run(
          id,
          input.name,
          input.myDomain,
          input.pitch,
          input.stage,
          JSON.stringify(input.markets),
          JSON.stringify(input.languages),
          input.budgetTier,
          JSON.stringify(input.channels),
          JSON.stringify(input.exclusions),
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
      this.db.exec("ROLLBACK");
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
              stage = ?,
              markets_json = ?,
              languages_json = ?,
              budget_tier = ?,
              channels_json = ?,
              exclusions_json = ?,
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
            patch.stage !== undefined ? patch.stage : current.stage,
            JSON.stringify(patch.markets ?? current.markets),
            JSON.stringify(patch.languages ?? current.languages),
            patch.budgetTier !== undefined ? patch.budgetTier : current.budgetTier,
            JSON.stringify(patch.channels ?? current.channels),
            JSON.stringify(patch.exclusions ?? current.exclusions),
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
      this.db.exec("ROLLBACK");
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
          result_json, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
  ): StoredRemoteTask | null {
    const questionsJson = canonicalQuestionsJson(questions);
    const paramsJson = canonicalParamsJson(params);
    const normalizedHost = host.toLowerCase();
    const row = this.db
      .prepare(
        `SELECT * FROM remote_tasks
         WHERE tool_name = ? AND host = ? AND questions_json = ? AND params_json = ? AND status = 'pending'
         ORDER BY created_at DESC LIMIT 1`,
      )
      .get(toolName, normalizedHost, questionsJson, paramsJson) as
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
}

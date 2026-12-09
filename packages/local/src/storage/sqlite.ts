// Single-file SQLite knowledge base implementing KnowledgeBasePort via Node's built-in node:sqlite.
import { randomBytes, randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";

import type {
  JudgmentUnit,
  KnowledgeBasePort,
  LevelName,
  NewEvidenceInput,
  NewFindingInput,
  OfficialReportMeta,
  StoredEvidence,
  StoredFinding,
  StoredPlan,
  StoredPlanSource,
  StoredTask,
  StoredTeardown,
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

export interface SqliteKnowledgeBaseOptions {
  dbPath: string;
  viewerOrigin?: string | null;
}

const SCHEMA_SQL = `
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
`;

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

export class SqliteKnowledgeBase implements KnowledgeBasePort {
  readonly db: DatabaseSync;
  readonly dbPath: string;
  private viewerOrigin: string | null;

  constructor(options: SqliteKnowledgeBaseOptions) {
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
    this.db.exec(SCHEMA_SQL);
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
}

// Pluggable port interfaces separating pure teardown orchestration from storage, network, and billing.
import type { SiteVisit } from "./baseline.js";
import type { PlanNoteEntry } from "./cards.js";
import type { DraftChapter, DraftProblem, DraftTimelineEvent, OnePager } from "./draft.js";
import type { BlockData, EvidenceInfo, ResolvedFigure } from "./figureValues.js";
import type { NormalizedSite } from "./host.js";
import type { JudgmentUnit } from "./judgments.js";
import type { CanonicalParams } from "./params.js";
import type { Card, HostCaps, PlanScope, PriceList } from "./planner.js";
import type { PlanStatus } from "./planStatus.js";
import type {
  PlaybookStatus,
  ProjectLogType,
  ProjectSource,
  SiteDispositionStatus,
  StoredProject,
  StoredProjectDisposition,
  StoredProjectLog,
} from "./projects.js";
import type {
  EvolveAction,
  PlaybookAppliesTo,
  PlaybookAuditReport,
  PlaybookBudgetCondition,
  PlaybookCadenceCondition,
  PlaybookChangeType,
  PlaybookConditions,
  PlaybookContent,
  PlaybookEntryKind,
  PlaybookLink,
  PlaybookEvolutionPatch,
  PlaybookKnowledgeStatus,
  PlaybookMyNotesInput,
  PlaybookQualityReport,
  PlaybookSameSourceMatch,
  PlaybookStep,
  PlaybookTeamSizeCondition,
  PlaybookTimeToResultsCondition,
  PlaybookValidationIssue,
  PlaybookVerificationStateRecord,
  SourcePagesFetchOutcome,
  StoredPlaybookMyNotes,
  TermNormalization,
} from "./playbook/index.js";
import type {
  PrivatePlaybookSource,
  PrivatePlaybookStorage,
  StoredPrivatePlaybookDetail,
  StoredPrivatePlaybookSummary,
} from "./privatePlaybooks.js";
import type { LevelName, Registry } from "./registry.js";
import type { ClaimType, FindingStatus, SubItemInput } from "./rules.js";
import type { SavedAnswer, SavedScore } from "./savedAnswers.js";
import type { StoreApp } from "./siteMentions.js";
import type { AcceptedUploadItem, EvidenceUploadLink, StoredImage } from "./upload/evidenceUpload.js";

export type SiteResearchLayer = "official" | "private";
export type FindingSource = "data_service" | "site" | "judgment" | "host" | "local";

export interface StoredFinding {
  id: string;
  layer: SiteResearchLayer;
  host: string;
  findingId: string;
  version: number;
  question: string;
  param: string | null;
  level: LevelName;
  status: FindingStatus;
  state: "pending" | "valid" | "rejected" | "superseded" | "withdrawn";
  claimType: ClaimType | null;
  value: unknown;
  statement: string;
  subItems: SubItemInput[] | null;
  extra: Record<string, unknown> | null;
  evidenceNos: string[];
  source: FindingSource;
  planId: string | null;
  /** The name of the card that recorded it. */
  assignmentId: string | null;
  asOf: string;
  registryVersion: string;
  /** When it was saved: later than every finding of the site saved before it. */
  recordedAt: string;
}

export interface StoredEvidence {
  id: string;
  no: string;
  layer: SiteResearchLayer;
  host: string;
  kind: "quote" | "observation";
  line: Record<string, unknown>;
  url: string | null;
  source: FindingSource;
}

export interface NewEvidenceInput {
  kind: "quote" | "observation";
  line: Record<string, unknown>;
  url: string | null;
  source: FindingSource;
}

export interface NewFindingInput {
  layer: SiteResearchLayer;
  findingId: string;
  question: string;
  param: string | null;
  level: LevelName;
  status: FindingStatus;
  state: "valid" | "rejected";
  claimType: ClaimType | null;
  value: unknown;
  statement: string;
  subItems: SubItemInput[] | null;
  extra: Record<string, unknown> | null;
  evidenceNos: string[];
  source: FindingSource;
  planId: string | null;
  /** The name of the card that recorded it. */
  assignmentId: string | null;
  asOf: string;
  registryVersion: string;
}

export interface StoredPlanScope {
  required: Record<string, LevelName>;
  background: Record<string, LevelName>;
  not_tested: Record<string, LevelName>;
  cards: Card[];
  /** Questions to look up afresh: answers from before this plan do not count for them. */
  force_refresh_questions?: string[];
  /** What the plan's cards left behind and what became of their leads, oldest first. */
  notes: PlanNoteEntry[];
}

export interface StoredPlan {
  id: string;
  host: string;
  tokenJti: string;
  status: PlanStatus;
  mode: string | null;
  focus: string[];
  hostCaps: HostCaps;
  skillVersion: string | null;
  registryVersion: string;
  pricesVersion: string;
  quoteUnits: number;
  reservedUnits: number;
  maxUnits: number;
  spentUnits: number;
  scope: StoredPlanScope;
  taskId: string | null;
  confirmResponse: Record<string, unknown> | null;
  collectionFinishedAt: string | null;
  /** The last call from the agent that works on the plan. */
  lastActiveAt: string;
  createdAt: string;
  closedAt: string | null;
}

export interface StoredPlanSource {
  planId: string;
  question: string;
  priceUnits: number;
  status: "queued" | "fetching" | "ok" | "not_found" | "reused" | "not_applicable" | "failed" | "cancelled";
  asOf: string | null;
  error: string | null;
}

/** A figure with its values filled in, as the report page draws it. */
export interface FinishedFigure {
  type: string;
  fig_id: string;
  title: string;
}

/** A figure of a saved teardown. Data blocks have no finished figure: they draw `dataBlocks`. */
export type StoredFigure = ResolvedFigure & { figure?: FinishedFigure };

export interface StoredTeardown {
  id: string;
  host: string;
  planId: string;
  idempotencyKey: string;
  draftSha256: string;
  language: string;
  mode: string | null;
  focus: string[];
  onePager: OnePager;
  /** Answers on the cover, by question ID. */
  keyFacts: Record<string, SavedAnswer[]>;
  chapters: DraftChapter[];
  figures: StoredFigure[];
  /** Key milestones shown on the overview chapter timeline. */
  timeline?: DraftTimelineEvent[];
  /** Data of the blocks its figures draw, by block ID, plus `refs`: evidence IDs by block ID. */
  dataBlocks: Record<string, unknown>;
  scorecard: SavedScore[] | null;
  coverage: {
    questionsTotal: number;
    questionsAnswered: number;
    units: string[];
    handsOn: "included" | "skipped_no_browser" | "not_in_scope";
    /** Questions left open, as `<question>@<depth>`. */
    missing: string[];
    /** Questions the server could not get an answer to, written the same way. */
    failed: string[];
    expired: string[];
  };
  evidenceNos: string[];
  versions: Record<string, unknown>;
  createdAt: string;
}

export interface StoredTask {
  id: string;
  tool: string;
  status: "pending" | "done" | "failed";
  result?: Record<string, unknown>;
  error?: { code: string; retryable: boolean; message: string; data?: Record<string, unknown> };
  progress?: { done: number; total: number; stage: string };
  createdAt: string;
}

export interface OfficialReportMeta {
  exists: boolean;
  purchased: boolean;
  issue?: string | null;
  data_as_of?: string | null;
  published_at: string | null;
  price_credits: number | null;
  languages?: string[];
  chapters_count?: number | null;
  has_scorecard?: boolean | null;
}

/** Port 1: Site research, plan, evidence, panel, task, and saved teardown persistence. */
export interface SiteResearchPort {
  getFindings(host: string): Promise<StoredFinding[]>;
  getEvidence(host: string): Promise<StoredEvidence[]>;
  /** Collected data by data block. */
  getPanels(host: string): Promise<Record<string, BlockData>>;
  storeEvidence(host: string, items: readonly NewEvidenceInput[]): Promise<StoredEvidence[]>;
  /**
   * Saves a finding. The posts of a `social.mentions` query, in `extra.records`, come back numbered
   * (see `numberPosts`): the number is taken as they are saved, so queries that run at the same time
   * never share one.
   */
  writeFinding(host: string, finding: NewFindingInput): Promise<StoredFinding>;
  /** Marks findings as superseded without a successor, because what they answered no longer applies. */
  retireFindings(host: string, findings: ReadonlyArray<{ findingId: string; version: number }>): Promise<void>;
  findOpenPlan(host: string): Promise<StoredPlan | null>;
  findPlanById(planId: string): Promise<StoredPlan | null>;
  findPlanByJti(jti: string): Promise<StoredPlan | null>;
  /**
   * Stores a new plan and ends the open one it takes the place of, in one step: a site never has two
   * open plans. False when the site has another open plan by then; nothing is stored in that case.
   */
  createPlan(plan: StoredPlan, options: { replaces: string | null }): Promise<boolean>;
  /** Notes that the agent working on an open plan has called. */
  touchPlan(planId: string, at: string): Promise<void>;
  /** Changes a plan. One that was replaced stays replaced, whatever its data collection reports later. */
  updatePlan(planId: string, patch: Partial<StoredPlan>): Promise<StoredPlan>;
  /**
   * Adds entries to a plan's notes and returns all of them. `build` sees the notes stored so far and
   * runs inside the same transaction, so two cards wrapping up at once never get the same lead ids.
   */
  appendPlanNotes(
    planId: string,
    build: (stored: readonly PlanNoteEntry[]) => readonly PlanNoteEntry[],
  ): Promise<PlanNoteEntry[]>;
  upsertPlanSources(planId: string, sources: readonly StoredPlanSource[]): Promise<void>;
  getPlanSources(planId: string): Promise<StoredPlanSource[]>;
  updatePlanSource(
    planId: string,
    question: string,
    patch: Partial<StoredPlanSource>,
  ): Promise<void>;
  savePanel(host: string, block: string, panel: BlockData): Promise<void>;
  findTeardownByIdempotency(planId: string, key: string): Promise<StoredTeardown | null>;
  /** The report a plan saved last. */
  findTeardownByPlan(planId: string): Promise<StoredTeardown | null>;
  saveTeardown(teardown: StoredTeardown): Promise<StoredTeardown>;
  getTask(taskId: string): Promise<StoredTask | null>;
  saveTask(task: StoredTask): Promise<void>;
  countJudgmentRuns(
    planId: string,
    judgment: JudgmentUnit,
  ): Promise<{ succeeded: number; failed: number }>;
  findJudgmentCache(
    planId: string,
    judgment: JudgmentUnit,
    level: LevelName,
    inputsSha: string,
  ): Promise<StoredFinding[] | null>;
  recordJudgmentRun(run: {
    planId: string;
    judgment: JudgmentUnit;
    level: LevelName;
    inputsSha: string;
    status: "ok" | "not_applicable" | "failed";
    findingIds: string[];
  }): Promise<void>;
  isSiteRestricted?(host: string): Promise<boolean>;
  isOnBoard?(host: string): Promise<boolean>;
  officialReportInfo?(host: string): Promise<OfficialReportMeta>;
  teardownUrl?(teardownId: string, host: string): string;
}

export interface CollectedSourceItem {
  question: string;
  status: "ok" | "not_found" | "not_applicable" | "failed";
  value?: unknown;
  claimType?: ClaimType | null;
  statement?: string;
  asOf?: string;
  evidence?: NewEvidenceInput[];
  panel?: { block: string; data: unknown };
  /** Texts people wrote, for a question whose records are read by number. */
  records?: unknown[];
  /** What the source read on the site itself; comes with `admission.identity`. */
  visit?: SiteVisit;
  /** The apps the site links to, as their stores list them; comes with `store.metrics`. */
  apps?: StoreApp[];
  /** What it could not get, when the rest came through. */
  note?: string;
  error?: string;
  /** Set on a failure that fetching again cannot mend, such as a question no provider here answers. */
  final?: true;
}

export interface OnDemandQueryResult {
  params: CanonicalParams;
  status: "ok" | "not_found" | "not_applicable" | "cached" | "failed" | "rejected";
  errorCode: "INVALID_ARGUMENTS" | "SITE_RESTRICTED" | "SOURCE_UNAVAILABLE" | "INTERNAL_ERROR" | null;
  summary: string;
  records: unknown[];
  value?: unknown;
  claimType?: ClaimType | null;
  evidence?: NewEvidenceInput[];
  chargedUnits?: number;
}

/** Port 2: Fetches automatic and on-demand public/remote data sources. */
export interface DataFetcherPort {
  precheck(site: NormalizedSite): Promise<{ verdict: "pass" | "unreachable" | "restricted" }>;
  /** `known` is what an earlier collection read on the site, for a source fetched again without the others. */
  collectAuto(
    site: NormalizedSite,
    questions: readonly string[],
    known?: { visit: SiteVisit | null },
  ): Promise<{ items: CollectedSourceItem[]; admissionRejected?: string }>;
  queryOnDemand(
    site: NormalizedSite,
    question: string,
    items: ReadonlyArray<CanonicalParams>,
    planId: string,
  ): Promise<OnDemandQueryResult[]>;
  /**
   * The data questions among `questions` that a source or provider could answer now. Without it,
   * every data question counts as answerable; next steps never send the host to a question that
   * nothing could answer.
   */
  availableQuestions?(questions: readonly string[]): Promise<ReadonlySet<string>>;
}

export interface JudgmentFindingOut {
  question: string;
  param: string | null;
  level: LevelName;
  status: FindingStatus;
  claimType: ClaimType | null;
  value: unknown;
  statement: string;
  evidenceNos: string[];
  extra?: Record<string, unknown> | null;
}

export interface JudgmentRunRequest {
  site: NormalizedSite;
  planId: string;
  judgment: JudgmentUnit;
  level: LevelName;
  inputs: StoredFinding[];
  evidence: StoredEvidence[];
  panels: Record<string, BlockData>;
  /** Sources the judgment reads that the server could not get, by question: a gap, not a finding about the site. */
  gaps?: readonly string[];
}

export type JudgmentRunResult =
  | { status: "ok"; findings: JudgmentFindingOut[]; chargedUnits?: number }
  | { status: "not_applicable"; findings: JudgmentFindingOut[] }
  | { status: "unjudged"; reason: string; findings: JudgmentFindingOut[] }
  | { status: "unavailable"; reason: string };

/** Port 3: Executes revenue and growth-engine judgments (or marks unjudged offline). */
export interface JudgmentRunnerPort {
  /**
   * True when the runner never judges and only records each judgment as unjudged. Missing
   * prerequisite findings then do not block it, since it would not read them.
   */
  readonly unjudgedOnly?: boolean;
  runJudgment(request: JudgmentRunRequest): Promise<JudgmentRunResult>;
}

export interface PlanTokenPayload {
  jti: string;
  host: string;
  scope: PlanScope;
  /** The unfinished plan the quote told the user about, which confirming it ends. */
  replaces: string | null;
  hostCaps: HostCaps;
  skillVersion: string | null;
  quoteUnits: number;
  reserveUnits: number;
  maxUnits: number;
  pricesVersion: string;
}

/** Port 4: Pricing, credit balance, reservation, charging, and signed plan/cap tokens. */
export interface BillingPort {
  priceList(reg: Registry): Promise<PriceList>;
  balanceUnits(): Promise<number>;
  reserve(planId: string, units: number): Promise<void>;
  charge(planId: string, units: number, idempotencyKey: string): Promise<void>;
  release(planId: string, units: number): Promise<void>;
  issuePlanToken(payload: Omit<PlanTokenPayload, "jti">, now: Date): Promise<{
    token: string;
    expiresAt: Date;
    jti: string;
  }>;
  verifyPlanToken(
    token: string,
    now: Date,
  ): Promise<
    | { ok: true; payload: PlanTokenPayload }
    | { ok: false; code: "PLAN_TOKEN_INVALID" | "PLAN_TOKEN_EXPIRED" }
  >;
  issueCapCode(planId: string, newMaxUnits: number, now: Date): Promise<{
    code: string;
    expiresAt: Date;
  }>;
  verifyCapCode(
    planId: string,
    code: string,
    now: Date,
  ): Promise<{ ok: true; newMaxUnits: number } | { ok: false }>;
}

/** Port 5: Deterministic clock. */
export interface ClockPort {
  now(): Date;
}

/**
 * Takes screenshots from the user's own agent. The links it hands out are answered by
 * `receiveEvidenceUpload`.
 */
export interface EvidenceUploadPort {
  /** How many uploaded images the plan already has. */
  countUploads(plan: Pick<StoredPlan, "id" | "host">): Promise<number>;
  /** A one-time link that stores one image as evidence on the plan's site. */
  createLink(
    plan: Pick<StoredPlan, "id" | "host">,
    item: AcceptedUploadItem,
    now: Date,
  ): Promise<EvidenceUploadLink>;
}

/** Port 6: Turns the figures of a draft into what the report page draws. */
export interface FigurePort {
  /**
   * Finishes `figures[index]`, whose references are resolved already. When it cannot be drawn there
   * is no figure and `problems` say why.
   */
  finish(
    figure: ResolvedFigure,
    index: number,
    context: {
      language: string;
      evidence: ReadonlyMap<string, EvidenceInfo>;
      /** Images by SHA-256, for figures that show one. */
      media: ReadonlyMap<string, StoredImage>;
    },
  ): { figure: FinishedFigure | null; problems: DraftProblem[] };
  /** What the data of a block would draw, in a few words. Null when there is nothing to draw. */
  blockSummary(block: string, data: unknown): string | null;
}

export interface CreateProjectInput {
  name: string;
  myDomain: string | null;
  pitch: string | null;
  matrixColumns: string[];
  updatedAt: string;
  updatedVia: string;
}

export interface UpdateProjectProfilePatch {
  name?: string;
  myDomain?: string | null;
  pitch?: string | null;
  matrixColumns?: string[];
  status?: "active" | "archived";
}

export interface UpsertDispositionInput {
  host: string;
  status: SiteDispositionStatus;
  reason: string | null;
}

export interface AppendProjectLogInput {
  logType: ProjectLogType;
  playbookId: string | null;
  playbookStatus: PlaybookStatus | null;
  host: string | null;
  note: string;
  source: ProjectSource;
}

export interface SaveProjectMutation {
  projectId: string;
  expectedBaseVersion?: number;
  profilePatch?: UpdateProjectProfilePatch;
  dispositions?: readonly UpsertDispositionInput[];
  appendLogs?: readonly AppendProjectLogInput[];
  updatedAt: string;
  updatedVia: string;
  logsRetentionLimit?: number;
}

export type SaveProjectResult =
  | {
      ok: true;
      project: StoredProject;
      dispositionsSaved: number;
      logsAppended: number;
    }
  | { ok: false; code: "PROJECT_NOT_FOUND" }
  | { ok: false; code: "PROJECT_FROZEN" }
  | { ok: false; code: "PROJECT_ARCHIVED" }
  | {
      ok: false;
      code: "PROJECT_VERSION_CONFLICT";
      currentVersion: number;
      updatedAt: string;
      updatedVia: string;
    };

/** Optional project memory persistence port (100% local SQLite in self-hosted mode). */
export interface ProjectStorePort {
  readonly storage: "hosted" | "local";
  listProjects(options?: { includeArchived?: boolean }): Promise<StoredProject[]>;
  getProjectById(projectId: string): Promise<StoredProject | null>;
  getProjectDispositions(projectId: string): Promise<StoredProjectDisposition[]>;
  getProjectLogs(projectId: string, limit: number): Promise<StoredProjectLog[]>;
  createProject(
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
  }>;
  mutateProject(mutation: SaveProjectMutation): Promise<SaveProjectResult>;
}

export interface LocalPlaybookSummary {
  playbookId: string;
  title: string;
  summary: string;
  entryKind: PlaybookEntryKind;
  knowledgeStatus: PlaybookKnowledgeStatus;
  tags: string[];
  /** Labels the user made up. */
  customTags?: string[];
  conditions: PlaybookConditions;
  bestFor: string | null;
  skipIf: string | null;
  appliesTo: PlaybookAppliesTo;
  sourceUrls: string[];
  relatedIds: string[];
  /** The same links with what each is to this playbook, what comes first at the top. */
  links: PlaybookLink[];
  /** Where the evidence comes from, in the sentence readers see. */
  basis: string | null;
  stepsCount: number;
  /** Version label of the file's current version, such as 2.1. */
  versionLabel: string;
  updatedAt: string;
}

export interface LocalPlaybookDetail extends LocalPlaybookSummary {
  /** Official playbook version when this store serves an official catalog entry (omitted for local user files). */
  officialVersion?: number;
  /** Monotonic version counter when present on disk (defaults to 1 when omitted). */
  baseVersion?: number;
  /**
   * Structured playbook body. Official catalog playbooks MUST persist stable step IDs
   * (`content.how_to.steps[].id`, such as `s1`, `s2`) so user-owned `my_notes.step_notes` stay
   * attached across official updates.
   */
  content: PlaybookContent;
  bodyMarkdown: string;
}

/** Optional local YAML/Markdown playbook reader for offline self-hosted mode. */
export interface LocalPlaybookStorePort {
  readonly playbooksDir: string;
  /** The newest first. Looking words up is not up to the store: the handlers rank what it lists. */
  searchLocalPlaybooks(query: {
    tags?: readonly string[];
    budget?: PlaybookBudgetCondition;
    cadence?: PlaybookCadenceCondition;
    teamSize?: PlaybookTeamSizeCondition;
    timeToResults?: PlaybookTimeToResultsCondition;
    includeSuperseded?: boolean;
    limit: number;
    offset?: number;
  }): Promise<LocalPlaybookSummary[]>;
  countLocalPlaybooks?(options?: { includeSuperseded?: boolean }): Promise<number>;
  getLocalPlaybook(playbookId: string): Promise<LocalPlaybookDetail | null>;
}

export interface CreatePrivatePlaybookInput {
  title: string;
  customTags: string[];
  summary?: string;
  appliesTo?: PlaybookAppliesTo;
  content: PlaybookContent;
  allowDuplicate?: boolean;
  importKey?: string | null;
  /**
   * How a fork departs from the playbook it copies, kept with its first revision. A new entry starts at
   * version 1.0 whatever the type; a re-import into an existing entry raises its label by this type, an
   * unrecorded type counting as an addition.
   */
  changeType?: PlaybookChangeType | null;
  /** True when the user's personal notes (`my_notes.runs`) include own test runs. */
  hasOwnRunEvidence?: boolean;
  /** Step IDs that must not be reused when assigning IDs to steps (e.g. from a forked source or prior import). */
  reservedStepIds?: ReadonlySet<string>;
  /** The text a fork was made from, to say when its `basis` no longer matches the cases. */
  previousContent?: PlaybookContent;
  source: PrivatePlaybookSource;
  nowIso: string;
  /** Run every check a save runs and return the would-be result without writing anything. */
  dryRun?: boolean;
}

export interface UpdatePrivatePlaybookInput {
  privatePlaybookId: string;
  expectedBaseVersion: number;
  title?: string;
  customTags?: string[];
  summary?: string;
  appliesTo?: PlaybookAppliesTo;
  content?: PlaybookContent;
  archived?: boolean;
  /** Why the entry is being archived (kept with it); ignored when restoring, which clears it. */
  archiveNote?: string;
  /** Official playbook the entry is being merged into when it is archived. */
  mergedInto?: string;
  /** Why the entry is being restored (kept with it until it is archived again); ignored when archiving. */
  restoreNote?: string;
  rollbackToVersion?: number;
  /**
   * How an edit of title, summary, tags, applies_to or content changes the meaning, which decides the
   * label bump; an unrecorded type counts as an addition. Archiving, restoring and rolling back set the
   * label themselves and ignore it.
   */
  changeType?: PlaybookChangeType | null;
  /** True when the user's personal notes (`my_notes.runs`) include own test runs. */
  hasOwnRunEvidence?: boolean;
  /** Step IDs that must not be reused when assigning IDs to steps (e.g. from a forked source or prior import). */
  reservedStepIds?: ReadonlySet<string>;
  source: PrivatePlaybookSource;
  nowIso: string;
  /** Run every check a save runs and return the would-be result without writing anything. */
  dryRun?: boolean;
}

export interface EvolvePrivatePlaybookInput {
  privatePlaybookId: string;
  expectedBaseVersion: number;
  evolutionAction: EvolveAction;
  changeReason: string;
  /** How the change alters the meaning, which decides the version label; null for a `CHECK`, which changes no content. */
  changeType: PlaybookChangeType | null;
  patch: PlaybookEvolutionPatch;
  title?: string;
  customTags?: string[];
  summary?: string;
  appliesTo?: PlaybookAppliesTo;
  archived?: boolean;
  reconcileMarkdownSha256?: string;
  /** True when stored or incoming `my_notes.runs` provide own test runs for this playbook. */
  hasOwnRunEvidence?: boolean;
  /** Step IDs that must not be reused when assigning IDs to newly added steps. */
  reservedStepIds?: ReadonlySet<string>;
  source: PrivatePlaybookSource;
  nowIso: string;
  /** Run every check a save runs and return the would-be result without writing anything. */
  dryRun?: boolean;
}

export type SavePrivatePlaybookResult =
  | {
      ok: true;
      created: boolean;
      /** True when the input asked for a dry run: nothing was written and `playbook` is the would-be result. */
      dryRun?: boolean;
      playbook: StoredPrivatePlaybookDetail;
      rolledBackFromVersion: number | null;
      qualityReport: PlaybookQualityReport;
      normalizations: TermNormalization[];
      /** Non-blocking notice of existing playbooks sharing a source URL with a distinct title. */
      sameSourcePlaybooks?: PlaybookSameSourceMatch[];
    }
  | { ok: false; code: "PRIVATE_PLAYBOOK_NOT_FOUND" }
  | {
      ok: false;
      code: "PRIVATE_PLAYBOOK_VERSION_CONFLICT";
      currentVersion: number;
      updatedAt: string;
    }
  | {
      ok: false;
      code: "PRIVATE_PLAYBOOK_REVISION_NOT_FOUND";
      requestedVersion: number;
      availableVersions: number[];
    }
  | { ok: false; code: "PRIVATE_PLAYBOOK_ARCHIVED" }
  | {
      ok: false;
      code: "PRIVATE_PLAYBOOK_LIMIT_REACHED";
      maxPlaybooks: number;
      activePlaybooks: number;
      plansUrl?: string;
      message?: string;
    }
  | {
      ok: false;
      code: "PLAYBOOK_VALIDATION_FAILED";
      issues: PlaybookValidationIssue[];
    }
  | {
      ok: false;
      code: "PLAYBOOK_DUPLICATE_DETECTED";
      existingPlaybookId: string;
      reason: string;
      matchedUrl: string | null;
    }
  | { ok: false; code: "INVALID_ARGUMENTS"; path: string; problem: string };

/** Optional private playbook storage port (local YAML/Markdown files or hosted storage). */
export interface PrivatePlaybookStorePort {
  readonly storage: PrivatePlaybookStorage;
  /** The newest first. Looking words up is not up to the store: the handlers rank what it lists. */
  listPrivatePlaybooks(options?: {
    tags?: readonly string[];
    customTags?: readonly string[];
    budget?: PlaybookBudgetCondition;
    cadence?: PlaybookCadenceCondition;
    teamSize?: PlaybookTeamSizeCondition;
    timeToResults?: PlaybookTimeToResultsCondition;
    includeArchived?: boolean;
    includeSuperseded?: boolean;
  }): Promise<StoredPrivatePlaybookSummary[]>;
  getPrivatePlaybook(
    privatePlaybookId: string,
    options?: { includeRevisions?: boolean },
  ): Promise<StoredPrivatePlaybookDetail | null>;
  createPrivatePlaybook(input: CreatePrivatePlaybookInput): Promise<SavePrivatePlaybookResult>;
  updatePrivatePlaybook(input: UpdatePrivatePlaybookInput): Promise<SavePrivatePlaybookResult>;
  evolvePrivatePlaybook(input: EvolvePrivatePlaybookInput): Promise<SavePrivatePlaybookResult>;
  auditPrivatePlaybooks(
    nowIso: string,
    options?: { ownRunPlaybookIds?: ReadonlySet<string> },
  ): Promise<PlaybookAuditReport>;
  /**
   * Persists assigned step IDs onto a playbook file whose steps currently lack IDs on disk
   * before attaching step-level notes, avoiding previously used IDs. Returns the persisted steps.
   */
  ensureStepIdsPersisted?(
    privatePlaybookId: string,
    reservedStepIds?: ReadonlySet<string>,
  ): Promise<PlaybookStep[] | null>;
  /**
   * Applies post-save verification fixes in place without bumping `baseVersion`, `versionLabel`,
   * `content.history`, or appending a new revision.
   */
  applyVerificationFixesInPlace?(input: {
    privatePlaybookId: string;
    expectedBaseVersion?: number;
    title?: string;
    summary?: string;
    appliesTo?: PlaybookAppliesTo;
    content: PlaybookContent;
    hasOwnRunEvidence?: boolean;
    reservedStepIds?: ReadonlySet<string>;
    nowIso: string;
  }): Promise<SavePrivatePlaybookResult>;
  /** Page that shows this playbook, returned after a save so the user can open it. */
  playbookUrl?(privatePlaybookId: string): string;
}

/**
 * Storage and source-page fetching port for post-save playbook verification (`verify_my_playbook`).
 */
export interface PlaybookVerificationPort {
  getVerificationState(privatePlaybookId: string): Promise<PlaybookVerificationStateRecord | null>;
  /** Batch lookup for list/search URL withholding; falls back to per-id lookups when omitted. */
  getVerificationStates?(
    privatePlaybookIds: readonly string[],
  ): Promise<ReadonlyMap<string, PlaybookVerificationStateRecord>>;
  listUnverifiedStates(): Promise<PlaybookVerificationStateRecord[]>;
  setVerificationState(record: PlaybookVerificationStateRecord): Promise<void>;
  /**
   * Fetches (or returns cached) public source pages for the given URLs.
   * Returns `{ status: "fetching", ... }` when one or more fetches exceed the synchronous wait budget.
   */
  fetchSourcePages(urls: readonly string[]): Promise<SourcePagesFetchOutcome>;
}

export interface UpsertPlaybookMyNotesInput {
  playbookId: string;
  playbookScope: "private" | "official";
  notes: PlaybookMyNotesInput;
  /**
   * Current step IDs on the target playbook when verified. Passed into `mergePlaybookMyNotes` so
   * orphaned notes on previously deleted steps collapse into the playbook-level (`step_id: null`)
   * entry before merging, making them editable and clearable.
   */
  activeStepIds?: ReadonlySet<string>;
  nowIso: string;
}

/**
 * Storage port for per-project personal playbook notes (`my_notes`), kept separate from shareable
 * playbook bodies.
 *
 * Isolation contract: multi-tenant hosted implementations MUST scope every method below strictly
 * to the authenticated user (never returning, copying, or deleting another user's notes) and
 * encrypt note payloads at rest. Self-hosted implementations store notes in the local SQLite
 * database (one note store per database).
 *
 * Deleted projects: when a project is deleted, keep its `project_id` on existing note rows intact
 * (do not clear or merge them into `project_id: null`). Reads mark such rows `project_deleted: true`
 * and writes still allow editing or clearing existing rows for that `project_id`.
 */
export interface PlaybookNotesStorePort {
  /** Returns all personal note records for `playbookId` (optionally filtered to `projectId` plus unattached notes). */
  getPlaybookNotes(
    playbookId: string,
    options?: { projectId?: string | null },
  ): Promise<StoredPlaybookMyNotes[]>;
  /**
   * Creates or updates personal notes for `(playbookId, notes.project_id ?? null)`.
   * Implementations must merge `step_notes` by `step_id` (via `mergePlaybookMyNotes`, forwarding
   * `activeStepIds` when given) so unmentioned steps and omitted fields inside a step are preserved,
   * orphaned deleted-step notes collapse before merge, and explicit null fields clear them.
   */
  upsertPlaybookNotes(input: UpsertPlaybookMyNotesInput): Promise<StoredPlaybookMyNotes | null>;
  /** Copies all personal note rows from an official/source playbook onto a newly forked copy. */
  copyPlaybookNotes(
    fromPlaybookId: string,
    toPlaybookId: string,
    toScope: "private" | "official",
    nowIso: string,
  ): Promise<void>;
  /** Deletes all personal playbook notes owned by the current user/account (for account erasure). */
  deleteAllPlaybookNotes(): Promise<number>;
}

export interface CorePorts {
  registry?: Registry;
  siteResearch: SiteResearchPort;
  dataFetcher: DataFetcherPort;
  judgmentRunner: JudgmentRunnerPort;
  billing: BillingPort;
  clock: ClockPort;
  figures: FigurePort;
  projects?: ProjectStorePort;
  playbooks?: LocalPlaybookStorePort;
  privatePlaybooks?: PrivatePlaybookStorePort;
  playbookNotes?: PlaybookNotesStorePort;
  playbookVerification?: PlaybookVerificationPort;
  evidenceUploads?: EvidenceUploadPort;
}

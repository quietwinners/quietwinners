// Unified MCP tool handlers implemented once against the pluggable ports.
import { createHash, randomUUID } from "node:crypto";

import {
  defaultRegistry,
  isMcpToolName,
  MCP_TOOL_NAMES,
  type McpErrorCode,
  mcpErrorEntry,
  mcpToolDefinition,
  type McpToolName,
  mcpToolTerms,
} from "./contract.js";
import {
  countedFindings,
  findingIdFor,
  answerConflict,
  briefAnswer,
  briefAnswerReminder,
  currentAnswer,
  type DataOutcome,
  MANY_REJECTIONS,
  recordSummary,
  rejectionsReminder,
  submissionSha,
  takenRefReminders,
  unchangedProblem,
  unreadSourceTypes,
  unusableRefHelp,
} from "./answers.js";
import { buildBaseline, type SiteVisit } from "./baseline.js";
import {
  cardOpenedEntry,
  asCardInput,
  cardEvidenceArgs,
  cardInputs,
  foldNotes,
  isAgentQuestion,
  judgmentInputSignatures,
  notesFor,
  openForCard,
  pickCard,
  type PlanNoteEntry,
  planRefs,
  presentLead,
  type SettleLeadInput,
  settleProblems,
  sharedFactsFor,
  storeIdsOf,
  wrapUpEntry,
  type WrapUpInput,
} from "./cards.js";
import {
  outlivedDirections,
  candidateDirections,
  coverageOf,
  itemsAnswered,
  findingIsFresh,
  requirementGaps,
  type SiteResearchCoverage,
} from "./coverage.js";
import {
  CHECKED_DRAFT_TTL_MS,
  checkLengths,
  citedNumbers,
  DEFAULT_LANGUAGE,
  type Draft,
  type DraftProblem,
  draftSha256,
  figureShapeProblems,
  INCOMPLETE_DRAFT,
  isCompleteDraft,
  textProblems,
  UNKNOWN_DRAFT_ID,
} from "./draft.js";
import { applyDraftChanges, type DraftChanges, saveCallOf, saveCallProblems } from "./draftChanges.js";
import {
  leftOutReminders,
  missingFigures,
  overLimitReminders,
  stillLeftOut,
  waitingFigures,
  waitingReminder,
} from "./draftParts.js";
import { draftReminders, sentScreenshots } from "./draftReminders.js";
import { checkResult, namedPaths, replyToCall } from "./draftReply.js";
import { askedDetail, askedEvidence, evidenceDetail, unknownEvidence, unknownEvidenceReminders } from "./evidenceDetail.js";
import { hasSignIn, signInFields } from "./evidenceVisibility.js";
import {
  type BlockData,
  evidenceInfo,
  latestFindings,
  type RefContext,
  resolveDraftFigures,
  type ShownFigure,
} from "./figureValues.js";
import { getToolGuide, guideAfterError } from "./guides.js";
import { checkAnalyzableHost, normalizeHost, type NormalizedSite } from "./host.js";
import {
  failedOnServer,
  inputsShaOf,
  JUDGMENT_FAILURES_LIMIT,
  JUDGMENT_RUNS_LIMIT,
  JUDGMENT_UNITS,
  judgmentInputs,
  judgmentReads,
  judgmentsReadyToRun,
  type JudgmentUnit,
  notJudged,
  openInputs,
  plannedJudgmentQuestions,
  planJudgmentLevel,
  withGaps,
} from "./judgments.js";
import {
  alreadyReadLines,
  collectedAccounts,
  type LinkRead,
  linkRead,
  linksBeside,
  postsOfAccount,
  readLinks,
  readNotes,
} from "./linkReads.js";
import {
  type McpNextStep,
  type McpNotice,
  McpToolError,
  type McpToolOutcome,
  nextStep,
  notice,
  isSkillOutdated,
  okOutcome,
  resultText,
  taskFailedOutcome,
} from "./outcome.js";
import { playbookStatesFromLogs, type StoredProjectPlaybookState } from "./contextPack.js";
import { buildOverview, nextOverviewArgs, readMark } from "./overview.js";
import {
  type CanonicalParams,
  canonicalParams,
  canRetry,
  checkQueryItems,
  isAutomatic,
  queryKind,
  retryHint,
  stableParamsJson,
} from "./params.js";
import {
  agentQuestionCount,
  capRangeUnits,
  confirmPlanProblems,
  dataQuestionUnits,
  type HostCaps,
  hostEffortMinutes,
  hostEffortTokens,
  isLongWithoutSubagents,
  normalizeScope,
  planCards,
  planDelta,
  type PlanScope,
  presentAutoSource,
  presentCard,
  type PriceList,
  proposedCapUnits,
  quotePlan,
  scopeRequirement,
} from "./planner.js";
import { isOpenPlanStatus, nextPlanStatus } from "./planStatus.js";
import {
  COMPANY_POSTS_QUESTION,
  POSTS_PAGE_CHARS,
  hasTextRecords,
  isCollectedPosts,
  isPostRef,
  isQueryRef,
  listedValue,
  listPosts,
  postAnswer,
  postEvidenceLine,
  quotedPostLine,
  type PostRecord,
  POSTS_QUESTION,
  mentionsNotCovered,
  postPage,
  postsByRef,
  type ReadNote,
  seenBefore,
  SITE_MENTIONS_QUESTION,
  textQuestions,
} from "./posts.js";
import {
  alignPlaybookStepIds,
  applyPlaybookEvolutionPatch,
  applyReviewerUnreadableSources,
  assignPlaybookStepIds,
  buildBoundedInspectPayload,
  buildForkedPlaybookContent,
  collectFetchableSourceUrls,
  DEFAULT_SOURCE_PAGE_CHARS,
  ensurePlaybookStepIds,
  evolveChangesCheckedText,
  evolveRequiresPlaybookVerification,
  type EvolveAction,
  isEligibleForSaveCatchupNudge,
  isPlaybookChangeType,
  normalizePlaybookBudgetCondition,
  normalizePlaybookCadenceCondition,
  normalizePlaybookTagGroup,
  normalizePlaybookTagId,
  normalizePlaybookTeamSizeCondition,
  normalizePlaybookTimeToResultsCondition,
  normalizeSourceFetchUrl,
  paginateSourcePage,
  parseAcceptClosest,
  type PlaybookAppliesTo,
  type PlaybookAuditReport,
  type PlaybookBudgetCondition,
  type PlaybookCadenceCondition,
  type PlaybookChangeType,
  type PlaybookContent,
  type PlaybookEvolutionPatch,
  type PlaybookMyNotesInput,
  type PlaybookQualityReport,
  type PlaybookStep,
  type PlaybookTeamSizeCondition,
  type PlaybookTimeToResultsCondition,
  type PlaybookVerificationStateRecord,
  type StoredPlaybookMyNotes,
  groupPlaybooks,
  indexGroupKeys,
  inReadingOrder,
  isPlaybookLinkRelation,
  MATCHED_TAGS_FROM,
  MATCHED_TAGS_MOST,
  mixPlaybooks,
  newPlaybookLinks,
  pagePlaybookIndex,
  PLAYBOOK_ANSWER_CHARS,
  type PlaybookLink,
  type PlaybookLinkRelation,
  type PlaybookRelatedLink,
  playbookSeeAlso,
  playbookTagWords,
  projectPlaybookContentFields,
  rankPlaybooksByWords,
  reconcileMyNotesStepIds,
  renderPlaybookMarkdown,
  rowsThatFit,
  ruledOut,
  sanitizePlaybookForReview,
  sanitizeProjectsForReview,
  saveRequiresPlaybookVerification,
  settlePlaybookQuotes,
  shouldIncrementReadNudge,
  shouldWithholdPrivatePlaybookUrl,
  tallyTags,
  type TermNormalization,
  unknownLinkIssues,
  validateMyNotesStepIds,
  validatePlaybookContent,
  validatePlaybookMyNotes,
  validatePlaybookReviewChecks,
  verifyPlaybookQuotesAgainstPages,
  withinBudget,
  writePlaybookIndex,
  storedCaseArgs,
  toolCaseOutcome,
  joinReviewPackets,
  reviewedPlaybookIds,
  reviewPacketChars,
  type BoundedInspectPayload,
} from "./playbook/index.js";
import { checkPlaybookCards, checkPlaybookLookup, readPlaybookIndexCall, writeIndexCursor } from "./playbookIndexCall.js";
import type {
  AppendProjectLogInput,
  CollectedSourceItem,
  CorePorts,
  JudgmentRunResult,
  LocalPlaybookDetail,
  LocalPlaybookSummary,
  NewEvidenceInput,
  PlanTokenPayload,
  SavePrivatePlaybookResult,
  StoredEvidence,
  StoredFigure,
  StoredFinding,
  StoredPlan,
  StoredPlanSource,
  UpdateProjectProfilePatch,
  UpsertDispositionInput,
} from "./ports.js";
import {
  isLocalPrivatePlaybookId,
  isSafePrivatePlaybookId,
  LOCAL_PRIVATE_PLAYBOOK_PREFIX,
  normalizePrivateCustomTags,
  playbookSizeProblem,
  type PrivatePlaybookSearchHit,
  rankPrivatePlaybooks,
  type StoredPrivatePlaybookDetail,
  type StoredPrivatePlaybookSummary,
  toPrivatePlaybookSearchHit,
} from "./privatePlaybooks.js";
import {
  buildProjectContextPacket,
  type BudgetTier,
  completeProjectProfileSteps,
  DEFAULT_MATRIX_COLUMNS,
  DEFAULT_PROJECT_LOGS_RETENTION,
  type PlaybookStatus,
  type ProjectLogType,
  type ProjectStage,
  type SiteDispositionStatus,
  type StoredProject,
  type StoredProjectDisposition,
  type StoredProjectLog,
} from "./projects.js";
import { readerProblems, readerWarnings } from "./readerChecks.js";
import { looseEndWarnings, openQuestionsReminder, selfReportedWarnings } from "./researchChecks.js";
import { validateToolArguments, withoutEmptyFields } from "./schema.js";
import {
  askedScope,
  changedSinceQuote,
  notesTakenOver,
  planEnded,
  presentUnfinished,
  questionsToLookUpAgain,
} from "./unfinished.js";
import {
  AGENT_KINDS,
  closeRequirement,
  type Level,
  LEVEL_NAME,
  LEVEL_RANK,
  type LevelName,
  mergeRequirements,
  refsOf,
  type Registry,
  type Requirement,
  viewRequirement,
} from "./registry.js";
import {
  askedQuestions,
  findingsToRead,
  readFilter,
  searchesReminders,
  unknownQuestionReminders,
} from "./researchReads.js";
import { type CallIntake, draftShapeProblems, type MalformedItems, malformedDetail, quoteProblem, recordIntake, sentRefOf } from "./recordInput.js";
import {
  checkFinding,
  type EvidenceLookup,
  FINDING_PROBLEMS_LISTED,
  type FindingInput,
} from "./rules.js";
import { listProblems } from "./schema.js";
import { savedKeyFacts, savedScorecard, shownEvidence } from "./savedAnswers.js";
import {
  checkEvidenceUploads,
  type EvidenceUploadItem,
  storedImagesOf,
} from "./upload/evidenceUpload.js";

const UNITS_PER_CREDIT = 10;
const credits = (units: number) => Math.round(units) / UNITS_PER_CREDIT;
const unitsFromCredits = (value: number) => Math.round(value * UNITS_PER_CREDIT);

function requireSite(raw: unknown, path = "site"): NormalizedSite {
  const checked = checkAnalyzableHost(String(raw ?? ""));
  if (!checked.ok) {
    throw new McpToolError("INVALID_ARGUMENTS", {
      fields: [
        {
          path,
          problem:
            checked.problem === "shared_host"
              ? "sites on shared hosting subdomains are not supported"
              : "not a public website host name",
        },
      ],
    });
  }
  return checked.site;
}

function levelsRecord(req: ReadonlyMap<string, Level>): Record<string, LevelName> {
  return Object.fromEntries([...req].map(([id, l]) => [id, LEVEL_NAME[l]]));
}

function requirementFrom(record: Record<string, LevelName>): Requirement {
  return new Map(Object.entries(record).map(([id, l]) => [id, l === "deep" ? 2 : 1] as const));
}

/** The cursor of the page that starts at `offset`. */
export function encodeCursor(offset: number): string {
  return Buffer.from(JSON.stringify({ o: offset }), "utf8").toString("base64url");
}

/** Where a cursor points, or null when it is not one of ours. */
export function decodeCursor(cursor: string): number | null {
  try {
    const parsed = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")) as { o?: unknown };
    return typeof parsed.o === "number" && Number.isInteger(parsed.o) && parsed.o >= 0
      ? parsed.o
      : null;
  } catch {
    return null;
  }
}

/** A cursor that also names the lookup it goes on with, so it needs none of that lookup's `items` beside it. */
export function lookupCursor(next: string | null, lookup: string | null): string | null {
  return next !== null && lookup ? `${next}.${lookup}` : null;
}

/** The lookup such a cursor names and where its page starts, or null for any other cursor. */
export function readLookupCursor(cursor: unknown): { from: number; lookup: string } | null {
  if (typeof cursor !== "string") return null;
  const [page = "", lookup = ""] = cursor.split(".");
  const from = decodeCursor(page);
  return from !== null && lookup ? { from, lookup } : null;
}

/** What is wrong with a cursor that no list gave out. */
export const UNKNOWN_CURSOR = {
  path: "cursor",
  problem: "not a cursor this server returned: copy `next_cursor` from the reply as it is",
} as const;

/** Why a data query cannot use a cursor, and what would work. `beside` is what the call has next to it. */
export function cursorProblem(cursor: string, beside: "items" | "refs" | null): { path: string; problem: string } {
  const problem = (why: string) => ({ path: "cursor", problem: why });
  if (readLookupCursor(cursor)) {
    return problem(
      beside === "refs"
        ? "continues a lookup, not a list of `refs`: send it without them"
        : "belongs to a lookup this plan has not made for this `question`: send it with the `plan_id` and `question` it came with",
    );
  }
  return beside === "items" && decodeCursor(cursor) !== null
    ? problem("continues the list of everything fetched for this `question`: send it without `items`")
    : UNKNOWN_CURSOR;
}

/** Says that a page was read, and that the lookups sent along with its cursor were not made. */
export function unreadItemsReminders(count: number): Array<{ code: string; path: string; problem: string }> {
  if (!count) return [];
  const others = count === 1 ? "The other item was not looked up: send it" : `The ${count} other items were not looked up: send them`;
  return [
    {
      code: "ITEMS_NOT_LOOKED_UP",
      path: "items",
      problem: `\`cursor\` continues one earlier lookup, so only its next page was read. ${others} without \`cursor\``,
    },
  ];
}

/** The page of a list that `cursor` and `limit` ask for, with the cursor of the page after it. */
function pageOf<T>(
  list: readonly T[],
  args: Record<string, unknown>,
  most: number,
): { items: T[]; next: string | null } {
  const offset = typeof args.cursor === "string" ? decodeCursor(args.cursor) : 0;
  if (offset === null) {
    throw new McpToolError("INVALID_ARGUMENTS", {
      fields: [UNKNOWN_CURSOR],
    });
  }
  const end = offset + Math.min(typeof args.limit === "number" ? args.limit : 20, most);
  return { items: list.slice(offset, end), next: end < list.length ? encodeCursor(end) : null };
}

/** Records of one item that query_data_source gives when the call names no limit. */
const DEFAULT_RECORDS_LIMIT = 25;

function dataFindingId(question: string, paramsSha: string | null): string {
  const base = `d-${question.replace(".", "-")}`;
  return paramsSha ? `${base}-${paramsSha.slice(0, 12)}` : base;
}

function judgmentFindingId(question: string, param: string | null): string {
  return dataFindingId(question, param ? createHash("sha256").update(param).digest("hex") : null);
}

/** The records a query left with its finding, numbered when they are texts. */
function storedRecords(finding: StoredFinding): PostRecord[] {
  const records = finding.extra?.records;
  return Array.isArray(records) ? (records as PostRecord[]) : [];
}

/** Every post, comment and other text the data questions have returned for a site. */
function storedPosts(findings: readonly StoredFinding[]): PostRecord[] {
  return findings.filter((f) => hasTextRecords(f.question)).flatMap(storedRecords);
}

/** The links read for a site so far, from the lookups its findings keep. */
function linksReadIn(findings: readonly StoredFinding[], now: Date): LinkRead[] {
  return readLinks(
    findings.flatMap((f) => {
      if (f.question === COMPANY_POSTS_QUESTION) return collectedAccounts(f.value, storedRecords(f), f.asOf);
      const url = f.question === POSTS_QUESTION && (f.extra?.params as CanonicalParams | undefined)?.url;
      return url ? [linkRead(url, storedRecords(f), f.asOf)] : [];
    }),
    now,
  );
}

function presentFinding(f: StoredFinding, reg: Registry, now: Date): Record<string, unknown> {
  return {
    finding_id: f.findingId,
    version: f.version,
    question: f.question,
    param: f.param,
    level: f.level,
    status: f.status,
    claim_type: f.claimType,
    value: listedValue(f.question, f.value),
    statement: f.statement,
    evidence: f.evidenceNos,
    ...(f.subItems ? { sub_items: f.subItems } : {}),
    ...findingBackground(f.extra),
    fresh: findingIsFresh(reg, f, now),
    as_of: f.asOf,
    by: f.layer === "official" ? "official" : "you",
  };
}

/** How an answer came about, for readers who weigh it: the reasoning, where it was looked for, and why not. */
export function findingBackground(extra: Record<string, unknown> | null): Record<string, unknown> {
  return Object.fromEntries(
    ["derivation", "search_scope", "reason", "event_date"].flatMap((key) =>
      extra?.[key] === undefined || extra[key] === null ? [] : [[key, extra[key]]],
    ),
  );
}

function filteredReq(req: Requirement, only: Set<string> | null): Requirement {
  return only ? new Map([...req].filter(([id]) => only.has(id))) : req;
}

/** What readers of site research see of an automatic source; `empty` was looked up and has nothing. */
type AutoDataStatus = "ok" | "empty" | "failed" | "pending" | "not_applicable";
const AUTO_DATA_STATUS: Record<string, AutoDataStatus> = {
  ok: "ok",
  not_found: "empty",
  reused: "ok",
  not_applicable: "not_applicable",
  failed: "failed",
  cancelled: "failed",
  queued: "pending",
  fetching: "pending",
};

function newTaskId(): string {
  return `task_${randomUUID().replace(/-/g, "").slice(0, 26)}`;
}

// ---- Individual Tool Implementations ----

async function handlePlanTeardown(
  ports: CorePorts,
  reg: Registry,
  args: Record<string, unknown>,
): Promise<McpToolOutcome> {
  const site = requireSite(args.site);
  const hostCaps = args.host_capabilities as { browser: boolean; subagents: boolean };
  const open = await ports.siteResearch.findOpenPlan(site.host);
  const scoped = askedScope(
    reg,
    {
      mode: args.mode as string | undefined,
      focus: args.focus as string[] | undefined,
      forceRefreshQuestions: args.force_refresh_questions as string[] | undefined,
      startOver: args.start_over === true,
    },
    open,
  );
  if (!scoped.ok) throw new McpToolError("INVALID_ARGUMENTS", { fields: scoped.problems });
  if (ports.siteResearch.isSiteRestricted && (await ports.siteResearch.isSiteRestricted(site.host))) {
    throw new McpToolError("SITE_RESTRICTED");
  }

  const now = ports.clock.now();
  const [findings, onBoard, prices, balance, official] = await Promise.all([
    ports.siteResearch.getFindings(site.host),
    ports.siteResearch.isOnBoard ? ports.siteResearch.isOnBoard(site.host) : Promise.resolve(false),
    ports.billing.priceList(reg),
    ports.billing.balanceUnits(),
    ports.siteResearch.officialReportInfo
      ? ports.siteResearch.officialReportInfo(site.host)
      : Promise.resolve({ exists: false, purchased: false, published_at: null, price_credits: null }),
  ]);

  if (!onBoard) {
    const pre = await ports.dataFetcher.precheck(site);
    if (pre.verdict === "unreachable") throw new McpToolError("SITE_UNREACHABLE");
    if (pre.verdict === "restricted") throw new McpToolError("SITE_RESTRICTED");
  }

  const work = planWork(reg, { scope: scoped.scope, hostCaps, findings, open, prices, now });
  const { scopeReq, delta, quote, cards } = work;

  const range = capRangeUnits(quote);
  let maxUnits = range.max;
  if (args.max_credits !== undefined) {
    const asked = unitsFromCredits(Number(args.max_credits));
    if (asked < range.min || asked > range.max) {
      throw new McpToolError("MAX_CREDITS_OUT_OF_RANGE", {
        min_credits: credits(range.min),
        max_credits: credits(range.max),
      });
    }
    maxUnits = asked;
  }

  const skill = typeof args.skill_version === "string" ? args.skill_version : null;
  const { token, expiresAt } = await ports.billing.issuePlanToken(
    {
      host: site.host,
      scope: scoped.scope,
      replaces: open?.id ?? null,
      hostCaps,
      skillVersion: skill,
      quoteUnits: quote.totalUnits,
      reserveUnits: quote.autoUnits,
      maxUnits,
      pricesVersion: prices.version,
    },
    now,
  );

  const agentQuestions = agentQuestionCount(
    reg,
    mergeRequirements(delta.required, delta.background),
  );
  const effort = hostEffortTokens({ cards, mode: scoped.scope.mode });
  const effortTime = hostEffortMinutes({ cards, mode: scoped.scope.mode });

  const notices: McpNotice[] = [];
  const next: McpNextStep[] = [];
  if (!skill) {
    notices.push(notice("SKILL_NOT_INSTALLED"));
    next.push(nextStep("READ_TOOL_GUIDE", { tool: "plan_teardown" }), nextStep("INSTALL_SKILL"));
  } else if (isSkillOutdated(args.skill_version)) {
    notices.push(notice("SKILL_OUTDATED"));
  }
  if (official.purchased) notices.push(notice("OFFICIAL_REPORT_PURCHASED", "official_report"));
  else if (official.exists) notices.push(notice("OFFICIAL_REPORT_AVAILABLE", "official_report"));
  if (official.exists) next.push(nextStep("READ_OFFICIAL_REPORT", { site: site.host }));
  if (open) notices.push(notice("UNFINISHED_TEARDOWN", "unfinished"));
  if (scopeReq.handsOn === "skipped_no_browser") {
    notices.push(notice("HANDS_ON_SKIPPED", "scope.hands_on"));
  }
  if (delta.background.size) {
    notices.push(notice("BACKGROUND_QUESTIONS_ADDED", "scope.background"));
  }
  if (isLongWithoutSubagents(cards, hostCaps)) {
    notices.push(notice("LONG_RUN_WITHOUT_SUBAGENTS", "host_effort"));
  }
  // Confirming ends the unfinished teardown, so that one is asked about whatever this one costs
  const confirmStep = open
    ? "ASK_ABOUT_UNFINISHED"
    : quote.totalUnits === 0
      ? "CONFIRM_FREE_PLAN"
      : "CONFIRM_AFTER_USER_AGREES";
  next.push(nextStep(confirmStep, { action: "confirm" }));

  return okOutcome(
    {
      site: site.host,
      on_board: onBoard,
      scope: {
        mode: scoped.scope.mode,
        focus: scoped.scope.focus,
        questions: scopeReq.required.size,
        to_research: delta.required.size,
        reused: delta.reused.length,
        background: delta.background.size,
        hands_on: scopeReq.handsOn,
      },
      cards_preview: cards.map((c) => ({
        card: c.card,
        title: c.title,
        question_count: c.questions.length,
        runner: c.runner,
        step: c.step,
      })),
      auto_fetched_on_confirm: quote.auto.map((a) => presentAutoSource(a, credits)),
      agent_triggered_sources: quote.onDemand.map((o) => ({
        question: o.question,
        needs: o.needs,
        after: o.after,
        quote_items: o.quoteItems,
        credits_per_item: credits(o.unitsPerItem),
      })),
      judgments: quote.judgments.map((j) => ({
        judgment: j.judgment,
        level: LEVEL_NAME[j.level],
        credits: credits(j.units),
        reused: j.reused,
      })),
      quote: {
        credits: credits(quote.totalUnits),
        reserve_on_confirm: credits(quote.autoUnits),
        max_credits: credits(maxUnits),
        max_credits_min: credits(range.min),
        max_credits_max: credits(range.max),
        balance_credits: credits(balance),
        enough_balance: balance >= quote.totalUnits,
      },
      host_effort: {
        questions: agentQuestions,
        tokens_low: effort.low,
        tokens_high: effort.high,
        minutes_low: effortTime.low,
        minutes_high: effortTime.high,
      },
      ...(open ? { unfinished: unfinishedTeardown(reg, open, work, { findings, now }) } : {}),
      official_report: official,
      plan_token: token,
      plan_token_expires_at: expiresAt.toISOString(),
    },
    { notices, next },
  );
}

/**
 * What a plan for this scope has to do and what it costs, with what is known about the site by now.
 * A quote and the plan made from it both come from here.
 */
function planWork(
  reg: Registry,
  input: {
    scope: PlanScope;
    hostCaps: HostCaps;
    findings: readonly StoredFinding[];
    /** The site's open plan, which the new one takes over from. */
    open: StoredPlan | null;
    prices: PriceList;
    now: Date;
  },
) {
  const { scope, hostCaps, open, prices, now } = input;
  const findings = input.findings.filter((f) => f.state === "valid");
  const coverage = coverageOf(reg, findings, now);
  const scopeReq = scopeRequirement(reg, scope, hostCaps);
  const unfinished = open && { id: open.id, lookUpAgain: open.scope.force_refresh_questions };
  const lookUpAgain = questionsToLookUpAgain(reg, scope, scopeReq, unfinished, findings);
  const asked = itemsAnswered(reg, unfinished ? countedFindings(findings, unfinished) : findings, now);
  const quoteFor = (again: readonly string[]) => {
    const delta = planDelta(reg, scopeReq, (q) => coverage.level(q), { forceRefreshQuestions: again });
    return {
      delta,
      quote: quotePlan(reg, scopeReq, delta, prices, undefined, scope.mode, asked),
      cards: planCards(reg, delta, hostCaps),
    };
  };
  return { scope, scopeReq, lookUpAgain, quoteFor, ...quoteFor(lookUpAgain) };
}

/** The unfinished teardown as a quote for the same site describes it. */
function unfinishedTeardown(
  reg: Registry,
  open: StoredPlan,
  work: ReturnType<typeof planWork>,
  { findings, now }: { findings: readonly StoredFinding[]; now: Date },
): Record<string, unknown> {
  const { scope, scopeReq } = work;
  const everything = work.quoteFor([...scopeReq.required.keys(), ...scopeReq.background.keys()]);
  return presentUnfinished(
    {
      mode: open.mode,
      focus: open.focus,
      required: open.scope.required,
      startedAt: new Date(open.createdAt),
      lastActiveAt: new Date(open.lastActiveAt),
    },
    {
      coverage: coverageOf(reg, planFindings(open, findings.filter((f) => f.state === "valid")), now),
      spentCredits: credits(open.spentUnits),
      startOver: {
        credits: credits(everything.quote.totalUnits),
        maxCredits: credits(capRangeUnits(everything.quote).max),
        minutes: hostEffortMinutes({ cards: everything.cards, mode: scope.mode }),
      },
      now,
    },
  );
}

/** Why a quote cannot be confirmed any more, with the link to the report when there is one. */
async function teardownElsewhere(
  ports: CorePorts,
  state: "running" | "finished",
  finished: StoredPlan | null,
): Promise<McpToolError> {
  const saved = state === "finished" && finished ? await ports.siteResearch.findTeardownByPlan(finished.id) : null;
  return new McpToolError("TEARDOWN_ELSEWHERE", {
    state,
    ...(saved ? { url: teardownUrl(ports, saved.id, saved.host) } : {}),
  });
}

const teardownUrl = (ports: CorePorts, id: string, host: string): string =>
  ports.siteResearch.teardownUrl?.(id, host) ?? `http://127.0.0.1:3478/teardowns/${id}`;

const IN_FLIGHT_CONFIRMS = new WeakMap<CorePorts, Map<string, Promise<McpToolOutcome>>>();

function getInFlightConfirms(ports: CorePorts): Map<string, Promise<McpToolOutcome>> {
  let map = IN_FLIGHT_CONFIRMS.get(ports);
  if (!map) {
    map = new Map();
    IN_FLIGHT_CONFIRMS.set(ports, map);
  }
  return map;
}

function outcomeFromExistingPlan(existing: StoredPlan): McpToolOutcome | null {
  if (!isOpenPlanStatus(existing.status)) throw planEnded(existing);
  if (existing.confirmResponse) {
    return okOutcome(existing.confirmResponse, { notices: [notice("CACHED_RESULT")] });
  }
  return null;
}

async function handleConfirmTeardownPlan(
  ports: CorePorts,
  reg: Registry,
  args: Record<string, unknown>,
): Promise<McpToolOutcome> {
  const { action } = args;
  const now = ports.clock.now();

  const argProblems = confirmPlanProblems(args);
  if (argProblems.length) {
    throw new McpToolError("INVALID_ARGUMENTS", { fields: argProblems });
  }

  if (action === "complete") {
    const planId = String(args.plan_id);
    const plan = await ports.siteResearch.findPlanById(planId);
    if (!plan) throw new McpToolError("PLAN_NOT_FOUND", { plan_id: planId });
    if (plan.status === "completed") {
      return okOutcome(
        {
          status: "completed",
          plan_id: plan.id,
          spent_credits: credits(plan.spentUnits),
          released_credits: 0,
        },
        { notices: [notice("CACHED_RESULT")] },
      );
    }
    if (!isOpenPlanStatus(plan.status)) throw planEnded(plan);
    if (
      plan.status === "collecting" ||
      (plan.status === "awaiting_budget" && plan.collectionFinishedAt === null)
    ) {
      throw new McpToolError("INVALID_ARGUMENTS", {
        fields: [
          {
            path: "plan_id",
            problem:
              "data collection for this plan is still running; wait for it to finish (get_task_result), then complete",
          },
        ],
      });
    }
    const nextState = nextPlanStatus(plan.status, { type: "complete" });
    if (!nextState.ok) throw planEnded(plan);
    const released = Math.max(0, plan.reservedUnits - plan.spentUnits);
    if (released > 0) await ports.billing.release(plan.id, released);
    await ports.siteResearch.updatePlan(plan.id, {
      status: nextState.status,
      reservedUnits: 0,
      closedAt: now.toISOString(),
    });
    return okOutcome({
      status: "completed",
      plan_id: plan.id,
      spent_credits: credits(plan.spentUnits),
      released_credits: credits(released),
    });
  }

  if (action === "cancel") {
    const planId = String(args.plan_id ?? "");
    const plan = await ports.siteResearch.findPlanById(planId);
    if (!plan) throw new McpToolError("PLAN_NOT_FOUND", { plan_id: planId });
    const nextState = nextPlanStatus(plan.status, { type: "cancel" });
    if (!nextState.ok) throw planEnded(plan);
    const released = Math.max(0, plan.reservedUnits - plan.spentUnits);
    if (released > 0) await ports.billing.release(plan.id, released);
    await ports.siteResearch.updatePlan(plan.id, {
      status: nextState.status,
      reservedUnits: plan.spentUnits,
      closedAt: now.toISOString(),
    });
    return okOutcome({
      status: "cancelled",
      plan_id: plan.id,
      spent_credits: credits(plan.spentUnits),
      released_credits: credits(released),
    });
  }

  if (action === "raise_cap") {
    const planId = String(args.plan_id ?? "");
    const code = String(args.confirm_code ?? "");
    const plan = await ports.siteResearch.findPlanById(planId);
    if (!plan) throw new McpToolError("PLAN_NOT_FOUND", { plan_id: planId });
    if (!isOpenPlanStatus(plan.status)) throw planEnded(plan);
    const verified = await ports.billing.verifyCapCode(plan.id, code, now);
    if (!verified.ok) throw new McpToolError("CONFIRM_CODE_INVALID");
    const nextState = nextPlanStatus(plan.status, {
      type: "cap_raised",
      collectionDone: plan.collectionFinishedAt !== null,
    });
    const status = nextState.ok ? nextState.status : plan.status;
    await ports.siteResearch.updatePlan(plan.id, { maxUnits: verified.newMaxUnits, status });
    const balance = await ports.billing.balanceUnits();
    return okOutcome({
      status: "cap_raised",
      plan_id: plan.id,
      spent_credits: credits(plan.spentUnits),
      max_credits: credits(verified.newMaxUnits),
      balance_credits: credits(balance),
    });
  }

  const token = String(args.plan_token ?? "");
  const verified = await ports.billing.verifyPlanToken(token, now);
  if (!verified.ok) throw new McpToolError(verified.code);
  const payload = verified.payload;

  const inFlightMap = getInFlightConfirms(ports);
  const inFlight = inFlightMap.get(payload.jti);
  if (inFlight) {
    await inFlight.catch(() => undefined);
    const settled = await ports.siteResearch.findPlanByJti(payload.jti);
    if (settled) {
      const replay = outcomeFromExistingPlan(settled);
      if (replay) return replay;
    }
  }

  const runConfirm = (async () => {
    const existingByJti = await ports.siteResearch.findPlanByJti(payload.jti);
    if (existingByJti) {
      const replay = outcomeFromExistingPlan(existingByJti);
      if (replay) return replay;
    }
    return executeConfirmPlan(ports, reg, args, payload, now);
  })();
  inFlightMap.set(payload.jti, runConfirm);
  try {
    return await runConfirm;
  } finally {
    if (inFlightMap.get(payload.jti) === runConfirm) {
      inFlightMap.delete(payload.jti);
    }
  }
}

async function executeConfirmPlan(
  ports: CorePorts,
  reg: Registry,
  args: Record<string, unknown>,
  payload: PlanTokenPayload,
  now: Date,
): Promise<McpToolOutcome> {
  if (ports.siteResearch.isSiteRestricted && (await ports.siteResearch.isSiteRestricted(payload.host))) {
    throw new McpToolError("SITE_RESTRICTED");
  }

  const scoped = normalizeScope(reg, {
    mode: payload.scope.mode ?? undefined,
    focus: payload.scope.focus,
    forceRefreshQuestions: payload.scope.forceRefreshQuestions,
    startOver: payload.scope.startOver,
  });
  if (!scoped.ok) throw new McpToolError("INVALID_ARGUMENTS", { fields: scoped.problems });

  // Data the open plan is bringing in right now is here soon: wait for it, so nothing is fetched twice
  const collecting = await ports.siteResearch.findOpenPlan(payload.host);
  if (collecting) await getInFlightConfirms(ports).get(collecting.tokenJti)?.catch(() => undefined);
  const [named, open] = await Promise.all([
    payload.replaces ? ports.siteResearch.findPlanById(payload.replaces) : null,
    ports.siteResearch.findOpenPlan(payload.host),
  ]);
  const changed = changedSinceQuote(scoped.scope, named, open);
  if (changed) throw await teardownElsewhere(ports, changed, named);

  const [findings, prices, balance] = await Promise.all([
    ports.siteResearch.getFindings(payload.host),
    ports.billing.priceList(reg),
    ports.billing.balanceUnits(),
  ]);
  const { scopeReq, delta, quote, cards, lookUpAgain } = planWork(reg, {
    scope: scoped.scope,
    hostCaps: payload.hostCaps,
    findings,
    open,
    prices,
    now,
  });

  // The user has to be asked again, with every amount: a new quote gives them, this error only the price
  if (quote.totalUnits > payload.quoteUnits) {
    throw new McpToolError(
      "QUOTE_CHANGED",
      { quoted_credits: credits(payload.quoteUnits), new_credits: credits(quote.totalUnits) },
      [nextStep("REPLAN", { site: payload.host })],
    );
  }

  const range = capRangeUnits(quote);
  let maxUnits = Math.min(payload.maxUnits, range.max);
  if (args.max_credits !== undefined) {
    const asked = unitsFromCredits(Number(args.max_credits));
    if (asked < range.min || asked > maxUnits) {
      throw new McpToolError("MAX_CREDITS_OUT_OF_RANGE", {
        min_credits: credits(range.min),
        max_credits: credits(maxUnits),
      });
    }
    maxUnits = asked;
  }

  if (balance < quote.autoUnits) {
    throw new McpToolError("INSUFFICIENT_CREDITS", {
      required_credits: credits(quote.autoUnits),
      balance_credits: credits(balance),
    });
  }

  const planId = randomUUID();
  const taskId = newTaskId();
  if (quote.autoUnits > 0) await ports.billing.reserve(planId, quote.autoUnits);

  const responseValue: Record<string, unknown> = {
    status: "collecting",
    plan_id: planId,
    site: payload.host,
    mode: scoped.scope.mode,
    task_id: taskId,
    retry_after_seconds: 1,
    eta_seconds: 5,
    to_research: delta.required.size,
    cards: cards.map(presentCard),
    agent_triggered_sources: quote.onDemand.map((o) => ({
      question: o.question,
      needs: o.needs,
      after: o.after,
      quote_items: o.quoteItems,
      credits_per_item: credits(o.unitsPerItem),
    })),
    reserved_credits: credits(quote.autoUnits),
    max_credits: credits(maxUnits),
    balance_credits: credits(Math.max(0, balance - quote.autoUnits)),
  };

  const plan: StoredPlan = {
    id: planId,
    host: payload.host,
    tokenJti: payload.jti,
    status: "collecting",
    mode: scoped.scope.mode,
    focus: scoped.scope.focus,
    hostCaps: payload.hostCaps,
    skillVersion: payload.skillVersion,
    registryVersion: reg.version,
    pricesVersion: prices.version,
    quoteUnits: quote.totalUnits,
    reservedUnits: quote.autoUnits,
    maxUnits,
    spentUnits: 0,
    scope: {
      required: levelsRecord(scopeReq.required),
      background: levelsRecord(scopeReq.background),
      not_tested: levelsRecord(scopeReq.notTested),
      cards,
      ...(lookUpAgain.length ? { force_refresh_questions: lookUpAgain } : {}),
      notes: open && !scoped.scope.startOver ? notesTakenOver(open.scope.notes) : [],
    },
    taskId,
    confirmResponse: responseValue,
    collectionFinishedAt: null,
    lastActiveAt: now.toISOString(),
    createdAt: now.toISOString(),
    closedAt: null,
  };
  let created: boolean;
  try {
    created = await ports.siteResearch.createPlan(plan, { replaces: open?.id ?? null });
  } catch (err) {
    // Handle cross-process races where another caller persisted the same token_jti first.
    const raced = await ports.siteResearch.findPlanByJti(payload.jti);
    if (raced) {
      if (quote.autoUnits > 0) await ports.billing.release(planId, quote.autoUnits);
      const replay = outcomeFromExistingPlan(raced);
      if (replay) return replay;
    }
    throw err;
  }
  if (!created) {
    if (quote.autoUnits > 0) await ports.billing.release(planId, quote.autoUnits);
    const [then, now] = await Promise.all([
      named && ports.siteResearch.findPlanById(named.id),
      ports.siteResearch.findOpenPlan(payload.host),
    ]);
    throw await teardownElsewhere(ports, changedSinceQuote(scoped.scope, then, now) ?? "running", then);
  }
  const unspent = open ? Math.max(0, open.reservedUnits - open.spentUnits) : 0;
  if (unspent > 0) await ports.billing.release(open!.id, unspent);

  const planSources: StoredPlanSource[] = quote.auto.map((a) => ({
    planId,
    question: a.question,
    priceUnits: a.units,
    status: a.reused ? "reused" : "queued",
    asOf: null,
    error: null,
  }));
  await ports.siteResearch.upsertPlanSources(planId, planSources);

  // Run automatic source collection and finalize task state cleanly.
  const toCollect = quote.auto.filter((a) => !a.reused).map((a) => a.question);
  const site = requireSite(payload.host);
  const asOfToday = now.toISOString().slice(0, 10);
  // One entry per automatic source, in the shape the contract gives for the finished task. A failed
  // source carries the reason in `note`, the same text get_site_research shows for it.
  const collected = new Map<string, CollectedSource>();
  for (const src of planSources) {
    if (src.status === "reused") collected.set(src.question, collectedEntry(src.question, "reused"));
  }
  try {
    const batch = await ports.dataFetcher.collectAuto(site, toCollect);
    const current = await ports.siteResearch.findPlanById(planId);
    if (current?.status === "replaced") {
      // The user went on in another conversation meanwhile. The plan made there fetches its own data,
      // so what came back here is dropped rather than recorded a second time.
      const ended = planEnded(current);
      await ports.siteResearch.saveTask({
        id: taskId,
        tool: "confirm_teardown_plan",
        status: "failed",
        error: { code: ended.code, retryable: false, message: mcpErrorEntry(ended.code).message, data: ended.data },
        createdAt: now.toISOString(),
      });
      return ended.toOutcome();
    }
    if (batch.admissionRejected) {
      if (quote.autoUnits > 0) await ports.billing.release(planId, quote.autoUnits);
      await ports.siteResearch.updatePlan(planId, {
        status: "not_accepted",
        reservedUnits: 0,
        closedAt: ports.clock.now().toISOString(),
      });
      await ports.siteResearch.saveTask({
        id: taskId,
        tool: "confirm_teardown_plan",
        status: "failed",
        error: {
          code: "SITE_NOT_ACCEPTED",
          retryable: false,
          message: batch.admissionRejected,
        },
        createdAt: now.toISOString(),
      });
    } else {
      let spent = 0;
      const byQ = new Map(batch.items.map((item) => [item.question, item]));
      for (const src of planSources) {
        if (src.status === "reused") continue;
        const item = byQ.get(src.question);
        if (!item || item.status === "failed") {
          const note = failedSourceNote(reg, src.question, item);
          await ports.siteResearch.updatePlanSource(planId, src.question, { status: "failed", error: note });
          collected.set(src.question, collectedEntry(src.question, "failed", { note }));
          continue;
        }
        const booked = await bookCollected(
          ports,
          reg,
          { id: planId, host: payload.host },
          { ...item, status: item.status },
          asOfToday,
        );
        const charged = isPaidFor(item) ? src.priceUnits : 0;
        spent += charged;
        // A source that answered "nothing found" still ran: the finding records not_found.
        collected.set(
          src.question,
          collectedEntry(src.question, item.status === "not_applicable" ? "not_applicable" : "ok", {
            units: charged,
            evidenceId: booked.evidenceNos[0] ?? null,
            note: item.note,
          }),
        );
      }
      const released = Math.max(0, quote.autoUnits - spent);
      if (released > 0) await ports.billing.release(planId, released);
      const finishedAt = ports.clock.now().toISOString();
      await ports.siteResearch.updatePlan(planId, {
        status: "active",
        spentUnits: spent,
        reservedUnits: 0,
        collectionFinishedAt: finishedAt,
      });
      await ports.siteResearch.saveTask({
        id: taskId,
        tool: "confirm_teardown_plan",
        status: "done",
        result: {
          plan_id: planId,
          admission: { accepted: true, reason: null },
          collected: planSources.map((src) => collected.get(src.question)!),
          charged_credits: credits(spent),
          released_credits: credits(released),
        },
        createdAt: now.toISOString(),
      });
    }
  } catch (error) {
    if (quote.autoUnits > 0) await ports.billing.release(planId, quote.autoUnits);
    // Sources the collection never reached are failed with the reason, so they read as gaps.
    const reason = error instanceof Error ? error.message : String(error);
    for (const src of planSources) {
      if (collected.has(src.question)) continue;
      const note = failedSourceNote(reg, src.question, { error: reason });
      await ports.siteResearch.updatePlanSource(planId, src.question, { status: "failed", error: note });
      collected.set(src.question, collectedEntry(src.question, "failed", { note }));
    }
    await ports.siteResearch.updatePlan(planId, {
      status: "active",
      reservedUnits: 0,
      collectionFinishedAt: ports.clock.now().toISOString(),
    });
    await ports.siteResearch.saveTask({
      id: taskId,
      tool: "confirm_teardown_plan",
      status: "done",
      result: {
        plan_id: planId,
        admission: { accepted: true, reason: null },
        collected: planSources.map((src) => collected.get(src.question)!),
        charged_credits: 0,
        released_credits: credits(quote.autoUnits),
      },
      createdAt: now.toISOString(),
    });
  }

  const next: McpNextStep[] = [nextStep("CHECK_TASK", { task_id: taskId })];
  if (cards.length) {
    next.push(nextStep("DISPATCH_CARDS", { site: payload.host, plan_id: planId }));
  }
  return okOutcome(responseValue, { next });
}

/** Why an automatic source has no answer, and how to have it fetched again where that can help. */
function failedSourceNote(
  reg: Registry,
  question: string,
  item: Pick<CollectedSourceItem, "error" | "final"> | undefined,
): string {
  const reason = (item?.error ?? "The source could not be reached").replace(/[.\s]*$/, ".");
  return item?.final || !canRetry(reg, question) ? reason : `${reason} ${retryHint(question)}`;
}

/** An answer the source gave, "nothing found" included, is paid for; one that does not apply or did not come is not. */
const isPaidFor = (item: Pick<CollectedSourceItem, "status">): boolean =>
  item.status === "ok" || item.status === "not_found";

/** Stores what an automatic source brought: its evidence, its data block, the finding and how the source fared. */
async function bookCollected(
  ports: CorePorts,
  reg: Registry,
  plan: Pick<StoredPlan, "id" | "host">,
  item: CollectedSourceItem & { status: Exclude<CollectedSourceItem["status"], "failed"> },
  asOfToday: string,
): Promise<StoredFinding> {
  const evRows = item.evidence?.length
    ? await ports.siteResearch.storeEvidence(plan.host, item.evidence)
    : [];
  if (item.panel) {
    await ports.siteResearch.savePanel(plan.host, item.panel.block, {
      data: item.panel.data,
      refs: evRows.map((e) => e.no),
    });
  }
  if (item.visit) {
    await ports.siteResearch.savePanel(plan.host, SITE_VISIT_PANEL, { data: item.visit, refs: [] });
  }
  const texts = hasTextRecords(item.question) && !!item.records?.length;
  const finding = await ports.siteResearch.writeFinding(plan.host, {
    layer: "private",
    findingId: dataFindingId(item.question, null),
    question: item.question,
    param: null,
    level: "quick",
    status: item.status === "ok" ? "supported" : item.status,
    state: "valid",
    claimType: item.status === "ok" ? (item.claimType ?? "verified") : null,
    value: item.status === "ok" ? (item.value ?? null) : null,
    statement: item.statement ?? `${item.question}: ${item.status}`,
    subItems: null,
    extra:
      item.asOf || texts
        ? {
            ...(item.asOf ? { data_as_of: item.asOf } : {}),
            ...(texts ? { records: item.records } : {}),
          }
        : null,
    evidenceNos: evRows.map((e) => e.no),
    source: "local",
    planId: plan.id,
    assignmentId: null,
    asOf: asOfToday,
    registryVersion: reg.version,
  });
  await ports.siteResearch.updatePlanSource(plan.id, item.question, {
    status: item.status,
    asOf: asOfToday,
    error: item.note ?? null,
  });
  return finding;
}

/** One automatic source in the finished collection task, as the contract gives it. */
interface CollectedSource {
  question: string;
  status: "ok" | "reused" | "failed" | "not_applicable";
  charged_credits: number;
  evidence_id: string | null;
  note?: string;
}

function collectedEntry(
  question: string,
  status: CollectedSource["status"],
  options: { units?: number; evidenceId?: string | null; note?: string } = {},
): CollectedSource {
  return {
    question,
    status,
    charged_credits: credits(options.units ?? 0),
    evidence_id: options.evidenceId ?? null,
    ...(options.note ? { note: options.note } : {}),
  };
}

/**
 * The data blocks that have something to draw for a site, in the order of the registry. What is
 * listed for whoever writes the report is what saving it accepts.
 */
async function drawableBlocks(
  ports: CorePorts,
  reg: Registry,
  host: string,
): Promise<Map<string, { panel: BlockData; summary: string }>> {
  const panels = await ports.siteResearch.getPanels(host);
  const blocks = new Map<string, { panel: BlockData; summary: string }>();
  for (const block of Object.keys(reg.raw.blocks ?? {})) {
    const panel = Object.hasOwn(panels, block) ? panels[block] : undefined;
    const summary = panel ? ports.figures.blockSummary(block, panel.data) : null;
    if (panel && summary !== null) blocks.set(block, { panel, summary });
  }
  return blocks;
}

async function handleGetSiteResearch(
  ports: CorePorts,
  reg: Registry,
  args: Record<string, unknown>,
): Promise<McpToolOutcome> {
  const site = requireSite(args.site);
  const now = ports.clock.now();
  let plan: StoredPlan | null = null;
  if (typeof args.plan_id === "string") {
    plan = await ports.siteResearch.findPlanById(args.plan_id);
    if (!plan || plan.host !== site.host) {
      throw new McpToolError("PLAN_NOT_FOUND", { plan_id: args.plan_id.slice(0, 64) });
    }
    if (plan.status === "replaced") throw planEnded(plan);
  } else {
    plan = await ports.siteResearch.findOpenPlan(site.host);
  }
  const findings = (await ports.siteResearch.getFindings(site.host)).filter((f) => f.state === "valid");
  const counted = plan ? planFindings(plan, findings) : findings;
  const coverage = coverageOf(reg, counted, now);
  const filter = readFilter(args);
  const { only, unknown } = askedQuestions(reg, filter);
  if (unknown.length && !only!.size) throw new McpToolError("INVALID_ARGUMENTS", { fields: unknown });
  const planTarget = plan ? requirementFrom(plan.scope.required) : null;
  const target = filteredReq(
    planTarget ?? closeRequirement(reg, viewRequirement(reg, "complete")),
    only,
  );
  const notTested = plan ? filteredReq(requirementFrom(plan.scope.not_tested), only) : new Map();

  const notServed = plan ? await serverFailures(ports, reg, plan) : () => false;
  const gaps = requirementGaps(target, coverage, notServed);
  const { answered, missing, failed, expired } = gaps;
  const planGaps = planTarget && only ? requirementGaps(planTarget, coverage, notServed) : gaps;

  const sources = plan ? await ports.siteResearch.getPlanSources(plan.id) : [];
  const shownSources = sources.filter((s) => !only || only.has(s.question));
  const autoDataStatus = ({ question, status }: StoredPlanSource): AutoDataStatus => {
    const shown = AUTO_DATA_STATUS[status] ?? "failed";
    // An answer kept from an earlier plan may be that there is nothing
    const kept = status === "reused" ? findings.filter((f) => f.question === question) : [];
    return kept.length && kept.every((f) => f.status === "not_found") ? "empty" : shown;
  };
  // The overview and a card carry the automatic data themselves, next to the answers it belongs with,
  // and a list of evidence has no use for it.
  const detail = askedDetail(args);
  const listsSources = !["overview", "card", "evidence"].includes(detail);

  const listsEvidence = detail === "evidence";
  const value: Record<string, unknown> = {
    site: site.host,
    plan: plan
      ? {
          plan_id: plan.id,
          status: plan.status,
          mode: plan.mode,
          spent_credits: credits(plan.spentUnits),
          reserved_credits: credits(plan.reservedUnits),
          max_credits: credits(plan.maxUnits),
          collection: {
            done: sources.filter((s) =>
              ["ok", "empty", "not_applicable"].includes(autoDataStatus(s)),
            ).length,
            failed: sources.filter((s) => autoDataStatus(s) === "failed").length,
            pending: sources.filter((s) => autoDataStatus(s) === "pending").length,
          },
        }
      : null,
    coverage: {
      required: target.size,
      answered,
      missing: refsOf(reg, missing),
      failed: refsOf(reg, failed),
      expired: refsOf(reg, expired),
      not_tested: refsOf(reg, notTested),
    },
    ...(listsSources
      ? {
          auto_data: [...shownSources]
            .sort((a, b) => reg.questions.get(a.question)!.order - reg.questions.get(b.question)!.order)
            .map((s) => {
              const status = autoDataStatus(s);
              return {
                question: s.question,
                status,
                as_of: s.asOf,
                // Why a source has no data, or lacks part of it, such as which provider key would supply it.
                ...(s.error && status !== "pending" ? { note: s.error } : {}),
              };
            }),
          available_blocks: [...(await drawableBlocks(ports, reg, site.host))].map(
            ([block, { summary }]) => ({ block, summary }),
          ),
        }
      : {}),
    next_cursor: null,
  };

  const warnings: DraftProblem[] = unknownQuestionReminders(unknown);
  if (detail === "findings" || listsEvidence) {
    const { list, searches } = findingsToRead(reg, findings, filter, plan?.mode ?? null);
    const named = listsEvidence ? askedEvidence(args) : null;
    if (named) {
      // By name, each comes with all of its text
      const own = new Map(
        (await ports.siteResearch.getEvidence(site.host)).flatMap((e) => (e.layer === "private" ? [[e.no, e] as const] : [])),
      );
      const unknown = unknownEvidence(named, new Set(own.keys()));
      if (unknown.length === named.length) throw new McpToolError("INVALID_ARGUMENTS", { fields: unknown });
      warnings.push(...unknownEvidenceReminders(unknown));
      value.evidence = named.flatMap((no) => {
        const e = own.get(no);
        return e ? [evidenceDetail(e.no, { ...e.line, kind: e.kind, url: e.url }, { whole: true })] : [];
      });
    } else if (listsEvidence) {
      // Asked for some questions only, the evidence is what their answers rest on
      const behind = new Set(
        [...list, ...searches].flatMap((f) => [...f.evidenceNos, ...(f.subItems ?? []).flatMap((s) => s.evidence ?? [])]),
      );
      const own = (await ports.siteResearch.getEvidence(site.host))
        .filter((e) => e.layer === "private" && (!only || behind.has(e.no)))
        .sort((a, b) => Number(a.no.slice(1)) - Number(b.no.slice(1)));
      const page = pageOf(own, args, 100);
      value.evidence = page.items.map((e) =>
        evidenceDetail(e.no, { ...e.line, kind: e.kind, url: e.url }),
      );
      value.next_cursor = page.next;
    } else {
      const page = pageOf(list, args, 50);
      value.findings = page.items.map((f) => presentFinding(f, reg, now));
      value.next_cursor = page.next;
      if (args.cursor === undefined) warnings.push(...searchesReminders(searches.length));
    }
  }
  if (warnings.length) value.warnings = warnings;
  if (detail === "overview" || detail === "card") {
    if (!plan) {
      throw new McpToolError("INVALID_ARGUMENTS", {
        fields: [{ path: "plan_id", problem: `needed for detail ${detail}: no teardown of this site is open` }],
      });
    }
    const board = {
      plan,
      findings: counted,
      coverage,
      sources,
      notes: foldNotes(plan.scope.notes),
      now,
    };
    if (detail === "overview") {
      value.overview = planOverview(ports, reg, board, { only, since: readMark(args.since) });
    } else {
      const card = await cardPack(ports, reg, board, args, only);
      value.card = card;
      if (!args.plan_id) return okOutcome(value);
      if (isOpenPlanStatus(plan.status)) await noteCardOpened(ports, reg, plan, args.card, only);
      // A card's own next step is its research; the plan's next steps belong to the main agent.
      const evidence = cardEvidenceArgs(reg, card, { site: site.host, planId: plan.id });
      return okOutcome(value, evidence ? { next: [nextStep("READ_CARD_EVIDENCE", evidence)] } : {});
    }
  }

  const next: McpNextStep[] = [];
  // Found by the site alone, the plan may be another conversation's: it is shown, not handed on
  if (!args.plan_id) return okOutcome(value);
  const overview = value.overview as Record<string, unknown> | undefined;
  if (plan && isOpenPlanStatus(plan.status) && overview) {
    if ((overview.ready_cards as string[]).length) {
      // The overview names the cards; these are the arguments every one of them starts with
      next.push(nextStep("DISPATCH_CARDS", { site: site.host, plan_id: plan.id }));
    }
    const later = nextOverviewArgs(overview, { site: site.host, planId: plan.id });
    if (later) next.push(nextStep("READ_WHAT_CHANGED", later));
  }
  if (plan) {
    if (plan.status === "collecting" && plan.taskId) {
      next.push(nextStep("CHECK_TASK", { task_id: plan.taskId }));
    }
    if (isOpenPlanStatus(plan.status)) {
      const isHostAnswerable = (id: string) => {
        const q = reg.questions.get(id);
        return !!q && AGENT_KINDS.has(q.kind);
      };
      const isOnDemandData = (id: string) => {
        const q = reg.questions.get(id);
        return !!q && q.kind === "data" && q.fetchMode === "on_demand";
      };
      if ([...missing.keys(), ...expired.keys()].some(isHostAnswerable)) {
        next.push(nextStep("RECORD_MISSING_QUESTIONS", { plan_id: plan.id }));
      }
      const inputsRequired = !ports.judgmentRunner.unjudgedOnly;
      const pending = new Set(sources.filter((s) => autoDataStatus(s) === "pending").map((s) => s.question));
      const planOpen = [...planGaps.missing.keys(), ...planGaps.expired.keys()];
      // A runner that reads no inputs could run at once; it is suggested once the plan's research
      // and hands-on questions are recorded, the order the skill follows.
      const researchOpen = planOpen.some((id) => {
        const kind = reg.questions.get(id)?.kind;
        return kind === "research" || kind === "hands-on";
      });
      const suggestJudgments = inputsRequired || !researchOpen;
      const readyJ = judgmentsReadyToRun(reg, plan.scope.required, coverage, only, { pending, inputsRequired });
      const runnableReady: typeof readyJ = [];
      for (const item of readyJ) {
        const runs = await ports.siteResearch.countJudgmentRuns(plan.id, item.unit);
        if (runs.succeeded < JUDGMENT_RUNS_LIMIT && runs.failed < JUDGMENT_FAILURES_LIMIT) {
          runnableReady.push(item);
          if (suggestJudgments) {
            next.push(
              nextStep("RUN_JUDGMENT", {
                plan_id: plan.id,
                judgment: item.unit,
                level: LEVEL_NAME[item.level],
              }),
            );
          }
        }
      }
      let hasPlanReadyJudgments = runnableReady.length > 0;
      if (!hasPlanReadyJudgments && only) {
        for (const item of judgmentsReadyToRun(reg, plan.scope.required, coverage, null, { pending, inputsRequired })) {
          const runs = await ports.siteResearch.countJudgmentRuns(plan.id, item.unit);
          if (runs.succeeded < JUDGMENT_RUNS_LIMIT && runs.failed < JUDGMENT_FAILURES_LIMIT) {
            hasPlanReadyJudgments = true;
            break;
          }
        }
      }
      const answerable = await answerableData(ports, reg, planOpen);
      const hasPending =
        hasPlanReadyJudgments ||
        planOpen.some((id) => isHostAnswerable(id) || (isOnDemandData(id) && answerable(id)));
      if (plan.collectionFinishedAt !== null && !hasPending) {
        if (plan.mode === null) {
          next.push(nextStep("COMPLETE_PLAN", { action: "complete", plan_id: plan.id }));
        } else {
          next.push(nextStep("WRITE_FIGURES_FIRST", { plan_id: plan.id }));
        }
      }
    } else if (missing.size || failed.size || expired.size) {
      // A new plan helps only when something could answer a gap: data that no source or key can
      // supply stays missing however often the site is planned again.
      const open = [...missing.keys(), ...failed.keys(), ...expired.keys()];
      const answerable = await answerableData(ports, reg, open);
      if (open.some((id) => reg.questions.get(id)?.kind !== "data" || answerable(id))) {
        next.push(nextStep("REPLAN", { site: site.host }));
      }
    }
  }
  return okOutcome(value, next.length ? { next } : {});
}

/** The findings that count for a plan: without the old answers to questions the user wants looked up afresh. */
const planFindings = (plan: StoredPlan, findings: readonly StoredFinding[]): readonly StoredFinding[] =>
  countedFindings(findings, { id: plan.id, lookUpAgain: plan.scope.force_refresh_questions });

/** Everything the overview and a card read about a plan. */
interface PlanBoard {
  plan: StoredPlan;
  findings: readonly StoredFinding[];
  coverage: SiteResearchCoverage;
  sources: readonly StoredPlanSource[];
  notes: ReturnType<typeof foldNotes>;
  now: Date;
}

function planOverview(
  ports: CorePorts,
  reg: Registry,
  board: PlanBoard,
  shown: { only: ReadonlySet<string> | null; since: number | null },
): Record<string, unknown> {
  const { plan } = board;
  return buildOverview(reg, {
    ...shown,
    cards: plan.scope.cards,
    required: plan.scope.required,
    background: plan.scope.background,
    findings: board.findings,
    evidenceOf: (f) => f.evidenceNos,
    recordedAt: (f) => Date.parse(f.recordedAt),
    coverage: board.coverage,
    sources: [
      // Asked for on demand and not returned; an automatic source of the same question says more
      ...[...board.notes.failedQueries].map(([question, note]) => ({ question, status: "failed" as const, note })),
      ...board.sources.map((s) => ({
        question: s.question,
        status: AUTO_DATA_STATUS[s.status] ?? "failed",
        note: s.error,
      })),
    ],
    notes: board.notes,
    planId: plan.id,
    collecting: plan.status === "collecting",
    serverReadsInputs: !ports.judgmentRunner.unjudgedOnly,
    now: board.now,
  });
}

/** Remembers that an agent fetched a card, so the overview does not offer it a second time. */
async function noteCardOpened(
  ports: CorePorts,
  reg: Registry,
  plan: StoredPlan,
  name: unknown,
  only: ReadonlySet<string> | null,
): Promise<void> {
  const picked = pickCard(reg, plan.scope, name, only);
  await ports.siteResearch.appendPlanNotes(plan.id, (stored) => {
    const entry = cardOpenedEntry(foldNotes(stored), picked);
    return entry ? [entry] : [];
  });
}

/** The block the server's own visit to the site is kept under. It is never drawn in a report. */
const SITE_VISIT_PANEL = "site-visit";

/** What a card starts from: the site baseline, the answers it builds on and what earlier cards left. */
async function cardPack(
  ports: CorePorts,
  reg: Registry,
  board: PlanBoard,
  args: Record<string, unknown>,
  only: ReadonlySet<string> | null,
): Promise<Record<string, unknown>> {
  const { plan, findings, notes, now } = board;
  const picked = pickCard(reg, plan.scope, args.card, only);
  const panels = await ports.siteResearch.getPanels(plan.host);
  const visit = (panels[SITE_VISIT_PANEL]?.data as SiteVisit | undefined) ?? null;
  const inputs = cardInputs(reg, picked.levels);
  const own = new Set(picked.levels.keys());
  const near = notesFor(notes, [...own]);
  return {
    card: picked.card,
    questions: planRefs(reg, picked.levels, picked.levels.keys()),
    baseline: buildBaseline(reg, {
      host: plan.host,
      visit,
      storeIds: storeIdsOf(findings),
      findings: findings.filter((f) => findingIsFresh(reg, f, now)),
      failedSources: [
        ...board.sources
          .filter((s) => AUTO_DATA_STATUS[s.status] === "failed")
          .map((s) => ({ source: s.question, reason: s.error ?? "source unavailable" })),
        ...[...notes.failedQueries]
          .filter(([source]) => !findings.some((f) => f.question === source && isFetched(f)))
          .map(([source, reason]) => ({ source, reason })),
      ],
      notes,
    }),
    shared_facts: sharedFactsFor(
      reg,
      own,
      (id) =>
        id in plan.scope.required || id in plan.scope.background || findings.some((f) => f.question === id),
    ),
    already_read: alreadyReadLines(linksReadIn(findings, now), now),
    inputs: findings
      .filter((f) => inputs.has(f.question) && !own.has(f.question))
      .map((f) => asCardInput(presentFinding(f, reg, now))),
    answered: findings.filter((f) => own.has(f.question)).map((f) => presentFinding(f, reg, now)),
    unfinished: near.unfinished,
    leads: near.leads.map(presentLead),
    dead_ends: near.deadEnds,
  };
}

/** Whether each data question among `ids` could be answered now; questions that are not data count as answerable. */
async function answerableData(
  ports: CorePorts,
  reg: Registry,
  ids: readonly string[],
): Promise<(id: string) => boolean> {
  const data = ids.filter((id) => reg.questions.get(id)?.kind === "data");
  if (!data.length || !ports.dataFetcher.availableQuestions) return () => true;
  const available = await ports.dataFetcher.availableQuestions(data);
  return (id) => reg.questions.get(id)?.kind !== "data" || available.has(id);
}

/** Which required questions of a plan the server failed to answer. */
async function serverFailures(
  ports: CorePorts,
  reg: Registry,
  plan: StoredPlan,
): Promise<(question: string) => boolean> {
  const { failedHere } = await dataOutcomes(ports, plan);
  const answerable = await answerableData(ports, reg, Object.keys(plan.scope.required));
  const judgments = new Set<JudgmentUnit>();
  for (const unit of JUDGMENT_UNITS) {
    const runs = await ports.siteResearch.countJudgmentRuns(plan.id, unit);
    if (runs.succeeded >= JUDGMENT_RUNS_LIMIT || runs.failed >= JUDGMENT_FAILURES_LIMIT) judgments.add(unit);
  }
  return failedOnServer(reg, {
    data: (question) => failedHere.has(question) || !answerable(question),
    judgments,
  });
}

/** Why a requested screenshot was not taken on a self-hosted server. */
const NO_LOCAL_SCREENSHOTS = "A self-hosted server takes no screenshots; the evidence is saved as text.";

/** The last writer per site: findings of one site are checked and written one call at a time. */
const RECORDING = new WeakMap<CorePorts, Map<string, Promise<unknown>>>();

/**
 * Runs `write` after every earlier call for the same site has finished. Checking whether a question
 * is already answered and writing the answer must not interleave with another card doing the same.
 */
async function oneAtATime<T>(ports: CorePorts, host: string, write: () => Promise<T>): Promise<T> {
  const lines = RECORDING.get(ports) ?? new Map<string, Promise<unknown>>();
  RECORDING.set(ports, lines);
  const turn = (lines.get(host) ?? Promise.resolve()).then(write, write);
  lines.set(host, turn);
  try {
    return await turn;
  } finally {
    if (lines.get(host) === turn) lines.delete(host);
  }
}

async function handleRecordFindings(
  ports: CorePorts,
  reg: Registry,
  args: Record<string, unknown>,
): Promise<McpToolOutcome> {
  const planId = String(args.plan_id ?? "");
  const card = typeof args.card === "string" ? args.card : null;
  const wrapUp = args.wrap_up as WrapUpInput | undefined;
  let settle = (Array.isArray(args.settle_leads) ? args.settle_leads : []) as SettleLeadInput[];
  const evidenceInputs = (Array.isArray(args.evidence) ? args.evidence : []) as Array<
    Record<string, unknown>
  >;
  const findingInputs = (Array.isArray(args.findings) ? args.findings : []) as FindingInput[];
  // Items that do not fit the schema of the call, set aside so that the rest is still recorded
  const malformed = (args.malformed as MalformedItems | undefined) ?? { evidence: [], findings: [] };
  const intake = recordIntake(args, evidenceInputs.length, findingInputs.length);
  const leftOut = [...intake.leftOut];
  const { evidence: evidenceAt, findings: findingAt } = intake.at;

  if (!evidenceAt.length && !findingAt.length && !malformed.evidence.length && !malformed.findings.length && !wrapUp && !settle.length) {
    throw new McpToolError("INVALID_ARGUMENTS", {
      fields: [{ path: "findings", problem: "send evidence, findings, wrap_up or settle_leads" }],
    });
  }

  const plan = await ports.siteResearch.findPlanById(planId);
  if (!plan) throw new McpToolError("PLAN_NOT_FOUND", { plan_id: planId });
  if (!isOpenPlanStatus(plan.status)) throw planEnded(plan);

  const unknownLeads = settleProblems(foldNotes(plan.scope.notes), settle);
  if (unknownLeads.length) {
    const nothingElse = !evidenceAt.length && !findingAt.length && !wrapUp && unknownLeads.length === settle.length;
    if (nothingElse) throw new McpToolError("INVALID_ARGUMENTS", { fields: unknownLeads });
    leftOut.push(...unknownLeads);
    const unknown = new Set(unknownLeads.map(({ path }) => path));
    settle = settle.filter((_, i) => !unknown.has(`settle_leads[${i}].lead_id`));
  }
  const planQuestions = new Set([
    ...Object.keys(plan.scope.required),
    ...Object.keys(plan.scope.background),
  ]);

  const seenRefs = new Set([...evidenceInputs.map((e) => String(e.ref)), ...malformed.evidence.map(({ ref }) => ref)]);

  const now = ports.clock.now();
  const asOfToday = now.toISOString().slice(0, 10);
  const existingEvidence = await ports.siteResearch.getEvidence(plan.host);
  const evidenceByNo = new Map(existingEvidence.map((e) => [e.no, e]));

  const storedFindings = await ports.siteResearch.getFindings(plan.host);
  const currentFindings = storedFindings.filter((f) => f.state === "valid");
  // A number keeps its post after the query it came from has been asked again
  const posts = storedPosts(storedFindings);
  // Posts cited by their number are stored as evidence here; numbers given to evidence above win
  const citedPosts = [
    ...new Set(
      findingInputs.flatMap((f) => [
        ...(f.evidence ?? []),
        ...(f.sub_items ?? []).flatMap((item) => item.evidence ?? []),
      ]),
    ),
  ].filter((ref) => isPostRef(ref) && !seenRefs.has(ref));

  const refToStored = new Map<string, StoredEvidence>();
  const refRejected = new Map<string, string>();
  const evidenceOut: Array<Record<string, unknown>> = [];
  const notices: McpNotice[] = [];

  const toStore: Array<{ refs: string[]; item: NewEvidenceInput }> = [];
  const reject = (ref: string, detail: string) => {
    refRejected.set(ref, detail);
    evidenceOut.push({
      ref,
      evidence_id: null,
      reason_code: "INVALID_ARGUMENTS",
      detail,
      screenshot: "none",
    });
  };
  const screenshotAsked = new Set(
    evidenceInputs.filter((e) => e.screenshot === true).map((e) => String(e.ref)),
  );
  const screenshotOf = (ref: string) =>
    screenshotAsked.has(ref)
      ? { screenshot: "skipped", screenshot_note: NO_LOCAL_SCREENSHOTS }
      : { screenshot: "none" };
  // The same quote or observation is stored once, whichever call or ref it comes under
  const sameAs = (item: NewEvidenceInput, other: Pick<NewEvidenceInput, "kind" | "url" | "line">) =>
    other.kind === item.kind &&
    other.url === item.url &&
    other.line.quote === item.line.quote &&
    JSON.stringify(other.line.steps) === JSON.stringify(item.line.steps) &&
    hasSignIn(other.line, item.line.logged_in as boolean | undefined);
  const store = (ref: string, item: NewEvidenceInput) => {
    const same = existingEvidence.find((e) => sameAs(item, e));
    if (same) {
      refToStored.set(ref, same);
      evidenceOut.push({ ref, evidence_id: same.no, ...screenshotOf(ref) });
      return;
    }
    const pending = toStore.find((entry) => sameAs(item, entry.item));
    if (pending) pending.refs.push(ref);
    else toStore.push({ refs: [ref], item });
  };
  const postByRef = new Map(posts.map((record) => [String(record.ref), record]));
  for (const ref of citedPosts) {
    // A number no query gave is wrong in the finding, which says so itself
    const record = postByRef.get(ref);
    if (!record) continue;
    const line = postEvidenceLine(record, { observedOn: asOfToday });
    store(ref, { kind: "quote", url: String(line.url), source: "host", line });
  }
  for (const item of malformed.evidence) reject(item.ref, malformedDetail(item));
  for (const rawEv of evidenceInputs) {
    const ref = String(rawEv.ref);
    const kind = rawEv.kind === "observation" ? "observation" : "quote";
    const url = String(rawEv.url);
    const problem = kind === "quote" ? quoteProblem({ url, quote: rawEv.quote }) : null;
    if (problem) {
      reject(ref, problem);
      continue;
    }
    // A quote from a post that was read keeps the whole post, who wrote it and when
    const quoted = kind === "quote" ? quotedPostLine({ ref, url, quote: String(rawEv.quote) }, posts, { observedOn: asOfToday }) : null;
    if (quoted && "problem" in quoted) {
      reject(ref, quoted.problem);
      continue;
    }
    if (quoted) {
      const { line } = quoted;
      store(ref, { kind, url: String(line.url), source: "host", line: { ...definedOf(evidenceContext(rawEv)), ...line } });
      continue;
    }
    store(ref, {
      kind,
      url,
      source: "host",
      line: {
        kind,
        url,
        ...(kind === "quote" ? { quote: rawEv.quote } : { steps: rawEv.steps ?? [] }),
        ...evidenceContext(rawEv),
        observed_at: asOfToday,
        ...signInFields(kind, rawEv.logged_in),
      },
    });
  }

  if (toStore.length) {
    const stored = await ports.siteResearch.storeEvidence(
      plan.host,
      toStore.map((x) => x.item),
    );
    toStore.forEach((entry, idx) => {
      const ev = stored[idx]!;
      evidenceByNo.set(ev.no, ev);
      for (const ref of entry.refs) {
        refToStored.set(ref, ev);
        evidenceOut.push({ ref, evidence_id: ev.no, ...screenshotOf(ref) });
      }
    });
  }

  // In the order of the call, posts last
  const places = new Map([
    ...evidenceInputs.map((e, i): [string, number] => [String(e.ref), evidenceAt[i]!]),
    ...malformed.evidence.map(({ ref, index }): [string, number] => [ref, index]),
  ]);
  const placeOf = (e: Record<string, unknown>) => places.get(String(e.ref)) ?? Number.MAX_SAFE_INTEGER;
  evidenceOut.sort((a, b) => placeOf(a) - placeOf(b));

  // A ref that names no evidence, or more than one piece of it, is not for the server to guess
  const refHelp = unusableRefHelp(intake.unusableRefs, (ref) => refToStored.get(ref)?.no);

  const candidateFinding = currentFindings.find((f) => f.question === "directions.candidates");
  const candidateIds =
    candidateFinding && Array.isArray(candidateFinding.value) ? candidateDirections([candidateFinding]) : null;

  const { outcomes } = await dataOutcomes(ports, plan);
  // Whether posts were looked for: true once a query ran, where no source could answer one, and
  // where the plan has no credits left for one
  const searchUnits = (await ports.billing.priceList(reg)).data[POSTS_QUESTION] ?? 0;
  const postsSearched =
    plan.spentUnits + searchUnits > plan.maxUnits ||
    outcomes.has(POSTS_QUESTION) ||
    outcomes.get(SITE_MENTIONS_QUESTION) === "answered" ||
    !planQuestions.has(POSTS_QUESTION) ||
    !(await answerableData(ports, reg, [POSTS_QUESTION]))(POSTS_QUESTION);

  const lookupEvidence = (cited: string): EvidenceLookup => {
    const help = refHelp.sent.get(cited);
    if (help !== undefined) return { found: false, detail: help };
    const ref = refHelp.taken.get(cited) ?? cited;
    const detail = refRejected.get(ref);
    if (detail !== undefined) return { found: true, rejected: "INVALID_ARGUMENTS", detail };
    const newly = refToStored.get(ref);
    if (newly) return { found: true, kind: newly.kind };
    const existing = evidenceByNo.get(ref);
    if (existing) return { found: true, kind: existing.kind };
    return { found: false };
  };

  const resolveNo = (ref: string): string => refToStored.get(refHelp.taken.get(ref) ?? ref)?.no ?? ref;
  // One result per finding of the call, in its order
  const findingsOut: Array<Record<string, unknown>> = [];
  for (const { index, finding_id, question, problems } of malformed.findings) {
    findingsOut[index] = {
      finding_id,
      question,
      param: null,
      version: null,
      result: "rejected",
      reason_code: "INVALID_ARGUMENTS",
      problems,
      method_ref: null,
    };
  }

  let repeated = false;
  const savedAsQuick: number[] = [];
  const reminders: DraftProblem[] = [];
  // Judgments last, in registry order, so each one records the inputs it was made on.
  const order = [...findingInputs.entries()].sort(
    ([, a], [, b]) => recordingRank(reg, a.question) - recordingRank(reg, b.question),
  );
  await oneAtATime(ports, plan.host, async () => {
    for (const [i, given] of order) {
      let input = given;
      const index = findingAt[i]!;
      const q = reg.questions.get(input.question);
      if (!q || !planQuestions.has(input.question)) {
        findingsOut[index] = {
          finding_id: input.finding_id,
          question: input.question,
          param: input.param ?? null,
          version: null,
          result: "rejected",
          reason_code: "QUESTION_NOT_IN_PLAN",
          problems: [
            {
              path: `findings[${index}].question`,
              problem: `"${input.question}" is not part of this teardown plan`,
            },
          ],
          method_ref: null,
        };
        continue;
      }

      // Read again for every finding: another card may have answered the question meanwhile.
      const stored = await ports.siteResearch.getFindings(plan.host);
      const validNow = stored.filter((f) => f.state === "valid");
      const param = input.param ?? null;
      const sha = submissionSha(input, resolveNo);
      const same = validNow.find(
        (f) => f.planId === plan.id && f.question === q.id && f.param === param && f.extra?.content_sha === sha,
      );
      if (same) {
        // The very answer that stands, sent again after a lost reply.
        repeated = true;
        if (same.extra?.partial === true) savedAsQuick.push(index);
        findingsOut[index] = {
          finding_id: same.findingId,
          question: same.question,
          param: same.param,
          version: same.version,
          result: "accepted",
          reason_code: null,
        };
        continue;
      }
      const current = currentAnswer(planFindings(plan, validNow), input.question, param);
      const conflict = answerConflict(reg, current, {
        index,
        level: input.level,
        baseVersion: input.base_version,
        planId: plan.id,
        now,
      });
      if (conflict) {
        findingsOut[index] = {
          finding_id: input.finding_id,
          question: input.question,
          param: input.param ?? null,
          version: null,
          result: "rejected",
          reason_code: "ALREADY_ANSWERED",
          problems: [conflict],
          ...(current
            ? {
                current: {
                  finding_id: current.findingId,
                  version: current.version,
                  statement: current.statement,
                },
              }
            : {}),
          method_ref: null,
        };
        continue;
      }
      const check = (finding: FindingInput) =>
        checkFinding(q, finding, {
          index,
          evidence: lookupEvidence,
          unnamedEvidence: refHelp.unnamed,
          candidateIds,
          postsSearched,
          lostSubItems: intake.lost.subItems.includes(index),
          unreadSources: unreadSourceTypes(reg, q, LEVEL_RANK[finding.level], outcomes),
        });
      // Rejections since the answer that stands, each question and parameter by itself
      const rejectedBefore = stored.filter(
        (f) =>
          f.state === "rejected" &&
          f.planId === plan.id &&
          f.question === q.id &&
          f.param === param &&
          (!current || f.recordedAt > current.recordedAt),
      );
      let verdict = check(input);
      const brief = !verdict.accepted && intake.partial.includes(index) ? briefAnswer(q, input, current) : null;
      if (brief && check(brief).accepted) {
        verdict = { accepted: true };
        input = brief;
        savedAsQuick.push(index);
      }

      if (!verdict.accepted) {
        const unchanged = rejectedBefore.some((f) => f.extra?.content_sha === sha);
        const times = rejectedBefore.length + 1;
        if (!unchanged && verdict.counted && times >= MANY_REJECTIONS) reminders.push(rejectionsReminder(index, times, null));
        if (unchanged) {
          // The same words again: say so, and do not count it as another try.
          findingsOut[index] = {
            finding_id: input.finding_id,
            question: input.question,
            param: input.param ?? null,
            version: null,
            result: "rejected",
            reason_code: verdict.reasonCode,
            problems: listProblems(
              [unchangedProblem(index, verdict.problems), ...verdict.problems],
              FINDING_PROBLEMS_LISTED,
              `findings[${index}]`,
            ),
            method_ref: verdict.methodRef,
          };
          continue;
        }
        // Kept to recognise it when it comes back unchanged, and to count how often the question did.
        if (verdict.counted) {
          await ports.siteResearch.writeFinding(plan.host, {
            layer: "private",
            findingId: input.finding_id,
            question: input.question,
            param: input.param ?? null,
            level: input.level,
            status: input.status,
            state: "rejected",
            claimType: input.claim_type ?? null,
            value: input.value ?? null,
            statement: input.statement,
            subItems: input.sub_items ?? null,
            extra: { reason_code: verdict.reasonCode, content_sha: sha },
            evidenceNos: [],
            source: "host",
            planId: plan.id,
            assignmentId: card,
            asOf: asOfToday,
            registryVersion: reg.version,
          });
        }
        findingsOut[index] = {
          finding_id: input.finding_id,
          question: input.question,
          param: input.param ?? null,
          version: null,
          result: "rejected",
          reason_code: verdict.reasonCode,
          problems: listProblems(verdict.problems, FINDING_PROBLEMS_LISTED, `findings[${index}]`),
          method_ref: verdict.methodRef,
        };
        continue;
      }

      const resolvedEvNos = [...new Set((input.evidence ?? []).map(resolveNo))];
      const resolvedSubs = input.sub_items
        ? input.sub_items.map((sub) => ({
            ...sub,
            ...(sub.evidence ? { evidence: [...new Set(sub.evidence.map(resolveNo))] } : {}),
          }))
        : null;
      const saved = await ports.siteResearch.writeFinding(plan.host, {
        layer: "private",
        findingId: findingIdFor(
          stored.filter((f) => f.state !== "rejected"),
          {
            findingId: input.finding_id,
            question: q.id,
            param,
            replaces: current && input.base_version !== undefined ? current.findingId : null,
          },
        ),
        question: input.question,
        param: input.param ?? null,
        level: input.level,
        status: input.status,
        state: "valid",
        claimType: input.claim_type ?? null,
        value: input.value ?? null,
        statement: input.statement,
        subItems: resolvedSubs,
        extra: {
          content_sha: sha,
          ...(input === brief ? { partial: true } : {}),
          ...(input.derivation ? { derivation: input.derivation } : {}),
          ...(input.search_scope ? { search_scope: input.search_scope } : {}),
          ...(input.reason ? { reason: input.reason } : {}),
          ...(input.event_date ? { event_date: input.event_date } : {}),
          ...(q.kind === "host-judgment"
            ? {
                input_versions: judgmentInputSignatures(
                  reg,
                  { question: q.id, level: input.level, param: input.param ?? null },
                  validNow,
                  now,
                ),
              }
            : {}),
        },
        evidenceNos: resolvedEvNos,
        source: "host",
        planId: plan.id,
        assignmentId: card,
        asOf: asOfToday,
        registryVersion: reg.version,
      });
      if (q.id === "directions.candidates") {
        await ports.siteResearch.retireFindings(plan.host, outlivedDirections(reg, validNow, saved));
      }
      findingsOut[index] = {
        finding_id: saved.findingId,
        question: saved.question,
        param: saved.param,
        version: saved.version,
        result: "accepted",
        reason_code: null,
      };
      reminders.push(...(verdict.reminders ?? []));
      if (rejectedBefore.length >= MANY_REJECTIONS) {
        reminders.push(rejectionsReminder(index, rejectedBefore.length, saved.version));
      }
    }
  });

  if (repeated) notices.push(notice("CACHED_RESULT"));
  const none = findingInputs.find(
    (f, i) =>
      f.question === "directions.candidates" &&
      f.status === "not_applicable" &&
      findingsOut[findingAt[i]!]?.result === "accepted",
  );
  if (none) await markDirectionsNotApplicable(ports, reg, plan, none.reason ?? none.statement);
  const leadIds = await storeNotes(ports, plan, {
    card,
    wrapUp,
    settle,
    recorded: findingInputs.map((f) => f.question),
  });

  const updatedFindings = (await ports.siteResearch.getFindings(plan.host)).filter((f) => f.state === "valid");
  const cov = coverageOf(reg, planFindings(plan, updatedFindings), now);
  const required = requirementFrom(plan.scope.required);
  const { answered, missing } = requirementGaps(required, cov, await serverFailures(ports, reg, plan));
  const own = openForCard(missing, plan.scope.cards, foldNotes(plan.scope.notes), card);

  const next: McpNextStep[] = [];
  if (own.size) {
    next.push(nextStep("RECORD_MISSING_QUESTIONS", { plan_id: plan.id }));
  } else if (!missing.size) {
    // While other cards are at work, a card with all its questions answered is simply done
    next.push(nextStep("CHECK_SITE_RESEARCH", { site: plan.host, plan_id: plan.id }));
  }
  const rejectedEvidence = evidenceOut.filter((e) => e.evidence_id === null).length;
  // Findings that could not even be named have no place in the list
  const findingResults = findingsOut.filter(Boolean);
  const rejectedFindings = findingResults.filter((f) => f.result === "rejected").length;
  if (leftOut.length) notices.push(notice("PARTS_LEFT_OUT"));
  if (rejectedEvidence || rejectedFindings) notices.push(notice("PARTIAL_FAILURE"));
  const warnings = [
    ...leftOutReminders(leftOut),
    ...savedAsQuick.map(briefAnswerReminder),
    ...reminders,
    ...takenRefReminders(refHelp.taken),
    ...overLimitReminders(intake.overLimit),
  ];
  const cameBack = (index: number) => findingsOut[index]?.result === "rejected" || savedAsQuick.includes(index);

  return okOutcome(
    {
      status: "done",
      plan_id: plan.id,
      card,
      summary: recordSummary({
        leftOut: leftOut.length,
        lost: { findings: intake.lost.findings.some(cameBack), wrapUp: intake.lost.wrapUp },
        evidence: { saved: evidenceOut.length - rejectedEvidence, rejected: rejectedEvidence },
        findings: { saved: findingResults.length - rejectedFindings, rejected: rejectedFindings },
        leads: leadIds.length,
        settled: settle.length,
        wrapUp: wrapUp !== undefined,
      }),
      ...(warnings.length ? { warnings } : {}),
      evidence: evidenceOut.map((e) => ({ ...e, ref: sentRefOf(intake, String(e.ref)) })),
      findings: findingResults,
      progress: {
        done: answered,
        total: required.size,
        missing: refsWithLevel(own),
        spent_credits: credits(plan.spentUnits),
        max_credits: credits(plan.maxUnits),
      },
      ...(leadIds.length
        ? { leads: (wrapUp?.leads ?? []).map((lead, i) => ({ lead_id: leadIds[i], ...lead })) }
        : {}),
    },
    { notices, next },
  );
}

/** Research first, then the agent's judgments in registry order: verdicts and build time before scores. */
function recordingRank(reg: Registry, question: string): number {
  const q = reg.questions.get(question);
  return q?.kind === "host-judgment" ? 1 + q.order : 0;
}

/** The fields that say something. */
const definedOf = (fields: Record<string, unknown>): Record<string, unknown> =>
  Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== null && value !== undefined));

/** What the caller knows about where a quote or an observation comes from, as the evidence line keeps it. */
function evidenceContext(raw: Record<string, unknown>): Record<string, unknown> {
  return {
    source_name: raw.source_name ?? null,
    title: raw.title ?? null,
    author: raw.author ?? null,
    published_at: raw.published_at ?? null,
    as_of: raw.data_as_of ?? null,
    operator_relation: raw.operator_relation ?? null,
    ...(raw.relation_note ? { relation_note: raw.relation_note } : {}),
    ...(raw.counts_what ? { counts_what: raw.counts_what } : {}),
  };
}

/** Whether an answer is data a source returned, wherever it was asked for: by the plan or bought on its own. */
const isFetched = (f: Pick<StoredFinding, "source">) => f.source === "local" || f.source === "data_service";

/**
 * How each data question of a plan fared: answered at least once, or tried and never answered. An answer
 * still on file counts, wherever it was asked for; `failedHere` holds what this plan failed to get even so.
 */
async function dataOutcomes(
  ports: CorePorts,
  plan: StoredPlan,
): Promise<{ outcomes: Map<string, DataOutcome>; failedHere: Set<string> }> {
  const outcomes = new Map<string, DataOutcome>();
  for (const id of foldNotes(plan.scope.notes).failedQueries.keys()) outcomes.set(id, "failed");
  for (const s of await ports.siteResearch.getPlanSources(plan.id)) {
    const status = AUTO_DATA_STATUS[s.status];
    if (status === "ok" || status === "empty" || status === "not_applicable") outcomes.set(s.question, "answered");
    else if (status === "failed") outcomes.set(s.question, "failed");
  }
  const failedHere = new Set([...outcomes].flatMap(([id, outcome]) => (outcome === "failed" ? [id] : [])));
  for (const f of await ports.siteResearch.getFindings(plan.host)) {
    if (f.state === "valid" && isFetched(f)) outcomes.set(f.question, "answered");
  }
  return { outcomes, failedHere };
}

/** With no direction to check, the questions asked once per direction do not apply either. */
async function markDirectionsNotApplicable(
  ports: CorePorts,
  reg: Registry,
  plan: StoredPlan,
  reason: string,
): Promise<void> {
  for (const question of ["directions.check", "direction_verdict.verdict"]) {
    const level = plan.scope.required[question] ?? plan.scope.background[question];
    if (!level) continue;
    await ports.siteResearch.writeFinding(plan.host, {
      layer: "private",
      findingId: dataFindingId(question, null),
      question,
      param: null,
      level,
      status: "not_applicable",
      state: "valid",
      claimType: null,
      value: null,
      statement: reason,
      subItems: null,
      extra: { reason },
      evidenceNos: [],
      source: "local",
      planId: plan.id,
      assignmentId: null,
      asOf: ports.clock.now().toISOString().slice(0, 10),
      registryVersion: reg.version,
    });
  }
}

/** Stores a wrap-up and lead decisions with the plan; returns the ids of the leads just handed in. */
async function storeNotes(
  ports: CorePorts,
  plan: StoredPlan,
  input: {
    card: string | null;
    wrapUp: WrapUpInput | undefined;
    settle: readonly SettleLeadInput[];
    /** Questions this call answered. */
    recorded: readonly string[];
  },
): Promise<string[]> {
  if (!input.wrapUp && !input.settle.length) return [];
  const planned = plan.scope.cards.find((c) => c.card === input.card)?.questions ?? [];
  let leadIds: string[] = [];
  await ports.siteResearch.appendPlanNotes(plan.id, (stored) => {
    const entries: PlanNoteEntry[] = [];
    if (input.wrapUp) {
      const wrapped = wrapUpEntry(foldNotes(stored), {
        card: input.card,
        questions: [
          ...planned.map((ref) => ref.split("@")[0]!),
          ...input.recorded,
          ...(input.wrapUp.unfinished ?? []).flatMap((u) => u.question ?? []),
        ],
        wrapUp: input.wrapUp,
      });
      leadIds = wrapped.leadIds;
      entries.push(wrapped.entry);
    }
    if (input.settle.length) entries.push({ type: "settle_leads", settled: [...input.settle] });
    return entries;
  });
  return leadIds;
}

/**
 * What is wrong with how a call names what to read: new lookups, texts it already got by their numbers,
 * the next page of a lookup by its cursor, or an automatic source to fetch again. With none of them, a
 * question with text records gives everything it brought so far.
 */
export function querySelectionProblems(
  reg: Registry,
  question: string,
  given: { items?: unknown; refs?: unknown; cursor?: unknown; retry?: unknown },
): Array<{ path: string; problem: string }> {
  if (given.items !== undefined && given.refs !== undefined) {
    return [{ path: "refs", problem: "send either items to look up or refs of posts already returned, not both" }];
  }
  if (given.refs !== undefined && !hasTextRecords(question)) {
    return [{ path: "refs", problem: `only texts have refs; use it with \`question\` ${textQuestions().join(" or ")}` }];
  }
  if (isRetry(given)) {
    if (canRetry(reg, question)) return [];
    const problem = isAutomatic(reg, question)
      ? `\`${question}\` is settled when the plan is confirmed and not fetched again`
      : `\`${question}\` is looked up item by item: send its \`items\` again instead`;
    return [{ path: "retry", problem }];
  }
  const names = given.items !== undefined || given.refs !== undefined || readLookupCursor(given.cursor) !== null;
  if (!names && !hasTextRecords(question)) {
    // Nothing of such a question is listed as a whole, so a cursor that names no lookup is a broken one
    if (given.cursor !== undefined) return [UNKNOWN_CURSOR];
    const problem = canRetry(reg, question)
      ? `nothing to list: the answer is in \`get_site_research\`. If the source failed, send \`retry\` true to have it fetched again${queryKind(reg, question) ? "; if it matched the wrong page or account, send `items` with the right one" : ""}`
      : "required";
    return [{ path: "items", problem }];
  }
  return [];
}

/** Whether a call asks for an automatic source once more; next to lookups, refs or a cursor `retry` says nothing. */
export const isRetry = (given: { items?: unknown; refs?: unknown; cursor?: unknown; retry?: unknown }): boolean =>
  given.retry === true && given.items === undefined && given.refs === undefined && given.cursor === undefined;

/** One page of a search's posts as a result item carries them. */
export function shownPosts(
  records: readonly PostRecord[],
  params: Readonly<Record<string, unknown>>,
  page: { from: number; limit?: number; maxChars?: number; readBefore?: ReadNote },
): Record<string, unknown> {
  const shown = postPage(records, { ...page, index: true });
  const notCovered = mentionsNotCovered(params, records.length);
  return {
    ...(notCovered ? { not_covered: notCovered } : {}),
    ...(shown.index ? { index: shown.index } : {}),
    records: shown.records,
    ...(shown.notShown.length ? { not_shown: shown.notShown } : {}),
    total_records: shown.total,
    next_cursor: shown.next === null ? null : encodeCursor(shown.next),
  };
}

/** What the page that ends with the posts about the site says of the others. */
const untiedNote = (count: number): string =>
  `${count === 1 ? "1 of the posts has nothing that ties it to this site: `next_cursor` lists it." : `${count} of the posts have nothing that ties them to this site: \`next_cursor\` lists those.`} Look there for rivals and the need behind the product, not for what people say about this site.`;

/** Where the automatic source of a question stands while it has no answer; `note` says why it failed. */
export type AutomaticSourceState = { status: "pending" } | { status: "failed"; note: string };

/** Why a question has no texts to list, and what gets some. */
function nothingFetched(question: string, source: AutomaticSourceState | null): string {
  // What brings texts in the meantime, or where the plan does not collect them by itself
  const instead =
    question === SITE_MENTIONS_QUESTION
      ? `search with \`${POSTS_QUESTION}\``
      : question === COMPANY_POSTS_QUESTION
        ? `read an account by its \`url\` with \`${POSTS_QUESTION}\``
        : "send `items` to look up";
  if (source?.status === "pending") {
    return `\`${question}\` is still being collected: ask again in a minute`;
  }
  if (source) return `\`${question}\` was fetched and failed. ${source.note} Or ${instead}`;
  return isCollectedPosts(question)
    ? `this plan does not collect \`${question}\`: ${instead}`
    : `nothing was fetched for \`${question}\` yet; ${instead}`;
}

/**
 * The result item for texts a site's queries already brought: the ones with these numbers, or all of
 * them, which for many posts is their index alone.
 */
export function readPosts(
  posts: readonly PostRecord[],
  refs: readonly string[] | null,
  /** Without `from`, the first page. */
  page: { from?: number; limit?: number },
  asked: {
    question: string;
    /** What the question's own answer says, when its texts came from one lookup. */
    about?: string | null;
    /** How the automatic source of the question stands, when nothing of it is in. */
    source?: AutomaticSourceState | null;
    /** The links read for the site so far, see `readLinks`. */
    links?: readonly LinkRead[];
    now?: Date;
  },
): Record<string, unknown> {
  const { question, about, links = [], now = new Date() } = asked;
  // An answer that found nothing is still an answer
  if (!refs && !posts.length && !about) {
    throw new McpToolError("INVALID_ARGUMENTS", {
      fields: [{ path: "items", problem: nothingFetched(question, asked.source ?? null) }],
    });
  }
  // Everything there is: a post that several searches found counts once, with all the comments read on it
  const { records, unknown } = postsByRef(posts, refs);
  if (unknown.length) {
    throw new McpToolError("INVALID_ARGUMENTS", {
      fields: unknown.map((ref) => ({
        path: `refs[${refs!.indexOf(ref)}]`,
        problem: `no post ${ref} in your queries for this site`,
      })),
    });
  }
  const readBefore = readNotes(links);
  const isWholeQuery = refs?.some(isQueryRef);
  const shown = refs && !isWholeQuery
    ? postPage(records, { ...page, readBefore })
    : listPosts(records, { ...page, readBefore });
  // Their own lines say so for the posts listed here
  const beside = page.from ? [] : alreadyReadLines(linksBeside(links, records), now);
  const indexOnly = shown.index !== undefined && !shown.records.length;
  const summary = [
    about ?? `${shown.total} texts fetched earlier for this site.`,
    ...(indexOnly ? ["Pick the ones you need from `index` and read them by `refs`."] : []),
    ...(shown.untied ? [untiedNote(shown.untied)] : []),
  ].join(" ");
  return {
    item: refs ? { refs: [...refs] } : {},
    status: "ok",
    charged_credits: 0,
    evidence_id: null,
    summary,
    ...(beside.length ? { already_read: beside } : {}),
    ...(shown.index ? { index: shown.index } : {}),
    records: shown.records,
    ...(shown.notShown.length ? { not_shown: shown.notShown } : {}),
    total_records: shown.total,
    next_cursor: shown.next === null ? null : encodeCursor(shown.next),
    error_code: null,
  };
}

/** Stops a paid step that would take the plan past its cap, with the code that raises it once the user agrees. */
async function stayWithinCap(ports: CorePorts, plan: StoredPlan, units: number): Promise<void> {
  if (plan.spentUnits + units <= plan.maxUnits) return;
  const proposed = proposedCapUnits(plan.maxUnits, units);
  const cap = await ports.billing.issueCapCode(plan.id, proposed, ports.clock.now());
  await ports.siteResearch.updatePlan(plan.id, { status: "awaiting_budget" });
  throw new McpToolError(
    "PLAN_CAP_REACHED",
    {
      plan_id: plan.id,
      spent_credits: credits(plan.spentUnits),
      max_credits: credits(plan.maxUnits),
      proposed_max_credits: credits(proposed),
      confirm_code: cap.code,
      confirm_code_expires_at: cap.expiresAt.toISOString(),
    },
    [
      nextStep("RAISE_CAP_AFTER_USER_AGREES", {
        plan_id: plan.id,
        action: "raise_cap",
        confirm_code: cap.code,
      }),
    ],
  );
}

/** Where the automatic source of a question stands in a plan while it has no answer; null when it is in or not asked for. */
async function automaticSourceState(
  ports: CorePorts,
  plan: Pick<StoredPlan, "id">,
  question: string,
): Promise<AutomaticSourceState | null> {
  const source = (await ports.siteResearch.getPlanSources(plan.id)).find((s) => s.question === question);
  const status = source && AUTO_DATA_STATUS[source.status];
  if (status === "pending") return { status };
  return status === "failed" ? { status, note: source!.error ?? "The source could not be reached." } : null;
}

/** An automatic source as it stands after it was asked for again. */
interface FetchedAgain {
  /** The answer it has now, from this call or from an earlier one that got through first. */
  finding: StoredFinding | null;
  /** Whether this call fetched that answer. */
  isNew: boolean;
  /** Units charged for it in this call. */
  units: number;
  /** Why it still has no answer. */
  note?: string;
}

/**
 * Fetches automatic sources of a plan once more, the way confirming the plan did, and books what comes
 * back. An answer costs what the plan was quoted for that source and stays within its cap; a source
 * that fails again costs nothing. Calls for one plan wait for each other, so that a source several of
 * them miss is fetched and paid for once.
 */
async function fetchAgain(
  ports: CorePorts,
  reg: Registry,
  planId: string,
  questions: readonly string[],
): Promise<Map<string, FetchedAgain>> {
  return oneAtATime(ports, `${planId} automatic sources`, async () => {
    const plan = await ports.siteResearch.findPlanById(planId);
    if (!plan) throw new McpToolError("PLAN_NOT_FOUND", { plan_id: planId });
    if (!isOpenPlanStatus(plan.status)) throw planEnded(plan);
    const now = ports.clock.now();
    const known = planFindings(
      plan,
      (await ports.siteResearch.getFindings(plan.host)).filter((f) => f.state === "valid"),
    );
    const out = new Map<string, FetchedAgain>();
    for (const question of questions) {
      const finding = known.find((f) => f.question === question && findingIsFresh(reg, f, now));
      if (finding) out.set(question, { finding, isNew: false, units: 0 });
    }
    const open = questions.filter((question) => !out.has(question));
    if (!open.length) return out;

    const sources = new Map((await ports.siteResearch.getPlanSources(plan.id)).map((s) => [s.question, s]));
    const prices = await ports.billing.priceList(reg);
    const priceOf = (question: string) => {
      const source = sources.get(question);
      return source && source.status !== "reused" ? source.priceUnits : dataQuestionUnits(reg, prices, question);
    };
    await stayWithinCap(
      ports,
      plan,
      open.reduce((sum, question) => sum + priceOf(question), 0),
    );
    const visit = (await ports.siteResearch.getPanels(plan.host))[SITE_VISIT_PANEL]?.data as SiteVisit | undefined;
    const { items } = await ports.dataFetcher.collectAuto(requireSite(plan.host), open, { visit: visit ?? null });
    let spent = 0;
    for (const question of open) {
      const item = items.find((i) => i.question === question);
      if (!item || item.status === "failed") {
        const note = failedSourceNote(reg, question, item);
        await ports.siteResearch.updatePlanSource(plan.id, question, { status: "failed", error: note });
        out.set(question, { finding: null, isNew: false, units: 0, note });
        continue;
      }
      const finding = await bookCollected(
        ports,
        reg,
        plan,
        { ...item, status: item.status },
        now.toISOString().slice(0, 10),
      );
      const units = isPaidFor(item) ? priceOf(question) : 0;
      if (units > 0) await ports.billing.charge(plan.id, units, `again:${plan.id}:${question}:${finding.version}`);
      spent += units;
      out.set(question, { finding, isNew: true, units });
    }
    if (spent > 0) await ports.siteResearch.updatePlan(plan.id, { spentUnits: plan.spentUnits + spent });
    return out;
  });
}

/** The reply to `retry`: the source as it stands now, in the shape of a lookup. */
async function retriedSource(
  ports: CorePorts,
  reg: Registry,
  plan: StoredPlan,
  question: string,
  limit: number | undefined,
): Promise<McpToolOutcome> {
  if (!(question in plan.scope.required || question in plan.scope.background)) {
    throw new McpToolError("QUESTION_NOT_IN_PLAN", { question });
  }
  const state = await automaticSourceState(ports, plan, question);
  if (state?.status === "pending") await getInFlightConfirms(ports).get(plan.tokenJti)?.catch(() => undefined);
  const { finding, isNew, units, note } = (await fetchAgain(ports, reg, plan.id, [question])).get(question)!;
  const after = (await ports.siteResearch.findPlanById(plan.id))!;
  const records = finding ? storedRecords(finding) : [];
  const listed = finding && hasTextRecords(question) && records.length
    ? readPosts(records, null, { limit }, { question, about: finding.statement })
    : { summary: finding?.statement ?? note, records: [], total_records: 0, next_cursor: null };
  return okOutcome(
    {
      status: "done",
      plan_id: plan.id,
      question,
      results: [
        {
          ...listed,
          item: {},
          status: !finding ? "failed" : isNew ? "ok" : "cached",
          charged_credits: credits(units),
          evidence_id: finding?.evidenceNos[0] ?? null,
          error_code: finding ? null : "SOURCE_UNAVAILABLE",
        },
      ],
      charged_credits: credits(units),
      plan: {
        spent_credits: credits(after.spentUnits),
        max_credits: credits(after.maxUnits),
        items_used: finding ? 1 : 0,
      },
    },
    isNew ? {} : { notices: [notice(finding ? "CACHED_RESULT" : "PARTIAL_FAILURE")] },
  );
}

async function handleQueryDataSource(
  ports: CorePorts,
  reg: Registry,
  args: Record<string, unknown>,
): Promise<McpToolOutcome> {
  const planId = String(args.plan_id ?? "");
  const question = String(args.question ?? "");
  const rawItems = (Array.isArray(args.items) ? args.items : []) as Array<Record<string, unknown>>;
  const refs = Array.isArray(args.refs) ? args.refs.map(String) : null;
  const selection = querySelectionProblems(reg, question, args);
  if (selection.length) throw new McpToolError("INVALID_ARGUMENTS", { fields: selection });

  const plan = await ports.siteResearch.findPlanById(planId);
  if (!plan) throw new McpToolError("PLAN_NOT_FOUND", { plan_id: planId });
  if (!isOpenPlanStatus(plan.status)) throw planEnded(plan);

  // A cursor of a lookup goes on with it, whatever stands in `items`
  const lookup = refs ? null : readLookupCursor(args.cursor);
  const offset = lookup ? lookup.from : typeof args.cursor === "string" ? decodeCursor(args.cursor) : undefined;
  const badCursor = () =>
    new McpToolError("INVALID_ARGUMENTS", {
      fields: [cursorProblem(String(args.cursor), refs ? "refs" : args.items === undefined ? null : "items")],
    });
  if (offset === null || (args.cursor !== undefined && args.items !== undefined && !lookup)) throw badCursor();
  const paramProblems = args.items === undefined || lookup ? [] : checkQueryItems(reg, question, rawItems);
  if (paramProblems.length) {
    throw new McpToolError("INVALID_ARGUMENTS", { fields: paramProblems });
  }

  if (isRetry(args)) return retriedSource(ports, reg, plan, question, args.limit as number | undefined);

  if (args.items === undefined && !lookup) {
    const findings = await ports.siteResearch.getFindings(plan.host);
    // A number names a text whichever query brought it, one asked again since included; without
    // numbers it is what the question has now
    const own = findings.filter((f) => f.state === "valid" && f.question === question);
    const posts = storedPosts(refs ? findings : own);
    const about = !refs && isCollectedPosts(question) ? own[0]?.statement : null;
    const source = refs || posts.length ? null : await automaticSourceState(ports, plan, question);
    const now = ports.clock.now();
    const links = linksReadIn(findings.filter((f) => f.state === "valid"), now);
    return okOutcome({
      status: "done",
      plan_id: plan.id,
      question,
      results: [
        readPosts(
          posts,
          refs,
          { from: offset, limit: args.limit as number | undefined },
          { question, about, source, links, now },
        ),
      ],
      charged_credits: 0,
      plan: { spent_credits: credits(plan.spentUnits), max_credits: credits(plan.maxUnits), items_used: 0 },
    });
  }

  const shaOf = (params: Readonly<CanonicalParams>) =>
    createHash("sha256").update(stableParamsJson(params)).digest("hex");
  const read = rawItems.map((item) => canonicalParams(item, { normalizeHost }));
  // The same query twice in one call is one query
  const bySha = new Map<string, CanonicalParams>();
  for (const [idx, res] of read.entries()) {
    if (res.ok) bySha.set(shaOf(res.params), res.params);
    else if (!lookup) {
      throw new McpToolError("INVALID_ARGUMENTS", {
        fields: [{ path: `items[${idx}].${res.field}`, problem: res.problem }],
      });
    }
  }

  const qInfo = reg.questions.get(question)!;
  const page = {
    from: offset ?? 0,
    size: typeof args.limit === "number" ? args.limit : DEFAULT_RECORDS_LIMIT,
  };
  const now = ports.clock.now();
  // What this plan already asked is answered from its finding: later pages carry the same records
  // and post numbers, and nothing is fetched or charged twice
  const held = await ports.siteResearch.getFindings(plan.host);
  const storedFindings = held.filter((f) => f.state === "valid" && f.question === question);
  // The addresses of every post here so far, to say how many of them a search brings again
  const known = new Set(question === POSTS_QUESTION ? storedPosts(held).map((post) => String(post.url)) : []);
  const links = linksReadIn(held.filter((f) => f.state === "valid"), now);
  const readBefore = readNotes(links);
  // Whoever counts an account's followers often wants its posts next
  const besideSummary = (summary: string, { url }: Readonly<CanonicalParams>) =>
    [summary, question !== POSTS_QUESTION && url ? postsOfAccount(links, url) : null].filter(Boolean).join(" ");
  const answered = new Map(
    storedFindings
      .filter((f) => f.planId === plan.id && Array.isArray(f.extra?.records))
      .map((f) => [f.findingId, f]),
  );
  const storedFor = (params: Readonly<CanonicalParams>) =>
    answered.get(dataFindingId(question, shaOf(params)));
  const goesOn = lookup && answered.get(lookup.lookup);
  if (lookup && !goesOn?.extra?.params) throw badCursor();
  const normalizedItems = goesOn ? [goesOn.extra!.params as CanonicalParams] : [...bySha.values()];
  const notRead = goesOn ? read.filter((res) => !res.ok || storedFor(res.params) !== goesOn).length : 0;
  const freshItems = normalizedItems.filter((params) => !storedFor(params));

  const prices = await ports.billing.priceList(reg);
  const unitPrice = qInfo.cost === "free" || qInfo.cost === "host" ? 0 : (prices.data[question] ?? 0);
  const estUnits = unitPrice * freshItems.length;
  await stayWithinCap(ports, plan, estUnits);

  const site = requireSite(plan.host);
  const fetched = freshItems.length
    ? await ports.dataFetcher.queryOnDemand(site, question, freshItems, plan.id)
    : [];
  const asOfToday = now.toISOString().slice(0, 10);
  let totalCharged = 0;

  // Searches asked for together share one page of posts; what does not fit is in the index
  const maxChars = Math.floor(POSTS_PAGE_CHARS / Math.max(1, normalizedItems.length));
  const paged = (records: readonly unknown[], params: Readonly<CanonicalParams>, answeredIt = true) => {
    const end = page.from + page.size;
    const shown = hasTextRecords(question)
      ? shownPosts(records as PostRecord[], answeredIt ? params : {}, {
          from: page.from,
          limit: args.limit as number | undefined,
          maxChars,
          ...(params.query ? { readBefore } : {}),
        })
      : {
          records: records.slice(page.from, end),
          total_records: records.length,
          next_cursor: end < records.length ? encodeCursor(end) : null,
        };
    return {
      ...shown,
      next_cursor: lookupCursor(shown.next_cursor as string | null, dataFindingId(question, shaOf(params))),
    };
  };
  const formattedResults: Record<string, unknown>[] = [];
  let next = 0;
  for (const params of normalizedItems) {
    const stored = storedFor(params);
    if (stored) {
      formattedResults.push({
        item: params,
        status: "cached",
        charged_credits: 0,
        evidence_id: stored.evidenceNos[0] ?? null,
        summary: stored.statement,
        ...paged(storedRecords(stored), params),
        error_code: null,
      });
      continue;
    }
    const item = fetched[next]!;
    next += 1;
    // `cached` is a provider's stored copy: an answer like any other
    const found = item.status === "ok" || item.status === "cached";
    const posts = question === POSTS_QUESTION && found;
    const paramsSha = shaOf(item.params);
    let evidenceId: string | null = null;
    let records: readonly unknown[] = item.records;
    if (found || item.status === "not_found" || item.status === "not_applicable") {
      // A post becomes evidence when a finding cites it, not with the query
      const evRows =
        !posts && item.evidence?.length
          ? await ports.siteResearch.storeEvidence(plan.host, item.evidence)
          : [];
      evidenceId = evRows[0]?.no ?? null;
      const findingStatus = found
        ? "supported"
        : item.status === "not_found"
          ? "not_found"
          : "not_applicable";
      const saved = await ports.siteResearch.writeFinding(plan.host, {
        layer: "private",
        findingId: dataFindingId(question, paramsSha),
        question,
        param: item.params.rival_site ?? stableParamsJson(item.params),
        level: "quick",
        status: findingStatus,
        state: "valid",
        claimType: found ? (item.claimType ?? "verified") : null,
        value: !found
          ? null
          : posts
            ? postAnswer(item.records as PostRecord[])
            : (item.value ?? item.records),
        statement: item.summary,
        subItems: null,
        extra: { params: item.params, records: item.records },
        evidenceNos: evRows.map((e) => e.no),
        source: "local",
        planId: plan.id,
        assignmentId: null,
        asOf: asOfToday,
        registryVersion: reg.version,
      });
      // Storing them gave the texts their numbers
      if (hasTextRecords(question)) records = storedRecords(saved);
      if (item.chargedUnits && item.chargedUnits > 0) {
        totalCharged += item.chargedUnits;
        await ports.billing.charge(plan.id, item.chargedUnits, `q:${plan.id}:${question}:${paramsSha}`);
      }
    }
    const again = posts && item.params.query ? seenBefore(records as PostRecord[], known) : null;
    if (posts) for (const record of records as PostRecord[]) known.add(String(record.url));
    const resultStatus =
      item.status === "cached"
        ? "cached"
        : item.status === "failed"
          ? "failed"
          : item.status === "rejected"
            ? "rejected"
            : "ok";
    formattedResults.push({
      item: item.params,
      status: resultStatus,
      charged_credits: credits(item.chargedUnits ?? 0),
      evidence_id: evidenceId,
      summary: besideSummary(item.summary, item.params),
      ...(again ? { seen_before: again } : {}),
      ...paged(records, item.params, resultStatus === "ok" || resultStatus === "cached"),
      error_code: item.errorCode,
    });
  }

  const failure = formattedResults.find((r) => r.status === "failed");
  if (failure && !formattedResults.some((r) => r.status === "ok" || r.status === "cached")) {
    await ports.siteResearch.appendPlanNotes(plan.id, () => [
      { type: "source_failed", question, reason: String(failure.summary) },
    ]);
  }
  const newSpent = plan.spentUnits + totalCharged;
  if (totalCharged > 0) await ports.siteResearch.updatePlan(plan.id, { spentUnits: newSpent });
  const planFindings = (await ports.siteResearch.getFindings(plan.host)).filter(
    (f) => f.state === "valid" && f.planId === plan.id && f.question === question,
  );
  const itemsUsed = Math.max(planFindings.length, normalizedItems.length);
  const warnings = unreadItemsReminders(notRead);

  return okOutcome(
    {
      status: "done",
      plan_id: plan.id,
      question,
      ...(warnings.length ? { warnings } : {}),
      results: formattedResults,
      charged_credits: credits(totalCharged),
      plan: {
        spent_credits: credits(newSpent),
        max_credits: credits(plan.maxUnits),
        items_used: itemsUsed,
      },
    },
    formattedResults.some((r) => r.status === "cached") ? { notices: [notice("CACHED_RESULT")] } : {},
  );
}

async function handleRunSiteJudgment(
  ports: CorePorts,
  reg: Registry,
  args: Record<string, unknown>,
): Promise<McpToolOutcome> {
  const planId = String(args.plan_id ?? "");
  const judgment = String(args.judgment ?? "") as JudgmentUnit;
  const levelName = String(args.level ?? "quick") as LevelName;
  const level: Level = levelName === "deep" ? 2 : 1;

  let plan = await ports.siteResearch.findPlanById(planId);
  if (!plan) throw new McpToolError("PLAN_NOT_FOUND", { plan_id: planId });
  if (!isOpenPlanStatus(plan.status)) throw planEnded(plan);

  const maxLevel = planJudgmentLevel(reg, plan.scope.required, judgment);
  if (!maxLevel || level > maxLevel) {
    const firstQ = [...plannedJudgmentQuestions(reg, plan.scope.required, judgment).keys()][0] ?? `${judgment}.primary`;
    throw new McpToolError("QUESTION_NOT_IN_PLAN", { question: firstQ });
  }

  const now = ports.clock.now();
  const current = async (of: StoredPlan) =>
    planFindings(of, (await ports.siteResearch.getFindings(of.host)).filter((f) => f.state === "valid"));
  const needed = judgmentInputs(reg, judgment, level);
  const openOf = (list: readonly StoredFinding[]) => openInputs(reg, needed, coverageOf(reg, list, now));
  let findings = await current(plan);
  let gaps: string[] = [];
  // A runner that only records unjudged findings does not read the inputs, so missing ones do not matter to it.
  if (!ports.judgmentRunner.unjudgedOnly) {
    const { agent, automatic } = openOf(findings);
    if (agent.length) {
      throw new McpToolError("JUDGMENT_INPUTS_MISSING", { missing: agent }, [
        nextStep("RECORD_MISSING_QUESTIONS", { plan_id: plan.id }),
      ]);
    }
    if (automatic.length) {
      // Only the server can bring these. What fails once more is left out, and the judgment says so.
      await getInFlightConfirms(ports).get(plan.tokenJti)?.catch(() => undefined);
      await fetchAgain(ports, reg, plan.id, automatic);
      plan = (await ports.siteResearch.findPlanById(plan.id))!;
      findings = await current(plan);
      gaps = openOf(findings).automatic;
    }
  }

  const reads = judgmentReads(reg, judgment, level);
  const relevantInputs = findings.filter(
    (f) => reads.has(f.question) && findingIsFresh(reg, f, now),
  );
  const inputsSha = inputsShaOf(
    relevantInputs.map((f) => ({ layer: f.layer, finding_id: f.findingId, version: f.version })),
  );

  const cached = await ports.siteResearch.findJudgmentCache(plan.id, judgment, levelName, inputsSha);
  if (cached) {
    return okOutcome(
      {
        status: "done",
        plan_id: plan.id,
        judgment,
        level: levelName,
        reused: true,
        charged_credits: 0,
        findings: cached.map((f) => presentFinding(f, reg, now)),
      },
      { notices: [notice("CACHED_RESULT")] },
    );
  }

  const counts = await ports.siteResearch.countJudgmentRuns(plan.id, judgment);
  if (counts.succeeded >= JUDGMENT_RUNS_LIMIT || counts.failed >= JUDGMENT_FAILURES_LIMIT) {
    throw new McpToolError("JUDGMENT_RUN_LIMIT_REACHED", {
      judgment,
      runs_limit: JUDGMENT_RUNS_LIMIT,
    });
  }

  const [evidence, panels] = await Promise.all([
    ports.siteResearch.getEvidence(plan.host),
    ports.siteResearch.getPanels(plan.host),
  ]);
  const site = requireSite(plan.host);
  // With nothing at all to go by there is nothing to run, and nothing to pay for
  const result: JudgmentRunResult =
    gaps.length && !relevantInputs.length
      ? {
          status: "not_applicable",
          findings: notJudged(reg, plannedJudgmentQuestions(reg, plan.scope.required, judgment), gaps).map(
            ({ question, statement }) => ({
              question,
              param: null,
              level: levelName,
              status: "uncertain",
              claimType: null,
              value: null,
              statement,
              evidenceNos: [],
            }),
          ),
        }
      : await ports.judgmentRunner.runJudgment({
          site,
          planId: plan.id,
          judgment,
          level: levelName,
          inputs: relevantInputs,
          evidence,
          panels,
          gaps,
        });

  if (result.status === "unavailable") {
    await ports.siteResearch.recordJudgmentRun({
      planId: plan.id,
      judgment,
      level: levelName,
      inputsSha,
      status: "failed",
      findingIds: [],
    });
    throw new McpToolError("SERVICE_UNAVAILABLE", undefined, undefined, result.reason);
  }

  const asOfToday = now.toISOString().slice(0, 10);
  const written: StoredFinding[] = [];
  for (const f of result.findings) {
    const saved = await ports.siteResearch.writeFinding(plan.host, {
      layer: "private",
      findingId: judgmentFindingId(f.question, f.param),
      question: f.question,
      param: f.param,
      level: f.level,
      status: f.status,
      state: "valid",
      claimType: f.claimType,
      value: f.value,
      statement: withGaps(reg, f, level, gaps),
      subItems: null,
      extra: { ...(f.extra ?? {}), inputs_sha: inputsSha },
      evidenceNos: f.evidenceNos,
      source: "judgment",
      planId: plan.id,
      assignmentId: null,
      asOf: asOfToday,
      registryVersion: reg.version,
    });
    written.push(saved);
  }

  const chargedUnits = result.status === "ok" ? (result.chargedUnits ?? 0) : 0;
  if (chargedUnits > 0) {
    await ports.billing.charge(plan.id, chargedUnits, `j:${plan.id}:${judgment}:${levelName}:${inputsSha}`);
    await ports.siteResearch.updatePlan(plan.id, { spentUnits: plan.spentUnits + chargedUnits });
  }
  await ports.siteResearch.recordJudgmentRun({
    planId: plan.id,
    judgment,
    level: levelName,
    inputsSha,
    status: result.status === "not_applicable" ? "not_applicable" : "ok",
    findingIds: written.map((w) => w.findingId),
  });

  return okOutcome({
    status: "done",
    plan_id: plan.id,
    judgment,
    level: levelName,
    reused: false,
    charged_credits: credits(chargedUnits),
    findings: written.map((f) => presentFinding(f, reg, now)),
  });
}

/** Questions as `<question>@<level>`. */
const refsWithLevel = (questions: Requirement): string[] =>
  [...questions].map(([id, level]) => `${id}@${LEVEL_NAME[level]}`);

async function handlePrepareEvidenceUpload(
  ports: CorePorts,
  args: Record<string, unknown>,
): Promise<McpToolOutcome> {
  const planId = String(args.plan_id ?? "");
  const plan = await ports.siteResearch.findPlanById(planId);
  if (!plan) throw new McpToolError("PLAN_NOT_FOUND", { plan_id: planId });
  if (!isOpenPlanStatus(plan.status)) throw planEnded(plan);
  const uploads = ports.evidenceUploads;
  if (!uploads) {
    throw new McpToolError(
      "SERVICE_UNAVAILABLE",
      undefined,
      undefined,
      "This server cannot store images. Continue with the written steps.",
    );
  }
  const checked = checkEvidenceUploads(
    args.items as EvidenceUploadItem[],
    await uploads.countUploads(plan),
  );
  if (!checked.ok) throw new McpToolError("INVALID_ARGUMENTS", { fields: checked.problems });
  const now = ports.clock.now();
  const links = await Promise.all(checked.items.map((item) => uploads.createLink(plan, item, now)));
  return okOutcome({ uploads: links }, { next: [nextStep("UPLOAD_IMAGES")] });
}

/** The draft a check returned `draftId` for, while it can still be saved to this plan. */
async function checkedDraft(
  ports: CorePorts,
  plan: StoredPlan,
  draftId: string,
): Promise<{ draft: Draft; warnings: DraftProblem[]; figures: ShownFigure[] }> {
  const task = await ports.siteResearch.getTask(draftId);
  const result = task?.tool === "save_teardown_report" ? task.result : undefined;
  const draft = result?.draft as Draft | undefined;
  const age = task ? ports.clock.now().getTime() - Date.parse(task.createdAt) : Number.NaN;
  if (!draft || draft.plan_id !== plan.id || !(age < CHECKED_DRAFT_TTL_MS)) {
    throw new McpToolError("INVALID_ARGUMENTS", {
      fields: [{ path: "draft_id", problem: UNKNOWN_DRAFT_ID }],
    });
  }
  return {
    draft,
    warnings: (result?.warnings as DraftProblem[] | undefined) ?? [],
    figures: (result?.figures as ShownFigure[] | undefined) ?? [],
  };
}

/** The stored draft with the changes a call sends, checked for shape as if it had been sent whole. */
function changedDraft(
  base: { draft: Draft; warnings: readonly DraftProblem[] },
  args: Record<string, unknown>,
): { draft: Draft; unfit: DraftProblem[] } {
  const { draft: changed, changed: any, problems: unfit } = applyDraftChanges(base.draft, args as DraftChanges, missingFigures(base.warnings));
  if (!any) throw new McpToolError("INVALID_ARGUMENTS", { fields: unfit });
  const draft = { ...changed, idempotency_key: String(args.idempotency_key) };
  const problems = namedPaths(draft, draftShapeProblems(draft));
  if (problems.length) throw new McpToolError("INVALID_ARGUMENTS", { fields: problems });
  return { draft, unfit };
}

/**
 * A call with a draft, or with changes to one, only checks it and keeps it under the `draft_id` in the
 * reply. A call with nothing but that id saves the draft, after checking it again against today's
 * research.
 */
async function handleSaveTeardownReport(
  ports: CorePorts,
  reg: Registry,
  args: Record<string, unknown>,
): Promise<McpToolOutcome> {
  const callProblems = saveCallProblems(args);
  if (callProblems.length) throw new McpToolError("INVALID_ARGUMENTS", { fields: callProblems });
  const planId = String(args.plan_id);
  const idempotencyKey = String(args.idempotency_key);

  const plan = await ports.siteResearch.findPlanById(planId);
  if (!plan) throw new McpToolError("PLAN_NOT_FOUND", { plan_id: planId });
  if (plan.mode === null) {
    throw new McpToolError("INVALID_ARGUMENTS", {
      fields: [
        {
          path: "plan_id",
          problem:
            "focused plans (without a mode) cannot be saved as a teardown report; complete the plan with confirm_teardown_plan (action `complete`) or plan a `quick` or `full` teardown to save a report (existing findings are reused)",
        },
      ],
    });
  }

  const callKind = saveCallOf(args);
  const saving = callKind === "save";
  const { intake, ...sent } = args as Record<string, unknown> & { intake?: CallIntake };
  const base = callKind === "check" ? null : await checkedDraft(ports, plan, String(args.draft_id));
  const { draft, unfit } =
    callKind === "change"
      ? changedDraft(base!, sent)
      : { draft: base?.draft ?? (sent as unknown as Draft), unfit: [] };
  // What earlier checks of this draft lost and nobody has sent again, and what this call lost
  const leftOut = [
    ...(callKind === "change" ? stillLeftOut(base!.warnings, args) : []),
    ...leftOutReminders([...(intake?.leftOut ?? []), ...unfit]),
  ];
  const language = draft.language ?? DEFAULT_LANGUAGE;
  const sha = draftSha256(draft);
  // Before the plan's status is looked at: a retry after a lost reply finds the plan already closed.
  const existing = saving
    ? await ports.siteResearch.findTeardownByIdempotency(plan.id, idempotencyKey)
    : null;
  if (existing) {
    if (existing.draftSha256 !== sha) {
      throw new McpToolError("INVALID_ARGUMENTS", {
        fields: [
          {
            path: "idempotency_key",
            problem: "this key was already used to save a different draft; use a new key to save another copy",
          },
        ],
      });
    }
    return okOutcome(
      {
        status: "saved",
        plan_id: plan.id,
        teardown_id: existing.id,
        url: teardownUrl(ports, existing.id, plan.host),
        created_at: existing.createdAt,
        replayed: true,
        spent_credits: credits(plan.spentUnits),
      },
      { notices: [notice("CACHED_RESULT")] },
    );
  }

  // Nothing to save, or being torn down in another conversation by now
  if (plan.status === "not_accepted" || plan.status === "replaced") throw planEnded(plan);
  if (saving && (plan.status === "collecting" || (plan.status === "awaiting_budget" && !plan.collectionFinishedAt))) {
    throw new McpToolError("INVALID_ARGUMENTS", {
      fields: [{ path: "plan_id", problem: "cannot save while automatic data collection is still running" }],
    });
  }

  const now = ports.clock.now();
  const [findings, evidenceRows, blocks] = await Promise.all([
    ports.siteResearch.getFindings(plan.host),
    ports.siteResearch.getEvidence(plan.host),
    drawableBlocks(ports, reg, plan.host),
  ]);
  const validFindings = findings.filter((f) => f.state === "valid");
  const evidence = new Map(
    evidenceRows.map((e) => [e.no, evidenceInfo({ ...e.line, kind: e.kind, url: e.url })]),
  );
  const media = new Map(
    evidenceRows.flatMap(({ line }) => storedImagesOf(line).map((image) => [image.sha256, image])),
  );
  const refs: RefContext<StoredFinding> = {
    reg,
    findings: new Map(validFindings.map((f) => [f.findingId, f])),
    latestByQuestion: latestFindings(reg, validFindings, now),
    evidence,
    numbersOf: (f) => f.evidenceNos,
  };

  const known = new Set(evidence.keys());
  const answers = { reg, findings: validFindings, now, numbersOf: refs.numbersOf };
  const lengthCheck = checkLengths(draft, language);
  const shapeErrs = figureShapeProblems(draft.figures ?? []);
  const resolved = await resolveDraftFigures(
    refs,
    draft.figures ?? [],
    shapeErrs,
    async (block) => blocks.get(block)?.panel ?? null,
  );
  const errors = [
    ...lengthCheck.hard,
    ...textProblems(draft, known),
    ...readerProblems(draft, known, answers),
    ...shapeErrs,
    ...resolved.problems,
  ];
  const figures = resolved.figures.map((figure, k): StoredFigure => {
    if (figure.kind === "data_block" || !resolved.sound[k]) return figure;
    const finished = ports.figures.finish(figure, k, { language, evidence, media });
    errors.push(...finished.problems);
    return finished.figure ? { ...figure, figure: finished.figure } : figure;
  });

  const required = requirementFrom(plan.scope.required);
  const coverage = coverageOf(reg, planFindings(plan, validFindings), now);
  const notServed = await serverFailures(ports, reg, plan);

  const warnings: DraftProblem[] = [
    ...namedPaths(draft, lengthCheck.soft),
    ...readerWarnings(draft, answers),
  ];
  const saveable = isCompleteDraft(draft, plan.mode);
  // A chapter that figures wait for is probably on its way
  const complete = saveable && !waitingFigures(draft).size;
  if (complete || saving) {
    warnings.push(
      ...selfReportedWarnings(draft, validFindings, refs.numbersOf),
      ...looseEndWarnings(reg, { findings: validFindings, notes: foldNotes(plan.scope.notes), now }),
    );
  }
  if (saving && !saveable) {
    errors.push({ code: "DRAFT_INCOMPLETE", path: "draft_id", problem: INCOMPLETE_DRAFT });
  }
  const ready = complete && !errors.length;
  if (ready) {
    const gaps = requirementGaps(required, coverage, notServed);
    warnings.unshift(...openQuestionsReminder(reg, gaps, notServed));
  }
  warnings.push(
    ...draftReminders(draft, {
      lengths: lengthCheck.lengths,
      screenshots: sentScreenshots(evidenceRows, plan.id),
      ready,
    }),
    ...overLimitReminders(intake?.overLimit ?? []),
  );
  // First of all what is not in the draft at all
  warnings.unshift(...leftOut, ...waitingReminder(draft));

  const notices: McpNotice[] = [];
  if (leftOut.length) notices.push(notice("PARTS_LEFT_OUT"));
  if (lengthCheck.soft.length) notices.push(notice("SOFT_LIMIT_EXCEEDED"));

  if (!saving || errors.length > 0) {
    const ok = errors.length === 0;
    // A save that did not go through leaves the stored draft as it was, ready to be changed.
    const draftId = saving ? String(args.draft_id) : newTaskId();
    const checked = {
      status: "checked",
      plan_id: plan.id,
      ok,
      complete,
      draft_id: draftId,
      ...checkResult(draft, { errors, warnings, lengths: lengthCheck.lengths, shown: resolved.shown }),
    };
    if (!saving) {
      await ports.siteResearch.saveTask({
        id: draftId,
        tool: "save_teardown_report",
        status: "done",
        result: { ...checked, draft },
        createdAt: now.toISOString(),
      });
    }
    const next: McpNextStep[] = [];
    if (!ok) next.push(nextStep("FIX_AND_RECHECK", { plan_id: plan.id, draft_id: draftId }));
    if (ok && complete && !saving) {
      next.push(
        nextStep("SAVE_AFTER_CHECK", {
          plan_id: plan.id,
          idempotency_key: idempotencyKey,
          draft_id: draftId,
        }),
      );
    }
    return okOutcome(replyToCall(checked, sent, base?.figures), { notices, ...(next.length ? { next } : {}) });
  }

  const teardownId = randomUUID();
  const keyFacts = savedKeyFacts(answers, draft.cover_lines);
  const scorecard = draft.include_scorecard ? savedScorecard(answers, draft.score_basis) : null;
  const cited = new Set([
    ...citedNumbers(draft),
    ...shownEvidence(figures, keyFacts, scorecard),
    ...Object.values(resolved.dataBlocks.refs ?? {}).flat(),
  ]);
  // A server that cannot judge records its judgments as not judged. That settles them for the agent, but
  // a reader finds no answer to them in the report
  const unjudged = new Set(validFindings.flatMap((f) => (f.extra?.unjudged === true ? [f.question] : [])));
  const { answered, missing, failed, expired } = requirementGaps(
    required,
    coverageOf(reg, planFindings(plan, validFindings.filter((f) => f.extra?.unjudged !== true)), now),
    (id) => unjudged.has(id) || notServed(id),
  );
  const createdAt = now.toISOString();
  const saved = await ports.siteResearch.saveTeardown({
    id: teardownId,
    host: plan.host,
    planId: plan.id,
    idempotencyKey,
    draftSha256: sha,
    language,
    mode: plan.mode,
    focus: plan.focus,
    onePager: draft.one_pager!,
    keyFacts,
    chapters: draft.chapters ?? [],
    figures,
    timeline: draft.timeline ?? [],
    dataBlocks: resolved.dataBlocks,
    scorecard,
    coverage: {
      questionsTotal: required.size,
      questionsAnswered: answered,
      units: [...new Set([...required.keys()].map((id) => reg.questions.get(id)!.unit))],
      handsOn: Object.keys(plan.scope.not_tested).length
        ? "skipped_no_browser"
        : [...required.keys()].some((id) => id.startsWith("hands_on."))
          ? "included"
          : "not_in_scope",
      missing: refsWithLevel(missing),
      failed: refsWithLevel(failed),
      expired: refsWithLevel(expired),
    },
    evidenceNos: [...cited],
    versions: { registry: reg.version },
    createdAt,
  });

  if (plan.status === "active" || (plan.status === "awaiting_budget" && plan.collectionFinishedAt)) {
    const nextState = nextPlanStatus(plan.status, { type: "complete" });
    if (nextState.ok) {
      const release = Math.max(0, plan.reservedUnits - plan.spentUnits);
      if (release > 0) await ports.billing.release(plan.id, release);
      await ports.siteResearch.updatePlan(plan.id, {
        status: nextState.status,
        reservedUnits: 0,
        closedAt: createdAt,
      });
    }
  }

  const url = teardownUrl(ports, saved.id, plan.host);
  return okOutcome(
    {
      status: "saved",
      plan_id: plan.id,
      teardown_id: saved.id,
      url,
      created_at: saved.createdAt,
      replayed: false,
      spent_credits: credits(plan.spentUnits),
    },
    { notices, next: [nextStep("SHARE_LINK", { url })] },
  );
}

/** How long get_task_result holds the call open for a running task, and how often it looks. */
const TASK_WAIT_MS = 20_000;
const TASK_POLL_MS = 250;

async function handleGetTaskResult(
  ports: CorePorts,
  args: Record<string, unknown>,
): Promise<McpToolOutcome> {
  const taskId = String(args.task_id ?? "");
  const deadline = Date.now() + TASK_WAIT_MS;
  let task = await ports.siteResearch.getTask(taskId);
  // Waiting here costs nothing; an agent that has to ask again rereads its whole context each time.
  while (task?.status === "pending" && Date.now() + TASK_POLL_MS < deadline) {
    await new Promise((resolve) => setTimeout(resolve, TASK_POLL_MS));
    task = await ports.siteResearch.getTask(taskId);
  }
  if (!task) {
    throw new McpToolError("TASK_NOT_FOUND");
  }
  if (task.status === "pending") {
    return okOutcome(
      {
        status: "pending",
        task_id: task.id,
        retry_after_seconds: 1,
        ...(task.progress ? { progress: task.progress } : {}),
      },
      { next: [nextStep("CHECK_TASK", { task_id: task.id })] },
    );
  }
  if (task.status === "failed") return taskFailedOutcome(task);
  // A checked draft is kept with its check; the reply gives the check alone, with every figure of the draft
  const { draft: _draft, ...checked } = task.result ?? {};
  const result = task.tool === "save_teardown_report" ? checked : (task.result ?? {});
  return okOutcome({
    status: "done",
    task_id: task.id,
    tool: task.tool,
    result: isMcpToolName(task.tool) ? withoutEmptyFields(slowResultSchema(task.tool), result) : result,
  });
}

/** What the finished result of a slow call holds: the tool's own result, or its background one. */
function slowResultSchema(tool: McpToolName): Record<string, unknown> {
  return mcpToolTerms(tool).background_result ?? mcpToolDefinition(tool).outputSchema;
}

function isSafePlaybookId(id: string): boolean {
  return id.length > 0 && id.length <= 80 && !/[\\/\0]/.test(id) && !id.includes("..");
}

// The self-hosted server cannot see the official library, so it reports the base it knows and nothing
// newer, and leaves the official labels unknown.
function localUpstreamStatus(upstream: StoredPrivatePlaybookSummary["upstream"]): Record<string, unknown> | null {
  return upstream
    ? {
        playbook_id: upstream.playbook_id,
        version: upstream.version,
        version_label: null,
        current_version: null,
        current_version_label: null,
        behind: null,
        withdrawn: null,
      }
    : null;
}

/** The page that shows a private playbook, when this runtime has one. */
function playbookLink(
  ports: CorePorts,
  privatePlaybookId: string,
  withholdUrl = false,
): { url?: string } {
  if (withholdUrl) return {};
  const url = ports.privatePlaybooks?.playbookUrl?.(privatePlaybookId);
  return url ? { url } : {};
}

function computePlaybookContentFingerprint(
  detail: Pick<StoredPrivatePlaybookDetail, "title" | "summary" | "appliesTo" | "content">,
): string {
  const { history: _ignoredHistory, ...contentWithoutHistory } = ensurePlaybookStepIds(detail.content);
  return createHash("sha256")
    .update(
      JSON.stringify({
        title: detail.title,
        summary: detail.summary,
        appliesTo: detail.appliesTo ?? null,
        content: contentWithoutHistory,
      }),
    )
    .digest("hex")
    .slice(0, 32);
}

function computePlaybookReviewFingerprint(
  detail: Pick<StoredPrivatePlaybookDetail, "baseVersion" | "title" | "summary" | "appliesTo" | "content">,
): string {
  return `v${detail.baseVersion}:${computePlaybookContentFingerprint(detail)}`;
}

function generatePlaybookReviewToken(baseVersion: number, fingerprint: string): string {
  const nonce = randomUUID().replace(/-/g, "").slice(0, 16);
  return `rev_v${baseVersion}_${fingerprint.slice(-12)}_${nonce}`;
}

async function isPrivatePlaybookUrlWithheld(
  ports: CorePorts,
  item: Pick<StoredPrivatePlaybookSummary, "privatePlaybookId" | "knowledgeStatus" | "archived">,
): Promise<boolean> {
  if (!ports.playbookVerification) return false;
  const state = await ports.playbookVerification.getVerificationState(item.privatePlaybookId);
  return shouldWithholdPrivatePlaybookUrl(state, item.knowledgeStatus, item.archived);
}

async function withheldPrivatePlaybookIds(
  ports: CorePorts,
  items: readonly Pick<
    StoredPrivatePlaybookSummary,
    "privatePlaybookId" | "knowledgeStatus" | "archived"
  >[],
): Promise<Set<string>> {
  const out = new Set<string>();
  if (!ports.playbookVerification || items.length === 0) return out;
  const candidateIds = items
    .filter((item) => !item.archived && saveRequiresPlaybookVerification(item.knowledgeStatus))
    .map((item) => item.privatePlaybookId);
  if (candidateIds.length === 0) return out;

  let byId: ReadonlyMap<string, PlaybookVerificationStateRecord>;
  if (ports.playbookVerification.getVerificationStates) {
    byId = await ports.playbookVerification.getVerificationStates(candidateIds);
  } else {
    const entries = await Promise.all(
      candidateIds.map(async (id) => [id, await ports.playbookVerification!.getVerificationState(id)] as const),
    );
    const map = new Map<string, PlaybookVerificationStateRecord>();
    for (const [id, st] of entries) {
      if (st) map.set(id, st);
    }
    byId = map;
  }

  for (const item of items) {
    const state = byId.get(item.privatePlaybookId) ?? null;
    if (shouldWithholdPrivatePlaybookUrl(state, item.knowledgeStatus, item.archived)) {
      out.add(item.privatePlaybookId);
    }
  }
  return out;
}

async function collectAndRecordSaveCatchupNudges(
  ports: CorePorts,
  nowDate: Date,
  excludePrivatePlaybookId?: string,
): Promise<string[]> {
  if (!ports.playbookVerification) return [];
  const nowMs = nowDate.getTime();
  const nowIso = nowDate.toISOString();
  const unverified = await ports.playbookVerification.listUnverifiedStates();
  const nudgedIds: string[] = [];
  for (const state of unverified) {
    if (!isEligibleForSaveCatchupNudge(state, nowMs, excludePrivatePlaybookId)) continue;
    if (ports.privatePlaybooks) {
      const detail = await ports.privatePlaybooks.getPrivatePlaybook(state.privatePlaybookId);
      if (!detail || detail.archived || !saveRequiresPlaybookVerification(detail.knowledgeStatus)) continue;
    }
    await ports.playbookVerification.setVerificationState({
      ...state,
      nudgeCount: state.nudgeCount + 1,
      lastNudgedAt: nowIso,
    });
    nudgedIds.push(state.privatePlaybookId);
    if (nudgedIds.length >= 5) break;
  }
  return nudgedIds;
}

function formatPrivatePlaybookSummary(
  ports: CorePorts,
  item: StoredPrivatePlaybookSummary,
  options?: { withholdUrl?: boolean },
): Record<string, unknown> {
  return {
    private_playbook_id: item.privatePlaybookId,
    storage: item.storage,
    ...playbookLink(ports, item.privatePlaybookId, options?.withholdUrl === true),
    title: item.title,
    tags: [...item.tags],
    custom_tags: [...item.customTags],
    summary: item.summary,
    entry_kind: item.entryKind,
    knowledge_status: item.knowledgeStatus,
    conditions: { ...item.conditions },
    best_for: item.bestFor,
    skip_if: item.skipIf,
    basis: item.basis ?? null,
    applies_to: item.appliesTo,
    source_urls: [...item.sourceUrls],
    related_ids: [...item.relatedIds],
    base_version: item.baseVersion,
    version_label: item.versionLabel,
    archived: item.archived,
    import_key: item.importKey,
    location: item.location,
    upstream: localUpstreamStatus(item.upstream),
    official_relations: (item.officialRelations ?? []).map((rel) => ({ ...rel })),
    merged_into_playbook_id: item.mergedInto ?? null,
    archive_note: item.archiveNote ?? null,
    updated_at: item.updatedAt,
  };
}

function formatPrivatePlaybookDedupItem(item: StoredPrivatePlaybookSummary): Record<string, unknown> {
  return {
    private_playbook_id: item.privatePlaybookId,
    title: item.title,
    summary: item.summary,
    entry_kind: item.entryKind,
    tags: [...item.tags],
    source_urls: [...item.sourceUrls],
  };
}

async function hasStoredNoteForProject(
  ports: CorePorts,
  playbookIds: readonly string[],
  projectId: string,
): Promise<boolean> {
  if (!ports.playbookNotes) return false;
  for (const id of playbookIds) {
    const trimmed = id.trim();
    if (!trimmed) continue;
    const rows = await ports.playbookNotes.getPlaybookNotes(trimmed, { projectId });
    if (rows.some((entry) => entry.project_id === projectId)) return true;
  }
  return false;
}

async function resolveMyNotesForRead(
  ports: CorePorts,
  playbookId: string,
  steps: readonly PlaybookStep[],
  projectId?: string,
  stepsKnown = true,
): Promise<StoredPlaybookMyNotes[]> {
  if (!ports.playbookNotes) return [];
  const rawNotes = await ports.playbookNotes.getPlaybookNotes(
    playbookId,
    projectId !== undefined ? { projectId } : undefined,
  );
  if (rawNotes.length === 0) return [];
  const reconciled = stepsKnown ? reconcileMyNotesStepIds(rawNotes, steps) : rawNotes;
  const projectLookup = new Map<
    string,
    { name: string | null; domain: string | null; deleted: boolean }
  >();
  for (const entry of reconciled) {
    if (entry.project_id && !projectLookup.has(entry.project_id)) {
      if (ports.projects) {
        const proj = await ports.projects.getProjectById(entry.project_id);
        projectLookup.set(
          entry.project_id,
          proj
            ? { name: proj.name, domain: proj.myDomain ?? null, deleted: false }
            : { name: null, domain: null, deleted: true },
        );
      } else {
        projectLookup.set(entry.project_id, { name: null, domain: null, deleted: false });
      }
    }
  }
  return reconciled.map((entry) => {
    if (!entry.project_id) {
      return { ...entry, project_name: null, project_domain: null };
    }
    const info = projectLookup.get(entry.project_id);
    return {
      ...entry,
      project_name: info ? info.name : null,
      project_domain: info ? info.domain : null,
      ...(info?.deleted ? { project_deleted: true } : {}),
    };
  });
}

async function findActiveForkForOfficialPlaybook(
  ports: CorePorts,
  officialPlaybookId: string,
): Promise<StoredPrivatePlaybookSummary | null> {
  if (!ports.privatePlaybooks) return null;
  const all = await ports.privatePlaybooks.listPrivatePlaybooks({
    includeArchived: false,
    includeSuperseded: true,
  });
  const candidates = new Set<string>([officialPlaybookId]);
  if (isLocalPrivatePlaybookId(officialPlaybookId)) {
    candidates.add(officialPlaybookId.slice(LOCAL_PRIVATE_PLAYBOOK_PREFIX.length));
  } else {
    candidates.add(`${LOCAL_PRIVATE_PLAYBOOK_PREFIX}${officialPlaybookId}`);
  }
  return (
    all.find(
      (item) =>
        item.upstream?.playbook_id &&
        candidates.has(item.upstream.playbook_id) &&
        !candidates.has(item.privatePlaybookId),
    ) ?? null
  );
}

/**
 * The text of a playbook file when it says something its structured content does not: it was written
 * by hand, or edited since. Otherwise the text is the content over again, and is left out.
 */
function handWrittenBody(item: {
  title: string;
  summary: string;
  content: PlaybookContent;
  bodyMarkdown: string;
}): string | null {
  const words = (text: string) => text.replace(/\s+/g, " ").trim();
  const rendered = renderPlaybookMarkdown(item.title, item.summary, item.content);
  return words(item.bodyMarkdown) === words(rendered) ? null : item.bodyMarkdown;
}

function formatPrivatePlaybookDetail(
  ports: CorePorts,
  item: StoredPrivatePlaybookDetail,
  includeRevisions: boolean,
  fields?: readonly string[],
  myNotes?: readonly StoredPlaybookMyNotes[],
  options?: { withholdUrl?: boolean },
): Record<string, unknown> {
  const contentWithIds = ensurePlaybookStepIds(item.content);
  return {
    ...formatPrivatePlaybookSummary(ports, item, options),
    content: projectPlaybookContentFields(contentWithIds, fields),
    // Asked for some sections only, the whole hand-written text would bring back what was left out
    body_markdown: fields?.length ? null : handWrittenBody(item),
    ...(myNotes !== undefined ? { my_notes: myNotes } : {}),
    ...(includeRevisions
      ? {
          revisions: (item.revisions ?? []).map((rev) => ({
            version: rev.version,
            version_label: rev.versionLabel,
            change_type: rev.changeType,
            title: rev.title,
            custom_tags: [...rev.customTags],
            summary: rev.summary,
            applies_to: rev.appliesTo,
            content: rev.content,
            body_markdown: handWrittenBody(rev),
            source: rev.source,
            created_at: rev.createdAt,
          })),
        }
      : {}),
  };
}

/** The user's own playbooks, by everything a link can call them: their id, and the name of their file. */
async function ownPlaybooksByLink(ports: CorePorts): Promise<Map<string, StoredPrivatePlaybookSummary>> {
  const own = (await ports.privatePlaybooks?.listPrivatePlaybooks({ includeArchived: true, includeSuperseded: true })) ?? [];
  const byLink = new Map(own.map((item) => [stripFileExtension(item.location ?? ""), item]));
  for (const item of own) byLink.set(item.privatePlaybookId, item);
  return byLink;
}

/** Sends back a new link that leads to no playbook here, such as one whose id was copied wrong: nobody could open it. */
async function refuseUnknownLinks(
  ports: CorePorts,
  written: { content?: unknown; patch?: unknown },
  had: Pick<PlaybookContent, "related"> | null | undefined,
): Promise<void> {
  const links = newPlaybookLinks({ content: written.content, patch: written.patch as PlaybookEvolutionPatch | undefined }, had);
  if (links.length === 0) return;
  const own = await ownPlaybooksByLink(ports);
  const found = await Promise.all(
    links.map(async ({ id }) => own.has(id) || Boolean(await ports.playbooks?.getLocalPlaybook(id))),
  );
  const issues = unknownLinkIssues(links.filter((_, at) => !found[at]));
  if (issues.length === 0) return;
  const said = issues.slice(0, 3).map((issue) => `${issue.code} (${issue.path}): ${issue.message}`);
  throw new McpToolError("PLAYBOOK_VALIDATION_FAILED", { issues }, undefined, said.join("; "));
}

/** An archived playbook, or one another has replaced, is no longer worth following a link to. */
const isCurrent = (item: StoredPrivatePlaybookSummary): boolean => !item.archived && item.knowledgeStatus !== "superseded";

/** Names, next to each listed row, the playbooks it links to. Reads the library again only when a row links to any. */
async function withSeeAlso(
  ports: CorePorts,
  items: ReadonlyArray<{ links?: readonly PlaybookLink[] }>,
  rows: ReadonlyArray<Record<string, unknown>>,
): Promise<Array<Record<string, unknown>>> {
  if (!items.some((item) => item.links?.length)) return [...rows];
  const own = await ownPlaybooksByLink(ports);
  const titles = new Map([...own.values()].filter(isCurrent).map((item) => [item.privatePlaybookId, item.title]));
  return rows.map((row, at) => {
    // A link may go by file name, and every tool opens the id
    const linked = (items[at]!.links ?? []).map((link) => ({ ...link, id: own.get(link.id)?.privatePlaybookId ?? link.id }));
    const seeAlso = playbookSeeAlso(linked, titles);
    return seeAlso.length > 0 ? { ...row, see_also: seeAlso } : row;
  });
}

interface LocalRelatedPlaybook {
  id: string;
  storage: string;
  title: string;
  summary: string;
  tags: string[];
  knowledge_status: string;
  relation?: PlaybookLinkRelation;
  why: string;
}

async function resolveLocalRelatedPlaybooks(
  ports: CorePorts,
  // An entry stored without the field links to nothing
  related: readonly PlaybookRelatedLink[] | undefined,
  library?: ReadonlyMap<string, StoredPrivatePlaybookSummary>,
): Promise<LocalRelatedPlaybook[]> {
  if (!related?.length) return [];
  const own = library ?? (await ownPlaybooksByLink(ports));
  const out: LocalRelatedPlaybook[] = [];
  for (const rel of inReadingOrder(related)) {
    const relation = isPlaybookLinkRelation(rel.relation) ? { relation: rel.relation } : {};
    const priv = own.get(rel.id);
    if (priv) {
      if (!isCurrent(priv)) continue;
      out.push({
        id: priv.privatePlaybookId,
        storage: priv.storage,
        title: priv.title,
        summary: priv.summary,
        tags: [...priv.tags],
        knowledge_status: priv.knowledgeStatus,
        ...relation,
        why: rel.why,
      });
      continue;
    }
    if (ports.playbooks) {
      const local = await ports.playbooks.getLocalPlaybook(rel.id);
      if (local) {
        out.push({
          id: local.playbookId,
          storage: "local",
          title: local.title,
          summary: local.summary,
          tags: [...local.tags],
          knowledge_status: local.knowledgeStatus,
          ...relation,
          why: rel.why,
        });
      }
    }
  }
  return out;
}

function compareIsoDesc(a: string, b: string): number {
  const ta = Date.parse(a);
  const tb = Date.parse(b);
  if (Number.isFinite(ta) && Number.isFinite(tb) && ta !== tb) {
    return tb - ta;
  }
  if (b !== a) return b < a ? -1 : 1;
  return 0;
}

function newestPrivateFirst(items: readonly StoredPrivatePlaybookSummary[]): StoredPrivatePlaybookSummary[] {
  return [...items].sort(
    (a, b) => compareIsoDesc(a.updatedAt, b.updatedAt) || a.privatePlaybookId.localeCompare(b.privatePlaybookId),
  );
}

/** Most playbooks one page of a search lists. */
const SEARCH_PAGE_MOST = 30;

/** What an answer about playbooks holds besides its rows: counts, the next step, where the files are. */
const PLAYBOOK_ENVELOPE_CHARS = 2_500;

/** Most logs of a project that are read for where its playbooks stand. */
const PROJECT_LOGS_MOST = 200;

const NO_CLOSE_MATCH_LOCAL =
  "None of the user's playbooks has half of these words or more. Try fewer words, or others they may have used, or list them all without `query`.";

function stripFileExtension(fileName: string): string {
  return fileName.replace(/\.(md|yaml|yml)$/i, "");
}

function parseOptionalConditionFilters(args: Record<string, unknown>): {
  budget?: PlaybookBudgetCondition;
  cadence?: PlaybookCadenceCondition;
  teamSize?: PlaybookTeamSizeCondition;
  timeToResults?: PlaybookTimeToResultsCondition;
} {
  const problems: Array<{ path: string; problem: string }> = [];
  let budget: PlaybookBudgetCondition | undefined;
  let cadence: PlaybookCadenceCondition | undefined;
  let teamSize: PlaybookTeamSizeCondition | undefined;
  let timeToResults: PlaybookTimeToResultsCondition | undefined;

  if (typeof args.budget === "string" && args.budget.trim()) {
    const norm = normalizePlaybookBudgetCondition(args.budget);
    if (!norm) problems.push({ path: "budget", problem: `unknown budget condition "${args.budget.trim()}"` });
    else budget = norm;
  }
  if (typeof args.cadence === "string" && args.cadence.trim()) {
    const norm = normalizePlaybookCadenceCondition(args.cadence);
    if (!norm) problems.push({ path: "cadence", problem: `unknown cadence condition "${args.cadence.trim()}"` });
    else cadence = norm;
  }
  if (typeof args.team_size === "string" && args.team_size.trim()) {
    const norm = normalizePlaybookTeamSizeCondition(args.team_size);
    if (!norm) problems.push({ path: "team_size", problem: `unknown team_size condition "${args.team_size.trim()}"` });
    else teamSize = norm;
  }
  if (typeof args.time_to_results === "string" && args.time_to_results.trim()) {
    const norm = normalizePlaybookTimeToResultsCondition(args.time_to_results);
    if (!norm) {
      problems.push({
        path: "time_to_results",
        problem: `unknown time_to_results condition "${args.time_to_results.trim()}"`,
      });
    } else {
      timeToResults = norm;
    }
  }
  if (problems.length > 0) {
    throw new McpToolError("INVALID_ARGUMENTS", { fields: problems });
  }
  return { budget, cadence, teamSize, timeToResults };
}

/** A local playbook's tag has no name but its slug. */
const localTagName = (tag: string): { name: string; at: number } => ({ name: tag.replaceAll("_", " "), at: 0 });

/** The library here is the user's own files. Their tags have no names, and nothing says which one is under which. */
const LOCAL_INDEX_SHAPE = { children: [] };

type OwnPlaybooks = Awaited<ReturnType<typeof ownPlaybooksByLink>>;

/** A log may name a playbook by its id or by its file; both are the same one. */
const ownPlaybookId = (own: OwnPlaybooks, id: string): string => own.get(id)?.privatePlaybookId ?? id;

/** Where each playbook on a project stands, the latest change first. `logs` come newest first. */
function localPlaybookStates(logs: readonly StoredProjectLog[], own: OwnPlaybooks): StoredProjectPlaybookState[] {
  return playbookStatesFromLogs(
    logs.map((log) => (log.playbookId ? { ...log, playbookId: ownPlaybookId(own, log.playbookId) } : log)),
  );
}

/** How far each playbook on a project has come, by the id its file is listed under. */
async function localProjectStatuses(ports: CorePorts, projectId: unknown): Promise<(playbookId: string) => PlaybookStatus | null> {
  if (typeof projectId !== "string" || !ports.projects) return () => null;
  if (!(await ports.projects.getProjectById(projectId))) throw new McpToolError("PROJECT_NOT_FOUND", { project_id: projectId });
  const own = await ownPlaybooksByLink(ports);
  const states = localPlaybookStates(await ports.projects.getProjectLogs(projectId, PROJECT_LOGS_MOST), own);
  const byId = new Map(states.map((state) => [state.playbookId, state.status]));
  return (playbookId) => byId.get(ownPlaybookId(own, playbookId)) ?? null;
}

async function handlePlaybookIndex(ports: CorePorts, args: Record<string, unknown>): Promise<McpToolOutcome> {
  const call = readPlaybookIndexCall(args);
  const tags = [...new Set(call.tags.map((tag) => normalizePlaybookTagId(tag) ?? tag.toLowerCase()))];
  const unknownGroups = (call.groups ?? []).filter((key) => !indexGroupKeys(LOCAL_INDEX_SHAPE).includes(key));
  if (unknownGroups.length > 0) {
    throw new McpToolError("INVALID_ARGUMENTS", {
      fields: unknownGroups.map((key) => ({
        path: "groups",
        problem: `unknown group "${key}"; this tag has ${indexGroupKeys(LOCAL_INDEX_SHAPE).join(", ")}`,
      })),
    });
  }
  const statusOf = await localProjectStatuses(ports, args.project_id);
  const library =
    (await ports.playbooks?.searchLocalPlaybooks({ tags, includeSuperseded: false, limit: Number.MAX_SAFE_INTEGER })) ?? [];
  const indexed = tags.map((tag) => {
    const tagged = library.filter((item) => item.tags.includes(tag));
    return {
      tag,
      name: localTagName(tag).name,
      total: tagged.length,
      groups: groupPlaybooks(
        tagged,
        (item) => ({ id: item.playbookId, tags: item.tags, status: item.knowledgeStatus, updatedAt: item.updatedAt }),
        LOCAL_INDEX_SHAPE,
        call.groups ?? undefined,
      ),
    };
  });
  const writer = {
    id: (item: LocalPlaybookSummary) => item.playbookId,
    row: (item: LocalPlaybookSummary) => ({
      playbook_id: item.playbookId,
      title: item.title,
      knowledge_status: item.knowledgeStatus,
      ...(item.entryKind === "claim_check" ? { entry_kind: item.entryKind } : {}),
      ...(statusOf(item.playbookId) ? { project_status: statusOf(item.playbookId) } : {}),
    }),
    sizeOf: (value: unknown) => resultText(value, "index").length,
  };
  const chars = PLAYBOOK_ANSWER_CHARS - PLAYBOOK_ENVELOPE_CHARS;
  const paged = call.groups ? pagePlaybookIndex(indexed[0]!, writer, { chars, from: call.from }) : null;
  const { index, complete } = paged
    ? { index: paged.index, complete: true }
    : writePlaybookIndex(indexed, writer, { chars, titles: call.titles });
  const next = [
    ...(complete ? [] : [nextStep("OPEN_GROUPS")]),
    ...(index.some((tag) => tag.groups.some((group) => group.playbooks?.length)) ? [nextStep("READ_CARDS", { detail: "card" })] : []),
  ];
  return okOutcome(
    {
      mode: "index",
      as_of_month: null,
      storage: "local",
      total: library.length,
      next_cursor: paged?.next ? writeIndexCursor(paged.next) : null,
      index,
      playbooks: [],
      local_guidance: localPlaybooksNote(ports),
    },
    next.length ? { next } : {},
  );
}

/** Where the playbooks of this server come from, and what it does not have. */
function localPlaybooksNote(ports: CorePorts): string {
  const folder = ports.playbooks
    ? `This self-hosted server reads only your own YAML or Markdown playbooks from ${ports.playbooks.playbooksDir} (set QUIETWINNERS_PLAYBOOKS_DIR to use another folder).`
    : "This self-hosted server has no playbooks folder configured.";
  return `${folder} The official playbook library with monthly stats and examples is part of the Quiet Winners cloud version.`;
}

async function handleSearchPlaybooks(
  ports: CorePorts,
  args: Record<string, unknown>,
): Promise<McpToolOutcome> {
  if (args.mode === "index") return handlePlaybookIndex(ports, args);
  checkPlaybookLookup(args);
  if (args.mode === "catalog") {
    let localCatalogSize = 0;
    if (ports.playbooks) {
      if (typeof ports.playbooks.countLocalPlaybooks === "function") {
        localCatalogSize = await ports.playbooks.countLocalPlaybooks({ includeSuperseded: false });
      } else {
        localCatalogSize = (
          await ports.playbooks.searchLocalPlaybooks({ includeSuperseded: false, limit: Number.MAX_SAFE_INTEGER })
        ).length;
      }
    }
    return okOutcome(
      {
        mode: "catalog",
        as_of_month: null,
        storage: "local",
        catalog_size: localCatalogSize,
        total: 0,
        playbooks: [],
        catalog: { areas: [] },
        local_guidance:
          "The official tag catalog is part of the Quiet Winners cloud version; this self-hosted server only reads your own playbook files.",
      },
    );
  }

  if (typeof args.project_id === "string" && ports.projects) {
    const project = await ports.projects.getProjectById(args.project_id);
    if (!project) {
      throw new McpToolError("PROJECT_NOT_FOUND", { project_id: args.project_id });
    }
  }

  const includePrivate = args.include_private === true;
  const includeSuperseded = args.include_superseded === true;
  const withRisingSites = args.with_rising_sites === true;
  const limit = Math.min(typeof args.limit === "number" ? args.limit : 20, SEARCH_PAGE_MOST);
  const query = typeof args.query === "string" ? args.query.trim() : "";

  const rawArea = typeof args.area === "string" && args.area.trim() ? args.area.trim() : undefined;
  if (rawArea && !normalizePlaybookTagGroup(rawArea)) {
    throw new McpToolError("INVALID_ARGUMENTS", {
      fields: [{ path: "area", problem: `unknown area "${rawArea}"` }],
    });
  }

  const rawTags = [
    ...(Array.isArray(args.tags) ? args.tags.map((t) => String(t).trim()).filter(Boolean) : []),
    ...(typeof args.tag === "string" && args.tag.trim() ? [args.tag.trim()] : []),
  ];
  const normalizedTags = rawTags
    .map((t) => normalizePlaybookTagId(t) ?? t.toLowerCase())
    .filter((t, idx, arr) => Boolean(t) && arr.indexOf(t) === idx);

  // A project on file here says nothing about money or channels, so only what this call says about them counts
  const context = (args.context_override ?? {}) as {
    budget_tier?: BudgetTier;
    exclusions?: { channels?: string[] };
  };
  const unsearched = !query && normalizedTags.length === 0;
  const projectOnly = unsearched && (typeof args.project_id === "string" || args.context_override !== undefined);
  const isRuledOut = ruledOut(context.exclusions?.channels ?? []);

  const { budget, cadence, teamSize, timeToResults } = parseOptionalConditionFilters(args);
  const filters = {
    tags: normalizedTags.length ? normalizedTags : undefined,
    budget,
    cadence,
    teamSize,
    timeToResults,
    includeSuperseded,
  };

  let localPrivateRaw: StoredPrivatePlaybookSummary[] = [];
  let privateHits: PrivatePlaybookSearchHit[] | undefined;
  if (includePrivate) {
    const listed = ports.privatePlaybooks
      ? await ports.privatePlaybooks.listPrivatePlaybooks({ ...filters, includeArchived: false })
      : [];
    localPrivateRaw = query ? rankPrivatePlaybooks(newestPrivateFirst(listed), query) : newestPrivateFirst(listed);
    const withheldIds = await withheldPrivatePlaybookIds(ports, localPrivateRaw);
    privateHits = localPrivateRaw.slice(0, Math.max(1, limit)).map((item) => ({
      ...toPrivatePlaybookSearchHit(item),
      ...playbookLink(ports, item.privatePlaybookId, withheldIds.has(item.privatePlaybookId)),
    }));
  }

  const sameLocalStore = Boolean(
    includePrivate &&
      ports.playbooks &&
      ports.privatePlaybooks &&
      (ports.playbooks as unknown) === (ports.privatePlaybooks as unknown),
  );
  let localCatalogSize = 0;
  if (ports.playbooks && !sameLocalStore) {
    if (typeof ports.playbooks.countLocalPlaybooks === "function") {
      localCatalogSize = await ports.playbooks.countLocalPlaybooks({ includeSuperseded });
    } else {
      localCatalogSize = (
        await ports.playbooks.searchLocalPlaybooks({ includeSuperseded, limit: Number.MAX_SAFE_INTEGER })
      ).length;
    }
  }
  let listed =
    ports.playbooks && !sameLocalStore && !withRisingSites
      ? await ports.playbooks.searchLocalPlaybooks({ ...filters, limit: Number.MAX_SAFE_INTEGER })
      : [];
  if (includePrivate && listed.length > 0 && localPrivateRaw.length > 0) {
    const privateKeys = new Set<string>();
    for (const item of localPrivateRaw) {
      privateKeys.add(item.privatePlaybookId);
      if (item.location) {
        privateKeys.add(stripFileExtension(item.location));
      }
    }
    listed = listed.filter(
      (item) =>
        !privateKeys.has(item.playbookId) &&
        !privateKeys.has(`${LOCAL_PRIVATE_PLAYBOOK_PREFIX}${item.playbookId}`),
    );
  }
  listed = listed.filter(
    (item) =>
      !isRuledOut(item.tags) && (!projectOnly || withinBudget(item.conditions, context.budget_tier ?? null)),
  );

  const mixed = mixPlaybooks(
    listed,
    (item) => ({
      id: item.playbookId,
      tag: item.tags[0] ?? null,
      risingSites: 0,
      status: item.knowledgeStatus,
      updatedAt: item.updatedAt,
    }),
    () => null,
  );
  const tagWords = playbookTagWords();
  const ranked = query
    ? rankPlaybooksByWords(mixed, query, (item) => ({
        title: item.title,
        tags: [tagWords.textOf(item.tags), ...(item.customTags ?? [])].join("\n"),
        body: [item.summary, item.bestFor, item.basis].filter(Boolean).join("\n"),
        status: item.knowledgeStatus,
      }))
    : null;
  const matched = ranked?.hits ?? mixed;
  // No local playbook has rising sites, so sorting by them leaves the order as it is
  if (args.sort === "updated") {
    const isClose = (item: (typeof matched)[number]) => Number(ranked?.close.has(item) ?? true);
    matched.sort((a, b) => isClose(b) - isClose(a) || compareIsoDesc(a.updatedAt, b.updatedAt));
  }

  const { items: localItems, next: nextCursor } = pageOf(matched, { ...args, limit }, SEARCH_PAGE_MOST);
  const rows = await withSeeAlso(ports, localItems, localItems.map((item) => ({
    playbook_id: item.playbookId,
    title: item.title,
    summary: item.summary,
    entry_kind: item.entryKind,
    knowledge_status: item.knowledgeStatus,
    tags: [...item.tags],
    conditions: { ...item.conditions },
    best_for: item.bestFor,
    skip_if: item.skipIf,
    basis: item.basis,
    is_sample: false,
    rising_sites_count: 0,
    stats_period: null,
    adopted_count: null,
    source_urls: [...item.sourceUrls],
    related_ids: [...item.relatedIds],
    steps_count: item.stepsCount,
    examples_count: 0,
    version_label: item.versionLabel,
    updated_at: item.updatedAt,
    requires_membership: false,
  })));
  const mine = privateHits && await withSeeAlso(
    ports,
    privateHits.map((hit) => localPrivateRaw.find((item) => item.privatePlaybookId === hit.private_playbook_id)!),
    privateHits.map((hit) => ({ ...hit })),
  );
  const matchedTags = ranked?.hits.length
    ? tallyTags(ranked.hits.slice(0, MATCHED_TAGS_FROM), localTagName).slice(0, MATCHED_TAGS_MOST)
    : undefined;
  const tagCounts = projectOnly ? tallyTags(matched, localTagName) : undefined;
  // What does not fit goes on the next page; the user's own take the room that is left
  const counts = [matchedTags, tagCounts].reduce((sum, tags) => sum + (tags ? resultText(tags).length : 0), 0);
  const room = PLAYBOOK_ANSWER_CHARS - PLAYBOOK_ENVELOPE_CHARS - counts;
  const shown = rows.slice(0, rowsThatFit(rows, room));
  const taken = shown.reduce((sum, row) => sum + JSON.stringify(row).length + 4, 0);
  const mineShown = mine?.slice(0, rowsThatFit(mine, room - taken, shown.length > 0 ? 0 : 1));
  const offset = typeof args.cursor === "string" ? (decodeCursor(args.cursor) ?? 0) : 0;

  const next: McpNextStep[] = [];
  if (shown.length > 0) next.push(nextStep("READ_CARDS", { detail: "card" }));
  if (mineShown?.length) {
    next.push(nextStep("INSPECT_PRIVATE_PLAYBOOKS", { private_playbook_id: mineShown[0]!.private_playbook_id }));
  }
  const nothingMatched = Boolean(query) && matched.length === 0 && !privateHits?.length;

  return okOutcome(
    {
      mode: "list",
      as_of_month: null,
      storage: "local",
      catalog_size: localCatalogSize,
      total: ranked ? ranked.close.size : matched.length,
      next_cursor: shown.length < rows.length ? encodeCursor(offset + shown.length) : nextCursor,
      ...(matchedTags ? { matched_tags: matchedTags } : {}),
      ...(tagCounts ? { tag_counts: tagCounts } : {}),
      playbooks: shown,
      ...(mineShown ? { private_playbooks: mineShown } : {}),
      local_guidance: localPlaybooksNote(ports),
    },
    {
      ...(next.length ? { next } : {}),
      ...(nothingMatched ? { notices: [notice("NO_CLOSE_MATCH", "query", NO_CLOSE_MATCH_LOCAL)] } : {}),
    },
  );
}

/** A playbook file opens by its own name, or by the id that links and `get_my_playbooks` use for it. */
async function openLocalPlaybook(ports: CorePorts, id: string): Promise<LocalPlaybookDetail | null> {
  if (!ports.playbooks) return null;
  const byName = await ports.playbooks.getLocalPlaybook(id);
  if (byName || !isLocalPrivatePlaybookId(id) || !ports.privatePlaybooks) return byName;
  const location = (await ownPlaybooksByLink(ports)).get(id)?.location;
  return location ? ports.playbooks.getLocalPlaybook(stripFileExtension(location)) : null;
}

/** A playbook in short, to choose from: whom it suits, what it needs first, and what it links to. */
async function localPlaybookCard(
  ports: CorePorts,
  item: LocalPlaybookDetail,
  own: ReadonlyMap<string, StoredPrivatePlaybookSummary>,
): Promise<Record<string, unknown>> {
  const saved = own.get(item.playbookId);
  const related = await resolveLocalRelatedPlaybooks(ports, item.content.related, own);
  return {
    playbook_id: item.playbookId,
    ...(saved ? playbookLink(ports, saved.privatePlaybookId, await isPrivatePlaybookUrlWithheld(ports, saved)) : {}),
    title: item.title,
    summary: item.summary,
    entry_kind: item.entryKind,
    knowledge_status: item.knowledgeStatus,
    basis: item.basis,
    best_for: item.bestFor,
    skip_if: item.skipIf,
    conditions: { ...item.conditions },
    prerequisites: item.content.how_to?.prerequisites ?? null,
    related: related.map(({ id, title, relation, why }) => ({ id, title, ...(relation ? { relation } : {}), why })),
    has_objections: Boolean(item.content.objections?.length),
  };
}

async function handlePlaybookCards(ports: CorePorts, args: Record<string, unknown>): Promise<McpToolOutcome> {
  checkPlaybookCards(args);
  const ids = [...new Set((Array.isArray(args.playbook_ids) ? args.playbook_ids : [args.playbook_id]).map((id) => String(id).trim()))];
  const unsafe = ids.filter((id) => !isSafePlaybookId(id));
  if (unsafe.length > 0) {
    throw new McpToolError("INVALID_ARGUMENTS", { fields: [{ path: "playbook_ids", problem: "invalid playbook identifier" }] });
  }
  const own = await ownPlaybooksByLink(ports);
  const cards: Array<Record<string, unknown>> = [];
  const missing: string[] = [];
  for (const id of ids) {
    const item = await openLocalPlaybook(ports, id);
    if (item) cards.push(await localPlaybookCard(ports, item, own));
    else missing.push(id);
  }
  if (cards.length === 0) {
    throw new McpToolError(
      "PLAYBOOK_NOT_FOUND",
      { playbook_id: ids[0]! },
      undefined,
      `${localPlaybookMissingNote(ports, ids)} ${OFFICIAL_PLAYBOOKS_CLOUD_NOTE}`,
    );
  }
  const shown = rowsThatFit(cards, PLAYBOOK_ANSWER_CHARS - PLAYBOOK_ENVELOPE_CHARS);
  return okOutcome(
    {
      storage: "local",
      cards: cards.slice(0, shown),
      ...(shown < cards.length ? { left_out_ids: cards.slice(shown).map((card) => card.playbook_id) } : {}),
      ...(missing.length > 0 ? { not_found_ids: missing } : {}),
      examples: [],
    },
    { next: [nextStep("READ_PLAYBOOK")] },
  );
}

async function handleGetPlaybook(
  ports: CorePorts,
  args: Record<string, unknown>,
): Promise<McpToolOutcome> {
  const hasSingle = args.playbook_id !== undefined;
  const hasBatch = args.playbook_ids !== undefined;
  if (hasSingle === hasBatch) {
    throw new McpToolError("INVALID_ARGUMENTS", {
      fields: [
        {
          path: hasSingle ? "playbook_ids" : "playbook_id",
          problem: "provide either playbook_id or playbook_ids (not both, and at least one)",
        },
      ],
    });
  }
  if (args.detail === "card") return handlePlaybookCards(ports, args);
  if (args.version !== undefined) {
    // Earlier versions live only in the hosted official library; local playbook files keep no history.
    throw new McpToolError("INVALID_ARGUMENTS", {
      fields: [
        {
          path: "version",
          problem: "earlier versions are kept only in the hosted official library; omit version for local playbooks",
        },
      ],
    });
  }

  const filterProjectId =
    typeof args.project_id === "string" && args.project_id.trim() ? args.project_id.trim() : undefined;
  if (filterProjectId && ports.projects) {
    const project = await ports.projects.getProjectById(filterProjectId);
    if (!project) {
      const candidateIds: string[] = [];
      if (hasSingle && typeof args.playbook_id === "string" && args.playbook_id.trim()) {
        const pid = args.playbook_id.trim();
        candidateIds.push(pid);
        if (!isLocalPrivatePlaybookId(pid)) candidateIds.push(`${LOCAL_PRIVATE_PLAYBOOK_PREFIX}${pid}`);
        const fork = await findActiveForkForOfficialPlaybook(ports, pid);
        if (fork) candidateIds.push(fork.privatePlaybookId);
      }
      if (!(await hasStoredNoteForProject(ports, candidateIds, filterProjectId))) {
        throw new McpToolError("PROJECT_NOT_FOUND", { project_id: filterProjectId });
      }
    }
  }

  const fields = Array.isArray(args.fields) ? args.fields.map(String) : undefined;
  const includeRelated = args.include_related !== false;

  const formatLocalPlaybookPayload = async (
    localMatch: NonNullable<Awaited<ReturnType<NonNullable<CorePorts["playbooks"]>["getLocalPlaybook"]>>>,
  ) => {
    const contentWithIds = ensurePlaybookStepIds(localMatch.content);
    const relatedPlaybooks = includeRelated
      ? await resolveLocalRelatedPlaybooks(ports, contentWithIds.related)
      : undefined;
    const projectedContent = projectPlaybookContentFields(contentWithIds, fields);
    const steps = contentWithIds.how_to?.steps ?? [];
    const prefixedPrivateId = isLocalPrivatePlaybookId(localMatch.playbookId)
      ? null
      : `${LOCAL_PRIVATE_PLAYBOOK_PREFIX}${localMatch.playbookId}`;
    const activeFork = await findActiveForkForOfficialPlaybook(ports, localMatch.playbookId);
    // Prefer the active fork's notes first so reading the original after customizing shows current notes.
    let forkNotes: StoredPlaybookMyNotes[] = [];
    if (
      activeFork &&
      activeFork.privatePlaybookId !== localMatch.playbookId &&
      activeFork.privatePlaybookId !== prefixedPrivateId
    ) {
      const forkDetail = await ports.privatePlaybooks?.getPrivatePlaybook(activeFork.privatePlaybookId);
      const forkSteps = forkDetail ? (ensurePlaybookStepIds(forkDetail.content).how_to?.steps ?? []) : [];
      forkNotes = await resolveMyNotesForRead(
        ports,
        activeFork.privatePlaybookId,
        forkSteps,
        filterProjectId,
        true,
      );
    }
    const directNotes =
      forkNotes.length === 0
        ? await resolveMyNotesForRead(ports, localMatch.playbookId, steps, filterProjectId, true)
        : [];
    const privateAliasNotes =
      forkNotes.length === 0 && directNotes.length === 0 && prefixedPrivateId
        ? await resolveMyNotesForRead(ports, prefixedPrivateId, steps, filterProjectId, true)
        : [];
    const myNotes =
      forkNotes.length > 0 ? forkNotes : directNotes.length > 0 ? directNotes : privateAliasNotes;
    return {
      playbook: {
        playbook_id: localMatch.playbookId,
        title: localMatch.title,
        summary: localMatch.summary,
        version: localMatch.officialVersion ?? localMatch.baseVersion ?? 1,
        version_label: localMatch.versionLabel,
        published_at: null,
        is_sample: false,
        applies_to: localMatch.appliesTo,
        content: projectedContent,
        body_markdown: fields?.length ? null : handWrittenBody(localMatch),
        ...(ports.playbookNotes ? { my_notes: myNotes } : {}),
      },
      stats: null,
      examples: [] as unknown[],
      ...(relatedPlaybooks !== undefined ? { related_playbooks: relatedPlaybooks } : {}),
    };
  };

  if (hasBatch) {
    if (!Array.isArray(args.playbook_ids) || args.playbook_ids.length === 0 || args.playbook_ids.length > 10) {
      throw new McpToolError("INVALID_ARGUMENTS", {
        fields: [{ path: "playbook_ids", problem: "must be an array of 1 to 10 playbook identifiers" }],
      });
    }
    const ids: string[] = [];
    const seen = new Set<string>();
    for (let i = 0; i < args.playbook_ids.length; i += 1) {
      const id = String(args.playbook_ids[i] ?? "").trim();
      if (!isSafePlaybookId(id)) {
        throw new McpToolError("INVALID_ARGUMENTS", {
          fields: [{ path: `playbook_ids[${i}]`, problem: "invalid playbook identifier" }],
        });
      }
      if (!seen.has(id)) {
        seen.add(id);
        ids.push(id);
      }
    }

    const foundItems: Array<Record<string, unknown>> = [];
    const notFoundIds: string[] = [];
    for (const id of ids) {
      const localPlaybook = await openLocalPlaybook(ports, id);
      if (localPlaybook) {
        foundItems.push(await formatLocalPlaybookPayload(localPlaybook));
      } else {
        notFoundIds.push(id);
      }
    }
    if (foundItems.length > 0) {
      const shown = rowsThatFit(foundItems, PLAYBOOK_ANSWER_CHARS - PLAYBOOK_ENVELOPE_CHARS);
      return okOutcome({
        storage: "local",
        playbook: null,
        playbooks: foundItems.slice(0, shown),
        examples: [],
        ...(shown < foundItems.length
          ? { left_out_ids: ids.filter((id) => !notFoundIds.includes(id)).slice(shown) }
          : {}),
        ...(notFoundIds.length > 0 ? { not_found_ids: notFoundIds } : {}),
      });
    }
    throw new McpToolError(
      "PLAYBOOK_NOT_FOUND",
      { playbook_id: ids[0]! },
      undefined,
      `${localPlaybookMissingNote(ports, ids)} ${OFFICIAL_PLAYBOOKS_CLOUD_NOTE}`,
    );
  }

  const playbookId = String(args.playbook_id ?? "").trim();
  if (!isSafePlaybookId(playbookId)) {
    throw new McpToolError("INVALID_ARGUMENTS", {
      fields: [{ path: "playbook_id", problem: "invalid playbook identifier" }],
    });
  }

  const formatLocalOutcome = async (
    localMatch: NonNullable<Awaited<ReturnType<NonNullable<CorePorts["playbooks"]>["getLocalPlaybook"]>>>,
  ): Promise<McpToolOutcome> => {
    const payload = await formatLocalPlaybookPayload(localMatch);
    return okOutcome({
      storage: "local",
      ...payload,
    });
  };

  const localPlaybook = await openLocalPlaybook(ports, playbookId);
  if (localPlaybook) {
    return formatLocalOutcome(localPlaybook);
  }

  throw new McpToolError(
    "PLAYBOOK_NOT_FOUND",
    { playbook_id: playbookId },
    undefined,
    `${localPlaybookMissingNote(ports, [playbookId])} ${OFFICIAL_PLAYBOOKS_CLOUD_NOTE}`,
  );
}

const OFFICIAL_PLAYBOOKS_CLOUD_NOTE =
  "Official Quiet Winners playbooks are part of the cloud version; this self-hosted server reads only your own playbook files.";

function localPlaybookMissingNote(ports: CorePorts, ids: readonly string[]): string {
  const label = ids.length === 1 ? `"${ids[0]}"` : `[${ids.join(", ")}]`;
  return ports.playbooks
    ? `No playbook ${label} was found in ${ports.playbooks.playbooksDir} (set QUIETWINNERS_PLAYBOOKS_DIR to use another folder).`
    : `No playbook ${label} was found, and no playbooks folder is configured.`;
}

async function handleGetMyPlaybooks(
  ports: CorePorts,
  args: Record<string, unknown>,
): Promise<McpToolOutcome> {
  const rawMode =
    typeof args.mode === "string"
      ? args.mode
      : args.private_playbook_id !== undefined
        ? "detail"
        : "list";
  const includeRevisions = args.include_revisions === true;
  const includeRelated = args.include_related !== false;
  const fields = Array.isArray(args.fields) ? args.fields.map(String) : undefined;
  const filterProjectId =
    typeof args.project_id === "string" && args.project_id.trim() ? args.project_id.trim() : undefined;
  const nowIso = ports.clock.now().toISOString();

  if (rawMode === "audit") {
    if (args.private_playbook_id !== undefined) {
      throw new McpToolError("INVALID_ARGUMENTS", {
        fields: [{ path: "private_playbook_id", problem: "cannot combine mode audit with private_playbook_id" }],
      });
    }
    if (ports.privatePlaybooks?.storage === "hosted") {
      const audit = await ports.privatePlaybooks.auditPrivatePlaybooks(nowIso);
      return okOutcome({
        storage: "hosted",
        playbooks: [],
        playbook: null,
        audit,
        next_cursor: null,
      });
    }
    const emptyAudit: PlaybookAuditReport = {
      ok: true,
      total_playbooks: 0,
      idea_count: 0,
      has_cases_count: 0,
      proven_count: 0,
      superseded_count: 0,
      archived_count: 0,
      stale_ids: [],
      superseded_ids: [],
      issues: [],
    };
    let ownRunPlaybookIds: Set<string> | undefined;
    if (ports.privatePlaybooks && ports.playbookNotes) {
      const listed = await ports.privatePlaybooks.listPrivatePlaybooks({
        includeArchived: false,
        includeSuperseded: true,
      });
      ownRunPlaybookIds = new Set<string>();
      for (const item of listed) {
        const notes = await ports.playbookNotes.getPlaybookNotes(item.privatePlaybookId);
        if (notes.some((n) => n.runs.length > 0)) {
          ownRunPlaybookIds.add(item.privatePlaybookId);
        }
      }
    }
    const audit = ports.privatePlaybooks
      ? await ports.privatePlaybooks.auditPrivatePlaybooks(nowIso, ownRunPlaybookIds ? { ownRunPlaybookIds } : undefined)
      : emptyAudit;
    return okOutcome({
      storage: ports.privatePlaybooks?.storage ?? "local",
      playbooks: [],
      playbook: null,
      audit,
      next_cursor: null,
    });
  }

  if (rawMode === "detail" && args.private_playbook_id === undefined) {
    throw new McpToolError("INVALID_ARGUMENTS", {
      fields: [{ path: "private_playbook_id", problem: "required when mode is detail" }],
    });
  }
  if ((args.mode === "list" || args.mode === "dedup") && args.private_playbook_id !== undefined) {
    throw new McpToolError("INVALID_ARGUMENTS", {
      fields: [{ path: "mode", problem: `cannot combine mode ${args.mode} with private_playbook_id` }],
    });
  }

  if (filterProjectId && ports.projects) {
    const project = await ports.projects.getProjectById(filterProjectId);
    if (!project) {
      const targetPrivateId =
        typeof args.private_playbook_id === "string" && args.private_playbook_id.trim()
          ? args.private_playbook_id.trim()
          : null;
      if (!targetPrivateId || !(await hasStoredNoteForProject(ports, [targetPrivateId], filterProjectId))) {
        throw new McpToolError("PROJECT_NOT_FOUND", { project_id: filterProjectId });
      }
    }
  }

  // Single-playbook fetch routed strictly by ID prefix (local_pb_ -> local files, other ids -> hosted storage).
  if (args.private_playbook_id !== undefined) {
    const rawId = String(args.private_playbook_id);
    if (!isSafePrivatePlaybookId(rawId)) {
      throw new McpToolError("INVALID_ARGUMENTS", {
        fields: [{ path: "private_playbook_id", problem: "invalid private playbook identifier" }],
      });
    }

    const buildDetailOutcome = async (found: StoredPrivatePlaybookDetail): Promise<McpToolOutcome> => {
      const relatedPlaybooks = includeRelated
        ? await resolveLocalRelatedPlaybooks(ports, found.content.related)
        : undefined;
      const foundSteps = ensurePlaybookStepIds(found.content).how_to?.steps ?? [];
      const myNotes = ports.playbookNotes
        ? await resolveMyNotesForRead(
            ports,
            found.privatePlaybookId,
            foundSteps,
            filterProjectId,
            true,
          )
        : undefined;
      const nowDate = ports.clock.now();
      const nowIso = nowDate.toISOString();
      let state = ports.playbookVerification
        ? await ports.playbookVerification.getVerificationState(found.privatePlaybookId)
        : null;
      const isLegacyUnrecorded =
        Boolean(ports.playbookVerification) &&
        !state &&
        !found.archived &&
        saveRequiresPlaybookVerification(found.knowledgeStatus);
      if (isLegacyUnrecorded && ports.playbookVerification) {
        // An entry that needs a check but has no verification row: treat as unverified and record first nudge.
        state = {
          privatePlaybookId: found.privatePlaybookId,
          status: "unverified",
          verifiedAt: null,
          nudgeCount: 1,
          lastNudgedAt: nowIso,
          sourceState: null,
          updatedAt: nowIso,
          inspectToken: null,
          inspectFingerprint: null,
          verifiedFingerprint: null,
        };
        await ports.playbookVerification.setVerificationState(state);
      }
      const withholdUrl = shouldWithholdPrivatePlaybookUrl(
        state,
        found.knowledgeStatus,
        found.archived,
      );
      if (
        !isLegacyUnrecorded &&
        withholdUrl &&
        state &&
        ports.playbookVerification &&
        shouldIncrementReadNudge(state, nowDate.getTime())
      ) {
        await ports.playbookVerification.setVerificationState({
          ...state,
          nudgeCount: state.nudgeCount + 1,
          lastNudgedAt: nowIso,
        });
      }
      return okOutcome(
        {
          storage: found.storage,
          playbooks: [formatPrivatePlaybookSummary(ports, found, { withholdUrl })],
          playbook: formatPrivatePlaybookDetail(ports, found, includeRevisions, fields, myNotes, {
            withholdUrl,
          }),
          ...(relatedPlaybooks !== undefined ? { related_playbooks: relatedPlaybooks } : {}),
          audit: null,
          next_cursor: null,
        },
        withholdUrl
          ? { next: [nextStep("VERIFY_PLAYBOOK", { action: "inspect", private_playbook_id: found.privatePlaybookId })] }
          : {},
      );
    };

    if (isLocalPrivatePlaybookId(rawId)) {
      if (!ports.privatePlaybooks || ports.privatePlaybooks.storage !== "local") {
        throw new McpToolError("PRIVATE_PLAYBOOK_NOT_FOUND", { private_playbook_id: rawId });
      }
      const found = await ports.privatePlaybooks.getPrivatePlaybook(rawId, { includeRevisions });
      if (!found) {
        throw new McpToolError("PRIVATE_PLAYBOOK_NOT_FOUND", { private_playbook_id: rawId });
      }
      return buildDetailOutcome(found);
    }

    if (ports.privatePlaybooks?.storage === "hosted") {
      const found = await ports.privatePlaybooks.getPrivatePlaybook(rawId, { includeRevisions });
      if (!found) {
        throw new McpToolError("PRIVATE_PLAYBOOK_NOT_FOUND", { private_playbook_id: rawId });
      }
      return buildDetailOutcome(found);
    }

    throw new McpToolError(
      "PRIVATE_PLAYBOOK_NOT_FOUND",
      { private_playbook_id: rawId },
      undefined,
      "This self-hosted server reads only your own playbook files, whose ids start with `local_pb_`.",
    );
  }

  // List / dedup mode: compact metadata only (never returns full bodies in bulk).
  const isDedupMode = rawMode === "dedup";
  const query = typeof args.query === "string" && args.query.trim() ? args.query.trim() : undefined;
  const tags = Array.isArray(args.tags)
    ? args.tags
        .map((t) => normalizePlaybookTagId(String(t)) ?? String(t).trim().toLowerCase())
        .filter((t, idx, arr) => Boolean(t) && arr.indexOf(t) === idx)
    : [];
  const customTags = Array.isArray(args.custom_tags)
    ? normalizePrivateCustomTags(args.custom_tags.map(String))
    : [];
  const { budget, cadence, teamSize, timeToResults } = parseOptionalConditionFilters(args);
  const includeArchived = args.include_archived === true;
  const includeSuperseded = args.include_superseded === true;
  const limit =
    typeof args.limit === "number" && Number.isInteger(args.limit)
      ? Math.max(1, Math.min(50, args.limit))
      : 20;
  const rawCursor = typeof args.cursor === "string" ? args.cursor : null;

  let offset = 0;
  if (rawCursor !== null) {
    const decoded = decodeCursor(rawCursor);
    if (decoded === null) {
      throw new McpToolError("INVALID_ARGUMENTS", {
        fields: [{ path: "cursor", problem: "invalid private playbooks cursor" }],
      });
    }
    offset = decoded;
  }

  // There is no official library here to compare an entry with.
  const listed = ports.privatePlaybooks && args.needs_official_check !== true
    ? newestPrivateFirst(
        await ports.privatePlaybooks.listPrivatePlaybooks({
          tags: tags.length ? tags : undefined,
          customTags: customTags.length ? customTags : undefined,
          budget,
          cadence,
          teamSize,
          timeToResults,
          includeArchived,
          includeSuperseded,
        }),
      )
    : [];
  const rawItems = query ? rankPrivatePlaybooks(listed, query) : listed;

  const sliced = rawItems.slice(offset, offset + limit);
  const withheldIds = isDedupMode ? new Set<string>() : await withheldPrivatePlaybookIds(ports, sliced);
  const page = isDedupMode
    ? sliced.map(formatPrivatePlaybookDedupItem)
    : await withSeeAlso(
        ports,
        sliced,
        sliced.map((item) =>
          formatPrivatePlaybookSummary(ports, item, { withholdUrl: withheldIds.has(item.privatePlaybookId) }),
        ),
      );
  const nextCursor = offset + page.length < rawItems.length ? encodeCursor(offset + page.length) : null;

  return okOutcome({
    storage: ports.privatePlaybooks?.storage ?? "local",
    playbooks: page,
    playbook: null,
    audit: null,
    next_cursor: nextCursor,
  });
}

function mapSavePrivatePlaybookResult(
  result: SavePrivatePlaybookResult,
  targetId?: string,
  expectedBaseVersion?: number,
  action: SavePlaybookAction | UpdatePlaybookAction = "create",
  playbookUrl?: (privatePlaybookId: string) => string,
  savedMyNotes?: StoredPlaybookMyNotes | null,
  extra?: {
    myNotesError?: string;
    preservedNotesCount?: number;
    notesNotice?: string;
    pendingVerification?: boolean;
    withholdUrl?: boolean;
    pendingVerificationIds?: string[];
  },
): McpToolOutcome {
  if (!result.ok) {
    if (result.code === "PRIVATE_PLAYBOOK_NOT_FOUND") {
      throw new McpToolError("PRIVATE_PLAYBOOK_NOT_FOUND", {
        private_playbook_id: targetId ?? "",
      });
    }
    if (result.code === "PRIVATE_PLAYBOOK_VERSION_CONFLICT") {
      throw new McpToolError(
        "PRIVATE_PLAYBOOK_VERSION_CONFLICT",
        {
          private_playbook_id: targetId ?? "",
          expected_version: expectedBaseVersion ?? 0,
          current_version: result.currentVersion,
          updated_at: result.updatedAt,
        },
        targetId ? [nextStep("INSPECT_PRIVATE_PLAYBOOKS", { private_playbook_id: targetId })] : undefined,
      );
    }
    if (result.code === "PRIVATE_PLAYBOOK_REVISION_NOT_FOUND") {
      throw new McpToolError(
        "PRIVATE_PLAYBOOK_REVISION_NOT_FOUND",
        {
          private_playbook_id: targetId ?? "",
          requested_version: result.requestedVersion,
          available_versions: result.availableVersions,
        },
        targetId
          ? [
              nextStep("INSPECT_PRIVATE_PLAYBOOKS", {
                private_playbook_id: targetId,
                include_revisions: true,
              }),
            ]
          : undefined,
      );
    }
    if (result.code === "PRIVATE_PLAYBOOK_LIMIT_REACHED") {
      throw new McpToolError(
        "PRIVATE_PLAYBOOK_LIMIT_REACHED",
        {
          max_playbooks: result.maxPlaybooks,
          active_playbooks: result.activePlaybooks,
          ...(result.plansUrl ? { plans_url: result.plansUrl } : {}),
        },
        undefined,
        result.message,
      );
    }
    if (result.code === "PLAYBOOK_VALIDATION_FAILED") {
      const detailSummary = result.issues
        .slice(0, 3)
        .map((issue) => `${issue.code} (${issue.path}): ${issue.message}`)
        .join("; ");
      const needsInspect =
        Boolean(targetId) &&
        result.issues.some((issue) => issue.code === "HAND_EDITED_MARKDOWN_CONFLICT");
      throw new McpToolError(
        "PLAYBOOK_VALIDATION_FAILED",
        {
          issues: result.issues,
        },
        needsInspect && targetId
          ? [nextStep("INSPECT_PRIVATE_PLAYBOOKS", { private_playbook_id: targetId })]
          : undefined,
        detailSummary || undefined,
      );
    }
    if (result.code === "PLAYBOOK_DUPLICATE_DETECTED") {
      throw new McpToolError(
        "PLAYBOOK_DUPLICATE_DETECTED",
        {
          existing_private_playbook_id: result.existingPlaybookId,
          reason: result.reason,
          matched_url: result.matchedUrl,
        },
        [nextStep("INSPECT_PRIVATE_PLAYBOOKS", { private_playbook_id: result.existingPlaybookId })],
      );
    }
    if (result.code === "PRIVATE_PLAYBOOK_ARCHIVED") {
      throw new McpToolError("INVALID_ARGUMENTS", {
        fields: [
          {
            path: "archived",
            problem:
              "private playbook is archived; call update_my_playbook with action archive, archived false, and base_version to restore before editing",
          },
        ],
      });
    }
    throw new McpToolError("INVALID_ARGUMENTS", {
      fields: [{ path: result.path, problem: result.problem }],
    });
  }

  const pb = result.playbook;
  const sameSource =
    result.sameSourcePlaybooks && result.sameSourcePlaybooks.length > 0
      ? result.sameSourcePlaybooks
      : undefined;

  if (result.dryRun) {
    // validate_only: every check passed and nothing was written.
    return okOutcome({
      status: "validated",
      storage: pb.storage,
      action,
      private_playbook_id: action === "evolve" ? pb.privatePlaybookId : null,
      title: pb.title,
      tags: [...(pb.tags ?? [])],
      custom_tags: [...(pb.customTags ?? [])],
      summary: pb.summary,
      entry_kind: pb.entryKind,
      knowledge_status: pb.knowledgeStatus,
      conditions: { ...(pb.conditions ?? {}) },
      best_for: pb.bestFor ?? null,
      ...(sameSource ? { same_source_playbooks: sameSource } : {}),
      quality_report: result.qualityReport,
      normalizations: result.normalizations,
    });
  }
  const catchupIds =
    extra?.pendingVerificationIds && extra.pendingVerificationIds.length > 0
      ? extra.pendingVerificationIds
      : undefined;

  if (extra?.pendingVerification) {
    const pendingPayload = {
      status: "pending_verification",
      storage: pb.storage,
      created: result.created,
      private_playbook_id: pb.privatePlaybookId,
      title: pb.title,
      entry_kind: pb.entryKind,
      knowledge_status: pb.knowledgeStatus,
      base_version: pb.baseVersion,
      version_label: pb.versionLabel,
      ...(sameSource ? { same_source_playbooks: sameSource } : {}),
      ...(savedMyNotes ? { my_notes: savedMyNotes } : {}),
      ...(extra.myNotesError ? { my_notes_error: extra.myNotesError } : {}),
      quality_report: result.qualityReport,
      normalizations: result.normalizations,
      ...(catchupIds ? { pending_verification_ids: catchupIds } : {}),
      updated_at: pb.updatedAt,
    };
    const nextSteps: McpNextStep[] = [
      nextStep("VERIFY_PLAYBOOK", { action: "inspect", private_playbook_id: pb.privatePlaybookId }),
      ...(catchupIds ?? []).map((id) => nextStep("VERIFY_PLAYBOOK", { action: "inspect", private_playbook_id: id })),
    ];
    return okOutcome(pendingPayload, { next: nextSteps });
  }

  const withholdUrl = extra?.withholdUrl === true;
  const url = withholdUrl
    ? undefined
    : playbookUrl
      ? playbookUrl(pb.privatePlaybookId)
      : `http://127.0.0.1:3478/playbooks/${encodeURIComponent(pb.privatePlaybookId)}`;
  const saved = {
    status: "saved",
    storage: pb.storage,
    created: result.created,
    private_playbook_id: pb.privatePlaybookId,
    ...(url ? { url } : {}),
    title: pb.title,
    tags: [...(pb.tags ?? [])],
    custom_tags: [...(pb.customTags ?? [])],
    summary: pb.summary,
    entry_kind: pb.entryKind,
    knowledge_status: pb.knowledgeStatus,
    conditions: { ...(pb.conditions ?? {}) },
    best_for: pb.bestFor ?? null,
    base_version: pb.baseVersion,
    version_label: pb.versionLabel,
    archived: pb.archived,
    import_key: pb.importKey,
    location: pb.location,
    rolled_back_from_version: result.rolledBackFromVersion,
    upstream: localUpstreamStatus(pb.upstream),
    official_relations: (pb.officialRelations ?? []).map((rel) => ({ ...rel })),
    merged_into_playbook_id: pb.mergedInto ?? null,
    archive_note: pb.archiveNote ?? null,
    ...(sameSource ? { same_source_playbooks: sameSource } : {}),
    ...(savedMyNotes ? { my_notes: savedMyNotes } : {}),
    ...(extra?.myNotesError ? { my_notes_error: extra.myNotesError } : {}),
    ...(extra?.preservedNotesCount !== undefined ? { preserved_notes_count: extra.preservedNotesCount } : {}),
    ...(extra?.notesNotice ? { notes_notice: extra.notesNotice } : {}),
    quality_report: result.qualityReport,
    normalizations: result.normalizations,
    ...(catchupIds ? { pending_verification_ids: catchupIds } : {}),
    updated_at: pb.updatedAt,
  };
  const nextSteps: McpNextStep[] = [
    ...(url
      ? [nextStep("SHARE_LINK", { url })]
      : [nextStep("VERIFY_PLAYBOOK", { action: "inspect", private_playbook_id: pb.privatePlaybookId })]),
    ...(catchupIds ?? []).map((id) => nextStep("VERIFY_PLAYBOOK", { action: "inspect", private_playbook_id: id })),
  ];
  return okOutcome(saved, { next: nextSteps });
}

type SavePlaybookAction = "create" | "note";
type UpdatePlaybookAction = "evolve" | "fork" | "rollback" | "archive";

const CHANGE_TYPE_CHOICES =
  "wording (same meaning), addition (new evidence, examples or steps), correction (an earlier point no longer holds), or scope (who it fits changed)";
const CHANGE_TYPE_PROBLEM = `must be one of ${CHANGE_TYPE_CHOICES}`;
// The only patch keys a CHECK takes: judgments about official playbooks and the official base.
const CHECK_PATCH_KEYS = new Set(["mark_official_checked", "set_official_relations", "set_upstream"]);

function asPlaybookAppliesTo(raw: unknown): PlaybookAppliesTo | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  return raw as PlaybookAppliesTo;
}

function parseMyNotesArg(
  rawMyNotes: unknown,
): { notes: PlaybookMyNotesInput; hasRuns: boolean; hasAnyField: boolean } | null {
  if (rawMyNotes === undefined) return null;
  const checked = validatePlaybookMyNotes(rawMyNotes);
  if (!checked.ok) {
    const detailSummary = checked.issues
      .slice(0, 3)
      .map((issue) => `${issue.code} (${issue.path}): ${issue.message}`)
      .join("; ");
    throw new McpToolError("PLAYBOOK_VALIDATION_FAILED", { issues: checked.issues }, undefined, detailSummary || undefined);
  }
  return {
    notes: checked.notes,
    hasRuns: checked.hasRuns,
    hasAnyField: checked.hasAnyField,
  };
}

async function verifyMyNotesProjectId(
  ports: CorePorts,
  projectId: string | null | undefined,
  existingNotePlaybookIds?: readonly string[],
): Promise<void> {
  if (!projectId || !ports.projects) return;
  const project = await ports.projects.getProjectById(projectId);
  if (project) return;
  if (
    existingNotePlaybookIds &&
    existingNotePlaybookIds.length > 0 &&
    (await hasStoredNoteForProject(ports, existingNotePlaybookIds, projectId))
  ) {
    return;
  }
  throw new McpToolError("PROJECT_NOT_FOUND", { project_id: projectId });
}

function activeStepIdsOf(steps: readonly PlaybookStep[]): Set<string> {
  const out = new Set<string>();
  for (const step of steps) {
    if (typeof step.id === "string" && step.id.trim()) out.add(step.id.trim());
  }
  return out;
}

function assertMyNotesStepIdsValid(
  notes: PlaybookMyNotesInput | null | undefined,
  steps: readonly PlaybookStep[],
  removableStepIds?: ReadonlySet<string>,
): void {
  if (!notes?.step_notes || notes.step_notes.length === 0) return;
  const stepIssues = validateMyNotesStepIds(notes, steps, removableStepIds);
  if (stepIssues.length > 0) {
    const detailSummary = stepIssues
      .slice(0, 3)
      .map((issue) => `${issue.code} (${issue.path}): ${issue.message}`)
      .join("; ");
    throw new McpToolError("PLAYBOOK_VALIDATION_FAILED", { issues: stepIssues }, undefined, detailSummary || undefined);
  }
}

function formatPostSaveNotesError(playbookId: string, err: unknown): string {
  const reason = err instanceof Error && err.message.trim() ? err.message.trim() : "storage error";
  return `Playbook ${playbookId} was saved, but my_notes could not be saved (${reason}). Retry only the notes with save_my_playbook (action: note, private_playbook_id: "${playbookId}") without recreating the playbook.`;
}

async function enrichSavedMyNote(
  ports: CorePorts,
  saved: StoredPlaybookMyNotes | null,
  steps: readonly PlaybookStep[],
  stepsKnown = true,
): Promise<StoredPlaybookMyNotes | null> {
  if (!saved) return null;
  const reconciled = stepsKnown ? reconcileMyNotesStepIds([saved], steps)[0]! : saved;
  if (!reconciled.project_id) {
    return {
      ...reconciled,
      project_name: null,
      project_domain: null,
    };
  }
  if (!ports.projects) {
    return {
      ...reconciled,
      project_name: null,
      project_domain: null,
    };
  }
  const proj = await ports.projects.getProjectById(reconciled.project_id);
  return {
    ...reconciled,
    project_name: proj ? proj.name : null,
    project_domain: proj ? (proj.myDomain ?? null) : null,
    ...(proj ? {} : { project_deleted: true }),
  };
}

async function handleSaveMyPlaybook(
  ports: CorePorts,
  args: Record<string, unknown>,
): Promise<McpToolOutcome> {
  const problems: Array<{ path: string; problem: string }> = [];
  const playbookUrl = ports.privatePlaybooks?.playbookUrl?.bind(ports.privatePlaybooks);

  // Guard against legacy edit-only parameters on save_my_playbook.
  for (const movedKey of [
    "patch",
    "evolution_action",
    "change_type",
    "change_reason",
    "base_version",
    "rollback_to_version",
    "archived",
    "source_playbook_id",
    "merged_into_playbook_id",
    "reconcile_markdown_sha256",
  ]) {
    if (args[movedKey] !== undefined) {
      problems.push({
        path: movedKey,
        problem: `belongs to update_my_playbook; use update_my_playbook to evolve, fork, roll back, or archive existing playbooks`,
      });
    }
  }
  if (args.action !== "create" && args.action !== "note") {
    problems.push({
      path: "action",
      problem: 'save_my_playbook supports "create" or "note"; use update_my_playbook for evolve, fork, rollback, or archive',
    });
  }

  if (args.title !== undefined && String(args.title).trim().length === 0) {
    problems.push({ path: "title", problem: "must not be empty" });
  }
  if (args.summary !== undefined && String(args.summary).trim().length === 0) {
    problems.push({ path: "summary", problem: "must not be empty" });
  }
  if (args.import_key !== undefined && String(args.import_key).trim().length === 0) {
    problems.push({ path: "import_key", problem: "must not be empty" });
  }
  if (args.content !== undefined) {
    if (!args.content || typeof args.content !== "object" || Array.isArray(args.content)) {
      problems.push({ path: "content", problem: "must be a structured playbook content object" });
    } else {
      const { title, summary, content } = args;
      const tooBig = playbookSizeProblem({ title, summary, content });
      if (tooBig) problems.push({ path: "content", problem: tooBig });
    }
  }
  if (args.validate_only !== undefined && typeof args.validate_only !== "boolean") {
    problems.push({ path: "validate_only", problem: "must be a boolean" });
  }

  const action = args.action as SavePlaybookAction;
  const nowIso = ports.clock.now().toISOString();
  const validateOnly = args.validate_only === true;
  const dryRun = validateOnly ? { dryRun: true } : {};

  // ---- Action: note (standalone personal notes on a private or official playbook) ----
  if (action === "note") {
    const hasPrivate = args.private_playbook_id !== undefined;
    const hasOfficial = args.playbook_id !== undefined;
    if (hasPrivate === hasOfficial) {
      problems.push({
        path: hasPrivate ? "playbook_id" : "private_playbook_id",
        problem: "provide either private_playbook_id or playbook_id (not both) when saving my_notes",
      });
    }
    if (args.my_notes === undefined) {
      problems.push({
        path: "my_notes",
        problem: "required when action is note",
      });
    }
    for (const createOnly of [
      "title",
      "summary",
      "custom_tags",
      "applies_to",
      "content",
      "allow_duplicate",
      "import_key",
    ]) {
      if (args[createOnly] !== undefined) {
        problems.push({
          path: createOnly,
          problem: "not used when action is note; pass only playbook_id or private_playbook_id with my_notes",
        });
      }
    }
    if (problems.length) {
      throw new McpToolError("INVALID_ARGUMENTS", { fields: problems });
    }

    const parsedMyNotes = parseMyNotesArg(args.my_notes);
    if (!parsedMyNotes || !parsedMyNotes.hasAnyField) {
      throw new McpToolError("INVALID_ARGUMENTS", {
        fields: [
          {
            path: "my_notes",
            problem: "provide at least one of step_notes, first_test, runs, or append_runs",
          },
        ],
      });
    }

    let targetPlaybookId = "";
    let targetScope: "private" | "official" = "private";
    let redirectedFromPlaybookId: string | null = null;
    let targetSteps: PlaybookStep[] = [];
    let targetVerified = false;

    if (hasPrivate) {
      const rawId = String(args.private_playbook_id ?? "");
      if (!isSafePrivatePlaybookId(rawId)) {
        throw new McpToolError("INVALID_ARGUMENTS", {
          fields: [{ path: "private_playbook_id", problem: "invalid private playbook identifier" }],
        });
      }
      if (!ports.privatePlaybooks) {
        throw new McpToolError("PRIVATE_PLAYBOOK_NOT_FOUND", { private_playbook_id: rawId });
      }
      const existing = await ports.privatePlaybooks.getPrivatePlaybook(rawId);
      if (!existing) {
        throw new McpToolError("PRIVATE_PLAYBOOK_NOT_FOUND", { private_playbook_id: rawId });
      }
      targetPlaybookId = existing.privatePlaybookId;
      targetScope = "private";
      targetSteps = ensurePlaybookStepIds(existing.content).how_to?.steps ?? [];
      targetVerified = true;
    } else {
      const rawId = String(args.playbook_id ?? "").trim();
      if (!isSafePlaybookId(rawId)) {
        throw new McpToolError("INVALID_ARGUMENTS", {
          fields: [{ path: "playbook_id", problem: "invalid playbook identifier" }],
        });
      }
      // First check if playbook_id directly names an existing private playbook.
      const directPrivate =
        ports.privatePlaybooks && isSafePrivatePlaybookId(rawId)
          ? await ports.privatePlaybooks.getPrivatePlaybook(rawId)
          : null;
      if (directPrivate) {
        targetPlaybookId = directPrivate.privatePlaybookId;
        targetScope = "private";
        targetSteps = ensurePlaybookStepIds(directPrivate.content).how_to?.steps ?? [];
        targetVerified = true;
      } else {
        // If the user already has an active customized fork of this official playbook, attach notes to the fork.
        const activeFork = await findActiveForkForOfficialPlaybook(ports, rawId);
        if (activeFork) {
          targetPlaybookId = activeFork.privatePlaybookId;
          targetScope = "private";
          redirectedFromPlaybookId = rawId;
          const forkDetail = await ports.privatePlaybooks?.getPrivatePlaybook(activeFork.privatePlaybookId);
          targetSteps = forkDetail ? (ensurePlaybookStepIds(forkDetail.content).how_to?.steps ?? []) : [];
          targetVerified = Boolean(forkDetail);
        } else {
          const localPb = ports.playbooks ? await ports.playbooks.getLocalPlaybook(rawId) : null;
          if (localPb) {
            const prefixedId = isLocalPrivatePlaybookId(localPb.playbookId)
              ? localPb.playbookId
              : `${LOCAL_PRIVATE_PLAYBOOK_PREFIX}${localPb.playbookId}`;
            const privateByAlias = ports.privatePlaybooks
              ? await ports.privatePlaybooks.getPrivatePlaybook(prefixedId)
              : null;
            targetPlaybookId = privateByAlias ? privateByAlias.privatePlaybookId : localPb.playbookId;
            targetScope = privateByAlias || isLocalPrivatePlaybookId(localPb.playbookId) ? "private" : "official";
            targetSteps = privateByAlias
              ? (ensurePlaybookStepIds(privateByAlias.content).how_to?.steps ?? [])
              : (ensurePlaybookStepIds(localPb.content).how_to?.steps ?? []);
            targetVerified = true;
          } else {
            targetPlaybookId = rawId;
            targetScope = "official";
            targetSteps = [];
            targetVerified = false;
          }
        }
      }
    }

    await verifyMyNotesProjectId(ports, parsedMyNotes.notes.project_id, [targetPlaybookId]);

    if (targetVerified) {
      assertMyNotesStepIdsValid(parsedMyNotes.notes, targetSteps);
    }

    const unverifiedNotice = !targetVerified
      ? `Playbook "${targetPlaybookId}" was not found locally, so its existence and step ids could not be verified on this server.`
      : undefined;

    const storage = ports.privatePlaybooks?.storage ?? "local";
    if (validateOnly) {
      return okOutcome({
        status: "validated",
        storage,
        action: "note",
        playbook_id: targetPlaybookId,
        private_playbook_id: targetScope === "private" ? targetPlaybookId : null,
        playbook_scope: targetScope,
        target_verified: targetVerified,
        ...(unverifiedNotice ? { notes_notice: unverifiedNotice } : {}),
        ...(redirectedFromPlaybookId ? { redirected_from_playbook_id: redirectedFromPlaybookId } : {}),
      });
    }

    if (!ports.playbookNotes) {
      throw new McpToolError(
        "SERVICE_UNAVAILABLE",
        undefined,
        undefined,
        "Playbook notes storage is not configured in this runtime.",
      );
    }

    // When attaching step-level notes to a private playbook whose steps on disk lack IDs,
    // persist the assigned step IDs into the file first so future edits never reassign them.
    const attachesNamedStep = parsedMyNotes.notes.step_notes?.some(
      (sn) => typeof sn.step_id === "string" && sn.step_id.length > 0,
    );
    if (
      targetVerified &&
      targetScope === "private" &&
      attachesNamedStep &&
      ports.privatePlaybooks?.ensureStepIdsPersisted
    ) {
      const existingNotesForReserved = await ports.playbookNotes.getPlaybookNotes(targetPlaybookId);
      const noteReservedIds = new Set<string>();
      for (const n of existingNotesForReserved) {
        for (const sn of n.step_notes) {
          if (sn.step_id) noteReservedIds.add(sn.step_id);
        }
      }
      const persistedSteps = await ports.privatePlaybooks.ensureStepIdsPersisted(
        targetPlaybookId,
        noteReservedIds,
      );
      if (persistedSteps) targetSteps = persistedSteps;
    }

    const upserted = await ports.playbookNotes.upsertPlaybookNotes({
      playbookId: targetPlaybookId,
      playbookScope: targetScope,
      notes: parsedMyNotes.notes,
      ...(targetVerified ? { activeStepIds: activeStepIdsOf(targetSteps) } : {}),
      nowIso,
    });
    const enriched = await enrichSavedMyNote(ports, upserted, targetSteps, targetVerified);
    let withholdUrl = false;
    if (targetScope === "private" && ports.privatePlaybooks && ports.playbookVerification) {
      const targetDetail = await ports.privatePlaybooks.getPrivatePlaybook(targetPlaybookId);
      if (targetDetail) {
        withholdUrl = await isPrivatePlaybookUrlWithheld(ports, targetDetail);
      }
    }
    const url =
      targetScope === "private" && playbookUrl && !withholdUrl
        ? playbookUrl(targetPlaybookId)
        : undefined;

    return okOutcome(
      {
        status: "note_saved",
        storage,
        playbook_id: targetPlaybookId,
        private_playbook_id: targetScope === "private" ? targetPlaybookId : null,
        playbook_scope: targetScope,
        target_verified: targetVerified,
        ...(unverifiedNotice ? { notes_notice: unverifiedNotice } : {}),
        ...(redirectedFromPlaybookId ? { redirected_from_playbook_id: redirectedFromPlaybookId } : {}),
        ...(url ? { url } : {}),
        my_notes: enriched,
        updated_at: nowIso,
      },
      withholdUrl
        ? { next: [nextStep("VERIFY_PLAYBOOK", { action: "inspect", private_playbook_id: targetPlaybookId })] }
        : url
          ? { next: [nextStep("SHARE_LINK", { url })] }
          : {},
    );
  }

  // ---- Action: create ----
  if (args.private_playbook_id !== undefined) {
    problems.push({
      path: "private_playbook_id",
      problem: "omit private_playbook_id when creating a new private playbook",
    });
  }
  if (args.playbook_id !== undefined) {
    problems.push({
      path: "playbook_id",
      problem: "omit playbook_id when creating a new private playbook; use action note to attach my_notes to an official playbook",
    });
  }
  if (typeof args.title !== "string" || !args.title.trim()) {
    problems.push({ path: "title", problem: "required when creating a new private playbook" });
  }
  if (!args.content || typeof args.content !== "object" || Array.isArray(args.content)) {
    problems.push({
      path: "content",
      problem: "structured PlaybookContent object is required when creating a new private playbook",
    });
  }
  if (problems.length) {
    throw new McpToolError("INVALID_ARGUMENTS", { fields: problems });
  }

  const parsedMyNotes = parseMyNotesArg(args.my_notes);

  if (!ports.privatePlaybooks) {
    throw new McpToolError(
      "SERVICE_UNAVAILABLE",
      undefined,
      undefined,
      "Private playbook storage is not configured in this runtime.",
    );
  }

  const cleanImportKey = typeof args.import_key === "string" && args.import_key.trim() ? args.import_key.trim() : null;
  // Saved again under its import key, an entry replaces the one it was saved as
  const replaced = cleanImportKey
    ? (await ports.privatePlaybooks.listPrivatePlaybooks({ includeArchived: true, includeSuperseded: true })).find(
        (item) => item.importKey === cleanImportKey,
      )
    : undefined;
  if (parsedMyNotes) {
    await verifyMyNotesProjectId(ports, parsedMyNotes.notes.project_id, replaced ? [replaced.privatePlaybookId] : []);
  }
  await refuseUnknownLinks(
    ports,
    { content: args.content },
    replaced ? (await ports.privatePlaybooks.getPrivatePlaybook(replaced.privatePlaybookId))?.content : null,
  );

  const customTags = Array.isArray(args.custom_tags)
    ? normalizePrivateCustomTags(args.custom_tags.map(String))
    : [];
  const createInput = {
    title: String(args.title).trim(),
    customTags,
    summary: typeof args.summary === "string" ? args.summary.trim() : undefined,
    appliesTo: asPlaybookAppliesTo(args.applies_to),
    content: args.content as PlaybookContent,
    allowDuplicate: args.allow_duplicate === true,
    importKey: cleanImportKey,
    hasOwnRunEvidence: parsedMyNotes?.hasRuns === true,
    source: (cleanImportKey ? "import" : "ai_via_mcp") as
      | "import"
      | "ai_via_mcp",
    nowIso,
  };

  // Validate my_notes.step_notes step IDs BEFORE writing to disk so invalid step IDs never create a partial save.
  if (parsedMyNotes?.notes.step_notes && parsedMyNotes.notes.step_notes.length > 0) {
    const preview = await ports.privatePlaybooks.createPrivatePlaybook({
      ...createInput,
      dryRun: true,
    });
    if (!preview.ok) {
      return mapSavePrivatePlaybookResult(preview, undefined, undefined, "create", playbookUrl);
    }
    assertMyNotesStepIdsValid(parsedMyNotes.notes, preview.playbook.content.how_to?.steps ?? []);
    if (validateOnly) {
      return mapSavePrivatePlaybookResult(preview, undefined, undefined, "create", playbookUrl);
    }
  }

  const created = await ports.privatePlaybooks.createPrivatePlaybook({
    ...createInput,
    ...dryRun,
  });

  let savedMyNotes: StoredPlaybookMyNotes | null = null;
  let myNotesError: string | undefined;
  if (created.ok && !validateOnly && parsedMyNotes?.hasAnyField && ports.playbookNotes) {
    try {
      const createdSteps = created.playbook.content.how_to?.steps ?? [];
      const upserted = await ports.playbookNotes.upsertPlaybookNotes({
        playbookId: created.playbook.privatePlaybookId,
        playbookScope: "private",
        notes: parsedMyNotes.notes,
        activeStepIds: activeStepIdsOf(createdSteps),
        nowIso,
      });
      savedMyNotes = await enrichSavedMyNote(
        ports,
        upserted,
        createdSteps,
        true,
      );
    } catch (err) {
      myNotesError = formatPostSaveNotesError(created.playbook.privatePlaybookId, err);
    }
  }

  let pendingVerification = false;
  let pendingVerificationIds: string[] = [];
  if (created.ok && !validateOnly && ports.playbookVerification) {
    const needsVerification = saveRequiresPlaybookVerification(created.playbook.knowledgeStatus);
    pendingVerification = needsVerification;
    await ports.playbookVerification.setVerificationState({
      privatePlaybookId: created.playbook.privatePlaybookId,
      status: needsVerification ? "unverified" : "not_required",
      verifiedAt: null,
      nudgeCount: 0,
      lastNudgedAt: null,
      sourceState: null,
      updatedAt: nowIso,
    });
    pendingVerificationIds = await collectAndRecordSaveCatchupNudges(
      ports,
      ports.clock.now(),
      created.playbook.privatePlaybookId,
    );
  }

  return mapSavePrivatePlaybookResult(
    created,
    undefined,
    undefined,
    "create",
    playbookUrl,
    savedMyNotes,
    {
      ...(myNotesError ? { myNotesError } : {}),
      ...(pendingVerification ? { pendingVerification: true } : {}),
      ...(pendingVerificationIds.length > 0 ? { pendingVerificationIds } : {}),
    },
  );
}

async function handleUpdateMyPlaybook(
  ports: CorePorts,
  args: Record<string, unknown>,
): Promise<McpToolOutcome> {
  const problems: Array<{ path: string; problem: string }> = [];
  const playbookUrl = ports.privatePlaybooks?.playbookUrl?.bind(ports.privatePlaybooks);

  if (args.action === "mark_official_checked") {
    throw new McpToolError("INVALID_ARGUMENTS", {
      fields: [
        {
          path: "action",
          problem:
            "mark_official_checked is not used on a self-hosted server: official playbooks live in the Quiet Winners cloud version",
        },
      ],
    });
  }
  if (args.private_playbook_ids !== undefined) {
    problems.push({
      path: "private_playbook_ids",
      problem: "only used with mark_official_checked; pass one private_playbook_id",
    });
  }
  if (args.title !== undefined && String(args.title).trim().length === 0) {
    problems.push({ path: "title", problem: "must not be empty" });
  }
  if (args.summary !== undefined && String(args.summary).trim().length === 0) {
    problems.push({ path: "summary", problem: "must not be empty" });
  }
  if (args.import_key !== undefined && String(args.import_key).trim().length === 0) {
    problems.push({ path: "import_key", problem: "must not be empty" });
  }
  if (args.content !== undefined) {
    if (!args.content || typeof args.content !== "object" || Array.isArray(args.content)) {
      problems.push({ path: "content", problem: "must be a structured playbook content object" });
    } else {
      const { title, summary, content } = args;
      const tooBig = playbookSizeProblem({ title, summary, content });
      if (tooBig) problems.push({ path: "content", problem: tooBig });
    }
  }

  const action = args.action as UpdatePlaybookAction;
  const nowIso = ports.clock.now().toISOString();
  const validateOnly = args.validate_only === true;
  const dryRun = validateOnly ? { dryRun: true } : {};
  if (args.validate_only !== undefined && typeof args.validate_only !== "boolean") {
    problems.push({ path: "validate_only", problem: "must be a boolean" });
  } else if (validateOnly && action !== "evolve" && action !== "fork") {
    problems.push({ path: "validate_only", problem: "works with evolve and fork" });
  }

  if (args.reconcile_markdown_sha256 !== undefined) {
    if (action !== "evolve") {
      problems.push({
        path: "reconcile_markdown_sha256",
        problem: "only supported when action is evolve",
      });
    } else if (
      typeof args.reconcile_markdown_sha256 !== "string" ||
      !/^[0-9a-fA-F]{64}$/.test(args.reconcile_markdown_sha256.trim())
    ) {
      problems.push({
        path: "reconcile_markdown_sha256",
        problem: "must be a 64-character SHA-256 hex digest",
      });
    }
  }

  const changeType: PlaybookChangeType | null = isPlaybookChangeType(args.change_type) ? args.change_type : null;
  const checkChangeTypeValue = () => {
    if (args.change_type !== undefined && changeType === null) {
      problems.push({ path: "change_type", problem: CHANGE_TYPE_PROBLEM });
    }
  };
  const requireChangeType = (problem: string) => {
    if (args.change_type === undefined) problems.push({ path: "change_type", problem });
    else checkChangeTypeValue();
  };
  const changeTypeNotUsed = (problem: string) => {
    if (args.change_type !== undefined) problems.push({ path: "change_type", problem });
  };

  // ---- Action: fork ----
  if (action === "fork") {
    const sourceId = typeof args.source_playbook_id === "string" ? args.source_playbook_id.trim() : "";
    if (!sourceId || !isSafePlaybookId(sourceId)) {
      problems.push({
        path: "source_playbook_id",
        problem: "valid official playbook identifier required when action is fork",
      });
    }
    if (args.private_playbook_id !== undefined) {
      problems.push({
        path: "private_playbook_id",
        problem: "turning an existing entry into a fork needs the hosted library; omit private_playbook_id here",
      });
    }
    if (args.base_version !== undefined) {
      problems.push({ path: "base_version", problem: "omit base_version when forking into a new entry" });
    }
    if (args.archived === true) {
      problems.push({ path: "archived", problem: "cannot fork a playbook as archived" });
    }
    if (args.content !== undefined && args.patch !== undefined) {
      problems.push({ path: "patch", problem: "send either content or patch, not both" });
    }
    if (args.content === undefined && args.patch === undefined) {
      problems.push({
        path: "patch",
        problem:
          "a fork carries the user's own changes as patch or content; to attach personal notes to an official playbook without forking, use save_my_playbook with action note and my_notes",
      });
      checkChangeTypeValue();
    } else {
      requireChangeType(
        `required with a fork: say how the user's changes alter the playbook it copies, as ${CHANGE_TYPE_CHOICES}; the new copy starts at version 1.0`,
      );
    }
    if (problems.length) {
      throw new McpToolError("INVALID_ARGUMENTS", { fields: problems });
    }

    const parsedMyNotes = parseMyNotesArg(args.my_notes);


    if (!ports.privatePlaybooks) {
      throw new McpToolError(
        "SERVICE_UNAVAILABLE",
        undefined,
        undefined,
        "Private playbook storage is not configured in this runtime.",
      );
    }

    let sourceTitle = "";
    let sourceSummary = "";
    let sourceAppliesTo: PlaybookAppliesTo | undefined;
    let sourceContent: PlaybookContent | null = null;
    let sourceVersion: number | undefined;
    let resolvedSourceId = sourceId;

    if (ports.playbooks) {
      const localSrc = await ports.playbooks.getLocalPlaybook(sourceId);
      if (localSrc) {
        resolvedSourceId = localSrc.playbookId;
        sourceTitle = localSrc.title;
        sourceSummary = localSrc.summary;
        sourceAppliesTo = localSrc.appliesTo;
        sourceContent = ensurePlaybookStepIds(localSrc.content);
        sourceVersion = localSrc.officialVersion;
      }
    }

    if (!sourceContent) {
      throw new McpToolError("PLAYBOOK_NOT_FOUND", { playbook_id: sourceId });
    }
    await refuseUnknownLinks(ports, { content: args.content, patch: args.patch }, sourceContent);

    // Look up existing notes under both the raw source ID and its local_pb_<slug> alias so local forks carry notes over.
    const sourceNoteCandidateIds = new Set<string>([resolvedSourceId, sourceId]);
    if (!isLocalPrivatePlaybookId(resolvedSourceId)) {
      sourceNoteCandidateIds.add(`${LOCAL_PRIVATE_PLAYBOOK_PREFIX}${resolvedSourceId}`);
    }
    if (parsedMyNotes) {
      await verifyMyNotesProjectId(ports, parsedMyNotes.notes.project_id, [...sourceNoteCandidateIds]);
    }
    const existingSourceNotes: StoredPlaybookMyNotes[] = [];
    const noteSourceIdsWithNotes: string[] = [];
    if (ports.playbookNotes) {
      for (const candidateId of sourceNoteCandidateIds) {
        const found = await ports.playbookNotes.getPlaybookNotes(candidateId);
        if (found.length > 0) {
          noteSourceIdsWithNotes.push(candidateId);
          existingSourceNotes.push(...found);
        }
      }
    }
    const existingHasRuns = existingSourceNotes.some((n) => n.runs.length > 0);
    const sourceStepsWithIds = sourceContent.how_to?.steps ?? [];
    const reservedStepIds = new Set<string>();
    for (const step of sourceStepsWithIds) {
      if (step.id) reservedStepIds.add(step.id);
    }
    for (const note of existingSourceNotes) {
      for (const sn of note.step_notes) {
        if (sn.step_id) reservedStepIds.add(sn.step_id);
      }
    }

    let finalContent: PlaybookContent;
    if (args.content && typeof args.content === "object") {
      const incomingRaw = JSON.parse(JSON.stringify(args.content)) as PlaybookContent;
      if (incomingRaw.how_to && Array.isArray(incomingRaw.how_to.steps)) {
        incomingRaw.how_to.steps = alignPlaybookStepIds(
          incomingRaw.how_to.steps,
          sourceStepsWithIds,
          reservedStepIds,
        );
      }
      finalContent = buildForkedPlaybookContent(
        resolvedSourceId,
        incomingRaw,
        nowIso,
        sourceVersion,
        typeof args.change_reason === "string" ? args.change_reason : undefined,
      );
    } else {
      const forkedBase = buildForkedPlaybookContent(
        resolvedSourceId,
        sourceContent,
        nowIso,
        sourceVersion,
      );
      if (args.patch && typeof args.patch === "object" && !Array.isArray(args.patch)) {
        const patched = applyPlaybookEvolutionPatch(
          forkedBase,
          args.patch as PlaybookEvolutionPatch,
          {
            action: "REFINE",
            changeReason:
              typeof args.change_reason === "string" && args.change_reason.trim().length >= 3
                ? args.change_reason.trim()
                : `Customized fork of ${resolvedSourceId}`,
            todayIso: nowIso,
            reservedStepIds,
          },
        );
        if (!patched.ok) {
          const detailSummary = patched.issues
            .slice(0, 3)
            .map((issue) => `${issue.code} (${issue.path}): ${issue.message}`)
            .join("; ");
          throw new McpToolError(
            "PLAYBOOK_VALIDATION_FAILED",
            { issues: patched.issues },
            undefined,
            detailSummary || undefined,
          );
        }
        finalContent = patched.content;
      } else {
        finalContent = forkedBase;
      }
    }

    const customTags = Array.isArray(args.custom_tags)
      ? normalizePrivateCustomTags(args.custom_tags.map(String))
      : [];
    const forkCreateInput = {
      title: typeof args.title === "string" ? args.title.trim() : sourceTitle,
      customTags,
      summary: typeof args.summary === "string" ? args.summary.trim() : sourceSummary || undefined,
      appliesTo: asPlaybookAppliesTo(args.applies_to) ?? sourceAppliesTo,
      content: finalContent,
      allowDuplicate: args.allow_duplicate === true,
      importKey: typeof args.import_key === "string" ? args.import_key.trim() : null,
      changeType,
      hasOwnRunEvidence: existingHasRuns || parsedMyNotes?.hasRuns === true,
      reservedStepIds,
      previousContent: sourceContent,
      source: "ai_via_mcp" as const,
      nowIso,
    };

    if (parsedMyNotes?.notes.step_notes && parsedMyNotes.notes.step_notes.length > 0) {
      const preview = await ports.privatePlaybooks.createPrivatePlaybook({
        ...forkCreateInput,
        dryRun: true,
      });
      if (!preview.ok) {
        return mapSavePrivatePlaybookResult(preview, undefined, undefined, "fork", playbookUrl);
      }
      assertMyNotesStepIdsValid(
        parsedMyNotes.notes,
        preview.playbook.content.how_to?.steps ?? [],
        reservedStepIds,
      );
      if (validateOnly) {
        return mapSavePrivatePlaybookResult(preview, undefined, undefined, "fork", playbookUrl);
      }
    }

    const created = await ports.privatePlaybooks.createPrivatePlaybook({
      ...forkCreateInput,
      ...dryRun,
    });

    let savedMyNotes: StoredPlaybookMyNotes | null = null;
    let myNotesError: string | undefined;
    if (created.ok && !validateOnly && ports.playbookNotes) {
      try {
        const createdSteps = created.playbook.content.how_to?.steps ?? [];
        const activeIds = activeStepIdsOf(createdSteps);
        for (const srcNoteId of noteSourceIdsWithNotes) {
          await ports.playbookNotes.copyPlaybookNotes(
            srcNoteId,
            created.playbook.privatePlaybookId,
            "private",
            nowIso,
          );
        }
        if (parsedMyNotes?.hasAnyField) {
          const upserted = await ports.playbookNotes.upsertPlaybookNotes({
            playbookId: created.playbook.privatePlaybookId,
            playbookScope: "private",
            notes: parsedMyNotes.notes,
            activeStepIds: activeIds,
            nowIso,
          });
          savedMyNotes = await enrichSavedMyNote(
            ports,
            upserted,
            createdSteps,
            true,
          );
        }
      } catch (err) {
        myNotesError = formatPostSaveNotesError(created.playbook.privatePlaybookId, err);
      }
    }
    let pendingVerification = false;
    let pendingVerificationIds: string[] = [];
    if (created.ok && !validateOnly && ports.playbookVerification) {
      const needsVerification = evolveRequiresPlaybookVerification({
        action: "fork",
        resultingStatus: created.playbook.knowledgeStatus,
        resultingArchived: created.playbook.archived,
      });
      pendingVerification = needsVerification;
      await ports.playbookVerification.setVerificationState({
        privatePlaybookId: created.playbook.privatePlaybookId,
        status: needsVerification ? "unverified" : "not_required",
        verifiedAt: null,
        nudgeCount: 0,
        lastNudgedAt: null,
        sourceState: null,
        updatedAt: nowIso,
      });
      pendingVerificationIds = await collectAndRecordSaveCatchupNudges(
        ports,
        ports.clock.now(),
        created.playbook.privatePlaybookId,
      );
    }
    const forkExtra = {
      ...(myNotesError ? { myNotesError } : {}),
      ...(pendingVerification ? { pendingVerification: true } : {}),
      ...(pendingVerificationIds.length > 0 ? { pendingVerificationIds } : {}),
    };
    return mapSavePrivatePlaybookResult(
      created,
      undefined,
      undefined,
      "fork",
      playbookUrl,
      savedMyNotes,
      forkExtra,
    );
  }

  // ---- Existing playbook actions: evolve, rollback, archive ----
  const rawId = typeof args.private_playbook_id === "string" ? args.private_playbook_id : "";
  if (!isSafePrivatePlaybookId(rawId)) {
    problems.push({ path: "private_playbook_id", problem: "invalid private playbook identifier" });
  }
  if (args.base_version === undefined) {
    problems.push({
      path: "base_version",
      problem: "required when evolving, rolling back, or archiving an existing private playbook",
    });
  }


  const isLocalId = isLocalPrivatePlaybookId(rawId);
  if (action === "rollback") {
    if (args.rollback_to_version === undefined) {
      problems.push({
        path: "rollback_to_version",
        problem: "required when action is rollback",
      });
    }
    if (
      args.title !== undefined ||
      args.custom_tags !== undefined ||
      args.summary !== undefined ||
      args.content !== undefined ||
      args.patch !== undefined ||
      args.archived !== undefined ||
      args.my_notes !== undefined
    ) {
      problems.push({
        path: "rollback_to_version",
        problem: "cannot combine rollback with direct edits, evolution patches, or my_notes in the same call",
      });
    }
    changeTypeNotUsed(
      "not used with rollback: a rollback is a new version whose label rises a minor step when it returns to the same major version and a major step otherwise",
    );
  } else if (action === "archive") {
    if (typeof args.archived !== "boolean") {
      problems.push({
        path: "archived",
        problem: "boolean archived flag (true or false) is required when action is archive",
      });
    }
    if (
      args.title !== undefined ||
      args.custom_tags !== undefined ||
      args.summary !== undefined ||
      args.applies_to !== undefined ||
      args.content !== undefined ||
      args.patch !== undefined ||
      args.evolution_action !== undefined ||
      args.rollback_to_version !== undefined ||
      args.my_notes !== undefined
    ) {
      problems.push({
        path: "action",
        problem: "cannot combine action archive with content edits, evolution patches, my_notes, or rollback",
      });
    }
    if (typeof args.change_reason !== "string" || args.change_reason.trim().length < 3) {
      problems.push({
        path: "change_reason",
        problem:
          "required (at least 3 characters) when archiving or restoring: say why, and for a merge which official playbook now covers it",
      });
    }
    changeTypeNotUsed("not used with archive: archiving and restoring keep the version label");
    if (args.merged_into_playbook_id !== undefined) {
      const mergedId = typeof args.merged_into_playbook_id === "string" ? args.merged_into_playbook_id.trim() : "";
      if (args.archived !== true) {
        problems.push({ path: "merged_into_playbook_id", problem: "only when archiving (archived true)" });
      } else if (!mergedId || !isSafePlaybookId(mergedId)) {
        problems.push({ path: "merged_into_playbook_id", problem: "must name the official playbook that now covers this entry" });
      }
    }
  } else {
    // evolve: always requires evolution_action and change_reason (never silent full-body overwrite).
    const evoAction = args.evolution_action;
    if (args.content !== undefined) {
      problems.push({
        path: "content",
        problem: "use partial patch with evolution_action and change_reason when evolving a playbook",
      });
    }
    if (
      evoAction !== "REINFORCE" &&
      evoAction !== "REFINE" &&
      evoAction !== "SUPERSEDE" &&
      evoAction !== "CHECK"
    ) {
      problems.push({
        path: "evolution_action",
        problem: "required when action is evolve (REINFORCE, REFINE, SUPERSEDE, or CHECK)",
      });
    }
    if (typeof args.change_reason !== "string" || args.change_reason.trim().length < 3) {
      problems.push({
        path: "change_reason",
        problem: "required (at least 3 characters) when action is evolve",
      });
    }
    if (args.patch !== undefined && (typeof args.patch !== "object" || args.patch === null || Array.isArray(args.patch))) {
      problems.push({
        path: "patch",
        problem: "must be an object when provided",
      });
    }
    if (evoAction === "CHECK") {
      changeTypeNotUsed("not used with CHECK, which changes no content and keeps the version label");
      const patchKeys =
        args.patch && typeof args.patch === "object" && !Array.isArray(args.patch)
          ? Object.keys(args.patch).filter((key) => (args.patch as Record<string, unknown>)[key] !== undefined)
          : [];
      const edits = [
        ...patchKeys.filter((key) => !CHECK_PATCH_KEYS.has(key)).map((key) => `patch.${key}`),
        ...["title", "custom_tags", "summary", "applies_to", "my_notes"].filter((key) => args[key] !== undefined),
      ];
      if (edits.length > 0) {
        problems.push({
          path: "evolution_action",
          problem: `CHECK changes no content and takes only patch.mark_official_checked, patch.set_official_relations or patch.set_upstream; to change ${edits.join(", ")} use REINFORCE, REFINE or SUPERSEDE with change_type`,
        });
      }
    } else if (evoAction === "REINFORCE" || evoAction === "REFINE" || evoAction === "SUPERSEDE") {
      requireChangeType(`required when an evolve changes content: ${CHANGE_TYPE_CHOICES}`);
    } else {
      checkChangeTypeValue();
    }
  }

  if (problems.length) {
    throw new McpToolError("INVALID_ARGUMENTS", { fields: problems });
  }

  const parsedMyNotes = action === "evolve" ? parseMyNotesArg(args.my_notes) : null;
  if (parsedMyNotes) {
    await verifyMyNotesProjectId(ports, parsedMyNotes.notes.project_id, [rawId]);
  }
  const expectedBaseVersion = Number(args.base_version);

  const runExistingMutation = async () => {
    if (!ports.privatePlaybooks) {
      throw new McpToolError("PRIVATE_PLAYBOOK_NOT_FOUND", { private_playbook_id: rawId });
    }
    if (action === "evolve") {
      const existingNotes = ports.playbookNotes
        ? await ports.playbookNotes.getPlaybookNotes(rawId)
        : [];
      const existingHasRuns = existingNotes.some((n) => n.runs.length > 0);
      const reservedStepIds = new Set<string>();
      for (const note of existingNotes) {
        for (const sn of note.step_notes) {
          if (sn.step_id) reservedStepIds.add(sn.step_id);
        }
      }

      const existingDetail = await ports.privatePlaybooks.getPrivatePlaybook(rawId);
      const removableStepIds = new Set<string>(reservedStepIds);
      if (existingDetail) {
        for (const step of ensurePlaybookStepIds(existingDetail.content, reservedStepIds).how_to?.steps ?? []) {
          if (step.id) removableStepIds.add(step.id);
        }
        await refuseUnknownLinks(ports, { patch: args.patch }, existingDetail.content);
      }

      const evolveInput = {
        privatePlaybookId: rawId,
        expectedBaseVersion,
        evolutionAction: args.evolution_action as EvolveAction,
        changeReason: String(args.change_reason).trim(),
        changeType: args.evolution_action === "CHECK" ? null : changeType,
        patch: (args.patch as PlaybookEvolutionPatch | undefined) ?? {},
        ...(typeof args.title === "string" ? { title: args.title.trim() } : {}),
        ...(Array.isArray(args.custom_tags)
          ? { customTags: normalizePrivateCustomTags(args.custom_tags.map(String)) }
          : {}),
        ...(typeof args.summary === "string" ? { summary: args.summary.trim() } : {}),
        ...(args.applies_to !== undefined ? { appliesTo: asPlaybookAppliesTo(args.applies_to) } : {}),
        ...(typeof args.archived === "boolean" ? { archived: args.archived } : {}),
        ...(typeof args.reconcile_markdown_sha256 === "string" &&
        args.reconcile_markdown_sha256.trim()
          ? { reconcileMarkdownSha256: args.reconcile_markdown_sha256.trim().toLowerCase() }
          : {}),
        hasOwnRunEvidence: existingHasRuns || parsedMyNotes?.hasRuns === true,
        reservedStepIds,
        source: "ai_via_mcp" as const,
        nowIso,
      };

      const needsStepIdPreview = Boolean(parsedMyNotes?.notes.step_notes && parsedMyNotes.notes.step_notes.length > 0);

      // Dry-run first whenever we need to validate step IDs before mutating the file.
      if (needsStepIdPreview) {
        const preview = await ports.privatePlaybooks.evolvePrivatePlaybook({
          ...evolveInput,
          dryRun: true,
        });
        if (!preview.ok) {
          return mapSavePrivatePlaybookResult(preview, rawId, expectedBaseVersion, "evolve", playbookUrl);
        }
        assertMyNotesStepIdsValid(
          parsedMyNotes!.notes,
          preview.playbook.content.how_to?.steps ?? [],
          removableStepIds,
        );
        if (validateOnly) {
          return mapSavePrivatePlaybookResult(preview, rawId, expectedBaseVersion, "evolve", playbookUrl);
        }
      }

      const evolved = await ports.privatePlaybooks.evolvePrivatePlaybook({
        ...evolveInput,
        ...dryRun,
      });

      let savedMyNotes: StoredPlaybookMyNotes | null = null;
      let myNotesError: string | undefined;
      if (evolved.ok && !validateOnly && ports.playbookNotes) {
        const evolvedSteps = evolved.playbook.content.how_to?.steps ?? [];
        const activeIds = activeStepIdsOf(evolvedSteps);
        try {
          if (parsedMyNotes?.hasAnyField) {
            const upserted = await ports.playbookNotes.upsertPlaybookNotes({
              playbookId: rawId,
              playbookScope: "private",
              notes: parsedMyNotes.notes,
              activeStepIds: activeIds,
              nowIso,
            });
            savedMyNotes = await enrichSavedMyNote(ports, upserted, evolvedSteps, true);
          }
        } catch (err) {
          myNotesError = formatPostSaveNotesError(rawId, err);
        }
      }

      let pendingVerification = false;
      let withholdUrl = false;
      let pendingVerificationIds: string[] = [];
      if (evolved.ok && !validateOnly && ports.playbookVerification) {
        const titleChanged =
          typeof args.title === "string" && args.title.trim() !== (existingDetail?.title ?? "");
        const summaryChanged =
          typeof args.summary === "string" && args.summary.trim() !== (existingDetail?.summary ?? "");
        const needsVerification = evolveRequiresPlaybookVerification({
          action: "evolve",
          evolutionAction: args.evolution_action as EvolveAction,
          previousStatus: existingDetail?.knowledgeStatus,
          resultingStatus: evolved.playbook.knowledgeStatus,
          resultingArchived: evolved.playbook.archived,
          titleChanged,
          summaryChanged,
          patch: args.patch as PlaybookEvolutionPatch | undefined,
        });
        const existingVerification = await ports.playbookVerification.getVerificationState(rawId);
        if (needsVerification) {
          pendingVerification = true;
          await ports.playbookVerification.setVerificationState({
            privatePlaybookId: rawId,
            status: "unverified",
            verifiedAt: null,
            nudgeCount: 0,
            lastNudgedAt: null,
            sourceState: null,
            updatedAt: nowIso,
            inspectToken: null,
            inspectFingerprint: null,
            verifiedFingerprint: existingVerification?.verifiedFingerprint ?? null,
          });
        } else if (
          !saveRequiresPlaybookVerification(evolved.playbook.knowledgeStatus) &&
          evolveChangesCheckedText({
            evolutionAction: args.evolution_action as EvolveAction,
            titleChanged,
            summaryChanged,
            patch: args.patch as PlaybookEvolutionPatch | undefined,
          })
        ) {
          // The text changed since it was last checked, and nothing asks for a new check yet.
          await ports.playbookVerification.setVerificationState({
            privatePlaybookId: rawId,
            status: "not_required",
            verifiedAt: null,
            nudgeCount: 0,
            lastNudgedAt: null,
            sourceState: null,
            updatedAt: nowIso,
            inspectToken: null,
            inspectFingerprint: null,
            verifiedFingerprint: existingVerification?.verifiedFingerprint ?? null,
          });
        } else {
          if (existingVerification) {
            const nextVerifiedFp =
              existingVerification.status === "verified"
                ? computePlaybookContentFingerprint(evolved.playbook)
                : (existingVerification.verifiedFingerprint ?? null);
            await ports.playbookVerification.setVerificationState({
              ...existingVerification,
              inspectToken: null,
              inspectFingerprint: null,
              verifiedFingerprint: nextVerifiedFp,
            });
          }
          withholdUrl = await isPrivatePlaybookUrlWithheld(ports, evolved.playbook);
        }
        pendingVerificationIds = await collectAndRecordSaveCatchupNudges(
          ports,
          ports.clock.now(),
          rawId,
        );
      }

      const evolveExtra = {
        ...(myNotesError ? { myNotesError } : {}),
        ...(pendingVerification ? { pendingVerification: true } : {}),
        ...(withholdUrl ? { withholdUrl: true } : {}),
        ...(pendingVerificationIds.length > 0 ? { pendingVerificationIds } : {}),
      };

      return mapSavePrivatePlaybookResult(
        evolved,
        rawId,
        expectedBaseVersion,
        "evolve",
        playbookUrl,
        savedMyNotes,
        evolveExtra,
      );
    }

    const mergedTargetId =
      action === "archive" && args.archived === true && typeof args.merged_into_playbook_id === "string"
        ? args.merged_into_playbook_id.trim()
        : undefined;
    const updated = await ports.privatePlaybooks.updatePrivatePlaybook({
      privatePlaybookId: rawId,
      expectedBaseVersion,
      ...(typeof args.archived === "boolean" ? { archived: args.archived } : {}),
      ...(action === "archive" && args.archived === true && typeof args.change_reason === "string"
        ? { archiveNote: args.change_reason.trim() }
        : {}),
      ...(action === "archive" && args.archived === false && typeof args.change_reason === "string"
        ? { restoreNote: args.change_reason.trim() }
        : {}),
      ...(mergedTargetId ? { mergedInto: mergedTargetId } : {}),
      ...(action === "rollback" ? { rollbackToVersion: Number(args.rollback_to_version) } : {}),
      source: "ai_via_mcp",
      nowIso,
    });
    let archiveExtra: { preservedNotesCount?: number; notesNotice?: string } | undefined;
    if (updated.ok && mergedTargetId && ports.playbookNotes) {
      const remainingNotes = await ports.playbookNotes.getPlaybookNotes(rawId);
      if (remainingNotes.length > 0) {
        archiveExtra = {
          preservedNotesCount: remainingNotes.length,
          notesNotice: `This archived playbook still has ${remainingNotes.length} personal note set(s) attached to ${rawId}. They remain stored under ${rawId} and are not automatically merged into ${mergedTargetId}.`,
        };
      }
    }
    let withholdUrl = false;
    if (updated.ok && ports.playbookVerification) {
      const existingState = await ports.playbookVerification.getVerificationState(rawId);
      if (action === "rollback") {
        const rolledContentFp = computePlaybookContentFingerprint(updated.playbook);
        if (
          existingState?.verifiedFingerprint &&
          existingState.verifiedFingerprint === rolledContentFp
        ) {
          await ports.playbookVerification.setVerificationState({
            ...existingState,
            status: "verified",
            verifiedAt: existingState.verifiedAt ?? nowIso,
            nudgeCount: 0,
            lastNudgedAt: null,
            inspectToken: null,
            inspectFingerprint: null,
            updatedAt: nowIso,
          });
        } else if (existingState) {
          // Back to a version that says it is proven, from one that needed no check: this one still does.
          const needsCheck =
            existingState.status === "not_required" &&
            saveRequiresPlaybookVerification(updated.playbook.knowledgeStatus);
          await ports.playbookVerification.setVerificationState({
            ...existingState,
            ...(needsCheck ? { status: "unverified" as const, nudgeCount: 0, lastNudgedAt: null, updatedAt: nowIso } : {}),
            inspectToken: null,
            inspectFingerprint: null,
          });
        }
      } else if (existingState?.inspectToken) {
        await ports.playbookVerification.setVerificationState({
          ...existingState,
          inspectToken: null,
          inspectFingerprint: null,
        });
      }
      withholdUrl = await isPrivatePlaybookUrlWithheld(ports, updated.playbook);
    }
    const mergedExtra =
      archiveExtra || withholdUrl
        ? {
            ...(archiveExtra ?? {}),
            ...(withholdUrl ? { withholdUrl: true } : {}),
          }
        : undefined;
    return mapSavePrivatePlaybookResult(
      updated,
      rawId,
      expectedBaseVersion,
      action,
      playbookUrl,
      undefined,
      mergedExtra,
    );
  };

  // Strict ID-prefix routing: local_pb_* NEVER calls remote; UUID NEVER touches local disk.
  if (!isLocalId) {
    if (ports.privatePlaybooks?.storage === "hosted") {
      return runExistingMutation();
    }
    throw new McpToolError(
      "PRIVATE_PLAYBOOK_NOT_FOUND",
      { private_playbook_id: rawId },
      undefined,
      "This self-hosted server reads only your own playbook files, whose ids start with `local_pb_`.",
    );
  }

  if (!ports.privatePlaybooks || ports.privatePlaybooks.storage !== "local") {
    throw new McpToolError("PRIVATE_PLAYBOOK_NOT_FOUND", { private_playbook_id: rawId });
  }

  return runExistingMutation();
}

type VerifyPlaybookAction = "inspect" | "read_source" | "submit";

/** A playbook a reviewer may work on: stored here, and not archived. */
async function reviewablePlaybook(
  store: NonNullable<CorePorts["privatePlaybooks"]>,
  id: string,
): Promise<StoredPrivatePlaybookDetail> {
  const isLocalId = isLocalPrivatePlaybookId(id);
  if (isLocalId && store.storage !== "local") {
    throw new McpToolError("PRIVATE_PLAYBOOK_NOT_FOUND", { private_playbook_id: id });
  }
  if (!isLocalId && store.storage !== "hosted") {
    throw new McpToolError(
      "PRIVATE_PLAYBOOK_NOT_FOUND",
      { private_playbook_id: id },
      undefined,
      "This self-hosted server verifies only your own local playbook files, whose ids start with `local_pb_`.",
    );
  }
  const detail = await store.getPrivatePlaybook(id);
  if (!detail) throw new McpToolError("PRIVATE_PLAYBOOK_NOT_FOUND", { private_playbook_id: id });
  if (detail.archived) {
    throw new McpToolError("INVALID_ARGUMENTS", {
      fields: [
        {
          path: "private_playbook_id",
          problem: `${id} is archived and cannot be verified; restore it first`,
        },
      ],
    });
  }
  return detail;
}

async function handleVerifyMyPlaybook(
  ports: CorePorts,
  args: Record<string, unknown>,
): Promise<McpToolOutcome> {
  const problems: Array<{ path: string; problem: string }> = [];
  if (args.action !== "inspect" && args.action !== "read_source" && args.action !== "submit") {
    problems.push({
      path: "action",
      problem: 'must be one of "inspect", "read_source", or "submit"',
    });
  }
  const reviewed = reviewedPlaybookIds(args);
  problems.push(...reviewed.problems);
  if (!reviewed.ids.every(isSafePrivatePlaybookId)) {
    problems.push({
      path: args.private_playbook_ids === undefined ? "private_playbook_id" : "private_playbook_ids",
      problem: "not a valid private playbook id",
    });
  }

  const action = args.action as VerifyPlaybookAction;
  if (action === "inspect") {
    for (const key of [
      "source_ref",
      "page",
      "query",
      "review_token",
      "unreadable_sources",
      "checks",
      "title",
      "summary",
      "applies_to",
      "patch",
      "my_notes",
    ]) {
      if (args[key] !== undefined) {
        problems.push({ path: key, problem: 'not used when action is "inspect"' });
      }
    }
  } else if (action === "read_source") {
    if (typeof args.source_ref !== "string" || !args.source_ref.trim()) {
      problems.push({ path: "source_ref", problem: 'required when action is "read_source"' });
    }
    if (
      args.page !== undefined &&
      (typeof args.page !== "number" || !Number.isInteger(args.page) || args.page < 1 || args.page > 200)
    ) {
      problems.push({ path: "page", problem: "must be an integer between 1 and 200" });
    }
    if (
      args.query !== undefined &&
      (typeof args.query !== "string" || !args.query.trim() || args.query.length > 200)
    ) {
      problems.push({ path: "query", problem: "must be a non-empty string up to 200 characters" });
    }
    for (const key of [
      "review_token",
      "unreadable_sources",
      "checks",
      "title",
      "summary",
      "applies_to",
      "patch",
      "my_notes",
    ]) {
      if (args[key] !== undefined) {
        problems.push({ path: key, problem: 'not used when action is "read_source"' });
      }
    }
  } else {
    if (typeof args.review_token !== "string" || !args.review_token.trim()) {
      problems.push({
        path: "review_token",
        problem:
          'required when action is "submit"; call verify_my_playbook with action "inspect" first and pass back its review_token',
      });
    }
    if (!Array.isArray(args.checks)) {
      problems.push({
        path: "checks",
        problem: 'required array of 9 checklist answers (q1..q9) when action is "submit"',
      });
    }
    if (args.unreadable_sources !== undefined && !Array.isArray(args.unreadable_sources)) {
      problems.push({
        path: "unreadable_sources",
        problem: "must be an array of unreadable source entries",
      });
    }
    for (const key of ["source_ref", "page", "query"]) {
      if (args[key] !== undefined) {
        problems.push({ path: key, problem: 'not used when action is "submit"' });
      }
    }
    if (args.title !== undefined && (typeof args.title !== "string" || !args.title.trim())) {
      problems.push({ path: "title", problem: "must be a non-empty string" });
    }
    if (args.summary !== undefined && (typeof args.summary !== "string" || !args.summary.trim())) {
      problems.push({ path: "summary", problem: "must be a non-empty string" });
    }
    if (
      args.patch !== undefined &&
      (!args.patch || typeof args.patch !== "object" || Array.isArray(args.patch))
    ) {
      problems.push({ path: "patch", problem: "must be a patch object" });
    }
    if (
      args.applies_to !== undefined &&
      (!args.applies_to || typeof args.applies_to !== "object" || Array.isArray(args.applies_to))
    ) {
      problems.push({ path: "applies_to", problem: "must be an applies_to object" });
    }
  }

  if (problems.length > 0) {
    throw new McpToolError("INVALID_ARGUMENTS", { fields: problems });
  }

  if (!ports.privatePlaybooks || !ports.playbookVerification) {
    throw new McpToolError(
      "SERVICE_UNAVAILABLE",
      undefined,
      undefined,
      "Playbook verification is not configured in this runtime.",
    );
  }

  const store = ports.privatePlaybooks;
  const details = await Promise.all(reviewed.ids.map((id) => reviewablePlaybook(store, id)));
  const detail = details[0]!;

  const nowIso = ports.clock.now().toISOString();
  const playbookUrl = ports.privatePlaybooks.playbookUrl?.bind(ports.privatePlaybooks);

  const fetchingOutcome = (fetched: {
    retryAfterSeconds: number;
    fetchedUrls: string[];
    pendingUrls: string[];
    totalUrls: number;
  }): McpToolOutcome =>
    okOutcome(
      {
        status: "fetching",
        private_playbook_ids: reviewed.ids,
        retry_after_seconds: fetched.retryAfterSeconds,
        fetched_urls: fetched.fetchedUrls,
        pending_urls: fetched.pendingUrls,
        total_urls: fetched.totalUrls,
      },
      {
        next: [
          nextStep(
            "VERIFY_PLAYBOOK",
            action === "read_source" ? { ...args } : { action: "inspect", private_playbook_ids: reviewed.ids },
          ),
        ],
      },
    );

  // ---- Action: inspect ----
  if (action === "inspect") {
    const verification = ports.playbookVerification;
    const urls = [...new Set(details.flatMap((d) => collectFetchableSourceUrls(d.content.sources)))];
    const fetched =
      urls.length > 0
        ? await verification.fetchSourcePages(urls)
        : ({ status: "ready", pages: new Map() } as const);
    if (fetched.status === "fetching") {
      return fetchingOutcome(fetched);
    }
    const projects = ports.projects
      ? sanitizeProjectsForReview(await ports.projects.listProjects({ includeArchived: false }))
      : [];

    const packets: BoundedInspectPayload[] = [];
    for (const item of details) {
      const fingerprint = computePlaybookReviewFingerprint(item);
      const reviewToken = generatePlaybookReviewToken(item.baseVersion, fingerprint);
      const existingState = await verification.getVerificationState(item.privatePlaybookId);
      await verification.setVerificationState({
        privatePlaybookId: item.privatePlaybookId,
        status:
          existingState?.status ??
          (saveRequiresPlaybookVerification(item.knowledgeStatus) ? "unverified" : "not_required"),
        verifiedAt: existingState?.verifiedAt ?? null,
        nudgeCount: existingState?.nudgeCount ?? 0,
        lastNudgedAt: existingState?.lastNudgedAt ?? null,
        sourceState: existingState?.sourceState ?? null,
        updatedAt: existingState?.updatedAt ?? nowIso,
        inspectToken: reviewToken,
        inspectFingerprint: fingerprint,
        verifiedFingerprint: existingState?.verifiedFingerprint ?? null,
      });
      packets.push(
        buildBoundedInspectPayload({
          storage: item.storage,
          privatePlaybookId: item.privatePlaybookId,
          reviewToken,
          playbook: sanitizePlaybookForReview(item),
          projects,
          sources: item.content.sources ?? [],
          pagesByNormalizedUrl: fetched.pages,
          quoteReport: verifyPlaybookQuotesAgainstPages(item.content, fetched.pages),
          maxResponseChars: reviewPacketChars(details.length),
        }),
      );
    }
    return okOutcome({ ...joinReviewPackets(packets as [BoundedInspectPayload, ...BoundedInspectPayload[]]) });
  }

  // ---- Action: read_source ----
  if (action === "read_source") {
    const sourceRef = String(args.source_ref).trim();
    const source = (detail.content.sources ?? []).find((s) => s.ref.trim() === sourceRef);
    if (!source) {
      throw new McpToolError("INVALID_ARGUMENTS", {
        fields: [
          {
            path: "source_ref",
            problem: `source ref "${sourceRef}" is not listed in content.sources`,
          },
        ],
      });
    }
    const url = typeof source.url === "string" && source.url.trim() ? source.url.trim() : null;
    const fetched = url
      ? await ports.playbookVerification.fetchSourcePages([url])
      : ({ status: "ready", pages: new Map() } as const);
    if (fetched.status === "fetching") {
      return fetchingOutcome(fetched);
    }
    const normUrl = url ? normalizeSourceFetchUrl(url) : "";
    const pageData = normUrl ? fetched.pages.get(normUrl) : undefined;
    const requestedPage = typeof args.page === "number" ? args.page : 1;
    const queryStr = typeof args.query === "string" && args.query.trim() ? args.query.trim() : undefined;
    let possibleUnreadablePage = false;
    if (pageData?.status === "ok" && normUrl) {
      const report = verifyPlaybookQuotesAgainstPages(detail.content, fetched.pages);
      possibleUnreadablePage = report.zeroMatchUrls.has(normUrl);
    }
    const paginated = paginateSourcePage(source, pageData, {
      page: requestedPage,
      query: queryStr,
      pageSize: DEFAULT_SOURCE_PAGE_CHARS,
      mode: "sequential",
      possibleUnreadablePage,
    });
    return okOutcome({
      status: "source_page",
      private_playbook_id: detail.privatePlaybookId,
      source: paginated,
    });
  }

  // ---- Action: submit ----
  const submittedReviewToken = String(args.review_token).trim();
  const currentFingerprint = computePlaybookReviewFingerprint(detail);
  const currentState = await ports.playbookVerification.getVerificationState(detail.privatePlaybookId);
  if (
    !currentState?.inspectToken ||
    currentState.inspectToken !== submittedReviewToken ||
    currentState.inspectFingerprint !== currentFingerprint
  ) {
    throw new McpToolError(
      "PRIVATE_PLAYBOOK_VERSION_CONFLICT",
      {
        private_playbook_id: detail.privatePlaybookId,
        current_version: detail.baseVersion,
      },
      [nextStep("VERIFY_PLAYBOOK", { action: "inspect", private_playbook_id: detail.privatePlaybookId })],
      'The playbook changed after inspect or the review_token is invalid/expired. Call verify_my_playbook with action "inspect" first and submit against the current version.',
    );
  }
  const parsedMyNotes = parseMyNotesArg(args.my_notes);
  if (parsedMyNotes) {
    await verifyMyNotesProjectId(ports, parsedMyNotes.notes.project_id, [detail.privatePlaybookId]);
  }

  const existingNotes = ports.playbookNotes
    ? await ports.playbookNotes.getPlaybookNotes(detail.privatePlaybookId)
    : [];
  const existingHasRuns = existingNotes.some((n) => n.runs.length > 0);
  const reservedStepIds = new Set<string>();
  for (const note of existingNotes) {
    for (const sn of note.step_notes) {
      if (sn.step_id) reservedStepIds.add(sn.step_id);
    }
  }
  const baseContentWithIds = ensurePlaybookStepIds(detail.content, reservedStepIds);
  const existingSteps = baseContentWithIds.how_to?.steps ?? [];
  const removableStepIds = new Set<string>(reservedStepIds);
  for (const step of existingSteps) {
    if (step.id) {
      reservedStepIds.add(step.id);
      removableStepIds.add(step.id);
    }
  }

  const patchObj =
    args.patch && typeof args.patch === "object" && !Array.isArray(args.patch)
      ? (args.patch as PlaybookEvolutionPatch)
      : undefined;
  const hasPatchEdit = Boolean(
    patchObj && Object.values(patchObj).some((val) => val !== undefined),
  );
  const hasTitleEdit = typeof args.title === "string" && args.title.trim() !== detail.title;
  const hasSummaryEdit = typeof args.summary === "string" && args.summary.trim() !== detail.summary;
  const hasAppliesToEdit = args.applies_to !== undefined;
  const hasBodyEdit = hasTitleEdit || hasSummaryEdit || hasAppliesToEdit || hasPatchEdit;
  const hasMyNotesEdit = Boolean(parsedMyNotes?.hasAnyField);

  const candidateTitle = typeof args.title === "string" ? args.title.trim() : detail.title;
  const candidateSummary = typeof args.summary === "string" ? args.summary.trim() : detail.summary;
  const candidateAppliesTo = asPlaybookAppliesTo(args.applies_to) ?? detail.appliesTo;

  let candidateContent = baseContentWithIds;
  if (hasPatchEdit && patchObj) {
    const patched = applyPlaybookEvolutionPatch(baseContentWithIds, patchObj, {
      action: "REFINE",
      changeReason: "Verification fix",
      todayIso: nowIso,
      reservedStepIds,
      recordHistory: false,
    });
    if (!patched.ok) {
      const detailSummary = patched.issues
        .slice(0, 3)
        .map((issue) => `${issue.code} (${issue.path}): ${issue.message}`)
        .join("; ");
      throw new McpToolError(
        "PLAYBOOK_VALIDATION_FAILED",
        { issues: patched.issues },
        undefined,
        detailSummary || undefined,
      );
    }
    candidateContent = patched.content;
  }

  let finalContent = candidateContent;
  let finalAppliesTo = candidateAppliesTo;
  let normalizations: TermNormalization[] = [];
  if (hasBodyEdit) {
    const validated = validatePlaybookContent(candidateContent, {
      title: candidateTitle,
      summary: candidateSummary,
      custom_tags: detail.customTags,
      applies_to: candidateAppliesTo,
      scope: "private",
      todayIso: nowIso,
      hasOwnRunEvidence: existingHasRuns || parsedMyNotes?.hasRuns === true,
      reservedStepIds,
      previousSteps: existingSteps,
    });
    if (!validated.ok) {
      const detailSummary = validated.issues
        .slice(0, 3)
        .map((issue) => `${issue.code} (${issue.path}): ${issue.message}`)
        .join("; ");
      throw new McpToolError(
        "PLAYBOOK_VALIDATION_FAILED",
        { issues: validated.issues },
        undefined,
        detailSummary || undefined,
      );
    }
    finalContent = validated.content;
    finalAppliesTo = validated.applies_to ?? candidateAppliesTo;
    normalizations = validated.normalizations;
    const tooBig = playbookSizeProblem({
      title: candidateTitle,
      summary: candidateSummary,
      content: finalContent,
    });
    if (tooBig) {
      throw new McpToolError("INVALID_ARGUMENTS", { fields: [{ path: "patch", problem: tooBig }] });
    }
  }

  if (parsedMyNotes) {
    assertMyNotesStepIdsValid(
      parsedMyNotes.notes,
      finalContent.how_to?.steps ?? [],
      removableStepIds,
    );
  }

  const urls = collectFetchableSourceUrls(finalContent.sources);
  const fetched =
    urls.length > 0
      ? await ports.playbookVerification.fetchSourcePages(urls)
      : ({ status: "ready", pages: new Map() } as const);
  if (fetched.status === "fetching") {
    return fetchingOutcome(fetched);
  }

  const baseQuoteReport = verifyPlaybookQuotesAgainstPages(finalContent, fetched.pages);
  const unreadableApplied = applyReviewerUnreadableSources(
    finalContent,
    fetched.pages,
    baseQuoteReport,
    args.unreadable_sources,
  );
  if (unreadableApplied.issues.length > 0) {
    const detailSummary = unreadableApplied.issues
      .slice(0, 3)
      .map((issue) => `${issue.code} (${issue.path}): ${issue.message}`)
      .join("; ");
    throw new McpToolError(
      "PLAYBOOK_VALIDATION_FAILED",
      { issues: unreadableApplied.issues },
      undefined,
      detailSummary || undefined,
    );
  }
  const acceptClosest = parseAcceptClosest(args.accept_closest);
  const settled = settlePlaybookQuotes(
    finalContent,
    unreadableApplied.effectivePages,
    unreadableApplied.quoteReport,
    acceptClosest,
  );
  const quoteReport = settled.quoteReport;
  finalContent = settled.content;
  const hasAnyMutation = hasBodyEdit || hasMyNotesEdit || settled.accepted.length > 0;
  const checksResult = validatePlaybookReviewChecks(args.checks, {
    hasAnyMutation,
    hasFetchedSourcePage: quoteReport.hasFetchedSourcePage,
    content: finalContent,
    pagesByNormalizedUrl: unreadableApplied.effectivePages,
    acceptClosest,
    quoteFixesOnly: settled.accepted.length > 0 && !hasBodyEdit && !hasMyNotesEdit,
  });
  if (checksResult.issues.length > 0) {
    const detailSummary = checksResult.issues
      .slice(0, 3)
      .map((issue) => `${issue.code} (${issue.path}): ${issue.message}`)
      .join("; ");
    throw new McpToolError(
      "PLAYBOOK_VALIDATION_FAILED",
      { issues: checksResult.issues },
      undefined,
      detailSummary || undefined,
    );
  }

  if (quoteReport.unmatched_quotes.length > 0 || checksResult.unmatched_evidence.length > 0) {
    return okOutcome(
      {
        status: "needs_revision",
        private_playbook_id: detail.privatePlaybookId,
        review_token: submittedReviewToken,
        unmatched_quotes: quoteReport.unmatched_quotes,
        unmatched_evidence: checksResult.unmatched_evidence,
      },
      { next: [nextStep("VERIFY_PLAYBOOK", { action: "inspect", private_playbook_id: detail.privatePlaybookId })] },
    );
  }

  let finalDetail = detail;
  let reminders: PlaybookQualityReport | undefined;
  if (hasBodyEdit || settled.changed) {
    if (!ports.privatePlaybooks.applyVerificationFixesInPlace) {
      throw new McpToolError(
        "SERVICE_UNAVAILABLE",
        undefined,
        undefined,
        "In-place verification fixes are not supported by this playbook store.",
      );
    }
    const applied = await ports.privatePlaybooks.applyVerificationFixesInPlace({
      privatePlaybookId: detail.privatePlaybookId,
      expectedBaseVersion: detail.baseVersion,
      ...(hasTitleEdit ? { title: candidateTitle } : {}),
      ...(hasSummaryEdit ? { summary: candidateSummary } : {}),
      ...(hasAppliesToEdit ? { appliesTo: finalAppliesTo } : {}),
      content: finalContent,
      hasOwnRunEvidence: existingHasRuns || parsedMyNotes?.hasRuns === true,
      reservedStepIds,
      nowIso,
    });
    if (!applied.ok) {
      return mapSavePrivatePlaybookResult(applied, detail.privatePlaybookId, detail.baseVersion);
    }
    finalDetail = applied.playbook;
    if (applied.qualityReport.warnings.length > 0) reminders = applied.qualityReport;
  }

  let myNotesError: string | undefined;
  if (hasMyNotesEdit && parsedMyNotes) {
    if (!ports.playbookNotes) {
      myNotesError =
        "Playbook notes storage is not configured in this runtime; personal notes were not saved.";
    } else {
      try {
        const finalSteps = finalDetail.content.how_to?.steps ?? [];
        await ports.playbookNotes.upsertPlaybookNotes({
          playbookId: finalDetail.privatePlaybookId,
          playbookScope: "private",
          notes: parsedMyNotes.notes,
          activeStepIds: activeStepIdsOf(finalSteps),
          nowIso,
        });
      } catch (err) {
        myNotesError = formatPostSaveNotesError(finalDetail.privatePlaybookId, err);
      }
    }
  }

  await ports.playbookVerification.setVerificationState({
    privatePlaybookId: finalDetail.privatePlaybookId,
    status: "verified",
    verifiedAt: nowIso,
    nudgeCount: 0,
    lastNudgedAt: null,
    sourceState: quoteReport.sourceState,
    updatedAt: nowIso,
    inspectToken: null,
    inspectFingerprint: null,
    verifiedFingerprint: computePlaybookContentFingerprint(finalDetail),
  });

  const url = playbookUrl
    ? playbookUrl(finalDetail.privatePlaybookId)
    : `http://127.0.0.1:3478/playbooks/${encodeURIComponent(finalDetail.privatePlaybookId)}`;

  return okOutcome(
    {
      status: "verified",
      storage: finalDetail.storage,
      private_playbook_id: finalDetail.privatePlaybookId,
      url,
      title: finalDetail.title,
      base_version: finalDetail.baseVersion,
      version_label: finalDetail.versionLabel,
      applied_fixes: hasAnyMutation,
      quote_summary: quoteReport.quote_summary,
      ...(reminders ? { quality_report: reminders } : {}),
      ...(normalizations.length > 0 ? { normalizations } : {}),
      ...(myNotesError ? { my_notes_error: myNotesError } : {}),
      verified_at: nowIso,
    },
    { next: [nextStep("SHARE_LINK", { url })] },
  );
}

async function buildLocalMatrixSnapshot(
  ports: CorePorts,
  reg: Registry,
  project: StoredProject,
  dispositions: readonly StoredProjectDisposition[],
): Promise<Record<string, unknown>> {
  const columns = (
    project.matrixColumns.length ? project.matrixColumns : [...DEFAULT_MATRIX_COLUMNS]
  ).filter((q) => reg.questions.has(q));

  const rowTargets: Array<{
    site: string;
    isSelf: boolean;
    disposition: SiteDispositionStatus | null;
  }> = [];
  const seen = new Set<string>();
  if (project.myDomain) {
    seen.add(project.myDomain);
    rowTargets.push({ site: project.myDomain, isSelf: true, disposition: null });
  }
  for (const d of dispositions) {
    if (d.status !== "core_rival" || seen.has(d.host)) continue;
    seen.add(d.host);
    rowTargets.push({ site: d.host, isSelf: false, disposition: d.status });
  }

  const rows = [];
  for (const target of rowTargets) {
    const findings = (await ports.siteResearch.getFindings(target.site)).filter((f) => f.state === "valid");
    const latestByQ = new Map<string, StoredFinding>();
    for (const f of findings) {
      const prev = latestByQ.get(f.question);
      if (!prev || (prev.layer === "official" && f.layer === "private")) {
        latestByQ.set(f.question, f);
      } else if (prev.layer === f.layer) {
        latestByQ.set(f.question, f);
      }
    }
    const cells = columns.map((question) => {
      const found = latestByQ.get(question);
      if (!found) {
        return {
          question,
          status: "missing",
          by: null,
          statement: null,
          value: null,
          as_of: null,
        };
      }
      return {
        question,
        status: "available",
        by: found.layer === "official" ? "official" : "you",
        statement: found.statement,
        value: found.value ?? null,
        as_of: found.asOf,
      };
    });
    rows.push({
      site: target.site,
      is_self: target.isSelf,
      disposition: target.disposition,
      cells,
    });
  }

  return { columns, rows };
}

async function handleGetMyProjects(
  ports: CorePorts,
  reg: Registry,
  args: Record<string, unknown>,
): Promise<McpToolOutcome> {
  if (!ports.projects) {
    throw new McpToolError(
      "SERVICE_UNAVAILABLE",
      undefined,
      undefined,
      "Project storage is not configured in this runtime.",
    );
  }

  const logsLimit = typeof args.logs_limit === "number" ? args.logs_limit : 15;
  const includeMatrix = args.include_matrix === true;

  let projects: StoredProject[];
  if (typeof args.project_id === "string") {
    const one = await ports.projects.getProjectById(args.project_id);
    if (!one) {
      throw new McpToolError("PROJECT_NOT_FOUND", { project_id: args.project_id });
    }
    projects = [one];
  } else {
    projects = await ports.projects.listProjects({
      includeArchived: args.include_archived === true,
    });
  }

  const own = await ownPlaybooksByLink(ports);
  const formatted = [];
  for (const project of projects) {
    const [dispositions, logs] = await Promise.all([
      ports.projects.getProjectDispositions(project.id),
      ports.projects.getProjectLogs(project.id, PROJECT_LOGS_MOST),
    ]);
    const packetLogs = logs.slice(0, Math.max(logsLimit, 50));
    const recentLogs = packetLogs.slice(0, logsLimit);
    const contextPacket = buildProjectContextPacket(project, dispositions, packetLogs);
    const matrixSnapshot = includeMatrix
      ? await buildLocalMatrixSnapshot(ports, reg, project, dispositions)
      : null;

    formatted.push({
      project_id: project.id,
      name: project.name,
      my_domain: project.myDomain,
      pitch: project.pitch,
      matrix_columns: project.matrixColumns,
      status: project.status,
      base_version: project.baseVersion,
      updated_at: project.updatedAt,
      updated_via: project.updatedVia,
      playbooks: localPlaybookStates(logs, own).map((state) => {
        const saved = own.get(state.playbookId);
        return {
          ...(saved
            ? {
                private_playbook_id: saved.privatePlaybookId,
                ...(saved.upstream ? { playbook_id: saved.upstream.playbook_id } : {}),
                title: saved.title,
              }
            : { playbook_id: state.playbookId }),
          status: state.status,
          updated_at: state.updatedAt!,
        };
      }),
      dispositions: dispositions.map((d) => ({
        site: d.host,
        status: d.status,
        reason: d.reason,
        updated_at: d.updatedAt,
      })),
      recent_logs: recentLogs.map((l) => ({
        log_id: l.id,
        log_type: l.logType,
        playbook_id: l.playbookId,
        playbook_status: l.playbookStatus,
        site: l.host,
        note: l.note,
        source: l.source,
        created_at: l.createdAt,
      })),
      context_packet: contextPacket,
      ...(includeMatrix ? { matrix_snapshot: matrixSnapshot } : {}),
    });
  }

  return okOutcome({
    storage: ports.projects.storage,
    projects: formatted,
  });
}

async function handleSaveMyProject(
  ports: CorePorts,
  reg: Registry,
  args: Record<string, unknown>,
  editor?: string,
): Promise<McpToolOutcome> {
  if (!ports.projects) {
    throw new McpToolError(
      "SERVICE_UNAVAILABLE",
      undefined,
      undefined,
      "Project storage is not configured in this runtime.",
    );
  }

  const problems: Array<{ path: string; problem: string }> = [];

  if (args.name !== undefined && String(args.name).trim().length === 0) {
    problems.push({ path: "name", problem: "must not be empty" });
  }

  let myDomain: string | undefined;
  if (args.my_domain !== undefined) {
    const host = normalizeHost(String(args.my_domain));
    if (!host) problems.push({ path: "my_domain", problem: "not a public website host name" });
    else myDomain = host;
  }

  let matrixColumns: string[] | undefined;
  if (Array.isArray(args.matrix_columns)) {
    matrixColumns = [];
    args.matrix_columns.forEach((raw, idx) => {
      const q = String(raw);
      if (!reg.questions.has(q)) {
        problems.push({ path: `matrix_columns[${idx}]`, problem: `unknown research item id "${q}"` });
      } else {
        matrixColumns!.push(q);
      }
    });
  }

  const dispositions: UpsertDispositionInput[] = [];
  if (Array.isArray(args.dispositions)) {
    args.dispositions.forEach((raw, idx) => {
      const entry = raw as Record<string, unknown>;
      const host = normalizeHost(String(entry.site ?? ""));
      if (!host) {
        problems.push({
          path: `dispositions[${idx}].site`,
          problem: "not a public website host name",
        });
      } else {
        dispositions.push({
          host,
          status: String(entry.status) as SiteDispositionStatus,
          reason: typeof entry.reason === "string" ? entry.reason.trim() || null : null,
        });
      }
    });
  }

  const appendLogs: AppendProjectLogInput[] = [];
  if (Array.isArray(args.append_logs)) {
    args.append_logs.forEach((raw, idx) => {
      const entry = raw as Record<string, unknown>;
      const logType = String(entry.log_type) as ProjectLogType;
      const playbookId =
        typeof entry.playbook_id === "string" ? entry.playbook_id.trim() || null : null;
      const playbookStatus =
        typeof entry.playbook_status === "string"
          ? (entry.playbook_status as PlaybookStatus)
          : null;
      if (logType === "playbook_status") {
        if (!playbookId) {
          problems.push({
            path: `append_logs[${idx}].playbook_id`,
            problem: "required when log_type is playbook_status",
          });
        }
        if (!playbookStatus) {
          problems.push({
            path: `append_logs[${idx}].playbook_status`,
            problem: "required when log_type is playbook_status",
          });
        }
      }
      let host: string | null = null;
      if (entry.site !== undefined) {
        const normalized = normalizeHost(String(entry.site));
        if (!normalized) {
          problems.push({
            path: `append_logs[${idx}].site`,
            problem: "not a public website host name",
          });
        } else {
          host = normalized;
        }
      }
      const note = String(entry.note ?? "").trim();
      if (!note) {
        problems.push({
          path: `append_logs[${idx}].note`,
          problem: "must not be empty",
        });
      }
      appendLogs.push({
        logType,
        playbookId,
        playbookStatus,
        host,
        note,
        source: "ai_via_mcp",
      });
    });
  }

  if (problems.length) {
    throw new McpToolError("INVALID_ARGUMENTS", { fields: problems });
  }

  const nowIso = ports.clock.now().toISOString();
  const updatedVia = editor ?? (ports.projects.storage === "local" ? "local_mcp" : "mcp");

  const isCreate = args.project_id === undefined;
  if (isCreate) {
    const name = typeof args.name === "string" ? args.name.trim() : "";
    if (!name) {
      throw new McpToolError("INVALID_ARGUMENTS", {
        fields: [{ path: "name", problem: "required when creating a new project" }],
      });
    }
    if (args.archived === true) {
      throw new McpToolError("INVALID_ARGUMENTS", {
        fields: [{ path: "archived", problem: "cannot create a project as archived" }],
      });
    }
    const created = await ports.projects.createProject(
      {
        name,
        myDomain: myDomain ?? null,
        pitch: typeof args.pitch === "string" ? args.pitch.trim() || null : null,
        matrixColumns: matrixColumns ?? [],
        updatedAt: nowIso,
        updatedVia,
      },
      {
        dispositions,
        appendLogs,
        logsRetentionLimit: DEFAULT_PROJECT_LOGS_RETENTION,
      },
    );
    const next = completeProjectProfileSteps(created.project);
    return okOutcome(
      {
        storage: ports.projects.storage,
        created: true,
        project_id: created.project.id,
        project_status: created.project.status === "archived" ? "archived" : "active",
        base_version: created.project.baseVersion,
        updated_at: created.project.updatedAt,
        updated_via: created.project.updatedVia,
        dispositions_saved: created.dispositionsSaved,
        logs_appended: created.logsAppended,
      },
      next.length > 0 ? { next } : {},
    );
  }

  const projectId = String(args.project_id);
  const profilePatch: UpdateProjectProfilePatch = {};
  if (typeof args.name === "string") profilePatch.name = args.name.trim();
  if (myDomain !== undefined) profilePatch.myDomain = myDomain;
  if (typeof args.pitch === "string") profilePatch.pitch = args.pitch.trim() || null;
  if (matrixColumns !== undefined) profilePatch.matrixColumns = matrixColumns;
  if (args.archived === true) profilePatch.status = "archived";
  else if (args.archived === false) profilePatch.status = "active";

  const hasProfileMutation = Object.keys(profilePatch).length > 0;
  const hasSubMutation = dispositions.length > 0 || appendLogs.length > 0;
  if (!hasProfileMutation && !hasSubMutation) {
    throw new McpToolError("INVALID_ARGUMENTS", {
      fields: [
        {
          path: "project_id",
          problem: "provide at least one profile field, archived flag, disposition, or log entry",
        },
      ],
    });
  }

  if (hasProfileMutation && args.base_version === undefined) {
    throw new McpToolError("INVALID_ARGUMENTS", {
      fields: [
        {
          path: "base_version",
          problem: "required when updating project profile fields or archived status",
        },
      ],
    });
  }

  const expectedBaseVersion =
    args.base_version !== undefined ? Number(args.base_version) : undefined;
  const result = await ports.projects.mutateProject({
    projectId,
    expectedBaseVersion,
    profilePatch: hasProfileMutation ? profilePatch : undefined,
    dispositions,
    appendLogs,
    updatedAt: nowIso,
    updatedVia,
    logsRetentionLimit: DEFAULT_PROJECT_LOGS_RETENTION,
  });

  if (!result.ok) {
    if (result.code === "PROJECT_NOT_FOUND") {
      throw new McpToolError("PROJECT_NOT_FOUND", { project_id: projectId });
    }
    if (result.code === "PROJECT_FROZEN") {
      throw new McpToolError("PROJECT_FROZEN", { project_id: projectId });
    }
    if (result.code === "PROJECT_ARCHIVED") {
      throw new McpToolError("INVALID_ARGUMENTS", {
        fields: [
          {
            path: "archived",
            problem:
              "project is archived; set archived to false with base_version to restore before editing",
          },
        ],
      });
    }
    throw new McpToolError(
      "PROJECT_VERSION_CONFLICT",
      {
        project_id: projectId,
        expected_version: expectedBaseVersion ?? 0,
        current_version: result.currentVersion,
        updated_at: result.updatedAt,
        updated_via: result.updatedVia,
      },
      [nextStep("INSPECT_PROJECTS", { project_id: projectId })],
    );
  }

  return okOutcome({
    storage: ports.projects.storage,
    created: false,
    project_id: result.project.id,
    project_status: result.project.status === "archived" ? "archived" : "active",
    base_version: result.project.baseVersion,
    updated_at: result.project.updatedAt,
    updated_via: result.project.updatedVia,
    dispositions_saved: result.dispositionsSaved,
    logs_appended: result.logsAppended,
  });
}

/**
 * Tools served only by the Quiet Winners cloud version. A self-hosted server does not list them,
 * and the dispatcher refuses them if they are called directly.
 */
export const CLOUD_ONLY_TOOL_NAMES: ReadonlySet<McpToolName> = new Set<McpToolName>([
  "search_leaderboard",
  "get_teardown_report",
  "buy_teardown_report",
  "get_account_credits",
  "lookup_site_traffic",
]);

/** Tools a self-hosted server lists: every contract tool except the cloud-only ones. */
export const SELF_HOSTED_TOOL_NAMES: readonly McpToolName[] = MCP_TOOL_NAMES.filter(
  (name) => !CLOUD_ONLY_TOOL_NAMES.has(name),
);

function cloudOnlyToolError(name: McpToolName): McpToolError {
  return new McpToolError(
    "SERVICE_UNAVAILABLE",
    undefined,
    undefined,
    `${name} is part of the Quiet Winners cloud version and is not available on a self-hosted server.`,
  );
}

/** What a server knows about a call that its arguments do not say. */
export interface ToolCallOrigin {
  /** Who edits a saved project, when it is not an agent: the server's own web pages say `user_ui`. */
  editor?: string;
}

/** Creates a unified MCP tool dispatcher backed by the pluggable ports. */
export function createToolDispatcher(ports: CorePorts) {
  const reg = ports.registry ?? defaultRegistry();

  return async (
    name: McpToolName,
    args: Record<string, unknown>,
    { editor }: ToolCallOrigin = {},
  ): Promise<McpToolOutcome> => {
    try {
      return toolCaseOutcome(name, await run(name, storedCaseArgs(name, args), editor));
    } catch (error) {
      if (!(error instanceof McpToolError)) throw error;
      const { data, next, message } = toolCaseOutcome(name, {
        code: error.code,
        data: error.data,
        next: error.next ?? guideAfterError(name, error.code, args),
        message: error.detailMessage,
      });
      throw new McpToolError(error.code, data, next, message);
    }
  };

  async function run(
    name: McpToolName,
    args: Record<string, unknown>,
    editor: string | undefined,
  ): Promise<McpToolOutcome> {
    if (CLOUD_ONLY_TOOL_NAMES.has(name)) {
      throw cloudOnlyToolError(name);
    }
    // A quote tells a teardown that is being worked on from one that was left by its last call
    if (typeof args.plan_id === "string") {
      await ports.siteResearch.touchPlan(args.plan_id, ports.clock.now().toISOString());
    }

    switch (name) {
      case "plan_teardown":
        return handlePlanTeardown(ports, reg, args);
      case "confirm_teardown_plan":
        return handleConfirmTeardownPlan(ports, reg, args);
      case "get_site_research":
        return handleGetSiteResearch(ports, reg, args);
      case "record_findings":
        return handleRecordFindings(ports, reg, args);
      case "prepare_evidence_upload":
        return handlePrepareEvidenceUpload(ports, args);
      case "query_data_source":
        return handleQueryDataSource(ports, reg, args);
      case "run_site_judgment":
        return handleRunSiteJudgment(ports, reg, args);
      case "save_teardown_report":
        return handleSaveTeardownReport(ports, reg, args);
      case "get_task_result":
        return handleGetTaskResult(ports, args);
      case "get_tool_guide":
        return getToolGuide(args);
      case "search_playbooks":
        return handleSearchPlaybooks(ports, args);
      case "get_playbook":
        return handleGetPlaybook(ports, args);
      case "get_my_playbooks":
        return handleGetMyPlaybooks(ports, args);
      case "save_my_playbook":
        return handleSaveMyPlaybook(ports, args);
      case "update_my_playbook":
        return handleUpdateMyPlaybook(ports, args);
      case "verify_my_playbook":
        return handleVerifyMyPlaybook(ports, args);
      case "get_my_projects":
        return handleGetMyProjects(ports, reg, args);
      case "save_my_project":
        return handleSaveMyProject(ports, reg, args, editor);
      case "query_site_data":
        throw new McpToolError(
          "SERVICE_UNAVAILABLE",
          undefined,
          undefined,
          "query_site_data needs a data provider runtime; none is configured here.",
        );
      default:
        throw new McpToolError("INTERNAL_ERROR", undefined, undefined, `Unhandled tool: ${name}`);
    }
  }
}

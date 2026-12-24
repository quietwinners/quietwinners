// Mechanical acceptance checks for findings submitted through record_findings.
import type { UnreadSource } from "./answers.js";
import { isPostRef } from "./posts.js";
import type { QuestionInfo } from "./registry.js";
import { LEVEL_RANK } from "./registry.js";
import type { McpFieldProblem } from "./schema.js";
import { answerFormatProblems, SEND_ALONE } from "./takeWhatFits.js";

export type FindingStatus = "supported" | "uncertain" | "refuted" | "not_found" | "not_applicable";
export type ClaimType = "verified" | "self_reported" | "estimated";

export interface SubItemInput {
  id: string;
  status?: "found" | "inferred" | "not_found";
  answer: string;
  evidence?: string[];
}

export interface FindingInput {
  finding_id: string;
  base_version?: number;
  question: string;
  param?: string;
  level: "quick" | "deep";
  status: FindingStatus;
  claim_type?: ClaimType;
  value?: unknown;
  statement: string;
  evidence?: string[];
  sub_items?: SubItemInput[];
  derivation?: string;
  search_scope?: {
    source_types: string[];
    /** Source types that were tried and could not be read. */
    failed_source_types?: string[];
    queries?: string[];
    /** Every sensible source was checked and the basis is still thin. */
    exhausted?: boolean;
  };
  reason?: string;
  event_date?: string;
}

export type FindingReasonCode = "INVALID_ARGUMENTS" | "QUESTION_NOT_IN_PLAN" | "ALREADY_ANSWERED";

export type EvidenceLookup =
  | { found: true; kind: "quote" | "observation" }
  | { found: true; rejected: "INVALID_ARGUMENTS"; detail?: string }
  /** `detail` says how to cite the evidence instead, where the call has it under no usable ref. */
  | { found: false; detail?: string };

export interface RuleContext {
  index: number;
  evidence(ref: string): EvidenceLookup;
  /** Under which ids the evidence is saved that came without a ref. */
  unnamedEvidence?: string | null;
  candidateIds: ReadonlySet<string> | null;
  /** Source types whose data never came back in this plan. */
  unreadSources?: ReadonlyMap<string, UnreadSource>;
  /** Whether posts about the site were looked for in this site's research; true when they cannot be. */
  postsSearched: boolean;
  /** Whether the sub-items of this finding were lost on the way, some of them or all. */
  lostSubItems?: boolean;
}

export type FindingVerdict =
  /** `reminders` say what would make the answer better. It is saved either way. */
  | { accepted: true; reminders?: Array<McpFieldProblem & { code: string }> }
  | {
      accepted: false;
      reasonCode: FindingReasonCode;
      problems: McpFieldProblem[];
      /** Section of the method file to read again; null when the research itself was done right. */
      methodRef: string | null;
      /** Whether something is wrong with the finding itself. One that only fell with its evidence has nothing to fix. */
      counted: boolean;
    };

/** Problems listed for one finding; the rest are counted. */
export const FINDING_PROBLEMS_LISTED = 20;
const RESERVED_PREFIXES = ["board-", "d-", "official-"] as const;

const ESTIMATED_JUDGMENT_UNITS: ReadonlySet<string> = new Set([
  "build_time",
  "direction_verdict",
  "scores",
]);

/** Questions about what users say, which a deep answer cannot settle without reading their posts. */
const USER_VOICE_QUESTIONS: ReadonlySet<string> = new Set(["usage.voices", "rivals.why_switch"]);

const DIRECTION_PARAM_QUESTIONS: ReadonlySet<string> = new Set([
  "directions.check",
  "direction_verdict.verdict",
]);

export function methodRef(q: QuestionInfo): string | null {
  return q.method ? `${q.method}#${q.id}` : null;
}

export function checkFinding(q: QuestionInfo, f: FindingInput, ctx: RuleContext): FindingVerdict {
  const at = `findings[${ctx.index}]`;
  const problems: McpFieldProblem[] = [];
  const add = (path: string, problem: string, code?: string) =>
    problems.push({ path: `${at}${path}`, problem, ...(code ? { code } : {}) });
  const rejectedEvidence = new Set<string>();
  // Set where the research is what falls short, not the way it was written down
  let method = false;

  if (RESERVED_PREFIXES.some((prefix) => f.finding_id.startsWith(prefix))) {
    add(
      ".finding_id",
      "must not start with board-, d-, or official-; those prefixes are reserved for server-written findings",
    );
  }

  if (!q.levels.includes(LEVEL_RANK[f.level])) {
    add(
      ".level",
      `this research item is answered at ${q.levels.map((l) => (l === 2 ? "deep" : "quick")).join(" or ")} only`,
    );
  }

  if (q.param && !f.param) add(".param", `required: record one finding per ${q.param}`);
  if (!q.param && f.param !== undefined) add(".param", "this research item takes no parameter");

  const hasValue = f.value !== undefined;
  const hasEvidence = (f.evidence?.length ?? 0) > 0;
  if (f.status === "not_found" || f.status === "not_applicable") {
    if (hasValue) add(".value", `omit value when status is ${f.status}`);
    if (f.claim_type !== undefined) {
      add(".claim_type", `omit claim_type when status is ${f.status}`);
    }
  } else if (f.claim_type === undefined) {
    add(".claim_type", "required: verified, self_reported or estimated");
  }
  if (f.status === "supported" && !hasValue) add(".value", "required when status is supported");
  if ((f.status === "supported" || f.status === "refuted") && !hasEvidence) {
    add(".evidence", `required when status is ${f.status}: cite at least one evidence_id or ref`);
  }
  if (f.status === "not_applicable" && !f.reason) {
    add(".reason", "required when status is not_applicable");
  }

  if (hasValue) {
    for (const problem of answerFormatProblems(q.id, f.value, `${at}.value`)) {
      problems.push(problem);
    }
  }

  const subItems = f.level === "deep" && q.subItems.length ? (f.sub_items ?? []) : [];
  if (f.level === "deep" && q.subItems.length) {
    const known = new Set(q.subItems);
    const seen = new Set<string>();
    subItems.forEach((item, k) => {
      if (!known.has(item.id)) {
        add(`.sub_items[${k}].id`, `not a sub-item of ${q.id}; use ${q.subItems.join(", ")}`);
      } else if (seen.has(item.id)) {
        add(`.sub_items[${k}].id`, "listed twice");
      }
      seen.add(item.id);
      const status = item.status ?? "found";
      if (status !== "not_found" && !(item.evidence?.length ?? 0)) {
        add(`.sub_items[${k}].evidence`, `required when the sub-item is ${status}`);
      }
    });
    const missing = q.subItems.filter((id) => !seen.has(id));
    if (missing.length) {
      // Lost on the way, there is nothing to look up again
      method ||= !ctx.lostSubItems;
      add(
        ".sub_items",
        `a deep answer needs every sub-item; missing ${missing.join(", ")}${ctx.lostSubItems ? `. The list arrived without its content: send this finding again ${SEND_ALONE}` : ""}`,
      );
    }
  }

  const inferred = subItems.some((item) => item.status === "inferred");
  const subNotFound = subItems.some((item) => item.status === "not_found");
  if (!f.derivation && (f.status === "uncertain" || f.claim_type === "estimated" || inferred)) {
    add(
      ".derivation",
      f.status === "uncertain"
        ? "required when status is uncertain"
        : f.claim_type === "estimated"
          ? "required when claim_type is estimated"
          : "required when a sub-item is inferred",
    );
  }
  const scopeRequired = f.status === "not_found" || subNotFound;
  if (scopeRequired && !f.search_scope) {
    const sources = q.sources.length ? `; this research item requires checking ${q.sources.join(", ")}` : "";
    method ||= q.sources.length > 0;
    add(
      ".search_scope",
      `required when ${f.status === "not_found" ? "status" : "a sub-item"} is not_found${sources}`,
    );
  }
  if (scopeRequired && f.search_scope) {
    const checked = new Set(f.search_scope.source_types);
    const failed = new Set(f.search_scope.failed_source_types ?? []);
    const skipped = q.sources.filter((source) => !checked.has(source) && !failed.has(source));
    if (skipped.length) {
      method = true;
      add(
        ".search_scope.source_types",
        `list every source type this research item requires checking; missing ${skipped.join(", ")} (a type that could not be read goes in failed_source_types)`,
      );
    }
    // Not finding something takes a source that answered; an error, a block or a login wall is not one.
    const unread = q.sources.filter((source) => {
      const missed = ctx.unreadSources?.get(source);
      if (missed && !failed.has(source)) {
        add(
          ".search_scope.failed_source_types",
          missed.serverOnly
            ? `${missed.data} never came back in this plan, so ${source} was not read: list it here, not in source_types`
            : `${missed.data} never came back in this plan: list ${source} here, and keep it in source_types only for what you read elsewhere`,
        );
      }
      return missed?.serverOnly || !checked.has(source);
    });
    if (f.status === "not_found" && unread.length && !skipped.length) {
      add(
        ".status",
        `${unread.join(", ")} could not be read, so this is not known to be absent: record uncertain, with derivation saying what is still unclear, and keep search_scope`,
      );
    }
  }

  // Refs the evidence that came without any may have been meant for
  const nameless = new Set<string>();
  const checkRefs = (refs: readonly string[] | undefined, path: string) => {
    (refs ?? []).forEach((ref, j) => {
      const found = ctx.evidence(ref);
      if (!found.found) {
        if (found.detail) add(`${path}[${j}]`, found.detail);
        else if (/^e[1-9]\d*$/.test(ref)) add(`${path}[${j}]`, "no such evidence_id in your site research for this site");
        else if (isPostRef(ref)) {
          add(`${path}[${j}]`, "no post has this ref in your queries for this site; cite a ref that query_data_source gave");
        } else if (ctx.unnamedEvidence) nameless.add(ref);
        else add(`${path}[${j}]`, "no evidence with this ref in this call; cite evidence saved by an earlier call by its id, such as e12");
      } else if ("rejected" in found) {
        // The evidence is what needs fixing, so it is named once however often the finding cites it
        if (rejectedEvidence.has(ref)) return;
        rejectedEvidence.add(ref);
        add(
          `${path}[${j}]`,
          `${ref} was rejected (${found.rejected})${found.detail ? `: ${found.detail.replace(/\.$/, "")}` : ""}. Fix that evidence and send it again with this finding; the citations here can stay as they are`,
        );
      }
    });
  };
  checkRefs(f.evidence, ".evidence");
  (f.sub_items ?? []).forEach((item, k) => checkRefs(item.evidence, `.sub_items[${k}].evidence`));
  if (nameless.size) {
    add(".evidence", `no evidence in this call has the ref ${[...nameless].join(", ")}. ${ctx.unnamedEvidence}`);
  }

  if (DIRECTION_PARAM_QUESTIONS.has(q.id) && f.param !== undefined) {
    if (!ctx.candidateIds) {
      add(".param", "record directions.candidates before the research items answered once per direction");
    } else if (!ctx.candidateIds.has(f.param)) {
      add(".param", "must equal the id of a candidate in directions.candidates");
    }
  }

  if (
    ESTIMATED_JUDGMENT_UNITS.has(q.unit) &&
    f.claim_type !== undefined &&
    f.claim_type !== "estimated"
  ) {
    add(".claim_type", "host judgments are estimates: use estimated");
  }
  if (q.unit === "scores") {
    if (f.status !== "supported" && f.status !== "uncertain") {
      add(".status", "a score is supported (1-5) or uncertain (undetermined)");
    } else if (f.value === "undetermined" ? f.status !== "uncertain" : f.status !== "supported") {
      add(".status", "use uncertain with the value undetermined, supported otherwise");
    }
  }
  if (q.id === "hands_on.core_flow" && f.status === "supported") {
    const observed = (f.evidence ?? []).some((ref) => {
      const found = ctx.evidence(ref);
      return found.found && "kind" in found && found.kind === "observation";
    });
    // A rejected observation is already named above; without it there is nothing to observe yet
    if (!observed && !rejectedEvidence.size) {
      method = true;
      add(".evidence", "cite at least one hands-on observation (kind observation)");
    }
  }

  if (!problems.length) {
    const unread =
      USER_VOICE_QUESTIONS.has(q.id) && f.level === "deep" && f.status !== "not_applicable" && !ctx.postsSearched;
    if (!unread) return { accepted: true };
    return {
      accepted: true,
      reminders: [
        {
          code: "POSTS_NOT_SEARCHED",
          path: at,
          problem:
            "saved, but nobody has searched for what users post yet. Search `social.mentions` with `query_data_source` (reddit, x and youtube, several wordings); if the posts change the answer, send it again with its `version` as `base_version`",
        },
      ],
    };
  }
  return {
    accepted: false,
    reasonCode: "INVALID_ARGUMENTS",
    problems,
    methodRef: method ? methodRef(q) : null,
    counted: problems.length > rejectedEvidence.size,
  };
}

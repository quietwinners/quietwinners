// What record_findings checks beyond a single finding: whether the question already has an answer,
// whether a source a finding calls checked was really read, and how the result is summed up.
import { createHash } from "node:crypto";

import type { ResearchFinding } from "./cards.js";
import { findingIsFresh } from "./coverage.js";
import { POSTS_QUESTION, SITE_MENTIONS_QUESTION } from "./posts.js";
import { type Level, LEVEL_RANK, type LevelName, type QuestionInfo, type Registry } from "./registry.js";
import type { FindingInput } from "./rules.js";
import type { McpFieldProblem } from "./schema.js";

/** The answer a question holds now: one per question, or one per parameter for questions that take one. */
export function currentAnswer<F extends Pick<ResearchFinding, "layer" | "question" | "param">>(
  findings: readonly F[],
  question: string,
  param: string | null,
): F | null {
  return (
    findings.find((f) => f.layer === "private" && f.question === question && f.param === param) ?? null
  );
}

/**
 * Why a new answer cannot take the place of the current one, or null when it can. An answer from this
 * plan, or a fresh one from an earlier plan that goes at least as deep, is only replaced by a call
 * that names its version; a stale or shallower one gives way.
 */
export function answerConflict(
  reg: Registry,
  current: Pick<
    ResearchFinding,
    "question" | "param" | "level" | "status" | "asOf" | "planId" | "version"
  > | null,
  submitted: { index: number; level: LevelName; baseVersion: number | undefined; planId: string; now: Date },
): McpFieldProblem | null {
  const path = `findings[${submitted.index}].base_version`;
  if (!current) {
    return submitted.baseVersion === undefined
      ? null
      : { path, problem: "this question has no answer yet; omit base_version" };
  }
  if (submitted.baseVersion === current.version) return null;
  if (submitted.baseVersion !== undefined) {
    return {
      path,
      problem: `the answer is now at version ${current.version}; read it, then send base_version ${current.version} to replace it`,
    };
  }
  const stands =
    current.planId === submitted.planId ||
    (findingIsFresh(reg, current, submitted.now) && LEVEL_RANK[current.level] >= LEVEL_RANK[submitted.level]);
  return stands
    ? {
        path,
        problem: `this question is already answered (see current); send base_version ${current.version} to replace that answer, or drop yours`,
      }
    : null;
}

/**
 * The id a new answer is stored under. An answer that replaces another keeps its id; otherwise the id
 * sent is used, unless another question already has it: agents number their findings without knowing
 * of each other, so such an answer is named after its question instead.
 */
export function findingIdFor(
  findings: readonly Pick<ResearchFinding, "findingId" | "layer" | "question" | "param">[],
  submitted: { findingId: string; question: string; param: string | null; replaces: string | null },
): string {
  if (submitted.replaces) return submitted.replaces;
  const taken = new Set(
    findings
      .filter((f) => f.layer === "private" && (f.question !== submitted.question || f.param !== submitted.param))
      .map((f) => f.findingId),
  );
  if (!taken.has(submitted.findingId)) return submitted.findingId;
  const base = submitted.question.replace(/[._]/g, "-");
  let id = base;
  for (let n = 2; taken.has(id); n += 1) id = `${base}-${n}`;
  return id;
}

/**
 * Findings as a plan counts them. A question the user asked to look up afresh has no answer until this
 * plan has one of its own.
 */
export function countedFindings<F extends Pick<ResearchFinding, "question" | "planId">>(
  findings: readonly F[],
  plan: { id: string; lookUpAgain: readonly string[] | undefined },
): readonly F[] {
  if (!plan.lookUpAgain?.length) return findings;
  const again = new Set(plan.lookUpAgain);
  return findings.filter((f) => !again.has(f.question) || f.planId === plan.id);
}

// ---- Sources that were never read ----

/** How a data question fared in a plan: answered at least once, or tried and failed every time. */
export type DataOutcome = "answered" | "failed";

/** A source type whose data never came back, and whether the agent could still have read it itself. */
export interface UnreadSource {
  /** The data question that failed. */
  data: string;
  /** True when only this server can read it, so nothing the agent did makes up for the failure. */
  serverOnly: boolean;
}

// Posts on Reddit, X and TikTok only reach the agent through a query, but it can open other communities.
// Review sites and app stores are pages it can open itself, so a failed query decides nothing there.
const COMMUNITY_DATA: readonly string[] = [POSTS_QUESTION, SITE_MENTIONS_QUESTION];
const OPEN_PAGES_DATA: ReadonlySet<string> = new Set([
  "reviews_data.ratings",
  "store.metrics",
  "store.pricing",
  "store.versions",
]);

/**
 * Source types a finding on `q` cannot simply call checked, because data it builds on never came back.
 * One answer to a data question, an empty one included, is enough for it: failing to read a source is
 * not the same as finding nothing there.
 */
export function unreadSourceTypes(
  reg: Registry,
  q: Pick<QuestionInfo, "id" | "sources">,
  level: Level,
  outcomes: ReadonlyMap<string, DataOutcome>,
): Map<string, UnreadSource> {
  const out = new Map<string, UnreadSource>();
  for (const rule of reg.rules) {
    if (rule.question !== q.id || rule.at > level) continue;
    for (const [target] of rule.targets) {
      if (outcomes.get(target) !== "failed" || reg.questions.get(target)?.kind !== "data") continue;
      if (OPEN_PAGES_DATA.has(target)) continue;
      const posts = COMMUNITY_DATA.includes(target);
      // Posts that came by one of the two were read
      if (posts && COMMUNITY_DATA.some((id) => outcomes.get(id) === "answered")) continue;
      const type = posts ? "community" : "our_data";
      // Of the two, the one the agent asked for itself says more to it
      const data = posts && outcomes.has(POSTS_QUESTION) ? POSTS_QUESTION : target;
      if (q.sources.includes(type) && !out.has(type)) {
        out.set(type, { data, serverOnly: type === "our_data" });
      }
    }
  }
  return out;
}

// ---- Summing up a call ----

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function counted(evidence: number, findings: number): string {
  return [
    ...(evidence ? [plural(evidence, "evidence item")] : []),
    ...(findings ? [plural(findings, "finding")] : []),
  ].join(" and ");
}

/**
 * One sentence on what a call saved, first in the result: how much went in, how much came back, and
 * that only what came back needs sending again.
 */
export function recordSummary(input: {
  evidence: { saved: number; rejected: number };
  findings: { saved: number; rejected: number };
  leads?: number;
  settled?: number;
  wrapUp?: boolean;
}): string {
  const saved = counted(input.evidence.saved, input.findings.saved);
  const rejected = counted(input.evidence.rejected, input.findings.rejected);
  const parts: string[] = [];
  if (saved || rejected) parts.push(saved ? `Saved ${saved}.` : "Nothing was saved.");
  if (rejected) {
    parts.push(
      `${rejected} came back: fix and resend only ${input.evidence.rejected + input.findings.rejected === 1 ? "that one" : "those"}${saved ? "; what is saved must not be sent again" : ""}.`,
    );
  }
  if (input.wrapUp) {
    parts.push(input.leads ? `Wrap-up stored with ${plural(input.leads, "lead")}.` : "Wrap-up stored.");
  }
  if (input.settled) parts.push(`${plural(input.settled, "lead")} settled.`);
  return parts.join(" ");
}

/** JSON with sorted keys, so the same content always reads the same. */
function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      .filter((key) => record[key] !== undefined)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableJson(record[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

/**
 * A fingerprint of what a finding says, to recognise one that comes back unchanged. References to
 * evidence count by the id they stand for (`resolve`), because a retry numbers its own refs anew.
 */
export function submissionSha(f: FindingInput, resolve: (ref: string) => string): string {
  const { finding_id: _id, ...rest } = f;
  return createHash("sha256")
    .update(
      stableJson({
        ...rest,
        evidence: f.evidence?.map(resolve),
        sub_items: f.sub_items?.map((item) => ({ ...item, evidence: item.evidence?.map(resolve) })),
      }),
    )
    .digest("hex");
}

/** The first problem to look at when a rejected finding comes back word for word. */
export function unchangedProblem(
  index: number,
  before: readonly McpFieldProblem[],
): McpFieldProblem {
  const first = before[0]?.path;
  return {
    path: `findings[${index}]`,
    problem: `identical to the version rejected before; first do what is said below${first ? ` about \`${first}\`` : ""}`,
  };
}

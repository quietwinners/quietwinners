// What record_findings checks beyond a single finding: whether the question already has an answer,
// whether a source a finding calls checked was really read, and how the result is summed up.
import { createHash } from "node:crypto";

import type { ResearchFinding } from "./cards.js";
import { findingIsFresh } from "./coverage.js";
import { POSTS_QUESTION, SITE_MENTIONS_QUESTION } from "./posts.js";
import { type Level, LEVEL_RANK, type LevelName, type QuestionInfo, type Registry } from "./registry.js";
import type { FindingInput } from "./rules.js";
import type { McpFieldProblem } from "./schema.js";
import { asJsonText } from "./takeWhatFits.js";

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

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
 * that names its version; a stale or shallower one gives way, and so does one that was waiting for its
 * sub-items.
 */
export function answerConflict(
  reg: Registry,
  current:
    | (Pick<ResearchFinding, "question" | "param" | "level" | "status" | "asOf" | "planId" | "version"> & {
        extra?: Readonly<Record<string, unknown>> | null;
      })
    | null,
  submitted: { index: number; level: LevelName; baseVersion: number | undefined; planId: string; now: Date },
): McpFieldProblem | null {
  const path = `findings[${submitted.index}].base_version`;
  if (!current) {
    return submitted.baseVersion === undefined
      ? null
      : { path, problem: "this research item has no answer yet; omit base_version" };
  }
  if (submitted.baseVersion === current.version) return null;
  if (submitted.baseVersion !== undefined) {
    return {
      path,
      problem: `the answer is now at version ${current.version}; read it, then send base_version ${current.version} to replace it`,
    };
  }
  if (current.extra?.partial === true && submitted.level === "deep") return null;
  const stands =
    current.planId === submitted.planId ||
    (findingIsFresh(reg, current, submitted.now) && LEVEL_RANK[current.level] >= LEVEL_RANK[submitted.level]);
  return stands
    ? {
        path,
        problem: `this research item is already answered (see current); send base_version ${current.version} to replace that answer, or drop yours`,
      }
    : null;
}

/**
 * A deep answer that lost sub-items on the way, as the quick answer it still is. Null where the question
 * takes none, or where that would put a deep answer back.
 */
export function briefAnswer(
  q: Pick<QuestionInfo, "levels">,
  f: FindingInput,
  current: Pick<ResearchFinding, "level"> | null,
): FindingInput | null {
  return f.level === "deep" && q.levels.includes(LEVEL_RANK.quick) && current?.level !== "deep" ? { ...f, level: "quick" } : null;
}

/** Tells that an answer was saved without its sub-items, and what makes it whole. */
export const briefAnswerReminder = (index: number) => ({
  code: "SAVED_AS_QUICK",
  path: `findings[${index}].level`,
  problem: `saved as a quick answer, because its sub-items did not all arrive. To make it a deep one, send the finding again with every one of them: ${asJsonText("sub_items")}`,
});

/** After how many rejections of one question a reply says how to go on. It never stops an answer. */
export const MANY_REJECTIONS = 3;

/**
 * Said once a question has come back several times in a row. Nothing but the named mistakes stands in its
 * way, and an answer that was watered down to get it through is worse than none.
 */
export function rejectionsReminder(index: number, times: number, savedAs: number | null) {
  return {
    code: "REPEATEDLY_REJECTED",
    path: `findings[${index}]`,
    problem:
      savedAs === null
        ? `this research item has been rejected ${times} times in a row. Fix what \`problems\` names and keep the conclusion the evidence supports, unless \`problems\` asks for another \`status\`. If you cannot fix it, move on and say what is missing in \`wrap_up.unfinished\``
        : `accepted after ${times} rejections in a row. If its status or wording no longer matches the evidence, send the answer that does, with \`base_version\` ${savedAs}`,
  };
}

/** The form of a permanent evidence id. */
const EVIDENCE_ID = /^e[1-9]\d*$/;

/** How the findings of a call can cite its evidence that has no usable ref of its own. */
export interface RefHelp {
  /** Refs that can only mean one piece of evidence all the same, with the name the server gave it. */
  taken: Map<string, string>;
  /** What to cite instead of a ref that could mean more than one. */
  sent: Map<string, string>;
  /** The same for evidence that came without a ref. */
  unnamed: string | null;
}

/**
 * What a ref that breaks the pattern, or that was used twice, stands for. With one piece of evidence it
 * can mean, it is taken as that one; with more, whoever sent it has to choose. One in the form of a
 * permanent id is or will be the id of other evidence, so it only passes where it is the right id: taken
 * once, it would be cited again in the next call and lead to that other evidence without a word.
 */
export function unusableRefHelp(
  unusable: readonly { ref: string; sent: string | null }[],
  savedAs: (ref: string) => string | undefined,
): RefHelp {
  const taken = new Map<string, string>();
  const sent = new Map<string, string>();
  const idsOf = (items: readonly { ref: string }[]) => [...new Set(items.flatMap(({ ref }) => savedAs(ref) ?? []))];
  for (const name of new Set(unusable.flatMap((item) => item.sent ?? []))) {
    const same = unusable.filter((item) => item.sent === name);
    const ids = idsOf(same);
    const alike = new Set(same.map(({ ref }) => savedAs(ref) ?? ref)).size === 1;
    if (alike && (!EVIDENCE_ID.test(name) || ids[0] === name)) {
      taken.set(name, same[0]!.ref);
    } else if (!ids.length) {
      sent.set(name, `the evidence sent with the ref ${name} came back; send it again with a ref of its own, such as q1`);
    } else if (ids.length === 1 && alike) {
      sent.set(name, `${name} reads as a permanent id, and the evidence sent with it is saved as ${ids[0]}: cite that id`);
    } else {
      sent.set(name, `${same.length} pieces of evidence were sent with the ref ${name}, saved as ${ids.join(", ")}: cite the one you mean by its id`);
    }
  }
  const nameless = unusable.filter((item) => item.sent === null);
  const ids = idsOf(nameless);
  const listed = ids.length > 3 ? "" : ` (${ids.join(", ")})`;
  return {
    taken,
    sent,
    unnamed: ids.length
      ? `${plural(nameless.length, "piece")} of evidence came without a ref: \`evidence\` has the ids they are saved under, in the order sent${listed}; cite those`
      : null,
  };
}

/** Says that refs reading like permanent ids were taken all the same. */
export function takenRefReminders(taken: ReadonlyMap<string, string>): Array<McpFieldProblem & { code: string }> {
  const name = [...taken.keys()].find((ref) => ref.startsWith("e"));
  if (!name) return [];
  return [
    {
      code: "REF_LIKE_AN_ID",
      path: "evidence",
      problem: `refs that start with e, such as \`${name}\`, look like permanent ids. Here they were matched to the evidence sent with them; from now on, cite the ids in \`evidence\`, and start new refs with another letter, such as q1`,
    },
  ];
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
  /** Parts of the call that could not be used, the items that came back aside. */
  leftOut?: number;
  /** What has to be sent again in another form, because lists inside it came in without what was in them. */
  lost?: { findings: boolean; wrapUp: boolean };
  evidence: { saved: number; rejected: number };
  findings: { saved: number; rejected: number };
  leads?: number;
  settled?: number;
  wrapUp?: boolean;
}): string {
  const saved = counted(input.evidence.saved, input.findings.saved);
  const rejected = counted(input.evidence.rejected, input.findings.rejected);
  const parts: string[] = [];
  if (input.leftOut) {
    const them = input.leftOut === 1 ? "it" : "them";
    parts.push(`${plural(input.leftOut, "part")} of this call could not be used: \`warnings\` says which. Send ${them} again.`);
  }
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
  if (input.lost?.findings || input.lost?.wrapUp) {
    const what = [...(input.lost.findings ? ["some findings"] : []), ...(input.lost.wrapUp ? ["`wrap_up`"] : [])].join(" and ");
    parts.push(
      `On the way, lists in ${what} lost what was in them. Send that again with each of these lists as JSON text, all of it in one string, and write them so in every later call.${input.lost.findings ? " Cite saved evidence by its id." : ""}`,
    );
  }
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
    problem: `identical to the version rejected before; first do what is said below${first ? ` about \`${first}\`` : ""}. If you cannot, move on and say what is missing in \`wrap_up.unfinished\``,
  };
}

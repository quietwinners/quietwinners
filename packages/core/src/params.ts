// Query parameter validation and canonicalization for query_data_source.
import type { FieldProblem } from "./planner.js";
import { COMPANY_POSTS_QUESTION, POSTS_QUESTION, SITE_MENTIONS_QUESTION, youtubeVideoId } from "./posts.js";
import type { QuestionInfo, Registry } from "./registry.js";

export type QueryKind = "on_demand" | "override";

/** What the lookups of a question are, when it takes any: an automatic source takes them only to be set right. */
export function queryKind(reg: Registry, question: string): QueryKind | null {
  const q = reg.questions.get(question);
  if (!q || q.kind !== "data") return null;
  if (q.fetchMode === "on_demand") return "on_demand";
  if (q.fetchMode === "auto_on_confirm" && q.overrideParams.length) return "override";
  return null;
}

/** Whether the server gets the answer to a question by itself when a plan is confirmed. */
export function isAutomatic(reg: Registry, question: string): boolean {
  const q = reg.questions.get(question);
  return q?.kind === "data" && (q.fetchMode === "auto_on_confirm" || q.fetchMode === "derived");
}

/**
 * Whether a plan can have the server fetch an automatic source once more after it failed: the same
 * lookup it made by itself, which takes no parameters.
 */
export function canRetry(reg: Registry, question: string): boolean {
  return isAutomatic(reg, question) && !reg.questions.get(question)!.gate;
}

/** How an agent has a failed automatic source fetched once more. */
export const retryHint = (question: string): string =>
  `To have it fetched again, call \`query_data_source\` with \`question\` \`${question}\` and \`retry\` true.`;

/**
 * What is wrong with the parameters one on-demand item gives: it takes all of `requires_params`, or
 * all of `alternate_params` and nothing else.
 */
export function onDemandParamProblems(
  q: Pick<QuestionInfo, "id" | "requiresParams" | "alternateParams">,
  fields: readonly string[],
): Array<{ field: string; problem: string }> {
  const alternate =
    q.alternateParams.length > 0 && fields.some((field) => q.alternateParams.includes(field));
  const needed = alternate ? q.alternateParams : q.requiresParams;
  const either = q.alternateParams.length
    ? `: give ${q.requiresParams.join(", ")}, or ${q.alternateParams.join(", ")} alone`
    : "";
  return [
    ...fields
      .filter((field) => !needed.includes(field))
      .map((field) => ({
        field,
        problem:
          alternate && q.requiresParams.includes(field)
            ? `cannot be combined with ${q.alternateParams.join(", ")}${either}`
            : `not used by ${q.id}`,
      })),
    ...needed
      .filter((field) => !fields.includes(field))
      .map((field) => ({ field, problem: `required by ${q.id}${either}` })),
  ];
}

export function checkQueryItems(
  reg: Registry,
  question: string,
  items: ReadonlyArray<Record<string, unknown>>,
): FieldProblem[] {
  const kind = queryKind(reg, question);
  const q = reg.questions.get(question);
  if (question === SITE_MENTIONS_QUESTION) {
    return [{ path: "items", problem: `the server made these searches already: leave items out to read them, or search with ${POSTS_QUESTION}` }];
  }
  if (question === COMPANY_POSTS_QUESTION) {
    return [{ path: "items", problem: `the server read the site's accounts already: leave items out to read their posts, or read another account by its url with ${POSTS_QUESTION}` }];
  }
  if (!kind || !q) {
    const problem = canRetry(reg, question)
      ? `the server fetches \`${question}\` by itself and takes no lookups for it: if it failed, send \`retry\` true instead`
      : `"${question}" cannot be queried`;
    return [{ path: canRetry(reg, question) ? "items" : "question", problem }];
  }
  const problems: FieldProblem[] = [];
  for (const [i, item] of items.entries()) {
    const fields = Object.keys(item).filter((k) => item[k] !== undefined);
    if (kind === "on_demand") {
      for (const { field, problem } of onDemandParamProblems(q, fields)) {
        problems.push({ path: `items[${i}].${field}`, problem });
      }
      continue;
    }
    for (const field of fields) {
      if (!q.overrideParams.includes(field)) {
        problems.push({ path: `items[${i}].${field}`, problem: `not used by ${question}` });
      }
    }
    if (!fields.some((f) => q.overrideParams.includes(f))) {
      problems.push({
        path: `items[${i}]`,
        problem: `give one of ${q.overrideParams.map((f) => `\`${f}\``).join(", ")} for ${question}`,
      });
    }
  }
  return problems;
}

const PARAM_FIELDS = [
  "rival_site",
  "keyword",
  "country",
  "language",
  "name",
  "url",
  "query",
  "platform",
  "since",
] as const;

/** Compared without case. */
const NAME_FIELDS: ReadonlySet<string> = new Set(["keyword", "name"]);

const oneLine = (raw: string): string => raw.normalize("NFC").trim().replace(/\s+/gu, " ");

/** Only these names: reading one a question does not have is a type error, not a silent `undefined`. */
export type CanonicalParams = { [field in (typeof PARAM_FIELDS)[number]]?: string };

export function canonicalParams(
  item: Readonly<Record<string, unknown>>,
  deps: { normalizeHost(input: string): string | null },
): { ok: true; params: CanonicalParams } | { ok: false; field: string; problem: string } {
  const out: CanonicalParams = {};
  for (const field of PARAM_FIELDS) {
    const raw = item[field];
    if (typeof raw !== "string") continue;
    let value = raw;
    if (field === "rival_site") {
      const host = deps.normalizeHost(raw);
      if (!host) return { ok: false, field, problem: "not a valid host name" };
      value = host;
    } else if (NAME_FIELDS.has(field)) {
      value = oneLine(raw).toLowerCase();
    } else if (field === "query") {
      // Case can carry meaning: X takes OR between words as an operator only in capitals
      value = oneLine(raw);
    } else if (field === "country") {
      value = raw.trim().toUpperCase();
    } else if (field === "language") {
      value = raw.trim().toLowerCase();
    } else if (field === "url") {
      const url = canonicalUrl(raw);
      if (!url) return { ok: false, field, problem: "not a valid http(s) link" };
      value = url;
    } else {
      value = raw.trim();
    }
    if (value) out[field] = value;
  }
  return { ok: true, params: out };
}

function canonicalUrl(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  url.hash = "";
  // One video has many addresses, and each would count as another query to pay for
  const video = youtubeVideoId(url.toString());
  if (video) return `https://www.youtube.com/watch?v=${video}`;
  const text = url.toString();
  return text.endsWith("/") ? text.slice(0, -1) : text;
}

export function stableParamsJson(params: Readonly<Record<string, string | undefined>>): string {
  const keys = Object.keys(params).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${JSON.stringify(params[k])}`).join(",")}}`;
}

// What can be used of arguments that are not all in shape. A call that carries hundreds of lines gets a
// few of them wrong, or loses them on the way. The rest is still good, so the smallest part that is
// broken is left out, and the reply says which one it was.
import { ANSWERS_SCHEMA } from "./contract.js";
import { type McpFieldProblem, summarizeFieldProblems, validateSchema } from "./schema.js";
import { storable } from "./text.js";

/** Said of a list or an object that came in as null or a bare number: what was in it is gone. */
export const CONTENT_LOST = "its content did not arrive";
/** The same of one that came in as something like `@{id=1}`, which nobody can read back. */
const CONTENT_GARBLED = "its content arrived as text that is not JSON";

export const isLost = ({ problem }: Pick<McpFieldProblem, "problem">): boolean =>
  problem.includes(CONTENT_LOST) || problem.includes(CONTENT_GARBLED);

/**
 * How to get a field through that lost what was in it. A client that drops the content of a list inside a
 * list drops it every time, while a text always arrives, so there is no point in trying once more.
 */
export const asJsonText = (field: string): string =>
  `write \`${field}\` as JSON text instead, all of it in one string, now and in every later call`;

/** The field to write that way for a path in a call: `rows` for `figures[0].rows[2].cells`. */
function lostField(path: string): string {
  const [first = "", second] = path.split(".");
  return (second ?? first).replace(/\[.*$/, "");
}

/** The problems of a call, each mistake once, with the way to get through what was lost. */
export function summarizeCallProblems(problems: readonly McpFieldProblem[]): McpFieldProblem[] {
  return summarizeFieldProblems(problems).map((item) =>
    isLost(item) ? { ...item, problem: `${item.problem}; ${asJsonText(lostField(item.path))}` } : item,
  );
}

/** How far past its limit a text or a list is still taken, as a multiple of that limit. */
export const LIMIT_STRETCH = 3;

export interface TakeRules {
  /** Lists whose entries stand for places, such as the cells of a row: one broken entry breaks the list. */
  wholeLists?: ReadonlySet<string>;
  /** Optional fields without which the object around them says something else: broken, they take it along. */
  essential?: ReadonlySet<string>;
  /** Take values as they are: text that reads as JSON stays text. */
  asSent?: boolean;
}

interface Parts {
  /** Parts that were left out, each with the path it had in the call. */
  leftOut: McpFieldProblem[];
  /** Texts and lists past their limits that were taken all the same. */
  overLimit: McpFieldProblem[];
  /** Fields sent with nothing in them, which is the same as not sending them. */
  empty: McpFieldProblem[];
}

export type Taken = Parts & ({ ok: true; value: unknown } | { ok: false; problems: McpFieldProblem[] });

type Schema = Record<string, unknown>;

const none = (): Parts => ({ leftOut: [], overLimit: [], empty: [] });

function add(to: Parts, from: Parts): void {
  to.leftOut.push(...from.leftOut);
  to.overLimit.push(...from.overLimit);
  to.empty.push(...from.empty);
}

/** `figures[2].rows[0]` as `figures[].rows[]`, the way rules name a field. */
const anyIndex = (path: string) => path.replace(/\[[^\]]*\]/g, "[]");

function resolved(schema: unknown, root: Schema): Schema | null {
  if (typeof schema !== "object" || schema === null) return null;
  const { $ref: ref, ...own } = schema as Schema;
  if (typeof ref !== "string") return own;
  const target = (root.$defs as Schema | undefined)?.[ref.replace("#/$defs/", "")];
  return { ...resolved(target, root), ...own };
}

const typesOf = (schema: Schema): string[] =>
  schema.type === undefined ? [] : Array.isArray(schema.type) ? (schema.type as string[]) : [String(schema.type)];

function isType(type: string, value: unknown): boolean {
  if (type === "null") return value === null;
  if (type === "array") return Array.isArray(value);
  if (type === "object") return typeof value === "object" && value !== null && !Array.isArray(value);
  if (type === "integer") return Number.isInteger(value);
  if (type === "number") return typeof value === "number" && Number.isFinite(value);
  return typeof value === type;
}

/** The value with the characters no database stores taken out of its texts, half of an emoji for one. */
function storableDeep(value: unknown): unknown {
  if (typeof value === "string") return storable(value);
  if (typeof value !== "object" || value === null) return value;
  if (Array.isArray(value)) return value.map(storableDeep);
  return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, storableDeep(inner)]));
}

/** A value written out as JSON where the schema wants the value itself. Only text that parses to that type counts. */
export function parsedText(value: unknown, types: readonly string[]): unknown {
  if (typeof value !== "string" || !types.length || types.includes("string")) return value;
  try {
    const parsed: unknown = JSON.parse(value);
    return types.some((type) => isType(type, parsed)) ? parsed : value;
  } catch {
    return value;
  }
}

/**
 * Reads `value` against its schema and keeps what fits. A broken entry of a list is left out of it; a
 * broken field is left out of its object, or takes the object along when the object needs it.
 */
export function takeWhatFits(
  schema: unknown,
  value: unknown,
  root: Record<string, unknown>,
  path = "",
  rules: TakeRules = {},
): Taken {
  const s = resolved(schema, root);
  if (!s) return { ok: true, value: storableDeep(value), ...none() };
  const types = typesOf(s);
  const given = rules.asSent ? value : parsedText(value, types);
  if (types.length && !types.some((type) => isType(type, given))) {
    // Text in place of a list says what went wrong; the numbers a model leaves there only tell the entries apart
    const problems = validateSchema(s, given, root, path, { showValue: typeof given === "string" });
    const nested = types.includes("object") || types.includes("array");
    const lost = !nested
      ? null
      : given === null || typeof given === "number"
        ? CONTENT_LOST
        : typeof given === "string" && /^\s*@?[{[]/.test(given)
          ? CONTENT_GARBLED
          : null;
    return { ok: false, problems: lost ? problems.map((p) => ({ ...p, problem: `${p.problem}: ${lost}` })) : problems, ...none() };
  }
  if (Array.isArray(given)) return takeList(s, given, root, path, rules);
  if (typeof given === "object" && given !== null && s.properties) {
    return takeObject(s, given as Record<string, unknown>, root, path, rules);
  }
  const text = typeof given === "string" ? storable(given) : given;
  const parts = none();
  const problems = validateSchema(s, text, root, path, { showValue: true }).filter((problem) => {
    const stretched = problem.code === "maxLength" && [...(text as string)].length <= (s.maxLength as number) * LIMIT_STRETCH;
    if (stretched) parts.overLimit.push(problem);
    return !stretched;
  });
  return problems.length ? { ok: false, problems, ...none() } : { ok: true, value: text, ...parts };
}

function takeList(s: Schema, items: readonly unknown[], root: Schema, path: string, rules: TakeRules): Taken {
  const parts = none();
  const broken: McpFieldProblem[] = [];
  let kept: unknown[] = [];
  items.forEach((item, i) => {
    const taken = takeWhatFits(s.items, item, root, `${path}[${i}]`, rules);
    if (!taken.ok) broken.push(...taken.problems);
    else {
      kept.push(taken.value);
      add(parts, taken);
    }
  });
  if (broken.length && (!kept.length || rules.wholeLists?.has(anyIndex(path)))) return { ok: false, problems: [...broken, ...parts.leftOut], ...none() };
  const sized = (list: readonly unknown[]) =>
    validateSchema({ minItems: s.minItems, maxItems: s.maxItems }, list, root, path);
  for (const problem of sized(kept)) {
    if (problem.code === "minItems") {
      // A list of objects that may not be empty was not empty when it was written
      const emptied = !items.length && typesOf(resolved(s.items, root) ?? {}).includes("object");
      const said = emptied ? { ...problem, problem: `${problem.problem}: ${CONTENT_LOST}` } : problem;
      return { ok: false, problems: broken.length ? broken : [said], ...none() };
    }
    const most = s.maxItems as number;
    if (kept.length <= most * LIMIT_STRETCH) parts.overLimit.push(problem);
    else {
      kept = kept.slice(0, most);
      parts.leftOut.push({ ...problem, problem: `${problem.problem}. The first ${most} were taken; send the others in another call` });
    }
  }
  parts.leftOut.push(...broken);
  return { ok: true, value: kept, ...parts };
}

function takeObject(s: Schema, object: Record<string, unknown>, root: Schema, path: string, rules: TakeRules): Taken {
  const parts = none();
  const broken: McpFieldProblem[] = [];
  const out: Record<string, unknown> = {};
  const fields = s.properties as Schema;
  const required = (s.required as string[] | undefined) ?? [];
  const names = Object.fromEntries(Object.keys(fields).map((key) => [key, true]));
  const own = (part: Schema, of: Record<string, unknown>) => validateSchema({ properties: names, ...part }, of, root, path, { showValue: true });
  for (const [key, inner] of Object.entries(object)) {
    if (inner === undefined) continue;
    if (!Object.hasOwn(fields, key)) {
      if (s.additionalProperties === false) parts.leftOut.push(...own({ additionalProperties: false }, { [key]: inner }));
      else out[key] = storableDeep(inner);
      continue;
    }
    const at = path ? `${path}.${key}` : key;
    const taken = takeWhatFits(fields[key], inner, root, at, rules);
    if (taken.ok) {
      out[key] = taken.value;
      add(parts, taken);
    } else if (required.includes(key)) broken.push(...taken.problems);
    else if (inner === null || (Array.isArray(inner) && !inner.length)) parts.empty.push(...taken.problems);
    else if (rules.essential?.has(anyIndex(at))) broken.push(...taken.problems);
    else parts.leftOut.push(...taken.problems);
  }
  for (const key of required) {
    if (object[key] === undefined) broken.push(...validateSchema({ required: [key], properties: { [key]: fields[key] } }, {}, root, path));
  }
  const { minProperties, maxProperties, anyOf, oneOf, allOf } = s;
  if (!broken.length) broken.push(...own({ minProperties, maxProperties, anyOf, oneOf, allOf }, out));
  // Sent back, it is told everything that is wrong with it at once
  return broken.length ? { ok: false, problems: [...broken, ...parts.leftOut], ...none() } : { ok: true, value: out, ...parts };
}

/** What is wrong with something put together from parts that were taken, texts a little past their limits aside. */
export function stretchedProblems(
  schema: unknown,
  value: unknown,
  root: Record<string, unknown>,
  path = "",
): McpFieldProblem[] {
  const taken = takeWhatFits(schema, value, root, path, { asSent: true });
  return summarizeCallProblems(taken.ok ? [...taken.leftOut, ...taken.empty] : taken.problems);
}

/** What is wrong with the answer to a question. */
export function answerFormatProblems(question: string, value: unknown, base: string): McpFieldProblem[] {
  const answer = ANSWERS_SCHEMA.$defs[question];
  return answer ? stretchedProblems(answer, value, ANSWERS_SCHEMA as unknown as Schema, base) : [];
}

// record_findings takes a batch. An item that breaks the schema of the call is set aside with what is
// wrong with it, and the rest of the batch is recorded: one long answer does not send back the others.
import { mcpToolDefinition, type McpToolName } from "./contract.js";
import { normalizeHost } from "./host.js";
import { type McpFieldProblem, summarizeFieldProblems, validateSchema } from "./schema.js";
import { storable } from "./text.js";

type RecordList = "evidence" | "findings";

/** The fields that name an item in the reply. Without them only the whole call can be refused. */
const NAMED_BY: Readonly<Record<RecordList, readonly string[]>> = {
  evidence: ["ref"],
  findings: ["finding_id", "question"],
};

/** An item set aside: where it stood in the call, what names it, and what is wrong with it. */
export interface MalformedEvidence {
  index: number;
  ref: string;
  problems: McpFieldProblem[];
}
export interface MalformedFinding {
  index: number;
  finding_id: string;
  question: string;
  problems: McpFieldProblem[];
}
export interface MalformedItems {
  evidence: MalformedEvidence[];
  findings: MalformedFinding[];
}

/** Checks one item of a list against the schema of the call, with paths inside the item. */
export type ItemCheck = (list: RecordList, item: unknown) => McpFieldProblem[];

export function recordItemSchema(list: RecordList): Record<string, unknown> {
  const { properties } = mcpToolDefinition("record_findings").inputSchema as {
    properties: Record<RecordList, { items: Record<string, unknown> }>;
  };
  return properties[list].items;
}

const checkItem: ItemCheck = (list, item) => {
  const schema = recordItemSchema(list);
  return validateSchema(schema, item, schema, "", { showValue: true });
};

/** The texts of an item that not every database can store, by where they are in it. */
function brokenTexts(value: unknown, path = ""): McpFieldProblem[] {
  if (typeof value === "string")
    return storable(value) === value
      ? []
      : [{ path, problem: "has a null character or half of a character pair in it; send the text again without it", code: "format" }];
  if (!value || typeof value !== "object") return [];
  return Object.entries(value).flatMap(([key, inner]) =>
    brokenTexts(inner, Array.isArray(value) ? `${path}[${key}]` : path ? `${path}.${key}` : key),
  );
}

/**
 * Splits the arguments of record_findings into the items to record and the ones to send back. Every
 * item is checked on its own: a summary of the whole call lists the same mistake once and stops
 * after ten, so it does not say which items are fine.
 */
function setAsideMalformed(
  args: Record<string, unknown>,
  check: ItemCheck,
): { args: Record<string, unknown>; malformed: MalformedItems } | null {
  const malformed: MalformedItems = { evidence: [], findings: [] };
  const rest: Record<string, unknown> = { ...args };
  for (const list of ["evidence", "findings"] as const) {
    const items = args[list];
    if (!Array.isArray(items)) continue;
    const kept: unknown[] = [];
    for (const [index, item] of items.entries()) {
      const problems = [...check(list, item), ...brokenTexts(item)];
      if (!problems.length) {
        kept.push(item);
        continue;
      }
      if (problems.some(({ path }) => path === "" || NAMED_BY[list].includes(path))) return null;
      const at = summarizeFieldProblems(problems).map((problem) => ({
        ...problem,
        path: problem.path ? `${list}[${index}].${problem.path}` : `${list}[${index}]`,
      }));
      const named = item as Record<string, string>;
      if (list === "evidence") malformed.evidence.push({ index, ref: named.ref!, problems: at });
      else
        malformed.findings.push({
          index,
          finding_id: named.finding_id!,
          question: named.question!,
          problems: at,
        });
    }
    rest[list] = kept;
  }
  return malformed.evidence.length || malformed.findings.length ? { args: rest, malformed } : null;
}

/**
 * Checks the arguments of a call. For record_findings the ones to dispatch may lack some items, which
 * then stand under `malformed`; a call that is wrong outside its items is refused as a whole.
 */
export function checkToolCall<T extends McpToolName>(
  tool: T,
  args: Record<string, unknown>,
  validate: (tool: T, args: Record<string, unknown>) => McpFieldProblem[] | null,
  check: ItemCheck = checkItem,
): { ok: true; args: Record<string, unknown> } | { ok: false; problems: McpFieldProblem[] } {
  const split = tool === "record_findings" ? setAsideMalformed(args, check) : null;
  const problems = validate(tool, split?.args ?? args);
  if (problems) return { ok: false, problems };
  return { ok: true, args: split ? { ...split.args, malformed: split.malformed } : args };
}

/** Where the items that were kept stood in the call. */
export function originalPositions(kept: number, malformed: ReadonlyArray<{ index: number }>): number[] {
  const gone = new Set(malformed.map(({ index }) => index));
  const positions: number[] = [];
  for (let index = 0; positions.length < kept; index += 1) if (!gone.has(index)) positions.push(index);
  return positions;
}

/** What is wrong with a piece of evidence, as the one line its result has room for. */
export function malformedDetail({ problems }: MalformedEvidence): string {
  return problems
    .map(({ path, problem }) => `${path.replace(/^evidence\[\d+\]\.?/, "") || "this item"} ${problem}`)
    .join("; ");
}

/** Why a quote cannot be recorded, or null: it has no words, or its address is no public web page. */
export function quoteProblem({ url, quote }: { url: string; quote?: unknown }): string | null {
  if (typeof quote !== "string" || !quote.trim()) return "a quote needs its text in quote";
  return normalizeHost(url) ? null : "a quote needs the address of a public web page in url";
}

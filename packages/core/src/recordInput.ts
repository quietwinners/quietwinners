// The arguments of the two calls that carry a lot of writing, record_findings and
// save_teardown_report. A part that cannot be used is left out and named in the reply, and everything
// else goes on: one lost line does not send back the forty that arrived.
import { ANSWERS_SCHEMA, mcpToolDefinition, type McpToolName } from "./contract.js";
import { normalizeHost } from "./host.js";
import { type McpFieldProblem, validateSchema } from "./schema.js";
import { isLost, parsedText, stretchedProblems, summarizeCallProblems, takeWhatFits, type TakeRules } from "./takeWhatFits.js";

/** An item sent back: where it stood in the call, what names it, and what is wrong with it. */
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

/** Evidence nothing can cite by its `ref`: none was sent, it breaks the pattern, or another item has it too. */
export interface UnusableRef {
  /** The name the server gave the item instead. */
  ref: string;
  sent: string | null;
}

/** What the check of a call leaves for its handler besides the arguments that can be used. */
export interface CallIntake {
  /** Parts that were left out, with their paths in the call. */
  leftOut: McpFieldProblem[];
  /** Texts and lists past their limits, taken all the same. */
  overLimit: McpFieldProblem[];
}
export interface RecordIntake extends CallIntake {
  /** Where the items that were kept stood in the call. */
  at: { evidence: number[]; findings: number[] };
  unusableRefs: UnusableRef[];
  /** Findings, by their place in the call, that lost sub-items on the way. */
  partial: number[];
  /**
   * What came in with bare values where the entries of its lists belong; written as JSON text it gets
   * through. `subItems` are those of `findings` whose sub-items were among what was lost.
   */
  lost: { findings: number[]; subItems: number[]; wrapUp: boolean };
}

/** A row reads by the place of its cells; a figure without its rows, or a quote without its words, is nothing. */
const RULES: TakeRules = {
  wholeLists: new Set(["figures[].rows[].cells", "figures[].columns", "figures[].ops"]),
  essential: new Set([
    ...["rows", "columns", "ops", "refs", "result", "relation", "block"].map((field) => `figures[].${field}`),
    "evidence[].quote",
    "evidence[].steps",
    "findings[].param",
    "findings[].base_version",
    "timeline[].date",
    // Without it a correction would be checked as a report of its own
    "draft_id",
  ]),
};

type Fields = Record<string, unknown>;
type Checked = { ok: true; args: Fields } | { ok: false; problems: McpFieldProblem[] };

const inputSchema = (tool: McpToolName) => mcpToolDefinition(tool).inputSchema as Fields & { properties: Fields };
const isObject = (value: unknown): value is Fields => typeof value === "object" && value !== null && !Array.isArray(value);
const fits = (schema: unknown, value: unknown) => !validateSchema(schema as Fields, value).length;

/** Whether a list of objects came in without some of them: bare values stand where they were. */
function lostEntries(list: unknown): boolean {
  const given = parsedText(list, ["array"]);
  if (given === undefined || given === null) return false;
  return !Array.isArray(given) || given.some((entry) => !isObject(parsedText(entry, ["object"])));
}

/** The same for the sub-items of a finding. A deep answer always has some, so an empty list lost them too. */
function lostSubItems({ level, sub_items: list }: Fields): boolean {
  return lostEntries(list) || (level === "deep" && Array.isArray(list) && !list.length);
}

function lostWrapUp(value: unknown): boolean {
  const given = parsedText(value, ["object"]);
  if (given === undefined || given === null) return false;
  return !isObject(given) || Object.values(given).some(lostEntries);
}

/** A call with nothing usable in it. */
function refused(problems: readonly McpFieldProblem[]): Checked {
  const [first, ...others] = summarizeCallProblems(problems);
  if (!first) return { ok: false, problems: [] };
  const problem = isLost(first) ? `${first.problem}. Nothing else in this call could be used, so nothing changed` : first.problem;
  return { ok: false, problems: [{ ...first, problem }, ...others] };
}

/** The items of a list in the call, or none when it is not one. */
function itemsOf(list: string, schema: Fields & { properties: Fields }, args: Fields, intake: CallIntake): unknown[] {
  const { items: _items, ...bounds } = schema.properties[list] as Fields;
  if (args[list] === undefined || args[list] === null) return [];
  const taken = takeWhatFits(bounds, args[list], schema, list);
  if (!taken.ok) {
    intake.leftOut.push(...taken.problems);
    return [];
  }
  intake.leftOut.push(...taken.leftOut);
  intake.overLimit.push(...taken.overLimit);
  return taken.value as unknown[];
}

function takeRecordCall(args: Fields): Checked {
  const schema = inputSchema("record_findings");
  const outer = takeWhatFits({ ...schema, properties: { ...schema.properties, evidence: {}, findings: {} } }, args, schema, "", RULES);
  if (!outer.ok) return { ok: false, problems: summarizeCallProblems(outer.problems) };
  const intake: RecordIntake = {
    leftOut: outer.leftOut,
    overLimit: outer.overLimit,
    at: { evidence: [], findings: [] },
    unusableRefs: [],
    partial: [],
    lost: { findings: [], subItems: [], wrapUp: lostWrapUp(args.wrap_up) },
  };
  const malformed: MalformedItems = { evidence: [], findings: [] };
  const kept: { evidence: unknown[]; findings: Fields[] } = { evidence: [], findings: [] };
  const itemSchema = (list: "evidence" | "findings") =>
    (schema.properties[list] as { items: Fields & { properties: Fields } }).items;
  /** Why nothing can be done with an item. */
  const unusable = (list: "evidence" | "findings", item: unknown, index: number): McpFieldProblem[] => {
    const at = `${list}[${index}]`;
    const taken = isObject(item) ? null : takeWhatFits(itemSchema(list), item, schema, at);
    return taken && !taken.ok ? taken.problems : validateSchema(itemSchema(list), item, schema, at, { showValue: true });
  };
  /** The item as it can be used, or null once its problems are noted. */
  const take = (list: "evidence" | "findings", item: Fields, index: number, sendBack: (problems: McpFieldProblem[]) => void) => {
    const taken = takeWhatFits(itemSchema(list), item, schema, `${list}[${index}]`, RULES);
    if (!taken.ok) {
      sendBack(summarizeCallProblems(taken.problems));
      return null;
    }
    intake.leftOut.push(...taken.leftOut);
    intake.overLimit.push(...taken.overLimit);
    intake.at[list].push(index);
    return { value: taken.value as Fields, leftOut: taken.leftOut };
  };

  const evidence = itemsOf("evidence", schema, args, intake).map((item) => parsedText(item, ["object"]));
  const refSchema = itemSchema("evidence").properties.ref;
  const sentRefs = evidence.map((item) => (isObject(item) && fits(refSchema, item.ref) ? (item.ref as string) : null));
  evidence.forEach((item, index) => {
    if (!isObject(item)) {
      intake.leftOut.push(...unusable("evidence", item, index));
      return;
    }
    let ref = sentRefs[index]!;
    if (ref === null || sentRefs.filter((other) => other === ref).length > 1) {
      const sent = typeof item.ref === "string" && item.ref ? item.ref : null;
      ref = `unnamed-${index + 1}`;
      while (sentRefs.includes(ref)) ref += "-";
      intake.unusableRefs.push({ ref, sent });
    }
    const taken = take("evidence", { ...item, ref }, index, (problems) => malformed.evidence.push({ index, ref, problems }));
    if (taken) kept.evidence.push(taken.value);
  });

  const usedIds = new Set<string>();
  itemsOf("findings", schema, args, intake).forEach((sent, index) => {
    const item = parsedText(sent, ["object"]);
    const fields = itemSchema("findings").properties;
    // Without its question there is nothing to say about a finding but where it stood
    if (!isObject(item) || !fits(fields.question, item.question)) {
      intake.leftOut.push(...unusable("findings", item, index));
      return;
    }
    const question = item.question as string;
    let finding_id = item.finding_id as string;
    if (!fits(fields.finding_id, finding_id)) {
      const base = question.replace(/[._]/g, "-");
      finding_id = base;
      for (let n = 2; usedIds.has(finding_id); n += 1) finding_id = `${base}-${n}`;
    }
    usedIds.add(finding_id);
    const lost = lostSubItems(item);
    if (lost) {
      intake.lost.findings.push(index);
      intake.lost.subItems.push(index);
    }
    const taken = take("findings", { ...item, finding_id }, index, (problems) =>
      malformed.findings.push({ index, finding_id, question, problems }),
    );
    if (!taken) return;
    const finding = taken.value;
    const answer = ANSWERS_SCHEMA.$defs[question];
    if (answer && finding.value !== undefined) {
      const value = takeWhatFits(answer, finding.value, ANSWERS_SCHEMA as unknown as Fields, `findings[${index}].value`);
      const said = value.ok ? value.leftOut : value.problems;
      if (!lost && said.some(isLost)) intake.lost.findings.push(index);
      // An answer of the wrong shape stays as it is: the check of the finding says what it should be
      if (value.ok) {
        finding.value = value.value;
        intake.leftOut.push(...value.leftOut);
        intake.overLimit.push(...value.overLimit);
      }
    }
    if (lost || taken.leftOut.some(({ path }) => path.startsWith(`findings[${index}].sub_items`))) intake.partial.push(index);
    kept.findings.push(finding);
  });

  const { evidence: _evidence, findings: _findings, ...rest } = outer.value as Fields;
  // A wrap-up that lost everything it had in it was not handed in, so its card stays open
  const wrapUp = rest.wrap_up as Record<string, unknown[]> | undefined;
  if (wrapUp && !Object.values(wrapUp).some((list) => list.length) && intake.leftOut.some(({ path }) => path.startsWith("wrap_up."))) {
    delete rest.wrap_up;
  }
  const sentBack = malformed.evidence.length || malformed.findings.length;
  const left = kept.evidence.length || kept.findings.length || sentBack || rest.wrap_up || rest.settle_leads;
  if (!left && intake.leftOut.length) return refused(intake.leftOut);
  return {
    ok: true,
    args: {
      ...rest,
      ...(kept.evidence.length ? { evidence: kept.evidence } : {}),
      ...(kept.findings.length ? { findings: kept.findings } : {}),
      ...(sentBack ? { malformed } : {}),
      intake,
    },
  };
}

/** The arguments of a save that say which draft it is about; every other one is something to put in it. */
const NOT_DRAFT: ReadonlySet<string> = new Set(["plan_id", "idempotency_key", "draft_id"]);

/** Chapters and figures by the name they have in the draft, since their places change with every call. */
function named(problems: readonly McpFieldProblem[], args: Fields): McpFieldProblem[] {
  const nameOf = { chapters: "key", figures: "id" } as const;
  return problems.map((problem) => ({
    ...problem,
    path: problem.path.replace(/^(chapters|figures)\[(\d+)\]/, (place, list: keyof typeof nameOf, index: string) => {
      const items = parsedText(args[list], ["array"]);
      const item = Array.isArray(items) ? parsedText(items[Number(index)], ["object"]) : null;
      const name = isObject(item) ? item[nameOf[list]] : null;
      return typeof name === "string" && /^[a-z][a-z0-9-]*$/.test(name) ? `${list}[${name}]` : place;
    }),
  }));
}

function takeDraftCall(args: Fields): Checked {
  const schema = inputSchema("save_teardown_report");
  const taken = takeWhatFits(schema, args, schema, "", RULES);
  if (!taken.ok) return { ok: false, problems: summarizeCallProblems(taken.problems) };
  const left = taken.value as Fields;
  // With nothing usable in it, what is left of a change would read as the call that saves the report
  const lost = [...taken.leftOut, ...taken.empty];
  if (lost.length && Object.keys(left).every((field) => NOT_DRAFT.has(field))) return refused(lost);
  const intake: CallIntake = { leftOut: named(taken.leftOut, args), overLimit: named(taken.overLimit, args) };
  return { ok: true, args: { ...left, ...(intake.leftOut.length || intake.overLimit.length ? { intake } : {}) } };
}

/** What is wrong with the shape of a draft put together over several calls. */
export function draftShapeProblems(draft: object): McpFieldProblem[] {
  const schema = inputSchema("save_teardown_report");
  return stretchedProblems(schema, draft, schema);
}

/**
 * Checks the arguments of a call. For the calls that carry a lot of writing the ones to dispatch are
 * those that can be used, and what was left out stands under `intake` (`malformed` for items the reply
 * answers one by one). Any other call, and one with nothing usable in it, is refused as a whole.
 */
export function checkToolCall<T extends McpToolName>(
  tool: T,
  args: Fields,
  validate: (tool: T, args: Fields) => McpFieldProblem[] | null,
): Checked {
  if (tool === "record_findings") return takeRecordCall(args);
  if (tool === "save_teardown_report") return takeDraftCall(args);
  const problems = validate(tool, args);
  return problems ? { ok: false, problems } : { ok: true, args };
}

/** What a call came with. Whatever is not said of it, as when the server's own code made it, was in order. */
export function recordIntake(args: Fields, evidence: number, findings: number): RecordIntake {
  const places = (count: number) => Array.from({ length: count }, (_, i) => i);
  return {
    leftOut: [],
    overLimit: [],
    at: { evidence: places(evidence), findings: places(findings) },
    unusableRefs: [],
    partial: [],
    lost: { findings: [], subItems: [], wrapUp: false },
    ...(args.intake as Partial<RecordIntake> | undefined),
  };
}

/** The ref a piece of evidence was sent with, which the server may have swapped for a name of its own. */
export function sentRefOf({ unusableRefs }: Pick<RecordIntake, "unusableRefs">, ref: string): string {
  return unusableRefs.find((item) => item.ref === ref)?.sent ?? ref;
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

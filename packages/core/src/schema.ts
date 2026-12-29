// Zero-dependency JSON Schema 2020-12 validator for the MCP contract and answer schemas.
import { mcpToolDefinition, type McpToolName } from "./contract.js";

export interface McpFieldProblem {
  path: string;
  problem: string;
  code?: string;
}

const ISO_DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const ISO_DATE_TIME =
  /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])[Tt]([01]\d|2[0-3]):[0-5]\d:([0-5]\d|60)(\.\d+)?([Zz]|[+-]([01]\d|2[0-3]):[0-5]\d)$/;

const MAX_FIELD_PROBLEMS = 10;

type JsonSchema = Record<string, unknown> | boolean;

function typeOf(value: unknown): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  return typeof value;
}

function matchesType(expected: string, value: unknown): boolean {
  if (expected === "integer") return typeof value === "number" && Number.isInteger(value);
  if (expected === "number") return typeof value === "number" && Number.isFinite(value);
  return typeOf(value) === expected;
}

function sameJson(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

/** One place where a value breaks its schema. `schema` is the object that holds `keyword`. */
export interface SchemaViolation {
  keyword: string;
  schema: Record<string, unknown>;
  value: unknown;
  /** The missing or unknown key, for `required` and `additionalProperties`. */
  key?: string;
}

export interface DescribeOptions {
  /** Quote short values back to the caller. Leave off where the text goes into a log. */
  showValue?: boolean;
}

const MAX_LISTED = 12;
/** Values to pick from are all named when none is close to the one given: no list of questions is longer. */
const MAX_LISTED_VALUES = 60;
const MAX_VALUE_CHARS = 40;

const TYPE_WORDS: Readonly<Record<string, string>> = {
  string: "text",
  integer: "a whole number",
  number: "a number",
  boolean: "true or false",
  null: "null",
};

function resolveRef(schema: JsonSchema | undefined, root: Record<string, unknown>): Record<string, unknown> {
  if (typeof schema !== "object" || schema === null) return {};
  const name = typeof schema.$ref === "string" ? /^#\/\$defs\/(.+)$/.exec(schema.$ref)?.[1] : undefined;
  const defs = root.$defs as Record<string, JsonSchema> | undefined;
  return name && defs?.[name] ? resolveRef(defs[name], root) : schema;
}

function listed(items: readonly string[], limit = MAX_LISTED): string {
  const more = items.length - limit;
  return items.slice(0, limit).join(", ") + (more > 0 ? `, and ${more} more` : "");
}

function objectFields(schema: Record<string, unknown>): string {
  const required = new Set((schema.required as string[] | undefined) ?? []);
  const keys = Object.keys((schema.properties as Record<string, JsonSchema> | undefined) ?? {});
  if (keys.length === 0) return "";
  const ordered = [...keys.filter((k) => required.has(k)), ...keys.filter((k) => !required.has(k)).map((k) => `${k}?`)];
  return ` { ${listed(ordered)} }`;
}

/** What a schema expects, in a few words: `an object { ref, text, from_image? }`. */
function expected(schema: JsonSchema | undefined, root: Record<string, unknown>): string {
  const s = resolveRef(schema, root);
  if (Array.isArray(s.enum)) return `one of ${listed(s.enum.map((e) => JSON.stringify(e)), MAX_LISTED_VALUES)}`;
  if ("const" in s) return JSON.stringify(s.const);
  if (s.type === undefined) return "a value";
  const types = Array.isArray(s.type) ? (s.type as string[]) : [String(s.type)];
  return types
    .map((type) => {
      if (type === "object") return `an object${objectFields(s)}`;
      if (type === "array") {
        if (!s.items) return "an array";
        const item = resolveRef(s.items as JsonSchema, root);
        return item.type === "object" ? `an array of objects${objectFields(item)}` : `an array of ${expected(item, root)}`;
      }
      if (type === "string" && s.format === "date") return "a YYYY-MM-DD date";
      if (type === "string" && s.format === "date-time") return "an ISO 8601 date-time";
      return TYPE_WORDS[type] ?? type;
    })
    .join(" or ");
}

/** Names that share all their words with `name`: `proof` finds `set_proof`, and `sites` finds `site`. */
function similarNames(name: string, candidates: readonly string[]): string[] {
  const words = (text: string): string[] => text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const alike = (a: string, b: string): boolean =>
    a === b || (Math.min(a.length, b.length) >= 3 && (a.startsWith(b) || b.startsWith(a)));
  const wanted = words(name);
  if (wanted.length === 0) return [];
  return candidates.filter((candidate) => {
    const own = words(candidate);
    return wanted.every((w) => own.some((o) => alike(o, w))) || own.every((o) => wanted.some((w) => alike(o, w)));
  });
}

/** Says what is wrong in one place and what to send instead, so the next call does not have to guess. */
export function describeSchemaViolation(
  { keyword, schema, value, key }: SchemaViolation,
  root: Record<string, unknown>,
  { showValue = false }: DescribeOptions = {},
): string {
  const given = ((): string => {
    if (!showValue || value === null || typeof value === "object") return typeOf(value);
    if (typeof value !== "string") return String(value);
    const chars = [...value];
    return JSON.stringify(chars.length > MAX_VALUE_CHARS ? `${chars.slice(0, MAX_VALUE_CHARS).join("")}…` : value);
  })();
  const limit = schema[keyword] as number;
  const properties = (schema.properties as Record<string, JsonSchema> | undefined) ?? {};
  switch (keyword) {
    case "type":
      return `must be ${expected(schema, root)}, got ${given}`;
    case "enum": {
      const options = (schema.enum as unknown[]).map((entry) => JSON.stringify(entry));
      const near = typeof value === "string" ? similarNames(value, options) : [];
      const shown = options.length > MAX_LISTED && near.length > 0 ? `${listed(near)} (${options.length} values in all)` : listed(options, MAX_LISTED_VALUES);
      return `must be one of ${shown}; got ${given}`;
    }
    case "const":
      return `must be ${JSON.stringify(schema.const)}, got ${given}`;
    case "required":
      return `is required: ${expected(properties[key!], root)}`;
    case "additionalProperties": {
      const allowed = Object.keys(properties);
      const near = similarNames(key!, allowed);
      if (near.length > 0) return `is not a parameter here; did you mean ${listed(near)}?`;
      return allowed.length > 0 ? `is not a parameter here; use ${listed(allowed)}` : "is not a parameter here";
    }
    case "minLength":
      return `is too short: write at least ${plural(limit, "character")}`;
    case "maxLength":
      return `has ${typeof value === "string" ? [...value].length : 0} characters; the limit is ${limit}`;
    case "pattern": {
      const meaning = typeof schema.description === "string" ? /^.*?[.!?](?=\s|$)/s.exec(schema.description)?.[0] : undefined;
      return `must match the pattern ${String(schema.pattern)}, got ${given}${meaning ? `. ${meaning}` : ""}`;
    }
    case "format":
      return `must be ${expected({ type: "string", format: schema.format }, root)}, got ${given}`;
    case "minimum":
      return `must be at least ${limit}, got ${given}`;
    case "maximum":
      return `must be at most ${limit}, got ${given}`;
    case "minItems":
      return `has ${plural(Array.isArray(value) ? value.length : 0, "item")}; it needs at least ${limit}`;
    case "maxItems":
      return `has ${plural(Array.isArray(value) ? value.length : 0, "item")}; the limit is ${limit}`;
    case "uniqueItems":
      return "has the same item twice; list each one once";
    case "minProperties":
      return `needs at least ${plural(limit, "field")}: ${objectFields(schema).trim() || "any"}`;
    case "maxProperties":
      return `allows at most ${plural(limit, "field")}`;
    default:
      return "is not in the expected format";
  }
}

function joinPath(base: string, key: string): string {
  if (!base) return key;
  return `${base}.${key}`;
}

export function validateSchema(
  schema: JsonSchema | undefined,
  value: unknown,
  root: Record<string, unknown> = typeof schema === "object" && schema !== null ? schema : {},
  path = "",
  options: DescribeOptions = {},
): McpFieldProblem[] {
  if (schema === true || schema === undefined) return [];
  if (schema === false) return [{ path, problem: "is not allowed", code: "false" }];

  if (typeof schema.$ref === "string") {
    const m = /^#\/\$defs\/(.+)$/.exec(schema.$ref);
    const defs = root.$defs as Record<string, JsonSchema> | undefined;
    const target = m && defs ? defs[m[1]!] : undefined;
    if (!target) return [{ path, problem: `unknown schema reference ${schema.$ref}`, code: "$ref" }];
    const { $ref: _ignored, ...rest } = schema;
    return [
      ...validateSchema(target, value, root, path, options),
      ...(Object.keys(rest).length ? validateSchema(rest, value, root, path, options) : []),
    ];
  }

  const out: McpFieldProblem[] = [];
  const violation = (keyword: string, key?: string): McpFieldProblem => ({
    path: key === undefined ? path : joinPath(path, key),
    problem: describeSchemaViolation({ keyword, schema, value, ...(key === undefined ? {} : { key }) }, root, options),
    code: keyword,
  });

  if (schema.type !== undefined) {
    const types = Array.isArray(schema.type) ? (schema.type as string[]) : [String(schema.type)];
    if (!types.some((t) => matchesType(t, value))) {
      return [violation("type")];
    }
  }

  if (Array.isArray(schema.enum) && !schema.enum.some((entry) => sameJson(entry, value))) {
    out.push(violation("enum"));
  }

  if ("const" in schema && !sameJson(schema.const, value)) {
    out.push(violation("const"));
  }

  if (typeof value === "string") {
    const len = [...value].length;
    if (typeof schema.minLength === "number" && len < schema.minLength) {
      out.push(violation("minLength"));
    }
    if (typeof schema.maxLength === "number" && len > schema.maxLength) {
      out.push(violation("maxLength"));
    }
    if (typeof schema.pattern === "string" && !new RegExp(schema.pattern, "u").test(value)) {
      out.push(violation("pattern"));
    }
    if (schema.format === "date" && !ISO_DATE.test(value)) {
      out.push(violation("format"));
    }
    if (
      schema.format === "date-time" &&
      (!ISO_DATE_TIME.test(value) || Number.isNaN(Date.parse(value)))
    ) {
      out.push(violation("format"));
    }
  }

  if (typeof value === "number") {
    if (typeof schema.minimum === "number" && value < schema.minimum) {
      out.push(violation("minimum"));
    }
    if (typeof schema.maximum === "number" && value > schema.maximum) {
      out.push(violation("maximum"));
    }
  }

  if (Array.isArray(value)) {
    if (typeof schema.minItems === "number" && value.length < schema.minItems) {
      out.push(violation("minItems"));
    }
    if (typeof schema.maxItems === "number" && value.length > schema.maxItems) {
      out.push(violation("maxItems"));
    }
    if (
      schema.uniqueItems === true &&
      new Set(value.map((entry) => JSON.stringify(entry))).size !== value.length
    ) {
      out.push(violation("uniqueItems"));
    }
    if (schema.items && typeof schema.items === "object") {
      value.forEach((entry, index) => {
        out.push(
          ...validateSchema(schema.items as JsonSchema, entry, root, `${path}[${index}]`, options),
        );
      });
    }
  }

  if (typeOf(value) === "object") {
    const obj = value as Record<string, unknown>;
    const keys = Object.keys(obj);
    if (typeof schema.minProperties === "number" && keys.length < schema.minProperties) {
      out.push(violation("minProperties"));
    }
    if (typeof schema.maxProperties === "number" && keys.length > schema.maxProperties) {
      out.push(violation("maxProperties"));
    }
    if (Array.isArray(schema.required)) {
      for (const req of schema.required as string[]) {
        if (!(req in obj) || obj[req] === undefined) {
          out.push(violation("required", req));
        }
      }
    }
    const props = (schema.properties as Record<string, JsonSchema> | undefined) ?? {};
    for (const key of keys) {
      if (obj[key] === undefined) continue;
      if (Object.prototype.hasOwnProperty.call(props, key)) {
        out.push(...validateSchema(props[key], obj[key], root, joinPath(path, key), options));
      } else if (schema.additionalProperties === false) {
        out.push(violation("additionalProperties", key));
      } else if (typeof schema.additionalProperties === "object" && schema.additionalProperties) {
        out.push(
          ...validateSchema(
            schema.additionalProperties as JsonSchema,
            obj[key],
            root,
            joinPath(path, key),
            options,
          ),
        );
      }
    }
  }

  if (Array.isArray(schema.allOf)) {
    for (const branch of schema.allOf as JsonSchema[]) {
      out.push(...validateSchema(branch, value, root, path, options));
    }
  }
  if (Array.isArray(schema.anyOf)) {
    const branches = schema.anyOf as JsonSchema[];
    if (!branches.some((branch) => validateSchema(branch, value, root, path).length === 0)) {
      out.push({ path, problem: "matches none of the allowed shapes", code: "anyOf" });
    }
  }
  if (Array.isArray(schema.oneOf)) {
    const branches = schema.oneOf as JsonSchema[];
    const matches = branches.filter(
      (branch) => validateSchema(branch, value, root, path).length === 0,
    ).length;
    if (matches !== 1) {
      out.push({ path, problem: "must match exactly one of the allowed shapes", code: "oneOf" });
    }
  }

  return out;
}

/** The first of a long list of problems and how many more there are, so that fixing these is not taken for fixing all. */
export function listProblems(
  problems: readonly McpFieldProblem[],
  limit: number,
  path = "",
): McpFieldProblem[] {
  const more = problems.length - limit;
  if (more <= 0) return [...problems];
  return [...problems.slice(0, limit), { path, problem: `${plural(more, "more problem")} not listed` }];
}

/**
 * Keeps one entry per distinct mistake. The same mistake in several list items is reported once
 * with a count, so nine alike do not crowd out the others.
 */
export function summarizeFieldProblems(problems: readonly McpFieldProblem[]): McpFieldProblem[] {
  const groups = new Map<string, { first: McpFieldProblem; paths: Set<string> }>();
  for (const problem of problems) {
    const key = `${problem.path.replace(/\[\d+\]/g, "[]")}|${problem.problem}`;
    const group = groups.get(key);
    if (group) group.paths.add(problem.path);
    else groups.set(key, { first: problem, paths: new Set([problem.path]) });
  }
  const distinct = [...groups.values()].map(({ first, paths }) =>
    paths.size === 1
      ? first
      : { ...first, problem: `${first.problem} (and the same in ${plural(paths.size - 1, "more item")})` },
  );
  return listProblems(distinct, MAX_FIELD_PROBLEMS);
}

const MOVED_TO_UPDATE_PLAYBOOK_KEYS = new Set([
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
]);

const MOVED_TO_UPDATE_PLAYBOOK_ACTIONS = new Set(["evolve", "fork", "rollback", "archive"]);

function enhancePlaybookToolProblem(
  tool: McpToolName,
  problem: McpFieldProblem,
  args: Record<string, unknown>,
): McpFieldProblem {
  if (tool === "save_my_playbook") {
    if (problem.code === "additionalProperties" && MOVED_TO_UPDATE_PLAYBOOK_KEYS.has(problem.path)) {
      return {
        ...problem,
        problem:
          "moved to update_my_playbook; call update_my_playbook to evolve, fork, roll back, or archive existing playbooks",
      };
    }
    if (
      problem.path === "action" &&
      problem.code === "enum" &&
      typeof args.action === "string" &&
      MOVED_TO_UPDATE_PLAYBOOK_ACTIONS.has(args.action)
    ) {
      return {
        ...problem,
        problem:
          'save_my_playbook supports "create" or "note"; call update_my_playbook for evolve, fork, rollback, or archive',
      };
    }
  }
  return problem;
}

export function validateToolArguments(
  tool: McpToolName,
  args: Record<string, unknown>,
): McpFieldProblem[] | null {
  const schema = mcpToolDefinition(tool).inputSchema;
  const problems = validateSchema(schema, args, schema, "", { showValue: true }).map((p) =>
    enhancePlaybookToolProblem(tool, p, args),
  );
  return problems.length ? summarizeFieldProblems(problems) : null;
}

/**
 * A result as it is sent: a field the schema names is left out when it has no value, unless the
 * schema allows null there. What sits under an object the schema does not spell out, such as data
 * fetched from elsewhere, is sent as it came.
 */
export function withoutEmptyFields(
  schema: Record<string, unknown>,
  value: Record<string, unknown>,
): Record<string, unknown> {
  return dropEmpty([schema], value) as Record<string, unknown>;
}

/** The schema with every branch it offers: a field may be named by any of them. */
function branches(schema: unknown): Record<string, unknown>[] {
  if (typeof schema !== "object" || schema === null) return [];
  const s = schema as Record<string, unknown>;
  const more = [s.oneOf, s.anyOf, s.allOf].flatMap((list) => (Array.isArray(list) ? list : []));
  return [s, ...more.flatMap(branches)];
}

function allowsNull(schema: Record<string, unknown>): boolean {
  return schema.type === "null" || (Array.isArray(schema.type) && schema.type.includes("null"));
}

function dropEmpty(schemas: readonly unknown[], value: unknown): unknown {
  if (typeof value !== "object" || value === null) return value;
  const all = schemas.flatMap(branches);
  if (Array.isArray(value)) {
    const items = all.flatMap((s) => (s.items ? [s.items] : []));
    return items.length ? value.map((item) => dropEmpty(items, item)) : value;
  }
  const named = (key: string): unknown[] =>
    all.flatMap((s) => {
      const field = (s.properties as Record<string, unknown> | undefined)?.[key];
      return field === undefined ? [] : [field];
    });
  return Object.fromEntries(
    Object.entries(value).flatMap(([key, child]) => {
      const fields = named(key);
      if (!fields.length) return [[key, child]];
      if (child !== null) return [[key, dropEmpty(fields, child)]];
      return fields.flatMap(branches).some(allowsNull) ? [[key, null]] : [];
    }),
  );
}

/**
 * The schema of a reply without room for a field it does not name. The published one leaves that room, so
 * that a field added later passes a client with an older tool list; a server that checks what it sends
 * itself has to hear of a field the contract leaves out. An object that says itself what else it takes
 * stays as it is, and a shape under `oneOf` or `anyOf` also takes the fields of the object it belongs to.
 */
export function closedSchema(schema: Record<string, unknown>): Record<string, unknown> {
  return closed(schema, {}) as Record<string, unknown>;
}

function closed(schema: unknown, around: Record<string, unknown>): unknown {
  if (typeof schema !== "object" || schema === null) return schema;
  const s = schema as Record<string, unknown>;
  const fields =
    s.properties &&
    Object.fromEntries(Object.entries(s.properties).map(([key, child]) => [key, closed(child, {})]));
  const shapes = ["oneOf", "anyOf"].filter((key) => Array.isArray(s[key]));
  const taken = { ...around, ...Object.fromEntries(Object.keys(fields ?? {}).map((key) => [key, true])) };
  return {
    ...s,
    ...(fields ? { properties: { ...around, ...fields } } : {}),
    ...(s.items ? { items: closed(s.items, {}) } : {}),
    ...Object.fromEntries(shapes.map((key) => [key, (s[key] as unknown[]).map((shape) => closed(shape, taken))])),
    ...(fields && !shapes.length && s.additionalProperties === undefined ? { additionalProperties: false } : {}),
  };
}

/** Checks a result the way it is sent, without its empty fields, against `closedSchema`. */
export function validateToolResult(
  tool: McpToolName,
  result: Record<string, unknown>,
): McpFieldProblem[] | null {
  const schema = mcpToolDefinition(tool).outputSchema;
  const problems = validateSchema(closedSchema(schema), withoutEmptyFields(schema, result));
  return problems.length ? summarizeFieldProblems(problems) : null;
}

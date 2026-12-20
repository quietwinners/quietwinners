// Zero-dependency JSON Schema 2020-12 validator for the MCP contract and answer schemas.
import { ANSWERS_SCHEMA, mcpToolDefinition, type McpToolName } from "./contract.js";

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

function joinPath(base: string, key: string): string {
  if (!base) return key;
  return `${base}.${key}`;
}

export function validateSchema(
  schema: JsonSchema | undefined,
  value: unknown,
  root: Record<string, unknown> = typeof schema === "object" && schema !== null ? schema : {},
  path = "",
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
      ...validateSchema(target, value, root, path),
      ...(Object.keys(rest).length ? validateSchema(rest, value, root, path) : []),
    ];
  }

  const out: McpFieldProblem[] = [];

  if (schema.type !== undefined) {
    const types = Array.isArray(schema.type) ? (schema.type as string[]) : [String(schema.type)];
    if (!types.some((t) => matchesType(t, value))) {
      return [
        {
          path,
          problem: `expected ${types.join(" or ")}, got ${typeOf(value)}`,
          code: "type",
        },
      ];
    }
  }

  if (Array.isArray(schema.enum) && !schema.enum.some((entry) => sameJson(entry, value))) {
    out.push({
      path,
      problem: `must be one of ${schema.enum.map((e) => JSON.stringify(e)).join(", ")}`,
      code: "enum",
    });
  }

  if ("const" in schema && !sameJson(schema.const, value)) {
    out.push({
      path,
      problem: `must be ${JSON.stringify(schema.const)}`,
      code: "const",
    });
  }

  if (typeof value === "string") {
    const len = [...value].length;
    if (typeof schema.minLength === "number" && len < schema.minLength) {
      out.push({
        path,
        problem: `shorter than ${plural(schema.minLength, "character")}`,
        code: "minLength",
      });
    }
    if (typeof schema.maxLength === "number" && len > schema.maxLength) {
      out.push({
        path,
        problem: `longer than ${plural(schema.maxLength, "character")}`,
        code: "maxLength",
      });
    }
    if (typeof schema.pattern === "string" && !new RegExp(schema.pattern, "u").test(value)) {
      out.push({
        path,
        problem: `does not match pattern ${schema.pattern}`,
        code: "pattern",
      });
    }
    if (schema.format === "date" && !ISO_DATE.test(value)) {
      out.push({ path, problem: "must be a YYYY-MM-DD date", code: "format" });
    }
    if (
      schema.format === "date-time" &&
      (!ISO_DATE_TIME.test(value) || Number.isNaN(Date.parse(value)))
    ) {
      out.push({ path, problem: "must be an ISO 8601 date-time", code: "format" });
    }
  }

  if (typeof value === "number") {
    if (typeof schema.minimum === "number" && value < schema.minimum) {
      out.push({ path, problem: `below minimum ${schema.minimum}`, code: "minimum" });
    }
    if (typeof schema.maximum === "number" && value > schema.maximum) {
      out.push({ path, problem: `above maximum ${schema.maximum}`, code: "maximum" });
    }
  }

  if (Array.isArray(value)) {
    if (typeof schema.minItems === "number" && value.length < schema.minItems) {
      out.push({
        path,
        problem: `fewer than ${plural(schema.minItems, "item")}`,
        code: "minItems",
      });
    }
    if (typeof schema.maxItems === "number" && value.length > schema.maxItems) {
      out.push({
        path,
        problem: `more than ${plural(schema.maxItems, "item")}`,
        code: "maxItems",
      });
    }
    if (
      schema.uniqueItems === true &&
      new Set(value.map((entry) => JSON.stringify(entry))).size !== value.length
    ) {
      out.push({ path, problem: "items must be unique", code: "uniqueItems" });
    }
    if (schema.items && typeof schema.items === "object") {
      value.forEach((entry, index) => {
        out.push(
          ...validateSchema(schema.items as JsonSchema, entry, root, `${path}[${index}]`),
        );
      });
    }
  }

  if (typeOf(value) === "object") {
    const obj = value as Record<string, unknown>;
    const keys = Object.keys(obj);
    if (typeof schema.minProperties === "number" && keys.length < schema.minProperties) {
      out.push({
        path,
        problem: `needs at least ${plural(schema.minProperties, "field")}`,
        code: "minProperties",
      });
    }
    if (typeof schema.maxProperties === "number" && keys.length > schema.maxProperties) {
      out.push({
        path,
        problem: `allows at most ${plural(schema.maxProperties, "field")}`,
        code: "maxProperties",
      });
    }
    if (Array.isArray(schema.required)) {
      for (const req of schema.required as string[]) {
        if (!(req in obj) || obj[req] === undefined) {
          out.push({ path: joinPath(path, req), problem: "is required", code: "required" });
        }
      }
    }
    const props = (schema.properties as Record<string, JsonSchema> | undefined) ?? {};
    for (const key of keys) {
      if (obj[key] === undefined) continue;
      if (Object.prototype.hasOwnProperty.call(props, key)) {
        out.push(...validateSchema(props[key], obj[key], root, joinPath(path, key)));
      } else if (schema.additionalProperties === false) {
        out.push({
          path: joinPath(path, key),
          problem: "is not an allowed parameter",
          code: "additionalProperties",
        });
      } else if (typeof schema.additionalProperties === "object" && schema.additionalProperties) {
        out.push(
          ...validateSchema(
            schema.additionalProperties as JsonSchema,
            obj[key],
            root,
            joinPath(path, key),
          ),
        );
      }
    }
  }

  if (Array.isArray(schema.allOf)) {
    for (const branch of schema.allOf as JsonSchema[]) {
      out.push(...validateSchema(branch, value, root, path));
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

function dedupeProblems(problems: McpFieldProblem[]): McpFieldProblem[] {
  const seen = new Set<string>();
  const out: McpFieldProblem[] = [];
  for (const p of problems) {
    const key = `${p.path}|${p.problem}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(p);
    if (out.length >= MAX_FIELD_PROBLEMS) break;
  }
  return out;
}

const DEPRECATED_PLAYBOOK_SCHEMA_HINTS: ReadonlyArray<{ pattern: RegExp; problem: string }> = [
  {
    pattern: /^(?:content\.sources\[\d+\]|patch\.(?:append_sources|update_sources)\[\d+\])\.excerpt$/,
    problem:
      "was removed; put verbatim source quotes in quotes on proof, why_it_works_quotes, comparison_table, or conflicts instead",
  },
  {
    pattern: /^(?:content\.how_to\.checks|patch\.(?:append_checks|set_checks))$/,
    problem: "was removed; fold essential actions into steps or omit checks",
  },
  {
    pattern: /^(?:content\.at_a_glance|patch\.set_at_a_glance)\.cost_note$/,
    problem: "was removed; express effort and budget in content.conditions instead",
  },
  {
    pattern: /^(?:content\.first_test|patch\.set_first_test)$/,
    problem: "was removed from playbook content; save product-specific validation plans in my_notes.first_test instead",
  },
  {
    pattern: /^(?:content\.my_runs|patch\.(?:append_my_runs|set_my_runs))$/,
    problem: "was removed from playbook content; save your own test runs in my_notes.runs or my_notes.append_runs instead",
  },
];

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

function enhanceDeprecatedPlaybookProblem(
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
  if (
    (tool === "save_my_playbook" || tool === "update_my_playbook") &&
    problem.code === "additionalProperties"
  ) {
    for (const hint of DEPRECATED_PLAYBOOK_SCHEMA_HINTS) {
      if (hint.pattern.test(problem.path)) {
        return { ...problem, problem: hint.problem, code: "DEPRECATED_FIELD" };
      }
    }
  }
  return problem;
}

export function validateToolArguments(
  tool: McpToolName,
  args: Record<string, unknown>,
): McpFieldProblem[] | null {
  const schema = mcpToolDefinition(tool).inputSchema;
  const problems = validateSchema(schema, args, schema, "").map((p) =>
    enhanceDeprecatedPlaybookProblem(tool, p, args),
  );
  return problems.length ? dedupeProblems(problems) : null;
}

export function validateToolResult(
  tool: McpToolName,
  structured: Record<string, unknown>,
): McpFieldProblem[] | null {
  const schema = mcpToolDefinition(tool).outputSchema;
  const problems = validateSchema(schema, structured, schema, "");
  return problems.length ? dedupeProblems(problems) : null;
}

export function answerFormatProblems(
  question: string,
  value: unknown,
  base: string,
): McpFieldProblem[] {
  const def = ANSWERS_SCHEMA.$defs[question];
  if (!def) return [];
  const problems = validateSchema(def, value, ANSWERS_SCHEMA, "");
  return dedupeProblems(problems).map((problem) => ({
    ...problem,
    path: problem.path
      ? problem.path.startsWith("[")
        ? `${base}${problem.path}`
        : `${base}.${problem.path}`
      : base,
  }));
}

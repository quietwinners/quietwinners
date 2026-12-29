// What a lookup of playbooks may ask for in each mode, the same on every server.
import { McpToolError } from "./outcome.js";
import { INDEX_TAGS_MOST, type PlaybookIndexPlace } from "./playbook/titleIndex.js";

export interface PlaybookIndexCall {
  tags: string[];
  /** Keys of the groups wanted in full, or null for the tags as a whole. */
  groups: string[] | null;
  /** False for the groups and their counts alone. */
  titles: boolean;
  from: PlaybookIndexPlace | null;
}

/** An index gives every title of its tags. A call that also filters or sorts expects something else, so it is told. */
const LIST_ONLY = ["query", "area", "budget", "cadence", "team_size", "time_to_results", "context_override", "sort"];
/** The same for a card, which is the short read of one playbook as it stands. */
const WHOLE_ONLY = ["version", "changes_since", "fields", "project_id", "context_override"];

interface Problem {
  path: string;
  problem: string;
}

const refuse = (problems: Problem[]): void => {
  if (problems.length > 0) throw new McpToolError("INVALID_ARGUMENTS", { fields: problems });
};

const textsOf = (...values: unknown[]): string[] => [
  ...new Set(values.flat().flatMap((value) => (typeof value === "string" && value.trim() ? [value.trim()] : []))),
];

/** Refuses what only means something in another mode: a call without `mode` runs a list, whatever else it says. */
export function checkPlaybookLookup(args: Record<string, unknown>): void {
  const catalog = args.mode === "catalog";
  refuse([
    ...(args.groups !== undefined ? [{ path: "groups", problem: "goes with mode index" }] : []),
    ...(catalog && args.depth === "titles" ? [{ path: "depth", problem: "titles goes with mode index" }] : []),
    ...(!catalog && args.depth !== undefined ? [{ path: "depth", problem: "goes with mode catalog or index" }] : []),
  ]);
}

/** Refuses what only means something for a whole playbook. */
export function checkPlaybookCards(args: Record<string, unknown>): void {
  refuse(WHOLE_ONLY.filter((path) => args[path] !== undefined).map((path) => ({ path, problem: "goes with detail full" })));
}

export function readPlaybookIndexCall(args: Record<string, unknown>): PlaybookIndexCall {
  const tags = textsOf(args.tags, args.tag);
  const groups = textsOf(args.groups);
  const from = typeof args.cursor === "string" ? readIndexCursor(args.cursor) : null;
  refuse([
    ...(tags.length === 0
      ? [{ path: "tags", problem: `mode index needs 1 to ${INDEX_TAGS_MOST} tags; read the live ones with mode catalog` }]
      : []),
    ...(tags.length > INDEX_TAGS_MOST ? [{ path: "tags", problem: `at most ${INDEX_TAGS_MOST} with mode index` }] : []),
    ...(args.depth === "guide" ? [{ path: "depth", problem: "guide goes with mode catalog" }] : []),
    ...(groups.length > 0 && args.depth === "steps"
      ? [{ path: "depth", problem: "leave it out to read the titles of groups" }]
      : []),
    ...(groups.length > 0 && tags.length > 1
      ? [{ path: "groups", problem: "goes with one tag; ask for the groups of each tag in a call of its own" }]
      : []),
    ...LIST_ONLY.filter((path) => args[path] !== undefined).map((path) => ({ path, problem: "goes with mode list" })),
    ...(args.with_rising_sites === true ? [{ path: "with_rising_sites", problem: "goes with mode list" }] : []),
    ...(args.cursor !== undefined && !from
      ? [{ path: "cursor", problem: "not a cursor this server returned" }]
      : from && !groups.includes(from.group)
        ? [{ path: "cursor", problem: "goes with the groups it came with" }]
        : []),
  ]);
  return { tags, groups: groups.length > 0 ? groups : null, titles: args.depth !== "steps", from };
}

export function writeIndexCursor({ group, after, at }: PlaybookIndexPlace): string {
  return Buffer.from(JSON.stringify({ g: group, a: after, n: at }), "utf8").toString("base64url");
}

function readIndexCursor(raw: string): PlaybookIndexPlace | null {
  try {
    const { g, a, n } = JSON.parse(Buffer.from(raw, "base64url").toString("utf8")) as Record<string, unknown>;
    if (typeof g === "string" && typeof a === "string" && Number.isSafeInteger(n) && (n as number) > 0) {
      return { group: g, after: a, at: n as number };
    }
  } catch {
    // Reported by the caller
  }
  return null;
}

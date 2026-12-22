// The site a playbook's case is about. Tools call it `site`, as every other tool does; stored
// playbooks, in files and hosted, keep it as `host`. The two are swapped here, around the call, so
// neither the stored text nor the code that reads it has to change.

const PLAYBOOK_TOOLS: ReadonlySet<string> = new Set([
  "get_playbook",
  "get_my_playbooks",
  "save_my_playbook",
  "update_my_playbook",
  "verify_my_playbook",
]);
const CASE_LISTS: ReadonlySet<string> = new Set(["proof", "set_proof", "append_proof", "update_proof"]);
/** Fields that name a place in the call, such as `content.proof[0].host`. */
const PLACE_FIELDS: ReadonlySet<string> = new Set(["path", "problem", "message", "detail"]);

function renamed(item: unknown, from: string, to: string): unknown {
  if (typeof item !== "object" || item === null || Array.isArray(item)) return item;
  return Object.fromEntries(Object.entries(item).map(([key, value]) => [key === from ? to : key, value]));
}

function swap(value: unknown, from: string, to: string, field = ""): unknown {
  if (Array.isArray(value)) {
    const items = value.map((item) => swap(item, from, to));
    return CASE_LISTS.has(field) ? items.map((item) => renamed(item, from, to)) : items;
  }
  if (typeof value === "object" && value !== null) {
    return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, swap(child, from, to, key)]));
  }
  if (typeof value !== "string" || !PLACE_FIELDS.has(field)) return value;
  return value.replaceAll(new RegExp(`(proof(?:\\[\\d*\\])?\\.)${from}\\b`, "g"), `$1${to}`);
}

/** Playbook content as tools write it, under the name stored playbooks use. */
export function withStoredCaseNames<T extends object>(value: T): T {
  return swap(value, "site", "host") as T;
}

/** Playbook content as it is stored, under the name tools use. */
export function withToolCaseNames<T extends object>(value: T): T {
  return swap(value, "host", "site") as T;
}

/** The arguments of a playbook tool under the name stored playbooks use. */
export function storedCaseArgs(tool: string, args: Record<string, unknown>): Record<string, unknown> {
  return PLAYBOOK_TOOLS.has(tool) ? withStoredCaseNames(args) : args;
}

/** What a playbook tool answers, a result or an error, under the name tools use. */
export function toolCaseOutcome<T extends object>(tool: string, outcome: T): T {
  return PLAYBOOK_TOOLS.has(tool) ? withToolCaseNames(outcome) : outcome;
}

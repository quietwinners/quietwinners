// The site a playbook's case is about. Tools call it `site`, as every other tool does; stored
// playbooks, in files and hosted, keep it as `host`. The two are swapped here, around the call, so
// neither the stored text nor the code that reads it has to change. Only the name of the field
// changes: what an author wrote is never touched, even where it reads like the name of a field.

const PLAYBOOK_TOOLS: ReadonlySet<string> = new Set([
  "get_playbook",
  "get_my_playbooks",
  "save_my_playbook",
  "update_my_playbook",
  "verify_my_playbook",
]);
const CASE_LISTS: ReadonlySet<string> = new Set(["proof", "set_proof", "append_proof", "update_proof"]);
/** What an entry of a report says about the place its `path` names. */
const REPORT_TEXTS: readonly string[] = ["path", "problem", "message", "detail"];
/** The field in a path, such as `content.proof[0].host` or `patch.set_proof[1].host`. */
const PLACE = /((?<![A-Za-z0-9-])(?:(?:set|append|update)_)?proof(?:\[\d*\])?\.)host\b/g;

type Json = Record<string, unknown>;

/** A plain object. Anything else, such as a date from a database row, passes through as it is. */
function isRecord(value: unknown): value is Json {
  if (typeof value !== "object" || value === null) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/** Renames the field in the items of every list of cases, wherever in the value it sits. */
function renameField(value: unknown, from: string, to: string, list = ""): unknown {
  if (Array.isArray(value)) {
    const items = value.map((item) => renameField(item, from, to));
    if (!CASE_LISTS.has(list)) return items;
    // One that already has the other name keeps both, so a check still sees the field it does not know
    return items.map((item) =>
      isRecord(item) && !(to in item)
        ? Object.fromEntries(Object.entries(item).map(([key, child]) => [key === from ? to : key, child]))
        : item,
    );
  }
  if (!isRecord(value)) return value;
  return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, renameField(child, from, to, key)]));
}

/**
 * Names the field the tools' way in what a reply reports about a place: the texts of an entry that has
 * a `path`, and the message of an error. Playbook content has neither.
 */
function renamePlaces(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(renamePlaces);
  if (!isRecord(value)) return value;
  const texts = typeof value.path === "string" ? REPORT_TEXTS : typeof value.code === "string" ? ["message"] : [];
  return Object.fromEntries(
    Object.entries(value).map(([key, child]) => [
      key,
      typeof child === "string" && texts.includes(key) ? child.replaceAll(PLACE, "$1site") : renamePlaces(child),
    ]),
  );
}

/** Playbook content as tools write it, under the name stored playbooks use. */
export function withStoredCaseNames<T extends object>(value: T): T {
  return renameField(value, "site", "host") as T;
}

/** Playbook content as it is stored, or a reply about it, under the name tools use. */
export function withToolCaseNames<T extends object>(value: T): T {
  return renamePlaces(renameField(value, "host", "site")) as T;
}

/** The arguments of a playbook tool under the name stored playbooks use. */
export function storedCaseArgs(tool: string, args: Record<string, unknown>): Record<string, unknown> {
  return PLAYBOOK_TOOLS.has(tool) ? withStoredCaseNames(args) : args;
}

/** What a playbook tool answers, a result or an error, under the name tools use. */
export function toolCaseOutcome<T extends object>(tool: string, outcome: T): T {
  return PLAYBOOK_TOOLS.has(tool) ? withToolCaseNames(outcome) : outcome;
}

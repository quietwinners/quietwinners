// A playbook written in English has no em dash in its own words. This finds the ones that are left, for a reminder.
import type { PlaybookValidationIssue } from "./types.js";

const EM_DASH = "\u2014";
const CODE_RE = /```[\s\S]*?```|`[^`\n]+`/g;
/** The name of a case is written the way its owner writes it. */
const CASE_NAME_RE = /^content\.proof\[\d+\]\.subject$/;
/** Everyday words of English that other languages in Latin script do not have. */
const ENGLISH_WORD_RE =
  /\b(?:the|and|with|that|your|you|from|when|which|without|instead|before|after|into|their|this|only|by)\b/i;
const LETTER_RE = /\p{L}/gu;
const OTHER_SCRIPT_RE = /(?!\p{Script=Latin})\p{L}/gu;

/**
 * Goes by the title and the summary, which are always in the language of the entry: its quotes and examples may not be.
 * A name or a sign from another script, such as a Greek letter, does not make it another language.
 */
function isInEnglish(title: string | undefined, summary: string | undefined): boolean {
  const opening = `${title ?? ""} ${summary ?? ""}`;
  const count = (letters: RegExp) => opening.match(letters)?.length ?? 0;
  return ENGLISH_WORD_RE.test(opening) && count(OTHER_SCRIPT_RE) * 10 < count(LETTER_RE);
}

/**
 * Names every field of an entry in English that has an em dash, or null when there is none. `statements` is what the
 * entry says itself, so without its quotes and sources. A lone dash in a table cell says that there is no value.
 */
export function emDashReminder(
  title: string | undefined,
  summary: string | undefined,
  statements: ReadonlyArray<{ path: string; text: string }>,
): PlaybookValidationIssue | null {
  if (!isInEnglish(title, summary)) return null;
  const places: Array<{ path: string; count: number }> = [];
  for (const { path, text } of statements) {
    if (CASE_NAME_RE.test(path) || text.trim() === EM_DASH) continue;
    const count = text.replace(CODE_RE, " ").split(EM_DASH).length - 1;
    if (count > 0) places.push({ path, count });
  }
  if (places.length === 0) return null;
  const named = places.map(({ path, count }) => (count > 1 ? `${path} (${count})` : path)).join(", ");
  return {
    severity: "warning",
    code: "EM_DASHES",
    path: places[0]!.path,
    message: `Em dashes in the entry's own words: ${named}. Write none in English: put a comma, a colon, parentheses or two sentences instead, and keep the meaning. Words that are not yours (quotes, names, copy a case really used) and ranges such as 2025\u20132026 stay as they are.`,
  };
}

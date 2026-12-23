// Cutting and cleaning text that came from a page before it is stored.

const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

/** Text a database takes: no null characters and no half of a character pair. */
export const storable = (text: string): string => text.replaceAll("\u0000", "").replace(LONE_SURROGATE, "");

/** The first `max` characters, without cutting a character pair in half. */
export function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  const head = text.slice(0, max);
  return /[\uD800-\uDBFF]$/.test(head) ? head.slice(0, -1) : head;
}

/** The text, or as much of its start as `max` characters hold together with an ellipsis. */
export const shorten = (text: string, max: number): string =>
  text.length <= max ? text : `${clip(text, max - 1).trimEnd()}\u2026`;

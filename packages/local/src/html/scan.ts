// Strict O(n) ASCII case-insensitive HTML/XML scanning helpers that never shift UTF-16 indices.

export function asciiLowerCode(code: number): number {
  return code >= 65 && code <= 90 ? code + 32 : code;
}

export function isTagBoundary(text: string, idx: number): boolean {
  if (idx >= text.length) return true;
  const ch = text.charCodeAt(idx);
  return ch <= 32 || ch === 62 /* > */ || ch === 47 /* / */;
}

export function matchesAsciiCI(text: string, pos: number, lowerAsciiNeedle: string): boolean {
  const nLen = lowerAsciiNeedle.length;
  if (pos < 0 || pos + nLen > text.length) return false;
  for (let i = 0; i < nLen; i += 1) {
    if (asciiLowerCode(text.charCodeAt(pos + i)) !== lowerAsciiNeedle.charCodeAt(i)) {
      return false;
    }
  }
  return true;
}

/**
 * Finds the next opening tag `<tagName` (ASCII case-insensitive) with a valid tag boundary,
 * skipping HTML comments. Returns the exact UTF-16 index in `text` (never uses `toLowerCase()`).
 */
export function indexOfOpenTagAsciiCI(
  text: string,
  lowerTagName: string,
  fromIndex = 0,
): number {
  const len = text.length;
  const nameLen = lowerTagName.length;
  let pos = fromIndex;
  while (pos < len) {
    const lt = text.indexOf("<", pos);
    if (lt < 0) return -1;
    if (text.startsWith("<!--", lt)) {
      const endComment = text.indexOf("-->", lt + 4);
      if (endComment < 0) return -1;
      pos = endComment + 3;
      continue;
    }
    if (matchesAsciiCI(text, lt + 1, lowerTagName) && isTagBoundary(text, lt + 1 + nameLen)) {
      return lt;
    }
    pos = lt + 1;
  }
  return -1;
}

/**
 * Finds the next closing tag `</tagName` (ASCII case-insensitive) with a valid tag boundary.
 * Returns the exact UTF-16 index of `<` in `text`.
 */
export function findClosingTagAsciiCI(
  text: string,
  lowerTagName: string,
  fromIndex = 0,
): number {
  const len = text.length;
  const nameLen = lowerTagName.length;
  let pos = fromIndex;
  while (pos < len) {
    const close = text.indexOf("</", pos);
    if (close < 0) return -1;
    if (matchesAsciiCI(text, close + 2, lowerTagName) && isTagBoundary(text, close + 2 + nameLen)) {
      return close;
    }
    pos = close + 2;
  }
  return -1;
}

/**
 * Parses HTML/XML tag attributes from the slice between `<tagName` and `>` in strict linear time.
 * Attribute names are ASCII-lowercased; the first occurrence of an attribute name wins.
 */
export function parseTagAttributes(rawAttrs: string): Map<string, string> {
  const attrs = new Map<string, string>();
  const len = rawAttrs.length;
  let i = 0;

  while (i < len) {
    // Skip whitespace and stray slashes.
    while (i < len && (rawAttrs.charCodeAt(i) <= 32 || rawAttrs.charCodeAt(i) === 47)) {
      i += 1;
    }
    if (i >= len) break;

    // Read attribute name.
    let name = "";
    while (i < len) {
      const ch = rawAttrs.charCodeAt(i);
      if (ch <= 32 || ch === 61 /* = */ || ch === 47 /* / */ || ch === 62 /* > */) break;
      name += String.fromCharCode(asciiLowerCode(ch));
      i += 1;
    }
    if (!name) {
      i += 1;
      continue;
    }

    // Skip whitespace before optional `=`.
    while (i < len && rawAttrs.charCodeAt(i) <= 32) i += 1;

    let value = "";
    if (i < len && rawAttrs.charCodeAt(i) === 61 /* = */) {
      i += 1;
      while (i < len && rawAttrs.charCodeAt(i) <= 32) i += 1;
      if (i < len) {
        const quote = rawAttrs.charCodeAt(i);
        if (quote === 34 /* " */ || quote === 39 /* ' */) {
          i += 1;
          const start = i;
          const endQuote = rawAttrs.indexOf(quote === 34 ? '"' : "'", i);
          if (endQuote < 0) {
            value = rawAttrs.slice(start);
            i = len;
          } else {
            value = rawAttrs.slice(start, endQuote);
            i = endQuote + 1;
          }
        } else {
          const start = i;
          while (i < len && rawAttrs.charCodeAt(i) > 32 && rawAttrs.charCodeAt(i) !== 62) {
            i += 1;
          }
          value = rawAttrs.slice(start, i);
        }
      }
    }

    if (!attrs.has(name)) {
      attrs.set(name, value);
    }
  }

  return attrs;
}

/**
 * Extracts the inner text of the first `<tagName>...</tagName>` element in strict linear time.
 */
export function extractFirstElementText(text: string, lowerTagName: string): string | null {
  const open = indexOfOpenTagAsciiCI(text, lowerTagName, 0);
  if (open < 0) return null;
  const gt = text.indexOf(">", open + 1 + lowerTagName.length);
  if (gt < 0) return null;
  if (gt > open + 1 && text.charCodeAt(gt - 1) === 47 /* / */) return "";
  const close = findClosingTagAsciiCI(text, lowerTagName, gt + 1);
  if (close < 0) return null;
  return text.slice(gt + 1, close);
}

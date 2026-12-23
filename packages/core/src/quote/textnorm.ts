// Typography-level normalization and Markdown marker folding for verbatim quote matching.
// Runs in strict O(n) linear time and maps every normalized character back to exact UTF-16 offsets.

const QUOTE_TRANSLATE: Readonly<Record<string, string>> = {
  "\u201c": '"',
  "\u201d": '"',
  "\u201e": '"',
  "\u201f": '"',
  "\u2018": "'",
  "\u2019": "'",
  "\u201a": "'",
  "\u201b": "'",
  "\u2013": "-",
  "\u2014": "-",
  "\u2015": "-",
  "\u2212": "-",
  "\u2026": "...",
  "\u00a0": " ",
};

/** Ellipsis markers that may join non-contiguous passages in a quote. */
export const ELLIPSIS_MARKS: readonly string[] = ["...", "[...]", "[…]", "…"];

function translateTypography(input: string): string {
  let out = "";
  for (const ch of input) {
    out += QUOTE_TRANSLATE[ch] ?? ch;
  }
  return out;
}

const WHITESPACE_RE = /^\s$/;

/** Typography normalization: NFKC, curly quotes/dashes/ellipsis/NBSP folding, single-space collapse, lowercase. */
export function normText(text: string): string {
  const folded = translateTypography(text.normalize("NFKC"));
  return folded.trim().replace(/\s+/g, " ").toLowerCase();
}

export interface NormOffsetsResult {
  readonly text: string;
  /** Starting UTF-16 offset in the original string for each normalized UTF-16 code unit. */
  readonly offsets: readonly number[];
  /** Exclusive ending UTF-16 offset in the original string so surrogate pairs (emoji) are never split. */
  readonly endOffsets: readonly number[];
}

/**
 * Normalizes code points while tracking the exact original UTF-16 `[start, end)` span of each
 * output character.
 */
export function normWithOffsets(text: string): NormOffsetsResult {
  const out: string[] = [];
  const offsets: number[] = [];
  const endOffsets: number[] = [];
  let pendingSpace = false;

  let pos = 0;
  for (const char of text) {
    const charEnd = pos + char.length;
    const expanded = translateTypography(char.normalize("NFKC")).toLowerCase();
    for (let i = 0; i < expanded.length; i += 1) {
      const piece = expanded[i]!;
      if (WHITESPACE_RE.test(piece)) {
        pendingSpace = out.length > 0;
        continue;
      }
      if (pendingSpace) {
        out.push(" ");
        offsets.push(pos);
        endOffsets.push(charEnd);
        pendingSpace = false;
      }
      out.push(piece);
      offsets.push(pos);
      endOffsets.push(charEnd);
    }
    pos = charEnd;
  }
  return { text: out.join(""), offsets, endOffsets };
}

// Paired Markdown inline decorations and links (quantifiers capped for O(n) safety on adversarial inputs).
const DECORATION_RE = /(\*\*|__|`)(\S(?:[^\n]{0,200}?\S)?)\1/gd;
const MD_LINK_RE = /(?<!!)\[([^\]\n]{1,300})\]\([^\s)]{1,2048}\)/gd;

function isSpaceOrTab(code: number): boolean {
  return code === 32 || code === 9;
}

/**
 * Marks line-leading Markdown block prefixes (`#` headings, unordered list bullets `- `, `* `,
 * `+ `, `• `, and blockquote `> ` prefixes) as removed in a single O(n) pass. Preserves `\n`
 * between lines so adjacent list items and headings remain separated by whitespace.
 */
function markLineBlockMarkers(text: string, removed: Uint8Array): void {
  const len = text.length;
  let lineStart = 0;

  while (lineStart < len) {
    let lineEnd = text.indexOf("\n", lineStart);
    if (lineEnd < 0) lineEnd = len;
    const contentEnd = lineEnd > lineStart && text.charCodeAt(lineEnd - 1) === 13 ? lineEnd - 1 : lineEnd;

    let p = lineStart;
    while (p < contentEnd && isSpaceOrTab(text.charCodeAt(p))) p += 1;

    // Nested blockquote markers (`> ` or `>`).
    while (p < contentEnd && text.charCodeAt(p) === 62 /* > */) {
      removed[p] = 1;
      p += 1;
      if (p < contentEnd && isSpaceOrTab(text.charCodeAt(p))) {
        removed[p] = 1;
        p += 1;
      }
      while (p < contentEnd && isSpaceOrTab(text.charCodeAt(p))) p += 1;
    }

    // ATX heading prefix: 1..6 `#` followed by space/tab or end of line (never `#1` without space).
    if (p < contentEnd && text.charCodeAt(p) === 35 /* # */) {
      let hashes = p;
      while (hashes < contentEnd && hashes - p < 6 && text.charCodeAt(hashes) === 35) hashes += 1;
      if (hashes === contentEnd || isSpaceOrTab(text.charCodeAt(hashes))) {
        let after = hashes;
        while (after < contentEnd && isSpaceOrTab(text.charCodeAt(after))) after += 1;
        for (let i = p; i < after; i += 1) removed[i] = 1;
        // Strip optional closing ATX hashes (` ###`) at the end of a heading line.
        let tail = contentEnd;
        while (tail > after && isSpaceOrTab(text.charCodeAt(tail - 1))) tail -= 1;
        let hashTail = tail;
        while (hashTail > after && text.charCodeAt(hashTail - 1) === 35) hashTail -= 1;
        if (hashTail < tail && hashTail > after && isSpaceOrTab(text.charCodeAt(hashTail - 1))) {
          let beforeHashTail = hashTail;
          while (beforeHashTail > after && isSpaceOrTab(text.charCodeAt(beforeHashTail - 1))) {
            beforeHashTail -= 1;
          }
          for (let i = beforeHashTail; i < contentEnd; i += 1) removed[i] = 1;
        }
      }
    } else if (p < contentEnd) {
      // Unordered list marker (`- `, `* `, `+ `, `• `): marker followed by >= 1 space/tab.
      const ch = text.charCodeAt(p);
      const isBullet = ch === 45 /* - */ || ch === 42 /* * */ || ch === 43 /* + */ || ch === 0x2022 /* • */;
      if (isBullet && p + 1 < contentEnd && isSpaceOrTab(text.charCodeAt(p + 1))) {
        let after = p + 1;
        while (after < contentEnd && isSpaceOrTab(text.charCodeAt(after))) after += 1;
        for (let i = p; i < after; i += 1) removed[i] = 1;
      }
    }

    lineStart = lineEnd + 1;
  }
}

/** A text without its Markdown markers, and the UTF-16 index each remaining unit had in it. */
export interface UnmarkedText {
  readonly text: string;
  readonly indices: readonly number[];
}

/**
 * Drops paired Markdown inline decorations (`**`, `__`, `` ` ``), Markdown link URLs, and
 * line-leading Markdown block markers (`#`, `- `, `* `, `+ `, `• `, `> `). Every other character
 * stays as it is.
 */
export function withoutMarkdown(text: string): UnmarkedText {
  const removed = new Uint8Array(text.length);

  markLineBlockMarkers(text, removed);

  DECORATION_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = DECORATION_RE.exec(text)) !== null) {
    const indices = match.indices;
    if (!indices || !indices[0] || !indices[2]) continue;
    const [fullStart, fullEnd] = indices[0];
    const [innerStart, innerEnd] = indices[2];
    for (let i = fullStart; i < innerStart; i += 1) removed[i] = 1;
    for (let i = innerEnd; i < fullEnd; i += 1) removed[i] = 1;
  }

  MD_LINK_RE.lastIndex = 0;
  while ((match = MD_LINK_RE.exec(text)) !== null) {
    const indices = match.indices;
    if (!indices || !indices[0] || !indices[1]) continue;
    const [fullStart, fullEnd] = indices[0];
    const [, labelEnd] = indices[1];
    removed[fullStart] = 1;
    for (let i = labelEnd; i < fullEnd; i += 1) removed[i] = 1;
  }

  const keptIndices: number[] = [];
  const keptChars: string[] = [];
  for (let i = 0; i < text.length; i += 1) {
    if (!removed[i]) {
      keptIndices.push(i);
      keptChars.push(text[i]!);
    }
  }
  return { text: keptChars.join(""), indices: keptIndices };
}

/**
 * Strips Markdown markers before typography normalization, keeping exact UTF-16 offsets back into
 * the original page text.
 */
export function sourceWithOffsets(text: string): NormOffsetsResult {
  const { text: unmarked, indices } = withoutMarkdown(text);
  const normalized = normWithOffsets(unmarked);
  const mappedStart = normalized.offsets.map((idx) => indices[idx]!);
  const mappedEnd = normalized.endOffsets.map((endIdx) => indices[endIdx - 1]! + 1);
  return {
    text: normalized.text,
    offsets: mappedStart,
    endOffsets: mappedEnd,
  };
}

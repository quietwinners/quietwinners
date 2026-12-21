// Verbatim quote locating against page text with typography folding, Markdown marker stripping,
// and ordered multi-segment ellipsis matching.
import {
  ELLIPSIS_MARKS,
  type NormOffsetsResult,
  normWithOffsets,
  sourceWithOffsets,
} from "./textnorm.js";

export interface QuoteMatch {
  /** Exact verbatim substring(s) from the source page text. */
  readonly text: string;
  /** UTF-16 starting offset of the first matched span in the source page text. */
  readonly start: number;
}

export interface FindQuoteOptions {
  /** Split ellipsis-joined quotes and verify each segment in order (defaults to true). */
  readonly splitEllipsis?: boolean;
  /** Precomputed `sourceWithOffsets(text)` to reuse across multiple quotes on the same page. */
  readonly preparedHaystack?: NormOffsetsResult;
}

const EDGE_MARKS_RE = /^[ "']+|[ "']+$/g;
const ELLIPSIS_SPLIT_RE = /\s*(?:\[\.\.\.\]|\[…\]|\.\.\.|…)\s*/g;
const MAX_ELLIPSIS_SEGMENTS = 8;
const MIN_MULTI_SEGMENT_CHARS = 2;
const MIN_MULTI_TOTAL_CHARS = 6;
const MAX_CONTIGUOUS_SLICE_CHARS = 1200;

/** Normalizes a quote for matching and trims surrounding spaces and quotation marks. */
export function needle(quote: string): string {
  const { text } = normWithOffsets(quote.normalize("NFC"));
  return text.replace(EDGE_MARKS_RE, "");
}

function markdownFoldedNeedle(quote: string): string {
  const { text } = sourceWithOffsets(quote.normalize("NFC"));
  return text.replace(EDGE_MARKS_RE, "");
}

/** Returns true when the quote contains an ellipsis marker that may join non-contiguous passages. */
export function hasEllipsis(quote: string): boolean {
  return ELLIPSIS_MARKS.some((mark) => quote.includes(mark));
}

/** Splits an ellipsis-joined quote into non-empty normalized segments. */
export function splitEllipsisSegments(quote: string): string[] {
  const rawParts = quote.normalize("NFC").split(ELLIPSIS_SPLIT_RE);
  const segments: string[] = [];
  for (const part of rawParts) {
    const clean = markdownFoldedNeedle(part) || needle(part);
    if (clean) segments.push(clean);
  }
  return segments;
}

function matchExactContiguous(
  text: string,
  haystack: NormOffsetsResult,
  target: string,
): QuoteMatch | null {
  if (!target) return null;
  const at = haystack.text.indexOf(target);
  if (at < 0) return null;
  const start = haystack.offsets[at]!;
  const end = haystack.endOffsets[at + target.length - 1]!;
  return {
    text: text.slice(start, end),
    start,
  };
}

/**
 * Locates `quote` inside NFC-normalized page `text`, returning the verbatim span and start offset
 * or `null` when absent.
 */
export function findQuote(
  text: string,
  quote: string,
  options: FindQuoteOptions = {},
): QuoteMatch | null {
  const target = needle(quote);
  if (!target) return null;
  if (hasEllipsis(quote) && splitEllipsisSegments(quote).length === 0) return null;

  const haystack = options.preparedHaystack ?? sourceWithOffsets(text);

  // 1. Direct contiguous match (handles literal ellipses on the page too).
  const direct = matchExactContiguous(text, haystack, target);
  if (direct) return direct;

  // 2. If the quote itself includes Markdown formatting (e.g. `- Bullet` or `**bold**`), fold it.
  const foldedTarget = markdownFoldedNeedle(quote);
  if (foldedTarget && foldedTarget !== target) {
    const folded = matchExactContiguous(text, haystack, foldedTarget);
    if (folded) return folded;
  }

  // 3. Ellipsis-split ordered match: every segment must appear verbatim and in document order.
  if (options.splitEllipsis !== false && hasEllipsis(quote)) {
    const segments = splitEllipsisSegments(quote);
    if (segments.length === 0 || segments.length > MAX_ELLIPSIS_SEGMENTS) return null;
    if (segments.length === 1) {
      return matchExactContiguous(text, haystack, segments[0]!);
    }
    const totalChars = segments.reduce((sum, seg) => sum + seg.length, 0);
    if (totalChars < MIN_MULTI_TOTAL_CHARS) return null;
    if (segments.some((seg) => seg.length < MIN_MULTI_SEGMENT_CHARS)) return null;

    let cursor = 0;
    const spans: Array<{ start: number; end: number }> = [];
    for (const seg of segments) {
      const at = haystack.text.indexOf(seg, cursor);
      if (at < 0) return null;
      const start = haystack.offsets[at]!;
      const end = haystack.endOffsets[at + seg.length - 1]!;
      spans.push({ start, end });
      cursor = at + seg.length;
    }

    const firstStart = spans[0]!.start;
    const lastEnd = spans[spans.length - 1]!.end;
    const matchedText =
      lastEnd - firstStart <= MAX_CONTIGUOUS_SLICE_CHARS
        ? text.slice(firstStart, lastEnd)
        : spans.map((s) => text.slice(s.start, s.end)).join(" ... ");
    return {
      text: matchedText,
      start: firstStart,
    };
  }

  return null;
}

// Locates a quote on a page, and when the wording differs, finds the passage it was most likely
// copied from, so the caller can offer the exact page text instead of asking for another retype.
import { findQuote, needle, splitEllipsisSegments } from "./match.js";
import { type NormOffsetsResult, normWithOffsets, sourceWithOffsets } from "./textnorm.js";

interface Token {
  readonly value: string;
  /** Span in the normalized text. */
  readonly start: number;
  readonly end: number;
}

/** A page prepared once and reused for every quote that cites it. */
export interface QuotablePage {
  readonly text: string;
  readonly haystack: NormOffsetsResult;
  /** Built on first use: only quotes that fail the exact match need it. */
  words?: { readonly tokens: readonly Token[]; readonly positions: ReadonlyMap<string, readonly number[]> };
}

export interface LocatedQuote {
  /** `exact`: same characters up to typography. `same_words`: only punctuation or spacing differs. */
  readonly kind: "exact" | "same_words";
  /** The page's own wording. */
  readonly text: string;
  /** UTF-16 offset of the passage in the page text. */
  readonly start: number;
}

export interface ClosestPassage {
  /** The page's own wording, without Markdown markers. */
  readonly text: string;
  /** One line per place where the quote and the page differ. */
  readonly differences: readonly string[];
}

// Numbers keep their sign, currency and percent, and CJK text is compared character by character.
// Everything else that is not a letter, a digit or a math sign counts as punctuation.
const TOKEN_RE =
  /(?<![\p{L}\p{N}])[-+]?[$€£¥₩₹]?\d+(?:[.,]\d+)*%?|[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]|[\p{L}\p{M}\p{N}]+(?:'[\p{L}\p{M}]+)*|[$€£¥₩₹%<>=≤≥≈~±×÷+]/gu;
const CJK_RE = /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]$/u;

/** Alignment cost grows with the square of the quote, and nobody quotes a thousand words. */
const MAX_ALIGNED_TOKENS = 1_000;
/** Words this frequent say nothing about where a passage is. */
const COMMON_WORD_HITS = 400;
const MAX_CANDIDATES = 4;
/** Below these, the passage is a different sentence and offering it would invite a wrong swap. */
const MIN_SHARED_RUN = 3;
const MIN_SHARED_PART = 0.5;
const MAX_DIFFERENCES = 5;

const MATCH = 3;
const MISMATCH = -1;
const GAP = -1;

export function quotablePage(text: string): QuotablePage {
  const nfc = text.normalize("NFC");
  return { text: nfc, haystack: sourceWithOffsets(nfc) };
}

function tokenize(normalized: string): Token[] {
  return Array.from(normalized.matchAll(TOKEN_RE), (m) => ({
    value: m[0],
    start: m.index,
    end: m.index + m[0].length,
  }));
}

function wordsOf(page: QuotablePage): NonNullable<QuotablePage["words"]> {
  if (!page.words) {
    const tokens = tokenize(page.haystack.text);
    const positions = new Map<string, number[]>();
    tokens.forEach((token, index) => {
      const list = positions.get(token.value);
      if (list) list.push(index);
      else positions.set(token.value, [index]);
    });
    page.words = { tokens, positions };
  }
  return page.words;
}

/** Original characters behind a normalized span: Markdown markers dropped, whitespace collapsed. */
function originalText(text: string, norm: NormOffsetsResult, from: number, to: number): string {
  let out = "";
  let last = -1;
  for (let i = from; i < to; i += 1) {
    if (norm.text[i] === " ") {
      out += " ";
      continue;
    }
    const start = norm.offsets[i]!;
    if (start !== last) out += text.slice(start, norm.endOffsets[i]!);
    last = start;
  }
  return out.trim();
}

/** The page's wording for a run of its tokens, with the closing full stop when one follows. */
function passageText(page: QuotablePage, first: number, last: number): string {
  const { tokens } = wordsOf(page);
  let end = tokens[last]!.end;
  while (/[.!?\u3002\uff01\uff1f]/.test(page.haystack.text[end] ?? "")) end += 1;
  return originalText(page.text, page.haystack, tokens[first]!.start, end);
}

/** Start of a run of page tokens equal to all of `wanted`, not before `from` in the normalized text, or -1. */
function findRun(page: QuotablePage, wanted: readonly Token[], from = 0): number {
  const { tokens, positions } = wordsOf(page);
  let rarest = 0;
  for (let i = 0; i < wanted.length; i += 1) {
    const hits = positions.get(wanted[i]!.value);
    if (!hits) return -1;
    if (hits.length < positions.get(wanted[rarest]!.value)!.length) rarest = i;
  }
  for (const hit of positions.get(wanted[rarest]!.value)!) {
    const start = hit - rarest;
    if (start < 0 || start + wanted.length > tokens.length || tokens[start]!.start < from) continue;
    if (wanted.every((token, i) => tokens[start + i]!.value === token.value)) return start;
  }
  return -1;
}

/** Finds `quote` on the page. A quote that differs only in punctuation or spacing counts as found. */
export function locateQuote(page: QuotablePage, quote: string): LocatedQuote | null {
  const exact = findQuote(page.text, quote, { preparedHaystack: page.haystack });
  if (exact) return { kind: "exact", text: exact.text, start: exact.start };
  const wanted = tokenize(normWithOffsets(quote.normalize("NFC")).text);
  if (wanted.length === 0) return null;
  const start = findRun(page, wanted);
  if (start < 0) return null;
  return {
    kind: "same_words",
    text: passageText(page, start, start + wanted.length - 1),
    start: page.haystack.offsets[wordsOf(page).tokens[start]!.start]!,
  };
}

/** Words quoted from a longer text, as that text has them, and whether it goes on before and after them. */
export interface Passage {
  readonly text: string;
  readonly before: boolean;
  readonly after: boolean;
}

/** From and to, in the normalized text of a page. */
type Span = readonly [number, number];

/** Ends as a sentence does. */
const CLOSED_RE = /[.!?\u3002\uff01\uff1f]$/;

/** Something is said in it. An ellipsis stands for words that are not there. */
const SAYS_SOMETHING = /[\p{L}\p{N}\u2026]/u;

/** A letter or digit of a script that puts spaces between its words. */
const WORD_CHAR = /[\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}\p{N}]/u;

/** Whether a cut here goes through a word, or through a number such as 1,200. */
const cutsWord = (text: string, at: number): boolean =>
  (WORD_CHAR.test(text.charAt(at - 1)) && WORD_CHAR.test(text.charAt(at))) ||
  (/\p{N}[.,]?$/u.test(text.slice(Math.max(0, at - 2), at)) && /^[.,]?\p{N}/u.test(text.slice(at, at + 2)));

/** Where the page has these words letter by letter, the first time after `from`. */
function findLetters(page: QuotablePage, wanted: string, from: number): Span | null {
  const { text } = page.haystack;
  for (let at = wanted ? text.indexOf(wanted, from) : -1; at >= 0; at = text.indexOf(wanted, at + 1)) {
    if (!cutsWord(text, at) && !cutsWord(text, at + wanted.length)) return [at, at + wanted.length];
  }
  return null;
}

/** The same, or else word by word, where only punctuation and spacing differ. */
function findSpan(page: QuotablePage, wanted: string, from: number): Span | null {
  const letters = findLetters(page, wanted, from);
  if (letters) return letters;
  const words = tokenize(wanted);
  const first = words.length ? findRun(page, words, from) : -1;
  if (first < 0) return null;
  const { tokens } = wordsOf(page);
  let end = tokens[first + words.length - 1]!.end;
  if (CLOSED_RE.test(wanted)) while (CLOSED_RE.test(page.haystack.text.charAt(end))) end += 1;
  return [tokens[first]!.start, end];
}

/** Where the page has the words of one quote, with a place of its own for each part an ellipsis sets off. */
function spansOf(page: QuotablePage, words: string): Span[] | null {
  // An ellipsis can also be the author's own
  const asWritten = findLetters(page, needle(words), 0);
  if (asWritten) return [asWritten];
  const spans: Span[] = [];
  for (const part of splitEllipsisSegments(words)) {
    const span = findSpan(page, part, spans.at(-1)?.[1] ?? 0) ?? findSpan(page, part, 0);
    if (!span) return null;
    spans.push(span);
  }
  return spans.length ? spans : null;
}

/** The page's own words for a span, with its Markdown unless the span cuts through it. */
function wordsAt(page: QuotablePage, [from, to]: Span): string {
  const { text, offsets, endOffsets } = page.haystack;
  const asWritten = page.text.slice(offsets[from]!, endOffsets[to - 1]!);
  return sourceWithOffsets(asWritten).text === text.slice(from, to).trim()
    ? asWritten.trim()
    : originalText(page.text, page.haystack, from, to);
}

/**
 * The passage of a text that these words quote, or null when the text does not have them. Typography,
 * punctuation and spacing may differ: what comes back reads as the text does. Several quotes, and the parts
 * of one that an ellipsis sets off, become one passage in the order of the text, joined by an ellipsis.
 */
export function passageOf(text: string, words: string | readonly string[]): Passage | null {
  const page = quotablePage(text);
  const found: Span[] = [];
  for (const quote of typeof words === "string" ? [words] : words) {
    const spans = spansOf(page, quote);
    if (!spans) return null;
    found.push(...spans);
  }
  const spans: [number, number][] = [];
  for (const [from, to] of found.sort((a, b) => a[0] - b[0])) {
    const last = spans.at(-1);
    if (last && !SAYS_SOMETHING.test(page.haystack.text.slice(last[1], from))) last[1] = Math.max(last[1], to);
    else spans.push([from, to]);
  }
  const [first, last] = [spans[0], spans.at(-1)];
  if (!first || !last) return null;
  return {
    text: spans.map((span) => wordsAt(page, span)).join(" \u2026 "),
    before: SAYS_SOMETHING.test(page.text.slice(0, page.haystack.offsets[first[0]])),
    after: SAYS_SOMETHING.test(page.text.slice(page.haystack.endOffsets[last[1] - 1])),
  };
}

/** Page positions worth aligning against: where the quote's rarer words cluster on one diagonal. */
function candidateStarts(page: QuotablePage, wanted: readonly Token[]): number[] {
  const { positions } = wordsOf(page);
  const onPage = wanted
    .map((token, i) => ({ i, hits: positions.get(token.value) ?? [] }))
    .filter((entry) => entry.hits.length > 0)
    .sort((a, b) => a.hits.length - b.hits.length);
  const telling = onPage.filter((entry) => entry.hits.length <= COMMON_WORD_HITS);
  const width = Math.max(4, Math.ceil(wanted.length / 4));
  const votes = new Map<number, number>();
  for (const { i, hits } of telling.length > 0 ? telling : onPage.slice(0, 1)) {
    for (const hit of hits) {
      const bucket = Math.floor((hit - i) / width);
      votes.set(bucket, (votes.get(bucket) ?? 0) + 1);
    }
  }
  return [...votes]
    .sort((a, b) => b[1] - a[1] || a[0] - b[0])
    .slice(0, MAX_CANDIDATES)
    .map(([bucket]) => bucket * width);
}

type Step = readonly [quote: number | null, page: number | null];

/** Best local alignment (Smith–Waterman) of the quote against page tokens `from`..`to`. */
function align(
  wanted: readonly Token[],
  tokens: readonly Token[],
  from: number,
  to: number,
): { score: number; steps: Step[] } {
  const rows = wanted.length;
  const cols = to - from;
  const stride = cols + 1;
  const scores = new Int32Array((rows + 1) * stride);
  let best = 0;
  let at = 0;
  for (let i = 1; i <= rows; i += 1) {
    for (let j = 1; j <= cols; j += 1) {
      const same = wanted[i - 1]!.value === tokens[from + j - 1]!.value;
      const cell = i * stride + j;
      const value = Math.max(
        0,
        scores[cell - stride - 1]! + (same ? MATCH : MISMATCH),
        scores[cell - stride]! + GAP,
        scores[cell - 1]! + GAP,
      );
      scores[cell] = value;
      if (value > best) {
        best = value;
        at = cell;
      }
    }
  }
  const steps: Step[] = [];
  while (scores[at]! > 0) {
    const i = Math.floor(at / stride);
    const j = at % stride;
    const same = wanted[i - 1]!.value === tokens[from + j - 1]!.value;
    if (scores[at] === scores[at - stride - 1]! + (same ? MATCH : MISMATCH)) {
      steps.push([i - 1, from + j - 1]);
      at -= stride + 1;
    } else if (scores[at] === scores[at - stride]! + GAP) {
      steps.push([i - 1, null]);
      at -= stride;
    } else {
      steps.push([null, from + j - 1]);
      at -= 1;
    }
  }
  return { score: best, steps: steps.reverse() };
}

/** Adds the quote's unaligned first and last words, paired with the page words next to the passage. */
function withEdges(steps: readonly Step[], quoteTokens: number, pageTokens: number): Step[] {
  const [firstQuote, firstPage] = steps[0]!;
  const [lastQuote, lastPage] = steps[steps.length - 1]!;
  const before: Step[] = [];
  for (let k = 1; k <= firstQuote!; k += 1) {
    before.unshift([firstQuote! - k, firstPage! - k >= 0 ? firstPage! - k : null]);
  }
  const after: Step[] = [];
  for (let k = 1; lastQuote! + k < quoteTokens; k += 1) {
    after.push([lastQuote! + k, lastPage! + k < pageTokens ? lastPage! + k : null]);
  }
  return [...before, ...steps, ...after];
}

/**
 * The passage a quote was most likely copied from, or `null` when nothing on the page resembles it.
 * This only offers a passage: whether it is the right one, and whether it supports the claim, is
 * for the caller to judge.
 */
export function closestPassage(page: QuotablePage, quote: string): ClosestPassage | null {
  const nfcQuote = quote.normalize("NFC");
  const quoteNorm = normWithOffsets(nfcQuote);
  const wanted = tokenize(quoteNorm.text);
  if (wanted.length === 0 || wanted.length > MAX_ALIGNED_TOKENS) return null;
  const { tokens } = wordsOf(page);

  const margin = Math.max(6, Math.ceil(wanted.length / 2));
  let found: { score: number; steps: Step[] } | null = null;
  for (const start of candidateStarts(page, wanted)) {
    const from = Math.max(0, start - margin);
    const to = Math.min(tokens.length, start + wanted.length + 2 * margin);
    if (to <= from) continue;
    const next = align(wanted, tokens, from, to);
    if (next.steps.length > 0 && (!found || next.score > found.score)) found = next;
  }
  if (!found) return null;

  const same = ([q, p]: Step): boolean =>
    q !== null && p !== null && wanted[q]!.value === tokens[p]!.value;
  const weight = (token: Token): number => (CJK_RE.test(token.value) ? 0.5 : 1);
  let shared = 0;
  let run = 0;
  let longestRun = 0;
  for (const step of found.steps) {
    const gain = same(step) ? weight(wanted[step[0]!]!) : 0;
    shared += gain;
    run = gain > 0 ? run + gain : 0;
    longestRun = Math.max(longestRun, run);
  }
  const whole = wanted.reduce((sum, token) => sum + weight(token), 0);
  if (longestRun < Math.min(MIN_SHARED_RUN, whole) || shared < whole * MIN_SHARED_PART) return null;

  const steps = withEdges(found.steps, wanted.length, tokens.length);
  const pageSteps = steps.flatMap(([, p]) => (p === null ? [] : [p]));

  const quoteText = (a: number, b: number): string =>
    originalText(nfcQuote, quoteNorm, wanted[a]!.start, wanted[b]!.end);
  const pageText = (a: number, b: number): string =>
    originalText(page.text, page.haystack, tokens[a]!.start, tokens[b]!.end);
  const differences: string[] = [];
  let places = 0;
  for (let i = 0; i < steps.length; i += 1) {
    if (same(steps[i]!)) continue;
    let end = i;
    while (end + 1 < steps.length && !same(steps[end + 1]!)) end += 1;
    places += 1;
    if (places <= MAX_DIFFERENCES) {
      // One shared word on each side shows where the difference is.
      const around = steps.slice(Math.max(0, i - 1), end + 2);
      const q = around.flatMap(([a]) => (a === null ? [] : [a]));
      const p = around.flatMap(([, b]) => (b === null ? [] : [b]));
      const yours = q.length > 0 ? quoteText(q[0]!, q[q.length - 1]!) : "";
      const theirs = p.length > 0 ? pageText(p[0]!, p[p.length - 1]!) : "";
      differences.push(`you wrote "${yours}", the page says "${theirs}"`);
    }
    i = end;
  }
  if (places > MAX_DIFFERENCES) differences.push(`${places - MAX_DIFFERENCES} more places differ`);
  return {
    text: passageText(page, Math.min(...pageSteps), Math.max(...pageSteps)),
    differences,
  };
}

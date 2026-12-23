// Finds a quote on a page when nothing but the spacing differs. A price or a label is often split
// over several elements, and the space a reader sees between two of them is not in the text of the
// page: "2.9% + $0.30" reads "2.9% +$0.30" there.
import { findQuote, type QuoteMatch } from "./match.js";
import type { QuotablePage } from "./passage.js";
import { withoutMarkdown } from "./textnorm.js";

/** Where a quote stands on a page. */
export interface QuoteOnPage extends QuoteMatch {
  /** The page's text, given when only its spacing differs from the quote: the one to keep. Each space is written as one. */
  readonly wording?: string;
}

/** A text without its spacing, and the way back to where each run of characters was. */
export interface UnspacedText {
  readonly source: string;
  readonly text: string;
  /** Where each run starts in `source`, and in `text`. */
  readonly sourceStarts: readonly number[];
  readonly starts: readonly number[];
}

/** Everything but whitespace and the marks that take no room: soft hyphens, zero-width spaces, text direction. */
const RUN_RE = /[^\s\u00ad\u200b\u2060\p{Bidi_Control}]+/gu;
/** Whitespace that shows. The byte order mark counts as whitespace and takes no room either. */
const SPACE_RE = /[^\S\ufeff]/;
const NUMBER_RE = /\p{N}+(?:[.,]\p{N}+)*/gu;
const WORD_RE = /[\p{L}\p{N}]/u;
/** Quotation marks around a quote are not part of it. */
const EDGE_MARKS_RE =
  /^[\s"'\u201c-\u201f\u2018-\u201b]+|[\s"'\u201c-\u201f\u2018-\u201b]+$/g;
/** Digits and a separator next to the passage are enough to see that a number goes on. */
const NUMBER_EDGE = 2;
/** Places tried for one quote. Only a page that repeats itself endlessly has more. */
const MAX_PLACES = 200;

function unspaced(source: string): UnspacedText {
  const sourceStarts: number[] = [];
  const starts: number[] = [];
  const runs: string[] = [];
  let length = 0;
  for (const match of source.matchAll(RUN_RE)) {
    sourceStarts.push(match.index);
    starts.push(length);
    runs.push(match[0]);
    length += match[0].length;
  }
  return { source, text: runs.join(""), sourceStarts, starts };
}

/** The run that holds position `at` of the text. */
function runAt({ starts }: UnspacedText, at: number): number {
  let low = 0;
  let high = starts.length - 1;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (starts[middle]! <= at) low = middle;
    else high = middle - 1;
  }
  return low;
}

/** Where the character at `at` is in the source. */
function sourceIndex(whole: UnspacedText, at: number): number {
  const run = runAt(whole, at);
  return whole.sourceStarts[run]! + at - whole.starts[run]!;
}

/** The characters `from`..`to` with the spacing they have in the source, each space written as one. */
function spaced(whole: UnspacedText, from = 0, to = whole.text.length): string {
  const { source, text, sourceStarts, starts } = whole;
  let out = "";
  for (let run = runAt(whole, from); run < starts.length && starts[run]! < to; run += 1) {
    const start = starts[run]!;
    if (out) {
      const before = sourceStarts[run - 1]! + start - starts[run - 1]!;
      if (SPACE_RE.test(source.slice(before, sourceStarts[run]))) out += " ";
    }
    out += text.slice(Math.max(from, start), Math.min(to, starts[run + 1] ?? text.length));
  }
  return out;
}

/** The numbers that touch `from`..`to`, whole, one after the other. */
function numbersIn(text: string, from = 0, to = text.length): string {
  return Array.from(text.matchAll(NUMBER_RE))
    .filter((match) => match.index < to && match.index + match[0].length > from)
    .map((match) => match[0])
    .join(" ");
}

/**
 * The page's text for the characters `from`..`to`, or `null` when they read as other numbers than
 * the quote's: without its space "5 10" would be 510, and "10 users" is not in "510users".
 */
function passageWithNumbers(page: UnspacedText, from: number, to: number, numbers: string): string | null {
  const passage = spaced(page, from, to);
  const around = spaced(page, Math.max(0, from - NUMBER_EDGE), to + NUMBER_EDGE);
  const start = around.length - spaced(page, from, to + NUMBER_EDGE).length;
  return numbersIn(around, start, start + passage.length) === numbers ? passage : null;
}

/** The quote as it was sent, then without the marks around it, then without Markdown markers. */
function readingsOf(quote: string): string[] {
  const bare = quote.replace(EDGE_MARKS_RE, "");
  return [...new Set([quote, bare, withoutMarkdown(bare).text])];
}

/**
 * Finds a quote that has every character of a passage and differs from it in spacing alone. Letters
 * count with their case and marks as they are written, and numbers have to stay the same numbers.
 */
function findRespaced(page: QuotablePage, quote: string): QuoteOnPage | null {
  // The text as it is comes second: a price that starts a line with "+ " looks like a list item
  if (!page.unspaced) {
    const { text, indices } = withoutMarkdown(page.text);
    page.unspaced = [
      { ...unspaced(text), pageIndex: (at) => indices[at]! },
      { ...unspaced(page.text), pageIndex: (at) => at },
    ];
  }
  for (const reading of readingsOf(quote.normalize("NFC"))) {
    const wanted = unspaced(reading);
    if (!WORD_RE.test(wanted.text)) continue;
    const numbers = numbersIn(spaced(wanted));
    for (const text of page.unspaced) {
      let at = text.text.indexOf(wanted.text);
      for (let place = 0; at >= 0 && place < MAX_PLACES; place += 1) {
        const end = at + wanted.text.length;
        const wording = passageWithNumbers(text, at, end, numbers);
        if (wording !== null) {
          const start = text.pageIndex(sourceIndex(text, at));
          const last = text.pageIndex(sourceIndex(text, end - 1));
          return { text: page.text.slice(start, last + 1), start, wording };
        }
        at = text.text.indexOf(wanted.text, at + 1);
      }
    }
  }
  return null;
}

/** Whether two texts are the same but for their spacing. Numbers have to read the same in both. */
export function sameButSpacing(a: string, b: string): boolean {
  const [one, other] = [unspaced(a.normalize("NFC")), unspaced(b.normalize("NFC"))];
  return one.text === other.text && numbersIn(spaced(one)) === numbersIn(spaced(other));
}

/**
 * Finds a quote to be recorded: word for word on the page, or with nothing but the spacing
 * different, and then the page's text is the one to keep.
 */
export function quoteOnPage(page: QuotablePage, quote: string): QuoteOnPage | null {
  return findQuote(page.text, quote, { preparedHaystack: page.haystack }) ?? findRespaced(page, quote);
}

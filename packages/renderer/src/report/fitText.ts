// How wide single words are and where lines may break, for layouts that have to know what fits before
// a browser draws them: the columns of wide tables, and the names below upright bars.

import { textWidth } from "./coverModel.js";

// Widths in em of the characters of Inter, with digits of one width. `textPx` counts with an average,
// which holds for whole sentences; single words are up to a third wider or narrower than that.
const CHAR_WIDTHS: ReadonlyMap<string, number> = new Map(
  (
    [
      ["ijl", 0.25],
      ["I.,:;'\u2019!|", 0.29],
      ["ft/\\ ", 0.36],
      ["r()[]{}", 0.4],
      ['"\u201c\u201d', 0.5],
      ["EFJLabcdeghknopqsuvxyz", 0.6],
      ["BKPRSTXZ", 0.68],
      ["ACDGHNOQUVY", 0.75],
      ["w", 0.83],
      ["mM", 0.9],
      ["W@%\u2014\u2026", 1],
    ] as const
  ).flatMap(([chars, em]) => [...chars].map((char) => [char, em] as const)),
);
const OTHER_CHAR = 0.65;
// Square characters, such as Han, run a little wider than their size where the text is small
const SQUARE_CHAR = 1.02;
const BOLD = 1.03;

/** Estimated width (px) of a short text on one line, a little on the wide side. */
export function linePx(text: string, size: number, { bold = false } = {}): number {
  let em = 0;
  for (const char of text)
    em += textWidth(char) === 2 ? SQUARE_CHAR : (CHAR_WIDTHS.get(char) ?? OTHER_CHAR);
  return Math.ceil(em * size * (bold ? BOLD : 1));
}

const SQUARE = String.raw`\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\u30fc`;
// Full-width marks that end a phrase stay with what is before them, opening ones with what follows
const CLOSING = String.raw`\u3001\u3002\u3009\u300b\u300d\u300f\u3011\uff01\uff09\uff0c\uff1a\uff1b\uff1f`;
const OPENING = String.raw`\u3008\u300a\u300c\u300e\u3010\uff08`;
// Where browsers break a line: at spaces, behind hyphens, dashes, and full-width marks, and on
// either side of square characters
const BREAK_RE = new RegExp(
  [
    String.raw`[\s\u200b]+`,
    String.raw`(?<=[\p{L}\p{N}]-|[\u2013\u2014\u2026?])(?=[\p{L}\p{N}\p{Sc}])`,
    `(?<=[${CLOSING}])(?=[^${CLOSING}])`,
    `(?<=[^${OPENING}])(?=[${OPENING}])`,
    `(?<=[${SQUARE}])(?=[${SQUARE}\\p{L}\\p{N}\\p{Sc}])`,
    `(?<=[\\p{L}\\p{N}%])(?=[${SQUARE}])`,
  ].join("|"),
  "u",
);

// Long words made of parts: addresses, a price per month, a list with slashes, two words with a
// bracket and no space between them. Browsers keep them on one line. Shorter ones, such as "24/7" and
// "e.g.", should stay whole.
const COMPOUND_RE = new RegExp(
  `[^\\s\\u200b\\u2013-\\u2026\\u3000-\\u303f\\uff00-\\uffef${SQUARE}]{11,}`,
  "gu",
);
const JOINT_RE = /(?<=[\p{L}\p{N}]{2}[/_=&])(?=[\p{L}\p{N}]{2})|(?<=[\p{L}\p{N}]{3})(?=[.@(]\p{L}{2})/u;
// Ids and the names of accounts are longer than words, or have digits
const isId = (word: string) => word.length > 17 || (word.length > 14 && /\d/.test(word));

/** The width (px) of a text on one line. */
export type Measure = (text: string) => number;

/** The pieces of a text that stay on one line, wherever else it wraps. */
export const unbroken = (text: string): string[] => text.split(BREAK_RE).filter(Boolean);

/**
 * A text cut where a `<wbr>` should go: between the parts of compound words that are wider than
 * `width`. All others stay whole, as they fit on a line of their own.
 */
export function compoundParts(text: string, width: number, px: Measure): string[] {
  const parts = [""];
  let from = 0;
  const add = (piece: string) => (parts[parts.length - 1] += piece);
  for (const match of text.matchAll(COMPOUND_RE)) {
    const [word] = match;
    const wide = unbroken(word).some((piece) => px(piece) > width);
    const [first = "", ...rest] = wide ? word.split(JOINT_RE) : [word];
    add(text.slice(from, match.index) + first);
    parts.push(...rest);
    from = match.index + word.length;
  }
  add(text.slice(from));
  return parts;
}

/**
 * Widths (px) of the words of a text in a column that has room for `width`: compound words wider
 * than that count by their parts, and ids are cut there, as they have no better place to break.
 */
export const fitWords = (text: string, width: number, px: Measure): number[] =>
  compoundParts(text, width, px)
    .flatMap(unbroken)
    .map((word) => (isId(word) ? Math.min(px(word), width) : px(word)));

interface TextNode {
  type: string;
  value?: string;
  tagName?: string;
  children?: TextNode[];
}

/** Puts a `<wbr>` wherever `split` cuts the text in a tree of HTML elements. */
export function addBreaks(tree: TextNode, split: (text: string) => readonly string[]): void {
  tree.children = tree.children?.flatMap((node) => {
    if (node.type !== "text") {
      addBreaks(node, split);
      return [node];
    }
    return split(node.value ?? "").flatMap((value, i) => [
      ...(i > 0 ? [{ type: "element", tagName: "wbr", properties: {}, children: [] }] : []),
      { type: "text", value },
    ]);
  });
}

/** Widths (px) of the lines of a short text in a box this wide. A word wider than it sticks out. */
export function wrappedLines(text: string, width: number, px: Measure): number[] {
  const lines = [0];
  for (const word of text.split(/\s+/u).filter(Boolean))
    unbroken(word).forEach((piece, i) => {
      const filled = lines.at(-1) ?? 0;
      const next = filled + (i === 0 && filled > 0 ? px(" ") : 0) + px(piece);
      if (filled === 0 || next <= width) lines[lines.length - 1] = next;
      else lines.push(px(piece));
    });
  return lines;
}
